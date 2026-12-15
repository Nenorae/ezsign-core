'use strict';

const nodeCrypto = require('node:crypto');
const { ethers } = require('ethers');
const defaultDatabase = require('../repository/database');
const defaultRedisStore = require('../repository/redis_store');
const web3Crypto = require('../../../shared/web3Crypto');
const piiGuard = require('../../../shared/piiGuard');

let ValidationFailError;
try {
  ({ ValidationFailError } = require('../utils/errors'));
} catch {
  // Graceful fallback
}

function isClientError(err) {
  if (!err) return false;
  return Boolean(
    (ValidationFailError && err instanceof ValidationFailError) ||
    err instanceof web3Crypto.Web3SignatureValidationError ||
    err instanceof piiGuard.PiiValidationError ||
    err.name === 'ValidationFailError' ||
    err.name === 'Web3SignatureValidationError' ||
    err.name === 'PiiValidationError' ||
    err.code === 'VALIDATION_FAILED' ||
    err.code === 'VALIDATION_PII_FORBIDDEN' ||
    String(err.code || '').startsWith('VALIDATION_WEB3_') ||
    err.code === 'BAD_REQUEST' ||
    (err.statusCode >= 400 && err.statusCode < 500) ||
    err.isClientError
  );
}

const verifyIdentitySchema = {
  body: {
    type: 'object',
    required: ['uuid', 'client_type'],
    additionalProperties: true,
    properties: {
      uuid: { type: 'string', minLength: 1, pattern: '^\\S+$' },
      client_type: { type: 'string', enum: ['web2', 'web3'] },
      signature: { type: 'string' },
      walletAddress: { type: 'string' },
      wallet: { type: 'string' },
      challengeId: { type: 'string' },
      nonce: { anyOf: [{ type: 'string' }, { type: 'integer' }] },
      expiryTimestamp: { anyOf: [{ type: 'integer' }, { type: 'string' }] },
      dataHash: { type: 'string' },
      docType: { type: 'string' },
      doc_type: { type: 'string' },
      metadata: { type: 'object' },
      timestamp: {
        anyOf: [
          { type: 'integer' },
          { type: 'string' }
        ]
      }
    }
  }
};

function createController(injectedLoggerCore, injectedDeps = {}) {
  const getDb = (request) => injectedDeps.database || request.server.database || defaultDatabase;
  const getRedis = (request) => injectedDeps.redisStore || request.server.redisStore || defaultRedisStore;
  const getWsHub = (request) => injectedDeps.wsHub || request.server.wsHub || null;

  async function syncVerificationRequestIfConsent(db, wsHub, cleanPayload, correlationId) {
    try {
      const docType = String(cleanPayload.docType || '').toUpperCase();
      const sessionId = cleanPayload.metadata?.record || cleanPayload.metadata?.sessionId;
      if (docType !== 'BTID_CONSENT' || !sessionId) return;

      const rawResult = String(cleanPayload.metadata?.result || 'Approved').toUpperCase();
      const targetStatus = rawResult === 'REJECTED' ? 'REJECTED' : 'APPROVED';
      const approvedData = {
        attributeKeys: cleanPayload.metadata?.attributeKeys || [],
        sharedAttributesCount: cleanPayload.metadata?.sharedAttributesCount ?? 0,
        canonicalDigest: cleanPayload.metadata?.canonicalDigest || null
      };

      const updated = await db.updateVerificationRequestStatus(String(sessionId), {
        status: targetStatus,
        correlationId,
        approvedData
      });
      if (updated && wsHub) {
        wsHub.broadcastSessionStatus(updated.sessionId, updated.targetWallet, updated);
      }
    } catch {
      // Non-fatal side effect
    }
  }

  return {
    async handleWeb3Challenge(request, reply) {
      const loggerCore = injectedLoggerCore || request.server.loggerCore;
      if (!loggerCore || typeof loggerCore.issueWeb3Challenge !== 'function') {
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: 'Web3 challenge service not initialized.' },
          correlation_id: request.id
        });
      }
      try {
        piiGuard.assertNoPiiInMetadata(request.body?.metadata);
        const challenge = await loggerCore.issueWeb3Challenge(request.body || {}, {
          correlationId: request.id
        });
        return reply.code(200).send({
          success: true,
          status: 'CHALLENGE_ISSUED',
          correlation_id: request.id,
          data: challenge
        });
      } catch (error) {
        if (isClientError(error)) {
          const status = error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 400;
          return reply.code(status).send({
            success: false,
            error: {
              code: error.code || 'BAD_REQUEST',
              message: error.message
            },
            correlation_id: request.id
          });
        }
        request.log.error({ err: error, correlation_id: request.id }, 'Web3 challenge failed.');
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: error.message },
          correlation_id: request.id
        });
      }
    },

    async handleVerifyIdentity(request, reply) {
      const loggerCore = injectedLoggerCore || request.server.loggerCore;
      const db = getDb(request);
      const wsHub = getWsHub(request);

      if (!loggerCore) {
        request.log.error('LoggerCore instance not found in dependency injection.');
        return reply.code(500).send({
          success: false,
          error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Service is not initialized.'
          },
          correlation_id: request.id
        });
      }

      const body = request.body || {};
      const cleanPayload = {
        uuid: String(body.uuid).trim(),
        client_type: body.client_type,
        signature: body.signature || null,
        walletAddress: body.walletAddress || body.wallet || null,
        challengeId: body.challengeId || body.challenge_id || null,
        nonce: body.nonce ?? null,
        expiryTimestamp: body.expiryTimestamp ?? null,
        dataHash: body.dataHash || null,
        docType: body.docType || body.doc_type || 'KTP',
        metadata: body.metadata || {},
        timestamp: body.timestamp !== undefined && body.timestamp !== null
          ? body.timestamp
          : Math.floor(Date.now() / 1000)
      };

      try {
        piiGuard.assertNoPiiInMetadata(cleanPayload.metadata);
      } catch (piiErr) {
        return reply.code(400).send({
          success: false,
          error: {
            code: piiErr.code || 'VALIDATION_PII_FORBIDDEN',
            message: piiErr.message
          },
          correlation_id: request.id
        });
      }

      const idempotencyKey = String(request.headers['idempotency-key'] || '').trim();
      const idemEndpoint = '/api/v1/verify-identity';
      let idemAcquired = false;

      if (idempotencyKey && typeof db.acquireIdempotencyLock === 'function') {
        const reqHash = nodeCrypto
          .createHash('sha256')
          .update(web3Crypto.canonicalJsonStringify(cleanPayload))
          .digest('hex');
        const lock = await db.acquireIdempotencyLock(idempotencyKey, idemEndpoint, reqHash);
        if (!lock.isOwner) {
          return reply.code(lock.statusCode || 200).send(lock.body);
        }
        idemAcquired = true;
      }

      try {
        const executionContext = { correlationId: request.id, log: request.log };

        const result = await (typeof loggerCore.process === 'function'
          ? loggerCore.process(cleanPayload, executionContext)
          : typeof loggerCore.enqueue === 'function'
          ? loggerCore.enqueue(cleanPayload, executionContext)
          : typeof loggerCore.handle === 'function'
          ? loggerCore.handle(cleanPayload, executionContext)
          : loggerCore(cleanPayload, executionContext));

        await syncVerificationRequestIfConsent(db, wsHub, cleanPayload, request.id);

        const responseBody = {
          success: true,
          status: 'ACCEPTED',
          correlation_id: request.id,
          data: result || {
            status: 'QUEUED',
            queued_at: new Date().toISOString()
          }
        };

        if (idemAcquired && typeof db.completeIdempotencyLock === 'function') {
          await db.completeIdempotencyLock(idempotencyKey, idemEndpoint, 202, responseBody);
        }

        return reply.code(202).send(responseBody);
      } catch (error) {
        if (idemAcquired && typeof db.releaseIdempotencyLock === 'function') {
          await db.releaseIdempotencyLock(idempotencyKey, idemEndpoint).catch(() => {});
        }

        if (isClientError(error)) {
          const status = error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 400;
          return reply.code(status).send({
            success: false,
            error: {
              code: error.code || 'BAD_REQUEST',
              message: error.message || 'Permintaan verifikasi identitas tidak valid.'
            },
            correlation_id: request.id
          });
        }

        const errStatus = error.statusCode >= 500 && error.statusCode < 600 ? error.statusCode : 500;
        request.log.error({ err: error, correlation_id: request.id }, 'LoggerCore execution failed.');
        return reply.code(errStatus).send({
          success: false,
          error: {
            code: error.code || 'INTERNAL_SERVER_ERROR',
            message: error.message || 'Gagal memproses verifikasi identitas ke antrean logging.'
          },
          correlation_id: request.id
        });
      }
    },

    async handleVerifyEip191(request, reply) {
      const loggerCore = injectedLoggerCore || request.server.loggerCore;
      const db = getDb(request);
      const wsHub = getWsHub(request);

      if (!loggerCore || typeof loggerCore.processEip191OfflineAudit !== 'function') {
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: 'EIP-191 verifier not initialized.' },
          correlation_id: request.id
        });
      }

      const body = request.body || {};
      const cleanPayload = {
        uuid: String(body.uuid || '').trim(),
        walletAddress: body.walletAddress || body.wallet || null,
        signature: body.signature || null,
        canonicalMessage: body.canonicalMessage || null,
        docType: body.docType || body.doc_type || 'KTP',
        metadata: body.metadata || {},
        timestamp: body.timestamp ?? Math.floor(Date.now() / 1000)
      };

      try {
        piiGuard.assertNoPiiInMetadata(cleanPayload.metadata);
      } catch (piiErr) {
        return reply.code(400).send({
          success: false,
          error: {
            code: piiErr.code || 'VALIDATION_PII_FORBIDDEN',
            message: piiErr.message
          },
          correlation_id: request.id
        });
      }

      const idempotencyKey = String(request.headers['idempotency-key'] || '').trim();
      const idemEndpoint = '/api/v1/web3/verify-eip191';
      let idemAcquired = false;

      if (idempotencyKey && typeof db.acquireIdempotencyLock === 'function') {
        const reqHash = nodeCrypto
          .createHash('sha256')
          .update(web3Crypto.canonicalJsonStringify(cleanPayload))
          .digest('hex');
        const lock = await db.acquireIdempotencyLock(idempotencyKey, idemEndpoint, reqHash);
        if (!lock.isOwner) {
          return reply.code(lock.statusCode || 200).send(lock.body);
        }
        idemAcquired = true;
      }

      try {
        const result = await loggerCore.processEip191OfflineAudit(cleanPayload, {
          correlationId: request.id
        });
        await syncVerificationRequestIfConsent(db, wsHub, cleanPayload, request.id);

        const responseBody = {
          success: true,
          status: 'VERIFIED',
          correlation_id: request.id,
          data: result
        };
        if (idemAcquired && typeof db.completeIdempotencyLock === 'function') {
          await db.completeIdempotencyLock(idempotencyKey, idemEndpoint, 200, responseBody);
        }
        return reply.code(200).send(responseBody);
      } catch (error) {
        if (idemAcquired && typeof db.releaseIdempotencyLock === 'function') {
          await db.releaseIdempotencyLock(idempotencyKey, idemEndpoint).catch(() => {});
        }
        if (isClientError(error)) {
          const status = error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 400;
          return reply.code(status).send({
            success: false,
            error: { code: error.code || 'BAD_REQUEST', message: error.message },
            correlation_id: request.id
          });
        }
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: error.message },
          correlation_id: request.id
        });
      }
    },

    async handleIssueBtid(request, reply) {
      const db = getDb(request);
      const idempotencyKey = String(request.headers['idempotency-key'] || '').trim();
      const idemEndpoint = '/api/v1/credentials/btid';
      let idemAcquired = false;

      try {
        const {
          passportHash,
          walletAddress,
          fullName,
          nationality,
          dob,
          docExpiry,
          visaType,
          stayExpiry,
          visaSource,
          livenessMode,
          liveness
        } = request.body || {};

        if (!passportHash || !walletAddress) {
          return reply.code(400).send({
            success: false,
            error: { code: 'INVALID_REQUEST', message: 'passportHash and walletAddress are required.' }
          });
        }

        if (!ethers.isAddress(String(walletAddress).trim())) {
          return reply.code(400).send({
            success: false,
            error: { code: 'INVALID_WALLET', message: 'walletAddress must be a valid EVM address.' }
          });
        }

        const checksumWallet = ethers.getAddress(String(walletAddress).trim());

        if (idempotencyKey && typeof db.acquireIdempotencyLock === 'function') {
          const reqHash = nodeCrypto
            .createHash('sha256')
            .update(web3Crypto.canonicalJsonStringify({ passportHash, walletAddress: checksumWallet }))
            .digest('hex');
          const lock = await db.acquireIdempotencyLock(idempotencyKey, idemEndpoint, reqHash);
          if (!lock.isOwner) {
            return reply.code(lock.statusCode || 200).send(lock.body);
          }
          idemAcquired = true;
        }

        const year = new Date().getFullYear();
        const hashDigest = nodeCrypto
          .createHash('sha256')
          .update(`${passportHash}:${checksumWallet.toLowerCase()}`)
          .digest('hex');
        const part1 = (parseInt(hashDigest.substring(0, 4), 16) % 9000) + 1000;
        const part2 = (parseInt(hashDigest.substring(4, 8), 16) % 9000) + 1000;
        const btidNumber = `BTID-${year}-${part1}-${part2}`;
        const credentialId = `cred-${hashDigest.substring(0, 12)}`;

        const now = new Date();
        const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
        const calculatedExpiry =
          stayExpiry || new Date(now.getTime() + thirtyDaysMs).toISOString().split('T')[0];

        const saved = await db.saveBtidCredential({
          credentialId,
          btidNumber,
          passportHash: String(passportHash).trim(),
          walletAddress: checksumWallet,
          fullName: String(fullName || 'Tourist').trim(),
          nationality: nationality || null,
          dob: dob || null,
          docExpiry: docExpiry || null,
          visaType: visaType || 'Tourist Visit Visa (B1)',
          stayExpiry: calculatedExpiry,
          visaSource: visaSource || 'immigration_authority',
          livenessMode: liveness?.mode || livenessMode || 'SIMULATED',
          livenessVerified: Boolean(liveness?.verified),
          idempotencyKey: idempotencyKey || null,
          expiresAt: calculatedExpiry
        });

        const responseBody = {
          status: 'success',
          success: true,
          correlation_id: request.id,
          data: {
            btidNumber: saved.btidNumber,
            issuedAt: saved.issuedAt,
            expiresAt: saved.expiresAt,
            credentialId: saved.credentialId,
            walletAddress: saved.walletAddress,
            anchorTxHash: saved.anchorTxHash || null
          }
        };

        if (idemAcquired && typeof db.completeIdempotencyLock === 'function') {
          await db.completeIdempotencyLock(idempotencyKey, idemEndpoint, 201, responseBody);
        }

        return reply.code(201).send(responseBody);
      } catch (err) {
        if (idemAcquired && typeof db.releaseIdempotencyLock === 'function') {
          await db.releaseIdempotencyLock(idempotencyKey, idemEndpoint).catch(() => {});
        }
        request.log.error(err, 'Failed to issue BTID credential');
        return reply.code(500).send({
          success: false,
          error: { code: 'ISSUANCE_FAILED', message: err.message }
        });
      }
    },

    async handleImmigrationLookup(request, reply) {
      const { passportHash } = request.query || {};
      if (!passportHash) {
        return reply.code(400).send({
          success: false,
          error: { code: 'INVALID_QUERY', message: 'passportHash parameter is required.' }
        });
      }

      const now = new Date();
      const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
      const defaultStayExpiry = new Date(now.getTime() + thirtyDaysMs).toISOString().split('T')[0];

      return reply.send({
        status: 'success',
        data: {
          visaType: 'Tourist Visit Visa (B1)',
          stayExpiry: defaultStayExpiry,
          source: 'immigration_authority'
        }
      });
    },

    async handleResolveMerchant(request, reply) {
      const db = getDb(request);
      const nmid = String(request.query?.nmid || '').trim();
      if (!nmid) {
        return reply.code(400).send({
          success: false,
          error: { code: 'INVALID_QUERY', message: 'Parameter nmid wajib diisi.' },
          correlation_id: request.id
        });
      }

      try {
        const merchant = await db.resolveMerchantByNmid(nmid);
        if (!merchant) {
          return reply.code(404).send({
            success: false,
            error: {
              code: 'MERCHANT_NOT_FOUND',
              message: `Merchant with NMID '${nmid}' not found in consortium registry.`
            },
            correlation_id: request.id
          });
        }
        return reply.code(200).send({
          success: true,
          status: 'success',
          data: merchant,
          correlation_id: request.id
        });
      } catch (err) {
        request.log.error(err, 'Merchant resolution failed');
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: err.message },
          correlation_id: request.id
        });
      }
    },

    async handleCreateVerificationRequest(request, reply) {
      const db = getDb(request);
      const redis = getRedis(request);
      const wsHub = getWsHub(request);

      try {
        const body = request.body || {};
        const sessionId = String(body.sessionId || body.requestId || '').trim();
        const nonce = String(body.nonce || '').trim();
        const merchantId = String(body.merchantId || '').trim();
        const merchantName = String(body.merchantName || merchantId).trim();
        const targetWalletRaw = String(body.targetWallet || body.wallet || '').trim();
        const targetBtid = String(body.targetBtid || body.btid || '').trim();
        const expRaw = body.exp ?? body.qrExp;
        const sig = String(body.sig || body.qrSignature || '').trim();

        if (!sessionId || !nonce || !merchantId || !targetWalletRaw || !targetBtid) {
          return reply.code(400).send({
            success: false,
            error: {
              code: 'INVALID_REQUEST',
              message: 'sessionId, nonce, merchantId, targetWallet, dan targetBtid wajib diisi.'
            },
            correlation_id: request.id
          });
        }

        if (!ethers.isAddress(targetWalletRaw)) {
          return reply.code(400).send({
            success: false,
            error: { code: 'INVALID_WALLET', message: 'targetWallet bukan alamat EVM valid.' },
            correlation_id: request.id
          });
        }
        const targetWallet = ethers.getAddress(targetWalletRaw);

        if (expRaw === undefined || expRaw === null || !sig) {
          return reply.code(400).send({
            success: false,
            error: {
              code: 'QR_SIGNATURE_REQUIRED',
              message: 'Dynamic QR exp dan sig secp256k1 wisatawan wajib disertakan.'
            },
            correlation_id: request.id
          });
        }

        const expSec = Number(expRaw);
        const nowSec = Math.floor(Date.now() / 1000);
        if (!Number.isFinite(expSec) || expSec <= nowSec) {
          return reply.code(400).send({
            success: false,
            error: {
              code: 'QR_TOKEN_EXPIRED',
              message: `Dynamic QR telah kedaluwarsa (exp=${expSec}, now=${nowSec}).`
            },
            correlation_id: request.id
          });
        }

        // Verifikasi kriptografi secp256k1 atas canonical string DynamicQrCryptoService
        const canonicalQr = `v=1&sessionId=${sessionId}&nonce=${nonce}&exp=${expSec}&wallet=${targetWallet.toLowerCase()}&btid=${targetBtid}`;
        web3Crypto.verifyStrictEip191Signature({
          message: canonicalQr,
          signature: sig,
          expectedWallet: targetWallet
        });

        // Anti-replay nonce di Redis
        const qrTtl = Math.max(120, expSec - nowSec + 120);
        const nonceClaimed = await redis.markQrNonceUsedAtomically(nonce, qrTtl);
        if (!nonceClaimed) {
          return reply.code(409).send({
            success: false,
            error: {
              code: 'QR_NONCE_REPLAYED',
              message: `Dynamic QR nonce '${nonce}' sudah pernah digunakan (anti-replay).`
            },
            correlation_id: request.id
          });
        }

        const expiresAt = new Date((nowSec + 180) * 1000).toISOString();
        const qrExpiresAt = new Date(expSec * 1000).toISOString();

        const created = await db.createVerificationRequest({
          sessionId,
          nonce,
          merchantId,
          merchantName,
          merchantCategory: body.merchantCategory || 'general',
          staffName: body.staffName || 'Operator',
          staffRole: body.staffRole || 'Staff',
          purposeTemplate: body.purposeTemplate || 'identity_verification',
          requestedFields: Array.isArray(body.requestedFields) ? body.requestedFields : [],
          retentionPolicy: body.retentionPolicy || 'Retained for 30 days',
          targetWallet,
          targetBtid,
          qrSignature: sig,
          qrExpiresAt,
          expiresAt
        });

        let wsDelivered = 0;
        if (wsHub) {
          wsDelivered = wsHub.broadcastConsentRequest(targetWallet, created);
        }

        return reply.code(201).send({
          success: true,
          status: 'PENDING',
          wsDelivered,
          correlation_id: request.id,
          data: created
        });
      } catch (err) {
        if (isClientError(err)) {
          const status = err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 400;
          return reply.code(status).send({
            success: false,
            error: { code: err.code || 'INVALID_QR_SIGNATURE', message: err.message },
            correlation_id: request.id
          });
        }
        if (err.code === '23505') {
          return reply.code(409).send({
            success: false,
            error: {
              code: 'QR_NONCE_REPLAYED',
              message: 'Session ID atau nonce QR dinamis sudah terdaftar (anti-replay).'
            },
            correlation_id: request.id
          });
        }
        request.log.error(err, 'Failed to create verification request');
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: err.message },
          correlation_id: request.id
        });
      }
    },

    async handleListVerificationRequests(request, reply) {
      const db = getDb(request);
      const wallet = String(request.query?.wallet || '').trim();
      const since = request.query?.since ? String(request.query.since).trim() : null;

      if (!wallet || !ethers.isAddress(wallet)) {
        return reply.code(400).send({
          success: false,
          error: { code: 'INVALID_QUERY', message: 'Parameter wallet (alamat EVM valid) wajib diisi.' },
          correlation_id: request.id
        });
      }

      try {
        const requests = await db.getVerificationRequestsByWallet(wallet, since);
        return reply.code(200).send({
          status: 'success',
          success: true,
          requests,
          data: requests,
          correlation_id: request.id
        });
      } catch (err) {
        request.log.error(err, 'Failed to list verification requests');
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: err.message },
          correlation_id: request.id
        });
      }
    },

    async handleGetVerificationRequestById(request, reply) {
      const db = getDb(request);
      const sessionId = String(request.params?.sessionId || '').trim();
      if (!sessionId) {
        return reply.code(400).send({
          success: false,
          error: { code: 'INVALID_PARAM', message: 'sessionId wajib diisi.' },
          correlation_id: request.id
        });
      }

      try {
        const reqData = await db.getVerificationRequestBySessionId(sessionId);
        if (!reqData) {
          return reply.code(404).send({
            success: false,
            error: { code: 'NOT_FOUND', message: `Verification request '${sessionId}' tidak ditemukan.` },
            correlation_id: request.id
          });
        }
        return reply.code(200).send({
          ...reqData,
          success: true,
          data: reqData
        });
      } catch (err) {
        request.log.error(err, 'Failed to get verification request');
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: err.message },
          correlation_id: request.id
        });
      }
    },

    async handleRespondVerificationRequest(request, reply) {
      const db = getDb(request);
      const wsHub = getWsHub(request);
      const sessionId = String(request.params?.sessionId || '').trim();
      const body = request.body || {};
      const status = String(body.status || '').toUpperCase();

      if (!sessionId || !['APPROVED', 'REJECTED'].includes(status)) {
        return reply.code(400).send({
          success: false,
          error: { code: 'INVALID_REQUEST', message: 'sessionId dan status (APPROVED/REJECTED) wajib valid.' },
          correlation_id: request.id
        });
      }

      try {
        const updated = await db.updateVerificationRequestStatus(sessionId, {
          status,
          correlationId: body.correlationId || body.correlation_id || request.id,
          approvedData: body.approvedData || null
        });
        if (!updated) {
          return reply.code(404).send({
            success: false,
            error: { code: 'NOT_FOUND', message: `Verification request '${sessionId}' tidak ditemukan.` },
            correlation_id: request.id
          });
        }
        if (wsHub) {
          wsHub.broadcastSessionStatus(updated.sessionId, updated.targetWallet, updated);
        }
        return reply.code(200).send({
          success: true,
          status: updated.status,
          data: updated,
          correlation_id: request.id
        });
      } catch (err) {
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: err.message },
          correlation_id: request.id
        });
      }
    },

    async handleRegisterPushToken(request, reply) {
      const db = getDb(request);
      const body = request.body || {};
      const wallet = String(body.wallet || body.walletAddress || '').trim();
      const deviceToken = String(body.deviceToken || '').trim();
      const btid = body.btid ? String(body.btid).trim() : null;
      const platform = String(body.platform || 'android').trim().toLowerCase();

      if (!wallet || !ethers.isAddress(wallet)) {
        return reply.code(400).send({
          success: false,
          error: { code: 'INVALID_WALLET', message: 'Parameter wallet (alamat EVM valid) wajib diisi.' },
          correlation_id: request.id
        });
      }
      if (!deviceToken) {
        return reply.code(400).send({
          success: false,
          error: { code: 'INVALID_TOKEN', message: 'Parameter deviceToken wajib non-kosong.' },
          correlation_id: request.id
        });
      }

      try {
        const saved = await db.registerDevicePushToken({
          walletAddress: ethers.getAddress(wallet),
          btid,
          deviceToken,
          platform
        });
        return reply.code(200).send({
          status: 'registered',
          success: true,
          data: saved,
          correlation_id: request.id
        });
      } catch (err) {
        request.log.error(err, 'Failed to register push token');
        return reply.code(500).send({
          success: false,
          error: { code: 'INTERNAL_SERVER_ERROR', message: err.message },
          correlation_id: request.id
        });
      }
    }
  };
}

async function controllerRoutes(fastify, options = {}) {
  const loggerCore = options.loggerCore || fastify.loggerCore;
  const controller = createController(loggerCore, {
    database: options.database,
    redisStore: options.redisStore,
    wsHub: options.wsHub
  });

  // Web3 Challenge-Sign & EIP-191 Offline Audit
  fastify.post('/api/v1/web3/challenge', controller.handleWeb3Challenge);
  fastify.post('/web3/challenge', controller.handleWeb3Challenge);

  fastify.post('/api/v1/web3/verify-eip191', controller.handleVerifyEip191);
  fastify.post('/web3/verify-eip191', controller.handleVerifyEip191);

  // Core Identity Audit Verification
  fastify.post('/api/v1/verify-identity', {
    schema: verifyIdentitySchema,
    handler: controller.handleVerifyIdentity
  });
  fastify.post('/verify-identity', {
    schema: verifyIdentitySchema,
    handler: controller.handleVerifyIdentity
  });

  fastify.post('/api/v1/log', {
    schema: verifyIdentitySchema,
    handler: controller.handleVerifyIdentity
  });
  fastify.post('/log', {
    schema: verifyIdentitySchema,
    handler: controller.handleVerifyIdentity
  });

  // BTID Credential Issuance & Immigration Lookup
  fastify.post('/api/v1/credentials/btid', controller.handleIssueBtid);
  fastify.post('/credentials/btid', controller.handleIssueBtid);

  fastify.get('/api/v1/immigration/evoa', controller.handleImmigrationLookup);
  fastify.get('/immigration/evoa', controller.handleImmigrationLookup);

  // Qrypta Consortium Merchant Resolver
  fastify.get('/api/v1/merchants/resolve', controller.handleResolveMerchant);
  fastify.get('/merchants/resolve', controller.handleResolveMerchant);

  // Qrypta Dynamic QR Verification Handshake
  fastify.post('/api/v1/verification/requests', controller.handleCreateVerificationRequest);
  fastify.post('/verification/requests', controller.handleCreateVerificationRequest);

  fastify.get('/api/v1/verification/requests', controller.handleListVerificationRequests);
  fastify.get('/verification/requests', controller.handleListVerificationRequests);

  fastify.get('/api/v1/verification/requests/:sessionId', controller.handleGetVerificationRequestById);
  fastify.get('/verification/requests/:sessionId', controller.handleGetVerificationRequestById);

  fastify.post('/api/v1/verification/requests/:sessionId/respond', controller.handleRespondVerificationRequest);
  fastify.post('/verification/requests/:sessionId/respond', controller.handleRespondVerificationRequest);

  // Qrypta Device Push Notification Token Registration
  fastify.post('/api/v1/notifications/register-token', controller.handleRegisterPushToken);
  fastify.post('/notifications/register-token', controller.handleRegisterPushToken);
}

module.exports = controllerRoutes;
module.exports.controllerRoutes = controllerRoutes;
module.exports.createController = createController;
module.exports.verifyIdentitySchema = verifyIdentitySchema;
