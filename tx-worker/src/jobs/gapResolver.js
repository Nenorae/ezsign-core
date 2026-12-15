const walletManager = require('../core/walletManager');
const besuService = require('../services/besu');
const redisService = require('../services/redis');
const vaultService = require('../services/vault');
const txBuilder = require('../core/txBuilder');
const config = require('../config');

class GapResolver {
  constructor() {
    this.intervalId = null;
    this.suspectGaps = new Map();
    this.gapConfirmationMs = Number(process.env.GAP_CONFIRMATION_MS || 55000);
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
    this.suspectGaps.clear();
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
   * Evaluasi selisih antara nonce di RPC node dan nonce di Redis tanpa menimpa antrean mempool yang sehat.
   *
   * @param {string} walletAddress - Alamat dompet dari Wallet Pool
   * @param {number} [threshold]   - Ambang batas gap (default: config.tx.gapThreshold || 5)
   * @returns {Promise<Object>} Status resolusi gap
   */
  async checkAndResolve(walletAddress, threshold = (config.tx && config.tx.gapThreshold !== undefined ? config.tx.gapThreshold : 5)) {
    const walletKey = String(walletAddress || '').trim().toLowerCase();
    const rpcNonce = await besuService.getTransactionCount(walletAddress, 'latest');
    const redisNonce = await redisService.getNonce(walletAddress);

    let pendingNonce = rpcNonce;
    let pendingLookupOk = false;
    try {
      pendingNonce = await besuService.getTransactionCount(walletAddress, 'pending');
      pendingLookupOk = true;
    } catch (pendingErr) {
      console.warn(`[Gap Resolver] Pending nonce lookup failed for ${walletAddress}: ${pendingErr.message}`);
    }

    // Kasus 1: Redis tertinggal dari status on-chain/mempool (redisNonce < rpcNonce).
    // Segera perbarui Redis agar transaksi berikutnya tidak gagal 'Nonce too low'.
    if (redisNonce < rpcNonce) {
      const targetNonce = Math.max(rpcNonce, pendingNonce);
      this.suspectGaps.delete(walletKey);
      console.warn(`[Gap Resolver] Nonce desync: Redis (${redisNonce}) is behind on-chain RPC (${rpcNonce}) for ${walletAddress}. Resyncing Redis to ${targetNonce}...`);
      await redisService.setNonce(walletAddress, targetNonce);
      return { resolved: true, action: 'resync_behind', from: redisNonce, to: targetNonce };
    }

    // Kasus 2: Redis mendahului on-chain melebihi ambang batas (gap > threshold)
    if ((redisNonce - rpcNonce) > threshold) {
      if (!pendingLookupOk) {
        return { resolved: false, action: 'pending_query_failed', rpcNonce, redisNonce, threshold };
      }

      // Antrean mempool berurutan sehat dari rpcNonce hingga redisNonce - 1:
      // transaksi hanya menunggu giliran penambangan blok Besu. JANGAN pernah suntikkan empty tx!
      if (pendingNonce >= redisNonce) {
        this.suspectGaps.delete(walletKey);
        return {
          resolved: false,
          action: 'mempool_healthy_backlog',
          rpcNonce,
          pendingNonce,
          redisNonce,
          threshold
        };
      }

      let txPool = null;
      if (typeof besuService.getTxPoolStatusForAddress === 'function') {
        try {
          txPool = await besuService.getTxPoolStatusForAddress(walletAddress);
        } catch (_) {
          txPool = null;
        }
      }

      // Subkasus 2a: pendingNonce === rpcNonce -> cek apakah mempool benar-benar kosong (phantom drift)
      // atau memang ada transaksi terhenti di antrean queued di atas rpcNonce.
      if (pendingNonce === rpcNonce) {
        const hasQueuedHigher = Boolean(
          txPool?.supported &&
          [...txPool.queuedNonces, ...txPool.pendingNonces].some((n) => n > rpcNonce) &&
          !txPool.pendingNonces.has(rpcNonce)
        );
        if (!hasQueuedHigher) {
          this.suspectGaps.delete(walletKey);
          console.log(`[Gap Resolver] No pending txs in mempool. Resyncing Redis directly to on-chain nonce ${rpcNonce}...`);
          await redisService.setNonce(walletAddress, rpcNonce);
          return { resolved: true, action: 'resync_drift', from: redisNonce, to: rpcNonce };
        }
      }

      // Subkasus 2b: Terdapat kandidat gap nyata di missingNonce = pendingNonce
      // (nonce [rpcNonce .. pendingNonce - 1] dipastikan sudah berada berurutan di mempool).
      const missingNonce = pendingNonce;

      if (txPool?.supported) {
        if (txPool.pendingNonces.has(missingNonce)) {
          this.suspectGaps.delete(walletKey);
          return { resolved: false, action: 'mempool_healthy_backlog', rpcNonce, pendingNonce, redisNonce, threshold };
        }
        const hasHigherQueued = [...txPool.queuedNonces, ...txPool.pendingNonces].some((n) => n > missingNonce);
        if (!hasHigherQueued) {
          this.suspectGaps.delete(walletKey);
          return { resolved: false, action: 'no_queued_gap_detected', rpcNonce, pendingNonce, redisNonce, threshold };
        }
      } else {
        // Tanpa TXPOOL RPC, verifikasi bahwa gap di pendingNonce bertahan lintas minimal 2 siklus pengamatan
        // agar tidak bertabrakan dengan transaksi yang baru increment Redis dan sedang menandatangani di Vault.
        const now = Date.now();
        const prev = this.suspectGaps.get(walletKey);
        if (!prev || prev.pendingNonce !== missingNonce || prev.rpcNonce !== rpcNonce) {
          this.suspectGaps.set(walletKey, {
            rpcNonce,
            pendingNonce: missingNonce,
            redisNonce,
            firstSeenAt: now
          });
          return {
            resolved: false,
            action: 'mempool_observing_gap_candidate',
            rpcNonce,
            pendingNonce,
            redisNonce,
            missingNonce
          };
        }
        if ((now - prev.firstSeenAt) < this.gapConfirmationMs) {
          return {
            resolved: false,
            action: 'mempool_observing_gap_candidate',
            rpcNonce,
            pendingNonce,
            redisNonce,
            missingNonce
          };
        }
      }

      console.warn(`[Gap Resolver] Confirmed real nonce gap on ${walletAddress} at missingNonce=${missingNonce} (latest=${rpcNonce}, pending=${pendingNonce}, redis=${redisNonce}).`);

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
        this.suspectGaps.delete(walletKey);

        console.log(`[Gap Resolver] Successfully injected empty transaction. Dam opened! TxHash: ${txHash}`);
        return { resolved: true, action: 'inject_empty_tx', missingNonce, txHash };
      } catch (injectErr) {
        this.suspectGaps.delete(walletKey);
        const msg = (injectErr.message || '').toLowerCase();
        if (msg.includes('known transaction') || msg.includes('nonce too low') || msg.includes('underpriced')) {
          console.log(`[Gap Resolver] Nonce ${missingNonce} already acknowledged by node (${injectErr.message}). Syncing Redis to pendingNonce ${pendingNonce}...`);
          await redisService.setNonce(walletAddress, Math.max(rpcNonce, pendingNonce));
          return { resolved: true, action: 'resync_pending', from: redisNonce, to: pendingNonce };
        }
        throw injectErr;
      }
    }

    this.suspectGaps.delete(walletKey);
    return { resolved: false, rpcNonce, pendingNonce, redisNonce, threshold };
  }
}

module.exports = new GapResolver();
