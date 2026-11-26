// File: tx-worker/src/services/db.js
// Description: Minimal database client for TX-Worker to update ezsign.audit_log_cache.

const { Pool } = require('pg');
const config = require('../config');

let pool = null;

function getDbPool() {
  if (!pool && config.db && config.db.connectionString) {
    try {
      pool = new Pool({
        connectionString: config.db.connectionString,
        max: config.db.max || 3,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
        options: '-c search_path=ezsign,public'
      });

      pool.on('error', (err) => {
        console.warn('[DB] Unexpected error on idle DB client:', err.message);
      });
    } catch (err) {
      console.warn('[DB] Failed to initialize DB pool for TX-Worker:', err.message);
      pool = null;
    }
  }
  return pool;
}

/**
 * Memperbarui status antrean ke SUBMITTED setelah berhasil kirim tx ke Besu.
 * @param {object} params
 * @param {string} [params.correlationId] - Correlation ID dari request.
 * @param {string} [params.userHash] - Hash user (0x...).
 * @param {string} params.txHash - Hash transaksi Ethereum on-chain.
 * @returns {Promise<boolean>}
 */
async function updateStatusSubmitted({ correlationId, userHash, txHash }) {
  if (!txHash) return false;

  const db = getDbPool();
  if (!db) return false;

  try {
    let result = null;

    if (correlationId) {
      result = await db.query(
        `UPDATE ezsign.audit_log_cache
         SET status = 'SUBMITTED',
             tx_hash = $1,
             submitted_at = NOW(),
             updated_at = NOW()
         WHERE correlation_id = $2
         RETURNING id, correlation_id;`,
        [txHash, correlationId]
      );
    }

    // Fallback pencocokan jika correlationId tidak ketemu atau tidak disertakan
    if ((!result || result.rowCount === 0) && userHash) {
      result = await db.query(
        `UPDATE ezsign.audit_log_cache
         SET status = 'SUBMITTED',
             tx_hash = $1,
             submitted_at = NOW(),
             updated_at = NOW()
         WHERE id = (
           SELECT id FROM ezsign.audit_log_cache
           WHERE user_hash = $2 AND status = 'QUEUED' AND tx_hash IS NULL
           ORDER BY queued_at DESC LIMIT 1
         )
         RETURNING id, correlation_id;`,
        [txHash, userHash]
      );
    }

    if (result && result.rowCount > 0) {
      console.log(
        `[DB] audit_log_cache updated to SUBMITTED for correlationId: ${correlationId || result.rows[0].correlation_id}, txHash: ${txHash}`
      );
      return true;
    }
    return false;
  } catch (error) {
    console.warn(`[DB] Failed to update audit_log_cache to SUBMITTED: ${error.message}`);
    return false;
  }
}

/**
 * Memperbarui status antrean ke FAILED jika pengiriman transaksi gagal mutlak.
 * @param {object} params
 * @param {string} [params.correlationId]
 * @param {string} [params.userHash]
 * @param {string} params.errorMessage
 * @param {string} [params.errorStage]
 * @returns {Promise<boolean>}
 */
async function updateStatusFailed({ correlationId, userHash, errorMessage, errorStage }) {
  const db = getDbPool();
  if (!db) return false;

  try {
    let result = null;
    const sanitizedMsg = String(errorMessage || 'Unknown error').slice(0, 1000);
    const stage = errorStage ? String(errorStage).slice(0, 50) : null;

    if (correlationId) {
      result = await db.query(
        `UPDATE ezsign.audit_log_cache
         SET status = 'FAILED',
             error_message = $1,
             error_stage = $3,
             updated_at = NOW()
         WHERE correlation_id = $2
         RETURNING id, correlation_id;`,
        [sanitizedMsg, correlationId, stage]
      );
    }

    if ((!result || result.rowCount === 0) && userHash) {
      result = await db.query(
        `UPDATE ezsign.audit_log_cache
         SET status = 'FAILED',
             error_message = $1,
             error_stage = $3,
             updated_at = NOW()
         WHERE id = (
           SELECT id FROM ezsign.audit_log_cache
           WHERE user_hash = $2 AND status IN ('QUEUED', 'SUBMITTED')
           ORDER BY queued_at DESC LIMIT 1
         )
         RETURNING id, correlation_id;`,
        [sanitizedMsg, userHash, stage]
      );
    }

    if (result && result.rowCount > 0) {
      console.warn(
        `[DB] audit_log_cache updated to FAILED for correlationId: ${correlationId || result.rows[0].correlation_id}`
      );
      return true;
    }
    return false;
  } catch (error) {
    console.warn(`[DB] Failed to update audit_log_cache to FAILED: ${error.message}`);
    return false;
  }
}

/**
 * Menutup pool koneksi database secara bersih.
 */
async function close() {
  if (pool) {
    try {
      await pool.end();
    } catch {
      // Ignored during shutdown
    }
    pool = null;
  }
}

module.exports = {
  getDbPool,
  updateStatusSubmitted,
  updateStatusFailed,
  close
};
