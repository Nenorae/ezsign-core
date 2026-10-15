# Laporan Pengujian End-to-End dan Catatan Perbaikan
Alur: Middleware -> RabbitMQ -> TX-Worker -> Vault KMS -> Hyperledger Besu

- **Waktu Pengujian**: 2026-10-01 10:25:38 - 10:27:14
- **Perintah**: `bash test-e2e/run_all.sh`
- **Kode Keluar**: `EXIT=1`
- **Hasil Akhir**: 9 skenario (8 LULUS, 1 GAGAL)

---

## 1. Ringkasan Hasil Eksekusi

| No | Skrip Pengujian | Hasil | Rincian |
| :--- | :--- | :--- | :--- |
| 00 | `00_prasyarat_dan_info.sh` | **LULUS** | 12 PASS, 2 FAIL (variabel `.env` belum diisi) |
| 01 | `01_uji_crypto.sh` | **LULUS** | 6/6 PASS |
| 02 | `02_validasi_skema_http.sh` | **LULUS** | 8/8 PASS |
| 03 | `03_zero_pii_leak.sh` | **LULUS** | 4/4 PASS |
| 04 | `04_persistensi_mapping.sh` | **LULUS** | 3 PASS, 1 INFO (mode in-memory aktif) |
| 05 | `05_rantai_middleware_txworker.sh` | **LULUS** | Diagnosa selesai; mengonfirmasi antrean belum tersambung |
| 06 | `06_txworker_nonce_kms.sh` | **GAGAL** | 7 PASS, 1 FAIL (`SMART_CONTRACT_ADDRESS` bernilai placeholder) |
| 07 | `07_end_to_end_onchain.sh` | **LULUS** | Seluruh tahapan skrip selesai; transaksi belum masuk on-chain |
| 08 | `08_beban_konkuren.sh` | **LULUS** | Error rate 0%, latensi rata-rata 13,1 ms |

### Catatan Status Skenario 05 dan 07
Status **LULUS** pada skrip `05` dan `07` menunjukkan bahwa skrip berhasil dieksekusi sampai selesai dan menghasilkan diagnosa yang valid. Hasil tersebut belum menunjukkan keberhasilan transaksi on-chain:
- Skenario 05 membuktikan pesan menumpuk di antrean Middleware tanpa consumer.
- Skenario 07 memantau blockchain selama 45 detik dan mendeteksi 0 blok baru serta 0 transaksi dari wallet pool.

---

## 2. Daftar Kesalahan (Error)

### 2.1 Kesalahan Pemblokir Alur (Blocker)

| ID | Pesan Kesalahan | Lokasi | Penyebab |
| :--- | :--- | :--- | :--- |
| E-01 | `SMART_CONTRACT_ADDRESS is missing in environment variables.` | `tx-worker/src/core/txBuilder.js:29` (dipicu dari `tx-worker/src/index.js:67`) | Variabel `.env` masih bernilai `<ALAMAT_KONTRAK_YANG_SUDAH_DIDEPLOY>`. |
| E-02 | Penumpukan pesan: `web2_pending_signature_queue: pesan=7 consumer=0` | Skrip 05 (`middleware/src/service/logger_core.js` vs `tx-worker/src/services/rabbitmq.js`) | TX-Worker mengonsumsi `tx_log_queue`, sedangkan Middleware mengirim ke `web2_pending_signature_queue`. |
| E-03 | `Antrean undefined: tidak ada` | Skrip 07 Tahap 3 | Variabel `WEB2_QUEUE` belum diekspor ke subprocess Node (sudah diperbaiki). |
| E-04 | `[WARN] Tidak ada blok baru` (15/15 pemantauan) | Skrip 07 Tahap 4 | Tidak ada transaksi yang masuk ke Besu akibat E-01 dan E-02. |
| E-05 | `Total transaksi dari wallet pool (20 blok terakhir): 0` | Skrip 07 Tahap 5 | Dampak langsung dari E-01 dan E-02. |

### 2.2 Kesalahan Variabel Lingkungan

| ID | Variabel | Nilai Saat Ini | Dampak |
| :--- | :--- | :--- | :--- |
| E-06 | `SMART_CONTRACT_ADDRESS` | `<ALAMAT_KONTRAK_YANG_SUDAH_DIDEPLOY>` | Pemblokir mutlak (E-01). |
| E-07 | `BESU_CHAIN_ID` | Tidak ada di `.env` | `txBuilder.chainId` menjadi `undefined`; validasi `buildUnsignedTx` gagal jika kontrak diisi. |
| E-08 | `MASTER_WALLET_PRIVATE_KEY` | `<PRIVATE_KEY_DOMPET_PENGIRIM_TANPA_0x>` | Hanya digunakan oleh modul legacy `tx-worker/worker.js`. |

### 2.3 Pesan Log Redundan

| ID | Pesan | Sumber | Keterangan |
| :--- | :--- | :--- | :--- |
| E-09 | Log injeksi variabel `.env` oleh dotenv v17 | `middleware`, `tx-worker` | Bersifat informatif namun memenuhi keluaran log uji. |
| E-10 | Log injeksi berulang hingga 5 kali | Panggilan `require('dotenv').config()` di setiap modul `tx-worker/src/*` | Duplikasi inisialisasi konfigurasi. |

### 2.4 Inkonsistensi Data

| ID | Temuan | Rincian |
| :--- | :--- | :--- |
| E-11 | Hash Redis `ezsign:wallet_nonces` berisi 20 entri | Terdapat 10 alamat aktif sesuai `WALLET_POOL` dan 10 alamat lama yang belum dibersihkan (misalnya `0x31Eb79046f7fD7f92D5b14BFDEa25616153C73F7` dan `0x5d0cfDcbC48c04ae4baEc6332B10DB3e9A3cE1Df`). |
| E-12 | Ketimpangan consumer antrean | `tx_log_queue` memiliki consumer=1, sementara `web2_pending_signature_queue` memiliki consumer=0. |

---

## 3. Daftar Temuan Arsitektural

### K-01: Ketidaksesuaian Nama Antrean (Kritis)
- **Middleware** (`logger_core.js`): Mengirim ke `web2_pending_signature_queue` (atau nilai `RABBITMQ_WEB2_QUEUE`).
- **TX-Worker** (`rabbitmq.js` dan `config.js`): Mengonsumsi `tx_log_queue` secara hardcoded.
- **Dampak**: Pesan menumpuk di antrean Middleware dan tidak pernah diproses oleh TX-Worker.

### K-02: Ketidaksesuaian Skema Payload Antrean (Kritis)
- **Middleware mengirim**: `userHash`, `docType`, `timestamp`, `metadata`, `clientType`, `signature`.
- **TX-Worker membutuhkan**: `content.encodedData` atau `content.data` (`tx-worker/src/index.js:61`).
- **Dampak**: Sekalipun nama antrean disamakan, TX-Worker tetap menolak pesan karena ketiadaan field `encodedData`.

### K-03: Ketidaksesuaian Antarmuka Vault KMS (Kritis)
- **Kode saat ini** (`vault.js`): Memanggil endpoint Transit Engine `POST /v1/transit/keys/{wallet}/sign` dengan body `{ transaction: rawTxObject }`.
- **Kondisi aktual Vault**: Menggunakan Ethereum Engine aktif pada path `ethereum/`, dengan endpoint `POST /v1/ethereum/accounts/{name}/sign-tx` dan parameter terpisah (`to`, `data`, `nonce`, `gas_limit`, `gas_price`, dsb.).
- **Dampak**: Permintaan penandatanganan ke Vault akan menghasilkan error HTTP 404/405.

### K-04: Modul ABI Encoding Belum Tersedia
- `tx-worker/src/config.js` hanya memuat string placeholder `'logSaved(string,string,uint256)'`.
- Belum ada parser atau encoder ABI (seperti `ethers.Interface` atau `encodeFunctionData`) pada alur kerja TX-Worker maupun Middleware.

### K-05: Inkonsistensi Definisi ABI Kontrak
- `tx-worker/worker.js` (legacy): `recordVerification(bytes32,string,bytes,uint256,string)` (5 parameter).
- `tx-worker/src/config.js`: `logSaved(string,string,uint256)` (3 parameter).
- **Dampak**: Perbedaan signature kontrak menimbulkan ambiguitas pemanggilan on-chain.

### K-06: Duplikasi Implementasi TX-Worker
- `tx-worker/src/index.js` (aktif): Menggunakan Redis nonce management dan Vault KMS.
- `tx-worker/worker.js` (legacy): Menggunakan `MASTER_WALLET_PRIVATE_KEY`, ethers.js langsung, dan antrean `ezsign_logging_queue`.

### K-06b: Duplikasi Implementasi Middleware
- `middleware/index.js` (aktif): Fastify, arsitektur modular.
- `middleware/server.js` (legacy): Express, menggunakan antrean `ezsign_logging_queue`.

### K-07: Konfigurasi Fallback Tanpa Deklarasi `.env`
- Variabel `VAULT_ADDR` dan `REDIS_URL` berjalan menggunakan fallback internal (`http://localhost:8200` dan `redis://localhost:6379`), belum dicantumkan secara eksplisit di file `.env`.

### K-08: Verifikasi SQL Terlewati oleh Mode In-Memory
- Nilai `ALLOW_IN_MEMORY_DB=true` menyebabkan verifikasi tabel database `identity_mappings` dilewati pada skenario 04.

---

## 4. Evaluasi Variabel Lingkungan

### 4.1 Variabel di `.env` yang Tidak Digunakan Jalur Utama

| Variabel | Status Penggunaan |
| :--- | :--- |
| `RABBITMQ_QUEUE` (`ezsign_logging_queue`) | Hanya digunakan oleh modul legacy `worker.js`. |
| `MASTER_WALLET_PRIVATE_KEY` | Hanya digunakan oleh modul legacy `worker.js`. |
| `SMART_CONTRACT_ADDRESS` | Digunakan kode, tetapi nilainya masih placeholder. |

### 4.2 Variabel yang Dibutuhkan Kode namun Belum Ada di `.env`

| Variabel | Lokasi Pembacaan | Nilai Default / Fallback |
| :--- | :--- | :--- |
| `BESU_CHAIN_ID` | `tx-worker/src/config.js`, `txBuilder.js` | `undefined` (menyebabkan validasi gagal) |
| `VAULT_ADDR` | `tx-worker/src/services/vault.js` | `http://localhost:8200` |
| `REDIS_URL` | `tx-worker/src/services/redis.js` | `redis://localhost:6379` |
| `ABI_LOG_SAVED_FUNCTION` | `tx-worker/src/config.js` | `'logSaved(string,string,uint256)'` |
| `DB_CLIENT` | `middleware/src/repository/database.js` | Otomatis dari `DATABASE_URL` |
| `DB_HOST` | `middleware/src/repository/database.js` | `localhost` |
| `DB_PORT` | `middleware/src/repository/database.js` | `5432` / `3306` |
| `DB_USER` | `middleware/src/repository/database.js` | `postgres` / `root` |
| `DB_PASSWORD` | `middleware/src/repository/database.js` | String kosong |
| `DB_NAME` | `middleware/src/repository/database.js` | `ezsign_db` |
| `NODE_ENV` | `middleware`, `tx-worker` | Tidak disetel |

### 4.3 Pemetaan Nama Antrean

| Nama Antrean | Lokasi Definisi | Pengguna |
| :--- | :--- | :--- |
| `web2_pending_signature_queue` | `.env` (`RABBITMQ_WEB2_QUEUE`), Middleware config | Middleware (klien Web2) |
| `web3_ready_queue` | `.env` (`RABBITMQ_WEB3_QUEUE`), Middleware config | Middleware (klien Web3) |
| `tx_log_queue` | Hardcoded pada service TX-Worker | TX-Worker consumer |
| `ezsign_logging_queue` | `.env` (`RABBITMQ_QUEUE`) | Modul legacy `worker.js` dan `server.js` |

### 4.4 Rekomendasi Penyesuaian Variabel Lingkungan

| Variabel | Tindakan yang Disarankan |
| :--- | :--- |
| `RABBITMQ_TX_QUEUE` | Tambahkan ke `.env` untuk digunakan bersama oleh Middleware dan TX-Worker. |
| `BESU_CHAIN_ID` | Tambahkan ke `.env` dengan nilai `1337` sesuai konfigurasi genesis Besu. |
| `SMART_CONTRACT_ADDRESS` | Isi dengan alamat kontrak hasil deployment. |
| `VAULT_ADDR` | Cantumkan eksplisit `http://127.0.0.1:8200`. |
| `REDIS_URL` | Cantumkan eksplisit `redis://localhost:6379`. |
| `ABI_LOG_SAVED_FUNCTION` | Definisikan ABI encoder yang sesuai dengan smart contract. |
| `MASTER_WALLET_PRIVATE_KEY` | Hapus jika modul legacy sudah tidak digunakan. |
| `RABBITMQ_QUEUE` | Hapus jika modul legacy sudah tidak digunakan. |

---

## 5. Matriks Hasil Pengujian Fungsional

### 5.1 Fitur yang Berhasil Diverifikasi

| No | Fitur yang Diuji | Skenario | Hasil Verifikasi |
| :--- | :--- | :--- | :--- |
| 1 | Health check Middleware Fastify | 00 | Status UP, respons di bawah 2 ms |
| 2 | Modul kriptografi HMAC-SHA256 | 01 | 6/6 lolos; format hash `0x` + 64 hex, signature 132 karakter, byte `v=1b` |
| 3 | Validasi skema HTTP (kasus negatif) | 02 | 4 kasus ditolak dengan HTTP 400 |
| 4 | Validasi skema HTTP (kasus positif) | 02 | 2 kasus diterima dengan HTTP 202 |
| 5 | Propagasi header correlation ID | 02 | Header `x-correlation-id` diteruskan pada respons |
| 6 | Jaminan Zero PII Leak pada antrean | 03 | UUID mentah tidak masuk ke antrean; hanya `userHash` dan metadata |
| 7 | Penyematan simulated signature Web2 | 03 | Format signature 65-byte terverifikasi pada payload |
| 8 | Idempotensi penyimpanan relasional | 04 | Pendaftaran UUID ganda menghasilkan HTTP 202 tanpa duplicate key |
| 9 | Sifat deterministik hash identitas | 04 | Nilai hash identik untuk input UUID yang sama |
| 10 | Konektivitas dan deklarasi RabbitMQ | 00, 05 | Antrean terdeklarasi dan broker merespons |
| 11 | Konektivitas Redis dan struktur data | 00, 06 | Hash key `ezsign:wallet_nonces` tersedia |
| 12 | Konektivitas Vault KMS | 00, 06 | Engine ethereum aktif dengan 10 akun (`eth-wallet-1` s.d. `eth-wallet-10`) |
| 13 | Algoritma round-robin wallet pool | 06 | Distribusi 10 dompet konsisten untuk 12 indeks uji |
| 14 | Increment nonce atomik Redis | 06 | Pemanggilan `HINCRBY` menghasilkan delta 1 secara konsisten |
| 15 | Penegakan parameter zero-gas network | 06 | Nilai `gasPrice=0` terverifikasi pada builder transaksi |
| 16 | Konektivitas RPC node Hyperledger Besu | 00, 06, 07 | Chain ID `0x539` (1337), nomor blok terbaca `0x61` (97) |
| 17 | Ketahanan beban 1.000 request | 08 | 1.000 dari 1.000 request menghasilkan HTTP 202 (error rate 0%) |
| 18 | Batas ambang latensi sistem | 08 | Rata-rata 13,1 ms; p95 32 ms (target batas < 500 ms) |
| 19 | Kapasitas throughput sistem | 08 | Tercatat 2.057 request per detik |
| 20 | Kesiapan proses latar belakang | 00 | Proses Middleware dan TX-Worker aktif |

### 5.2 Fitur yang Belum Dapat Diverifikasi (Terhambat)

| No | Fitur | Penyebab Hambatan | Keterangan |
| :--- | :--- | :--- | :--- |
| 1 | Konsumsi antrean Middleware oleh TX-Worker | K-01 | Nama antrean produsen dan konsumen berbeda. |
| 2 | Pemrosesan payload antrean oleh TX-Worker | K-02 | Field `encodedData` tidak tersedia pada payload. |
| 3 | Pembentukan calldata via ABI encoding | K-04 | Modul encoder belum tersedia di kode. |
| 4 | Penandatanganan transaksi via Vault KMS | K-03 | Endpoint Transit yang dipanggil tidak cocok dengan plugin Ethereum. |
| 5 | Pengiriman raw transaction ke RPC Besu | K-01, K-02, K-03, E-01 | Alur terhenti sebelum tahap RPC broadcast. |
| 6 | Pencatatan receipt transaksi on-chain | Terkait poin 1-5 | Transaksi tidak sampai ke mempool node. |
| 7 | Pembentukan blok transaksi baru di Besu | Terkait poin 1-5 | Tinggi blok tidak berubah selama pemantauan. |
| 8 | Verifikasi baris database SQL | K-08 | Mode in-memory aktif saat pengujian berjalan. |
| 9 | Pengujian strict FIFO lintas komponen | K-01 | Alur antrean produsen-konsumen belum terhubung. |
| 10 | Mekanisme Gap Resolver nonce | K-01, K-03 | Belum ada transaksi broadcast reguler yang berjalan. |

---

## 6. Alur Kegagalan Rantai End-to-End

Berikut urutan titik putus pada alur transaksi:

1. **Middleware mempublikasikan pesan** -> Pesan masuk ke `web2_pending_signature_queue` (consumer=0).
   - *Titik Putus 1 (K-01)*: TX-Worker hanya mendengarkan `tx_log_queue`.
2. **TX-Worker membaca pesan** -> Jika antrean disamakan, worker memeriksa payload.
   - *Titik Putus 2 (K-02)*: Pesan ditolak karena tidak memiliki field `encodedData`.
3. **Pembentukan unsigned transaction** -> `txBuilder.buildUnsignedTx` dijalankan.
   - *Titik Putus 3 (K-04 & E-01)*: Modul ABI encoding belum ada, dan `SMART_CONTRACT_ADDRESS` bernilai placeholder.
4. **Penandatanganan melalui KMS** -> `vaultService.signTransaction` dijalankan.
   - *Titik Putus 4 (K-03)*: Pemanggilan ke endpoint Transit gagal karena Vault menggunakan Ethereum plugin.
5. **Injeksi ke Blockchain** -> `besuService.sendRawTransaction` tidak pernah terpanggil.
6. **Receipt Transaksi** -> Transaksi tidak pernah tercatat pada blok Besu.

---

## 7. Rencana Prioritas Perbaikan

| Prioritas | ID | Tindakan Perbaikan | Berkas Sasaran |
| :--- | :--- | :--- | :--- |
| **P0** | E-01 | Masukkan alamat smart contract yang valid | `.env` |
| **P0** | E-07 | Tambahkan konfigurasi `BESU_CHAIN_ID=1337` | `.env` |
| **P0** | K-01 | Samakan nama antrean antara Middleware dan TX-Worker | `.env`, `tx-worker/src/services/rabbitmq.js`, `tx-worker/src/config.js` |
| **P0** | K-02 | Selaraskan skema data payload antara Middleware dan TX-Worker | `middleware/src/service/logger_core.js`, `tx-worker/src/index.js` |
| **P0** | K-03 | Sesuaikan integrasi Vault ke endpoint `ethereum/accounts/{name}/sign-tx` | `tx-worker/src/services/vault.js` |
| **P0** | K-04 | Sediakan modul ABI encoding untuk calldata transaksi | `tx-worker/src/core/txBuilder.js` |
| **P1** | K-05 | Tetapkan signature fungsi kontrak yang konsisten | `tx-worker/src/config.js`, `tx-worker/worker.js` |
| **P1** | E-11 | Bersihkan 10 entri nonce yatim pada Redis | Redis (`ezsign:wallet_nonces`) |
| **P1** | K-07 | Cantumkan `VAULT_ADDR` dan `REDIS_URL` secara eksplisit | `.env` |
| **P2** | K-06 | Hapus atau arsipkan modul worker legacy | `tx-worker/worker.js` |
| **P2** | E-10 | Panggil konfigurasi dotenv secara terpusat | `tx-worker/src/*`, `middleware/src/*` |
| **P2** | E-09 | Nonaktifkan log verbose dotenv | Konfigurasi pemanggilan dotenv |
| **P3** | K-08 | Uji persistensi database dengan PostgreSQL aktif | `.env` (`ALLOW_IN_MEMORY_DB=false`) |
| **P3** | E-03 | Teruskan variabel lingkungan antrean ke child process | Skrip uji 07 |

---

## 8. Data Lingkungan Pasca-Pengujian

### 8.1 Status Antrean RabbitMQ

| Nama Antrean | Jumlah Pesan | Jumlah Consumer |
| :--- | :--- | :--- |
| `tx_log_queue` | 0 | 1 |
| `web2_pending_signature_queue` | 1008 | 0 |
| `web3_ready_queue` | 5 | 0 |
| `ezsign_logging_queue` | Tidak terdaftar | - |

*Catatan*: Terdapat 1008 pesan menumpuk di `web2_pending_signature_queue` dari rangkaian pengujian skenario 02, 03, 04, 05, 07, dan 08 tanpa ada proses yang mengonsumsinya.

### 8.2 Status Blockchain Hyperledger Besu

| Parameter | Nilai Terbaca |
| :--- | :--- |
| Chain ID | `0x539` (desimal 1337) |
| Nomor Blok Awal | `0x60` (desimal 96) |
| Nomor Blok Terakhir | `0x61` (desimal 97) |
| Penambahan Blok (selama 45 detik uji) | 0 blok |
| Transaksi Wallet Pool (20 blok terakhir) | 0 transaksi |

### 8.3 Status State Store Redis

| Parameter | Nilai Terbaca |
| :--- | :--- |
| Hash Key | `ezsign:wallet_nonces` |
| Total Entri | 20 entri (10 aktif, 10 yatim) |

### 8.4 Proses yang Berjalan Saat Pengujian

| Perintah Proses | PID |
| :--- | :--- |
| `npm run start:middleware` | 686004 |
| `node middleware/index.js` | 686018 |
| `npm run start:tx-worker` | 719154 |
| `node tx-worker/src/index.js` | 719166 |

---

## 9. Berkas Artefak Pengujian

| Nama Artefak | Lokasi Berkas |
| :--- | :--- |
| Log eksekusi pengujian lengkap | `/tmp/run_all_full.log` |
| Respons HTTP skenario 07 | `/tmp/ezsign-e2e/step2_http_response.json` |
| Respons HTTP skenario 03 | `/tmp/e2e_pii_resp.json` |
| Output pengujian beban ApacheBench | `/tmp/e2e_ab_output.txt` |
