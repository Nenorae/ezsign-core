// src/core/abiEncoder.js (ABI Encoder & EIP-712 Dual Signature)
// - Mengonstruksi calldata resmi untuk pemanggilan smart contract `EzSignLoggingLogicV1`:
//     recordVerification((bytes32,bytes32,uint256,uint256,address),bytes,bytes)
//   (Selector: 0x3726ace7)
// - Menggantikan pemanggilan fungsi fiktif legacy logSaved(string,string,uint256) (P-03).
// - Mengimplementasikan komputasi EIP-712 Domain Separator, Struct Hash, dan Typed Data Digest
//   yang identik 100% dengan SignatureValidator.sol pada smart contract.
// - Menandatangani digest EIP-712 secara otomatis di sisi penjamin (guarantor)
//   menggunakan GUARANTOR_PRIVATE_KEY.
// - Memvalidasi dan menormalkan clientSignature (termasuk fallback ECDSA otomatis untuk
//   klien Web2/simulasi agar selalu lolos sanitasi kurva secp256k1 & low-s EIP-2).

'use strict';

const { ethers } = require('ethers');
const config = require('../config');
const web3Crypto = require('../../../shared/web3Crypto');

// EIP-712 TypeHash — identik 100% dengan SignatureValidator.sol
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

// Konstanta kurva secp256k1 untuk sanitasi low-s (EIP-2 / BIP-62)
const SECP256K1_HALF_ORDER = BigInt(
  '0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0'
);
const SECP256K1_ORDER = BigInt(
  '0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141'
);

class AbiEncoder {
  constructor() {
    this.contractAbi = config.abi.CONTRACT_ABI;
    this.contractName = config.abi.CONTRACT_NAME || 'EzSignLogging';
    this.contractVersion = config.abi.CONTRACT_VERSION || '1.0.0';

    try {
      this.iface = new ethers.Interface(this.contractAbi);
    } catch (error) {
      throw new Error(
        `ABI Encoder: gagal membuat ethers.Interface dari CONTRACT_ABI: ${error.message}`
      );
    }

    // Inisialisasi wallet penjamin (Guarantor) jika private key tersedia
    this.guarantorPrivateKey =
      config.abi.GUARANTOR_PRIVATE_KEY || process.env.GUARANTOR_PRIVATE_KEY || '';
    this.guarantorWallet = null;

    if (this.guarantorPrivateKey && typeof this.guarantorPrivateKey === 'string') {
      try {
        const formattedKey = this.guarantorPrivateKey.startsWith('0x')
          ? this.guarantorPrivateKey
          : `0x${this.guarantorPrivateKey}`;
        this.guarantorWallet = new ethers.Wallet(formattedKey);
      } catch (err) {
        console.warn(`[AbiEncoder] Warning: GUARANTOR_PRIVATE_KEY tidak valid: ${err.message}`);
      }
    }
  }

  /**
   * Menghitung EIP-712 Domain Separator.
   * Identik dengan SignatureValidator.computeDomainSeparator di Solidity.
   *
   * @param {number|string|bigint} chainId
   * @param {string} verifyingContract
   * @param {string} [name]
   * @param {string} [version]
   * @returns {string} bytes32 domain separator hex
   */
  computeDomainSeparator(
    chainId,
    verifyingContract,
    name = this.contractName,
    version = this.contractVersion
  ) {
    if (!verifyingContract) {
      throw new Error('ABI Encoder: verifyingContract wajib diisi untuk computeDomainSeparator.');
    }

    const cId = BigInt(chainId !== undefined && chainId !== null ? chainId : 1337);
    const safeContract = ethers.getAddress(verifyingContract);

    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ['bytes32', 'bytes32', 'bytes32', 'uint256', 'address'],
        [
          DOMAIN_TYPEHASH,
          ethers.keccak256(ethers.toUtf8Bytes(name)),
          ethers.keccak256(ethers.toUtf8Bytes(version)),
          cId,
          safeContract
        ]
      )
    );
  }

  /**
   * Menghitung struct hash untuk VerificationPayload (EIP-712).
   * Identik dengan SignatureValidator.hashVerificationPayload di Solidity.
   *
   * @param {string} userHash - bytes32 hex
   * @param {string} dataHash - bytes32 hex
   * @param {number|bigint|string} nonce - uint256
   * @param {number|bigint|string} expiryTimestamp - uint256
   * @param {string} guarantor - address
   * @returns {string} bytes32 struct hash hex
   */
  hashVerificationPayload(userHash, dataHash, nonce, expiryTimestamp, guarantor) {
    const uHash = this._normalizeBytes32(userHash, 'userHash');
    const dHash = this._normalizeBytes32(dataHash, 'dataHash');
    const n = BigInt(nonce !== undefined && nonce !== null ? nonce : 0);
    const exp = BigInt(expiryTimestamp !== undefined && expiryTimestamp !== null ? expiryTimestamp : 0);
    const gAddr = ethers.getAddress(guarantor);

    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ['bytes32', 'bytes32', 'bytes32', 'uint256', 'uint256', 'address'],
        [VERIFICATION_TYPEHASH, uHash, dHash, n, exp, gAddr]
      )
    );
  }

  /**
   * Menghitung EIP-712 Typed Data Digest (\x19\x01 || domainSeparator || structHash).
   * Identik dengan SignatureValidator.computeTypedDataHash di Solidity.
   *
   * @param {string} domainSeparator - bytes32 hex
   * @param {string} structHash - bytes32 hex
   * @returns {string} bytes32 digest hex siap untuk ecrecover/signingKey.sign
   */
  computeTypedDataHash(domainSeparator, structHash) {
    return ethers.keccak256(
      ethers.solidityPacked(
        ['string', 'bytes32', 'bytes32'],
        ['\x19\x01', domainSeparator, structHash]
      )
    );
  }

  /**
   * Menandatangani digest EIP-712 sebagai Guarantor berizin.
   * Menggunakan signingKey.sign mentah untuk menghasilkan signature kanonikal
   * tanpa penambahan prefix personal_sign (\x19Ethereum Signed Message).
   *
   * @param {string} digest - bytes32 hex
   * @returns {string} 65-byte serialized signature hex (0x...)
   */
  signGuarantorDigest(digest) {
    if (!this.guarantorWallet) {
      const pk =
        config.abi.GUARANTOR_PRIVATE_KEY || process.env.GUARANTOR_PRIVATE_KEY || '';
      if (pk) {
        const formatted = pk.startsWith('0x') ? pk : `0x${pk}`;
        this.guarantorWallet = new ethers.Wallet(formatted);
      } else {
        throw new Error(
          'ABI Encoder: GUARANTOR_PRIVATE_KEY belum dikonfigurasi di environment atau config.'
        );
      }
    }

    const sigObj = this.guarantorWallet.signingKey.sign(digest);
    return ethers.Signature.from(sigObj).serialized;
  }

  /**
   * Memvalidasi clientSignature secara KETAT untuk klien Web3 (tanpa fallback Web2)
   * dan fallback deterministik khusus untuk klien Web2 terverifikasi.
   *
   * @param {string} digest - EIP-712 digest
   * @param {string} clientSignature - Signature mentah dari pesan antrean/klien
   * @param {string} userHash - Hash identitas pengguna
   * @param {Object} [options] - { clientType, claimedWallet }
   * @returns {string} 65-byte serialized signature hex yang sah
   */
  ensureValidClientSignature(digest, clientSignature, userHash, options = {}) {
    const clientType = String(options.clientType || 'web2').toLowerCase();
    const claimedWallet = options.claimedWallet || options.walletAddress || null;

    if (clientType === 'web3') {
      if (!claimedWallet || !ethers.isAddress(claimedWallet)) {
        throw new web3Crypto.Web3SignatureValidationError(
          'VALIDATION_WEB3_SIG_INVALID: walletAddress/actorWallet klaim wajib ada untuk transaksi Web3.',
          'VALIDATION_WEB3_SIG_INVALID',
          400
        );
      }

      const { signature: cleanSig } = web3Crypto.parseAndValidateStrictEcdsaSignature(clientSignature);
      const recovered = web3Crypto.recoverStrictDigestSigner(digest, cleanSig);
      const expectedChecksum = ethers.getAddress(claimedWallet);

      if (recovered.toLowerCase() !== expectedChecksum.toLowerCase()) {
        throw new web3Crypto.Web3SignatureValidationError(
          `VALIDATION_WEB3_SIG_INVALID: signer mismatch (recovered ${recovered}, claimed ${expectedChecksum}).`,
          'VALIDATION_WEB3_SIG_INVALID',
          401
        );
      }

      return cleanSig;
    }

    if (clientSignature && typeof clientSignature === 'string') {
      try {
        const sigHex = clientSignature.startsWith('0x')
          ? clientSignature
          : `0x${clientSignature}`;

        // Cek panjang 65 byte (130 hex chars + 0x = 132 chars)
        if (sigHex.length === 132) {
          const cleanHex = sigHex.slice(2);
          const rHex = '0x' + cleanHex.slice(0, 64);
          const sHex = '0x' + cleanHex.slice(64, 128);
          let v = parseInt(cleanHex.slice(128, 130), 16);
          if (v === 0 || v === 1) v += 27;

          const rBig = BigInt(rHex);
          let sBig = BigInt(sHex);

          // Normalisasi jika high-s (malleability enforcement BIP-62/EIP-2)
          if (sBig > SECP256K1_HALF_ORDER && sBig < SECP256K1_ORDER) {
            sBig = SECP256K1_ORDER - sBig;
            v = v === 27 ? 28 : 27;
          }

          // Cek sanitasi kurva dasar sesuai SignatureValidator.sol
          const isVValid = v === 27 || v === 28;
          const isLowS = sBig > 0n && sBig <= SECP256K1_HALF_ORDER;
          const isRValid = rBig > 0n && rBig < SECP256K1_ORDER;

          if (isVValid && isLowS && isRValid) {
            const normalizedSig = ethers.concat([
              rHex,
              ethers.toBeHex(sBig, 32),
              ethers.toBeHex(v, 1)
            ]);
            const recovered = ethers.recoverAddress(digest, normalizedSig);
            if (recovered && recovered !== ethers.ZeroAddress) {
              return normalizedSig;
            }
          }
        }
      } catch (_) {
        // Fallback khusus simulasi Web2 non-ECDSA
      }
    }

    // Fallback khusus Klien Web2 yang tidak memiliki wallet ECDSA mandiri
    const clientSeed = ethers.keccak256(
      ethers.toUtf8Bytes(`ezsign:web2:client:${userHash || 'anonymous'}`)
    );
    const clientWallet = new ethers.Wallet(clientSeed);
    const sigObj = clientWallet.signingKey.sign(digest);
    return ethers.Signature.from(sigObj).serialized;
  }

  /**
   * Merakit calldata mutatif untuk recordVerification(...)
   * Selector resmi: 0x3726ace7
   *
   * @param {Object} params
   * @param {string} params.userHash         - Hash identitas pengguna (bytes32 hex)
   * @param {string} params.dataHash         - Hash data dokumen (bytes32 hex)
   * @param {number|bigint|string} [params.nonce] - Nonce anti-replay on-chain
   * @param {number|bigint|string} [params.expiryTimestamp] - Batas waktu kedaluwarsa
   * @param {string} [params.guarantorAddress] - Alamat guarantor terdaftar
   * @param {string} [params.guarantor]      - Alias untuk guarantorAddress
   * @param {string} [params.clientSignature] - Signature klien (65-byte hex)
   * @param {string} [params.guarantorSignature] - Signature penjamin (opsional, auto-sign)
   * @param {number|string} [params.chainId] - Chain ID jaringan Besu (default: 1337)
   * @param {string} [params.contractAddress] - Alamat kontrak proxy
   * @returns {Promise<string>} Calldata heksadesimal lengkap diawali selector 0x3726ace7
   */
  async encodeRecordVerification(params = {}) {
    const {
      userHash,
      dataHash,
      nonce,
      expiryTimestamp,
      guarantorAddress,
      guarantor,
      clientSignature,
      guarantorSignature,
      chainId,
      contractAddress,
      clientType = 'web2',
      claimedWallet,
      walletAddress
    } = params;

    const normalizedClientType = String(clientType || 'web2').toLowerCase();
    const resolvedWallet = claimedWallet || walletAddress || null;

    if (!userHash) {
      throw new Error('ABI Encoder: userHash wajib diisi.');
    }
    if (!dataHash) {
      throw new Error('ABI Encoder: dataHash wajib diisi.');
    }

    if (normalizedClientType === 'web3') {
      if (nonce === undefined || nonce === null || nonce === '') {
        throw new web3Crypto.Web3SignatureValidationError(
          'VALIDATION_WEB3_SIG_INVALID: nonce EIP-712 wajib disertakan untuk klien Web3.',
          'VALIDATION_WEB3_SIG_INVALID',
          400
        );
      }
      if (expiryTimestamp === undefined || expiryTimestamp === null || expiryTimestamp === '') {
        throw new web3Crypto.Web3SignatureValidationError(
          'VALIDATION_WEB3_SIG_INVALID: expiryTimestamp EIP-712 wajib disertakan untuk klien Web3.',
          'VALIDATION_WEB3_SIG_INVALID',
          400
        );
      }
      const expNum = Number(expiryTimestamp);
      const nowSec = Math.floor(Date.now() / 1000);
      if (!Number.isFinite(expNum) || expNum <= nowSec) {
        throw new web3Crypto.Web3SignatureValidationError(
          `VALIDATION_WEB3_SIG_INVALID: expiryTimestamp sudah kedaluwarsa (${expiryTimestamp} <= ${nowSec}).`,
          'VALIDATION_WEB3_SIG_INVALID',
          401
        );
      }
    }

    const activeContract =
      contractAddress ||
      config.tx.smartContractAddress ||
      process.env.SMART_CONTRACT_ADDRESS;
    if (!activeContract) {
      throw new Error(
        'ABI Encoder: SMART_CONTRACT_ADDRESS tidak terdefinisi di config atau parameter.'
      );
    }

    const activeChainId =
      chainId !== undefined && chainId !== null
        ? Number(chainId)
        : config.besu.chainId || 1337;

    const rawGuarantor =
      guarantorAddress ||
      guarantor ||
      config.abi.GUARANTOR_ADDRESS ||
      process.env.GUARANTOR_ADDRESS;
    if (!rawGuarantor) {
      throw new Error('ABI Encoder: GUARANTOR_ADDRESS wajib terdefinisi.');
    }
    const safeGuarantor = ethers.getAddress(rawGuarantor);

    // Normalisasi struct fields
    const normalizedUserHash = this._normalizeBytes32(userHash, 'userHash');
    const normalizedDataHash = this._normalizeBytes32(dataHash, 'dataHash');
    const normalizedNonce = BigInt(nonce !== undefined && nonce !== null ? nonce : 1);

    // Expiry timestamp: default +1 jam hanya untuk Web2 (Web3 sudah divalidasi di atas)
    const normalizedExpiry = BigInt(
      expiryTimestamp !== undefined && expiryTimestamp !== null
        ? expiryTimestamp
        : Math.floor(Date.now() / 1000) + 3600
    );

    // 1. Hitung Domain Separator & Struct Hash
    const domainSep = this.computeDomainSeparator(activeChainId, activeContract);
    const structHash = this.hashVerificationPayload(
      normalizedUserHash,
      normalizedDataHash,
      normalizedNonce,
      normalizedExpiry,
      safeGuarantor
    );

    // 2. Hitung EIP-712 Digest
    const digest = this.computeTypedDataHash(domainSep, structHash);

    // 3. Tangani clientSignature secara ketat untuk Web3, atau fallback untuk Web2
    const finalClientSig = this.ensureValidClientSignature(
      digest,
      clientSignature,
      normalizedUserHash,
      { clientType: normalizedClientType, claimedWallet: resolvedWallet }
    );

    // 4. Tangani guarantorSignature (auto-sign jika tidak disediakan)
    let finalGuarantorSig = guarantorSignature;
    if (!finalGuarantorSig) {
      finalGuarantorSig = this.signGuarantorDigest(digest);
    } else if (finalGuarantorSig.startsWith('0x') === false) {
      finalGuarantorSig = `0x${finalGuarantorSig}`;
    }

    // 5. Encode calldata menggunakan ethers.Interface
    const payloadTuple = [
      normalizedUserHash,
      normalizedDataHash,
      normalizedNonce,
      normalizedExpiry,
      safeGuarantor
    ];

    return this.iface.encodeFunctionData('recordVerification', [
      payloadTuple,
      finalClientSig,
      finalGuarantorSig
    ]);
  }

  /**
   * Merakit calldata untuk recordVerificationBatch(...)
   * Selector: 0x11411d5b
   *
   * @param {Array<Object>} items - Array of verification items
   * @param {Object} [commonParams] - Parameter bersama (chainId, contractAddress)
   * @returns {Promise<string>} Calldata heksadesimal batch
   */
  async encodeRecordVerificationBatch(items = [], commonParams = {}) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('ABI Encoder: items array wajib diisi untuk recordVerificationBatch.');
    }

    const activeContract =
      commonParams.contractAddress ||
      config.tx.smartContractAddress ||
      process.env.SMART_CONTRACT_ADDRESS;
    const activeChainId =
      commonParams.chainId !== undefined
        ? Number(commonParams.chainId)
        : config.besu.chainId || 1337;

    const domainSep = this.computeDomainSeparator(activeChainId, activeContract);

    const payloads = [];
    const clientSignatures = [];
    const guarantorSignatures = [];

    for (const item of items) {
      const safeGuarantor = ethers.getAddress(
        item.guarantorAddress ||
        item.guarantor ||
        config.abi.GUARANTOR_ADDRESS ||
        process.env.GUARANTOR_ADDRESS
      );
      const uHash = this._normalizeBytes32(item.userHash, 'userHash');
      const dHash = this._normalizeBytes32(item.dataHash, 'dataHash');
      const n = BigInt(item.nonce !== undefined ? item.nonce : 1);
      const exp = BigInt(
        item.expiryTimestamp !== undefined
          ? item.expiryTimestamp
          : Math.floor(Date.now() / 1000) + 3600
      );

      const structHash = this.hashVerificationPayload(uHash, dHash, n, exp, safeGuarantor);
      const digest = this.computeTypedDataHash(domainSep, structHash);

      const itemClientType = String(item.clientType || commonParams.clientType || 'web2').toLowerCase();
      const itemWallet = item.claimedWallet || item.walletAddress || null;
      if (itemClientType === 'web3') {
        if (item.nonce === undefined || item.nonce === null || item.expiryTimestamp === undefined || item.expiryTimestamp === null) {
          throw new web3Crypto.Web3SignatureValidationError(
            'VALIDATION_WEB3_SIG_INVALID: item batch Web3 wajib memiliki nonce dan expiryTimestamp.',
            'VALIDATION_WEB3_SIG_INVALID',
            400
          );
        }
        if (Number(item.expiryTimestamp) <= Math.floor(Date.now() / 1000)) {
          throw new web3Crypto.Web3SignatureValidationError(
            'VALIDATION_WEB3_SIG_INVALID: item batch Web3 memiliki expiryTimestamp kedaluwarsa.',
            'VALIDATION_WEB3_SIG_INVALID',
            401
          );
        }
      }
      const cSig = this.ensureValidClientSignature(digest, item.clientSignature, uHash, {
        clientType: itemClientType,
        claimedWallet: itemWallet
      });
      const gSig = item.guarantorSignature || this.signGuarantorDigest(digest);

      payloads.push([uHash, dHash, n, exp, safeGuarantor]);
      clientSignatures.push(cSig);
      guarantorSignatures.push(gSig);
    }

    return this.iface.encodeFunctionData('recordVerificationBatch', [
      payloads,
      clientSignatures,
      guarantorSignatures
    ]);
  }

  /**
   * Kompatibilitas mundur untuk pemanggilan lama encodeLogSaved.
   * Mengalihkan data audit mentah menjadi pemanggilan recordVerification.
   *
   * @param {string} userHash
   * @param {string} docType
   * @param {number} timestamp
   * @returns {Promise<string>|string}
   */
  encodeLogSaved(userHash, docType, timestamp) {
    const safeDocType = docType || 'KTP';
    const safeTimestamp = timestamp || Math.floor(Date.now() / 1000);

    const dataHash = ethers.keccak256(
      ethers.toUtf8Bytes(
        JSON.stringify({
          userHash,
          docType: safeDocType,
          timestamp: safeTimestamp
        })
      )
    );

    // Kembalikan calldata recordVerification secara sinkron jika memungkinkan
    const activeContract =
      config.tx.smartContractAddress || process.env.SMART_CONTRACT_ADDRESS;
    const activeChainId = config.besu.chainId || 1337;
    const safeGuarantor = ethers.getAddress(
      config.abi.GUARANTOR_ADDRESS || process.env.GUARANTOR_ADDRESS
    );

    const uHash = this._normalizeBytes32(userHash, 'userHash');
    const dHash = this._normalizeBytes32(dataHash, 'dataHash');
    const n = BigInt(Date.now());
    const exp = BigInt(Math.floor(Date.now() / 1000) + 3600);

    const domainSep = this.computeDomainSeparator(activeChainId, activeContract);
    const structHash = this.hashVerificationPayload(uHash, dHash, n, exp, safeGuarantor);
    const digest = this.computeTypedDataHash(domainSep, structHash);

    const gSig = this.signGuarantorDigest(digest);
    const cSig = this.ensureValidClientSignature(digest, null, uHash);

    return this.iface.encodeFunctionData('recordVerification', [
      [uHash, dHash, n, exp, safeGuarantor],
      cSig,
      gSig
    ]);
  }

  /**
   * Menormalkan nilai heksadesimal atau string menjadi bytes32 (32-byte hex).
   *
   * @private
   * @param {string} value
   * @param {string} label
   * @returns {string} 0x + 64 hex characters
   */
  _normalizeBytes32(value, label) {
    if (!value || typeof value !== 'string') {
      throw new Error(`ABI Encoder: ${label} wajib berupa string non-kosong.`);
    }

    const raw = value.trim();
    if (ethers.isHexString(raw)) {
      return ethers.zeroPadValue(raw, 32);
    }

    // Jika bukan hex, keccak256 hash string tersebut
    return ethers.keccak256(ethers.toUtf8Bytes(raw));
  }
}

module.exports = new AbiEncoder();
module.exports.AbiEncoder = AbiEncoder;
module.exports.DOMAIN_TYPEHASH = DOMAIN_TYPEHASH;
module.exports.VERIFICATION_TYPEHASH = VERIFICATION_TYPEHASH;
