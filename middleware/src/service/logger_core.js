'use strict';

const nodeCrypto = require('node:crypto');
const { ethers } = require('ethers');
const cryptoUtils = require('../utils/crypto');
const { ValidationFailError } = require('../utils/errors');
const defaultEzsignApi = require('../repository/ezsign_api');
const defaultDatabase = require('../repository/database');
const defaultRabbitmq = require('../broker/rabbitmq');
const defaultRedisStore = require('../repository/redis_store');
const STAGES = require('../../../shared/errorStages');
const web3Crypto = require('../../../shared/web3Crypto');
const piiGuard = require('../../../shared/piiGuard');

class LoggerCoreService {
  constructor(dependencies = {}) {
    this.ezsignApi = dependencies.ezsignApi || defaultEzsignApi;
    this.database = dependencies.database || defaultDatabase;
    this.rabbitmq = dependencies.rabbitmq || defaultRabbitmq;
    this.redisStore = dependencies.redisStore || defaultRedisStore;
    this.crypto = dependencies.crypto || cryptoUtils;

    this.web2Queue =
      dependencies.config?.web2Queue ||
      process.env.RABBITMQ_WEB2_QUEUE ||
      'web2_pending_signature_queue';

    this.txQueue =
      dependencies.config?.txQueue ||
      process.env.RABBITMQ_TX_QUEUE ||
      this.web2Queue;

    this.web3Queue =
      dependencies.config?.web3Queue ||
      process.env.RABBITMQ_WEB3_QUEUE ||
      'web3_ready_queue';
  }

  _getEip712Context() {
    const chainId = Number(process.env.BESU_CHAIN_ID || 1337);
    const verifyingContract =
      process.env.SMART_CONTRACT_ADDRESS ||
      process.env.EZSIGN_PROXY_ADDRESS;
    const guarantor = process.env.GUARANTOR_ADDRESS;
    const name = process.env.CONTRACT_NAME || 'EzSignLogging';
    const version = process.env.CONTRACT_VERSION || '1.0.0';

    if (!verifyingContract || !ethers.isAddress(verifyingContract)) {
      throw new Error('SMART_CONTRACT_ADDRESS belum dikonfigurasi dengan alamat kontrak valid.');
    }
    if (!guarantor || !ethers.isAddress(guarantor)) {
      throw new Error('GUARANTOR_ADDRESS belum dikonfigurasi dengan alamat EVM valid.');
    }

    return {
      chainId,
      verifyingContract: ethers.getAddress(verifyingContract),
      guarantor: ethers.getAddress(guarantor),
      domain: web3Crypto.buildEip712Domain({
        name,
        version,
        chainId,
        verifyingContract
      })
    };
  }

  async issueWeb3Challenge(payload = {}) {
    const rawUuid = payload.uuid;
    if (!rawUuid || typeof rawUuid !== 'string' || rawUuid.trim().length === 0) {
      throw new ValidationFailError('Parameter uuid wajib diisi untuk membuat challenge Web3.');
    }
    const uuid = rawUuid.trim();

    const walletAddress = web3Crypto.extractClaimedWallet(payload);
    if (!walletAddress) {
      throw new web3Crypto.Web3SignatureValidationError(
        'Alamat walletAddress / metadata.actorWallet yang valid wajib diisi untuk challenge Web3.',
        'VALIDATION_WEB3_WALLET_REQUIRED',
        400
      );
    }

    const docType = String(payload.docType || payload.doc_type || 'KTP');
    piiGuard.assertNoPiiInMetadata(payload.metadata);
    const metadata = web3Crypto.stripTransientChallengeMetadata(payload.metadata || {});
    const timestamp =
      payload.timestamp !== undefined && payload.timestamp !== null && payload.timestamp !== ''
        ? Number(payload.timestamp)
        : Math.floor(Date.now() / 1000);
    if (!Number.isFinite(timestamp) || timestamp <= 0) {
      throw new ValidationFailError('Parameter timestamp harus berupa epoch detik positif.');
    }

    const rawTtl = payload.ttlSeconds !== undefined ? Number(payload.ttlSeconds) : 300;
    const ttlSeconds = Math.min(Math.max(Math.floor(Number.isFinite(rawTtl) ? rawTtl : 300), 1), 3600);
    const nowSec = Math.floor(Date.now() / 1000);
    const expiryTimestamp = nowSec + ttlSeconds;

    const userHash = this.crypto.generateUserHash(uuid);
    const dataHash = web3Crypto.computeCanonicalDataHash({
      userHash,
      docType,
      timestamp,
      metadata
    });

    // Generate cryptographically random uint128 nonce (> 0) for NonceRegistry
    const nonce = BigInt('0x' + nodeCrypto.randomBytes(16).toString('hex')).toString();
    const challengeId = `ch-${nodeCrypto.randomUUID()}`;

    const eip712 = this._getEip712Context();
    const messagePayload = {
      userHash,
      dataHash,
      nonce,
      expiryTimestamp,
      guarantor: eip712.guarantor
    };
    const digest = web3Crypto.computeVerificationDigest({
      domain: eip712.domain,
      payload: messagePayload
    });

    const challengeRecord = {
      challengeId,
      uuid,
      walletAddress,
      userHash,
      dataHash,
      docType,
      timestamp,
      metadata,
      nonce,
      expiryTimestamp,
      guarantor: eip712.guarantor,
      chainId: eip712.chainId,
      verifyingContract: eip712.verifyingContract,
      domain: eip712.domain,
      digest,
      createdAt: new Date().toISOString()
    };

    await this.redisStore.saveWeb3Challenge(challengeRecord, ttlSeconds);

    return {
      challengeId,
      walletAddress,
      userHash,
      dataHash,
      nonce,
      expiryTimestamp,
      ttlSeconds,
      guarantor: eip712.guarantor,
      chainId: eip712.chainId,
      verifyingContract: eip712.verifyingContract,
      contractName: eip712.domain.name,
      contractVersion: eip712.domain.version,
      docType,
      timestamp,
      domain: eip712.domain,
      types: web3Crypto.EIP712_TYPES,
      message: messagePayload,
      digest
    };
  }

  async _validateAndConsumeWeb3Payload(payload) {
    const { uuid, signature, docType, metadata, timestamp } = payload;

    const claimedWallet = web3Crypto.extractClaimedWallet(payload);
    if (!claimedWallet) {
      throw new web3Crypto.Web3SignatureValidationError(
        'Klien Web3 wajib menyertakan walletAddress atau metadata.actorWallet yang valid.',
        'VALIDATION_WEB3_WALLET_REQUIRED',
        400
      );
    }

    // 1. Validasi format & komponen ECDSA ketat (tolak "0x", random length, invalid v, high-s)
    const { signature: cleanSig } = web3Crypto.parseAndValidateStrictEcdsaSignature(signature);

    // 2. Ambil challengeId / nonce dari payload atau metadata
    const challengeId =
      payload.challengeId ||
      payload.challenge_id ||
      metadata?.challengeId ||
      metadata?.challenge_id;
    const rawNonce =
      payload.nonce !== undefined && payload.nonce !== null
        ? payload.nonce
        : (metadata?.challengeNonce ?? metadata?.nonce);

    if (!challengeId && (rawNonce === undefined || rawNonce === null || rawNonce === '')) {
      throw new web3Crypto.Web3SignatureValidationError(
        'Klien Web3 wajib menyertakan challengeId atau nonce dari POST /api/v1/web3/challenge.',
        'VALIDATION_WEB3_CHALLENGE_REQUIRED',
        400
      );
    }

    // 3. Cek challenge di Redis (dan deteksi replay / expired)
    const challenge = await this.redisStore.getWeb3Challenge({
      challengeId,
      nonce: rawNonce
    });

    if (!challenge) {
      if (rawNonce !== undefined && rawNonce !== null && (await this.redisStore.isNonceUsed(rawNonce))) {
        throw new web3Crypto.Web3SignatureValidationError(
          'Challenge Web3 sudah pernah digunakan (replay attack ditolak).',
          'VALIDATION_WEB3_CHALLENGE_REPLAYED',
          401
        );
      }
      throw new web3Crypto.Web3SignatureValidationError(
        'Challenge Web3 tidak ditemukan, sudah dipakai, atau kedaluwarsa.',
        'VALIDATION_WEB3_CHALLENGE_EXPIRED',
        401
      );
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (Number(challenge.expiryTimestamp) <= nowSec) {
      throw new web3Crypto.Web3SignatureValidationError(
        `Challenge Web3 telah kedaluwarsa (expiry=${challenge.expiryTimestamp}, now=${nowSec}).`,
        'VALIDATION_WEB3_CHALLENGE_EXPIRED',
        401
      );
    }

    if (claimedWallet.toLowerCase() !== challenge.walletAddress.toLowerCase()) {
      throw new web3Crypto.Web3SignatureValidationError(
        `Alamat wallet klaim (${claimedWallet}) tidak cocok dengan pemilik challenge (${challenge.walletAddress}).`,
        'VALIDATION_WEB3_SIGNER_MISMATCH',
        401
      );
    }

    // 4. Verifikasi keutuhan payload (anti payload tampering pasca-challenge/sign)
    const cleanDocType = String(docType || 'KTP');
    const cleanTimestamp = Number(timestamp);
    const cleanMetadata = web3Crypto.stripTransientChallengeMetadata(metadata || {});
    const actualUserHash = this.crypto.generateUserHash(uuid);
    const actualDataHash = web3Crypto.computeCanonicalDataHash({
      userHash: actualUserHash,
      docType: cleanDocType,
      timestamp: cleanTimestamp,
      metadata: cleanMetadata
    });

    if (actualUserHash.toLowerCase() !== challenge.userHash.toLowerCase()) {
      throw new web3Crypto.Web3SignatureValidationError(
        'UUID payload tidak sesuai dengan challenge Web3 yang diterbitkan (tampering ditolak).',
        'VALIDATION_WEB3_PAYLOAD_TAMPERED',
        400
      );
    }

    if (actualDataHash.toLowerCase() !== challenge.dataHash.toLowerCase()) {
      throw new web3Crypto.Web3SignatureValidationError(
        'Payload docType/timestamp/metadata dimodifikasi setelah challenge diterbitkan (tampering ditolak).',
        'VALIDATION_WEB3_PAYLOAD_TAMPERED',
        400
      );
    }

    if (
      payload.dataHash &&
      String(payload.dataHash).trim().toLowerCase() !== challenge.dataHash.toLowerCase()
    ) {
      throw new web3Crypto.Web3SignatureValidationError(
        'Field dataHash tidak cocok dengan challenge Web3.',
        'VALIDATION_WEB3_PAYLOAD_TAMPERED',
        400
      );
    }

    // 5. Verifikasi EIP-712 ecrecover == claimedWallet
    const eip712Payload = {
      userHash: challenge.userHash,
      dataHash: challenge.dataHash,
      nonce: challenge.nonce,
      expiryTimestamp: challenge.expiryTimestamp,
      guarantor: challenge.guarantor
    };

    const { digest, recovered } = web3Crypto.verifyStrictEip712Signature({
      domain: challenge.domain,
      payload: eip712Payload,
      signature: cleanSig,
      expectedWallet: claimedWallet
    });

    // 6. Konsumsi nonce secara atomik di Redis (anti concurrent replay)
    const ttlRemaining = Math.max(300, Number(challenge.expiryTimestamp) - nowSec + 3600);
    const consumed = await this.redisStore.markNonceUsedAtomically(
      challenge.nonce,
      challenge.challengeId,
      ttlRemaining
    );

    if (!consumed) {
      throw new web3Crypto.Web3SignatureValidationError(
        'Challenge Web3 sudah digunakan pada permintaan lain (concurrent replay ditolak).',
        'VALIDATION_WEB3_CHALLENGE_REPLAYED',
        401
      );
    }

    return {
      challenge,
      claimedWallet,
      recoveredSigner: recovered,
      digest,
      cleanSig,
      cleanMetadata,
      cleanDocType,
      cleanTimestamp
    };
  }

  async process(payload, context = {}) {
    const { uuid, client_type, docType, metadata, timestamp } = payload;
    const correlationId = context.correlationId || nodeCrypto.randomUUID();

    piiGuard.assertNoPiiInMetadata(metadata);

    // Pre-validasi Web3 ketat sebelum menulis DB atau mengirim ke antrean
    let verifiedWeb3 = null;
    if (client_type === 'web3') {
      verifiedWeb3 = await this._validateAndConsumeWeb3Payload(payload);
    } else if (client_type !== 'web2') {
      throw new ValidationFailError(`Tipe klien "${client_type}" tidak didukung.`);
    }

    await this.ezsignApi.verifyUUID(uuid, context);
    const userHash = this.crypto.generateUserHash(uuid);

    try {
      await this.database.saveMapping(uuid, userHash, {
        docType: docType || 'KTP',
        clientType: client_type || 'web2'
      });
    } catch (dbErr) {
      if (typeof this.database.saveAuditLogCache === 'function') {
        try {
          await this.database.saveAuditLogCache({
            userHash,
            correlationId,
            status: 'FAILED',
            clientType: client_type || 'web2',
            errorMessage: dbErr.message,
            errorStage: STAGES.MIDDLEWARE_DB_WRITE
          });
        } catch {}
      }
      throw dbErr;
    }

    const queuedPayload = {
      userHash,
      docType: docType || 'KTP',
      timestamp: timestamp || Math.floor(Date.now() / 1000),
      metadata: verifiedWeb3 ? verifiedWeb3.cleanMetadata : (metadata || {}),
      correlationId
    };

    let targetQueue;

    try {
      if (client_type === 'web2') {
        queuedPayload.clientType = 'web2';
        queuedPayload.signature = this.crypto.generateSimulatedSignature(userHash);
        targetQueue = this.txQueue;

        await this.rabbitmq.publishToQueue(this.txQueue, queuedPayload, {
          correlationId,
          headers: {
            correlationId,
            clientType: 'web2'
          }
        });
      } else {
        queuedPayload.clientType = 'web3';
        queuedPayload.signature = verifiedWeb3.cleanSig;
        queuedPayload.walletAddress = verifiedWeb3.claimedWallet;
        queuedPayload.dataHash = verifiedWeb3.challenge.dataHash;
        queuedPayload.dataHashMode = 'canonical';
        queuedPayload.nonce = verifiedWeb3.challenge.nonce;
        queuedPayload.expiryTimestamp = verifiedWeb3.challenge.expiryTimestamp;
        queuedPayload.guarantor = verifiedWeb3.challenge.guarantor;
        targetQueue = this.web3Queue;

        await this.rabbitmq.publishToQueue(this.web3Queue, queuedPayload, {
          correlationId,
          headers: {
            correlationId,
            clientType: 'web3'
          }
        });
      }
    } catch (pubErr) {
      if (typeof this.database.saveAuditLogCache === 'function') {
        try {
          await this.database.saveAuditLogCache({
            userHash,
            correlationId,
            status: 'FAILED',
            clientType: client_type,
            errorMessage: pubErr.message,
            errorStage: STAGES.MIDDLEWARE_RMQ_PUBLISH,
            targetQueue
          });
        } catch (cacheErr) {
          if (context.log && typeof context.log.warn === 'function') {
            context.log.warn({ err: cacheErr, correlationId }, 'Gagal menyimpan status audit_log_cache saat publish error');
          }
        }
      }
      throw pubErr;
    }

    if (typeof this.database.saveAuditLogCache === 'function') {
      try {
        await this.database.saveAuditLogCache({
          userHash,
          correlationId,
          status: 'QUEUED',
          clientType: client_type,
          targetQueue
        });
      } catch (cacheErr) {
        if (context.log && typeof context.log.warn === 'function') {
          context.log.warn({ err: cacheErr, correlationId }, 'Gagal menyimpan status audit_log_cache');
        }
      }
    }

    return {
      status: 'QUEUED',
      userHash,
      clientType: client_type,
      correlationId,
      signature: queuedPayload.signature,
      targetQueue,
      walletAddress: verifiedWeb3?.claimedWallet,
      dataHash: verifiedWeb3?.challenge?.dataHash,
      nonce: verifiedWeb3?.challenge?.nonce,
      expiryTimestamp: verifiedWeb3?.challenge?.expiryTimestamp,
      queuedAt: new Date().toISOString()
    };
  }

  async processEip191OfflineAudit(payload, context = {}) {
    const { uuid, signature, docType, metadata, timestamp, canonicalMessage } = payload;
    const correlationId = context.correlationId || nodeCrypto.randomUUID();

    piiGuard.assertNoPiiInMetadata(metadata);

    if (!uuid || typeof uuid !== 'string' || uuid.trim().length === 0) {
      throw new ValidationFailError('Parameter uuid wajib diisi.');
    }
    const claimedWallet = web3Crypto.extractClaimedWallet(payload);
    if (!claimedWallet) {
      throw new web3Crypto.Web3SignatureValidationError(
        'Alamat walletAddress / metadata.actorWallet wajib diisi.',
        'VALIDATION_WEB3_WALLET_REQUIRED',
        400
      );
    }

    const messageToVerify =
      typeof canonicalMessage === 'string' && canonicalMessage.length > 0
        ? canonicalMessage
        : web3Crypto.canonicalJsonStringify({
            uuid: uuid.trim(),
            walletAddress: claimedWallet.toLowerCase(),
            docType: docType || 'KTP',
            timestamp: Number(timestamp || 0),
            metadata: metadata || {}
          });

    const recovered = web3Crypto.verifyStrictEip191Signature({
      message: messageToVerify,
      signature,
      expectedWallet: claimedWallet
    });

    // Jika canonicalMessage adalah JSON, pastikan uuid/wallet/docType di dalamnya cocok (anti tampering)
    if (typeof canonicalMessage === 'string' && canonicalMessage.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(canonicalMessage);
        if (parsed.walletAddress && parsed.walletAddress.toLowerCase() !== claimedWallet.toLowerCase()) {
          throw new web3Crypto.Web3SignatureValidationError(
            'walletAddress pada canonicalMessage tidak cocok.',
            'VALIDATION_WEB3_PAYLOAD_TAMPERED',
            400
          );
        }
        if (parsed.uuid && String(parsed.uuid).trim() !== uuid.trim()) {
          throw new web3Crypto.Web3SignatureValidationError(
            'uuid pada canonicalMessage tidak cocok.',
            'VALIDATION_WEB3_PAYLOAD_TAMPERED',
            400
          );
        }
      } catch (err) {
        if (err instanceof web3Crypto.Web3SignatureValidationError) throw err;
      }
    }

    const userHash = this.crypto.generateUserHash(uuid.trim());
    await this.database.saveMapping(uuid.trim(), userHash, {
      docType: docType || 'KTP',
      clientType: 'web3'
    });

    if (typeof this.database.saveAuditLogCache === 'function') {
      await this.database.saveAuditLogCache({
        userHash,
        correlationId,
        status: 'EIP191_VERIFIED',
        clientType: 'web3',
        targetQueue: 'offline_eip191_attested'
      });
    }

    return {
      status: 'EIP191_VERIFIED',
      userHash,
      clientType: 'web3',
      walletAddress: recovered,
      correlationId,
      signature: signature.trim(),
      verifiedAt: new Date().toISOString()
    };
  }
}

const defaultLoggerCore = new LoggerCoreService();

module.exports = defaultLoggerCore;
module.exports.LoggerCoreService = LoggerCoreService;
