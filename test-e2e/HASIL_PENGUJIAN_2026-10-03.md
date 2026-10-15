# Laporan Pengujian End-to-End dan Analisis Kekurangan Sistem
**ezSign Core Domain: Middleware -> RabbitMQ -> TX-Worker -> Vault KMS -> Hyperledger Besu**

- **Tanggal Pengujian**: 2026-10-03 (05:02:32 - 05:03:24 UTC)
- **Status Keseluruhan**: 9 Skenario (**7 LULUS**, **2 GAGAL**) — `EXIT=1`
- **Metode Eksekusi**: Runner otomatis `bash test-e2e/run_all.sh` dengan seluruh sistem aktif berjalan.
- **Berkas Log Mentah**: `test-e2e/HASIL_PENGUJIAN_2026-10-03.log`

---

## 1. Status Penyalaan Sistem via npm

Sistem dinyalakan menggunakan skrip yang tertera pada `package.json`:

```bash
# Menyalakan Middleware
npm run start:middleware  # node middleware/index.js (PID: 1435446)

# Menyalakan TX-Worker
npm run start:tx-worker    # node tx-worker/src/index.js (PID: 1437999)
```

### Kondisi Layanan Aktif:
- **Middleware**: Fastify berjalan pada `http://0.0.0.0:3000`, terhubung ke RabbitMQ dan mode database in-memory.
- **TX-Worker**: Berjalan di latar belakang, berhasil melakukan sinkronisasi kalibrasi nonce awal untuk 10 dompet dari RPC Besu ke Redis, menyalakan cron Gap Resolver, dan mendengarkan antrean `web2_pending_signature_queue` dengan mode Strict FIFO (`prefetch=1`).
- **Infrastruktur Pendukung**:
  - **RabbitMQ**: `amqp://localhost:5672`
  - **Redis**: `redis://localhost:6379`
  - **HashiCorp Vault**: `http://127.0.0.1:8200` (engine `ethereum` aktif dengan 10 akun)
  - **Hyperledger Besu**: `http://100.73.28.17:8545` (Chain ID `1337` / `0x539`)

---

## 2. Ringkasan Hasil Pengujian

| No | Skrip Pengujian | Status | Rincian |
| :--- | :--- | :---: | :--- |
| 00 | `00_prasyarat_dan_info.sh` | **LULUS** | 12 PASS, 2 FAIL (`SMART_CONTRACT_ADDRESS` & `BESU_CHAIN_ID` belum disetel di `.env`) |
| 01 | `01_uji_crypto.sh` | **LULUS** | 6/6 PASS (HMAC deterministik, format hash `0x`+64 hex, simulated signature 65-byte `v=1b`) |
| 02 | `02_validasi_skema_http.sh` | **LULUS** | 8/8 PASS (Gerbang validasi Ajv: 4 negatif HTTP 400, 2 positif HTTP 202, 2 correlation ID) |
| 03 | `03_zero_pii_leak.sh` | **GAGAL** | Sniffer timeout; pesan diambil instan oleh TX-Worker lalu di-NACK ke DLQ |
| 04 | `04_persistensi_mapping.sh` | **LULUS** | 3 PASS, 1 INFO (Upsert idempoten lolos, verifikasi SQL terlewati karena `ALLOW_IN_MEMORY_DB=true`) |
| 05 | `05_rantai_middleware_txworker.sh` | **LULUS** | Antrean terkonsumsi (0 pesan menumpuk di `web2_pending_signature_queue`) |
| 06 | `06_txworker_nonce_kms.sh` | **GAGAL** | 7 PASS, 1 FAIL (`TxBuilder` gagal karena `SMART_CONTRACT_ADDRESS` bernilai placeholder) |
| 07 | `07_end_to_end_onchain.sh` | **LULUS** | Tahap 1-3 PASS; Tahap 4-5 peringatan (0 transaksi masuk on-chain dari wallet pool) |
| 08 | `08_beban_konkuren.sh` | **LULUS** | 1.000 request, 0% error, latensi rata-rata 14,2 ms (Throughput 1.824,8 req/s) |

---

## 3. Analisis Hasil: Berhasil vs Gagal

### A. Pengujian Berhasil

1. **Unit Kriptografi (`01_uji_crypto.sh`)**:
   - `generateUserHash` konsisten deterministik dan tahan tabrakan.
   - Format hash heksadesimal 32-byte (`0x` + 64 hex = 66 karakter).
   - Format simulated signature 65-byte (`0x` + 130 hex = 132 karakter) dengan byte recovery `v = 0x1b` (27).

2. **Gerbang Masuk HTTP (`02_validasi_skema_http.sh`)**:
   - Skema validasi Ajv menolak seluruh format payload ilegal seketika (fail-fast HTTP 400).
   - Payload Web2 dan Web3 valid diterima dengan status HTTP 202 Accepted.
   - Header `x-correlation-id` dipropagasikan secara utuh dari request ke response.

3. **Persistensi Mapping (`04_persistensi_mapping.sh`)**:
   - Tidak ada duplikasi kunci ataupun kegagalan saat mendaftarkan UUID yang sama berulang kali (idempoten).

4. **Konektivitas Antrean (`05_rantai_middleware_txworker.sh`)**:
   - Penyelarasan nama antrean bersama ke `web2_pending_signature_queue` terbukti berhasil menghubungkan produsen Middleware dengan konsumen TX-Worker. 5 pesan uji langsung ditarik dari antrean.

5. **Uji Beban Konkuren (`08_beban_konkuren.sh`)**:
   - Melampaui batas SLA (FUN-01): latensi rata-rata 14,2 ms (jauh di bawah batas 500 ms) dengan throughput 1.824,8 req/s tanpa ada request gagal (error rate 0,00%).

---

### B. Pengujian Gagal & Akar Masalah

#### 1. Skenario 03: `03_zero_pii_leak.sh` (GAGAL)
- **Keluaran**: `[FAIL] Payload dengan probe_id tidak ditemukan (diperiksa 0 pesan)`
- **Akar Masalah**:
  - Skrip pengujian menjalankan sniffer di latar belakang menggunakan polling `ch.get()` pada `web2_pending_signature_queue`.
  - Sementara itu, TX-Worker aktif berjalan dengan AMQP push consumer `ch.consume()`.
  - Ketika Middleware mengirim payload ke RabbitMQ, broker langsung mendistribusikan pesan ke TX-Worker dalam hitungan < 1 milidetik.
  - TX-Worker menemukan field `encodedData` tidak ada, sehingga memanggil `nack(msg, false)` (buang pesan ke DLQ).
  - Akibatnya pesan langsung lenyap dari antrean sebelum sniffer polling sempat memeriksanya.

#### 2. Skenario 06: `06_txworker_nonce_kms.sh` (GAGAL)
- **Keluaran**: `[FAIL] Tx Builder gagal: SMART_CONTRACT_ADDRESS is missing in environment variables.`
- **Akar Masalah**:
  - Nilai `SMART_CONTRACT_ADDRESS` pada `.env` masih berupa `<ALAMAT_KONTRAK_YANG_SUDAH_DIDEPLOY>`.
  - Skrip parser `_load_env.sh` mengosongkan format `<...>`, sehingga variabel bernilai string kosong `""`.
  - `txBuilder.buildUnsignedTx` memvalidasi keberadaan alamat kontrak pintar dan melempar galat bila kosong.
  - Selain itu, variabel `BESU_CHAIN_ID` belum dicantumkan pada `.env`.

---

## 4. Analisis Peringatan pada Skenario 07 (`07_end_to_end_onchain.sh`)

Meskipun skrip 07 keluar dengan status lulus (karena skrip shell tidak menetapkan ketiadaan transaksi sebagai exit code 1), alur on-chain **belum berjalan**:
- **Blok Baru**: Blok bertambah dari 2234 ke 2235, namun ini adalah blok periodik dari mekanisme konsensus Besu (QBFT/Clique).
- **Transaksi Wallet Pool**: Tercatat `0` transaksi dari 10 dompet pool pada 20 blok terakhir.
- **Penyebab**: Seluruh pesan yang dikirim ke antrean ditolak oleh TX-Worker sebelum perakitan transaksi on-chain.

---

## 5. Catatan Kekurangan Sistem & Temuan Arsitektural

Berdasarkan inspeksi mendalam pada `tx-worker.log`, `middleware.log`, dan basis kode:

### 1. Ketidaksesuaian Skema Payload Antrean (Kritis / Blocker)
- **Middleware**: Mempublikasikan objek audit log:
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
- **TX-Worker (`tx-worker/src/index.js:60`)**:
  ```javascript
  const encodedData = content.encodedData || content.data;
  if (!encodedData) {
    throw new Error('Message content missing encodedData');
  }
  ```
- **Dampak Nyata**: Selama seluruh rangkaian uji, **1.011 pesan** ditolak mentah-mentah ke DLQ oleh TX-Worker (`[Worker] Error processing message: Message content missing encodedData`).

### 2. Ketiadaan Modul ABI Encoding di TX-Worker (Kritis / Blocker)
- Dokumen spesifikasi (`Spesifikasi_Teknis_TX_Worker.md` Bab 5 Langkah 4) menetapkan bahwa TX-Worker merakit transaksi Ethereum dari data audit antrean.
- Saat ini tidak ada kode enkoder ABI (seperti `ethers.Interface.encodeFunctionData`) pada TX-Worker untuk mengemas parameter `userHash`, `docType`, `signature`, dsb. ke dalam calldata `logSaved` atau `recordVerification`.

### 3. Ketidaksesuaian Antarmuka Vault KMS Ethereum Engine (Kritis / Blocker)
- **Kode TX-Worker (`vault.js`)**: Memanggil Transit Engine:
  `POST /v1/transit/keys/{walletAddress}/sign` dengan payload `{ transaction: rawTxObject }`.
- **Kondisi Aktual Vault**: Vault diinisialisasi menggunakan plugin **vault-ethereum** yang dimount pada path `ethereum/accounts/`.
- Permintaan ke endpoint transit menghasilkan error Vault:
  `no handler for route "transit/keys/...". route entry not found.`
- Penandatanganan transaksi semestinya diarahkan ke `POST /v1/ethereum/accounts/{walletName}/sign-tx`.

### 4. Smart Contract Belum Tersedia di Jaringan Besu
- Variabel `SMART_CONTRACT_ADDRESS` di `.env` masih bernilai placeholder.
- Kontrak pencatat audit belum dideploy ke jaringan lokal Besu.

### 5. Variabel `BESU_CHAIN_ID` Belum Ada di `.env`
- Chain ID aktual node Besu adalah `1337` (`0x539`), tetapi variabel ini belum dideklarasikan di file `.env`.

### 6. Desain Uji `03_zero_pii_leak.sh` Rentan Race Condition
- Skrip 03 berasumsi bahwa tidak ada consumer aktif yang sedang mendengarkan antrean. Ketika TX-Worker menyala bersamaan, AMQP push consumer mengambil pesan lebih cepat daripada polling sniffer uji.

### 7. Residu Nonce Dompet di Redis
- Kunci `ezsign:wallet_nonces` menyimpan 20 alamat, padahal `WALLET_POOL` hanya menggunakan 10 alamat aktif. 10 alamat lainnya merupakan sisa running lama yang perlu dibersihkan via `HDEL` atau `FLUSHDB`.

---

## 6. Rekomendasi Solusi & Rencana Perbaikan

1. **Tambahkan ABI Encoder pada TX-Worker**:
   Gunakan `ethers.Interface` untuk mengubah payload pesan antrean Middleware menjadi heksadesimal calldata `encodedData` di dalam TX-Worker sebelum memanggil `txBuilder.buildUnsignedTx`.
2. **Perbaiki Integrasi Vault Ethereum Plugin**:
   Sesuaikan `tx-worker/src/services/vault.js` agar memanggil endpoint `ethereum/accounts/eth-wallet-X/sign-tx` dengan parameter yang sesuai spesifikasi plugin `vault-ethereum`.
3. **Deploy Kontrak Pintar Audit**:
   Deploy kontrak audit ke Hyperledger Besu, catat alamat kontrak pada `SMART_CONTRACT_ADDRESS`, dan tambahkan `BESU_CHAIN_ID=1337` di `.env`.
4. **Isolasi Antrean pada Pengujian Skenario 03**:
   Gunakan antrean probe khusus atau matikan consumer sementara selama skenario sniffer 03 berjalan agar tidak terjadi race condition.
5. **Bersihkan State Redis**:
   Jalankan utilitas pembersih untuk menghapus entri alamat yang tidak terdaftar di `WALLET_POOL`.
