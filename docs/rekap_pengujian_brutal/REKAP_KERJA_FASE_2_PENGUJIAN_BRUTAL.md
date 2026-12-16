# Rekap Kerja Fase 2 — Hasil Uji Eksternal, Inventaris Masalah Lengkap, & Rencana Kerja Per Fase (`ezsign-core` × `qrypta` × `qrypscan`)

**Dokumen Rujukan:**
- [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](../../todo/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md)
- [ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md](../arsitektur_dan_panduan/ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md)
- [PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md](../arsitektur_dan_panduan/PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md)
- [REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md](./REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md)
- [REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md](./REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md)
- [RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md](../../todo/RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md)
- [RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md](./RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md)

**Target Fase:** Fase 2 — Suite Uji Brutal Dari Luar Jaringan (`ezsign-core/test-e2e-brutal-external/`, Black-Box Real Internet / HTTPS & WSS, Zero Hardcoded Localhost)  
**Tanggal Eksekusi Terbaru (Laptop Eksternal):** `2026-12-15` (`10:46:20Z` – `10:48:30Z` / `17:46:20` – `17:48:30 WIB`)  
**Lingkungan Klien Penguji:** Host `sinen` (user `ganendra`, Linux `7.0.0-48-generic`), antarmuka WiFi `wlo1` (`192.168.1.11/24` -> gateway `192.168.1.1`), IP publik egress `158.140.171.64` (`loc=ID`, rute Cloudflare POP `SIN`), Node.js `v23.9.0`, `ethers@6.17.0`.  
*(Catatan transparansi jaringan: antarmuka `tailscale0` (`100.109.224.117/32`) masih terpasang di laptop, namun `ip route get 104.21.69.182` dan `ip route get 103.24.56.35` membuktikan seluruh trafik keluar lewat `192.168.1.1 dev wlo1 src 192.168.1.11` melalui internet publik, tanpa menyentuh IP internal/VPN `10.91.128.104` maupun `100.73.28.17`, dan tanpa menyalakan layanan lokal apa pun di mesin penguji. Klien WiFi saat ini tidak memiliki rute IPv6 publik sehingga probe TCP IPv6 mengembalikan `ENETUNREACH` / `BLOCKED`.)*  
**Prinsip Evaluasi:** **Zero Fake-Pass** (tanpa `-k`/`--insecure`, tanpa `/etc/hosts` palsu, tanpa fallback `localhost`, dan seluruh kegagalan maupun blind spot uji dicatat jujur apa adanya).

---

## 1. Ringkasan Eksekutif Eksekusi Terbaru dari Laptop Eksternal (`2026-12-15` `17:46`–`17:48 WIB`)

### 1.1 Eksekusi Resmi Berurutan (`run_all_phase2.sh`) — **GAGAL (`56 / 60` check lulus, `4` gagal, exit code `1`)**

Pengujian ditembak langsung ke domain publik tanpa menyalakan layanan apa pun (`https://api.nenorae.my.id`, `wss://api.nenorae.my.id/api/v1/ws/handshake`, `https://indexer.nenorae.my.id/graphql`, `https://explorer.nenorae.my.id`, `https://besu.nenorae.my.id`, `--probe-hosts 103.24.56.35`).

**Rujukan hasil & log resmi:** [external_laptop_phase2.log](../../test-e2e-brutal-external/results/external_laptop_phase2.log) dan berkas JSON di [results](../../test-e2e-brutal-external/results).

| Skrip Target | Deskripsi KPI Fase 2 (Black-Box) | Status Resmi | Skor Check | Ringkasan Bukti Empiris / Akar Masalah Kegagalan |
| :--- | :--- | :---: | :---: | :--- |
| [01_ext_security_and_port_probe.sh](../../test-e2e-brutal-external/01_ext_security_and_port_probe.sh) | DNS publik, TLS WebPKI (`Let's Encrypt` TLSv1.3), HTTPS `200`, WSS `ping/pong`, CORS preflight, serta probe port internal (`5432,5672,15672,6379,8200`) & backend (`3000,4000,3001,8545`) | **LULUS** *(dengan catatan IPv6)* | `30 / 30` | Keempat domain resolve ke Cloudflare Anycast (`104.21.69.182`, `172.67.211.124`, IPv6 `2606:4700:...`), sertifikat TLS valid hingga `Mar 11 07:33:36 2027 GMT`, HTTPS 4/4 `200`, WSS handshake `299.73 ms`, CORS `204` (`Idempotency-Key` diizinkan). Seluruh port pada target IPv4 (`104.21.69.182`, `172.67.211.124`, `103.24.56.35`) berstatus `TIMEOUT` (`No SYN-ACK within 2000ms`), sedangkan probe IPv6 (`2606:4700:...`) berstatus `BLOCKED` (`ENETUNREACH` dari WiFi klien). *(Catatan minor: `hsts=missing` di 4 endpoint, dan `01` menghitung `BLOCKED/ENETUNREACH` IPv6 sebagai lulus.)* |
| [02_ext_web2_web3_torture.js](../../test-e2e-brutal-external/02_ext_web2_web3_torture.js) | Alur Web2 + Web3 EIP-712 (5 dompet) + oracle calldata `ecrecover` + 5 serangan Web3 + malformed/oversized + Idempotency 10x + rate-limit `429` | **GAGAL** | `14 / 15` | `[2A]`–`[2E]` lulus 100% (Web2 `136.36 ms`, Web3 `avg 323.59 ms`, oracle `5/5`, 5 serangan ditolak, malformed/oversized `400/413`, idempotency `10/10` -> 1 tx + `409`). Namun **`[2F]` Rate-limit burst GAGAL**: `sent=5250, 200=4973, 429=0, 5xx=277` (server melempar **HTTP 500**, bukan `429`). |
| [03_ext_qrypta_handshake_flow.js](../../test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js) | Simulasi siklus Qrypta tanpa Flutter (`BTID` + `e-VOA` + `NMID` + `Dynamic QR` + `WSS < 5s` + `Consent EIP-712` + `BTID_REVOKE`) | **GAGAL (Cascade `[2F]`)** | `2 / 4` | Validasi URL `HTTPS`/`WSS` `2/2` lulus. Namun `GET https://api.nenorae.my.id/health` tepat sesudah `[2F]` menerima **`HTTP 500`**, sehingga alur handshake dibatalkan. Verifikasi `curl` pada `10:47:29Z` membuktikan respons `HTTP/2 500` membawa header `retry-after: 25`, `x-ratelimit-limit: 5000`, `x-ratelimit-remaining: 0`, `x-ratelimit-reset: 25`. |
| [04_ext_qrypscan_explorer_audit.js](../../test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js) | Audit QrypScan Frontend (`HTTPS`), chunk JS, SSR, 10x query GraphQL berat, rute detail dinamis, & akurasi `systemHealth` | **GAGAL (Cascade `[2F]`)** | `10 / 11` | Halaman `6/6` `200`, `14/14` JS chunks bersih (`0` IP `100.73.28.17`), SSR valid, 10x query berat `avg 380.52 ms` (`0` error), rute detail `200,200,200`, `besu=2282/rpc=2282`. Namun **`systemHealth.middleware` berstatus `DOWN` (`HTTP 500: Internal Server Error`)** karena bucket rate-limit middleware masih berada pada kondisi `500` akibat `[2F]`. |

### 1.2 Verifikasi Terisolasi Skrip `03` & `04` Pasca-Cooldown Rate-Limit (`2026-12-15` `10:48:09Z` – `10:48:30Z`)

Setelah menunggu cooldown `25` detik berakhir (`GET https://api.nenorae.my.id/health` kembali `HTTP/2 200` dengan `x-ratelimit-remaining: 4995`, `x-ratelimit-reset: 46` pada `10:48:09Z`), skrip `03` dan `04` dijalankan terpisah ke [results_isolated](../../test-e2e-brutal-external/results_isolated) untuk memverifikasi fungsi riil layanan tanpa efek *cascade* `[2F]` (tidak mengubah status resmi **GAGAL `56/60`** pada `results/`):

| Skrip (Mode Terisolasi Pasca-Cooldown) | Status | Skor Check | Metrik Kunci Terukur dari Laptop Eksternal |
| :--- | :---: | :---: | :--- |
| [03_ext_qrypta_handshake_flow.js](../../test-e2e-brutal-external/results_isolated/03_ext_qrypta_handshake_flow.json) | **LULUS** | `12 / 12` | `BTID-2026-7044-5420` persisten + idempoten (`badStatus=400`); e-VOA `Tourist Visit Visa (B1)` (`200`) + push token (`200`); merchant `MCH-3311` (`200`/`404`); WSS `pong` + `wsPushLatency = 85.12 ms` + `wsApproveLatency = 106.58 ms`; replay QR ditolak `409 QR_NONCE_REPLAYED`; `BTID_CONSENT` (`tx=0xec3a644d6842940139355f6f09a8c6eafb3a9317cfc483116dad4dc82ae0a6b0`) & `BTID_REVOKE` (`tx=0x9f7e3a98f0f007651bb583c51e7ee87651c2ddeb6615b35699ccd5320cad3e00`) keduanya `0x1`, `ecrecover == touristWallet`, terindeks `LogSaved`; latensi HTTP `min 88.92 | avg 110.62 | p50 109.93 | p95 118.83 | max 119.65 ms | jitter 10.74 ms`. |
| [04_ext_qrypscan_explorer_audit.js](../../test-e2e-brutal-external/results_isolated/04_ext_qrypscan_explorer_audit.json) | **LULUS** | `11 / 11` | Seluruh `6/6` rute `200`, `14/14` JS chunks bersih (`0` IP `100.73.28.17`), SSR valid, query GraphQL berat (`count=12`) `min 101.13 | avg 389.87 | p50 424.51 | p95 510.83 | max 511.36 ms | jitter 125.56 ms` (`txs=2361`, `totalAudits=4526`, `confirmedAudits=2263`, `totalUniqueUsers=2252`), **`systemHealth` `6/6 UP`** (`besu=2285/rpc=2285`, `peers=5`, `syncLag=0`, `SYNCED`, `dlq=0`, `middleware` `UP` `2 ms`), `pipelineSummary` `confirmed=20, stuck=0, avgDurationMs=6891`. |

---

## 2. Inventaris Lengkap Seluruh Masalah, Cacat Kode, & Blind Spot (Lintas Komponen)

Seluruh masalah yang ditemukan dari Fase 1, Fase 2, audit suite uji, hingga audit pra-Fase 3 Android dirangkum tanpa ada yang disembunyikan:

### 2.1 Kelompok A — Cacat Server Produksi & Edge Cloudflare yang Terungkap di Fase 2

| ID | Lokasi / Berkas | Masalah & Akar Penyebab | Dampak Empiris |
| :--- | :--- | :--- | :--- |
| **F2-01** | [server.js](../../middleware/src/api/server.js#L69-L127) (`errorResponseBuilder` & `setErrorHandler`) | `errorResponseBuilder` mengembalikan objek JSON tanpa properti `statusCode: 429`. Di `@fastify/rate-limit`, nilai kembalian `errorResponseBuilder` dilempar ke `setErrorHandler` (`L79`). Karena `error.statusCode === undefined`, cabang `if (error.statusCode === 429)` (`L96`) terlewati dan jatuh ke **`HTTP 500 INTERNAL_SERVER_ERROR`** (`L119`). *(Perbaikan `ezsign-ctl.sh` `c5ce425` terbukti sudah mengaktifkan jendela 60 detik di server — header `x-ratelimit-limit: 5000`, `retry-after: 25`, `x-ratelimit-reset: 25` aktif — sehingga kini bug di `server.js` langsung terekspos.)* | Uji `[2F]` menerima `277` respons `HTTP 500` dan `0` respons `HTTP 429`; skrip `03` ikut mati dengan `HTTP 500`. |
| **F2-02** | [server.js](../../middleware/src/api/server.js#L11-L77) (`Fastify(...)` & `rateLimit`) | Instansiasi `Fastify({...})` tidak menyetel `trustProxy: true`, tidak memakai `keyGenerator` berbasis IP klien (`cf-connecting-ip` / `x-forwarded-for`), dan tidak mengecualikan `/health` (maupun loopback internal `127.0.0.1`). Karena `cloudflared` meneruskan trafik eksternal dari `127.0.0.1`, seluruh pengguna eksternal dan probe internal `qrypscan/api` (`http://127.0.0.1:3000/health`) **berbagi 1 bucket kuota yang sama**. | Satu burst dari 1 klien eksternal melumpuhkan seluruh klien lain dan menjatuhkan `systemHealth.middleware` QrypScan menjadi `DOWN (HTTP 500)` hingga jendela 60 detik berakhir. |
| **F2-03** | Dashboard Cloudflare (`nenorae.my.id`) | Header keamanan `Strict-Transport-Security` tidak dikirim pada keempat subdomain (`hsts=missing`). | Risiko downgrade HTTP jika klien tidak memaksa HTTPS di sisi aplikasi/browser. |

### 2.2 Kelompok B — Sisa Cacat Kritis Fase 1 di Server (`ganen-vm`) yang Belum Ditutup

| ID | Lokasi / Berkas | Masalah & Akar Penyebab | Dampak Empiris |
| :--- | :--- | :--- | :--- |
| **F1-01** | [controller.js](../../middleware/src/api/controller.js#L48-L54), [L160](../../middleware/src/api/controller.js#L160), [L260](../../middleware/src/api/controller.js#L260) & [logger_core.js](../../middleware/src/service/logger_core.js#L84), [L241](../../middleware/src/service/logger_core.js#L241), [L361](../../middleware/src/service/logger_core.js#L361), [L475](../../middleware/src/service/logger_core.js#L475) | Skema `verifyIdentitySchema` menerima `metadata: { type: 'object' }` tanpa larangan key PII, dan `LoggerCoreService` meneruskan `metadata` apa adanya ke Redis challenge maupun ke broker RabbitMQ (`web2_pending_signature_queue` & `web3_ready_queue`). | Pada uji `01_brutal_web2_upstream.js` sub-uji `(e2)`, payload berisi `metadata: { nik, fullName, identityNumber }` diterima `HTTP 202` dan **PII mentah bocor ke payload pesan RabbitMQ** (meski ter-hash di Besu/DB oleh `tx-worker`). |
| **F1-02** | [gapResolver.js](../../tx-worker/src/jobs/gapResolver.js#L66-L109) (`checkAndResolve`) | Saat `(redisNonce - rpcNonce) > threshold` (`5`) dan `pendingNonce > rpcNonce`, cabang `else` (`L79-L109`) mengasumsikan ada nonce hilang di mempool dan menyuntikkan transaksi kosong `0 ETH` ke diri sendiri (`input: '0x'`, `gasPrice: 0`) di `nonce = rpcNonce`, padahal mempool berisi antrean transaksi berurutan yang sehat (`pendingNonce === redisNonce`) dan hanya sedang menunggu blok Besu (`blockperiodseconds = 10`, `gasLimit = 0x47b760`). | Pada uji beban `1.000` tx (`04_brutal_mixed_load_and_race.js`), `GapResolver` menimpa tepat **`46` transaksi EzSign valid** di mempool Besu (`confirmed = 954/1000`, `46` stuck di `SUBMITTED` dengan `rpcTx === null`). |

### 2.3 Kelompok C — Masalah & Blind Spot pada Suite Uji, Konsolidasi Test, & Bundle Frontend

| ID | Lokasi / Berkas | Masalah & Akar Penyebab | Dampak Empiris |
| :--- | :--- | :--- | :--- |
| **TST-01** | [01_ext_security_and_port_probe.sh](../../test-e2e-brutal-external/01_ext_security_and_port_probe.sh#L241-L260) | Pengecekan port closure memakai `every((r) => r.state !== "OPEN")`. Saat klien WiFi tidak memiliki rute IPv6 (`ENETUNREACH`), `probeTcpPort` mengembalikan `state: "BLOCKED"` sehingga skrip langsung mencetak `[PASS]` untuk IPv6 Cloudflare (`2606:4700:...`). | **False-confidence:** kelulusan IPv6 terjadi karena keterbatasan jaringan klien (`ENETUNREACH`), bukan bukti empiris paket probe mencapai edge IPv6 dan di-drop. |
| **TST-02** | [04_ext_qrypscan_explorer_audit.js](../../test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js#L316-L320) | Saat check `systemHealth` gagal karena salah satu layanan `DOWN`, detail check hanya mencetak `besu=2282/rpc=2282, peers=5, syncLag=0, status=SYNCED, dlq=0` tanpa mencantumkan layanan mana yang `DOWN` (`middleware`). | Operator harus memeriksa manual objek `metrics.systemHealth` di JSON untuk mengetahui bahwa penyebab gagal adalah `middleware: DOWN (HTTP 500)`. |
| **TST-03** | [02_ext_web2_web3_torture.js](../../test-e2e-brutal-external/02_ext_web2_web3_torture.js) & [03_ext_qrypta_handshake_flow.js](../../test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js) | Sesuai audit [RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md](./RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md#L84-L86): `02` belum menguji vektor `v=0/1/99`, `r=0`, 65-byte garbage, expired challenge (`ttlSeconds=1`), 5x parallel replay race, dan endpoint `POST /api/v1/web3/verify-eip191` (`WEB3_COUNT` juga fixed `5`); `03` belum menguji penolakan (`POST /api/v1/verification/requests/:sessionId/respond` `status: "REJECTED"` + WS `consent_rejected`). | Cakupan suite black-box produksi masih memiliki celah sebelum skrip internal tumpang tindih dihapus. |
| **TST-04** | [test-e2e/](../../test-e2e), [scripts/](../../scripts), [test-e2e-brutal-internal/](../../test-e2e-brutal-internal), & [smartcontract/](../../smartcontract) | Masih ada **21 berkas skrip uji legacy** yang tumpang tindih, menembak `localhost`, atau memuat *hardcoded fake-pass*; [\_common.js](../../test-e2e-brutal-internal/_common.js#L19-L22) masih default ke `127.0.0.1`; [hardhat.config.js](../../smartcontract/hardhat.config.js#L41-L50) masih default ke `http://127.0.0.1:8545`; [04-EzSignLoggingLogicV1.test.js](../../smartcontract/test/04-EzSignLoggingLogicV1.test.js#L425-L431) memiliki blok `it(...)` kosong; dan [GoldToken.sol](../../smartcontract/contracts/tokens/GoldToken.sol) belum memiliki unit test. | Risiko kebingungan runner kanonikal dan eksekusi test rusak terhadap skema Web3 terbaru. |
| **FE-01** | `qrypscan/frontend/components/monitor/ErrorInspectorDrawer.js` (`ganen-vm`) | Bundle produksi `monitor-8743b8c062c80a3c.js` masih memuat literal `http://127.0.0.1` pada string panduan CLI `curl` untuk operator (terklasifikasi `helpStrings` statis, bukan panggilan jaringan aktif). | Bukan bug fungsional, namun memunculkan temuan IP loopback pada audit statis chunk JS. |

### 2.4 Kelompok D — Perubahan Wajib & Cacat Sisi Android (`qrypta`) Menuju Fase 3 (`E1`–`E24`)

*(Sumber rujukan: audit langsung pada `ganen-vm:/home/ganen/qrypta` di [RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md](../../todo/RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md), [PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md](../arsitektur_dan_panduan/PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md), dan [REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md](./REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md); plus inspeksi langsung repo lokal `sinen:/home/ganendra/qrypta`.)*

#### P0 — Bug Runtime Kritis (Memblokir `E6`, `E9`, `E15`, `E19`, `E20`, `E24`)

| ID | Lokasi / Berkas (`ganen-vm:/home/ganen/qrypta`) | Kondisi Saat Ini (Masalah) | Skenario Terdampak |
| :--- | :--- | :--- | :---: |
| **AND-01** | `lib/src/core/providers/foundation_providers.dart#L18-L21` & `tx_recovery_service.dart#L19-L100` | `txRecoveryServiceProvider` membuat `TxRecoveryService(repository: repo)` **tanpa `web3Client`**. Akibatnya `payTouristLevy` (`payment_controller.dart#L247`) dan `payQrisMerchant` (`payment_controller.dart#L417`) selalu melempar `NetworkUnreachable('Web3Client tidak diinisialisasi untuk polling receipt.')` di perangkat asli, dan `recoverUnresolvedIntents()` melewati cek receipt. | **E6, E9, E19, E20, E23** |
| **AND-02** | `lib/main.dart#L98-L123` | `recoverUnresolvedIntents()` hanya ada di `TxRecoveryService` dan dipanggil di unit test L1 — **tidak pernah dipanggil** di `_initialize()` saat aplikasi dibuka. | **E20** |
| **AND-03** | `payment_controller.dart#L139-L336`, `send_controller.dart#L60-L97`, `erc20_service.dart#L178-L182`, `levy_action_buttons.dart#L30`, `qris_payment_screen.dart#L398` | UI tombol sudah disable saat `state.isLoading`, namun method `payTouristLevy`, `payQrisMerchant`, dan `SendController.send` belum punya guard in-flight di level controller, serta `sendErc20Token` belum mengatur antrean nonce lokal (`'pending'` / pengurutan tx per wallet) untuk transaksi cepat beruntun. | **E19** |
| **AND-04** | `foundation_providers.dart#L29-L42`, `outbox_worker.dart#L33-L45,L75-L80`, `main.dart#L98-L115`, `sync_center_modal.dart#L154-L157` | `OutboxWorker` sudah menyertakan header `Idempotency-Key`, namun `startPeriodicSync()` **tidak pernah dipanggil** saat `_initialize()` atau resume foreground. `processPendingQueue()` hanya berjalan manual saat tombol di `sync_center_modal.dart` ditekan. | **E15, E24** |

#### P1 — Kesenjangan Push Background & Sertifikat Trust Anchor (`E16`, `E18`)

| ID | Lokasi / Berkas | Kondisi Saat Ini (Masalah) | Skenario Terdampak |
| :--- | :--- | :--- | :---: |
| **AND-05** | `pubspec.yaml`, `AndroidManifest.xml`, `push_notification_service.dart#L46-L100` & [controller.js](../../middleware/src/api/controller.js#L594-L605) | Paket `firebase_core` & `firebase_messaging`, `google-services.json`, dan izin `POST_NOTIFICATIONS` belum ada; `registerDeviceToken()` belum dipanggil di `lib/`; `onMessage`/`onMessageOpenedApp` belum dihubungkan ke `handleIncomingPushPayload()`. Di sisi backend, `POST /verification/requests` baru mem-push via WebSocket (`wsHub.broadcastConsentRequest`), belum mengirim FCM keluar. | **E16** |
| **AND-06** | `assets/certs/csca/` | Hanya berisi `.gitkeep` dan `README.md` (belum ada sertifikat publik CSCA RI `.pem`, sehingga status PA tampil `UNVERIFIED · NO TRUST ANCHOR` alih-alih `VALIDATED · GENUINE`). | **E18** |

#### P2 — Hardening Security APK, Perbaikan WS URL, Tooling, & Sinkronisasi Repo

| ID | Lokasi / Berkas | Kondisi Saat Ini (Masalah) | Skenario Terdampak |
| :--- | :--- | :--- | :---: |
| **AND-07** | `android/app/src/main/res/xml/network_security_config.xml` & `AndroidManifest.xml#L7-L10` | `network_security_config.xml` di `main` masih mengizinkan `<base-config cleartextTrafficPermitted="true">`, `<certificates src="user" />`, dan menyebut IP Tailscale lama `100.73.28.17`, serta belum direferensikan di `<application>` pada `AndroidManifest.xml` (pada salinan lokal `sinen:/home/ganendra/qrypta/android/app/src/main/AndroidManifest.xml#L3-L6`, atribut `android:networkSecurityConfig` memang belum terpasang). | Keamanan rilis (`E1`–`E24`) |
| **AND-08** | `lib/src/core/services/realtime/realtime_channel_service.dart#L109-L117` & `build/app/outputs/flutter-apk/app-release.apk` | APK rilis eksisting (`2026-12-10 14:52`) masih dibuild memakai domain mati `*.qrypta.id` (sebelum `env/external_test.json` diupdate `2026-12-11` ke `*.nenorae.my.id`) dan biner AOT mengandung literal bug **`wss://https://api.qrypta.id/api/v1/ws/handshake`** dari branch fallback `'wss://$httpUrl/ws/handshake'` yang menempelkan prefix `'wss://'` ke URL yang sudah ber-scheme `'https://'`. | **E1, E2, E12, E20** |
| **AND-09** | `tools/verify_web3_signature.js` *(belum ada)*, `docs/work/L4_E2E_TEST_SHEET.md#L11-L42`, & Git status `qrypta` | (1) Skrip `verify_web3_signature.js` untuk `E22` belum dibuat (baru ada `verify_tx.sh`). (2) `L4_E2E_TEST_SHEET.md` belum memuat `E19`–`E24`, masih merujuk `env/staging.json`, dan `E2` masih menyebut `chainId 1338 (0x53a)` alih-alih `1337 (0x539)`. (3) Di `ganen-vm:/home/ganen/qrypta` ada **19 file WIP + `web3_eip712_signer.dart`** belum ter-commit di branch `fix/real-behavior`; sedangkan repo lokal `sinen:/home/ganendra/qrypta` masih tertinggal di komit `c1db5cd` (`17 Nov 2026`, baru memuat log perbaikan ProGuard R8 ML Kit, `INTERNET` permission, `noCompress("env")`, & error boundary `main.dart` di `docs/RELEASE_FIX_LOG.md`) tanpa `env/external_test.json`. | **E2, E19–E24** |

> **Komponen Android yang Sudah Aman & Wajib Dipertahankan:**
> - `MainActivity.kt#L6` sudah mewarisi `FlutterFragmentActivity()` (syarat wajib plugin `local_auth`).
> - `android/app/build.gradle.kts#L57` sudah menyertakan `jp2-android:1.1.0` + `PassportImageChannelHandler` (dekode foto `DG2` JPEG 2000), `proguard-rules.pro` untuk R8 ML Kit Text Recognition (`com.google.mlkit.vision.text.**`), `aaptOptions { noCompress("env") }`, serta `<uses-permission android:name="android.permission.INTERNET"/>`. (`signingConfigs.debug` pada `buildTypes.release` masih memadai untuk distribusi APK uji internal sebelum rilis Play Store.)
> - Payload `metadata` pada `audit_dispatcher_service.dart#L211-L366` dan `verification_transaction_service.dart#L136-L150` sudah memakai `actorRef` / `actorWallet` tanpa PII mentah dan bebas dummy signature `'0x'`/`'0x0'`.

---

## 3. Rincian Metrik Teknis Uji Eksternal Terbaru (`2026-12-15` `10:46`–`10:48 UTC`)

### 3.1 Keamanan Permukaan & Probe Port (`01_ext_security_and_port_probe.sh`) — `30 / 30 LULUS`

- **Rujukan JSON:** [01_ext_security_and_port_probe.json](../../test-e2e-brutal-external/results/01_ext_security_and_port_probe.json)
- **Waktu Eksekusi:** `2026-12-15T10:46:20.747Z` – `2026-12-15T10:46:35.914Z`
- **Target IP yang Di-probe:** `104.21.69.182`, `172.67.211.124`, `2606:4700:3036::6815:45b6`, `2606:4700:3031::ac43:d37c`, dan IP NAT publik origin `103.24.56.35`.
- **Hasil Port Closure:** Seluruh port internal (`5432`, `5672`, `15672`, `6379`, `8200`) dan port backend mentah (`3000`, `4000`, `3001`, `8545`) pada target IPv4 (`104.21.69.182`, `172.67.211.124`, `103.24.56.35`) berstatus `TIMEOUT` (`No SYN-ACK within 2000ms`), sedangkan probe IPv6 (`2606:4700:...`) berstatus `BLOCKED` (`ENETUNREACH` pada jaringan WiFi klien).
- **WSS TLS Handshake:** `wss://api.nenorae.my.id/api/v1/ws/handshake` tersambung valid (`TLSv1.3`) dan merespons `heartbeat_ack` (`pong`) dalam `299.73 ms`.
- **CORS Preflight:** `OPTIONS /api/v1/verify-identity` (`status=204`, `acao=https://explorer.nenorae.my.id`, `idempotency-key` diizinkan) & `OPTIONS /graphql` (`status=204`, `acao=https://explorer.nenorae.my.id`).

### 3.2 Uji Brutal API Publik (`02_ext_web2_web3_torture.js`) — `14 / 15 GAGAL`

- **Rujukan JSON:** [02_ext_web2_web3_torture.json](../../test-e2e-brutal-external/results/02_ext_web2_web3_torture.json)
- **Waktu Eksekusi:** `2026-12-15T10:46:36.094Z` – `2026-12-15T10:47:12.804Z`
- **`[2A]` Web2 E2E:** `HTTP 202` (`136.36 ms`), GraphQL `CONFIRMED` + RPC `0x1` + `LogSaved` (`tx=0x008d1f81d0e6d717b973541394c0866f3379331b0abff6e85d375b86b9e6c1e5`).
- **`[2B]` Web3 EIP-712 (5 dompet) + Oracle Kriptografi:** `5/5` diterima `202` (`min 190.63 | avg 323.59 | p50 199.26 | p95 414.26 | max 619.21 ms | jitterStdDev 170.52 ms`), `5/5` `CONFIRMED` + `LogSaved`, dan `5/5` dekode calldata `ecrecover(digest, calldata.clientSignature) === walletKlien`.
- **Latensi Hilir selama `[2A]`–`[2E]`:** GraphQL (`count=6`): `min 93.6 | avg 108.7 | p50 98.95 | p95 119.65 | max 141.83 ms | jitter 17.04 ms`; Besu RPC (`count=6`): `min 92.02 | avg 170.57 | p50 108.69 | p95 215.26 | max 366.1 ms | jitter 96.53 ms`.
- **`[2C]` 5 Vektor Serangan Web3:** `0x=400`, `spoof=401`, `highS=400`, `tamper=400`, `once=202`, `replay=401`.
- **`[2D]` Malformed & Oversized:** `malJson=400`, `malSchema=400`, `oversized (~1.2 MB)=413`.
- **`[2E]` Duplicate `Idempotency-Key` Paralel 10x:** `10/10` `HTTP 202`, tepat `1` `correlation_id` unik, `1` transaksi on-chain (`0xb6f2661ac376c697a5c7e2c8bf48d7ff2954a5cadf57a9e8dd596b0ad91d4e6d`), dan payload berbeda ditolak `HTTP 409`.
- **`[2F]` Rate-Limit Burst (GAGAL):** `sent=5250, 200=4973, 429=0, 5xx=277`.

### 3.3 Siklus Handshake Qrypta & Audit QrypScan Explorer (`03` & `04`)

- **Eksekusi berurutan resmi (`results/`):**
  - `03` (`10:47:13.037Z` – `10:47:13.292Z`): `2/4 GAGAL` (`GET /health` -> `HTTP 500`, alur dibatalkan).
  - `04` (`10:47:13.500Z` – `10:47:17.461Z`): `10/11 GAGAL` (`systemHealth.middleware` -> `DOWN` `HTTP 500: Internal Server Error`, `besu=2282/rpc=2282`, GraphQL `count=12` `min 155.76 | avg 380.52 | p50 420.46 | p95 471.79 | max 500.56 ms`, `txs=2359`, `pipelineSummary confirmed=18, stuck=0, avgDurationMs=6952`).
- **Eksekusi terisolasi pasca-cooldown (`results_isolated/`):**
  - `03` (`10:48:10.070Z` – `10:48:26.950Z`): `12/12 LULUS` (`BTID-2026-7044-5420`, `wsPushLatency=85.12 ms`, `wsApproveLatency=106.58 ms`, HTTP `avg 110.62 ms`, consent `0xec3a...a6b0` & revoke `0x9f7e...3e00` terverifikasi `ecrecover` on-chain dan terindeks GraphQL).
  - `04` (`10:48:27.136Z` – `10:48:30.905Z`): `11/11 LULUS` (`besu=2285/rpc=2285`, `6/6 UP`, `syncLag=0`, `SYNCED`, `middleware UP 2 ms`, GraphQL `avg 389.87 ms`, `txs=2361`, `pipelineSummary confirmed=20, stuck=0, avgDurationMs=6891`).

---

## 4. Rencana Kerja Per Fase untuk Membereskan Seluruh Masalah

Urutan pengerjaan disusun berdasarkan dependensi teknis ketat: perbaiki server & edge terlebih dahulu (Fase A), tutup celah suite uji & bersihkan utang test legacy (Fase B), selesaikan perbaikan Android & build APK baru (Fase C), jalankan verifikasi ulang eksternal + uji fisik HP `E1`–`E24` (Fase D), dan tutup fase agregasi data empiris (Fase E).

---

### Fase A — Perbaikan Backend & Edge Cloudflare (`ezsign-core` di `ganen-vm`)

**Target Exit Criteria:** Burst rate-limit membalas `HTTP 429` (`0` HTTP 500), `/health` & monitoring tidak terblokir oleh pembanjir eksternal, PII di `metadata` ditolak `HTTP 400`, beban 1.000 tx tidak tertimpa `GapResolver`, dan HSTS aktif di Cloudflare.

#### A.1 Perbaikan Rate-Limiter & Proxy IP di Fastify ([middleware/src/api/server.js](../../middleware/src/api/server.js))
- **Lokasi Perubahan:**
  - [server.js:11-33](../../middleware/src/api/server.js#L11-L33) (instansiasi `Fastify`)
  - [server.js:66-77](../../middleware/src/api/server.js#L66-L77) (`server.register(rateLimit, ...)`)
  - [server.js:96-105](../../middleware/src/api/server.js#L96-L105) (`setErrorHandler` cabang `429`)
- **Detail Teknis Perubahan:**
  1. Tambahkan `trustProxy: true` pada opsi `Fastify({ ... })` di baris `11`.
  2. Pada `server.register(rateLimit, { ... })` di baris `66`:
     - Tambahkan `keyGenerator(request)` yang membaca IP klien asli secara berurutan: `request.headers['cf-connecting-ip'] || (Array.isArray(request.headers['x-forwarded-for']) ? request.headers['x-forwarded-for'][0] : String(request.headers['x-forwarded-for'] || '').split(',')[0].trim()) || request.ip`.
     - Tambahkan `allowList(request)` untuk mengecualikan pemeriksaan kesehatan internal (`request.url === '/health' && (request.ip === '127.0.0.1' || request.ip === '::1') && !request.headers['cf-connecting-ip']`), sehingga probe `qrypscan/api` (`http://127.0.0.1:3000/health`) **tidak pernah** terkena kuota burst publik sementara `GET https://api.nenorae.my.id/health` dari klien luar tetap terkena rate-limit (agar uji `[2F]` di `02_ext_web2_web3_torture.js` tetap terpicu per IP klien!).
     - Pada `errorResponseBuilder` (baris `69-76`), sertakan **`statusCode: 429`** di objek yang dikembalikan agar `setErrorHandler` (`L96`) mengeksekusi `reply.code(429).send(...)` alih-alih jatuh ke `HTTP 500` (`L119`). Pertahankan payload terstruktur `{ statusCode: 429, success: false, error: { code: 'RATE_LIMIT_EXCEEDED', message: ... }, correlation_id: request.id }` (dan sesuaikan `L96-L105` agar mempertahankan `error.error?.code` & `error.error?.message` bila error dilempar dari `errorResponseBuilder`).

#### A.2 Penolakan / Sanitasi PII di Dalam `metadata` ([controller.js](../../middleware/src/api/controller.js) & [logger_core.js](../../middleware/src/service/logger_core.js))
- **Lokasi Perubahan:**
  - [controller.js:31-57](../../middleware/src/api/controller.js#L31-L57) (`verifyIdentitySchema`), [controller.js:92-130](../../middleware/src/api/controller.js#L92-L130) (`handleWeb3Challenge`), [controller.js:132-238](../../middleware/src/api/controller.js#L132-L238) (`handleVerifyIdentity`), [controller.js:240-314](../../middleware/src/api/controller.js#L240-L314) (`handleVerifyEip191`)
  - [logger_core.js:67-164](../../middleware/src/service/logger_core.js#L67-L164) (`issueWeb3Challenge`), [logger_core.js:321-363](../../middleware/src/service/logger_core.js#L321-L363) (`process`), [logger_core.js:451-532](../../middleware/src/service/logger_core.js#L451-L532) (`processEip191OfflineAudit`)
- **Detail Teknis Perubahan:**
  1. Buat helper bersama (mis. di `shared/piiGuard.js` atau di `middleware/src/utils/crypto.js`) untuk inspeksi rekursif terhadap `metadata`:
     - Tolak (throw `ValidationFailError` `HTTP 400`, kode `VALIDATION_PII_FORBIDDEN`) jika ditemukan key terlarang secara case-insensitive (`nik`, `identitynumber`, `identity_number`, `fullname`, `full_name`, `passportnumber`, `passport_number`, `noktp`, `no_ktp`, `dob`, `dateofbirth`, `address`, `phone`, `email`) pada kedalaman berapa pun (termasuk array dan nested object).
     - Tolak juga nilai string di dalam `metadata` yang cocok pola 16-digit NIK (`/\b\d{16}\b/`).
  2. Panggil validator tersebut sebagai gerbang awal di `handleWeb3Challenge`, `handleVerifyIdentity`, dan `handleVerifyEip191` (dan ulangi di dalam `LoggerCoreService.process` / `issueWeb3Challenge` / `processEip191OfflineAudit` sebagai *defense-in-depth* sebelum menulis ke Redis, DB, atau RabbitMQ).
  3. **Verifikasi kompatibilitas `qrypta`:** Pastikan key metadata resmi yang dipakai `qrypta` dan suite uji (`actorWallet`, `actorRef`, `org`, `role`, `action`, `purpose`, `record`, `result`, `sharedAttributesCount`, `attributeKeys`, `zone`, `flow`, `idx`, `test`) **tidak** masuk daftar blokir.

#### A.3 Perbaikan Logika Mempool di `GapResolver` ([gapResolver.js](../../tx-worker/src/jobs/gapResolver.js))
- **Lokasi Perubahan:**
  - [gapResolver.js:66-109](../../tx-worker/src/jobs/gapResolver.js#L66-L109) (`checkAndResolve`)
  - [besu.js:48-70](../../tx-worker/src/services/besu.js#L48-L70) (bila perlu helper RPC tambahan seperti `txpool_content` / `getPendingTransactions`)
- **Detail Teknis Perubahan:**
  1. Masalah inti pada `gapResolver.js:79-99` adalah mengeksekusi `inject_empty_tx` pada `missingNonce = rpcNonce` setiap kali `pendingNonce !== rpcNonce` dan `(redisNonce - rpcNonce) > threshold` — padahal ketika antrean sehat, transaksi dengan nonce `rpcNonce .. redisNonce - 1` **sudah ada di mempool** dan belum tertambang hanya karena kapasitas blok Besu.
  2. Terapkan pemeriksaan gap nyata sebelum injeksi:
     - Jika `besuService` dapat memeriksa `txpool_content` (atau membandingkan rentang nonce `[rpcNonce, pendingNonce)` vs `redisNonce`): apabila nonce `rpcNonce` sudah berstatus *pending* berurutan di mempool (tidak ada lubang nonce dari `rpcNonce` ke `pendingNonce`) dan `pendingNonce >= redisNonce`, **jangan** menyuntikkan empty tx — kembalikan `{ resolved: false, action: 'mempool_healthy_backlog', rpcNonce, pendingNonce, redisNonce }`.
     - Suntikkan empty tx hanya jika benar-benar terbukti ada lubang (*queued/stalled gap* di `txpool_content.queued` di mana `rpcNonce` tidak ada di `txpool_content.pending` selama melebihi batas waktu tertentu), atau jika `pendingNonce < redisNonce` dan transaksi pada nonce bawah benar-benar hilang dari mempool.
     - Jangan gunakan `gasPrice: 0` yang mudah menimpa tx valid di `rpcNonce` jika transaksi EzSign asli masih hidup di pool.

#### A.4 Edge Cloudflare & Verifikasi Server (`ganen-vm`)
- **Lokasi Perubahan:** Dashboard Cloudflare untuk domain `nenorae.my.id` (`SSL/TLS -> Edge Certificates -> HTTP Strict Transport Security (HSTS)`).
- **Detail Teknis Perubahan:**
  1. Aktifkan HSTS (`Max Age = 6 months` atau `12 months`, `Include subdomains = ON`) lalu verifikasi `curl -sI https://api.nenorae.my.id/health | grep -i strict-transport-security`.
  2. Setelah patch A.1–A.3 diterapkan di `ganen-vm`, restart layanan via `./ezsign-ctl.sh restart` (pastikan `qrypscan` tetap berjalan dan `https://besu.nenorae.my.id` membalas `200`).
  3. Ulangi Fase 1 internal `01_brutal_web2_upstream.js` (memastikan `(e2)` PII `metadata` kini `LULUS` `400`) dan `04_brutal_mixed_load_and_race.js` (memastikan `1000/1000` `CONFIRMED` & `0` timpaan `GapResolver`).

---

### Fase B — Pengerasan Suite Uji & Konsolidasi Test Produksi (`ezsign-core`)

**Target Exit Criteria:** Suite eksternal bebas *false-confidence* IPv6 & melaporkan kegagalan komponen dengan jelas, seluruh vektor Web3/EIP-191/REJECTED tercakup di suite eksternal, unit test kontrak/kripto lengkap, dan 21 skrip legacy terhapus bersih.

#### B.1 Tutup Blind Spot Suite Eksternal ([test-e2e-brutal-external/](../../test-e2e-brutal-external))
1. **[01_ext_security_and_port_probe.sh](../../test-e2e-brutal-external/01_ext_security_and_port_probe.sh#L241-L260):**
   - Pisahkan evaluasi hasil probe `OPEN` / `TIMEOUT` / `REFUSED` vs `BLOCKED (ENETUNREACH)`:
     - Untuk setiap target IPv4: wajib `TIMEOUT` atau `REFUSED` (`BLOCKED/ENETUNREACH` harus gagal karena jaringan penguji bermasalah).
     - Untuk target IPv6: jika seluruh probe IPv6 mengembalikan `ENETUNREACH`, laporkan status eksplisit `SKIP/UNVERIFIED (Client lacks IPv6 route)` di metrik dan **wajib** memastikan semua target IPv4 (`104.21.69.182`, `172.67.211.124`, `103.24.56.35`) benar-benar `TIMEOUT/REFUSED` — atau jadikan `ENETUNREACH` gagal jika mode ketat `REQUIRE_IPV6_PROBE=true` diaktifkan.
2. **[04_ext_qrypscan_explorer_audit.js](../../test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js#L298-L320):**
   - Tambahkan ringkasan status komponen yang tidak `UP` ke dalam string `detail` check `systemHealth` (mis. `down=[middleware:HTTP 500: Internal Server Error]`) agar kegagalan terbaca langsung di stdout dan ringkasan log.
3. **[02_ext_web2_web3_torture.js](../../test-e2e-brutal-external/02_ext_web2_web3_torture.js):**
   - Buat `WEB3_COUNT` configurable lewat env `EXTERNAL_WEB3_COUNT` (default `5`, dapat dinaikkan ke `20`).
   - Serap 5 vektor unik dari `02_brutal_web3_crypto_attacks.js`: random 65-byte garbage, `v=0/1/99`, `r=0`, expired challenge (`ttlSeconds=1`), dan 5x parallel replay race.
   - Tambahkan sub-uji `POST /api/v1/web3/verify-eip191` (signature valid -> `200 EIP191_VERIFIED` vs signer mismatch / tamper -> `4xx`).
4. **[03_ext_qrypta_handshake_flow.js](../../test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js):**
   - Tambahkan skenario negatif penolakan: buat sesi QR kedua lalu kirim `POST /api/v1/verification/requests/:sessionId/respond` dengan `{ status: "REJECTED" }`, verifikasi respons `200` dan pesan push WebSocket `consent_rejected` diterima di `merchantWs` `< 5 detik`.

#### B.2 Pembersihan String Bantuan Loopback di QrypScan Frontend (`ganen-vm:/home/ganen/qrypscan`)
- **Lokasi Perubahan:** `qrypscan/frontend/components/monitor/ErrorInspectorDrawer.js` (`L28-L42`, sesuai catatan di [REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md](./REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md) riwayat 2026-12-11).
- **Detail Teknis Perubahan:** Ganti contoh perintah diagnostik hardcoded `http://127.0.0.1` dengan placeholder dokumentasi generik (mis. `<GATEWAY_URL>` atau env-aware) lalu rebuild `qrypscan/frontend` agar audit string statis chunk JS `_next/static/` 100% bersih tanpa `helpStrings` loopback.

#### B.3 Konsolidasi Test Produksi & Kontrak (Sesuai [RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md](./RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md))
- **Lokasi Perubahan:**
  - [smartcontract/hardhat.config.js:41-50](../../smartcontract/hardhat.config.js#L41-L50): ubah URL default network `besu` menjadi `process.env.EXTERNAL_RPC_URL || process.env.BESU_RPC_URL || "https://besu.nenorae.my.id"`.
  - [smartcontract/test/04-EzSignLoggingLogicV1.test.js:425-431](../../smartcontract/test/04-EzSignLoggingLogicV1.test.js#L425-L431): isi test kosong `it("harus bisa update maxBatchSize langsung di implementation")` atau pindahkan ke skenario `ProxyAdmin` terpisah dengan assertion nyata.
  - `smartcontract/test/07-GoldToken.test.js` *(baru)*: unit test `GoldToken.sol` (deploy, `mint` `onlyOwner`, `transfer`, `approve`/`transferFrom`, revert zero-address & insufficient balance).
  - `tests/unit/crypto.test.js` *(baru)*: unit test Node murni (`node:test`) untuk `shared/web3Crypto.js` & `middleware/src/utils/crypto.js`.
  - [test-e2e-brutal-internal/_common.js:19-22](../../test-e2e-brutal-internal/_common.js#L19-L22) & [\_chaos_helper.js](../../test-e2e-brutal-internal/_chaos_helper.js): arahkan `middlewareUrl`, `besuRpcUrl`, `graphqlUrl` default ke `https://api.nenorae.my.id`, `https://besu.nenorae.my.id`, dan `https://indexer.nenorae.my.id/graphql`, lalu pindahkan skrip internal unik (`01`, `04`, `05`, `test_m4_hardening.js`, `test_milestone_3_rigorous.js`) ke `tests/internal/`.
  - Hapus **21 berkas usang/tumpang tindih** di `test-e2e/`, `scripts/` (`benchmark_bab3_komprehensif.js`, `simulasi_live_onchain_web2_web3.js`), serta `test-e2e-brutal-internal/02_brutal_web3_crypto_attacks.js` & `03_brutal_web3_eip712_e2e.js` setelah vektor uniknya masuk ke `02_ext_web2_web3_torture.js`.
  - [package.json](../../package.json#L6-L10): tambahkan script `test:unit`, `test:contracts`, `test:prod`, dan `test:internal`.

---

### Fase C — Perubahan Kode, Security Hardening, Tooling, & Rebuild APK Android (`qrypta`)

**Target Exit Criteria:** Seluruh bug P0 (#1–#4), keputusan P1 (#5–#6), dan hardening P2 (#7–#9) selesai di `qrypta`, `flutter analyze` `0` error, `flutter test` `292+` lulus, `reality_guard.sh` `13/13` hijau, dan `app-release.apk` baru menunjuk penuh ke `*.nenorae.my.id` tanpa `qrypta.id`, tanpa `wss://https://`, serta lulus `./tools/check_apk_release.sh`.

*(Catatan lokasi kerja: eksekusi pada repo aktif `/home/ganen/qrypta` di `ganen-vm`, lalu push & pull ke `/home/ganendra/qrypta` di `sinen` agar kedua mesin sinkron dari komit lama `c1db5cd`.)*

#### C.1 Perbaikan Bug Runtime P0
1. **`lib/src/core/providers/foundation_providers.dart#L18-L21` & `tx_recovery_service.dart#L19-L100`:**
   - Suntikkan `web3Client: ref.watch(blockchainServiceProvider).client` ke konstruktor `TxRecoveryService(...)` di `txRecoveryServiceProvider`.
   - Tambahkan unit test L1 di `test/` yang memverifikasi `pollReceiptUntilMined` dan `recoverUnresolvedIntents` melalui provider.
2. **`lib/main.dart#L98-L123` (`_initialize()`):**
   - Panggil `await ref.read(txRecoveryServiceProvider).recoverUnresolvedIntents()` di dalam `try-catch` aman saat startup agar aplikasi tetap terbuka bila offline, lalu sinkronkan status `TxIntent` yang pulih ke state UI / riwayat.
   - Daftarkan pemanggilan `ref.read(outboxWorkerProvider).startPeriodicSync()` saat `_initialize()` dan tambahkan `WidgetsBindingObserver` / listener `AppLifecycleState.resumed` (serta pemulihan koneksi jaringan) untuk memicu `processPendingQueue()`.
3. **`lib/src/features/transaction/logic/payment_controller.dart#L139-L336`, `send_controller.dart#L60-L97`, & `erc20_service.dart#L178-L182`:**
   - Tambahkan guard in-flight di level controller: `if (state.isLoading || state.isTransferring) return;` pada `payTouristLevy` dan `payQrisMerchant`, serta `if (state.isSending) return;` pada `SendController.send`.
   - Di `erc20_service.dart`, gunakan mutex/queue nonce lokal per alamat wallet (membaca `TransactionCount` dengan block tag `'pending'` dan menginkremen nonce lokal untuk tx beruntun cepat) agar bebas error `nonce too low` pada skenario `E19`.

#### C.2 Kesenjangan Fitur Latar Belakang & Trust Anchor P1
4. **Keputusan `E16` (`pubspec.yaml`, `AndroidManifest.xml`, `push_notification_service.dart#L46-L100`, [controller.js](../../middleware/src/api/controller.js#L594-L605)):**
   - **Opsi A (FCM Penuh):** Tambahkan `firebase_core`, `firebase_messaging`, `google-services.json`, dan `<uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>` di `AndroidManifest.xml`; panggil `registerDeviceToken()` pasca-onboarding; hubungkan `FirebaseMessaging.onMessage` & `onMessageOpenedApp` ke `handleIncomingPushPayload()`; tambahkan pengirim FCM di `ezsign-core` (`handleCreateVerificationRequest` di `controller.js#L594-L605`) menggunakan token yang tersimpan di `ezsign.device_push_tokens`.
   - **Opsi B (Batas Terdokumentasi Tanpa FCM):** Jika belum menggunakan proyek Firebase, kunci cakupan `E16` di `docs/work/L4_E2E_TEST_SHEET.md` agar menguji mekanisme reconnect WebSocket / polling `GET /verification/requests` + local notification ketika aplikasi kembali aktif atau listener background berjalan.
5. **Sertifikat CSCA RI (`assets/certs/csca/`):**
   - Tambahkan berkas sertifikat publik CSCA RI `.pem` jika pengujian `E18` mengincar status Passive Authentication `VALIDATED · GENUINE` (tanpanya app tetap berjalan normal dengan status `UNVERIFIED · NO TRUST ANCHOR`).

#### C.3 Hardening Security APK, Perbaikan WS URL, & Sinkronisasi Tooling P2
6. **`android/app/src/main/res/xml/network_security_config.xml` & `AndroidManifest.xml`:**
   - Ubah `main/res/xml/network_security_config.xml` menjadi ketat untuk rilis: `<base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="system" /></trust-anchors></base-config>` (hapus `cleartextTrafficPermitted="true"`, hapus `<certificates src="user" />`, dan hapus IP Tailscale `100.73.28.17`).
   - Pindahkan izin cleartext/user-CA lokal khusus pengembangan ke `android/app/src/debug/res/xml/network_security_config.xml`.
   - Pasang `android:networkSecurityConfig="@xml/network_security_config"` pada elemen `<application>` di `android/app/src/main/AndroidManifest.xml`.
7. **`lib/src/core/services/realtime/realtime_channel_service.dart#L109-L117`:**
   - Perbaiki `_deriveWsUrl` memakai `Uri.parse(httpUrl)`: ubah scheme `https` -> `wss` (atau `http` -> `ws`), bangun path secara terstruktur (`/api/v1/ws/handshake` tanpa menumpuk `/api/v1` atau menghasilkan literal `'wss://https://...'` dari interpolasi `'wss://$httpUrl/ws/handshake'`).
8. **Oracle `tools/verify_web3_signature.js` & Lembar `docs/work/L4_E2E_TEST_SHEET.md#L11-L42`:**
   - Buat `qrypta/tools/verify_web3_signature.js` dengan mengadopsi `decodeRecordVerificationCalldata` & `computeVerificationDigest` dari [_common_ext.js](../../test-e2e-brutal-external/_common_ext.js#L351-L412) untuk membuktikan `ecrecover(digest, calldata.clientSignature) === walletHpTuris` (skenario `E22`).
   - Perbarui `L4_E2E_TEST_SHEET.md`: ubah rujukan env ke `env/external_test.json`, perbaiki `E2` menjadi `chainId 1337 (0x539)`, dan tambahkan baris **`E19`–`E24`**.
   - Rapikan dan commit **19 file WIP + `web3_eip712_signer.dart`** di branch `fix/real-behavior` (lalu `git push` dan sinkronkan ke laptop `sinen`).
9. **Verifikasi Kode, Build APK Rilis, & Audit Biner:**
   ```bash
   cd /home/ganen/qrypta
   flutter analyze
   flutter test
   ./tools/reality_guard.sh
   flutter build apk --release --dart-define-from-file=env/external_test.json
   ./tools/check_apk_release.sh build/app/outputs/flutter-apk/app-release.apk
   strings build/app/outputs/flutter-apk/app-release.apk | grep -E "ws/handshake|nenorae\.my\.id|qrypta\.id" | sort -u
   ```
   - Kriteria lulus: `0` error analyzer, `292+` unit test lulus, `reality_guard.sh` `13/13 PASS`, `check_apk_release.sh` `6/6` kategori lulus, dan output `strings` hanya memuat `*.nenorae.my.id` dengan `0` kemunculan `qrypta.id` maupun `wss://https://`.

---

### Fase D — Verifikasi Ulang Fase 2 (`60/60` Hijau) & Eksekusi Uji Lapangan Perangkat Fisik Fase 3 (`E1`–`E24`)

**Target Exit Criteria:** Suite eksternal `run_all_phase2.sh` lulus **100%** dari laptop eksternal **tanpa Tailscale aktif**, dan seluruh skenario lapangan `E1`–`E24` di ≥ 2 HP Android NFC + ≥ 2 e-Paspor RI lulus dan terverifikasi on-chain.

1. **Verifikasi Ulang Fase 2 (Dari Laptop Eksternal, Non-Tailscale):**
   - Nonaktifkan `tailscale0` di laptop penguji (`sudo tailscale down`) dan gunakan koneksi WiFi/4G luar (idealnya dual-stack atau verifikasi terpisah probe IPv6).
   - Jalankan:
     ```bash
     cd /home/ganendra/ezsign-core/test-e2e-brutal-external
     ./run_all_phase2.sh \
       --api-url https://api.nenorae.my.id \
       --graphql-url https://indexer.nenorae.my.id/graphql \
       --explorer-url https://explorer.nenorae.my.id \
       --rpc-url https://besu.nenorae.my.id \
       --probe-hosts 103.24.56.35 2>&1 | tee results/external_laptop_phase2.log
     ```
   - Wajib menghasilkan exit code `0`, `HTTP 429` aktif di `[2F]` dengan `0` HTTP 500, `03` dan `04` langsung lulus berurutan tanpa perlu run terisolasi, dan header `Strict-Transport-Security` hadir di `01`.
2. **Provisioning & Uji Lapangan Fase 3 (`E1`–`E24`):**
   - Pasang `app-release.apk` hasil build Fase C ke **≥ 2 HP Android NFC fisik** pada jaringan **4G seluler / WiFi luar (tanpa Tailscale)** dan siapkan **≥ 2 buku e-Paspor RI fisik**.
   - Onboarding wallet baru di HP, lalu isi saldo IDRT untuk wallet uji (`E6`, `E9`, `E19`) memakai `tools/seed_staging.sh --wallet <ALAMAT_WALLET_HP>`, serta siapkan 1 wallet/skenario bersaldo kurang untuk `E23`.
   - Jalankan terminal merchant dari komputer eksternal:
     ```bash
     EZSIGN_API_URL=https://api.nenorae.my.id/api/v1 dart run tools/merchant_sim/merchant_sim.dart
     ```
   - Eksekusi penuh `E1`–`E18d` (NFC BAC/PACE, `E18b` salah MRZ, `E18c` salah paspor, `E18d` kartu diangkat di ~40% `DG2`, QRIS EMVCo `E9`–`E11`, server mati `E7`/`E15`) dan `E19`–`E24` (`double-tap` nonce, network switch 4G↔WiFi + kill app recovery, QR replay/expiry/tamper, `verify_tx.sh` + `verify_web3_signature.js` untuk `E22`, insufficient IDRT `E23`, outbox flood 5 aksi offline + `Idempotency-Key` recovery `E24`).

---

### Fase E — Rekonsiliasi Dataset Empiris, Grafik, & Penutupan Reality Gate (Fase 4 Ekosistem)

**Target Exit Criteria:** Seluruh angka laporan, CSV, grafik PNG, dan gerbang rilis merefleksikan hasil pengujian riil pasca-perbaikan tanpa manipulasi.

1. **Regenerasi Dataset & Grafik (`scripts/benchmark_komprehensif_v2.js` & `scripts/generate_visuals_v2.py`):**
   - Agregasikan metrik riil Internal vs External (latensi p50, p95, p99, jitter), Web2 vs Web3 EIP-712, matriks penolakan serangan kriptografi (100% ditolak), dan audit stabilitas nonce / chaos recovery.
   - Mutakhirkan [DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.md](../../docs/data_pengujian/DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.md) dan [DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.json](../../docs/data_pengujian/DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.json) beserta CSV di `docs/data_pengujian/csv/`.
2. **Penutupan Gerbang Rilis Qrypta:**
   - Catat seluruh `txHash`, output `verify_tx.sh`, output `verify_web3_signature.js`, timestamp, dan identitas perangkat ke `qrypta/docs/work/L4_E2E_TEST_SHEET.md`, lalu evaluasi ulang status akhir pada `qrypta/docs/work/REALITY_GATE_STATUS.md`.

---

## 5. Riwayat Eksekusi Sebelumnya (Arsip Kronologis Lengkap)

1. **Run Eksternal Pertama dari Laptop `sinen` (`2026-12-15` `06:06:03Z` – `06:07:58Z` / `13:06` – `13:08 WIB`, egress `36.73.251.31` via `wlo1` `192.168.6.113/22`):**
   - **Resmi (`run_all_phase2.sh`): `56 / 60` GAGAL (exit `1`)** — `01`: `30/30` (WSS `510.07 ms`, semua target IPv4/IPv6 + `103.24.56.35` `TIMEOUT`), `02`: `14/15` (`[2A]` `147.25 ms` `tx=0xb07b31809b6d0f186e88df2d75a950d3bd01221b52f3492173a197ad173f6ce0`; `[2B]` `avg 381.13 ms`, `5/5` oracle; `[2E]` `tx=0xd540f24a0b4a457c41db4c5a9a297f30329948076ebee8a06651643be646262a`; **`[2F]` GAGAL** `sent=5250, 200=4954, 429=0, 5xx=296`), `03`: `2/4` (`HTTP 500`), `04`: `10/11` (`middleware DOWN HTTP 500`, `besu=2270/rpc=2270`, `txs=2349`, GraphQL `avg 516.4 ms`).
   - **Terisolasi pasca-cooldown (`06:07:35Z` – `06:07:58Z`):** `03`: `12/12 LULUS` (`BTID-2026-4206-8815`, `wsPushLatency=156.62 ms`, `wsApproveLatency=156.74 ms`, consent `0x8a7aa55c345d74d74f81329ec65be57d1e7c414088321d9a13aefce1b8e04644`, revoke `0x945f90d90d6ba3b781f951dc67ea331be7bc7b3edd86b86b17ff1e1bad6bd113`); `04`: `11/11 LULUS` (`besu=2272/rpc=2272`, `6/6 UP`, `syncLag=0`, GraphQL `avg 456.7 ms`, `txs=2351`).
2. **Run Pasca-Tunnel Cloudflare dari `ganen-vm` (`2026-12-11`, `*.nenorae.my.id`, komit `98af3c7` / `ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md`):**
   - `01`: `34/34 LULUS`, `02`: `14/15 GAGAL` (`[2F]` `sent=5250, 200=5250, 429=0, 5xx=0`, Web2 `avg 127.24 ms`, Web3 `avg 336.01 ms`), `03`: `12/12 LULUS` (`wsPush=69.04 ms`, `wsApprove=75.48 ms`, consent `0x1e0b0707160e715906f987fc1a9ddb36836ce9d9fd9fa51a719f0299450782b4`, revoke `0x776de5a8811a7be8919905d373b341fb3d1d4229865711683852b54c39c3c2ec`), `04`: `11/11 LULUS` (`besu=2154/rpc=2154`).
3. **Run Diagnostik Lapisan Origin (`2026-12-11`, `results_origin_diag/`, `127.0.0.1`):**
   - `02`: `14/15 GAGAL` — mengungkap bug `.env` `RATE_LIMIT_WINDOW=1` (`1 ms`, `429=0`), `03`: `12/12 LULUS`, `04`: `10/11 GAGAL` — mengungkap bug SSR Next.js `/contracts` `HTTP 500` dan `/blocks` & `/transactions` SSR `totalCount=0` akibat `lib/api.js` belum memisahkan `GRAPHQL_INTERNAL_URL` serta `contracts.js` tanpa `try/catch` (`systemHealth` `6/6 UP`, `besu=1930/rpc=1930`, `pipelineSummary confirmed=2045, failed=54, stuck=92`). *(Keduanya sudah diperbaiki sebelum komit `98af3c7`.)*
4. **Run Awal Pra-Cloudflare (`2026-12-11`, `*.qrypta.id`, komit `6a8b302`):**
   - **Resmi: `16 / 42` GAGAL (exit `1`)** — `01`: `9/26`, `02`: `3/7`, `03`: `2/4`, `04`: `2/5`. Domain `*.qrypta.id` masih `NXDOMAIN`, `caddy.service` belum aktif (KPI `0.6b` gagal), serta port `3000,4000,3001,8545` terdeteksi `OPEN` pada `10.91.128.104` & `100.73.28.17` karena binding `0.0.0.0`. *(Keduanya sudah diatasi dengan arsitektur Cloudflare Tunnel `*.nenorae.my.id` + strict loopback binding `127.0.0.1`.)*
