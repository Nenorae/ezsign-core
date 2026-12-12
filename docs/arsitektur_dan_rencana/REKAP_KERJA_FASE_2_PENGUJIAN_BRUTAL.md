# Rekap Kerja Fase 2 — Suite Uji Brutal Dari Luar Jaringan (`ezsign-core/test-e2e-brutal-external/`)

**Dokumen Rujukan:**
- [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md)
- [REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md)
- [REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md)

**Target Fase:** Fase 2 — Suite Uji Brutal Dari Luar Jaringan (Black-Box Real Internet / HTTPS & WSS, Zero Hardcoded Localhost)  
**Tanggal Eksekusi & Verifikasi Akhir:** 2026-12-11  
**Prinsip Evaluasi:** **Zero Fake-Pass** (tanpa `-k`/`--insecure`, tanpa `/etc/hosts` palsu, tanpa fallback `localhost`, dan tanpa menyamarkan kegagalan; seluruh target yang gagal dicatat **GAGAL** beserta bukti empiris dan akar masalahnya).

---

## 1. Ringkasan Eksekutif Status KPI Fase 2

### 1.1 Eksekusi Resmi Fase 2 (Target Publik `HTTPS`/`WSS` & Probe Eksternal)

Suite uji brutal eksternal telah dibangun di [test-e2e-brutal-external](file:///home/ganen/ezsign-core/test-e2e-brutal-external) dan dijalankan melalui [run_all_phase2.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/run_all_phase2.sh) terhadap endpoint publik resmi (`https://api.qrypta.id`, `wss://api.qrypta.id/api/v1/ws/handshake`, `https://indexer.qrypta.id/graphql`, `https://explorer.qrypta.id`, `https://besu.qrypta.id`, dan `EXTERNAL_PROBE_HOSTS=10.91.128.104,100.73.28.17,103.24.56.35`).

**Status Akhir Resmi Fase 2:** **GAGAL (`16 / 42` check lulus, `26` gagal, exit code `1`)** karena prasyarat Fase 0 KPI `0.6b` (**TLS CA Publik & WSS Live**) masih berstatus **GAGAL**, ditambah belum tersedianya mesin eksekusi di luar jaringan LAN/Tailscale.

| Skrip Target | Deskripsi KPI Fase 2 (Black-Box) | Status Resmi | Skor Check | Ringkasan Bukti Empiris / Akar Masalah Kegagalan |
| :--- | :--- | :---: | :---: | :--- |
| [01_ext_security_and_port_probe.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/01_ext_security_and_port_probe.sh) | Validasi sertifikat WebPKI TLS semua domain publik, CORS, WSS TLS, serta probe TCP negatif port internal (`5432,5672,15672,6379,8200`) & port backend (`3000,4000,3001,8545`) | **GAGAL** | `9 / 26` | Port internal `5432,5672,15672,6379,8200` tertutup pada seluruh target (`REFUSED` di `10.91.128.104` & `100.73.28.17`; `TIMEOUT` di `103.24.56.35`) dan seluruh port di `103.24.56.35` `TIMEOUT`. Namun resolusi DNS, TLS WebPKI, HTTPS, WSS, dan CORS untuk `*.qrypta.id` **GAGAL (`ENOTFOUND`)**; selain itu port `3000,4000,3001,8545` terdeteksi `OPEN` saat di-probe lokal ke IP interface host (`10.91.128.104` & `100.73.28.17`) karena di-bind ke `0.0.0.0`/`*` (routing kernel `dev lo`). |
| [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) | Uji brutal API publik (Web2 + Web3 EIP-712 + 5 serangan Web3 + malformed/oversized + duplicate `Idempotency-Key` 10x + rate-limit `429` + verifikasi black-box RPC & GraphQL) | **GAGAL** | `3 / 7` | Validasi URL target `HTTPS` non-loopback `3/3` lulus. Namun seluruh koneksi publik API/GraphQL/RPC gagal pada gerbang DNS/TLS (`getaddrinfo ENOTFOUND api.qrypta.id`, `indexer.qrypta.id`, `besu.qrypta.id`), sehingga pengujian E2E dibatalkan oleh gagalnya koneksi gerbang publik. |
| [03_ext_qrypta_handshake_flow.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js) | Simulasi mesin klien eksternal (`BTID` + `e-VOA` + `NMID` + `Dynamic QR secp256k1` + `POST/GET /verification/requests` + `WSS < 5s` + `Consent EIP-712` + `Revocation`) | **GAGAL** | `2 / 4` | Validasi URL target `HTTPS`/`WSS` non-loopback `2/2` lulus. Namun `GET https://api.qrypta.id/health` gagal (`getaddrinfo ENOTFOUND api.qrypta.id`), sehingga seluruh alur handshake eksternal tidak dapat dieksekusi lewat TLS publik. |
| [04_ext_qrypscan_explorer_audit.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js) | Audit QrypScan Frontend (`HTTPS`) & GraphQL publik: cek aset JS bebas `localhost`/`100.73.28.17`, SSR, query berat, dan akurasi `systemHealth` | **GAGAL** | `2 / 5` | Validasi URL target `HTTPS` non-loopback `2/2` lulus. Namun pengunduhan halaman explorer (`https://explorer.qrypta.id`) dan GraphQL (`https://indexer.qrypta.id/graphql`) gagal dengan `ENOTFOUND`. |

### 1.2 Audit Diagnostik Lapisan Origin (Non-Eksternal / Bukan Kelulusan Fase 2)

Untuk memverifikasi tidak adanya cacat logika pada skrip uji serta mengungkap cacat aplikasi yang tersembunyi di balik belum aktifnya DNS/TLS, skrip `02`, `03`, dan `04` juga dijalankan dalam mode **Diagnostik Lapisan Origin** ke `http://127.0.0.1:3000`, `ws://127.0.0.1:3000/api/v1/ws/handshake`, `http://127.0.0.1:4000/graphql`, `http://127.0.0.1:3001`, dan `http://127.0.0.1:8545` (hasil disimpan terpisah di [results_origin_diag](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results_origin_diag)).

- **Catatan Anti Fake-Pass:** Run diagnostik ini **bukan** kelulusan Fase 2; seluruh check `HTTPS/WSS non-loopback` pada run ini juga tetap gagal secara jujur, dan hasil resmi di [results](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results) tidak dimodifikasi.
- **Temuan Penting:** Run diagnostik berhasil membuktikan bahwa seluruh alur protokol Web2, Web3 EIP-712, oracle `ecrecover`, idempotensi 10x, handshake Qrypta dua arah `< 30 ms`, dan `BTID_REVOKE` on-chain berjalan bersih, namun **menemukan 2 cacat riil baru di sistem**:
  1. **Rate-limiting Fastify Middleware lumpuh secara efektif (`0/5300` HTTP `429`)** akibat bug parsing `.env` di [ezsign-ctl.sh](file:///home/ganen/ezsign-core/ezsign-ctl.sh#L56-L58) yang memangkas `RATE_LIMIT_WINDOW=1 minute` menjadi `"1"` (`1 ms`).
  2. **QrypScan Frontend `/contracts` crash HTTP `500` dan SSR `/blocks` & `/transactions` merender `0` data** karena [lib/api.js](file:///home/ganen/qrypscan/frontend/lib/api.js#L3-L11) memanggil `NEXT_PUBLIC_GRAPHQL_API_URL` (`https://indexer.qrypta.id/graphql`) dari proses SSR server tanpa endpoint internal serta [contracts.js](file:///home/ganen/qrypscan/frontend/pages/contracts.js#L92-L103) tidak memiliki `try/catch`.

---

## 2. Artifak Suite Uji Eksternal yang Dibangun

Seluruh skrip ditempatkan di [test-e2e-brutal-external](file:///home/ganen/ezsign-core/test-e2e-brutal-external) dan bersifat **murni black-box & portabel** (zero import ke `pg`, `amqplib`, `redis`, `.env` server, ataupun filesystem internal; zero hardcoded `localhost`/`127.0.0.1`):

- [_common_ext.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/_common_ext.js): Parser env/CLI (`EXTERNAL_API_URL`, `EXTERNAL_WS_URL`, `EXTERNAL_GRAPHQL_URL`, `EXTERNAL_EXPLORER_URL`, `EXTERNAL_RPC_URL`, `EXTERNAL_PROBE_HOSTS`), validator URL HTTPS/WSS non-loopback, inspektor sertifikat TLS WebPKI (`node:tls` dengan `rejectUnauthorized: true`), probe TCP port (`node:net`), helper HTTP/GraphQL/JSON-RPC, dekoder calldata `recordVerification` + `ecrecover` independen berbasis `ethers`, pembuat signature high-$s$, kalkulator metrik latensi & jitter (`jitterStdDevMs`), dan `TestReporter`.
- [01_ext_security_and_port_probe.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/01_ext_security_and_port_probe.sh): Audit DNS publik, sertifikat TLS CA + SAN match, status HTTPS/WSS, preflight CORS (`Access-Control-Allow-Origin` & `Idempotency-Key`), serta probe TCP negatif untuk port internal dan port backend mentah.
- [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js): Uji Web2 valid E2E, Web3 EIP-712 (5 dompet) + verifikasi oracle `ecrecover` murni lewat RPC + GraphQL, 5 serangan Web3, payload malformed/oversized, duplicate `Idempotency-Key` paralel 10x + conflict `409`, dan rate-limit burst menuju `429`.
- [03_ext_qrypta_handshake_flow.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js): Simulasi siklus lengkap klien eksternal Qrypta tanpa Flutter: `POST /credentials/btid` (+ idempotensi), `GET /immigration/evoa`, `POST /notifications/register-token`, `GET /merchants/resolve`, 2 koneksi WS (`wallet` & `sessionId`), QR dinamis bertanda tangan secp256k1 (+ uji negatif spoof/expired & anti-replay `409`), push `consent_request` `< 5s`, Consent Web3 EIP-712 + push `consent_approved` `< 5s`, dan Revocation `BTID_REVOKE` on-chain + terindeks di QrypScan.
- [04_ext_qrypscan_explorer_audit.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js): Uji seluruh halaman QrypScan Explorer (`/`, `/audits`, `/monitor`, `/blocks`, `/transactions`, `/contracts`, plus rute detail dinamis `/tx/:hash`, `/block/:num`, `/audit/:id`), audit seluruh JS chunk `_next/static/*.js`, stress query GraphQL berat (`latestAuditEvents(100)` + `transactionsPaginated(50)` + `blocksPaginated(20)` 10x paralel), dan cross-check akurasi `systemHealth` terhadap `eth_blockNumber`.
- [package.json](file:///home/ganen/ezsign-core/test-e2e-brutal-external/package.json) & [README.md](file:///home/ganen/ezsign-core/test-e2e-brutal-external/README.md): Manifest dependensi mandiri (`ethers`, `ws`) dan panduan eksekusi portabel di komputer terpisah (tinggal salin folder `test-e2e-brutal-external/` lalu `npm install && ./run_all_phase2.sh`).
- [run_all_phase2.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/run_all_phase2.sh): Runner berurutan untuk keempat suite Fase 2 dengan dukungan env var maupun argumen CLI (`--api-url`, `--ws-url`, `--graphql-url`, `--explorer-url`, `--rpc-url`, `--probe-hosts`).

---

## 3. Rincian Hasil Eksekusi Resmi Fase 2 (Black-Box Luar Jaringan)

**Rujukan hasil & log:** [official_phase2_run.log](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results/official_phase2_run.log) dan berkas JSON di [results](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results).

### 3.1 Audit Keamanan Permukaan Publik & Penutupan Port (`01_ext_security_and_port_probe.sh`) — **GAGAL (`9/26`)**

**Rujukan JSON:** [01_ext_security_and_port_probe.json](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results/01_ext_security_and_port_probe.json)

1. **Resolusi DNS, TLS WebPKI, HTTPS, WSS & CORS (`5 PASS, 15 FAIL`):**
   - Validasi sintaks & non-loopback untuk `https://api.qrypta.id`, `https://indexer.qrypta.id/graphql`, `https://explorer.qrypta.id`, `https://besu.qrypta.id`, dan `wss://api.qrypta.id/api/v1/ws/handshake`: **`5/5` PASS**.
   - Resolusi DNS publik (`dns.lookup`), sertifikat WebPKI TLS (`inspectTlsCertificate`), respons HTTPS live, WSS upgrade + heartbeat `ping->pong`, serta preflight CORS pada `api.qrypta.id` & `indexer.qrypta.id`: **`15/15` FAIL** dengan galat `DNS_FAIL=ENOTFOUND` / `getaddrinfo ENOTFOUND *.qrypta.id`.
   - **Verifikasi Infrastruktur Host (`ganen-vm`):**
     - `caddy.service` berstatus `inactive (dead)` (tidak dapat memperoleh sertifikat ACME untuk `*.qrypta.id` karena `NXDOMAIN` dan VM berada di balik NAT privat `10.91.128.104/24` -> IP keluar `103.24.56.35` tanpa port-forwarding `:80/:443`, tanpa `cloudflared`, dan `tailscale` berstatus `CertDomains: None`).
     - `k3s.service` berstatus `inactive (dead)`, dan koneksi ke `:80` serta `:443` pada loopback mengembalikan `Connection refused` (tidak ada reverse proxy TLS yang aktif).
2. **Probe TCP Negatif Port Internal (`5432, 5672, 15672, 6379, 8200`) — LULUS (`3/3` Host):**
   - Host `10.91.128.104` (LAN VM): `5/5` **`REFUSED`** (`ECONNREFUSED`).
   - Host `100.73.28.17` (Tailscale): `5/5` **`REFUSED`** (`ECONNREFUSED`).
   - Host `103.24.56.35` (IP publik NAT): `5/5` **`TIMEOUT`** (`No SYN-ACK within 2000ms`).
3. **Probe TCP Negatif Port Backend Langsung (`3000, 4000, 3001, 8545`) — PARSIAL (`1/3` Host LULUS, `2/3` GAGAL saat probe lokal ke IP sendiri):**
   - Host `103.24.56.35`: `4/4` **`TIMEOUT`** (LULUS).
   - Host `10.91.128.104` & `100.73.28.17`: `4/4` **`OPEN`** (GAGAL).
   - **Akar Masalah Teknis:** Proses aplikasi (`middleware` via `HOST=0.0.0.0` di [.env](file:///home/ganen/ezsign-core/.env#L5), `qrypscan/api` di [index.js](file:///home/ganen/qrypscan/api/src/index.js#L11), Next.js `:3001`, dan Besu `:8545`) melakukan socket binding pada `0.0.0.0`/`*` alih-alih `127.0.0.1`. Meski `ufw` aktif (`Default: deny incoming`) memblokir paket eksternal yang masuk melalui interface `ens34` / `tailscale0`, pengujian `ip route get 10.91.128.104` dan `ip route get 100.73.28.17` dari dalam host `ganen-vm` merutekan trafik melalui `dev lo` (yang diizinkan oleh aturan `Anywhere on lo ALLOW IN`). Untuk hardening penuh di balik Caddy, layanan `:3000`, `:4000`, `:3001`, dan `:8545` sebaiknya di-bind ke `127.0.0.1` dan tetap diuji dari mesin klien terpisah.

### 3.2 Suite `02`, `03`, dan `04` pada Target Resmi `https://*.qrypta.id` — **GAGAL**

- **[02_ext_web2_web3_torture.json](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results/02_ext_web2_web3_torture.json) (`3/7` PASS, `4` FAIL):** Gagal menyambung ke `https://api.qrypta.id/health`, `https://indexer.qrypta.id/graphql`, dan `https://besu.qrypta.id` (`getaddrinfo ENOTFOUND`).
- **[03_ext_qrypta_handshake_flow.json](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results/03_ext_qrypta_handshake_flow.json) (`2/4` PASS, `2` FAIL):** Gagal menyambung ke `https://api.qrypta.id/health` (`getaddrinfo ENOTFOUND api.qrypta.id`).
- **[04_ext_qrypscan_explorer_audit.json](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results/04_ext_qrypscan_explorer_audit.json) (`2/5` PASS, `3` FAIL):** Gagal mengunduh halaman dari `https://explorer.qrypta.id` dan kueri dari `https://indexer.qrypta.id/graphql` (`getaddrinfo ENOTFOUND`).

---

## 4. Rincian Audit Diagnostik Lapisan Origin (Black-Box Non-Eksternal)

**Rujukan hasil & log:** [origin_diag_run.log](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results_origin_diag/origin_diag_run.log), [04_rerun.log](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results_origin_diag/04_rerun.log), dan JSON di [results_origin_diag](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results_origin_diag).  
*(Sekali lagi ditegaskan: eksekusi ini memakai endpoint origin lokal `http://127.0.0.1:*` semata-mata untuk mengaudit perilaku fungsional di balik gerbang TLS; check HTTPS/WSS non-loopback tetap berstatus `FAIL`.)*

### 4.1 Diagnostik `02_ext_web2_web3_torture.js` — `11/15` PASS, `4` FAIL

1. **Check HTTPS non-loopback (`3/3` FAIL jujur):** Target origin menggunakan `http://127.0.0.1:*`.
2. **Konektivitas & Alur Web2 Valid (`LULUS`):**
   - `POST /api/v1/verify-identity` (`web2`) -> `HTTP 202` dalam `10.2 ms`.
   - Polling QrypScan GraphQL (`auditCacheByCorrelationId`) -> `CONFIRMED`, `txHash = 0xa1930cf4d22a7b99d11762f8b45d84e0b71951c48d7788dd9981d4784692baae`, receipt RPC `0x1`, dan event `LogSaved` terindeks di GraphQL (`auditEventsByTx`).
3. **Alur Web3 EIP-712 Autentik + Oracle Black-Box (`LULUS`):**
   - `5/5` dompet random diterima `202` (`min 22.51 | avg 27.59 | p50 27.71 | p95 28.54 | max 35.90 ms | jitterStdDev 4.78 ms`).
   - `5/5` terkonfirmasi di GraphQL (`CONFIRMED` + `LogSaved`) dan `5/5` dekode calldata `recordVerification` dari JSON-RPC membuktikan `ecrecover(digest, calldata.clientSignature) === walletKlien`.
4. **Serangan Web3 & Malformed/Oversized Payload (`LULUS`):**
   - `0x` (`400`), signer spoofing (`401`), high-$s$ (`400`), payload tampering (`400`), pemakaian sah tunggal (`202`), dan replay challenge (`401`).
   - Malformed JSON (`400`), invalid `client_type` schema (`400`), dan payload `~1.2 MB` (`413`).
5. **Duplicate `Idempotency-Key` Paralel 10x (`LULUS`):**
   - `10/10` permintaan paralel mengembalikan `HTTP 202` dengan tepat **`1` `correlation_id` unik** dan menghasilkan tepat **`1` transaksi on-chain** (`0xa1a77044d1ddbef7539d1992eccf1918878bf50fe4000193c1ae0d4594a4a954`).
   - Pengiriman ulang `Idempotency-Key` yang sama dengan payload berbeda ditolak **`HTTP 409`** (`IDEMPOTENCY_KEY_MISMATCH`).
6. **TEMUAN CACAT #1 — Rate-Limit Burst Test (`GAGAL`):**
   - **Hasil:** `sent=5300, 200=5300, 429=0, 5xx=0` (tidak pernah memicu `HTTP 429 RATE_LIMIT_EXCEEDED`).
   - **Bukti & Akar Masalah Teknis:**
     1. Berkas [.env](file:///home/ganen/ezsign-core/.env#L7-L8) mendefinisikan `RATE_LIMIT_MAX=5000` dan `RATE_LIMIT_WINDOW=1 minute` (tanpa tanda kutip).
     2. Skrip startup [ezsign-ctl.sh](file:///home/ganen/ezsign-core/ezsign-ctl.sh#L57) memuat `.env` melalui `export $(grep -v '^#' "$ENV_FILE" | xargs -d '\n' 2>/dev/null) || true`, yang memecah spasi sehingga variabel lingkungan proses middleware hidup (`PID 3117031`, terverifikasi di `/proc/3117031/environ`) terset menjadi **`RATE_LIMIT_WINDOW=1`**.
     3. Header respons langsung middleware `GET /health` memperlihatkan `x-ratelimit-limit: 5000`, `x-ratelimit-remaining: 4999`, **`x-ratelimit-reset: 1`**.
     4. Di [server.js](file:///home/ganen/ezsign-core/middleware/src/api/server.js#L68), `@fastify/rate-limit` mem-parsing `"1"` lewat `@lukeed/ms` (`parse("1") === 1`), sehingga jendela rate-limit bernilai **1 milidetik** (bukan 1 menit) dan terus-menerus reset setiap `1 ms` sehingga proteksi brute-force `429` tidak pernah aktif.

### 4.2 Diagnostik `03_ext_qrypta_handshake_flow.js` — `10/12` PASS, `2` FAIL

1. **Check HTTPS/WSS non-loopback (`2/2` FAIL jujur):** Target origin lokal `http://127.0.0.1:3000` & `ws://127.0.0.1:3000/api/v1/ws/handshake`.
2. **Seluruh Siklus Qrypta Tanpa Flutter (`10/10` checks fungsional LULUS):**
   - `POST /api/v1/credentials/btid` -> `201` (`BTID-2026-8282-3104`), replay dengan `Idempotency-Key` sama mengembalikan nomor BTID identik, wallet invalid ditolak `400`.
   - `GET /api/v1/immigration/evoa` -> `200` (`Tourist Visit Visa (B1)`), `POST /api/v1/notifications/register-token` -> `200`.
   - `GET /api/v1/merchants/resolve?nmid=ID1020000003311` -> `200` (`MCH-3311`), NMID palsu -> `404`.
   - Koneksi dua arah WebSocket `/api/v1/ws/handshake` (`ping` -> `pong`), Dynamic QR negatif (`spoof=401`, `expired=400`), `POST /api/v1/verification/requests` -> `201` dan push `consent_request` diterima klien turis dalam **`21.81 ms`** (`< 5.000 ms`), tercantum di `GET /api/v1/verification/requests?wallet=...`, serta replay nonce QR ditolak **`409 QR_NONCE_REPLAYED`**.
   - `BTID_CONSENT` Web3 EIP-712 -> `202`, push `consent_approved` diterima klien merchant dalam **`29.59 ms`** (`< 5.000 ms`), `GET /api/v1/verification/requests/:sessionId` otomatis berstatus `APPROVED` dengan `onChainTxHash = 0xfa4736e37a3ceff31568e614c69b5b8085bb9b3741a23e25c72cdf1737b66c7f`, receipt `0x1`, dekode calldata `ecrecover == touristWallet`, & `LogSaved` terindeks di QrypScan.
   - `BTID_REVOKE` Web3 EIP-712 -> `202`, transaksi on-chain `0x8a75d8d82a75fffdf215958f9e39c9ff98d8c6f7f73815dfbcb7c35eb5983d80` berstatus `0x1`, dekode calldata `ecrecover == touristWallet`, dan `LogSaved` terindeks di QrypScan.
   - Latensi HTTP rata-rata pada alur ini: `min 4.10 | avg 21.80 | p50 16.42 | p95 31.34 | max 51.24 ms`.

### 4.3 Diagnostik `04_ext_qrypscan_explorer_audit.js` — `7/11` PASS, `4` FAIL

1. **Check HTTPS non-loopback (`2/2` FAIL jujur).**
2. **TEMUAN CACAT #2 — Crash `/contracts` HTTP `500` & SSR Kosong di `/blocks` dan `/transactions` (`GAGAL`):**
   - `GET /`, `/audits`, `/monitor`, `/blocks`, `/transactions` -> `HTTP 200`, namun **`GET /contracts` -> `HTTP 500`**.
   - Pada SSR `/blocks` dan `/transactions`, `__NEXT_DATA__` mengembalikan **`totalCount = 0`** padahal GraphQL aktif memiliki `2.331` transaksi.
   - **Akar Masalah Teknis:**
     1. [lib/api.js](file:///home/ganen/qrypscan/frontend/lib/api.js#L3-L11) menggunakan `NEXT_PUBLIC_GRAPHQL_API_URL` (`https://indexer.qrypta.id/graphql`) baik untuk browser maupun proses server-side `getServerSideProps`, tanpa variabel internal SSR (`GRAPHQL_INTERNAL_URL`).
     2. [contracts.js](file:///home/ganen/qrypscan/frontend/pages/contracts.js#L92-L103) tidak membungkus `client.query(...)` dalam `try/catch`, sehingga kegagalan koneksi SSR langsung menjatuhkan halaman menjadi `HTTP 500`, sementara [blocks.js](file:///home/ganen/qrypscan/frontend/pages/blocks.js#L164-L170) dan [transactions.js](file:///home/ganen/qrypscan/frontend/pages/transactions.js#L134-L141) menangkap error lalu mengembalikan array kosong (`totalCount: 0`).
3. **Audit Bundle JS Next.js (`_next/static/*.js`) — LULUS (`13/13` Diunduh `200 OK`, `0` IP `100.73.28.17`, `activeLocal=[]`):**
   - `13/13` chunk JS terunduh bersih, `0` kemunculan `100.73.28.17`, `0` endpoint GraphQL/API ke `localhost:4000` atau `localhost:3000` (`activeLocal=[]`), dan bundle `_app` menanamkan `https://indexer.qrypta.id/graphql`.
   - String CLI panduan operator pada [ErrorInspectorDrawer.js](file:///home/ganen/qrypscan/frontend/components/monitor/ErrorInspectorDrawer.js#L28-L42) (`http://127.0.0.1` pada `monitor-8743b8c062c80a3c.js`) terklasifikasi sebagai `helpStrings` statis (bukan pemanggilan jaringan dari browser).
4. **Uji Query Berat GraphQL, Detail Dinamis, CORS Origin, & `systemHealth` (`LULUS`):**
   - `latestAuditEvents(100)` + `transactionsPaginated(50)` + `blocksPaginated(20)` + `auditStats` (1 warmup + 10 paralel): `0` error, `avg 253.77 | p50 282.87 | p95 349.17 | max 349.88 ms`.
   - Rute detail dinamis `/tx/:hash`, `/block/:num`, dan `/audit/:id`: `200, 200, 200`.
   - `systemHealth`: seluruh 6 layanan (`besu`, `vault`, `rabbitmq`, `redis`, `txWorker`, `middleware`) berstatus `UP`, `besu.blockHeight = 1930` cocok `100%` dengan RPC `eth_blockNumber = 1930`, `peerCount = 5`, `syncLag = 0`, `syncStatus = "SYNCED"`, `dlqCount = 0`.
   - Catatan observasi `pipelineSummary`: tercatat `confirmed: 2045`, `failed: 54`, dan `submitted: 92` (`stuck: 92`, akumulasi sisa dari uji beban sebelumnya/Fase 1), sedangkan seluruh transaksi uji diagnostik Fase 2 langsung mencapai `CONFIRMED`.
   - Verifikasi CORS preflight langsung ke origin `:3000` & `:4000` (`Origin: https://explorer.qrypta.id`): keduanya mengembalikan `HTTP 204` dengan `access-control-allow-origin: https://explorer.qrypta.id` (`:3000` mengizinkan `Idempotency-Key` dan `x-correlation-id`).

---

## 5. Daftar Blokir & Tindakan Korektif Wajib Sebelum Re-Run Fase 2 / Masuk Fase 3

Untuk membuat seluruh KPI Fase 2 lulus 100% secara jujur dari mesin eksternal:

1. **Aktifkan Infrastruktur DNS & WebPKI TLS + Mesin Eksekutor Luar Jaringan (Blokir Utama `0.6b` & Fase 2):**
   - Sediakan record DNS publik + ingress/tunnel TLS aktif (`Cloudflare Tunnel`, port-forward `:80/:443` + `Caddy`, atau `Tailscale MagicDNS HTTPS` dengan `CertDomains` aktif) untuk `api.*`, `indexer.*`, `explorer.*`, dan `besu.*`, lalu jalankan `./test-e2e-brutal-external/run_all_phase2.sh` **dari mesin terpisah di luar jaringan LAN/Tailscale**.
2. **Perbaiki Parsing `.env` di `ezsign-ctl.sh` (Menghidupkan Rate-Limiter `429`):**
   - Ganti baris `export $(grep -v '^#' "$ENV_FILE" | xargs -d '\n')` pada [ezsign-ctl.sh](file:///home/ganen/ezsign-core/ezsign-ctl.sh#L57) dengan parser `.env` yang aman terhadap spasi (mis. pemuatan via `node`/`dotenv` seperti di `seed_staging.sh` atau kutip `RATE_LIMIT_WINDOW="1 minute"`), lalu restart middleware agar `x-ratelimit-reset` kembali ke `60` detik dan burst `> 5000` memicu `HTTP 429`.
3. **Perbaiki SSR GraphQL & Error Handling di QrypScan Frontend:**
   - Pisahkan endpoint internal SSR (`GRAPHQL_INTERNAL_URL`, mis. `http://127.0.0.1:4000/graphql`) di [lib/api.js](file:///home/ganen/qrypscan/frontend/lib/api.js#L3-L11) saat `typeof window === "undefined"` agar SSR Next.js tidak gagal saat resolusi publik, serta tambahkan `try/catch` di [contracts.js](file:///home/ganen/qrypscan/frontend/pages/contracts.js#L92-L103) agar tidak melempar `HTTP 500`.
4. **Hardening Binding Port Backend (`HOST=127.0.0.1`) & Bersihkan Sisa Cacat Fase 1:**
   - Ubah socket binding `:3000`, `:4000`, `:3001`, dan `:8545` menjadi `127.0.0.1` setelah reverse proxy TLS (`caddy` / `cloudflared`) aktif, sehingga hanya `:443` yang terbuka pada interface eksternal.
   - Pastikan dua perbaikan Fase 1 (penolakan PII di `metadata` dan perbaikan `GapResolver` agar tidak menimpa tx aktif di mempool) juga diselesaikan sebelum uji beban/lapangan Fase 3.
