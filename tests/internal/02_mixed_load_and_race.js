#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ethers } = require('ethers');
const {
  CONFIG,
  web3Crypto,
  TestReporter,
  httpJson,
  rpcCall,
  makeDbPool,
  waitForCondition,
  sleep,
  getQueueMessageCounts,
  drainQueueMessages,
  publishDirectToQueue,
  checkNonceDrift,
  makeMalleableHighSSignature,
  decodeRecordVerificationCalldata,
  requestChallengeAndSign,
  calculatePercentiles
} = require('./_common');

async function main() {
  const reporter = new TestReporter(
    'INTERNAL_02_MIXED_LOAD_AND_RACE',
    path.join(__dirname, 'results/02_mixed_load_and_race.json')
  );
  const db = makeDbPool();

  try {
    const TOTAL_WEB2 = Number(process.env.LOAD_WEB2 || 500);
    const TOTAL_WEB3 = Number(process.env.LOAD_WEB3 || 500);
    const TOTAL_HTTP_POISON = 25;
    const TOTAL_QUEUE_POISON = 25;
    const CONCURRENCY = Number(process.env.LOAD_CONCURRENCY || 60);
    const TOTAL_VALID = TOTAL_WEB2 + TOTAL_WEB3;

    console.log(
      `=== [02] INTERNAL MIXED LOAD & RACE TEST (${TOTAL_WEB2} Web2 + ${TOTAL_WEB3} Web3 + 50 Poison @ Concurrency ${CONCURRENCY}) ===`
    );
    console.log(`  API Target : ${CONFIG.middlewareUrl}`);
    console.log(`  RPC Target : ${CONFIG.besuRpcUrl}`);

    // Clear DLQs & capture tx-worker.log byte offset
    await drainQueueMessages(CONFIG.web2Dlq);
    await drainQueueMessages(CONFIG.web3Dlq);
    const txWorkerLogPath = path.join(CONFIG.repoRoot, 'tx-worker.log');
    const logOffsetBefore = fs.existsSync(txWorkerLogPath) ? fs.statSync(txWorkerLogPath).size : 0;

    const ts = Date.now();
    const validCorrIds = [];
    const web3Records = [];
    const queuePoisonCorrIds = [];
    const tasks = [];

    const wallets = Array.from({ length: TOTAL_WEB3 }, () => ethers.Wallet.createRandom());
    const attackerWallet = ethers.Wallet.createRandom();

    for (let i = 0; i < TOTAL_WEB2; i++) {
      const corrId = `p1-load-w2-${i}-${ts}`;
      validCorrIds.push(corrId);
      tasks.push({ kind: 'web2', idx: i, corrId, uuid: `p1-load-w2-${i}-${ts}` });
    }
    for (let i = 0; i < TOTAL_WEB3; i++) {
      const corrId = `p1-load-w3-${i}-${ts}`;
      validCorrIds.push(corrId);
      tasks.push({ kind: 'web3', idx: i, corrId, uuid: `p1-load-w3-${i}-${ts}`, wallet: wallets[i] });
    }
    for (let i = 0; i < TOTAL_HTTP_POISON; i++) {
      tasks.push({ kind: 'http_poison', idx: i, corrId: `p1-load-hp-${i}-${ts}` });
    }
    for (let i = 0; i < TOTAL_QUEUE_POISON; i++) {
      const corrId = `p1-load-qp-${i}-${ts}`;
      queuePoisonCorrIds.push(corrId);
      tasks.push({ kind: 'queue_poison', idx: i, corrId });
    }

    // Fisher-Yates shuffle agar 500 Web2 + 500 Web3 + 50 Racun tercampur acak
    for (let i = tasks.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [tasks[i], tasks[j]] = [tasks[j], tasks[i]];
    }

    const web2Latencies = [];
    const web3Latencies = [];
    let web2Http202 = 0;
    let web3Http202 = 0;
    let httpPoisonRejected = 0;
    const httpUnexpectedFailures = [];
    let queuePoisonInjected = 0;

    const domain = web3Crypto.buildEip712Domain({
      name: CONFIG.contractName,
      version: CONFIG.contractVersion,
      chainId: CONFIG.chainId,
      verifyingContract: CONFIG.smartContractAddress
    });

    let cursor = 0;
    const tLoadStart = performance.now();

    async function runTask(task) {
      if (task.kind === 'web2') {
        const res = await httpJson(`${CONFIG.middlewareUrl}/api/v1/verify-identity`, {
          method: 'POST',
          headers: { 'x-correlation-id': task.corrId },
          body: {
            uuid: task.uuid,
            client_type: 'web2',
            docType: 'KTP',
            metadata: { load: 'mixed', idx: task.idx }
          },
          timeoutMs: 20000
        });
        web2Latencies.push(res.durationMs);
        if (res.status === 202) web2Http202++;
        else httpUnexpectedFailures.push({ kind: 'web2', corrId: task.corrId, status: res.status, body: res.body });
      } else if (task.kind === 'web3') {
        const t0 = performance.now();
        const metadata = { load: 'mixed', idx: task.idx };
        const { ch, signature } = await requestChallengeAndSign({
          wallet: task.wallet,
          uuid: task.uuid,
          docType: 'PASPOR',
          metadata
        });
        const res = await httpJson(`${CONFIG.middlewareUrl}/api/v1/verify-identity`, {
          method: 'POST',
          headers: {
            'x-correlation-id': task.corrId,
            'Idempotency-Key': `p1-load-idem-${task.idx}-${ts}`
          },
          body: {
            uuid: task.uuid,
            client_type: 'web3',
            walletAddress: task.wallet.address,
            signature,
            challengeId: ch.challengeId,
            nonce: ch.nonce,
            expiryTimestamp: ch.expiryTimestamp,
            dataHash: ch.dataHash,
            docType: ch.docType,
            timestamp: ch.timestamp,
            metadata
          },
          timeoutMs: 20000
        });
        web3Latencies.push(Math.round((performance.now() - t0) * 100) / 100);
        if (res.status === 202) {
          web3Http202++;
          web3Records.push({ corrId: task.corrId, walletAddress: task.wallet.address });
        } else {
          httpUnexpectedFailures.push({ kind: 'web3', corrId: task.corrId, status: res.status, body: res.body });
        }
      } else if (task.kind === 'http_poison') {
        const mode = task.idx % 4;
        const uuid = `p1-hp-${task.idx}-${ts}`;
        const owner = ethers.Wallet.createRandom();
        const chRes = await httpJson(`${CONFIG.middlewareUrl}/api/v1/web3/challenge`, {
          method: 'POST',
          body: { uuid, walletAddress: owner.address, docType: 'KTP', metadata: { hp: task.idx } }
        });
        const ch = chRes.body.data;
        let sig = '0x';
        let docType = 'KTP';
        if (mode === 0) sig = '0x';
        else if (mode === 1) sig = await attackerWallet.signTypedData(ch.domain, ch.types, ch.message);
        else if (mode === 2) sig = makeMalleableHighSSignature(ch.digest, owner);
        else {
          sig = await owner.signTypedData(ch.domain, ch.types, ch.message);
          docType = 'TAMPERED_PASPOR';
        }
        const res = await httpJson(`${CONFIG.middlewareUrl}/api/v1/verify-identity`, {
          method: 'POST',
          headers: { 'x-correlation-id': task.corrId },
          body: {
            uuid,
            client_type: 'web3',
            walletAddress: owner.address,
            signature: sig,
            challengeId: ch.challengeId,
            nonce: ch.nonce,
            expiryTimestamp: ch.expiryTimestamp,
            docType,
            timestamp: ch.timestamp,
            metadata: { hp: task.idx }
          },
          timeoutMs: 20000
        });
        if (res.status >= 400 && res.status < 500) httpPoisonRejected++;
      } else if (task.kind === 'queue_poison') {
        // Serap 4 kasus DirectQueue poison dari 02_brutal_web3_crypto_attacks.js:
        // 0: '0x', 1: signer spoofing, 2: High-S malleability, 3: expired timestamp
        const nowSec = Math.floor(Date.now() / 1000);
        const uHash = ethers.keccak256(ethers.toUtf8Bytes(task.corrId));
        const dHash = web3Crypto.computeCanonicalDataHash({ userHash: uHash, docType: 'KTP', timestamp: nowSec, metadata: {} });
        const targetOwner = ethers.Wallet.createRandom();
        const nonce = String(880000000 + (ts % 100000) + task.idx);
        const mode = task.idx % 4;
        const exp = mode === 3 ? nowSec - 60 : nowSec + 600;
        let badSig = '0x';
        if (mode === 1) {
          badSig = await attackerWallet.signTypedData(domain, web3Crypto.EIP712_TYPES, {
            userHash: uHash,
            dataHash: dHash,
            nonce,
            expiryTimestamp: exp,
            guarantor: CONFIG.guarantorAddress
          });
        } else if (mode === 2) {
          const digest = web3Crypto.computeVerificationDigest({
            domain,
            payload: { userHash: uHash, dataHash: dHash, nonce, expiryTimestamp: exp, guarantor: CONFIG.guarantorAddress }
          });
          badSig = makeMalleableHighSSignature(digest, targetOwner);
        } else if (mode === 3) {
          badSig = await targetOwner.signTypedData(domain, web3Crypto.EIP712_TYPES, {
            userHash: uHash,
            dataHash: dHash,
            nonce,
            expiryTimestamp: exp,
            guarantor: CONFIG.guarantorAddress
          });
        }
        await db.query(
          `INSERT INTO ezsign.audit_log_cache (user_hash, correlation_id, status, client_type, target_queue)
           VALUES ($1, $2, 'QUEUED', 'web3', $3) ON CONFLICT (correlation_id) DO NOTHING`,
          [uHash, task.corrId, CONFIG.web3Queue]
        );
        await publishDirectToQueue(
          CONFIG.web3Queue,
          {
            userHash: uHash,
            docType: 'KTP',
            timestamp: nowSec,
            metadata: {},
            correlationId: task.corrId,
            clientType: 'web3',
            walletAddress: targetOwner.address,
            signature: badSig,
            dataHash: dHash,
            dataHashMode: 'canonical',
            nonce,
            expiryTimestamp: exp,
            guarantor: CONFIG.guarantorAddress
          },
          { correlationId: task.corrId, headers: { correlationId: task.corrId, clientType: 'web3' } }
        );
        queuePoisonInjected++;
      }
    }

    async function workerLoop() {
      while (true) {
        const idx = cursor++;
        if (idx >= tasks.length) break;
        await runTask(tasks[idx]);
      }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, () => workerLoop()));
    const httpElapsedMs = Math.round(performance.now() - tLoadStart);

    console.log(
      `  HTTP & Queue dispatch selesai dalam ${httpElapsedMs} ms (Web2=${web2Http202}/${TOTAL_WEB2}, Web3=${web3Http202}/${TOTAL_WEB3}, HttpPoisonRej=${httpPoisonRejected}/${TOTAL_HTTP_POISON}, QueuePoison=${queuePoisonInjected}/${TOTAL_QUEUE_POISON})`
    );
    if (httpUnexpectedFailures.length > 0) {
      console.log('  Sample HTTP failures:', JSON.stringify(httpUnexpectedFailures.slice(0, 3)));
    }

    reporter.check(
      web2Http202 === TOTAL_WEB2 && web3Http202 === TOTAL_WEB3,
      `${TOTAL_VALID}/${TOTAL_VALID} request valid (${TOTAL_WEB2} Web2 + ${TOTAL_WEB3} Web3) diterima HTTP 202`,
      `web2=${web2Http202}/${TOTAL_WEB2}, web3=${web3Http202}/${TOTAL_WEB3}`
    );
    reporter.check(
      httpPoisonRejected === TOTAL_HTTP_POISON,
      `${TOTAL_HTTP_POISON}/${TOTAL_HTTP_POISON} racun HTTP di tengah beban ditolak 4xx`,
      `${httpPoisonRejected}/${TOTAL_HTTP_POISON}`
    );

    const drainTimeoutMs = Number(process.env.LOAD_DRAIN_TIMEOUT_MS || 720000);
    console.log(`  Menunggu TX-Worker & Besu menuntaskan seluruh ${TOTAL_VALID} transaksi valid + isolasi ${TOTAL_QUEUE_POISON} racun antrean (timeout ${drainTimeoutMs / 1000}s)...`);
    const tDrainStart = performance.now();
    let lastLoggedBucket = -1;
    let emptyMempoolStreak = 0;
    const drainResult = await waitForCondition(async () => {
      const qCounts = await getQueueMessageCounts([CONFIG.web2Queue, CONFIG.web3Queue]);
      const validStats = await db.query(
        `SELECT status, count(*)::int AS cnt FROM ezsign.audit_log_cache
         WHERE correlation_id = ANY($1::text[]) GROUP BY status`,
        [validCorrIds]
      );
      const map = Object.fromEntries(validStats.rows.map((r) => [r.status, r.cnt]));
      const confirmed = map.CONFIRMED || 0;
      const failed = map.FAILED || 0;
      const elapsedS = Math.round((performance.now() - tDrainStart) / 1000);

      let inMempoolTotal = -1;
      if (qCounts[CONFIG.web2Queue] === 0 && qCounts[CONFIG.web3Queue] === 0) {
        const driftSnap = await checkNonceDrift();
        inMempoolTotal = driftSnap.details.reduce((acc, d) => acc + Math.max(0, d.pendingNonce - d.latestNonce), 0);
        if (inMempoolTotal === 0) emptyMempoolStreak++;
        else emptyMempoolStreak = 0;
      } else {
        emptyMempoolStreak = 0;
      }

      const bucket = Math.floor(elapsedS / 15);
      if (bucket > lastLoggedBucket) {
        lastLoggedBucket = bucket;
        console.log(
          `    [${elapsedS}s] Queues(w2=${qCounts[CONFIG.web2Queue]}, w3=${qCounts[CONFIG.web3Queue]}) | MempoolPending=${inMempoolTotal} | Valid(CONFIRMED=${confirmed}, SUBMITTED=${map.SUBMITTED || 0}, QUEUED=${map.QUEUED || 0}, FAILED=${failed})`
        );
      }

      if (
        qCounts[CONFIG.web2Queue] === 0 &&
        qCounts[CONFIG.web3Queue] === 0 &&
        confirmed + failed === TOTAL_VALID
      ) {
        return { confirmed, failed, map, mempoolEmptyStop: false };
      }

      if (emptyMempoolStreak >= 10 && elapsedS >= 30) {
        return { confirmed, failed, map, mempoolEmptyStop: true };
      }
      return null;
    }, drainTimeoutMs, 2000);

    const endToEndMs = Math.round(performance.now() - tLoadStart);

    const validRowsRes = await db.query(
      `SELECT correlation_id, status, tx_hash, block_number, error_message
       FROM ezsign.audit_log_cache WHERE correlation_id = ANY($1::text[])`,
      [validCorrIds]
    );
    const validConfirmedRows = validRowsRes.rows.filter((r) => r.status === 'CONFIRMED' && r.tx_hash);
    const stuckSubmittedRows = validRowsRes.rows.filter((r) => r.status === 'SUBMITTED');
    let evictedFromMempoolCount = 0;
    for (const sr of stuckSubmittedRows.slice(0, 60)) {
      if (sr.tx_hash) {
        const rpcTx = await rpcCall('eth_getTransactionByHash', [sr.tx_hash]);
        if (!rpcTx) evictedFromMempoolCount++;
      }
    }

    reporter.check(
      Boolean(drainResult) && validConfirmedRows.length === TOTAL_VALID,
      `${TOTAL_VALID}/${TOTAL_VALID} transaksi valid berstatus CONFIRMED di ezsign.audit_log_cache`,
      `confirmed=${validConfirmedRows.length}/${TOTAL_VALID}, submittedStuck=${stuckSubmittedRows.length}, rpcTxNullSample=${evictedFromMempoolCount}/${Math.min(60, stuckSubmittedRows.length)}`
    );

    let minedSuccessCount = 0;
    let receiptConcIdx = 0;
    await Promise.all(
      Array.from({ length: 20 }, async () => {
        while (true) {
          const i = receiptConcIdx++;
          if (i >= validConfirmedRows.length) break;
          const r = await rpcCall('eth_getTransactionReceipt', [validConfirmedRows[i].tx_hash]);
          if (r?.status === '0x1') minedSuccessCount++;
        }
      })
    );
    reporter.check(
      minedSuccessCount === TOTAL_VALID,
      `${TOTAL_VALID}/${TOTAL_VALID} transaksi valid mined status === 0x1 di Besu`,
      `${minedSuccessCount}/${TOTAL_VALID}`
    );

    const web3RowMap = new Map(validConfirmedRows.map((r) => [r.correlation_id, r]));
    let web3OraclePass = 0;
    const sampleSize = Math.min(25, web3Records.length);
    for (let i = 0; i < sampleSize; i++) {
      const rec = web3Records[i];
      const row = web3RowMap.get(rec.corrId);
      if (!row?.tx_hash) continue;
      const tx = await rpcCall('eth_getTransactionByHash', [row.tx_hash]);
      const decoded = decodeRecordVerificationCalldata(tx.input);
      if (decoded.recoveredClient.toLowerCase() === rec.walletAddress.toLowerCase()) {
        web3OraclePass++;
      }
    }
    reporter.check(
      web3OraclePass === sampleSize && sampleSize === Math.min(25, TOTAL_WEB3),
      `Audit kriptografi ${sampleSize}/${sampleSize} sampel Web3 di tengah beban: ecrecover calldata === wallet klien asli`,
      `${web3OraclePass}/${sampleSize}`
    );

    const poisonDbRes = await db.query(
      `SELECT correlation_id, status, error_stage, tx_hash FROM ezsign.audit_log_cache
       WHERE correlation_id = ANY($1::text[])`,
      [queuePoisonCorrIds]
    );
    const poisonFailedCount = poisonDbRes.rows.filter(
      (r) => r.status === 'FAILED' && r.error_stage === 'WORKER_ABI_ENCODE' && !r.tx_hash
    ).length;
    await sleep(500);
    const dlqMsgs = await drainQueueMessages(CONFIG.web3Dlq);
    const dlqIds = new Set(dlqMsgs.map((m) => m.correlationId));
    const dlqMatched = queuePoisonCorrIds.filter((id) => dlqIds.has(id)).length;

    reporter.check(
      poisonFailedCount === TOTAL_QUEUE_POISON && dlqMatched === TOTAL_QUEUE_POISON,
      `25/25 racun antrean (0x, spoof, high-s, expired) terisolasi ke FAILED (WORKER_ABI_ENCODE) & ${CONFIG.web3Dlq} tanpa memblokir antrean`,
      `dbFailed=${poisonFailedCount}/${TOTAL_QUEUE_POISON}, dlqMatched=${dlqMatched}/${TOTAL_QUEUE_POISON}`
    );

    let nonceTooLowCount = 0;
    let gapResolverInjectCount = 0;
    if (fs.existsSync(txWorkerLogPath)) {
      const fd = fs.openSync(txWorkerLogPath, 'r');
      const sizeNow = fs.fstatSync(fd).size;
      const deltaLen = Math.max(0, sizeNow - logOffsetBefore);
      const buf = Buffer.alloc(deltaLen);
      fs.readSync(fd, buf, 0, deltaLen, logOffsetBefore);
      fs.closeSync(fd);
      const rawDelta = buf.toString('utf8');
      const deltaText = rawDelta.toLowerCase();
      const matches = deltaText.match(/nonce too low/g);
      nonceTooLowCount = matches ? matches.length : 0;
      const gapMatches = rawDelta.match(/Successfully injected empty transaction/g);
      gapResolverInjectCount = gapMatches ? gapMatches.length : 0;
    }
    reporter.setMetric('gapResolverEmptyTxInjections', gapResolverInjectCount);
    reporter.setMetric('confirmedValidCount', validConfirmedRows.length);
    reporter.setMetric('stuckSubmittedCount', stuckSubmittedRows.length);
    reporter.check(nonceTooLowCount === 0, `0 error 'nonce too low' di log TX-Worker selama beban`, `count=${nonceTooLowCount}`);
    reporter.check(
      gapResolverInjectCount === 0,
      `0 injeksi empty-tx palsu oleh GapResolver selama antrean mempool sehat`,
      `gapResolverEmptyTxInjections=${gapResolverInjectCount}`
    );

    const drift = await checkNonceDrift();
    reporter.check(
      drift.inSync && drift.totalDrift === 0,
      `0 Nonce Drift di seluruh ${CONFIG.walletPool.length} wallet pool pasca beban campuran`,
      `totalDrift=${drift.totalDrift}`
    );

    reporter.setMetric('concurrency', CONCURRENCY);
    reporter.setMetric('httpDispatchDurationMs', httpElapsedMs);
    reporter.setMetric('totalEndToEndMs', endToEndMs);
    reporter.setMetric('throughputHttpReqPerSec', Math.round(((TOTAL_VALID + TOTAL_HTTP_POISON) / (httpElapsedMs / 1000)) * 100) / 100);
    reporter.setMetric('throughputOnChainTxPerSec', Math.round((TOTAL_VALID / (endToEndMs / 1000)) * 100) / 100);
    reporter.setMetric('web2HttpLatencyMs', calculatePercentiles(web2Latencies));
    reporter.setMetric('web3ChallengeSignVerifyLatencyMs', calculatePercentiles(web3Latencies));
  } finally {
    await db.end();
  }

  const summary = reporter.summarize();
  process.exit(summary.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL 02]', err);
  process.exit(1);
});
