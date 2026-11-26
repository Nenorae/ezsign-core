#!/usr/bin/env node
// File: scripts/cleanup_audit_log_cache.js
// Description: Utility script to purge expired audit_log_cache records in ezsign schema.

const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');

// Pemuatan .env
const envCandidates = [
  path.resolve(__dirname, '../.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../.env')
];

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    require('dotenv').config({ path: envPath });
    break;
  }
}

const connectionString =
  process.env.DATABASE_URL ||
  (process.env.DB_HOST && process.env.DB_USER
    ? `postgresql://${encodeURIComponent(process.env.DB_USER)}:${encodeURIComponent(process.env.DB_PASSWORD || '')}@${process.env.DB_HOST}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || process.env.DB_DATABASE || ''}`
    : null);

if (!connectionString) {
  console.error('❌ [EzSign] Kredensial koneksi database tidak ditemukan di .env (DATABASE_URL atau DB_USER/DB_PASSWORD).');
  process.exit(1);
}

async function main() {
  console.log('🧹 [EzSign] Menjalankan pembersihan audit_log_cache kadaluarsa...');
  console.log(`   Database: ${connectionString.replace(/:[^:@]+@/, ':***@')}`);

  const pool = new Pool({
    connectionString,
    max: 2,
    options: '-c search_path=ezsign,public'
  });

  try {
    let count = 0;
    try {
      const res = await pool.query('SELECT ezsign.purge_expired_audit_log_cache() AS count;');
      count = parseInt(res.rows[0]?.count || 0, 10);
    } catch {
      const fallbackRes = await pool.query(`
        DELETE FROM ezsign.audit_log_cache
        WHERE expires_at < NOW()
          AND status IN ('CONFIRMED', 'FAILED');
      `);
      count = fallbackRes.rowCount || 0;
    }

    console.log(`✅ [EzSign] Berhasil menghapus ${count} baris kadaluarsa.`);
  } catch (error) {
    console.error('❌ [EzSign] Gagal membersihkan audit_log_cache:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
