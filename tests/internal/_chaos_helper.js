#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { ethers } = require('ethers');
const redis = require('redis');
const {
  CONFIG,
  httpJson,
  rpcCall,
  graphqlQuery,
  makeDbPool,
  waitForCondition,
  drainQueueMessages,
  getQueueMessageCounts,
  checkNonceDrift,
  requestChallengeAndSign
} = require('./_common');

const STATE_FILE = path.join(__dirname, 'results/03_chaos_state.json');

function loadState() {
  if (!fs.existsSync(STATE_FILE)) return {};
  return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
}

function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

async function sendBatch(count, prefix) {
  const halfWeb2 = Math.ceil(count / 2);
  const ts = Date.now();
  const corrIds = [];
  const tasks = [];

  for (let i = 0; i < count; i++) {
    const corrId = `${prefix}-${i}-${ts}`;
    corrIds.push(corrId);
    if (i < halfWeb2) {
      tasks.push(
        httpJson(`${CONFIG.middlewareUrl}/api/v1/verify-identity`, {
          method: 'POST',
          headers: { 'x-correlation-id': corrId },
          body: { uuid: `${prefix}-w2-${i}-${ts}`, client_type: 'web2', docType: 'KTP', metadata: { chaos: prefix, i } },
          timeoutMs: 12000
        }).then((r) => ({ corrId, status: r.status, type: 'web2' }))
      );
    } else {
      const wallet = ethers.Wallet.createRandom();
      const uuid = `${prefix}-w3-${i}-${ts}`;
      const metadata = { chaos: prefix, i };
      tasks.push(
        requestChallengeAndSign({ wallet, uuid, docType: 'PASPOR', metadata }).then(async ({ ch, signature }) => {
          const r = await httpJson(`${CONFIG.middlewareUrl}/api/v1/verify-identity`, {
            method: 'POST',
            headers: { 'x-correlation-id': corrId, 'Idempotency-Key': `idem-${corrId}` },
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
            },
            timeoutMs: 12000
          });
          return { corrId, status: r.status, type: 'web3' };
        })
      );
    }
  }

  const results = await Promise.all(tasks);
  const accepted = results.filter((r) => r.status === 202).length;
  const state = loadState();
  state[prefix] = { corrIds, accepted, total: count, sentAt: new Date().toISOString() };
  saveState(state);
  console.log(JSON.stringify({ prefix, accepted, total: count, corrIds }));
  if (accepted !== count) process.exit(2);
}

async function verifyBatchConfirmed(prefix, timeoutMs = 60000) {
  const state = loadState();
  const entry = state[prefix];
  if (!entry) throw new Error(`State untuk prefix ${prefix} tidak ditemukan`);
  const db = makeDbPool();
  try {
    const done = await waitForCondition(async () => {
      const r = await db.query(
        `SELECT correlation_id, user_hash, status, tx_hash, block_number, error_message
         FROM ezsign.audit_log_cache WHERE correlation_id = ANY($1::text[])`,
        [entry.corrIds]
      );
      if (r.rowCount < entry.corrIds.length) return null;
      return r.rows.every((x) => x.status === 'CONFIRMED' || x.status === 'FAILED') ? r.rows : null;
    }, timeoutMs, 500);

    let rows = done;
    if (!rows) {
      const snap = await db.query(
        `SELECT correlation_id, user_hash, status, tx_hash, block_number, error_message
         FROM ezsign.audit_log_cache WHERE correlation_id = ANY($1::text[])`,
        [entry.corrIds]
      );
      rows = snap.rows;
    }
    const confirmedRows = rows.filter((x) => x.status === 'CONFIRMED' && x.tx_hash);
    let receiptOk = 0;
    let duplicateEvents = 0;

    for (const row of confirmedRows) {
      const rec = await rpcCall('eth_getTransactionReceipt', [row.tx_hash]);
      if (rec?.status === '0x1') receiptOk++;
      const evRes = await db.query(
        `SELECT count(*)::int AS cnt FROM public.ezsign_audit_events WHERE user_hash = $1 AND event_name = 'LogSaved'`,
        [row.user_hash]
      );
      if ((evRes.rows[0]?.cnt || 0) > 1) duplicateEvents++;
    }

    const qCounts = await getQueueMessageCounts([CONFIG.web2Queue, CONFIG.web3Queue, CONFIG.web2Dlq, CONFIG.web3Dlq]);
    const out = {
      prefix,
      expected: entry.corrIds.length,
      foundInDb: rows.length,
      confirmed: confirmedRows.length,
      failed: rows.filter((x) => x.status === 'FAILED').length,
      receiptOk,
      duplicateEvents,
      queues: qCounts,
      ok: confirmedRows.length === entry.corrIds.length && receiptOk === entry.corrIds.length && duplicateEvents === 0
    };
    console.log(JSON.stringify(out));
    if (!out.ok) process.exit(1);
  } finally {
    await db.end();
  }
}

async function main() {
  const cmd = process.argv[2];
  if (cmd === 'clear_dlq') {
    await drainQueueMessages(CONFIG.web2Dlq);
    await drainQueueMessages(CONFIG.web3Dlq);
    console.log('DLQ cleared');
  } else if (cmd === 'block_info') {
    const [blockHex, peerHex] = await Promise.all([rpcCall('eth_blockNumber'), rpcCall('net_peerCount')]);
    console.log(JSON.stringify({ blockNumber: parseInt(blockHex, 16), peerCount: parseInt(peerHex, 16) }));
  } else if (cmd === 'send') {
    await sendBatch(Number(process.argv[3] || 10), process.argv[4] || 'chaos');
  } else if (cmd === 'verify_batch') {
    await verifyBatchConfirmed(process.argv[3], Number(process.argv[4] || 60000));
  } else if (cmd === 'check_drift') {
    const d = await checkNonceDrift();
    console.log(JSON.stringify({ inSync: d.inSync, totalDrift: d.totalDrift }));
    if (!d.inSync || d.totalDrift !== 0) process.exit(1);
  } else if (cmd === 'test_gap_resolver') {
    // Uji langsung GapResolver pada drift artifisial +7 setelah semua antrean kosong
    const gapResolver = require(path.join(CONFIG.repoRoot, 'tx-worker/src/jobs/gapResolver'));
    const besuService = require(path.join(CONFIG.repoRoot, 'tx-worker/src/services/besu'));
    const txRedisService = require(path.join(CONFIG.repoRoot, 'tx-worker/src/services/redis'));
    besuService.rpcUrl = CONFIG.besuRpcUrl;

    const wallet0 = CONFIG.walletPool[0];
    const client = redis.createClient({ url: CONFIG.redisUrl });
    await client.connect();
    const beforeHex = await rpcCall('eth_getTransactionCount', [wallet0, 'latest']);
    const beforeRpc = parseInt(beforeHex, 16);
    await client.hSet('ezsign:wallet_nonces', wallet0, String(beforeRpc + 7));
    await client.quit();

    const res = await gapResolver.run();
    await txRedisService.disconnect();
    const driftAfter = await checkNonceDrift();
    const w0Res = res.find((r) => r.wallet?.toLowerCase() === wallet0.toLowerCase());
    console.log(JSON.stringify({ wallet0, injectedDrift: 7, resolverAction: w0Res?.action, totalDriftAfter: driftAfter.totalDrift }));
    if (!driftAfter.inSync || driftAfter.totalDrift !== 0) process.exit(1);
  } else if (cmd === 'check_qrypscan_sync') {
    const timeoutMs = Number(process.argv[3] || 25000);
    const health = await waitForCondition(async () => {
      const data = await graphqlQuery(`{
        systemHealth {
          besu { status blockHeight peerCount }
          vault { status }
          rabbitmq { status queueReady queueUnacked dlqCount }
          redis { status }
          txWorker { status lastHeartbeat }
          middleware { status }
          syncLag
          syncStatus
        }
      }`);
      const h = data?.systemHealth;
      if (
        h &&
        h.besu?.status === 'UP' &&
        h.vault?.status === 'UP' &&
        h.txWorker?.status === 'UP' &&
        h.syncLag === 0 &&
        h.syncStatus === 'SYNCED'
      ) {
        return h;
      }
      return null;
    }, timeoutMs, 1000);
    if (!health) {
      const last = await graphqlQuery(`{ systemHealth { besu { status blockHeight peerCount } vault { status } txWorker { status } syncLag syncStatus } }`);
      console.log(JSON.stringify({ ok: false, systemHealth: last?.systemHealth }));
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, systemHealth: health }));
  } else {
    console.error(`Unknown cmd: ${cmd}`);
    process.exit(2);
  }
}

main().catch((err) => {
  console.error('[CHAOS HELPER ERROR]', err.message);
  process.exit(1);
});
