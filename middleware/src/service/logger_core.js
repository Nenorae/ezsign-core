'use strict';

const cryptoUtils = require('../utils/crypto');
const { ValidationFailError } = require('../utils/errors');
const defaultEzsignApi = require('../repository/ezsign_api');
const defaultDatabase = require('../repository/database');
const defaultRabbitmq = require('../broker/rabbitmq');
const STAGES = require('../../../shared/errorStages');

class LoggerCoreService {
  constructor(dependencies = {}) {
    this.ezsignApi = dependencies.ezsignApi || defaultEzsignApi;
    this.database = dependencies.database || defaultDatabase;
    this.rabbitmq = dependencies.rabbitmq || defaultRabbitmq;
    this.crypto = dependencies.crypto || cryptoUtils;

    this.web2Queue =
      dependencies.config?.web2Queue ||
      process.env.RABBITMQ_WEB2_QUEUE ||
      'web2_pending_signature_queue';

    // K-01: Antrean tujuan TX-Worker memakai variabel bersama RABBITMQ_TX_QUEUE.
    this.txQueue =
      dependencies.config?.txQueue ||
      process.env.RABBITMQ_TX_QUEUE ||
      this.web2Queue;

    this.web3Queue =
      dependencies.config?.web3Queue ||
      process.env.RABBITMQ_WEB3_QUEUE ||
      'web3_ready_queue';
  }

  async process(payload, context = {}) {
    const { uuid, client_type, signature, docType, metadata, timestamp } = payload;
    const correlationId = context.correlationId || require('crypto').randomUUID();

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
      metadata: metadata || {},
      correlationId
    };

    // Field encodedData tidak lagi diperlukan pada payload antrean.
    // M-01/M-02: TX-Worker bertanggung jawab penuh merakit calldata ABI dari data
    // audit (userHash, docType, timestamp) menggunakan modul abiEncoder internal.
    // Middleware cukup mempublikasikan data audit mentah.

    let targetQueue;

    try {
      if (client_type === 'web2') {
        queuedPayload.clientType = 'web2';
        queuedPayload.signature = this.crypto.generateSimulatedSignature(userHash);
        // K-01: Kirim ke antrean bersama yang dikonsumsi TX-Worker.
        targetQueue = this.txQueue;

        await this.rabbitmq.publishToQueue(this.txQueue, queuedPayload, {
          correlationId,
          headers: {
            correlationId,
            clientType: 'web2'
          }
        });
      } else if (client_type === 'web3') {
        if (!signature || typeof signature !== 'string' || signature.trim().length === 0) {
          throw new ValidationFailError(
            'Klien Web3 wajib menyertakan parameter signature kriptografis dari wallet.'
          );
        }

        queuedPayload.clientType = 'web3';
        queuedPayload.signature = signature.trim();
        targetQueue = this.web3Queue;

        await this.rabbitmq.publishToQueue(this.web3Queue, queuedPayload, {
          correlationId,
          headers: {
            correlationId,
            clientType: 'web3'
          }
        });
      } else {
        throw new ValidationFailError(`Tipe klien "${client_type}" tidak didukung.`);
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

    // M2.5: Catat ke ezsign.audit_log_cache dengan status QUEUED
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
      queuedAt: new Date().toISOString()
    };
  }
}

const defaultLoggerCore = new LoggerCoreService();

module.exports = defaultLoggerCore;
module.exports.LoggerCoreService = LoggerCoreService;
