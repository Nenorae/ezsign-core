// src/core/abiEncoder.js (ABI Encoder)
// - Mengemas parameter audit (userHash, docType, timestamp) menjadi calldata
//   heksadesimal yang siap dimasukkan ke field `data` transaksi Smart Contract.
// - Menggunakan `ethers.Interface` untuk encoding ABI yang sah.
//
// Sesuai M-01/M-02: TX-Worker bertanggung jawab penuh merakit calldata ABI dari
// data audit mentah yang diterbitkan Middleware. Middleware TIDAK lagi mengirim
// `encodedData`.

const { ethers } = require('ethers');
const config = require('../config');

class AbiEncoder {
  constructor() {
    this.functionSignature = config.abi.LOG_SAVED_FUNCTION;

    // Bangun Interface dari definisi fungsi tunggal. Validasi dilakukan di sini
    // agar kesalahan konfigurasi ABI terdeteksi lebih awal (fail-fast), bukan
    // saat pesan pertama diproses.
    if (!this.functionSignature || typeof this.functionSignature !== 'string') {
      throw new Error(
        'ABI Encoder: ABI_LOG_SAVED_FUNCTION tidak terdefinisi atau tidak valid.'
      );
    }

    try {
      this.iface = new ethers.Interface([`function ${this.functionSignature}`]);
    } catch (error) {
      throw new Error(
        `ABI Encoder: gagal membuat Interface dari "${this.functionSignature}": ${error.message}`
      );
    }

    // Simpan metadata fungsi untuk validasi jumlah/tipe argumen.
    this.functionFragment =
      this.iface.fragments.find((f) => f.type === 'function') || null;

    if (!this.functionFragment) {
      throw new Error(
        `ABI Encoder: tidak ada fragment fungsi yang dapat diurai dari "${this.functionSignature}".`
      );
    }

    this.functionName = this.functionFragment.name;
    this.inputTypes = this.functionFragment.inputs.map((i) => i.type);
  }

  /**
   * Mengemas parameter audit menjadi calldata heksadesimal.
   *
   * @param {string} userHash  - Hash identitas pengguna (0x + 64 hex HMAC-SHA256)
   * @param {string} docType   - Tipe dokumen (contoh: "KTP")
   * @param {number} timestamp - Waktu audit (epoch detik)
   * @returns {string} Calldata heksadesimal siap dimasukkan ke field `data` transaksi
   */
  encodeLogSaved(userHash, docType, timestamp) {
    if (!userHash || typeof userHash !== 'string') {
      throw new Error('ABI Encoder: userHash wajib diisi dan berupa string.');
    }

    const safeDocType =
      docType && typeof docType === 'string' && docType.trim() !== ''
        ? docType
        : 'KTP';

    const safeTimestamp = this._normalizeTimestamp(timestamp);

    const args = this._coerceArgs(userHash, safeDocType, safeTimestamp);

    return this.iface.encodeFunctionData(this.functionName, args);
  }

  /**
   * Menormalkan timestamp menjadi bilangan bulat epoch detik.
   * Menerima number, string numerik, atau BigInt.
   *
   * @private
   * @param {number|string|bigint} timestamp
   * @returns {number} epoch detik yang sah
   */
  _normalizeTimestamp(timestamp) {
    if (timestamp === undefined || timestamp === null || timestamp === '') {
      return Math.floor(Date.now() / 1000);
    }

    const asNumber = Number(timestamp);

    if (!Number.isFinite(asNumber) || asNumber < 0) {
      throw new Error(
        `ABI Encoder: timestamp tidak valid (${timestamp}). Harus berupa epoch detik.`
      );
    }

    return Math.floor(asNumber);
  }

  /**
   * Menyesuaikan argumen agar cocok dengan tipe input fungsi ABI yang aktif.
   * Mendukung tipe umum: string, uint256/uint*, bytes32, bytes, address, bool.
   *
   * @private
   * @param {string} userHash
   * @param {string} docType
   * @param {number} timestamp
   * @returns {Array} argumen siap-encode
   */
  _coerceArgs(userHash, docType, timestamp) {
    const [t0, t1, t2] = this.inputTypes;

    return [
      this._coerceValue(userHash, t0, 'userHash'),
      this._coerceValue(docType, t1, 'docType'),
      this._coerceValue(timestamp, t2, 'timestamp')
    ];
  }

  /**
   * Koversi nilai tunggal ke tipe ABI target.
   *
   * @private
   * @param {*} value
   * @param {string} type
   * @param {string} label
   * @returns {*}
   */
  _coerceValue(value, type, label) {
    if (!type) {
      // ABI memiliki lebih sedikit parameter; kirim apa adanya.
      return value;
    }

    if (type === 'string') {
      return String(value);
    }

    if (type === 'address') {
      return ethers.getAddress(String(value).toLowerCase());
    }

    if (type === 'bool') {
      return value === true || value === 'true' || value === 1 || value === '1';
    }

    if (/^uint\d*$/.test(type)) {
      const asNumber = Number(value);
      if (!Number.isFinite(asNumber) || asNumber < 0) {
        throw new Error(
          `ABI Encoder: nilai ${label} (${value}) tidak valid untuk tipe ${type}.`
        );
      }
      return Math.floor(asNumber);
    }

    if (/^int\d*$/.test(type)) {
      const asNumber = Number(value);
      if (!Number.isFinite(asNumber)) {
        throw new Error(
          `ABI Encoder: nilai ${label} (${value}) tidak valid untuk tipe ${type}.`
        );
      }
      return Math.floor(asNumber);
    }

    if (type === 'bytes32') {
      // Pad/truncate nilai menjadi 32 byte; mendukung input hex maupun utf8.
      const raw = String(value);
      if (ethers.isHexString(raw)) {
        return ethers.zeroPadBytes(raw, 32);
      }
      return ethers.encodeBytes32String(raw.slice(0, 31));
    }

    if (type === 'bytes') {
      const raw = String(value);
      return ethers.isHexString(raw) ? raw : ethers.hexlify(ethers.toUtf8Bytes(raw));
    }

    // Tipe lain: serahkan ke ethers untuk koveri default.
    return value;
  }
}

module.exports = new AbiEncoder();
module.exports.AbiEncoder = AbiEncoder;
