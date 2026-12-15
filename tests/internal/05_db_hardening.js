'use strict';

/**
 * tests/internal/05_db_hardening.js
 *
 * Production Database Hardening Verification:
 *   1. Connection Pool Allocation (<= 60% of max_connections)
 *   2. Encrypted Backup Generation (AES-256-GCM + SHA-256)
 *   3. Restoration Integrity (100% row recovery to isolated schema)
 *   4. Queue Stuck Alerting (Dynamic injection & detection of stalled QUEUED records)
 *   5. TimescaleDB Hypertable & Compression Status
 *   6. Ecosystem Docker Compose & .env.example Consistency
 */

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const dotenv = require('dotenv');
const { Pool } = require('pg');

const REPO_ROOT = path.resolve(__dirname, '../..');
const envCandidates = [
  process.env.DOTENV_CONFIG_PATH,
  path.join(REPO_ROOT, '.env'),
  path.resolve(process.cwd(), '.env')
].filter(Boolean);

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, quiet: true });
    break;
  }
}

const { auditConnectionPools } = require(path.join(REPO_ROOT, 'scripts/audit_connection_pools'));
const { performBackup } = require(path.join(REPO_ROOT, 'scripts/backup_ezsign_schema'));
const { restoreAndVerify } = require(path.join(REPO_ROOT, 'scripts/restore_ezsign_schema'));
const { collectMetrics } = require(path.join(REPO_ROOT, 'scripts/monitor_database_health'));

async function runDbHardeningVerification() {
  console.log('=================================================================');
  console.log('  [05] INTERNAL DATABASE & PRODUCTION HARDENING AUDIT            ');
  console.log('=================================================================\n');

  let passedTests = 0;
  const totalTests = 6;

  // 1. Audit Connection Pooling
  console.log('[1/6] Menguji Alokasi Pool Koneksi Komponen vs Kapasitas Database...');
  const poolAudit = await auditConnectionPools();
  if (!poolAudit.isCompliant || poolAudit.poolUsageRatio > 60.0) {
    throw new Error(`Rasio alokasi pool (${poolAudit.poolUsageRatio}%) melampaui batas aman 60%!`);
  }
  if (poolAudit.totalConfiguredPool !== 43) {
    throw new Error(`Total alokasi pool (${poolAudit.totalConfiguredPool}) tidak sesuai target standar (43)!`);
  }
  console.log(`      [PASS] Alokasi pool: ${poolAudit.totalConfiguredPool} koneksi (${poolAudit.poolUsageRatio}%) <= 60% dari max_connections (${poolAudit.maxConnections}).\n`);
  passedTests++;

  // 2. Pembuatan Backup Terenkripsi
  console.log('[2/6] Menguji Pembuatan Backup Terenkripsi Skema ezsign...');
  const backupRes = await performBackup();
  if (!backupRes.success || !fs.existsSync(backupRes.encFile) || !fs.existsSync(backupRes.metaFile)) {
    throw new Error('File backup terenkripsi atau manifes tidak terbentuk.');
  }
  if (backupRes.manifest.algorithm !== 'aes-256-gcm') {
    throw new Error(`Algoritma enkripsi (${backupRes.manifest.algorithm}) bukan aes-256-gcm.`);
  }
  console.log(`      [PASS] Backup terenkripsi dibuat: ${path.basename(backupRes.encFile)} (${backupRes.manifest.rawSizeBytes} bytes raw).`);
  console.log(`      [PASS] Manifes SHA-256 raw: ${backupRes.manifest.rawSha256.substring(0, 16)}...\n`);
  passedTests++;

  // 3. Pengujian Restorasi Terisolasi (Dry-run Restore)
  console.log('[3/6] Menguji Pemulihan Terisolasi (Dry-run Restore Verification)...');
  const restoreRes = await restoreAndVerify({
    encFile: backupRes.encFile,
    metaFile: backupRes.metaFile,
    testRestore: true
  });
  if (!restoreRes.success) {
    throw new Error('Pemulihan backup gagal.');
  }
  if (
    restoreRes.restoredIdentityCount !== backupRes.manifest.tableCounts.identity_mappings ||
    restoreRes.restoredCacheCount !== backupRes.manifest.tableCounts.audit_log_cache
  ) {
    throw new Error('Jumlah baris terpulihkan tidak cocok dengan data asli!');
  }
  console.log(`      [PASS] Pemulihan terisolasi berhasil: ${restoreRes.restoredIdentityCount} identity_mappings & ${restoreRes.restoredCacheCount} audit_log_cache baris.\n`);
  passedTests++;

  // 4. Mekanisme Alerting Antrean Stuck
  console.log('[4/6] Menguji Mekanisme Alerting Antrean Stuck (Simulasi Probe)...');
  const testPool = new Pool({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'qrypscan_db',
    max: 2
  });

  const probeCorrId = `alert-test-probe-${Date.now()}`;
  const probeUserHash = '0x' + '99'.repeat(32);

  try {
    await testPool.query(
      `INSERT INTO ezsign.audit_log_cache (
        user_hash, correlation_id, status, client_type, target_queue, queued_at
      )
      VALUES ($1, $2, 'QUEUED', 'web2', 'web2_pending_signature_queue', NOW() - INTERVAL '30 minutes');`,
      [probeUserHash, probeCorrId]
    );

    const alertMetrics = await collectMetrics();
    if (alertMetrics.alertLevel !== 'CRITICAL') {
      throw new Error(`Sistem alerting gagal mendeteksi baris QUEUED yang tertahan! Status: ${alertMetrics.alertLevel}`);
    }
    if (!alertMetrics.queue.stuckRecords.some((r) => r.correlation_id === probeCorrId)) {
      throw new Error('Record probe stuck tidak terdaftar dalam daftar record bermasalah!');
    }
    console.log(`      [PASS] Sistem alert memicu CRITICAL untuk record '${probeCorrId}'.`);

    await testPool.query(`DELETE FROM ezsign.audit_log_cache WHERE correlation_id = $1;`, [probeCorrId]);
    console.log('      [PASS] Record probe dibersihkan.\n');
    passedTests++;
  } finally {
    await testPool.end();
  }

  // 5. TimescaleDB Hypertable & Compression Check
  console.log('[5/6] Menguji Status Hypertable & Kebijakan Kompresi TimescaleDB...');
  const healthMetrics = await collectMetrics();
  const auditEventHt = healthMetrics.hypertables.find((h) => h.name === 'public.ezsign_audit_events');
  if (!auditEventHt) {
    throw new Error('Hypertable public.ezsign_audit_events tidak ditemukan di TimescaleDB!');
  }
  if (!auditEventHt.compressionEnabled) {
    throw new Error('Kompresi TimescaleDB tidak aktif pada public.ezsign_audit_events!');
  }
  if (auditEventHt.chunks < 1) {
    throw new Error('Tidak ada chunk aktif pada public.ezsign_audit_events!');
  }
  console.log(`      [PASS] Hypertable: ${auditEventHt.name} | Chunks: ${auditEventHt.chunks} | Kompresi: Aktif | Ukuran: ${(auditEventHt.totalBytes / 1024).toFixed(1)} KB.\n`);
  passedTests++;

  // 6. Validasi Docker Compose & .env.example
  console.log('[6/6] Menguji Validasi Konfigurasi Ekosistem (Docker Compose & .env.example)...');
  const composeConfig = execSync('docker compose config', { cwd: REPO_ROOT, encoding: 'utf8' });
  if (!composeConfig.includes('qrypscan_db_container') || !composeConfig.includes('ezsign_rabbitmq')) {
    throw new Error('Konfigurasi docker-compose.yml tidak valid atau layanan tidak lengkap!');
  }
  console.log('      [PASS] docker-compose.yml sintaks valid.');

  const ezsignExample = fs.readFileSync(path.join(REPO_ROOT, '.env.example'), 'utf8');
  const qrypscanExample = fs.readFileSync('/home/ganen/qrypscan/.env.example', 'utf8');
  if (!ezsignExample.length || !qrypscanExample.length) {
    throw new Error('File .env.example kosong!');
  }

  for (const key of ['DB_USER', 'DB_HOST', 'DB_PORT', 'EZSIGN_PROXY_ADDRESS', 'AUDIT_RECORD_LEDGER_ADDRESS']) {
    if (!ezsignExample.includes(key)) throw new Error(`Kunci '${key}' hilang di ezsign-core/.env.example`);
    if (!qrypscanExample.includes(key)) throw new Error(`Kunci '${key}' hilang di qrypscan/.env.example`);
  }
  console.log('      [PASS] Berkas .env.example di kedua repositori konsisten.\n');
  passedTests++;

  console.log('=================================================================');
  console.log(`SELURUH PENGUJIAN DB HARDENING LULUS (${passedTests}/${totalTests} TESTS PASSED)`);
  console.log('=================================================================\n');

  return { success: true, passedTests, totalTests };
}

if (require.main === module) {
  runDbHardeningVerification().catch((err) => {
    console.error(`[DB Hardening Verification Failed] ${err.message}`);
    process.exit(1);
  });
}

module.exports = { runDbHardeningVerification };
