'use strict';

const { ethers } = require('ethers');

const SECP256K1_HALF_ORDER = BigInt(
  '0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0'
);
const SECP256K1_ORDER = BigInt(
  '0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141'
);

const DOMAIN_TYPEHASH = ethers.keccak256(
  ethers.toUtf8Bytes(
    'EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)'
  )
);

const VERIFICATION_TYPEHASH = ethers.keccak256(
  ethers.toUtf8Bytes(
    'VerificationPayload(bytes32 userHash,bytes32 dataHash,uint256 nonce,uint256 expiryTimestamp,address guarantor)'
  )
);

const EIP712_TYPES = {
  VerificationPayload: [
    { name: 'userHash', type: 'bytes32' },
    { name: 'dataHash', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' },
    { name: 'expiryTimestamp', type: 'uint256' },
    { name: 'guarantor', type: 'address' }
  ]
};

class Web3SignatureValidationError extends Error {
  constructor(message, code = 'VALIDATION_WEB3_SIG_INVALID', statusCode = 400) {
    super(message);
    this.name = 'Web3SignatureValidationError';
    this.code = code;
    this.statusCode = statusCode;
    this.isClientError = true;
  }
}

function canonicalizeValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      const v = value[key];
      if (v !== undefined) {
        sorted[key] = canonicalizeValue(v);
      }
    }
    return sorted;
  }
  return value;
}

function canonicalJsonStringify(obj) {
  return JSON.stringify(canonicalizeValue(obj));
}

function normalizeBytes32(value, label = 'bytes32') {
  if (!value || typeof value !== 'string') {
    throw new Web3SignatureValidationError(`${label} wajib berupa string non-kosong.`, 'VALIDATION_FAILED', 400);
  }
  const raw = value.trim();
  if (/^0x[0-9a-fA-F]{64}$/.test(raw)) {
    return raw.toLowerCase();
  }
  if (ethers.isHexString(raw) && raw.length <= 66) {
    return ethers.zeroPadValue(raw, 32).toLowerCase();
  }
  return ethers.keccak256(ethers.toUtf8Bytes(raw)).toLowerCase();
}

function stripTransientChallengeMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {};
  }
  const copy = { ...metadata };
  delete copy.challengeId;
  delete copy.challenge_id;
  delete copy.challengeNonce;
  delete copy.challengeExpiry;
  delete copy.web3Challenge;
  return copy;
}

function computeCanonicalDataHash({ userHash, docType = 'KTP', timestamp, metadata = {} }) {
  const normalizedUserHash = normalizeBytes32(userHash, 'userHash');
  const cleanDocType = String(docType || 'KTP');
  const cleanTimestamp = Number(timestamp);
  const cleanMetadata = stripTransientChallengeMetadata(metadata);

  const canonicalObj = {
    userHash: normalizedUserHash,
    docType: cleanDocType,
    timestamp: Number.isFinite(cleanTimestamp) ? cleanTimestamp : 0,
    metadata: canonicalizeValue(cleanMetadata)
  };
  return ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(canonicalObj)));
}

function buildEip712Domain({
  name = 'EzSignLogging',
  version = '1.0.0',
  chainId = 1337,
  verifyingContract
}) {
  if (!verifyingContract || !ethers.isAddress(verifyingContract)) {
    throw new Error('verifyingContract wajib berupa alamat EVM valid.');
  }
  return {
    name: String(name),
    version: String(version),
    chainId: Number(chainId),
    verifyingContract: ethers.getAddress(verifyingContract)
  };
}

function computeDomainSeparator(domain) {
  const d = buildEip712Domain(domain);
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ['bytes32', 'bytes32', 'bytes32', 'uint256', 'address'],
      [
        DOMAIN_TYPEHASH,
        ethers.keccak256(ethers.toUtf8Bytes(d.name)),
        ethers.keccak256(ethers.toUtf8Bytes(d.version)),
        BigInt(d.chainId),
        d.verifyingContract
      ]
    )
  );
}

function hashVerificationPayload({ userHash, dataHash, nonce, expiryTimestamp, guarantor }) {
  const uHash = normalizeBytes32(userHash, 'userHash');
  const dHash = normalizeBytes32(dataHash, 'dataHash');
  if (nonce === undefined || nonce === null || nonce === '') {
    throw new Web3SignatureValidationError('nonce wajib diisi.', 'VALIDATION_WEB3_SIG_INVALID', 400);
  }
  if (expiryTimestamp === undefined || expiryTimestamp === null || expiryTimestamp === '') {
    throw new Web3SignatureValidationError('expiryTimestamp wajib diisi.', 'VALIDATION_WEB3_SIG_INVALID', 400);
  }
  if (!guarantor || !ethers.isAddress(guarantor)) {
    throw new Web3SignatureValidationError('guarantor wajib berupa alamat EVM valid.', 'VALIDATION_WEB3_SIG_INVALID', 400);
  }

  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ['bytes32', 'bytes32', 'bytes32', 'uint256', 'uint256', 'address'],
      [
        VERIFICATION_TYPEHASH,
        uHash,
        dHash,
        BigInt(nonce),
        BigInt(expiryTimestamp),
        ethers.getAddress(guarantor)
      ]
    )
  );
}

function computeVerificationDigest({ domain, payload }) {
  const domainSep = computeDomainSeparator(domain);
  const structHash = hashVerificationPayload(payload);
  return ethers.keccak256(
    ethers.solidityPacked(['string', 'bytes32', 'bytes32'], ['\x19\x01', domainSep, structHash])
  );
}

/**
 * Validasi kriptografis KETAT untuk signature ECDSA 65-byte (r || s || v).
 * Menolak keras:
 * - Panjang != 65 byte atau karakter non-hex
 * - v != 27 && v != 28 (tidak boleh mutasi v=0/1 secara diam-diam)
 * - r == 0 atau r >= SECP256K1_ORDER
 * - s == 0 atau s > SECP256K1_HALF_ORDER (anti malleability EIP-2 / high-s)
 */
function parseAndValidateStrictEcdsaSignature(signature) {
  if (!signature || typeof signature !== 'string') {
    throw new Web3SignatureValidationError(
      'Signature Web3 wajib berupa string hex 65-byte.',
      'VALIDATION_WEB3_SIG_INVALID',
      400
    );
  }

  const trimmed = signature.trim();
  if (!/^0x[0-9a-fA-F]{130}$/.test(trimmed)) {
    throw new Web3SignatureValidationError(
      `Format signature Web3 tidak valid: wajib hex 65 byte (132 karakter diawali 0x), diterima panjang ${trimmed.length}.`,
      'VALIDATION_WEB3_SIG_INVALID',
      400
    );
  }

  const cleanHex = trimmed.slice(2);
  const rHex = '0x' + cleanHex.slice(0, 64);
  const sHex = '0x' + cleanHex.slice(64, 128);
  const v = parseInt(cleanHex.slice(128, 130), 16);

  if (v !== 27 && v !== 28) {
    throw new Web3SignatureValidationError(
      `Komponen recovery ID (v=${v}) tidak valid. Smart contract SignatureValidator.sol mewajibkan v=27 atau v=28.`,
      'VALIDATION_WEB3_SIG_INVALID',
      400
    );
  }

  const rBig = BigInt(rHex);
  const sBig = BigInt(sHex);

  if (rBig === 0n || rBig >= SECP256K1_ORDER) {
    throw new Web3SignatureValidationError(
      'Komponen r signature Web3 berada di luar kurva secp256k1 (r=0 atau r>=N).',
      'VALIDATION_WEB3_SIG_INVALID',
      400
    );
  }

  if (sBig === 0n || sBig > SECP256K1_HALF_ORDER) {
    throw new Web3SignatureValidationError(
      'Komponen s signature Web3 melanggar EIP-2 low-s enforcement (s=0 atau high-s malleability).',
      'VALIDATION_WEB3_SIG_INVALID',
      400
    );
  }

  return { rHex, sHex, v, signature: trimmed };
}

function recoverStrictDigestSigner(digest, signature) {
  const { signature: cleanSig } = parseAndValidateStrictEcdsaSignature(signature);
  let recovered;
  try {
    recovered = ethers.recoverAddress(digest, cleanSig);
  } catch (err) {
    throw new Web3SignatureValidationError(
      `Gagal memulihkan alamat signer dari signature Web3: ${err.message}`,
      'VALIDATION_WEB3_SIG_INVALID',
      400
    );
  }
  if (!recovered || recovered === ethers.ZeroAddress) {
    throw new Web3SignatureValidationError(
      'Alamat signer hasil ecrecover adalah zero address.',
      'VALIDATION_WEB3_SIG_INVALID',
      400
    );
  }
  return ethers.getAddress(recovered);
}

function verifyStrictEip712Signature({ domain, payload, signature, expectedWallet }) {
  const digest = computeVerificationDigest({ domain, payload });
  const recovered = recoverStrictDigestSigner(digest, signature);

  if (expectedWallet) {
    if (!ethers.isAddress(expectedWallet)) {
      throw new Web3SignatureValidationError(
        'Alamat wallet klaim tidak valid.',
        'VALIDATION_WEB3_WALLET_INVALID',
        400
      );
    }
    const expectedChecksum = ethers.getAddress(expectedWallet);
    if (recovered.toLowerCase() !== expectedChecksum.toLowerCase()) {
      throw new Web3SignatureValidationError(
        `Signer mismatch (anti-spoofing): signature dipulihkan ke ${recovered}, bukan wallet klaim ${expectedChecksum}.`,
        'VALIDATION_WEB3_SIGNER_MISMATCH',
        401
      );
    }
  }

  return { digest, recovered };
}

function verifyStrictEip191Signature({ message, signature, expectedWallet }) {
  parseAndValidateStrictEcdsaSignature(signature);
  let recovered;
  try {
    recovered = ethers.verifyMessage(message, signature.trim());
  } catch (err) {
    throw new Web3SignatureValidationError(
      `Gagal memverifikasi signature EIP-191: ${err.message}`,
      'VALIDATION_WEB3_SIG_INVALID',
      400
    );
  }
  if (!recovered || recovered === ethers.ZeroAddress) {
    throw new Web3SignatureValidationError(
      'Alamat signer EIP-191 adalah zero address.',
      'VALIDATION_WEB3_SIG_INVALID',
      400
    );
  }
  const recoveredChecksum = ethers.getAddress(recovered);
  if (expectedWallet) {
    if (!ethers.isAddress(expectedWallet)) {
      throw new Web3SignatureValidationError('Alamat wallet klaim tidak valid.', 'VALIDATION_WEB3_WALLET_INVALID', 400);
    }
    const expectedChecksum = ethers.getAddress(expectedWallet);
    if (recoveredChecksum.toLowerCase() !== expectedChecksum.toLowerCase()) {
      throw new Web3SignatureValidationError(
        `EIP-191 signer mismatch: dipulihkan ${recoveredChecksum}, bukan ${expectedChecksum}.`,
        'VALIDATION_WEB3_SIGNER_MISMATCH',
        401
      );
    }
  }
  return recoveredChecksum;
}

function extractClaimedWallet(payload = {}) {
  const meta = payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {};
  const candidates = [
    payload.walletAddress,
    payload.wallet,
    payload.claimedWallet,
    meta.actorWallet,
    meta.walletAddress,
    meta.wallet,
    meta.signer
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && ethers.isAddress(c.trim())) {
      return ethers.getAddress(c.trim());
    }
  }
  return null;
}

module.exports = {
  SECP256K1_HALF_ORDER,
  SECP256K1_ORDER,
  DOMAIN_TYPEHASH,
  VERIFICATION_TYPEHASH,
  EIP712_TYPES,
  Web3SignatureValidationError,
  canonicalizeValue,
  canonicalJsonStringify,
  normalizeBytes32,
  stripTransientChallengeMetadata,
  computeCanonicalDataHash,
  buildEip712Domain,
  computeDomainSeparator,
  hashVerificationPayload,
  computeVerificationDigest,
  parseAndValidateStrictEcdsaSignature,
  recoverStrictDigestSigner,
  verifyStrictEip712Signature,
  verifyStrictEip191Signature,
  extractClaimedWallet
};
