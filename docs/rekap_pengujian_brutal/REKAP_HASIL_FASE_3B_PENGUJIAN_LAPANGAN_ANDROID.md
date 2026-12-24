# Rekap Hasil Pengujian Lapangan Android (`Fase 3B`) & Penutup Fase 2 Eksternal — Qrypta × EzSign

**Tanggal Eksekusi:** 17 Desember 2026 (`18:54` – `22:36 WIB`)  
**Host Penguji (USB & Eksternal):** Laptop `sinen` (non-Tailscale, WiFi `192.168.1.11`, IP publik `158.140.171.28`, Cloudflare `colo=CGK`)  
**Host Server & Simulator:** `ganen-vm` (dikelola terpisah)  
**Dokumen Induk & Log Konsolidasi:**
- Rencana Pengujian: [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](../../todo/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md)
- Persiapan Android Fase 3A: [REKAP_KERJA_PERSIAPAN_ANDROID_QRYPTA_FASE_3.md](./REKAP_KERJA_PERSIAPAN_ANDROID_QRYPTA_FASE_3.md)
- Log Konsolidasi Lengkap (Preflight + 21 `analisa_ringkas.txt` + Ekstrak Log Time-Bounded + Audit `E22`): [`LOG_KONSOLIDASI_PENGUJIAN_ANDROID_20261217.log`](../../scripts/android_qa/bukti_uji/LOG_KONSOLIDASI_PENGUJIAN_ANDROID_20261217.log)
- Output Audit Calldata Web3 (`E22`): [`E22_onchain_calldata_audit.txt`](../../scripts/android_qa/bukti_uji/E22_onchain_calldata_audit.txt)
- Direktori Bukti Lapangan: [`scripts/android_qa/bukti_uji/`](../../scripts/android_qa/bukti_uji/) (`5.4 GB`, 21 folder sesi + `00_preflight_sinen/`)

---

## 1. Spesifikasi Artefak, Perangkat, Kendala Lingkungan, & Preflight

### 1.1 Artefak APK yang Diuji
- **Berkas:** [`app-release.apk`](../../app-release.apk)
- **Ukuran:** `111.366.328 bytes` (`106.21 MiB`)
- **SHA-256:** `cf17428c8258061eed5dc0fb521e9490fdcddc03beba5d35bc8782b174be3b0c` ([`apk_sha256.txt`](../../scripts/android_qa/bukti_uji/00_preflight_sinen/apk_sha256.txt))
- **Manifest & Build:** `package="com.example.qrypta"`, `versionCode=1`, `versionName="1.0.0"`, `minSdk=24`, `targetSdk=36`, ABI `['arm64-v8a', 'armeabi-v7a', 'x86_64']`, signed v2 (`CN=Android Debug`).
- **Network Security Config (`res/8G.xml`):** `cleartextTrafficPermitted="false"`, hanya `<certificates src="system" />` (nol cert `user`, nol IP internal `100.73.28.17`).
- **Konfigurasi Embedded (`lib/arm64-v8a/libapp.so`):** `https://api.nenorae.my.id/api/v1`, `https://besu.nenorae.my.id`, `https://indexer.nenorae.my.id/graphql`, telemetry `[QA_EVENT] ` aktif.

### 1.2 Perangkat Fisik & Workaround Instalasi HyperOS
- **Perangkat Uji Utama:** `Redmi 24094RAD4G` (Xiaomi Redmi Note 14 5G, `device=citrine`, serial ADB `KJIVAA9DJFQG4TMF`), Android `16` (`SDK 36`), ABI `arm64-v8a`, HyperOS `V816` ([`device_preflight.txt`](../../scripts/android_qa/bukti_uji/00_preflight_sinen/device_preflight.txt)).
- **Status NFC:** `has_nfc_feature=true`, `mState=on`, `mIsReaderOptionEnabled=true`, `mIsSecureNfcEnabled=false`.
- **Jaringan HP:** Tailscale (`com.tailscale.ipn`) dinonaktifkan sebelum sesi Android QA dimulai. Pengujian memakai WiFi eksternal (`RumahQu`) dan seluler 4G (`MOBILE[LTE]` / `ccmni2`).
- **Hambatan Instalasi ADB (Dicatat):** `install_apk_usb.sh` sempat dibatalkan otomatis dalam `48 ms` oleh dialog keamanan MIUI/HyperOS `com.miui.securitycenter/com.miui.permcenter.install.AdbInstallActivity` (`INSTALL_FAILED_USER_RESTRICTED: Install canceled by user`, [`install_apk.log`](../../scripts/android_qa/bukti_uji/00_preflight_sinen/install_apk.log)). APK di-push via `adb push` ke `/sdcard/Download/qrypta-app-release.apk` (SHA-256 diverifikasi identik) lalu diinstal manual dari HP (`firstInstallTime=2026-12-17 20:15:49`, `installerPackageName=com.google.android.packageinstaller`).

### 1.3 Kendala Hardware & Ruang Lingkup yang Disepakati
- Hanya tersedia **1 HP Android NFC fisik** (`Redmi 24094RAD4G`; HP cadangan low-end milik penguji tidak memiliki NFC, hanya dipakai membantu baca QR layar untuk simulator) dan **1 buku e-Paspor RI fisik**.
- Konsekuensi jujur: verifikasi pada **HP low-end ber-NFC ke-2** dan skenario **`E18c` (salah buku paspor ke-2)** tidak dapat dijalankan saat ini.

### 1.4 Pembuatan Kartu Uji QRIS EMVCo
- Dibangkitkan oleh `generate_qris_test_suite.py` di [`scripts/android_qa/qris_cards/`](../../scripts/android_qa/qris_cards/) ([`qris_gen.log`](../../scripts/android_qa/bukti_uji/00_preflight_sinen/qris_gen.log)): `E9_registered_static.svg`, `E9_registered_dynamic.svg`, `E10_unregistered.svg`, `E11_corrupt_crc.svg`, `qris_test_cards.html`, dan `qris_fixtures.json`.

---

## 2. Hasil Penutup Fase 2 Eksternal (`run_all_phase2.sh`)

Eksekusi awal sempat gagal/stale pada pengecekan indexer (`syncLag: 573`, stuck di blok `2371`), lalu dihentikan dan dijalankan ulang setelah perbaikan indexer di `ganen-vm` serta aktivasi HSTS di Cloudflare Dashboard:

- **Log Final:** [`external_laptop_phase2_final.log`](../../scripts/android_qa/bukti_uji/00_preflight_sinen/external_laptop_phase2_final.log) (`RUN_ALL_PHASE2_EXIT=0`, direktori hasil [`test-e2e-brutal-external/results_final_hsts/`](../../test-e2e-brutal-external/results_final_hsts/)).
- **Target Publik:** `https://api.nenorae.my.id`, `wss://api.nenorae.my.id/api/v1/ws/handshake`, `https://indexer.nenorae.my.id/graphql`, `https://explorer.nenorae.my.id`, `https://besu.nenorae.my.id`.

| Suite | Skor | Rincian Kunci Teramati |
| :--- | :---: | :--- |
| `01_ext_security_and_port_probe.sh` | **27/27 PASS** | WebPKI TLS v1.3 Let's Encrypt valid (`Mar 11 07:33:36 2027 GMT`), `strict-transport-security: max-age=15552000; includeSubDomains` aktif di 4 subdomain, WSS `pong` `306.03 ms`, CORS `204` (`Idempotency-Key` diizinkan), port internal/backend IPv4 (`5432,5672,15672,6379,8200,3000,4000,3001,8545`) semua `TIMEOUT`; **IPv6 ditandai `SKIP/UNVERIFIED`** (*Client lacks IPv6 route*). |
| `02_ext_web2_web3_torture.js` | **18/18 PASS** | `[2A]` Web2 `225.73ms` `CONFIRMED` (`0x24898a9a...`); `[2B]` Web3 EIP-712 `5/5` + `ecrecover` cocok; `[2C]` serangan Web3 (`0x`, spoof, high-s, tamper, replay, `65B garbage`, `v=0/1/99`, `r=0`, expired `401`, `5x` race `1x202/4x401`) ditolak `400/401`; `[2D]` `400/413`; `[2E]` Idempotency `10/10` (`0xca4887db...`) + konflik `409`; `[2G]` `/web3/verify-eip191` `200 EIP191_VERIFIED`; **`[2F]` burst rate-limit `sent=5194, 200=4945, 429=249, 5xx=0`**. |
| `03_ext_qrypta_handshake_flow.js` | **13/13 PASS** | BTID `BTID-2026-6984-7620` idempoten, e-VOA (`Tourist Visit Visa (B1)`), NMID `MCH-3311`, WS `consent_request` `83.76ms`, replay `409 QR_NONCE_REPLAYED`, Consent EIP-712 `98.54ms` (`0x4d28c3a0...`), Revoke `BTID_REVOKE` (`0xbdf985fc...`), Reject `200` + `consent_rejected` `153.49ms` (`dbStatus=REJECTED`). |
| `04_ext_qrypscan_explorer_audit.js` | **11/11 PASS** | Semua halaman (`/, /audits, /monitor, /blocks, /transactions, /contracts`) + 14 bundle JS `200`, `0` kemunculan `100.73.28.17` / `localhost`, 10× query paralel GraphQL `0` error (`totalAudits=6722, txs=3459`), `besu=3038/rpc=3038, peers=5, syncLag=0, status=SYNCED, dlq=0`. |
| **Total Fase 2 Eksternal** | **69/69 PASS** | Exit code `0`. |

---

## 3. Matriks Lengkap Hasil Skenario Android (`Fase 3B`)

> **Peringatan Akurasi Tooling (`rekap_semua_sesi.json` vs `analisa_ringkas.txt`):**  
> Karena bug `rekap_uji.sh` yang tidak membunuh child `adb logcat -v threadtime` saat sesi selesai, 21 proses `adb logcat` menumpuk dan mencemari ujung `full_logcat.txt` folder-folder lama. Oleh karena itu, angka dalam tabel di bawah diambil dari `analisa_ringkas.txt` yang dibuat langsung saat masing-masing sesi berakhir serta ekstrak time-bounded sesuai `session_window.txt`.

| Kode | Sesi Bukti & Waktu (WIB) | Status | Ringkasan Terukur, On-Chain, & Bukti Penting |
| :--- | :--- | :---: | :--- |
| **`E1`** | [`20261217_202313_E1_cold_start_offline`](../../scripts/android_qa/bukti_uji/20261217_202313_E1_cold_start_offline/) (`20:23:13`–`20:25:37`) | ❌ **FAIL (Bug P0)** | Aplikasi tidak bisa dibuka sama sekali (kembali/crash ke launcher; catatan: berkas `screen_error.png` di folder lokal ternyata berisi wallpaper home screen pribadi sehingga di-exclude dari Git). Logcat: `StorageCipher18Impl: unwrap key failed`, `KeyStoreException: internal Keystore code -1000`, `PlatformException(..., javax.crypto.BadPaddingException: ... BAD_DECRYPT)` di `AuthenticationLocalDataSourceImpl.getPrivateKey:31` → `authStateProvider:124`. `analisa_uji.py` mencatat false negative `Error/Crash/NFC: 0`. Video: `p01.mp4` (`66.4 MB`). |
| **`E1b`** | [`20261217_202907_E1b_after_clear_data`](../../scripts/android_qa/bukti_uji/20261217_202907_E1b_after_clear_data/) (`20:29:07`–`20:30:42`) | ✅ **PASS** *(Workaround)* | Pasca-Hapus Data Qrypta di Setelan HP: boot offline bersih (`app_boot` → `config_validate` → `hive_init` → `startup_sync 0ms` → `health_rpc unreachable 50ms` → `health_ezsign unreachable 51ms`), tampil halaman Setup Tourist ID / Import Wallet ([`screen_onboarding.png`](../../scripts/android_qa/bukti_uji/20261217_202907_E1b_after_clear_data/screen_onboarding.png)). Zero-PII `PASS`, Video: `p01.mp4` (`15.0 MB`). |
| **`E2`** | [`20261217_203114_E2_online_health`](../../scripts/android_qa/bukti_uji/20261217_203114_E2_online_health/) (`20:31:14`–`20:33:35`) | ✅ **PASS** | Online tanpa Tailscale: `health_rpc healthy` (`312/290 ms`, `chainId: 1337`, blok `3041/3042`), `health_ezsign healthy` (`1040/263 ms`), `network_recovered triggered`. Zero-PII `PASS`, Video: `p01.mp4` (`22.9 MB`). |
| **`E3` + `E3b`** | [`20261217_203347_E3b_ocr_noise_glare`](../../scripts/android_qa/bukti_uji/20261217_203347_E3b_ocr_noise_glare/) (`20:33:47`–`20:36:47`) | ✅ **PASS** | Saat miring/glare kamera menolak **6×** `mrz_frame_rejected (format_or_checksum_rejected)` sebelum mencapai BAC/PACE; saat pas langsung lolos `mrz_consensus ok (30428 ms, valid: True)` dengan data benar. Delta PSS `-7597 KB` (`NativeHeap +90406 KB`), Jank `0.00%`, Zero-PII `PASS`, Video: `p01.mp4` (`138.1 MB`). |
| **`E18d`** | [`20261217_203726_E18d_nfc_tag_lost`](../../scripts/android_qa/bukti_uji/20261217_203726_E18d_nfc_tag_lost/) (`20:37:26`–`20:39:52`) | ✅ **PASS** | Paspor diangkat saat baca: `PACE-ECDH-GM-AES-CBC-CMAC-128`, `BAC 89ms`, `EF.COM 102ms`, `DG1 121ms (93B)`, `nfc_mrz_consistency ok`, lalu melempar `NfcTagLost` bersih di `nfc_session` & `nfc_flow` (`Error/Crash/NFC: 2`) tanpa crash. Delta PSS `-52963 KB`, Video: `p01.mp4` (`51.4 MB`). |
| **`E18` + `E17`** | [`20261217_204003_E18_nfc_dg2`](../../scripts/android_qa/bukti_uji/20261217_204003_E18_nfc_dg2/) (`20:40:03`–`20:43:18`) | ✅ **PASS** | `BAC 78ms`, `EF.COM 96ms`, `DG1 117ms (93B)`, `DG2 read 3715ms (12811B)`, `DG2 decode 12ms` (`PassportFaceImageFormat.jpeg`, `300x400`, `12733B`), `EF.SOD 719ms (2247B)`, `nfc_passive_auth: unverifiedNoTrustAnchor (dg1Match=True, dg2Match=True, 5ms)`, `nfc_flow ok 4837ms`, `liveness_sim done (SIMULATED)` + lencana demo tampil di UI. Zero-PII `PASS`, Video: `p01` (`92.7 MB`), `p02` (`11.2 MB`). |
| **`E4`** | [`20261217_204359_E4_btid_offline`](../../scripts/android_qa/bukti_uji/20261217_204359_E4_btid_offline/) (`20:43:59`–`20:47:03`) | ✅ **PASS** | Mode pesawat ON: `health_rpc`/`health_ezsign` `unreachable`, `btid_immigration_lookup fallback_self_declared (18ms)`, `btid_issue error (_ClientSocketException)`. Tidak ada BTID palsu terbit. Delta PSS `-3311 KB`, Zero-PII `PASS`, Video: `p01.mp4` (`100.2 MB`). |
| **`E5`** | [`20261217_204733_E5_btid_issue_and_vault`](../../scripts/android_qa/bukti_uji/20261217_204733_E5_btid_issue_and_vault/) (`20:47:33`–`20:51:47`) | 🟡 **PARTIAL** *(Temuan Security/UX)* | `btid_immigration_lookup ok (278ms)`, `btid_issue ok (167ms)`: **`BTID-2026-7398-1040`**, wallet `0x007442546880c8960210510dbDf934ab905260A7`, `photo_vault_save 12733B`. On-chain `EzSignLogging` blok `3060` (`0xed0192619981d64a881f1d91f77d90c45a4fc7ad12b6233e1e0f8da84be27e65`, `ecrecover === walletHP`). Vault bertahan pasca-kill app. **Temuan:** default PIN `'123456'` diset diam-diam tanpa wizard pembuatan PIN/biometrik saat boot; event hantu `TX-448102` muncul tiap `ws_connect`. Delta PSS `+184933 KB` (`>50MB`), Video: `41.5 + 8.0 MB`. |
| **`E23`** | [`20261217_205657_E23_insufficient_balance`](../../scripts/android_qa/bukti_uji/20261217_205657_E23_insufficient_balance/) (`20:56:57`–`20:58:42`) | ✅ **PASS** | Saldo awal di-seed **`50.000 IDRT`**. Bayar Levy Rp 150.000 ditolak bersih `InsufficientBalance (2565ms)`. Verifikasi RPC Besu: `walletIdrt = 50000.0`, `noncePending = 0`. Zero-PII `PASS`, Video: `12.5 MB`. *(Selanjutnya di-seed Rp 5.000.000 → total `5.050.000 IDRT`.)* |
| **`E6`** | [`20261217_210422_E6_E8_levy_payment`](../../scripts/android_qa/bukti_uji/20261217_210422_E6_E8_levy_payment/) (`21:04:22`–`21:07:05`) | ❌ **FAIL (Bug P0)** | Gagal 3× [`screen_e6_error.png`](../../scripts/android_qa/bukti_uji/20261217_210422_E6_E8_levy_payment/screen_e6_error.png): `ValidationFailure: Address has invalid case-characters and isthus not EIP-55 conformant ... 0x3565E871c841A8cE127B0e05Eb512a865F93845B` (`4539 / 2855 / 3180 ms`). Memblokir juga audit `BTID_LEVY_PAYMENT` pada `E22`. `analisa_uji.py` mencatat `Error/Crash/NFC: 0` (false negative). Video: `22.5 MB`. |
| **`E9`** | [`20261217_210729_E9_qris_registered`](../../scripts/android_qa/bukti_uji/20261217_210729_E9_qris_registered/) (`21:07:29`–`21:11:43`) | ✅ **PASS** *(Catatan UX)* | QRIS Statis `MCH-3311` **Rp 50.000** (`PAY-146825`): ERC-20 `0x1443158a...0530e3` (`nonce 0`, blok `3081`, `6842 ms`), audit `EzSignLogging` `0x12894255...49f630` (blok `3082`). Saldo HP `5.000.000`, `MCH-3311` `50.000`. **Catatan UX:** belum ada input nominal custom pada QRIS statis; pembayaran memakai biometrik tanpa PIN. Delta PSS `+210875 KB`, Video: `17.7 + 7.7 MB`. |
| **`E9b` + `E10`** | [`20261217_211157_E10_E11_qris_negative`](../../scripts/android_qa/bukti_uji/20261217_211157_E10_E11_qris_negative/) (`21:11:57`–`21:16:55`) | **`E9b` PASS / `E10` FAIL UI (P1)** | `E9b` QRIS Dinamis Rp 25.000 (`PAY-498388`): ERC-20 `0xfcf6eee8...5ec9e3` (`nonce 1`, blok `3086`, `13004 ms`), audit blok `3087` (`0xb86562ab...`), saldo `4.975.000`. Saat scan `E10` (merchant tak terdaftar), pesan error tampil & 0 tx terkirim, **tetapi setelah ditutup memicu Black Screen permanen** di tab QR ([`screen_black_qr.png`](../../scripts/android_qa/bukti_uji/20261217_211157_E10_E11_qris_negative/screen_black_qr.png), `CameraId-0 onClosed`, `CoreBackPreview mPriority=-1`). Video: `87.5 + 1.1 MB`. |
| **`E11`** | [`20261217_211739_E11_qris_corrupt_crc`](../../scripts/android_qa/bukti_uji/20261217_211739_E11_qris_corrupt_crc/) (`21:17:39`–`21:20:36`) | ❌ **FAIL UI (Bug P1)** | Setelah force-stop & reopen: error checksum CRC muncul sebelum request ke server (0 tx, saldo tetap `4.975.000`, `noncePending 2`), **tetapi kembali memicu Black Screen** di tab pembayaran QR (`CoreBackPreview mPriority=-1`). Video: `39.3 MB`. |
| **`E19` + `E8`** | [`20261217_212048_E19_double_tap_nonce`](../../scripts/android_qa/bukti_uji/20261217_212048_E19_double_tap_nonce/) (`21:20:48`–`21:25:45`) | ✅ **PASS** | Tap cepat 2× pada tombol Bayar ditahan status loading (hanya 1× submit). 2 transaksi cepat Rp 25.000 berturut-turut berhasil: `nonce 2` (`0x9e5dd980...710f88a`, blok `3097`, `PAY-481194`, `14358ms`, audit blok `3098`) dan `nonce 3` (`0xd38cc359...be1a2fcd`, blok `3099`, `PAY-226857`, `12051ms`, audit blok `3100`). Saldo HP `4.925.000`, `MCH-3311` `125.000`. **`E8`:** Riwayat, detail JSON, blockhash, dan nominal tampil lengkap. Video: `50.8 + 2.7 MB`. |
| **`E20`** | [`20261217_212713_E20_network_recovery`](../../scripts/android_qa/bukti_uji/20261217_212713_E20_network_recovery/) (`21:27:13`–`21:32:05`) | 🟡 **PARTIAL** *(Celah eksekusi)* | Awal `1×` dibatalkan user (`ValidationFailure`, `2089ms`). Percobaan ke-2: `nonce 4`, broadcast `0xde063f29...10a976` (`21:29:19`), pindah WiFi→4G memicu WS `errno=101`, `ws_reconnect` pulih 2× attempt (`364ms`), `tx_poll_receipt ok` di **blok `3106`** (`4339ms`, `PAY-767939`, `8911ms`). Saldo HP **`4.900.000`**, `MCH-3311` `150.000`, `nonce 5`. **Celah:** force-kill dilakukan pukul `~21:29:50` *setelah* `qris_pay ok` (`21:29:24`), sehingga saat reopen `21:29:58` log mencatat `startup_sync recoveredCount: 0` (jalur recovery crash *mid-pending* belum terpicu). Delta PSS `-28666 KB`, Jank `4.07%`, Video: `68.4 + 3.0 MB`. |
| **`E12`** | [`20261217_213402_E12_E13_ws_consent`](../../scripts/android_qa/bukti_uji/20261217_213402_E12_E13_ws_consent/) (`21:34:02`–`21:46:27`) | ❌ **FAIL (Bug P0)** | QR Dinamis HP dibaca `merchant_sim.dart` (`sessionId: 04d01aff-6d33-4075-9743-ee8d2c48bf51`, `nonce: 0xe3d759988a7c982b040df60414c5cdae`, `wallet: 007442546880c8960210510dbDf934ab905260A7` tanpa `0x`, TTL `13s`), namun **tidak membawa `sig`** → server menolak **`HTTP 400 QR_SIGNATURE_REQUIRED`** (`correlation_id: 4dc21a18-b721-411d-a809-bdd69f63838a`). Di logcat HP `ws_sync_missed` berulang menghasilkan `newCount: 0`. Video: `8.6 + 17.5 + 7.8 + 6.0 + 0.8 MB`. |
| **`E13`, `E14`, `E16`, `E21`, `E24`** | *(Terdampak `E12`)* | ⛔ **BLOCKED / FAIL via `E12`** | Lihat Detail Bagian 4.8. Semua skenario Consent/QR Dinamis sisi perangkat terblokir oleh absennya `sig` & `0x` pada `E12`. *(Backend replay `409` / tamper `401` / WS push tetap lulus via suite Node eksternal `03`.)* |
| **`E7`** | [`20261217_214809_E7_rpc_down`](../../scripts/android_qa/bukti_uji/20261217_214809_E7_rpc_down/) (`21:48:09`–`21:59:23`) | ❌ **FAIL Error/UX** *(Saldo Aman)* | Besu port `8545` dimatikan (`health_rpc: RPC HTTP Error: status 502`). UI **langsung mereset tampilan saldo akun menjadi `0`**. Saat bayar QRIS `E9` Rp 25.000 (`3×`), aplikasi gagal dengan **`ValidationFailure: Format data atau JSON tidak valid: Unexpected character.`** (`8369 / 4147 / 4310 ms`), bukan `NetworkUnreachable`. Anomali `tx_recovery unresolvedCount: 1, recoveredCount: 1, confirmedCount: 0` (`21:56:43`). Delta PSS `+147938 KB` (`GL mtrack 44 -> 174 MB`). Saat `8545` nyala, saldo kembali `4.900.000`, `nonce 5` aman (`0` tx keluar). Video: `13.9 + 11.6 + 27.4 + 7.1 MB`. |
| **`E15` + `E15b`** | [`20261217_215947_E15_middleware_down_revoke`](../../scripts/android_qa/bukti_uji/20261217_215947_E15_middleware_down_revoke/) (`21:59:47`–`22:07:39`) & [`20261217_220835_E15b_outbox_retry_check`](../../scripts/android_qa/bukti_uji/20261217_220835_E15b_outbox_retry_check/) (`22:08:35`–`22:13:23`) | ❌ **FAIL (Bug P1 Split-Brain)** | Fastify dimatikan (`502`). Hanya tersedia 1 tombol `Revoke` (`Bali Tourism Authority & Immigration`). Saat diklik (`22:02:09.351`), UI memberi pesan seolah *"revoked on blockchain"* (`nonce` tetap `5`), aslinya masuk `revoke_submit outbox_queued`. `OutboxWorker` membakar **`attempt 1..5`** dalam **`2m 20s`** (`22:02:15`–`22:04:29`) saat `health_ezsign` masih `degraded (502)` lalu pindah status mati `needs_attention`. Setelah Fastify pulih (`22:05:01`), ditunggu 15s (`E15`), lalu ditutup total & dibuka ulang (`startup_sync` di `E15b`), tercatat **`0` `outbox_dispatch`**: Outbox Sync Center kosong & Beranda menunjukkan `Approved=0`/`Active=0`, namun Privacy & Sharing Audit tetap `Menunggu Sinkron` dan blockchain `>3107` tidak memiliki transaksi `BTID_REVOKE`. Video: `E15` `23.7+38.7+21.6 MB`, `E15b` `61.8+3.1 MB`. |
| **`E22`** | [`E22_onchain_calldata_audit.txt`](../../scripts/android_qa/bukti_uji/E22_onchain_calldata_audit.txt) | ✅ **PASS** *(Cakupan Teruji)* | Verifikasi langsung RPC Besu (blok s/d `3152`): **`5/5` ERC-20 `IDRT`** (`nonce 0..4`) dan **`6/6` `EzSignLogging.recordVerification`** (`BTID_ISSUED` + `5× BTID_QRIS_PAYMENT`) valid & memulihkan **`0x007442546880c8960210510dbDf934ab905260A7`**. (`BTID_LEVY_PAYMENT` terblokir `E6`; `BTID_CONSENT` terblokir `E12`.) |
| **`E18b`** | [`20261217_221534_E18b_wrong_mrz`](../../scripts/android_qa/bukti_uji/20261217_221534_E18b_wrong_mrz/) (`22:15:34`–`22:31:15`) | ✅ **PASS** *(Catatan UX Input Manual)* | Sebelum Clear Data, percobaan melihat **Recovery Phrase (`Profile → Security`) gagal muncul meski PIN dimasukkan 4×**. Pada onboarding baru via `ManualPassportInputSheet` (format `YYMMDD`), 1 digit Nomor Paspor disalahkan: `PACE-ECDH-GM-AES-CBC-CMAC-128` menolak bersih dengan `NfcBacFailed` (`Error/Crash/NFC: 2`, pesan UI *"data MRZ tidak cocok, autentikasi PACE ditolak chip paspor"*). Zero-PII `PASS`, Video: `6` segmen (`515.3 MB` total video). |
| **`E18e`** | [`20261217_223149_E18e_nfc_dg2_leak`](../../scripts/android_qa/bukti_uji/20261217_223149_E18e_nfc_dg2_leak/) (`22:31:49`–`22:36:22`) | ⏸️ **PARSIAL / DITUNDA ESOK** | Selesai `1/5` siklus penuh (`mrz_consensus 14780ms`, `nfc_read_passport 5099ms`, `DG2 12811B` JPEG `300x400`, `liveness_sim done`) sebelum dihentikan karena HP overheat & throttling (`SLM-SRV-SLAService 45.6–46.1 °C`, `BrightnessThermalClamper status=1`). Pada 1 siklus tersebut sudah terlihat lonjakan `Delta TOTAL PSS: +125956 KB` (`GL mtrack 23631 -> 180156 KB`). Video: `251.3 + 80.9 MB`. |
| **`E18c`** | *(Belum diuji)* | ⚠️ **HW UNAVAILABLE** | Membutuhkan buku e-Paspor fisik ke-2 (sesuai batasan hardware sesi ini). |

---

## 4. Data Krusial Non-Log (Temuan Visual, UX, Kriptografi, & Perilaku Tersembunyi)

Bagian ini mendokumentasikan fakta penting yang **tidak terbaca di `analisa_ringkas.txt` maupun raw `[QA_EVENT]`**:

### 4.1 `[P0]` Crash Cold-Start `E1` Pasca-Reinstall (`BAD_DECRYPT`) & False Negative Analyzer
- **Gejala Visual:** Aplikasi sama sekali tidak bisa masuk ke halaman mana pun dan gagal saat inisialisasi auth storage (perlu dicatat: `screen_error.png` yang tersimpan lokal pada pukul `20:25` menampilkan home screen/launcher pribadi, bukan layar stack error, sehingga dikecualikan dari repo Git).
- **Akar Masalah:** `dumpsys backup` mengonfirmasi `com.example.qrypta` terdaftar pada `Google BackupTransport` (manifest tidak mengeset `android:allowBackup="false"` / `dataExtractionRules`), sehingga reinstall APK membawa pulang ciphertext shared preferences/storage terenkripsi sementara kunci Android Keystore (`uid 10417`) sudah berubah/hilang. Akibatnya `StorageCipher18Impl` melempar `KeyStoreException -1000` dan `BadPaddingException: BAD_DECRYPT` saat `AuthenticationLocalDataSourceImpl.getPrivateKey:31` dipanggil oleh `authStateProvider:124` (tanpa `AndroidOptions(resetOnError: true)` maupun `try-catch` recovery).
- **Blind Spot QA Tooling:** `analisa_uji.py` melaporkan `Error/Crash/NFC: 0` karena `ERROR_PATTERN` hanya mencari `FATAL EXCEPTION`/`AndroidRuntime`/`Nfc*`, bukan `PlatformException`, `BadPaddingException`, atau `StorageCipher18Impl`.

### 4.2 `[P1 Security / UX]` PIN Default Tersembunyi `'123456'`, Auth Inkonsisten, & Bug Recovery Phrase (`E5` + Pra-`E18b`)
- **PIN Default Tanpa Persetujuan User (`E5`):** Saat `btid_issue` berhasil, aplikasi diam-diam menyimpan PIN kunci aplikasi default `'123456'` (*"Default AppLock PIN set to 123456"*) tanpa memberi alur pembuatan PIN pribadi atau aktivasi biometrik kepada pengguna.
- **Lock Screen vs Payment Auth Inkonsisten:** Ketika aplikasi ditutup dari Recent Apps lalu dibuka kembali, aplikasi langsung mengunci layar dan meminta PIN (tanpa opsi buka kunci biometrik/sidik jari). Sebaliknya, saat membayar QRIS (`E9`, `E19`, `E20`), aplikasi meminta otorisasi biometrik sidik jari tanpa meminta PIN.
- **Bug Recovery Phrase (`Profile → Security`):** Sebelum menghapus data untuk `E18b`, penguji mencoba melihat Recovery Phrase untuk backup dompet uji `0x0074...60A7` sebanyak **4 kali memasukkan kode/PIN**, namun frasa pemulihan tetap tidak pernah muncul di UI.

### 4.3 `[P1 WS Bug]` Permintaan Consent Palsu `TX-448102` (`MCH-1042`) di Setiap Koneksi WebSocket
- Setiap kali `ws_connect` sukses (`E5`, `E9`, `E11`, `E19`, `E20`, `E12`, `E15`, `E15b`), aplikasi langsung memancarkan `[QA_EVENT] ws_consent_received` untuk `requestId: "TX-448102"`, `merchantId: "MCH-1042"`.
- Pengecekan langsung ke server (`GET https://api.nenorae.my.id/api/v1/verification/requests/TX-448102`) mengembalikan **`HTTP 404 NOT_FOUND`**.
- **Akar Masalah:** Server WebSocket ([`ws_handshake.js#L71-L76`](../../middleware/src/api/ws_handshake.js#L71-L76)) mengirim frame kontrol `{"action": "subscribed", ...}` setelah client connect, sementara parser Qrypta (`consent_request_model.dart:73`) mem-parse semua payload masuk tanpa menyaring `action == "consent_request"` dan memakai fallback hardcoded `'TX-448102'` / `'MCH-1042'` saat field tidak ada. Selain itu, URL handshake WS di `E15` tercatat mengirim wallet tanpa `0x` dan berakhiran `#`: `.../ws/handshake?wallet=007442546880c8960210510dbdf934ab905260a7&btid=BTID-2026-7398-1040#`.

### 4.4 `[P0]` Blocker Alamat Treasury `BAPENDA_TREASURY_ADDRESS` Non-EIP-55 (`E6`)
- **Gejala UI (`E6`):** Pembayaran Tourist Levy Rp 150.000 selalu gagal dengan pesan *"ada kesalahan teknis... alamat salah"* ([`screen_e6_error.png`](../../scripts/android_qa/bukti_uji/20261217_210422_E6_E8_levy_payment/screen_e6_error.png)).
- **Bukti Validasi `ethers.getAddress`:**
  - Nilai tertanam di APK (`env/prod.json`): `0x3565E871c841A8cE127B0e05Eb512a865F93845B` (**INVALID EIP-55**, ditolak `web3dart`).
  - Nilai EIP-55 yang sah: **`0x3565E871C841A8ce127B0E05eB512a865f93845B`** (lihat perbedaan huruf besar/kecil di karakter ke-10, 17, 19, 24, 27, 29, 36).
  - Kontrak `IDRT` (`0x338F940F4231662Dd9a689DdC4691450de932Be5`) dan `MCH-3311` (`0x3311A9908f8718E237ADE73708ab59f212284be0`) valid EIP-55 sehingga QRIS berjalan normal.

### 4.5 `[P1 Crash UI]` Black Screen Permanen Setelah Error QRIS (`E10` & `E11`) + `[P2 UX]` Preset Nominal QRIS (`E9`)
- **QRIS Preset Only (`E9`):** Pada QRIS statis (`MCH-3311`), UI tidak menyediakan field input nominal custom; pengguna hanya bisa memilih tombol nominal preset yang tersedia.
- **Black Screen Crash (`E10` & `E11`):** Baik saat memindai QRIS merchant tidak terdaftar (`E10`) maupun QRIS dengan CRC-16 korup (`E11`), validasi awal berjalan aman sebelum request transaksi ke blockchain/server (saldo utuh, 0 tx). Namun begitu pengguna menutup / kembali dari layar error tersebut, kamera ditutup (`CameraId-0: onClosed`) dan route root aplikasi kosong (`CoreBackPreview ... mPriority=-1`), meninggalkan **layar hitam total permanen** ([`screen_black_qr.png`](../../scripts/android_qa/bukti_uji/20261217_211157_E10_E11_qris_negative/screen_black_qr.png)) hingga aplikasi di-force close.

### 4.6 `[P0]` Dynamic QR Tanpa `sig` & Prefix `0x` (`E12`) dan Efek Kaskade
- **Bukti Eksak Output `merchant_sim.dart` (`21:46 WIB` di `ganen-vm`):**
  ```text
  • Versi Protocol : 1
  • Session ID     : 04d01aff-6d33-4075-9743-ee8d2c48bf51
  • Nonce          : 0xe3d759988a7c982b040df60414c5cdae
  • Tourist Wallet : 007442546880c8960210510dbDf934ab905260A7
  • BTID Number    : BTID-2026-7398-1040
  • Masa Berlaku   : 13 detik tersisa (Valid)
  ⚠️ [WARN] Signature tidak disertakan atau berformat legacy token.
  ❌ Server menolak permintaan: HTTP 400 - {"success":false,"error":{"code":"QR_SIGNATURE_REQUIRED","message":"Dynamic QR exp dan sig secp256k1 wisatawan wajib disertakan."},"correlation_id":"4dc21a18-b721-411d-a809-bdd69f63838a"}
  ```
- **Akar Masalah (dilaporkan dari `ganen-vm`):**
  1. `dynamic_qr_screen.dart:25-27` & `237-239` memanggil `startOrRefreshQr()` tanpa argumen `privateKeyHex`, sehingga `DynamicQrCryptoService.generateDynamicQrToken` tidak menandatangani QR (`sig` hilang).
  2. Nilai `wallet` di dalam JSON QR (`007442...60A7`) tidak memiliki prefix `0x` (juga terlihat pada `[QA_EVENT] btid_issue`), yang akan menyebabkan mismatch dengan canonical string di [`controller.js#L556-L588`](../../middleware/src/api/controller.js#L556-L588) (`ethers.getAddress`) dan `merchant_sim.dart:118-120` (`include0x: true`).
  3. UX Tambahan: `DynamicQrScreen` hanya menampilkan QR visual (`QrImageView`) tanpa tombol Salin JSON untuk alat bantu uji.
- **Skenario yang Langsung Terblokir Oleh `E12`:**
  - **`E13` (Consent EIP-712 HP):** tidak ada request sah `PENDING` yang bisa dibuat untuk dompet HP tanpa `sig` dari private key HP.
  - **`E14` (Online Merchant Revoke) & `E24` (Batch 5× Offline Outbox):** karena `0` merchant consent bisa dibuat via `E13`, hanya tersisa `1` item `Approved` bawaan penerbitan BTID (`Bali Tourism Authority & Immigration`), tidak cukup untuk batch `5×` maupun uji terpisah `E14` dan `E15`.
  - **`E16` (Minimize/Resume Choice B):** tidak bisa menerima push request nyata saat resume (hanya mekanisme dasar `ws_reconnect` + `ws_sync_missed` saat `app_lifecycle: resumed` yang terkonfirmasi bekerja di log `E20`/`E12`).
  - **`E21` (`e21_qr_negative_probe.js` terhadap QR HP):** di [`controller.js#L558-L580`](../../middleware/src/api/controller.js#L558-L580), validasi `!sig` (`400 QR_SIGNATURE_REQUIRED`) berjalan sebelum cek expiry (`400 QR_TOKEN_EXPIRED`) maupun anti-replay (`409 QR_NONCE_REPLAYED`), sehingga QR HP tidak bisa melewati langkah pertama (`HTTP 201`) pada probe. *(Verifikasi backend murni `401`/`409`/`400` tetap lulus via `03_ext_qrypta_handshake_flow.js`.)*

### 4.7 `[P1]` UI Reset Saldo `0` + Error Mapper Salah Saat Besu `8545` Mati (`E7`)
- **UI UX Buruk:** Begitu Besu port `8545` dihentikan (Caddy mengembalikan `HTTP 502` yang dikenali `health_rpc`), dashboard langsung mengubah saldo dari `4.900.000 IDRT` menjadi **`0`** (berisiko membuat turis mengira dananya hilang), bukannya mempertahankan last-known cached balance dengan label status offline.
- **Klasifikasi Error Salah:** Ketika tetap dipaksa membayar QRIS (`3×`), respons HTTP `502` non-JSON dari Caddy menyebabkan `jsonDecode` melempar `FormatException: Unexpected character`, yang dipetakan aplikasi menjadi **`ValidationFailure: Format data atau JSON tidak valid: Unexpected character.`**, alih-alih **`NetworkUnreachable`**.
- **Anomali Sekunder:** Di tengah `E7` muncul event `tx_recovery | unresolvedCount: 1, recoveredCount: 1, confirmedCount: 0` (`21:56:43.128`) serta lonjakan `Delta TOTAL PSS: +147938 KB` (`GL mtrack 44 -> 174 MB`), namun transaksi on-chain tetap `0` (`nonce` tetap `5`).

### 4.8 `[P1]` OutboxWorker Exhausted & Split-Brain State (`E15` & `E15b`)
- **Pesan UI Menyesatkan:** Saat Fastify mati (`HTTP 502`) dan 1-satunya tombol `Revoke` (`Bali Tourism Authority & Immigration`) ditekan, snackbar UI menyatakan *"revoked on blockchain / Hyperledger Besu"*, padahal pengecekan Besu (`nonceLatest=5, noncePending=5`) membuktikan `Revoke` hanya mengirim audit HTTP/Outbox ke Middleware, bukan transaksi langsung ke Besu.
- **Bug Desain Retry (`OutboxWorker`):**
  1. `22:02:09.351`: `revoke_submit | outbox_queued` (`pending_sync`).
  2. `22:02:15`, `22:02:29`, `22:02:59`, `22:03:29`: `outbox_dispatch | retry` (`attempt 1..4/5`) tetap dibakar walau `health_ezsign` saat itu berstatus `degraded (EzSign status: 502)`.
  3. **`22:04:29.710`** (hanya **2 menit 20 detik** sejak antre): `outbox_dispatch | status: needs_attention (attempt 5/5)`.
  4. **`22:05:01.966`**: Fastify menyala (`ws_connect ok`), **`22:06:18.949`**: `network_recovered | ezsignHealthy: true` — **tidak ada 1 pun `outbox_dispatch`**.
  5. **`E15b` (`22:08:35`–`22:13:23`)**: Ditunggu ulang + force-stop & reopen (`app_boot` + `startup_sync` pukul `22:10:25`) tetap menghasilkan **0 `outbox_dispatch` dan 0 `outbox_flush`**.
- **Split-Brain di UI & Blockchain:**
  - *Beranda:* status credential sudah tampil `Revoked`, `Approved = 0`, `Active Access = 0`.
  - *Outbox Sync Center:* tampak kosong ("tidak mendeteksi apapun untuk dikirim ulang"), kemungkinan karena query hanya membaca item `pending` dan mengabaikan `needs_attention`.
  - *Privacy & Sharing Audit:* item `Bali Tourism Authority & Immigration` tetap menampilkan status **`Menunggu Sinkron`** (*"Pencabutan belum terkirim ke server. Merchant mungkin masih memiliki akses."*).
  - *On-Chain (`E22`):* tidak ada satu pun transaksi `EzSignLogging` setelah blok `3107`. Server dan blockchain tidak pernah menerima revokasi.

### 4.9 `[UX]` Input Tanggal Manual `YYMMDD` Kurang Jelas (`E18b`) & `[Thermal/Tooling]` (`E18e` + `rekap_uji.sh`)
- **`E18b` Format Manual:** Pengguna sempat bingung mengisi Tgl Lahir & Kadaluarsa pada `ManualPassportInputSheet` karena tidak ada pemisah visual; pemeriksaan APK memastikan input mewajibkan 6 digit `YYMMDD` (contoh `880512`). Setelah diisi salah 1 digit paspor, `PACE-ECDH-GM-AES-CBC-CMAC-128` langsung menolak bersih (`NfcBacFailed`).
- **`E18e` Thermal & Kebocoran Logcat Tooling:** Setelah ~2 jam pengujian terus-menerus ditambah `21` proses `adb logcat -v threadtime` yatim yang dibiarkan hidup oleh `rekap_uji.sh` (`20:23`–`22:31`) + perekam layar MIUI (`com.miui.screenrecorder`), suhu HP mencapai `45,6–46,1 °C` (`SLM-SRV-SLAService`) dengan `BrightnessThermalClamper status=1` hingga kamera & NFC terhambat pada siklus ke-2 `E18e`. Pada 1 siklus penuh `E18e`, `TOTAL PSS` naik `+125956 KB` (`GL mtrack 23.6 MB -> 180.1 MB`).

---

## 5. Ledger Kriptografis & Saldo Finansial (`IDRT` + `EzSignLogging` Besu)

**Dompet HP Teruji:** `0x007442546880c8960210510dbDf934ab905260A7` (`BTID-2026-7398-1040`)  
**Kontrak `GoldToken` (`IDRT`):** `0x338F940F4231662Dd9a689DdC4691450de932Be5`  
**Merchant Teruji (`MCH-3311`):** `0x3311A9908f8718E237ADE73708ab59f212284be0` (*Bali Coffee House - Canggu*)  
**Kontrak `EzSignLogging`:** `0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8` (`chainId: 1337`, `guarantor`: `0xFE3B557E8Fb62b89F4916B721be55cEb828dBd73`)

### 5.1 Pergerakan Saldo & Nonce Dompet HP (`0x0074...60A7`)

| Tahap | Aksi | Nonce EVM | Blok ERC-20 | TX Hash ERC-20 (`IDRT`) | Saldo HP (`IDRT`) | Saldo `MCH-3311` |
| :--- | :--- | :---: | :---: | :--- | :---: | :---: |
| Pasca-`E5` + Seed 1 | Seed `50.000 IDRT` | `0` | - | - | `50.000,0` | `0,0` |
| `E23` | Coba Levy Rp 150.000 (`InsufficientBalance`) | `0` | - | *(0 tx)* | `50.000,0` | `0,0` |
| Seed 2 | Seed `+5.000.000 IDRT` | `0` | - | - | `5.050.000,0` | `0,0` |
| `E6` (3×) | Coba Levy Rp 150.000 (`EIP-55 Error`) | `0` | - | *(0 tx)* | `5.050.000,0` | `0,0` |
| `E9` (`PAY-146825`) | Bayar QRIS Statis Rp 50.000 | `0` | `3081` | `0x1443158af4e2a09b136eee9d5a0b717ded5174a0079eb7eb3edd06dc2c0530e3` | `5.000.000,0` | `50.000,0` |
| `E9b` (`PAY-498388`) | Bayar QRIS Dinamis Rp 25.000 | `1` | `3086` | `0xfcf6eee8802b9dfb3169b5eb0b772b87e5d34e99e6ad9b4f492440b1705ec9e3` | `4.975.000,0` | `75.000,0` |
| `E10` + `E11` | QR Unregistered + CRC Korup | `2` | - | *(0 tx)* | `4.975.000,0` | `75.000,0` |
| `E19` #1 (`PAY-481194`) | Bayar Cepat #1 Rp 25.000 | `2` | `3097` | `0x9e5dd9806246bbda8b28910b7b69f987b94e12e5788f4ae8750eec1cd710f88a` | `4.950.000,0` | `100.000,0` |
| `E19` #2 (`PAY-226857`) | Bayar Cepat #2 Rp 25.000 | `3` | `3099` | `0xd38cc3591255dbf59e5dd2d5c997d00b6631495480e19bce78d08958be1a2fcd` | `4.925.000,0` | `125.000,0` |
| `E20` (`PAY-767939`) | Bayar + Switch 4G Rp 25.000 | `4` | `3106` | `0xde063f2951763884cda74cdb3645f669812923410d1fb190fcd342c9fc10a976` | `4.900.000,0` | `150.000,0` |
| `E7` (3×), `E15`/`E15b` | RPC `8545` Mati / Fastify Mati + Revoke | `5` | - | *(0 tx)* | **`4.900.000,0`** | **`150.000,0`** |

### 5.2 Audit Calldata `EzSignLogging.recordVerification` (`E22`, `6/6` Sah)

| Skenario | Blok | TX Hash `EzSignLogging` | `recoveredClient` (EIP-712 `ecrecover`) | `dataHash` | Status |
| :--- | :---: | :--- | :--- | :--- | :---: |
| `E5` (`BTID_ISSUED`) | `3060` | `0xed0192619981d64a881f1d91f77d90c45a4fc7ad12b6233e1e0f8da84be27e65` | `0x007442546880c8960210510dbDf934ab905260A7` | `0x99848ff5...5bcfb918` | ✅ Cocok |
| `E9` (`BTID_QRIS_PAYMENT`) | `3082` | `0x1289425555e5fd51dc3d23ff0a08aec41553b478ec49ad26bb6f4d415f49f630` | `0x007442546880c8960210510dbDf934ab905260A7` | `0x5fdbee69...7b782a12` | ✅ Cocok |
| `E9b` (`BTID_QRIS_PAYMENT`) | `3087` | `0xb86562abdb136cbe81664223dc41e9e00b749bde398d4fe139d36fab4b753c91` | `0x007442546880c8960210510dbDf934ab905260A7` | `0xc301ea8e...34f3c775` | ✅ Cocok |
| `E19` #1 (`BTID_QRIS_PAYMENT`) | `3098` | `0xae3f1698802d1b4775031fe59cbf18788fd4a0942d8399b07c6f5f0ce45911db` | `0x007442546880c8960210510dbDf934ab905260A7` | `0x8b419fb6...8aeadf6` | ✅ Cocok |
| `E19` #2 (`BTID_QRIS_PAYMENT`) | `3100` | `0xbdb5b1ea0218605516f64a41839307b4697b5c88269f2f9278e59e7d9f3c15bb` | `0x007442546880c8960210510dbDf934ab905260A7` | `0x0a5d2961...59e1c003` | ✅ Cocok |
| `E20` (`BTID_QRIS_PAYMENT`) | `3107` | `0x704f1b4133a6314eea46a011d04d4ef9c55b106078303fbba7b32b7b6bd79ba3` | `0x007442546880c8960210510dbDf934ab905260A7` | `0xa255ff82...5146a9e` | ✅ Cocok |

*(Catatan: `userHash` `E5` = `0x95ec3aace4a65a3d588256c680d16b234e2f72e3b057bfac0d0cde3eabb4c96f`; `userHash` `E9..E20` = `0x5aea33c6a68a0fb55b9de2c61f7981ecd893cf3929af7de43668e548836db7c6`. Seluruh `relayer` dan `challengeNonce` lengkap tersimpan di [`E22_onchain_calldata_audit.txt`](../../scripts/android_qa/bukti_uji/E22_onchain_calldata_audit.txt).)*

---

## 6. Rencana Aksi Prioritas & Langkah Lanjut

### 6.1 Prioritas Perbaikan Kode (`qrypta`)
1. **P0 — `E1` Reinstall Keystore Crash:** Set `android:allowBackup="false"` pada `AndroidManifest.xml`, aktifkan `AndroidOptions(resetOnError: true)` pada `FlutterSecureStorage`, dan bungkus `AuthenticationLocalDataSourceImpl.getPrivateKey` / `authStateProvider` dengan recovery yang membersihkan ciphertext korup saat Keystore mismatch.
2. **P0 — `E6` Treasury Checksum:** Koreksi `BAPENDA_TREASURY_ADDRESS` pada `env/prod.json` & seluruh config ke `0x3565E871C841A8ce127B0E05eB512a865f93845B`.
3. **P0 — `E12` Dynamic QR Payload (`sig` & `0x`):** Pass `privateKeyHex` ke `startOrRefreshQr()` di `dynamic_qr_screen.dart` dan normalkan format `wallet` dengan prefix `0x` (`EthereumAddress.hexEip55`) konsisten pada `btid_issue`, Dynamic QR JSON, maupun URL WebSocket (hapus akhiran `#`).
4. **P1 — `E10`/`E11` Black Screen Navigator:** Perbaiki pop/route handling pada hasil/error `QrScannerScreen` agar kegagalan scan QR tidak mengosongkan stack navigasi maupun meninggalkan kamera tertutup pada root layar.
5. **P1 — `E15` OutboxWorker Retry & `needs_attention` Recovery:** Jangan kurangi kuota retry `maxAttempts` ketika kegagalan murni akibat koneksi / `HTTP 502` / `health_ezsign degraded`; tambahkan wake-up paksa item `needs_attention` saat `network_recovered` & `startup_sync`, sinkronkan UI `OutboxSyncCenter` dengan status `PrivacyAuditScreen`, dan perbaiki teks UI agar tidak mengklaim "revoked on blockchain" jika revokasi baru masuk antrean.
6. **P1 — `E7` Error Mapping & Cache Saldo:** Petakan `HTTP 502` / HTML non-JSON RPC error sebagai `NetworkUnreachable` (bukan `ValidationFailure`) dan tampilkan cached balance terakhir dengan badge offline alih-alih angka `0`.
7. **P1 — Auth & WS (`TX-448102`):** Tambah wizard pembuatan PIN / biometrik onboarding (hapus default diam-diam `'123456'`), perbaiki fitur tampil Recovery Phrase di `SecurityGroup`, dan filter frame kontrol WS (`action == 'consent_request'`) + hapus fallback `'TX-448102'`.
8. **P2 — UX & Tooling QA:** Tambah input nominal custom QRIS statis (`E9`), helper format `YYMMDD` pada `ManualPassportInputSheet` (`E18b`), bersihkan child `adb logcat` secara andal pada `rekap_uji.sh`, dan perluas `ERROR_PATTERN` pada `analisa_uji.py`.

### 6.2 Verifikasi Server di `ganen-vm` & Lanjutan Esok
```bash
# 1. Oracle lintas-lapis & korelasi log server sesi 17 Des (ganen-vm)
cd /home/ganen/ezsign-core/scripts/android_qa
node verify_field_oracle.js --scenario E5 --wallet 0x007442546880c8960210510dbDf934ab905260A7
node verify_field_oracle.js --scenario E19 --wallet 0x007442546880c8960210510dbDf934ab905260A7 --tx1 0x9e5dd9806246bbda8b28910b7b69f987b94e12e5788f4ae8750eec1cd710f88a --tx2 0xd38cc3591255dbf59e5dd2d5c997d00b6631495480e19bce78d08958be1a2fcd
./korelasi_log_server.sh --start 2026-12-17T13:23:13Z --end 2026-12-17T15:37:00Z --wallet 0x007442546880c8960210510dbDf934ab905260A7
```
**Agenda Esok:** Ulangi **`E18e`** bersih **5–10× loop NFC + `DG2`** dalam keadaan HP dingin, lalu lakukan rebuild APK setelah patch P0–P1 untuk retest menyeluruh `E1`, `E6`, `E7`, `E10`–`E16`, `E20` (`recoveredCount > 0`), `E21`, `E22`, dan `E24`.

> **Update `2026-12-24`:** Uji ulang **`E18e` (5 siklus penuh)** dan **`E20` (mid-pending kill + switch `WiFi → 4G+`, `recoveredCount=1`)** pada APK lama telah selesai dan didokumentasikan lengkap di [REKAP_LANJUTAN_E18E_E20_20261224.md](./REKAP_LANJUTAN_E18E_E20_20261224.md). Langkah berikutnya adalah patch P0–P1 di `qrypta` lalu rebuild APK.
