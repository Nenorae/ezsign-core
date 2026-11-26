'use strict';

/**
 * Health & Performance Monitor for Unified Database (Ekosistem EzSign × QrypScan)
 * - Monitors TimescaleDB hypertables: size, chunks, compression ratio.
 * - Monitors Connection pool usage vs max_connections.
 * - Alerts on stuck/accumulated QUEUED rows in ezsign.audit_log_cache.
 *
 * Exit codes:
 *   0: OK (Semua metrik dalam batas normal)
 *   1: WARNING (Mendekati ambang batas)
 *   2: CRITICAL (Ambang batas terlampaui / Antrean stuck)
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { Pool } = require('pg');

// Robust .env loader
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

async function collectMetrics() {
  const dbUser = process.env.DB_USER;
  const dbPassword = process.env.DB_PASSWORD;
  const dbHost = process.env.DB_HOST || 'localhost';
  const dbPort = process.env.DB_PORT || '5432';
  const dbName = process.env.DB_NAME || process.env.DB_DATABASE || 'qrypscan_db';

  const queuedThreshold = parseInt(process.env.ALERT_QUEUED_THRESHOLD || '20', 10);
  const stuckMinutes = parseInt(process.env.ALERT_STUCK_MINUTES || '5', 10);

  if (!dbUser || !dbPassword || !dbName) {
    console.error('❌ [Monitor] Konfigurasi basis data (.env) tidak lengkap.');
    process.exit(2);
  }

  const pool = new Pool({
    user: dbUser,
    password: dbPassword,
    host: dbHost,
    port: parseInt(dbPort, 10),
    database: dbName,
    max: 2,
    connectionTimeoutMillis: 5000
  });

  try {
    // 1. Kapasitas Koneksi
    const maxConnRes = await pool.query('SHOW max_connections;');
    const maxConnections = parseInt(maxConnRes.rows[0].max_connections, 10);

    const activeConnRes = await pool.query(`
      SELECT COUNT(*)::int as active_count
      FROM pg_stat_activity
      WHERE datname = current_database();
    `);
    const activeConnections = activeConnRes.rows[0].active_count;
    const connectionUsageRatio = (activeConnections / maxConnections) * 100;

    // 2. Metrik Hypertable TimescaleDB
    const hypertablesRes = await pool.query(`
      SELECT 
        hypertable_schema,
        hypertable_name,
        num_chunks,
        compression_enabled
      FROM timescaledb_information.hypertables
      ORDER BY hypertable_name;
    `);

    const hypertablesData = [];
    for (const ht of hypertablesRes.rows) {
      const fullTableName = `${ht.hypertable_schema}.${ht.hypertable_name}`;

      // Ambil ukuran detail
      let sizeInfo = { total_bytes: 0, table_bytes: 0, index_bytes: 0, toast_bytes: 0 };
      try {
        const sizeRes = await pool.query(`SELECT * FROM hypertable_detailed_size('${fullTableName}');`);
        if (sizeRes.rows.length > 0) {
          sizeInfo = sizeRes.rows[0];
        }
      } catch {
        // Abaikan jika tidak tersedia
      }

      // Ambil rasio kompresi
      let compStats = null;
      let compressionRatio = '0.0%';
      if (ht.compression_enabled) {
        try {
          const compRes = await pool.query(`SELECT * FROM hypertable_compression_stats('${fullTableName}');`);
          if (compRes.rows.length > 0 && compRes.rows[0].before_compression_total_bytes > 0) {
            const before = Number(compRes.rows[0].before_compression_total_bytes);
            const after = Number(compRes.rows[0].after_compression_total_bytes);
            const ratioPct = ((1 - after / before) * 100).toFixed(1);
            compressionRatio = `${ratioPct}%`;
            compStats = compRes.rows[0];
          }
        } catch {
          // Abaikan jika tidak ada chunk terkompresi
        }
      }

      hypertablesData.push({
        name: fullTableName,
        chunks: parseInt(ht.num_chunks, 10),
        compressionEnabled: ht.compression_enabled,
        totalBytes: Number(sizeInfo.total_bytes || 0),
        tableBytes: Number(sizeInfo.table_bytes || 0),
        indexBytes: Number(sizeInfo.index_bytes || 0),
        compressionRatio,
        compressedChunks: compStats ? parseInt(compStats.number_compressed_chunks || '0', 10) : 0
      });
    }

    // 3. Status Antrean & Deteksi Macet (Stuck Detection) di ezsign.audit_log_cache
    const queueStatsRes = await pool.query(`
      SELECT 
        status,
        COUNT(*)::int as count
      FROM ezsign.audit_log_cache
      GROUP BY status;
    `);

    const queueStatusCounts = {
      QUEUED: 0,
      SUBMITTED: 0,
      CONFIRMED: 0,
      FAILED: 0
    };

    for (const row of queueStatsRes.rows) {
      if (queueStatusCounts[row.status] !== undefined) {
        queueStatusCounts[row.status] = row.count;
      }
    }

    // Cek record QUEUED yang macet (melebihi batas toleransi menit)
    const stuckRowsRes = await pool.query(`
      SELECT 
        id,
        correlation_id,
        user_hash,
        queued_at,
        ROUND(EXTRACT(EPOCH FROM (NOW() - queued_at)))::int as age_seconds
      FROM ezsign.audit_log_cache
      WHERE status = 'QUEUED' 
        AND queued_at < NOW() - INTERVAL '${stuckMinutes} minutes'
      ORDER BY queued_at ASC
      LIMIT 50;
    `);

    const stuckRecords = stuckRowsRes.rows;
    const stuckCount = stuckRecords.length;

    // Evaluasi Status Kesehatan (Health Evaluation)
    let alertLevel = 'OK';
    const alertMessages = [];

    // Evaluasi antrean
    if (stuckCount > 0) {
      alertLevel = 'CRITICAL';
      const maxAgeMin = Math.round(stuckRecords[0].age_seconds / 60);
      alertMessages.push(
        `Ditemukan ${stuckCount} antrean QUEUED tertahan > ${stuckMinutes} menit (Tertua: ${maxAgeMin} menit). Indikasi TX-Worker terhenti atau antrean RabbitMQ tidak terproses!`
      );
    } else if (queueStatusCounts.QUEUED > queuedThreshold) {
      alertLevel = 'CRITICAL';
      alertMessages.push(
        `Jumlah antrean QUEUED (${queueStatusCounts.QUEUED}) melampaui ambang batas ${queuedThreshold}. Potensi antrean menumpuk!`
      );
    } else if (queueStatusCounts.QUEUED > Math.floor(queuedThreshold * 0.75)) {
      alertLevel = 'WARNING';
      alertMessages.push(
        `Jumlah antrean QUEUED (${queueStatusCounts.QUEUED}) mendekati ambang batas ${queuedThreshold}.`
      );
    }

    // Evaluasi koneksi
    if (connectionUsageRatio > 60.0) {
      alertLevel = alertLevel === 'CRITICAL' ? 'CRITICAL' : 'WARNING';
      alertMessages.push(
        `Penggunaan koneksi aktif (${connectionUsageRatio.toFixed(1)}%) melampaui batas aman 60%.`
      );
    }

    await pool.end();

    return {
      timestamp: new Date().toISOString(),
      alertLevel,
      alertMessages,
      thresholds: {
        queuedThreshold,
        stuckMinutes
      },
      connection: {
        maxConnections,
        activeConnections,
        connectionUsageRatio: Number(connectionUsageRatio.toFixed(1))
      },
      hypertables: hypertablesData,
      queue: {
        counts: queueStatusCounts,
        stuckCount,
        stuckRecords
      }
    };
  } catch (err) {
    await pool.end().catch(() => {});
    throw err;
  }
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

async function runMonitor() {
  const isJson = process.argv.includes('--json');
  const alertCheckOnly = process.argv.includes('--alert-only') || process.argv.includes('--check-alert-only');

  try {
    const metrics = await collectMetrics();

    if (isJson) {
      console.log(JSON.stringify(metrics, null, 2));
      process.exit(metrics.alertLevel === 'CRITICAL' ? 2 : metrics.alertLevel === 'WARNING' ? 1 : 0);
    }

    if (alertCheckOnly) {
      console.log(`[ALERT-STATUS] Level: ${metrics.alertLevel}`);
      if (metrics.alertMessages.length > 0) {
        metrics.alertMessages.forEach((msg) => console.log(` - ⚠️  ${msg}`));
      } else {
        console.log(' - ✅ Seluruh antrean dan koneksi dalam batas normal.');
      }
      process.exit(metrics.alertLevel === 'CRITICAL' ? 2 : metrics.alertLevel === 'WARNING' ? 1 : 0);
    }

    // Output Human-Readable Dashboard
    console.log('=================================================================');
    console.log('🩺 PEMANTAUAN KESEHATAN BASIS DATA TERPADU (MILESTONE 4.3)');
    console.log('=================================================================');
    console.log(`Waktu Pemeriksaan : ${metrics.timestamp}`);
    console.log(`Status Keseluruhan : [${metrics.alertLevel}]`);

    if (metrics.alertMessages.length > 0) {
      console.log('\n🚨 PERINGATAN SISTEM:');
      for (const msg of metrics.alertMessages) {
        console.log(`   ⚠️  ${msg}`);
      }
    }

    console.log(`\n1. Kapasitas Koneksi PostgreSQL:`);
    console.log(`   - Koneksi Aktif : ${metrics.connection.activeConnections} / ${metrics.connection.maxConnections}`);
    console.log(`   - Rasio Pakai   : ${metrics.connection.connectionUsageRatio}% (Batas aman: 60%)`);

    console.log(`\n2. Status Antrean ezsign.audit_log_cache:`);
    console.log(`   - QUEUED    : ${metrics.queue.counts.QUEUED} baris (Ambang Batas: ${metrics.thresholds.queuedThreshold})`);
    console.log(`   - SUBMITTED : ${metrics.queue.counts.SUBMITTED} baris`);
    console.log(`   - CONFIRMED : ${metrics.queue.counts.CONFIRMED} baris`);
    console.log(`   - FAILED    : ${metrics.queue.counts.FAILED} baris`);
    console.log(`   - Macet > ${metrics.thresholds.stuckMinutes}m: ${metrics.queue.stuckCount} baris`);

    if (metrics.queue.stuckCount > 0) {
      console.log(`\n   🔍 Sampel Record Stuck:`);
      for (const rec of metrics.queue.stuckRecords) {
        console.log(`      - ID: ${rec.id} | CorrId: ${rec.correlation_id} | Usia: ${Math.round(rec.age_seconds / 60)} menit`);
      }
    }

    console.log(`\n3. Metrik TimescaleDB Hypertables:`);
    console.log(
      `   ${'Nama Hypertable'.padEnd(28)} | ${'Chunks'.padStart(6)} | ${'Total Size'.padStart(10)} | ${'Index Size'.padStart(10)} | ${'Kompresi'.padStart(9)}`
    );
    console.log(`   ${''.padEnd(72, '-')}`);

    for (const ht of metrics.hypertables) {
      console.log(
        `   ${ht.name.padEnd(28)} | ${String(ht.chunks).padStart(6)} | ${formatBytes(ht.totalBytes).padStart(10)} | ${formatBytes(ht.indexBytes).padStart(10)} | ${ht.compressionRatio.padStart(9)}`
      );
    }

    console.log('=================================================================\n');

    process.exit(metrics.alertLevel === 'CRITICAL' ? 2 : metrics.alertLevel === 'WARNING' ? 1 : 0);
  } catch (err) {
    console.error(`❌ [Monitor Error] ${err.message}`);
    process.exit(2);
  }
}

if (require.main === module) {
  runMonitor();
}

module.exports = { collectMetrics };
