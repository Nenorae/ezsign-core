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

        CREATE TABLE IF NOT EXISTS ezsign.btid_credentials (
          id BIGSERIAL PRIMARY KEY,
          credential_id VARCHAR(64) NOT NULL UNIQUE,
          btid_number VARCHAR(64) NOT NULL UNIQUE,
          passport_hash VARCHAR(128) NOT NULL,
          wallet_address VARCHAR(42) NOT NULL,
          full_name VARCHAR(256) NOT NULL,
          nationality VARCHAR(16),
          dob VARCHAR(32),
          doc_expiry VARCHAR(32),
          visa_type VARCHAR(128),
          stay_expiry VARCHAR(32),
          visa_source VARCHAR(64) DEFAULT 'immigration_authority',
          liveness_mode VARCHAR(32) DEFAULT 'SIMULATED',
          liveness_verified BOOLEAN NOT NULL DEFAULT FALSE,
          idempotency_key VARCHAR(128) UNIQUE,
          anchor_tx_hash VARCHAR(66),
          issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at VARCHAR(32) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT uq_btid_passport_wallet UNIQUE (passport_hash, wallet_address)
        );
        CREATE INDEX IF NOT EXISTS idx_btid_wallet ON ezsign.btid_credentials (LOWER(wallet_address));

        CREATE TABLE IF NOT EXISTS ezsign.konsorsium_merchants (
          id BIGSERIAL PRIMARY KEY,
          merchant_id VARCHAR(64) NOT NULL UNIQUE,
          nmid VARCHAR(64) NOT NULL UNIQUE,
          display_name VARCHAR(256) NOT NULL,
          wallet_address VARCHAR(42) NOT NULL,
          category VARCHAR(64) DEFAULT 'retail',
          verified BOOLEAN NOT NULL DEFAULT TRUE,
          fee_percentage NUMERIC(5,2) DEFAULT 0.00,
          fixed_fee INT DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_konsorsium_nmid ON ezsign.konsorsium_merchants (nmid);

        CREATE TABLE IF NOT EXISTS ezsign.verification_requests (
          id BIGSERIAL PRIMARY KEY,
          session_id VARCHAR(128) NOT NULL UNIQUE,
          nonce VARCHAR(128) NOT NULL UNIQUE,
          merchant_id VARCHAR(64) NOT NULL,
          merchant_name VARCHAR(256) NOT NULL,
          merchant_category VARCHAR(64) DEFAULT 'general',
          staff_name VARCHAR(128) DEFAULT 'Operator',
          staff_role VARCHAR(128) DEFAULT 'Staff',
          purpose_template VARCHAR(128) NOT NULL,
          requested_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
          retention_policy TEXT DEFAULT 'Retained for 30 days',
          target_wallet VARCHAR(42) NOT NULL,
          target_btid VARCHAR(64) NOT NULL,
          qr_signature TEXT NOT NULL,
          qr_expires_at TIMESTAMPTZ NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL,
          status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
          correlation_id VARCHAR(64),
          approved_data JSONB,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_verif_req_wallet_status ON ezsign.verification_requests (LOWER(target_wallet), status, created_at DESC);

        CREATE TABLE IF NOT EXISTS ezsign.device_push_tokens (
          id BIGSERIAL PRIMARY KEY,
          wallet_address VARCHAR(42) NOT NULL,
          btid_number VARCHAR(64),
          device_token TEXT NOT NULL,
          platform VARCHAR(32) NOT NULL DEFAULT 'android',
          registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT uq_device_push_wallet_platform UNIQUE (wallet_address, platform)
        );
        CREATE INDEX IF NOT EXISTS idx_push_tokens_wallet ON ezsign.device_push_tokens (LOWER(wallet_address));

        CREATE TABLE IF NOT EXISTS ezsign.idempotency_keys (
          idempotency_key VARCHAR(256) NOT NULL,
          endpoint VARCHAR(128) NOT NULL,
          request_hash VARCHAR(64),
          status VARCHAR(24) NOT NULL DEFAULT 'PROCESSING',
          response_status INT,
          response_body JSONB,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '24 hours',
          PRIMARY KEY (idempotency_key, endpoint)
        );
        CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON ezsign.idempotency_keys (expires_at);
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

  async acquireIdempotencyLock(idempotencyKey, endpoint, requestHash = null) {
    if (!idempotencyKey) return { isOwner: true };
    if (!this.isInitialized && !this.pool && !this.inMemoryStore) await this.init();

    if (this.inMemoryStore) {
      if (!this.idemStore) this.idemStore = new Map();
      const mapKey = `${endpoint}:${idempotencyKey}`;
      const existing = this.idemStore.get(mapKey);
      if (existing && existing.status === 'COMPLETED') {
        return { isOwner: false, statusCode: existing.responseStatus, body: existing.responseBody };
      }
      this.idemStore.set(mapKey, { status: 'PROCESSING', requestHash });
      return { isOwner: true };
    }

    // Bersihkan entri kadaluwarsa atau PROCESSING yang macet > 60 detik
    await this.pool.query(
      `DELETE FROM ezsign.idempotency_keys
       WHERE idempotency_key = $1 AND endpoint = $2
         AND (expires_at < NOW() OR (status = 'PROCESSING' AND created_at < NOW() - INTERVAL '60 seconds'));`,
      [idempotencyKey, endpoint]
    );

    const ins = await this.pool.query(
      `INSERT INTO ezsign.idempotency_keys (idempotency_key, endpoint, request_hash, status)
       VALUES ($1, $2, $3, 'PROCESSING')
       ON CONFLICT (idempotency_key, endpoint) DO NOTHING
       RETURNING idempotency_key;`,
      [idempotencyKey, endpoint, requestHash]
    );

    if (ins.rowCount > 0) {
      return { isOwner: true };
    }

    // Tunggu sampai pemilik lock selesai memproses (maks 5 detik)
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const check = await this.pool.query(
        `SELECT status, response_status, response_body, request_hash
         FROM ezsign.idempotency_keys
         WHERE idempotency_key = $1 AND endpoint = $2
         LIMIT 1;`,
        [idempotencyKey, endpoint]
      );
      if (check.rowCount === 0) {
        // Pemilik sebelumnya gagal dan melepas lock; coba ambil alih
        const retryIns = await this.pool.query(
          `INSERT INTO ezsign.idempotency_keys (idempotency_key, endpoint, request_hash, status)
           VALUES ($1, $2, $3, 'PROCESSING')
           ON CONFLICT (idempotency_key, endpoint) DO NOTHING
           RETURNING idempotency_key;`,
          [idempotencyKey, endpoint, requestHash]
        );
        if (retryIns.rowCount > 0) return { isOwner: true };
      } else {
        const row = check.rows[0];
        if (row.status === 'COMPLETED') {
          if (requestHash && row.request_hash && row.request_hash !== requestHash) {
            return {
              isOwner: false,
              conflict: true,
              statusCode: 409,
              body: {
                success: false,
                error: {
                  code: 'IDEMPOTENCY_KEY_MISMATCH',
                  message: 'Idempotency-Key telah digunakan untuk payload berbeda.'
                }
              }
            };
          }
          return {
            isOwner: false,
            statusCode: row.response_status,
            body: row.response_body
          };
        }
      }
      await new Promise((r) => setTimeout(r, 40));
    }

    return {
      isOwner: false,
      conflict: true,
      statusCode: 409,
      body: {
        success: false,
        error: {
          code: 'IDEMPOTENCY_IN_PROGRESS',
          message: 'Permintaan dengan Idempotency-Key yang sama masih diproses.'
        }
      }
    };
  }

  async completeIdempotencyLock(idempotencyKey, endpoint, statusCode, body) {
    if (!idempotencyKey) return;
    if (this.inMemoryStore) {
      if (!this.idemStore) this.idemStore = new Map();
      this.idemStore.set(`${endpoint}:${idempotencyKey}`, {
        status: 'COMPLETED',
        responseStatus: statusCode,
        responseBody: body
      });
      return;
    }
    if (!this.pool) return;
    await this.pool.query(
      `UPDATE ezsign.idempotency_keys
       SET status = 'COMPLETED', response_status = $3, response_body = $4::jsonb
       WHERE idempotency_key = $1 AND endpoint = $2;`,
      [idempotencyKey, endpoint, statusCode, JSON.stringify(body)]
    );
  }

  async releaseIdempotencyLock(idempotencyKey, endpoint) {
    if (!idempotencyKey) return;
    if (this.inMemoryStore) {
      if (this.idemStore) this.idemStore.delete(`${endpoint}:${idempotencyKey}`);
      return;
    }
    if (!this.pool) return;
    await this.pool.query(
      `DELETE FROM ezsign.idempotency_keys WHERE idempotency_key = $1 AND endpoint = $2 AND status = 'PROCESSING';`,
      [idempotencyKey, endpoint]
    );
  }

  async saveBtidCredential(data) {
    if (!this.isInitialized && !this.pool && !this.inMemoryStore) await this.init();
    if (this.inMemoryStore) {
      if (!this.btidStore) this.btidStore = new Map();
      const key = `${data.passportHash}:${data.walletAddress.toLowerCase()}`;
      if (this.btidStore.has(key)) return this.btidStore.get(key);
      const rec = { ...data, issuedAt: new Date().toISOString() };
      this.btidStore.set(key, rec);
      return rec;
    }

    const res = await this.pool.query(
      `INSERT INTO ezsign.btid_credentials (
         credential_id, btid_number, passport_hash, wallet_address, full_name,
         nationality, dob, doc_expiry, visa_type, stay_expiry, visa_source,
         liveness_mode, liveness_verified, idempotency_key, expires_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (passport_hash, wallet_address) DO UPDATE SET
         visa_type = COALESCE(EXCLUDED.visa_type, ezsign.btid_credentials.visa_type),
         stay_expiry = COALESCE(EXCLUDED.stay_expiry, ezsign.btid_credentials.stay_expiry),
         updated_at = NOW()
       RETURNING credential_id, btid_number, passport_hash, wallet_address, full_name,
         nationality, dob, doc_expiry, visa_type, stay_expiry, visa_source,
         liveness_mode, liveness_verified, anchor_tx_hash, issued_at, expires_at;`,
      [
        data.credentialId,
        data.btidNumber,
        data.passportHash,
        data.walletAddress.toLowerCase(),
        data.fullName,
        data.nationality || null,
        data.dob || null,
        data.docExpiry || null,
        data.visaType || null,
        data.stayExpiry || null,
        data.visaSource || 'immigration_authority',
        data.livenessMode || 'SIMULATED',
        Boolean(data.livenessVerified),
        data.idempotencyKey || null,
        data.expiresAt
      ]
    );
    const r = res.rows[0];
    return {
      credentialId: r.credential_id,
      btidNumber: r.btid_number,
      passportHash: r.passport_hash,
      walletAddress: r.wallet_address,
      fullName: r.full_name,
      nationality: r.nationality,
      dob: r.dob,
      docExpiry: r.doc_expiry,
      visaType: r.visa_type,
      stayExpiry: r.stay_expiry,
      visaSource: r.visa_source,
      livenessMode: r.liveness_mode,
      livenessVerified: r.liveness_verified,
      anchorTxHash: r.anchor_tx_hash,
      issuedAt: r.issued_at instanceof Date ? r.issued_at.toISOString() : r.issued_at,
      expiresAt: r.expires_at
    };
  }

  async resolveMerchantByNmid(nmid) {
    if (!this.isInitialized && !this.pool && !this.inMemoryStore) await this.init();
    if (this.inMemoryStore) return null;
    const res = await this.pool.query(
      `SELECT merchant_id, nmid, display_name, wallet_address, category, verified, fee_percentage, fixed_fee
       FROM ezsign.konsorsium_merchants
       WHERE nmid = $1
       LIMIT 1;`,
      [nmid]
    );
    if (res.rowCount === 0) return null;
    const r = res.rows[0];
    return {
      merchantId: r.merchant_id,
      nmid: r.nmid,
      displayName: r.display_name,
      walletAddress: r.wallet_address,
      category: r.category,
      verified: Boolean(r.verified),
      feePercentage: Number(r.fee_percentage || 0),
      fixedFee: Number(r.fixed_fee || 0)
    };
  }

  async createVerificationRequest(reqData) {
    if (!this.isInitialized && !this.pool && !this.inMemoryStore) await this.init();
    if (this.inMemoryStore) {
      if (!this.verifStore) this.verifStore = new Map();
      this.verifStore.set(reqData.sessionId, reqData);
      return reqData;
    }
    const res = await this.pool.query(
      `INSERT INTO ezsign.verification_requests (
         session_id, nonce, merchant_id, merchant_name, merchant_category,
         staff_name, staff_role, purpose_template, requested_fields, retention_policy,
         target_wallet, target_btid, qr_signature, qr_expires_at, expires_at, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,'PENDING')
       RETURNING *;`,
      [
        reqData.sessionId,
        reqData.nonce,
        reqData.merchantId,
        reqData.merchantName,
        reqData.merchantCategory || 'general',
        reqData.staffName || 'Operator',
        reqData.staffRole || 'Staff',
        reqData.purposeTemplate,
        JSON.stringify(reqData.requestedFields || []),
        reqData.retentionPolicy || 'Retained for 30 days',
        reqData.targetWallet.toLowerCase(),
        reqData.targetBtid,
        reqData.qrSignature,
        reqData.qrExpiresAt,
        reqData.expiresAt
      ]
    );
    return this._formatVerificationRow(res.rows[0]);
  }

  async getVerificationRequestsByWallet(walletAddress, sinceIso = null) {
    if (!this.isInitialized && !this.pool && !this.inMemoryStore) await this.init();
    if (this.inMemoryStore) return [];
    const params = [walletAddress.toLowerCase()];
    let sinceClause = '';
    if (sinceIso) {
      params.push(sinceIso);
      sinceClause = `AND created_at >= $2::timestamptz`;
    }
    const res = await this.pool.query(
      `SELECT vr.*, alc.tx_hash AS on_chain_tx_hash
       FROM ezsign.verification_requests vr
       LEFT JOIN ezsign.audit_log_cache alc ON alc.correlation_id = vr.correlation_id
       WHERE LOWER(vr.target_wallet) = $1
         AND vr.status = 'PENDING'
         AND vr.expires_at > NOW()
         ${sinceClause}
       ORDER BY vr.created_at DESC
       LIMIT 50;`,
      params
    );
    return res.rows.map((r) => this._formatVerificationRow(r));
  }

  async getVerificationRequestBySessionId(sessionId) {
    if (!this.isInitialized && !this.pool && !this.inMemoryStore) await this.init();
    if (this.inMemoryStore) {
      return this.verifStore?.get(sessionId) || null;
    }
    const res = await this.pool.query(
      `SELECT vr.*, alc.tx_hash AS on_chain_tx_hash, alc.status AS chain_status
       FROM ezsign.verification_requests vr
       LEFT JOIN ezsign.audit_log_cache alc ON alc.correlation_id = vr.correlation_id
       WHERE vr.session_id = $1
       LIMIT 1;`,
      [sessionId]
    );
    if (res.rowCount === 0) return null;
    return this._formatVerificationRow(res.rows[0]);
  }

  async updateVerificationRequestStatus(sessionId, { status, correlationId = null, approvedData = null }) {
    if (!this.isInitialized && !this.pool && !this.inMemoryStore) await this.init();
    if (this.inMemoryStore) {
      const existing = this.verifStore?.get(sessionId);
      if (!existing) return null;
      const updated = { ...existing, status, correlationId, approvedData };
      this.verifStore.set(sessionId, updated);
      return updated;
    }
    const res = await this.pool.query(
      `UPDATE ezsign.verification_requests
       SET status = $2,
           correlation_id = COALESCE($3, correlation_id),
           approved_data = COALESCE($4::jsonb, approved_data),
           updated_at = NOW()
       WHERE session_id = $1
       RETURNING *;`,
      [sessionId, status, correlationId, approvedData ? JSON.stringify(approvedData) : null]
    );
    if (res.rowCount === 0) return null;
    return this._formatVerificationRow(res.rows[0]);
  }

  _formatVerificationRow(r) {
    return {
      requestId: r.session_id,
      sessionId: r.session_id,
      nonce: r.nonce,
      merchantId: r.merchant_id,
      merchantName: r.merchant_name,
      merchantCategory: r.merchant_category,
      staffName: r.staff_name,
      staffRole: r.staff_role,
      purposeTemplate: r.purpose_template,
      requestedFields: Array.isArray(r.requested_fields) ? r.requested_fields : [],
      retentionPolicy: r.retention_policy,
      targetWallet: r.target_wallet,
      targetBtid: r.target_btid,
      expiresAt: r.expires_at instanceof Date ? r.expires_at.toISOString() : r.expires_at,
      status: r.status,
      correlation_id: r.correlation_id || null,
      txHash: r.on_chain_tx_hash || null,
      onChainTxHash: r.on_chain_tx_hash || null,
      chainStatus: r.chain_status || null,
      approvedData: r.approved_data || null,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at
    };
  }

  async registerDevicePushToken({ walletAddress, btid = null, deviceToken, platform = 'android' }) {
    if (!this.isInitialized && !this.pool && !this.inMemoryStore) await this.init();
    if (this.inMemoryStore) {
      return { walletAddress: walletAddress.toLowerCase(), btid, deviceToken, platform };
    }
    const res = await this.pool.query(
      `INSERT INTO ezsign.device_push_tokens (wallet_address, btid_number, device_token, platform, registered_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW())
       ON CONFLICT (wallet_address, platform) DO UPDATE SET
         btid_number = COALESCE(EXCLUDED.btid_number, ezsign.device_push_tokens.btid_number),
         device_token = EXCLUDED.device_token,
         updated_at = NOW()
       RETURNING wallet_address, btid_number, device_token, platform, registered_at;`,
      [walletAddress.toLowerCase(), btid, deviceToken, platform]
    );
    const r = res.rows[0];
    return {
      wallet: r.wallet_address,
      btid: r.btid_number,
      deviceToken: r.device_token,
      platform: r.platform,
      registeredAt: r.registered_at instanceof Date ? r.registered_at.toISOString() : r.registered_at
    };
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
