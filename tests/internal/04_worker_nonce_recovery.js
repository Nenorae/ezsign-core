#!/usr/bin/env node
/**
 * tests/internal/04_worker_nonce_recovery.js
 *
 * Pengujian Riil Tata Kelola Nonce Worker, Rollback Otomatis, & Pemulihan Gap:
 * - Konektivitas nyata ke Redis & Besu RPC (default https://besu.nenorae.my.id)
 * - Eksekusi HINCRBY dan decrement atomik + guard non-negative + konkurensi 50x +/-
 * - Reconciliator scripts/reset-nonce.js (stale key cleaning & on-chain sync)
 * - Rollback processMessage saat absolute failure (revert / RPC error)
 * - Timeout detection (ETIMEDOUT / ECONNABORTED)
 * - Nonce too low auto-resync
 * - Penandatanganan empty tx EIP-155 & konsistensi akhir 10 dompet pool
 */

'use strict';

const path = require('node:path');
const { ethers } = require('ethers');
const { CONFIG, TestReporter, getQueueMessageCounts } = require('./_common');

const REPO_ROOT = CONFIG.repoRoot;
const redisService = require(path.join(REPO_ROOT, 'tx-worker/src/services/redis'));
const walletManager = require(path.join(REPO_ROOT, 'tx-worker/src/core/walletManager'));
const vaultService = require(path.join(REPO_ROOT, 'tx-worker/src/services/vault'));
const besuService = require(path.join(REPO_ROOT, 'tx-worker/src/services/besu'));
const rabbitmqService = require(path.join(REPO_ROOT, 'tx-worker/src/services/rabbitmq'));
const dbService = require(path.join(REPO_ROOT, 'tx-worker/src/services/db'));
const { processMessage } = require(path.join(REPO_ROOT, 'tx-worker/src/index'));
const { resetNonces, verifyNonces } = require(path.join(REPO_ROOT, 'scripts/reset-nonce'));

async function main() {
  const reporter = new TestReporter(
    'INTERNAL_04_WORKER_NONCE_RECOVERY',
    path.join(__dirname, 'results/04_worker_nonce_recovery.json')
  );

  // Pastikan seluruh kueri RPC worker test diarahkan ke endpoint publik/env terkonfigurasi
  besuService.rpcUrl = CONFIG.besuRpcUrl;

  console.log('================================================================');
  console.log('  [04] INTERNAL WORKER NONCE GOVERNANCE & RECOVERY AUDIT        ');
  console.log(`  Besu RPC Target: ${CONFIG.besuRpcUrl}`);
  console.log('================================================================\n');

  const origSendRaw = besuService.sendRawTransaction.bind(besuService);
  const origAck = rabbitmqService.ack;
  const origNack = rabbitmqService.nack;

  try {
    const qCounts = await getQueueMessageCounts([CONFIG.web2Queue, CONFIG.web3Queue]);
    reporter.check(
      qCounts[CONFIG.web2Queue] === 0 && qCounts[CONFIG.web3Queue] === 0,
      'Pre-flight: Antrean RabbitMQ idle sebelum mutasi nonce Redis uji',
      JSON.stringify(qCounts)
    );

    const pool = walletManager.getPool();
    reporter.check(pool.length === 10, 'M3-Pre: Kelengkapan Wallet Pool (10 dompet)', `Total: ${pool.length}`);

    // 1. Uji Operasi Atomik Redis Nonce & Guard Negatif
    console.log('\n--- 1. Uji Operasi Atomik Redis Nonce & Guard Negatif ---');
    const testWallet = pool[0];
    const initialNonce = await redisService.getNonce(testWallet);

    const assigned = await redisService.getAndIncrementNonce(testWallet);
    const afterInc = await redisService.getNonce(testWallet);
    reporter.check(assigned === initialNonce, 'M3.2-1: getAndIncrementNonce mengembalikan nonce awal', `assigned=${assigned}, init=${initialNonce}`);
    reporter.check(afterInc === initialNonce + 1, 'M3.2-2: Nilai Redis bertambah 1 setelah increment', `Redis=${afterInc}`);

    const afterDec = await redisService.decrementNonce(testWallet);
    const verifyDec = await redisService.getNonce(testWallet);
    reporter.check(afterDec === initialNonce, 'M3.2-3: decrementNonce mengembalikan nonce ke nilai semula', `afterDec=${afterDec}`);
    reporter.check(verifyDec === initialNonce, 'M3.2-4: State Redis sinkron pasca-decrement (Drift=0)', `Redis=${verifyDec}`);

    const deadWallet = '0x000000000000000000000000000000000000dead';
    await redisService.setNonce(deadWallet, 0);
    const decZero = await redisService.decrementNonce(deadWallet);
    reporter.check(decZero === 0, 'M3.2-5: Guard non-negative: decrement dari 0 tetap 0', `Hasil=${decZero}`);
    await redisService.removeNonce(deadWallet);

    const baseNonce = await redisService.getNonce(testWallet);
    const ops = [];
    for (let i = 0; i < 50; i++) {
      ops.push(redisService.getAndIncrementNonce(testWallet));
      ops.push(redisService.decrementNonce(testWallet));
    }
    await Promise.all(ops);
    const finalConcurrentNonce = await redisService.getNonce(testWallet);
    reporter.check(
      finalConcurrentNonce === baseNonce,
      'M3.2-6: Nonce konsisten sempurna setelah 100 operasi konkruen (+/-)',
      `Awal=${baseNonce}, Akhir=${finalConcurrentNonce}`
    );

    // 2. Uji scripts/reset-nonce.js via BESU_RPC_URL Cloudflare
    console.log('\n--- 2. Uji Skrip Operasional scripts/reset-nonce.js ---');
    const staleKey1 = '0x1111111111111111111111111111111111111111';
    const staleKey2 = '0x2222222222222222222222222222222222222222';
    await redisService.setNonce(staleKey1, 999);
    await redisService.setNonce(staleKey2, 888);
    await redisService.setNonce(pool[0], 777);
    await redisService.setNonce(pool[1], 555);

    const preCheck = await verifyNonces({ besuRpcUrl: CONFIG.besuRpcUrl, quiet: true });
    reporter.check(!preCheck.inSync, 'M3.1-1: verifyNonces mendeteksi drift sebelum reset', `Drift=${preCheck.totalDrift}`);

    const resetRes = await resetNonces({ besuRpcUrl: CONFIG.besuRpcUrl, quiet: true });
    reporter.check(resetRes.totalSynced === 10, 'M3.1-2: resetNonces menyinkronkan seluruh 10 dompet pool', `Synced=${resetRes.totalSynced}`);
    reporter.check(resetRes.staleCount >= 2, 'M3.1-3: resetNonces membersihkan residu dompet usang', `Stale=${resetRes.staleCount}`);
    reporter.check(resetRes.totalDriftResolved > 0, 'M3.1-4: Akumulasi drift berhasil dinetralkan', `Resolved=${resetRes.totalDriftResolved}`);

    const postCheck = await verifyNonces({ besuRpcUrl: CONFIG.besuRpcUrl, quiet: true });
    reporter.check(postCheck.inSync, 'M3.1-5: Seluruh dompet sinkron 100% pasca reset (Drift=0)', `Drift=${postCheck.totalDrift}`);

    // 3. Uji Rollback Otomatis di tx-worker/src/index.js
    console.log('\n--- 3. Uji Rollback Otomatis di tx-worker/src/index.js ---');
    let ackCount = 0;
    let nackCount = 0;
    rabbitmqService.ack = () => { ackCount++; };
    rabbitmqService.nack = () => { nackCount++; };

    const workerWalletFail = walletManager.selectWallet(7);
    const nonceBeforeFail = await redisService.getNonce(workerWalletFail);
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

    ackCount = 0; nackCount = 0;
    await processMessage({ fields: { deliveryTag: 7 } }, failContent);
    const nonceAfterFail = await redisService.getNonce(workerWalletFail);
    reporter.check(nackCount === 1 && ackCount === 0, 'M3.3-1: Pesan absolute failure di-NACK ke DLQ tanpa ACK', `ack=${ackCount}, nack=${nackCount}`);
    reporter.check(nonceAfterFail === nonceBeforeFail, 'M3.3-2: Nonce Redis di-rollback secara atomik (Drift=0)', `Sebelum=${nonceBeforeFail}, Sesudah=${nonceAfterFail}`);

    besuService.sendRawTransaction = async () => {
      const err = new Error(`connect ETIMEDOUT ${CONFIG.besuRpcUrl}`);
      err.code = 'ETIMEDOUT';
      throw err;
    };
    const workerWalletTimeout = walletManager.selectWallet(3);
    const nonceBeforeTimeout = await redisService.getNonce(workerWalletTimeout);
    ackCount = 0; nackCount = 0;
    await processMessage({ fields: { deliveryTag: 3 } }, failContent);
    const nonceAfterTimeout = await redisService.getNonce(workerWalletTimeout);
    reporter.check(ackCount === 1 && nackCount === 0, 'M3.3-3: Pesan timeout di-ACK tanpa NACK', `ack=${ackCount}, nack=${nackCount}`);
    reporter.check(nonceAfterTimeout === nonceBeforeTimeout + 1, 'M3.3-4: Nonce timeout tidak di-rollback agar aman di mempool', `Sebelum=${nonceBeforeTimeout}, Sesudah=${nonceAfterTimeout}`);
    await redisService.setNonce(workerWalletTimeout, nonceBeforeTimeout);

    besuService.sendRawTransaction = origSendRaw;
    const workerWalletLow = walletManager.selectWallet(2);
    const realOnChainNonce = await besuService.getTransactionCount(workerWalletLow, 'pending');
    await redisService.setNonce(workerWalletLow, 2);
    ackCount = 0; nackCount = 0;
    await processMessage({ fields: { deliveryTag: 2 } }, failContent);
    const nonceAfterLow = await redisService.getNonce(workerWalletLow);
    reporter.check(
      nonceAfterLow === realOnChainNonce,
      'M3.3-5: Error Nonce too low memicu auto-resync Redis ke on-chain pending nonce',
      `Redis=${nonceAfterLow}, OnChain=${realOnChainNonce}`
    );

    // 4. Verifikasi Tanda Tangan Empty Transaction EIP-155
    console.log('\n--- 4. Verifikasi Tanda Tangan Empty Transaction EIP-155 ---');
    const gapWallet = pool[4];
    const rpcNonceActual = await besuService.getTransactionCount(gapWallet, 'latest');
    const emptyTxDraft = {
      to: gapWallet,
      data: '0x',
      value: '0x0',
      nonce: rpcNonceActual,
      gasLimit: 500000,
      gasPrice: 0,
      chainId: CONFIG.chainId
    };
    const signedEmptyTx = await vaultService.signTransaction(gapWallet, emptyTxDraft);
    const parsedEmpty = ethers.Transaction.from(signedEmptyTx);
    reporter.check(
      parsedEmpty.gasLimit === 500000n &&
        parsedEmpty.gasPrice === 0n &&
        parsedEmpty.chainId === BigInt(CONFIG.chainId) &&
        parsedEmpty.from.toLowerCase() === gapWallet.toLowerCase(),
      'M3.4-1: Empty Tx Vault signing patuh EIP-155 (gasLimit=500000, gasPrice=0, chainId=1337, from=target)',
      `from=${parsedEmpty.from}`
    );

    // 5. Audit Akhir Sinkronisasi 10 Dompet Pool
    const finalCheck = await verifyNonces({ besuRpcUrl: CONFIG.besuRpcUrl, quiet: true });
    reporter.check(
      finalCheck.inSync && finalCheck.totalDrift === 0,
      'M3-Final: 100% seluruh 10 dompet pool sinkron tanpa drift (Drift=0)',
      `totalDrift=${finalCheck.totalDrift}`
    );
  } finally {
    besuService.sendRawTransaction = origSendRaw;
    rabbitmqService.ack = origAck;
    rabbitmqService.nack = origNack;
    await dbService.close();
    await redisService.disconnect();
  }

  const summary = reporter.summarize();
  process.exit(summary.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\n[FATAL 04]', err);
  process.exit(1);
});
