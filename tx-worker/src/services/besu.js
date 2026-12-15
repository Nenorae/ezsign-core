const axios = require('axios');
const config = require('../config');

class BesuService {
  constructor() {
    // Sesuai spesifikasi: Node 5/6 Hyperledger Besu melalui HTTP port 8545
    // E-10: Konfigurasi diambil dari titik terpusat (tanpa dotenv berulang).
    this.rpcUrl = config.besu.rpcUrl;
  }

  /**
   * Langkah 6: Injeksi ke Jaringan
   * Mengirim transaksi mentah yang sudah ditandatangani ke jaringan Besu
   * 
   * @param {string} signedRawTx - Transaksi RLP heksadesimal yang ditandatangani KMS
   * @returns {Promise<string>} TxHash dari transaksi
   */
  async sendRawTransaction(signedRawTx) {
    const payload = {
      jsonrpc: '2.0',
      method: 'eth_sendRawTransaction', // Sesuai spesifikasi eth_sendRawTx
      params: [signedRawTx],
      id: new Date().getTime()
    };

    try {
      const response = await axios.post(this.rpcUrl, payload, {
        headers: { 'Content-Type': 'application/json' }
      });

      if (response.data.error) {
        throw new Error(response.data.error.message || JSON.stringify(response.data.error));
      }
      return response.data.result; // Mengembalikan TxHash
    } catch (error) {
      throw error;
    }
  }

  /**
   * Langkah 4.2: Sinkronisasi Nonce Redis Saat Startup
   * Mengambil nonce dari RPC saat startup. Lakukan kueri HANYA satu kali saja.
   * 
   * @param {string} address - Alamat dompet
   * @param {string} [tag='latest'] - Tag blok ('latest', 'pending', dll)
   * @returns {Promise<number>} Current nonce
   */
  async getTransactionCount(address, tag = 'latest') {
    const payload = {
      jsonrpc: '2.0',
      method: 'eth_getTransactionCount',
      params: [address, tag],
      id: new Date().getTime()
    };

    try {
      const response = await axios.post(this.rpcUrl, payload, {
        headers: { 'Content-Type': 'application/json' }
      });

      if (response.data.error) {
        throw new Error(response.data.error.message || JSON.stringify(response.data.error));
      }
      // Result dari JSON-RPC adalah hex string
      return parseInt(response.data.result, 16);
    } catch (error) {
      throw error;
    }
  }

  /**
   * Mengambil daftar transaksi pending/queued untuk alamat tertentu dari mempool Besu
   * apabila modul RPC TXPOOL diaktifkan. Jika TXPOOL dinonaktifkan (-32601), mengembalikan null.
   *
   * @param {string} address
   * @returns {Promise<{supported: boolean, method: string, pendingNonces: Set<number>, queuedNonces: Set<number>}|null>}
   */
  async getTxPoolStatusForAddress(address) {
    const targetLower = String(address || '').trim().toLowerCase();
    if (!targetLower) return null;

    const parseHexOrNum = (val) => {
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      const s = String(val || '').trim();
      if (!s) return NaN;
      return s.startsWith('0x') ? parseInt(s, 16) : Number(s);
    };

    try {
      const response = await axios.post(
        this.rpcUrl,
        { jsonrpc: '2.0', method: 'txpool_besuTransactions', params: [], id: Date.now() },
        { headers: { 'Content-Type': 'application/json' }, timeout: 4000 }
      );
      if (!response.data?.error && Array.isArray(response.data?.result)) {
        const pendingNonces = new Set();
        const queuedNonces = new Set();
        for (const tx of response.data.result) {
          if (String(tx.from || '').toLowerCase() !== targetLower) continue;
          const n = parseHexOrNum(tx.nonce);
          if (Number.isFinite(n)) {
            pendingNonces.add(n);
          }
        }
        return { supported: true, method: 'txpool_besuTransactions', pendingNonces, queuedNonces };
      }
    } catch {
      // Lanjut fallback txpool_content atau null
    }

    try {
      const response = await axios.post(
        this.rpcUrl,
        { jsonrpc: '2.0', method: 'txpool_content', params: [], id: Date.now() },
        { headers: { 'Content-Type': 'application/json' }, timeout: 4000 }
      );
      if (!response.data?.error && response.data?.result && typeof response.data.result === 'object') {
        const pendingNonces = new Set();
        const queuedNonces = new Set();
        const collectBucket = (bucket, targetSet) => {
          if (!bucket || typeof bucket !== 'object') return;
          for (const [fromAddr, nonceMap] of Object.entries(bucket)) {
            if (fromAddr.toLowerCase() !== targetLower || !nonceMap || typeof nonceMap !== 'object') continue;
            for (const nonceKey of Object.keys(nonceMap)) {
              const n = parseHexOrNum(nonceKey);
              if (Number.isFinite(n)) targetSet.add(n);
            }
          }
        };
        collectBucket(response.data.result.pending, pendingNonces);
        collectBucket(response.data.result.queued, queuedNonces);
        return { supported: true, method: 'txpool_content', pendingNonces, queuedNonces };
      }
    } catch {
      // TXPOOL RPC tidak aktif
    }

    return null;
  }
}

module.exports = new BesuService();
