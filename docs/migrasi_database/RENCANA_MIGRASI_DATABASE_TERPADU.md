# Rencana Migrasi: Database Terpadu Ekosistem EzSign × QrypScan

**Versi Dokumen:** 1.0  
**Tanggal:** 2026-10-21  
**Status:** Rencana — Belum Diimplementasikan

---

## Daftar Isi

1. [Evaluasi Strategis: Apakah 1 Database Itu Bijak?](#1-evaluasi-strategis)
2. [Peta Kondisi Saat Ini](#2-peta-kondisi-saat-ini)
3. [Arsitektur Target](#3-arsitektur-target)
4. [Skema Database Lengkap](#4-skema-database-lengkap)
5. [Milestone Implementasi](#5-milestone-implementasi)
6. [Risiko dan Mitigasi](#6-risiko-dan-mitigasi)

---

## 1. Evaluasi Strategis

### Pertanyaan: Apakah 1 Database Tunggal Keputusan yang Bijak?

**Jawaban singkat: Ya — dengan catatan penting.**

Ini bukan keputusan naif, ini keputusan yang **tepat konteks** jika dipahami trade-off-nya secara sadar.

---

### Argumen MENDUKUNG (Pro)

#### 1.1 Sistem Ini Memang Heavy di Blockchain, Bukan di RDBMS

Beban kerja nyata ekosistem ini adalah:

| Komponen | Beban Dominan |
|---|---|
| EzSign Middleware | Hashing, RabbitMQ publish, validasi UUID |
| TX-Worker | Signing transaksi, nonce management di Redis, Vault |
| QrypScan Indexer | WebSocket event listening, block parsing |
| QrypScan API | GraphQL query ke DB (read-heavy) |
| Smart Contract | Execution di Besu node |

**Kesimpulan:** Tidak ada komponen yang melakukan operasi tulis ke DB dengan volume tinggi secara bersamaan. Middleware hanya menyimpan `identity_mappings` (1 row per verifikasi). Indexer menulis block data secara batch. Keduanya tidak saling bersaing di titik tulis yang sama.

#### 1.2 Data Volume EzSign Sangat Kecil Secara Relasional

```
identity_mappings:
  - 1 row = uuid (128B) + user_hash (128B) + timestamp (8B) ≈ 264 bytes
  - 1 juta verifikasi = ~264 MB
  - Ini tidak ada apa-apanya dibanding data blockchain
```

Tabel `identity_mappings` bersifat **append-mostly**, tidak ada JOIN kompleks, tidak ada query agregasi berat. Ia tidak akan mengganggu performa TimescaleDB yang menangani data hypertable blockchain.

#### 1.3 Satu Infrastruktur = Lebih Murah dan Lebih Sederhana

- Hanya 1 instance PostgreSQL (+ TimescaleDB extension) yang perlu dimonitor, di-backup, dan di-maintain.
- Satu set kredensial DB yang perlu dikelola.
- Tidak ada overhead sinkronisasi data lintas database.
- Ideal untuk skala proyek saat ini (private Besu network, bukan mainnet publik).

#### 1.4 PostgreSQL + TimescaleDB Cukup Matang untuk Multi-Domain

TimescaleDB dibangun di atas PostgreSQL. Schema isolation cukup dilakukan dengan **PostgreSQL Schema** (bukan database terpisah). Tabel `identity_mappings` bisa ditempatkan di `schema: ezsign` sementara data blockchain di `schema: public`. Keduanya berjalan di koneksi pool yang sama tanpa konflik.

---

### Argumen MENOLAK (Con) — Yang Perlu Diwaspadai

#### 1.5 Coupling Deployment

Jika database tunggal ini down, **semua layanan down sekaligus**. Untuk development dan private network Besu ini masih acceptable. Namun untuk production publik, ini harus dievaluasi ulang.

**Mitigasi:** PostgreSQL dengan replikasi (bahkan read replica sederhana) sudah cukup untuk menangani ini.

#### 1.6 Migration Risk

Schema migrasi yang salah pada `public` schema bisa merusak data blockchain. Ini dimitigasi dengan **schema terpisah** (`ezsign` vs `public`) dan migration file yang terkontrol.

#### 1.7 Kapan Harus Pisah?

Pertimbangkan memisahkan database jika salah satu kondisi ini terpenuhi:
- Volume transaksi EzSign > 100.000 verifikasi/hari secara konsisten
- Deployment ke multi-region atau multi-team
- Audit regulasi membutuhkan isolasi data PII yang ketat di level infrastruktur

---

### Verdict

```
Untuk skala ekosistem saat ini (private Besu network, 1 tim, development/staging):
1 database = KEPUTUSAN YANG TEPAT DAN EFISIEN.

Strategi: Pisahkan dengan PostgreSQL Schema, bukan database terpisah.
  - Schema "public"  → data blockchain (qrypscan)
  - Schema "ezsign"  → data identity middleware
```

---

## 2. Peta Kondisi Saat Ini

### 2.1 Kondisi Aktual vs. Konfigurasi

| Aspek | QrypScan | EzSign Middleware | Status |
|---|---|---|---|
| Database name | `qrypscan_db` | `ezsign_db` | ❌ Berbeda |
| Host | `localhost` | `localhost` | ✅ Sama |
| Port di `.env` | `5433` | `5432` | ❌ Berbeda |
| Port aktual PostgreSQL | `5432` | `5432` | — |
| Password | `qrypta` | `password` | ❌ Berbeda |
| DB Driver | `pg` (ESM) | `pg` (CJS) | ✅ Sama library |
| DB Engine | TimescaleDB (Docker) | PostgreSQL biasa | ⚠️ Perlu diselaraskan |

> **Temuan kritis:** Port di `.env` qrypscan adalah `5433` namun PostgreSQL host berjalan di port `5432`. Ini menyebabkan qrypscan **tidak bisa connect** jika dijalankan langsung (tanpa Docker). Docker compose-lah yang melakukan port mapping `5433:5432`.

### 2.2 Peta Komponen dan Kebutuhan DB

```
Ekosistem EzSign × QrypScan
│
├── ezsign-core/
│   ├── middleware/           → BUTUH DB: menyimpan identity_mappings
│   │     Schema: 1 tabel (identity_mappings)
│   │     Akses: INSERT, SELECT (low volume)
│   │
│   ├── tx-worker/            → TIDAK butuh DB langsung
│   │     Menggunakan: Redis (nonce), Vault (signing), RabbitMQ
│   │
│   └── smartcontract/        → On-chain (Besu), bukan RDBMS
│         Events: LogSaved, AuditRecordCreated, BatchLogSaved
│
└── qrypscan/
    ├── indexer/              → BUTUH DB: menulis semua data blockchain
    │     Schema: 11+ tabel (blocks, transactions, event_logs, ...)
    │     Akses: INSERT batch (high volume write), SELECT occasional
    │
    └── api/                  → BUTUH DB: membaca data untuk GraphQL
          Schema: semua tabel qrypscan
          Akses: SELECT (high volume read)
```

### 2.3 Isu Spesifik yang Ditemukan

1. **`middleware/src/utils/config.js`** memuat `.env` dari `process.cwd()` — jika middleware dijalankan dari direktori `/ezsign-core/middleware/`, maka ia mencari `.env` di sana dan tidak menemukan apapun (file `.env` ada di `/ezsign-core/`).

2. **`middleware/package.json`** tidak memiliki dependencies sama sekali — `pg`, `dotenv`, `pino`, `fastify` semua bergantung pada `node_modules` di `/ezsign-core/` (root). Ini bukan bug, tapi implicit coupling yang berisiko.

3. **`inMemoryStore` (Map)** di `database.js` adalah yang disebut "SQLite" dalam konteks ini — bukan SQLite sesungguhnya, tapi in-memory fallback yang **tidak persisten** dan hilang saat restart.

4. **qrypscan menggunakan TimescaleDB** (Docker image `timescale/timescaledb:latest-pg16`), bukan PostgreSQL biasa. EzSign saat ini dikonfigurasi ke PostgreSQL biasa. Keduanya perlu menggunakan instance yang sama.

---

## 3. Arsitektur Target

### 3.1 Topologi Database

```
┌─────────────────────────────────────────────────────────────────┐
│      TimescaleDB (PostgreSQL 16) — Single Instance              │
│      Host: localhost | Port: 5432 | DB: qrypscan_db             │
│                                                                 │
│  ┌─────────────────────────┐  ┌────────────────────────────┐   │
│  │   Schema: public        │  │   Schema: ezsign           │   │
│  │   (QrypScan Domain)     │  │   (EzSign Domain)          │   │
│  │                         │  │                            │   │
│  │  • blocks (hypertable)  │  │  • identity_mappings       │   │
│  │  • transactions (HT)    │  │  • audit_log_cache (NEW)   │   │
│  │  • event_logs (HT)      │  │                            │   │
│  │  • contracts            │  │                            │   │
│  │  • tokens               │  │                            │   │
│  │  • token_transfers (HT) │  │                            │   │
│  │  • proxy_upgrades       │  │                            │   │
│  │  • verified_contracts   │  │                            │   │
│  │  • ezsign_audit_events  │  │                            │   │
│  │    (HT — NEW)           │  │                            │   │
│  └─────────────────────────┘  └────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
         ▲              ▲                    ▲
         │              │                    │
   qrypscan/      qrypscan/          ezsign-core/
   indexer        api                middleware
   (writer)       (reader)           (writer — ezsign schema only)
```

### 3.2 Strategi Koneksi per Komponen

| Komponen | Schema | Role | Pool Size | Tujuan |
|---|---|---|---|---|
| qrypscan indexer | `public` | `blockchain_writer` | 5–10 | INSERT batch blockchain data |
| qrypscan API | `public` | `blockchain_reader` | 10–20 | SELECT untuk GraphQL |
| ezsign middleware | `ezsign` | `ezsign_writer` | 5–10 | INSERT/SELECT identity_mappings |

### 3.3 Keselarasan search_path

Setiap komponen akan menggunakan `search_path` yang tepat:
- QrypScan: `search_path = public`
- EzSign Middleware: `search_path = ezsign, public`

Dengan ini, middleware dapat melakukan JOIN ke tabel `public.ezsign_audit_events` (hasil indexing dari event smart contract) tanpa perlu mengubah query — cukup dengan schema prefix atau search_path.

---

## 4. Skema Database Lengkap

### 4.1 Schema `public` — Data Blockchain (QrypScan, Existing)

Tabel-tabel ini **sudah ada** dan tidak diubah. Hanya ditambahkan 1 tabel baru.

---

#### Tabel Baru: `public.ezsign_audit_events` (Hypertable)

**Tujuan:** Menyimpan event `LogSaved` dan `AuditRecordCreated` yang di-emit smart contract EzSign ke blockchain Besu, diindeks oleh qrypscan indexer. Ini adalah **jembatan** antara data on-chain dan off-chain.

```
public.ezsign_audit_events
```

| Kolom | Tipe Data | Constraint | Keterangan |
|---|---|---|---|
| `tx_hash` | `TEXT` | `NOT NULL` | Hash transaksi Besu |
| `block_number` | `BIGINT` | `NOT NULL` | Nomor blok |
| `block_timestamp` | `TIMESTAMPTZ` | `NOT NULL` | Partition key (hypertable) |
| `log_index` | `INT` | `NOT NULL` | Indeks log dalam transaksi |
| `event_name` | `TEXT` | `NOT NULL` | `'LogSaved'`, `'AuditRecordCreated'`, `'AuditRecordRevoked'`, `'BatchLogSaved'` |
| `audit_id` | `TEXT` | | `bytes32` sebagai hex string, indexed |
| `user_hash` | `TEXT` | | `bytes32` sebagai hex string, indexed |
| `data_hash` | `TEXT` | | `bytes32` sebagai hex string |
| `recorded_by` | `TEXT` | | Alamat worker/guarantor |
| `guarantor_address` | `TEXT` | | Alamat guarantor (dari LogSaved) |
| `nonce` | `NUMERIC(78,0)` | | Nonce yang digunakan |
| `contract_version` | `TEXT` | | Versi kontrak saat event di-emit |
| `batch_count` | `INT` | | Jumlah item dalam batch (BatchLogSaved), NULL jika bukan batch |
| `revocation_reason` | `TEXT` | | Alasan revoke (AuditRecordRevoked), NULL jika bukan revoke |
| `raw_topics` | `TEXT[]` | `NOT NULL` | Array topic raw dari event log |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | |
| **PK** | `(tx_hash, log_index, block_timestamp)` | `PRIMARY KEY` | Komposit dengan partition key |

**Hypertable:** `block_timestamp`, `chunk_time_interval = '1 day'`  
**Kompresi:** Aktif setelah 7 hari, `compress_segmentby = 'event_name'`

**Index tambahan:**
- `idx_ezsign_audit_user_hash` ON `(user_hash, block_timestamp DESC)`
- `idx_ezsign_audit_audit_id` ON `(audit_id, block_timestamp DESC)`
- `idx_ezsign_audit_recorded_by` ON `(recorded_by, block_timestamp DESC)`
- `idx_ezsign_audit_event_name` ON `(event_name, block_timestamp DESC)`

---

### 4.2 Schema `ezsign` — Data Off-Chain EzSign

Schema ini dibuat khusus, dipisahkan dari `public` agar tidak ada risiko naming conflict dan lebih mudah di-audit keamanannya.

---

#### Tabel 1: `ezsign.identity_mappings` (Existing, Dimigrasikan)

**Tujuan:** Menyimpan pemetaan antara UUID pengguna (dari sistem Web2 EzSign) dengan `user_hash` pseudonim yang dikirim ke blockchain. Ini adalah satu-satunya titik di mana UUID muncul dalam DB — dan hanya middleware yang bisa mengaksesnya.

```
ezsign.identity_mappings
```

| Kolom | Tipe Data | Constraint | Keterangan |
|---|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Surrogate key, tidak di-expose ke luar |
| `uuid` | `VARCHAR(128)` | `UNIQUE NOT NULL` | UUID dari sistem EzSign Web2, diindeks |
| `user_hash` | `VARCHAR(66)` | `NOT NULL` | `0x` + 64 hex char (keccak/sha256), diindeks |
| `doc_type` | `VARCHAR(32)` | `DEFAULT 'KTP'` | Jenis dokumen yang diverifikasi |
| `client_type` | `VARCHAR(8)` | `NOT NULL` | `'web2'` atau `'web3'` |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Waktu pertama kali mapping dibuat |
| `last_seen_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Update setiap UUID yang sama muncul lagi |
| `verification_count` | `INT` | `DEFAULT 1` | Berapa kali UUID ini melakukan verifikasi |

**Catatan penting:**
- Tidak ada kolom PII (nama, NIK, nomor dokumen). Hanya UUID yang sudah di-generate oleh sistem EzSign Web2.
- `user_hash` adalah hasil HMAC-SHA256 dari UUID + secret salt. **Bukan reversible.**
- `id` sebagai BIGSERIAL dipilih (bukan UUID sebagai PK) karena akses pola dominan adalah lookup by `uuid` column, bukan by primary key.

**Index:**
- `idx_ezsign_identity_uuid` ON `(uuid)` — untuk lookup O(1) saat `getMapping`
- `idx_ezsign_identity_user_hash` ON `(user_hash)` — untuk cross-reference dengan data on-chain
- `idx_ezsign_identity_created_at` ON `(created_at DESC)` — untuk audit trail temporal

---

#### Tabel 2: `ezsign.audit_log_cache` (Baru)

**Tujuan:** Cache ringan dari status antrian per verifikasi. Memungkinkan middleware melacak apakah sebuah UUID sudah sampai ke blockchain atau masih di queue — tanpa harus query ke blockchain langsung. Bersifat **ephemeral** (data lama bisa di-purge).

```
ezsign.audit_log_cache
```

| Kolom | Tipe Data | Constraint | Keterangan |
|---|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` | |
| `user_hash` | `VARCHAR(66)` | `NOT NULL` | Referensi ke identity_mappings.user_hash |
| `correlation_id` | `VARCHAR(64)` | `NOT NULL UNIQUE` | Request ID dari middleware (untuk dedup) |
| `status` | `VARCHAR(20)` | `NOT NULL` | `'QUEUED'`, `'SUBMITTED'`, `'CONFIRMED'`, `'FAILED'` |
| `client_type` | `VARCHAR(8)` | `NOT NULL` | `'web2'` atau `'web3'` |
| `target_queue` | `VARCHAR(128)` | | Nama queue RabbitMQ yang dituju |
| `tx_hash` | `VARCHAR(66)` | | Diisi oleh TX-Worker setelah submit ke Besu |
| `block_number` | `BIGINT` | | Diisi setelah konfirmasi on-chain |
| `error_message` | `TEXT` | | Pesan error jika `status = 'FAILED'` |
| `queued_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `submitted_at` | `TIMESTAMPTZ` | | Saat TX-Worker submit ke Besu |
| `confirmed_at` | `TIMESTAMPTZ` | | Saat qrypscan indexer konfirmasi on-chain |
| `expires_at` | `TIMESTAMPTZ` | `DEFAULT NOW() + INTERVAL '30 days'` | Untuk TTL-based cleanup |

**Index:**
- `idx_ezsign_cache_user_hash` ON `(user_hash, queued_at DESC)`
- `idx_ezsign_cache_status` ON `(status, queued_at DESC)` — untuk monitoring & retry
- `idx_ezsign_cache_tx_hash` ON `(tx_hash)` WHERE `tx_hash IS NOT NULL`
- `idx_ezsign_cache_expires_at` ON `(expires_at)` — untuk cleanup job

**Catatan desain:**
- Tabel ini adalah kandidat untuk dipindah ke Redis di masa depan jika kebutuhan throughput meningkat drastis. Untuk saat ini, PostgreSQL cukup.
- `correlation_id` = request ID dari Fastify, menjadi kunci idempotency.

---

### 4.3 Ringkasan Semua Tabel

```
Database: qrypscan_db
│
├── Schema: public (QrypScan + EzSign On-Chain Events)
│   ├── blocks                    (hypertable, EXISTING)
│   ├── transactions              (hypertable, EXISTING)
│   ├── event_logs                (hypertable, EXISTING)
│   ├── contracts                 (regular, EXISTING)
│   ├── verified_contracts        (regular, EXISTING)
│   ├── contract_source_files     (regular, EXISTING)
│   ├── tokens                    (regular, EXISTING)
│   ├── token_transfers           (hypertable, EXISTING)
│   ├── proxy_upgrades            (regular, EXISTING)
│   ├── diamond_facets            (regular, EXISTING)
│   ├── beacon_proxies            (regular, EXISTING)
│   └── ezsign_audit_events       (hypertable, BARU — M2)
│
└── Schema: ezsign (EzSign Off-Chain Data)
    ├── identity_mappings          (regular, DIMIGRASIKAN dari ezsign_db — M1)
    └── audit_log_cache            (regular, BARU — M2)
```

---

### 4.4 Roles dan Permissions

| Role | Schema | Hak Akses | Digunakan Oleh |
|---|---|---|---|
| `blockchain_reader` | `public` | `SELECT` semua tabel | qrypscan API |
| `blockchain_writer` | `public` | `SELECT, INSERT, UPDATE, DELETE` + sequences | qrypscan indexer |
| `ezsign_writer` | `ezsign` | `SELECT, INSERT, UPDATE` pada `identity_mappings` dan `audit_log_cache` | ezsign middleware |
| `ezsign_reader` | `ezsign` + `public` | `SELECT` di `ezsign.*` dan `public.ezsign_audit_events` | Monitoring/audit tools |

---

## 5. Milestone Implementasi

### Milestone 1 — Fondasi: Satu Database, Dua Schema

**Tujuan:** Menyatukan infrastruktur database. Middleware bisa connect ke database yang sama dengan qrypscan. Tidak ada perubahan fungsional.

**Lingkup perubahan:**

**M1.1 — Konfigurasi Environment**
- Perbaiki `DB_PORT` di `/qrypscan/.env`: `5433` → `5432`
- Selaraskan semua kredensial (`DB_PASSWORD`, `DB_USER`) ke nilai tunggal
- Update `DATABASE_URL` di `/ezsign-core/.env` agar menunjuk ke `qrypscan_db`
- Update variabel DB terpisah (`DB_NAME`, `DB_HOST`, `DB_PORT`, `DB_PASSWORD`) di `.env` ezsign-core

**M1.2 — Schema Migration File Baru**
- Buat file `07_ezsign_schema.sql` di `qrypscan/indexer/src/db/schemas/`
- Isi: `CREATE SCHEMA IF NOT EXISTS ezsign`
- Buat tabel `ezsign.identity_mappings` dengan definisi kolom baru (lebih rich dari versi lama)
- Buat role `ezsign_writer` dengan grant yang tepat
- Tambahkan file ini ke `run_schemas.sh`

**M1.3 — Migrasi Data (jika ada data lama)**
- Jika `ezsign_db.identity_mappings` sudah berisi data: buat script migrasi one-time
- Jika masih kosong (development): cukup jalankan schema baru

**M1.4 — Update `database.js` Middleware**
- Hapus fallback `mysql2` — sistem ini all-in PostgreSQL
- Hapus logika `inMemoryStore` dari production path, pindahkan hanya ke test utilities
- Tambahkan `search_path = ezsign` pada konfigurasi pool koneksi
- Tambahkan kolom baru (`doc_type`, `client_type`, `verification_count`, `last_seen_at`) ke query `saveMapping` dan `getMapping`

**M1.5 — Update `index.js`/`server.js` Middleware**
- Hapus `server.js` (file lama Express, sudah tidak dipakai)
- Pastikan `index.js` memuat `.env` dengan path absolut yang benar

**Kriteria selesai:**
- [x] Middleware dapat connect ke `qrypscan_db` di port `5432`
- [x] Tabel `ezsign.identity_mappings` terbentuk dengan schema baru
- [x] `middleware/index.js` dapat dijalankan tanpa error koneksi DB (`middleware/server.js` legacy dihapus sesuai spesifikasi M1.5)
- [x] qrypscan indexer masih bisa berjalan normal (tidak ada regresi)

---

### Milestone 2 — Integrasi: EzSign Audit Events di QrypScan

**Tujuan:** Membuat qrypscan mampu mengindeks event yang di-emit oleh smart contract EzSign. Ini adalah milestone yang membuat ekosistem benar-benar terintegrasi di level data.

**Lingkup perubahan:**

**M2.1 — Schema Migration: `public.ezsign_audit_events`**
- Buat file `08_ezsign_audit_events.sql`
- Buat tabel `public.ezsign_audit_events` sebagai hypertable
- Buat semua index yang diperlukan
- Konfigurasi kompresi TimescaleDB

**M2.2 — Schema Migration: `ezsign.audit_log_cache`**
- Tambahkan tabel `ezsign.audit_log_cache` ke file `07_ezsign_schema.sql`
- Buat index dan setup TTL cleanup policy

**M2.3 — QrypScan Indexer: EzSign Event Processor**
- Buat processor baru `src/processors/ezsignEventProcessor.js` di qrypscan indexer
- Processor ini mendaftar ABI event dari smart contract EzSign:
  - `LogSaved(bytes32 auditId, bytes32 userHash, bytes32 dataHash, address guarantor, uint256 nonce, uint64 timestamp, string contractVersion)`
  - `AuditRecordCreated(bytes32 auditId, bytes32 userHash, bytes32 dataHash, address recordedBy, uint64 recordedAt)`
  - `AuditRecordRevoked(bytes32 auditId, bytes32 userHash, address revokedBy, string reason, uint64 revokedAt)`
  - `BatchLogSaved(uint256 count, address worker, uint64 timestamp, string contractVersion)`
- Decode event dari `event_logs` yang sudah ada, filter berdasarkan `address = EZSIGN_PROXY_ADDRESS`
- Insert ke `public.ezsign_audit_events`

**M2.4 — QrypScan DB Queries: EzSign Module**
- Buat `src/db/queries/ezsign.js` di qrypscan
- Query: `getAuditEventsByUserHash(userHash, limit, offset)`
- Query: `getAuditEventByAuditId(auditId)`
- Query: `getAuditEventsByBlock(blockNumber)`

**M2.5 — Middleware: Pengisian `audit_log_cache`**
- Update `logger_core.js` di middleware untuk menyimpan record ke `ezsign.audit_log_cache` setiap kali verifikasi di-queue
- Record awal: `status = 'QUEUED'`

**Kriteria selesai:**
- [x] Event `LogSaved` dari kontrak EzSign terindeks di `ezsign_audit_events`
- [x] `ezsign.audit_log_cache` terisi saat middleware menerima request
- [x] Query by `user_hash` dapat menemukan semua audit event terkait
- [x] Tidak ada duplicate event yang masuk

---

### Milestone 3 — Observabilitas: Closing the Loop

**Tujuan:** TX-Worker dapat memperbarui status di `audit_log_cache` setelah transaksi submit ke Besu, dan qrypscan indexer dapat mengkonfirmasi setelah event terdeteksi on-chain.

**Lingkup perubahan:**

**M3.1 — TX-Worker: Update Status ke `audit_log_cache`**
- Tambahkan koneksi DB (PostgreSQL, minimal, hanya untuk 1 UPDATE query) ke tx-worker
- Setelah berhasil submit transaksi ke Besu: update `status = 'SUBMITTED'`, isi `tx_hash` dan `submitted_at`
- Setelah gagal (setelah retry habis): update `status = 'FAILED'`, isi `error_message`
- Pool koneksi kecil: max 3 connections (tx-worker bukan komponen DB-heavy)

**M3.2 — QrypScan Indexer: Konfirmasi On-Chain**
- Di dalam `ezsignEventProcessor.js`, setelah berhasil INSERT ke `ezsign_audit_events`:
- Lakukan UPDATE ke `ezsign.audit_log_cache` WHERE `tx_hash = event.tx_hash` SET `status = 'CONFIRMED'`, isi `block_number` dan `confirmed_at`
- Ini menutup loop: dari `QUEUED` → `SUBMITTED` → `CONFIRMED`

**M3.3 — Cleanup Job: Purge `audit_log_cache` Lama**
- Buat PostgreSQL function atau cron job di qrypscan untuk DELETE records di `audit_log_cache` WHERE `expires_at < NOW()` AND `status IN ('CONFIRMED', 'FAILED')`
- Frekuensi: sekali sehari

**M3.4 — QrypScan API: Endpoint EzSign**
- Tambahkan GraphQL type dan resolver untuk query audit events
- `auditEvent(auditId: String!)`: detail satu event by audit ID
- `auditEventsByUser(userHash: String!, limit: Int, offset: Int)`: semua event by user hash
- Endpoint ini murni read-only dari `public.ezsign_audit_events`

**Kriteria selesai:**
- [x] Siklus penuh bisa dilacak: UUID → QUEUED → SUBMITTED (tx_hash) → CONFIRMED (block_number)
- [x] Cleanup job berjalan tanpa error
- [x] GraphQL query `auditEvent` mengembalikan data yang benar
- [x] Status di `audit_log_cache` konsisten dengan data di `ezsign_audit_events`

---

### Milestone 4 — Hardening: Produksi-Ready

**Tujuan:** Membuat database terpadu ini siap untuk beban produksi.

**Lingkup perubahan:**

**M4.1 — Docker Compose Terpadu (Opsional)**
- Evaluasi apakah perlu membuat `docker-compose.yml` di level ekosistem (bukan hanya di qrypscan)
- Layanan: TimescaleDB, RabbitMQ, Redis, Vault (semua dependencies dalam 1 compose file)
- Environment: file `.env` tunggal di root ekosistem yang di-include oleh semua compose file

**M4.2 — Connection Pooling yang Tepat**
- Verifikasi `max` pool connections per komponen tidak melebihi `max_connections` PostgreSQL
- Standar aman: PostgreSQL default `max_connections = 100`
  - qrypscan indexer: max 10
  - qrypscan API: max 20
  - ezsign middleware: max 10
  - tx-worker: max 3
  - Total: 43 dari 100 — aman
- Pertimbangkan PgBouncer jika jumlah komponen bertambah

**M4.3 — Backup dan Monitoring**
- Setup `pg_dump` otomatis untuk schema `ezsign` (data PII — harus di-backup terpisah dan terenkripsi)
- Monitor: ukuran hypertable, jumlah chunks aktif, kompresi ratio
- Alert: jika `audit_log_cache` rows dengan `status = 'QUEUED'` lebih dari threshold (indikasi TX-Worker mati)

**M4.4 — `.env.example` Terpadu**
- Update `.env.example` di kedua proyek agar nilai default-nya konsisten dan merujuk ke database yang sama
- Dokumentasikan mana variabel yang shared antar komponen

**Kriteria selesai:**
- [x] Total koneksi pool tidak melebihi 60% dari `max_connections`
- [x] Backup otomatis berjalan dan bisa di-restore
- [x] Alert aktif untuk kondisi `QUEUED` stuck
- [x] `.env.example` akurat dan mencerminkan arsitektur target

---

## 6. Risiko dan Mitigasi

| Risiko | Probabilitas | Dampak | Mitigasi |
|---|---|---|---|
| TimescaleDB extension tidak tersedia di host PostgreSQL (bukan Docker) | Sedang | Tinggi | Jalankan qrypscan db via Docker; atau install TimescaleDB di host. Tabel non-hypertable bisa berjalan tanpa extension, tapi kehilangan fitur kompresi dan continuous aggregate. |
| `dotenv` middleware memuat `.env` dari direktori yang salah | Tinggi (sudah terjadi) | Sedang | Fix path di M1.5: gunakan path absolut relatif ke `__dirname` bukan `process.cwd()` |
| Schema migration `00_cleanup.sql` menghapus semua data qrypscan | Tinggi (by design) | Kritis | Jangan pernah jalankan `00_cleanup.sql` di production. Pisahkan cleanup script dari migration normal. Tambahkan guard `IF ENV = 'production' THEN RAISE`. |
| `audit_log_cache` tumbuh tidak terbatas | Rendah | Sedang | TTL di kolom `expires_at` + cleanup job di M3.3 |
| TX-Worker tidak bisa connect ke DB (breaking change M3.1) | Sedang | Sedang | Desain update ke `audit_log_cache` harus best-effort (try/catch, tidak boleh gagalkan transaksi blockchain) |
| Data `identity_mappings` dari `ezsign_db` tidak bisa dimigrasikan | Rendah | Rendah | Di development, reset aman. Di production, gunakan `pg_dump -t identity_mappings ezsign_db` + restore ke schema baru |
| Port 5432 vs 5433 menyebabkan koneksi salah instance | Sudah terjadi | Tinggi | Diselesaikan di M1.1 |

---

## Appendix: Urutan Prioritas Eksekusi

```
M1 (Fondasi)         → Harus selesai dulu, blocking semua milestone lain
  └─→ M2 (Integrasi) → Bisa dikerjakan setelah M1 selesai
        ├─→ M3 (Observabilitas) → Bergantung pada M2
        └─→ M4 (Hardening)     → Bisa paralel dengan M3
```

**Estimasi effort per milestone:**
- M1: Kecil — hanya konfigurasi dan 1 migration file
- M2: Sedang — butuh processor baru di indexer dan update middleware
- M3: Sedang — butuh koordinasi perubahan di 3 komponen (middleware, tx-worker, indexer)
- M4: Kecil–Sedang — mostly konfigurasi infrastruktur

---

*Dokumen ini adalah rencana, bukan implementasi. Setiap milestone harus dikerjakan dengan branch terpisah dan diuji sebelum di-merge.*
