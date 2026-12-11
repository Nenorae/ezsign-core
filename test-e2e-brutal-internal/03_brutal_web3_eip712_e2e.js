#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { ethers } = require('ethers');
const {
  CONFIG,
  CONTRACT_IFACE,
  TestReporter,
  httpJson,
  rpcCall,
  graphqlQuery,
  makeDbPool,
  waitForCondition,
  checkNonceDrift,
  decodeRecordVerificationCalldata,
  requestChallengeAndSign,
  calculatePercentiles
} = require('./_common');

async function main() {
  const reporter = new TestReporter(
    'FASE_1_03_BRUTAL_WEB3_EIP712_E2E',
    path.join(__dirname, 'results/03_brutal_web3_eip712_e2e.json')
  );
  const db = makeDbPool();

  try {
    const WALLET_COUNT = 20;
    console.log(`=== [03] BRUTAL WEB3 EIP-712 E2E AUTENTIK (${WALLET_COUNT} DOMPET INDEPENDEN) ===`);
    const ts = Date.now();
    const wallets = Array.from({ length: WALLET_COUNT }, () => ethers.Wallet.createRandom());
    const submitted = [];
    const httpLatencies = [];

    // 1. Kirim 20 challenge + sign EIP-712 lokal + POST /verify-identity
    for (let i = 0; i < WALLET_COUNT; i++) {
      const wallet = wallets[i];
      const uuid = `p1-w3-e2e-${i}-${ts}`;
      const corrId = `p1-w3-e2e-${i}-${ts}`;
      const metadata = { source: 'phase1-e2e', walletIdx: i, scheme: 'EIP-712' };

      const { ch, signature } = await requestChallengeAndSign({
        wallet,
        uuid,
        docType: i % 2 === 0 ? 'PASPOR' : 'KTP',
        metadata
      });

      const res = await httpJson(`${CONFIG.middlewareUrl}/api/v1/verify-identity`, {
        method: 'POST',
        headers: {
          'x-correlation-id': corrId,
          'Idempotency-Key': `p1-e2e-idem-${i}-${ts}`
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
      httpLatencies.push(res.durationMs);

      submitted.push({
        idx: i,
        walletAddress: wallet.address,
        uuid,
        corrId,
        challenge: ch,
        clientSignature: signature,
        httpStatus: res.status
      });
    }

    const accepted202 = submitted.filter((s) => s.httpStatus === 202).length;
    reporter.check(
      accepted202 === WALLET_COUNT,
      `20/20 request Web3 EIP-712 diterima Middleware HTTP 202`,
      `accepted=${accepted202}/${WALLET_COUNT}`
    );

    // 2. Tunggu seluruh 20 transaksi CONFIRMED di ezsign.audit_log_cache
    const corrIds = submitted.map((s) => s.corrId);
    const dbRows = await waitForCondition(async () => {
      const r = await db.query(
        `SELECT correlation_id, user_hash, status, tx_hash, block_number, error_message
         FROM ezsign.audit_log_cache WHERE correlation_id = ANY($1::text[])`,
        [corrIds]
      );
      if (r.rowCount < WALLET_COUNT) return null;
      const done = r.rows.every((row) => row.status === 'CONFIRMED' || row.status === 'FAILED');
      return done ? r.rows : null;
    }, 60000, 500);

    const confirmedCount = (dbRows || []).filter((r) => r.status === 'CONFIRMED').length;
    reporter.check(
      confirmedCount === WALLET_COUNT,
      `20/20 transaksi Web3 mencapai status CONFIRMED di ezsign.audit_log_cache`,
      `confirmed=${confirmedCount}/${WALLET_COUNT}`
    );

    // 3. Oracle Kriptografi On-Chain & Verifikasi QrypScan DB + GraphQL untuk 20/20 transaksi
    const dbByCorr = new Map((dbRows || []).map((r) => [r.correlation_id, r]));
    let receiptPass = 0;
    let calldataSignerPass = 0;
    let guarantorPass = 0;
    let logSavedEventPass = 0;
    let dbEventPass = 0;
    let graphqlPass = 0;
    const mismatchDetails = [];

    for (const item of submitted) {
      const row = dbByCorr.get(item.corrId);
      if (!row?.tx_hash) {
        mismatchDetails.push({ idx: item.idx, reason: 'missing tx_hash' });
        continue;
      }

      const [tx, receipt] = await Promise.all([
        rpcCall('eth_getTransactionByHash', [row.tx_hash]),
        rpcCall('eth_getTransactionReceipt', [row.tx_hash])
      ]);

      if (receipt?.status === '0x1') receiptPass++;
      else mismatchDetails.push({ idx: item.idx, tx: row.tx_hash, reason: `receipt status=${receipt?.status}` });

      try {
        const decoded = decodeRecordVerificationCalldata(tx.input);
        if (decoded.recoveredClient.toLowerCase() === item.walletAddress.toLowerCase()) {
          calldataSignerPass++;
        } else {
          mismatchDetails.push({
            idx: item.idx,
            tx: row.tx_hash,
            reason: `ecrecover=${decoded.recoveredClient} != wallet=${item.walletAddress}`
          });
        }
        if (decoded.recoveredGuarantor.toLowerCase() === CONFIG.guarantorAddress.toLowerCase()) {
          guarantorPass++;
        }
      } catch (err) {
        mismatchDetails.push({ idx: item.idx, tx: row.tx_hash, reason: `decode error: ${err.message}` });
      }

      // Cek LogSaved di receipt logs
      let hasLogSaved = false;
      for (const lg of receipt?.logs || []) {
        try {
          const parsed = CONTRACT_IFACE.parseLog({ topics: lg.topics, data: lg.data });
          if (parsed?.name === 'LogSaved' && parsed.args.nonce.toString() === String(item.challenge.nonce)) {
            hasLogSaved = true;
            break;
          }
        } catch {}
      }
      if (hasLogSaved) logSavedEventPass++;

      // Cek DB public.ezsign_audit_events
      const evRes = await db.query(
        `SELECT event_name, user_hash, data_hash, nonce FROM public.ezsign_audit_events WHERE LOWER(tx_hash) = LOWER($1) AND event_name = 'LogSaved'`,
        [row.tx_hash]
      );
      if (evRes.rowCount > 0 && String(evRes.rows[0].nonce) === String(item.challenge.nonce)) {
        dbEventPass++;
      }

      // Cek QrypScan GraphQL
      const gql = await graphqlQuery(
        `query($c: String!, $t: String!) {
          auditCacheByCorrelationId(correlationId: $c) { status txHash blockNumber }
          auditEventsByTx(txHash: $t) { eventName userHash dataHash nonce }
        }`,
        { c: item.corrId, t: row.tx_hash }
      );
      const hasGqlEvent = (gql?.auditEventsByTx || []).some((e) => e.eventName === 'LogSaved');
      if (gql?.auditCacheByCorrelationId?.status === 'CONFIRMED' && hasGqlEvent) {
        graphqlPass++;
      }
    }

    reporter.check(receiptPass === WALLET_COUNT, `20/20 receipt on-chain Besu status === 0x1`, `${receiptPass}/${WALLET_COUNT}`);
    reporter.check(
      calldataSignerPass === WALLET_COUNT,
      `ORACLE KRIPTOGRAFI: 20/20 dekode calldata ecrecover(digest, clientSignature) === walletKlienAsli`,
      mismatchDetails.length ? JSON.stringify(mismatchDetails.slice(0, 3)) : `${calldataSignerPass}/${WALLET_COUNT}`
    );
    reporter.check(guarantorPass === WALLET_COUNT, `20/20 dekode calldata guarantorSignature cocok dengan GUARANTOR_ADDRESS`, `${guarantorPass}/${WALLET_COUNT}`);
    reporter.check(logSavedEventPass === WALLET_COUNT, `20/20 receipt log memuat event LogSaved dengan nonce cocok`, `${logSavedEventPass}/${WALLET_COUNT}`);
    reporter.check(dbEventPass === WALLET_COUNT, `20/20 event LogSaved terindeks di public.ezsign_audit_events`, `${dbEventPass}/${WALLET_COUNT}`);
    reporter.check(graphqlPass === WALLET_COUNT, `20/20 terverifikasi via QrypScan GraphQL (auditCacheByCorrelationId + auditEventsByTx)`, `${graphqlPass}/${WALLET_COUNT}`);

    const drift = await checkNonceDrift();
    reporter.check(drift.inSync && drift.totalDrift === 0, `Zero Nonce Drift di 10 wallet pool`, `totalDrift=${drift.totalDrift}`);

    reporter.setMetric('httpLatencyMs', calculatePercentiles(httpLatencies));
    reporter.setMetric('walletCount', WALLET_COUNT);
    reporter.setMetric('txHashesSample', submitted.slice(0, 3).map((s) => dbByCorr.get(s.corrId)?.tx_hash));
  } finally {
    await db.end();
  }

  const summary = reporter.summarize();
  process.exit(summary.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL 03]', err);
  process.exit(1);
});
