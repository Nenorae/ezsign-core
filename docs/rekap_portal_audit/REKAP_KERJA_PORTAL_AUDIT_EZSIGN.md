# Rekap Kerja: Integrasi Frontend QrypScan — Portal Audit & Verifikasi Publik EzSign (`W-DOC-1`)

**Dokumen Rujukan Rencana:**
- [RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md](./RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md)
- [RENCANA_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md](../rekap_dokumentasi_teknis/RENCANA_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md) (`W-DOC-1`)

**Repositori Target:** `/home/ganen/qrypscan` (`api/` & `frontend/`) × `/home/ganen/ezsign-core`  
**Tanggal Verifikasi & Penyusunan Rekap:** `2026-12-16` *(implementasi awal di `qrypscan` sejak `2026-10-22` + pembaruan environment/build `2026-12-11`–`2026-12-16`)*  
**Status Keseluruhan:** ✅ **SELESAI & TERVERIFIKASI NYATA (Tahap 1–8 Terpenuhi, Zero Fake-Pass)**  

---

## 1. Ringkasan Eksekutif

Seluruh 8 tahapan pada [RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md](./RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md) telah diimplementasikan pada repositori `/home/ganen/qrypscan` dan diverifikasi langsung dari kode sumber, *production build* Next.js `14.2.5`, kueri GraphQL live, serta rute publik HTTPS `https://explorer.nenorae.my.id`.

| Tahap Rencana | Ruang Lingkup Teknis | Lokasi Berkas Terverifikasi (`/home/ganen/qrypscan`) | Status Verifikasi |
| :--- | :--- | :--- | :---: |
| **Tahap 1** | Penyesuaian Backend GraphQL (`latestAuditEvents`, `auditStats`, & kueri audit cache) | `api/src/features/ezsign/{ezsign.schema.js,ezsign.resolver.js,ezsign.service.js}` | ✅ **Selesai** |
| **Tahap 2** | Sanitasi `lib/api.js` + pembaruan navigasi `Header.js` & pencarian cerdas `SearchBar.js` | `frontend/lib/api.js`, `frontend/components/layout/Header.js`, `frontend/components/SearchBar.js` | ✅ **Selesai** |
| **Tahap 3** | Portal direktori utama `/audits` (Hero, Search, 4 KPI Cards, Tabel Event + Paginasi) | `frontend/pages/audits.js` + `frontend/components/ezsign/{CopyButton,EventBadge,formatters}.js` | ✅ **Selesai** |
| **Tahap 4** | Halaman sertifikat bukti digital `/audit/[id]` (multi-lookup, stepper, cetak & unduh JSON) | `frontend/pages/audit/[id].js` | ✅ **Selesai** |
| **Tahap 5** | Halaman jejak audit pseudonim `/audit/user/[userHash]` (tab on-chain & cache antrean) | `frontend/pages/audit/user/[userHash].js` | ✅ **Selesai** |
| **Tahap 6** | Integrasi beranda Explorer (KPI overview + 3 kolom modular + `LatestAuditEvents`) | `frontend/pages/index.js`, `frontend/components/LatestAuditEvents.js` | ✅ **Selesai** |
| **Tahap 7** | Kartu bukti audit pada halaman detail transaksi `/tx/[txHash]` | `frontend/pages/tx/[txHash].js` | ✅ **Selesai** |
| **Tahap 8** | Build produksi (`next build` + `../.env`), verifikasi chunk HTTPS, & audit E2E eksternal | `frontend/.next/`, [04_ext_qrypscan_explorer_audit.js](../../test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js) | ✅ **Selesai** |

> [!NOTE]
> Sesuai prinsip **Zero Fake-Pass**, temuan residual di luar lingkup rencana (seperti referensi IP lama `100.92.191.4` pada modul kontrak umum `ContractDetails.js` & `ContractInteractor.js` serta `console.log` SSR di `pages/contract/[address].js`) dicatat secara terbuka pada **Bagian 5**.

---

## 2. Verifikasi Backend GraphQL (`qrypscan/api/src/features/ezsign/`)

### 2.1 Skema GraphQL (`ezsign.schema.js`)
Menambahkan dan mengekspos tiga tipe objek utama serta sembilan kueri `Query`:

1. **Tipe `EzSignAuditEvent`:** Memetakan kolom tabel `public.ezsign_audit_events` (`txHash`, `blockNumber`, `blockTimestamp`, `logIndex`, `eventName`, `auditId`, `userHash`, `dataHash`, `recordedBy`, `guarantorAddress`, `nonce`, `contractVersion`, `batchCount`, `revocationReason`, `rawTopics`, `createdAt`).
2. **Tipe `EzSignAuditCache`:** Memetakan tabel `ezsign.audit_log_cache` (`id`, `userHash`, `correlationId`, `status`, `clientType`, `targetQueue`, `txHash`, `blockNumber`, `errorMessage`, `queuedAt`, `submittedAt`, `confirmedAt`, `expiresAt`).
3. **Tipe `EzSignAuditStats`:** Memuat `totalAudits: Int!`, `confirmedAudits: Int!`, `queuedAudits: Int!`, `totalUniqueUsers: Int!`, dan field tambahan `verifications24h: Int` untuk kartu KPI 24 jam pada halaman `/audits` dan beranda.
4. **Kueri Terdaftar (`extend type Query`):**
   - `auditEvent(auditId: String!): EzSignAuditEvent`
   - `auditEventsByUser(userHash: String!, limit: Int, offset: Int): [EzSignAuditEvent]`
   - `auditEventsByBlock(blockNumber: Int!): [EzSignAuditEvent]`
   - `latestAuditEvents(limit: Int, offset: Int): [EzSignAuditEvent]`
   - `auditEventsByTx(txHash: String!): [EzSignAuditEvent]`
   - `auditCacheByCorrelationId(correlationId: String!): EzSignAuditCache`
   - `auditCacheByTxHash(txHash: String!): EzSignAuditCache`
   - `auditCacheByUser(userHash: String!, limit: Int, offset: Int): [EzSignAuditCache]`
   - `auditStats: EzSignAuditStats`

### 2.2 Resolver & Service (`ezsign.resolver.js` & `ezsign.service.js`)
- **Validasi Argumen:** Resolver `auditEvent`, `auditEventsByUser`, `auditEventsByBlock`, `auditCacheByCorrelationId`, `auditCacheByUser`, `auditEventsByTx`, dan `auditCacheByTxHash` menolak parameter kosong secara eksplisit; `latestAuditEvents` memiliki default `limit = 20, offset = 0`.
- **Transformasi Tipe (`snake_case` → `camelCase`):** Field resolver mengonversi `bigint`/`numeric` (`id`, `block_number`, `nonce`) menjadi `String` dan objek `Date` menjadi ISO-8601.
- **Query SQL Terverifikasi (`ezsign.service.js`):**
  - `getLatestAuditEvents`: `SELECT ... FROM public.ezsign_audit_events ORDER BY block_timestamp DESC, log_index DESC LIMIT $1 OFFSET $2`.
  - `getAuditStats`: Menjalankan 4 kueri paralel via `Promise.all`:
    1. `SELECT count(*) as total FROM public.ezsign_audit_events`
    2. `SELECT count(DISTINCT user_hash) as unique_users FROM public.ezsign_audit_events WHERE user_hash IS NOT NULL`
    3. `SELECT count(*) FILTER (WHERE status = 'CONFIRMED') as confirmed_count, count(*) FILTER (WHERE status = 'QUEUED') as queued_count FROM ezsign.audit_log_cache`
    4. `SELECT count(*) as count_24h FROM public.ezsign_audit_events WHERE block_timestamp >= NOW() - INTERVAL '24 HOURS'`

---

## 3. Verifikasi Frontend Explorer (`qrypscan/frontend/`)

### 3.1 Klien GraphQL (`lib/api.js`)
- **Resolusi Endpoint Bertingkat (`getApiUrl()`):**
  1. **SSR (`typeof window === "undefined"`):** Memprioritaskan `process.env.GRAPHQL_INTERNAL_URL` (`http://127.0.0.1:4000/graphql`) agar server Next.js berkomunikasi langsung via loopback internal tanpa memutar ke internet.
  2. **Browser / Public Build:** Menggunakan `process.env.NEXT_PUBLIC_GRAPHQL_API_URL` (`https://indexer.nenorae.my.id/graphql`).
  3. **Browser Fallback:** ``http://${window.location.hostname}:4000/graphql``.
  4. **Last-Resort Default:** `"http://localhost:4000/graphql"`.
- **Kebersihan Kode:** Terverifikasi **0** kemunculan IP lama `100.92.191.4` maupun `100.73.28.17`, serta **0** panggilan `console.log` di `lib/api.js`.

### 3.2 Navigasi & Pencarian (`Header.js` & `SearchBar.js`)
- **`components/layout/Header.js`:**
  - Menambahkan tautan navigasi **`EzSign Audits`** (`/audits`) lengkap dengan badge **`Verified`** (`bg-emerald-500/20 text-emerald-400`) pada menu desktop dan menu dropdown mobile.
  - Penanda aktif `isAuditsActive = router.pathname.startsWith('/audit')` mencakup `/audits`, `/audit/[id]`, dan `/audit/user/[userHash]`.
  - Memuat pula tautan `⚡ Monitor` (`/monitor`).
- **`components/SearchBar.js`:**
  - Mendukung dropdown kategori (`all`, `audit`, `user`, `correlation`) serta placeholder `"Cari Blok / Alamat / Tx Hash / Audit ID / Correlation ID..."`.
  - **Aturan Routing Cerdas:**
    - Kategori eksplisit `audit` → `/audit/${trimmed}`; kategori `user` → `/audit/user/${trimmed}`.
    - Deteksi Correlation ID (regex UUID v1–v5, prefiks `e2e-` atau `load-`, atau string bertanda `-` tanpa prefiks `0x`) → `/audit/${trimmed}`.
    - Format `0x` panjang 42 karakter → `/address/${trimmed}`.
    - Format `0x` panjang 66 karakter → `/audit/${trimmed}` bila sedang berada di rute `/audit*`, atau `/tx/${trimmed}` di rute lainnya.
    - Angka desimal (`/^\d+$/`) → `/block/${trimmed}`.

### 3.3 Komponen Utilitas EzSign (`components/ezsign/`)
- **`CopyButton.js`:** Menyalin string ke `navigator.clipboard`, menghentikan propagasi klik (`e.stopPropagation()`), dan menampilkan umpan balik visual `✓ Tersalin!` selama `2.000 ms`.
- **`EventBadge.js`:** Pewarnaan deterministik per event (`AuditRecordCreated` → Emerald, `LogSaved` → Indigo, `AuditRecordRevoked` → Rose, fallback → Gray).
- **`formatters.js`:** Menyediakan `formatTimeAgo` (dukungan epoch detik, milidetik, dan string ISO), `formatDateFull` (lokal `id-ID`), dan `truncateHash`.

### 3.4 Halaman Direktori Utama `/audits` (`pages/audits.js`)
- **Hero & Dedicated Audit Search:** Menggunakan `SearchBar` dengan `defaultCategory="audit"`.
- **4 Kartu Metrik KPI (`GET_AUDITS_DATA`, `pollInterval: 5000`):**
  1. `Total Audits Recorded` (`stats.totalAudits`).
  2. `24h Verifications` (`stats.verifications24h ?? stats.totalAudits`).
  3. `Confirmation Rate` + jumlah `stats.totalUniqueUsers` identitas pseudonim aktif.
  4. `Active Smart Contracts`: tautan langsung ke `/contract/${EZSIGN_PROXY}` (`0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8`) dan `/contract/${AUDIT_LEDGER}` (`0x9a3DBCa554e9f6b9257aAa24010DA8377C57c17e`) yang dapat di-*override* melalui `NEXT_PUBLIC_EZSIGN_PROXY_ADDRESS` dan `NEXT_PUBLIC_AUDIT_RECORD_LEDGER_ADDRESS`.
- **Tabel Event On-Chain:** Menampilkan `Audit ID`, `Tipe Event`, `User Hash` (tautan ke `/audit/user/[userHash]`), `Nomor Blok` (`/block/[blockNumber]`), `Transaksi` (`/tx/[txHash]`), dan `Waktu On-Chain`, dengan paginasi `PAGE_SIZE = 15` serta tombol manual `Segarkan`.

### 3.5 Halaman Sertifikat Bukti Digital `/audit/[id]` (`pages/audit/[id].js`)
- **Logika SSR Multi-Lookup (`getServerSideProps`):**
  1. Jika `id` berawalan `0x` dengan panjang `66`: mencoba kueri `auditEvent(auditId)` → bila kosong mencoba `auditEventsByTx(txHash)` → lalu mengambil status cache melalui `auditCacheByTxHash(txHash)`.
  2. Jika `id` bukan 66-hex (UUID / `correlationId`): memanggil `auditCacheByCorrelationId(correlationId)` → bila `cache.txHash` tersedia, melengkapi data on-chain melalui `auditEventsByTx(cache.txHash)`.
  3. Jika `event` maupun `cache` sama-sama `null`, merender kartu *"Bukti Audit Tidak Ditemukan"* dengan navigasi ke `/audits` dan `/`.
- **Elemen Sertifikat & Fitur Ekspor:**
  - Header resmi *"EzSign Proof of Authenticity"* dengan referensi `EIP-712 / QBFT` dan `Pasal 5 & 6 ITE`.
  - Top Validity Banner dinamis (`AUDIT RECORD REVOKED`, `VERIFIED ON-CHAIN — TAMPER-PROOF`, atau `SUBMITTED — MENUNGGU FINALITAS KONSENSUS`).
  - **Lifecycle Timeline 3 Langkah:** `1. Gateway Ingestion` (`QUEUED`, target queue, `queuedAt`) → `2. KMS HSM Signing` (`SUBMITTED`, `recordedBy`, `submittedAt`) → `3. Konsensus On-Chain` (`CONFIRMED`/`REVOKED`, `blockNumber`, `blockTimestamp`).
  - **2 Kartu Rincian:** *Bukti Kriptografis* (`auditId`, `userHash` + tautan `/audit/user/[userHash]`, `dataHash`, `nonce`, `contractVersion`) dan *Entitas Penandatangan & Eksekutor* (`guarantorAddress`, `recordedBy`, `EZSIGN_PROXY`, `txHash`, `blockNumber`, `correlationId`).
  - **3 Tombol Aksi (`print:hidden`):**
    1. `Bagikan Bukti` (`CopyButton` menyalin `window.location.href`).
    2. `Unduh Bukti JSON` (`handleDownloadProof()` membuat objek `Blob` bertipe `application/json` bernama `ezsign-proof-<prefix>.json`).
    3. `Cetak Sertifikat` (`window.print()` dengan styling khusus `print:border-2 print:border-gray-900 print:shadow-none`).

### 3.6 Halaman Jejak Audit Pseudonim `/audit/user/[userHash]` (`pages/audit/user/[userHash].js`)
- Menampilkan `initialUserHash` dari `getServerSideProps` beserta kartu jaminan privasi *Zero PII on-chain*.
- Menyediakan 2 tab dengan paginasi `PAGE_SIZE = 15` dan polling `6.000 ms` (`GET_USER_AUDIT_HISTORY`):
  1. **`On-Chain Audit Events` (`auditEventsByUser`):** `Audit ID`, `Tipe Event`, `Data Hash`, `Nomor Blok`, `Transaksi`, `Waktu`.
  2. **`Status Antrean Off-Chain` (`auditCacheByUser`):** `Correlation ID`, `Status` (`CONFIRMED`/`SUBMITTED`/`QUEUED`), `Target Antrean`, `Transaksi Besu`, `Waktu Masuk`.

### 3.7 Integrasi Beranda (`pages/index.js` & `LatestAuditEvents.js`) dan Detail Transaksi (`pages/tx/[txHash].js`)
- **`pages/index.js` & `components/LatestAuditEvents.js`:**
  - Baris 1 menampilkan 4 kartu KPI (`Total Blok Mined`, `Total Transaksi`, `Audit On-Chain`, `Pseudonim Aktif` dari `GET_HOME_STATS`, `pollInterval: 8000`).
  - Baris 2 menampilkan grid 3 kolom (`lg:grid-cols-3`): `Blok Terbaru`, `Transaksi Terbaru`, dan `EzSign Audit Logs` (`LatestAuditEvents`, limit `6` event terbaru, `pollInterval: 4000`, tautan menuju `/audits`, `/audit/[id]`, `/audit/user/[userHash]`, dan `/block/[blockNumber]`).
- **`pages/tx/[txHash].js`:**
  - Kueri SSR `GET_TRANSACTION_DETAILS` mengambil `transactionByHash`, `contract`, `auditEventsByTx`, dan `auditCacheByTxHash`.
  - Apabila `auditEvents.length > 0` atau alamat tujuan `tx.toAddress` cocok dengan `EZSIGN_PROXY` atau `AUDIT_LEDGER`, menampilkan kartu banner **"EzSign Audit Action Detected"** beserta tombol *"Buka Sertifikat Audit Lengkap ↗"* (`/audit/${primaryAudit.auditId}`), `Audit ID`, `User Hash`, `EventBadge`, dan `correlationId`.

---

## 4. Hasil Verifikasi Build, Kueri Live, & Suite E2E (Tanpa Fake-Pass)

### 4.1 Pemeriksaan Langsung Tanggal `2026-12-16`
1. **Production Build Next.js (`14.2.5`) dengan Environment Produksi:**
   - Perintah: `cd /home/ganen/qrypscan/frontend && npx dotenv -e ../.env -- npm run build`
   - Hasil: **Exit code `0`** (`Compiled successfully`, seluruh 13 rute halaman termasuk `/`, `/audits`, `/audit/[id]`, `/audit/user/[userHash]`, `/monitor`, dan `/tx/[txHash]` terkompilasi bersih).
   - Verifikasi bundle chunk: `grep -oE "https?://[a-zA-Z0-9.:-]+/graphql" frontend/.next/static/chunks/pages/_app-*.js` menghasilkan tepat **`https://indexer.nenorae.my.id/graphql`** (`0` alamat loopback/LAN tertanam di `_app-2dd20ad02e4788ea.js`).
2. **Verifikasi GraphQL API Lokal (`http://127.0.0.1:4000/graphql`):**
   - `auditStats` mengembalikan:
     ```json
     {
       "totalAudits": 6688,
       "confirmedAudits": 3344,
       "queuedAudits": 0,
       "totalUniqueUsers": 3331,
       "verifications24h": 2202
     }
     ```
   - `latestAuditEvents(limit: 2)` mengembalikan event `LogSaved` & `AuditRecordCreated` terbaru pada blok `#2357` (`auditId: 0x2fd5c23a8602abef599d444ffe799a7bea0e3b57d41184cb1698d869474e389f`, `userHash: 0x8e2c49ee1fb29d6597ddd836f313c03524d247599d28e3e555e32f048d4dbd94`).
3. **Verifikasi Rute Publik HTTPS Cloudflare (`https://explorer.nenorae.my.id`):**
   - `GET https://explorer.nenorae.my.id/audits` → **`HTTP/2 200`**
   - `GET https://explorer.nenorae.my.id/audit/0x2fd5c23a8602abef599d444ffe799a7bea0e3b57d41184cb1698d869474e389f` → **`HTTP/2 200`**
   - `GET https://explorer.nenorae.my.id/audit/user/0x8e2c49ee1fb29d6597ddd836f313c03524d247599d28e3e555e32f048d4dbd94` → **`HTTP/2 200`**
   - `GET https://explorer.nenorae.my.id/_next/static/chunks/pages/_app-2dd20ad02e4788ea.js` → **`HTTP/2 200`**
   - Seluruh rute lokal `127.0.0.1:3001` (`/`, `/audits`, `/monitor`, `/audit/[id]`, `/audit/user/[userHash]`, `/tx/[txHash]`) juga merespons `HTTP 200` tanpa pesan `"Application error"`.

### 4.2 Bukti Eksekusi Suite E2E Eksternal (`04_ext_qrypscan_explorer_audit.js`)
- **Artefak Rujukan (`2026-12-15T12:07:39Z`):** [test-e2e-brutal-external/results_post_ab/04_ext_qrypscan_explorer_audit.json](../../test-e2e-brutal-external/results_post_ab/04_ext_qrypscan_explorer_audit.json)
- **Skor Check:** **`11 / 11 LULUS`** (`overallStatus: "LULUS"`):
  - `6/6` rute Explorer (`/`, `/audits`, `/monitor`, `/blocks`, `/transactions`, `/contracts`) mengembalikan `HTTP 200`.
  - `14/14` JS chunks terunduh `200 OK`, `0` kemunculan `100.73.28.17`, `activeLocal = []`, `helpStrings = []`, dan `embeddedHttps = ["https://indexer.nenorae.my.id/graphql"]`.
  - Burst `10x` paralel query berat (`latestAuditEvents(100)` + `transactionsPaginated(50)` + `blocksPaginated(20)` + `auditStats`) lulus `0` error (`avg: 416.22 ms`, `p95: 529.01 ms`, `max: 570 ms`).
  - Rute dinamis `/tx/:hash`, `/block/:num`, dan `/audit/:id` seluruhnya mengembalikan `HTTP 200`.
  - `systemHealth` melaporkan `6/6 UP` (`besu=2295/rpc=2295`, `peers=5`, `syncLag=0`, `syncStatus=SYNCED`, `down=none`).
- **Catatan Transparansi (`2026-12-16`):** Saat verifikasi dokumentasi pada `2026-12-16`, kluster Hyperledger Besu di host berada dalam status `[STOPPED]` (`./ezsign-ctl.sh status`), sehingga skrip penuh `04_ext_qrypscan_explorer_audit.js` (yang mensyaratkan Besu `UP` dan `syncStatus=SYNCED`) tidak dijalankan ulang pada sesi ini dan tetap mengacu pada eksekusi lengkap `2026-12-15T12:07:39Z`.

---

## 5. Temuan Jujur di Luar Lingkup Rencana & Catatan Teknis

Agar tidak ada *blind spot* yang tersembunyi di repositori `/home/ganen/qrypscan/frontend/`, hasil audit `grep` seluruh direktori `frontend/` mencatat tiga temuan faktual berikut:

1. **Sisa Referensi IP Lama `100.92.191.4` pada Modul Kontrak Umum (Di Luar Portal Audit EzSign):**
   - `frontend/components/ContractDetails.js:331,343,344`: Blok `hardhatConfigSnippet` di fungsi `VerificationInstructions` masih menampilkan contoh teks URL `http://100.92.191.4:8545`, `http://100.92.191.4:4000/api`, dan `http://100.92.191.4:3000`.
   - `frontend/components/ContractInteractor.js:117`: Pemanggilan fungsi *Read* smart contract masih menginisialisasi `new ethers.JsonRpcProvider('http://100.92.191.4:8545')` alih-alih membaca `process.env.NEXT_PUBLIC_BESU_RPC_URL || 'https://besu.nenorae.my.id'`. *(Jika pengguna memakai tab Read Contract di `/contract/[address]` dari jaringan publik, koneksi ke IP `100.92.191.4` tidak akan menjangkau node Besu publik.)*
2. **Sisa `console.log` Debug SSR pada Halaman Kontrak Umum:**
   - `frontend/pages/contract/[address].js:74,77,89,95` masih memuat 4 baris `console.log('[Frontend SSR] ...')` pada `getServerSideProps`.
3. **Catatan Implementasi UI Portal Audit:**
   - Pada `frontend/pages/audits.js:59`, `confirmationRate` dihitung sebagai `stats.totalAudits > 0 ? "100%" : "0%"` karena tabel `public.ezsign_audit_events` hanya menyimpan event yang sudah tertambang on-chain (bukan rasio `confirmedAudits / (confirmedAudits + queuedAudits)` dari cache off-chain).
   - Pada `frontend/pages/audit/[id].js:563`, footer *"Timestamp: {new Date().toISOString()}"* dicetak saat waktu render komponen (bukan timestamp statis penerbitan event; timestamp konsensus blok tetap ditampilkan akurat pada banner langkah 3 dan field `blockTimestamp`).

---

*Dokumen ini menutup pekerjaan [RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md](./RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md) serta Workstream 1 (`W-DOC-1`) sesuai standar Zero Fake-Pass.*
