# RENCANA KERJA INDUK TERPADU: PENGUJIAN BRUTAL, JUJUR & REALISTIS EKOSISTEM EZSIGN × QRYPTA (WEB2, WEB3, & PERANGKAT FISIK ANDROID)

**Ekosistem Target:** `ezsign-core` (Middleware, TX-Worker, Smart Contract) × `besu` (QBFT 6-Node) × `qrypscan` (Indexer, GraphQL API, Explorer) × `qrypta` (Flutter Tourist App & Merchant CLI)  
**Pembaruan Terakhir:** 16 Desember 2026 *(v2.0 — Penggabungan utuh rencana pengujian Web2/Web3 dengan SOP pengujian Android ringan VM–HP USB–Laptop)*  
**Dokumen yang Digabung:** Master plan `RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md` + `rangkuman_teknis_pengujian_flutter_ringan_vm_hp_usb_laptop.md` *(selaras dengan [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md) v2.0 & [REALITY_GATE_STATUS.md](file:///home/ganen/qrypta/docs/work/REALITY_GATE_STATUS.md))*  
**Status Saat Ini:** 🟡 **Parsial — Fase 0, 1, A/B, & Persiapan Android (`P0–P2`) Selesai; Sisa Minor Fase 2 (`A.4.1` HSTS), Fase 3 (Uji Fisik Android NFC `E1`–`E24` + `E3b`/`E18e`), & Fase 4 (`v2` Data/Visualisasi)**  
**Prinsip Utama:** Zero Fake-Pass, Split-Horizon Testing (Internal White-Box vs External Black-Box), Strict Cryptographic Verification untuk Web2 & Web3, Zero-Load Laptop saat Uji Perangkat Fisik, dan Pengujian Dunia Nyata.

---

## 1. Dashboard Status Terpadu Lintas Fase

| Fase / Tahap | Lingkup Pekerjaan | Status | Rekap / Bukti / Sisa Aksi |
| :--- | :--- | :---: | :--- |
| **Fase 0** | Pemulihan infra, deploy `GoldToken` IDRT, eliminasi fallback `'0x'` Web3 (`K-W3`), & tunnel `*.nenorae.my.id` (`K-NET`) | ✅ **Selesai** | [REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md](../docs/rekap_pengujian_brutal/REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md) |
| **Fase 1** | Suite uji brutal dalam server (`tests/internal/` `01`–`05`, Web2 real upstream, 1.000 tx campuran, chaos & DB hardening) | ✅ **Selesai** | [REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md](../docs/rekap_pengujian_brutal/REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md) |
| **Fase A & B** | Remediasi rate-limiter `429`, `shared/piiGuard.js`, `GapResolver`, hardening suite eksternal, & konsolidasi 21 skrip legacy | ✅ **Selesai** | [REKAP_KERJA_FASE_A_DAN_B_PENGUJIAN_BRUTAL.md](../docs/rekap_pengujian_brutal/REKAP_KERJA_FASE_A_DAN_B_PENGUJIAN_BRUTAL.md) (`13/13` unit, `107/107` kontrak, `1.000/1.000` mixed load) |
| **Fase 2** | Suite uji brutal luar jaringan (`test-e2e-brutal-external/` via Cloudflare `*.nenorae.my.id`) | 🟡 **69/69 Lulus · Sisa Minor `A.4.1`** | [REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md](../docs/rekap_pengujian_brutal/REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md); **Sisa:** aktifkan **HSTS** manual di Dashboard Cloudflare `nenorae.my.id` + 1× rerun `./run_all_phase2.sh` dari laptop non-Tailscale (serta cek IPv6 bila jaringan penguji mendukung) |
| **Fase 3A (Prep)** | Perbaikan kode Android `qrypta` (`P0 #1–#4`, `P1 #5–#6`, `P2 #7–#9`), oracle `verify_web3_signature.js`, & build APK rilis `env/prod.json` | ✅ **Selesai** | [REKAP_KERJA_PERSIAPAN_ANDROID_QRYPTA_FASE_3.md](../docs/rekap_pengujian_brutal/REKAP_KERJA_PERSIAPAN_ANDROID_QRYPTA_FASE_3.md) (`305/305` test, `13/13` reality guard, `7/7` APK check, `9/9` oracle live) |
| **Fase 3B (Lapangan)** | **Uji Fisik Android NFC (`E1`–`E24` + `E3b` & `E18e`)** memakai arsitektur Zero-Load Laptop (VM + HP USB + Laptop `adb`) | ⬜ **BELUM — FOKUS UTAMA** | Menunggu eksekusi pada ≥ 2 HP Android NFC + ≥ 2 e-Paspor RI fisik (lihat **Bagian 6**) |
| **Fase 4 / Fase E** | Pembentukan bank data empiris `v2` (17 CSV, 6 diagram, 8 grafik 300 DPI), integrasi LaTeX, & penutupan `REALITY_GATE_STATUS.md` | ⬜ **BELUM** | Dirinci di [RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md](./RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md) |
| **Monitoring Lanjut** | Deploy Prometheus + Grafana + Custom Exporter Node.js (*Milestone 5*, opsional/paralel selama stress/field test) | ⬜ **BELUM** | Dirinci di [TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md](./TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md) |

---

## 2. Diagnosis Forensik & Koreksi Teknis Lintas Lapis

### 2.1 Temuan Historis Backend & Integrasi (Telah Ditambal di Fase 0–B & 3A)

| ID Temuan | Lokasi Kode / Infrastruktur | Kondisi Awal yang Ditemukan | Status Penanganan |
| :--- | :--- | :--- | :--- |
| **W3-01..W3-05** | `abiEncoder.js`, `EzSignLoggingLogicV1.sol`, `logger_core.js`, `qrypta` services | Fallback diam-diam ke dompet virtual Web2 (`"0x"`), validasi signature lemah, dan ketidakselarasan EIP-712 | ✅ Ditambal di Fase 0 (`K-W3` challenge–sign EIP-712 & strict `ecrecover`) |
| **W2-01** | `ezsign-core/.env` (`MOCK_EZSIGN_API`) | Jalur eksternal Web2 melewati HTTP downstream nyata | ✅ Teruji pada Fase 1 (`MOCK_EZSIGN_API=false`, stub 200/404/500/timeout) |
| **EXT-01..EXT-03** | Besu, QrypScan, `AndroidManifest.xml`, reverse proxy TLS | Proses mati, hardcoded `localhost`/`100.73.28.17`, tanpa TLS publik | ✅ Teratasi via `ezsign-stack.service`, Cloudflare Tunnel `*.nenorae.my.id`, & `network_security_config.xml` |
| **INT-01..INT-02** | Middleware endpoints, DB schema, `GoldToken` IDRT, `CHAIN_ID` | Endpoint Qrypta hilang & mismatch chain ID / EIP-55 merchant | ✅ Ditambal di Fase 0 & Fase 3A (`CHAIN_ID=1337`, `seed_staging.sh` EIP-55 fixed) |
| **F1-01, F1-02, F2-01..F2-03** | `shared/piiGuard.js`, `gapResolver.js`, `server.js`, Cloudflare HSTS | PII `metadata`, overwrite mempool, bug `429`→`500`, & HSTS edge | ✅ Kode & edge tunnel selesai di Fase A–B; **hanya tersisa aktifkan HSTS manual di Cloudflare Dashboard (`A.4.1`)** |

### 2.2 Temuan & Koreksi Teknis Pengujian Android Ringan (`OBS-01` s.d. `OBS-05`)

Sebelum mengeksekusi Fase 3B di perangkat fisik, audit terhadap strategi operasional laptop–USB–HP menemukan 5 fakta teknis wajib:

| ID | Fakta / Temuan Teknis di Kode & Lingkungan Aktual | Dampak Jika Diabaikan | Ketentuan Baku di Rencana Terpadu |
| :--- | :--- | :--- | :--- |
| **OBS-01** | **`dart:developer` `log()` mati di build `--release`:** Mayoritas service di `/home/ganen/qrypta/lib/` (`NetworkHealthService`, `RealtimeChannelService`, `StartupSyncCoordinator`, `Erc20Service`, `BtidProvider`) memakai `developer.log(...)`, dan `main.dart` baru memakai `debugPrint` lokal tanpa `FlutterError.onError` / `PlatformDispatcher.instance.onError` maupun helper `qaLog`. | Pada `app-release.apk`, log tahap internal Dart tidak muncul di `adb logcat`; hanya log OS/native (`NfcService`, `IsoDep`, crash/ANR, `debugPrint` `main.dart`) yang tercetak. | Kenali 2 jalur eksekusi Fase 3B: **(A)** langsung pakai `app-release.apk` eksisting + `logcat` OS/backend logs/oracle, atau **(B)** tambah patch opsional `qaLog` (`print()` di-guard `QA_TELEMETRY=true`) + global error handler sebelum build ulang. |
| **OBS-02** | **`applicationId` aktual APK Qrypta adalah `com.example.qrypta`:** Tercatat pada [build.gradle.kts](file:///home/ganen/qrypta/android/app/build.gradle.kts#L24), bukan `id.qrypta.app`. | `adb shell dumpsys meminfo` / `gfxinfo` tidak menemukan proses aplikasi dan menghasilkan berkas kosong. | Seluruh skrip (`rekap_uji.sh`) wajib menggunakan `com.example.qrypta` sebagai `package_id` default. |
| **OBS-03** | **Wajib `--dart-define-from-file` saat build:** `main.dart` menjalankan `ConfigValidator.validate()` (Golden Rule R5). Build tanpa `env/prod.json` atau `env/external_test.json` membuat `RPC_URL=""` & `CHAIN_ID=0`. | Aplikasi langsung terhenti di layar merah `ConfigErrorApp` dan tidak bisa dipakai uji apa pun. | Setiap perintah `flutter build apk --release` **wajib** menyertakan `--dart-define-from-file=env/prod.json` (atau `env/external_test.json`) dan lolos `./tools/check_apk_release.sh`. |
| **OBS-04** | **Batas Kepatuhan Privasi `qaLog` (Golden Rule R9):** `REALITY_GATE_STATUS.md` #10 mewajibkan 0 byte MRZ/nomor paspor/nama lengkap/`DG2` di log. | Menyalakan `LogInterceptor` HTTP mentah atau mencetak payload OCR/NFC di `qaLog` melanggar R9 dan berisiko membocorkan PII ke `full_logcat.txt`. | `qaLog` **hanya** boleh mencatat `stage`, `status`, durasi (`ms`), ukuran byte, atau kode error—**dilarang** mencetak isi MRZ, PII, `privateKey`, PIN, atau foto `DG2`. |
| **OBS-05** | **Laptop ≠ Perender & Video ≠ Input Kode:** Saat APK sudah dibangun di VM, rendering UI 100% dijalankan CPU/GPU HP. Laptop hanya memakan <2% CPU / <50 MB RAM untuk `adb`. Sebaliknya, menganalisa piksel `screenrecord` dengan kode/CV adalah pendekatan terbalik. | Menyalakan `flutter run`, Emulator, `scrcpy`, atau Maestro JVM membebani laptop tanpa manfaat, dan video tidak terstandar untuk audit otomatis. | Laptop cukup menjalankan `adb` + `rekap_uji.sh` (`logcat` + `dumpsys` + `screenrecord` di HP). Kode (`analisa_uji.py` + oracle) memverifikasi log terstruktur/RPC/DB; video `.mp4` dipakai murni oleh **manusia** sebagai bukti visual. |

---

## 3. Keputusan Arsitektur Pengujian (`K-W3`, `K-NET`, `K-OBS`)

| Kode | Aspek | Keputusan Final | Alasan & Implikasi Operasional |
| :--- | :--- | :--- | :--- |
| **K-W3** | Kriptografi Web3 | **Challenge–Sign EIP-712 (`EzSignLogging` v`1.0.0`) + `verify-eip191` Outbox** | *(Sudah terimplementasi)* Tidak ada fallback dompet virtual Web2; setiap transaksi consent/audit diaudit ulang dengan `ecrecover`. |
| **K-NET** | Jaringan Eksternal | **Cloudflare Tunnel TLS Publik (`https://` & `wss://` pada `*.nenorae.my.id`)** | *(Sudah aktif)* HP fisik wajib di 4G / WiFi luar tanpa Tailscale; APK release memblokir cleartext & cert user. |
| **K-OBS** | Eksekusi & Otomasi Uji Android | **Arsitektur Zero-Load Laptop (VM Build + HP Native + Laptop `adb`) — TANPA Maestro** | **Maestro ditolak** untuk Fase 3B karena: (1) tidak bisa memindai paspor via kamera atau menempel/mencabut chip NFC `IsoDep` maupun melewati biometrik OS release, (2) butuh runtime JVM/JDK + RAM besar di laptop, (3) memaksa modifikasi widget Flutter (`Semantics`) & rebuild berulang, dan (4) menimbulkan *opportunity cost* menunda uji lapangan nyata. *(Maestro baru dipertimbangkan jika kelak ada 15+ alur UI non-sensor yang diregresi harian.)* |

---

## 4. Aturan Baku Pengujian (Testing Charter — 10 Prinsip Wajib)

1. **No Silent Fallback (Anti Fake-Pass):** Setiap skenario negatif (signature kosong `"0x"`, signer salah, high-`s`, payload dimodifikasi, replay nonce/QR, UUID ilegal, salah MRZ/paspor, cabut NFC tengah baca, RPC/server mati) wajib gagal tegas (`4xx`, `FAILED`/DLQ, atau failure state di UI tanpa kuitansi/status sukses palsu).
2. **Cryptographic Proof, Not Status-Only Proof:** Sukses UI atau `HTTP 202` / `0x1` tidak cukup; oracle wajib memulihkan signer via `ecrecover` (`verify_tx.sh` & `verify_web3_signature.js`) dan mencocokkan dengan alamat wallet HP turis.
3. **Pemisahan Tegas White-Box (Zona 1) vs Black-Box (Zona 2):** Klien eksternal & HP fisik dilarang mengakses port internal (`5432`, `5672`, `6379`, `8200`) atau SSH/Tailscale untuk jalur transaksi aplikasi—seluruh trafik wajib melewati `https://*.nenorae.my.id` & `wss://`.
4. **Zero Hardcoded Localhost pada Suite Luar:** Seluruh target uji eksternal dibaca dari argumen/env atau konfigurasi `env/prod.json` / `env/external_test.json`.
5. **Uji Web2 Tanpa Mock Palsu:** Server uji dalam server wajib mencakup `MOCK_EZSIGN_API=false` melawan stub HTTP nyata.
6. **Integritas Data Empiris:** Seluruh angka CSV, grafik, dan lembar `L4_E2E_TEST_SHEET.md` (`E1`–`E24` + `E3b`/`E18e`) berasal dari eksekusi riil pasca-perbaikan.
7. **Zero-Load Laptop & Native Device Rendering:** Dilarang menjalankan Emulator, `flutter run`, Android Studio, `scrcpy`, atau Maestro di laptop saat uji Fase 3B. Aplikasi dibangun di VM dan dirender native oleh HP fisik.
8. **Structured Log > Video Pixel Analysis:** Validasi programatik membaca `full_logcat.txt` (`[QA_EVENT]`), `meminfo`/`gfxinfo`, log server (`middleware.log`, `tx-worker.log`), DB, dan RPC Besu. Video `screenrecord` adalah artefak bukti visual manusia.
9. **Zero-PII in QA Telemetry (R9):** `[QA_EVENT]` maupun `adb logcat` dilarang memuat data MRZ mentah, nomor paspor, nama lengkap, foto `DG2`, PIN, atau `privateKey`.
10. **Kabel USB Wajib pada Uji Putus Jaringan/Mode Pesawat:** Skenario `E20` (switch 4G↔WiFi + kill app) dan `E24` (Mode Pesawat 5 aksi outbox) **wajib memakai kabel USB** (bukan Wireless ADB yang akan putus saat WiFi/Mode Pesawat berubah, dan pastikan USB tethering mati agar koneksi internet HP tetap memakai 4G selulernya sendiri).

---

## 5. Arsitektur Pengujian Dua Zona & Topologi Perangkat Fase 3B

```text
+-----------------------------------------------------------------------------------+
| ZONA 1: PENGUJIAN DALAM SERVER (White-Box, Build, Chaos, & Data Aggregation)      |
| Host: ganen-vm (127.0.0.1, Besu 6-Node, Vault, Redis, RabbitMQ, TimescaleDB)      |
|-----------------------------------------------------------------------------------|
| • Unit/Contract Tests (13/13 Node, 107/107 Hardhat, 305/305 Flutter test)         |
| • Internal Torture & Chaos Suite (tests/internal/ 01..05) — ✅ Selesai            |
| • Build APK Rilis (--dart-define-from-file=env/prod.json) + check_apk_release.sh  |
| • Simpan & pantau log backend (middleware.log, tx-worker.log, QrypScan /monitor)  |
+-----------------------------------------------------------------------------------+
                                        |
              [ Cloudflare Tunnel HTTPS/WSS (*.nenorae.my.id) ]
              Port Internal (5432,5672,15672,6379,8200) DITUTUP
                                        |
+-----------------------------------------------------------------------------------+
| ZONA 2: PENGUJIAN LUAR JARINGAN (Black-Box 4G / WiFi Terpisah, Tanpa Tailscale)   |
| • Laptop Penguji (Minimalist): scp APK, adb install, rekap_uji.sh, analisa_uji.py |
| • Terminal Merchant Luar: dart run tools/merchant_sim/merchant_sim.dart           |
| • ≥ 2 HP Android NFC Fisik (1 low-end, 1 mid/high) terhubung USB ke Laptop        |
| • ≥ 2 Buku e-Paspor RI Fisik (uji MRZ kamera, BAC/PACE, DG2, & error negatif)     |
+-----------------------------------------------------------------------------------+
```

### Pembagian Tugas Perangkat pada Sesi Uji Lapangan (Zero-Load Laptop)

| Perangkat | Tugas Mutlak | Beban yang Dihilangkan dari Laptop |
| :--- | :--- | :--- |
| **VM (`ganen-vm`)** | `flutter test`, `reality_guard.sh`, build APK `--release` (`--split-per-abi`), `check_apk_release.sh`, seeding IDRT/merchant (`seed_staging.sh`), menjalankan & menyimpan `middleware.log`, `tx-worker.log`, QrypScan `/monitor`, dan oracle/DB audit | Kompilasi Gradle, Dart compiler, daemon JVM, blockchain/DB runtime |
| **HP Fisik Android (USB)** | Render UI native, kamera OCR MRZ, sensor NFC `IsoDep` e-Paspor, transaksi 4G luar, dan *hardware encoding* video `screenrecord` | Rendering UI, emulasi, video encoding |
| **Laptop Penguji** | Tarik APK via `scp`, `adb install`, jalankan `rekap_uji.sh` (`full_logcat.txt` + `dumpsys` + tarik `.mp4` pasca-sesi), jalankan `analisa_uji.py`, dan tab SSH teks untuk korelasi log server + eksekusi oracle | 0% build, 0% render UI, 0% video decoding (`scrcpy` dilarang), 0% Maestro JVM |

---

## 6. Rencana Eksekusi Tersisa (End-to-End Runbook)

### Tahap 1 — Penutupan Sisa Minor Fase 2 (`A.4.1` HSTS & Verifikasi Ulang Eksternal)

1. **Aktifkan HSTS di Dashboard Cloudflare** (`nenorae.my.id` → *SSL/TLS → Edge Certificates → HTTP Strict Transport Security*: `Max Age ≥ 6 months`, `Include subdomains = ON`).
2. **Verifikasi ulang `run_all_phase2.sh` dari komputer/laptop di luar jaringan** (`sudo tailscale down`, memakai internet luar 4G/WiFi dan bila tersedia jaringan dengan rute IPv6):
   ```bash
   cd ezsign-core/test-e2e-brutal-external
   ./run_all_phase2.sh \
     --api-url https://api.nenorae.my.id \
     --graphql-url https://indexer.nenorae.my.id/graphql \
     --explorer-url https://explorer.nenorae.my.id \
     --rpc-url https://besu.nenorae.my.id \
     --probe-hosts 103.24.56.35 2>&1 | tee results/external_laptop_phase2_final.log
   ```
   - **Exit criteria:** Seluruh check lulus (`0` fail), header `strict-transport-security` muncul pada check `01`, dan `[2F]` memicu `429` dengan `0` `5xx`.

---

### Tahap 2 — Persiapan Build APK & Opsional Telemetry QA untuk Fase 3B (`ganen-vm` → Laptop → HP)

Pilih salah satu jalur sesuai kebutuhan kedalaman log di HP:

- **Jalur A (Langsung Pakai Artefak Terverifikasi Saat Ini — Nol Perubahan Kode):**
  Gunakan [app-release.apk](file:///home/ganen/qrypta/build/app/outputs/flutter-apk/app-release.apk) (`env/prod.json`, sudah lulus `check_apk_release.sh` `7/7`), atau bangun varian ringan `--split-per-abi` (~30 MB untuk `arm64-v8a`) tanpa menyentuh kode:
  ```bash
  cd /home/ganen/qrypta
  flutter build apk --release --split-per-abi --dart-define-from-file=env/prod.json
  ./tools/check_apk_release.sh build/app/outputs/flutter-apk/app-arm64-v8a-release.apk
  ```
- **Jalur B (Direkomendasikan Bila Ingin `[QA_EVENT]` Terstruktur & Global Crash Trace pada `--release`):**
  Karena saat ini `qrypta/lib/` memakai `developer.log()` (yang mati di `--release`), tambahkan terlebih dahulu di `/home/ganen/qrypta/lib/`:
  1. Helper `qaLog(String stage, String status, {int? ms, Map<String, dynamic>? meta})` yang **hanya** aktif bila `--dart-define=QA_TELEMETRY=true`, memakai `print('[QA_EVENT] ${jsonEncode(payload)}')`, dan **wajib bebas PII/MRZ/PIN/privateKey** (Golden Rule R9).
  2. Global error handler `FlutterError.onError` dan `PlatformDispatcher.instance.onError` di `main.dart` agar uncaught exception tercetak ke `logcat` melalui `print`/`debugPrint`.
  3. Re-verifikasi penuh sebelum dikirim ke HP:
     ```bash
     cd /home/ganen/qrypta
     flutter analyze --no-fatal-infos
     flutter test --reporter=compact
     bash tools/reality_guard.sh
     flutter build apk --release --split-per-abi \
       --dart-define-from-file=env/prod.json \
       --dart-define=QA_TELEMETRY=true
     ./tools/check_apk_release.sh build/app/outputs/flutter-apk/app-arm64-v8a-release.apk
     ```

**Transfer & Install dari Laptop via USB:**
```bash
scp ganen@<host-vm>:/home/ganen/qrypta/build/app/outputs/flutter-apk/app-arm64-v8a-release.apk /tmp/qrypta-release.apk
# (atau app-release.apk bila menggunakan Jalur A tanpa --split-per-abi)
adb devices
adb install -r /tmp/qrypta-release.apk
```
*(Alternatif bila ingin menjalankan `adb` dari VM ke HP yang tercolok di laptop: `adb start-server && ssh -R 5037:localhost:5037 ganen@<host-vm>`. Tetap simpan & jalankan `adb logcat` langsung di terminal laptop agar log tidak terpotong jika SSH terputus.)*

---

### Tahap 3 — Harness Perekaman & Analisa Bukti di Laptop (`rekap_uji.sh` & `analisa_uji.py`)

Skrip di bawah ini telah diselaraskan dengan proyek `qrypta` (`com.example.qrypta`), menangani cold-start, mendukung rekaman video > 3 menit (multi-segmen 180 detik), dan mencatat rentang timestamp untuk korelasi langsung dengan `middleware.log` / `tx-worker.log`.

#### A. Skrip Perekam Bukti Lapangan (`rekap_uji.sh` — Simpan & Jalankan di Laptop)

Pemakaian: `./rekap_uji.sh <nama_skenario> [package_id]` (default `package_id`: `com.example.qrypta`).  
Contoh: `./rekap_uji.sh E18_nfc_dg2` atau `./rekap_uji.sh E18e_memory_leak`.

```bash
#!/usr/bin/env bash
set -u

SCENARIO="${1:?Pakai: ./rekap_uji.sh <nama_skenario> [package_id]}"
PKG="${2:-com.example.qrypta}"
TS=$(date +%Y%m%d_%H%M%S)
OUT_DIR="bukti_uji/${TS}_${SCENARIO}"
STOP_FLAG="/tmp/qrypta_rec_stop_${TS}"

mkdir -p "$OUT_DIR"
rm -f "$STOP_FLAG"

START_UTC=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
START_LOCAL=$(date +"%Y-%m-%d %H:%M:%S %z")
echo "scenario=${SCENARIO}" > "$OUT_DIR/session_window.txt"
echo "package=${PKG}" >> "$OUT_DIR/session_window.txt"
echo "start_utc=${START_UTC}" >> "$OUT_DIR/session_window.txt"
echo "start_local=${START_LOCAL}" >> "$OUT_DIR/session_window.txt"

echo "[1/4] Baseline memori & reset statistik frame ($PKG)..."
if adb shell pidof -s "$PKG" >/dev/null 2>&1; then
  adb shell dumpsys meminfo "$PKG" | grep -E "TOTAL PSS|Native Heap|Dalvik Heap|Graphics" > "$OUT_DIR/meminfo_before.txt" || true
else
  echo "(app belum berjalan - cold start)" > "$OUT_DIR/meminfo_before.txt"
fi
adb shell dumpsys gfxinfo "$PKG" reset >/dev/null 2>&1 || true
adb logcat -c

echo "[2/4] Mulai rekam full logcat & layar multi-segmen (encode di HP)..."
adb logcat -v threadtime > "$OUT_DIR/full_logcat.txt" &
LOG_PID=$!

record_loop() {
  local part=1
  while [ ! -f "$STOP_FLAG" ]; do
    local remote_seg
    remote_seg=$(printf "/sdcard/uji_%s_p%02d.mp4" "$TS" "$part")
    adb shell screenrecord --time-limit 180 "$remote_seg" >/dev/null 2>&1 || break
    part=$((part + 1))
  done
}
record_loop &
REC_PID=$!

cleanup() {
  trap - INT TERM
  touch "$STOP_FLAG"
  echo ""
  echo "[3/4] Menyelesaikan rekaman video & mengambil metrik akhir..."
  adb shell "pkill -2 screenrecord || killall -2 screenrecord" 2>/dev/null || true
  sleep 2
  kill "$LOG_PID" "$REC_PID" 2>/dev/null || true
  wait "$LOG_PID" "$REC_PID" 2>/dev/null || true
  rm -f "$STOP_FLAG"

  END_UTC=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
  END_LOCAL=$(date +"%Y-%m-%d %H:%M:%S %z")
  echo "end_utc=${END_UTC}" >> "$OUT_DIR/session_window.txt"
  echo "end_local=${END_LOCAL}" >> "$OUT_DIR/session_window.txt"

  if adb shell pidof -s "$PKG" >/dev/null 2>&1; then
    adb shell dumpsys meminfo "$PKG" | grep -E "TOTAL PSS|Native Heap|Dalvik Heap|Graphics" > "$OUT_DIR/meminfo_after.txt" || true
  else
    echo "(app mati saat selesai)" > "$OUT_DIR/meminfo_after.txt"
  fi
  adb shell dumpsys gfxinfo "$PKG" | grep -E "Total frames rendered|Janky frames|90th|95th|99th" > "$OUT_DIR/gfxinfo_after.txt" || true

  echo "[4/4] Menarik seluruh segmen video ke laptop..."
  for seg in $(adb shell "ls /sdcard/uji_${TS}_p*.mp4 2>/dev/null || true" | tr -d '\r'); do
    base=$(basename "$seg")
    adb pull "$seg" "$OUT_DIR/$base" >/dev/null 2>&1 && adb shell rm "$seg"
  done

  echo "=== SELESAI ==="
  echo "Folder bukti : $OUT_DIR"
  echo "Window UTC   : $START_UTC -> $END_UTC"
  echo "Baris error  : $(grep -iEc 'FATAL|AndroidRuntime|ANR in|NfcBacFailed|NfcTagLost|NfcDataMismatch|NetworkUnreachable|SSLHandshakeException' "$OUT_DIR/full_logcat.txt" || true)"
}

trap cleanup INT TERM

echo "=== TESTING AKTIF ($SCENARIO): Eksekusi di HP via USB, tekan Ctrl+C jika selesai ==="
adb logcat -v time | grep -iE --line-buffered "flutter|QA_EVENT|AndroidRuntime|FATAL|ANR|Nfc|IsoDep|SSL|OkHttp|$PKG"
```

#### B. Skrip Analisa Otomatis Folder Bukti (`analisa_uji.py` — Laptop / VM)

Pemakaian: `python3 analisa_uji.py bukti_uji/<folder_skenario>`

```python
import json, re, sys
from pathlib import Path

folder = Path(sys.argv[1])
log_text = (folder / "full_logcat.txt").read_text(errors="ignore")
window_text = (folder / "session_window.txt").read_text(errors="ignore").strip() if (folder / "session_window.txt").exists() else ""

events = []
for m in re.finditer(r"\[QA_EVENT\]\s+(\{.*\})", log_text):
    try:
        events.append(json.loads(m.group(1)))
    except json.JSONDecodeError:
        pass

error_hits = re.findall(
    r"(FATAL EXCEPTION.*|AndroidRuntime:.*Exception.*|ANR in .*|NfcBacFailed.*|NfcTagLost.*|NfcDataMismatch.*|TagLostException.*|SSLHandshakeException.*|NetworkUnreachable.*)",
    log_text,
)

def extract_pss_kb(text: str):
    m = re.search(r"TOTAL PSS:\s+(\d+)", text)
    return int(m.group(1)) if m else None

def extract_native_kb(text: str):
    m = re.search(r"Native Heap\s+(\d+)", text)
    return int(m.group(1)) if m else None

mem_before = (folder / "meminfo_before.txt").read_text(errors="ignore").strip()
mem_after = (folder / "meminfo_after.txt").read_text(errors="ignore").strip()
gfx = (folder / "gfxinfo_after.txt").read_text(errors="ignore").strip()
videos = sorted(p.name for p in folder.glob("*.mp4"))

pss_b, pss_a = extract_pss_kb(mem_before), extract_pss_kb(mem_after)
nat_b, nat_a = extract_native_kb(mem_before), extract_native_kb(mem_after)

print(f"=== LAPORAN ANALISA: {folder.name} ===")
if window_text:
    print(window_text)
print(f"Video Bukti     : {videos or 'tidak ada'}")
print(f"Total QA Events : {len(events)}")
print(f"Error/Crash/NFC : {len(error_hits)}")
for h in error_hits[:10]:
    print(f"  [!] {h.strip()}")
for e in events:
    ms = f"{e['ms']} ms" if "ms" in e else "-"
    print(f"  - {e.get('stage','?'):<18} | {e.get('status','?'):<6} | {ms:<8} | {e.get('meta', '')}")

print("\n--- MEMORI SEBELUM ---\n" + (mem_before or "(kosong)"))
print("\n--- MEMORI SESUDAH ---\n" + (mem_after or "(kosong)"))
if pss_b is not None and pss_a is not None:
    print(f"Delta TOTAL PSS : {pss_a - pss_b:+} KB")
if nat_b is not None and nat_a is not None:
    print(f"Delta NativeHeap: {nat_a - nat_b:+} KB")
print("\n--- FRAME / JANK ---\n" + (gfx or "(kosong)"))
```

---

### Tahap 4 — Eksekusi Pengujian Lapangan Perangkat Fisik (`Fase 3B`: `E1`–`E24` + `E3b` & `E18e`)

#### Prasyarat Hardware & Provisioning
1. **Perangkat minimal:** ≥ **2 HP Android NFC fisik** (1 low-end, 1 mid/high) terpasang `app-release.apk` / `app-arm64-v8a-release.apk` (`env/prod.json`), memakai jaringan **4G seluler / WiFi luar tanpa Tailscale**, serta **≥ 2 buku e-Paspor RI fisik**.
2. **Seeding saldo IDRT & merchant:** Setelah wallet turis di-onboard di HP, isi saldo IDRT wallet uji (`E6`, `E9`, `E19`) dari VM:
   ```bash
   cd /home/ganen/qrypta
   ./tools/seed_staging.sh --wallet <ALAMAT_WALLET_HP>
   ```
   *(Sisakan 1 wallet/skenario dengan saldo IDRT < 150.000 untuk `E23`.)*
3. **Terminal Merchant Eksternal** (dijalankan di mesin luar non-Tailscale atau VM bila diakses lewat `https://api.nenorae.my.id/api/v1`):
   ```bash
   cd /home/ganen/qrypta
   EZSIGN_API_URL=https://api.nenorae.my.id/api/v1 dart run tools/merchant_sim/merchant_sim.dart
   ```
4. **Pantauan Server Real-Time di VM** (tab SSH teks dari laptop):
   ```bash
   tail -f /home/ganen/ezsign-core/middleware.log /home/ganen/ezsign-core/tx-worker.log
   ```
   Serta buka `/monitor` pada `https://explorer.nenorae.my.id/monitor` untuk mengawasi status antrean & indexer.

#### Matriks Lengkap Skenario Lapangan (`29` Skenario Terintegrasi)

Seluruh detail langkah & kolom hasil mengacu ke [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md) (`E1`–`E24`) ditambah **2 skenario destruktif perangkat (`E3b`, `E18e`)** hasil penggabungan rencana ringan Android:

| Kelompok | Kode Skenario | Fokus Pengujian Nyata | Bukti Wajib & Oracle Independen |
| :--- | :--- | :--- | :--- |
| **Konektivitas & Boot** | **`E1`**, **`E2`** | Cold start offline tanpa fallback nilai palsu (`E1`); health check online via Cloudflare `*.nenorae.my.id` dengan `chainId = 1337` / `0x539` (`E2`) | `rekap_uji.sh`, `check_apk_release.sh` `7/7`, RPC `eth_chainId == 0x539` |
| **Kamera OCR MRZ** | **`E3`**, **`E3b`** *(Baru)* | **`E3`:** Scan MRZ paspor fisik ≤ 10 detik. **`E3b` (Destruktif Noise/Glare OCR):** Pindai MRZ dalam kondisi redup, miring, dan pantulan cahaya laminasi (`O`/`0`, `1`/`I`) → validasi checksum TD3 wajib menolak input buruk **sebelum** mencoba handshake NFC BAC/PACE | Perbandingan visual paspor fisik + `full_logcat.txt` (tidak ada sesi BAC/PACE terpicu pada `E3b`) |
| **Penerbitan BTID** | **`E4`**, **`E5`** | Penolakan penerbitan saat offline (`E4`); penerbitan unik `BTID-YYYY-NNNN-NNNN` saat online (`E5`) | Query DB server `ezsign.btid_credentials` (kosong di `E4`, cocok di `E5`) |
| **Pembayaran Levy & QRIS** | **`E6`**–**`E11`**, **`E19`**, **`E23`** | Bayar Levy 150.000 IDRT (`E6`), RPC mati (`E7` — wajib `NetworkUnreachable`, saldo utuh), riwayat hash (`E8`), QRIS NMID `ID1020000003311` (`E9`), merchant tak terdaftar (`E10`), CRC invalid (`E11`), **Double-Tap & 2 tx ERC-20 cepat berturut-turut** (`E19` — nonce `N`, `N+1` tanpa `nonce too low`), dan **saldo kurang** (`E23`) | `RPC_URL=https://besu.nenorae.my.id tools/verify_tx.sh <txHash>` (`status=0x1`, `Transfer`, saldo akurat), tidak ada tx baru pada `E7`/`E10`/`E11`/`E23` |
| **Dynamic QR, WS, & Audit** | **`E12`**–**`E16`**, **`E21`** | Handshake WS `< 5s` WiFi / `< 8s` 4G (`E12`), Consent EIP-712 (`E13`), Revoke (`E14`), Revoke saat middleware mati + Outbox recovery (`E15`), App minimize & resume non-FCM *Pilihan B* (`E16`), serta **QR replay (`409`), expiry >45s (`400`), & tampering (`400`)** (`E21`) | Log `merchant_sim.dart`, `GET /verification/requests`, query `ezsign.audit_log_cache`, & `verify_web3_signature.js` |
| **Liveness** | **`E17`** | Verifikasi lencana `SIMULASI / DEMO` dan field `liveness: {mode: SIMULATED, verified: false}` | Inspect record `ezsign.btid_credentials` |
| **NFC e-Paspor, DG2, & Leak** | **`E18`**, **`E18b`**–**`E18d`**, **`E18e`** *(Baru)* | **`E18`:** BAC/PACE-GM → `DG1` → `DG2` foto wajah → `EF.SOD` → PA & *kill app* persistensi vault (`UNVERIFIED · NO TRUST ANCHOR` bila CSCA RI belum ditambahkan). **`E18b`:** Salah 1 digit MRZ (`NfcBacFailed`). **`E18c`:** Salah buku paspor (`NfcBacFailed`/`NfcDataMismatch`). **`E18d`:** Angkat paspor di ~40% `DG2` (`NfcTagLost`, pulih bersih). **`E18e` (Destruktif Memory Leak):** Scan MRZ + NFC + dekode `DG2` **5–10× berturut-turut** tanpa tutup app → cek `TOTAL PSS` & `Native Heap` kembali stabil | `rekap_uji.sh` + `analisa_uji.py` (delta `meminfo_before` vs `meminfo_after`, error tag NFC, nol byte `DG2` di jaringan) |
| **Recovery Jaringan & Outbox** | **`E20`**, **`E24`** | *(Wajib kabel USB)* **`E20`:** Switch 4G ↔ WiFi + *force-kill* saat polling receipt (`TxRecoveryService` pulihkan status `Paid`). **`E24`:** Mode pesawat aktif → 5 aksi audit/revoke → nyalakan 4G → `OutboxWorker` kirim idempoten (`Idempotency-Key`, 0 duplikat) | `verify_tx.sh`, PostgreSQL `ezsign.idempotency_keys` & `ezsign.audit_log_cache` (tepat 5 baris `EIP191_VERIFIED`), & korelasi timestamp `session_window.txt` ↔ `middleware.log` |
| **Oracle Kriptografi Web3** | **`E22`** | Verifikasi calldata `recordVerification` untuk `BTID_ISSUED`, `BTID_LEVY_PAYMENT`, `BTID_QRIS_PAYMENT`, dan `BTID_CONSENT` langsung dari blockchain | `node tools/verify_web3_signature.js --tx <txHash> --wallet <WALLET_HP> --rpc https://besu.nenorae.my.id` lulus 100% (bukan alamat virtual Web2) |

---

### Tahap 5 — Rekonsiliasi Data Empiris `v2` & Penutupan Reality Gate (`Fase 4 / E`)

Setelah seluruh uji Fase 2 final (`A.4.1`) dan Fase 3B (`E1`–`E24` + `E3b`/`E18e`) tuntas:

1. **Jalankan Pipeline Bank Data & Visualisasi `v2`** sesuai [RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md](./RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md) (`scripts/collect_system_facts_v2.js` & `scripts/generate_visuals_v2.py`) untuk memisahkan metrik Internal vs External serta Web2 vs Web3 tanpa mencampur data era November 2026.
2. **Isi Bukti Nyata & Tutup Gerbang Rilis:**
   - Lengkapi seluruh baris di [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md) dengan `txHash`, nama folder `bukti_uji/...`, ringkasan `analisa_uji.py`, output oracle, dan identitas ≥ 2 HP fisik + ≥ 2 e-Paspor.
   - Evaluasi ulang status GO/NO-GO pada [REALITY_GATE_STATUS.md](file:///home/ganen/qrypta/docs/work/REALITY_GATE_STATUS.md).
   - Buat dokumen rekap hasil `REKAP_KERJA_FASE_3_PENGUJIAN_BRUTAL.md` dan `REKAP_KERJA_FASE_4_PENGUJIAN_BRUTAL.md` di `docs/rekap_pengujian_brutal/`, lalu arsipkan rencana ini sesuai prosedur [todo/README.md](./README.md).
