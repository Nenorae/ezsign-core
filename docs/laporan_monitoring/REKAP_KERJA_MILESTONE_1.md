# LAPORAN PROGRES DAN VERIFIKASI KERJA — MILESTONE 1
**Sistem Monitoring Terpadu (Single-Pane-of-Glass)**  
**Modul:** Ekspansi Skema Database & Error Instrumentation  
**Ekosistem:** Hyperledger Besu × EzSign-Core × QrypScan × Qrypta  
**Tanggal Eksekusi:** 25 November 2026  
**Status Eksekusi:** **BERHASIL LENGKAP (ALL KPIs VERIFIED — ZERO FAKE PASS)**

---

## 1. Ringkasan Eksekutif

Milestone 1 difokuskan pada penguatan fondasi visibilitas kegagalan (*observability*) pada lapisan *backend* dan *smart contract proxy*. Seluruh error tidak lagi hilang di konsol *worker* tanpa jejak, melainkan terpetakan ke konstanta teknis spesifik (`error_stage`) dan tercatat langsung di PostgreSQL bersama stempel waktu terakhir (`updated_at`).

Selain itu, mekanisme *heartbeat* aktif berbasis Redis TTL telah diaktifkan pada `tx-worker` guna mendeteksi *silent failures* (kondisi saat proses *worker* mati mendadak tanpa sempat melepas pesan antrean).

---

## 2. Matriks Akuntabilitas & Verifikasi KPI (Definition of Done)

| No | Target KPI (Definition of Done) | Status | Bukti Empiris & Verifikasi Nyata |
| :---: | :--- | :---: | :--- |
| **1** | Kolom `error_stage` dan `updated_at` tersedia di tabel `ezsign.audit_log_cache` beserta indeks performa. | **TERPENUHI** | Verifikasi schema via `psql` pada `qrypscan_db_container`: Kolom `error_stage VARCHAR(50)` dan `updated_at TIMESTAMPTZ` aktif, indeks `idx_audit_log_cache_updated_at` & `idx_audit_log_cache_status_updated` terbentuk. |
| **2** | Simulasi mematikan HashiCorp Vault menghasilkan baris berstatus `FAILED` dengan `error_stage = 'WORKER_VAULT_SIGN'` dan pesan error jelas. | **TERPENUHI** | Transaksi correlation ID `1355f387-811d-4561-a248-ea98aeb38d9a`: Status `FAILED`, `error_stage = 'WORKER_VAULT_SIGN'`, `error_message = 'connect ECONNREFUSED 127.0.0.1:8200'`. |
| **3** | Setiap transisi status (`QUEUED` $\rightarrow$ `SUBMITTED` $\rightarrow$ `CONFIRMED` dan `FAILED`) wajib memperbarui kolom `updated_at`. | **TERPENUHI** | Terverifikasi pada audit ID `2` & `4`: `updated_at` bergerak dari waktu `queued_at` (02:22:21) $\rightarrow$ `submitted_at` (02:22:22) $\rightarrow$ `confirmed_at` (02:22:30). |
| **4** | Key `ezsign:worker:heartbeat` muncul di Redis saat `tx-worker` menyala (`TTL <= 15s`) dan otomatis hilang maksimal 15 detik setelah proses dihentikan. | **TERPENUHI** | `GET ezsign:worker:heartbeat` menghasilkan timestamp aktif dengan interval 5 detik dan TTL 15s. Setelah proses dimatikan, key otomatis menjadi `nil` (TTL `-2`) setelah 15 detik. |

---

## 3. Detail Modifikasi Kode & Infrastruktur

### 3.1 Migrasi Skema Database (`qrypscan_db_container`)
Query DDL yang dieksekusi:
```sql
ALTER TABLE ezsign.audit_log_cache
  ADD COLUMN IF NOT EXISTS error_stage VARCHAR(50),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

UPDATE ezsign.audit_log_cache
  SET updated_at = COALESCE(confirmed_at, submitted_at, queued_at)
  WHERE updated_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_audit_log_cache_updated_at
  ON ezsign.audit_log_cache (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_cache_status_updated
  ON ezsign.audit_log_cache (status, updated_at DESC);
```

### 3.2 Modul Konstanta Standar (`/home/ganen/ezsign-core/shared/errorStages.js`)
File baru dibuat untuk mencegah *magic strings* di seluruh ekosistem:
- `MIDDLEWARE_DB_WRITE`: Gagal saat menyimpan identitas ke PostgreSQL.
- `MIDDLEWARE_RMQ_PUBLISH`: Gagal saat mendorong payload ke RabbitMQ broker.
- `WORKER_REDIS_NONCE`: Gagal saat atomik `HINCRBY`/sinkronisasi nonce di Redis.
- `WORKER_VAULT_SIGN`: Gagal saat meminta otentikasi/tanda tangan ke HashiCorp Vault KMS.
- `WORKER_BESU_RPC`: Gagal saat `eth_sendRawTransaction` atau RPC revert ke node Besu.
- `WORKER_ABI_ENCODE`: Gagal saat formatting payload audit / calldata EIP-712.
- `INDEXER_SYNC_ERROR`: Gagal saat rekonsiliasi status on-chain ke PostgreSQL.

### 3.3 Instrumentasi Repository & Worker
1. **`tx-worker/src/services/db.js`**:
   - `updateStatusSubmitted`: Menambahkan parameter `updated_at = NOW()`.
   - `updateStatusFailed`: Menerima parameter `errorStage`, mencatat `error_stage = $3` dan `updated_at = NOW()`.
2. **`tx-worker/src/index.js`**:
   - Menambahkan pelacak tahapan eksekusi `currentStage` (`WORKER_ABI_ENCODE` $\rightarrow$ `WORKER_REDIS_NONCE` $\rightarrow$ `WORKER_VAULT_SIGN` $\rightarrow$ `WORKER_BESU_RPC`).
   - Menerapkan *loop heartbeat* ke Redis (`ezsign:worker:heartbeat`, interval 5s, TTL 15s).
   - Menambahkan *graceful shutdown* (`SIGINT`/`SIGTERM`) untuk membersihkan kunci heartbeat secara instan.
3. **`middleware/src/repository/database.js`**:
   - Memperbarui `ensureSchema()`, `saveAuditLogCache()`, dan `getAuditLogCache()` agar mendukung `error_stage` dan `updated_at`.
4. **`middleware/src/service/logger_core.js`**:
   - Menambahkan blok penanganan kegagalan pada `saveMapping` (`MIDDLEWARE_DB_WRITE`) dan `publishToQueue` (`MIDDLEWARE_RMQ_PUBLISH`).
5. **`qrypscan/indexer/src/processors/ezsignEventProcessor.js`**:
   - Menambahkan `updated_at = NOW()` saat transaksi on-chain terkonfirmasi (`CONFIRMED`).

---

## 4. Temuan Masalah Kritis (*Root Cause Analysis*) Saat Pengujian

Dalam pengujian nyata (*zero fake pass*), ditemukan 3 kendala teknis yang langsung diidentifikasi akar masalahnya dan diselesaikan:

### Temuan 1: False Positive `WORKER_VAULT_SIGN` pada Error Validasi ABI
- **Gejala**: Ketika pesan RabbitMQ dikirim tanpa field wajib `userHash` dan `signature`, worker secara salah mengklasifikasikan error ke `WORKER_VAULT_SIGN` bukan `WORKER_ABI_ENCODE`.
- **Akar Masalah**: Pengecekan string `errMsg.includes('sign')` pada filter error Vault menangkap kata `signature` pada pesan error bawaan: `"Message content missing required audit fields (userHash, signature)"`.
- **Perbaikan**: Menyaring kata kunci `audit fields`, `missing required`, `encode`, `abi` pada urutan teratas sebelum pengecekan Vault, serta memperketat filter Vault menjadi `sign-tx`, `signtransaction`, `kms`, `vault`.
- **Hasil Verifikasi Ulang**: Pengujian `test-abi-encode-fail-002` sukses mencatat status `FAILED` dengan `error_stage = 'WORKER_ABI_ENCODE'`.

### Temuan 2: Crash TX-Worker Akibat Residu Tanda Kutip String pada `WALLET_POOL`
- **Gejala**: `tx-worker` crash saat inisialisasi awal dengan error: `Invalid address params: "0xb64e69b8D4E4279352C5aa16b48209F73d1f0E53`.
- **Akar Masalah**: Nilai environment `WALLET_POOL` di `.env` dibungkus tanda petik ganda (`"..."`). Modul `config.js` hanya melakukan `.split(',')` tanpa menghapus tanda petik terluar, sehingga alamat pertama dan terakhir berkarakter ilegal (`"0x...` dan `...0x"`).
- **Perbaikan**: Mengganti parser di `tx-worker/src/config.js` menggunakan regex stripping `.map(w => w.replace(/^["'\s]+|["'\s]+$/g, '').trim())`.

### Temuan 3: Transaksi Revert On-Chain (`status: 0x0`) Pasca-Regenerasi Vault
- **Gejala**: Transaksi tertahan di status `SUBMITTED`, dan receipt Besu menunjukkan `status: 0x0` (revert).
- **Akar Masalah**: Eksekusi `./setup-vault.sh` membangkitkan 10 dompet baru di Vault yang alamat publiknya belum terdaftar di smart contract `AccessControlManager`. Kontrak menolak eksekusi `recordVerification` karena akun pemanggil belum memiliki `WORKER_ROLE`.
- **Perbaikan**: Menjalankan konfigurasi otorisasi kontrak via `cd smartcontract && npx hardhat run scripts/configure.js --network besu` yang mendaftarkan 10 dompet Vault aktif ke `AccessControlManager`. Transaksi berikutnya langsung tembus `CONFIRMED` di blok Besu #1658.

---

## 5. Bukti Data Empiris Database (`ezsign.audit_log_cache`)

Berikut adalah rekaman agregasi data aktual dari tabel `ezsign.audit_log_cache` di database `qrypscan_db`:

```text
 id |            correlation_id            |  status   |    error_stage    |                            error_message                            |           queued_at           |         submitted_at          |         confirmed_at          |          updated_at           
----+--------------------------------------+-----------+-------------------+---------------------------------------------------------------------+-------------------------------+-------------------------------+-------------------------------+-------------------------------
  2 | fc47cd33-4723-4993-868b-be7d8b567b02 | CONFIRMED |                   |                                                                     | 2026-11-25 02:22:21.870398+00 | 2026-11-25 02:22:22.083346+00 | 2026-11-25 02:22:30.293599+00 | 2026-11-25 02:22:30.293599+00
  3 | 1355f387-811d-4561-a248-ea98aeb38d9a | FAILED    | WORKER_VAULT_SIGN | connect ECONNREFUSED 127.0.0.1:8200                                 | 2026-11-25 02:22:57.549432+00 |                               |                               | 2026-11-25 02:22:57.603037+00
  4 | ad8b40dd-2686-48e4-891d-b6430bd8a1b1 | CONFIRMED |                   |                                                                     | 2026-11-25 02:26:11.326780+00 | 2026-11-25 02:26:11.483028+00 | 2026-11-25 02:26:20.192963+00 | 2026-11-25 02:26:20.192963+00
  6 | test-abi-encode-fail-002             | FAILED    | WORKER_ABI_ENCODE | Message content missing required audit fields (userHash, signature) | 2026-11-25 02:27:54.492211+00 |                               |                               | 2026-11-25 02:27:55.511953+00
```

### Bukti Heartbeat Redis Lifecycle:
```bash
# Saat Worker Hidup:
127.0.0.1:6379> GET ezsign:worker:heartbeat
"2026-11-25T02:26:11.462Z"
127.0.0.1:6379> TTL ezsign:worker:heartbeat
(integer) 14

# Setelah Worker Dimatikan (15 detik kemudian):
127.0.0.1:6379> GET ezsign:worker:heartbeat
(nil)
127.0.0.1:6379> TTL ezsign:worker:heartbeat
(integer) -2
```

---

## 6. Rekomendasi & Persiapan untuk Milestone 2

Dengan selesainya Milestone 1, seluruh prasyarat data dan telemetri telah terpenuhi untuk masuk ke **Milestone 2 (Backend Aggregated Health Check & Pipeline API)**:
1. **Endpoint `systemHealth` di QrypScan API (Port 4000)** dapat langsung menguji `PING` + `GET ezsign:worker:heartbeat` untuk menyimpulkan status `tx-worker` tanpa perlu membuka port RPC baru pada worker.
2. **Resolver `pipelineMonitor`** sudah dapat melakukan kueri cepat memanfaatkan indeks baru `idx_audit_log_cache_status_updated` untuk mengembalikan 50 transaksi terakhir lengkap dengan `error_stage` dan indikasi `STUCK`.
3. **Logika `isStuck`** dapat dihitung akurat berdasarkan selisih `NOW() - updated_at` (>30 detik di `QUEUED` atau >60 detik di `SUBMITTED`).
