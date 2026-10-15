// src/config.js (Manajemen Konfigurasi)
// - Menjadi satu-satunya titik pemuatan variabel lingkungan (.env) untuk seluruh
//   modul TX-Worker (menghindari duplikasi pemanggilan dotenv).
// - Menyimpan konfigurasi statis seperti ukuran WALLET_POOL, alamat Smart Contract,
//   BESU_CHAIN_ID, dan ABI untuk fungsi Log Saved.

const path = require('path');

// E-09/E-10: Pemuatan dotenv terpusat & senyap (quiet) agar tidak mengulang log injeksi.
if (!global.__EZSIGN_DOTENV_LOADED__) {
  require('dotenv').config({
    path: path.resolve(process.cwd(), '.env'),
    quiet: true
  });
  global.__EZSIGN_DOTENV_LOADED__ = true;
}

const config = {
  // Konfigurasi Jaringan (Node 5/6 Hyperledger Besu)
  besu: {
    rpcUrl: process.env.BESU_RPC_URL || 'http://localhost:8545',
    chainId: process.env.BESU_CHAIN_ID ? parseInt(process.env.BESU_CHAIN_ID, 10) : undefined,
  },

  // Konfigurasi Message Broker
  // K-01: Nama antrean konsumen diselaraskan dengan produsen (Middleware)
  // melalui satu variabel bersama `RABBITMQ_TX_QUEUE`.
  rabbitmq: {
    url: process.env.RABBITMQ_URL || 'amqp://localhost',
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
    ethRpcUrl: process.env.VAULT_ETH_RPC_URL || process.env.BESU_RPC_URL || ''
  },

  // Konfigurasi Redis (State Store)
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    hashKey: 'ezsign:wallet_nonces'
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
      return walletsEnv.split(',').map(w => w.trim()).filter(w => w !== '');
    }
  },

  // Definisi ABI statis
  abi: {
    // Sesuai dengan "<ENCODED_ABI_LOG_SAVED_FUNCTION>" pada perakitan
    // Parameter aktual disesuaikan dengan arsitektur kontrak ezSign
    LOG_SAVED_FUNCTION: process.env.ABI_LOG_SAVED_FUNCTION || 'logSaved(string,string,uint256)' 
  }
};

module.exports = config;
