const { createClient } = require('redis');
const config = require('../config');

class RedisService {
  constructor() {
    this.client = createClient({
      url: config.redis.url
    });
    this.client.on('error', (err) => console.error('Redis Client Error', err));
    
    // Sesuai Spesifikasi: Struktur Hash dengan Key `ezsign:wallet_nonces`
    this.hashKey = config.redis.hashKey;
  }

  async connect() {
    if (!this.client.isOpen) {
      await this.client.connect();
    }
  }

  /**
   * Langkah 3: Atomic Nonce Fetching
   * Ambil dan tingkatkan nonce secara atomik di Redis untuk dompet yang terpilih.
   * 
   * @param {string} walletAddress - Alamat dompet yang dipilih (SELECTED_WALLET)
   * @returns {Promise<number>} ASSIGNED_NONCE (nonce mutlak untuk transaksi ini)
   */
  async getAndIncrementNonce(walletAddress) {
    await this.connect();
    
    // CURRENT_NONCE = HINCRBY ezsign:wallet_nonces SELECTED_WALLET 1
    const currentNonceStr = await this.client.hIncrBy(this.hashKey, walletAddress, 1);
    const currentNonce = parseInt(currentNonceStr, 10);
    
    // ASSIGNED_NONCE = CURRENT_NONCE - 1
    const assignedNonce = currentNonce - 1;
    
    return assignedNonce;
  }

  /**
   * Mengambil nonce spesifik dari Redis tanpa increment 
   * (Digunakan oleh fungsi Cron Gap Filler)
   * 
   * @param {string} walletAddress - Alamat dompet
   * @returns {Promise<number>} Nilai nonce di Redis
   */
  async getNonce(walletAddress) {
    await this.connect();
    const nonce = await this.client.hGet(this.hashKey, walletAddress);
    return nonce ? parseInt(nonce, 10) : 0;
  }

  /**
   * Langkah 4.2: Sinkronisasi Nonce Redis Saat Startup
   * 
   * @param {string} walletAddress - Alamat dompet
   * @param {number} rpcNonce - Nonce aktual dari RPC
   */
  async setNonce(walletAddress, rpcNonce) {
    await this.connect();
    // Simpan ke Redis dengan tipe struktur Hash, Field: Address, Value: Nonce
    await this.client.hSet(this.hashKey, walletAddress, rpcNonce);
  }

  /**
   * M-06: Mengambil seluruh field (alamat dompet) dari hash nonce.
   * Digunakan untuk mendeteksi residu dompet lama yang tidak lagi ada di WALLET_POOL.
   *
   * @returns {Promise<string[]>} Daftar field yang tersimpan di Redis
   */
  async getAllNonceFields() {
    await this.connect();
    return await this.client.hKeys(this.hashKey);
  }

  /**
   * M-06: Menghapus entri nonce dompet tertentu dari hash.
   *
   * @param {string} walletAddress - Alamat yang akan dihapus
   * @returns {Promise<number>} Jumlah field yang terhapus (0 atau 1)
   */
  async removeNonce(walletAddress) {
    await this.connect();
    return await this.client.hDel(this.hashKey, walletAddress);
  }
}

module.exports = new RedisService();
