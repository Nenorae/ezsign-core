#!/usr/bin/env node
'use strict';

const http = require('node:http');
const path = require('node:path');
const { spawn, execSync } = require('node:child_process');
const amqp = require('amqplib');
const {
  CONFIG,
  TestReporter,
  httpJson,
  rpcCall,
  graphqlQuery,
  makeDbPool,
  waitForCondition,
  sleep,
  checkNonceDrift
} = require('./_common');

function getTxWorkerPids() {
  try {
    const out = execSync('pgrep -f "[n]ode .*tx-worker/src/index.js"', { encoding: 'utf8' }).trim();
    return out ? out.split(/\s+/).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function signalPids(pids, sig) {
  for (const pid of pids) {
    try {
      process.kill(Number(pid), sig);
    } catch {}
  }
}

async function peekAllQueueMessagesAndRequeue(queueName) {
  const conn = await amqp.connect(CONFIG.rabbitmqUrl);
  const items = [];
  try {
    const ch = await conn.createChannel();
    await ch.assertQueue(queueName, { durable: true });
    const rawMsgs = [];
    while (true) {
      const m = await ch.get(queueName, { noAck: false });
      if (!m) break;
      rawMsgs.push(m);
      const raw = m.content.toString('utf8');
      let parsed = null;
      try {
        parsed = JSON.parse(raw);
      } catch {}
      items.push({ raw, parsed, correlationId: parsed?.correlationId || m.properties?.correlationId || null });
    }
    for (const m of rawMsgs) {
      ch.nack(m, false, true);
    }
    await ch.close();
  } finally {
    await conn.close();
  }
  return items;
}

async function main() {
  const reporter = new TestReporter(
    'INTERNAL_01_WEB2_UPSTREAM_AND_PII',
    path.join(__dirname, 'results/01_web2_upstream_and_pii.json')
  );
  const db = makeDbPool();
  const upstreamCalls = [];
  let stubServer = null;
  let mwProc = null;
  let txWorkerPids = [];

  try {
    console.log('=== [01] INTERNAL WEB2 REAL UPSTREAM, IDENTITY MAPPING UPSERT & ZERO-PII ===');
    console.log(`  Downstream RPC     : ${CONFIG.besuRpcUrl}`);
    console.log(`  Downstream GraphQL : ${CONFIG.graphqlUrl}`);

    // 1. Start local real HTTP upstream stub server
    stubServer = http.createServer(async (req, res) => {
      const match = req.url.match(/^\/api\/v1\/users\/([^/]+)\/verify/);
      if (!match) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Unknown route on upstream stub' }));
        return;
      }
      const uuid = decodeURIComponent(match[1]);
      const corr = req.headers['x-correlation-id'] || '';
      upstreamCalls.push({ uuid, correlationId: corr, receivedAt: new Date().toISOString() });

      if (uuid.startsWith('web2-notfound-')) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ valid: false, message: 'UUID tidak terdaftar pada EzSign Web2.' }));
        return;
      }
      if (uuid.startsWith('web2-err500-')) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Simulasi internal server error pada EzSign Web2.' }));
        return;
      }
      if (uuid.startsWith('web2-slow-')) {
        await sleep(350);
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ valid: true, uuid, delayed: true }));
        }
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valid: true, uuid, verifiedBy: 'brutal-web2-stub' }));
    });

    await new Promise((resolve) => stubServer.listen(0, '127.0.0.1', resolve));
    const stubPort = stubServer.address().port;
    const stubBaseUrl = `http://127.0.0.1:${stubPort}/api/v1`;
    console.log(`  Upstream HTTP Stub aktif di: ${stubBaseUrl}`);

    // 2. Spawn dedicated middleware process with MOCK_EZSIGN_API=false
    const mwPort = 3091;
    const mwBaseUrl = `http://127.0.0.1:${mwPort}`;
    const mwLogs = [];
    mwProc = spawn('node', ['middleware/index.js'], {
      cwd: CONFIG.repoRoot,
      env: {
        ...process.env,
        PORT: String(mwPort),
        HOST: '127.0.0.1',
        MOCK_EZSIGN_API: 'false',
        EZSIGN_API_URL: stubBaseUrl,
        EZSIGN_API_TIMEOUT: '150',
        NODE_ENV: 'production'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    mwProc.stdout.on('data', (d) => mwLogs.push(d.toString()));
    mwProc.stderr.on('data', (d) => mwLogs.push(d.toString()));

    const mwReady = await waitForCondition(async () => {
      try {
        const h = await httpJson(`${mwBaseUrl}/health`, { timeoutMs: 1000 });
        return h.status === 200 && h.body?.status === 'UP';
      } catch {
        return false;
      }
    }, 15000, 300);

    reporter.check(mwReady, 'Middleware terisolasi (MOCK_EZSIGN_API=false) aktif di port 3091', mwReady ? '' : mwLogs.join(''));
    if (!mwReady) throw new Error('Middleware child process gagal start');

    const ts = Date.now();

    // (a) 200 Valid E2E + Idempotent Identity Mapping Upsert (diserap dari 04_persistensi_mapping.sh)
    console.log('\n--- (a) Upstream 200 Valid + Idempotent Identity Mapping Upsert ---');
    const validUuid = `web2-valid-${ts}`;
    const validCorr = `p1-w2-valid-${ts}`;
    const resValid = await httpJson(`${mwBaseUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: { 'x-correlation-id': validCorr },
      body: {
        uuid: validUuid,
        client_type: 'web2',
        docType: 'KTP',
        metadata: { source: 'phase1-web2-valid' }
      }
    });
    const resValidRepeat = await httpJson(`${mwBaseUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: { 'x-correlation-id': `${validCorr}-r2` },
      body: {
        uuid: validUuid,
        client_type: 'web2',
        docType: 'KTP',
        metadata: { source: 'phase1-web2-repeat' }
      }
    });
    const mapRow = await db.query(
      `SELECT uuid, user_hash, verification_count FROM ezsign.identity_mappings WHERE uuid = $1`,
      [validUuid]
    );
    const stubHitValid = upstreamCalls.find((c) => c.uuid === validUuid);
    reporter.check(resValid.status === 202, '(a1) Upstream 200 Valid diterima middleware HTTP 202', `status=${resValid.status}, dur=${resValid.durationMs}ms`);
    reporter.check(
      Boolean(stubHitValid && stubHitValid.correlationId === validCorr),
      '(a2) Middleware benar-benar memanggil upstream HTTP (MOCK_EZSIGN_API=false) + propagasi x-correlation-id',
      JSON.stringify(stubHitValid || null)
    );
    reporter.check(
      resValidRepeat.status === 202 &&
        resValid.body?.data?.userHash === resValidRepeat.body?.data?.userHash &&
        mapRow.rowCount === 1 &&
        Number(mapRow.rows[0].verification_count) >= 2,
      '(a2b) Idempotent upsert ezsign.identity_mappings konsisten untuk UUID berulang',
      `hash=${resValid.body?.data?.userHash}, count=${mapRow.rows[0]?.verification_count}`
    );

    const confirmedValid = await waitForCondition(async () => {
      const r = await db.query(
        `SELECT status, tx_hash, block_number FROM ezsign.audit_log_cache WHERE correlation_id = $1`,
        [validCorr]
      );
      return r.rows[0]?.status === 'CONFIRMED' ? r.rows[0] : null;
    }, 35000, 500);
    reporter.check(
      Boolean(confirmedValid && confirmedValid.tx_hash),
      '(a3) Transaksi Web2 valid terproses hingga CONFIRMED di DB',
      confirmedValid ? `tx=${confirmedValid.tx_hash}, block=${confirmedValid.block_number}` : 'timeout'
    );

    if (confirmedValid?.tx_hash) {
      const receipt = await rpcCall('eth_getTransactionReceipt', [confirmedValid.tx_hash]);
      reporter.check(receipt?.status === '0x1', '(a4) Receipt on-chain Besu status === 0x1', `tx=${confirmedValid.tx_hash}`);
      const gqlData = await graphqlQuery(
        `query($c: String!, $t: String!) {
          auditCacheByCorrelationId(correlationId: $c) { status txHash blockNumber }
          auditEventsByTx(txHash: $t) { eventName userHash dataHash }
        }`,
        { c: validCorr, t: confirmedValid.tx_hash }
      );
      reporter.check(
        gqlData?.auditCacheByCorrelationId?.status === 'CONFIRMED' && (gqlData?.auditEventsByTx?.length || 0) > 0,
        '(a5) QrypScan GraphQL mengindeks cache CONFIRMED & event LogSaved',
        JSON.stringify(gqlData)
      );
    }

    // (b) 404 UUID tak terdaftar
    console.log('\n--- (b) Upstream 404 UUID Tak Terdaftar ---');
    const nfUuid = `web2-notfound-${ts}`;
    const nfCorr = `p1-w2-404-${ts}`;
    const res404 = await httpJson(`${mwBaseUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: { 'x-correlation-id': nfCorr },
      body: { uuid: nfUuid, client_type: 'web2', docType: 'KTP' }
    });
    const dbNfCache = await db.query(`SELECT 1 FROM ezsign.audit_log_cache WHERE correlation_id = $1`, [nfCorr]);
    const dbNfMap = await db.query(`SELECT 1 FROM ezsign.identity_mappings WHERE uuid = $1`, [nfUuid]);
    reporter.check(
      res404.status === 400 && res404.body?.error?.code === 'VALIDATION_FAILED',
      '(b1) Upstream 404 ditolak tegas HTTP 400 VALIDATION_FAILED',
      `status=${res404.status}, code=${res404.body?.error?.code}`
    );
    reporter.check(
      dbNfCache.rowCount === 0 && dbNfMap.rowCount === 0,
      '(b2) Upstream 404 tidak masuk antrean / tidak menulis DB',
      `cacheRows=${dbNfCache.rowCount}, mapRows=${dbNfMap.rowCount}`
    );

    // (c) 500 Internal Error
    console.log('\n--- (c) Upstream 500 Internal Server Error ---');
    const e500Uuid = `web2-err500-${ts}`;
    const e500Corr = `p1-w2-500-${ts}`;
    const res500 = await httpJson(`${mwBaseUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: { 'x-correlation-id': e500Corr },
      body: { uuid: e500Uuid, client_type: 'web2', docType: 'KTP' }
    });
    const db500Cache = await db.query(`SELECT 1 FROM ezsign.audit_log_cache WHERE correlation_id = $1`, [e500Corr]);
    const db500Map = await db.query(`SELECT 1 FROM ezsign.identity_mappings WHERE uuid = $1`, [e500Uuid]);
    reporter.check(
      res500.status === 502 && res500.body?.error?.code === 'EXTERNAL_API_ERROR',
      '(c1) Upstream 500 ditolak tegas HTTP 502 EXTERNAL_API_ERROR',
      `status=${res500.status}, code=${res500.body?.error?.code}`
    );
    reporter.check(
      db500Cache.rowCount === 0 && db500Map.rowCount === 0,
      '(c2) Upstream 500 tidak masuk antrean / tidak menulis DB',
      `cacheRows=${db500Cache.rowCount}, mapRows=${db500Map.rowCount}`
    );

    // (d) Latency > 250ms (350ms stub delay vs 150ms timeout)
    console.log('\n--- (d) Upstream Latency > 250ms (Timeout Enforcement) ---');
    const slowUuid = `web2-slow-${ts}`;
    const slowCorr = `p1-w2-slow-${ts}`;
    const resSlow = await httpJson(`${mwBaseUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: { 'x-correlation-id': slowCorr },
      body: { uuid: slowUuid, client_type: 'web2', docType: 'KTP' }
    });
    const dbSlowCache = await db.query(`SELECT 1 FROM ezsign.audit_log_cache WHERE correlation_id = $1`, [slowCorr]);
    const dbSlowMap = await db.query(`SELECT 1 FROM ezsign.identity_mappings WHERE uuid = $1`, [slowUuid]);
    reporter.check(
      resSlow.status === 502 && resSlow.body?.error?.code === 'EXTERNAL_API_ERROR' && resSlow.durationMs < 300,
      '(d1) Latency > 200ms memicu timeout ExternalAPIError HTTP 502 di bawah 300ms',
      `status=${resSlow.status}, code=${resSlow.body?.error?.code}, dur=${resSlow.durationMs}ms`
    );
    reporter.check(
      dbSlowCache.rowCount === 0 && dbSlowMap.rowCount === 0,
      '(d2) Timeout upstream tidak masuk antrean / tidak menulis DB',
      `cacheRows=${dbSlowCache.rowCount}, mapRows=${dbSlowMap.rowCount}`
    );

    // (e) Injeksi NIK/PII mentah di payload (Top-Level & Metadata)
    console.log('\n--- (e) Injeksi NIK/PII Mentah (RabbitMQ / DB / Besu Zero-PII Check) ---');
    txWorkerPids = getTxWorkerPids();
    if (txWorkerPids.length > 0) {
      signalPids(txWorkerPids, 'SIGSTOP');
      await httpJson(`${mwBaseUrl}/api/v1/verify-identity`, {
        method: 'POST',
        headers: { 'x-correlation-id': `p1-w2-warmup-${ts}` },
        body: { uuid: `web2-valid-warmup-${ts}`, client_type: 'web2', docType: 'KTP', metadata: { warmup: true } }
      });
      await sleep(300);
    }

    // e1: PII di top-level fields + string NIK di uuid
    const e1Nik = `3201887766550001`;
    const e1Name = `Agus_TopLevel_PII_${ts}`;
    const e1Uuid = `web2-pii-${e1Nik}-${ts}`;
    const e1Corr = `p1-w2-pii-top-${ts}`;
    const resE1 = await httpJson(`${mwBaseUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: { 'x-correlation-id': e1Corr },
      body: {
        uuid: e1Uuid,
        client_type: 'web2',
        docType: 'KTP',
        nik: e1Nik,
        identityNumber: e1Nik,
        fullName: e1Name,
        metadata: { source: 'brutal-e1-clean-meta' }
      }
    });

    // e2: PII disisipkan di dalam field metadata -> wajib ditolak HTTP 400 VALIDATION_PII_FORBIDDEN
    const e2Nik = `3275998877660002`;
    const e2Name = `Siti_Metadata_PII_${ts}`;
    const e2Uuid = `web2-pii-meta-${ts}`;
    const e2Corr = `p1-w2-pii-meta-${ts}`;
    const resE2 = await httpJson(`${mwBaseUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: { 'x-correlation-id': e2Corr },
      body: {
        uuid: e2Uuid,
        client_type: 'web2',
        docType: 'KTP',
        metadata: {
          nik: e2Nik,
          fullName: e2Name,
          identityNumber: e2Nik
        }
      }
    });

    // e2-nested: PII disisipkan di nested array metadata -> juga wajib ditolak HTTP 400 VALIDATION_PII_FORBIDDEN
    const resE2Nested = await httpJson(`${mwBaseUrl}/api/v1/verify-identity`, {
      method: 'POST',
      headers: { 'x-correlation-id': `p1-w2-pii-nested-${ts}` },
      body: {
        uuid: `web2-pii-nested-${ts}`,
        client_type: 'web2',
        docType: 'KTP',
        metadata: {
          auditContext: [{ ok: true }, { passport_number: 'A9988776', note: `pemegang ${e2Nik}` }]
        }
      }
    });

    await sleep(300);
    const queuedMsgs = await peekAllQueueMessagesAndRequeue(CONFIG.web2Queue);
    signalPids(txWorkerPids, 'SIGCONT');
    txWorkerPids = [];

    const msgE1 = queuedMsgs.find((m) => m.correlationId === e1Corr);
    reporter.check(
      resE1.status === 202 &&
        Boolean(msgE1) &&
        !msgE1.raw.includes(e1Nik) &&
        !msgE1.raw.includes(e1Name) &&
        !msgE1.raw.includes(e1Uuid),
      '(e1) Injeksi PII top-level + UUID-NIK: 0 byte PII mentah di RabbitMQ',
      msgE1 ? `msgLen=${msgE1.raw.length}, userHash=${msgE1.parsed?.userHash}` : 'msgE1 tidak tertangkap'
    );

    const msgE2 = queuedMsgs.find((m) => m.correlationId === e2Corr);
    const dbE2Cache = await db.query(`SELECT 1 FROM ezsign.audit_log_cache WHERE correlation_id = $1`, [e2Corr]);
    const dbE2Map = await db.query(`SELECT 1 FROM ezsign.identity_mappings WHERE uuid = $1`, [e2Uuid]);
    reporter.check(
      resE2.status === 400 &&
        resE2.body?.error?.code === 'VALIDATION_PII_FORBIDDEN' &&
        resE2Nested.status === 400 &&
        resE2Nested.body?.error?.code === 'VALIDATION_PII_FORBIDDEN' &&
        !msgE2 &&
        dbE2Cache.rowCount === 0 &&
        dbE2Map.rowCount === 0,
      '(e2) Injeksi NIK/PII di dalam object/nested metadata ditolak HTTP 400 VALIDATION_PII_FORBIDDEN (0 byte ke RabbitMQ/DB)',
      `e2=${resE2.status}/${resE2.body?.error?.code}, nested=${resE2Nested.status}/${resE2Nested.body?.error?.code}, inQueue=${Boolean(msgE2)}, dbRows=${dbE2Cache.rowCount + dbE2Map.rowCount}`
    );

    const e1Confirmed = await waitForCondition(async () => {
      const r = await db.query(`SELECT status, tx_hash, block_number FROM ezsign.audit_log_cache WHERE correlation_id = $1`, [e1Corr]);
      return r.rows[0]?.status === 'CONFIRMED' ? r.rows[0] : null;
    }, 35000, 500);

    if (e1Confirmed?.tx_hash) {
      const txObj = await rpcCall('eth_getTransactionByHash', [e1Confirmed.tx_hash]);
      const receiptObj = await rpcCall('eth_getTransactionReceipt', [e1Confirmed.tx_hash]);
      const cacheRowRes = await db.query(`SELECT * FROM ezsign.audit_log_cache WHERE correlation_id = $1`, [e1Corr]);
      const eventRowRes = await db.query(`SELECT * FROM public.ezsign_audit_events WHERE LOWER(tx_hash) = LOWER($1)`, [e1Confirmed.tx_hash]);
      const dumpStr = JSON.stringify({
        txInput: txObj?.input,
        receiptLogs: receiptObj?.logs,
        cacheRow: cacheRowRes.rows[0],
        eventRows: eventRowRes.rows
      });
      reporter.check(
        !dumpStr.includes(e1Nik) && !dumpStr.includes(e1Name) && !dumpStr.includes(e1Uuid),
        '(e3) Injeksi PII (e1): 0 byte PII mentah di audit_log_cache, ezsign_audit_events, maupun Besu calldata/logs',
        `tx=${e1Confirmed.tx_hash}`
      );
    } else {
      reporter.check(false, '(e3) Injeksi PII (e1) terkonfirmasi di Besu', 'timeout menunggu CONFIRMED');
    }

    await sleep(1000);
    const drift = await checkNonceDrift();
    reporter.check(drift.inSync && drift.totalDrift === 0, '(f) Zero Nonce Drift pasca uji Web2 upstream', `totalDrift=${drift.totalDrift}`);

    reporter.setMetric('upstreamCallsObserved', upstreamCalls.length);
    reporter.setMetric('latenciesMs', {
      valid200: resValid.durationMs,
      notFound404: res404.durationMs,
      err500: res500.durationMs,
      timeoutSlow: resSlow.durationMs
    });
  } finally {
    if (txWorkerPids.length > 0) signalPids(txWorkerPids, 'SIGCONT');
    if (mwProc && !mwProc.killed) {
      mwProc.kill('SIGTERM');
      await sleep(500);
      if (!mwProc.killed) mwProc.kill('SIGKILL');
    }
    if (stubServer) await new Promise((r) => stubServer.close(r));
    await db.end();
  }

  const summary = reporter.summarize();
  process.exit(summary.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL 01]', err);
  process.exit(1);
});
