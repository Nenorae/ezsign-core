'use strict';

/**
 * Audit Connection Pools & PostgreSQL Max Connections
 * Verifies that the aggregate connection pool across all ecosystem components
 * does not exceed the safe threshold (60%) of PostgreSQL's max_connections.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { Pool } = require('pg');

// Multi-candidate env loader
const envCandidates = [
  process.env.DOTENV_CONFIG_PATH,
  path.resolve(__dirname, '../.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../.env')
].filter(Boolean);

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, quiet: true });
    break;
  }
}

async function auditConnectionPools() {
  const connectionString =
    process.env.DATABASE_URL ||
    (process.env.DB_HOST && process.env.DB_USER
      ? `postgresql://${encodeURIComponent(process.env.DB_USER)}:${encodeURIComponent(process.env.DB_PASSWORD || '')}@${process.env.DB_HOST}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || process.env.DB_DATABASE || ''}`
      : null);

  if (!connectionString) {
    console.error('❌ [Audit] Konfigurasi basis data tidak ditemukan di .env (DATABASE_URL atau DB_*).');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 5000
  });

  try {
    console.log('=================================================================');
    console.log('🔍 AUDIT POOL KONEKSI BASIS DATA EKOSISTEM (MILESTONE 4.2)');
    console.log('=================================================================');

    // 1. Ambil max_connections PostgreSQL
    const maxConnRes = await pool.query('SHOW max_connections;');
    const maxConnections = parseInt(maxConnRes.rows[0].max_connections, 10);

    // 2. Ambil statistik koneksi aktif saat ini
    const activeConnRes = await pool.query(`
      SELECT 
        COALESCE(application_name, 'unnamed') as app_name,
        COALESCE(state, 'unknown') as state,
        COUNT(*)::int as count
      FROM pg_stat_activity
      WHERE datname = current_database()
      GROUP BY application_name, state
      ORDER BY count DESC;
    `);

    const totalActiveConnections = activeConnRes.rows.reduce((sum, r) => sum + r.count, 0);

    // 3. Konfigurasi alokasi pool per komponen
    const poolConfig = {
      'ezsign middleware': parseInt(process.env.DB_POOL_MAX || '10', 10),
      'ezsign tx-worker': parseInt(process.env.DB_TXWORKER_POOL_MAX || '3', 10),
      'qrypscan indexer': parseInt(process.env.DB_INDEXER_POOL_MAX || '10', 10),
      'qrypscan api': parseInt(process.env.DB_API_POOL_MAX || '20', 10)
    };

    const totalConfiguredPool = Object.values(poolConfig).reduce((a, b) => a + b, 0);
    const poolUsageRatio = (totalConfiguredPool / maxConnections) * 100;
    const maxAllowedRatio = 60.0; // Batas aman 60%

    console.log(`\n1. Konfigurasi Kapasitas Server PostgreSQL:`);
    console.log(`   - Host Database      : ${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}`);
    console.log(`   - Database Target    : ${process.env.DB_NAME || 'qrypscan_db'}`);
    console.log(`   - max_connections    : ${maxConnections} koneksi`);
    console.log(`   - Batas Aman (60%)   : ${Math.floor(maxConnections * (maxAllowedRatio / 100))} koneksi`);

    console.log(`\n2. Alokasi Pool Komponen:`);
    for (const [component, maxPool] of Object.entries(poolConfig)) {
      const pct = ((maxPool / maxConnections) * 100).toFixed(1);
      console.log(`   - ${component.padEnd(20)}: max ${String(maxPool).padStart(2)} koneksi (${pct}%)`);
    }
    console.log(`   ${''.padEnd(35, '-')}`);
    console.log(`   - Total Pool Maksimal : ${totalConfiguredPool} koneksi (${poolUsageRatio.toFixed(1)}%)`);

    console.log(`\n3. Koneksi Berjalan Saat Ini (Live Activity):`);
    for (const row of activeConnRes.rows) {
      console.log(`   - [${row.app_name}] state: ${row.state} -> ${row.count} koneksi`);
    }
    console.log(`   - Total Terpakai Saat Ini: ${totalActiveConnections} koneksi`);

    console.log(`\n4. Evaluasi Kepatuhan (Compliance Check):`);
    const isCompliant = poolUsageRatio <= maxAllowedRatio;

    if (isCompliant) {
      console.log(
        `   ✅ [PASS] Total alokasi pool (${poolUsageRatio.toFixed(1)}%) TIDAK MELEBIHI batas aman 60% (${maxAllowedRatio}%).`
      );
      console.log('   ✅ Sistem aman dari risiko kehabisan koneksi (connection starvation).');
    } else {
      console.error(
        `   ❌ [FAIL] Total alokasi pool (${poolUsageRatio.toFixed(1)}%) MELEBIHI batas aman 60% (${maxAllowedRatio}%).`
      );
      console.error('   ⚠️ Pertimbangkan menurunkan ukuran pool atau menggunakan connection pooler (misal: PgBouncer).');
    }

    console.log('=================================================================\n');

    await pool.end();

    if (!isCompliant) {
      process.exit(1);
    }

    return {
      maxConnections,
      totalConfiguredPool,
      poolUsageRatio,
      totalActiveConnections,
      isCompliant
    };
  } catch (err) {
    console.error('❌ Kesalahan saat audit pool koneksi:', err.message);
    await pool.end().catch(() => {});
    process.exit(1);
  }
}

if (require.main === module) {
  auditConnectionPools();
}

module.exports = { auditConnectionPools };
