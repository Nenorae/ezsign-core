# Skenario Solusi: Masalah Non-Smart-Contract
**Referensi**: `HASIL_PENGUJIAN_2026-10-03.md` & `HASIL_PENGUJIAN_2026-10-03.log`
**Tanggal Penyusunan**: 2026-10-04
**Cakupan**: Seluruh temuan kegagalan & peringatan yang **bukan** disebabkan oleh ketiadaan Smart Contract

---

## Daftar Masalah yang Ditangani

| ID | Masalah | Tingkat | Skenario Terdampak |
|:---|:--------|:-------:|:-------------------|
| M-01 | Ketidaksesuaian skema payload antrean (Middleware → TX-Worker) | Kritis | 03, 05, 07, 08 |
| M-02 | Ketiadaan modul ABI Encoding di TX-Worker | Kritis | 07 |
| M-03 | Ketidaksesuaian antarmuka Vault KMS (Transit vs Ethereum Plugin) | Kritis | 06, 07 |
| M-04 | Race condition pada desain uji `03_zero_pii_leak.sh` | Sedang | 03 |
| M-05 | Variabel `BESU_CHAIN_ID` belum ada di `.env` | Sedang | 00, 06 |
| M-06 | Residu nonce dompet lama pada Redis | Rendah | 00 |
| M-07 | Mode in-memory menutupi validasi persistensi basis data | Rendah | 04 |

---

## M-01: Ketidaksesuaian Skema Payload Antrean

### Deskripsi Masalah
Middleware mempublikasikan payload audit ke RabbitMQ dengan struktur:
```json
{
  "userHash": "0x...",
  "docType": "KTP",
  "timestamp": 1791003753,
  "metadata": { ... },
  "clientType": "web2",
  "signature": "0x..."
}
```
TX-Worker (`tx-worker/src/index.js:60`) mengekspektasi field `encodedData` atau `data`:
```javascript
const encodedData = content.encodedData || content.data;
if (!encodedData) {
  throw new Error('Message content missing encodedData');
}
```
Akibatnya **1.011 pesan** selama pengujian langsung di-NACK ke DLQ tanpa pernah diproses.

### Akar Penyebab
Middleware (`logger_core.js`) hanya menyertakan `encodedData` jika klien mengirimkannya dalam request HTTP (`payload.encodedData || payload.data`). Klien Web2 biasa tidak pernah mengirimkan field ini karena calldata ABI bukan tanggung jawab klien — seharusnya TX-Worker sendiri yang merakit calldata dari data audit yang diterima.

### Skenario Solusi

**Strategi**: Hapus ekspektasi `encodedData` dari alur consume TX-Worker. Alih-alih, TX-Worker menerima payload audit mentah dari Middleware dan merakit calldata ABI sendiri melalui modul ABI Encoder baru (lihat M-02).

#### Langkah 1 — Ubah `tx-worker/src/index.js` agar menerima payload audit mentah

```javascript
// SEBELUM (baris 58-62):
const encodedData = content.encodedData || content.data;
if (!encodedData) {
  throw new Error('Message content missing encodedData');
}

// SESUDAH:
// Validasi field audit minimum yang diterbitkan Middleware
const { userHash, docType, signature, timestamp } = content;
if (!userHash || !signature) {
  throw new Error('Message content missing required audit fields (userHash, signature)');
}

// Rakit calldata ABI dari data audit (delegasi ke modul abiEncoder baru)
const abiEncoder = require('./core/abiEncoder');
const encodedData = abiEncoder.encodeLogSaved(userHash, docType || 'KTP', timestamp || 0);
```

#### Langkah 2 — Hapus penanganan `encodedData` di Middleware `logger_core.js`

```javascript
// SEBELUM (logger_core.js, blok K-02):
const encodedData = payload.encodedData || payload.data;
if (encodedData) {
  queuedPayload.encodedData = encodedData;
}

// SESUDAH:
// Field encodedData tidak lagi diperlukan pada payload antrean.
// TX-Worker bertanggung jawab penuh merakit calldata ABI dari data audit.
// (Hapus seluruh blok di atas)
```

#### Validasi Keberhasilan
- Kirim 5 payload Web2 via HTTP → periksa TX-Worker log **tidak** muncul error `Message content missing encodedData`.
- Periksa DLQ RabbitMQ: jumlah pesan = 0 setelah pengiriman.
- Jalankan ulang `05_rantai_middleware_txworker.sh` → LULUS dengan 0 pesan menumpuk.

---

## M-02: Ketiadaan Modul ABI Encoding di TX-Worker

### Deskripsi Masalah
Dokumen spesifikasi (`Spesifikasi_Teknis_TX_Worker.md` Bab 5 Langkah 4) menetapkan bahwa field `data` pada transaksi unsigned berisi `<ENCODED_ABI_LOG_SAVED_FUNCTION>`. Namun saat ini tidak ada modul di TX-Worker yang mengemas parameter audit (`userHash`, `docType`, `signature`, dsb.) menjadi calldata heksadesimal menggunakan ABI encoding.

### Akar Penyebab
TX-Worker berasumsi calldata ABI telah dipersiapkan sebelumnya oleh pengirim pesan (Middleware), padahal Middleware tidak bertugas menyusun calldata Ethereum.

### Skenario Solusi

**Strategi**: Buat modul baru `tx-worker/src/core/abiEncoder.js` yang menggunakan `ethers.Interface` untuk mengemas parameter audit menjadi calldata kontrak pintar.

#### Langkah 1 — Buat file `tx-worker/src/core/abiEncoder.js`

```javascript
// src/core/abiEncoder.js
// Modul ABI Encoder untuk mengemas data audit menjadi calldata Smart Contract.

const { ethers } = require('ethers');
const config = require('../config');

class AbiEncoder {
  constructor() {
    // ABI fungsi logSaved sesuai konfigurasi
    // Contoh: 'logSaved(string,string,uint256)'
    this.functionSignature = config.abi.LOG_SAVED_FUNCTION;

    // Bangun Interface dari ABI minimal
    this.iface = new ethers.Interface([
      `function ${this.functionSignature}`
    ]);
  }

  /**
   * Mengemas parameter audit menjadi calldata heksadesimal.
   *
   * @param {string} userHash  - Hash identitas pengguna (0x + 64 hex)
   * @param {string} docType   - Tipe dokumen (contoh: "KTP")
   * @param {number} timestamp - Waktu audit (epoch detik)
   * @returns {string} Calldata heksadesimal siap dimasukkan ke field `data` transaksi
   */
  encodeLogSaved(userHash, docType, timestamp) {
    if (!userHash) {
      throw new Error('ABI Encoder: userHash wajib diisi.');
    }

    const functionName = this.functionSignature.split('(')[0];
    return this.iface.encodeFunctionData(functionName, [
      userHash,
      docType || 'KTP',
      timestamp || Math.floor(Date.now() / 1000)
    ]);
  }
}

module.exports = new AbiEncoder();
```

#### Langkah 2 — Pastikan dependensi `ethers` terpasang

```bash
cd /home/ganen/ezsign-core
npm install ethers
```

#### Langkah 3 — Sesuaikan `config.js` jika perlu

Variabel `ABI_LOG_SAVED_FUNCTION` sudah ada di `config.js`:
```javascript
abi: {
  LOG_SAVED_FUNCTION: process.env.ABI_LOG_SAVED_FUNCTION || 'logSaved(string,string,uint256)'
}
```
Pastikan tipe parameter di atas sesuai dengan ABI kontrak audit yang akan dideploy. Jika tipe parameter kontrak berbeda (contoh: `bytes32` alih-alih `string` untuk `userHash`), sesuaikan nilai variabel `ABI_LOG_SAVED_FUNCTION` di `.env`.

#### Langkah 4 — Integrasikan ke `processMessage` di `index.js`

Sudah tercakup pada solusi M-01 Langkah 1. Alur baru:
```
payload audit (dari antrean) → abiEncoder.encodeLogSaved() → encodedData → txBuilder.buildUnsignedTx()
```

#### Validasi Keberhasilan
- Buat unit test mandiri:
  ```javascript
  const abiEncoder = require('./src/core/abiEncoder');
  const calldata = abiEncoder.encodeLogSaved('0xabcd...', 'KTP', 1791003753);
  console.assert(calldata.startsWith('0x'), 'Calldata harus diawali 0x');
  console.assert(calldata.length > 10, 'Calldata tidak boleh kosong');
  ```
- Pastikan output `encodedData` dapat dimasukkan ke `txBuilder.buildUnsignedTx()` tanpa error.

---

## M-03: Ketidaksesuaian Antarmuka Vault KMS (Transit vs Ethereum Plugin)

### Deskripsi Masalah
Kode TX-Worker (`vault.js`) memanggil endpoint **Transit Engine**:
```
POST /v1/transit/keys/{walletAddress}/sign
Body: { transaction: rawTxObject }
```
Padahal Vault yang aktif menggunakan plugin **vault-ethereum** yang dimount pada path `ethereum/accounts/`. Pemanggilan endpoint transit menghasilkan error:
```
no handler for route "transit/keys/...". route entry not found.
```

### Akar Penyebab
Spesifikasi teknis TX-Worker (Bab 5, Langkah 5) menuliskan endpoint transit secara generik. Implementasi `vault.js` mengikuti spesifikasi ini secara literal tanpa menyesuaikan dengan plugin vault-ethereum yang sebenarnya digunakan. Konfigurasi Vault dibuktikan dari `setup-vault.sh` yang secara eksplisit mengaktifkan plugin `vault-ethereum` pada path `ethereum/` dan membangkitkan akun pada `ethereum/accounts/eth-wallet-{1..10}`.

### Skenario Solusi

**Strategi**: Ubah `vault.js` agar memanggil endpoint plugin vault-ethereum yang benar. Gunakan pemetaan `walletAddress → walletName` (`eth-wallet-1` s.d. `eth-wallet-10`) untuk menentukan path endpoint.

#### Langkah 1 — Tambahkan konfigurasi wallet name mapping di `config.js`

```javascript
// Tambahkan di dalam blok `vault:` pada config.js:
vault: {
  url: process.env.VAULT_ADDR || 'http://localhost:8200',
  token: process.env.VAULT_TOKEN || '',
  mountPath: process.env.VAULT_MOUNT_PATH || 'ethereum',
  accountPrefix: process.env.VAULT_ACCOUNT_PREFIX || 'eth-wallet-'
},
```

#### Langkah 2 — Tulis ulang `tx-worker/src/services/vault.js`

```javascript
const axios = require('axios');
const config = require('../config');

class VaultService {
  constructor() {
    this.vaultUrl = config.vault.url;
    this.vaultToken = config.vault.token;
    this.mountPath = config.vault.mountPath;       // 'ethereum'
    this.accountPrefix = config.vault.accountPrefix; // 'eth-wallet-'

    // Bangun peta alamat → nama akun Vault
    // Contoh: { '0x2AF5...': 'eth-wallet-1', '0x8237...': 'eth-wallet-2', ... }
    this.addressToName = {};
    const pool = config.wallet.pool;
    pool.forEach((addr, idx) => {
      this.addressToName[addr.toLowerCase()] = `${this.accountPrefix}${idx + 1}`;
    });
  }

  /**
   * Mendapatkan nama akun Vault berdasarkan alamat dompet.
   * @param {string} walletAddress - Alamat publik dompet (0x...)
   * @returns {string} Nama akun Vault (contoh: 'eth-wallet-3')
   */
  getAccountName(walletAddress) {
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
   * Langkah 5: Delegasi Penandatanganan KMS
   * Mengirim objek transaksi mentah ke HashiCorp Vault (Ethereum Plugin) untuk ditandatangani.
   *
   * @param {string} walletAddress - Alamat dompet (SELECTED_WALLET)
   * @param {Object} rawTxObject   - Objek transaksi mentah (Unsigned)
   * @returns {Promise<string>} SIGNED_RAW_TX format heksadesimal RLP
   */
  async signTransaction(walletAddress, rawTxObject) {
    if (!this.vaultToken) {
      throw new Error('Vault token is not configured in environment variables.');
    }

    const accountName = this.getAccountName(walletAddress);

    // Endpoint sesuai plugin vault-ethereum:
    // POST /v1/ethereum/accounts/{accountName}/sign-tx
    const endpoint = `${this.vaultUrl}/v1/${this.mountPath}/accounts/${accountName}/sign-tx`;

    try {
      const response = await axios.post(
        endpoint,
        {
          // Payload sesuai spesifikasi plugin vault-ethereum
          to: rawTxObject.to,
          data: rawTxObject.data,
          nonce: `0x${rawTxObject.nonce.toString(16)}`,
          gas_limit: `0x${rawTxObject.gasLimit.toString(16)}`,
          gas_price: `0x${rawTxObject.gasPrice.toString(16)}`
        },
        {
          headers: {
            'X-Vault-Token': this.vaultToken,
            'Content-Type': 'application/json'
          }
        }
      );

      const signedRawTx = response.data?.data?.signed_transaction;

      if (!signedRawTx) {
        throw new Error('Invalid response from Vault KMS, missing signed_transaction data.');
      }

      return signedRawTx;
    } catch (error) {
      console.error(`[Vault KMS] Error signing transaction for wallet ${walletAddress} (${accountName})`);
      throw new Error(error.response?.data?.errors?.join(', ') || error.message);
    }
  }
}

module.exports = new VaultService();
```

#### Langkah 3 — Verifikasi endpoint secara manual

```bash
# Pastikan plugin vault-ethereum aktif dan akun tersedia:
export VAULT_ADDR='http://127.0.0.1:8200'

# Cek daftar akun:
vault list ethereum/accounts

# Cek detail salah satu akun:
vault read ethereum/accounts/eth-wallet-1

# Uji tanda tangan dummy (opsional, tergantung versi plugin):
curl -s -X POST "${VAULT_ADDR}/v1/ethereum/accounts/eth-wallet-1/sign-tx" \
  -H "X-Vault-Token: ${VAULT_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"to":"0x0000000000000000000000000000000000000000","data":"0x","nonce":"0x0","gas_limit":"0x7a120","gas_price":"0x0"}'
```

#### Validasi Keberhasilan
- Panggil `vaultService.signTransaction(walletPool[0], dummyTxObject)` → tidak muncul error `route entry not found`.
- Respons mengandung field `signed_transaction` berformat heksadesimal.
- Jalankan ulang sub-tes "KMS Signing" pada `06_txworker_nonce_kms.sh` → PASS.

---

## M-04: Race Condition pada Desain Uji `03_zero_pii_leak.sh`

### Deskripsi Masalah
Skrip `03_zero_pii_leak.sh` menjalankan sniffer berbasis polling `ch.get()` pada antrean `web2_pending_signature_queue`. Namun TX-Worker yang aktif berjalan menggunakan AMQP push consumer `ch.consume()` dengan kecepatan < 1 ms. Pesan langsung diserap dan di-NACK ke DLQ sebelum sniffer sempat membacanya, sehingga sniffer selalu menemukan 0 pesan.

### Akar Penyebab
Desain pengujian mengasumsikan tidak ada consumer lain pada antrean target. Asumsi ini tidak valid saat TX-Worker aktif berjalan bersamaan.

### Skenario Solusi

**Strategi**: Gunakan **antrean probe terdedikasi** yang hanya didengarkan oleh sniffer uji. Middleware diarahkan untuk mengirim salinan payload ke antrean probe melalui mekanisme RabbitMQ **Alternate Exchange** atau pendekatan lebih sederhana: **antrean sementara eksklusif** yang di-bind ke exchange fanout.

Berikut pendekatan yang paling minimal dan tidak memerlukan perubahan kode Middleware:

#### Langkah 1 — Buat Exchange Fanout dan Bind Antrean Probe

Ubah skrip `03_zero_pii_leak.sh` agar:
1. Membuat exchange fanout sementara dan antrean probe eksklusif.
2. Mem-bind antrean utama **dan** antrean probe ke exchange yang sama.
3. Mendengarkan pesan dari antrean probe (bukan antrean utama).

#### Langkah 2 — Tulis ulang bagian sniffer di `03_zero_pii_leak.sh`

```bash
# Ganti bagian listener (blok Node.js #2) dengan pendekatan antrean probe:
Q="$WEB2_QUEUE" PROBE_ID="$PROBE_ID" RESULT_FILE="$RESULT_FILE" node -e '
const amqp = require("amqplib");
const fs = require("fs");
(async () => {
  const q = process.env.Q, probe = process.env.PROBE_ID, out = process.env.RESULT_FILE;
  const conn = await amqp.connect(process.env.RABBITMQ_URL || "amqp://localhost:5672");
  const ch = await conn.createChannel();

  // Buat antrean probe eksklusif (auto-delete saat koneksi ditutup)
  const probeQueue = `e2e_pii_probe_${Date.now()}`;
  await ch.assertQueue(probeQueue, { durable: false, exclusive: true, autoDelete: true });

  // Buat exchange fanout sementara
  const fanoutExchange = `e2e_pii_fanout_${Date.now()}`;
  await ch.assertExchange(fanoutExchange, "fanout", { durable: false, autoDelete: true });

  // Bind antrean probe ke exchange
  await ch.bindQueue(probeQueue, fanoutExchange, "");

  // Bind juga antrean asli ke exchange agar TX-Worker tetap menerima pesan
  await ch.bindQueue(q, fanoutExchange, "");

  let found = null, inspected = 0;
  const deadline = Date.now() + 15000;

  // Gunakan push consumer (bukan polling) pada antrean probe
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 15000);
    ch.consume(probeQueue, (msg) => {
      if (!msg) return;
      inspected++;
      const raw = msg.content.toString();
      const meta = (() => { try { return JSON.parse(raw).metadata || {}; } catch { return {}; } })();
      if (meta.probe_id === probe) {
        found = { raw, payload: JSON.parse(raw) };
        clearTimeout(timer);
        ch.ack(msg);
        resolve();
      } else {
        ch.ack(msg);
      }
    }, { noAck: false });
  });

  await ch.close(); await conn.close();
  fs.writeFileSync(out, JSON.stringify({ found, inspected }));
})().catch(e => {
  require("fs").writeFileSync(process.env.RESULT_FILE, JSON.stringify({ error: e.message }));
});
' &
SNIFFER_PID=$!
```

> **Catatan**: Pendekatan ini mengharuskan Middleware mempublikasikan pesan ke exchange fanout baru alih-alih langsung ke antrean. Alternatif yang **lebih sederhana** dan **tidak memerlukan perubahan Middleware maupun RabbitMQ topology** adalah:

#### Alternatif Langkah (Rekomendasi Utama) — Matikan TX-Worker Sementara

Jika isolasi penuh diperlukan tanpa mengubah topologi RabbitMQ:

```bash
# Di awal skrip 03, matikan consumer TX-Worker sementara:
echo "   Menangguhkan TX-Worker consumer sementara..."
TX_PID=$(pgrep -f "tx-worker/src/index.js" || true)
if [ -n "$TX_PID" ]; then
  kill -STOP $TX_PID   # SIGSTOP: bekukan proses tanpa mematikan
  SUSPENDED=true
fi

# ... jalankan sniffer dan pengujian seperti biasa (kode asli) ...

# Di akhir skrip 03, hidupkan kembali TX-Worker:
if [ "${SUSPENDED:-}" = "true" ] && [ -n "$TX_PID" ]; then
  kill -CONT $TX_PID   # SIGCONT: lanjutkan proses
  echo "   TX-Worker consumer dilanjutkan."
fi
```

Keuntungan: Tidak ada perubahan kode Middleware, TX-Worker, maupun topologi RabbitMQ. Cukup ubah skrip pengujian.

#### Validasi Keberhasilan
- Jalankan ulang `03_zero_pii_leak.sh` saat TX-Worker aktif → sniffer menemukan pesan dengan `probe_id`.
- Seluruh asersi PII (uuid tidak bocor, userHash berformat HMAC, tidak ada field terlarang) → PASS.

---

## M-05: Variabel `BESU_CHAIN_ID` Belum Ada di `.env`

### Deskripsi Masalah
Chain ID aktual node Besu adalah `1337` (`0x539`), namun variabel `BESU_CHAIN_ID` belum dideklarasikan di file `.env`. Akibatnya:
- Sub-tes pada `00_prasyarat_dan_info.sh`: `[FAIL] Variabel BESU_CHAIN_ID kosong / tidak terdefinisi`
- `txBuilder.buildUnsignedTx()` melempar error: `BESU_CHAIN_ID is missing or invalid in environment variables.`

### Akar Penyebab
Kelalaian konfigurasi. Variabel tidak tercantum di `.env` meskipun `config.js` TX-Worker sudah membacanya (`process.env.BESU_CHAIN_ID`).

### Skenario Solusi

#### Langkah 1 — Tambahkan `BESU_CHAIN_ID` di `.env`

```ini
# Di bawah baris BESU_RPC_URL, tambahkan:
BESU_CHAIN_ID=1337
```

#### Langkah 2 — Verifikasi konsistensi dengan node aktual

```bash
# Konfirmasi Chain ID dari RPC Besu:
curl -s -X POST http://100.73.28.17:8545 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}'
# Harapan: {"jsonrpc":"2.0","id":1,"result":"0x539"}
# 0x539 = 1337 (desimal) → sesuai
```

#### Validasi Keberhasilan
- Jalankan ulang `00_prasyarat_dan_info.sh` → sub-tes `BESU_CHAIN_ID` berubah menjadi `[PASS]`.
- `txBuilder.buildUnsignedTx()` tidak lagi melempar error terkait `chainId`.
- Total sub-tes FAIL pada skenario 00 berkurang menjadi 1 (hanya `SMART_CONTRACT_ADDRESS` yang tersisa — masalah smart contract, di luar cakupan dokumen ini).

---

## M-06: Residu Nonce Dompet Lama pada Redis

### Deskripsi Masalah
Kunci hash Redis `ezsign:wallet_nonces` menyimpan **20 entri alamat** dompet, padahal `WALLET_POOL` saat ini hanya menggunakan **10 alamat aktif**. 10 alamat lainnya merupakan sisa running sebelumnya yang tidak pernah dibersihkan.

### Akar Penyebab
Skrip inisialisasi (`initializeNonceState` di `index.js`) hanya menambahkan/memperbarui entri untuk alamat di `WALLET_POOL`, tanpa menghapus entri yang sudah tidak relevan.

### Skenario Solusi

#### Langkah 1 — Tambahkan pembersihan entri tak relevan saat startup

Tambahkan logika pembersihan di `initializeNonceState()` pada `tx-worker/src/index.js`:

```javascript
async function initializeNonceState() {
  console.log('[Init] Starting Redis Nonce Calibration...');
  const pool = walletManager.getPool();

  if (pool.length === 0) {
    throw new Error('Wallet Pool is empty. Please check WALLET_POOL configuration.');
  }

  // --- PENAMBAHAN: Bersihkan entri dompet tak relevan ---
  const existingFields = await redisService.getAllNonceFields();
  const poolSet = new Set(pool.map(a => a.toLowerCase()));

  for (const field of existingFields) {
    if (!poolSet.has(field.toLowerCase())) {
      await redisService.removeNonce(field);
      console.log(`[Init] Removed stale wallet entry: ${field}`);
    }
  }
  // --- AKHIR PENAMBAHAN ---

  for (const walletAddress of pool) {
    try {
      const rpcNonce = await besuService.getTransactionCount(walletAddress);
      await redisService.setNonce(walletAddress, rpcNonce);
      console.log(`[Init] Wallet ${walletAddress} synchronized with nonce: ${rpcNonce}`);
    } catch (error) {
      console.error(`[Init] Failed to sync nonce for wallet ${walletAddress}`, error.message);
      throw error;
    }
  }
  console.log('[Init] Nonce Calibration Completed.');
}
```

#### Langkah 2 — Tambahkan method helper di `tx-worker/src/services/redis.js`

```javascript
/**
 * Mengambil seluruh field (alamat dompet) dari hash nonce.
 * @returns {Promise<string[]>} Daftar field yang tersimpan di Redis
 */
async getAllNonceFields() {
  await this.connect();
  return await this.client.hKeys(this.hashKey);
}

/**
 * Menghapus entri nonce dompet tertentu.
 * @param {string} walletAddress - Alamat yang akan dihapus
 */
async removeNonce(walletAddress) {
  await this.connect();
  await this.client.hDel(this.hashKey, walletAddress);
}
```

#### Langkah 3 — Tindakan pembersihan satu kali (opsional)

Untuk membersihkan residu yang sudah ada sekarang tanpa menunggu restart:

```bash
redis-cli HKEYS ezsign:wallet_nonces
# Bandingkan dengan WALLET_POOL di .env, lalu hapus yang tidak sesuai:
# redis-cli HDEL ezsign:wallet_nonces <alamat_lama_1> <alamat_lama_2> ...
```

#### Validasi Keberhasilan
- Restart TX-Worker → log menampilkan `[Init] Removed stale wallet entry: 0x...` untuk setiap alamat lama.
- `redis-cli HLEN ezsign:wallet_nonces` → mengembalikan `10` (bukan `20`).

---

## M-07: Mode In-Memory Menutupi Validasi Persistensi Basis Data

### Deskripsi Masalah
Variabel `ALLOW_IN_MEMORY_DB=true` pada `.env` menyebabkan Middleware menggunakan database in-memory alih-alih PostgreSQL sesungguhnya. Akibatnya, Skenario 04 (`04_persistensi_mapping.sh`) langkah 4 "Verifikasi langsung ke basis data" terlewati sepenuhnya:
```
[INFO] Mode in-memory aktif (ALLOW_IN_MEMORY_DB=true).
       Verifikasi baris identity_mappings dilewati.
```

Meskipun skrip lulus, **idempotensi penyimpanan pada PostgreSQL sebenarnya tidak tervalidasi**.

### Akar Penyebab
`ALLOW_IN_MEMORY_DB` dimaksudkan untuk pengembangan lokal tanpa PostgreSQL. Pengujian E2E seharusnya menguji persistensi nyata.

### Skenario Solusi

#### Opsi A — Gunakan PostgreSQL pada pengujian E2E (Rekomendasi)

##### Langkah 1 — Pastikan PostgreSQL aktif

```bash
# Periksa koneksi:
psql "postgres://postgres:password@localhost:5432/ezsign_db" -c "SELECT 1;"
```

##### Langkah 2 — Ubah `.env` untuk pengujian E2E

```ini
# Ubah:
ALLOW_IN_MEMORY_DB=false
# Pastikan DATABASE_URL valid:
DATABASE_URL=postgres://postgres:password@localhost:5432/ezsign_db
```

##### Langkah 3 — Pastikan tabel `identity_mappings` ada

```sql
CREATE TABLE IF NOT EXISTS identity_mappings (
  uuid        VARCHAR(255) PRIMARY KEY,
  user_hash   VARCHAR(66) NOT NULL,
  created_at  TIMESTAMP DEFAULT NOW()
);
```

#### Opsi B — Perkuat pengujian in-memory (Fallback)

Jika PostgreSQL tidak tersedia di lingkungan CI, perkuat skrip `04_persistensi_mapping.sh` agar tetap memvalidasi in-memory store:

```bash
# Tambahkan langkah 4 alternatif untuk mode in-memory:
if [ "${ALLOW_IN_MEMORY_DB}" = "true" ]; then
  echo "   [INFO] Mode in-memory aktif. Menguji via HTTP GET..."
  # Kirim request untuk uuid yang sama, pastikan userHash identik
  HASH_CHECK=$(curl -s -X POST "${BASE_URL}/api/v1/verify-identity" \
    -H "Content-Type: application/json" \
    -d "{\"uuid\":\"${UUID_MARKER}\",\"client_type\":\"web2\"}" \
    | grep -o '"userHash":"[^"]*"' | cut -d'"' -f4)

  if [ "$HASH_CHECK" = "$HASH_FIRST" ]; then
    echo "   [PASS] Hash konsisten setelah pengulangan (validasi in-memory)"
  else
    echo "   [FAIL] Hash tidak konsisten: $HASH_FIRST vs $HASH_CHECK"
    exit 1
  fi
fi
```

#### Validasi Keberhasilan
- **Opsi A**: Jalankan ulang `04_persistensi_mapping.sh` → Langkah 4 menampilkan `[PASS] Baris identity_mappings ditemukan di PostgreSQL`.
- **Opsi B**: Langkah 4 menampilkan `[PASS] Hash konsisten setelah pengulangan (validasi in-memory)` alih-alih hanya `[INFO]`.

---

## Urutan Pengerjaan yang Disarankan

```
┌─────────────────────────────────────────────────────────────────┐
│  Prioritas 1 (Blocker — menghentikan seluruh alur on-chain)    │
│                                                                 │
│  M-05  Tambahkan BESU_CHAIN_ID=1337 ke .env         [~1 menit] │
│  M-01  Perbaiki skema payload antrean                [~30 mnt]  │
│  M-02  Buat modul ABI Encoder                        [~1 jam]   │
│  M-03  Perbaiki antarmuka Vault KMS                  [~1 jam]   │
├─────────────────────────────────────────────────────────────────┤
│  Prioritas 2 (Kegagalan pengujian langsung)                     │
│                                                                 │
│  M-04  Perbaiki race condition pada skrip uji 03     [~30 mnt]  │
├─────────────────────────────────────────────────────────────────┤
│  Prioritas 3 (Kebersihan & kelengkapan)                         │
│                                                                 │
│  M-06  Bersihkan residu Redis                        [~20 mnt]  │
│  M-07  Validasi persistensi database                 [~30 mnt]  │
└─────────────────────────────────────────────────────────────────┘
```

Setelah seluruh perbaikan M-01 hingga M-07 diterapkan, jalankan ulang seluruh rangkaian pengujian:

```bash
bash test-e2e/run_all.sh
```

**Target**: 9/9 skenario **LULUS** (dengan asumsi Smart Contract sudah dideploy dan `SMART_CONTRACT_ADDRESS` terisi).
