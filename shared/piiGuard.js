'use strict';

/**
 * Guard anti-kebocoran PII pada objek metadata sebelum diproses/diterbitkan ke RabbitMQ.
 * Menjaga seluruh key non-PII resmi (actorWallet, actorRef, walletAddress, org, role, dll.)
 * tetap diizinkan sementara key atau pola NIK mentah ditolak tegas (HTTP 400).
 */

const FORBIDDEN_PII_KEYS = new Set([
  'nik',
  'identitynumber',
  'fullname',
  'passportnumber',
  'noktp',
  'ktpnumber',
  'nopaspor',
  'nomorpaspor',
  'dob',
  'dateofbirth',
  'address',
  'homeaddress',
  'streetaddress',
  'phone',
  'phonenumber',
  'mobilephone',
  'email',
  'emailaddress'
]);

const NIK_16_DIGIT_REGEX = /\b\d{16}\b/;
const HEX_VALUE_REGEX = /^0x[0-9a-fA-F]+$/;

class PiiValidationError extends Error {
  constructor(message, { path = 'metadata', reason = 'FORBIDDEN_PII' } = {}) {
    super(message);
    this.name = 'PiiValidationError';
    this.statusCode = 400;
    this.code = 'VALIDATION_PII_FORBIDDEN';
    this.isClientError = true;
    this.path = path;
    this.reason = reason;
    Error.captureStackTrace(this, this.constructor);
  }
}

function normalizeKey(key) {
  return String(key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function findPiiInMetadata(value, pathPrefix = 'metadata', visited = new WeakSet()) {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!HEX_VALUE_REGEX.test(trimmed) && NIK_16_DIGIT_REGEX.test(trimmed)) {
      return {
        path: pathPrefix,
        key: null,
        reason: 'STRING_CONTAINS_16_DIGIT_NIK'
      };
    }
    return null;
  }

  if (typeof value !== 'object') {
    return null;
  }

  if (visited.has(value)) {
    return null;
  }
  visited.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findPiiInMetadata(value[i], `${pathPrefix}[${i}]`, visited);
      if (hit) return hit;
    }
    return null;
  }

  for (const key of Object.keys(value)) {
    const norm = normalizeKey(key);
    const childPath = `${pathPrefix}.${key}`;
    if (FORBIDDEN_PII_KEYS.has(norm)) {
      return {
        path: childPath,
        key,
        reason: 'FORBIDDEN_PII_KEY'
      };
    }
    const hit = findPiiInMetadata(value[key], childPath, visited);
    if (hit) return hit;
  }

  return null;
}

function assertNoPiiInMetadata(metadata) {
  if (metadata === undefined || metadata === null) {
    return;
  }
  const hit = findPiiInMetadata(metadata, 'metadata');
  if (hit) {
    const detail = hit.key
      ? `Key PII terlarang "${hit.key}" terdeteksi pada ${hit.path}.`
      : `Pola PII 16-digit NIK terdeteksi pada nilai ${hit.path}.`;
    throw new PiiValidationError(
      `Metadata mengandung data PII mentah yang dilarang: ${detail}`,
      hit
    );
  }
}

module.exports = {
  FORBIDDEN_PII_KEYS,
  NIK_16_DIGIT_REGEX,
  PiiValidationError,
  normalizeKey,
  findPiiInMetadata,
  assertNoPiiInMetadata
};
