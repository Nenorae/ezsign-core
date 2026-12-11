// src/index.js (Orkestrator)
// - Menjadi titik awal (entry point) dari aplikasi.
// - Mengeksekusi kalibrasi nonce awal dengan melakukan kueri ke RPC Besu satu kali saat startup
//   untuk setiap alamat di WALLET_POOL.
// - Menyimpan status awal tersebut ke Redis sebelum mulai mendengarkan antrean.
// - Menjalankan cron job dan consumer setelah kalibrasi selesai.

const { ethers } = require('ethers');
const config = require('./config');
const walletManager = require('./core/walletManager');
const txBuilder = require('./core/txBuilder');
const abiEncoder = require('./core/abiEncoder');
const gapResolver = require('./jobs/gapResolver');
const besuService = require('./services/besu');
const redisService = require('./services/redis');
const vaultService = require('./services/vault');
const rabbitmqService = require('./services/rabbitmq');
const dbService = require('./services/db');
const STAGES = require('../../shared/errorStages');
const web3Crypto = require('../../shared/web3Crypto');

const HEARTBEAT_KEY = 'ezsign:worker:heartbeat';
const HEARTBEAT_TTL = 15; // detik
const HEARTBEAT_INTERVAL = 5000; // ms
let heartbeatTimer = null;

async function sendHeartbeat() {
  try {
    await redisService.connect();
    await redisService.client.setEx(
      HEARTBEAT_KEY,
      HEARTBEAT_TTL,
      new Date().toISOString()
    );
  } catch (err) {
    console.warn('[Heartbeat] Failed to write heartbeat:', err.message);
  }
}

async function handleShutdown() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  try {
    if (redisService.client && redisService.client.isOpen) {
      await redisService.client.del(HEARTBEAT_KEY);
    }
  } catch {}
  process.exit(0);
}

process.on('SIGINT', handleShutdown);
process.on('SIGTERM', handleShutdown);

/**
 * Langkah 4.2: Sinkronisasi Nonce Redis Saat Startup
 */
async function initializeNonceState() {
  console.log('[Init] Starting Redis Nonce Calibration...');
  const pool = walletManager.getPool();

  if (pool.length === 0) {
    throw new Error('Wallet Pool is empty. Please check WALLET_POOL configuration.');
  }

  // M-06: Bersihkan entri dompet tak relevan yang tertinggal dari running
  // sebelumnya, agar hash Redis hanya memuat dompet pada WALLET_POOL aktif.
  try {
    const existingFields = await redisService.getAllNonceFields();
    const poolSet = new Set(pool.map((a) => a.toLowerCase()));

    for (const field of existingFields) {
      if (!poolSet.has(String(field).toLowerCase())) {
        await redisService.removeNonce(field);
        console.log(`[Init] Removed stale wallet entry: ${field}`);
      }
    }
  } catch (error) {
    // Pembersihan bersifat best-effort: jangan gagalkan startup hanya karenanya.
    console.warn(`[Init] Stale nonce cleanup skipped: ${error.message}`);
  }

  for (const walletAddress of pool) {
    try {
      // Kueri ke RPC Besu satu kali saja pada saat startup (prioritaskan pending jika ada tx di mempool)
      const pendingNonce = await besuService.getTransactionCount(walletAddress, 'pending');
      const latestNonce = await besuService.getTransactionCount(walletAddress, 'latest');
      const rpcNonce = pendingNonce >= latestNonce ? pendingNonce : latestNonce;

      // Simpan ke Redis (Key: ezsign:wallet_nonces, Field: Address, Value: Nonce)
      await redisService.setNonce(walletAddress, rpcNonce);
      console.log(`[Init] Wallet ${walletAddress} synchronized with nonce: ${rpcNonce}`);
    } catch (error) {
      console.error(`[Init] Failed to sync nonce for wallet ${walletAddress}`, error.message);
      throw error; // Gagal startup jika sinkronisasi gagal
    }
  }
  console.log('[Init] Nonce Calibration Completed.');
}

/**
 * Alur utama dari Siklus Kerja TX-Worker
 * Mengolah pesan satu per satu (Strict FIFO)
 */
async function processMessage(msg, content) {
  let selectedWallet = null;
  let assignedNonce = null;
  let nonceIncremented = false;
  let currentStage = STAGES.WORKER_ABI_ENCODE;

  try {
    // Kita gunakan deliveryTag dari RabbitMQ sebagai messageIndex
    // karena angkanya inkremental sekuensial.
    const messageIndex = msg.fields.deliveryTag;

    // M-01 & M4.4: Validasi field audit minimum yang diterbitkan Middleware / klien Web2 & Web3.
    // Menyelaraskan format payload baik camelCase maupun snake_case.
    const {
      userHash: rawUserHash,
      user_hash,
      docType: rawDocType,
      doc_type,
      signature: rawSignature,
      clientSignature,
      userSignature,
      sig,
      timestamp: rawTimestamp,
      issuedAt,
      clientType: rawClientType,
      client_type,
      metadata,
      dataHash: incomingDataHash,
      documentHash,
      data_hash: dataHashSnake,
      dataHashMode,
      nonce: incomingNonce,
      expiryTimestamp: rawExpiryTimestamp,
      expiry_timestamp: rawExpirySnake,
      guarantor: rawGuarantor,
      guarantorAddress: rawGuarantorAddress
    } = content || {};

    const userHash = rawUserHash || user_hash;
    const clientSig = rawSignature || clientSignature || userSignature || sig;
    const clientType = (
      rawClientType ||
      client_type ||
      msg?.properties?.headers?.clientType ||
      'web2'
    ).toLowerCase();
    const docType = rawDocType || doc_type || 'KTP';
    const timestamp = rawTimestamp || issuedAt || Math.floor(Date.now() / 1000);

    if (!userHash || !clientSig) {
      throw new Error(
        'VALIDATION_WEB3_SIG_INVALID: Message content missing required audit fields (userHash, signature)'
      );
    }

    const queueSource =
      msg.fields?.routingKey ||
      (clientType === 'web3' ? 'web3_ready_queue' : 'web2_pending_signature_queue');
    console.log(
      `[Worker] Processing ${clientType.toUpperCase()} message from '${queueSource}' (deliveryTag: ${messageIndex}, userHash: ${userHash.slice(0, 10)}...)...`
    );

    const computedCanonicalDataHash = web3Crypto.computeCanonicalDataHash({
      userHash,
      docType,
      timestamp,
      metadata: metadata || {}
    });

    const explicitDataHash = incomingDataHash || documentHash || dataHashSnake;
    if (clientType === 'web3' && dataHashMode === 'canonical' && explicitDataHash) {
      if (explicitDataHash.toLowerCase() !== computedCanonicalDataHash.toLowerCase()) {
        throw new web3Crypto.Web3SignatureValidationError(
          'VALIDATION_WEB3_SIG_INVALID: dataHash canonical tidak cocok dengan docType/timestamp/metadata (payload tampering).',
          'VALIDATION_WEB3_SIG_INVALID',
          400
        );
      }
    }

    const dataHash = explicitDataHash || computedCanonicalDataHash;
    const claimedWallet = clientType === 'web3' ? web3Crypto.extractClaimedWallet(content) : null;

    if (clientType === 'web3') {
      if (!claimedWallet) {
        throw new web3Crypto.Web3SignatureValidationError(
          'VALIDATION_WEB3_SIG_INVALID: pesan Web3 wajib menyertakan walletAddress / metadata.actorWallet.',
          'VALIDATION_WEB3_SIG_INVALID',
          400
        );
      }
      if (incomingNonce === undefined || incomingNonce === null || incomingNonce === '') {
        throw new web3Crypto.Web3SignatureValidationError(
          'VALIDATION_WEB3_SIG_INVALID: pesan Web3 wajib menyertakan nonce EIP-712.',
          'VALIDATION_WEB3_SIG_INVALID',
          400
        );
      }
      const resolvedExpiry = rawExpiryTimestamp ?? rawExpirySnake ?? metadata?.expiryTimestamp;
      if (resolvedExpiry === undefined || resolvedExpiry === null || resolvedExpiry === '') {
        throw new web3Crypto.Web3SignatureValidationError(
          'VALIDATION_WEB3_SIG_INVALID: pesan Web3 wajib menyertakan expiryTimestamp EIP-712.',
          'VALIDATION_WEB3_SIG_INVALID',
          400
        );
      }
    }

    // Nonce anti-replay on-chain untuk smart contract (berbeda dari nonce EVM akun di Redis)
    const onChainNonce =
      incomingNonce !== undefined && incomingNonce !== null
        ? incomingNonce
        : BigInt(Date.now()) * 1000n + BigInt(messageIndex % 1000);
    const resolvedExpiryRaw = rawExpiryTimestamp ?? rawExpirySnake ?? metadata?.expiryTimestamp;
    const expiryTimestamp =
      resolvedExpiryRaw !== undefined && resolvedExpiryRaw !== null
        ? Number(resolvedExpiryRaw)
        : Math.floor(Date.now() / 1000) + 3600;
    const guarantorAddress = rawGuarantorAddress || rawGuarantor || config.abi.GUARANTOR_ADDRESS;

    // M2.1-M2.3 & M4.4: Rakit calldata recordVerification dengan dual signature EIP-712
    const encodedData = await abiEncoder.encodeRecordVerification({
      userHash,
      dataHash,
      nonce: onChainNonce,
      expiryTimestamp,
      guarantorAddress,
      clientSignature: clientSig,
      chainId: config.besu.chainId,
      contractAddress: config.tx.smartContractAddress,
      clientType,
      claimedWallet
    });

    // Langkah 2: Round-Robin Wallet Selection
    selectedWallet = walletManager.selectWallet(messageIndex);

    // Langkah 3: Atomic Nonce Fetching
    currentStage = STAGES.WORKER_REDIS_NONCE;
    assignedNonce = await redisService.getAndIncrementNonce(selectedWallet);
    nonceIncremented = true;

    // Langkah 4: Perakitan Transaksi Unsigned
    const unsignedTx = txBuilder.buildUnsignedTx(assignedNonce, encodedData);

    // Langkah 5: Delegasi Penandatanganan KMS
    currentStage = STAGES.WORKER_VAULT_SIGN;
    const signedRawTx = await vaultService.signTransaction(selectedWallet, unsignedTx);

    // Langkah 6: Injeksi ke Jaringan
    currentStage = STAGES.WORKER_BESU_RPC;
    const txHash = await besuService.sendRawTransaction(signedRawTx);

    console.log(
      `[Worker] Tx Injected! Hash: ${txHash}, ClientType: ${clientType}, Wallet: ${selectedWallet}, Nonce: ${assignedNonce}`
    );

    // M3.1: Perbarui status antrean di ezsign.audit_log_cache ke SUBMITTED
    const correlationId =
      content?.correlationId ||
      content?.correlation_id ||
      msg?.properties?.correlationId ||
      msg?.properties?.headers?.correlationId;

    await dbService.updateStatusSubmitted({
      correlationId,
      userHash,
      txHash
    });

    // Langkah 7: ACK, Timeout, dan DLQ (Kondisi Sukses)
    rabbitmqService.ack(msg);
  } catch (error) {
    console.error('[Worker] Error processing message:', error.message);

    // Tentukan errorStage secara presisi berdasarkan posisi pipeline dan pesan error
    let errorStage = currentStage || STAGES.WORKER_BESU_RPC;
    const errMsg = (error.message || '').toLowerCase();
    if (
      errMsg.includes('validation_web3') ||
      errMsg.includes('signature') ||
      errMsg.includes('signer') ||
      errMsg.includes('wallet') ||
      errMsg.includes('expired') ||
      errMsg.includes('audit fields') ||
      errMsg.includes('missing required') ||
      errMsg.includes('encode') ||
      errMsg.includes('abi') ||
      errMsg.includes('calldata') ||
      currentStage === STAGES.WORKER_ABI_ENCODE
    ) {
      errorStage = STAGES.WORKER_ABI_ENCODE;
    } else if (
      errMsg.includes('vault') ||
      errMsg.includes('kms') ||
      errMsg.includes('sealed') ||
      errMsg.includes('8200') ||
      errMsg.includes('sign-tx') ||
      errMsg.includes('signtransaction') ||
      currentStage === STAGES.WORKER_VAULT_SIGN
    ) {
      errorStage = STAGES.WORKER_VAULT_SIGN;
    } else if (
      errMsg.includes('redis') ||
      errMsg.includes('nonce') ||
      currentStage === STAGES.WORKER_REDIS_NONCE
    ) {
      errorStage = STAGES.WORKER_REDIS_NONCE;
    } else if (
      errMsg.includes('besu') ||
      errMsg.includes('rpc') ||
      errMsg.includes('revert') ||
      errMsg.includes('8545') ||
      currentStage === STAGES.WORKER_BESU_RPC
    ) {
      errorStage = STAGES.WORKER_BESU_RPC;
    }

    // M3.1: Catat kegagalan ke ezsign.audit_log_cache
    try {
      const correlationId =
        content?.correlationId ||
        content?.correlation_id ||
        msg?.properties?.correlationId ||
        msg?.properties?.headers?.correlationId;
      const userHash = content?.userHash || content?.user_hash;

      await dbService.updateStatusFailed({
        correlationId,
        userHash,
        errorMessage: error.message,
        errorStage
      });
    } catch {
      // Ignored
    }
    
    // Analisis Langkah 7: ACK, Timeout, dan DLQ
    const errCode = (error.code || '').toUpperCase();
    const isTimeout =
      errMsg.includes('timeout') ||
      errMsg.includes('timedout') ||
      errMsg.includes('timed out') ||
      errMsg.includes('etimedout') ||
      errMsg.includes('econnaborted') ||
      errCode === 'ETIMEDOUT' ||
      errCode === 'ECONNABORTED';

    if (isTimeout) {
      // Jika respons timeout, tetap ACK pesan dan asumsikan transaksi tertunda di mempool. 
      // Jangan mengurangi nonce di Redis.
      console.log('[Worker] Timeout detected, assuming pending in mempool. ACKing message.');
      rabbitmqService.ack(msg);
    } else {
      // M3.3: Jika respons gagal mutlak (misalnya reverted/invalid data/RPC reject),
      // rollback nonce di Redis jika sudah sempat di-increment agar tidak terjadi nonce drift.
      if (nonceIncremented && selectedWallet) {
        try {
          const errMsg = (error.message || '').toLowerCase();
          if (errMsg.includes('nonce too low') || errMsg.includes('too distant')) {
            const pendingNonce = await besuService.getTransactionCount(selectedWallet, 'pending');
            const latestNonce = await besuService.getTransactionCount(selectedWallet, 'latest');
            const targetNonce = pendingNonce >= latestNonce ? pendingNonce : latestNonce;
            await redisService.setNonce(selectedWallet, targetNonce);
            console.warn(`[Worker] Nonce desync detected (${error.message}). Resynced wallet ${selectedWallet} to on-chain target nonce ${targetNonce}`);
          } else {
            const rolledBackNonce = await redisService.decrementNonce(selectedWallet);
            console.log(`[Worker] Atomic Rollback: Nonce for wallet ${selectedWallet} rolled back to ${rolledBackNonce}`);
          }
        } catch (rollbackError) {
          console.error(`[Worker] Failed to rollback nonce for wallet ${selectedWallet}:`, rollbackError.message);
        }
      }

      // Masukkan ke log/Dead Letter Queue untuk audit.
      // RabbitMQ nack(false) mengirimnya ke DLQ (jika terkonfigurasi pada queue).
      console.log('[Worker] Absolute failure, NACKing message to DLQ.');
      rabbitmqService.nack(msg, false); 
    }
  }
}

/**
 * Entry Point Aplikasi
 */
async function startWorker() {
  try {
    // 1. Inisialisasi State (Langkah 4.2)
    await initializeNonceState();
    
    // 2. Mulai Gap Resolver Cron (Langkah 6)
    gapResolver.start();

    // Heartbeat Loop (sisipkan setelah gapResolver.start())
    await sendHeartbeat();
    heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL);
    console.log(`[Worker] Heartbeat active -> Redis key '${HEARTBEAT_KEY}' (TTL ${HEARTBEAT_TTL}s)`);

    // 3. Mulai Consume pesan dari seluruh antrean RabbitMQ (M4.3 Multi-Queue)
    const queues = config.rabbitmq.queues || [config.rabbitmq.queueName];
    console.log(`[Worker] Listening to queues: ${queues.join(', ')} (Strict FIFO)...`);
    await rabbitmqService.consumeMultiple(queues, processMessage);
    
  } catch (error) {
    console.error('[Worker] Fatal error during startup:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  startWorker();
}

module.exports = {
  initializeNonceState,
  processMessage,
  startWorker
};
