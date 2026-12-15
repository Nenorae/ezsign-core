# Rencana Perubahan Sisi Android (`qrypta`) & Konfigurasi Terkait Sebelum Uji Fase 3

**Tanggal Audit:** 15 Desember 2026  
**Rujukan Utama:**
- [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md) (Fase 2 & Fase 3: `E1`–`E24`)
- [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md)
- [PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md)

---

## 1. Jawaban Singkat: `RATE_LIMIT_WINDOW` (Server vs Komputer Penguji)

`RATE_LIMIT_WINDOW` adalah **konfigurasi server proyek (`ezsign-core`)**, **bukan** pengaturan yang perlu Anda ubah di setiap komputer/HP penguji.

- **Di sisi server (`ganen-vm`):** [server.js](file:///home/ganen/ezsign-core/middleware/src/api/server.js#L66-L77) membaca `process.env.RATE_LIMIT_MAX` (`5000`) dan `process.env.RATE_LIMIT_WINDOW` (`1 minute`) dari [.env](file:///home/ganen/ezsign-core/.env#L7-L8).
- **Akar masalah saat ini:** [ezsign-ctl.sh](file:///home/ganen/ezsign-core/ezsign-ctl.sh#L56-L58) memuat `.env` dengan `export $(grep -v '^#' "$ENV_FILE" | xargs -d '\n' 2>/dev/null) || true`, yang memecah `RATE_LIMIT_WINDOW=1 minute` pada spasi menjadi `"1"` (`1 ms`). Akibatnya burst uji tidak memicu HTTP `429`.
- **Di sisi komputer penguji:** Skrip [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js#L487-L491) otomatis membaca header `x-ratelimit-limit` dari respons server (atau fallback `5300` / `EXTERNAL_RATE_LIMIT_BURST`), sehingga cukup memperbaiki pemuatan `.env` di [ezsign-ctl.sh](file:///home/ganen/ezsign-core/ezsign-ctl.sh#L56-L58) (atau memakai nilai tanpa spasi seperti `60000` di `.env`) **satu kali di server**, lalu restart middleware.

---

## 2. Daftar Perubahan Wajib di Sisi Android (`qrypta`) untuk Fase 3 (`E1`–`E24`)

Seluruh temuan di bawah diverifikasi langsung pada `/home/ganen/qrypta` sebelum membangun APK rilis untuk perangkat fisik Android NFC.

### P0 — Bug Runtime Kritis (Memblokir Kelulusan `E6`, `E9`, `E15`, `E19`, `E20`, `E24`)

| # | Komponen / Berkas | Kondisi Saat Ini (Masalah) | Perubahan yang Harus Dilakukan | Skenario Terdampak |
| :- | :--- | :--- | :--- | :--- |
| **1** | [foundation_providers.dart](file:///home/ganen/qrypta/lib/src/core/providers/foundation_providers.dart#L18-L21) & [tx_recovery_service.dart](file:///home/ganen/qrypta/lib/src/core/transaction/state_machine/tx_recovery_service.dart#L19-L100) | `txRecoveryServiceProvider` membuat `TxRecoveryService(repository: repo)` **tanpa `web3Client`**. Akibatnya [payTouristLevy](file:///home/ganen/qrypta/lib/src/features/transaction/logic/payment_controller.dart#L247) & [payQrisMerchant](file:///home/ganen/qrypta/lib/src/features/transaction/logic/payment_controller.dart#L417) selalu melempar `NetworkUnreachable('Web3Client tidak diinisialisasi untuk polling receipt.')` di perangkat asli, dan `recoverUnresolvedIntents()` melewati cek receipt. | Suntikkan `ref.watch(blockchainServiceProvider).client` ke parameter `web3Client:` pada `txRecoveryServiceProvider`. Tambahkan unit test L1 di `test/` yang memanggil `pollReceiptUntilMined` dan `recoverUnresolvedIntents` melalui provider. | **E6, E9, E19, E20, E23** |
| **2** | [main.dart](file:///home/ganen/qrypta/lib/main.dart#L98-L123) | `recoverUnresolvedIntents()` hanya didefinisikan di `TxRecoveryService` dan dipanggil di test L1 — **tidak pernah dipanggil** saat inisialisasi aplikasi (`_initialize()`). | Panggil `await ref.read(txRecoveryServiceProvider).recoverUnresolvedIntents()` di `_initialize()` (secara aman agar app tetap terbuka bila sedang offline), dan sinkronkan status `TxIntent` yang pulih ke state UI/riwayat. | **E20** |
| **3** | [payment_controller.dart](file:///home/ganen/qrypta/lib/src/features/transaction/logic/payment_controller.dart#L139-L336), [send_controller.dart](file:///home/ganen/qrypta/lib/src/features/transaction/logic/send_controller.dart#L60-L97), & [erc20_service.dart](file:///home/ganen/qrypta/lib/src/core/services/blockchain/erc20_service.dart#L178-L182) | Tombol UI ([levy_action_buttons.dart](file:///home/ganen/qrypta/lib/src/features/transaction/presentation/widgets/levy_action_buttons.dart#L30), [qris_payment_screen.dart](file:///home/ganen/qrypta/lib/src/features/transaction/presentation/screens/qris_payment_screen.dart#L398)) sudah disable saat `state.isLoading`, namun method `payTouristLevy`, `payQrisMerchant`, dan `SendController.send` belum punya guard in-flight di controller, dan `sendErc20Token` belum mengatur antrean nonce lokal secara eksplisit untuk tx beruntun cepat. | Tambahkan guard `if (state.isLoading || state.isTransferring)` pada `PaymentNotifier` serta `if (state.isSending)` pada `SendController`; pastikan transaksi beruntun memakai nonce `'pending'` / pengurutan tx per wallet agar bebas error `nonce too low`. | **E19** |
| **4** | [foundation_providers.dart](file:///home/ganen/qrypta/lib/src/core/providers/foundation_providers.dart#L29-L42), [outbox_worker.dart](file:///home/ganen/qrypta/lib/src/core/outbox/outbox_worker.dart#L33-L45), & [main.dart](file:///home/ganen/qrypta/lib/main.dart#L98-L115) | [OutboxWorker](file:///home/ganen/qrypta/lib/src/core/outbox/outbox_worker.dart#L75-L80) sudah menyertakan header `Idempotency-Key`, tetapi `startPeriodicSync()` **tidak pernah dipanggil** di startup. Saat ini `processPendingQueue()` hanya jalan manual dari tombol di [sync_center_modal.dart](file:///home/ganen/qrypta/lib/src/features/verification/presentation/widgets/sync_center_modal.dart#L154-L157). | Jalankan `ref.read(outboxWorkerProvider).startPeriodicSync()` saat `_initialize()` di `main.dart`, dan pemicu flush tambahan saat app kembali ke foreground / jaringan pulih (`AppLifecycleState.resumed`). | **E15, E24** |

---

### P1 — Kesenjangan Fitur Latar Belakang & Sertifikat Trust Anchor (`E16`, `E18`)

| # | Komponen / Berkas | Kondisi Saat Ini | Perubahan yang Harus Dilakukan | Skenario Terdampak |
| :- | :--- | :--- | :--- | :--- |
| **5** | [pubspec.yaml](file:///home/ganen/qrypta/pubspec.yaml), [AndroidManifest.xml](file:///home/ganen/qrypta/android/app/src/main/AndroidManifest.xml), & [push_notification_service.dart](file:///home/ganen/qrypta/lib/src/core/services/notifications/push_notification_service.dart#L46-L100) | Paket `firebase_core` & `firebase_messaging` belum ada di `pubspec.yaml`, izin `POST_NOTIFICATIONS` belum ada, dan `registerDeviceToken()` tidak pernah dipanggil di `lib/`. Di backend ([controller.js](file:///home/ganen/ezsign-core/middleware/src/api/controller.js#L594-L605)), `POST /verification/requests` baru mem-push lewat WebSocket (`wsHub.broadcastConsentRequest`), belum mengirim FCM keluar. | **Pilihan A (FCM penuh):** Tambah `firebase_core` + `firebase_messaging` + `google-services.json` + izin `POST_NOTIFICATIONS`, panggil `registerDeviceToken()` pasca-onboarding, hubungkan `onMessage`/`onMessageOpenedApp` ke `handleIncomingPushPayload()`, serta tambahkan pengirim FCM di `ezsign-core`.<br>**Pilihan B (Batas tanpa FCM):** Jika belum memakai Firebase project, perjelas di [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md) bahwa `E16` mengandalkan reconnect WS/polling atau local notification dari listener background. | **E16** |
| **6** | [assets/certs/csca/](file:///home/ganen/qrypta/assets/certs/csca) | Hanya berisi `.gitkeep` dan `README.md` (belum ada sertifikat CSCA RI `.pem`). | Opsional namun penting bila menguji validasi trust chain penuh: tambahkan sertifikat publik CSCA RI `.pem` agar status PA menjadi `VALIDATED · GENUINE` (tanpanya app tetap berjalan namun tampil `UNVERIFIED · NO TRUST ANCHOR`). | **E18** |

---

### P2 — Hardening Android, Konfigurasi WS/Build APK, & Sinkronisasi Tooling

| # | Komponen / Berkas | Kondisi Saat Ini | Perubahan yang Harus Dilakukan | Skenario Terdampak |
| :- | :--- | :--- | :--- | :--- |
| **7** | [network_security_config.xml](file:///home/ganen/qrypta/android/app/src/main/res/xml/network_security_config.xml) & [AndroidManifest.xml](file:///home/ganen/qrypta/android/app/src/main/AndroidManifest.xml#L7-L10) | `src/main/res/xml/network_security_config.xml` masih mengizinkan `<base-config cleartextTrafficPermitted="true">`, `<certificates src="user" />`, dan menyertakan IP Tailscale lama `100.73.28.17` (walau belum direferensikan di manifest). | Ubah konfigurasi `main` menjadi `cleartextTrafficPermitted="false"`, hapus `100.73.28.17` dan trust anchor `user` untuk release, pindahkan kelonggaran lokal ke `src/debug/res/xml/network_security_config.xml`, dan pasang `android:networkSecurityConfig="@xml/network_security_config"` pada `<application>` di `AndroidManifest.xml`. | Keamanan rilis (`E1`–`E24`) |
| **8** | [realtime_channel_service.dart](file:///home/ganen/qrypta/lib/src/core/services/realtime/realtime_channel_service.dart#L109-L117) & `app-release.apk` | APK rilis yang ada ([app-release.apk](file:///home/ganen/qrypta/build/app/outputs/flutter-apk/app-release.apk)) dibuild `2026-12-10 14:52` memakai domain mati `*.qrypta.id` (sebelum [external_test.json](file:///home/ganen/qrypta/env/external_test.json) diperbarui `2026-12-11` ke `*.nenorae.my.id`) dan biner AOT mengandung literal `wss://https://api.qrypta.id/api/v1/ws/handshake` dari branch fallback `'wss://$httpUrl/ws/handshake'`. | Rapikan `_deriveWsUrl` memakai `Uri.parse` agar tidak menyusun prefix `'wss://$httpUrl'` untuk string ber-scheme, lalu **rebuild APK** dengan `--dart-define-from-file=env/external_test.json`. Verifikasi hasil APK memakai [check_apk_release.sh](file:///home/ganen/qrypta/tools/check_apk_release.sh) dan `strings` (pastikan hanya ada `*.nenorae.my.id` dan 0 kemunculan `qrypta.id` / `wss://https://`). | **E1, E2, E12, E20** |
| **9** | [tools/verify_web3_signature.js](file:///home/ganen/qrypta/tools) *(belum ada)* & [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md#L11-L42) | 1. Skrip `verify_web3_signature.js` untuk `E22` belum dibuat di `qrypta/tools/` maupun `ezsign-core/` (baru ada [verify_tx.sh](file:///home/ganen/qrypta/tools/verify_tx.sh)).<br>2. [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md) belum memuat `E19`–`E24`, masih merujuk `env/staging.json`, dan `E2` masih menyebut `chainId 1338 (0x53a)` alih-alih `1337 (0x539)`. | 1. Buat `qrypta/tools/verify_web3_signature.js` (dekode calldata `recordVerification` + `ecrecover` terhadap alamat wallet HP turis, mengadopsi helper di [_common_ext.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/_common_ext.js)).<br>2. Update `L4_E2E_TEST_SHEET.md` ke `env/external_test.json`, `chainId 1337 (0x539)`, dan tambahkan baris **`E19`–`E24`**.<br>3. Rapikan & commit 19 file WIP + `web3_eip712_signer.dart` di branch `fix/real-behavior`. | **E2, E19–E24** |

> **Catatan Komponen Android yang Sudah Aman:**  
> - [MainActivity.kt](file:///home/ganen/qrypta/android/app/src/main/kotlin/com/example/qrypta/MainActivity.kt#L6) sudah mewarisi `FlutterFragmentActivity()` (syarat wajib plugin `local_auth`).  
> - [build.gradle.kts](file:///home/ganen/qrypta/android/app/build.gradle.kts#L57) sudah menyertakan `jp2-android:1.1.0` bersama `PassportImageChannelHandler` untuk dekode foto `DG2` JPEG 2000. (`signingConfigs.debug` untuk `buildTypes.release` masih memadai untuk distribusi APK pengujian internal; ganti ke keystore produksi sebelum rilis Play Store.)  
> - Payload `metadata` di [audit_dispatcher_service.dart](file:///home/ganen/qrypta/lib/src/core/services/blockchain/audit_dispatcher_service.dart#L211-L366) dan [verification_transaction_service.dart](file:///home/ganen/qrypta/lib/src/core/services/blockchain/verification_transaction_service.dart#L136-L150) sudah memakai `actorRef` / `actorWallet` tanpa nama mentah/NIK/nomor paspor.

---

## 3. Urutan Eksekusi Persiapan Menuju Uji Lapangan Fase 3

1. **Di repo `/home/ganen/qrypta` (kode & dokumen):**
   - Terapkan perubahan **P0 #1–#4**, keputusan **P1 #5/#6**, hardening **P2 #7–#8**, dan tambahkan `verify_web3_signature.js` + pembaruan [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md).
   - Jalankan `flutter analyze` (0 error) dan `flutter test` (`292+` lulus), lalu commit perubahan bersih di Git.
2. **Di sisi server `/home/ganen/ezsign-core` & `/home/ganen/qrypscan`:**
   - Perbaiki parsing `RATE_LIMIT_WINDOW` di [ezsign-ctl.sh](file:///home/ganen/ezsign-core/ezsign-ctl.sh#L57) (plus perbaikan Fase 1: sanitasi PII `metadata` & `gapResolver.js`).
   - Jalankan `./ezsign-ctl.sh start` (tunggu `:8545` & `:8546` listening), lalu jalankan `/home/ganen/qrypscan/start_services.sh`. Pastikan `https://besu.nenorae.my.id` membalas `HTTP 200`.
3. **Build & Verifikasi APK Baru:**
   ```bash
   cd /home/ganen/qrypta
   flutter build apk --release --dart-define-from-file=env/external_test.json
   ./tools/check_apk_release.sh build/app/outputs/flutter-apk/app-release.apk
   strings build/app/outputs/flutter-apk/app-release.apk | grep -E "ws/handshake|nenorae\.my\.id|qrypta\.id" | sort -u
   ```
4. **Provisioning Perangkat Fisik & Uji:**
   - Pasang APK hasil build ke **≥ 2 HP Android NFC fisik** yang terhubung ke jaringan **4G / WiFi luar (tanpa Tailscale)** dan siapkan **≥ 2 buku e-Paspor RI fisik**.
   - Setelah onboarding wallet baru di HP, isi saldo IDRT untuk wallet uji (`E6`, `E9`, `E19`) memakai [seed_staging.sh](file:///home/ganen/qrypta/tools/seed_staging.sh) (`--wallet <ALAMAT_WALLET_HP>`), dan sisakan satu kondisi saldo tidak cukup untuk `E23`.
   - Jalankan simulator merchant dari komputer terpisah (`EZSIGN_API_URL=https://api.nenorae.my.id/api/v1 dart run tools/merchant_sim/merchant_sim.dart`), lalu eksekusi & catat seluruh skenario `E1`–`E24` beserta output `verify_tx.sh` dan `verify_web3_signature.js`.
