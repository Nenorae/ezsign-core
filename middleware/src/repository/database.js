'use strict';

const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const { Pool } = require('pg');
const { DatabaseError } = require('../utils/errors');

if (!process.env.DATABASE_URL) {
  const envCandidates = [
    process.env.DOTENV_CONFIG_PATH,
    path.resolve(__dirname, '../../../.env'),
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../.env')
  ].filter(Boolean);

  for (const envPath of envCandidates) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, quiet: true });
      break;
    }
  }
}

class DatabaseRepository {
  constructor(config = {}) {
    this.connectionString = config.connectionString || process.env.DATABASE_URL || '';
    this.pool = config.pool || null;
    this.isInitialized = false;
    this.useInMemory = config.useInMemory || false;
    this.inMemoryStore = null;
  }

  async init() {
    if (this.pool) {
      this.isInitialized = true;
      return this.pool;
    }

    // Test utility: hanya aktif jika secara eksplisit disetel untuk pengujian unit
    if (this.useInMemory || (process.env.NODE_ENV === 'test' && process.env.ALLOW_IN_MEMORY_DB === 'true')) {
      this.inMemoryStore = new Map();
      this.isInitialized = true;
      return null;
    }

    try {
      const poolConfig = {
        max: Number(process.env.DB_POOL_MAX || 10),
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
        options: '-c search_path=ezsign,public'
      };

      if (this.connectionString) {
        poolConfig.connectionString = this.connectionString;
      } else {
        if (!process.env.DB_USER || !process.env.DB_PASSWORD || !process.env.DB_NAME) {
          throw new DatabaseError(
            'Konfigurasi database tidak lengkap di file .env. Pastikan DATABASE_URL atau set (DB_USER, DB_PASSWORD, DB_NAME) terdefinisi.'
          );
        }
        poolConfig.host = process.env.DB_HOST || 'localhost';
        poolConfig.port = Number(process.env.DB_PORT || 5432);
        poolConfig.user = process.env.DB_USER;
        poolConfig.password = process.env.DB_PASSWORD;
        poolConfig.database = process.env.DB_NAME;
      }

      this.pool = new Pool(poolConfig);

      this.pool.on('connect', (client) => {
        client.query('SET search_path TO ezsign, public;').catch(() => {});
      });

      // Tes koneksi langsung (Fail-Fast)
      const client = await this.pool.connect();
      try {
        await client.query('SET search_path TO ezsign, public;');
      } finally {
        client.release();
      }

      await this.ensureSchema();
      this.isInitialized = true;
      return this.pool;
    } catch (error) {
      // Fail-fast di production: jangan silent fallback ke in-memory
      throw new DatabaseError(`Gagal menginisialisasi connection pool basis data: ${error.message}`);
    }
  }

  async ensureSchema() {
    if (!this.pool) return;

    try {
      await this.pool.query(`
        CREATE SCHEMA IF NOT EXISTS ezsign;

        CREATE TABLE IF NOT EXISTS ezsign.identity_mappings (
          id BIGSERIAL PRIMARY KEY,
          uuid VARCHAR(128) NOT NULL,
          user_hash VARCHAR(66) NOT NULL,
          doc_type VARCHAR(32) DEFAULT 'KTP',
          client_type VARCHAR(8) NOT NULL DEFAULT 'web2',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ DEFAULT NOW(),
          verification_count INT DEFAULT 1,
          CONSTRAINT uq_ezsign_identity_uuid UNIQUE (uuid)
        );

        CREATE INDEX IF NOT EXISTS idx_ezsign_identity_uuid ON ezsign.identity_mappings (uuid);
        CREATE INDEX IF NOT EXISTS idx_ezsign_identity_user_hash ON ezsign.identity_mappings (user_hash);
        CREATE INDEX IF NOT EXISTS idx_ezsign_identity_created_at ON ezsign.identity_mappings (created_at DESC);

        CREATE TABLE IF NOT EXISTS ezsign.audit_log_cache (
          id BIGSERIAL PRIMARY KEY,
          user_hash VARCHAR(66) NOT NULL,
          correlation_id VARCHAR(64) NOT NULL UNIQUE,
          status VARCHAR(20) NOT NULL,
          client_type VARCHAR(8) NOT NULL,
          target_queue VARCHAR(128),
          tx_hash VARCHAR(66),
          block_number BIGINT,
          error_message TEXT,
          error_stage VARCHAR(50),
          queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          submitted_at TIMESTAMPTZ,
          confirmed_at TIMESTAMPTZ,
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          expires_at TIMESTAMPTZ DEFAULT NOW() + INTERVAL '30 days'
        );

        ALTER TABLE ezsign.audit_log_cache
          ADD COLUMN IF NOT EXISTS error_stage VARCHAR(50),
          ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

        CREATE INDEX IF NOT EXISTS idx_ezsign_cache_user_hash ON ezsign.audit_log_cache (user_hash, queued_at DESC);
        CREATE INDEX IF NOT EXISTS idx_ezsign_cache_status ON ezsign.audit_log_cache (status, queued_at DESC);
        CREATE INDEX IF NOT EXISTS idx_ezsign_cache_tx_hash ON ezsign.audit_log_cache (tx_hash) WHERE tx_hash IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_ezsign_cache_expires_at ON ezsign.audit_log_cache (expires_at);
        CREATE INDEX IF NOT EXISTS idx_audit_log_cache_updated_at ON ezsign.audit_log_cache (updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_audit_log_cache_status_updated ON ezsign.audit_log_cache (status, updated_at DESC);
      `);
    } catch (error) {
      throw new DatabaseError(`Gagal memastikan skema tabel ezsign: ${error.message}`);
    }
  }

  async saveMapping(uuid, userHash, options = {}) {
    if (!uuid || !userHash) {
      throw new DatabaseError('Parameter uuid dan userHash wajib diisi.');
    }

    if (!this.isInitialized && !this.pool && !this.inMemoryStore) {
      await this.init();
    }

    let docType = 'KTP';
    let clientType = 'web2';
    if (typeof options === 'string') {
      docType = options;
      if (arguments[3]) clientType = arguments[3];
    } else if (typeof options === 'object' && options !== null) {
      docType = options.docType || options.doc_type || 'KTP';
      clientType = options.clientType || options.client_type || 'web2';
    }

    if (this.inMemoryStore) {
      const existing = this.inMemoryStore.get(uuid);
      const count = existing ? (existing.verificationCount || 1) + 1 : 1;
      const record = {
        id: existing ? existing.id : Date.now(),
        uuid,
        userHash,
        docType,
        clientType,
        createdAt: existing ? existing.createdAt : new Date(),
        lastSeenAt: new Date(),
        verificationCount: count
      };
      this.inMemoryStore.set(uuid, record);
      return record;
    }

    try {
      const query = `
        INSERT INTO ezsign.identity_mappings (uuid, user_hash, doc_type, client_type, created_at, last_seen_at, verification_count)
        VALUES ($1, $2, $3, $4, NOW(), NOW(), 1)
        ON CONFLICT (uuid) DO UPDATE SET
          user_hash = EXCLUDED.user_hash,
          doc_type = COALESCE(EXCLUDED.doc_type, ezsign.identity_mappings.doc_type),
          client_type = COALESCE(EXCLUDED.client_type, ezsign.identity_mappings.client_type),
          last_seen_at = NOW(),
          verification_count = ezsign.identity_mappings.verification_count + 1
        RETURNING id, uuid, user_hash, doc_type, client_type, created_at, last_seen_at, verification_count;
      `;
      const res = await this.pool.query({
        text: query,
        values: [uuid, userHash, docType, clientType]
      });

      const row = res.rows[0];
      return {
        id: row.id,
        uuid: row.uuid,
        userHash: row.user_hash,
        docType: row.doc_type,
        clientType: row.client_type,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        verificationCount: row.verification_count
      };
    } catch (error) {
      throw new DatabaseError(`Gagal menyimpan relasi pemetaan identitas: ${error.message}`);
    }
  }

  async getMapping(uuid) {
    if (!this.isInitialized && !this.pool && !this.inMemoryStore) {
      await this.init();
    }

    if (this.inMemoryStore) {
      const found = this.inMemoryStore.get(uuid);
      return found ? { ...found } : null;
    }

    try {
      const query = `
        SELECT id, uuid, user_hash, doc_type, client_type, created_at, last_seen_at, verification_count
        FROM ezsign.identity_mappings
        WHERE uuid = $1
        LIMIT 1;
      `;
      const res = await this.pool.query({ text: query, values: [uuid] });
      if (res.rows.length === 0) return null;

      const row = res.rows[0];
      return {
        id: row.id,
        uuid: row.uuid,
        userHash: row.user_hash,
        docType: row.doc_type,
        clientType: row.client_type,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        verificationCount: row.verification_count
      };
    } catch (error) {
      throw new DatabaseError(`Gagal mengambil pemetaan identitas: ${error.message}`);
    }
  }

  async saveAuditLogCache(cacheData = {}) {
    const {
      userHash,
      correlationId,
      status = 'QUEUED',
      clientType = 'web2',
      targetQueue = null,
      txHash = null,
      blockNumber = null,
      errorMessage = null,
      errorStage = null
    } = cacheData;

    if (!userHash || !correlationId) {
      throw new DatabaseError('Parameter userHash dan correlationId wajib diisi untuk audit_log_cache.');
    }

    if (!this.isInitialized && !this.pool && !this.inMemoryStore) {
      await this.init();
    }

    if (this.inMemoryStore) {
      if (!this.cacheStore) this.cacheStore = new Map();
      const existing = this.cacheStore.get(correlationId);
      const record = {
        id: existing ? existing.id : Date.now(),
        userHash,
        correlationId,
        status,
        clientType,
        targetQueue: targetQueue || (existing ? existing.targetQueue : null),
        txHash: txHash || (existing ? existing.txHash : null),
        blockNumber: blockNumber || (existing ? existing.blockNumber : null),
        errorMessage: errorMessage || (existing ? existing.errorMessage : null),
        errorStage: errorStage || (existing ? existing.errorStage : null),
        queuedAt: existing ? existing.queuedAt : new Date(),
        submittedAt: status === 'SUBMITTED' ? new Date() : (existing ? existing.submittedAt : null),
        confirmedAt: status === 'CONFIRMED' ? new Date() : (existing ? existing.confirmedAt : null),
        updatedAt: new Date(),
        expiresAt: existing ? existing.expiresAt : new Date(Date.now() + 30 * 24 * 3600 * 1000)
      };
      this.cacheStore.set(correlationId, record);
      return record;
    }

    try {
      const query = `
        INSERT INTO ezsign.audit_log_cache (
          user_hash,
          correlation_id,
          status,
          client_type,
          target_queue,
          tx_hash,
          block_number,
          error_message,
          error_stage,
          queued_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
        ON CONFLICT (correlation_id) DO UPDATE SET
          status = EXCLUDED.status,
          target_queue = COALESCE(EXCLUDED.target_queue, ezsign.audit_log_cache.target_queue),
          tx_hash = COALESCE(EXCLUDED.tx_hash, ezsign.audit_log_cache.tx_hash),
          block_number = COALESCE(EXCLUDED.block_number, ezsign.audit_log_cache.block_number),
          error_message = COALESCE(EXCLUDED.error_message, ezsign.audit_log_cache.error_message),
          error_stage = COALESCE(EXCLUDED.error_stage, ezsign.audit_log_cache.error_stage),
          updated_at = NOW(),
          queued_at = CASE WHEN EXCLUDED.status = 'QUEUED' THEN NOW() ELSE ezsign.audit_log_cache.queued_at END,
          submitted_at = CASE WHEN EXCLUDED.status = 'SUBMITTED' THEN NOW() ELSE ezsign.audit_log_cache.submitted_at END,
          confirmed_at = CASE WHEN EXCLUDED.status = 'CONFIRMED' THEN NOW() ELSE ezsign.audit_log_cache.confirmed_at END
        RETURNING id, user_hash, correlation_id, status, client_type, target_queue, tx_hash, block_number, error_message, error_stage, queued_at, submitted_at, confirmed_at, updated_at, expires_at;
      `;

      const res = await this.pool.query({
        text: query,
        values: [userHash, correlationId, status, clientType, targetQueue, txHash, blockNumber, errorMessage, errorStage]
      });

      const row = res.rows[0];
      return {
        id: row.id,
        userHash: row.user_hash,
        correlationId: row.correlation_id,
        status: row.status,
        clientType: row.client_type,
        targetQueue: row.target_queue,
        txHash: row.tx_hash,
        blockNumber: row.block_number,
        errorMessage: row.error_message,
        errorStage: row.error_stage,
        queuedAt: row.queued_at,
        submittedAt: row.submitted_at,
        confirmedAt: row.confirmed_at,
        updatedAt: row.updated_at,
        expiresAt: row.expires_at
      };
    } catch (error) {
      throw new DatabaseError(`Gagal menyimpan audit log cache: ${error.message}`);
    }
  }

  async getAuditLogCache(correlationId) {
    if (!correlationId) {
      throw new DatabaseError('Parameter correlationId wajib diisi.');
    }

    if (!this.isInitialized && !this.pool && !this.inMemoryStore) {
      await this.init();
    }

    if (this.inMemoryStore) {
      if (!this.cacheStore) this.cacheStore = new Map();
      const found = this.cacheStore.get(correlationId);
      return found ? { ...found } : null;
    }

    try {
      const query = `
        SELECT id, user_hash, correlation_id, status, client_type, target_queue, tx_hash, block_number, error_message, error_stage, queued_at, submitted_at, confirmed_at, updated_at, expires_at
        FROM ezsign.audit_log_cache
        WHERE correlation_id = $1
        LIMIT 1;
      `;
      const res = await this.pool.query({ text: query, values: [correlationId] });
      if (res.rows.length === 0) return null;

      const row = res.rows[0];
      return {
        id: row.id,
        userHash: row.user_hash,
        correlationId: row.correlation_id,
        status: row.status,
        clientType: row.client_type,
        targetQueue: row.target_queue,
        txHash: row.tx_hash,
        blockNumber: row.block_number,
        errorMessage: row.error_message,
        errorStage: row.error_stage,
        queuedAt: row.queued_at,
        submittedAt: row.submitted_at,
        confirmedAt: row.confirmed_at,
        updatedAt: row.updated_at,
        expiresAt: row.expires_at
      };
    } catch (error) {
      throw new DatabaseError(`Gagal mengambil audit log cache: ${error.message}`);
    }
  }

  async close() {
    try {
      if (this.pool && typeof this.pool.end === 'function') {
        await this.pool.end();
        this.pool = null;
      }
      this.isInitialized = false;
    } catch {
      // Ignore errors on close
    }
  }
}

// Test utility class
class InMemoryDatabaseRepository extends DatabaseRepository {
  constructor(config = {}) {
    super({ ...config, useInMemory: true });
    this.inMemoryStore = new Map();
    this.isInitialized = true;
  }
}

const defaultDatabase = new DatabaseRepository();

module.exports = defaultDatabase;
module.exports.DatabaseRepository = DatabaseRepository;
module.exports.InMemoryDatabaseRepository = InMemoryDatabaseRepository;
