const walletManager = require('../core/walletManager');
const besuService = require('../services/besu');
const redisService = require('../services/redis');
const vaultService = require('../services/vault');
const txBuilder = require('../core/txBuilder');
const config = require('../config');

class GapResolver {
  constructor() {
    this.intervalId = null;
  }

  /**
   * Memulai cron job Gap Filler setiap 60 detik
   */
  start() {
    // 60.000 ms = 60 detik
    this.intervalId = setInterval(() => this.run(), 60000);
    console.log('[Gap Resolver] Started cron job (evaluating every 60s)');
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  async run() {
    const pool = walletManager.getPool();
    const results = [];
    for (const walletAddress of pool) {
      try {
        const result = await this.checkAndResolve(walletAddress);
        results.push({ wallet: walletAddress, ...result });
      } catch (error) {
        console.error(`[Gap Resolver] Error evaluating wallet ${walletAddress}:`, error.message);
        results.push({ wallet: walletAddress, error: error.message });
      }
    }
    return results;
  }

  /**
   * Langkah 6: Mitigasi Anomali Nonce
   * Evaluasi selisih antara nonce di RPC node dan nonce di Redis
   * 
   * @param {string} walletAddress - Alamat dompet dari Wallet Pool
   * @param {number} [threshold]   - Ambang batas gap (default: config.tx.gapThreshold || 5)
   * @returns {Promise<Object>} Status resolusi gap
   */
  async checkAndResolve(walletAddress, threshold = (config.tx && config.tx.gapThreshold !== undefined ? config.tx.gapThreshold : 5)) {
    const rpcNonce = await besuService.getTransactionCount(walletAddress, 'latest');
    const redisNonce = await redisService.getNonce(walletAddress);

    // Kasus 1: Redis tertinggal dari status on-chain (redisNonce < rpcNonce).
    // Terjadi jika ada transaksi yang dieksekusi di luar worker atau Redis ter-flush.
    // Segera perbarui Redis ke rpcNonce agar transaksi berikutnya tidak gagal 'Nonce too low'.
    if (redisNonce < rpcNonce) {
      console.warn(`[Gap Resolver] Nonce desync: Redis (${redisNonce}) is behind on-chain RPC (${rpcNonce}) for ${walletAddress}. Resyncing Redis...`);
      await redisService.setNonce(walletAddress, rpcNonce);
      return { resolved: true, action: 'resync_behind', from: redisNonce, to: rpcNonce };
    }

    // Kasus 2: Redis mendahului on-chain melebihi ambang batas (gap > threshold)
    if ((redisNonce - rpcNonce) > threshold) {
      console.warn(`[Gap Resolver] Gap detected on ${walletAddress}. RPC: ${rpcNonce}, Redis: ${redisNonce}, Threshold: ${threshold}`);
      
      let pendingNonce = rpcNonce;
      try {
        pendingNonce = await besuService.getTransactionCount(walletAddress, 'pending');
      } catch (_) {}

      if (pendingNonce === rpcNonce) {
        // Tidak ada transaksi tertahan di mempool; selisih nonce adalah phantom drift di Redis
        console.log(`[Gap Resolver] No pending txs in mempool. Resyncing Redis directly to on-chain nonce ${rpcNonce}...`);
        await redisService.setNonce(walletAddress, rpcNonce);
        return { resolved: true, action: 'resync_drift', from: redisNonce, to: rpcNonce };
      } else {
        // Terdapat transaksi tertunda di mempool; suntikkan transaksi kosong untuk mengisi gap yang hilang
        const missingNonce = rpcNonce;
        const emptyTx = {
          to: walletAddress,
          data: '0x',
          value: '0x0',
          nonce: missingNonce,
          gasLimit: config.tx.gasLimit || 500000,
          gasPrice: config.tx.gasPrice !== undefined ? config.tx.gasPrice : 0,
          chainId: txBuilder.chainId || config.besu.chainId || 1337
        };

        console.log(`[Gap Resolver] Injecting empty transaction (0 ETH to self) for missing nonce ${missingNonce}...`);
        
        try {
          const signedRawTx = await vaultService.signTransaction(walletAddress, emptyTx);
          const txHash = await besuService.sendRawTransaction(signedRawTx);
          
          console.log(`[Gap Resolver] Successfully injected empty transaction. Dam opened! TxHash: ${txHash}`);
          return { resolved: true, action: 'inject_empty_tx', missingNonce, txHash };
        } catch (injectErr) {
          const msg = (injectErr.message || '').toLowerCase();
          if (msg.includes('known transaction') || msg.includes('nonce too low') || msg.includes('underpriced')) {
            console.log(`[Gap Resolver] Nonce ${missingNonce} already acknowledged by node (${injectErr.message}). Syncing Redis to pendingNonce ${pendingNonce}...`);
            await redisService.setNonce(walletAddress, Math.max(rpcNonce, pendingNonce));
            return { resolved: true, action: 'resync_pending', from: redisNonce, to: pendingNonce };
          }
          throw injectErr;
        }
      }
    }

    return { resolved: false, rpcNonce, redisNonce, threshold };
  }
}

module.exports = new GapResolver();
