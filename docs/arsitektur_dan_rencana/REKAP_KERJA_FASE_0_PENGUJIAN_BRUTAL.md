# Rekap Kerja Fase 0 — Pengujian Brutal End-to-End Qrypta × EzSign

**Dokumen Rujukan:** [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md)  
**Target Fase:** Fase 0 — Pemulihan Infrastruktur & Penambalan Celah Kritis (Prasyarat Mutlak)  
**Tanggal Eksekusi & Verifikasi Akhir:** 2026-12-10  
**Prinsip Evaluasi:** **Zero Fake-Pass** (seluruh KPI diuji nyata; item yang gagal dicatat `GAGAL` beserta akar masalah teknisnya).

---

## Ringkasan Eksekutif Status KPI Fase 0

| Kode / Workstream | Deskripsi KPI Fase 0 | Status | Ringkasan Bukti / Akar Masalah |
|---|---|---|---|
| **0.1 Infrastruktur & Kontrak Inti** | Besu 6 node, Vault KMS (persistent unsealed), Postgres, RabbitMQ, Redis, Middleware `:3000`, TX-Worker, QrypScan `:4000/:3001/Indexer`, `verify-deployment.js` & `npx hardhat test` | **LULUS** | Besu 6/6 aktif (block `#963`), Vault unsealed (`PID 3817698`), Postgres/RMQ/Redis UP, `verify-deployment.js` 12/12 LULUS, `npx hardhat test` `92 passing`, QrypScan API/Frontend/Indexer mengindeks sampai block `963`. |
| **0.2 Kontrak IDRT & `seed_staging.sh`** | Deploy ulang `GoldToken` (`IDRT`) ke Besu Chain ID `1337`, sinkronkan seluruh `.env` & `env/*.json`, jalankan `seed_staging.sh` (mint on-chain + DB merchant) | **LULUS** | `GoldToken` dideploy di `0x338F940F4231662Dd9a689DdC4691450de932Be5` (block `943`), terindeks di QrypScan `public.tokens`; `5000000.0 IDRT` di-mint ke `0x959922bE3CAee4b8Cd9a407cc3ac1C251C2007B1` (block `945`); 12 merchant di `ezsign.konsorsium_merchants`. |
| **0.3 Backend Hardening & `K-W3` Server** | Eliminasi fallback Web2 untuk `client_type='web3'`, Two-Step EIP-712 Challenge–Sign + `verify-eip191`, DLQ RabbitMQ, migrasi PostgreSQL `002`, endpoint QR/BTID/Merchant/Push + WebSocket | **LULUS** | `verify_phase0_backend.js` 7/7 skenario lulus pasca-restart semua layanan: calldata `ecrecover(digest, clientSignature)` cocok dengan dompet pengirim, `verification_requests` otomatis `APPROVED` + `txHash`, payload `'0x'` ditolak `400`, injeksi poison RMQ mendarat di `web3_ready_queue_dlq`, `/web3/verify-eip191` mengembalikan `EIP191_VERIFIED`. |
| **0.4 Eliminasi `'0x'`/`'0x0'` Klien (`K-W3`)** | Implementasi `Web3Eip712Signer` di Qrypta, penandatanganan QR dinamis di `merchant_sim.dart`, penutupan seluruh fallback `'0x'`/`'0x0'`, pembaruan unit test & `reality_guard.sh` | **LULUS** | Zero `'0x'`/`'0x0'` dummy signature fallback tersisa (termasuk penutupan celah terakhir di `privacy_audit_screen.dart:82`); `flutter analyze` `0` error, `flutter test` **292/292 lulus**, `./tools/reality_guard.sh` **13/13 PASS**. |
| **0.5 Firewall & Hardening Port Internal (`K-NET` Bag. 1)** | Menutup akses eksternal ke Postgres (`5432`), RabbitMQ (`5672`/`15672`), Redis (`6379`), dan Vault (`8200`) | **LULUS** | Postgres Docker & RabbitMQ diikat ke `127.0.0.1`, `ufw` aktif + rule `DOCKER-USER` DROP di `iptables`/`ip6tables`. Probe TCP membuktikan `127.0.0.1` **OPEN** sedangkan `10.91.128.104` & `100.73.28.17` semua **BLOCKED (`ConnectionRefusedError`)**. |
| **0.6a Artifak Build Eksternal (`K-NET` Bag. 2a)** | `Caddyfile` tervalidasi, `qrypscan/frontend` rebuild dengan `NEXT_PUBLIC_GRAPHQL_API_URL` HTTPS, `qrypta/env/external_test.json` + release APK & `check_apk_release.sh` | **LULUS** | `Caddyfile` valid (`caddy validate`), Next.js chunk `_app-ca2a7bd84d065f0e.js` berisi `https://indexer.qrypta.id/graphql` (0 kemunculan `100.73.28.17`), `app-release.apk` (`111.2MB`) lulus semua cek `./tools/check_apk_release.sh`. |
| **0.6b TLS CA Publik & WSS Live (`K-NET` Bag. 2b)** | Sertifikat TLS CA publik aktif untuk `api.qrypta.id`, `indexer.qrypta.id`, `explorer.qrypta.id`, `besu.qrypta.id` serta verifikasi `https://`/`wss://` tanpa `-k` | **GAGAL** | Domain `*.qrypta.id` berstatus `NXDOMAIN` (ACME `http-01` & `tls-alpn-01` gagal `HTTP 400 urn:ietf:params:acme:error:dns`), VM di balik NAT tanpa tunnel/Tailscale `CertDomains`, serta port `:80/:443` diintersep DNAT `kube-system/traefik` (`CN=TRAEFIK DEFAULT CERT`). |

---

## 1. Keputusan Arsitektur (`K-W3` & `K-NET`)

Mengacu pada Bagian 2 dokumen rencana kerja:
1. **`K-W3` — Dipilih Opsi A (Two-Step Challenge–Sign EIP-712 + EIP-191 Offline Attestation):**
   - Klien `web3` meminta challenge EIP-712 via `POST /api/v1/web3/challenge`, memverifikasi kesamaan parameter & digest lokal terhadap domain kontrak `EzSignLogging` versi `"1.0.0"` (`chainId: 1337`, `verifyingContract: 0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8`), menandatangani digest dengan `EthPrivateKey`, lalu mengirimkan signature 65-byte ECDSA low-$s$ ke `POST /api/v1/verify-identity`.
   - Untuk outbox offline Qrypta, klien menandatangani payload kanonikal dengan EIP-191 dan mengirimkannya ke `POST /api/v1/web3/verify-eip191` yang memverifikasi `ecrecover` terhadap dompet pengirim dan mencatat status `EIP191_VERIFIED` (`target_queue = offline_eip191_attested`) secara jujur tanpa memalsukan transaksi on-chain.
2. **`K-NET` — Akses Jaringan Eksternal:**
   - Kebijakan Zero Fake-Pass diterapkan ketat: sertifikat self-signed tidak dijadikan pengganti WebPKI TLS. Firewall `ufw`, pengikatan loopback port internal, `Caddyfile`, `qrypscan/frontend`, dan `env/external_test.json` disiapkan tuntas, sementara pengujian TLS live dicatat `GAGAL` karena prasyarat DNS/NAT/Ingress publik pada host belum tersedia.

---

## 2. Rincian Eksekusi Teknis & Verifikasi Per Workstream

### 2.1 Pemulihan Infrastruktur, Besu Cluster, & Verifikasi Kontrak Inti (KPI 0.1)

- **Perbaikan Layanan & Skrip Kontrol:**
  - `/home/ganen/besu/start_all_nodes.sh`: memastikan `/opt/besu/bin` masuk ke `PATH` agar startup Besu 6-node stabil.
  - [verify-deployment.js](file:///home/ganen/ezsign-core/smartcontract/scripts/verify-deployment.js): memastikan kegagalan pengecekan mengembalikan exit code `1` (`process.exit(1)`).
  - Layanan dijalankan via `systemd --user` (`ezsign-start.service`, `ezsign-app.service`, dan `qrypscan-svc.service`) agar proses tidak terhenti ketika sesi subshell selesai.
- **Hasil Pengamatan Akhir:**
  - `./ezsign-ctl.sh status`:
    - PostgreSQL (`qrypscan_db_container`), RabbitMQ (`5672`/`15672`), Redis (`6379`) -> `[RUNNING]`.
    - Hyperledger Besu Cluster: `6/6 Nodes Aktif | RPC: 8545 | Latest Block: #961` (dan berkembang hingga `max_indexed_block = 963`).
    - HashiCorp Vault KMS: `PID: 3817698`, port `8200`, storage file persistent, `/v1/sys/health` mengembalikan `initialized: True, sealed: False`.
    - Fastify Middleware (`PID 1978789`, `:3000`) -> `{"status":"UP"}`; TX-Worker (`PID 1978937`) aktif mengonsumsi `web2_pending_signature_queue` dan `web3_ready_queue`.
  - `npx hardhat run scripts/verify-deployment.js --network besu`:
    - `Contract version = "1.0.0"`, `maxBatchSize = 50`, `nonceRegistry -> 0xa50a51c09a5c451C52BB714527E1974b686D8e77`, `accessControl -> 0x42699A7612A82f1d9C36148af9C77354759b210b`, `auditLedger -> 0x9a3DBCa554e9f6b9257aAa24010DA8377C57c17e`, `ACM admin = 0xFE3B557E8Fb62b89F4916B721be55cEb828dBd73`, tidak paused pada seluruh modul, dan `✅ SEMUA VERIFIKASI LULUS` (12/12).
  - `npx hardhat test` pada [smartcontract/](file:///home/ganen/ezsign-core/smartcontract): **`92 passing (7s)`**.
  - QrypScan (`:4000/health` `status: OK`, `:3001/` `HTTP/1.1 200 OK`, GraphQL `latestBlocks` mengembalikan block `961` & `960`), `public.blocks` `max_indexed_block = 963`, dan `public.ezsign_audit_events` mencatat `382` baris.

### 2.2 Deployment Kontrak `GoldToken` (`IDRT`) & Re-writing `seed_staging.sh` (KPI 0.2)

- Alamat lama `0xF12b5dd4EAD5F743C6BaA640B0216200e89B60Da` dikonfirmasi tidak memiliki kode kontrak (`eth_getCode == "0x"`).
- **Artifak Kontrak & Deployment:**
  - [GoldToken.sol](file:///home/ganen/ezsign-core/smartcontract/contracts/tokens/GoldToken.sol): ERC-20 (`name = "Rupiah Token"`, `symbol = "IDRT"`, `decimals = 18`, `mint(address,uint256)` dengan guard `onlyOwner`, serta `transfer`/`approve`/`transferFrom`).
  - [deploy-idrt.js](file:///home/ganen/ezsign-core/smartcontract/scripts/deploy-idrt.js) & hasil artefak [deployment-idrt-besu.json](file:///home/ganen/ezsign-core/smartcontract/scripts/deployment-idrt-besu.json):
    - Alamat kontrak baru: **`0x338F940F4231662Dd9a689DdC4691450de932Be5`** (`chainId: 1337`, `owner: 0xFE3B557E8Fb62b89F4916B721be55cEb828dBd73`, `deployTxHash: 0xe6176f4c290c279279aa6a1be6ab55c1a298591d704af275b0f78d9b1b2ac954`, `blockNumber: 943`).
    - QrypScan Indexer otomatis mendaftarkan kontrak ini di `public.tokens`: `0x338F940F4231662Dd9a689DdC4691450de932Be5 | Rupiah Token | IDRT | 18`.
- **Keselarasan Konfigurasi Lintas Repo:**
  - `IDRT_CONTRACT_ADDRESS=0x338F940F4231662Dd9a689DdC4691450de932Be5` dan `CHAIN_ID=1337` diverifikasi identik pada [ezsign-core/.env](file:///home/ganen/ezsign-core/.env), [qrypta/.env](file:///home/ganen/qrypta/.env), seluruh berkas di `/home/ganen/qrypta/env/{dev,dev.example,tailscale,staging,staging.example,prod,external_test}.json`, serta [docker-compose.staging.yml](file:///home/ganen/qrypta/docker-compose.staging.yml).
- **Staging Seed On-Chain & Database:**
  - [seed_staging.sh](file:///home/ganen/qrypta/tools/seed_staging.sh): melakukan minting on-chain ke dompet wisatawan `0x959922bE3CAee4b8Cd9a407cc3ac1C251C2007B1` sebesar `5000000 IDRT` (tx `0x508586ddf2714ed71f562e917b721d07ccec7f1a28b32e9a8b2d2a8d61662898`, block `945`; dicek via RPC `balanceOf` = `5000000.0 IDRT`) dan upsert 12 merchant konsorsium ke PostgreSQL `ezsign.konsorsium_merchants`.

### 2.3 Hardening Kriptografi Web3, DLQ RabbitMQ, Skema PostgreSQL, & Endpoint Qrypta (KPI 0.3)

- **Berkas Backend Baru / Diubah:**
  - [web3Crypto.js](file:///home/ganen/ezsign-core/shared/web3Crypto.js): `canonicalJsonStringify`, `computeCanonicalDataHash`, `computeVerificationDigest`, validasi struktur signature 65-byte (`v ∈ {27, 28}`, `0 < r < N`, EIP-2 low-$s$ `0 < s <= N/2`), serta verifikasi EIP-712 & EIP-191 ketat.
  - [abiEncoder.js](file:///home/ganen/ezsign-core/tx-worker/src/core/abiEncoder.js) & [tx-worker/src/index.js](file:///home/ganen/ezsign-core/tx-worker/src/index.js): penghapusan fallback virtual wallet Vault untuk `clientType === 'web3'`, mewajibkan signature ECDSA valid dengan error `VALIDATION_WEB3_SIG_INVALID` pada tahap `WORKER_ABI_ENCODE`, dan NACK tanpa requeue agar payload bermasalah masuk DLQ.
  - RabbitMQ policy `ezsign-dlx-policy` pada exchange `ezsign.dlx` memastikan `web2_pending_signature_queue` -> `web2_pending_signature_queue_dlq` dan `web3_ready_queue` -> `web3_ready_queue_dlq`.
  - [002_qrypta_backend_tables.sql](file:///home/ganen/ezsign-core/docs/migrasi_database/002_qrypta_backend_tables.sql) & [database.js](file:///home/ganen/ezsign-core/middleware/src/repository/database.js): tabel persisten `btid_credentials`, `konsorsium_merchants`, `verification_requests`, `device_push_tokens`, `idempotency_keys` (total 7 tabel aktif di schema `ezsign`).
  - [redis_store.js](file:///home/ganen/ezsign-core/middleware/src/repository/redis_store.js), [ws_handshake.js](file:///home/ganen/ezsign-core/middleware/src/api/ws_handshake.js) (`/api/v1/ws/handshake` & `/ws/handshake`), [logger_core.js](file:///home/ganen/ezsign-core/middleware/src/service/logger_core.js), [controller.js](file:///home/ganen/ezsign-core/middleware/src/api/controller.js), [server.js](file:///home/ganen/ezsign-core/middleware/src/api/server.js) (`Idempotency-Key` CORS allowed), dan [middleware/index.js](file:///home/ganen/ezsign-core/middleware/index.js).
- **Verifikasi End-to-End ([verify_phase0_backend.js](file:///home/ganen/.gemini/antigravity-cli/brain/7c69ffe0-fd15-4c0c-879c-db36799bbea6/scratch/verify_phase0_backend.js)):**
  1. `GET /api/v1/merchants/resolve?nmid=ID1020000003311` -> HTTP `200` (`MCH-3311`); NMID palsu -> HTTP `404`.
  2. `POST /api/v1/credentials/btid` dengan `Idempotency-Key` berulang -> HTTP `201`, tetap hanya `1` baris (`BTID-2026-1387-7677`) di `ezsign.btid_credentials`.
  3. `POST /api/v1/notifications/register-token` -> HTTP `200`.
  4. WebSocket handshake (`ping` -> `pong`), `POST /api/v1/verification/requests` valid -> HTTP `201` dan push `consent_request` lewat WebSocket; QR palsu/tamper -> HTTP `401`; replay nonce QR -> HTTP `409`.
  5. Web3 EIP-712 E2E (`POST /api/v1/web3/challenge` -> `signTypedData` -> 5x paralel `POST /api/v1/verify-identity` dengan `Idempotency-Key` sama -> semua HTTP `202`; replay dengan `Idempotency-Key` berbeda -> HTTP `401`). Transaksi on-chain termambang pada Besu (`0x39053c26b4c4826017362fc9565826afd543a822df45fa24ec6593198ad2a7b1`, status `1`), calldata `ecrecover(digest, onChainClientSig)` menghasilkan persis alamat dompet acak `0x3813D86045c028f8eF9cc2C9654F347B0AFB2418`, `verification_requests` otomatis berstatus `APPROVED` dengan `txHash` tersebut, dan QrypScan `public.ezsign_audit_events` mengindeksnya di block `963`.
  6. Negative & DLQ Check: signature `'0x'` di `/verify-identity` ditolak HTTP `400`; injeksi langsung JSON poison (`signature: '0x'`) ke `web3_ready_queue` memindahkan pesan ke `web3_ready_queue_dlq` (`before=0, after=1`, lalu dibersihkan kembali ke `0`).
  7. Offline Attestation `POST /api/v1/web3/verify-eip191`: signature penyerang ditolak `4xx`; signature valid menghasilkan HTTP `200` (`EIP191_VERIFIED`), persisten di `ezsign.audit_log_cache` (`target_queue = offline_eip191_attested`).

### 2.4 Eliminasi `'0x'`/`'0x0'` di Klien Flutter `qrypta` & CLI `merchant_sim.dart` (KPI 0.4)

- **Implementasi Kode Aplikasi:**
  - [web3_eip712_signer.dart](file:///home/ganen/qrypta/lib/src/core/services/blockchain/web3_eip712_signer.dart): `Web3Eip712Signer.requestAndSignChallenge`, `computeVerificationDigest`, `signRawDigest`, dan `signEip191Message`.
  - [audit_dispatcher_service.dart](file:///home/ganen/qrypta/lib/src/core/services/blockchain/audit_dispatcher_service.dart) & [verification_transaction_service.dart](file:///home/ganen/qrypta/lib/src/core/services/blockchain/verification_transaction_service.dart): mewajibkan `privateKeyHex`, menggunakan `/web3/challenge` + `/verify-identity` secara online, dan fallback outbox bertanda tangan EIP-191 ke `/web3/verify-eip191` saat offline (status `ServerRejected` 400/401/403/422 diteruskan tanpa disamarkan ke outbox).
  - [payment_controller.dart](file:///home/ganen/qrypta/lib/src/features/transaction/logic/payment_controller.dart), [btid_issued_screen.dart](file:///home/ganen/qrypta/lib/src/features/authentication/presentation/screens/btid_issued_screen.dart), [consent_request_screen.dart](file:///home/ganen/qrypta/lib/src/features/verification/presentation/screens/consent_request_screen.dart), dan [privacy_audit_screen.dart](file:///home/ganen/qrypta/lib/src/features/verification/presentation/screens/privacy_audit_screen.dart): pembersihan seluruh fallback `'0x'`/`'0x0'`. Verifikasi grep terhadap seluruh `qrypta/lib/`, `ezsign-core/tx-worker/src/`, dan `ezsign-core/middleware/src/` mengembalikan **`ZERO_DUMMY_0X_SIGNATURE`**.
  - [merchant_sim.dart](file:///home/ganen/qrypta/tools/merchant_sim/merchant_sim.dart): menambahkan `v`, `exp`, dan `sig` ke permintaan `requestPayload` menuju `/verification/requests`.
- **Unit Test & Reality Guard (Pasca Edit Terakhir):**
  - 8 berkas unit test diperbarui agar mensimulasikan `/web3/challenge` dan menyertakan `privateKeyHex` asli: [milestone2_test.dart](file:///home/ganen/qrypta/test/milestone2_test.dart), [milestone3_test.dart](file:///home/ganen/qrypta/test/milestone3_test.dart), [milestone4_test.dart](file:///home/ganen/qrypta/test/milestone4_test.dart), [milestone5_test.dart](file:///home/ganen/qrypta/test/milestone5_test.dart), [milestone6_test.dart](file:///home/ganen/qrypta/test/milestone6_test.dart), [phase4_consent_audit_test.dart](file:///home/ganen/qrypta/test/phase4_consent_audit_test.dart), [phase7_merchant_handshake_test.dart](file:///home/ganen/qrypta/test/phase7_merchant_handshake_test.dart), dan [phase9_liveness_simulation_test.dart](file:///home/ganen/qrypta/test/phase9_liveness_simulation_test.dart).
  - `flutter analyze`: **`ZERO_ANALYZER_ERRORS_POST_EDIT`** (`0` error kompilasi/tipe).
  - `flutter test`: **`+292: All tests passed!`** (seluruh 292 tes lulus tanpa skip).
  - `./tools/reality_guard.sh`: **13/13 `[PASS]` (`[REALITY GUARD HIJAU]`)**.

### 2.5 Hardening Firewall `ufw` & Loopback Binding Layanan Internal (KPI 0.5)

- **Konfigurasi Pengikatan Socket & Firewall:**
  - [qrypscan/docker-compose.yml](file:///home/ganen/qrypscan/docker-compose.yml): container `qrypscan_db_container` diubah dari `"${DB_PORT}:5432"` ke `"127.0.0.1:${DB_PORT}:5432"` dan di-recreate secara aman dengan volume persisten `qrypscan_postgres_data`.
  - `/etc/rabbitmq/rabbitmq-env.conf` & `/etc/rabbitmq/rabbitmq.conf`: `NODE_IP_ADDRESS=127.0.0.1`, `listeners.tcp.default = 127.0.0.1:5672`, dan `management.tcp.ip = 127.0.0.1`.
  - `ufw` diaktifkan dengan kebijakan `deny (incoming)`, `allow (outgoing)`, membuka `22/tcp`, `80/tcp`, `443/tcp`, `41641/udp`, `6443/tcp`, serta antarmuka `lo`, `cni0`, `flannel.1`, `docker0`, dan secara eksplisit menolak `5432`, `5672`, `15672`, `6379`, `8200` pada `ens34`, `tailscale0`, `10.91.128.104`, dan `100.73.28.17`.
  - `iptables` & `ip6tables` chain `DOCKER-USER` dipasangi aturan `DROP` untuk port `5432, 5672, 15672, 6379, 8200` yang masuk dari `ens34` atau `tailscale0`.
- **Hasil Uji Port TCP Live:**
  - Loopback `127.0.0.1:{5432, 5672, 15672, 6379, 8200}` -> **5/5 `OPEN`**.
  - IP LAN VM `10.91.128.104:{5432, 5672, 15672, 6379, 8200}` -> **5/5 `BLOCKED (ConnectionRefusedError)`**.
  - IP Tailscale `100.73.28.17:{5432, 5672, 15672, 6379, 8200}` -> **5/5 `BLOCKED (ConnectionRefusedError)`**.

### 2.6 Reverse Proxy `Caddy`, QrypScan Bundle HTTPS, APK Rilis, & Kegagalan TLS Publik (KPI 0.6)

- **Komponen yang LULUS:**
  - Paket Ubuntu `caddy` `2.6.2-14` terpasang; berkas [Caddyfile](file:///home/ganen/ezsign-core/Caddyfile) memetakan `api.qrypta.id -> 127.0.0.1:3000`, `indexer.qrypta.id -> 127.0.0.1:4000`, `explorer.qrypta.id -> 127.0.0.1:3001`, dan `besu.qrypta.id -> 127.0.0.1:8545` serta lulus `caddy validate`.
  - [qrypscan/.env](file:///home/ganen/qrypscan/.env) diubah menjadi `NEXT_PUBLIC_GRAPHQL_API_URL=https://indexer.qrypta.id/graphql` dan `qrypscan/frontend` dibangun ulang (`next build` sukses) serta disajikan aktif via `qrypscan-svc.service`. Pemeriksaan bundle `.next/static/chunks/pages/_app-ca2a7bd84d065f0e.js` mengonfirmasi string `https://indexer.qrypta.id/graphql` tertanam dan kemunculan IP lama `100.73.28.17` berjumlah `0`.
  - [external_test.json](file:///home/ganen/qrypta/env/external_test.json) dibuat (`FLAVOR: "staging"`, `CHAIN_ID: "1337"`, `IDRT_CONTRACT_ADDRESS: "0x338F940F4231662Dd9a689DdC4691450de932Be5"`, endpoint HTTPS).
  - `flutter build apk --release --dart-define-from-file=env/external_test.json` selesai membangun [app-release.apk](file:///home/ganen/qrypta/build/app/outputs/flutter-apk/app-release.apk) (`111.2MB`, pasca edit terakhir `privacy_audit_screen.dart`).
  - `./tools/check_apk_release.sh build/app/outputs/flutter-apk/app-release.apk`: **LULUS seluruh 6 kategori check** (tanpa `.env`, tanpa loopback di assets, izin `INTERNET`/`CAMERA`/`NFC` ada, tidak ada `usesCleartextTraffic`, bebas literal dummy DEX, bebas kebocoran private key PEM).

- **Komponen yang GAGAL (`K-NET` Live Public WebPKI TLS & WSS):**
  - **Uji Coba:** `caddy.service` dijalankan mengarah ke domain target di `/etc/caddy/Caddyfile`, lalu diuji resolusi DNS publik dan koneksi HTTPS ketat tanpa `-k`:
    - `curl -svI --max-time 8 --resolve api.qrypta.id:443:127.0.0.1 https://api.qrypta.id/api/v1/health`
  - **Hasil:** **GAGAL** — SSL handshake ditolak karena sertifikat yang diterima adalah `subject: CN=TRAEFIK DEFAULT CERT` (bukan CA publik dan `subjectAltName does not match hostname api.qrypta.id`).
  - **Tiga Akar Masalah Teknis yang Terverifikasi:**
    1. **Tidak Ada DNS Publik untuk Domain Target:** Seluruh domain (`api.qrypta.id`, `indexer.qrypta.id`, `explorer.qrypta.id`, `besu.qrypta.id`) tidak memiliki record DNS (`NXDOMAIN`). Log `journalctl -u caddy` mencatat Let's Encrypt gagal dengan `HTTP 400 urn:ietf:params:acme:error:dns - DNS problem: NXDOMAIN looking up A/AAAA`.
    2. **Topologi NAT Privat Tanpa Tunnel / Tailscale CertDomains:** VM berjalan pada IP privat `ens34: 10.91.128.104/24` (IP outbound NAT `103.24.56.35`), belum memiliki port-forwarding publik `:80/:443` atau `cloudflared` tunnel, dan `tailscale status --json` menunjukkan `CertDomains: None`.
    3. **Benturan DNAT K3s Traefik pada Port `:80` dan `:443` Host:** Aturan `iptables -t nat` untuk klaster K3s (`kube-system/traefik` dan `CNI-DN-... --dport 80/443 -> 10.42.0.84:80/443`, `KUBE-SERVICES -d 10.91.128.104 --dport 443 -> 10.42.0.79:8443`) mencegat koneksi lokal/LAN menuju `:80` dan `:443` sebelum mencapai listener Caddy di host. Service `caddy` telah dinonaktifkan kembali agar tidak menimbulkan loop retry ACME, sedangkan konfigurasi `Caddyfile` tetap dipertahankan.

---

## 3. Catatan Tindak Lanjut untuk Membuka Blokir `K-NET` Sebelum Fase 1 Eksternal

Agar APK `external_test.json` dan klien eksternal dapat lulus uji TLS + WSS Fase 1 tanpa fallback cleartext:
1. Tentukan salah satu jalur eksposur resmi (sesuai Opsi pada `K-NET` dokumen induk):
   - **Opsi Cloud/DNS:** Arahkan DNS A-record `*.qrypta.id` ke IP publik dengan port-forward `:80/:443`, lalu gunakan Traefik K3s Ingress atau matikan `kube-system/traefik` `hostPort` agar Caddy memegang penuh `:80/:443`; **atau**
   - **Opsi Cloudflare Tunnel (`cloudflared`):** Terminasi TLS publik pada edge Cloudflare yang meneruskan trafik internal ke `:3000`, `:4000`, `:3001`, dan `:8545` tanpa perlu mengubah port-forward router/K3s Traefik; **atau**
   - **Opsi Tailscale MagicDNS HTTPS (`tailscale cert` / `tailscale serve`):** Aktifkan fitur HTTPS Certificates pada admin console Tailnet sehingga `CertDomains` terisi untuk node `ganen-vm.tail46042b.ts.net`.
2. Setelah sertifikat WebPKI publik aktif, ulangi verifikasi `curl -sf https://api.<domain>/api/v1/health` (tanpa `-k`), uji handshake WSS ke `wss://api.<domain>/api/v1/ws/handshake`, dan sinkronkan URL di `qrypscan/.env` + `env/external_test.json` bila nama domain berubah.
