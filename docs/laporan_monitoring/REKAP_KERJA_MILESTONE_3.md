# LAPORAN PROGRES DAN VERIFIKASI KERJA — MILESTONE 3
**Sistem Monitoring Terpadu (Single-Pane-of-Glass)**  
**Modul:** Laman Web Monitoring Terpadu (`/monitor` di `qrypscan/frontend`)  
**Ekosistem:** Hyperledger Besu × EzSign-Core × QrypScan × Qrypta  
**Tanggal Eksekusi:** 26 November 2026  
**Status Eksekusi:** **BERHASIL LENGKAP (ALL KPIs VERIFIED — ZERO FAKE PASS)**

---

## 1. Ringkasan Eksekutif

Milestone 3 mengintegrasikan seluruh telemetri backend dari Milestone 1 (skema database & error instrumentation) dan Milestone 2 (GraphQL aggregated health & pipeline API) ke dalam satu antarmuka visual terpadu (*Single-Pane-of-Glass*) pada rute `/monitor` di `qrypscan/frontend`. 

Implementasi ini menghilangkan friksi operasional harian berupa keharusan membuka terminal konsol atau berpindah-pindah tab browser (*zero context-switching*). Antarmuka web dibangun menggunakan Next.js (Pages router) dan Tailwind CSS dengan tema adaptif (*Dark/Light Mode*), kontras tinggi untuk kebutuhan proyektor sidang akademik, mekanisme *client-side polling* non-blocking (interval 4 detik), kontrol interaktif *Pause/Resume*, filter multi-status (termasuk deteksi transaksi *STUCK*), serta panel diagnostik *Error Inspector Drawer* yang membedah akar penyebab kegagalan (*error_stage*) beserta rekomendasi tindakan korektif dan perintah CLI.

Seluruh kriteria penerimaan (*Definition of Done*) telah diuji secara menyeluruh melalui simulasi transaksi riil, pemeriksaan headless browser via Chrome DevTools Protocol (CDP), serta verifikasi transisi status *end-to-end*.

---

## 2. Matriks Akuntabilitas & Verifikasi KPI (Definition of Done)

| No | Target KPI (Definition of Done) | Status | Bukti Empiris & Hasil Verifikasi Riil |
| :---: | :--- | :---: | :--- |
| **1** | Seluruh status 6 layanan dan alur transaksi dapat dipantau dalam **1 tab browser** tanpa perlu membuka terminal konsol. | **TERPENUHI** | Halaman `/monitor` memuat 6 kartu metrik layanan: Besu RPC (`#763`, 5 peers, 16ms), Vault KMS (`UNSEALED`, 9ms), RabbitMQ (`0 ready`, `0 unack`, `0 DLQ`), Redis Nonce (`ONLINE`, 10ms), TX-Worker (`ACTIVE`, heartbeat aktif), dan Fastify Middleware (`ONLINE`, 7ms), lengkap dengan pita ringkasan *Sync Lag* (`0 blok [SYNCED]`) dan agregat 24 jam. |
| **2** | Saat transaksi dikirim dari klien/Postman, perpindahan visual *stepper* dari `QUEUED` $\rightarrow$ `SUBMITTED` $\rightarrow$ `CONFIRMED` terpantau seketika dalam jeda maksimal **4 detik**. | **TERPENUHI** | Transaksi uji `test-milestone3-live-001` (Correlation ID: `c0cf6b7c-90cc-4315-a218-e8e7cfe1d5eb`) dikirim via `POST /api/v1/verify-identity` pada 11:46:33.104Z. Transisi status dari `QUEUED` $\rightarrow$ `SUBMITTED` (11:46:33.238Z) $\rightarrow$ `CONFIRMED` (11:46:36.449Z, Blok #761) tercapai dalam total waktu 3.345 ms (< 4s polling cycle). Stepper visual langsung menampilkan 3 centang hijau `✓-✓-✓`. |
| **3** | Fitur **Pause/Resume** berjalan lancar untuk keperluan presentasi tanpa freeze atau kehilangan state tabel. | **TERPENUHI** | Diuji via simulasi klik interaktif CDP: Tombol `Jeda (Pause)` mengubah badge header menjadi `DIJEDA` (kuning) dan menonaktifkan polling Apollo (`pollInterval: 0`). Penekanan `Lanjutkan Polling` memulihkan status `LIVE (4s)` (hijau berkedip) dan mengeksekusi *network refetch* seketika. |
| **4** | **Error Inspector** menampilkan `error_stage`, `error_message`, dan saran aksi yang relevan untuk setiap transaksi gagal atau macet. | **TERPENUHI** | Klik detail pada transaksi `8c2ee2be-4cff-49e0-82c4-fe719775db0d` membuka drawer diagnostik: Menampilkan `Tahap Gagal: WORKER_BESU_RPC`, pesan teknis `"Intrinsic gas exceeds gas limit"`, saran perbaikan gas/RPC, dan perintah CLI `curl -s -X POST http://127.0.0.1:8545 ...`. |
| **5** | Tampilan responsif, kontras tinggi, dan terbaca jelas pada layar proyektor sidang/presentasi (*dark mode* & *light mode*). | **TERPENUHI** | Menggunakan layout Tailwind CSS flex/grid (`grid-cols-2 md:grid-cols-3 lg:grid-cols-6`), palette warna standar proyektor (Emerald-500, Amber-500, Red-500), font monospaced untuk hash/ID, serta badge status dengan kontras semantik tinggi. |

---

## 3. Detail Modifikasi Kode & Arsitektur Frontend

Struktur komponen dirancang modular dan pipih (*flat modular architecture*) pada direktori `/home/ganen/qrypscan/frontend/`:

```text
qrypscan/frontend/
├── components/
│   ├── layout/
│   │   └── Header.js                  <-- [MODIFIKASI] Navigasi link ⚡ Monitor (Desktop & Mobile)
│   └── monitor/                       <-- [BARU]
│       ├── PipelineStepper.js         <-- Visual 3-stage indicator (Antrean, Eksekusi, On-Chain)
│       ├── SystemHealthBar.js         <-- 6 Service Health Cards + Summary Ribbon
│       └── ErrorInspectorDrawer.js    <-- Slide-over diagnostic modal & remedial actions
└── pages/
    └── monitor.js                     <-- [BARU] Halaman utama dashboard monitoring terpadu
```

### 3.1. Navigasi Terintegrasi (`Header.js`)
Link navigasi `/monitor` ditambahkan pada `Header.js` baik untuk menu desktop maupun menu *dropdown* mobile. Kondisi aktif (`active state`) diikat pada `router.pathname.startsWith('/monitor')` dengan highlight warna biru (`bg-blue-600 text-white`).

### 3.2. Komponen Stepper Pipeline Visual (`PipelineStepper.js`)
Komponen visual 3 titik tahapan:
1. **Antrean (`QUEUED`):** Titik 0.
2. **Eksekusi (`SUBMITTED`):** Titik 1 (Interaksi Redis Nonce, Vault Sign, Besu RPC).
3. **On-Chain (`CONFIRMED`):** Titik 2 (Konsensus QBFT & Blok Final).

Logika penandaan warna:
- **Hijau (`bg-emerald-500`, centang `✓`):** Tahap sukses terlewati.
- **Biru Berkedip (`bg-blue-500 animate-pulse`):** Sedang dalam proses normal.
- **Kuning Berkedip (`bg-amber-500 animate-pulse`, titik `•`):** Transaksi mengalami keterlambatan (*STUCK*).
- **Merah (`bg-red-500`, silang `×`):** Lokasi kegagalan spesifik yang dipetakan dari `error_stage`:
  - `MIDDLEWARE_*` $\rightarrow$ Tahap Antrean (Titik 0).
  - `WORKER_*` $\rightarrow$ Tahap Eksekusi (Titik 1).
  - `INDEXER_*` $\rightarrow$ Tahap On-Chain (Titik 2).

### 3.3. Health Top Bar & Summary Ribbon (`SystemHealthBar.js`)
- **6 Kartu Layanan:** Merender metrik kunci dari Besu RPC, Vault KMS, RabbitMQ Broker, Redis Nonce, TX-Worker, dan Fastify Middleware.
- **Deteksi Kondisi Rusak:** Jika status `DOWN` atau `DEGRADED`, border kartu otomatis berganti menjadi merah/amber dengan teks error deskriptif. Jika RabbitMQ mendeteksi antrean DLQ > 0, kartu menampilkan badge peringatan.
- **Summary Ribbon:** Menyajikan `Sync Lag` (selisih blok Besu vs database), ringkasan pipeline 24 jam (jumlah konfirmasi, aktif, gagal, macet), rata-rata latensi end-to-end (`Avg E2E`), serta indikator cache probe backend (`⚡ Cache Hit (4s)` vs `🔄 Probe Riil`).

### 3.4. Drawer Diagnostik & Error Inspector (`ErrorInspectorDrawer.js`)
Panel *slide-over* modal yang meluncur dari sisi kanan layar saat baris tabel atau tombol `🔍 Detail` diklik:
- **Metadata Transaksi:** Full Correlation ID (dengan tombol salin clipboard), tipe klien (Web2/Web3), durasi eksekusi, target queue, nomor blok, dan tx hash yang terhubung langsung ke `/tx/{txHash}`.
- **Timeline Vertikal:** Rekaman jejak waktu presisi mulai dari waktu masuk antrean, waktu worker submit ke RPC, hingga waktu konfirmasi blok on-chain.
- **Kotak Diagnostik Error:** Khusus untuk status `FAILED` atau `STUCK`, menampilkan nama tahap kegagalan teknis (`error_stage`) dan *raw error stack/message* dalam blok kode monospace.
- **Saran Tindakan & Perintah Perbaikan Otomatis:** Menyediakan rekomendasi pemecahan masalah berdasarkan kamus `ERROR_STAGE_HINTS`, lengkap dengan perintah CLI siap eksekusi (misal: verifikasi unseal Vault, ping Besu RPC, atau inspeksi kunci Redis nonce).
- **Aksesibilitas:** Menutup drawer secara instan saat tombol Tutup diklik, area backdrop luar diklik, atau tombol keyboard `Escape` ditekan.

### 3.5. Halaman Utama (`pages/monitor.js`)
- **Kueri Terpadu Apollo:** Mengeksekusi `MONITOR_QUERY` gabungan (`systemHealth`, `pipelineMonitor`, `pipelineSummary`) dalam 1 round-trip HTTP ke GraphQL API port 4000.
- **Zero UI Flickering:** Polling berulang dilakukan secara *background* tanpa menghapus tabel (*network-only* fetch policy dengan state preservation).
- **Row Update Animation:** Baris tabel yang mengalami perubahan stempel waktu `updated_at` sejak siklus polling sebelumnya diberikan aksen highlight visual lembut (`bg-blue-500/10`) selama 2 detik.
- **Pencarian & Multi-Tab Filter:** Filter instan dengan tab `Semua`, `Antrean`, `Diproses`, `Berhasil`, `Gagal`, dan `Macet` (menampilkan badge hitungan dinamis), serta kolom pencarian *real-time* berbasis `correlation_id` dan `tx_hash` dengan *debounce* 300 ms.

---

## 4. Temuan Masalah Kritis (*Root Cause Analysis*) Saat Eksekusi

Dalam proses pengujian empiris (*zero fake pass*), ditemukan 2 kendala logika teknis yang langsung dibedah akar masalahnya dan diperbaiki:

### Temuan 1: Regresi Visual Stepper Tahap Eksekusi pada Status `CONFIRMED`
- **Gejala**: Pada baris transaksi berstatus `CONFIRMED`, visual stepper menampilkan centang `✓` pada Antrean dan On-Chain, tetapi titik Eksekusi (titik tengah) tetap berwarna abu-abu kosong (*waiting*), dan garis penghubung putus.
- **Akar Masalah**: Pengecekan kondisi `done` untuk tahap eksekusi pada kode awal menggunakan ekspresi:
  `['SUBMITTED', 'CONFIRMED'].includes(status) && failedIdx > 1`
  Ketika transaksi berstatus `CONFIRMED`, variabel `failedIdx` bernilai `-1` (karena tidak ada kegagalan). Evaluasi `-1 > 1` menghasilkan `false`, sehingga tahap eksekusi keliru dianggap belum selesai.
- **Perbaikan**: Mengganti logika kondisional dengan pemetaan status deterministik terpisah pada `PipelineStepper.js`:
  ```javascript
  if (status === 'CONFIRMED') {
    step0.done = true;
    step1.done = true;
    step2.done = true;
  }
  ```
- **Hasil Verifikasi Ulang**: Stepper untuk seluruh transaksi sukses (misal: ID #13 dan ID #12) langsung menampilkan 3 centang hijau penuh `✓-✓-✓` dengan garis penghubung hijau utuh (`bg-emerald-500`).

### Temuan 2: False Positive Pengecekan Keberadaan Drawer pada Pengujian Otomasi
- **Gejala**: Pengujian otomatis headless browser mendeteksi drawer terbuka bahkan sebelum baris tabel diklik (`document.body.innerHTML.includes("Diagnostik Pipeline")` bernilai `true`).
- **Akar Masalah**: Teks `"Buka Diagnostik Pipeline"` tercantum sebagai atribut `title` pada tombol aksi `🔍 Detail` di setiap baris tabel, sehingga pencarian substring teks pada `document.body.innerHTML` selalu cocok (*false positive*).
- **Perbaikan**: Memperketat selektor pengujian otomasi dengan memeriksa keberadaan elemen DOM modal container `.fixed.inset-0.z-50` dan elemen `<h2>` spesifik milik drawer.
- **Hasil Verifikasi Ulang**: Sebelum klik, drawer terbukti tidak ada di DOM (`false`); setelah klik baris tabel, drawer muncul di DOM (`true`); dan setelah tombol tutup/Esc diklik, drawer bersih dari DOM (`false`).

---

## 5. Bukti Data Empiris & Hasil Pengujian Sistem Riil

### 5.1. Uji Transmisi Transaksi Live End-to-End
Klien mengirimkan permintaan identitas ke Fastify Middleware (Port 3000):
```bash
$ curl -s -X POST http://127.0.0.1:3000/api/v1/verify-identity \
  -H 'Content-Type: application/json' \
  -d '{"uuid":"test-milestone3-live-001","client_type":"web2","docType":"KTP"}'
```
**Respons API:**
```json
{
  "success": true,
  "status": "ACCEPTED",
  "correlation_id": "c0cf6b7c-90cc-4315-a218-e8e7cfe1d5eb",
  "data": {
    "status": "QUEUED",
    "userHash": "0x3226bd5ba43341c2abea1bb51a7f3fa4bda62aeb1da51fb560d75826f2148505",
    "clientType": "web2",
    "correlationId": "c0cf6b7c-90cc-4315-a218-e8e7cfe1d5eb",
    "targetQueue": "web2_pending_signature_queue",
    "queuedAt": "2026-11-26T11:46:33.116Z"
  }
}
```

**Hasil Perekaman Pipeline di Monitor Dashboard:**
```json
{
  "id": "13",
  "correlationId": "c0cf6b7c-90cc-4315-a218-e8e7cfe1d5eb",
  "status": "CONFIRMED",
  "txHash": "0x500bceb09a6637d65cf46a4364ec6e56dc6fbc71e9ec9da59e87ae4cc227ddc8",
  "blockNumber": "761",
  "queuedAt": "2026-11-26T11:46:33.104Z",
  "submittedAt": "2026-11-26T11:46:33.238Z",
  "confirmedAt": "2026-11-26T11:46:36.449Z",
  "durationMs": 3345,
  "isStuck": false
}
```
Transaksi berhasil berpindah dari `QUEUED` $\rightarrow$ `SUBMITTED` $\rightarrow$ `CONFIRMED` di blok #761 dalam waktu 3.345 ms tanpa intervensi manual.

---

### 5.2. Verifikasi UI Headless Chrome via Chrome DevTools Protocol (CDP)
Eksekusi pengujian interaktif headless browser (`google-chrome --headless --remote-debugging-port`) terhadap antarmuka `/monitor`:

```text
[1] Initial drawer present?: false
[2] Click Detail button result: clicked
[3] Drawer opened content: {
      "h2": "Diagnostik Pipeline",
      "dbId": "ID Database: #13",
      "corrId": "c0cf6b7c-90cc-4315-a218-e8e7cfe1d5eb"
    }
[4] Click Close button result: clicked
[5] Drawer still present after close?: false
[6] Pause toggle result: paused
[7] Shows DIJEDA badge?: true
[8] Resume toggle result: resumed
[9] Shows LIVE (4s) badge?: true
[10] Click Macet tab result: tab-clicked
[11] Filter Macet verification: { "count": 3, "allAreStuck": true }
```

### 5.3. Verifikasi Error Inspector pada Transaksi Gagal (ID #7)
Inspeksi data render aktual pada transaksi gagal `8c2ee2be-4cff-49e0-82c4-fe719775db0d`:
- **ID Database:** `#7`
- **Status:** `FAILED` (Badge merah kontras)
- **Pipeline Stepper:** Tahap Antrean `✓` (hijau), Tahap Eksekusi `×` (merah dengan ring)
- **Tahap Kegagalan:** `WORKER_BESU_RPC`
- **Pesan Error Teknis:** `Intrinsic gas exceeds gas limit`
- **Saran Tindakan:** `"Periksa status Besu Node 5 (Port 8545), gas limit blok, atau status pool transaksi."`
- **Perintah Diagnostik Terlampir:**  
  `curl -s -X POST http://127.0.0.1:8545 -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'`
- **Lifecycle Timeline:** Queued 2026-11-25 03:30:18 $\rightarrow$ Submitted: *Belum diproses / Menunggu worker* $\rightarrow$ Confirmed: *Belum terkonfirmasi di blok*.

---

## 6. Rekomendasi & Kesiapan Masuk ke Milestone 4

Dengan terselesaikannya Milestone 3, seluruh instrumen observabilitas visual telah siap pakai:
1. **Frontend QrypScan (`/monitor`)** telah berjalan stabil di port 3001, siap digunakan sebagai layar pantau utama (*single pane of glass*) baik untuk pengembangan harian maupun presentasi sidang skripsi di hadapan penguji.
2. Seluruh dependensi visual (*live cards, stepper, error drawer, pause control*) telah terverifikasi bekerja serasi dengan API backend (Port 4000).
3. Sistem siap sepenuhnya untuk memasuki **Milestone 4 (Chaos Testing & Validasi Demo)**, di mana 4 skenario uji ketahanan (TX-Worker crash, Vault seal/downtime, Besu Node 5 outage, dan RabbitMQ flood/DLQ) akan diuji coba dan didokumentasikan perilakunya di dashboard `/monitor`.
