# Milestone Perbaikan Sistem ezSign Core Domain

**Dokumen Acuan**: `RENCANA_PERBAIKAN_SISTEM_EZSIGN.md`  
**Sumber Analisis**: `LOG_SIMULASI_VERIFIKASI_WEB2_WEB3_2026-10-20.txt` & `test-e2e/simulasi_verifikasi_klien_web2_web3.js`  
**Target Arsitektur**: EIP-1967 Transparent Proxy Modular (`analisa-kontrak.md` & `ezsign_contracts_besu.json`)  
**Status**: DRAF EKSEKUSI TERSTRUKTUR  
**Tanggal**: 20 Oktober 2026  

---

## Daftar Isi

1. [Ikhtisar Eksekutif & Peta Jalan Milestone](#1-ikhtisar-eksekutif--peta-jalan-milestone)
   - [1.1 Matriks Pemetaan Masalah vs Milestone](#11-matriks-pemetaan-masalah-vs-milestone)
   - [1.2 Diagram Ketergantungan Antar Milestone (DAG)](#12-diagram-ketergantungan-antar-milestone-dag)
   - [1.3 Estimasi Alokasi Waktu & Prioritas](#13-estimasi-alokasi-waktu--prioritas)
2. [Milestone 1: Remediasi Penandatanganan KMS & Penegakan EIP-155 (P-01 & P-02)](#milestone-1-remediasi-penandatanganan-kms--penegakan-eip-155-p-01--p-02)
3. [Milestone 2: Rekonstruksi ABI Encoder & Integrasi EIP-712 Dual Signature (P-03)](#milestone-2-rekonstruksi-abi-encoder--integrasi-eip-712-dual-signature-p-03)
4. [Milestone 3: Tata Kelola Nonce, Rollback Otomatis & Pemulihan Gap (P-05)](#milestone-3-tata-kelola-nonce-rollback-otomatis--pemulihan-gap-p-05)
5. [Milestone 4: Saluran Konsumen Multi-Queue Web2 & Web3 (P-04)](#milestone-4-saluran-konsumen-multi-queue-web2--web3-p-04)
6. [Milestone 5: Remedi & Penegakan Integritas Test Suite E2E (P-06)](#milestone-5-remedi--penegakan-integritas-test-suite-e2e-p-06)
7. [Milestone 6: Validasi End-to-End Holistik, Uji Beban & Simulasi Forensik](#milestone-6-validasi-end-to-end-holistik-uji-beban--simulasi-forensik)
8. [Panduan Operasional & Checklist Eksekusi](#8-panduan-operasional--checklist-eksekusi)

---

## 1. Ikhtisar Eksekutif & Peta Jalan Milestone

Dokumen ini memecah seluruh temuan forensik dan rencana perbaikan pada `RENCANA_PERBAIKAN_SISTEM_EZSIGN.md` menjadi **6 Milestone Bertahap** yang terukur, modular, dan memiliki kriteria pengujian mandiri (*self-contained verification*).

Tujuan utama dari perbaikan ini adalah menyelesaikan **kegagalan total transaksi on-chain (0 transaksi sukses)** pada jaringan Hyperledger Besu QBFT (Chain ID: 1337) yang disebabkan oleh kombinasi limitasi plugin Vault KMS, inkonsistensi antarmuka smart contract, antrean tanpa konsumen, serta desinkronisasi nonce di Redis.

### 1.1 Matriks Pemetaan Masalah vs Milestone

| Kode Masalah | Deskripsi Akar Masalah | Dampak Sistem | Dituntaskan di |
| :--- | :--- | :--- | :--- |
| **P-01** | Plugin `vault-ethereum` menimpa `gasLimit` menjadi 21.000 dan `gasPrice` menjadi 10 | Besu menolak transaksi dengan error: `Intrinsic gas exceeds gas limit` | **Milestone 1** |
| **P-02** | Plugin `vault-ethereum` tidak menyertakan `chainId` (RLP encoding legacy, `v=27/28`) | Rawan replay attack, melanggar standar EIP-155 jaringan Besu | **Milestone 1** |
| **P-03** | Calldata memanggil `logSaved(string,string,uint256)` yang merupakan event, bukan fungsi mutatif | Transaksi REVERT di fallback contract (selector `0xa42d9267` tidak ada) | **Milestone 2** |
| **P-05** | Nonce Redis terus naik tanpa korelasi on-chain (drift 101+ vs 0 on-chain), GapResolver macet | Wallet nonce drift masif, seluruh transaksi antrean berikutnya tertahan | **Milestone 3** |
| **P-04** | Antrean `web3_ready_queue` memiliki 0 konsumen pada TX-Worker | Seluruh payload verifikasi Web3 mengendap permanen di RabbitMQ | **Milestone 4** |
| **P-06** | Skrip E2E (`00`, `05`, `07`, `08`) hardcoded `exit 0` dan tidak memverifikasi receipt/DLQ | False positive: suite melaporkan 9/9 PASS padahal 0 transaksi on-chain | **Milestone 5** |
| **Semua** | Ketiadaan bukti eksekusi transaksi audit mined end-to-end | Kegagalan SLA & integritas log pembuktian digital ezSign | **Milestone 6** |

---

### 1.2 Diagram Ketergantungan Antar Milestone (DAG)

```
┌────────────────────────────────────────────────────────┐
│  Milestone 1: Remediasi Penandatanganan KMS & EIP-155  │
│  (Mengatasi override gasLimit/gasPrice/chainId)        │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│  Milestone 2: Rekonstruksi ABI & Dual Signature EIP-712│
│  (Memanggil recordVerification, verifikasi signature)  │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│  Milestone 3: Tata Kelola Nonce & Pemulihan Drift      │
│  (Reset skrip, rollback otomatis saat kegagalan)       │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│  Milestone 4: Saluran Konsumen Multi-Queue Web2 & Web3 │
│  (Aktifkan konsumsi paralel web3_ready_queue)          │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│  Milestone 5: Remedi & Penegakan Integritas Test Suite │
│  (Perbaikan exit code 00, 05, 07, 08 + cek DLQ & mined)│
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│  Milestone 6: Validasi End-to-End & Forensik Holistik  │
│  (Simulasi Web2/Web3, 9/9 E2E lulus riil, audit on-chain)
└────────────────────────────────────────────────────────┘
```

---

### 1.3 Estimasi Alokasi Waktu & Prioritas

| Milestone | Tingkat Prioritas | Estimasi Pengerjaan | Modul Utama yang Terkena |
| :--- | :---: | :---: | :--- |
| **Milestone 1** | **P0 - Blocker** | 2 – 3 Jam | `tx-worker/src/services/vault.js`, `core/txBuilder.js` |
| **Milestone 2** | **P0 - Blocker** | 3 – 4 Jam | `tx-worker/src/core/abiEncoder.js`, `config.js`, `.env` |
| **Milestone 3** | **P1 - Kritis** | 2 Jam | `tx-worker/src/services/redis.js`, `scripts/reset-nonce.js` |
| **Milestone 4** | **P1 - Fungsional** | 1 – 2 Jam | `tx-worker/src/services/rabbitmq.js`, `index.js` |
| **Milestone 5** | **P2 - Pengujian** | 1 – 2 Jam | `test-e2e/*.sh` (`00`, `05`, `07`, `08`) |
| **Milestone 6** | **P0 - Rilis/QA** | 2 Jam | Pengujian terintegrasi penuh |
| **TOTAL** | — | **11 – 15 Jam** | Lingkungan ezSign Core Domain |

---

## Milestone 1: Remediasi Penandatanganan KMS & Penegakan EIP-155 (P-01 & P-02)

### 1. Deskripsi & Sasaran
Menghentikan perilaku penimpaan (*override*) parameter `gasLimit` dan `gasPrice` oleh plugin `vault-ethereum` v0.3.0 serta menegakkan penyertaan `chainId: 1337` (EIP-155) pada transaksi RLP yang dihasilkan.

### 2. Ruang Lingkup Pekerjaan (Tasks)
- [x] **M1.1**: Implementasi penandatanganan transaksi berbasis `ethers.Wallet` di `tx-worker/src/services/vault.js` menggunakan private key yang diekstrak dari Vault KMS via API akun/export atau cached keys.
- [x] **M1.2**: Penambahan fallback penandatanganan: jika export dinonaktifkan di Vault, lakukan penandatanganan hash mentah (raw digest signing) via endpoint `/sign` generik Vault.
- [x] **M1.3**: Memastikan RLP yang dihasilkan menyertakan nilai eksplisit:
  - `gasLimit`: `500000` (`0x7a120`)
  - `gasPrice`: `0` (`0x0`)
  - `chainId`: `1337` (`0x539`)
- [x] **M1.4**: Penyesuaian `tx-worker/src/jobs/gapResolver.js` agar pembuatan transaksi kosong (*empty tx*) menggunakan metode penandatanganan lokal yang baru.

### 3. Berkas yang Diubah / Ditambahkan
- `tx-worker/src/services/vault.js` (Perombakan total metode `signTransaction`)
- `tx-worker/src/config.js` (Opsi konfigurasi mode tanda tangan `vault.signMode`)
- `tx-worker/src/jobs/gapResolver.js` (Gunakan penandatanganan lokal yang konsisten)

### 4. Kriteria Keberhasilan (Definition of Done)
1. Objek RLP yang dihasilkan ketika di-decode menggunakan `ethers.Transaction.from(signedTx)` membuktikan:
   - `gasLimit.toString() === '500000'`
   - `gasPrice.toString() === '0'`
   - `chainId.toString() === '1337'`
2. Tidak ada lagi error Besu `Intrinsic gas exceeds gas limit` saat transaksi disiarkan.
3. Transaksi legacy tanpa EIP-155 (`v=27/28`) tidak lagi diterbitkan.

### 5. Prosedur Uji Mandiri (CLI Validation)
```bash
node -e "
  const vault = require('./tx-worker/src/services/vault');
  const { ethers } = require('ethers');
  require('dotenv').config();

  (async () => {
    const wallet = process.env.WALLET_POOL.split(',')[0].trim();
    const mockTx = {
      to: '0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8',
      data: '0x',
      nonce: 0,
      gasLimit: 500000,
      gasPrice: 0,
      chainId: 1337
    };
    const signed = await vault.signTransaction(wallet, mockTx);
    const parsed = ethers.Transaction.from(signed);
    console.log('[M1 Test] gasLimit :', parsed.gasLimit.toString(), '(Ekspektasi: 500000)');
    console.log('[M1 Test] gasPrice  :', parsed.gasPrice.toString(), '(Ekspektasi: 0)');
    console.log('[M1 Test] chainId   :', parsed.chainId.toString(), '(Ekspektasi: 1337)');
    if (parsed.gasLimit == 500000n && parsed.gasPrice == 0n && parsed.chainId == 1337n) {
      console.log('>>> M1 VALIDATION PASSED <<<');
      process.exit(0);
    } else {
      console.error('>>> M1 VALIDATION FAILED <<<');
      process.exit(1);
    }
  })();
"
```

---

## Milestone 2: Rekonstruksi ABI Encoder & Integrasi EIP-712 Dual Signature (P-03)

### 1. Deskripsi & Sasaran
Menyelaraskan calldata yang dibentuk oleh TX-Worker dengan antarmuka smart contract `EzSignLoggingLogicV1` (melalui proxy `EzSignLoggingProxy` di alamat `0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8`). Mengganti fungsi fiktif `logSaved(string,string,uint256)` dengan pemanggilan fungsi mutatif on-chain:
```solidity
function recordVerification(
    VerificationPayload calldata payload,
    bytes calldata clientSignature,
    bytes calldata guarantorSignature
) external returns (bytes32 auditId);
```
Sekaligus mengimplementasikan penandatanganan EIP-712 Typed Data oleh Guarantor berizin.

### 2. Ruang Lingkup Pekerjaan (Tasks)
- [x] **M2.1**: Tulis ulang modul `tx-worker/src/core/abiEncoder.js` untuk mengonstruksi tuple struct `VerificationPayload`:
  - `userHash` (`bytes32`)
  - `dataHash` (`bytes32`)
  - `nonce` (`uint256` - anti-replay on-chain)
  - `expiryTimestamp` (`uint256`)
  - `guarantor` (`address`)
- [x] **M2.2**: Implementasi komputasi EIP-712 Domain Separator & Struct Hash di `abiEncoder.js` yang identik 100% dengan implementasi `SignatureValidator.sol` di smart contract.
- [x] **M2.3**: Integrasi penandatanganan otomatis sisi Guarantor (`guarantorSignature`) menggunakan `GUARANTOR_PRIVATE_KEY` terhadap EIP-712 digest.
- [x] **M2.4**: Pembaruan `tx-worker/src/config.js` untuk menyertakan ABI lengkap `recordVerification` dan `recordVerificationBatch`, serta variabel konfigurasi penjamin.
- [x] **M2.5**: Pembaruan parameter alur pemrosesan di `tx-worker/src/index.js` untuk mengekstrak metadata dokumen, menghitung `dataHash`, dan menyusun `recordVerification`.
- [x] **M2.6**: Menambahkan variabel lingkungan penjamin di `.env` dan `.env.example`:
  - `GUARANTOR_ADDRESS`
  - `GUARANTOR_PRIVATE_KEY`
  - `CONTRACT_NAME=EzSignLogging`
  - `CONTRACT_VERSION=1.0.0`

### 3. Berkas yang Diubah / Ditambahkan
- `tx-worker/src/core/abiEncoder.js` (Tulis ulang total)
- `tx-worker/src/config.js` (Pembaruan entri `abi`)
- `tx-worker/src/index.js` (Integrasi `encodeRecordVerification`)
- `.env` & `.env.example` (Penambahan konfigurasi Guarantor dan Contract Name/Version)

### 4. Kriteria Keberhasilan (Definition of Done)
1. 4-byte selector pertama dari calldata yang dihasilkan adalah `0x3726ace7` (selector resmi `recordVerification((bytes32,bytes32,uint256,uint256,address),bytes,bytes)`).
2. Selector fiktif `0xa42d9267` (`logSaved`) tidak lagi diproduksi oleh TX-Worker.
3. Transaksi lolos validasi `SignatureValidator.sol` di node Besu tanpa revert `SV_SignatureMismatch` atau `SV_InvalidSignatureLength`.
4. Event `LogSaved` berhasil terpancar (*emitted*) pada receipt transaksi di Besu.

### 5. Prosedur Uji Mandiri (CLI Validation)
```bash
node -e "
  require('dotenv').config();
  const abiEncoder = require('./tx-worker/src/core/abiEncoder');
  const { ethers } = require('ethers');

  (async () => {
    const dummyClientWallet = ethers.Wallet.createRandom();
    const userHash = ethers.keccak256(ethers.toUtf8Bytes('user-test-123'));
    const dataHash = ethers.keccak256(ethers.toUtf8Bytes('data-doc-test'));
    const dummyClientSig = await dummyClientWallet.signMessage(ethers.getBytes(dataHash));

    const calldata = await abiEncoder.encodeRecordVerification({
      userHash,
      dataHash,
      nonce: 1,
      expiryTimestamp: Math.floor(Date.now() / 1000) + 3600,
      guarantorAddress: process.env.GUARANTOR_ADDRESS || dummyClientWallet.address,
      clientSignature: dummyClientSig,
      chainId: 1337,
      contractAddress: process.env.SMART_CONTRACT_ADDRESS
    });

    const selector = calldata.slice(0, 10);
    console.log('[M2 Test] Selector yang dihasilkan:', selector);
    console.log('[M2 Test] Ekspektasi Selector     : 0x3726ace7');

    if (selector.toLowerCase() === '0x3726ace7') {
      console.log('>>> M2 VALIDATION PASSED <<<');
      process.exit(0);
    } else {
      console.error('>>> M2 VALIDATION FAILED: Selector tidak sesuai!');
      process.exit(1);
    }
  })();
"
```

---

## Milestone 3: Tata Kelola Nonce, Rollback Otomatis & Pemulihan Gap (P-05)

### 1. Deskripsi & Sasaran
Menuntaskan anomali *nonce drift* masif (Redis berada pada angka 101+, sedangkan on-chain masih 0). Mengimplementasikan mekanisme rollback atomik saat terjadi kegagalan mutlak (*absolute failure*), serta menyediakan skrip pemulihan darurat untuk sinkronisasi paksa antara Redis dan status on-chain Besu RPC.

### 2. Ruang Lingkup Pekerjaan (Tasks)
- [x] **M3.1**: Pembuatan skrip operasional darurat `scripts/reset-nonce.js` yang melakukan iterasi seluruh dompet di `WALLET_POOL`, membaca `eth_getTransactionCount` on-chain, dan menimpa nilai di Redis hash `ezsign:wallet_nonces`.
- [x] **M3.2**: Penambahan metode `decrementNonce(walletAddress)` di `tx-worker/src/services/redis.js` menggunakan perintah atomik `HINCRBY key field -1`.
- [x] **M3.3**: Pembaruan blok penanganan error pada `processMessage()` di `tx-worker/src/index.js`: jika transaksi gagal mutlak (bukan transient network timeout), eksekusi `redisService.decrementNonce()` sebelum melakukan NACK pesan ke DLQ.
- [x] **M3.4**: Sinkronisasi ulang logika `tx-worker/src/jobs/gapResolver.js` agar memantau dan memperbaiki gap nonce menggunakan penandatanganan transaksi yang valid dari Milestone 1.

### 3. Berkas yang Diubah / Ditambahkan
- `scripts/reset-nonce.js` (Berkas baru)
- `tx-worker/src/services/redis.js` (Metode `decrementNonce`)
- `tx-worker/src/index.js` (Mekanisme rollback pada blok catch error)
- `tx-worker/src/jobs/gapResolver.js` (Integrasi penandatanganan valid)

### 4. Kriteria Keberhasilan (Definition of Done)
1. Skrip `scripts/reset-nonce.js` berhasil mengeksekusi reset seluruh 10 wallet ke status on-chain riil tanpa error koneksi.
2. Saat terjadi penolakan transaksi yang disengaja (uji error handling), nonce Redis tidak melompat (*drift = 0*).
3. Nonce Redis selalu presisi selaras dengan `eth_getTransactionCount(wallet, 'latest')`.

### 5. Prosedur Uji Mandiri (CLI Validation)
```bash
# 1. Jalankan skrip reset nonce
node scripts/reset-nonce.js

# 2. Verifikasi keselarasan nonce antara Redis dan On-Chain RPC
node -e "
  require('dotenv').config();
  const redis = require('redis');
  const axios = require('axios');

  (async () => {
    const rClient = redis.createClient({ url: process.env.REDIS_URL });
    await rClient.connect();
    const pool = process.env.WALLET_POOL.split(',').map(w => w.trim()).filter(Boolean);

    let driftDetected = false;
    for (const w of pool) {
      const redisNonce = parseInt(await rClient.hGet('ezsign:wallet_nonces', w) || '0', 10);
      const res = await axios.post(process.env.BESU_RPC_URL, {
        jsonrpc: '2.0', method: 'eth_getTransactionCount', params: [w, 'latest'], id: 1
      });
      const onChainNonce = parseInt(res.data.result, 16);
      console.log(\`Dompet \${w.slice(0, 10)}... | Redis: \${redisNonce} | On-Chain: \${onChainNonce}\`);
      if (redisNonce !== onChainNonce) driftDetected = true;
    }
    await rClient.quit();

    if (!driftDetected) {
      console.log('>>> M3 VALIDATION PASSED: Nonce Redis dan On-Chain Sinkron (Drift = 0) <<<');
      process.exit(0);
    } else {
      console.error('>>> M3 VALIDATION FAILED: Terdapat Nonce Drift! <<<');
      process.exit(1);
    }
  })();
"
```

---

## Milestone 4: Saluran Konsumen Multi-Queue Web2 & Web3 (P-04)

### 1. Deskripsi & Sasaran
Menyelesaikan masalah jalur buntu (*dead end*) pada antrean `web3_ready_queue`. Menjadikan TX-Worker mampu mengonsumsi pesan secara paralel dari beberapa antrean (`web2_pending_signature_queue` dan `web3_ready_queue`) dengan mempertahankan aturan Strict FIFO (`prefetch: 1`).

### 2. Ruang Lingkup Pekerjaan (Tasks)
- [x] **M4.1**: Pembaruan modul `tx-worker/src/services/rabbitmq.js` untuk menyediakan metode `consumeMultiple(queueNames, handler)` yang menginisialisasi consumer pada masing-masing antrean secara independen.
- [x] **M4.2**: Pembaruan `tx-worker/src/config.js` untuk mendukung daftar antrean jamak melalui variabel lingkungan `RABBITMQ_TX_QUEUES` (dengan fallback backward-compatible ke `RABBITMQ_TX_QUEUE`).
- [x] **M4.3**: Penyesuaian `startWorker()` pada `tx-worker/src/index.js` agar memanggil konsumsi multi-queue saat startup.
- [x] **M4.4**: Penambahan dan penyelarasan format payload Web3 di `processMessage()` agar payload yang membawa signature klien Web3 dapat langsung diproses ke tahap ABI encoding tanpa hambatan.

### 3. Berkas yang Diubah / Ditambahkan
- `tx-worker/src/services/rabbitmq.js` (Metode `consumeMultiple`)
- `tx-worker/src/config.js` (Konfigurasi array `rabbitmq.queues`)
- `tx-worker/src/index.js` (Konsumsi multi-antrean & handling payload Web3)
- `.env` & `.env.example` (Definisi `RABBITMQ_TX_QUEUES=web2_pending_signature_queue,web3_ready_queue`)

### 4. Kriteria Keberhasilan (Definition of Done)
1. Consumer count pada `web3_ready_queue` berubah dari **0** menjadi **>= 1**.
2. Pesan yang dikirim oleh Middleware untuk klien tipe Web3 tidak lagi mengendap di RabbitMQ.
3. Seluruh pesan Web3 terproses dan menghasilkan transaksi on-chain yang valid di Besu.

### 5. Prosedur Uji Mandiri (CLI Validation)
```bash
node -e "
  require('dotenv').config();
  const amqp = require('amqplib');

  (async () => {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
    const ch = await conn.createChannel();
    const qWeb2 = await ch.checkQueue('web2_pending_signature_queue');
    const qWeb3 = await ch.checkQueue('web3_ready_queue');
    await conn.close();

    console.log('[M4 Test] web2_pending_signature_queue Consumer Count:', qWeb2.consumerCount);
    console.log('[M4 Test] web3_ready_queue             Consumer Count:', qWeb3.consumerCount);

    if (qWeb2.consumerCount >= 1 && qWeb3.consumerCount >= 1) {
      console.log('>>> M4 VALIDATION PASSED: Seluruh antrean memiliki consumer aktif <<<');
      process.exit(0);
    } else {
      console.error('>>> M4 VALIDATION FAILED: Masih ada antrean tanpa consumer! <<<');
      process.exit(1);
    }
  })();
"
```

---

## Milestone 5: Remedi & Penegakan Integritas Test Suite E2E (P-06)

### 1. Deskripsi & Sasaran
Menghapus seluruh anomali *false positive* pada berkas skrip otomasi pengujian end-to-end (`test-e2e/*.sh`). Memastikan suite pengujian menghasilkan exit status `1` (GAGAL) apabila terjadi anomali downstream, pesan menumpuk di DLQ, atau transaksi tidak tertambang on-chain.

### 2. Ruang Lingkup Pekerjaan (Tasks)
- [x] **M5.1**: Perbaikan `test-e2e/00_prasyarat_dan_info.sh`:
  - Hapus hardcoded `exit 0` di baris akhir.
  - Terapkan evaluasi: `[ "$FAIL" -eq 0 ] && exit 0 || exit 1`.
- [x] **M5.2**: Perbaikan `test-e2e/05_rantai_middleware_txworker.sh`:
  - Tambahkan inspeksi Dead Letter Queue (`dlq` atau `web2_pending_signature_queue_dlq`).
  - Hentikan pengujian dengan `exit 1` bila ditemukan pesan gagal di DLQ atau antrean menumpuk.
- [x] **M5.3**: Perbaikan `test-e2e/07_end_to_end_onchain.sh`:
  - Tambahkan pengecekan eksplisit terhadap mined transaction receipt pada blok Besu.
  - Berikan perintah tegas `exit 1` jika `TX_FOUND` sama dengan 0 (tidak ada transaksi yang masuk blok).
- [x] **M5.4**: Perbaikan `test-e2e/08_beban_konkuren.sh`:
  - Jangan hanya mengecek HTTP status code 202 di Middleware.
  - Tambahkan verifikasi downstream: tunggu proses TX-Worker selesai dan pastikan tidak ada pesan yang dialihkan ke DLQ akibat kegagalan injeksi.

### 3. Berkas yang Diubah / Ditambahkan
- `test-e2e/00_prasyarat_dan_info.sh`
- `test-e2e/05_rantai_middleware_txworker.sh`
- `test-e2e/07_end_to_end_onchain.sh`
- `test-e2e/08_beban_konkuren.sh`

### 4. Kriteria Keberhasilan (Definition of Done)
1. Jika terjadi kesalahan sistem di backend, skrip pengujian E2E berhenti dengan kode keluar non-nol (`exit 1`).
2. Tidak ada skrip yang melaporkan status `[PASS]` / `LULUS` jika tidak ada transaksi riil yang masuk ke blockchain.
3. Runner `./test-e2e/run_all.sh` mencerminkan kondisi kesehatan domain yang akurat.

### 5. Prosedur Uji Mandiri (CLI Validation)
```bash
# Uji coba skrip 00
./test-e2e/00_prasyarat_dan_info.sh
echo "Exit code 00: $?"

# Uji coba skrip 07 (harus exit 0 HANYA jika tx on-chain benar-benar ada)
./test-e2e/07_end_to_end_onchain.sh
echo "Exit code 07: $?"
```

---

## Milestone 6: Validasi End-to-End Holistik, Uji Beban & Simulasi Forensik

### 1. Deskripsi & Sasaran
Melakukan eksekusi simulasi pengujian menyeluruh pasca-implementasi Milestone 1 hingga 5. Membuktikan bahwa seluruh transaksi klien Web2 dan Web3 berhasil diinjeksi, dieksekusi, dan dicatat permanen dalam blockchain Hyperledger Besu tanpa kegagalan atau drift.

### 2. Ruang Lingkup Pekerjaan (Tasks)
- [x] **M6.1**: Bersihkan antrean RabbitMQ yang stale dan jalankan `node scripts/reset-nonce.js`.
- [x] **M6.2**: Restart seluruh proses latar belakang:
  - Middleware Fastify (:3000)
  - TX-Worker Daemon
- [x] **M6.3**: Eksekusi uji tunggal alur verifikasi identitas:
  - 1 x Transaksi Web2 melalui HTTP endpoint `/api/v1/verify-identity`
  - 1 x Transaksi Web3 melalui HTTP endpoint `/api/v1/verify-identity`
- [x] **M6.4**: Eksekusi penuh suite pengujian end-to-end:
  - `./test-e2e/run_all.sh` (Memastikan seluruh 9 dari 9 pengujian LULUS riil).
- [x] **M6.5**: Eksekusi skrip forensik simulasi verifikasi:
  - `node test-e2e/simulasi_verifikasi_klien_web2_web3.js`
- [x] **M6.6**: Verifikasi data on-chain Besu RPC:
  - Pengecekan event `LogSaved` pada receipt transaksi.
  - Pemeriksaan `totalAuditsRecorded()` pada smart contract proxy.
  - Konfirmasi `nonce on-chain == nonce Redis` (Drift = 0).

### 3. Berkas yang Diubah / Dihasilkan
- `LOG_SIMULASI_VERIFIKASI_WEB2_WEB3_POST_FIX.txt` (Log hasil simulasi baru)
- `LAPORAN_PENYELESAIAN_PERBAIKAN_EZSIGN.md` (Laporan akhir penutupan insiden)

### 4. Kriteria Keberhasilan (Definition of Done)
1. **Transaksi On-Chain Sukses**: `totalAuditTransactionsMined > 0` (100% transaksi teruji masuk blok).
2. **Besu Intrinsic Gas**: Error `Intrinsic gas exceeds gas limit` bernilai **0**.
3. **Contract Revert**: Error fallback / unrecognized selector bernilai **0**.
4. **Consumer Antrean**: `web3_ready_queue` memiliki consumer aktif dan 0 backlog tak tertangani.
5. **Nonce Consistency**: Drift antara Redis dan On-Chain adalah **0** pada seluruh 10 dompet pool.
6. **E2E Suite**: `./test-e2e/run_all.sh` menghasilkan **9 Lulus, 0 Gagal** dengan status jujur.

### 5. Prosedur Uji Mandiri (CLI Validation)
```bash
# 1. Jalankan runner lengkap
./test-e2e/run_all.sh

# 2. Jalankan simulasi forensik
node test-e2e/simulasi_verifikasi_klien_web2_web3.js

# 3. Evaluasi metrik on-chain
node -e "
  require('dotenv').config();
  const { ethers } = require('ethers');
  const provider = new ethers.JsonRpcProvider(process.env.BESU_RPC_URL);
  const abi = ['function totalAuditsRecorded() external view returns (uint256)'];
  const contract = new ethers.Contract(process.env.SMART_CONTRACT_ADDRESS, abi, provider);

  (async () => {
    const total = await contract.totalAuditsRecorded();
    console.log('Total Audit Berhasil Tercatat On-Chain:', total.toString());
    if (total > 0n) {
      console.log('>>> MILESTONE 6 & SYSTEM REPAIR VERIFIED SUCCESSFUL <<<');
      process.exit(0);
    } else {
      console.error('>>> VERIFIKASI GAGAL: Tidak ada catatan audit on-chain! <<<');
      process.exit(1);
    }
  })();
"
```

---

## 8. Panduan Operasional & Checklist Eksekusi

Gunakan checklist interaktif di bawah ini selama pengerjaan implementasi berlangsung:

```markdown
### Milestone 1: KMS & EIP-155
- [x] Implementasi signTransaction lokal di tx-worker/src/services/vault.js
- [x] Konfigurasi parameter gasLimit=500000, gasPrice=0, chainId=1337
- [x] Penyesuaian gapResolver.js
- [x] Uji mandiri M1 lulus

### Milestone 2: ABI Encoder & EIP-712
- [x] Tulis ulang tx-worker/src/core/abiEncoder.js dengan recordVerification
- [x] Implementasi kalkulasi EIP-712 Domain Separator & Struct Hash
- [x] Implementasi Guarantor signature generator
- [x] Update tx-worker/src/config.js dan .env (GUARANTOR_*)
- [x] Uji mandiri M2 lulus (Selector 0x3726ace7)

### Milestone 3: Nonce State & Rollback
- [x] Buat skrip scripts/reset-nonce.js
- [x] Tambahkan decrementNonce di redis.js
- [x] Implementasi rollback nonce saat absolute failure di index.js
- [x] Eksekusi reset nonce pertama kali
- [x] Uji mandiri M3 lulus (Drift = 0)

### Milestone 4: Multi-Queue Consumer
- [x] Tambahkan consumeMultiple di rabbitmq.js
- [x] Perbarui rabbitmq.queues di config.js & .env
- [x] Pasang consumer multi-queue di index.js
- [x] Uji mandiri M4 lulus (web3_ready_queue consumer >= 1)

### Milestone 5: E2E Test Suite Integrity
- [x] Hapus hardcoded exit 0 di test-e2e/00_prasyarat_dan_info.sh
- [x] Tambah cek DLQ di test-e2e/05_rantai_middleware_txworker.sh
- [x] Tambah exit 1 saat tx nihil di test-e2e/07_end_to_end_onchain.sh
- [x] Verifikasi downstream di test-e2e/08_beban_konkuren.sh
- [x] Uji mandiri M5 lulus

### Milestone 6: Holistic System Validation
- [x] Restart Middleware & TX-Worker
- [x] Uji transaksi manual Web2 & Web3
- [x] Eksekusi ./test-e2e/run_all.sh (9/9 LULUS)
- [x] Eksekusi node test-e2e/simulasi_verifikasi_klien_web2_web3.js
- [x] Konfirmasi totalAuditsRecorded() > 0 dan event LogSaved terpancar
```

---

### Prosedur Rollback Darurat (Emergency Rollback)
Bila dalam fase implementasi terjadi anomali tak terduga pada salah satu komponen:
1. **Rollback Nonce**: Jalankan `node scripts/reset-nonce.js` untuk mengembalikan counter state Redis ke blok on-chain Besu.
2. **RabbitMQ Purge**: Bersihkan antrean tercemar dengan `rabbitmqadmin purge queue name=web2_pending_signature_queue` dan `rabbitmqadmin purge queue name=web3_ready_queue`.
3. **Revert Git**: Gunakan `git checkout HEAD -- tx-worker/` untuk mengembalikan modul worker ke kondisi awal sebelum perbaikan diterapkan jika diperlukan investigasi ulang.
