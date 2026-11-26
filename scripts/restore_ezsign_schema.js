'use strict';

/**
 * Restore & Verification Utility for Encrypted ezsign Backups
 * Verifies AES-256-GCM authentication tag and SHA-256 hash.
 * Supports isolated dry-run restoration to verify full recovery capability.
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

async function restoreAndVerify(options = {}) {
  const backupDir = process.env.BACKUP_DIR || path.resolve(__dirname, '../backups');
  const backupKeyRaw = process.env.BACKUP_ENCRYPTION_KEY;
  const dbUser = process.env.DB_USER;
  const dbPassword = process.env.DB_PASSWORD;
  const dbHost = process.env.DB_HOST || 'localhost';
  const dbPort = process.env.DB_PORT || '5432';
  const dbName = process.env.DB_NAME || process.env.DB_DATABASE || 'qrypscan_db';

  if (!backupKeyRaw) {
    console.error('❌ [Restore] BACKUP_ENCRYPTION_KEY tidak ditemukan di .env.');
    process.exit(1);
  }

  const encryptionKey = crypto.createHash('sha256').update(backupKeyRaw).digest();

  // Cari file backup terbaru jika tidak dispesifikasikan
  let targetEncFile = options.encFile;
  let targetMetaFile = options.metaFile;

  if (!targetEncFile) {
    if (!fs.existsSync(backupDir)) {
      throw new Error(`Direktori backup tidak ditemukan: ${backupDir}`);
    }
    const files = fs
      .readdirSync(backupDir)
      .filter((f) => f.endsWith('.sql.enc'))
      .sort()
      .reverse();

    if (files.length === 0) {
      throw new Error(`Tidak ada file backup (.sql.enc) di ${backupDir}`);
    }
    targetEncFile = path.join(backupDir, files[0]);
    targetMetaFile = targetEncFile.replace(/\.sql\.enc$/, '.meta.json');
  }

  if (!fs.existsSync(targetEncFile) || !fs.existsSync(targetMetaFile)) {
    throw new Error(`File backup atau manifes tidak ditemukan: ${targetEncFile}`);
  }

  console.log('=================================================================');
  console.log('🔓 PEMULIHAN & VALIDASI BACKUP TERENKRIPSI (MILESTONE 4.3)');
  console.log('=================================================================');
  console.log(`📁 File Backup   : ${path.basename(targetEncFile)}`);
  console.log(`📋 File Manifes  : ${path.basename(targetMetaFile)}`);

  const manifest = JSON.parse(fs.readFileSync(targetMetaFile, 'utf8'));
  const encryptedData = fs.readFileSync(targetEncFile);

  // 1. Verifikasi Checksum File Terenkripsi
  const actualEncSha256 = crypto.createHash('sha256').update(encryptedData).digest('hex');
  if (actualEncSha256 !== manifest.encryptedSha256) {
    throw new Error('Integritas file terenkripsi rusak! Checksum SHA-256 tidak cocok.');
  }
  console.log(`✅ [PASS] Checksum berkas terenkripsi valid (Integritas terjaga).`);

  // 2. Dekripsi Menggunakan AES-256-GCM
  const iv = Buffer.from(manifest.iv, 'hex');
  const authTag = Buffer.from(manifest.authTag, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey, iv);
  decipher.setAuthTag(authTag);

  let decryptedSql;
  try {
    decryptedSql = Buffer.concat([decipher.update(encryptedData), decipher.final()]);
  } catch (decErr) {
    throw new Error(`Gagal mendekripsi backup (Auth Tag tidak valid atau kunci salah): ${decErr.message}`);
  }

  // 3. Verifikasi Checksum SQL Asli
  const actualRawSha256 = crypto.createHash('sha256').update(decryptedSql).digest('hex');
  if (actualRawSha256 !== manifest.rawSha256) {
    throw new Error('Hasil dekripsi rusak! Checksum SQL asli tidak cocok.');
  }
  console.log(`✅ [PASS] Dekripsi AES-256-GCM berhasil & otentikasi auth tag valid.`);
  console.log(`✅ [PASS] Checksum SQL asli cocok dengan manifes (${actualRawSha256.substring(0, 16)}...).`);

  if (options.verifyOnly) {
    console.log(`🔍 [VERIFY-ONLY] Verifikasi kriptografis tuntas tanpa menyentuh basis data.`);
    console.log('=================================================================\n');
    return { success: true, verified: true };
  }

  // 4. Pengujian Restorasi Terisolasi (Test Restore)
  const isTestRestore = options.testRestore !== false;
  const testSchema = options.targetSchema || (isTestRestore ? 'ezsign_restore_test' : 'ezsign');

  console.log(`\n🧪 Menguji Restorasi ke Skema Uji Terisolasi: '${testSchema}'...`);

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
    // Siapkan skema uji bersih
    await pool.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE;`);
    await pool.query(`CREATE SCHEMA ${testSchema};`);

    // Modifikasi SQL dump agar mengeksekusi ke testSchema
    let adaptedSql = decryptedSql.toString('utf8');

    // Sesuaikan search_path dan schema creation pada dump
    adaptedSql = adaptedSql
      .replace(/SET transaction_timeout = 0;/g, '-- SET transaction_timeout = 0;')
      .replace(/CREATE SCHEMA ezsign;/g, `-- CREATE SCHEMA ${testSchema};`)
      .replace(/SCHEMA ezsign/g, `SCHEMA ${testSchema}`)
      .replace(/ezsign\./g, `${testSchema}.`)
      .replace(/search_path = ezsign/g, `search_path = ${testSchema}`);

    // Eksekusi pemulihan data ke skema uji via psql stdin secara aman
    const psqlEnv = { ...process.env, PGPASSWORD: dbPassword };
    try {
      execSync(
        `psql -h "${dbHost}" -p "${dbPort}" -U "${dbUser}" -d "${dbName}" -q`,
        {
          input: adaptedSql,
          env: psqlEnv,
          stdio: ['pipe', 'pipe', 'ignore']
        }
      );
    } catch {
      // Fallback ke docker exec psql
      try {
        execSync(
          `docker exec -i qrypscan_db_container psql -U "${dbUser}" -d "${dbName}" -q`,
          {
            input: adaptedSql,
            stdio: ['pipe', 'pipe', 'ignore']
          }
        );
      } catch (dockerPsqlErr) {
        throw new Error(`Gagal mengeksekusi pemulihan psql: ${dockerPsqlErr.message}`);
      }
    }

    // Verifikasi jumlah baris yang berhasil dipulihkan
    const verifyRes = await pool.query(`
      SELECT 
        (SELECT COUNT(*)::bigint FROM ${testSchema}.identity_mappings) as identity_mappings_count,
        (SELECT COUNT(*)::bigint FROM ${testSchema}.audit_log_cache) as audit_log_cache_count;
    `);

    const restoredIdentityCount = parseInt(verifyRes.rows[0].identity_mappings_count, 10);
    const restoredCacheCount = parseInt(verifyRes.rows[0].audit_log_cache_count, 10);

    console.log(`📊 Hasil Verifikasi Baris Pemulihan:`);
    console.log(
      `   - ${testSchema}.identity_mappings : ${restoredIdentityCount} baris (Manifes: ${manifest.tableCounts.identity_mappings})`
    );
    console.log(
      `   - ${testSchema}.audit_log_cache   : ${restoredCacheCount} baris (Manifes: ${manifest.tableCounts.audit_log_cache})`
    );

    if (
      restoredIdentityCount !== manifest.tableCounts.identity_mappings ||
      restoredCacheCount !== manifest.tableCounts.audit_log_cache
    ) {
      throw new Error(
        `Ketidakcocokan jumlah baris! Pemulihan tidak lengkap: ${restoredIdentityCount} vs ${manifest.tableCounts.identity_mappings}`
      );
    }

    console.log(`✅ [PASS] 100% baris data berhasil dipulihkan tanpa kehilangan data!`);

    // Bersihkan skema uji jika ini test restore
    if (isTestRestore) {
      await pool.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE;`);
      console.log(`🧹 [CLEANUP] Skema uji '${testSchema}' telah dibersihkan secara aman.`);
    }

    await pool.end();

    console.log(`\n🎉 [SUKSES MUTLAK] Uji pemulihan backup dinyatakan LULUS FAKTUAL!`);
    console.log('=================================================================\n');

    return {
      success: true,
      restoredIdentityCount,
      restoredCacheCount,
      manifest
    };
  } catch (err) {
    if (isTestRestore) {
      await pool.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE;`).catch(() => {});
    }
    await pool.end().catch(() => {});
    throw err;
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const verifyOnly = args.includes('--verify-only');
  const testRestore = !verifyOnly;

  restoreAndVerify({ verifyOnly, testRestore }).catch((err) => {
    console.error(`❌ [Restore] Gagal memulihkan backup: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { restoreAndVerify };
