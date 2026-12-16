> [!NOTE]
> **Status Arsip (Legacy):** Dokumen panduan ini diarsipkan karena kedua skrip yang dirujuk (`scripts/simulasi_live_onchain_web2_web3.js` dan `test-e2e/simulasi_verifikasi_klien_web2_web3.js`) telah dihapus saat konsolidasi suite pengujian produksi Fase B ([REKAP_KERJA_FASE_A_DAN_B_PENGUJIAN_BRUTAL.md](../../rekap_pengujian_brutal/REKAP_KERJA_FASE_A_DAN_B_PENGUJIAN_BRUTAL.md)). Untuk pengujian produksi Web2/Web3 terkini melalui Cloudflare (`*.nenorae.my.id`), gunakan `npm run test:prod` (`test-e2e-brutal-external/run_all_phase2.sh`).

# PANDUAN LENGKAP SIMULASI VERIFIKASI KLIEN WEB2 & WEB3
## Prosedur Eksekusi, Komparasi Skrip, Prasyarat Layanan, dan Kriteria Keberhasilan On-Chain

- **Status Dokumen:** Arsip Panduan Legacy (Digantikan `test-e2e-brutal-external/`)
- **Target Sistem:** ezSign Core Domain (Middleware, RabbitMQ, TX-Worker, Vault KMS, Hyperledger Besu QBFT)
- **Skrip Acuan:**
  1. `scripts/simulasi_live_onchain_web2_web3.js` (Live Demonstration On-Chain)
  2. `test-e2e/simulasi_verifikasi_klien_web2_web3.js` (Forensic Audit & Deep Logging)

---

# DAFTAR ISI

1. [Tujuan Panduan & Gambaran Umum](#1-tujuan-panduan--gambaran-umum)
2. [Matriks Perbandingan Kedua Skrip Simulasi](#2-matriks-perbandingan-kedua-skrip-simulasi)
3. [Prasyarat Wajib Sebelum Menjalankan Simulasi](#3-prasyarat-wajib-sebelum-menjalankan-simulasi)
   - 3.1. [Pemeriksaan Infrastruktur Dependensi](#31-pemeriksaan-infrastruktur-dependensi)
   - 3.2. [Menjalankan Background Services (Middleware & TX-Worker)](#32-menjalankan-background-services-middleware--tx-worker)
   - 3.3. [Kalibrasi Awal Nonce (Opsional tapi Direkomendasikan)](#33-kalibrasi-awal-nonce-opsional-tapi-direkomendasikan)
4. [Prosedur Eksekusi Simulasi](#4-prosedur-eksekusi-simulasi)
   - 4.1. [Opsi 1: Eksekusi Live Demonstration On-Chain (`scripts/...`)](#41-opsi-1-eksekusi-live-demonstration-on-chain-scripts)
   - 4.2. [Opsi 2: Eksekusi Forensic Audit & Pencatatan Log Fisik (`test-e2e/...`)](#42-opsi-2-eksekusi-forensic-audit--pencatatan-log-fisik-test-e2e)
5. [Diagram Aliran Data Eksekusi Simulasi](#5-diagram-aliran-data-eksekusi-simulasi)
6. [Kriteria & Checklist Keberhasilan Simulasi Faktual](#6-kriteria--checklist-keberhasilan-simulasi-faktual)
7. [Panduan Pemecahan Masalah (Troubleshooting)](#7-panduan-pemecahan-masalah-troubleshooting)

---

## 1. Tujuan Panduan & Gambaran Umum

Panduan ini disusun untuk memberikan instruksi operasional yang jelas, terstruktur, dan presisi mengenai tata cara menjalankan simulasi transaksi verifikasi identitas digital klien **Web2** dan **Web3** pada ezSign Core Domain.

Kedua skrip pengujian melakukan pengiriman transaksi nyata (*real payload*) melalui HTTP Gateway Middleware, mendistribusikannya ke antrean RabbitMQ, menandatanganinya melalui TX-Worker dan Vault KMS, menyiarkannya ke konsensus Hyperledger Besu QBFT, hingga memvalidasi receipt transaksi on-chain.

---

## 2. Matriks Perbandingan Kedua Skrip Simulasi

| Parameter Evaluasi | `scripts/simulasi_live_onchain_web2_web3.js` | `test-e2e/simulasi_verifikasi_klien_web2_web3.js` |
| :--- | :--- | :--- |
| **Fokus Utama** | **Live Demonstration On-Chain** | **Forensic Audit & Deep Logging** |
| **Tujuan Skenario** | Membuktikan alur end-to-end bekerja secara langsung dalam hitungan detik untuk presentasi / verifikasi cepat. | Mengaudit seluruh subsistem, mengevaluasi status baseline, membandingkan logika KMS vs lokal, dan mencatat log fisik. |
| **Keluaran Log (Output)** | Output terminal ANSI yang bersih, terstruktur rapi, dan mudah dibaca oleh audiens/penguji. | Output terminal + **menulis otomatis ke 2 file log fisik**: `LOG_SIMULASI_VERIFIKASI_WEB2_WEB3_POST_FIX.txt` dan berkas `.log`. |
| **Durasi Eksekusi** | Singkat ($\approx$ 10–20 detik, tergantung jeda blok Besu). | Komprehensif ($\approx$ 20–40 detik, karena mencakup multi-tahap inspeksi). |
| **Verifikasi Tambahan** | - Peningkatan counter `totalAuditsRecorded()` ($+2$).<br>- Audit drift nonce ke-10 dompet pool. | - Uji komparasi tanda tangan lokal EIP-155 vs Vault KMS.<br>- Matriks komparasi dekonstruksi masalah sebelum vs sesudah remedi. |
| **Rekomendasi Pemakaian**| **Sangat disarankan saat demo live, evaluasi fungsional harian, atau presentasi teknis.** | **Sangat disarankan untuk lampiran laporan resmi, audit kepatuhan, atau pembuktian bug fix.** |

---

## 3. Prasyarat Wajib Sebelum Menjalankan Simulasi

Karena kedua skrip melakukan transaksi riil dari HTTP Gateway hingga mining blok Besu, **seluruh komponen pendukung harus dalam kondisi aktif**.

```
┌────────────────────────────────────────────────────────────────────────┐
│                     STATUS PRASYARAT INFRASTRUKTUR                     │
├──────────────────────────┬────────────────────────┬────────────────────┤
│ Komponen                 │ Port / Target          │ Perintah Cek       │
├──────────────────────────┼────────────────────────┼────────────────────┤
│ TimescaleDB (PostgreSQL) │ localhost:5432         │ docker ps          │
│ RabbitMQ Broker          │ localhost:5672         │ systemctl status   │
│ Redis State Store        │ localhost:6379         │ redis-cli ping     │
│ HashiCorp Vault KMS      │ localhost:8200         │ curl /v1/sys/health│
│ Hyperledger Besu QBFT    │ http://100.73.28.17:8545 eth_blockNumber      │
│ Fastify Middleware       │ http://localhost:3000  │ curl /health       │
│ TX-Worker Daemon         │ Background Process     │ ps aux | grep node │
└──────────────────────────┴────────────────────────┴────────────────────┘
```

---

### 3.1. Pemeriksaan Infrastruktur Dependensi

Jalankan perintah berikut pada terminal untuk memastikan layanan aktif:

```bash
# 1. Pastikan Docker TimescaleDB (PostgreSQL 16) berjalan di port 5432
docker ps | grep qrypscan_db_container

# 2. Pastikan service RabbitMQ dan Redis aktif
sudo systemctl status rabbitmq-server --no-pager
sudo systemctl status redis-server --no-pager

# 3. Pastikan HashiCorp Vault KMS aktif
# Jika belum aktif, jalankan skrip inisialisasi vault:
./setup-vault.sh

# 4. Pastikan Node Hyperledger Besu aktif merespons JSON-RPC
curl -s -X POST http://100.73.28.17:8545 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'
```
*Jika curl Besu mengembalikan respons heksadesimal nomor blok (misal `{"jsonrpc":"2.0","id":1,"result":"0x3a7"}`), node blockchain siap.*

---

### 3.2. Menjalankan Background Services (Middleware & TX-Worker)

Pastikan Fastify Middleware dan daemon TX-Worker berjalan di latar belakang:

```bash
# Pindah ke direktori utama repositori
cd /home/ganen/ezsign-core

# Jalankan Middleware (Port 3000)
nohup node middleware/index.js > middleware.log 2>&1 &

# Jalankan TX-Worker Daemon
nohup node tx-worker/src/index.js > /tmp/tx-worker.log 2>&1 &
```

Untuk memastikan kedua proses telah berjalan:
```bash
ps aux | grep -E "middleware/index.js|tx-worker/src/index.js" | grep -v grep
```

---

### 3.3. Kalibrasi Awal Nonce (Opsional tapi Direkomendasikan)

Untuk menjamin tidak ada residu desinkronisasi nonce di Redis dari pengujian sebelumnya, jalankan skrip kalibrasi nonce:

```bash
node scripts/reset-nonce.js
```
*Keluaran yang diharapkan: `>>> SINKRONISASI SUKSES: Seluruh 10 dompet sinkron (Drift = 0) <<<`.*

---

## 4. Prosedur Eksekusi Simulasi

### 4.1. Opsi 1: Eksekusi Live Demonstration On-Chain (`scripts/...`)

Skrip ini sangat cocok untuk demonstrasi cepat yang menunjukkan bukti on-chain secara instan.

#### Perintah Eksekusi:
```bash
node scripts/simulasi_live_onchain_web2_web3.js
```

#### Rincian Alur yang Dilakukan Skrip:
1. **Tahap 1: Inspeksi Baseline**:
   - Membaca nomor blok Besu saat ini.
   - Membaca fungsi view `contract.totalAuditsRecorded()`.
   - Menginspeksi nonce awal seluruh 10 dompet pool.
2. **Tahap 2: Injeksi Payload Klien Web2 & Web3**:
   - **Klien Web2**: Mengirim `POST /api/v1/verify-identity` dengan tipe `web2`. Payload diverifikasi dan menerima `HTTP 202 Accepted`.
   - **Klien Web3**: Membuat pasangan kunci dompet temporer di memori via `ethers.Wallet.createRandom()`, menandatangani hash payload verifikasi secara mandiri (*client-side signature*), lalu mengirimkannya ke endpoint yang sama dengan tipe `web3` $\rightarrow$ menerima `HTTP 202 Accepted`.
3. **Tahap 3: Pemantauan Konsumsi & Penambangan Blok**:
   - TX-Worker mengonsumsi pesan secara paralel dari `web2_pending_signature_queue` dan `web3_ready_queue`.
   - Menunggu node Besu menambang blok baru (interval blok QBFT $\approx$ 2 detik).
   - Memindai blok baru, mengekstrak transaksi, memeriksa `status === '0x1'`, serta mendecode emisi event `NonceConsumed`, `AuditRecordCreated`, dan `LogSaved`.
4. **Tahap 4: Evaluasi Status Akhir & Nonce Drift**:
   - Memastikan `totalAuditsRecorded()` bertambah tepat **+2 transaksi**.
   - Membandingkan nilai nonce pada Redis hash `ezsign:wallet_nonces` dengan RPC node Besu pada ke-10 dompet $\rightarrow$ **Drift Total = 0**.

---

### 4.2. Opsi 2: Eksekusi Forensic Audit & Pencatatan Log Fisik (`test-e2e/...`)

Skrip ini ditujukan untuk audit mendalam, pembuktian bug-fix, serta pengarsipan bukti log fisik.

#### Perintah Eksekusi:
```bash
node test-e2e/simulasi_verifikasi_klien_web2_web3.js
```

#### Rincian Tambahan yang Dilakukan Skrip:
- Memeriksa jumlah consumer dan antrean pesan RabbitMQ pada `web2_pending_signature_queue`, `web3_ready_queue`, dan `tx_log_queue`.
- Menjalankan **Tahap 2B: Simulasi Penandatanganan Lokal EIP-155**, menguji apakah transaksi yang dirakit secara lokal sesuai dengan parameter Zero-Gas QBFT (`gasLimit: 500000`, `gasPrice: 0`, `chainId: 1337`).
- Menjalankan verifikasi selektor mutatif on-chain `recordVerification` (`0x3726ace7`) versus selektor fiktif `logSaved` (`0xa42d9267`).
- Menghasilkan berkas log fisik yang tersimpan otomatis di:
  1. `/home/ganen/ezsign-core/LOG_SIMULASI_VERIFIKASI_WEB2_WEB3_POST_FIX.txt`
  2. `/home/ganen/ezsign-core/LOG_SIMULASI_VERIFIKASI_WEB2_WEB3_2026-10-20.log`

---

## 5. Diagram Aliran Data Eksekusi Simulasi

```
           [ Skrip Simulasi (Web2 & Web3 Test Script) ]
               │                                  │
    (1) Injeksi Payload Web2           (2) Injeksi Payload Web3
        (Data Identitas Mentah)            (+ Client Wallet Signature)
               │                                  │
               ▼                                  ▼
      ┌────────────────────────────────────────────────────┐
      │         Fastify Middleware (Port 3000)             │
      │  - Hashing SHA-256 (UUID -> userHash)              │
      │  - Simpan pemetaan: ezsign.identity_mappings       │
      │  - Simpan status cache awal: [QUEUED]              │
      └─────────┬────────────────────────────────┬─────────┘
                │                                │
    Publikasi ke│                                │Publikasi ke
    Queue Web2  ▼                                ▼Queue Web3
      ┌──────────────────┐              ┌──────────────────┐
      │  web2_pending_   │              │   web3_ready_    │
      │ signature_queue  │              │      queue       │
      └─────────┬────────┘              └────────┬─────────┘
                │                                │
                └───────────────┬────────────────┘
                                │ Konsumsi Paralel (Strict FIFO, p=1)
                                ▼
      ┌────────────────────────────────────────────────────┐
      │              TX-Worker Daemon Engine               │
      │  1. Pilih Dompet Pool (Round-Robin)                │
      │  2. Kunci & Ambil Nonce di Redis (HINCRBY)         │
      │  3. Rakit Calldata EIP-712 Dual Signature          │
      │  4. Minta Tanda Tangan EIP-155 ke Vault KMS        │
      │  5. Siarkan ke RPC Besu (eth_sendRawTransaction)   │
      │  6. Update DB Cache -> [SUBMITTED] (tx_hash)       │
      └─────────────────────────┬──────────────────────────┘
                                │ Transaksi On-Chain
                                ▼
      ┌────────────────────────────────────────────────────┐
      │       Hyperledger Besu QBFT Cluster (Port 8545)    │
      │  - Validasi Konsensus 4-Node Validator (2 dtk/blok)│
      │  - Eksekusi Proxy (0x2E1f...9Dd8) -> Logic V1      │
      │  - Validasi Nonce & Tanda Tangan Guarantor         │
      │  - Mined Blok Baru! (Receipt Status: 0x1 SUCCESS)  │
      │  - Emisi Event: NonceConsumed, LogSaved            │
      └─────────────────────────┬──────────────────────────┘
                                │
                                ▼
      ┌────────────────────────────────────────────────────┐
      │          Validasi Akhir di Skrip Simulasi          │
      │  ✓ Receipt Status 0x1 SUCCESS                      │
      │  ✓ totalAuditsRecorded() naik +2                   │
      │  ✓ Seluruh 10 Dompet Drift = 0                     │
      └────────────────────────────────────────────────────┘
```

---

## 6. Kriteria & Checklist Keberhasilan Simulasi Faktual

Simulasi Anda dinyatakan **LULUS MUTLAK 100% SECARA FAKTUAL** jika seluruh poin checklist di bawah ini terpenuhi:

```markdown
### Checklist Hasil Eksekusi Simulasi
- [ ] 1. Respons HTTP Ingestion:
      Kedua permohonan verifikasi (Web2 & Web3) mengembalikan status code HTTP 202 Accepted.
- [ ] 2. Integritas Antrean RabbitMQ:
      Pesan berhasil dikonsumsi dari antrean dan Dead Letter Queue (DLQ) tetap bernilai 0 (tidak ada pesan terpental).
- [ ] 3. Eksekusi TX-Worker:
      Log worker (`/tmp/tx-worker.log`) mencatat transmisi berhasil tanpa galat "Intrinsic gas exceeds gas limit".
- [ ] 4. Pertambahan Blok Blockchain:
      Ketinggian blok Besu bertambah (misal #925 -> #926).
- [ ] 5. Validasi Receipt Transaksi:
      Pencarian transaksi dompet pool menemukan 2 transaksi dengan `status: 0x1` (SUCCESS).
- [ ] 6. Emisi Log Event On-Chain:
      Tercatat emisi 3 event pada receipt: `NonceConsumed`, `AuditRecordCreated`, dan `LogSaved`.
- [ ] 7. Pertambahan Counter Audit Kontrak:
      Nilai `totalAuditsRecorded()` bertambah tepat +2 catatan permanen.
- [ ] 8. Konsistensi Nonce State Pool:
      Nilai nonce di Redis hash `ezsign:wallet_nonces` identik 100% dengan RPC `eth_getTransactionCount` (Drift = 0 pada seluruh 10 dompet pool).
- [ ] 9. Status Keluar Proses (Exit Code):
      Skrip simulasi ditutup dengan `exit code 0` dan mencetak:
      ">>> STATUS AKHIR: SIMULASI LULUS 100% SESUAI FAKTA NYATA BLOCKCHAIN <<<"
```

---

## 7. Panduan Pemecahan Masalah (Troubleshooting)

### Kendala 1: `ECONNREFUSED 127.0.0.1:3000` (Middleware Tidak Merespons)
- **Penyebab**: Fastify Middleware belum dijalankan atau mengalami crash saat inisialisasi koneksi database.
- **Solusi**:
  1. Cek berkas log middleware: `cat middleware.log` atau `tail -n 30 middleware.log`.
  2. Pastikan port 5432 PostgreSQL aktif (`docker ps`).
  3. Jalankan ulang: `node middleware/index.js`.

---

### Kendala 2: Transaksi Tidak Tertambang / Timeout Menunggu Blok Baru
- **Penyebab**: Node Hyperledger Besu belum aktif atau konsensus QBFT terhenti karena validator kurang dari quorum.
- **Solusi**:
  1. Uji konektivitas RPC Besu:
     ```bash
     curl -s -X POST http://100.73.28.17:8545 -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","method":"net_peerCount","params":[],"id":1}'
     ```
  2. Jika node mati, jalankan skrip startup Besu cluster:
     ```bash
     /home/ganen/besu/startup-script.sh
     ```

---

### Kendala 3: `Error: Nonce too distant` atau Drift Nonce Tidak Nol
- **Penyebab**: Redis menyimpan nilai counter yang lebih tinggi daripada transaksi yang berhasil ditambang di Besu akibat kegagalan sebelumnya.
- **Solusi**:
  Jalankan rekonsiliasi nonce instan untuk menyelaraskan counter Redis dengan on-chain:
  ```bash
  node scripts/reset-nonce.js
  ```

---

### Kendala 4: Vault KMS Menolak Permintaan (`Vault KMS Error: 403 Forbidden` / Connection Refused)
- **Penyebab**: Vault KMS mati atau `VAULT_TOKEN` di `.env` sudah kedaluwarsa / berubah pasca restart.
- **Solusi**:
  Jalankan ulang skrip setup Vault:
  ```bash
  ./setup-vault.sh
  ```
  Salin token `VAULT_TOKEN` yang baru ke dalam berkas `.env`, lalu restart TX-Worker.
