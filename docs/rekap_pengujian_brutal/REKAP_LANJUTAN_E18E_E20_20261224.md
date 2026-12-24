# Rekap Lanjutan Pengujian Lapangan Android (`E18e` & `E20`) — Qrypta × EzSign

**Tanggal Eksekusi:** 24 Desember 2026 (`17:32` – `18:00 WIB`)  
**Host Penguji (USB):** Laptop Linux lokal (kabel USB langsung, `mtp,adb` → sempat re-enumerate ke `adb` `transport_id: 2`)  
**Perangkat Uji:** `Redmi 24094RAD4G` (Xiaomi Redmi Note 14 5G, `device=citrine`, serial ADB `KJIVAA9DJFQG4TMF`, Android `16` / `SDK 36`, `arm64-v8a`)  
**Artefak APK (masih build lama pra-patch):** `com.example.qrypta` `versionName=1.0.0` (`versionCode=1`, `lastUpdateTime=2026-12-17 20:15:49`)  
**Dokumen Induk:** [REKAP_HASIL_FASE_3B_PENGUJIAN_LAPANGAN_ANDROID.md](./REKAP_HASIL_FASE_3B_PENGUJIAN_LAPANGAN_ANDROID.md)

---

## 1. Ringkasan Eksekutif

| Skenario | Folder Bukti | Status | Temuan Kunci Terukur |
| :--- | :--- | :---: | :--- |
| **`E18e`** (5× siklus MRZ + NFC + `DG2` + `EF.SOD`) | [`20261224_173249_E18e_nfc_dg2_leak_retry`](../../scripts/android_qa/bukti_uji/20261224_173249_E18e_nfc_dg2_leak_retry/) | 🟡 **PASS WITH FINDINGS** (`P2`) | `5/5` sukses, `Error/Crash/NFC: 0`, Zero-PII `R9: PASS`, `Bitmap` tetap `79/4,273 KB`, **tetapi** terkonfirmasi **`GL mtrack` micro-leak linear `+755.5 KB/siklus`** (`40,585 → 43,607 KB`, `+3,022 KB` tanpa reklamasi) + transient spike **`TOTAL PSS 559,624 KB`** (`GL 326,720 KB`) pada transisi siklus 5. Mengoreksi kesimpulan 17 Des: lonjakan `+126 MB` saat ke Beranda adalah permukaan GL Flutter/Impeller normal (`~164–182 MB`), bukan leak `DG2`. |
| **`E20`** (Mid-pending kill `<2s` + switch `WiFi → 4G+`) | [`20261224_175434_E20_network_recovery_retry`](../../scripts/android_qa/bukti_uji/20261224_175434_E20_network_recovery_retry/) | 🟡 **PARTIAL — Bug Baru `P1`** | `TxRecoveryService` **berhasil** memulihkan transaksi ERC-20 pasca-kill mid-pending (`unresolvedCount=1, recoveredCount=1, confirmedCount=1`, `startup_sync ok 594 ms`, saldo `500k → 475k`, `nonce 0 → 1`, `MCH-3311 150k → 175k`). **Gagal audit & sinkronisasi UI:** `0` transaksi `EzSignLogging` di blok `3669..3673`, card history tetap badge **`Menunggu Sinkron`** sementara callout mengklaim *"riwayat lokal disinkronkan"*, dan **Outbox Sync Center kosong**. |

---

## 2. Kondisi Lingkungan & Mitigasi Tooling

### 2.1 Status Layanan Publik
- **Sebelum `E18e` (`17:31 WIB`):** `https://api.nenorae.my.id/health` `HTTP 200 UP`, `indexer.nenorae.my.id/graphql` `UP`, `explorer.nenorae.my.id` `HTTP 200`, **`https://besu.nenorae.my.id` `HTTP 502` (mati)**.
- **Sebelum `E20` (`17:46 WIB`):** Besu dihidupkan kembali — `chainId=1337`, `blockNumber=3658` → `3665` saat pre-check `E20` → `3672/3673` pasca-`E20`.

### 2.2 Metodologi Pengumpulan Data (Thermal-Safe & Zero-Orphan)
- Tidak memakai `screenrecord` 20 Mbps maupun `rekap_uji.sh` lama (yang sebelumnya menumpuk 21 proses `adb logcat` yatim dan memicu throttling pada 17 Des).
- `E18e`: 1 proses `adb logcat -v threadtime` + sampling `dumpsys meminfo`, `dumpsys battery`, dan `dumpsys thermalservice` tiap `10 s` ke [`meminfo_timeseries.csv`](../../scripts/android_qa/bukti_uji/20261224_173249_E18e_nfc_dg2_leak_retry/meminfo_timeseries.csv) (`53` sampel total, `43` sampel app aktif, `LC_ALL=C`).
- `E20`: 1 proses `adb logcat -v threadtime` dengan auto-reconnect (`adb wait-for-device`) karena USB sempat re-enumerate (`transport_id: 1 → 2`, `mtp,adb → adb`) sebelum pembayaran dimulai. Folder sesi awal yang terputus (`175328`) dihapus dan diulang bersih (`175434`).
- Pasca-sesi: `0` proses `adb logcat` aktif, `NO_STRAY_MP4` di `/sdcard`.

### 2.3 Wallet Terlibat pada Sesi Ini
- **Lama (17 Des, tidak aktif lagi di HP):** `0x007442546880c8960210510dbDf934ab905260A7` (`BTID-2026-7398-1040`, saldo `4,900,000.00 IDRT`, `nonce=5/5`).
- **Siklus 1 `E18e` (`17:36:38 WIB`):** `0x357275c9B8471dB015691D74ef5C159bCe84b237` (`BTID-2026-7084-4622`, `0.00 IDRT`, `nonce=0/0` — **tetap tanpa prefix `0x`** di `[QA_EVENT] btid_issue`).
- **Wallet Final Onboarding (`17:50 WIB`, dipakai `E20`):** `0x097A162E8d0f0DfC1FCDe8ad4074f4dA5433db4b` (`BTID-2026-3307-2870` di UI — **tetap ditampilkan tanpa prefix `0x`** di UI HP). Di-seed `500,000.00 IDRT` via `seed_wallet_hp.sh`.

---

## 3. Hasil Teknis Detail `E18e` — Loop 5× MRZ + NFC + `DG2` + `EF.SOD`

**Window:** `2026-12-24 17:32:50` – `17:42:02 +0700` (`2026-12-24T10:32:50Z` – `10:42:02Z`)  
**PID Konstan:** `4424` (tidak pernah restart/crash selama seluruh 5 siklus)  
**Metrik Umum:** `100` `[QA_EVENT]`, `Error/Crash/NFC: 0`, `Zero-PII (R9): PASS`, `gfxinfo` akhir `3 frames / 0.00% jank (p50/p99 = 12 ms)`.  
**Thermal Awal (idle USB charging):** `Thermal Status: 1`, `BATTERY 39.4–39.7°C`, `SKIN 41.6–42.0°C`, `USB_PORT 46.0°C`, `charger-cooler=6`.  
**Thermal Puncak Sesi:** `SKIN 45.930°C` (siklus 4), `BATTERY 40.1°C` (tanpa throttling fatal / tidak gagal baca NFC).

### 3.1 Baseline Idle (Onboarding Sebelum Siklus 1)
| Waktu | `TOTAL PSS` (KB) | `Native Heap` (KB) | `Dalvik Heap` (KB) | `EGL mtrack` (KB) | `GL mtrack` (KB) | `Bitmap` (cnt/KB) | `Battery` | `Skin` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `17:34:44` | `277,597` | `16,818` | `5,828` | `20,487` | `164,322` | `79 / 4,273` | `39.4°C` | `42.275°C` |
| `17:34:54` | `277,453` | `16,778` | `5,708` | `20,487` | `164,322` | `79 / 4,273` | `39.4°C` | `41.852°C` |
| `17:35:05` | `277,149` | `16,778` | `5,688` | `20,487` | `164,322` | `79 / 4,273` | `39.4°C` | `41.598°C` |

### 3.2 Tabel Per-Siklus (`C1`–`C5`)
Semua siklus membaca chip yang sama (`BAC`, `DG1 93 B`, `DG2 12,811 B` → decoded `JPEG 300×400 / 12,733 B`, `EF.SOD 2,247 B`, `unverifiedNoTrustAnchor`, `dg1Match=true, dg2Match=true`).

| Siklus | `mrz_consensus` | `BAC` | `dg2_read` | `dg2_decode` | `ef_sod` | `nfc_flow` | Waktu Settled | `TOTAL PSS` (KB) | `Native` (KB) | `Dalvik` (KB) | `EGL` (KB) | **`GL mtrack` (KB)** | **Δ `GL mtrack`** | `Bitmap` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1** | `18,026 ms` | `72 ms` | `4,337 ms` | `22 ms` | `901 ms` | `5,627 ms` | `17:36:29` | `194,984` | `35,502` | `6,952` | `20,487` | **`40,585`** | — | `79 / 4,273` |
| **2** | `27,510 ms` | `63 ms` | `4,031 ms` | `19 ms` | `922 ms` | `5,302 ms` | `17:38:59` | `197,569` | `37,425` | `6,951` | `20,487` | **`41,346`** | **`+761 KB`** | `79 / 4,273` |
| **3** | `9,554 ms` | `65 ms` | `3,904 ms` | `16 ms` | `837 ms` | `5,089 ms` | `17:40:02` | `191,516` | `32,661` | `6,951` | `20,487` | **`42,114`** | **`+768 KB`** | `79 / 4,273` |
| **4** | `12,115 ms` | `74 ms` | `3,813 ms` | `19 ms` | `957 ms` | `5,169 ms` | `17:41:16` | `230,188` | `70,801` | `6,955` | `20,487` | **`42,861`** | **`+747 KB`** | `79 / 4,273` |
| **5** | `6,399 ms` | `88 ms` | `3,824 ms` | `22 ms` | `932 ms` | `5,191 ms` | `17:41:59` | `195,451` | `35,145` | `6,955` | `20,487` | **`43,607`** | **`+746 KB`** | `79 / 4,273` |

*(Catatan C1: setelah `liveness_sim` → `btid_issue` `17:36:38`, saat kembali ke Beranda `GL mtrack` naik normal ke `182,411 KB` dan `TOTAL PSS` ke `330,573 KB`, lalu kembali ke `40.8–41.3 MB` ketika masuk kamera/NFC siklus 2.)*

### 3.3 Anomali Peak & Diagnosa Teknis (`E18e`)
1. **Linear `GL mtrack` Micro-Leak (`P2`):** `40,585 → 41,346 → 42,114 → 42,861 → 43,607 KB` (`+3,022 KB` pada 4 transisi, rata-rata **`+755.5 KB/siklus`**, deviasi `< ±13 KB`). Nilai ini tidak pernah turun saat idle 20–40 detik. Hipotesis teknis utama:
   - `300×400×4` byte = `480 KB` raw RGBA texture (`+mipmap/GPU alignment` ≈ `~750 KB`), sangat konsisten dengan 1 GPU texture foto wajah `DG2` (`Image.memory` / Flutter `ImageCache` / Impeller texture) **atau** 1 surface buffer kamera MRZ yang gagal di-`dispose()` / `evict()`.
2. **Transient Spike Berbahaya (`P2` Low-End OOM Risk):** Pada transisi siklus 5 (`17:41:27`, saat kamera MRZ baru selesai ke NFC), memori melonjak sesaat ke:
   - **`TOTAL PSS: 559,624 KB` (`546.5 MiB`)**, `GL mtrack: 326,720 KB` (`319.1 MiB`), `Native: 81,805 KB`, `Dalvik: 28,279 KB`, `EGL: 28,493 KB`.
   - Di HP entry-level RAM 3–4 GB, kombinasi ini berisiko memicu Android LMK kill sebelum `DG2` selesai dibaca.
3. **Retained Native Heap Sementara (`C4`):** Pasca-siklus 4, `Native Heap` bertahan di `70.8 MB` selama `~40 s` (`17:40:34–17:41:16`), baru turun ke `35.1 MB` setelah siklus 5 (`17:41:38`). Tidak bocor permanen, tetapi mengindikasikan pelepasan buffer kamera/ML Kit OCR tertunda hingga siklus berikutnya.
4. **Koreksi Kesimpulan 17 Des:** Lonjakan `Delta TOTAL PSS: +125,956 KB` (`GL mtrack 23.6 → 180.1 MB`) di laporan 17 Des **bukan leak `DG2`**, melainkan perbedaan permukaan GL layar Beranda/Onboarding (`~164–182 MB`) vs layar kamera/NFC (`~23–43 MB`).

---

## 4. Hasil Teknis Detail `E20` — Mid-Pending Kill & Switch `WiFi → 4G+`

**Window:** `2026-12-24 17:54:35` – `18:00:53 +0700` (`2026-12-24T10:54:35Z` – `11:00:53Z`)  
**Kartu Uji:** [`E9_registered_dynamic.svg`](../../scripts/android_qa/qris_cards/E9_registered_dynamic.svg) (`MCH-3311`, nominal terkunci `Rp 25.000`)  
**Metrik Umum:** `40` `[QA_EVENT]`, `Error/Crash/NFC: 0`, `Zero-PII (R9): PASS`, `Delta TOTAL PSS: -26,561 KB`, `gfxinfo`: `127 frames / 2 janky (1.57%, p95=24 ms, p99=40 ms)`.  
**Bukti Visual:** [`screen_e20_history.jpg`](../../scripts/android_qa/bukti_uji/20261224_175434_E20_network_recovery_retry/screen_e20_history.jpg) (status bar **`4G+`**, WiFi OFF).

### 4.1 Kronologi `[QA_EVENT]` Lintas Kill Proses
| Waktu (WIB) | PID | Stage | Status | Detail |
| :---: | :---: | :--- | :--- | :--- |
| `17:56:37.656` | `4424` | `qris_pay` | `start` | `merchantId: "MCH-3311", amountIdr: 25000` |
| `17:56:41.290` | `4424` | `wallet_nonce` | `assigned` | `nonce: 0, rpcPending: 0` |
| `17:56:41.290` | `4424` | `qris_pay` | `broadcast_ok` | `txHash: 0x912018377b9113e106a09f2082049326c9d67513ed7764ab3b10ab68d9d87e33` |
| `~17:56:42` | `4424` | *(force-killed)* | — | Swipe-kill dari Recent Apps **sebelum** `tx_poll_receipt` / `qris_pay ok` |
| `17:57:10.978` | `12492` | `app_boot` | `starting` | Reopen di jaringan **`4G+`** |
| `17:57:11.462` | `12492` | **`tx_recovery`** | `done` | **`unresolvedCount: 1, recoveredCount: 1, confirmedCount: 1`** |
| `17:57:11.734` | `12492` | **`startup_sync`** | `ok` (`594 ms`) | **`recoveredCount: 1`** |
| `17:57:12.069` | `12492` | `health_rpc` / `health_ezsign` | `healthy` | `256 ms` (`block 3669`) / `327 ms` → `network_recovered triggered` |
| `17:57:15.606` | `12492` | `ws_connect` | `ok` (`306 ms`) | *(Masih memicu bug consent palsu `TX-448102` / `MCH-1042`)* |

*(Nol baris `outbox_dispatch`, `audit_submit`, maupun pengiriman ulang ke `EzSignLogging` pasca-`tx_recovery`.)*

### 4.2 Verifikasi On-Chain Besu (`chainId=1337`)
- **TX Hash ERC-20 `IDRT`:** `0x912018377b9113e106a09f2082049326c9d67513ed7764ab3b10ab68d9d87e33`
  - `to`: `0x338f940f4231662dd9a689ddc4691450de932be5` (`GoldToken` / `IDRT`)
  - `nonce`: `0`, `gas`: `34,733`, `gasUsed`: `34,374`
  - `status`: **`1` (SUCCESS)**
  - `blockNumber`: **`3669`** (`2026-12-24T10:56:50+00:00`, `17:56:50 WIB`)
  - `blockHash`: `0xbf1e503b167863f0b17a94a9dbb3150091290e3432cf7065f6cd81b42139c508`
- **Mutasi Saldo & Nonce:**
  - `HP_WALLET` (`0x097A162E8d0f0DfC1FCDe8ad4074f4dA5433db4b`): `500,000.00` → **`475,000.00 IDRT`**, `nonce: 0/0 → 1/1`.
  - `MCH-3311` (`0x3311A9908f8718E237ADE73708ab59f212284be0`): `150,000.00` → **`175,000.00 IDRT`**.
- **Audit `EzSignLogging` (`0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8`) blok `3669..3673`:** **`0` transaksi ditemukan.**

### 4.3 Bug Baru `P1` — Split-Brain Audit & UI Pasca-`TxRecoveryService`
Terbukti dari log, on-chain, dan [`screen_e20_history.jpg`](../../scripts/android_qa/bukti_uji/20261224_175434_E20_network_recovery_retry/screen_e20_history.jpg):
1. **UI Kontradiktif:** Entri `PAY-328011` (`Qrypta Merchant...`, `QRIS Payment (Recovered on-chain)`) menampilkan badge hijau **`PAID`** sekaligus badge kuning **`Menunggu Sinkron`**, sementara banner kuning di bawahnya justru bertuliskan *"Transaksi on-chain pulih pasca-restart; riwayat lokal disinkronkan."*
2. **Audit Hilang Diam-Diam:** Karena proses di-kill setelah `broadcast_ok` namun sebelum langkah submit audit `BTID_QRIS_PAYMENT` ke Middleware/EzSign, `TxRecoveryService` hanya menambal status receipt ERC-20 (`confirmedCount: 1`) tanpa membuat/menjalankan ulang job outbox audit `EzSignLogging`. Akibatnya on-chain mencatat pembayaran `IDRT` tanpa jejak audit `EzSignLogging`.
3. **Outbox Sync Center Buta:** Saat user menekan Sync Center, layar melaporkan antrean kosong dan tidak ada aksi yang terjadi — bug senada dengan `E15`/`E15b` (query UI Sync Center tidak mencakup record lokal berstatus `Menunggu Sinkron`).
4. **Temuan Visual Sekunder (`Consent & Access History`):** Kartu menampilkan 2 entri `Credential issued` (`BTID-2026-3307-2870` `17:50` & `BTID-2026-7084-4622` `17:36`), counter **`Approved = 2`** tetapi **`Active Access = 1`**. *(Muncul karena onboarding dijalankan 2× pada 1 hari tanpa deduplikasi / pencabutan entri BTID lama pada history lokal.)*

---

## 5. Daftar Prioritas Patch Terkonsolidasi (`qrypta` — Siap Rebuild APK)

| Prioritas | ID | Masalah & Bukti | Aksi Patch di `qrypta` |
| :---: | :---: | :--- | :--- |
| **P0** | `E1` | Crash cold-start reinstall (`BAD_DECRYPT`) | `android:allowBackup="false"`, `AndroidOptions(resetOnError: true)`, `try-catch` recovery di `getPrivateKey` / `authStateProvider`. |
| **P0** | `E6` | `BAPENDA_TREASURY_ADDRESS` invalid EIP-55 | Koreksi ke `0x3565E871C841A8ce127B0E05eB512a865f93845B`. |
| **P0** | `E12` | Dynamic QR tanpa `sig` & wallet tanpa `0x` *(kembali terlihat di `BTID-2026-7084-4622` & UI `097A...db4b`)* | Pass `privateKeyHex` ke `startOrRefreshQr()`, normalisasi `hexEip55` (`0x...`) di QR JSON, `btid_issue`, WS URL, & tampilan wallet UI. |
| **P1** | `E10`/`E11` | Black Screen permanen pasca error scan QRIS | Perbaiki navigator pop/stack `QrScannerScreen` & camera disposal. |
| **P1** | `E15` | `OutboxWorker` bakar `maxAttempts` saat `502` + `needs_attention` mati | Jangan kurangi kuota retry saat network/`502`; wake-up `needs_attention` pada `network_recovered` & `startup_sync`; hapus klaim *"revoked on blockchain"* saat masih queued. |
| **P1** | **`E20`** *(Baru)* | **`TxRecoveryService` pulihkan ERC-20 tapi lupa audit `EzSignLogging` + badge stuck `Menunggu Sinkron` + Outbox Sync Center kosong** | Saat `tx_recovery` menemukan `status=1` untuk transaksi QRIS/Levy yang belum punya `auditTxHash`, wajib enqueue/kirim ulang EIP-712 `BTID_QRIS_PAYMENT` ke Outbox; sinkronkan query `OutboxSyncCenter` dengan status `Menunggu Sinkron`; ubah badge ke `Synced` hanya setelah Middleware mengonfirmasi. |
| **P1** | `E7` + Auth/WS | UI reset saldo `0` + `ValidationFailure` saat `502`; PIN default `'123456'`; Recovery Phrase gagal muncul; WS palsu `TX-448102` | Map `502`/non-JSON → `NetworkUnreachable` + cached balance; wizard PIN onboarding & fix Recovery Phrase; filter frame `action == 'consent_request'`. |
| **P2** | **`E18e`** *(Baru)* | **`GL mtrack` micro-leak `+755.5 KB/siklus` + spike transisi `559.6 MB`** | Audit disposal camera preview/surface, ML Kit buffer, dan `imageCache`/texture `DG2` (`dispose()` + `evict()`) setelah keluar halaman NFC/MRZ. |
| **P2** | `E9`/`E18b`/UX | Preset-only QRIS statis; input manual `YYMMDD` kurang jelas; `Approved=2 / Active=1` saat onboarding ulang | Tambah input nominal custom QRIS, helper `YYMMDD`, deduplikasi/tautan entri `Credential issued` lama di history lokal. |

*(Catatan: Tidak perlu lagi menjalankan pengujian tambahan pada APK lama `2026-12-17`. Seluruh skenario `E18e` dan `E20` telah tuntas dengan bukti empiris.)*
