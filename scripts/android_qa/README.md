# Panduan & Daftar Skrip Pengujian Lapangan Android (`Fase 3B`)

Direktori ini berisi seluruh skrip orkestrasi dan alat bantu untuk mengeksekusi **Tahap 1–4** pada [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](../../todo/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md) secara ringan (**Zero-Load Laptop**).

## Inventaris Skrip

| Skrip | Dijalankan di | Fungsi Utama |
| :--- | :--- | :--- |
| [00_preflight_vm_dan_build.sh](./00_preflight_vm_dan_build.sh) | **VM** | Cek kesehatan layanan (Besu, Middleware, QrypScan, Cloudflare, HSTS `A.4.1`), jalankan test & reality guard, serta build APK `--release --split-per-abi` (`QA_TELEMETRY=true`) + `check_apk_release.sh`. |
| [siapkan_bundel_laptop.sh](./siapkan_bundel_laptop.sh) | **VM** | Mengemas 1 arsip portabel `dist/qrypta_android_qa_laptop.tar.gz` berisi APK + SHA-256, skrip laptop, kartu QRIS HTML/SVG, dan `test-e2e-brutal-external/`. |
| [install_apk_usb.sh](./install_apk_usb.sh) | **Laptop (USB)** | Deteksi otomatis ABI HP (`arm64-v8a`/`armeabi-v7a`), verifikasi SHA-256, `adb install -r` (atau `--fresh`), dan cek status NFC HP. |
| [rekap_uji.sh](./rekap_uji.sh) | **Laptop (USB)** | Rekam `full_logcat.txt` (`-v threadtime`), `session_window.txt` (UTC & lokal), `meminfo` before/after, `gfxinfo`, video multi-segmen 180s `screenrecord`, lalu jalankan `analisa_uji.py`. |
| [analisa_uji.py](./analisa_uji.py) | **Laptop / VM** | Parse `[QA_EVENT]`, deteksi crash/ANR/error NFC, hitung delta `TOTAL PSS` & `Native Heap`, cek leak `E18e`, dan audit Zero-PII (`R9`). |
| [generate_qris_test_suite.py](./generate_qris_test_suite.py) | **Laptop / VM** | Menghasilkan kartu QRIS SVG & `qris_test_cards.html` untuk **`E9`** (terdaftar statis/dinamis), **`E10`** (tak terdaftar), dan **`E11`** (CRC rusak). |
| [seed_wallet_hp.sh](./seed_wallet_hp.sh) | **VM** | Seeding IDRT wallet HP (`seed_staging.sh`) + opsi wallet saldo kurang (`E23`) + snapshot saldo. |
| [e21_qr_negative_probe.js](./e21_qr_negative_probe.js) | **Laptop / VM** | Penguji negatif Dynamic QR **`E21`** (tampering payload, replay `409 QR_NONCE_REPLAYED`, dan expiry >45s `400 QR_TOKEN_EXPIRED`). |
| [verify_field_oracle.js](./verify_field_oracle.js) | **VM** | Oracle lintas-lapis PostgreSQL + Besu + QrypScan + EIP-712 (`verify_web3_signature.js`) untuk `E4`, `E5`, `E6`, `E9`, `E13`–`E15`, `E17`, `E19`, `E22`, `E24`. |
| [korelasi_log_server.sh](./korelasi_log_server.sh) | **VM** | Mengiris `middleware.log` & `tx-worker.log` tepat sesuai `session_window.txt` (`start_utc` .. `end_utc`). |

---

## Alur Eksekusi Singkat

### 1. Di VM (`ganen-vm`) — Sebelum Mulai Uji HP
```bash
cd /home/ganen/ezsign-core
./scripts/android_qa/00_preflight_vm_dan_build.sh --start-missing --build
./scripts/android_qa/siapkan_bundel_laptop.sh
```

### 2. Di Laptop Penguji (Tanpa Tailscale, Internet 4G / WiFi Luar)
```bash
# Tarik & ekstrak bundel dari VM
scp ganen@<IP_VM>:/home/ganen/ezsign-core/dist/qrypta_android_qa_laptop.tar.gz /tmp/
tar -xzf /tmp/qrypta_android_qa_laptop.tar.gz -C ~/
cd ~/qrypta_android_qa_laptop

# (Tahap 1 — setelah aktifkan HSTS di Cloudflare Dashboard)
cd test-e2e-brutal-external && npm install --omit=dev
./run_all_phase2.sh \
  --api-url https://api.nenorae.my.id \
  --graphql-url https://indexer.nenorae.my.id/graphql \
  --explorer-url https://explorer.nenorae.my.id \
  --rpc-url https://besu.nenorae.my.id \
  --probe-hosts 103.24.56.35 2>&1 | tee results/external_laptop_phase2_final.log
cd ..

# Pasang APK sesuai ABI HP lewat kabel USB
./install_apk_usb.sh --fresh

# Buka qris_cards/qris_test_cards.html di browser laptop untuk scan E9/E10/E11
# Jalankan perekaman per skenario:
./rekap_uji.sh E1_cold_start_offline
./rekap_uji.sh E18_nfc_dg2
./rekap_uji.sh E18e_memory_leak_10x
# ...dst (tekan Ctrl+C setelah skenario di HP selesai)

# Rekap seluruh folder bukti uji:
python3 analisa_uji.py --all bukti_uji
```

### 3. Di VM (`ganen-vm`) — Seeding, Merchant Sim, & Verifikasi Oracle
```bash
# Setelah wallet HP terbentuk di E5:
./scripts/android_qa/seed_wallet_hp.sh --wallet <WALLET_HP_UTAMA> --low-wallet <WALLET_HP_E23>

# Simulator merchant untuk E12, E13, E16:
cd /home/ganen/qrypta && EZSIGN_API_URL=https://api.nenorae.my.id/api/v1 dart run tools/merchant_sim/merchant_sim.dart

# Oracle lintas-lapis & korelasi log server:
node /home/ganen/ezsign-core/scripts/android_qa/verify_field_oracle.js --scenario E6 --wallet <WALLET_HP> --tx <TX_HASH>
node /home/ganen/ezsign-core/scripts/android_qa/verify_field_oracle.js --scenario E22 --wallet <WALLET_HP> --tx <TX1>,<TX2>,<TX3>
./scripts/android_qa/korelasi_log_server.sh --window <session_window.txt> --wallet <WALLET_HP>
```
