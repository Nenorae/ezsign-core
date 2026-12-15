#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const WebSocket = require('ws');
const { ethers } = require('ethers');
const {
  CONFIG,
  TestReporter,
  validateExternalUrl,
  httpRequest,
  rpcCall,
  graphqlQuery,
  waitForCondition,
  decodeRecordVerificationCalldata,
  requestChallengeAndSign,
  calculateLatencyStats
} = require('./_common_ext');

function openWsClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const messages = [];
    const waiters = [];
    let ws;
    try {
      ws = new WebSocket(wsUrl, { handshakeTimeout: 6000 });
    } catch (err) {
      reject(err);
      return;
    }

    const timer = setTimeout(() => {
      try { ws.terminate(); } catch {}
      reject(new Error(`WS connect timeout (${wsUrl})`));
    }, 6500);

    ws.on('open', () => {
      clearTimeout(timer);
      resolve({
        ws,
        messages,
        sendJson: (obj) => ws.send(JSON.stringify(obj)),
        waitFor: (predicate, timeoutMs = 5000) => {
          const existing = messages.find(predicate);
          if (existing) return Promise.resolve(existing);
          return new Promise((res, rej) => {
            const t = setTimeout(() => {
              const idx = waiters.findIndex((w) => w.resolve === res);
              if (idx >= 0) waiters.splice(idx, 1);
              rej(new Error(`WS message timeout after ${timeoutMs}ms`));
            }, timeoutMs);
            waiters.push({ predicate, resolve: res, timer: t });
          });
        },
        close: () => {
          try { ws.close(); } catch {}
        }
      });
    });

    ws.on('message', (buf) => {
      let parsed = null;
      try {
        parsed = JSON.parse(buf.toString('utf8'));
      } catch {
        parsed = { raw: buf.toString('utf8') };
      }
      parsed._receivedAt = performance.now();
      messages.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].predicate(parsed)) {
          const w = waiters[i];
          waiters.splice(i, 1);
          clearTimeout(w.timer);
          w.resolve(parsed);
        }
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function pollAuditConfirmed(corrId, timeoutMs = 45000) {
  return waitForCondition(async () => {
    const { data } = await graphqlQuery(
      `query($c: String!) {
        auditCacheByCorrelationId(correlationId: $c) {
          correlationId
          status
          txHash
          blockNumber
        }
      }`,
      { c: corrId }
    );
    const row = data?.auditCacheByCorrelationId;
    if (!row) return null;
    return row.status === 'CONFIRMED' || row.status === 'FAILED' ? row : null;
  }, timeoutMs, 750);
}

async function main() {
  const reporter = new TestReporter(
    'FASE_2_03_EXT_QRYPTA_HANDSHAKE_FLOW',
    '03_ext_qrypta_handshake_flow.json'
  );

  const latencies = [];
  let touristWs = null;
  let merchantWs = null;
  let rejectMerchantWs = null;

  try {
    console.log('=== [03] EXTERNAL QRYPTA END-TO-END HANDSHAKE FLOW (WITHOUT FLUTTER) ===');
    console.log(`  API Target     : ${CONFIG.apiUrl}`);
    console.log(`  WS Target      : ${CONFIG.wsUrl}`);
    console.log(`  GraphQL Target : ${CONFIG.graphqlUrl}`);
    console.log(`  RPC Target     : ${CONFIG.rpcUrl}`);

    const vApi = validateExternalUrl(CONFIG.apiUrl, ['https:']);
    const vWs = validateExternalUrl(CONFIG.wsUrl, ['wss:']);
    const vGql = validateExternalUrl(CONFIG.graphqlUrl, ['https:']);
    const vRpc = validateExternalUrl(CONFIG.rpcUrl, ['https:']);
    reporter.check(vApi.valid && vGql.valid && vRpc.valid, 'Target API/GraphQL/RPC memakai HTTPS publik non-loopback', CONFIG.apiUrl);
    reporter.check(vWs.valid, 'Target WebSocket memakai WSS publik non-loopback', CONFIG.wsUrl);

    const health = await httpRequest(`${CONFIG.apiUrl}/health`, { timeoutMs: 6000 });
    if (health.networkError || health.status !== 200) {
      reporter.check(false, 'Konektivitas gerbang API publik untuk alur Qrypta', health.networkError || `HTTP ${health.status}`);
      reporter.check(false, 'Siklus penuh BTID + e-VOA + NMID + Dynamic QR + WSS + Consent EIP-712 + Revocation', 'Dibatalkan karena API publik tidak terjangkau');
      const summary = reporter.summarize();
      process.exit(summary.failed === 0 ? 0 : 1);
    }

    const ts = Date.now();
    const touristWallet = ethers.Wallet.createRandom();
    const attackerWallet = ethers.Wallet.createRandom();
    const passportHash = crypto.createHash('sha256').update(`PASSPORT-EXT-${ts}`).digest('hex');

    // 1. BTID Issuance + Idempotency + Negative Check
    console.log('\n--- [3A] BTID Issuance & Idempotency ---');
    const btidIdemKey = `ext-btid-idem-${ts}`;
    const btidBody = {
      passportHash,
      walletAddress: touristWallet.address,
      fullName: 'External Tourist Test',
      nationality: 'ID',
      dob: '1995-05-15',
      docExpiry: '2030-05-15',
      visaType: 'Tourist Visit Visa (B1)',
      liveness: { mode: 'SIMULATED', verified: false }
    };
    const btidRes1 = await httpRequest(`${CONFIG.apiUrl}/api/v1/credentials/btid`, {
      method: 'POST',
      headers: { 'Idempotency-Key': btidIdemKey },
      body: btidBody
    });
    latencies.push(btidRes1.durationMs);
    const btidRes2 = await httpRequest(`${CONFIG.apiUrl}/api/v1/credentials/btid`, {
      method: 'POST',
      headers: { 'Idempotency-Key': btidIdemKey },
      body: btidBody
    });
    const btidBad = await httpRequest(`${CONFIG.apiUrl}/api/v1/credentials/btid`, {
      method: 'POST',
      body: { passportHash, walletAddress: '0xNOT_A_WALLET' }
    });
    const btidNumber = btidRes1.body?.data?.btidNumber;
    const btidValid =
      btidRes1.status === 201 &&
      /^BTID-\d{4}-\d{4}-\d{4}$/.test(String(btidNumber || '')) &&
      btidRes2.body?.data?.btidNumber === btidNumber &&
      btidBad.status === 400;
    reporter.check(
      btidValid,
      'BTID issuance persisten (201), idempoten dengan Idempotency-Key, & tolak wallet invalid (400)',
      `btid=${btidNumber}, replayBtid=${btidRes2.body?.data?.btidNumber}, badStatus=${btidBad.status}`
    );

    // 2. e-VOA Lookup & Push Token Registration
    console.log('\n--- [3B] e-VOA Immigration Lookup & Push Token Registration ---');
    const evoaRes = await httpRequest(`${CONFIG.apiUrl}/api/v1/immigration/evoa?passportHash=${encodeURIComponent(passportHash)}`);
    latencies.push(evoaRes.durationMs);
    const pushRes = await httpRequest(`${CONFIG.apiUrl}/api/v1/notifications/register-token`, {
      method: 'POST',
      body: {
        wallet: touristWallet.address,
        btid: btidNumber,
        deviceToken: `fcm-ext-token-${ts}`,
        platform: 'android'
      }
    });
    reporter.check(
      evoaRes.status === 200 && Boolean(evoaRes.body?.data?.visaType) && pushRes.status === 200,
      'e-VOA lookup (200) & device push token registration (200) berhasil',
      `visa=${evoaRes.body?.data?.visaType}, pushStatus=${pushRes.status}`
    );

    // 3. Merchant NMID Resolve (Valid & 404)
    console.log('\n--- [3C] Merchant NMID Resolve ---');
    const mchValid = await httpRequest(`${CONFIG.apiUrl}/api/v1/merchants/resolve?nmid=ID1020000003311`);
    const mchInvalid = await httpRequest(`${CONFIG.apiUrl}/api/v1/merchants/resolve?nmid=ID9999999999999`);
    latencies.push(mchValid.durationMs);
    const merchant = mchValid.body?.data || {};
    reporter.check(
      mchValid.status === 200 && merchant.merchantId === 'MCH-3311' && merchant.verified === true && mchInvalid.status === 404,
      'Merchant NMID resolve valid (200 MCH-3311) & NMID tak terdaftar ditolak (404)',
      `valid=${mchValid.status}/${merchant.merchantId}, invalid=${mchInvalid.status}`
    );

    // 4. WebSocket Two-Way Connection + Dynamic QR Signed secp256k1 + Anti-Replay
    console.log('\n--- [3D] WebSocket Handshake + Dynamic QR secp256k1 + Anti-Replay ---');
    const sessionId = `ext-sess-${ts}`;
    const qrNonce = `ext-qr-nonce-${ts}`;
    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + 45;

    const wsSep = CONFIG.wsUrl.includes('?') ? '&' : '?';
    touristWs = await openWsClient(`${CONFIG.wsUrl}${wsSep}wallet=${encodeURIComponent(touristWallet.address)}`);
    merchantWs = await openWsClient(`${CONFIG.wsUrl}${wsSep}sessionId=${encodeURIComponent(sessionId)}`);

    touristWs.sendJson({ action: 'ping' });
    const pongMsg = await touristWs.waitFor((m) => m.action === 'pong', 4000);
    reporter.check(pongMsg?.action === 'pong', 'WebSocket /ws/handshake terhubung & merespons heartbeat pong', JSON.stringify(pongMsg));

    const canonicalQr = `v=1&sessionId=${sessionId}&nonce=${qrNonce}&exp=${expSec}&wallet=${touristWallet.address.toLowerCase()}&btid=${btidNumber}`;
    const qrSig = await touristWallet.signMessage(canonicalQr);
    const spoofQrSig = await attackerWallet.signMessage(canonicalQr);

    // Negative: Spoofed QR signature & Expired QR
    const qrSpoofRes = await httpRequest(`${CONFIG.apiUrl}/api/v1/verification/requests`, {
      method: 'POST',
      body: {
        v: 1,
        sessionId: `${sessionId}-spoof`,
        nonce: `${qrNonce}-spoof`,
        exp: expSec,
        sig: spoofQrSig,
        merchantId: merchant.merchantId || 'MCH-3311',
        merchantName: merchant.displayName || 'Bali Coffee House',
        purposeTemplate: 'cafe_loyalty',
        requestedFields: ['name', 'id_validity'],
        targetWallet: touristWallet.address,
        targetBtid: btidNumber
      }
    });
    const qrExpiredRes = await httpRequest(`${CONFIG.apiUrl}/api/v1/verification/requests`, {
      method: 'POST',
      body: {
        v: 1,
        sessionId: `${sessionId}-exp`,
        nonce: `${qrNonce}-exp`,
        exp: nowSec - 10,
        sig: qrSig,
        merchantId: merchant.merchantId || 'MCH-3311',
        merchantName: merchant.displayName || 'Bali Coffee House',
        purposeTemplate: 'cafe_loyalty',
        requestedFields: ['name'],
        targetWallet: touristWallet.address,
        targetBtid: btidNumber
      }
    });
    reporter.check(
      qrSpoofRes.status === 401 && qrExpiredRes.status === 400,
      'Dynamic QR negatif (spoofed signature=401 & expired exp=400) ditolak tegas',
      `spoof=${qrSpoofRes.status}, expired=${qrExpiredRes.status}`
    );

    // Positive: Valid Dynamic QR + WS < 5s push to Tourist
    const tPushStart = performance.now();
    const touristConsentPromise = touristWs.waitFor(
      (m) => m.action === 'consent_request' && m.sessionId === sessionId,
      5000
    );
    const validQrPayload = {
      v: 1,
      sessionId,
      nonce: qrNonce,
      exp: expSec,
      sig: qrSig,
      merchantId: merchant.merchantId || 'MCH-3311',
      merchantName: merchant.displayName || 'Bali Coffee House - Canggu',
      merchantCategory: merchant.category || 'cafe',
      staffName: 'External POS',
      staffRole: 'Cashier',
      purposeTemplate: 'cafe_checkin',
      requestedFields: ['name', 'nationality', 'id_validity'],
      retentionPolicy: 'Retained for 30 days',
      targetWallet: touristWallet.address,
      targetBtid: btidNumber
    };
    const qrCreateRes = await httpRequest(`${CONFIG.apiUrl}/api/v1/verification/requests`, {
      method: 'POST',
      body: validQrPayload
    });
    latencies.push(qrCreateRes.durationMs);
    const wsReceivedReq = await touristConsentPromise;
    const wsPushLatencyMs = Math.round((wsReceivedReq._receivedAt - tPushStart) * 100) / 100;

    const listPendingRes = await httpRequest(
      `${CONFIG.apiUrl}/api/v1/verification/requests?wallet=${encodeURIComponent(touristWallet.address)}`
    );
    const hasPendingInList = (listPendingRes.body?.requests || []).some(
      (r) => r.sessionId === sessionId && r.status === 'PENDING'
    );

    // Replay Dynamic QR -> 409
    const qrReplayRes = await httpRequest(`${CONFIG.apiUrl}/api/v1/verification/requests`, {
      method: 'POST',
      body: validQrPayload
    });

    reporter.check(
      qrCreateRes.status === 201 && wsPushLatencyMs < 5000 && hasPendingInList,
      'POST /verification/requests (201) mendorong consent_request via WS < 5 detik & muncul di GET pending list',
      `wsPushLatency=${wsPushLatencyMs}ms, listFound=${hasPendingInList}`
    );
    reporter.check(
      qrReplayRes.status === 409 && qrReplayRes.body?.error?.code === 'QR_NONCE_REPLAYED',
      'Replay Dynamic QR nonce ditolak tegas HTTP 409 QR_NONCE_REPLAYED',
      `status=${qrReplayRes.status}, code=${qrReplayRes.body?.error?.code}`
    );

    // 5. Consent Web3 EIP-712 + Merchant WS Approved < 5s + On-Chain + QrypScan
    console.log('\n--- [3E] Consent Web3 EIP-712 + Bidirectional WS + On-Chain ---');
    const consentMetadata = {
      actorWallet: touristWallet.address,
      org: merchant.displayName || 'Bali Coffee House - Canggu',
      role: 'Tourist',
      action: 'Identity attributes shared',
      purpose: 'cafe_checkin',
      record: sessionId,
      result: 'Approved',
      sharedAttributesCount: 3,
      attributeKeys: ['name', 'nationality', 'id_validity']
    };
    const { ch: chConsent, signature: sigConsent } = await requestChallengeAndSign({
      wallet: touristWallet,
      uuid: btidNumber,
      docType: 'BTID_CONSENT',
      metadata: consentMetadata
    });

    const tApproveStart = performance.now();
    const merchantApprovedPromise = merchantWs.waitFor(
      (m) => m.action === 'consent_approved' && m.sessionId === sessionId,
      5000
    );
    const consentCorrId = `ext-consent-${ts}`;
    const consentRes = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: {
        'x-correlation-id': consentCorrId,
        'Idempotency-Key': `ext-consent-idem-${ts}`
      },
      body: {
        uuid: btidNumber,
        client_type: 'web3',
        walletAddress: touristWallet.address,
        signature: sigConsent,
        challengeId: chConsent.challengeId,
        nonce: chConsent.nonce,
        expiryTimestamp: chConsent.expiryTimestamp,
        dataHash: chConsent.dataHash,
        docType: chConsent.docType,
        timestamp: chConsent.timestamp,
        metadata: consentMetadata
      }
    });
    latencies.push(consentRes.durationMs);
    const merchantApprovedMsg = await merchantApprovedPromise;
    const wsApproveLatencyMs = Math.round((merchantApprovedMsg._receivedAt - tApproveStart) * 100) / 100;

    reporter.check(
      consentRes.status === 202 && wsApproveLatencyMs < 5000 && merchantApprovedMsg.status === 'APPROVED',
      'Consent Web3 EIP-712 diterima (202) & mendorong consent_approved ke Merchant WS < 5 detik',
      `wsApproveLatency=${wsApproveLatencyMs}ms`
    );

    const consentCache = await pollAuditConfirmed(consentCorrId, 45000);
    let consentOnChainOk = false;
    let consentReqUpdated = false;
    if (consentCache?.status === 'CONFIRMED' && consentCache.txHash) {
      const [tx, rc, reqCheck, gqlEv] = await Promise.all([
        rpcCall('eth_getTransactionByHash', [consentCache.txHash]),
        rpcCall('eth_getTransactionReceipt', [consentCache.txHash]),
        httpRequest(`${CONFIG.apiUrl}/api/v1/verification/requests/${sessionId}`),
        graphqlQuery(`query($t: String!) { auditEventsByTx(txHash: $t) { eventName nonce } }`, { t: consentCache.txHash })
      ]);
      const decoded = decodeRecordVerificationCalldata(tx.input, chConsent.domain);
      const hasEvent = (gqlEv.data?.auditEventsByTx || []).some((e) => e.eventName === 'LogSaved');
      consentOnChainOk =
        rc?.status === '0x1' &&
        decoded.recoveredClient.toLowerCase() === touristWallet.address.toLowerCase() &&
        hasEvent;
      consentReqUpdated =
        reqCheck.status === 200 &&
        reqCheck.body?.status === 'APPROVED' &&
        reqCheck.body?.onChainTxHash?.toLowerCase() === consentCache.txHash.toLowerCase();
    }
    reporter.check(
      consentOnChainOk && consentReqUpdated,
      'Consent on-chain Besu (0x1, ecrecover==touristWallet), verification_request APPROVED+txHash, & QrypScan LogSaved',
      `tx=${consentCache?.txHash}, onChainOk=${consentOnChainOk}, reqUpdated=${consentReqUpdated}`
    );

    // 6. Revocation (BTID_REVOKE) On-Chain + QrypScan
    console.log('\n--- [3F] Revocation (BTID_REVOKE) On-Chain & QrypScan ---');
    const revokeMetadata = {
      actorWallet: touristWallet.address,
      org: merchant.displayName || 'Bali Coffee House - Canggu',
      role: 'Tourist',
      action: 'Merchant access revoked',
      purpose: 'Revoke future access',
      record: consentCache?.txHash || sessionId,
      result: 'Revoked'
    };
    const { ch: chRevoke, signature: sigRevoke } = await requestChallengeAndSign({
      wallet: touristWallet,
      uuid: btidNumber,
      docType: 'BTID_REVOKE',
      metadata: revokeMetadata
    });
    const revokeCorrId = `ext-revoke-${ts}`;
    const revokeRes = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: {
        'x-correlation-id': revokeCorrId,
        'Idempotency-Key': `ext-revoke-idem-${ts}`
      },
      body: {
        uuid: btidNumber,
        client_type: 'web3',
        walletAddress: touristWallet.address,
        signature: sigRevoke,
        challengeId: chRevoke.challengeId,
        nonce: chRevoke.nonce,
        expiryTimestamp: chRevoke.expiryTimestamp,
        dataHash: chRevoke.dataHash,
        docType: chRevoke.docType,
        timestamp: chRevoke.timestamp,
        metadata: revokeMetadata
      }
    });
    latencies.push(revokeRes.durationMs);

    const revokeCache = revokeRes.status === 202 ? await pollAuditConfirmed(revokeCorrId, 45000) : null;
    let revokeOnChainOk = false;
    let revokeGqlOk = false;
    if (revokeCache?.status === 'CONFIRMED' && revokeCache.txHash) {
      const [txRev, rcRev, gqlRev] = await Promise.all([
        rpcCall('eth_getTransactionByHash', [revokeCache.txHash]),
        rpcCall('eth_getTransactionReceipt', [revokeCache.txHash]),
        graphqlQuery(`query($t: String!) { auditEventsByTx(txHash: $t) { eventName nonce userHash } }`, {
          t: revokeCache.txHash
        })
      ]);
      const decodedRev = decodeRecordVerificationCalldata(txRev.input, chRevoke.domain);
      revokeOnChainOk =
        rcRev?.status === '0x1' &&
        decodedRev.recoveredClient.toLowerCase() === touristWallet.address.toLowerCase();
      revokeGqlOk = (gqlRev.data?.auditEventsByTx || []).some(
        (e) => e.eventName === 'LogSaved' && String(e.nonce) === String(chRevoke.nonce)
      );
    }

    reporter.check(
      revokeRes.status === 202 && revokeOnChainOk && revokeGqlOk,
      'Revocation (BTID_REVOKE) Web3 EIP-712 tercatat on-chain (0x1, ecrecover==touristWallet) & terindeks di QrypScan',
      `status=${revokeRes.status}, tx=${revokeCache?.txHash}, onChainOk=${revokeOnChainOk}, gqlOk=${revokeGqlOk}`
    );

    // 7. Skenario Negatif Penolakan Consent (REJECTED + WS consent_rejected < 5s)
    console.log('\n--- [3G] Skenario Negatif Penolakan Verification Request (REJECTED) ---');
    const rejSessionId = `ext-sess-rej-${ts}`;
    const rejNonce = `ext-qr-rej-${ts}`;
    const rejExpSec = Math.floor(Date.now() / 1000) + 60;
    const rejCanonicalQr = `v=1&sessionId=${rejSessionId}&nonce=${rejNonce}&exp=${rejExpSec}&wallet=${touristWallet.address.toLowerCase()}&btid=${btidNumber}`;
    const rejQrSig = await touristWallet.signMessage(rejCanonicalQr);

    rejectMerchantWs = await openWsClient(`${CONFIG.wsUrl}${wsSep}sessionId=${encodeURIComponent(rejSessionId)}`);
    const touristRejReqPromise = touristWs.waitFor(
      (m) => m.action === 'consent_request' && m.sessionId === rejSessionId,
      5000
    );
    const rejQrCreateRes = await httpRequest(`${CONFIG.apiUrl}/api/v1/verification/requests`, {
      method: 'POST',
      body: {
        v: 1,
        sessionId: rejSessionId,
        nonce: rejNonce,
        exp: rejExpSec,
        sig: rejQrSig,
        merchantId: merchant.merchantId || 'MCH-3311',
        merchantName: merchant.displayName || 'Bali Coffee House - Canggu',
        merchantCategory: merchant.category || 'cafe',
        staffName: 'External POS',
        staffRole: 'Cashier',
        purposeTemplate: 'cafe_checkin',
        requestedFields: ['name'],
        retentionPolicy: 'Retained for 30 days',
        targetWallet: touristWallet.address,
        targetBtid: btidNumber
      }
    });
    latencies.push(rejQrCreateRes.durationMs);
    await touristRejReqPromise;

    const tRejStart = performance.now();
    const merchantRejectedPromise = rejectMerchantWs.waitFor(
      (m) => m.action === 'consent_rejected' && m.sessionId === rejSessionId,
      5000
    );
    const rejRespondRes = await httpRequest(
      `${CONFIG.apiUrl}/api/v1/verification/requests/${encodeURIComponent(rejSessionId)}/respond`,
      {
        method: 'POST',
        body: { status: 'REJECTED' }
      }
    );
    latencies.push(rejRespondRes.durationMs);
    const merchantRejectedMsg = await merchantRejectedPromise;
    const wsRejectLatencyMs = Math.round((merchantRejectedMsg._receivedAt - tRejStart) * 100) / 100;
    const rejCheckRes = await httpRequest(
      `${CONFIG.apiUrl}/api/v1/verification/requests/${encodeURIComponent(rejSessionId)}`
    );

    reporter.check(
      rejQrCreateRes.status === 201 &&
        rejRespondRes.status === 200 &&
        rejRespondRes.body?.status === 'REJECTED' &&
        merchantRejectedMsg.status === 'REJECTED' &&
        wsRejectLatencyMs < 5000 &&
        rejCheckRes.body?.status === 'REJECTED',
      'Penolakan POST /verification/requests/:sessionId/respond (REJECTED) membalas 200 & mengirim WS consent_rejected < 5 detik',
      `create=${rejQrCreateRes.status}, respond=${rejRespondRes.status}, wsRejectLatency=${wsRejectLatencyMs}ms, dbStatus=${rejCheckRes.body?.status}`
    );

    reporter.setMetric('wsPushLatencyMs', wsPushLatencyMs);
    reporter.setMetric('wsApproveLatencyMs', wsApproveLatencyMs);
    reporter.setMetric('wsRejectLatencyMs', wsRejectLatencyMs);
    reporter.setMetric('httpLatencyMs', calculateLatencyStats(latencies));
  } finally {
    if (touristWs) touristWs.close();
    if (merchantWs) merchantWs.close();
    if (rejectMerchantWs) rejectMerchantWs.close();
  }

  const summary = reporter.summarize();
  process.exit(summary.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL 03]', err);
  process.exit(1);
});
