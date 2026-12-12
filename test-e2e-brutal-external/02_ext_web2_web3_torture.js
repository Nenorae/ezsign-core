#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const { ethers } = require('ethers');
const {
  CONFIG,
  CONTRACT_IFACE,
  TestReporter,
  validateExternalUrl,
  httpRequest,
  rpcCall,
  graphqlQuery,
  sleep,
  waitForCondition,
  makeMalleableHighSSignature,
  decodeRecordVerificationCalldata,
  requestChallengeAndSign,
  calculateLatencyStats
} = require('./_common_ext');

async function pollAuditConfirmedBlackBox(corrId, timeoutMs = 45000) {
  return waitForCondition(async () => {
    const { data } = await graphqlQuery(
      `query($c: String!) {
        auditCacheByCorrelationId(correlationId: $c) {
          correlationId
          status
          txHash
          blockNumber
          errorMessage
        }
      }`,
      { c: corrId }
    );
    const row = data?.auditCacheByCorrelationId;
    if (!row) return null;
    if (row.status === 'CONFIRMED' || row.status === 'FAILED') return row;
    return null;
  }, timeoutMs, 750);
}

async function main() {
  const reporter = new TestReporter(
    'FASE_2_02_EXT_WEB2_WEB3_TORTURE',
    '02_ext_web2_web3_torture.json'
  );

  const web2Latencies = [];
  const web3Latencies = [];
  const graphqlLatencies = [];
  const rpcLatencies = [];

  console.log('=== [02] EXTERNAL BLACK-BOX WEB2 + WEB3 TORTURE TEST ===');
  console.log(`  API Target     : ${CONFIG.apiUrl}`);
  console.log(`  GraphQL Target : ${CONFIG.graphqlUrl}`);
  console.log(`  RPC Target     : ${CONFIG.rpcUrl}`);

  // 1. Validasi URL Publik (Zero Hardcoded Localhost & Strict HTTPS)
  const vApi = validateExternalUrl(CONFIG.apiUrl, ['https:']);
  const vGql = validateExternalUrl(CONFIG.graphqlUrl, ['https:']);
  const vRpc = validateExternalUrl(CONFIG.rpcUrl, ['https:']);
  reporter.check(vApi.valid, 'Target EXTERNAL_API_URL menggunakan HTTPS publik non-loopback', CONFIG.apiUrl);
  reporter.check(vGql.valid, 'Target EXTERNAL_GRAPHQL_URL menggunakan HTTPS publik non-loopback', CONFIG.graphqlUrl);
  reporter.check(vRpc.valid, 'Target EXTERNAL_RPC_URL menggunakan HTTPS publik non-loopback', CONFIG.rpcUrl);

  // 2. Uji Konektivitas Awal ke 3 Endpoint Publik
  const [healthRes, gqlPing, rpcPing] = await Promise.all([
    httpRequest(`${CONFIG.apiUrl}/health`, { timeoutMs: 6000 }),
    httpRequest(CONFIG.graphqlUrl, {
      method: 'POST',
      body: { query: '{ __typename }' },
      timeoutMs: 6000
    }),
    httpRequest(CONFIG.rpcUrl, {
      method: 'POST',
      body: { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] },
      timeoutMs: 6000
    })
  ]);

  const apiUp = !healthRes.networkError && healthRes.status === 200 && healthRes.body?.status === 'UP';
  const gqlUp = !gqlPing.networkError && gqlPing.status === 200 && Boolean(gqlPing.body?.data);
  const rpcUp = !rpcPing.networkError && rpcPing.status === 200 && Boolean(rpcPing.body?.result);

  reporter.check(
    apiUp,
    'Konektivitas publik API (/health) aktif',
    healthRes.networkError || `status=${healthRes.status}`
  );
  reporter.check(
    gqlUp,
    'Konektivitas publik QrypScan GraphQL aktif',
    gqlPing.networkError || `status=${gqlPing.status}`
  );
  reporter.check(
    rpcUp,
    'Konektivitas publik Besu JSON-RPC aktif',
    rpcPing.networkError || `status=${rpcPing.status}, chainId=${rpcPing.body?.result}`
  );

  if (!apiUp || !gqlUp || !rpcUp) {
    reporter.check(false, 'Alur Web2 + Web3 E2E, Attack Vectors, Idempotency & Rate-Limit', 'Dibatalkan karena gerbang publik belum terjangkau');
    const summary = reporter.summarize();
    process.exit(summary.failed === 0 ? 0 : 1);
  }

  const ts = Date.now();
  const chainIdHex = rpcPing.body.result;
  const chainIdNum = parseInt(chainIdHex, 16);

  // 3. Alur Web2 Valid E2E (Black-Box via GraphQL & Public RPC)
  console.log('\n--- [2A] Alur Web2 Valid E2E (Black-Box) ---');
  const web2Uuid = `ext-web2-${ts}`;
  const web2Corr = `ext-w2-corr-${ts}`;
  const web2Res = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    headers: {
      'x-correlation-id': web2Corr,
      'Idempotency-Key': `ext-w2-idem-${ts}`
    },
    body: {
      uuid: web2Uuid,
      client_type: 'web2',
      docType: 'KTP',
      metadata: { zone: 'external', flow: 'web2' }
    }
  });
  web2Latencies.push(web2Res.durationMs);
  reporter.check(
    web2Res.status === 202,
    'Web2 valid diterima API publik HTTP 202',
    `status=${web2Res.status}, dur=${web2Res.durationMs}ms`
  );

  const web2Row = await pollAuditConfirmedBlackBox(web2Corr, 45000);
  let web2RpcOk = false;
  let web2GqlOk = false;
  if (web2Row?.status === 'CONFIRMED' && web2Row.txHash) {
    const tRpc0 = performance.now();
    const rc = await rpcCall('eth_getTransactionReceipt', [web2Row.txHash]);
    rpcLatencies.push(Math.round((performance.now() - tRpc0) * 100) / 100);
    web2RpcOk = rc?.status === '0x1';

    const gqlEv = await graphqlQuery(
      `query($t: String!) { auditEventsByTx(txHash: $t) { eventName userHash dataHash } }`,
      { t: web2Row.txHash }
    );
    graphqlLatencies.push(gqlEv.durationMs);
    web2GqlOk = (gqlEv.data?.auditEventsByTx || []).some((e) => e.eventName === 'LogSaved');
  }
  reporter.check(
    web2Row?.status === 'CONFIRMED' && web2RpcOk && web2GqlOk,
    'Web2 valid terkonfirmasi black-box: GraphQL CONFIRMED + RPC receipt 0x1 + event LogSaved',
    web2Row ? `status=${web2Row.status}, tx=${web2Row.txHash}, rpc=${web2RpcOk}, gqlEvent=${web2GqlOk}` : 'timeout'
  );

  // 4. Alur Web3 EIP-712 Autentik (5 Dompet Independen) + Oracle Kriptografi Black-Box
  console.log('\n--- [2B] Web3 EIP-712 E2E (5 Dompet) & Cryptographic Calldata Proof ---');
  const WEB3_COUNT = 5;
  const web3Submitted = [];
  for (let i = 0; i < WEB3_COUNT; i++) {
    const wallet = ethers.Wallet.createRandom();
    const uuid = `ext-w3-${i}-${ts}`;
    const corrId = `ext-w3-corr-${i}-${ts}`;
    const metadata = { zone: 'external', idx: i };
    const t0 = performance.now();
    const { ch, signature } = await requestChallengeAndSign({
      wallet,
      uuid,
      docType: 'PASPOR',
      metadata
    });
    const res = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: {
        'x-correlation-id': corrId,
        'Idempotency-Key': `ext-w3-idem-${i}-${ts}`
      },
      body: {
        uuid,
        client_type: 'web3',
        walletAddress: wallet.address,
        signature,
        challengeId: ch.challengeId,
        nonce: ch.nonce,
        expiryTimestamp: ch.expiryTimestamp,
        dataHash: ch.dataHash,
        docType: ch.docType,
        timestamp: ch.timestamp,
        metadata
      }
    });
    web3Latencies.push(Math.round((performance.now() - t0) * 100) / 100);
    web3Submitted.push({ i, wallet, ch, corrId, status: res.status });
  }

  const w3Accepted = web3Submitted.filter((x) => x.status === 202).length;
  reporter.check(
    w3Accepted === WEB3_COUNT,
    `Web3 EIP-712 (${WEB3_COUNT} dompet) diterima API publik HTTP 202`,
    `accepted=${w3Accepted}/${WEB3_COUNT}`
  );

  let w3Confirmed = 0;
  let w3OraclePass = 0;
  let w3GqlEvents = 0;
  const oracleFailures = [];

  for (const item of web3Submitted) {
    const row = await pollAuditConfirmedBlackBox(item.corrId, 50000);
    if (row?.status !== 'CONFIRMED' || !row.txHash) {
      oracleFailures.push({ idx: item.i, reason: `status=${row?.status || 'timeout'}` });
      continue;
    }
    w3Confirmed++;

    const tRpc0 = performance.now();
    const [tx, receipt] = await Promise.all([
      rpcCall('eth_getTransactionByHash', [row.txHash]),
      rpcCall('eth_getTransactionReceipt', [row.txHash])
    ]);
    rpcLatencies.push(Math.round((performance.now() - tRpc0) * 100) / 100);

    let signerOk = false;
    try {
      const decoded = decodeRecordVerificationCalldata(tx.input, item.ch.domain);
      signerOk =
        receipt?.status === '0x1' &&
        Number(item.ch.chainId) === chainIdNum &&
        decoded.recoveredClient.toLowerCase() === item.wallet.address.toLowerCase();
      if (!signerOk) {
        oracleFailures.push({
          idx: item.i,
          tx: row.txHash,
          reason: `receipt=${receipt?.status}, recovered=${decoded.recoveredClient}, expected=${item.wallet.address}`
        });
      }
    } catch (err) {
      oracleFailures.push({ idx: item.i, tx: row.txHash, reason: err.message });
    }
    if (signerOk) w3OraclePass++;

    const gqlEv = await graphqlQuery(
      `query($t: String!) { auditEventsByTx(txHash: $t) { eventName nonce userHash } }`,
      { t: row.txHash }
    );
    graphqlLatencies.push(gqlEv.durationMs);
    if ((gqlEv.data?.auditEventsByTx || []).some((e) => e.eventName === 'LogSaved' && String(e.nonce) === String(item.ch.nonce))) {
      w3GqlEvents++;
    }
  }

  reporter.check(
    w3Confirmed === WEB3_COUNT && w3GqlEvents === WEB3_COUNT,
    `Web3 EIP-712 terkonfirmasi di GraphQL & event LogSaved terindeks (${WEB3_COUNT}/${WEB3_COUNT})`,
    `confirmed=${w3Confirmed}/${WEB3_COUNT}, gqlEvents=${w3GqlEvents}/${WEB3_COUNT}`
  );
  reporter.check(
    w3OraclePass === WEB3_COUNT,
    `ORACLE KRIPTOGRAFI BLACK-BOX: ecrecover(digest, calldata.clientSignature) === walletKlien (${WEB3_COUNT}/${WEB3_COUNT})`,
    oracleFailures.length ? JSON.stringify(oracleFailures) : `${w3OraclePass}/${WEB3_COUNT}`
  );

  // 5. Serangan Kriptografi Web3 dari Luar Jaringan
  console.log('\n--- [2C] Serangan Kriptografi Web3 (Spoofing, Replay, Tampering, High-S, 0x) ---');
  const walletA = ethers.Wallet.createRandom();
  const walletB = ethers.Wallet.createRandom();

  const chAtk = (
    await httpRequest(`${CONFIG.apiUrl}/api/v1/web3/challenge`, {
      method: 'POST',
      body: { uuid: `ext-atk-${ts}`, walletAddress: walletA.address, docType: 'KTP', metadata: { atk: 1 } }
    })
  ).body.data;

  // (a) Signature "0x"
  const atk0x = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    body: {
      uuid: `ext-atk-${ts}`,
      client_type: 'web3',
      walletAddress: walletA.address,
      signature: '0x',
      challengeId: chAtk.challengeId,
      nonce: chAtk.nonce,
      expiryTimestamp: chAtk.expiryTimestamp,
      docType: chAtk.docType,
      timestamp: chAtk.timestamp,
      metadata: { atk: 1 }
    }
  });
  // (b) Signer spoofing
  const spoofSig = await walletB.signTypedData(chAtk.domain, chAtk.types, chAtk.message);
  const atkSpoof = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    body: {
      uuid: `ext-atk-${ts}`,
      client_type: 'web3',
      walletAddress: walletA.address,
      signature: spoofSig,
      challengeId: chAtk.challengeId,
      nonce: chAtk.nonce,
      expiryTimestamp: chAtk.expiryTimestamp,
      docType: chAtk.docType,
      timestamp: chAtk.timestamp,
      metadata: { atk: 1 }
    }
  });
  // (c) High-S malleability
  const highSSig = makeMalleableHighSSignature(chAtk.digest, walletA);
  const atkHighS = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    body: {
      uuid: `ext-atk-${ts}`,
      client_type: 'web3',
      walletAddress: walletA.address,
      signature: highSSig,
      challengeId: chAtk.challengeId,
      nonce: chAtk.nonce,
      expiryTimestamp: chAtk.expiryTimestamp,
      docType: chAtk.docType,
      timestamp: chAtk.timestamp,
      metadata: { atk: 1 }
    }
  });
  // (d) Payload tampering
  const validSigAtk = await walletA.signTypedData(chAtk.domain, chAtk.types, chAtk.message);
  const atkTamper = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    body: {
      uuid: `ext-atk-${ts}`,
      client_type: 'web3',
      walletAddress: walletA.address,
      signature: validSigAtk,
      challengeId: chAtk.challengeId,
      nonce: chAtk.nonce,
      expiryTimestamp: chAtk.expiryTimestamp,
      docType: 'PASPOR_PALSU',
      timestamp: chAtk.timestamp,
      metadata: { atk: 1 }
    }
  });
  // (e) Use once legitimately, then Replay
  const atkUseOnce = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    headers: { 'Idempotency-Key': `ext-atk-once-${ts}` },
    body: {
      uuid: `ext-atk-${ts}`,
      client_type: 'web3',
      walletAddress: walletA.address,
      signature: validSigAtk,
      challengeId: chAtk.challengeId,
      nonce: chAtk.nonce,
      expiryTimestamp: chAtk.expiryTimestamp,
      dataHash: chAtk.dataHash,
      docType: chAtk.docType,
      timestamp: chAtk.timestamp,
      metadata: { atk: 1 }
    }
  });
  const atkReplay = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    headers: { 'Idempotency-Key': `ext-atk-replay-${ts}` },
    body: {
      uuid: `ext-atk-${ts}`,
      client_type: 'web3',
      walletAddress: walletA.address,
      signature: validSigAtk,
      challengeId: chAtk.challengeId,
      nonce: chAtk.nonce,
      expiryTimestamp: chAtk.expiryTimestamp,
      dataHash: chAtk.dataHash,
      docType: chAtk.docType,
      timestamp: chAtk.timestamp,
      metadata: { atk: 1 }
    }
  });

  reporter.check(
    atk0x.status === 400 &&
      atkSpoof.status === 401 &&
      atkHighS.status === 400 &&
      atkTamper.status === 400 &&
      atkUseOnce.status === 202 &&
      atkReplay.status === 401,
    'Seluruh 5 serangan Web3 (0x, spoofing, high-s, tampering, replay) ditolak HTTP 400/401',
    `0x=${atk0x.status}, spoof=${atkSpoof.status}, highS=${atkHighS.status}, tamper=${atkTamper.status}, once=${atkUseOnce.status}, replay=${atkReplay.status}`
  );

  // 6. Malformed & Oversized Payload
  console.log('\n--- [2D] Malformed & Oversized Payload ---');
  const malJson = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"uuid": "broken-json", '
  });
  const malSchema = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    body: { uuid: 'bad-client', client_type: 'web99' }
  });
  const oversizedStr = 'X'.repeat(1200 * 1024); // ~1.2 MB > default 1MB Fastify limit
  const malOversized = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    body: {
      uuid: `ext-big-${ts}`,
      client_type: 'web2',
      metadata: { blob: oversizedStr }
    },
    timeoutMs: 15000
  });
  reporter.check(
    malJson.status === 400 &&
      malSchema.status === 400 &&
      (malOversized.status === 413 || malOversized.status === 400),
    'Payload malformed JSON, schema ilegal, & oversized (>1MB) ditolak HTTP 400/413',
    `malJson=${malJson.status}, malSchema=${malSchema.status}, oversized=${malOversized.status}`
  );

  // 7. Duplicate Idempotency-Key Paralel 10x + Conflict Test
  console.log('\n--- [2E] Duplicate Idempotency-Key Paralel 10x ---');
  const idemWallet = ethers.Wallet.createRandom();
  const idemUuid = `ext-idem-${ts}`;
  const idemKey = `ext-idem-parallel-${ts}`;
  const { ch: chIdem, signature: sigIdem } = await requestChallengeAndSign({
    wallet: idemWallet,
    uuid: idemUuid,
    docType: 'KTP',
    metadata: { test: 'idem-10x' }
  });
  const idemBody = {
    uuid: idemUuid,
    client_type: 'web3',
    walletAddress: idemWallet.address,
    signature: sigIdem,
    challengeId: chIdem.challengeId,
    nonce: chIdem.nonce,
    expiryTimestamp: chIdem.expiryTimestamp,
    dataHash: chIdem.dataHash,
    docType: chIdem.docType,
    timestamp: chIdem.timestamp,
    metadata: { test: 'idem-10x' }
  };

  const parallelIdem = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
        method: 'POST',
        headers: {
          'Idempotency-Key': idemKey,
          'x-correlation-id': `ext-idem-corr-${idx}-${ts}`
        },
        body: idemBody
      })
    )
  );
  const idem202 = parallelIdem.filter((r) => r.status === 202);
  const uniqueReturnedCorrIds = new Set(idem202.map((r) => r.body?.correlation_id).filter(Boolean));
  const winnerCorrId = [...uniqueReturnedCorrIds][0];

  let idemConfirmedTx = null;
  if (winnerCorrId) {
    const row = await pollAuditConfirmedBlackBox(winnerCorrId, 45000);
    if (row?.status === 'CONFIRMED' && row.txHash) {
      idemConfirmedTx = row.txHash;
    }
  }

  // Conflict: same Idempotency-Key with different payload
  const idemConflict = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idemKey },
    body: { ...idemBody, docType: 'PASPOR' }
  });

  reporter.check(
    idem202.length === 10 &&
      uniqueReturnedCorrIds.size === 1 &&
      Boolean(idemConfirmedTx) &&
      idemConflict.status === 409,
    'Duplicate Idempotency-Key paralel 10x mengembalikan 1 correlation_id & 1 tx on-chain; payload berbeda ditolak 409',
    `202=${idem202.length}/10, uniqueCorr=${uniqueReturnedCorrIds.size}, tx=${idemConfirmedTx}, conflict=${idemConflict.status}`
  );

  // 8. Rate-Limit Burst Melewati Batas (HTTP 429)
  console.log('\n--- [2F] Rate-Limit Burst Test (Mencari HTTP 429) ---');
  const detectedLimit = Number(healthRes.headers['x-ratelimit-limit'] || 0);
  const maxBurst = Number(
    process.env.EXTERNAL_RATE_LIMIT_BURST ||
      (Number.isFinite(detectedLimit) && detectedLimit > 0 ? detectedLimit + 250 : 5300)
  );
  const concurrency = Math.min(250, maxBurst);
  let nextIdx = 0;
  let sentCount = 0;
  let status200Count = 0;
  let status429Count = 0;
  let status5xxCount = 0;
  let retryAfterSec = 0;
  let stopBurst = false;

  async function burstWorker() {
    while (!stopBurst) {
      const idx = nextIdx++;
      if (idx >= maxBurst) break;
      const r = await httpRequest(`${CONFIG.apiUrl}/health`, { timeoutMs: 5000 });
      sentCount++;
      if (r.status === 200) {
        status200Count++;
      } else if (r.status === 429) {
        status429Count++;
        stopBurst = true;
        const ra = Number(r.headers['retry-after'] || r.headers['x-ratelimit-reset'] || 0);
        if (Number.isFinite(ra) && ra > retryAfterSec) retryAfterSec = ra;
      } else if (r.status >= 500 || r.status === 0) {
        status5xxCount++;
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => burstWorker()));

  reporter.check(
    status429Count > 0 && status5xxCount === 0,
    'Rate-limit burst melewati batas memicu HTTP 429 RATE_LIMIT_EXCEEDED tanpa 5xx crash',
    `sent=${sentCount}, 200=${status200Count}, 429=${status429Count}, 5xx=${status5xxCount}`
  );

  // Tunggu window rate-limit pulih agar skrip selanjutnya tidak terkena 429 dari IP klien yang sama
  if (status429Count > 0 && process.env.EXT_SKIP_RL_COOLDOWN !== 'true') {
    const waitMs = Math.min(Math.max((retryAfterSec || 60) * 1000 + 1500, 5000), 65000);
    console.log(`  [Info] Menunggu cooldown rate-limit (${Math.round(waitMs / 1000)}s) hingga /health kembali 200...`);
    const recovered = await waitForCondition(async () => {
      const h = await httpRequest(`${CONFIG.apiUrl}/health`, { timeoutMs: 3000 });
      return h.status === 200;
    }, waitMs, 2000);
    if (!recovered) {
      await sleep(2000);
    }
  }

  reporter.setMetric('web2LatencyMs', calculateLatencyStats(web2Latencies));
  reporter.setMetric('web3LatencyMs', calculateLatencyStats(web3Latencies));
  reporter.setMetric('graphqlLatencyMs', calculateLatencyStats(graphqlLatencies));
  reporter.setMetric('rpcLatencyMs', calculateLatencyStats(rpcLatencies));
  reporter.setMetric('rateLimitBurst', { sentCount, status200Count, status429Count, status5xxCount });

  const summary = reporter.summarize();
  process.exit(summary.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL 02]', err);
  process.exit(1);
});
