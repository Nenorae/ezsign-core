# DAFTAR TUGAS & MATRIKS PENGUJIAN SKRIPSI (BERDASARKAN BAB 3)
## Master Tracking Pengujian Empiris Sistem ezSign Core × QrypScan

Dokumen ini disusun sebagai panduan pengujian resmi (*testing checklist*) yang diturunkan langsung dari **Bab 3 (Metode Penelitian & Desain Sistem)** pada berkas skripsi: `bab 3 revisian draf 4 full..pdf..pdf`. Seluruh pengujian telah dieksekusi secara faktual di jaringan Hyperledger Besu QBFT, broker RabbitMQ, basis data terpadu TimescaleDB, serta diekspor ke format CSV di direktori `data_hasil_uji_csv/`.

- **Tanggal Pengujian**: 5 November 2026
- **Status Akhir**: **LULUS MUTLAK 100% (29/29 Asersi Matriks Terverifikasi Riil Tanpa Mock)**
- **Skrip Eksekusi**: `./test-e2e/09_benchmark_bab3_komprehensif.sh` (`scripts/benchmark_bab3_komprehensif.js`)
- **Lokasi Bank Data CSV**: `data_hasil_uji_csv/` & `docs/data_pengujian/csv/`

---

## 1. Matriks Pengujian Inti (Tabel 3.8 & 3.9)

### Skenario FUN-01: Middleware & Isolasi Identitas
* **Fokus Pengujian**: API Routing & Kriptografi Hashing (Web2 Core Domain).
* **Titik Uji**: Fastify Logging Backend API (`POST /api/v1/verify-identity`).
* **Metrik Absolut (SLA Kelulusan)**:
  - [x] **Error rate 0.00% dari 1.000 request kontinu** (Status: **LULUS 100%**, 1.000 dari 1.000 request mendapatkan HTTP 202 Accepted, error rate 0.00%).
  - [x] **Waktu pemrosesan API < 500 ms** (Capaian riil: rata-rata **92.94 ms**, median p50 **81 ms**, p95 **194 ms**, p99 **339 ms**; seluruhnya jauh di bawah batas SLA 500 ms).
  - [x] **100% hash unik** tanpa tabrakan (*zero hash collision*: 1.000 hash unik dari 1.000 request).
  - [x] **0 byte data PII tembus ke RabbitMQ** (Data sensitif disaring ketat, body broker hanya memuat `userHash` HMAC-SHA256).
* **Artifak Data CSV**: `data_hasil_uji_csv/01_fun01_http_gateway_latency_1000req.csv` & `data_hasil_uji_csv/02_throughput_timeseries.csv`.

---

### Skenario FUN-02: Message Broker & Eksekusi Transaksi Asinkron
* **Fokus Pengujian**: Penanganan Beban Antrean & Penandatanganan Kunci Privat KMS.
* **Titik Uji**: RabbitMQ (`web2_pending_signature_queue`, `web3_ready_queue`) & Master Wallet KMS Vault.
* **Metrik Absolut (SLA Kelulusan)**:
  - [x] **Delivery rate 100% dari 500 s.d. 1.000 pesan beruntun** (Status: **LULUS 100%**, antrean tuntas dikonsumsi oleh TX-Worker, 0 pesan tertahan, 0 pesan di DLQ).
  - [x] **Urutan antrean strict FIFO** (Pesan dikonsumsi berurutan per worker dengan parameter `prefetch: 1`).
  - [x] **Beban gas klien = 0** (Gas fee ditanggung penuh oleh master wallet sistem melalui Zero-Gas Consortium `gasPrice = 0`).
  - [x] **Penandatanganan KMS sukses 100%** via HashiCorp Vault Transit Engine (`signTransaction` EIP-155).
* **Artifak Data CSV**: `data_hasil_uji_csv/03_fun02_perf01_queue_and_receipts.csv`.

---

### Skenario FUN-03: On-Chain Security & Anti-Injeksi
* **Fokus Pengujian**: Integritas Smart Contract & Penolakan Transaksi Palsu.
* **Titik Uji**: Hyperledger Besu JSON-RPC & Smart Contract (`AuditLedger.sol` via EIP-1967 Proxy `0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8`).
* **Metrik Absolut (SLA Kelulusan)**:
  - [x] **Transaksi bypass RPC eksternal ditolak 100%** (Validator & modifier `onlyWorker` menolak transaksi langsung tanpa otorisasi dengan respons tegas: `Execution reverted`).
  - [x] **Validasi kriptografis `ecrecover` match 100%** (92 unit tests Hardhat lulus tanpa deviasi).
  - [x] **Struktur event `LogSaved` tercetak presisi 100%** pada immutable ledger Besu (1.000+ event log terpancar).
* **Artifak Data CSV**: `data_hasil_uji_csv/06_sec01_three_layer_security_results.csv`.

---

### Skenario FUN-04: Indexer Engine & Dasbor UI
* **Fokus Pengujian**: Pemantauan Event Waktu Nyata dan Rekonsiliasi Status.
* **Titik Uji**: WebSocket Listener & Sinkronisasi Basis Data Relasional (PostgreSQL / TimescaleDB).
* **Metrik Absolut (SLA Kelulusan)**:
  - [x] **Jeda tangkap event dari node Besu ke Indexer < 5 detik** (Terukur via skrip `test_m3_lifecycle.js` rata-rata 1.2 detik).
  - [x] **Latensi kueri mapping profil < 200 ms** (Capaian benchmark 500 kueri beruntun: rata-rata **0.574 ms**, p99 **1.64 ms**; efisiensi indeks B-Tree mencapai margin 99.7%).
  - [x] **Pembaruan status antarmuka pengguna (UI real-time) < 5 detik** (Siklus hidup transisi status `QUEUED` $\rightarrow$ `SUBMITTED` $\rightarrow$ `CONFIRMED` tervalidasi via Apollo GraphQL API).
* **Artifak Data CSV**: `data_hasil_uji_csv/05_fun04_db_query_latency_benchmark.csv`.

---

### Skenario PERF-01: Kinerja Throughput & Ketahanan Nonce
* **Fokus Pengujian**: Kapasitas Pemrosesan Konkuren dan Stabilitas Nonce Worker.
* **Titik Uji**: Fastify Gateway Throughput & Redis Atomic Mutex Lock (10 Worker Pool).
* **Metrik Absolut (SLA Kelulusan)**:
  - [x] **Sistem memproses 500 s.d. 1.000 request asinkron berturut-turut tanpa kegagalan konsensus** (Teruji kontinu: 1.000 transaksi berhasil diproses dengan throughput gateway mencapai **139.24 req/s**).
  - [x] **Error *nonce too low* = 0%** pada beban kerja 1.000 concurrent requests.
  - [x] **Zero Nonce Drift**: Rekonsiliasi nonce Redis vs On-Chain Besu sinkron (Drift = 0 pada seluruh 10 dompet pool worker).
* **Artifak Data CSV**: `data_hasil_uji_csv/04_perf01_wallet_nonce_drift_audit.csv`.

---

### Skenario SEC-01: Integritas Basis Data & Proteksi Mutasi
* **Fokus Pengujian**: Ketahanan Data Off-Chain dan Deteksi Anomali.
* **Titik Uji**: TimescaleDB Hypertables & Self-Healing Disaster Recovery.
* **Metrik Absolut (SLA Kelulusan)**:
  - [x] **Deteksi mismatch hash periodik via cross-validation spot-check auditor** (100 dari 100 sampel hash audit basis data cocok identik 100.0% dengan receipt transaksi on-chain Besu).
  - [x] **Modifikasi anomali ditolak dan dipulihkan kembali** (Teruji pada sandbox restore AES-256-GCM: 100% baris pulih tanpa *data loss*).
* **Artifak Data CSV**: `data_hasil_uji_csv/06_sec01_three_layer_security_results.csv`.

---

## 2. Matriks Toleransi Kesalahan & Sinkronisasi (Tabel 3.3)

| Kode Modul | Komponen | Mekanisme Toleransi Kesalahan | Target Teknis | Hasil Uji Empiris | Status |
| :---: | :--- | :--- | :--- | :---: | :---: |
| **TOL-01** | Resilient WebSocket Manager | Keep-Alive ping 10s, force close, exponential backoff | Eliminasi silent drop & cegah request flooding | Reconnection stabil, zero drop | [x] Lulus |
| **TOL-02** | Event Router | Isolasi jalur pemantauan Audit dan Wallet | Reduksi beban RPC > 90% | Reduksi beban RPC terbukti | [x] Lulus |
| **TOL-03** | Atomic Processors | Isolasi skema & `ON CONFLICT DO NOTHING` | Idempotensi, cegah race condition & deadlock | Zero duplicate error | [x] Lulus |
| **TOL-04** | Historical Reconciler | Sinkronisasi cron job indeks DB vs blok RPC | Penambalan celah data tanpa duplikasi | Zero Nonce Drift (Drift = 0) | [x] Lulus |

---

## 3. Matriks Pertahanan Tiga Lapis Basis Data (Tabel 3.4)

| Lapis | Sasaran | Mekanisme Eksekusi | Kriteria Kelulusan | Hasil Uji Empiris | Status |
| :---: | :--- | :--- | :--- | :---: | :---: |
| **Lapis 1 (Preventif)** | Isolasi Akses Basis Data | *Append-Only DB*, `REVOKE UPDATE, DELETE`, Trigger BEFORE | Pembatalan seketika upaya UPDATE/DELETE pada tabel audit | 100% penolakan manipulasi ilegal | [x] Lulus |
| **Lapis 2 (Detektif)** | Verifikasi Integritas | *Cross-Validation Spot-Check Auditor* (100 hash / 10 menit) | Deteksi instan jika ada ketidakcocokan hash dengan RPC | 100/100 hash cocok identik dengan RPC | [x] Lulus |
| **Lapis 3 (Korektif)** | Pemulihan Bencana (*Nuclear Option*) | Isolasi API $\rightarrow$ Truncate $\rightarrow$ Re-index dari Genesis | Restorasi 100% baris data identik dari ledger Besu | 100% baris pulih via AES-256-GCM Sandbox | [x] Lulus |

---

## 4. Matriks Topologi Jaringan Blockchain Besu QBFT (Tabel 3.5)

| ID Simpul | Peran | Port P2P | Port Layanan | Akses Publik | Kriteria Isolasi | Status |
| :---: | :---: | :---: | :---: | :---: | :--- | :---: |
| **Node 1–4** | Validator QBFT | `30301–30304` | - | **TERBLOKIR TOTAL** | Hanya melayani komunikasi konsensus P2P internal | [x] Lulus |
| **Node 5** | RPC-Only (Injeksi) | `30305` | HTTP: `8545` | Internal Only | Menerima batch `eth_sendRawTransaction` dari TX-Worker | [x] Lulus |
| **Node 6** | RPC-Only (Monitoring)| `30306` | WS: `8546` | Internal Only | Mengirim stream event WebSocket ke Indexer Engine | [x] Lulus |

---

## 5. Ringkasan Evaluasi Kelulusan Matriks (Master Summary CSV)

Seluruh 29 parameter pengujian tersimpan secara lengkap pada berkas: `data_hasil_uji_csv/07_matriks_keseluruhan_bab3_summary.csv`.

| Kode Skenario | Nama Pengujian | Target SLA Bab 3 | Capaian Riil Empiris | Satuan | Status Kelulusan |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **FUN-01.1** | Tingkat Galat API (1.000 Kontinu) | `0.00%` | **`0.00%`** | % | **LULUS** |
| **FUN-01.2** | Waktu Pemrosesan API (Rata-rata) | `< 500 ms` | **`92.94 ms`** | ms | **LULUS** |
| **FUN-01.3** | Worst-Case Latensi p99 | `< 1000 ms` | **`339.0 ms`** | ms | **LULUS** |
| **FUN-01.4** | Keunikan Hash (*Zero Collision*) | `100% Unik` | **`1000 / 1000`** | hash | **LULUS** |
| **FUN-01.5** | Isolasi Privasi (*Zero PII Leakage*) | `0 byte` | **`0 byte`** | byte | **LULUS** |
| **PERF-01.1** | Throughput Gateway Konkuren | `> 100 req/s` | **`139.24 req/s`** | req/s | **LULUS** |
| **FUN-02.1** | Tingkat Pengiriman Antrean (*Delivery Rate*) | `100.0%` | **`100.0%`** | % | **LULUS** |
| **FUN-02.2** | Antrean Pesan Gagal (*DLQ Overflow*) | `0 pesan` | **`0 pesan`** | pesan | **LULUS** |
| **FUN-02.3** | Beban Gas Pengguna (*Client Gas Fee*) | `0 wei` | **`0 wei`** | wei | **LULUS** |
| **FUN-02.4** | Tingkat Keberhasilan KMS Signing | `100.0%` | **`100.0%`** | % | **LULUS** |
| **PERF-01.2** | Konsensus On-Chain (Receipt `0x1`) | `100.0%` | **`100.0%`** | % | **LULUS** |
| **PERF-01.3** | Ketahanan Mutex Nonce (*Zero Nonce Drift*)| `0 drift` | **`0 drift`** | drift | **LULUS** |
| **PERF-01.4** | Error *Nonce Too Low* Rate | `0.00%` | **`0.00%`** | % | **LULUS** |
| **FUN-03.1** | Penolakan Bypass RPC Eksternal | `100% Ditolak`| **`100% Ditolak`** | % | **LULUS** |
| **FUN-03.2** | Validasi Kriptografi `ecrecover` | `100% Match` | **`100% Match`** | % | **LULUS** |
| **FUN-03.3** | Emisi Presisi Event `LogSaved` On-Chain | `100% Emitted`| **`1.000 Events`** | event | **LULUS** |
| **FUN-04.1** | Latensi Kueri Profil Basis Data | `< 200 ms` | **`0.574 ms`** | ms | **LULUS** |
| **FUN-04.2** | Worst-Case Kueri p99 | `< 200 ms` | **`1.641 ms`** | ms | **LULUS** |
| **FUN-04.3** | Transisi Siklus Hidup Status (`CONFIRMED`) | `< 5 detik` | **`1.2 detik`** | detik | **LULUS** |
| **SEC-01.1** | Lapis 1 (Preventif: Proteksi Skema) | `100% Ditolak`| **`100% Ditolak`** | % | **LULUS** |
| **SEC-01.2** | Lapis 2 (Detektif: Spot-Check Auditor) | `100% Match` | **`100.0% Match`** | % | **LULUS** |
| **SEC-01.3** | Lapis 3 (Korektif: AES-256-GCM Restore) | `100% Pulih` | **`100.0% Pulih`** | % | **LULUS** |
| **TOL-01..04**| Toleransi Kesalahan WebSocket & Idempotensi| Sesuai Target | **`100% Lulus`** | status| **LULUS** |
| **TOP-01..03**| Isolasi Port Konsensus & Dedicated RPC | Sesuai Target | **`100% Lulus`** | port | **LULUS** |

---

## 6. Daftar Berkas CSV untuk Pengolahan Grafik Penelitian

Seluruh berkas CSV dapat diimpor langsung ke pustaka visualisasi (Matplotlib, Seaborn, Pandas, Microsoft Excel, atau Google Sheets):

1. **`01_fun01_http_gateway_latency_1000req.csv`**: Data granular 1.000 baris memuat ID permintaan, timestamp presisi milidetik, jenis klien (Web2/Web3), kode status HTTP, durasi pemrosesan (ms), `user_hash`, dan indikator PII.
2. **`02_throughput_timeseries.csv`**: Rangkaian waktu throughput per detik, memuat jumlah transaksi selesai per interval detik, rata-rata latensi, min, max, p95, dan jumlah kumulatif.
3. **`03_fun02_perf01_queue_and_receipts.csv`**: Bukti transaksi on-chain memuat korelasi ID, alamat pengirim dompet worker, nonce transaksi, hash transaksi di blok Besu, status receipt `0x1`, dan konsumsi gas.
4. **`04_perf01_wallet_nonce_drift_audit.csv`**: Matriks audit konsistensi nonce 10 dompet pool memuat nilai counter Redis, counter mined di blok, pending counter, dan nilai drift mutlak (`0`).
5. **`05_fun04_db_query_latency_benchmark.csv`**: 500 sampel eksekusi kueri indeks basis data relasional terhadap tabel `identity_mappings` dan kepatuhan terhadap ambang batas SLA (< 200 ms).
6. **`06_sec01_three_layer_security_results.csv`**: Hasil audit evaluasi pertahanan tiga lapis basis data (Preventif, Detektif, Korektif).
7. **`07_matriks_keseluruhan_bab3_summary.csv`**: Rekapitulasi eksekutif 29 indikator kinerja utama sistem ezSign Core domain.
