// src/services/vault.js (HashiCorp Vault KMS - vault-ethereum plugin)
// - M-03: Menyesuaikan antarmuka dari Transit Engine ke plugin `vault-ethereum`.
// - Endpoint: POST /v1/{mountPath}/accounts/{accountName}/sign-tx
// - Pemetaan walletAddress -> nama akun Vault dilakukan berdasarkan urutan
//   WALLET_POOL terhadap prefiks akun (`eth-wallet-N`).

const axios = require('axios');
const config = require('../config');

class VaultService {
  constructor() {
    this.vaultUrl = (config.vault.url || '').replace(/\/+$/, '');
    this.vaultToken = config.vault.token;
    this.mountPath = config.vault.mountPath || 'ethereum';
    this.accountPrefix = config.vault.accountPrefix || 'eth-wallet-';

    // Bangun peta alamat -> nama akun Vault.
    // Contoh: { '0x2af5...': 'eth-wallet-1', '0x8237...': 'eth-wallet-2', ... }
    // Urutan WALLET_POOL diasumsikan selaras dengan urutan akun Vault yang
    // dibangkitkan oleh setup-vault.sh ({1..10}).
    this.addressToName = {};
    const pool = (config.wallet && config.wallet.pool) || [];
    pool.forEach((addr, idx) => {
      if (addr) {
        this.addressToName[String(addr).toLowerCase()] = `${this.accountPrefix}${idx + 1}`;
      }
    });
  }

  /**
   * Mendapatkan nama akun Vault berdasarkan alamat dompet.
   *
   * @param {string} walletAddress - Alamat publik dompet (0x...)
   * @returns {string} Nama akun Vault (contoh: 'eth-wallet-3')
   */
  getAccountName(walletAddress) {
    if (!walletAddress || typeof walletAddress !== 'string') {
      throw new Error('Vault KMS: walletAddress tidak valid.');
    }

    const name = this.addressToName[walletAddress.toLowerCase()];
    if (!name) {
      throw new Error(
        `Wallet address ${walletAddress} not found in Vault account mapping. ` +
          `Known addresses: ${Object.keys(this.addressToName).join(', ')}`
      );
    }
    return name;
  }

  /**
   * Mengubah angka/string nonce, gas limit, dan gas price menjadi heksadesimal
   * berprefiks `0x` sesuai yang diharapkan plugin vault-ethereum.
   *
   * @private
   * @param {number|string} value
   * @returns {string}
   */
  _toHex(value) {
    if (value === undefined || value === null || value === '') return '0x0';
    if (typeof value === 'string' && value.startsWith('0x')) return value;

    const asNumber = Number(value);
    if (!Number.isFinite(asNumber) || asNumber < 0) {
      throw new Error(`Vault KMS: nilai numerik tidak valid (${value}).`);
    }
    return `0x${Math.floor(asNumber).toString(16)}`;
  }

  /**
   * Langkah 5: Delegasi Penandatanganan KMS
   * Mengirim objek transaksi mentah ke HashiCorp Vault (plugin vault-ethereum)
   * untuk ditandatangani.
   *
   * @param {string} walletAddress - Alamat dompet (SELECTED_WALLET)
   * @param {Object} rawTxObject   - Objek transaksi mentah (Unsigned)
   * @returns {Promise<string>} SIGNED_RAW_TX format heksadesimal RLP
   */
  async signTransaction(walletAddress, rawTxObject) {
    if (!this.vaultToken) {
      throw new Error('Vault token is not configured in environment variables.');
    }

    if (!this.vaultUrl) {
      throw new Error('Vault address is not configured in environment variables.');
    }

    if (!rawTxObject || typeof rawTxObject !== 'object') {
      throw new Error('Vault KMS: rawTxObject tidak valid.');
    }

    const accountName = this.getAccountName(walletAddress);

    // Endpoint sesuai plugin vault-ethereum:
    // POST /v1/{mountPath}/accounts/{accountName}/sign-tx
    const endpoint = `${this.vaultUrl}/v1/${this.mountPath}/accounts/${accountName}/sign-tx`;

    // Payload sesuai skema plugin vault-ethereum (field snake_case).
    // `encoding: 'hex'` WAJIB agar calldata ditandatangani sebagai byte mentah,
    // bukan string UTF-8 (default plugin adalah 'utf8'). Dengan encoding=hex,
    // plugin mengharapkan `data` TANPA prefiks `0x`.
    const dataForSigning = (rawTxObject.data || '0x')
      .toString()
      .replace(/^0x/i, '');

    const payload = {
      to: rawTxObject.to,
      data: dataForSigning,
      encoding: 'hex',
      nonce: this._toHex(rawTxObject.nonce),
      gas_limit: this._toHex(rawTxObject.gasLimit),
      gas_price: this._toHex(rawTxObject.gasPrice)
    };

    // Sertakan `amount` bila transaksi memuat value (mis. empty tx Gap Resolver).
    const rawValue = rawTxObject.value !== undefined ? rawTxObject.value : '0x0';
    const normalizedValue = this._toHex(rawValue);
    if (normalizedValue !== '0x0') {
      payload.amount = normalizedValue;
    }

    try {
      const response = await axios.post(endpoint, payload, {
        headers: {
          'X-Vault-Token': this.vaultToken,
          'Content-Type': 'application/json'
        },
        timeout: Number(process.env.VAULT_HTTP_TIMEOUT_MS || 15000)
      });

      // Response: Vault mengembalikan SIGNED_RAW_TX dalam format heksadesimal RLP.
      // Toleransi terhadap variasi nama field antar versi plugin.
      const data = response.data?.data || {};
      const signedRawTx =
        data.signed_transaction ||
        data.signed_tx ||
        data.signedTransaction;

      if (!signedRawTx || typeof signedRawTx !== 'string') {
        throw new Error('Invalid response from Vault KMS, missing signed_transaction data.');
      }

      return signedRawTx;
    } catch (error) {
      const detail =
        error.response?.data?.errors?.join?.(', ') ||
        error.response?.data?.errors ||
        error.message;

      console.error(
        `[Vault KMS] Error signing transaction for wallet ${walletAddress} (${accountName}): ${detail}`
      );

      throw new Error(detail);
    }
  }
}

module.exports = new VaultService();
module.exports.VaultService = VaultService;
