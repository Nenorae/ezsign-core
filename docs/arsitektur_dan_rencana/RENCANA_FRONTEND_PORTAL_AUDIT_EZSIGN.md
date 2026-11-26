# Dokumen Rencana Teknis: Integrasi Frontend QrypScan — Portal Audit & Verifikasi Publik EzSign

**Versi Dokumen:** 1.0  
**Tanggal:** 22 Oktober 2026  
**Target Komponen:** `qrypscan/frontend` (Next.js 14, React 18, Tailwind CSS, Apollo Client) & `qrypscan/api` (GraphQL)  
**Status:** Perencanaan Teknis & Spesifikasi Komprehensif  

---

## Daftar Isi

1. [Tujuan & Visi Desain UI/UX](#1-tujuan--visi-desain-uiux)
2. [Peta Kebutuhan Fungsional & Persona Pengguna](#2-peta-kebutuhan-fungsional--persona-pengguna)
3. [Daftar Halaman Baru (New Pages)](#3-daftar-halaman-baru-new-pages)
   - [3.1 Halaman Direktori & Portal Utama: `/audits`](#31-halaman-direktori--portal-utama-audits)
   - [3.2 Halaman Sertifikat & Bukti Digital: `/audit/[id]`](#32-halaman-sertifikat--bukti-digital-auditid)
   - [3.3 Halaman Jejak Audit Pseudonim: `/audit/user/[userHash]`](#33-halaman-jejak-audit-pseudonim-audituseruserhash)
4. [Daftar Komponen yang Harus Disesuaikan (Refactoring & Enhancements)](#4-daftar-komponen-yang-harus-disesuaikan)
   - [4.1 Navigasi Terpadu: `Header.js`](#41-navigasi-terpadu-headerjs)
   - [4.2 Pencarian Cerdas Universal: `SearchBar.js`](#42-pencarian-cerdas-universal-searchbarjs)
   - [4.3 Dashboard Beranda Explorer: `pages/index.js`](#43-dashboard-beranda-explorer-pagesindexjs)
   - [4.4 Integrasi Bukti pada Halaman Transaksi: `pages/tx/[txHash].js`](#44-integrasi-bukti-pada-halaman-transaksi-pagestxtxhashjs)
   - [4.5 Sanitasi Klien GraphQL: `lib/api.js`](#45-sanitasi-klien-graphql-libapijs)
5. [Penyesuaian Backend GraphQL API (Dukungan Data)](#5-penyesuaian-backend-graphql-api)
6. [Prinsip Desain, Tema (Dark/Light), dan Clean Code](#6-prinsip-desain-tema-darklight-dan-clean-code)
7. [Tahapan Implementasi Bertahap (Action Plan)](#7-tahapan-implementasi-bertahap-action-plan)

---

## 1. Tujuan & Visi Desain UI/UX

Tujuan utama dari integrasi ini adalah **menghubungkan lapisan data audit on-chain & off-chain yang telah disatukan pada Milestone 1–4 ke dalam antarmuka visual yang modern, bersih, intuitif, dan terpadu** di block explorer QrypScan.

### Prinsip Utama Tampilan:
1. **Bersih & Terpadu (*Clean & Integrated*)**:
   - EzSign tidak ditempatkan sebagai aplikasi terpisah atau "asing", melainkan terintegrasi mulus sebagai modul fitur kelas satu (*first-class feature*) di dalam QrypScan Explorer.
   - Mengikuti konsistensi desain QrypScan: *palette* warna gelap (Tailwind `bg-gray-900`, `border-gray-800`, `text-gray-100`) dan terang (`bg-gray-50`, `border-gray-300`, `text-gray-900`), sudut tumpul (*rounded cards*), dan font monospace untuk data heksadesimal.
2. **Kredibilitas Bukti Hukum Digital (*Tamper-Proof Proof of Authenticity*)**:
   - Halaman detail audit disajikan layaknya **Sertifikat Audit Digital Resmi**, menonjolkan keabsahan on-chain (stempel waktu QBFT, nomor blok, alamat guarantor, dan hash kriptografis).
3. **Privasi PII Terjaga (*Zero PII Leakage*)**:
   - Seluruh identitas pengguna ditampilkan dalam format pseudonim `userHash` (HMAC-SHA256). Tidak ada nama, NIK, atau data sensitif yang bocor ke web publik.

---

## 2. Peta Kebutuhan Fungsional & Persona Pengguna

```
┌────────────────────────────────────────────────────────────────────────┐
│                        PENGGUNA EXPLORER WEB                           │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
         ┌─────────────────────────┴─────────────────────────┐
         ▼                                                   ▼
┌─────────────────────────────────┐       ┌──────────────────────────────────┐
│  AUDITOR HUKUM / PUBLIK UMUM    │       │  PENGEMBANG / OPERATOR SISTEM    │
│  • Verifikasi keaslian dokumen  │       │  • Lacak siklus hidup verifikasi │
│  • Validasi tanda tangan        │       │  • Pantau latensi asinkron       │
│  • Cek timestamp on-chain Besu  │       │  • Debugging via Correlation ID  │
└─────────────────────────────────┘       └──────────────────────────────────┘
```

### Kebutuhan Fungsional:
1. **Pencarian Multi-Kunci**: Pengguna dapat mencari berdasarkan:
   - `Audit ID` (bytes32 format `0x...`)
   - `User Hash` (bytes32 format `0x...`)
   - `Correlation ID` (UUID format `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`)
   - `Transaction Hash` / `Block Number`
2. **Visualisasi Siklus Hidup Verifikasi (*Lifecycle Timeline*)**:
   - Menampilkan tahapan transisi status:  
     $$\text{Diterima Gateway (QUEUED)} \longrightarrow \text{KMS Signed (SUBMITTED)} \longrightarrow \text{Mined Besu (CONFIRMED)}$$
3. **Ekspor & Cetak Bukti**: Tombol untuk mencetak sertifikat bukti verifikasi (*Print-ready certificate view*) atau mengunduh ringkasan bukti dalam format JSON.
4. **Copy to Clipboard Instan**: Tombol satu-klik untuk menyalin hash 66-karakter atau alamat 42-karakter.

---

## 3. Daftar Halaman Baru (New Pages)

### 3.1 Halaman Direktori & Portal Utama: `/audits` (`pages/audits.js`)

**Tujuan**: Menjadi pintu gerbang utama eksplorasi data audit EzSign.

#### Elemen Komponen Halaman:
1. **Hero Section & Universal Audit Search**:
   - Judul: *"EzSign On-Chain Audit Explorer"*.
   - Subjudul: *"Verifikasi keaslian dokumen, identitas pseudonim, dan jejak waktu digital pada konsensus Hyperledger Besu."*
   - Input bar pencarian khusus audit dengan tombol verifikasi instan.
2. **Statistik Metrik Global (KPI Cards)**:
   - **Total Audits Recorded**: Angka total audit yang tercatat di blockchain.
   - **24h Verifications**: Jumlah transaksi audit dalam 24 jam terakhir.
   - **On-Chain Confirmation Rate**: Persentase verifikasi berstatus `CONFIRMED` (100%).
   - **Active Smart Contracts**: Menampilkan alamat `EzSignLoggingProxy` dan `AuditRecordLedger`.
3. **Tabel Audit Terkini (*Recent Audit Events Table*)**:
   - Kolom:
     - `Audit ID` (dipotong 10 karakter awal...akhir, dengan tooltip & tombol salin).
     - `Tipe Event` (`AuditRecordCreated` hijau, `LogSaved` biru, `AuditRecordRevoked` merah).
     - `User Hash` (pseudonim).
     - `Nomor Blok` (link ke `/block/[blockNumber]`).
     - `Transaksi` (link ke `/tx/[txHash]`).
     - `Waktu On-Chain` (format relatif misal "2 menit lalu" + ISO saat di-hover).
   - Dilengkapi *pagination* (Previous / Next).

---

### 3.2 Halaman Sertifikat & Bukti Digital: `/audit/[id]` (`pages/audit/[id].js`)

**Tujuan**: Menampilkan lembar pembuktian legal digital secara komprehensif untuk satu rekaman audit tertentu.

#### Logika Penanganan Parameter `[id]`:
- Komponen cerdas memeriksa tipe string `id`:
  - Jika format `0x...` (66 karakter) $\rightarrow$ Panggil query `auditEvent(auditId: $id)`.
  - Jika format UUID (`xxxxxxxx-xxxx-...`) $\rightarrow$ Panggil query `auditCacheByCorrelationId(correlationId: $id)`.
  - Jika ditemukan cache yang memiliki `tx_hash` $\rightarrow$ Hubungkan ke event on-chain secara otomatis.

#### Elemen Komponen Halaman:
1. **Badge Status Keabsahan (Top Banner)**:
   - Status Hijau Solid: `✓ VERIFIED ON-CHAIN — TAMPER-PROOF`
   - Keterangan: *"Rekaman audit ini telah tertambang secara permanen pada konsensus blok Hyperledger Besu."*
2. **Visualisasi Timeline Siklus Hidup (Progress Stepper)**:
   - **Langkah 1 (Gateway)**: Status `QUEUED`, stempel waktu `queued_at`, target antrean RabbitMQ.
   - **Langkah 2 (KMS Signing)**: Status `SUBMITTED`, stempel waktu `submitted_at`, Tx Hash Besu.
   - **Langkah 3 (Konsensus On-Chain)**: Status `CONFIRMED`, stempel waktu `confirmed_at`, Blok `#1102`.
3. **Kartu Bukti Kriptografis (Cryptographic Proof Card)**:
   - `Audit ID` (Bytes32 digest).
   - `User Hash` (Identitas pseudonim HMAC-SHA256 pemegang hak).
   - `Data Hash` (Integritas dokumen yang diaudit).
   - `Nonce Registrasi` (Anti-replay nonce EIP-712).
   - `Versi Kontrak` (e.g. `1.0.0`).
4. **Kartu Validasi Otorisasi (Parties & Signers)**:
   - `Guarantor Address` (Pihak penjamin hukum / penandatangan EIP-712).
   - `Worker Submitter` (Node wallet yang mengeksekusi transaksi).
   - `Target Smart Contract` (Alamat Transparent Proxy).
5. **Tombol Aksi**:
   - `Salin Tautan Bukti (Share URL)`
   - `Unduh Bukti JSON (Download Raw Proof)`
   - `Cetak Sertifikat (Print / PDF View)`

---

### 3.3 Halaman Jejak Audit Pseudonim: `/audit/user/[userHash]` (`pages/audit/user/[userHash].js`)

**Tujuan**: Menampilkan seluruh riwayat audit milik satu entitas pengguna pseudonim.
- Menampilkan daftar semua dokumen/aktivitas yang pernah diverifikasi oleh `userHash` tersebut.
- Membantu pemilik identitas (atau auditor yang memegang userHash) melihat riwayat kepatuhan tanpa perlu membuka identitas asli (KTP/Paspor tetap terlindungi di off-chain).

---

## 4. Komponen yang Harus Disesuaikan (Refactoring)

### 4.1 Navigasi Terpadu: `components/layout/Header.js`
- **Kondisi Saat Ini**: Hanya memuat menu `Home`, `Blocks`, `Transactions`, `Contracts`.
- **Penyesuaian**:
  - Tambahkan menu navigasi **`EzSign Audits`** yang mengarah ke `/audits`.
  - Berikan penanda aktif (*active tab highlight*) saat pengguna berada di rute `/audits` atau `/audit/...`.
  - Berikan badge kecil *"Verified"* di samping menu untuk menegaskan fungsi pembuktian digital.

---

### 4.2 Pencarian Cerdas Universal: `components/SearchBar.js`
- **Kondisi Saat Ini**:
  - Hanya menerima alamat 42-karakter, tx-hash 66-karakter, dan angka blok.
  - Jika pengguna memasukkan UUID Correlation ID (`c83c9c4e-e723-...`), sistem menampilkan alert *"Input tidak valid"*.
- **Penyesuaian**:
  1. **Deteksi UUID Correlation ID**:
     ```javascript
     const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmedQuery);
     if (isUuid) {
       router.push(`/audit/${trimmedQuery}`);
       return;
     }
     ```
  2. **Dukungan Audit ID (66 karakter)**:
     - Jika hash 66-karakter bukan transaksi biasa atau pengguna memilih filter Audit, sediakan fallback cerdas atau tombol alternatif *"Cari di EzSign Audits"*.
  3. **Penyempurnaan Placeholder**:
     - Ubah teks placeholder menjadi:  
       `"Cari Blok / Alamat / Tx Hash / Audit ID / Correlation ID..."`

---

### 4.3 Dashboard Beranda Explorer: `pages/index.js`
- **Kondisi Saat Ini**:
  - Hanya menampilkan grid dua kolom: *"Latest Blocks"* dan *"Latest Transactions"*.
- **Penyesuaian**:
  - Buat komponen baru `components/LatestAuditEvents.js`.
  - Tata ulang beranda menjadi tata letak modular:
    - Baris 1: Ringkasan Metrik Jaringan & Metrik Audit EzSign (Total Transaksi, Total Blok, Total Audit Terverifikasi).
    - Baris 2: Tiga Kolom Sejajar (atau Grid 2+1):
      - Kolom 1: *Latest Blocks*
      - Kolom 2: *Latest Transactions*
      - Kolom 3: *Latest EzSign Audit Logs* (menampilkan event `AuditRecordCreated` dan `LogSaved` yang baru masuk).

---

### 4.4 Integrasi Bukti pada Halaman Transaksi: `pages/tx/[txHash].js`
- **Kondisi Saat Ini**:
  - Hanya menampilkan rincian umum transaksi Ethereum (From, To, Value, Gas, Logs).
- **Penyesuaian**:
  - Jika transaksi memanggil alamat `EZSIGN_PROXY_ADDRESS` atau `AUDIT_RECORD_LEDGER_ADDRESS`:
    - Tampilkan kartu khusus: **"EzSign Audit Action Detected"**.
    - Tampilkan ringkasan Audit ID dan tombol pintas: *"Buka Sertifikat Audit Lengkap ↗"*.

---

### 4.5 Sanitasi Klien GraphQL: `lib/api.js`
- **Kondisi Saat Ini**:
  - Masih terdapat fallback hardcode IP lama: `http://100.92.191.4:4000/graphql`.
  - Terdapat baris `console.log` debug mentah di browser.
- **Penyesuaian**:
  - Hapus seluruh fallback IP hardcode.
  - Gunakan `process.env.NEXT_PUBLIC_GRAPHQL_API_URL || "http://localhost:4000/graphql"`.
  - Bersihkan log debug konsol agar tampilan bersih dan siap produksi.

---

## 5. Penyesuaian Backend GraphQL API

Untuk menyuplai data ke halaman `/audits` dan widget beranda secara efisien, backend di `qrypscan/api` memerlukan penambahan 2 kueri ringan:

1. **Kueri `latestAuditEvents(limit: Int, offset: Int)`**:
   - Di `ezsign.schema.js`:
     ```graphql
     extend type Query {
       latestAuditEvents(limit: Int, offset: Int): [EzSignAuditEvent]
       auditStats: EzSignAuditStats
     }

     type EzSignAuditStats {
       totalAudits: Int!
       confirmedAudits: Int!
       queuedAudits: Int!
       totalUniqueUsers: Int!
     }
     ```
   - Di `ezsign.service.js`:
     - Tambahkan fungsi kueri `SELECT * FROM public.ezsign_audit_events ORDER BY block_timestamp DESC, log_index DESC LIMIT $1 OFFSET $2;`
     - Tambahkan agregasi hitungan statistik dari `public.ezsign_audit_events` dan `ezsign.audit_log_cache`.
   - Di `ezsign.resolver.js`:
     - Daftarkan resolver untuk `latestAuditEvents` dan `auditStats`.

---

## 6. Prinsip Desain, Tema (Dark/Light), dan Clean Code

### Panduan Desain Antarmuka:
1. **Palet Warna Status**:
   - `CONFIRMED` / `AuditRecordCreated`: Hijau Emerald (`bg-emerald-500/10 text-emerald-400 border-emerald-500/20`).
   - `SUBMITTED` / `LogSaved`: Biru Indigo (`bg-indigo-500/10 text-indigo-400 border-indigo-500/20`).
   - `QUEUED`: Kuning Amber (`bg-amber-500/10 text-amber-400 border-amber-500/20`).
   - `FAILED` / `AuditRecordRevoked`: Merah Rose (`bg-rose-500/10 text-rose-400 border-rose-500/20`).
2. **Tipografi & Data Hash**:
   - Gunakan font monospace (`font-mono`) untuk Audit ID, Tx Hash, dan User Hash.
   - Selalu sediakan tombol salin dengan indikator tooltip *"Tersalin!"*.
3. **Responsivitas**:
   - Antarmuka wajib responsif mulai dari layar ponsel (375px) hingga layar monitor lebar (4K) menggunakan utilitas breakpoint Tailwind (`sm:`, `md:`, `lg:`, `xl:`).
4. **Dukungan Tema Ganda**:
   - Memanfaatkan `ThemeContext` yang sudah ada, sehingga transisi antara mode terang (Light) dan gelap (Dark) berjalan konsisten tanpa kedipan (*flicker-free*).

---

## 7. Tahapan Implementasi Bertahap (Action Plan)

Berikut rencana pengerjaan terstruktur yang akan dieksekusi:

```
[Tahap 1] Penyesuaian Backend API (Query latestAuditEvents & auditStats)
    │
    ▼
[Tahap 2] Pembersihan lib/api.js & Pembaruan Header.js serta SearchBar.js
    │
    ▼
[Tahap 3] Pembuatan Halaman Utama /audits (Tabel Interaktif & Metrik)
    │
    ▼
[Tahap 4] Pembuatan Halaman Detail /audit/[id] (Sertifikat Bukti Digital)
    │
    ▼
[Tahap 5] Pembuatan Halaman Riwayat /audit/user/[userHash]
    │
    ▼
[Tahap 6] Integrasi Beranda (pages/index.js & components/LatestAuditEvents.js)
    │
    ▼
[Tahap 7] Integrasi Kartu Audit pada Halaman Transaksi (pages/tx/[txHash].js)
    │
    ▼
[Tahap 8] Pengujian Visual, Build Production (next build), & Verifikasi E2E
```

---

*Dokumen ini menjadi acuan spesifikasi resmi untuk implementasi Frontend Portal Audit EzSign pada ekosistem QrypScan.*
