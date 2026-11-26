// ezsign-core/shared/errorStages.js
// Standardized error stage constants across EzSign ecosystem

module.exports = Object.freeze({
  MIDDLEWARE_DB_WRITE:    'MIDDLEWARE_DB_WRITE',
  MIDDLEWARE_RMQ_PUBLISH: 'MIDDLEWARE_RMQ_PUBLISH',
  WORKER_REDIS_NONCE:    'WORKER_REDIS_NONCE',
  WORKER_VAULT_SIGN:     'WORKER_VAULT_SIGN',
  WORKER_BESU_RPC:       'WORKER_BESU_RPC',
  WORKER_ABI_ENCODE:     'WORKER_ABI_ENCODE',
  INDEXER_SYNC_ERROR:    'INDEXER_SYNC_ERROR',
});
