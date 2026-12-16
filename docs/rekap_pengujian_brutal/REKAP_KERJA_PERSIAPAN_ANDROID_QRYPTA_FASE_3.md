# Rekap Kerja: Persiapan & Hardening Android Qrypta — Fase 3 (`P0–P2` & Build Rilis Produksi)

**Tanggal Penyelesaian:** 16 Desember 2026  
**Dokumen Rencana Asal:** [RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md](./RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md)  
**Laporan Teknis Detail di Repo Qrypta:** `/home/ganen/qrypta/docs/work/FASE_3_ANDROID_HARDENING_REPORT.md`  
**Status Pekerjaan:** ✅ **Selesai 100%** untuk seluruh item **P0 (#1–#4)**, **P1 (#5–#6)**, **P2 (#7–#9)**, verifikasi `RATE_LIMIT_WINDOW`, perbaikan checksum EIP-55 merchant di `seed_staging.sh`, verifikasi live oracle Web3 (`verify_web3_signature.js`), dan build APK rilis produksi (`env/prod.json`).  
*(Catatan ruang lingkup: Uji fisik perangkat Android ber-NFC & ≥ 2 e-Paspor RI untuk skenario `E1`–`E24` tetap berada pada [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](../../todo/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md) Fase 3.)*

---

## 1. Status Konfirmasi Prasyarat `ezsign-core`

- **`RATE_LIMIT_WINDOW` pada `ezsign-ctl.sh`:** Diverifikasi aman pada `/home/ganen/ezsign-core/ezsign-ctl.sh` (`load_env_file` menggunakan Node `dotenv.parse` dengan safe single-quote escaping sejak komit `c5ce425`), sehingga nilai mengandung spasi seperti `RATE_LIMIT_WINDOW=1 minute` tidak lagi memicu kegagalan bash `export`.
- **Perbaikan Checksum EIP-55 `seed_staging.sh`:** Ditemukan bahwa `CAFE_MERCHANT_WALLET` dan `TOUR_MERCHANT_WALLET` di `/home/ganen/qrypta/tools/seed_staging.sh` memakai karakter huruf kapital yang tidak valid menurut EIP-55 checksum. Keduanya telah dikoreksi menjadi `0x3311A9908f8718E237ADE73708ab59f212284be0` dan `0x5520E5fF38a7C645BCf56b823e590d9a6C9cf141`, lalu dieksekusi ulang terhadap Besu & PostgreSQL (`ezsign.konsorsium_merchants`) serta dikonfirmasi via `/api/v1/merchants/resolve?nmid=ID1020000003311`.

---

## 2. Ringkasan Eksekusi Perubahan per Prioritas (`/home/ganen/qrypta`)

| Kode | Lingkup & Implementasi Nyata | Berkas Utama | Status |
| :---: | :--- | :--- | :---: |
| **P0 #1** | Injeksi `blockchainServiceProvider.client` ke `txRecoveryServiceProvider` + `rpcTimeout` 4s + initial poll cepat pada `pollReceiptUntilMined()` | `foundation_providers.dart`, `tx_recovery_service.dart` | ✅ |
| **P0 #2** | `StartupSyncCoordinator` membuka box audit/BTID, start periodic outbox sync, pulihkan intent `TxRecoveryService` saat startup/resume/network recovery, dan sinkronisasi status `levy` | `startup_sync_coordinator.dart`, `main.dart` | ✅ |
| **P0 #3** | `WalletNonceManager` serialisasi nonce pending vs lokal + 1× auto-resync/retry; dibagikan lintas ERC-20 & ETH native; guard sinkron `isLoading`/`isTransferring` & `isSending` | `wallet_nonce_manager.dart`, `erc20_service.dart`, `native_currency_service.dart`, `blockchain_service.dart`, `payment_controller.dart`, `send_controller.dart` | ✅ |
| **P0 #4** | `AuditTransactionModel.copyWith(clearLastError)`, `AuditStorageService.markAuditSyncedByOutbox`, callback `OutboxWorker.onItemSynced` | `audit_transaction_model.dart`, `audit_storage_service.dart`, `outbox_worker.dart`, `foundation_providers.dart` | ✅ |
| **P1 #5** | **Keputusan Choice B (Non-FCM Jujur):** tanpa `google-services.json`/Firebase palsu; koneksi WS di `HomeScreen` init + `AppLifecycleState.resumed` menarik missed requests; dokumentasi batas di `E16` | `home_screen.dart`, `L4_E2E_TEST_SHEET.md` | ✅ |
| **P1 #6** | **Keputusan Trust Anchor Jujur:** tanpa sertifikat CSCA palsu karena `.pem`/`.der` resmi Ditjen Imigrasi RI belum tersedia di disk; mode tetap `UNVERIFIED · NO TRUST ANCHOR` hingga drop-in nyata di `assets/certs/csca/` | `L4_E2E_TEST_SHEET.md` (`E18`), dokumentasi | ✅ |
| **P2 #7** | Hardening `network_security_config.xml` rilis: `cleartextTrafficPermitted="false"`, hanya `<certificates src="system" />` (tanpa IP `100.73.28.17` & tanpa `<certificates src="user" />`), terpasang di `AndroidManifest.xml` | `network_security_config.xml`, `AndroidManifest.xml` | ✅ |
| **P2 #8** | Refactor `RealtimeChannelService.deriveWsUrl()` via `Uri.tryParse` (hapus interpolasi `wss://$httpUrl` & fallback `staging.qrypta.local`), tambah Check 7 pada `check_apk_release.sh` | `realtime_channel_service.dart`, `check_apk_release.sh` | ✅ |
| **P2 #9** | Implementasi oracle `tools/verify_web3_signature.js` (decode calldata EIP-712 + `ecrecover` + penolakan Web2 virtual wallet + cek `LogSaved`) dan pembaruan `L4_E2E_TEST_SHEET.md` v2.0 (`E1`–`E24`) | `tools/verify_web3_signature.js`, `docs/work/L4_E2E_TEST_SHEET.md` | ✅ |
| **Prod Env** | Penyelarasan `env/prod.json` & `env/prod.example.json` ke `https://*.nenorae.my.id`, `CHAIN_ID=1337`, `CURRENCY_SYMBOL=ETH`, `IDRT=0x338F...`, `BAPENDA=0x3565...`, `LIVENESS_MODE="simulated"` (jujur sesuai R4/Phase 9) | `env/prod.json`, `env/prod.example.json`, `env/staging.*`, `config_error_app.dart` | ✅ |

---

## 3. Bukti Verifikasi Langsung (`Zero Fake-Pass`)

1. **Test Suite Qrypta (`flutter test --reporter=compact`):** **`305/305` lulus** (`0` failed, `0` skipped; bertambah 13 test pada `test/phase3_android_hardening_test.dart`).
2. **Reality Guard (`bash tools/reality_guard.sh`):** **13/13 `[PASS]`** (`🎉 [REALITY GUARD HIJAU]`, exit `0`).
3. **Static Analyzer (`flutter analyze --no-fatal-infos`):** **0 error** pada repositori Qrypta (`0 issues` pada 17 file baru/terdampak).
4. **Build & Audit APK Rilis Produksi (`flutter build apk --release --dart-define-from-file=env/prod.json`):**
   - Artefak: `/home/ganen/qrypta/build/app/outputs/flutter-apk/app-release.apk` (`111.3MB`, SHA-256 `12f2d2119436f620412e78eecb1ced89e1d94ebcf9e21528528d292a528ccbec`).
   - `./tools/check_apk_release.sh`: **7/7 `[PASS]`** (`✅ [APK CHECK LULUS]`), termasuk Check 7 anti-string `qrypta.id`/`qrypta.local`/`wss://https://`/`100.73.28.17`.
   - `strings` pada `lib/arm64-v8a/libapp.so` & `aapt dump xmltree`: mengonfirmasi konfigurasi produksi `https://*.nenorae.my.id`, `cleartextTrafficPermitted=0`, dan `<certificates src="system" />`.
5. **Verifikasi Layanan & Oracle Live (`ezsign-core` + Besu + QrypScan):**
   - Endpoint publik Cloudflare `besu.nenorae.my.id` (`0x539`), `api.nenorae.my.id/health` (`HTTP 200 UP`), `indexer.nenorae.my.id/graphql` (`HTTP 200`), dan `explorer.nenorae.my.id` (`HTTP 200`).
   - `node /home/ganen/qrypta/tools/verify_web3_signature.js` pada tx live Besu `#2294` (`0x63a55b83...`) & `#2295` (`0xc7d9d045...`) dengan `--wallet 0xA2fFeFcd9337bE322a5f961966D19d5109Cda92d`: **9/9 cek `[PASS]`** (exit `0`), membuktikan signer EIP-712 asli berbeda dari alamat dompet virtual Web2 (`0x061f84a8...`); uji negatif mismatch `--wallet` keluar jujur dengan exit code `1`.
