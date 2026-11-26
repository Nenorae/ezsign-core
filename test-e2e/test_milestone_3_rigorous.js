#!/usr/bin/env node
/**
 * test-e2e/test_milestone_3_rigorous.js
 * 
 * Pengujian Riil & Komprehensif Milestone 3 (Tata Kelola Nonce, Rollback Otomatis & Pemulihan Gap)
 * Sesuai Dokumen Acuan MILESTONE_PERBAIKAN_SISTEM_EZSIGN.md (P-05)
 * 
 * Pengujian ini menguji fakta nyata (bukan passing palsu):
 * - Konektivitas nyata ke Redis & Besu QBFT RPC (Chain ID: 1337)
 * - Eksekusi HINCRBY dan decrement atomik
 * - Guard batas bawah nonce (non-negative)
 * - Stress test konkurensi nonce Redis
 * - Reconciliator reset-nonce.js (stale key cleaning & on-chain sync)
 * - Rollback processMessage saat absolute failure (revert / RPC error)
 * - Timeout detection (ETIMEDOUT / ECONNABORTED)
 * - Nonce too low auto-resync
 * - GapResolver recovery logic & valid empty tx signing
 */

'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { ethers } = require('ethers');
const axios = require('axios');
const redisService = require('../tx-worker/src/services/redis');
const walletManager = require('../tx-worker/src/core/walletManager');
const txBuilder = require('../tx-worker/src/core/txBuilder');
const vaultService = require('../tx-worker/src/services/vault');
const besuService = require('../tx-worker/src/services/besu');
const gapResolver = require('../tx-worker/src/jobs/gapResolver');
const rabbitmqService = require('../tx-worker/src/services/rabbitmq');
const { processMessage } = require('../tx-worker/src/index');
const { resetNonces, verifyNonces } = require('../scripts/reset-nonce');

let passedTests = 0;
let failedTests = 0;

function assert(condition, testName, detail = '') {
  if (condition) {
    console.log(`  [PASS] ${testName} ${detail ? `(${detail})` : ''}`);
    passedTests++;
  } else {
    console.error(`  [FAIL] ${testName} ${detail ? `(${detail})` : ''}`);
    failedTests++;
  }
}

async function runMilestone3TestSuite() {
  console.log('================================================================');
  console.log('    TEST SUITE RIIL MILESTONE 3: TATA KELOLA NONCE & PEMULIHAN  ');
  console.log('================================================================\n');

  const pool = walletManager.getPool();
  assert(pool.length === 10, 'M3-Pre: Kelengkapan Wallet Pool', `Total: ${pool.length} dompet`);

  // ====================================================================
  // BAGIAN 1: UJI ATOMIK REDIS (INCREMENT, DECREMENT, GUARD & CONCURRENCY)
  // ====================================================================
  console.log('\n--- 1. Uji Operasi Atomik Redis Nonce & Guard Negatif ---');
  const testWallet = pool[0];
  const initialNonce = await redisService.getNonce(testWallet);

  // 1.1 Increment atomik
  const assigned = await redisService.getAndIncrementNonce(testWallet);
  const afterInc = await redisService.getNonce(testWallet);
  assert(assigned === initialNonce, 'M3.2-1: getAndIncrementNonce mengembalikan nonce awal', `assigned: ${assigned}, init: ${initialNonce}`);
  assert(afterInc === initialNonce + 1, 'M3.2-2: Nilai Redis bertambah 1 setelah increment', `Redis: ${afterInc}`);

  // 1.2 Decrement atomik (Rollback)
  const afterDec = await redisService.decrementNonce(testWallet);
  const verifyDec = await redisService.getNonce(testWallet);
  assert(afterDec === initialNonce, 'M3.2-3: decrementNonce mengembalikan nonce ke nilai semula', `afterDec: ${afterDec}`);
  assert(verifyDec === initialNonce, 'M3.2-4: State Redis sinkron sempurna pasca-decrement (Drift = 0)', `Redis: ${verifyDec}`);

  // 1.3 Underflow Guard (Nonce tidak boleh negatif)
  const deadWallet = '0x000000000000000000000000000000000000dead';
  await redisService.setNonce(deadWallet, 0);
  const decZero = await redisService.decrementNonce(deadWallet);
  assert(decZero === 0, 'M3.2-5: Guard non-negative: decrement dari 0 tetap 0', `Hasil: ${decZero}`);
  await redisService.removeNonce(deadWallet);

  // 1.4 Stress Test Konkurensi Atomik (50 concurrent increment + 50 concurrent decrement)
  console.log('\n--- 1.4 Uji Stres Konkurensi Atomik Redis (50 concurrent +/-) ---');
  const baseNonce = await redisService.getNonce(testWallet);
  const ops = [];
  for (let i = 0; i < 50; i++) {
    ops.push(redisService.getAndIncrementNonce(testWallet));
    ops.push(redisService.decrementNonce(testWallet));
  }
  await Promise.all(ops);
  const finalConcurrentNonce = await redisService.getNonce(testWallet);
  assert(
    finalConcurrentNonce === baseNonce,
    'M3.2-6: Nonce tetap konsisten sempurna setelah 100 operasi konkruen acak',
    `Awal: ${baseNonce}, Akhir: ${finalConcurrentNonce}`
  );

  // ====================================================================
  // BAGIAN 2: UJI SKRIP OPERASIONAL RESET-NONCE.JS (M3.1)
  // ====================================================================
  console.log('\n--- 2. Uji Skrip Operasional scripts/reset-nonce.js ---');

  // 2.1 Simulasi Pencemaran State: Stale Key & Nonce Drift Buatan
  const staleKey1 = '0x1111111111111111111111111111111111111111';
  const staleKey2 = '0x2222222222222222222222222222222222222222';
  await redisService.setNonce(staleKey1, 999);
  await redisService.setNonce(staleKey2, 888);

  // Suntikkan drift pada dompet 1 dan dompet 2
  await redisService.setNonce(pool[0], 777);
  await redisService.setNonce(pool[1], 555);

  const preCheck = await verifyNonces({ quiet: true });
  assert(!preCheck.inSync, 'M3.1-1: verifyNonces mendeteksi drift sebelum reset', `Drift: ${preCheck.totalDrift}`);

  // 2.2 Jalankan resetNonces()
  const resetRes = await resetNonces({ quiet: true });
  assert(resetRes.totalSynced === 10, 'M3.1-2: resetNonces menyinkronkan seluruh 10 dompet pool', `Synced: ${resetRes.totalSynced}`);
  assert(resetRes.staleCount >= 2, 'M3.1-3: resetNonces membersihkan residu dompet usang', `Stale dibersihkan: ${resetRes.staleCount}`);
  assert(resetRes.totalDriftResolved > 0, 'M3.1-4: Akumulasi drift berhasil dinetralkan', `Drift dinetralkan: ${resetRes.totalDriftResolved}`);

  // 2.3 Verifikasi Pasca Reset
  const postCheck = await verifyNonces({ quiet: true });
  assert(postCheck.inSync, 'M3.1-5: Seluruh dompet sinkron 100% pasca reset (Drift = 0)', `Drift tersisa: ${postCheck.totalDrift}`);

  // ====================================================================
  // BAGIAN 3: UJI ROLLBACK OTOMATIS SAAT KEGAGALAN DI PROCESSMESSAGE (M3.3)
  // ====================================================================
  console.log('\n--- 3. Uji Rollback Otomatis di tx-worker/src/index.js ---');

  // Spy pada antrean RabbitMQ
  let ackCount = 0;
  let nackCount = 0;
  rabbitmqService.ack = () => { ackCount++; };
  rabbitmqService.nack = (msg, req) => { nackCount++; };

  // 3.1 Kegagalan Mutlak (Reverted / RPC Error): Nonce Harus di-Rollback
  const workerWalletFail = walletManager.selectWallet(7);
  const nonceBeforeFail = await redisService.getNonce(workerWalletFail);

  const origSendRaw = besuService.sendRawTransaction;
  besuService.sendRawTransaction = async () => {
    throw new Error('RPC reject: execution reverted: SV_SignatureMismatch');
  };

  const dummyUserHash = ethers.keccak256(ethers.toUtf8Bytes('user-fail-sim-1'));
  const dummySignature = '0x' + '22'.repeat(65);
  const failContent = {
    userHash: dummyUserHash,
    docType: 'KTP',
    signature: dummySignature,
    timestamp: Math.floor(Date.now() / 1000),
    clientType: 'web2'
  };
  const failMsg = { fields: { deliveryTag: 7 } };

  ackCount = 0; nackCount = 0;
  await processMessage(failMsg, failContent);

  const nonceAfterFail = await redisService.getNonce(workerWalletFail);
  assert(nackCount === 1, 'M3.3-1: Pesan absolute failure dikirim ke DLQ via NACK', `nackCount: ${nackCount}`);
  assert(ackCount === 0, 'M3.3-2: Pesan absolute failure TIDAK di-ACK', `ackCount: ${ackCount}`);
  assert(
    nonceAfterFail === nonceBeforeFail,
    'M3.3-3: Nonce Redis di-rollback secara atomik (Drift = 0)',
    `Sebelum: ${nonceBeforeFail}, Sesudah: ${nonceAfterFail}`
  );

  // 3.2 Kasus Timeout Jaringan: Pesan di-ACK, Nonce TIDAK di-Rollback (Tetap di Mempool)
  besuService.sendRawTransaction = async () => {
    const err = new Error('connect ETIMEDOUT 100.73.28.17:8545');
    err.code = 'ETIMEDOUT';
    throw err;
  };

  const workerWalletTimeout = walletManager.selectWallet(3);
  const nonceBeforeTimeout = await redisService.getNonce(workerWalletTimeout);

  ackCount = 0; nackCount = 0;
  const timeoutMsg = { fields: { deliveryTag: 3 } };
  await processMessage(timeoutMsg, failContent);

  const nonceAfterTimeout = await redisService.getNonce(workerWalletTimeout);
  assert(ackCount === 1, 'M3.3-4: Pesan timeout di-ACK untuk membiarkan tx di mempool', `ackCount: ${ackCount}`);
  assert(nackCount === 0, 'M3.3-5: Pesan timeout TIDAK di-NACK ke DLQ', `nackCount: ${nackCount}`);
  assert(
    nonceAfterTimeout === nonceBeforeTimeout + 1,
    'M3.3-6: Nonce timeout TIDAK di-rollback agar tidak merusak urutan mempool',
    `Sebelum: ${nonceBeforeTimeout}, Sesudah: ${nonceAfterTimeout}`
  );
  // Pulihkan nonce dompet timeout
  await redisService.setNonce(workerWalletTimeout, nonceBeforeTimeout);

  // 3.3 Penanganan Desinkronisasi 'Nonce too low': Auto-Resync ke RPC Latest
  besuService.sendRawTransaction = origSendRaw; // Kembalikan fungsi riil
  const workerWalletLow = walletManager.selectWallet(2);
  const realOnChainNonce = await besuService.getTransactionCount(workerWalletLow, 'latest');

  // Sengaja set Redis ke nilai yang terlalu rendah (misal 2)
  await redisService.setNonce(workerWalletLow, 2);

  ackCount = 0; nackCount = 0;
  const lowMsg = { fields: { deliveryTag: 2 } };
  await processMessage(lowMsg, failContent);

  const nonceAfterLow = await redisService.getNonce(workerWalletLow);
  assert(
    nonceAfterLow === realOnChainNonce,
    'M3.3-7: Error Nonce too low langsung memicu auto-resync Redis ke on-chain latest',
    `Redis: ${nonceAfterLow}, On-Chain: ${realOnChainNonce}`
  );

  // ====================================================================
  // BAGIAN 4: UJI GAP RESOLVER CRON LOGIC (M3.4)
  // ====================================================================
  console.log('\n--- 4. Uji Logika Pemulihan Gap Nonce di gapResolver.js ---');

  const gapWallet = pool[4];
  const rpcNonceActual = await besuService.getTransactionCount(gapWallet, 'latest');

  // 4.1 Kasus 1: Redis tertinggal dari RPC on-chain (redisNonce < rpcNonce)
  await redisService.setNonce(gapWallet, rpcNonceActual - 3);
  const resCase1 = await gapResolver.checkAndResolve(gapWallet);
  const redisCase1 = await redisService.getNonce(gapWallet);
  assert(resCase1.resolved && resCase1.action === 'resync_behind', 'M3.4-1: GapResolver mendeteksi Redis tertinggal dan melakukan resync', `Action: ${resCase1.action}`);
  assert(redisCase1 === rpcNonceActual, 'M3.4-2: State Redis pulih selaras on-chain', `Redis: ${redisCase1}, On-Chain: ${rpcNonceActual}`);

  // 4.2 Kasus 2: Phantom drift di Redis (redisNonce > rpcNonce + 5, txpool kosong)
  await redisService.setNonce(gapWallet, rpcNonceActual + 15);
  const resCase2 = await gapResolver.checkAndResolve(gapWallet, 5);
  const redisCase2 = await redisService.getNonce(gapWallet);
  assert(resCase2.resolved && resCase2.action === 'resync_drift', 'M3.4-3: GapResolver mendeteksi phantom drift dan menyelaraskan Redis', `Action: ${resCase2.action}`);
  assert(redisCase2 === rpcNonceActual, 'M3.4-4: State Redis dikoreksi kembali ke on-chain count', `Redis: ${redisCase2}`);

  // 4.3 Kasus 3: Verifikasi tanda tangan transaksi kosong (empty tx) patuh EIP-155
  console.log('\n--- 4.3 Verifikasi Tanda Tangan Empty Transaction EIP-155 ---');
  const emptyTxDraft = {
    to: gapWallet,
    data: '0x',
    value: '0x0',
    nonce: rpcNonceActual,
    gasLimit: 500000,
    gasPrice: 0,
    chainId: 1337
  };
  const signedEmptyTx = await vaultService.signTransaction(gapWallet, emptyTxDraft);
  const parsedEmpty = ethers.Transaction.from(signedEmptyTx);
  assert(parsedEmpty.gasLimit == 500000n, 'M3.4-5: Empty Tx gasLimit = 500000', `gasLimit: ${parsedEmpty.gasLimit}`);
  assert(parsedEmpty.gasPrice == 0n, 'M3.4-6: Empty Tx gasPrice = 0', `gasPrice: ${parsedEmpty.gasPrice}`);
  assert(parsedEmpty.chainId == 1337n, 'M3.4-7: Empty Tx chainId = 1337 (EIP-155)', `chainId: ${parsedEmpty.chainId}`);
  assert(parsedEmpty.from.toLowerCase() === gapWallet.toLowerCase(), 'M3.4-8: Pengirim cocok dengan dompet target', `From: ${parsedEmpty.from}`);

  // ====================================================================
  // BAGIAN 5: VERIFIKASI AKHIR SINKRONISASI SELURUH 10 DOMPET POOL
  // ====================================================================
  console.log('\n--- 5. Verifikasi Akhir Nonce Seluruh 10 Dompet Pool ---');
  let allPoolInSync = true;
  for (let i = 0; i < pool.length; i++) {
    const w = pool[i];
    const rNonce = await redisService.getNonce(w);
    const ocNonce = await besuService.getTransactionCount(w, 'latest');
    const isSync = rNonce === ocNonce;
    if (!isSync) allPoolInSync = false;
    console.log(`  Dompet #${String(i+1).padStart(2,'0')} (${w.slice(0,10)}...${w.slice(-4)}) | Redis: ${String(rNonce).padStart(4)} | On-Chain: ${String(ocNonce).padStart(4)} | Drift: ${Math.abs(rNonce - ocNonce)} | ${isSync ? '[OK]' : '[MISMATCH]'}`);
  }
  assert(allPoolInSync, 'M3-Final: 100% Seluruh 10 Dompet Pool Sinkron Tanpa Drift (Drift = 0)');

  // Bersihkan koneksi
  await redisService.disconnect();

  console.log('\n================================================================');
  console.log(`HASIL AKHIR TEST SUITE MILESTONE 3: ${passedTests} LULUS, ${failedTests} GAGAL`);
  console.log('================================================================');

  if (failedTests === 0) {
    console.log('>>> SEMUA PENGUJIAN MILESTONE 3 LULUS SESUAI FAKTA NYATA <<<\n');
    process.exit(0);
  } else {
    console.error('>>> TERDAPAT PENGUJIAN MILESTONE 3 YANG GAGAL <<<\n');
    process.exit(1);
  }
}

runMilestone3TestSuite().catch((err) => {
  console.error('\n[FATAL ERROR DALAM TEST SUITE]', err);
  process.exit(1);
});
