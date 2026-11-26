#!/usr/bin/env node
/**
 * scripts/reset-nonce.js — Skrip Operasional Darurat Pemulihan Nonce (P-05)
 * 
 * Tujuan:
 * 1. Mengeliminasi nonce drift masif antara Redis hash `ezsign:wallet_nonces` dan blockchain Besu.
 * 2. Membaca status on-chain riil via `eth_getTransactionCount(wallet, 'latest')` untuk setiap dompet
 *    di `WALLET_POOL`.
 * 3. Menimpa nilai nonce di Redis secara tepat dan atomik.
 * 4. Membersihkan residu akun dompet usang yang tidak lagi terdaftar pada pool aktif.
 */

'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const redis = require('redis');
const axios = require('axios');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const BESU_RPC_URL = process.env.BESU_RPC_URL || 'http://localhost:8545';
const HASH_KEY = 'ezsign:wallet_nonces';

async function verifyNonces({ redisUrl = REDIS_URL, besuRpcUrl = BESU_RPC_URL, quiet = false } = {}) {
  const rawPool = process.env.WALLET_POOL || '';
  const pool = rawPool
    .split(',')
    .map((w) => w.trim())
    .filter((w) => w.length > 0);

  if (pool.length === 0) {
    if (!quiet) console.error('[FAIL] WALLET_POOL kosong atau tidak terdefinisi pada berkas .env!');
    return { inSync: false, totalDrift: 0, details: [] };
  }

  const redisClient = redis.createClient({ url: redisUrl });
  redisClient.on('error', (err) => {
    if (!quiet) console.error('[Redis Error]', err.message);
  });

  try {
    await redisClient.connect();
    let driftDetected = false;
    let totalDrift = 0;
    const details = [];

    for (let i = 0; i < pool.length; i++) {
      const walletAddress = pool[i];
      const redisNonceStr = await redisClient.hGet(HASH_KEY, walletAddress);
      const redisNonce = redisNonceStr !== null ? parseInt(redisNonceStr, 10) : 0;

      const rpcCheck = await axios.post(
        besuRpcUrl,
        {
          jsonrpc: '2.0',
          method: 'eth_getTransactionCount',
          params: [walletAddress, 'latest'],
          id: i + 1
        },
        { timeout: 5000 }
      );
      const onChainNonce = parseInt(rpcCheck.data.result, 16);

      const rpcCheckPending = await axios.post(
        besuRpcUrl,
        {
          jsonrpc: '2.0',
          method: 'eth_getTransactionCount',
          params: [walletAddress, 'pending'],
          id: i + 100
        },
        { timeout: 5000 }
      );
      const pendingNonce = parseInt(rpcCheckPending.data.result, 16);

      const inFlight = pendingNonce - onChainNonce;
      const drift = Math.abs(redisNonce - pendingNonce);
      totalDrift += drift;

      const synced = redisNonce === pendingNonce || redisNonce === onChainNonce;
      if (!synced) driftDetected = true;

      let statusStr = 'DESINKRON';
      if (redisNonce === onChainNonce) {
        statusStr = 'SINKRON (Mined)';
      } else if (redisNonce === pendingNonce) {
        statusStr = `SINKRON (${inFlight} mempool)`;
      }

      details.push({ wallet: walletAddress, redisNonce, onChainNonce, pendingNonce, drift, synced });
      if (!quiet) {
        console.log(
          `[Check] Dompet #${String(i + 1).padStart(2, '0')} (${walletAddress.slice(0, 10)}...${walletAddress.slice(-4)}) | ` +
          `Redis: ${String(redisNonce).padStart(4, ' ')} | ` +
          `On-Chain: ${String(onChainNonce).padStart(4, ' ')} | ` +
          `Pending: ${String(pendingNonce).padStart(4, ' ')} | ` +
          `Drift: ${String(drift).padStart(4, ' ')} | ` +
          `Status: ${statusStr}`
        );
      }
    }

    await redisClient.quit();
    return { inSync: !driftDetected, totalDrift, details };
  } catch (error) {
    if (redisClient.isOpen) await redisClient.quit();
    throw error;
  }
}

async function resetNonces({ redisUrl = REDIS_URL, besuRpcUrl = BESU_RPC_URL, quiet = false } = {}) {
  if (!quiet) {
    console.log('================================================================');
    console.log('       EZSIGN CORE — RESET & REKONSILIASI NONCE OPERASIONAL     ');
    console.log('================================================================');
    console.log(`Target Redis    : ${redisUrl}`);
    console.log(`Target Besu RPC : ${besuRpcUrl}`);
    console.log(`Hash Key Redis  : ${HASH_KEY}`);
  }

  const rawPool = process.env.WALLET_POOL || '';
  const pool = rawPool
    .split(',')
    .map((w) => w.trim())
    .filter((w) => w.length > 0);

  if (pool.length === 0) {
    if (!quiet) console.error('[FAIL] WALLET_POOL kosong atau tidak terdefinisi pada berkas .env!');
    throw new Error('WALLET_POOL kosong atau tidak terdefinisi pada berkas .env!');
  }

  if (!quiet) {
    console.log(`Jumlah Dompet   : ${pool.length} dompet aktif terkonfigurasi\n`);
  }

  const redisClient = redis.createClient({ url: redisUrl });
  redisClient.on('error', (err) => {
    if (!quiet) console.error('[Redis Error]', err.message);
  });

  try {
    await redisClient.connect();
    if (!quiet) console.log('[OK] Terhubung ke server Redis.');

    // 1. Bersihkan entri usang / stale wallet dari hash
    const existingFields = await redisClient.hKeys(HASH_KEY);
    const activePoolSet = new Set(pool.map((a) => a.toLowerCase()));
    let staleCount = 0;

    for (const field of existingFields) {
      if (!activePoolSet.has(String(field).toLowerCase())) {
        await redisClient.hDel(HASH_KEY, field);
        if (!quiet) console.log(`[Clean] Menghapus residu dompet usang dari Redis: ${field}`);
        staleCount++;
      }
    }
    if (staleCount > 0 && !quiet) {
      console.log(`[Clean] Total ${staleCount} entri residu berhasil dibersihkan.\n`);
    }

    // 2. Iterasi setiap dompet di WALLET_POOL dan sinkronkan dengan on-chain status
    if (!quiet) console.log('--- Memulai Sinkronisasi Nonce per Dompet ---');
    let syncedCount = 0;
    let totalDriftResolved = 0;
    const details = [];

    for (let i = 0; i < pool.length; i++) {
      const walletAddress = pool[i];
      let onChainNonce = 0;
      let pendingNonce = 0;

      try {
        const rpcRes = await axios.post(
          besuRpcUrl,
          {
            jsonrpc: '2.0',
            method: 'eth_getTransactionCount',
            params: [walletAddress, 'latest'],
            id: i + 1
          },
          { timeout: 10000 }
        );

        if (rpcRes.data.error) {
          throw new Error(rpcRes.data.error.message || JSON.stringify(rpcRes.data.error));
        }

        onChainNonce = parseInt(rpcRes.data.result, 16);

        const rpcPendingRes = await axios.post(
          besuRpcUrl,
          {
            jsonrpc: '2.0',
            method: 'eth_getTransactionCount',
            params: [walletAddress, 'pending'],
            id: i + 100
          },
          { timeout: 10000 }
        );
        pendingNonce = parseInt(rpcPendingRes.data.result, 16);
      } catch (rpcErr) {
        if (!quiet) {
          console.error(
            `[FAIL] Gagal membaca nonce on-chain untuk dompet ${walletAddress}: ${rpcErr.message}`
          );
        }
        throw rpcErr;
      }

      // Ambil nilai nonce lama di Redis sebelum ditimpa
      const oldRedisNonceStr = await redisClient.hGet(HASH_KEY, walletAddress);
      const oldRedisNonce = oldRedisNonceStr !== null ? parseInt(oldRedisNonceStr, 10) : 0;
      
      // Target nonce: prioritaskan pending nonce jika ada transaksi aktif di mempool
      const targetNonce = pendingNonce >= onChainNonce ? pendingNonce : onChainNonce;
      const drift = oldRedisNonce - targetNonce;
      totalDriftResolved += Math.abs(drift);

      // Timpa nilai di Redis dengan nilai target yang valid
      await redisClient.hSet(HASH_KEY, walletAddress, targetNonce);

      details.push({
        wallet: walletAddress,
        oldRedisNonce,
        onChainNonce: targetNonce,
        drift,
        status: 'TERKOREKSI'
      });

      if (!quiet) {
        console.log(
          `[Sync] Dompet #${String(i + 1).padStart(2, '0')} (${walletAddress.slice(0, 10)}...${walletAddress.slice(-4)}) | ` +
          `Redis Lama: ${String(oldRedisNonce).padStart(4, ' ')} | ` +
          `Target: ${String(targetNonce).padStart(4, ' ')} (Mined: ${onChainNonce}, Pending: ${pendingNonce}) | ` +
          `Drift: ${String(drift).padStart(4, ' ')} -> [TERKOREKSI]`
        );
      }

      syncedCount++;
    }

    // 3. Verifikasi Akhir
    if (!quiet) console.log('\n--- Verifikasi Akhir Status Nonce ---');
    let driftRemaining = false;

    for (const walletAddress of pool) {
      const verifiedRedisNonce = parseInt((await redisClient.hGet(HASH_KEY, walletAddress)) || '0', 10);
      const rpcCheck = await axios.post(
        besuRpcUrl,
        {
          jsonrpc: '2.0',
          method: 'eth_getTransactionCount',
          params: [walletAddress, 'latest'],
          id: 999
        },
        { timeout: 5000 }
      );
      const rpcCheckPending = await axios.post(
        besuRpcUrl,
        {
          jsonrpc: '2.0',
          method: 'eth_getTransactionCount',
          params: [walletAddress, 'pending'],
          id: 1000
        },
        { timeout: 5000 }
      );
      const verifiedOnChain = parseInt(rpcCheck.data.result, 16);
      const verifiedPending = parseInt(rpcCheckPending.data.result, 16);

      if (verifiedRedisNonce !== verifiedOnChain && verifiedRedisNonce !== verifiedPending) {
        if (!quiet) {
          console.error(
            `[ERROR] Desinkronisasi terdeteksi pada ${walletAddress}: Redis=${verifiedRedisNonce}, Mined=${verifiedOnChain}, Pending=${verifiedPending}`
          );
        }
        driftRemaining = true;
      }
    }

    await redisClient.quit();

    if (driftRemaining) {
      if (!quiet) console.error('\n>>> SINKRONISASI NONCE GAGAL: Masih terdapat drift nonce! <<<');
      throw new Error('SINKRONISASI NONCE GAGAL: Masih terdapat drift nonce!');
    } else {
      if (!quiet) {
        console.log(`\n================================================================`);
        console.log(`>>> SINKRONISASI SUKSES: Seluruh ${syncedCount} dompet sinkron (Drift = 0) <<<`);
        console.log(`>>> Total akumulasi drift yang dinetralkan: ${totalDriftResolved} <<<`);
        console.log(`================================================================`);
      }
      return { totalSynced: syncedCount, totalDriftResolved, staleCount, details };
    }
  } catch (error) {
    if (redisClient.isOpen) {
      await redisClient.quit();
    }
    throw error;
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const isCheckOnly = args.includes('--check') || args.includes('--verify');

  if (isCheckOnly) {
    verifyNonces()
      .then((res) => {
        if (res.inSync) {
          console.log('\n>>> SEMUA DOMPET SINKRON: Drift = 0 <<<');
          process.exit(0);
        } else {
          console.error(`\n>>> DESINKRONISASI DITEMUKAN: Total Drift = ${res.totalDrift} <<<`);
          process.exit(1);
        }
      })
      .catch((err) => {
        console.error(`\n[FATAL] Kesalahan verifikasi nonce: ${err.message}`);
        process.exit(1);
      });
  } else {
    resetNonces()
      .then(() => process.exit(0))
      .catch((err) => {
        console.error(`\n[FATAL] Terjadi kesalahan kritis selama eksekusi: ${err.message}`);
        process.exit(1);
      });
  }
}

module.exports = { resetNonces, verifyNonces };
