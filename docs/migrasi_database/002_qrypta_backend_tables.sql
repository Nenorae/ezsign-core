-- Migration 002: Tabel backend Qrypta & proteksi Idempotency-Key pada schema ezsign
CREATE SCHEMA IF NOT EXISTS ezsign;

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
