'use strict';

const fs = require('fs');
const readline = require('readline');
const path = require('path');
const { Client } = require('pg');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function migrateData() {
  const backupFile = path.resolve(__dirname, '../identity_mappings_backup.sql');
  if (!fs.existsSync(backupFile)) {
    console.error(`❌ File backup tidak ditemukan: ${backupFile}`);
    process.exit(1);
  }

  const connectionString =
    process.env.DATABASE_URL ||
    (process.env.DB_USER && process.env.DB_NAME
      ? `postgres://${encodeURIComponent(process.env.DB_USER)}:${encodeURIComponent(process.env.DB_PASSWORD || '')}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME}`
      : null);

  if (!connectionString) {
    console.error('❌ Error: Variabel DATABASE_URL atau (DB_USER, DB_PASSWORD, DB_NAME) belum disetel di file .env.');
    process.exit(1);
  }

  console.log('🚀 Memulai migrasi data identity_mappings ke schema ezsign...');
  console.log(`   Target DB: ${connectionString.replace(/:[^:@]+@/, ':***@')}`);

  const client = new Client({ connectionString });
  await client.connect();

  try {
    // 1. Pastikan tabel ezsign.identity_mappings siap
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS ezsign;
      CREATE TABLE IF NOT EXISTS ezsign.identity_mappings (
          id BIGSERIAL PRIMARY KEY,
          uuid VARCHAR(128) NOT NULL,
          user_hash VARCHAR(66) NOT NULL,
          doc_type VARCHAR(32) DEFAULT 'KTP',
          client_type VARCHAR(8) NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ DEFAULT NOW(),
          verification_count INT DEFAULT 1,
          CONSTRAINT uq_ezsign_identity_uuid UNIQUE (uuid)
      );
    `);

    // 2. Baca file backup stream
    const fileStream = fs.createReadStream(backupFile);
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity
    });

    let inCopyBlock = false;
    let records = [];
    let lineCount = 0;

    for await (const line of rl) {
      if (line.startsWith('COPY public.identity_mappings')) {
        inCopyBlock = true;
        continue;
      }
      if (inCopyBlock) {
        if (line === '\\.' || line.trim() === '') {
          inCopyBlock = false;
          continue;
        }

        const parts = line.split('\t');
        if (parts.length >= 2) {
          const uuid = parts[0].trim();
          const userHash = parts[1].trim();
          const createdAt = parts[2] ? parts[2].trim() : new Date().toISOString();

          records.push({
            uuid,
            user_hash: userHash,
            doc_type: 'KTP',
            client_type: 'web2',
            created_at: createdAt,
            last_seen_at: createdAt,
            verification_count: 1
          });
          lineCount++;
        }
      }
    }

    console.log(`📊 Ditemukan ${records.length} data record dari file backup.`);

    // 3. Batch insert ke ezsign.identity_mappings
    await client.query('BEGIN');
    const batchSize = 200;
    let insertedCount = 0;

    for (let i = 0; i < records.length; i += batchSize) {
      const chunk = records.slice(i, i + batchSize);
      const valuePlaceholders = [];
      const values = [];

      chunk.forEach((row, idx) => {
        const offset = idx * 7;
        valuePlaceholders.push(
          `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7})`
        );
        values.push(
          row.uuid,
          row.user_hash,
          row.doc_type,
          row.client_type,
          row.created_at,
          row.last_seen_at,
          row.verification_count
        );
      });

      const insertQuery = `
        INSERT INTO ezsign.identity_mappings (uuid, user_hash, doc_type, client_type, created_at, last_seen_at, verification_count)
        VALUES ${valuePlaceholders.join(', ')}
        ON CONFLICT (uuid) DO NOTHING;
      `;

      const result = await client.query(insertQuery, values);
      insertedCount += result.rowCount;
    }

    await client.query('COMMIT');

    // 4. Verifikasi jumlah di database target
    const countRes = await client.query('SELECT COUNT(*) FROM ezsign.identity_mappings;');
    const totalInDb = parseInt(countRes.rows[0].count, 10);

    console.log(`✅ Migrasi selesai!`);
    console.log(`   Baris diproses: ${records.length}`);
    console.log(`   Baris baru di-insert: ${insertedCount}`);
    console.log(`   Total baris di ezsign.identity_mappings: ${totalInDb}`);

    if (totalInDb < records.length) {
      throw new Error(`Inkonsistensi data: total di DB (${totalInDb}) kurang dari backup (${records.length})`);
    }

    // Ambil sampel data untuk verifikasi
    const sampleRes = await client.query('SELECT * FROM ezsign.identity_mappings LIMIT 3;');
    console.log('🔍 Sampel data hasil migrasi:', sampleRes.rows);

  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('💥 Gagal melakukan migrasi data:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

migrateData();
