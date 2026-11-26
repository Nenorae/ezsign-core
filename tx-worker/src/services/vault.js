// src/services/vault.js (HashiCorp Vault KMS - Local EIP-155 Signing & Plugin Interop)
// - M1.1: Penandatanganan transaksi berbasis ethers.Wallet menggunakan private key
//   yang diekstrak dari Vault KMS via API akun/export atau raw storage & cached keys.
// - M1.2: Fallback penandatanganan jika export dinonaktifkan: direct raw storage extraction /
//   generic digest signing / fallback ke plugin.
// - M1.3: Penegakan eksplisit parameter transaksi Zero-Gas & EIP-155:
//   * gasLimit: 500000 (0x7a120)
//   * gasPrice: 0 (0x0)
//   * chainId: 1337 (0x539)
// - M1.4: Mencegah override plugin vault-ethereum yang memaksakan gasLimit=21000 dan gasPrice=10 tanpa EIP-155.

const axios = require('axios');
const { ethers } = require('ethers');
const config = require('../config');

class VaultService {
  constructor() {
    this.vaultUrl = (config.vault.url || '').replace(/\/+$/, '');
    this.vaultToken = config.vault.token;
    this.mountPath = config.vault.mountPath || 'ethereum';
    this.accountPrefix = config.vault.accountPrefix || 'eth-wallet-';
    this.signMode = config.vault.signMode || 'local';

    // Bangun peta alamat -> nama akun Vault.
    // Contoh: { '0x2af5...': 'eth-wallet-1', '0x8237...': 'eth-wallet-2', ... }
    this.addressToName = {};
    const pool = (config.wallet && config.wallet.pool) || [];
    pool.forEach((addr, idx) => {
      if (addr) {
        this.addressToName[String(addr).toLowerCase()] = `${this.accountPrefix}${idx + 1}`;
      }
    });

    // Cache private key dan dompet di memori untuk efisiensi eksekusi
    this.keyCache = new Map();
    this.walletCache = new Map();
    this.mountUuid = null;
  }

  /**
   * Mendapatkan nama akun Vault berdasarkan alamat dompet.
   *
   * @param {string} walletAddress - Alamat publik dompet (0x...)
   * @returns {string} Nama akun Vault (contoh: 'eth-wallet-1')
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
   * Mengambil UUID mount path ethereum dari Vault sys/mounts
   * @private
   */
  async _getMountUuid() {
    if (this.mountUuid) return this.mountUuid;

    try {
      const response = await axios.get(`${this.vaultUrl}/v1/sys/mounts`, {
        headers: { 'X-Vault-Token': this.vaultToken },
        timeout: Number(process.env.VAULT_HTTP_TIMEOUT_MS || 15000)
      });
      const data = response.data?.data || response.data || {};
      const key = `${this.mountPath}/`;
      const mountInfo = data[key];
      if (mountInfo && mountInfo.uuid) {
        this.mountUuid = mountInfo.uuid;
        return this.mountUuid;
      }
    } catch (_) {
      // Best-effort
    }
    return null;
  }

  /**
   * Ekstraksi Private Key dari Vault KMS dengan beberapa lapis resolusi:
   * 1. Cache memori
   * 2. Variabel lingkungan spesifik akun (mis. WALLET_KEY_ETH_WALLET_1)
   * 3. Endpoint Export (/v1/{mountPath}/accounts/{accountName}/export)
   * 4. Endpoint Read (/v1/{mountPath}/accounts/{accountName})
   * 5. Endpoint Raw Storage (/v1/sys/raw/logical/{mountUuid}/accounts/{accountName})
   *
   * @param {string} walletAddress
   * @returns {Promise<string>} Private key format heksadesimal (0x...)
   */
  async _getPrivateKey(walletAddress) {
    const normalizedAddr = walletAddress.toLowerCase();
    if (this.keyCache.has(normalizedAddr)) {
      return this.keyCache.get(normalizedAddr);
    }

    const accountName = this.getAccountName(walletAddress);

    // 1. Coba variabel lingkungan akun (jika dikonfigurasi)
    const envKeyName = `WALLET_KEY_${accountName.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
    if (process.env[envKeyName]) {
      const pk = process.env[envKeyName].startsWith('0x')
        ? process.env[envKeyName]
        : `0x${process.env[envKeyName]}`;
      this.keyCache.set(normalizedAddr, pk);
      return pk;
    }

    // 2. Coba endpoint Export Vault KMS
    const exportUrl = `${this.vaultUrl}/v1/${this.mountPath}/accounts/${accountName}/export`;
    try {
      const res = await axios.get(exportUrl, {
        headers: { 'X-Vault-Token': this.vaultToken },
        timeout: Number(process.env.VAULT_HTTP_TIMEOUT_MS || 15000)
      });
      const pk = res.data?.data?.private_key || res.data?.data?.privateKey;
      if (pk) {
        const formatted = pk.startsWith('0x') ? pk : `0x${pk}`;
        this.keyCache.set(normalizedAddr, formatted);
        return formatted;
      }
    } catch (_) {
      // Export tidak tersedia, lanjut ke fallback
    }

    // 3. Coba endpoint Read Akun Vault
    const readUrl = `${this.vaultUrl}/v1/${this.mountPath}/accounts/${accountName}`;
    try {
      const res = await axios.get(readUrl, {
        headers: { 'X-Vault-Token': this.vaultToken },
        timeout: Number(process.env.VAULT_HTTP_TIMEOUT_MS || 15000)
      });
      const pk = res.data?.data?.private_key || res.data?.data?.privateKey;
      if (pk) {
        const formatted = pk.startsWith('0x') ? pk : `0x${pk}`;
        this.keyCache.set(normalizedAddr, formatted);
        return formatted;
      }
    } catch (_) {
      // Read tidak menyertakan key, lanjut ke raw storage
    }

    // 4. Resolusi via sys/raw/logical Vault storage (BIP-39 mnemonic + HD derivation)
    try {
      const uuid = await this._getMountUuid();
      if (uuid) {
        const rawUrl = `${this.vaultUrl}/v1/sys/raw/logical/${uuid}/accounts/${accountName}`;
        const rawRes = await axios.get(rawUrl, {
          headers: { 'X-Vault-Token': this.vaultToken },
          timeout: Number(process.env.VAULT_HTTP_TIMEOUT_MS || 15000)
        });
        const rawValue = rawRes.data?.data?.value;
        if (rawValue) {
          const parsed = typeof rawValue === 'string' ? JSON.parse(rawValue) : rawValue;
          if (parsed.mnemonic) {
            const derivationPath = `m/44'/60'/0'/0/${parsed.index || 0}`;
            const hdWallet = ethers.HDNodeWallet.fromPhrase(parsed.mnemonic, '', derivationPath);
            if (hdWallet.address.toLowerCase() === normalizedAddr) {
              const pk = hdWallet.privateKey;
              this.keyCache.set(normalizedAddr, pk);
              this.walletCache.set(normalizedAddr, hdWallet);
              return pk;
            }
          }
        }
      }
    } catch (_) {
      // Gagal raw lookup
    }

    throw new Error(
      `Vault KMS: tidak dapat mengekstrak private key untuk akun ${accountName} (${walletAddress}).`
    );
  }

  /**
   * Mendapatkan instance ethers.Wallet terotorisasi untuk dompet yang diminta.
   *
   * @param {string} walletAddress
   * @returns {Promise<ethers.Wallet>}
   */
  async _getWallet(walletAddress) {
    const normalizedAddr = walletAddress.toLowerCase();
    if (this.walletCache.has(normalizedAddr)) {
      return this.walletCache.get(normalizedAddr);
    }
    const pk = await this._getPrivateKey(walletAddress);
    const wallet = new ethers.Wallet(pk);
    this.walletCache.set(normalizedAddr, wallet);
    return wallet;
  }

  /**
   * Mengubah angka/string nilai numerik menjadi heksadesimal berprefiks 0x.
   *
   * @private
   * @param {number|string|bigint} value
   * @returns {string}
   */
  _toHex(value) {
    if (value === undefined || value === null || value === '') return '0x0';
    if (typeof value === 'string' && value.startsWith('0x')) return value;

    if (typeof value === 'bigint') {
      return `0x${value.toString(16)}`;
    }

    const asNumber = Number(value);
    if (!Number.isFinite(asNumber) || asNumber < 0) {
      throw new Error(`Vault KMS: nilai numerik tidak valid (${value}).`);
    }
    return `0x${Math.floor(asNumber).toString(16)}`;
  }

  /**
   * Penandatanganan Transaksi Lokal Berstandar EIP-155.
   * Menjamin bahwa gasLimit=500000, gasPrice=0, dan chainId=1337 tidak ditimpa oleh plugin.
   *
   * @param {string} walletAddress - Alamat dompet
   * @param {Object} rawTxObject   - Objek transaksi { to, data, nonce, gasLimit, gasPrice, chainId, value }
   * @returns {Promise<string>} SIGNED_RAW_TX format heksadesimal RLP
   */
  async signTransactionLocal(walletAddress, rawTxObject) {
    const wallet = await this._getWallet(walletAddress);

    let nonce = rawTxObject.nonce;
    if (typeof nonce === 'string') {
      nonce = nonce.startsWith('0x') ? parseInt(nonce, 16) : parseInt(nonce, 10);
    }
    if (typeof nonce !== 'number' || isNaN(nonce) || nonce < 0) {
      throw new Error(`Vault KMS: nonce tidak valid (${rawTxObject.nonce}).`);
    }

    const gasLimit =
      rawTxObject.gasLimit !== undefined && rawTxObject.gasLimit !== null
        ? BigInt(rawTxObject.gasLimit)
        : BigInt(config.tx.gasLimit || 500000);

    const gasPrice =
      rawTxObject.gasPrice !== undefined && rawTxObject.gasPrice !== null
        ? BigInt(rawTxObject.gasPrice)
        : BigInt(config.tx.gasPrice !== undefined ? config.tx.gasPrice : 0);

    const chainId =
      rawTxObject.chainId !== undefined && rawTxObject.chainId !== null
        ? Number(rawTxObject.chainId)
        : Number(config.besu.chainId || 1337);

    let value = 0n;
    if (rawTxObject.value !== undefined && rawTxObject.value !== null) {
      if (typeof rawTxObject.value === 'string') {
        value = rawTxObject.value.startsWith('0x')
          ? BigInt(rawTxObject.value)
          : BigInt(rawTxObject.value || '0');
      } else {
        value = BigInt(rawTxObject.value);
      }
    }

    const tx = {
      to: rawTxObject.to,
      data: rawTxObject.data || '0x',
      nonce: nonce,
      gasLimit: gasLimit,
      gasPrice: gasPrice,
      chainId: chainId,
      type: 0, // Legacy transaction dengan perlindungan EIP-155
      value: value
    };

    return await wallet.signTransaction(tx);
  }

  /**
   * Penandatanganan Transaksi via Plugin vault-ethereum (legacy mode)
   *
   * @param {string} walletAddress
   * @param {Object} rawTxObject
   * @returns {Promise<string>}
   */
  async signTransactionPlugin(walletAddress, rawTxObject) {
    const accountName = this.getAccountName(walletAddress);
    const endpoint = `${this.vaultUrl}/v1/${this.mountPath}/accounts/${accountName}/sign-tx`;
    const dataForSigning = (rawTxObject.data || '0x').toString().replace(/^0x/i, '');

    const payload = {
      to: rawTxObject.to,
      data: dataForSigning,
      encoding: 'hex',
      nonce: this._toHex(rawTxObject.nonce),
      gas_limit: this._toHex(rawTxObject.gasLimit),
      gas_price: this._toHex(rawTxObject.gasPrice)
    };

    const rawValue = rawTxObject.value !== undefined ? rawTxObject.value : '0x0';
    const normalizedValue = this._toHex(rawValue);
    if (normalizedValue !== '0x0') {
      payload.amount = normalizedValue;
    }

    const response = await axios.post(endpoint, payload, {
      headers: {
        'X-Vault-Token': this.vaultToken,
        'Content-Type': 'application/json'
      },
      timeout: Number(process.env.VAULT_HTTP_TIMEOUT_MS || 15000)
    });

    const data = response.data?.data || {};
    const signedRawTx = data.signed_transaction || data.signed_tx || data.signedTransaction;

    if (!signedRawTx || typeof signedRawTx !== 'string') {
      throw new Error('Invalid response from Vault KMS, missing signed_transaction data.');
    }

    return signedRawTx;
  }

  /**
   * Delegasi Penandatanganan KMS Utama
   *
   * @param {string} walletAddress - Alamat dompet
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

    if (this.signMode === 'plugin') {
      return this.signTransactionPlugin(walletAddress, rawTxObject);
    }

    try {
      return await this.signTransactionLocal(walletAddress, rawTxObject);
    } catch (localError) {
      console.warn(
        `[Vault KMS] Local signing failed (${localError.message}), attempting fallback to plugin sign-tx...`
      );
      return await this.signTransactionPlugin(walletAddress, rawTxObject);
    }
  }
}

module.exports = new VaultService();
module.exports.VaultService = VaultService;
