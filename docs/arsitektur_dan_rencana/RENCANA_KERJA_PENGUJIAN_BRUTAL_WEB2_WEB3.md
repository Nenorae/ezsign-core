# RENCANA KERJA: PENGUJIAN BRUTAL, JUJUR & REALISTIS EKOSISTEM EZSIGN × QRYPTA (DALAM SERVER & LUAR JARINGAN — WEB2 & WEB3)

**Ekosistem Target:** `ezsign-core` (Middleware, TX-Worker, Smart Contract) × `besu` (QBFT 6-Node) × `qrypscan` (Indexer, GraphQL API, Explorer) × `qrypta` (Flutter Tourist App & Merchant CLI)  
**Tanggal Penyusunan:** 10 Desember 2026  
**Status:** Rencana Kerja Siap Review (Belum Dieksekusi)  
**Prinsip Utama:** Zero Fake-Pass, Split-Horizon Testing (Internal White-Box vs External Black-Box), Strict Cryptographic Verification untuk Web2 & Web3, dan Pengujian Dunia Nyata.

---

## 1. Ringkasan Eksekutif & Diagnosis Forensik Jujur

Pengujian yang ada di komputer ini selama ini mayoritas berjalan **di dalam jaringan lokal (`localhost` / Tailscale `100.73.28.17`)** dan memiliki sejumlah ilusi kelulusan (*false pass*), khususnya pada **jalur klien Web3** dan **skenario operasional luar jaringan**:

| ID Temuan | Lokasi Kode / Infrastruktur | Kondisi Aktual Saat Ini (Temuan Forensik) | Dampak Jika Tidak Diperbaiki Sebelum Uji Brutal |
| :--- | :--- | :--- | :--- |
| **W3-01** | `ezsign-core/tx-worker/src/core/abiEncoder.js` (`ensureValidClientSignature`, baris 187–242) | Jika `clientSignature` tidak valid, bukan 65 byte (mis. `"0x"`), atau gagal `recoverAddress`, fungsi ini **diam-diam menggantinya dengan dompet virtual Web2** (`keccak256("ezsign:web2:client:" + userHash)`). | Payload Web3 yang cacat, palsu, atau kosong tetap sukses `status: 0x1` di blockchain (*silent fake-pass*). |
| **W3-02** | `ezsign-core/smartcontract/contracts/core/EzSignLoggingLogicV1.sol` (baris 319–321) | Kontrak hanya memanggil `SignatureValidator.recoverSigner(digest, clientSignature)` dan cek `!= address(0)`. `clientSigner` **tidak dicocokkan dengan alamat pengirim** dan tidak direkam di event `LogSaved`. | Tanda tangan 65 byte acak atau tanda tangan dengan domain EIP-712 salah tetap lolos di kurva secp256k1 menjadi address non-zero (`0x1` sukses palsu). |
| **W3-03** | `ezsign-core/middleware/src/service/logger_core.js` (baris 92) & `controller.js` (baris 30) | Validasi Web3 hanya mengecek `signature.trim().length > 0`. Tidak ada verifikasi panjang 65 byte, format hex, maupun `ecrecover == walletAddress`. | Klien yang mengirim `signature: "0x"`, string rusak, atau tanda tangan milik wallet orang lain (*spoofing*) tetap diterima `HTTP 202 ACCEPTED` ke `web3_ready_queue`. |
| **W3-04** | `qrypta/lib/src/core/services/blockchain/audit_dispatcher_service.dart` (baris 63, 177, 290) | Untuk audit Levy, QRIS, dan Penerbitan BTID, `qrypta` mengirim `client_type: "web3"` dengan **`signature: "0x"`**! | Secara kriptografi klien Web3 tidak menandatangani audit finansialnya; hanya lolos karena bug W3-01 di `abiEncoder.js`. |
| **W3-05** | `qrypta/.../verification_transaction_service.dart` (baris 133) vs `benchmark_bab3_komprehensif.js` (baris 174) | `qrypta` menandatangani JSON consent dengan EIP-191 `personal_sign`, sedangkan `benchmark_bab3` memakai domain fiktif `"ezSign Identity Registry"`. Kontrak `EzSignLoggingLogicV1` memakai domain `"EzSignLogging"` v`"1.0.0"` dengan `onChainNonce` & `expiryTimestamp` yang dibuat sepihak di `tx-worker`. | Tanda tangan Web3 klien tidak pernah selaras dengan digest EIP-712 kontrak; `test-e2e/run_all.sh` (`02`–`08`) hampir seluruhnya hanya menguji `client_type: "web2"`. |
| **W2-01** | `ezsign-core/.env` (`MOCK_EZSIGN_API=true`) & `ezsign_api.js` | `MOCK_EZSIGN_API=true` melewati panggilan HTTP verifikasi UUID ke `EZSIGN_API_URL` (`http://localhost:8000/api/v1/users/:uuid/verify`). | Jalur kegagalan Web2 external API (timeout 150ms, HTTP 404 UUID tidak valid, HTTP 500) belum pernah teruji dengan server HTTP sungguhan saat E2E berjalan. |
| **EXT-01** | Status proses & port `ganen-vm` saat ini | Besu 6-node (`:8545`/`:8546`), QrypScan API (`:4000`), dan Indexer **sedang mati** sejak 4 Des 2026 (`tx-worker.log` penuh `ECONNREFUSED 100.73.28.17:8545`). | Seluruh transaksi on-chain dan explorer saat ini tidak berjalan. |
| **EXT-02** | `ezsign-core/test-e2e/*.sh`, `benchmark_bab3_komprehensif.js`, `run_milestone4_chaos_tests.js` | Skrip meng-hardcode `127.0.0.1`/`localhost`, mengirim `SIGSTOP`/`SIGCONT` ke PID lokal, memanggil `redis-cli`/`psql` lokal, dan mengakses port internal (`5432`, `5672`, `6379`, `8200`). | Skrip uji server tidak layak dijalankan dari luar jaringan dan port internal berbahaya jika diekspos ke internet publik. |
| **EXT-03** | `qrypta/android/app/src/main/AndroidManifest.xml`, `config_validator.dart`, `qrypscan/frontend/lib/api.js` | `main/AndroidManifest.xml` tidak memasang `networkSecurityConfig` (APK release memblokir `http://` cleartext, termasuk `http://100.73.28.17`); belum ada reverse proxy TLS (`https://`/`wss://`); `qrypscan/frontend` masih menanam `NEXT_PUBLIC_GRAPHQL_API_URL=http://100.73.28.17:4000/graphql`. | Aplikasi HP release dan browser di luar jaringan gagal menghubungi backend jika tidak memakai domain TLS `https://`/`wss://` dan di-build ulang. |
| **INT-01** | `ezsign-core/middleware/src/api/controller.js` vs layanan `qrypta` | Endpoint `/merchants/resolve`, `/verification/requests`, `/ws/handshake`, `/notifications/register-token` yang dipanggil `qrypta` & `merchant_sim.dart` **belum ada** di middleware; `/credentials/btid` belum persisten ke DB `btid_credentials`. | Alur QRIS merchant (`E9`/`E10`), handshake QR dinamis (`E12`/`E13`), dan background push (`E16`) akan `404` saat uji end-to-end nyata. |
| **INT-02** | Reset Besu 25 Nov 2026 vs kontrak IDRT `0xF12b5dd4...` & `CHAIN_ID` | Besu lokal di-reset ke blok `#0` pada 25 Nov 2026 dan hanya me-redeploy `EzSignLogging*` (`Chain ID 1337`). Kontrak ERC-20 IDRT (`0xF12b5dd4...`) belum tentu ada di chain aktif, `seed_staging.sh` masih placeholder, dan `staging.json` memakai `CHAIN_ID=1338`. | Pembayaran Levy & QRIS (`E6`, `E9`) gagal atau kena `Chain ID mismatch` di `NetworkHealthService`. |

---

## 2. Keputusan Desain Sebelum Implementasi (Open Decisions)

Sebelum menulis kode perbaikan dan skrip pengujian, dua keputusan arsitektur berikut perlu ditetapkan (kolom **Rekomendasi** akan menjadi acuan default jika disetujui):

| Kode | Pertanyaan Arsitektur | Opsi A | Opsi B | Rekomendasi |
| :--- | :--- | :--- | :--- | :--- |
| **K-W3** | Bagaimana mekanisme validasi kriptografi klien Web3 agar jujur tanpa fallback palsu? | **Challenge–Sign EIP-712 Dua Tahap + Strict Verification:** Tambah endpoint `POST /api/v1/web3/challenge` (kembalikan `userHash`, `dataHash`, `nonce`, `expiryTimestamp`, `guarantor`, `chainId`, `verifyingContract` dan kunci challenge di Redis). Klien Web3 menandatangani digest EIP-712 persis milik `EzSignLoggingLogicV1` (`"EzSignLogging"`, `"1.0.0"`). Middleware & TX-Worker menolak keras jika `ecrecover != claimedWallet` dan menghapus fallback Web2 untuk `client_type='web3'`. | **Middleware Verifikasi EIP-191 + Bind Metadata:** Middleware memverifikasi `personal_sign` terhadap `claimedWallet` (menolak `0x`/spoofing), lalu menyimpan bukti `clientWallet` + `clientSignature` di `dataHash` sebelum TX-Worker menandatangani amplop kontrak. | **Opsi A** untuk integrasi Web3 murni & suite uji brutal (karena `ecrecover` di smart contract benar-benar memulihkan dompet klien), disertai endpoint verifikasi EIP-191 terpisah jika dibutuhkan untuk outbox offline `qrypta`. |
| **K-NET** | Bagaimana jalur jaringan yang dipakai saat pengujian dari luar jaringan? | **Reverse Proxy TLS Publik (`HTTPS`/`WSS`):** Domain publik (via Caddy/Nginx + DDNS/VPS atau Cloudflare Tunnel) memetakan `api.*` (`:3000`), `indexer.*` (`:4000`), `explorer.*` (`:3001`), dan `besu.*` (`:8545`). | **Tailscale VPN + Caddy TLS Internal:** Perangkat uji luar wajib mengaktifkan Tailscale menuju `100.73.28.17` di balik reverse proxy TLS agar APK release tetap aman tanpa cleartext HTTP. | **Opsi A** untuk pengujian dunia nyata sepenuhnya (4G/WiFi publik tanpa VPN). Opsi B boleh dipakai sebagai tahap perantara. |

---

## 3. Aturan Baku Pengujian Brutal & Jujur (Testing Charter)

Seluruh skrip baru dan modifikasi skrip lama wajib mematuhi 6 aturan ini:

1. **No Silent Fallback (Anti Fake-Pass):** Setiap skenario negatif (signature kosong `"0x"`, signature dompet salah, high-`s`, payload dimodifikasi, replay nonce, UUID ilegal, node RPC mati) **wajib ditolak sistem secara tegas** (HTTP `4xx`, status `FAILED` di DB, masuk DLQ, atau revert on-chain). Jika sistem tetap meloloskan ke `0x1`, test suite **wajib FAIL (exit code 1)**.
2. **Cryptographic Proof, Not Status-Only Proof:** Untuk Web3, sukses `HTTP 202` dan `receipt.status === '0x1'` **tidak cukup**. Oracle uji wajib memulihkan alamat signer (`ethers.recoverAddress`) dari calldata transaksi on-chain dan membandingkannya dengan alamat dompet klien pengirim.
3. **Pemisahan Tegas White-Box (Dalam Server) vs Black-Box (Luar Jaringan):**
   - Skrip **Dalam Server** boleh mengakses `127.0.0.1`, Redis, RabbitMQ, PostgreSQL, Vault, dan PID OS (untuk fault injection/chaos & audit nonce internal).
   - Skrip **Luar Jaringan** **dilarang** mengakses port internal (`5432`, `5672`, `6379`, `8200`), SSH, atau filesystem server. Skrip hanya berkomunikasi lewat URL publik (`HTTPS`/`WSS`) dan memvalidasi hasil melalui API publik, GraphQL, dan JSON-RPC Besu.
4. **Zero Hardcoded Localhost pada Skrip Luar:** Seluruh skrip uji eksternal membaca target dari env/argumen (`EXTERNAL_API_URL`, `EXTERNAL_GRAPHQL_URL`, `EXTERNAL_EXPLORER_URL`, `EXTERNAL_RPC_URL`).
5. **Uji Web2 Tanpa Mock Palsu:** Pengujian Web2 dalam server wajib menyertakan uji dengan `MOCK_EZSIGN_API=false` melawan server stub HTTP Web2 independen (menguji timeout 150ms, 404, 500, dan 200 OK nyata).
6. **Tidak Memanipulasi Data Pengujian:** Semua angka CSV, grafik, dan lembar L4 (`E1`–`E24`) harus berasal dari eksekusi nyata pasca-perbaikan.

---

## 4. Arsitektur Pengujian Dua Zona (Dalam Server vs Luar Jaringan)

```text
+-----------------------------------------------------------------------------------+
| ZONA 1: PENGUJIAN DALAM SERVER (White-Box, Chaos, & Internal Governance)          |
| Host: ganen-vm (Akses penuh ke localhost, /proc, Redis, RabbitMQ, Vault, Postgres)|
|-----------------------------------------------------------------------------------|
| • Smart Contract Hardhat Unit & Security Tests (92+ checks)                       |
| • Web2 Real HTTP Upstream Stub Test (MOCK_EZSIGN_API=false, timeout/404/500)      |
| • Brutal Web3 Crypto & Queue Governance Test (no-fallback, DLQ, anti-spoofing)    |
| • Mixed Web2+Web3 Concurrency Torture Test & Zero-Drift Nonce Audit               |
| • Chaos Fault Injection: Kill Validator Besu, Kill Vault, Kill Redis, Flood RMQ   |
| • DB 3-Layer Security Audit & AES-256-GCM Disaster Recovery Test                  |
+-----------------------------------------------------------------------------------+
                                        |
                       [ Reverse Proxy TLS (HTTPS / WSS) ]
                       Port Internal (5432,5672,6379,8200) DITUTUP
                                        |
+-----------------------------------------------------------------------------------+
| ZONA 2: PENGUJIAN LUAR JARINGAN (Black-Box Real Internet / 4G / WiFi Terpisah)    |
| Klien: Laptop/VM Eksternal + ≥2 HP Android NFC Fisik + ≥2 e-Paspor RI Fisik       |
|-----------------------------------------------------------------------------------|
| • External Security & Port-Closure Audit (pastikan port internal tertutup)        |
| • Brutal External API & Web3 Torture Test (rate limit, spoofing, replay, jitter)  |
| • External QrypScan Explorer & GraphQL Stress Test                                |
| • Qrypta APK Release + merchant_sim.dart Real-World L4 Test (E1–E18d + E19–E24)   |
| • Independent Cryptographic & On-Chain Oracle Verification (verify_tx & recover)  |
+-----------------------------------------------------------------------------------+
```

---

## 5. Rencana Kerja Bertahap (Milestone & Deliverables)

### FASE 0: Pemulihan Infrastruktur & Penambalan Celah Kritis (Prasyarat Mutlak)
**Target:** Ekosistem backend hidup penuh, bebas celah *silent fake-pass* Web3, dan siap melayani fitur nyata `qrypta`.

1. **Pemulihan Layanan & Konsistensi Chain:**
   - Jalankan [`ezsign-ctl.sh start`](file:///home/ganen/ezsign-core/ezsign-ctl.sh) (memastikan 6 node Besu aktif dan memulihkan koneksi TX-Worker dari `ECONNREFUSED`) serta [`qrypscan/start_services.sh`](file:///home/ganen/qrypscan/start_services.sh) (API `:4000` & Indexer aktif).
   - Verifikasi keberadaan kontrak `EzSignLoggingProxy` (`0x2E1f...Dd8`) via `verify-deployment.js --network besu`.
   - Deploy/verifikasi kontrak ERC-20 **IDRT (`GoldToken`)** pada chain Besu aktif (`CHAIN_ID=1337`) dan mutakhirkan [`qrypta/tools/seed_staging.sh`](file:///home/ganen/qrypta/tools/seed_staging.sh) agar benar-benar melakukan minting saldo IDRT ke wallet uji & registrasi merchant uji ke DB (bukan sekadar cetak teks).
   - Selaraskan `CHAIN_ID` pada konfigurasi lingkungan `qrypta` agar cocok dengan node Besu aktif.
2. **Eliminasi *Silent Fake-Pass* Web3 di `ezsign-core` & `qrypta`:**
   - **Di `tx-worker/src/core/abiEncoder.js`:** Hapus fallback dompet virtual Web2 untuk pesan bertipe `clientType === 'web3'`. Jika `clientType === 'web3'` dan `clientSignature` tidak memenuhi panjang 65 byte / invalid curve / gagal verifikasi EIP-712, **lempar error keras** (`VALIDATION_WEB3_SIG_INVALID`) agar masuk ke status `FAILED` dan DLQ — **dilarang** menimpa dengan tanda tangan virtual!
   - **Di `ezsign-core/middleware` (`controller.js`, `logger_core.js`):**
     - Tambahkan endpoint `POST /api/v1/web3/challenge` (mengeluarkan parameter EIP-712 + `nonce` & `expiry` sekali pakai yang disimpan sementara di Redis dengan TTL).
     - Pada `POST /api/v1/verify-identity` untuk `client_type === 'web3'`: validasi format hex 65-byte (`^0x[0-9a-fA-F]{130}$`), wajibkan `metadata.actorWallet` / `walletAddress`, pulihkan signer (`ethers.recoverAddress` / `verifyTypedData` terhadap challenge atau canonical payload), dan **tolak `HTTP 400`/`401`** jika signer tidak cocok atau challenge replay/expired.
   - **Di `qrypta` (`audit_dispatcher_service.dart` & `verification_transaction_service.dart`):**
     - Hapus seluruh pengiriman `'signature': '0x'` di `audit_dispatcher_service.dart`. Semua audit Web3 (`Levy`, `QRIS`, `BTID Issued`, `Consent`, `Revocation`) wajib meminta challenge / menandatangani payload dengan `EthPrivateKey` dompet turis.
3. **Implementasi Endpoint Backend `qrypta` yang Hilang di `ezsign-core/middleware`:**
   - Skema DB baru di schema `ezsign` (migrasi PostgreSQL): `btid_credentials`, `konsorsium_merchants`, `verification_requests`, dan `device_push_tokens`.
   - Implementasi route & controller nyata pada Fastify Middleware:
     - Persistensi `POST /api/v1/credentials/btid` ke `ezsign.btid_credentials` + proteksi `Idempotency-Key`.
     - `GET /api/v1/merchants/resolve?nmid=...` (lookup merchant konsorsium terverifikasi vs 404).
     - `POST /api/v1/verification/requests` & `GET /api/v1/verification/requests` (anti-replay `nonce` QR dinamis, verifikasi signature secp256k1 wisatawan, state `PENDING` → `APPROVED`/`REJECTED`).
     - WebSocket `/api/v1/ws/handshake` (push real-time request ke HP turis dan status ke `merchant_sim.dart`).
     - `POST /api/v1/notifications/register-token` (registrasi token push perangkat).
4. **Siapkan Gerbang Luar Jaringan (TLS & Build Ulang):**
   - Konfigurasi Reverse Proxy TLS (`Caddyfile` / `nginx` / Cloudflare Tunnel) dengan domain `HTTPS`/`WSS` ke `:3000`, `:4000`, `:3001`, dan `:8545`. Tambahkan bearer token/API key opsional atau pembatasan origin/IP rate limit pada endpoint sensitif, serta pastikan firewall (`ufw`) **menutup akses luar** ke `:5432`, `:5672`, `:15672`, `:6379`, dan `:8200`.
   - Perbarui `qrypscan/.env` dengan `NEXT_PUBLIC_GRAPHQL_API_URL=https://...` lalu jalankan `npm run build` ulang pada `qrypscan/frontend`.
   - Buat file konfigurasi `qrypta/env/external_test.json` (ber-TLS `https://` & `wss://`), lalu build APK rilis dan verifikasi via `tools/check_apk_release.sh`.

---

### FASE 1: Suite Uji Brutal Dalam Server (`ezsign-core/test-e2e-brutal-internal/`)
**Tujuan:** Menyiksa komponen backend, antrean, KMS, Redis, smart contract, dan basis data pada jalur Web2 maupun Web3 dari dalam server.

| Skrip Target yang Akan Dibuat | Fokus Pengujian Brutal | Kriteria Lulus Mutlak (Tanpa Fake-Pass) |
| :--- | :--- | :--- |
| `01_brutal_web2_upstream.js` | Uji jalur **Web2 nyata (`MOCK_EZSIGN_API=false`)** melawan HTTP server upstream stub lokal yang mensimulasikan: (a) 200 Valid, (b) 404 UUID tak terdaftar, (c) 500 Internal Error, (d) Latency > 250ms (memicu `ExternalAPIError` timeout), (e) Injeksi NIK/PII mentah di payload. | Timeout >200ms & 404/500 wajib ditolak (HTTP 4xx/5xx, tidak masuk antrean); 0 byte PII mentah di RabbitMQ/DB/Besu. |
| `02_brutal_web3_crypto_attacks.js` | Uji **8 vektor serangan Web3**: (1) `signature: "0x"` / kosong, (2) random 65-byte garbage, (3) **Signer Spoofing** (dompet B tanda tangani klaim dompet A), (4) **High-S Malleability** (`s > SECP256K1_HALF_ORDER`), (5) `v` invalid (`0`/`1`/`99`) & `r=0`, (6) **Payload Tampering** (ubah `docType`/metadata pasca-sign), (7) **Replay Attack** (kirim ulang signature & nonce challenge yang sama 5x), (8) **Expired Challenge/Timestamp**. Plus injeksi langsung payload Web3 cacat ke `web3_ready_queue` untuk menguji TX-Worker. | **100% serangan (8/8) ditolak tegas** (HTTP 400/401 di Middleware; masuk `FAILED` + DLQ di TX-Worker tanpa fallback virtual Web2). |
| `03_brutal_web3_eip712_e2e.js` | Uji **Web3 End-to-End Autentik**: 20 dompet Web3 independen meminta challenge EIP-712, menandatangani struct `VerificationPayload` (`EzSignLogging` v`1.0.0`) secara lokal, mengirim ke Middleware → `web3_ready_queue` → TX-Worker → Besu → QrypScan Indexer → GraphQL. | 20/20 mined `0x1`, event `LogSaved` terindeks di DB & GraphQL, dan **dekode calldata membuktikan `ecrecover(digest, calldata.clientSignature) === walletKlienAsli`** untuk 20/20 transaksi! |
| `04_brutal_mixed_load_and_race.js` | **Beban Campuran Brutal Web2 + Web3:** 1.000 request (500 Web2 + 500 Web3 EIP-712 sah) + 50 payload racun disuntikkan acak di tengah beban, konkurensi 50–100. | 1.000/1.000 valid mined `0x1`, 50/50 racun ditolak/terisolasi ke DLQ tanpa memblokir antrean (`prefetch=1`), **0 Nonce Drift** di 10 wallet pool. |
| `05_brutal_infra_chaos.sh` | **Chaos Engineering Dalam Server:** (a) Matikan 2 dari 6 validator Besu saat beban berjalan (uji konsensus tetap jalan), (b) Matikan node ke-3 (konsensus berhenti → cek Redis rollback tidak korup), (c) Restart paksa `tx-worker`, `vault`, dan `redis` di tengah antrean, lalu jalankan `GapResolver` & cek kesembuhan otomatis. | Setelah layanan dipulihkan, `0` pesan valid hilang, `0` transaksi ganda, `totalDrift === 0`, dan `qrypscan` mengejar ketertinggalan blok hingga `syncLag == 0`. |

---

### FASE 2: Suite Uji Brutal Dari Luar Jaringan (`ezsign-core/test-e2e-brutal-external/`)
**Tujuan:** Simulasi klien dunia nyata dari mesin terpisah di luar jaringan LAN/Tailscale, hanya mengandalkan URL publik `HTTPS`/`WSS`.

| Skrip Target yang Akan Dibuat | Fokus Pengujian dari Luar Jaringan | Kriteria Lulus Mutlak (Black-Box) |
| :--- | :--- | :--- |
| `01_ext_security_and_port_probe.sh` | Audit permukaan publik dari luar jaringan: verifikasi sertifikat TLS valid pada semua domain publik, cek header CORS, dan **uji negatif probe TCP** ke port internal (`5432`, `5672`, `15672`, `6379`, `8200`) pada IP/host target. | Seluruh endpoint TLS hijau; seluruh port internal **wajib TIMEOUT / REFUSED** dari luar jaringan. |
| `02_ext_web2_web3_torture.js` | Pengujian brutal API publik dari luar jaringan (menguji alur Web2 + Web3 EIP-712 valid + serangan spoofing/replay/tampering + payload malformed/oversized + duplicate `Idempotency-Key` paralel 10x + rate-limit burst melewati batas). Verifikasi hilir **murni black-box** lewat polling QrypScan GraphQL (`auditCacheByCorrelationId`, `auditEventsByTx`) dan Besu RPC publik (`eth_getTransactionReceipt`). | Serangan ditolak 4xx/429; duplikat idempoten tidak menciptakan record ganda; transaksi valid dikonfirmasi `0x1` di RPC publik & muncul di GraphQL, disertai pengukuran metrik latensi/jitter jaringan luar nyata. |
| `03_ext_qrypta_handshake_flow.js` | Simulasi mesin klien eksternal lengkap (`BTID issuance` + `e-VOA lookup` + `Merchant NMID resolve` + `Dynamic QR signed secp256k1` + `POST/GET /verification/requests` + koneksi WebSocket `wss://.../ws/handshake` + `Consent Web3 EIP-712` + `Revocation`) lintas jaringan luar tanpa memakai aplikasi Flutter. | Seluruh siklus handshake dua arah selesai end-to-end, pesan WS diterima < 5 detik, replay QR dinamis ditolak, revocation tercatat on-chain, dan terindeks di QrypScan. |
| `04_ext_qrypscan_explorer_audit.js` | Pengujian QrypScan Frontend (`HTTPS`) & GraphQL publik dari luar jaringan: cek tidak ada asset/JS yang masih memanggil `localhost` atau `100.73.28.17`, uji query berat `latestAuditEvents` / `transactionsPaginated`, dan cek akurasi monitoring health pipeline. | 0 request gagal ke IP internal, seluruh halaman explorer & portal audit merespons 200 OK, GraphQL latency terukur bersih. |

---

### FASE 3: Uji Brutal Lapangan Perangkat Fisik `qrypta` (`L4 Real-World Outside Network`)
**Tujuan:** Menguji aplikasi Android rilis `qrypta` di HP fisik pada jaringan luar (4G / WiFi luar) bersama `tools/merchant_sim/merchant_sim.dart` dan oracle verifikasi independen.

1. **Eksekusi Skenario Dasar `E1`–`E18d`** pada [`L4_E2E_TEST_SHEET.md`](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md) melalui jaringan luar (HTTPS/WSS), memakai minimal **2 HP Android NFC** & **≥ 2 e-Paspor RI fisik**, termasuk skenario negatif NFC (`E18b` salah 1 digit MRZ, `E18c` salah paspor, `E18d` kartu diangkat di ~40% `DG2`), QRIS EMVCo (`E9`–`E11`), dan skenario server dimatikan (`E7`, `E15`).
2. **Penambahan 6 Skenario Brutal Lapangan (`E19`–`E24`) ke Lembar L4:**
   - **E19 (Double-Tap & Concurrent ERC-20 Payment):** Lakukan 2 pembayaran IDRT berturut-turut dengan cepat dari HP → pastikan `TxStateMachine` menjaga nonce EVM dompet turis tetap urut tanpa error `nonce too low` atau saldo terpotong ganda.
   - **E20 (Network Switch 4G ↔ WiFi & Drop Tengah Jalan):** Putus/pindah jaringan tepat saat WebSocket handshake aktif atau saat polling receipt pembayaran Levy/QRIS → kill & buka ulang app → verifikasi `RealtimeChannelService` reconnect + `TxRecoveryService` memulihkan receipt asli dari Besu.
   - **E21 (Dynamic QR Replay, Expiry >45s & Tampering):** Pindai QR yang sama dua kali atau ubah 1 karakter payload JSON di `merchant_sim.dart` → terminal & server wajib menolak keras.
   - **E22 (Audit Kriptografi Web3 Lintas-Lapis via Oracle):** Jalankan skrip oracle `verify_tx.sh` + `verify_web3_signature.js` untuk `txHash` dari Consent, Levy, QRIS, dan BTID Issuance → buktikan secara matematis bahwa signature berasal dari alamat dompet HP turis, bukan dompet virtual Web2.
   - **E23 (Insufficient IDRT Balance & Chain Mismatch):** Uji transfer melebihi saldo IDRT di HP → wajib gagal sebelum/saat simulasi transaksi tanpa kuitansi palsu.
   - **E24 (Outbox Flood & Idempotent Recovery):** Lakukan 5 aksi audit/revocation saat mode pesawat aktif → nyalakan data seluler luar → pastikan `OutboxWorker` menyinkronkan ke server dengan `Idempotency-Key` tanpa duplikat baris di `ezsign.audit_log_cache`.

---

### FASE 4: Otomasi Rekonsiliasi Tabel, Grafik & Dokumentasi Empiris Terbaru
**Tujuan:** Memperbarui seluruh bank data CSV, grafik, dan laporan presentasi agar mencerminkan data **realistis pasca-uji** (Dalam Server vs Luar Jaringan, Web2 vs Web3).

1. **Skrip Agregasi & Pembaruan CSV/Grafik (`scripts/benchmark_komprehensif_v2.js` & `scripts/generate_visuals_v2.py`):**
   - Menggabungkan hasil Zona 1 (Internal) dan Zona 2 (External Network), serta memisahkan secara eksplisit metrik **Web2 vs Web3**.
   - Menghasilkan dataset CSV & grafik PNG baru:
     - **Grafik Komparasi Jaringan:** Latensi & throughput Internal vs External Real Network (p50, p95, p99, jitter).
     - **Grafik Keamanan & Kepatuhan Web3:** Matriks ketahanan terhadap 8 jenis serangan kriptografi (100% penolakan spoofing, replay, tampering, `"0x"`, high-`s`).
     - **Grafik Stabilitas Multi-Klien:** Nonce drift 10 worker pool & recovery time pasca-chaos fault injection.
2. **Pembaruan Status Gerbang Rilis:**
   - Mengisi bukti nyata (`txHash`, screenshot, output oracle, timestamp, perangkat) ke [`L4_E2E_TEST_SHEET.md`](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md) dan mengevaluasi ulang [`REALITY_GATE_STATUS.md`](file:///home/ganen/qrypta/docs/work/REALITY_GATE_STATUS.md).

---

## 6. Urutan Eksekusi yang Disarankan

1. **Konfirmasi Keputusan Arsitektur (`K-W3` dan `K-NET`)** + penyediaan domain/tunnel TLS luar jaringan dan perangkat fisik (2 HP Android NFC + 2 e-Paspor RI).
2. **Eksekusi Fase 0** (Hidupkan Besu/QrypScan, deploy/mint IDRT, hapus fallback Web3 palsu, tambah endpoint Web3 challenge & Qrypta middleware, pasang TLS & rebuild APK/Frontend).
3. **Eksekusi Fase 1** (Uji brutal dalam server: Web2 real upstream, serangan Web3, EIP-712 E2E, beban campuran, dan chaos node/KMS/DB).
4. **Eksekusi Fase 2** (Uji brutal dari komputer di luar jaringan via HTTPS/WSS + audit penutupan port internal).
5. **Eksekusi Fase 3** (Uji lapangan HP Android `E1`–`E24` via 4G/WiFi luar + verifikasi oracle on-chain).
6. **Eksekusi Fase 4** (Generate ulang tabel CSV, grafik komparasi Web2 vs Web3 & Internal vs External, serta tutup Reality Gate).
