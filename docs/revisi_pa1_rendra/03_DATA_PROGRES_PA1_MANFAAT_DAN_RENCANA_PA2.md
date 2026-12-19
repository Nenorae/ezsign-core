# 03. Data Progres PA 1, Manfaat Terukur, Evaluasi Jujur, & Rencana Pengembangan PA 2

Dokumen ini mengompilasi data progres faktual untuk **Bab 4 Subbab `4.5`** dan rencana kerja rinci **PA 2** untuk **Bab 5 Subbab `5.2`** berdasarkan hasil verifikasi kode, artefak pengujian `2026-12-15` s.d. `2026-12-18`, dan prinsip *Zero Fake-Pass*.

---

## 1. Progres Aplikasi `Qrypta` (Klien: *Digital Identity Storage* & *Pembayaran QR*) & Manfaatnya

| Komponen / Progres PA 1 | Bukti Terukur (Terverifikasi Des 2026) | Manfaat Teknis & Pengguna | Batas Status Saat Ini |
| :--- | :--- | :--- | :--- |
| **1. Eliminasi Fallback Palsu & Zero-PII** | **`24/24`** temuan (`F-01`–`F-24`) tuntas; `tools/reality_guard.sh` **`13/13 [PASS]`** (0 hit loopback, 0 `James Wilson`, 0 hash `keccak256` palsu, 0 catch kosong). | Aplikasi bebas dari kuitansi fiktif, saldo karangan (`Rp 2.480.000`), BTID statis, dan kebocoran PII (hanya mengirim HMAC `userHash` & `passportHash`). | Selesai penuh di seluruh `lib/`. |
| **2. Protokol e-Paspor ICAO Doc 9303 & QRIS (Level L1)** | Lulus uji vektor resmi **ICAO Doc 9303 App. D.1** (`BAC` 3DES), **RFC 4493 AES-128-CMAC** + `PACE-ECDH-GM`, X.509/CMS RSA-PKCS#1 v1.5 / RSA-PSS / ECDSA Brainpool, OpenJPEG `jp2-android` + brankas **AES-256-GCM**, serta **`32` fixture QRIS nyata** (`Isolate` + `CRC16` + 300× fuzzing). | Pembacaan chip paspor modern (BAC maupun PACE) dan pemindaian stiker QRIS Indonesia berjalan sesuai standar resmi tanpa membekukan UI 60 FPS serta foto wajah `DG2` tetap terenkripsi di HP. | Teruji ketat di L1 (`MemoryIsoDepTransceiver` & unit crypto); **uji fisik `L4` & drop-in CSCA RI masuk PA 2**. |
| **3. Stabilitas Suite Test, Analyzer, & Build APK Produksi** | `flutter test` **`309/309` lulus** (`0` fail, `0` skipped per verifikasi `2026-12-18`; `305/305` pada rilis `2026-12-16`); `flutter analyze` **`0` error** *(143 lint `info`/`warning` pra-existing)*; APK produksi (`env/prod.json`, `107 MiB` / `112 MB`) lulus **`7/7` `check_apk_release.sh`** (`cleartextTrafficPermitted=0`, `<certificates src="system" />`). | Memastikan kestabilan alur identitas, `TxStateMachine`, `WalletNonceManager`, `OutboxWorker`, dan keamanan TLS sebelum dipasang pada smartphone Android NFC nyata. | Siap dipasang di HP fisik; distribusi publik tetap `NO-GO` sebelum lulus uji `L4`. |
| **4. Integrasi Kripto Live ke Blockchain Besu (`Oracle`)** | `node tools/verify_web3_signature.js` lulus **`9/9` cek** pada transaksi Besu blok `#2294` (`0x63a55b83...`) & `#2295` (`0xc7d9d045...`) dengan `--wallet 0xA2fFeFcd...` (terbukti bukan dompet virtual Web2 `0x061f84a8...`); `verify_tx.sh` lulus blok `#2357` (`0x1`). | Membuktikan di atas buku besar blockchain bahwa tanda tangan `EIP-712` berasal dari kunci privat asli wisatawan di HP, bukan dipalsukan oleh server. | Selesai & terverifikasi live via Cloudflare `*.nenorae.my.id`. |
| **5. Purwarupa Pembayaran Klien (`Levy` & `QRIS IDRT`)** | Parser EMVCo QRIS, lookup `/merchants/resolve` (12 merchant konsorsium), guard double-tap, `WalletNonceManager`, transfer `GoldToken` (`IDRT`), & audit `EIP-712` lulus uji unit/integrasi L1. | Menyiapkan fondasi klien agar dompet digital nantinya mendukung pembayaran retribusi wisatawan & QRIS merchant dengan jejak audit terverifikasi dan anti-tabrakan nonce. | 🟡 **Purwarupa Klien PA 1** — *integrasi switching QRIS/perbankan PJP, rekonsiliasi RKUD Bapenda, & arsitektur settlement Rupiah nyata dijadwalkan pada PA 2 (`PA2-1`).* |

---

## 2. Pembuktian Backend `ezSign Core` × `Besu` × `QrypScan` (Karya Penulis)

Data berikut merupakan hasil verifikasi nyata (`2026-12-15` s.d. `2026-12-18`) pada infrastruktur backend, blockchain, KMS, dan explorer yang dibangun Penulis sesuai Proposal Bab 1–3:

| Lapisan Uji Infrastruktur | Hasil Terukur Aktual | Manfaat Nyata bagi Ekosistem `Qrypta` |
| :--- | :--- | :--- |
| **Unit Test Node & Smart Contract** | `13/13` unit test Node (`~925 ms`) + **`107/107`** Hardhat contract test (`7s`, mencakup 6 modul `EzSignLogging` + `GoldToken`) + `12/12` `verify-deployment.js`. | Menjamin logika `piiGuard`, sanitasi ECDSA low-$s$, `GapResolver`, EIP-1967 proxy, dan ERC-20 `GoldToken` tidak regresi. |
| **Audit Web2 & Zero-PII (`01_web2_upstream_and_pii.js`)** | **`17/17` lulus**; injeksi key/16-digit NIK di `metadata` ditolak **`HTTP 400 VALIDATION_PII_FORBIDDEN`**; `0` byte PII menembus RabbitMQ/DB. | Melindungi privasi wisatawan apabila aplikasi klien atau pihak luar mencoba menyelipkan data sensitif di payload log. |
| **Beban Campuran `1.000` Tx (`02_mixed_load_and_race.js`)** | **`1.000/1.000` `CONFIRMED`** status `0x1` (`500` Web2 + `500` Web3); HTTP dispatch `121,26 req/s`; Web2 HTTP avg `223,12 ms` (`p95: 624,48 ms`); Web3 full challenge+sign+verify avg `724,87 ms` (`p95: 1.457,4 ms`); `gapResolverEmptyTxInjections = 0`; **`totalDrift = 0`**; `25/25` calldata oracle; `25/25` queue poison → DLQ. | Membuktikan backend `ezSign` mampu menampung lonjakan pencatatan audit `Qrypta` tanpa *nonce collision* maupun kegagalan konsensus. |
| **Chaos & Recovery (`03_infra_chaos.sh` & `04_worker_nonce_recovery.js`)** | **`13/13`** chaos + **`20/20`** worker nonce recovery: `4/6` validator lanjut (`10/10` mined), `3/6` halt aman (`totalDrift = 0`), pulih `6/6` (`3/3` mined), `SIGKILL` worker + Vault + restart Redis pulih `20/20`, `GapResolver` `+7 → 0`, `syncLag = 0`. | Menjamin jejak audit identitas wisatawan tetap selamat dan pulih otomatis meski terjadi gangguan node atau restart layanan. |
| **Database Hardening (`05_db_hardening.js`)** | **`6/6` lulus**: alokasi pool **`43/100` (`43,0%` ≤ 60%)**; backup **AES-256-GCM** & dry-run restore pulih **`2.377` mappings + `2.450` cache (`100%` cocok)**; kompresi hypertable aktif (`6` chunks). | Menghindari kehabisan koneksi database saat lalu lintas padat dan menjamin kesiapan pemulihan bencana (*disaster recovery*). |
| **Uji Eksternal Black-Box Cloudflare (`run_all_phase2.sh`)** | **`69/69` check lulus** (`01`: `27/27`, `02`: `18/18`, `03`: `13/13`, `04`: `11/11`): seluruh port internal DB/Broker/Vault **`TIMEOUT`**; burst rate-limit **`4.945` HTTP 200 vs `168` HTTP 429 (`0` 5xx)**; WS handshake Qrypta **`83,08 ms`** (push), **`77,22 ms`** (approve), **`116,97 ms`** (reject); GraphQL berat avg `416,22 ms`; `QrypScan` mengindeks **`6.688` audit (`3.344` confirmed)**. | Memastikan aplikasi Android di jaringan internet publik dapat berkomunikasi cepat dan aman lewat HTTPS/WSS tanpa membocorkan port internal server. |

---

## 3. Evaluasi Keterbatasan Jujur (*Honest Gaps*) PA 1

| No | Area Keterbatasan | Kondisi Aktual di PA 1 (Jujur) | Dampak / Batas Klaim |
| :-: | :--- | :--- | :--- |
| **1** | **Pembayaran `Levy` & `QRIS IDRT` (PJP Eksternal)** | Baru selesai di level **purwarupa klien `Qrypta` (`L1`)** memakai token `GoldToken`; **integrasi ke switching PJP/perbankan QRIS, rekonsiliasi RKUD, dan API settlement Rupiah nyata** belum diimplementasikan. | Tidak diklaim sebagai sistem pembayaran produksi lintas bank/PJP; dijadikan paket prioritas utama **`PA2-1`**. |
| **2** | **Uji Fisik Perangkat NFC (`L4`)** | Server pengembangan berbasis Linux *headless* tanpa antena NFC & buku e-Paspor fisik, sehingga **`29` skenario lapangan `L4`** (`E1`–`E24` + `E18b`–`E18d` + `E3b`/`E18e`) belum dijalankan. | Rilis publik tetap berstatus **`NO-GO`** meskipun unit test `309/309` dan APK audit `7/7` sudah lulus. |
| **3** | **Trust Anchor `CSCA` RI** | Berkas sertifikat publik resmi **CSCA Ditjen Imigrasi RI** (`.der`/`.pem`) belum tersedia di `assets/certs/csca/`. | Passive Auth terhadap paspor RI secara jujur berstatus `UNVERIFIED_NO_TRUST_ANCHOR` hingga sertifikat resmi ditambahkan. |
| **4** | **Liveness Biometrik Wajah** | Modul masih memakai `LIVENESS_MODE="simulated"` dengan lencana permanen **`SIMULASI / DEMO`** (`verified: false`). | Aplikasi tidak mengklaim pengenalan wajah anti-spoofing nyata pada PA 1. |
| **5** | **Push Notification & Edge HSTS/IPv6** | Notifikasi handshake menggunakan **Choice B (Non-FCM)**: WebSocket aktif + `syncMissedRequests()` saat app dibuka/resume; **HSTS** Cloudflare Dashboard belum diaktifkan (`hsts=missing`); probe **IPv6** dari VM berstatus `SKIP/UNVERIFIED (ENETUNREACH)`. | Notifikasi background saat aplikasi mati total dan uji dual-stack IPv6 eksternal dituntaskan pada PA 2. |

---

## 4. Rencana Pengembangan PA 2 yang Rinci & Jelas (`PA2-1` s.d. `PA2-6`)

### 4.1 Enam Paket Kerja Terurut Prioritas

| Paket | Fokus Pekerjaan | Rincian Aktivitas Teknis | Kriteria Selesai (*Definition of Done*) |
| :---: | :--- | :--- | :--- |
| **`PA2-1`** *(Prioritas Utama)* | **Integrasi Settlement Pembayaran QRIS/Levy dengan PJP & API Final** | 1. Merancang & menyepakati skema *settlement* **IDRT / QRIS / Tourist Levy** antara `Qrypta`, `ezSign Core`, dan sandbox PJP/payment gateway.<br>2. Menetapkan alur *treasury* Bapenda & Merchant, validasi *payment receipt* / webhook HMAC di backend `ezsign-core`, serta pemisahan logika kontrak pembayaran vs kontrak logging.<br>3. Menyambungkan modul klien `PaymentController` & `MerchantResolverService` ke endpoint/kontrak final. | Spesifikasi API/webhook settlement PJP selesai, modul pembayaran `Qrypta` terintegrasi penuh ke backend `ezSign Core` + sandbox PJP, dan lulus uji transaksi end-to-end. |
| **`PA2-2`** | **Uji Lapangan Perangkat Fisik Hardware `L4` (`29` Skenario)** | Eksekusi [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md) (`E1`–`E24` + `E18b`–`E18d` + destruktif `E3b` glare OCR & `E18e` *memory leak* 5–10× `DG2`) pada **≥ 2 HP Android NFC fisik** dan **≥ 2 buku e-Paspor RI fisik** lewat jaringan publik 4G/WiFi, direkam dengan `rekap_uji.sh` + `analisa_uji.py` dan diaudit via `verify_tx.sh` + `verify_web3_signature.js`. | `29/29` skenario lapangan lulus berbukti log/screenshot/txHash, `0` kebocoran memori fatal pada `E18e`, dan oracle EIP-712 `9/9` lulus dari transaksi HP fisik. |
| **`PA2-3`** | **Trust Anchor `CSCA RI` & Upgrade Liveness Biometrik Nyata** | 1. Memperoleh dan menempatkan sertifikat publik **CSCA Ditjen Imigrasi RI** (`.der`/`.pem` ICAO PKD) ke `assets/certs/csca/` (serta evaluasi *Active Authentication* bila chip mendukung).<br>2. Mengganti mode liveness simulasi dengan deteksi **anti-spoofing nyata** (ML Kit Face Detection kedipan/gerakan kepala + pencocokan wajah lokal 1:1 terhadap foto chip `EF.DG2`). | Passive Auth paspor RI berstatus `VALIDATED · GENUINE` dan modul liveness berjalan nyata (`LIVENESS_MODE="real"`, `verified: true`) tanpa mengirim foto ke server. |
| **`PA2-4`** | **Penyempurnaan Multi-Peran (Check-in/Sewa/Gov) & Hardening Publik** | 1. Menyelesaikan alur demo terintegrasi **Merchant Terminal** (*Hotel Check-in + PMS*, *Sewa Kendaraan + Verifikasi SIM*) & **Government Exception Queue** (`/gov/exceptions` untuk `ReportUnexpectedAccess` & *Assisted Verification*).<br>2. Mengaktifkan **HSTS** di Cloudflare Dashboard `nenorae.my.id` (`A.4.1`) + verifikasi ulang `./run_all_phase2.sh` dari jaringan luar + uji probe **IPv6**.<br>3. Evaluasi penuh integrasi FCM background push (`google-services.json` & Firebase Admin) bila dibutuhkan. | `run_all_phase2.sh` lulus dengan `strict-transport-security` aktif, rute IPv6 terverifikasi, dan demo 3-peran (Turis–Merchant–Gov) berjalan mulus. |
| **`PA2-5`** | **Observabilitas Lanjutan (`Monitoring Milestone 5`)** | Menjalankan [TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md](../../todo/TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md): deploy Prometheus & Grafana, aktifkan native metrics (Besu, RabbitMQ, Vault, Fastify), Custom Exporter Node.js, dan Dashboard-as-Code JSON. | Metrik historis TPS, latensi, mempool, & resource container terekam otomatis di Grafana selama stress test PA 2. |
| **`PA2-6`** | **Bank Data `v2`, Penutupan *Reality Gate*, & Buku PA Final** | Mengeksekusi [RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md](../../todo/RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md) (`17` CSV + grafik `v2` berbasis data pasca-L4), memperbarui [REALITY_GATE_STATUS.md](file:///home/ganen/qrypta/docs/work/REALITY_GATE_STATUS.md) menuju **GO**, dan menyusun naskah final Buku PA (`make buku` & `make digilib`). | Seluruh gate rilis berstatus **GO**, dataset & grafik `v2` lengkap, dan Buku PA siap sidang akhir/yudisium. |

### 4.2 Jadwal Pelaksanaan PA 2 (Linimasa 16 Minggu / 4 Bulan)

| Paket Kerja | Bulan 1 (M1–M4) | Bulan 2 (M5–M8) | Bulan 3 (M9–M12) | Bulan 4 (M13–M16) |
| :--- | :---: | :---: | :---: | :---: |
| **`PA2-1` Finalisasi Settlement QRIS/Levy (PJP & `ezSign`)** | ████ | ██ | | |
| **`PA2-2` Uji Fisik Hardware `L4` (29 Skenario NFC + e-Paspor RI)** | | ████ | ██ | |
| **`PA2-3` Drop-in `CSCA RI` & Upgrade Liveness Biometrik Nyata** | | ███ | ███ | |
| **`PA2-4` Multi-Peran, HSTS, IPv6, & Evaluasi Push FCM** | | | ████ | |
| **`PA2-5` Prometheus & Grafana (`Monitoring Milestone 5`)** | | | ███ | ██ |
| **`PA2-6` Bank Data `v2`, Penutupan Reality Gate, & Buku PA Final** | | | | ████ |

### 4.3 Matriks Risiko & Strategi Mitigasi PA 2

| Risiko Teridentifikasi | Dampak | Strategi Mitigasi Teknis |
| :--- | :---: | :--- |
| **Keterbatasan integrasi perbankan/PJP nyata saat menyusun settlement (`PA2-1`)** | Perubahan antarmuka API/kontrak pembayaran di `Qrypta` & `ezsign-core` | Menetapkan spesifikasi antarmuka (*Adapter/Repository pattern*) yang terisolasi pada `PaymentController` & `Erc20Service`, serta memakai kontrak *sandbox* PJP bila integrasi perbankan langsung dibatasi regulasi akademik. |
| **Sertifikat publik CSCA Ditjen Imigrasi RI belum terbit/diperoleh dari ICAO PKD (`PA2-3`)** | Status Passive Auth e-Paspor RI tetap `UNVERIFIED_NO_TRUST_ANCHOR` | Mempertahankan integritas sistem dengan tetap menampilkan indikator validasi kriptografis `DG1`/`DG2`/`DSC` secara terpisah dan mencatat batas trust anchor secara jujur tanpa sertifikat tiruan. |
| **Kegagalan antena NFC / variasi format chip paspor saat uji `L4` (`PA2-2`)** | Timeout APDU atau *memory pressure* saat membaca `DG2` | Menggunakan backoff `6700`, chunking adaptif `ApduService`, fallback otomatis `BAC -> PACE-GM`, serta pengujian destruktif `E18d`/`E18e` dengan profil memori `dumpsys meminfo`. |
| **Perbedaan hasil pencocokan wajah lokal 1:1 pada pencahayaan rendah (`PA2-3`)** | *False rejection* saat liveness check | Menggabungkan pengecekan pose/kedipan multi-frame dengan ambang jarak embedding yang terkalibrasi terhadap foto hasil dekode `EF.DG2` lokal. |
