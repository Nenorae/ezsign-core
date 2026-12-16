# Rekap Kerja Fase A & Fase B — Remediasi Backend, Pengerasan Suite Produksi, & Konsolidasi Pengujian (`ezsign-core` × `qrypscan`)

**Dokumen Rujukan:**
- [REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md](./REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md)
- [RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md](./RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md)
- [REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md](./REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md)
- [ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md](../arsitektur_dan_panduan/ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md)

**Target Kerja:** Fase A (Perbaikan Backend `ezsign-core` di `ganen-vm` + Verifikasi Edge) dan Fase B (Pengerasan Suite Eksternal, Pembersihan Bundle Frontend QrypScan, Penambahan Unit/Contract Test, & Konsolidasi/Penghapusan 21 Skrip Legacy).  
**Tanggal Eksekusi & Verifikasi:** `2026-12-15` (`11:55Z` – `12:27Z` / `18:55` – `19:27 WIB`)  
**Host Pelaksana:** `ganen-vm` (Linux, Node.js `v22.22.1`, Hardhat `^2.22.0`, Hyperledger Besu `26.8.1` 6-node QBFT, Cloudflare Tunnel `cloudflared` aktif ke `*.nenorae.my.id`)  
**Prinsip Evaluasi:** **Zero Fake-Pass** — seluruh pengujian dieksekusi langsung terhadap layanan aktif tanpa bypass, tanpa mock palsu pada pengujian integrasi/produksi, serta seluruh keterbatasan eksternal (mis. HSTS Cloudflare Dashboard dan rute IPv6 klien) dicatat secara eksplisit apa adanya.

---

## 1. Ringkasan Eksekutif Status Penyelesaian Fase A & Fase B

Seluruh target implementasi kode pada **Fase A** (Backend `ezsign-core`) dan **Fase B** (`test-e2e-brutal-external`, `qrypscan/frontend`, `smartcontract/test`, `tests/unit`, `tests/internal`, pembersihan 21 skrip usang) telah diselesaikan dan lolos verifikasi empiris **100%**:

| Kategori / Suite Verifikasi | Target / Komponen | Status | Skor Check | Ringkasan Bukti Empiris |
| :--- | :--- | :---: | :---: | :--- |
| **Unit Test Node (`npm run test:unit`)** | [tests/unit/](../../tests/unit) (`crypto`, `piiGuard`, `rateLimitServer`, `gapResolver`) | **LULUS** | `13 / 13` | Seluruh uji kripto EIP-712/EIP-191/HMAC, deteksi PII rekursif, HTTP `429` + isolasi IP + bypass loopback `/health`, serta guard mempool `GapResolver` lulus `0` fail (`~929 ms`). |
| **Unit Test Kontrak (`npm run test:contracts`)** | [smartcontract/test/](../../smartcontract/test) (`01..06` + `07-GoldToken.test.js`) | **LULUS** | `107 / 107` | Test `ProxyAdmin` terpisah pada `04-EzSignLoggingLogicV1.test.js` (`MaxBatchSizeUpdated` + revert guard) dan 12 unit test `GoldToken.sol` lulus penuh (`6s`). |
| **Verifikasi Deployment On-Chain (`--network besu`)** | [hardhat.config.js](../../smartcontract/hardhat.config.js) via `https://besu.nenorae.my.id` | **LULUS** | `12 / 12` | `verify-deployment.js --network besu` menembak RPC Cloudflare publik dan memverifikasi versi `1.0.0`, `maxBatchSize=50`, proxy & modul tidak pause. |
| **Suite Produksi Eksternal (`run_all_phase2.sh`)** | [test-e2e-brutal-external/results_post_ab/](../../test-e2e-brutal-external/results_post_ab) | **LULUS** | `69 / 69` | `01`: `27/27` (`IPv6` dicatat jujur `SKIP/UNVERIFIED` tanpa fake-pass); `02`: `18/18` (`[2F]` **`429=168, 5xx=0`** + EIP-191 + 9 vektor serangan + PII `400`); `03`: `13/13` (lulus langsung tanpa cooldown eksternal + `REJECTED` WS `<5s`); `04`: `11/11` (`helpStrings=[]`, `6/6 UP`). |
| **Audit Internal — Web2 Upstream & Zero-PII** | [01_web2_upstream_and_pii.js](../../tests/internal/01_web2_upstream_and_pii.js) | **LULUS** | `17 / 17` | `(e2)` & nested array PII di `metadata` ditolak tegas **`HTTP 400 VALIDATION_PII_FORBIDDEN`** (`0` byte ke RabbitMQ/DB); idempoten `identity_mappings` & `MOCK_EZSIGN_API=false` lulus penuh. |
| **Audit Internal — Beban Campuran 1.000 Tx** | [02_mixed_load_and_race.js](../../tests/internal/02_mixed_load_and_race.js) | **LULUS** | `9 / 9` | **`1.000 / 1.000` `CONFIRMED`** & mined `0x1` (naik dari `954/1000` di Fase 1), **`gapResolverEmptyTxInjections = 0`** (turun dari `46`), `0` error `nonce too low`, `25/25` calldata oracle, `25/25` queue poison -> DLQ, `totalDrift = 0`. |
| **Audit Internal — Chaos Engineering** | [03_infra_chaos.sh](../../tests/internal/03_infra_chaos.sh) | **LULUS** | `13 / 13` | `4/6` validator lanjut, `3/6` halt aman (`totalDrift=0`), pulih `6/6` (`3/3` mined), `SIGKILL` `tx-worker` + `vault` + restart `redis` (`20/20` selamat), `GapResolver` `+7 -> 0`, QrypScan `syncLag=0`. |
| **Audit Internal — Worker Nonce Recovery** | [04_worker_nonce_recovery.js](../../tests/internal/04_worker_nonce_recovery.js) | **LULUS** | `20 / 20` | Atomik Redis +/- + underflow guard + 100 concurrent ops + `reset-nonce.js` via `https://besu.nenorae.my.id` + rollback/timeout/`nonce too low` + EIP-155 empty tx, `totalDrift = 0`. |
| **Audit Internal — Database Hardening** | [05_db_hardening.js](../../tests/internal/05_db_hardening.js) | **LULUS** | `6 / 6` | Pool `43/100` (`43.0% <= 60%`), backup AES-256-GCM + dry-run restore (`2377` mappings + `2450` cache = `100%` match), stuck alert `CRITICAL`, hypertable compression aktif (`6` chunks), `.env.example` konsisten. |
| **A.4.1 Edge HSTS (Cloudflare Dashboard)** | Domain `nenorae.my.id` (eksternal VM) | **PENDING AKSI MANUAL DASHBOARD** | — | Header `Strict-Transport-Security` masih belum muncul (`hsts=missing`) karena pengaktifan *Edge Certificates -> HSTS* berada di Dashboard Cloudflare pemilik domain (tidak ada API token zona di VM). |

---

## 2. Detail Teknis Pekerjaan Fase A — Remediasi Backend & Edge

### 2.1 A.1 Perbaikan Rate-Limiter & Proxy IP di Fastify (`F2-01`, `F2-02`)

**Berkas diubah:** [middleware/src/api/server.js](../../middleware/src/api/server.js#L10-L150)

1. **`trustProxy: true` ([server.js:35-36](../../middleware/src/api/server.js#L35-L36)):**
   Menambahkan `trustProxy: options.trustProxy ?? true` pada instansiasi `Fastify({...})` agar `request.ip` membaca header proxy (`x-forwarded-for`) dari `cloudflared` alih-alih selalu melihat IP koneksi TCP loopback `127.0.0.1`.
2. **Pemisahan Bucket Kuota Per IP Klien (`keyGenerator` — [server.js:10-24](../../middleware/src/api/server.js#L10-L24)):**
   Menambahkan helper `getRateLimitClientIp(request)` dengan prioritas pembacaan berurutan:
   - `request.headers['cf-connecting-ip']` (IP klien asli yang disuntikkan edge Cloudflare)
   - Elemen pertama `request.headers['x-forwarded-for']` (mendukung tipe `string` maupun `string[]`)
   - Fallback ke `request.ip || request.socket?.remoteAddress || 'unknown'`
   Dengan demikian, burst rate-limit dari satu IP eksternal tidak lagi menghabiskan kuota IP pengguna atau layanan lain.
3. **Pengecualian Monitoring Kesehatan Internal (`allowList` — [server.js:26-37](../../middleware/src/api/server.js#L26-L37)):**
   Menambahkan helper `isInternalLoopbackHealthCheck(request)`:
   - Hanya mengizinkan bypass rate-limit jika `pathOnly === '/health'`, header `cf-connecting-ip` dan `x-forwarded-for` **keduanya absen**, dan `request.ip` atau `request.socket?.remoteAddress` merupakan loopback (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`).
   - Dampak: probe internal `qrypscan/api` (`http://127.0.0.1:3000/health`) dan `ezsign-ctl.sh` tetap menerima `HTTP 200` saat API dibanjiri klien luar, sedangkan `GET https://api.nenorae.my.id/health` via Cloudflare tetap membawa header `cf-connecting-ip`/`x-forwarded-for` sehingga uji `[2F]` tetap terkena rate-limit.
4. **Perbaikan Status Code `429` pada `errorResponseBuilder` & `setErrorHandler` ([server.js:90-143](../../middleware/src/api/server.js#L90-L143)):**
   - Di `@fastify/rate-limit@11.2.0` ([index.js:375](../../node_modules/@fastify/rate-limit/index.js#L375)), plugin melakukan `throw params.errorResponseBuilder(req, respCtx)`. Sebelumnya objek kembalian tidak memiliki `statusCode`, sehingga Fastify meneruskannya ke `setErrorHandler` dengan `error.statusCode === undefined` dan jatuh ke `HTTP 500`.
   - Kini `errorResponseBuilder` menyertakan `statusCode: context.statusCode || 429` bersama payload `{ statusCode, success: false, error: { code: context.ban ? 'RATE_LIMIT_BANNED' : 'RATE_LIMIT_EXCEEDED', message: ... }, correlation_id: request.id }`.
   - Pada `setErrorHandler`, cabang `error.statusCode === 429` dan cabang `4xx` mempertahankan `error.error?.code` dan `error.error?.message` agar pesan terstruktur dari `errorResponseBuilder` tidak hilang menjadi `undefined`.

---

### 2.2 A.2 Penolakan PII Rekursif di Dalam `metadata` (`F1-01`)

**Berkas baru:** [shared/piiGuard.js](../../shared/piiGuard.js#L1-L127)  
**Berkas diubah:** [middleware/src/api/controller.js](../../middleware/src/api/controller.js#L8-L315) & [middleware/src/service/logger_core.js](../../middleware/src/service/logger_core.js#L13-L465)

1. **Modul Bersama `shared/piiGuard.js`:**
   - Mendefinisikan `PiiValidationError` (`statusCode: 400`, `code: 'VALIDATION_PII_FORBIDDEN'`, `isClientError: true`).
   - Melakukan inspeksi rekursif (`findPiiInMetadata`) terhadap nested object dan array (dilengkapi `WeakSet` anti-circular reference):
     - **Pemeriksaan Key Terlarang (Case-Insensitive & Normalisasi Alfanumerik `normalizeKey`):** Menolak key `nik`, `identitynumber`, `fullname`, `passportnumber`, `noktp`, `ktpnumber`, `nopaspor`, `nomorpaspor`, `dob`, `dateofbirth`, `address`, `homeaddress`, `streetaddress`, `phone`, `phonenumber`, `mobilephone`, `email`, `emailaddress` (menangkap varian `fullName`, `full_name`, `identity_number`, `passport_number`, `dateOfBirth`, dsb.).
     - **Pemeriksaan Pola Nilai 16-Digit NIK (`/\b\d{16}\b/`):** Menolak string bernilai PII 16-digit di balik key netral (mis. `{ note: "Pemegang 3275998877660002" }`), sambil secara aman mengecualikan literal hex EVM `^0x[0-9a-fA-F]+$` (`txHash`, `canonicalDigest`, `actorWallet`).
   - **Kompatibilitas Penuh dengan `qrypta` & Suite Uji:** Seluruh key non-PII (`actor`, `actorWallet`, `actorRef`, `walletAddress`, `org`, `role`, `action`, `purpose`, `record`, `result`, `sharedAttributesCount`, `attributeKeys`, `canonicalDigest`, `auditRef`, `amount`, `txHash`, `merchantId`, `itemDescription`, `privacyGuarantee`, `liveness`, `zone`, `flow`, `idx`, `test`) tetap diizinkan tanpa hambatan.
2. **Integrasi Berlapis (Gateway + Service Layer):**
   - **Gerbang HTTP (`controller.js`):** Memanggil `piiGuard.assertNoPiiInMetadata(...)` di `handleWeb3Challenge`, di `handleVerifyIdentity` (sebelum `acquireIdempotencyLock` agar permintaan PII langsung gagal `400` tanpa mengunci tabel idempotensi/DB), dan di `handleVerifyEip191` (juga sebelum `acquireIdempotencyLock`), serta mengenali `PiiValidationError` pada `isClientError(err)`.
   - **Defense-in-Depth (`logger_core.js`):** Memanggil `piiGuard.assertNoPiiInMetadata(...)` di awal `issueWeb3Challenge`, `process`, dan `processEip191OfflineAudit` sebelum penulisan Redis/PostgreSQL atau penerbitan ke RabbitMQ.

---

### 2.3 A.3 Perbaikan Logika Mempool di `GapResolver` (`F1-02`)

**Berkas diubah:** [tx-worker/src/services/besu.js](../../tx-worker/src/services/besu.js#L71-L140) & [tx-worker/src/jobs/gapResolver.js](../../tx-worker/src/jobs/gapResolver.js#L8-L209)

1. **Inspeksi Mempool Opsional dengan Fallback Aman (`besu.js`):**
   - Menambahkan `getTxPoolStatusForAddress(address)` yang mencoba memanggil `txpool_besuTransactions` lalu `txpool_content`.
   - Verifikasi empiris ke Besu `26.8.1` (`besu/node5/config-node5.toml` mengaktifkan `rpc-http-api=["ETH","NET","QBFT","WEB3"]`) mengonfirmasi bahwa node mengembalikan `{"code":-32604,"message":"Method not enabled"}`. Helper menangani hal tersebut secara sunyi dan mengembalikan `null` sehingga `GapResolver` beralih ke analisis deterministik `latest` vs `pending` vs `redisNonce`.
2. **Eliminasi Overwrite Mempool pada `GapResolver.checkAndResolve` (`gapResolver.js`):**
   - **Kasus 1 (`redisNonce < rpcNonce`):** Tetap menyelaraskan Redis ke `Math.max(rpcNonce, pendingNonce)` (`action: 'resync_behind'`).
   - **Kasus 2 (`(redisNonce - rpcNonce) > threshold`):**
     - **Fail-closed saat query `'pending'` gagal:** Jika lookup `eth_getTransactionCount(..., 'pending')` gagal, fungsi mengembalikan `{ resolved: false, action: 'pending_query_failed' }` tanpa menyuntikkan transaksi.
     - **Healthy Backlog Guard (`pendingNonce >= redisNonce`):** Seluruh nonce `[rpcNonce .. redisNonce - 1]` sudah berurutan sehat di mempool dan hanya menunggu giliran blok QBFT Besu (`blockperiodseconds = 10`, `gasLimit = 0x47b760`). `GapResolver` menghapus kandidat suspect dan mengembalikan `{ resolved: false, action: 'mempool_healthy_backlog', rpcNonce, pendingNonce, redisNonce }`.
     - **Deteksi Phantom Drift (`pendingNonce === rpcNonce`):** Jika `txPool` tidak melaporkan transaksi `queued` di atas `rpcNonce`, mempool kosong sehingga Redis disinkronkan ke `rpcNonce` (`action: 'resync_drift'`, menjaga perilaku Chaos `5C.4` & `04_worker_nonce_recovery.js`).
     - **Target Gap Presisi (`missingNonce = pendingNonce`):** Jika `rpcNonce < pendingNonce < redisNonce`, nonce `[rpcNonce .. pendingNonce - 1]` dipastikan sehat di mempool sehingga **tidak pernah** disentuh/ditimpa; kandidat lubang nonce hanyalah `missingNonce = pendingNonce`.
     - **Konfirmasi Lintas Siklus (`suspectGaps` / `gapConfirmationMs = 55000`):** Tanpa `TXPOOL` RPC, kandidat gap di `pendingNonce` wajib teramati macet minimal 2 siklus berturut-turut (`>= 55s`) sebelum `inject_empty_tx` dieksekusi, mencegah race condition dengan transaksi yang baru melakukan `HINCRBY` di Redis dan sedang ditandatangani Vault.

---

### 2.4 A.4 Restart Layanan & Status Edge Cloudflare (`F2-03`)

1. Seluruh proses `ezsign-core` (6 node Besu QBFT, Vault KMS unsealed, Fastify Middleware, TX-Worker) dan `qrypscan` (`api`, `frontend`, `indexer`) telah direstart dan berjalan di unit `systemd --user` (`ezsign-stack.service`) sehingga tetap aktif independen lintas sesi shell.
2. **Catatan Transparan Edge HSTS (`F2-03`):**
   Verifikasi `curl -sI https://api.nenorae.my.id/health` pada `12:05:33Z` menunjukkan Cloudflare Edge mengembalikan `HTTP/2 200` tanpa header `strict-transport-security` (`hsts=missing` di skrip `01`). Karena pengaktifan **HSTS** berada di panel **Cloudflare Dashboard (`nenorae.my.id` → SSL/TLS → Edge Certificates → HTTP Strict Transport Security)** dan VM `ganen-vm` hanya menyimpan kredensial tunnel (`cloudflared`), pengaturan HSTS ini menunggu eksekusi manual oleh pemilik domain pada Dashboard Cloudflare.

---

## 3. Detail Teknis Pekerjaan Fase B — Pengerasan Suite, Frontend Cleanup, & Konsolidasi Test

### 3.1 B.1 Penutupan Blind Spot Suite Produksi Eksternal ([test-e2e-brutal-external/](../../test-e2e-brutal-external))

1. **[01_ext_security_and_port_probe.sh](../../test-e2e-brutal-external/01_ext_security_and_port_probe.sh#L229-L315) (`TST-01`):**
   - Memisahkan evaluasi probe TCP menggunakan `net.isIPv4(host)` vs `net.isIPv6(host)`:
     - Target IPv4 (`104.21.69.182`, `172.67.211.124`, `103.24.56.35`) wajib berstatus `TIMEOUT` atau `REFUSED` (`BLOCKED/ENETUNREACH` gagal) serta wajib ada minimal 1 target IPv4 terukur.
     - Target IPv6 (`2606:4700:...`) yang seluruh portnya mengembalikan `BLOCKED` (`ENETUNREACH`) **tidak lagi dihitung `[PASS]` palsu**: dicatat ke stdout `[SKIP/UNVERIFIED]` dan metrik `ipv6ProbeStatus[host].status = "SKIP/UNVERIFIED (Client lacks IPv6 route)"` (atau gagal keras bila `REQUIRE_IPV6_PROBE=true`).
2. **[04_ext_qrypscan_explorer_audit.js](../../test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js#L298-L330) (`TST-02`):**
   - Check `systemHealth` kini mengekstrak seluruh layanan yang berstatus `!== 'UP'` beserta pesan error-nya ke dalam field `detail` (`down=[service:STATUS(error)]` atau `down=none`).
3. **[02_ext_web2_web3_torture.js](../../test-e2e-brutal-external/02_ext_web2_web3_torture.js#L159-L640) & [_common_ext.js](../../test-e2e-brutal-external/_common_ext.js#L339-L359) (`TST-03`):**
   - `WEB3_COUNT` kini dikonfigurasi via env `EXTERNAL_WEB3_COUNT` (default `5`).
   - Menyerap vektor serangan unik dari skrip lama `02_brutal_web3_crypto_attacks.js`: random 65-byte garbage (raw & low-s), `v=0/1/99`, `r=0`, expired challenge (`ttlSeconds=1` + tunggu `2.2s`), dan 5x parallel replay race dengan 5 `Idempotency-Key` berbeda (`1x 202` + `4x 401`).
   - Menambahkan verifikasi penolakan PII di `metadata` pada `[2D]` (`400 VALIDATION_PII_FORBIDDEN`).
   - Menambahkan sub-uji **`[2G]` `POST /api/v1/web3/verify-eip191`** menggunakan helper `canonicalJsonStringify` portabel di `_common_ext.js`: verifikasi signature valid (`200 EIP191_VERIFIED`), signer spoofing (`401`), payload tampering (`400`), dan invalid signature `'0x'` (`400`).
4. **[03_ext_qrypta_handshake_flow.js](../../test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js#L476-L545) (`TST-03`):**
   - Menambahkan skenario negatif **`[3G]` Penolakan Verification Request**: membuat sesi QR kedua (`ext-sess-rej-*`), mengirim `POST /api/v1/verification/requests/:sessionId/respond` dengan `{ status: "REJECTED" }`, memverifikasi respons `HTTP 200`, pesan WS `consent_rejected` diterima di `rejectMerchantWs` `< 5 detik`, serta status akhir di `GET /verification/requests/:sessionId` menjadi `REJECTED`.

### 3.2 B.2 Pembersihan String Diagnostik Loopback di QrypScan Frontend (`FE-01`)

- **Berkas diubah:** `/home/ganen/qrypscan/frontend/components/monitor/ErrorInspectorDrawer.js` (`L25-L44`)
- Mengganti literal `http://127.0.0.1:8200`, `http://127.0.0.1:8545`, dan `ws://127.0.0.1:8546` pada `ERROR_STAGE_HINTS` menjadi placeholder env-aware (`${VAULT_ADDR:-<VAULT_INTERNAL_URL>}/v1/sys/health`, `${BESU_RPC_URL:-https://besu.nenorae.my.id}`, `BESU_WS_URL`).
- Rebuild Next.js (`NEXT_PUBLIC_GRAPHQL_API_URL="https://indexer.nenorae.my.id/graphql" npm run build`) di `/home/ganen/qrypscan/frontend`, terverifikasi `0` kemunculan `127.0.0.1` pada `.next/static/` dan `helpStrings=[]` pada audit eksternal `04`.

### 3.3 B.3 Penambahan Unit Test, Kontrak, & Konsolidasi Suite (`TST-04`)

1. **Smart Contract (`smartcontract/`):**
   - [hardhat.config.js:40-50](../../smartcontract/hardhat.config.js#L40-L50): Jaringan `besu` mengutamakan `EXTERNAL_RPC_URL` atau `BESU_RPC_URL` non-loopback dengan fallback default `"https://besu.nenorae.my.id"` (sementara `besu_local` tetap untuk RPC lokal `127.0.0.1:8545`).
   - [04-EzSignLoggingLogicV1.test.js:419-448](../../smartcontract/test/04-EzSignLoggingLogicV1.test.js#L419-L448): Menghapus test kosong dan menggantinya dengan 2 test nyata menggunakan `ProxyAdmin` terpisah (`changeAdmin(worker2)`), menguji `setMaxBatchSize(100)` beserta event `MaxBatchSizeUpdated` dan revert `EZL_NotAdmin` / `EZL_BatchTooLarge`.
   - [06-Security.test.js](../../smartcontract/test/06-Security.test.js): Menghapus blok duplikat `Nonce Domain Separation` yang sudah tercakup di `02-NonceRegistry.test.js`.
   - [07-GoldToken.test.js](../../smartcontract/test/07-GoldToken.test.js) *(baru)*: 12 unit test untuk `GoldToken.sol` (deploy supply >0 & 0, `mint` `onlyOwner` + zero-address revert, `transfer` + `GT_InsufficientBalance`, `approve`/`transferFrom` + infinite allowance `MaxUint256` + `GT_InsufficientAllowance`, `transferOwnership`).
2. **Unit Test Node Murni (`tests/unit/`):**
   - [crypto.test.js](../../tests/unit/crypto.test.js): 6 test untuk `middleware/src/utils/crypto.js` & `shared/web3Crypto.js` (`generateUserHash`, `generateSimulatedSignature`, canonical JSON/hash, strict ECDSA `0x`/`v=0,1,99`/`r=0`/`s=0`/`high-s`, EIP-712 & EIP-191 sign/verify/anti-spoof, `extractClaimedWallet`).
   - [piiGuard.test.js](../../tests/unit/piiGuard.test.js): 3 test memvalidasi blokir key PII rekursif (object/array), blokir 16-digit NIK, dan izin penuh metadata resmi Qrypta.
   - [rateLimitServer.test.js](../../tests/unit/rateLimitServer.test.js): Uji in-process Fastify `buildServer` membuktikan status `429 RATE_LIMIT_EXCEEDED`, pemisahan bucket per `cf-connecting-ip`, dan pengecualian probe `/health` loopback internal.
   - [gapResolver.test.js](../../tests/unit/gapResolver.test.js): 3 unit test membuktikan `mempool_healthy_backlog`, `resync_drift`, dan injeksi tepat di `missingNonce = pendingNonce` (bukan `rpcNonce`).
3. **Konsolidasi Audit Internal (`tests/internal/`):**
   - [_common.js](../../tests/internal/_common.js) & [_chaos_helper.js](../../tests/internal/_chaos_helper.js): URL default API, Besu RPC, dan GraphQL kini mengarah ke `https://api.nenorae.my.id`, `https://besu.nenorae.my.id`, dan `https://indexer.nenorae.my.id/graphql`.
   - [01_web2_upstream_and_pii.js](../../tests/internal/01_web2_upstream_and_pii.js): Menyerap idempoten upsert `identity_mappings` dan menegakkan penolakan ketat `400 VALIDATION_PII_FORBIDDEN` untuk PII di `metadata`.
   - [02_mixed_load_and_race.js](../../tests/internal/02_mixed_load_and_race.js): Menyerap 4 vektor racun `DirectQueue` (`0x`, spoofing, high-s, expired) dan menegaskan `gapResolverEmptyTxInjections === 0`.
   - [03_infra_chaos.sh](../../tests/internal/03_infra_chaos.sh): Dimigrasikan dari `05_brutal_infra_chaos.sh` dengan perbaikan `setsid -f` agar tidak menahan FD pipe saat dijalankan via runner/tee.
   - [04_worker_nonce_recovery.js](../../tests/internal/04_worker_nonce_recovery.js): Dimigrasikan dari `test_milestone_3_rigorous.js` mengarah ke `https://besu.nenorae.my.id`, lengkap dengan pre-flight idle queue check dan penutupan pool bersih (`dbService.close()`).
   - [05_db_hardening.js](../../tests/internal/05_db_hardening.js): Dimigrasikan dari `test_m4_hardening.js` dengan resolusi path relatif ke root repo.
   - [run_internal_audit.sh](../../tests/internal/run_internal_audit.sh): Runner terpadu audit internal (`--skip-chaos` opsional).
4. **Arsip & Penghapusan 21 Berkas Legacy:**
   - 7 dokumen historis `test-e2e/*.md|*.txt` diarsipkan ke [docs/archive/legacy-test-e2e/](../../docs/archive/legacy-test-e2e), dan 6 JSON bukti Fase 1 diarsipkan ke [docs/archive/fase1-results/](../../docs/archive/fase1-results).
   - Dihapus bersih: seluruh 17 skrip di `test-e2e/` (setelah migrasi `test_m4_hardening.js` & `test_milestone_3_rigorous.js`), `scripts/benchmark_bab3_komprehensif.js`, `scripts/simulasi_live_onchain_web2_web3.js`, serta `test-e2e-brutal-internal/02_brutal_web3_crypto_attacks.js` & `03_brutal_web3_eip712_e2e.js` (beserta struktur direktori lama `test-e2e/` dan `test-e2e-brutal-internal/`).
   - [package.json](../../package.json#L6-L15), [README.md](../../README.md), dan [docs/README.md](../../docs/README.md) diperbarui dengan script `test`, `test:unit`, `test:contracts`, `test:prod`, dan `test:internal`.

---

## 4. Rekapitulasi Metrik Empiris Pasca-Perbaikan (`2026-12-15`)

### 4.1 Suite Eksternal Black-Box (`test-e2e-brutal-external/results_post_ab/`)

- **Rujukan Log:** [phase2_post_ab.log](../../test-e2e-brutal-external/results_post_ab/phase2_post_ab.log)
- **Skrip `01` (`27/27 LULUS`):**
  - TLSv1.3 Let's Encrypt valid s.d. `Mar 11 07:33:36 2027 GMT` pada 4 subdomain, WSS ping-pong `236.92 ms`, CORS `204` (`Idempotency-Key` diizinkan).
  - IPv4 `104.21.69.182`, `172.67.211.124`, `103.24.56.35`: seluruh port `5432,5672,15672,6379,8200` dan `3000,4000,3001,8545` berstatus `TIMEOUT`.
  - IPv6 `2606:4700:...`: `SKIP/UNVERIFIED (Client lacks IPv6 route)` (`ENETUNREACH` pada jaringan VM penguji, tidak diberi `[PASS]` palsu).
- **Skrip `02` (`18/18 LULUS`):**
  - `[2A]` Web2 `129.01 ms`, `CONFIRMED`, `0x1`, `LogSaved` (`tx=0x3cb8e21df161fb14c638078fc197c3f03185c193da1d32197e7e130ea80aeb22`).
  - `[2B]` Web3 5 dompet: `min 166.21 | avg 233.74 | p50 201.58 | p95 289.11 | max 343.08 ms | jitter 70.48 ms`, `5/5 CONFIRMED`, `5/5` oracle calldata `ecrecover`.
  - `[2C]` 9 vektor serangan Web3 (`0x=400`, `spoof=401`, `highS=400`, `tamper=400`, `once=202`, `replay=401`, `garbage_raw=400`, `garbage_lows=401`, `v=0/1/99=400`, `r=0=400`, `expired=401`, `5x parallel race: 1x 202, 4x 401`).
  - `[2D]` `malJson=400`, `malSchema=400`, `oversized=413`, `pii=400/VALIDATION_PII_FORBIDDEN`.
  - `[2E]` Idempotency 10x: `10/10 202`, `uniqueCorr=1`, `tx=0x6f37bb23e74f67c3b1a48e161dac78e4f03ef4874719fdab2d5a29ee59f488bf`, `conflict=409`.
  - `[2G]` `/api/v1/web3/verify-eip191`: `ok=200/EIP191_VERIFIED`, `spoof=401`, `tamper=400`, `badSig=400`.
  - `[2F]` Rate-limit burst: **`sent=5113, 200=4945, 429=168, 5xx=0`** (cooldown `16s` pulih ke `200`).
- **Skrip `03` (`13/13 LULUS`, langsung setelah `02`):**
  - `BTID-2026-7765-2834`, `wsPushLatency=83.08 ms`, `wsApproveLatency=77.22 ms`, `wsRejectLatency=116.97 ms`, HTTP `avg 92.6 ms` (`p95 119.76 ms`), `BTID_CONSENT` (`tx=0x63a55b83bbd5468a8b6694c93352d050a7635a6aef7e8f4bb4703a34f0d4de0d`), `BTID_REVOKE` (`tx=0xc7d9d0458aa7d15d0e0f5b9e35755797683f9f1db499233d76fbf14ee9514499`), dan `[3G]` `REJECTED` (`200`, `dbStatus=REJECTED`).
- **Skrip `04` (`11/11 LULUS`):**
  - `6/6` rute `200`, `14/14` JS chunks bersih (`helpStrings=[]`, `activeLocal=[]`, `chunk100=0`), GraphQL berat (`count=12`) `min 88.16 | avg 416.22 | p50 468.41 | p95 529.01 | max 570 ms`, `systemHealth` `6/6 UP` (`besu=2295/rpc=2295`, `peers=5`, `syncLag=0`, `down=none`), `pipelineSummary` `confirmed=31, stuck=0, avgDurationMs=7117`.

### 4.2 Audit Beban Campuran 1.000 Tx & Chaos Internal (`tests/internal/results/`)

- **`02_mixed_load_and_race.js` (`9/9 LULUS`, durasi end-to-end `497.516 s`):**
  - Dispatch `1.000` valid + `25` HTTP poison + `25` queue poison dalam `8.453 ms` (`121.26 req/s`).
  - Latensi Web2 `/verify-identity`: `min 98.21 | avg 223.12 | p50 170.81 | p95 624.48 | p99 901.53 | max 1125.64 ms`.
  - Latensi Web3 penuh (challenge + sign + verify): `min 303.07 | avg 724.87 | p50 596.7 | p95 1457.4 | p99 1497.74 | max 1635.31 ms`.
  - Ketuntasan on-chain: **`1.000 / 1.000` `CONFIRMED` & `0x1`**, **`gapResolverEmptyTxInjections = 0`**, `nonceTooLowCount = 0`, `25/25` calldata oracle, `25/25` queue poison masuk DLQ, `totalDrift = 0`.
- **`03_infra_chaos.sh` (`13/13 LULUS`, durasi `2m30s`):**
  - `5A`: `4/6` Besu aktif -> `10/10` mined (`block 2354 -> 2355`), `0` duplikat.
  - `5B`: `3/6` Besu aktif -> konsensus halt aman (`block 2355 -> 2355`, `totalDrift = 0`) -> pulih `6/6` -> `3/3` mined.
  - `5C`: `SIGKILL` `tx-worker` + `vault` & restart `redis-server` di tengah antrean -> `20/20` `CONFIRMED`, `GapResolver` menyembuhkan drift `+7 -> 0` (`resync_drift`), QrypScan `syncLag=0` (`blockHeight=2357`, `peerCount=5`).

---

## 5. Tindak Lanjut di Luar Cakupan Fase A & B

1. **Manual Cloudflare Dashboard (`A.4.1` / `F2-03`):** Aktifkan *HTTP Strict Transport Security (HSTS)* pada zona `nenorae.my.id` (`SSL/TLS -> Edge Certificates -> HSTS`, `Max Age >= 6 months`, `Include subdomains = ON`), lalu verifikasi dengan `curl -sI https://api.nenorae.my.id/health | grep -i strict-transport-security`.
2. **Verifikasi Ulang dari Laptop Eksternal + IPv6 (Fase D.1):** Jalankan `./run_all_phase2.sh --probe-hosts 103.24.56.35` dari laptop luar jaringan (`sinen`, dengan `tailscale down`) serta uji probe port pada koneksi dual-stack IPv6 agar status IPv6 dapat terukur tanpa `ENETUNREACH`.
3. **Fase C, D.2, & E (`qrypta` Android):** Lanjutkan perbaikan P0/P1/P2 pada repo `qrypta`, rebuild APK rilis, uji lapangan perangkat fisik `E1`–`E24`, dan regenerasi dataset komprehensif di `docs/data_pengujian/`.
