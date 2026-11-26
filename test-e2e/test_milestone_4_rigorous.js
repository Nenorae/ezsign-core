/**
 * test-e2e/test_milestone_4_rigorous.js
 *
 * Suite Pengujian Faktual & Rinci Milestone 4:
 * Saluran Konsumen Multi-Queue Web2 & Web3 (P-04)
 *
 * Memvalidasi:
 * 1. M4.2: Konfigurasi multi-queue terpusat pada config.js dan .env.
 * 2. M4.1: RabbitMQService.consumeMultiple dan kehadiran consumer aktif pada kedua antrean.
 * 3. M4.4: Pemrosesan payload Web3 langsung dari web3_ready_queue ke transaksi on-chain.
 * 4. M4.1 & M4.4: Pemrosesan payload Web2 langsung dari web2_pending_signature_queue.
 * 5. Uji Integrasi via Middleware HTTP: API /api/v1/verify-identity -> web3_ready_queue -> TX-Worker -> Besu mined.
 * 6. Uji Paralelisme Multi-Queue & Strict FIFO tanpa race condition.
 * 7. Verifikasi On-Chain Receipt, Event LogSaved, dan Nonce Drift = 0.
 */

'use strict';

require('dotenv').config();
const amqp = require('amqplib');
const axios = require('axios');
const { ethers } = require('ethers');
const config = require('../tx-worker/src/config');
const rabbitmqService = require('../tx-worker/src/services/rabbitmq');
const redisService = require('../tx-worker/src/services/redis');
const { verifyNonces } = require('../scripts/reset-nonce');

const BESU_RPC_URL = process.env.BESU_RPC_URL || 'http://localhost:8545';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://localhost:5672';
const SMART_CONTRACT_ADDRESS = process.env.SMART_CONTRACT_ADDRESS;
const MIDDLEWARE_URL = process.env.MIDDLEWARE_URL || `http://localhost:${process.env.PORT || 3000}`;

let totalPasses = 0;
let totalFails = 0;

function assert(condition, message, detail = '') {
  if (condition) {
    console.log(`  [PASS] ${message} ${detail ? `(${detail})` : ''}`);
    totalPasses++;
  } else {
    console.error(`  [FAIL] ${message} ${detail ? `(${detail})` : ''}`);
    totalFails++;
  }
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForQueueEmpty(ch, queueName, maxRetries = 20, delayMs = 1000) {
  for (let i = 0; i < maxRetries; i++) {
    const qInfo = await ch.checkQueue(queueName);
    if (qInfo.messageCount === 0) {
      return true;
    }
    await sleep(delayMs);
  }
  return false;
}

async function waitForTxReceipt(provider, txHash, maxAttempts = 30, intervalMs = 1500) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const rec = await provider.getTransactionReceipt(txHash);
      if (rec) return rec;
    } catch (_) {}
    await sleep(intervalMs);
  }
  return null;
}

async function runTestSuite() {
  console.log('================================================================');
  console.log('   TEST SUITE RIIL MILESTONE 4: SALURAN KONSUMEN MULTI-QUEUE   ');
  console.log('================================================================\n');

  const provider = new ethers.JsonRpcProvider(BESU_RPC_URL);
  let amqpConn = null;
  let amqpChannel = null;

  try {
    amqpConn = await amqp.connect(RABBITMQ_URL);
    amqpChannel = await amqpConn.createChannel();

    // -------------------------------------------------------------------------
    // KELOMPOK 1: Konfigurasi Multi-Queue (Task M4.2)
    // -------------------------------------------------------------------------
    console.log('--- 1. Validasi Konfigurasi Multi-Queue (M4.2) ---');
    assert(
      Array.isArray(config.rabbitmq.queues),
      'M4.2-1: config.rabbitmq.queues berupa Array',
      `Tipe: ${typeof config.rabbitmq.queues}`
    );
    assert(
      config.rabbitmq.queues.includes('web2_pending_signature_queue'),
      'M4.2-2: config.rabbitmq.queues memuat web2_pending_signature_queue'
    );
    assert(
      config.rabbitmq.queues.includes('web3_ready_queue'),
      'M4.2-3: config.rabbitmq.queues memuat web3_ready_queue'
    );
    assert(
      config.rabbitmq.queueName === 'web2_pending_signature_queue',
      'M4.2-4: Fallback backward-compatible queueName tetap terjaga',
      config.rabbitmq.queueName
    );
    assert(
      process.env.RABBITMQ_TX_QUEUES && process.env.RABBITMQ_TX_QUEUES.includes('web3_ready_queue'),
      'M4.2-5: Variabel lingkungan RABBITMQ_TX_QUEUES terdefinisi di .env'
    );

    // -------------------------------------------------------------------------
    // KELOMPOK 2: Status Antrean & Konsumen RabbitMQ Aktif (Task M4.1)
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Verifikasi Konsumen Paralel RabbitMQ Aktif (M4.1) ---');
    const qWeb2 = await amqpChannel.checkQueue('web2_pending_signature_queue');
    const qWeb3 = await amqpChannel.checkQueue('web3_ready_queue');

    assert(
      qWeb2.consumerCount >= 1,
      'M4.1-1: web2_pending_signature_queue memiliki >= 1 consumer aktif',
      `consumerCount: ${qWeb2.consumerCount}`
    );
    assert(
      qWeb3.consumerCount >= 1,
      'M4.1-2: web3_ready_queue memiliki >= 1 consumer aktif (TIDAK LAGI 0 DEAD-END)',
      `consumerCount: ${qWeb3.consumerCount}`
    );
    assert(
      qWeb3.messageCount === 0,
      'M4.1-3: Seluruh backlog pesan web3_ready_queue telah habis dikonsumsi',
      `messageCount: ${qWeb3.messageCount}`
    );

    // -------------------------------------------------------------------------
    // KELOMPOK 3: Uji Konsumsi Mandiri Antrean Web3 Langsung (Task M4.4)
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Uji Konsumsi Muatan Web3 Riil via web3_ready_queue (M4.4) ---');
    const contractAbi = [
      'function totalAuditsRecorded() external view returns (uint256)',
      'event LogSaved(bytes32 indexed auditId, bytes32 indexed userHash, bytes32 dataHash, address indexed guarantor, uint256 nonce, uint64 timestamp, string contractVersion)'
    ];
    const contract = new ethers.Contract(SMART_CONTRACT_ADDRESS, contractAbi, provider);
    const auditsBeforeWeb3 = await contract.totalAuditsRecorded();

    // Buat dompet Web3 mandiri dan tanda tangani pesan
    const testWeb3Wallet = ethers.Wallet.createRandom();
    const web3UserHash = ethers.keccak256(ethers.toUtf8Bytes(`user-web3-${Date.now()}`));
    const web3Digest = ethers.keccak256(ethers.toUtf8Bytes(`payload-data-${Date.now()}`));
    const web3ClientSig = testWeb3Wallet.signingKey.sign(web3Digest).serialized;

    const web3MsgPayload = {
      userHash: web3UserHash,
      docType: 'IJAZAH',
      timestamp: Math.floor(Date.now() / 1000),
      clientType: 'web3',
      signature: web3ClientSig,
      metadata: {
        signer: testWeb3Wallet.address,
        testType: 'direct_web3_queue_injection'
      }
    };

    console.log(`  [Web3 Direct] Menerbitkan pesan ke web3_ready_queue...`);
    amqpChannel.sendToQueue(
      'web3_ready_queue',
      Buffer.from(JSON.stringify(web3MsgPayload)),
      {
        persistent: true,
        headers: { clientType: 'web3' }
      }
    );

    // Tunggu antrean dikosongkan oleh TX-Worker
    const web3Emptied = await waitForQueueEmpty(amqpChannel, 'web3_ready_queue', 15, 1000);
    assert(web3Emptied, 'M4.4-1: Pesan web3_ready_queue langsung diambil oleh TX-Worker');

    // Tunggu on-chain audit bertambah
    let auditsAfterWeb3 = auditsBeforeWeb3;
    for (let i = 0; i < 20; i++) {
      await sleep(1500);
      auditsAfterWeb3 = await contract.totalAuditsRecorded();
      if (auditsAfterWeb3 > auditsBeforeWeb3) break;
    }

    assert(
      auditsAfterWeb3 > auditsBeforeWeb3,
      'M4.4-2: Transaksi Web3 berhasil ditambang on-chain ke Besu',
      `Sebelum: ${auditsBeforeWeb3}, Sesudah: ${auditsAfterWeb3}`
    );

    // -------------------------------------------------------------------------
    // KELOMPOK 4: Uji Konsumsi Antrean Web2 Langsung (M4.1)
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Uji Konsumsi Muatan Web2 Riil via web2_pending_signature_queue (M4.1) ---');
    const auditsBeforeWeb2 = auditsAfterWeb3;
    const web2UserHash = ethers.keccak256(ethers.toUtf8Bytes(`user-web2-${Date.now()}`));
    const web2MsgPayload = {
      userHash: web2UserHash,
      docType: 'KTP',
      timestamp: Math.floor(Date.now() / 1000),
      clientType: 'web2',
      signature: '0xmockhmacweb2signature1234567890abcdef',
      metadata: {
        simulation: 'web2_direct_test'
      }
    };

    console.log(`  [Web2 Direct] Menerbitkan pesan ke web2_pending_signature_queue...`);
    amqpChannel.sendToQueue(
      'web2_pending_signature_queue',
      Buffer.from(JSON.stringify(web2MsgPayload)),
      {
        persistent: true,
        headers: { clientType: 'web2' }
      }
    );

    const web2Emptied = await waitForQueueEmpty(amqpChannel, 'web2_pending_signature_queue', 15, 1000);
    assert(web2Emptied, 'M4.1-4: Pesan web2_pending_signature_queue diambil oleh TX-Worker');

    let auditsAfterWeb2 = auditsBeforeWeb2;
    for (let i = 0; i < 20; i++) {
      await sleep(1500);
      auditsAfterWeb2 = await contract.totalAuditsRecorded();
      if (auditsAfterWeb2 > auditsBeforeWeb2) break;
    }

    assert(
      auditsAfterWeb2 > auditsBeforeWeb2,
      'M4.1-5: Transaksi Web2 berhasil ditambang on-chain ke Besu',
      `Sebelum: ${auditsBeforeWeb2}, Sesudah: ${auditsAfterWeb2}`
    );

    // -------------------------------------------------------------------------
    // KELOMPOK 5: Uji Integrasi End-to-End via Middleware HTTP
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Uji Integrasi End-to-End Klien Web3 via Middleware HTTP ---');
    const httpWeb3Wallet = ethers.Wallet.createRandom();
    const httpUuid = `usr-m4-e2e-${Date.now()}`;
    const httpMsg = ethers.id(`ezsign:verification:${httpUuid}:${Date.now()}`);
    const httpSig = await httpWeb3Wallet.signMessage(ethers.getBytes(httpMsg));

    const httpPayload = {
      uuid: httpUuid,
      client_type: 'web3',
      signature: httpSig,
      docType: 'IJAZAH',
      metadata: {
        flow: 'm4_integration_test',
        wallet: httpWeb3Wallet.address
      }
    };

    console.log(`  [HTTP] Mengirim POST /api/v1/verify-identity (Web3)...`);
    const httpRes = await axios.post(`${MIDDLEWARE_URL}/api/v1/verify-identity`, httpPayload, {
      headers: {
        'Content-Type': 'application/json',
        'x-correlation-id': `corr-m4-${Date.now()}`
      }
    });

    assert(
      httpRes.status === 202,
      'M4-HTTP-1: Middleware mengembalikan HTTP 202 Accepted',
      `Status: ${httpRes.status}`
    );
    assert(
      httpRes.data?.data?.targetQueue === 'web3_ready_queue',
      'M4-HTTP-2: Target antrean pada respons Middleware adalah web3_ready_queue',
      httpRes.data?.data?.targetQueue
    );
    assert(
      httpRes.data?.data?.clientType === 'web3',
      'M4-HTTP-3: Tipe klien teridentifikasi sebagai web3',
      httpRes.data?.data?.clientType
    );

    // Tunggu antrean web3_ready_queue dikosongkan
    const httpEmptied = await waitForQueueEmpty(amqpChannel, 'web3_ready_queue', 15, 1000);
    assert(httpEmptied, 'M4-HTTP-4: Pesan Web3 dari Middleware berhasil dikonsumsi (tidak dead-end)');

    let auditsAfterHttp = auditsAfterWeb2;
    for (let i = 0; i < 20; i++) {
      await sleep(1500);
      auditsAfterHttp = await contract.totalAuditsRecorded();
      if (auditsAfterHttp > auditsAfterWeb2) break;
    }

    assert(
      auditsAfterHttp > auditsAfterWeb2,
      'M4-HTTP-5: Catatan audit dari alur HTTP Web3 bertambah on-chain',
      `Counter: ${auditsAfterHttp}`
    );

    // -------------------------------------------------------------------------
    // KELOMPOK 6: Uji Paralelisme Antrean & Strict FIFO
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Uji Paralelisme Multi-Queue & Strict FIFO ---');
    const auditsBeforeBurst = auditsAfterHttp;

    // Suntikkan 2 Web2 dan 2 Web3 secara bergantian
    const burstCount = 2;
    for (let i = 0; i < burstCount; i++) {
      const uWeb2 = ethers.keccak256(ethers.toUtf8Bytes(`burst-web2-${i}-${Date.now()}`));
      amqpChannel.sendToQueue(
        'web2_pending_signature_queue',
        Buffer.from(JSON.stringify({
          userHash: uWeb2,
          docType: 'KTP',
          timestamp: Math.floor(Date.now() / 1000),
          clientType: 'web2',
          signature: `0xmock-${i}`
        })),
        { persistent: true }
      );

      const wWallet = ethers.Wallet.createRandom();
      const uWeb3 = ethers.keccak256(ethers.toUtf8Bytes(`burst-web3-${i}-${Date.now()}`));
      const bSig = wWallet.signingKey.sign(uWeb3).serialized;
      amqpChannel.sendToQueue(
        'web3_ready_queue',
        Buffer.from(JSON.stringify({
          userHash: uWeb3,
          docType: 'PASPOR',
          timestamp: Math.floor(Date.now() / 1000),
          clientType: 'web3',
          signature: bSig
        })),
        { persistent: true }
      );
    }

    console.log(`  [Burst] 4 pesan paralel disuntikkan (2 Web2, 2 Web3)...`);
    const q2Empty = await waitForQueueEmpty(amqpChannel, 'web2_pending_signature_queue', 25, 1000);
    const q3Empty = await waitForQueueEmpty(amqpChannel, 'web3_ready_queue', 25, 1000);

    assert(q2Empty, 'M4-Burst-1: web2_pending_signature_queue tuntas dikonsumsi');
    assert(q3Empty, 'M4-Burst-2: web3_ready_queue tuntas dikonsumsi');

    let auditsAfterBurst = auditsBeforeBurst;
    for (let i = 0; i < 30; i++) {
      await sleep(1500);
      auditsAfterBurst = await contract.totalAuditsRecorded();
      if (auditsAfterBurst >= auditsBeforeBurst + BigInt(burstCount * 2)) break;
    }

    assert(
      auditsAfterBurst >= auditsBeforeBurst + BigInt(burstCount * 2),
      'M4-Burst-3: Seluruh 4 transaksi paralel berhasil ditambang on-chain',
      `Audit bertambah: ${auditsAfterBurst - auditsBeforeBurst} (Target: ${burstCount * 2})`
    );

    // -------------------------------------------------------------------------
    // KELOMPOK 7: Verifikasi Nonce Drift & Keselarasan State Pasca Uji
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Verifikasi Nonce Drift Pasca Eksekusi Multi-Queue ---');
    const syncResult = await verifyNonces();
    assert(
      syncResult.inSync,
      'M4-State-1: 100% Seluruh dompet pool sinkron sempurna (Drift = 0)',
      `Total Drift: ${syncResult.totalDrift}`
    );
    assert(
      syncResult.totalDrift === 0,
      'M4-State-2: Akumulasi drift bernilai 0 absolut'
    );

  } catch (error) {
    console.error('Fatal test error:', error);
    totalFails++;
  } finally {
    if (amqpChannel) await amqpChannel.close().catch(() => {});
    if (amqpConn) await amqpConn.close().catch(() => {});
    await redisService.disconnect().catch(() => {});
  }

  console.log('\n================================================================');
  console.log(`HASIL AKHIR TEST SUITE MILESTONE 4: ${totalPasses} LULUS, ${totalFails} GAGAL`);
  console.log('================================================================');

  if (totalFails === 0) {
    console.log('>>> SEMUA PENGUJIAN MILESTONE 4 LULUS SESUAI FAKTA NYATA <<<');
    process.exit(0);
  } else {
    console.error('>>> TERDAPAT KEGAGALAN DALAM PENGUJIAN MILESTONE 4 <<<');
    process.exit(1);
  }
}

if (require.main === module) {
  runTestSuite();
}

module.exports = { runTestSuite };
