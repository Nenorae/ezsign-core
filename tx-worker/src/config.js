// src/config.js (Manajemen Konfigurasi)
// - Menjadi satu-satunya titik pemuatan variabel lingkungan (.env) untuk seluruh
//   modul TX-Worker (menghindari duplikasi pemanggilan dotenv).
// - Menyimpan konfigurasi statis seperti ukuran WALLET_POOL, alamat Smart Contract,
//   BESU_CHAIN_ID, dan ABI untuk fungsi Log Saved.

const fs = require('fs');
const path = require('path');

// E-09/E-10: Pemuatan dotenv terpusat & senyap (quiet) menggunakan path absolut stabil.
if (!global.__EZSIGN_DOTENV_LOADED__) {
  const envCandidates = [
    process.env.DOTENV_CONFIG_PATH,
    path.resolve(__dirname, '../../.env'),
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../.env')
  ].filter(Boolean);

  for (const envPath of envCandidates) {
    if (fs.existsSync(envPath)) {
      require('dotenv').config({ path: envPath, quiet: true });
      global.__EZSIGN_DOTENV_LOADED__ = true;
      break;
    }
  }
}

const config = {
  // Konfigurasi Jaringan (Node 5/6 Hyperledger Besu)
  besu: {
    rpcUrl: process.env.BESU_RPC_URL || 'http://localhost:8545',
    chainId: process.env.BESU_CHAIN_ID ? parseInt(process.env.BESU_CHAIN_ID, 10) : 1337,
  },

  // Konfigurasi Message Broker
  // M4.2: Mendukung konsumsi multi-antrean via RABBITMQ_TX_QUEUES
  // (misal: 'web2_pending_signature_queue,web3_ready_queue')
  // dengan fallback backward-compatible ke RABBITMQ_TX_QUEUE.
  rabbitmq: {
    url: process.env.RABBITMQ_URL || 'amqp://localhost',
    queues: (() => {
      const raw =
        process.env.RABBITMQ_TX_QUEUES ||
        process.env.RABBITMQ_TX_QUEUE ||
        'web2_pending_signature_queue,web3_ready_queue';
      const parsed = raw.split(',').map((q) => q.trim()).filter(Boolean);
      if (
        parsed.length === 1 &&
        parsed[0] === 'web2_pending_signature_queue' &&
        process.env.RABBITMQ_WEB3_QUEUE
      ) {
        parsed.push(process.env.RABBITMQ_WEB3_QUEUE.trim());
      }
      return parsed;
    })(),
    queueName: process.env.RABBITMQ_TX_QUEUE || 'web2_pending_signature_queue'
  },

  // Konfigurasi HashiCorp Vault (KMS)
  // M-03: Gunakan plugin `vault-ethereum` pada path mount `ethereum/`.
  // walletAddress dipetakan ke nama akun (`eth-wallet-N`) untuk membentuk
  // endpoint /v1/{mountPath}/accounts/{accountName}/sign-tx.
  vault: {
    url: process.env.VAULT_ADDR || 'http://localhost:8200',
    token: process.env.VAULT_TOKEN || '',
    mountPath: process.env.VAULT_MOUNT_PATH || 'ethereum',
    accountPrefix: process.env.VAULT_ACCOUNT_PREFIX || 'eth-wallet-',
    // RPC yang dilihat plugin Vault saat sign-tx (opsional, untuk dokumentasi).
    ethRpcUrl: process.env.VAULT_ETH_RPC_URL || process.env.BESU_RPC_URL || '',
    // Opsi konfigurasi mode tanda tangan (M1): 'local' (ethers.Wallet EIP-155) atau 'plugin'
    signMode: process.env.VAULT_SIGN_MODE || 'local'
  },

  // Konfigurasi Redis (State Store)
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    hashKey: 'ezsign:wallet_nonces'
  },

  // Konfigurasi Database (PostgreSQL untuk ezsign.audit_log_cache - M3.1)
  db: {
    connectionString:
      process.env.DATABASE_URL ||
      (process.env.DB_HOST && process.env.DB_USER
        ? `postgresql://${encodeURIComponent(process.env.DB_USER)}:${encodeURIComponent(process.env.DB_PASSWORD || '')}@${process.env.DB_HOST}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || process.env.DB_DATABASE || ''}`
        : null),
    max: parseInt(process.env.DB_TXWORKER_POOL_MAX || '3', 10)
  },

  // Konfigurasi Parameter Transaksi & Smart Contract
  tx: {
    smartContractAddress: process.env.SMART_CONTRACT_ADDRESS || '',
    // Parameter Absolut untuk Zero-Gas Network
    gasLimit: 500000,
    gasPrice: 0
  },

  // Konfigurasi Wallet Pool
  wallet: {
    get pool() {
      const walletsEnv = process.env.WALLET_POOL || '';
      return walletsEnv
        .split(',')
        .map(w => w.replace(/^["'\s]+|["'\s]+$/g, '').trim())
        .filter(w => w !== '');
    }
  },

  // Definisi ABI statis
  abi: {
    // ABI interface EzSignLoggingLogicV1 (via proxy)
    CONTRACT_ABI: [
      'function recordVerification((bytes32 userHash, bytes32 dataHash, uint256 nonce, uint256 expiryTimestamp, address guarantor) payload, bytes clientSignature, bytes guarantorSignature) external returns (bytes32 auditId)',
      'function recordVerificationBatch((bytes32 userHash, bytes32 dataHash, uint256 nonce, uint256 expiryTimestamp, address guarantor)[] payloads, bytes[] clientSignatures, bytes[] guarantorSignatures) external returns (bytes32[] auditIds)',
      'function revokeAuditRecord(bytes32 auditId, string reason) external',
      'function batchRevokeAuditRecords(bytes32[] auditIds, string reason) external',
      'function totalAuditsRecorded() external view returns (uint256)',
      'function maxBatchSize() external view returns (uint256)',
      'function isPaused() external view returns (bool)',
      'function domainSeparator() external view returns (bytes32)'
    ],

    // Alamat guarantor yang terdaftar di AccessControlManager
    GUARANTOR_ADDRESS: process.env.GUARANTOR_ADDRESS || '',

    // Private key guarantor untuk menandatangani EIP-712 di sisi server
    GUARANTOR_PRIVATE_KEY: process.env.GUARANTOR_PRIVATE_KEY || '',

    // Versi kontrak (harus cocok dengan CONTRACT_VERSION di kontrak)
    CONTRACT_VERSION: process.env.CONTRACT_VERSION || '1.0.0',

    // Nama kontrak untuk domain separator EIP-712
    CONTRACT_NAME: process.env.CONTRACT_NAME || 'EzSignLogging',

    // Backward-compatible fallback jika ada modul lain yang membaca LOG_SAVED_FUNCTION
    LOG_SAVED_FUNCTION: process.env.ABI_LOG_SAVED_FUNCTION || 'recordVerification((bytes32,bytes32,uint256,uint256,address),bytes,bytes)'
  }
};

module.exports = config;
