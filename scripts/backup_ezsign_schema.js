'use strict';

/**
 * Automated Encrypted Backup for Schema: ezsign
 * Performs pg_dump for schema ezsign, encrypts with AES-256-GCM,
 * generates tamper-proof metadata, and manages backup retention.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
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

async function performBackup() {
  const dbUser = process.env.DB_USER;
  const dbPassword = process.env.DB_PASSWORD;
  const dbHost = process.env.DB_HOST || 'localhost';
  const dbPort = process.env.DB_PORT || '5432';
  const dbName = process.env.DB_NAME || process.env.DB_DATABASE || 'qrypscan_db';
  const backupKeyRaw = process.env.BACKUP_ENCRYPTION_KEY;
  const backupDir = process.env.BACKUP_DIR || path.resolve(__dirname, '../backups');
  const retentionDays = parseInt(process.env.BACKUP_RETENTION_DAYS || '7', 10);

  if (!dbUser || !dbPassword || !dbName) {
    console.error('❌ [Backup] Konfigurasi basis data (.env) tidak lengkap.');
    process.exit(1);
  }

  if (!backupKeyRaw) {
    console.error('❌ [Backup] BACKUP_ENCRYPTION_KEY tidak ditemukan di .env.');
    process.exit(1);
  }

  // Derive 32-byte key buffer using SHA-256 for consistent 256-bit AES key
  const encryptionKey = crypto.createHash('sha256').update(backupKeyRaw).digest();

  // Pastikan direktori backup ada
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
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
    console.log('=================================================================');
    console.log('📦 MEMULAI PROSES BACKUP TERENKRIPSI SKEMA: ezsign (MILESTONE 4.3)');
    console.log('=================================================================');

    // 1. Audit jumlah baris data sebelum dump
    const countsRes = await pool.query(`
      SELECT 
        (SELECT COUNT(*)::bigint FROM ezsign.identity_mappings) as identity_mappings_count,
        (SELECT COUNT(*)::bigint FROM ezsign.audit_log_cache) as audit_log_cache_count;
    `);

    const identityCount = parseInt(countsRes.rows[0].identity_mappings_count, 10);
    const cacheCount = parseInt(countsRes.rows[0].audit_log_cache_count, 10);

    console.log(`📊 Statistik Tabel Sumber Saat Ini:`);
    console.log(`   - ezsign.identity_mappings : ${identityCount} baris`);
    console.log(`   - ezsign.audit_log_cache   : ${cacheCount} baris`);

    await pool.end();

    // 2. Eksekusi pg_dump untuk schema ezsign secara aman
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const baseFilename = `ezsign_schema_backup_${timestamp}`;
    const encFile = path.join(backupDir, `${baseFilename}.sql.enc`);
    const metaFile = path.join(backupDir, `${baseFilename}.meta.json`);

    let rawDumpSql = null;

    // Coba eksekusi host pg_dump
    try {
      rawDumpSql = execSync(
        `pg_dump -h "${dbHost}" -p "${dbPort}" -U "${dbUser}" -d "${dbName}" --schema=ezsign --no-owner --no-privileges`,
        {
          env: { ...process.env, PGPASSWORD: dbPassword },
          maxBuffer: 50 * 1024 * 1024,
          stdio: ['pipe', 'pipe', 'ignore']
        }
      );
    } catch {
      // Fallback ke docker exec jika host pg_dump mengalami kendala
      try {
        rawDumpSql = execSync(
          `docker exec qrypscan_db_container pg_dump -U "${dbUser}" -d "${dbName}" --schema=ezsign --no-owner --no-privileges`,
          {
            maxBuffer: 50 * 1024 * 1024,
            stdio: ['pipe', 'pipe', 'ignore']
          }
        );
      } catch (dockerErr) {
        throw new Error(`Gagal mengeksekusi pg_dump baik dari host maupun container: ${dockerErr.message}`);
      }
    }

    if (!rawDumpSql || rawDumpSql.length === 0) {
      throw new Error('Hasil dump SQL kosong.');
    }

    const rawSha256 = crypto.createHash('sha256').update(rawDumpSql).digest('hex');
    const rawSizeBytes = rawDumpSql.length;

    // 3. Enkripsi dump menggunakan AES-256-GCM
    const iv = crypto.randomBytes(12); // Standar 96-bit IV untuk AES-GCM
    const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);

    const encryptedData = Buffer.concat([cipher.update(rawDumpSql), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const encryptedSha256 = crypto.createHash('sha256').update(encryptedData).digest('hex');
    const encryptedSizeBytes = encryptedData.length;

    // Simpan berkas terenkripsi
    fs.writeFileSync(encFile, encryptedData, { mode: 0o600 });

    // Simpan metadata manifes
    const manifest = {
      timestamp: new Date().toISOString(),
      schemaName: 'ezsign',
      database: dbName,
      algorithm: 'aes-256-gcm',
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      rawSizeBytes,
      encryptedSizeBytes,
      rawSha256,
      encryptedSha256,
      tableCounts: {
        identity_mappings: identityCount,
        audit_log_cache: cacheCount
      }
    };

    fs.writeFileSync(metaFile, JSON.stringify(manifest, null, 2), { mode: 0o600 });

    console.log(`\n🔒 Status Enkripsi & Penyimpanan:`);
    console.log(`   - Algoritma        : AES-256-GCM (Authenticated Encryption)`);
    console.log(`   - Ukuran Asli      : ${(rawSizeBytes / 1024).toFixed(2)} KB`);
    console.log(`   - Ukuran Enkripsi  : ${(encryptedSizeBytes / 1024).toFixed(2)} KB`);
    console.log(`   - Raw SHA-256      : ${rawSha256}`);
    console.log(`   - File Backup (.enc): ${encFile}`);
    console.log(`   - File Manifes     : ${metaFile}`);

    // 4. Pengelolaan Retensi (Hapus backup yang lebih tua dari retentionDays)
    console.log(`\n🧹 Pengelolaan Retensi (Batas: ${retentionDays} hari):`);
    const files = fs.readdirSync(backupDir);
    const now = Date.now();
    const maxAgeMs = retentionDays * 24 * 60 * 60 * 1000;
    let purgedCount = 0;

    for (const file of files) {
      if (file.endsWith('.sql.enc') || file.endsWith('.meta.json')) {
        const filePath = path.join(backupDir, file);
        const stats = fs.statSync(filePath);
        if (now - stats.mtimeMs > maxAgeMs) {
          fs.unlinkSync(filePath);
          purgedCount++;
        }
      }
    }

    console.log(`   - Backup lama dibersihkan: ${purgedCount} file`);
    console.log(`✅ [SUKSES] Backup terenkripsi skema ezsign selesai 100% tanpa kendala.`);
    console.log('=================================================================\n');

    return {
      success: true,
      encFile,
      metaFile,
      manifest
    };
  } catch (err) {
    console.error('❌ Gagal menjalankan backup:', err.message);
    await pool.end().catch(() => {});
    process.exit(1);
  }
}

if (require.main === module) {
  performBackup();
}

module.exports = { performBackup };
