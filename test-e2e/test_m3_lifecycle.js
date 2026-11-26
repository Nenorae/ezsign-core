// File: test-e2e/test_m3_lifecycle.js
// Description: Automated end-to-end test for Milestone 3 (Closing the Loop & Observability).

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { execSync } = require('child_process');

// Muat .env
const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath });
}

const dbConnectionString =
  process.env.DATABASE_URL ||
  (process.env.DB_HOST && process.env.DB_USER
    ? `postgresql://${encodeURIComponent(process.env.DB_USER)}:${encodeURIComponent(process.env.DB_PASSWORD || '')}@${process.env.DB_HOST}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || process.env.DB_DATABASE || ''}`
    : null);

if (!dbConnectionString) {
  throw new Error('DATABASE_URL atau DB_USER/DB_PASSWORD tidak ditemukan di .env.');
}

const pool = new Pool({
  connectionString: dbConnectionString,
  options: '-c search_path=ezsign,public'
});

async function runTest() {
  console.log('=================================================================');
  console.log('🧪 PENGUJIAN OTOMATIS MILESTONE 3: CLOSING THE LOOP & OBSERVABILITAS');
  console.log('=================================================================');

  const testUuid = 'usr-m3-auto-' + Date.now();
  console.log('\n[1/5] Injeksi Verifikasi Identitas via HTTP Fastify Gateway...');
  console.log('      UUID Target:', testUuid);

  const middlewareUrl = process.env.MIDDLEWARE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
  const httpRes = await fetch(`${middlewareUrl}/api/v1/verify-identity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uuid: testUuid,
      client_type: 'web2',
      docType: 'KTP'
    })
  });

  const httpData = await httpRes.json();
  if (httpRes.status !== 202 || !httpData.correlation_id) {
    throw new Error(`HTTP Error: ${httpRes.status} ${JSON.stringify(httpData)}`);
  }

  const correlationId = httpData.correlation_id;
  const userHash = httpData.data.userHash;
  console.log('      [PASS] HTTP 202 Diterima. CorrelationId:', correlationId);
  console.log('      [PASS] userHash pseudonim:', userHash);

  // Verifikasi status awal di DB (harus QUEUED atau sudah diproses worker)
  const initialRow = await pool.query(
    'SELECT status, tx_hash, queued_at FROM ezsign.audit_log_cache WHERE correlation_id = $1;',
    [correlationId]
  );
  console.log('      [PASS] Status awal di database:', initialRow.rows[0]?.status);

  console.log('\n[2/5] Menunggu TX-Worker Menandatangani & Submit Transaksi ke Besu...');
  let submittedRow = null;
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const res = await pool.query(
      'SELECT status, tx_hash, submitted_at FROM ezsign.audit_log_cache WHERE correlation_id = $1;',
      [correlationId]
    );
    if (res.rows[0] && (res.rows[0].status === 'SUBMITTED' || res.rows[0].status === 'CONFIRMED')) {
      submittedRow = res.rows[0];
      break;
    }
  }

  if (!submittedRow || !submittedRow.tx_hash) {
    throw new Error('TX-Worker tidak berhasil update status ke SUBMITTED');
  }

  const txHash = submittedRow.tx_hash;
  console.log('      [PASS] Status di cache telah menjadi SUBMITTED!');
  console.log('      [PASS] tx_hash:', txHash);
  console.log('      [PASS] submitted_at:', submittedRow.submitted_at);

  console.log('\n[3/5] Menunggu Blok Besu Ditambang & Menjalankan QrypScan Indexer...');
  // Tunggu receipt dari Besu RPC
  let receipt = null;
  const besuRpcUrl = process.env.BESU_HTTP_URL || process.env.BESU_RPC_URL || 'http://localhost:8545';
  for (let i = 0; i < 20; i++) {
    const rpcRes = await fetch(besuRpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'eth_getTransactionReceipt',
        params: [txHash],
        id: 1
      })
    });
    const rpcData = await rpcRes.json();
    if (rpcData.result && rpcData.result.blockNumber) {
      receipt = rpcData.result;
      break;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }

  if (!receipt) {
    throw new Error('Transaksi belum tertambang di blok Besu setelah 20 detik!');
  }
  const minedBlock = parseInt(receipt.blockNumber, 16);
  console.log(`      [PASS] Transaksi tertambang di Blok #${minedBlock} (status: ${receipt.status})`);

  // Jalankan Indexer untuk memproses event dan konfirmasi cache
  console.log('      Menjalankan indexer QrypScan...');
  execSync('cd /home/ganen/qrypscan/indexer && node src/indexer.js', { stdio: 'pipe' });

  // Periksa status cache di database
  const confirmedRow = await pool.query(
    'SELECT status, block_number, confirmed_at FROM ezsign.audit_log_cache WHERE correlation_id = $1;',
    [correlationId]
  );

  console.log('      [PASS] Status cache di database:', confirmedRow.rows[0]?.status);
  console.log('      [PASS] block_number di cache:', confirmedRow.rows[0]?.block_number);
  console.log('      [PASS] confirmed_at di cache:', confirmedRow.rows[0]?.confirmed_at);

  if (confirmedRow.rows[0]?.status !== 'CONFIRMED') {
    throw new Error(`Status belum CONFIRMED! Actual: ${confirmedRow.rows[0]?.status}`);
  }

  console.log('\n[4/5] Memverifikasi Event On-Chain di public.ezsign_audit_events & Cross-Schema...');
  const events = await pool.query(
    'SELECT event_name, audit_id, block_number, user_hash FROM public.ezsign_audit_events WHERE tx_hash = $1 ORDER BY log_index ASC;',
    [txHash]
  );
  console.log(`      [PASS] Ditemukan ${events.rows.length} event on-chain untuk transaksi ini:`);
  events.rows.forEach(e => {
    console.log(`             - ${e.event_name} (auditId: ${e.audit_id}, block: #${e.block_number})`);
  });

  const sampleAuditId = events.rows[0]?.audit_id;

  console.log('\n[5/5] Memverifikasi Query QrypScan GraphQL API...');
  // Import dan eksekusi Apollo Server secara internal
  const { createApolloServer } = await import('/home/ganen/qrypscan/api/src/core/apollo.js');
  const server = await createApolloServer();

  // Test GraphQL Query auditEvent
  const gqlRes1 = await server.executeOperation({
    query: `
      query GetAuditEvent($auditId: String!) {
        auditEvent(auditId: $auditId) {
          txHash
          blockNumber
          eventName
          auditId
          userHash
        }
      }
    `,
    variables: { auditId: sampleAuditId }
  });

  const gqlEvent = gqlRes1.body.singleResult?.data?.auditEvent;
  if (!gqlEvent || gqlEvent.auditId !== sampleAuditId) {
    throw new Error('GraphQL auditEvent gagal mengembalikan event on-chain!');
  }
  console.log('      [PASS] GraphQL auditEvent(auditId) cocok:');
  console.log('             txHash:', gqlEvent.txHash);
  console.log('             eventName:', gqlEvent.eventName);

  // Test GraphQL Query auditCacheByCorrelationId
  const gqlRes2 = await server.executeOperation({
    query: `
      query GetAuditCache($correlationId: String!) {
        auditCacheByCorrelationId(correlationId: $correlationId) {
          correlationId
          status
          txHash
          blockNumber
        }
      }
    `,
    variables: { correlationId }
  });

  const gqlCache = gqlRes2.body.singleResult?.data?.auditCacheByCorrelationId;
  if (!gqlCache || gqlCache.status !== 'CONFIRMED') {
    throw new Error('GraphQL auditCacheByCorrelationId gagal mengembalikan status CONFIRMED!');
  }
  console.log('      [PASS] GraphQL auditCacheByCorrelationId cocok:');
  console.log('             status:', gqlCache.status);
  console.log('             blockNumber:', gqlCache.blockNumber);

  await server.stop();
  await pool.end();

  console.log('\n=================================================================');
  console.log('🎉 SEMUA TAHAP OBSERVABILITAS MILESTONE 3 TELAH TERVERIFIKASI 100%!');
  console.log('=================================================================\n');
}

runTest().catch((err) => {
  console.error('\n❌ PENGUJIAN GAGAL:', err);
  process.exit(1);
});
