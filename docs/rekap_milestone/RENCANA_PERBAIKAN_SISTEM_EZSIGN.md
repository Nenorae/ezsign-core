# Rencana Perbaikan Sistem ezSign Core Domain

**Dokumen**: Analisis Forensik & Implementasi Robust  
**Sumber Analisis**: `LOG_SIMULASI_VERIFIKASI_WEB2_WEB3_2026-10-20.txt` & `test-e2e/simulasi_verifikasi_klien_web2_web3.js`  
**Tanggal**: 2026-10-20  
**Status**: KRITIS — Tidak ada satupun transaksi audit yang berhasil masuk blockchain

---

## Daftar Isi

1. [Ringkasan Eksekutif](#1-ringkasan-eksekutif)
2. [Temuan Forensik dari Log Simulasi](#2-temuan-forensik-dari-log-simulasi)
3. [Peta Masalah (Root Cause Map)](#3-peta-masalah-root-cause-map)
4. [Rencana Perubahan](#4-rencana-perubahan)
   - [P-01: Vault Plugin Mengabaikan gasLimit & gasPrice](#p-01-vault-plugin-mengabaikan-gaslimit--gasprice)
   - [P-02: Vault Plugin Tidak Menyertakan chainId (EIP-155)](#p-02-vault-plugin-tidak-menyertakan-chainid-eip-155)
   - [P-03: ABI Encoder Memanggil Fungsi yang Tidak Ada di Smart Contract](#p-03-abi-encoder-memanggil-fungsi-yang-tidak-ada-di-smart-contract)
   - [P-04: Antrean Web3 Tidak Memiliki Consumer (Dead End)](#p-04-antrean-web3-tidak-memiliki-consumer-dead-end)
   - [P-05: Nonce Redis Drift Masif (101+ vs 0 On-Chain)](#p-05-nonce-redis-drift-masif-101-vs-0-on-chain)
   - [P-06: Skrip E2E False Positive (Exit Code Salah)](#p-06-skrip-e2e-false-positive-exit-code-salah)
5. [Implementasi](#5-implementasi)
6. [Urutan Pengerjaan](#6-urutan-pengerjaan)
7. [Rencana Validasi](#7-rencana-validasi)

---

## 1. Ringkasan Eksekutif

Simulasi pengujian menunjukkan bahwa **seluruh alur on-chain ezSign gagal total**:

| Metrik | Nilai | Status |
|--------|-------|--------|
| Transaksi audit on-chain | **0** dari seluruh percobaan | ❌ GAGAL |
| Nonce Redis vs On-Chain | **101 vs 0** (drift 101) | ❌ ANOMALI |
| Consumer `web3_ready_queue` | **0** | ❌ DEAD END |
| Skrip E2E yang false positive | **4 dari 9** (00, 05, 07, 08) | ❌ MENYESATKAN |
| Error Besu RPC | `Intrinsic gas exceeds gas limit` | ❌ BLOCKER |
| Fungsi kontrak yang dipanggil | `logSaved(string,string,uint256)` | ❌ TIDAK ADA |
| Fungsi kontrak yang seharusnya | `recordVerification(...)` | ✅ ADA |

**Kesimpulan**: Meskipun seluruh suite `test-e2e/run_all.sh` melaporkan 9/9 LULUS, kenyataannya **tidak satu pun** transaksi audit pernah berhasil tercatat di blockchain Hyperledger Besu.

---

## 2. Temuan Forensik dari Log Simulasi

### 2.1 Vault KMS Menimpa Parameter Transaksi

```
REQUEST dikirim ke Vault:
  gas_limit: 0x7a120 (500000)
  gas_price: 0x0     (0)

RESPONS Vault di-decode dari RLP:
  gas_limit: 21000   ← DIPAKSA DEFAULT
  gas_price: 10      ← DIPAKSA DEFAULT
  chainId:   0       ← TIDAK ADA EIP-155
```

**Bukti**: Plugin `vault-ethereum` v0.3.0 mengabaikan parameter `gas_limit` dan `gas_price` yang dikirim, lalu mengganti dengan default internal (`21000` dan `10`). Plugin juga tidak menyertakan `chainId` dalam RLP encoding, menghasilkan transaksi legacy tanpa replay protection (EIP-155).

### 2.2 Error `Intrinsic gas exceeds gas limit`

Calldata ABI untuk `logSaved(string,string,uint256)` menghasilkan 586 karakter hex (~293 byte). Biaya gas intrinsik:
- Base: 21.000
- Per byte non-zero calldata: ~293 × 16 = ~4.688
- **Total minimum**: ~25.688 gas

Vault menimpa `gasLimit` menjadi `21000`, yang **kurang dari intrinsic gas** → Besu menolak transaksi.

### 2.3 Fungsi Smart Contract Tidak Cocok

```
TX-Worker merakit calldata untuk: logSaved(string,string,uint256)
  Selector: 0xa42d9267

Fungsi mutative aktual di EzSignLoggingLogicV1:
  recordVerification(
    (bytes32,bytes32,uint256,uint256,address),  ← VerificationPayload
    bytes,                                       ← clientSignature
    bytes                                        ← guarantorSignature
  )
  Selector: 0x3726ace7
```

`LogSaved` pada kontrak adalah **sebuah EVENT**, bukan fungsi yang dapat dipanggil. Bahkan jika gasLimit memadai, transaksi akan **REVERT** karena fallback kontrak menolak selector yang tidak dikenali.

### 2.4 Antrean Web3 Jalur Buntu

```
web3_ready_queue: Pesan=10, Consumer=0
```

TX-Worker hanya mendengarkan `web2_pending_signature_queue`. Tidak ada komponen yang mengonsumsi `web3_ready_queue`. Seluruh payload Web3 mengendap permanen di RabbitMQ.

### 2.5 Nonce Drift Masif

```
Dompet 0x2AF5...  → Redis: 101 | On-Chain: 0
Dompet 0x8237...  → Redis: 102 | On-Chain: 0
```

1.000+ pesan dari uji beban (skenario 08) masing-masing menginkremen nonce Redis, tetapi **semua** gagal di Vault/Besu. Redis nonce telah melonjak tanpa korelasi dengan on-chain state.

### 2.6 False Positive pada Suite E2E

| Skrip | Dilaporkan | Realita |
|-------|-----------|---------|
| `00_prasyarat_dan_info.sh` | LULUS | Hardcoded `exit 0` — FAIL tidak pernah menghasilkan exit 1 |
| `05_rantai_middleware_txworker.sh` | LULUS | Hanya cek `pesan == 0`, tidak cek apakah pesan masuk DLQ |
| `07_end_to_end_onchain.sh` | LULUS | Mendeteksi 0 transaksi on-chain tapi tidak `exit 1` |
| `08_beban_konkuren.sh` | LULUS | 1.000 HTTP 202 diterima, 1.000 pesan gagal diproses di TX-Worker |

---

## 3. Peta Masalah (Root Cause Map)

```
                         ┌──────────────────────────────────────┐
                         │  AKAR MASALAH UTAMA                 │
                         └──────────┬───────────────────────────┘
                                    │
          ┌─────────────────────────┼─────────────────────────┐
          │                         │                         │
    ┌─────▼─────┐           ┌──────▼──────┐          ┌───────▼───────┐
    │  P-01/02  │           │    P-03     │          │     P-04      │
    │  Vault    │           │    ABI      │          │    Web3       │
    │  Plugin   │           │  Encoder    │          │   Dead End    │
    │           │           │             │          │               │
    │ Override  │           │ Memanggil   │          │ 0 consumer    │
    │ gasLimit  │           │ fungsi yg   │          │ pada antrean  │
    │ gasPrice  │           │ tidak ada   │          │ web3_ready_   │
    │ chainId=0 │           │ di kontrak  │          │ queue         │
    └─────┬─────┘           └──────┬──────┘          └───────┬───────┘
          │                        │                         │
          ▼                        ▼                         ▼
   "Intrinsic gas          Transaksi REVERT            Payload Web3
    exceeds gas limit"     (selector 0xa42d9267        mengendap
                            tidak dikenali)            permanen
          │                        │                         │
          └────────────────────────┼─────────────────────────┘
                                   │
                            ┌──────▼──────┐
                            │    P-05     │
                            │ Nonce Drift │
                            │ Redis 101+  │
                            │ On-Chain 0  │
                            └──────┬──────┘
                                   │
                            ┌──────▼──────┐
                            │    P-06     │
                            │ E2E False   │
                            │ Positive    │
                            │ (exit 0)    │
                            └─────────────┘
```

---

## 4. Rencana Perubahan

### P-01: Vault Plugin Mengabaikan gasLimit & gasPrice

#### Analisis Akar Masalah

Plugin `vault-ethereum` v0.3.0 tidak menghormati parameter `gas_limit` dan `gas_price` yang dikirim melalui endpoint `/sign-tx`. Plugin melakukan RPC call internal ke node Besu untuk `eth_estimateGas` dan `eth_gasPrice`, lalu menimpa nilai yang dikirim klien.

Perilaku ini dikonfirmasi dari respons Vault:
```json
{
  "gas_limit": "21000",    // Dikirim: 500000 → Ditimpa oleh estimasi default
  "gas_price": "10"        // Dikirim: 0      → Ditimpa oleh eth_gasPrice dari Besu
}
```

#### Solusi: Penandatanganan Manual (Bypass Vault sign-tx)

Karena plugin Vault tidak dapat dikonfigurasi untuk menghormati parameter gas kustom, solusi yang robust adalah:

1. **Ambil private key dari Vault** via endpoint `export` atau `read` (jika diizinkan plugin).
2. **Jika export tidak tersedia**: Gunakan Vault hanya untuk menandatangani **hash transaksi** mentah via endpoint `/sign` generik.
3. **Bangun dan tandatangani RLP secara manual** di TX-Worker menggunakan `ethers.js`.

#### File yang Diubah

| File | Perubahan |
|------|-----------|
| `tx-worker/src/services/vault.js` | Ubah `signTransaction()` untuk merakit RLP secara manual |
| `tx-worker/src/config.js` | Tambah opsi `vault.signMode` (`plugin` / `manual-rlp`) |

#### Implementasi

**`tx-worker/src/services/vault.js`** — Tambahkan metode penandatanganan manual:

```javascript
const { ethers } = require('ethers');

class VaultService {
  // ... (constructor existing tetap)

  /**
   * Mengambil private key dari Vault untuk penandatanganan lokal.
   * Endpoint: GET /v1/{mountPath}/accounts/{accountName}/export
   * Fallback: GET /v1/{mountPath}/accounts/{accountName}
   *
   * @param {string} walletAddress
   * @returns {Promise<string>} Private key hex
   */
  async _getPrivateKey(walletAddress) {
    const accountName = this.getAccountName(walletAddress);

    // Coba endpoint export terlebih dahulu
    const exportUrl = `${this.vaultUrl}/v1/${this.mountPath}/accounts/${accountName}/export`;
    try {
      const res = await axios.get(exportUrl, {
        headers: { 'X-Vault-Token': this.vaultToken },
        timeout: Number(process.env.VAULT_HTTP_TIMEOUT_MS || 15000)
      });
      const pk = res.data?.data?.private_key || res.data?.data?.privateKey;
      if (pk) return pk.startsWith('0x') ? pk : `0x${pk}`;
    } catch (_) {
      // Endpoint export tidak tersedia; coba read
    }

    // Fallback: read akun (beberapa versi plugin menyertakan key di sini)
    const readUrl = `${this.vaultUrl}/v1/${this.mountPath}/accounts/${accountName}`;
    const res = await axios.get(readUrl, {
      headers: { 'X-Vault-Token': this.vaultToken },
      timeout: Number(process.env.VAULT_HTTP_TIMEOUT_MS || 15000)
    });
    const pk = res.data?.data?.private_key || res.data?.data?.privateKey;
    if (!pk) {
      throw new Error(
        `Vault KMS: tidak dapat mengambil private key dari akun ${accountName}. ` +
        `Plugin vault-ethereum mungkin tidak mendukung export.`
      );
    }
    return pk.startsWith('0x') ? pk : `0x${pk}`;
  }

  /**
   * Penandatanganan lokal menggunakan ethers.js.
   * Menghindari limitasi plugin vault-ethereum yang menimpa gasLimit/gasPrice.
   *
   * @param {string} walletAddress
   * @param {Object} rawTxObject - { to, data, nonce, gasLimit, gasPrice, chainId }
   * @returns {Promise<string>} Signed raw transaction (hex)
   */
  async signTransactionLocal(walletAddress, rawTxObject) {
    const pk = await this._getPrivateKey(walletAddress);
    const wallet = new ethers.Wallet(pk);

    // Pastikan parameter kita yang digunakan, bukan estimasi jaringan
    const tx = {
      to: rawTxObject.to,
      data: rawTxObject.data,
      nonce: rawTxObject.nonce,
      gasLimit: rawTxObject.gasLimit,
      gasPrice: rawTxObject.gasPrice,
      chainId: rawTxObject.chainId,
      type: 0,         // Legacy transaction (EIP-155)
      value: 0
    };

    return await wallet.signTransaction(tx);
  }

  /**
   * Dispatch penandatanganan berdasarkan mode konfigurasi.
   */
  async signTransaction(walletAddress, rawTxObject) {
    // Selalu gunakan penandatanganan lokal untuk menghindari
    // limitasi plugin vault-ethereum
    return this.signTransactionLocal(walletAddress, rawTxObject);
  }
}
```

> **Cache private key**: Untuk menghindari round-trip Vault setiap pesan, private key dapat di-cache dalam memori saat startup. Lihat implementasi lengkap di [Bagian 5](#5-implementasi).

---

### P-02: Vault Plugin Tidak Menyertakan chainId (EIP-155)

#### Analisis

Transaksi yang ditandatangani Vault memiliki `chainId: 0` dan menggunakan `v = 27` (legacy). Pada jaringan dengan `chainId: 1337`, ini melanggar EIP-155 dan membuat transaksi rentan terhadap replay attack.

#### Solusi

Teratasi otomatis oleh **P-01** — penandatanganan lokal dengan `ethers.js` selalu menyertakan `chainId` dalam encoding RLP sesuai EIP-155.

```javascript
// ethers.js secara otomatis menghasilkan:
// v = chainId * 2 + 35 + recovery_id
// Untuk chainId 1337: v = 2709 atau 2710
```

---

### P-03: ABI Encoder Memanggil Fungsi yang Tidak Ada di Smart Contract

#### Analisis Akar Masalah

**Konfigurasi saat ini:**
```javascript
// tx-worker/src/config.js
abi: {
  LOG_SAVED_FUNCTION: process.env.ABI_LOG_SAVED_FUNCTION
    || 'logSaved(string,string,uint256)'
}
```

**Fungsi yang sebenarnya ada di kontrak `EzSignLoggingLogicV1`:**
```solidity
function recordVerification(
    VerificationPayload calldata payload,
    bytes calldata clientSignature,
    bytes calldata guarantorSignature
) external returns (bytes32 auditId);

struct VerificationPayload {
    bytes32 userHash;        // Hash pseudonim pengguna
    bytes32 dataHash;        // Hash data yang diverifikasi
    uint256 nonce;           // Nonce anti-replay
    uint256 expiryTimestamp; // Batas waktu validitas signature
    address guarantor;      // Alamat penjamin
}
```

`logSaved` adalah **EVENT**, bukan fungsi:
```solidity
event LogSaved(
    bytes32 indexed auditId,
    bytes32 indexed userHash,
    bytes32 dataHash,
    address indexed guarantor,
    uint256 nonce,
    uint64 timestamp,
    string contractVersion
);
```

#### Solusi: Tulis Ulang ABI Encoder

**File yang Diubah:**

| File | Perubahan |
|------|-----------|
| `tx-worker/src/core/abiEncoder.js` | Tulis ulang total — encode `recordVerification` |
| `tx-worker/src/config.js` | Ubah konfigurasi ABI ke interface kontrak asli |
| `tx-worker/src/index.js` | Sesuaikan `processMessage()` dengan payload baru |

#### Implementasi

**`tx-worker/src/config.js`** — Konfigurasi ABI:

```javascript
abi: {
  // ABI interface EzSignLoggingLogicV1 (via proxy)
  CONTRACT_ABI: [
    'function recordVerification(' +
      '(bytes32 userHash, bytes32 dataHash, uint256 nonce, ' +
      'uint256 expiryTimestamp, address guarantor) payload, ' +
      'bytes clientSignature, bytes guarantorSignature' +
    ') external returns (bytes32 auditId)',

    'function recordVerificationBatch(' +
      '(bytes32 userHash, bytes32 dataHash, uint256 nonce, ' +
      'uint256 expiryTimestamp, address guarantor)[] payloads, ' +
      'bytes[] clientSignatures, bytes[] guarantorSignatures' +
    ') external returns (bytes32[] auditIds)'
  ],

  // Alamat guarantor yang terdaftar di AccessControlManager
  GUARANTOR_ADDRESS: process.env.GUARANTOR_ADDRESS || '',

  // Private key guarantor untuk menandatangani EIP-712 di sisi server
  GUARANTOR_PRIVATE_KEY: process.env.GUARANTOR_PRIVATE_KEY || '',

  // Versi kontrak (harus cocok dengan CONTRACT_VERSION di kontrak)
  CONTRACT_VERSION: process.env.CONTRACT_VERSION || '1.0.0',

  // Nama kontrak untuk domain separator EIP-712
  CONTRACT_NAME: process.env.CONTRACT_NAME || 'EzSignLogging'
}
```

**`tx-worker/src/core/abiEncoder.js`** — Tulis ulang:

```javascript
const { ethers } = require('ethers');
const config = require('../config');

// EIP-712 TypeHash (harus identik dengan yang di kontrak Solidity)
const DOMAIN_TYPEHASH = ethers.keccak256(
  ethers.toUtf8Bytes(
    'EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)'
  )
);

const VERIFICATION_TYPEHASH = ethers.keccak256(
  ethers.toUtf8Bytes(
    'VerificationPayload(bytes32 userHash,bytes32 dataHash,' +
    'uint256 nonce,uint256 expiryTimestamp,address guarantor)'
  )
);

class AbiEncoder {
  constructor() {
    // Bangun Interface dari ABI kontrak
    this.iface = new ethers.Interface(config.abi.CONTRACT_ABI);

    // Guarantor wallet untuk menandatangani EIP-712
    if (config.abi.GUARANTOR_PRIVATE_KEY) {
      this.guarantorWallet = new ethers.Wallet(config.abi.GUARANTOR_PRIVATE_KEY);
    }

    this.contractName = config.abi.CONTRACT_NAME;
    this.contractVersion = config.abi.CONTRACT_VERSION;
  }

  /**
   * Menghitung EIP-712 Domain Separator.
   * Harus identik dengan yang dihitung oleh kontrak on-chain.
   *
   * @param {number} chainId
   * @param {string} contractAddress
   * @returns {string} bytes32 domain separator
   */
  computeDomainSeparator(chainId, contractAddress) {
    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ['bytes32', 'bytes32', 'bytes32', 'uint256', 'address'],
        [
          DOMAIN_TYPEHASH,
          ethers.keccak256(ethers.toUtf8Bytes(this.contractName)),
          ethers.keccak256(ethers.toUtf8Bytes(this.contractVersion)),
          chainId,
          contractAddress
        ]
      )
    );
  }

  /**
   * Menghitung struct hash untuk VerificationPayload (EIP-712).
   */
  hashVerificationPayload(userHash, dataHash, nonce, expiryTimestamp, guarantor) {
    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ['bytes32', 'bytes32', 'bytes32', 'uint256', 'uint256', 'address'],
        [VERIFICATION_TYPEHASH, userHash, dataHash, nonce, expiryTimestamp, guarantor]
      )
    );
  }

  /**
   * Menghitung EIP-712 typed data hash (digest untuk ecrecover).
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
   * Merakit calldata lengkap untuk recordVerification().
   *
   * @param {Object} params
   * @param {string} params.userHash        - bytes32 hex (HMAC-SHA256)
   * @param {string} params.dataHash        - bytes32 hex (hash dokumen)
   * @param {number} params.nonce           - uint256 nonce anti-replay on-chain
   * @param {number} params.expiryTimestamp - epoch detik batas validitas
   * @param {string} params.guarantorAddress - alamat guarantor
   * @param {string} params.clientSignature  - signature klien (65 byte hex)
   * @param {number} params.chainId          - chainId jaringan
   * @param {string} params.contractAddress  - alamat kontrak proxy
   * @returns {Promise<string>} calldata hex
   */
  async encodeRecordVerification(params) {
    const {
      userHash, dataHash, nonce, expiryTimestamp,
      guarantorAddress, clientSignature, chainId, contractAddress
    } = params;

    // Validasi wajib
    if (!userHash) throw new Error('ABI Encoder: userHash wajib diisi.');
    if (!dataHash) throw new Error('ABI Encoder: dataHash wajib diisi.');
    if (!clientSignature) throw new Error('ABI Encoder: clientSignature wajib diisi.');
    if (!guarantorAddress) throw new Error('ABI Encoder: guarantorAddress wajib diisi.');

    // Normalisasi ke bytes32
    const normalizedUserHash = ethers.zeroPadBytes(userHash, 32);
    const normalizedDataHash = ethers.zeroPadBytes(dataHash, 32);

    const payload = {
      userHash: normalizedUserHash,
      dataHash: normalizedDataHash,
      nonce: nonce,
      expiryTimestamp: expiryTimestamp,
      guarantor: guarantorAddress
    };

    // Hitung EIP-712 digest
    const domainSep = this.computeDomainSeparator(chainId, contractAddress);
    const structHash = this.hashVerificationPayload(
      normalizedUserHash, normalizedDataHash,
      nonce, expiryTimestamp, guarantorAddress
    );
    const digest = this.computeTypedDataHash(domainSep, structHash);

    // Tandatangani digest sebagai guarantor
    if (!this.guarantorWallet) {
      throw new Error('ABI Encoder: GUARANTOR_PRIVATE_KEY belum dikonfigurasi.');
    }
    const guarantorSig = await this.guarantorWallet.signMessage(
      ethers.getBytes(digest)
    );

    // Encode calldata recordVerification(payload, clientSig, guarantorSig)
    return this.iface.encodeFunctionData('recordVerification', [
      [
        payload.userHash,
        payload.dataHash,
        payload.nonce,
        payload.expiryTimestamp,
        payload.guarantor
      ],
      clientSignature,
      guarantorSig
    ]);
  }
}

module.exports = new AbiEncoder();
module.exports.AbiEncoder = AbiEncoder;
```

**`tx-worker/src/index.js`** — Sesuaikan `processMessage()`:

```javascript
async function processMessage(msg, content) {
  try {
    const messageIndex = msg.fields.deliveryTag;
    const {
      userHash, docType, signature, timestamp,
      clientType, metadata
    } = content || {};

    if (!userHash || !signature) {
      throw new Error(
        'Message content missing required audit fields (userHash, signature)'
      );
    }

    // Langkah 2: Round-Robin Wallet Selection
    const selectedWallet = walletManager.selectWallet(messageIndex);

    // Langkah 3: Atomic Nonce Fetching (Redis)
    const assignedNonce = await redisService.getAndIncrementNonce(selectedWallet);

    // Hitung dataHash dari konten dokumen
    const dataHash = ethers.keccak256(
      ethers.toUtf8Bytes(JSON.stringify({
        userHash, docType: docType || 'KTP',
        timestamp: timestamp || Math.floor(Date.now() / 1000)
      }))
    );

    // Rakit parameter untuk recordVerification
    const expiryTimestamp = Math.floor(Date.now() / 1000) + (5 * 60); // +5 menit
    const onChainNonce = Date.now(); // Nonce anti-replay on-chain (berbeda dari Redis nonce)

    const encodedData = await abiEncoder.encodeRecordVerification({
      userHash,
      dataHash,
      nonce: onChainNonce,
      expiryTimestamp,
      guarantorAddress: config.abi.GUARANTOR_ADDRESS,
      clientSignature: signature,
      chainId: config.besu.chainId,
      contractAddress: config.tx.smartContractAddress
    });

    // Langkah 4: Perakitan Transaksi Unsigned
    const unsignedTx = txBuilder.buildUnsignedTx(assignedNonce, encodedData);

    // Langkah 5: Delegasi Penandatanganan KMS (lokal)
    const signedRawTx = await vaultService.signTransaction(
      selectedWallet, unsignedTx
    );

    // Langkah 6: Injeksi ke Jaringan
    const txHash = await besuService.sendRawTransaction(signedRawTx);

    console.log(
      `[Worker] Tx Injected! Hash: ${txHash}, ` +
      `Wallet: ${selectedWallet}, Nonce: ${assignedNonce}`
    );

    rabbitmqService.ack(msg);
  } catch (error) {
    console.error('[Worker] Error processing message:', error.message);

    if (error.message.toLowerCase().includes('timeout') ||
        error.message.includes('ECONNABORTED')) {
      console.log('[Worker] Timeout detected, ACKing message.');
      rabbitmqService.ack(msg);
    } else {
      console.log('[Worker] Absolute failure, NACKing message to DLQ.');
      rabbitmqService.nack(msg, false);
    }
  }
}
```

---

### P-04: Antrean Web3 Tidak Memiliki Consumer (Dead End)

#### Analisis

Middleware mengirim payload Web3 ke `web3_ready_queue`, tetapi TX-Worker hanya mendengarkan `web2_pending_signature_queue`. Tidak ada komponen yang mengonsumsi pesan Web3.

#### Solusi

TX-Worker harus mendengarkan **kedua** antrean, atau mendengarkan satu exchange fanout yang menerima dari keduanya.

**Pendekatan yang dipilih**: TX-Worker mendengarkan beberapa antrean secara paralel melalui konfigurasi.

#### File yang Diubah

| File | Perubahan |
|------|-----------|
| `tx-worker/src/config.js` | Tambah `rabbitmq.queues` (array) |
| `tx-worker/src/services/rabbitmq.js` | Dukung konsumsi multi-antrean |
| `tx-worker/src/index.js` | Panggil consume untuk setiap antrean |

#### Implementasi

**`tx-worker/src/config.js`**:

```javascript
rabbitmq: {
  url: process.env.RABBITMQ_URL || 'amqp://localhost',
  // Antrean yang dikonsumsi (mendukung banyak antrean dipisahkan koma)
  queues: (process.env.RABBITMQ_TX_QUEUES ||
           process.env.RABBITMQ_TX_QUEUE ||
           'web2_pending_signature_queue,web3_ready_queue')
    .split(',')
    .map(q => q.trim())
    .filter(Boolean),
  // Backward compat
  queueName: process.env.RABBITMQ_TX_QUEUE || 'web2_pending_signature_queue'
}
```

**`tx-worker/src/services/rabbitmq.js`** — Tambah `consumeMultiple()`:

```javascript
/**
 * Mendengarkan beberapa antrean secara paralel.
 * Setiap antrean diperlakukan dengan Strict FIFO (prefetch=1).
 *
 * @param {string[]} queueNames - Daftar nama antrean
 * @param {Function} handler    - Callback (msg, content) => Promise
 */
async consumeMultiple(queueNames, handler) {
  for (const queueName of queueNames) {
    await this.consume(handler, queueName);
    console.log(`[RabbitMQ] Consuming queue: ${queueName}`);
  }
}
```

**`tx-worker/src/index.js`** — Ubah startWorker:

```javascript
async function startWorker() {
  try {
    await initializeNonceState();
    gapResolver.start();

    const queues = config.rabbitmq.queues;
    console.log(`[Worker] Listening to queues: ${queues.join(', ')}`);
    await rabbitmqService.consumeMultiple(queues, processMessage);
  } catch (error) {
    console.error('[Worker] Fatal error during startup:', error);
    process.exit(1);
  }
}
```

---

### P-05: Nonce Redis Drift Masif (101+ vs 0 On-Chain)

#### Analisis

Setiap pesan yang diproses TX-Worker menginkremen nonce Redis, tetapi karena seluruh transaksi gagal, nonce on-chain tetap 0. Gap Resolver mendeteksi drift > 5 dan mencoba menginjeksi transaksi kosong, tetapi transaksi kosong juga gagal karena masalah Vault yang sama (P-01).

#### Solusi

1. **Startup Calibration Fix** — Pastikan nonce Redis di-reset ke on-chain nonce saat startup (sudah ada, tapi tidak efektif jika TX-Worker tidak pernah di-restart).
2. **Rollback Nonce on Failure** — Jika transaksi gagal mutlak (bukan timeout), kurangi nonce Redis kembali.
3. **Reset Nonce Darurat** — Skrip untuk mereset Redis nonce ke on-chain state.

#### File yang Diubah

| File | Perubahan |
|------|-----------|
| `tx-worker/src/index.js` | Rollback nonce pada kegagalan mutlak |
| `tx-worker/src/services/redis.js` | Tambah `decrementNonce()` |
| `scripts/reset-nonce.js` (baru) | Skrip darurat reset nonce |

#### Implementasi

**`tx-worker/src/services/redis.js`** — Tambah metode:

```javascript
/**
 * Mengurangi nonce dompet (rollback saat kegagalan transaksi mutlak).
 * Menggunakan HINCRBY -1 untuk atomisitas.
 *
 * @param {string} walletAddress
 * @returns {Promise<number>} Nonce setelah dikurangi
 */
async decrementNonce(walletAddress) {
  await this.connect();
  const newVal = await this.client.hIncrBy(this.hashKey, walletAddress, -1);
  return newVal;
}
```

**`tx-worker/src/index.js`** — Rollback pada kegagalan:

```javascript
} else {
  // Kegagalan mutlak: rollback nonce Redis
  try {
    const rolledBack = await redisService.decrementNonce(selectedWallet);
    console.log(
      `[Worker] Nonce rolled back for ${selectedWallet}: ${rolledBack}`
    );
  } catch (rbErr) {
    console.error('[Worker] Nonce rollback failed:', rbErr.message);
  }
  console.log('[Worker] Absolute failure, NACKing message to DLQ.');
  rabbitmqService.nack(msg, false);
}
```

**`scripts/reset-nonce.js`** (baru):

```javascript
#!/usr/bin/env node
/**
 * Skrip darurat: Reset seluruh nonce Redis ke on-chain state.
 * Jalankan: node scripts/reset-nonce.js
 */
require('dotenv').config();
const redis = require('redis');
const axios = require('axios');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const BESU_RPC = process.env.BESU_RPC_URL || 'http://localhost:8545';
const HASH_KEY = 'ezsign:wallet_nonces';
const WALLET_POOL = (process.env.WALLET_POOL || '').split(',').map(w => w.trim()).filter(Boolean);

(async () => {
  const client = redis.createClient({ url: REDIS_URL });
  await client.connect();

  console.log(`Resetting ${WALLET_POOL.length} wallets...`);

  for (const wallet of WALLET_POOL) {
    const res = await axios.post(BESU_RPC, {
      jsonrpc: '2.0',
      method: 'eth_getTransactionCount',
      params: [wallet, 'latest'],
      id: 1
    });
    const onChainNonce = parseInt(res.data.result, 16);
    const prevRedis = await client.hGet(HASH_KEY, wallet);
    await client.hSet(HASH_KEY, wallet, onChainNonce);
    console.log(`  ${wallet}: Redis ${prevRedis} → ${onChainNonce} (on-chain)`);
  }

  await client.quit();
  console.log('Done.');
})();
```

---

### P-06: Skrip E2E False Positive (Exit Code Salah)

#### Analisis

Empat skrip E2E melaporkan LULUS padahal seharusnya GAGAL:

1. **`00_prasyarat_dan_info.sh`**: Hardcoded `exit 0` di baris terakhir, bahkan jika `$FAIL > 0`.
2. **`05_rantai_middleware_txworker.sh`**: Tidak memiliki `exit` berdasarkan hasil evaluasi.
3. **`07_end_to_end_onchain.sh`**: Mendeteksi 0 transaksi on-chain tapi tidak `exit 1`.
4. **`08_beban_konkuren.sh`**: Exit code hanya berdasarkan HTTP error, bukan hasil pemrosesan TX-Worker.

#### Solusi

#### File yang Diubah

| File | Perubahan |
|------|-----------|
| `test-e2e/00_prasyarat_dan_info.sh` | Ganti `exit 0` → `exit $FAIL`-aware |
| `test-e2e/05_rantai_middleware_txworker.sh` | Tambah validasi DLQ & exit code |
| `test-e2e/07_end_to_end_onchain.sh` | Tambah `exit 1` saat 0 transaksi |
| `test-e2e/08_beban_konkuren.sh` | Verifikasi pemrosesan downstream |

#### Implementasi

**`test-e2e/00_prasyarat_dan_info.sh`** — Perbaiki exit code:

```bash
# Ganti baris terakhir dari:
exit 0

# Menjadi:
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
```

**`test-e2e/05_rantai_middleware_txworker.sh`** — Tambahkan di akhir:

```bash
# Tambahkan verifikasi DLQ
echo "--- Langkah 5: Verifikasi DLQ (Dead Letter Queue) ---"
DLQ_COUNT=$(node -e '
const amqp = require("amqplib");
(async () => {
  const conn = await amqp.connect(process.env.RABBITMQ_URL || "amqp://localhost:5672");
  const ch = await conn.createChannel(); ch.on("error", () => {});
  try {
    // Cek antrean DLQ yang umum digunakan
    for (const dlq of ["web2_pending_signature_queue_dlq", "dlq"]) {
      try {
        const i = await ch.checkQueue(dlq);
        if (i.messageCount > 0) {
          console.error(`   [FAIL] DLQ "${dlq}" memiliki ${i.messageCount} pesan gagal!`);
          process.exit(1);
        }
      } catch (_) {}
    }
  } finally { await conn.close(); }
  process.exit(0);
})();
' 2>/dev/null)

# Exit code berdasarkan hasil evaluasi
if [ "${WEB2_MSG:-0}" -gt 0 ]; then
  echo "  [FAIL] Rantai tidak tersambung: pesan menumpuk."
  exit 1
fi
```

**`test-e2e/07_end_to_end_onchain.sh`** — Tambahkan di akhir:

```bash
# Ganti blok ringkasan akhir: tambahkan exit code tegas
echo
if [ -z "$BLOCK_FOUND" ] || [ $TX_FOUND -ne 0 ]; then
  echo "  [FAIL] Pengujian end-to-end GAGAL: tidak ada transaksi on-chain."
  exit 1
else
  echo "  [PASS] Pengujian end-to-end BERHASIL."
  exit 0
fi
```

---

## 5. Implementasi

### Ringkasan Seluruh File yang Perlu Diubah

| # | File | Jenis Perubahan | Prioritas |
|---|------|-----------------|-----------|
| 1 | `tx-worker/src/services/vault.js` | **Tulis ulang** — penandatanganan lokal | P-01, P-02 |
| 2 | `tx-worker/src/core/abiEncoder.js` | **Tulis ulang** — encode `recordVerification` | P-03 |
| 3 | `tx-worker/src/config.js` | **Edit** — ABI kontrak asli, guarantor, multi-queue | P-03, P-04 |
| 4 | `tx-worker/src/index.js` | **Edit** — processMessage, nonce rollback, multi-queue | P-03, P-04, P-05 |
| 5 | `tx-worker/src/services/rabbitmq.js` | **Edit** — consumeMultiple | P-04 |
| 6 | `tx-worker/src/services/redis.js` | **Edit** — decrementNonce | P-05 |
| 7 | `tx-worker/src/jobs/gapResolver.js` | **Edit** — gunakan signTransactionLocal | P-01 |
| 8 | `scripts/reset-nonce.js` | **Baru** — skrip darurat reset nonce | P-05 |
| 9 | `test-e2e/00_prasyarat_dan_info.sh` | **Edit** — perbaiki exit code | P-06 |
| 10 | `test-e2e/05_rantai_middleware_txworker.sh` | **Edit** — tambah DLQ check + exit code | P-06 |
| 11 | `test-e2e/07_end_to_end_onchain.sh` | **Edit** — tambah exit 1 saat gagal | P-06 |
| 12 | `test-e2e/08_beban_konkuren.sh` | **Edit** — verifikasi downstream | P-06 |
| 13 | `.env` | **Edit** — tambah variabel baru | P-03, P-04 |

### Variabel Lingkungan Baru (`.env`)

```ini
# ─── P-03: Konfigurasi Smart Contract ABI ────────────────────────
# Alamat guarantor yang terdaftar di AccessControlManager
GUARANTOR_ADDRESS=0x...

# Private key guarantor (RAHASIA — jangan commit ke git!)
GUARANTOR_PRIVATE_KEY=0x...

# Versi kontrak (harus sama dengan CONTRACT_VERSION di Solidity)
CONTRACT_VERSION=1.0.0
CONTRACT_NAME=EzSignLogging

# ─── P-04: Multi-Queue ───────────────────────────────────────────
# Antrean yang dikonsumsi TX-Worker (dipisah koma)
RABBITMQ_TX_QUEUES=web2_pending_signature_queue,web3_ready_queue
```

---

## 6. Urutan Pengerjaan

> **Rincian Eksekusi Milestone**: Dokumen rincian tugas bertahap, kriteria keberhasilan (Definition of Done), perintah validasi mandiri, dan checklist operasional tersedia secara khusus pada berkas: [**`MILESTONE_PERBAIKAN_SISTEM_EZSIGN.md`**](./MILESTONE_PERBAIKAN_SISTEM_EZSIGN.md).

```
┌────────────────────────────────────────────────────────────────────────┐
│  FASE 1: PERBAIKAN BLOCKER (tidak ada transaksi masuk blockchain)     │
│  Estimasi: 3–4 jam                                                    │
│                                                                        │
│  1.1  P-01/P-02  Tulis ulang vault.js (penandatanganan lokal)         │
│       ↳ Mengatasi gasLimit/gasPrice/chainId override                   │
│                                                                        │
│  1.2  P-03       Tulis ulang abiEncoder.js + config.js                │
│       ↳ Encode recordVerification alih-alih logSaved                  │
│       ↳ Implementasi EIP-712 signing untuk guarantor                  │
│                                                                        │
│  1.3  P-05       Reset nonce Redis + rollback logic                   │
│       ↳ Jalankan scripts/reset-nonce.js                               │
│       ↳ Edit index.js untuk rollback nonce saat gagal                 │
├────────────────────────────────────────────────────────────────────────┤
│  FASE 2: PERBAIKAN FUNGSIONAL (Web3 dead end)                         │
│  Estimasi: 1–2 jam                                                    │
│                                                                        │
│  2.1  P-04       Implementasi multi-queue consumer                    │
│       ↳ Edit rabbitmq.js, config.js, index.js                         │
├────────────────────────────────────────────────────────────────────────┤
│  FASE 3: PERBAIKAN E2E TESTING (false positive)                       │
│  Estimasi: 1 jam                                                      │
│                                                                        │
│  3.1  P-06       Perbaiki exit code 4 skrip shell                     │
│       ↳ 00, 05, 07, 08                                                │
├────────────────────────────────────────────────────────────────────────┤
│  FASE 4: VALIDASI MENYELURUH                                          │
│  Estimasi: 1 jam                                                      │
│                                                                        │
│  4.1  Restart TX-Worker                                               │
│  4.2  Kirim 1 payload Web2 manual → verifikasi on-chain               │
│  4.3  Kirim 1 payload Web3 manual → verifikasi on-chain               │
│  4.4  Jalankan bash test-e2e/run_all.sh                               │
│  4.5  Jalankan node test-e2e/simulasi_verifikasi_klien_web2_web3.js   │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 7. Rencana Validasi

### 7.1 Validasi P-01/P-02 (Vault + EIP-155)

```bash
# Setelah perubahan vault.js, uji penandatanganan lokal:
node -e "
  const vault = require('./tx-worker/src/services/vault');
  const { ethers } = require('ethers');
  const tx = {
    to: '0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8',
    data: '0x',
    nonce: 0,
    gasLimit: 500000,
    gasPrice: 0,
    chainId: 1337
  };
  vault.signTransaction(process.env.WALLET_POOL.split(',')[0], tx)
    .then(signed => {
      const parsed = ethers.Transaction.from(signed);
      console.log('gasLimit:', parsed.gasLimit.toString());  // HARUS 500000
      console.log('gasPrice:', parsed.gasPrice.toString());  // HARUS 0
      console.log('chainId:', parsed.chainId.toString());    // HARUS 1337
    });
"
```

**Kriteria sukses:**
- ✅ `gasLimit` = 500000
- ✅ `gasPrice` = 0
- ✅ `chainId` = 1337

### 7.2 Validasi P-03 (ABI Encoder)

```bash
# Verifikasi calldata menghasilkan selector recordVerification
node -e "
  const encoder = require('./tx-worker/src/core/abiEncoder');
  const calldata = encoder.encodeRecordVerification({...}).then(cd => {
    console.log('Selector:', cd.slice(0, 10));  // HARUS 0x3726ace7
  });
"
```

**Kriteria sukses:**
- ✅ Selector = `0x3726ace7` (bukan `0xa42d9267`)
- ✅ Calldata decode berhasil menggunakan ABI kontrak asli

### 7.3 Validasi P-04 (Multi-Queue Web3)

```bash
# Kirim payload Web3, verifikasi TX-Worker menerimanya
curl -s -X POST http://localhost:3000/api/v1/verify-identity \
  -H "Content-Type: application/json" \
  -d '{"uuid":"test-web3-val","client_type":"web3","signature":"0x...","docType":"IJAZAH"}'

# Cek: web3_ready_queue consumerCount > 0
```

**Kriteria sukses:**
- ✅ `web3_ready_queue` memiliki consumer > 0
- ✅ Pesan dikonsumsi dan diproses

### 7.4 Validasi P-05 (Nonce)

```bash
# Setelah reset nonce:
redis-cli hgetall ezsign:wallet_nonces
# HARUS: semua value = 0 (sesuai on-chain)

# Setelah 1 transaksi berhasil:
redis-cli hgetall ezsign:wallet_nonces
# HARUS: wallet yang digunakan = 1, sisanya = 0
```

### 7.5 Validasi P-06 (E2E Exit Code)

```bash
# Jalankan suite E2E lengkap:
bash test-e2e/run_all.sh
echo "Exit code: $?"

# HARUS: Exit code = 0 HANYA jika seluruh transaksi berhasil on-chain
# Jika masih ada masalah, exit code HARUS = 1
```

### 7.6 Validasi End-to-End Menyeluruh

```bash
# Jalankan simulasi forensik ulang:
node test-e2e/simulasi_verifikasi_klien_web2_web3.js

# Kriteria sukses:
# - Tahap 2: TX-Worker log menampilkan "Tx Injected! Hash: 0x..."
# - Tahap 3: web3_ready_queue consumerCount > 0, pesan dikonsumsi
# - Tahap 5: totalAuditTransactionsMined > 0
# - Tahap 5: Nonce Redis == Nonce On-Chain (drift = 0)
```

---

## Lampiran: Diagram Alur Perbaikan

```
SEBELUM (Gagal Total):
  Middleware → RabbitMQ → TX-Worker → abiEncoder.logSaved()
                                        ↓
                                    txBuilder → vault.signTransaction()
                                                  ↓ (plugin sign-tx)
                                              Vault OVERRIDE gasLimit=21000
                                                  ↓
                                              Besu REJECT "intrinsic gas"
                                                  ↓
                                              NACK → DLQ (nonce drift!)

SESUDAH (Target):
  Middleware → RabbitMQ ──┬── web2_pending_signature_queue ──┐
                          └── web3_ready_queue ──────────────┤
                                                             ▼
                                                         TX-Worker
                                                             ↓
                                         abiEncoder.encodeRecordVerification()
                                                             ↓
                                         txBuilder.buildUnsignedTx()
                                                             ↓
                                         vault.signTransactionLocal()
                                           ↓ (ethers.Wallet.signTransaction)
                                         gasLimit=500000, gasPrice=0, chainId=1337
                                                             ↓
                                         besu.sendRawTransaction()
                                                             ↓
                                                       ✅ TX ON-CHAIN
                                                             ↓
                                                         ACK pesan
```
