# DOKUMENTASI TEKNIS LENGKAP DAN LOG PERUBAHAN MIDDLEWARE (LOGGING BACKEND API)
**Sistem Pencatatan Audit Asinkron & Gateway Konsorsium Qrypta (`ezsign-core`)**

**Pembaruan Terakhir:** `2026-12-16` *(mencakup integrasi modul bersama `shared/`, Two-Step EIP-712 Challenge–Sign & EIP-191 Offline Audit, Qrypta Backend APIs, migrasi `002_qrypta_backend_tables.sql`, hardening rate-limiter Cloudflare `HTTP 429`, serta konsolidasi suite pengujian `tests/unit/`, `tests/internal/`, & `test-e2e-brutal-external/`)*

---

## 1. Ringkasan Eksekutif & Arsitektur Sistem

Komponen **Middleware (Logging Backend API)** beroperasi pada lapisan **Web2 Core Domain** di dalam arsitektur `ezsign-core`. Middleware bertindak sebagai API Gateway Fastify v5 + WebSocket Hub yang melayani:
1. **Gerbang Audit Identitas Web2 & Web3 (`POST /api/v1/verify-identity`, `POST /api/v1/web3/challenge`, `POST /api/v1/web3/verify-eip191`):**
   - **Klien Web2:** Menyuntikkan tanda tangan simulasi server-side dan mempublikasikan payload ke `web2_pending_signature_queue`.
   - **Klien Web3 (Two-Step EIP-712 Challenge–Sign):** Menerbitkan challenge acak 128-bit dari Redis (`POST /api/v1/web3/challenge`), memverifikasi kesesuaian digest EIP-712 (`EzSignLogging` v`1.0.0`, `chainId: 1337`), validitas ECDSA ketat (`v ∈ {27, 28}`, EIP-2 low-$s$), anti-tampering canonical `dataHash`, dan anti-replay atomik sebelum meneruskannya ke `web3_ready_queue`.
   - **Atestasi Offline EIP-191:** Memvalidasi payload outbox offline yang ditandatangani `personal_sign` (`POST /api/v1/web3/verify-eip191`) dan mencatatnya di `ezsign.audit_log_cache` dengan `status = 'EIP191_VERIFIED'` dan `target_queue = 'offline_eip191_attested'`.
2. **Penegakan Zero-PII & Proteksi Rekursif (`shared/piiGuard.js`):**
   - Menghasilkan `userHash` pseudonim berbasis HMAC-SHA256 serta menolak mentah payload yang menyelipkan key/nilai PII (termasuk NIK 16 digit) di dalam `metadata` (`HTTP 400 VALIDATION_PII_FORBIDDEN`), baik di gerbang HTTP (`controller.js`) maupun service layer (`logger_core.js`).
3. **Gateway Backend Aplikasi Qrypta (`BTID`, `e-VOA`, Merchant Resolver, Handshake QR + WebSocket, & Push Token):**
   - Menyediakan endpoint penerbitan `BTID`, lookup imigrasi, resolusi merchant konsorsium (`ezsign.konsorsium_merchants`), handshake verification request dengan validasi signature QR dinamis + anti-replay Redis, push real-time via WebSocket (`/api/v1/ws/handshake`), dan registrasi FCM token.
4. **Hardening Edge Proxy & Rate Limiter (`server.js`):**
   - Mengenali IP klien nyata di balik Cloudflare Tunnel melalui `trustProxy: true` dan `cf-connecting-ip`, memisahkan kuota rate-limit per klien, mengecualikan hanya probe `/health` loopback internal, dan mengembalikan `HTTP 429 RATE_LIMIT_EXCEEDED` secara deterministik.

---

## 2. Modul Bersama (`shared/`)

Tiga modul di direktori root `/home/ganen/ezsign-core/shared/` digunakan bersama oleh `middleware/` dan `tx-worker/`:

### 2.1 `shared/web3Crypto.js`
Utilitas kriptografi EIP-712, EIP-191, canonical hashing, dan sanitasi signature ECDSA ketat:
- **Fungsi Kanonikal & Hash:** `canonicalizeValue`, `canonicalJsonStringify`, `normalizeBytes32`, `stripTransientChallengeMetadata`, `computeCanonicalDataHash({ userHash, docType, timestamp, metadata })`.
- **Komputasi EIP-712:** `buildEip712Domain`, `computeDomainSeparator`, `hashVerificationPayload`, `computeVerificationDigest` (menggunakan `DOMAIN_TYPEHASH` & `VERIFICATION_TYPEHASH` yang identik dengan `SignatureValidator.sol`).
- **Validasi ECDSA Ketat (`parseAndValidateStrictEcdsaSignature`):** Melempar `Web3SignatureValidationError` (`VALIDATION_WEB3_SIG_INVALID`, HTTP `400`) jika panjang bukan 65 byte (`0x` + 130 hex), `v !== 27 && v !== 28`, $r = 0 \lor r \ge N$, atau $s = 0 \lor s > N/2$ (EIP-2 low-$s$).
- **Verifikasi Signer & Anti-Spoofing:** `recoverStrictDigestSigner`, `verifyStrictEip712Signature`, `verifyStrictEip191Signature` (mengembalikan `401 VALIDATION_WEB3_SIGNER_MISMATCH` jika hasil `ecrecover` berbeda dari `expectedWallet`), dan `extractClaimedWallet`.

### 2.2 `shared/piiGuard.js`
Penjaga privasi Zero-PII rekursif terhadap `metadata`:
- **`FORBIDDEN_PII_KEYS` (18 key terlarang setelah normalisasi alfanumerik huruf kecil `normalizeKey`):** `nik`, `identitynumber`, `fullname`, `passportnumber`, `noktp`, `ktpnumber`, `nopaspor`, `nomorpaspor`, `dob`, `dateofbirth`, `address`, `homeaddress`, `streetaddress`, `phone`, `phonenumber`, `mobilephone`, `email`, `emailaddress`.
- **`NIK_16_DIGIT_REGEX` (`/\b\d{16}\b/`):** Menolak string 16-digit NIK di balik key netral, dengan pengecualian aman bagi string hex EVM (`^0x[0-9a-fA-F]+$`).
- **Inspeksi Rekursif (`findPiiInMetadata` & `assertNoPiiInMetadata`):** Menelusuri nested object dan array dengan proteksi circular reference (`WeakSet`). Melempar `PiiValidationError` (`statusCode: 400`, `code: 'VALIDATION_PII_FORBIDDEN'`). Tetap mengizinkan key resmi Qrypta (`actor`, `actorWallet`, `actorRef`, `walletAddress`, `canonicalDigest`, `merchantId`, `auditRef`, dsb.).

### 2.3 `shared/errorStages.js`
Konstanta `Object.freeze` untuk pelacakan tahap kegagalan lintas layanan (ditulis ke `ezsign.audit_log_cache.error_stage` dan dibaca dashboard `/monitor` QrypScan):
- `MIDDLEWARE_DB_WRITE`, `MIDDLEWARE_RMQ_PUBLISH`, `WORKER_REDIS_NONCE`, `WORKER_VAULT_SIGN`, `WORKER_BESU_RPC`, `WORKER_ABI_ENCODE`, `INDEXER_SYNC_ERROR`.

---

## 3. Struktur Direktori & Log Perubahan Berkas (`middleware/`)

```text
middleware/
├── index.js                              # Orkestrator Startup (Fail-Fast DB/RMQ/Redis) + Graceful Shutdown
├── package.json                          # Konfigurasi paket CommonJS
├── DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md
└── src/
    ├── api/
    │   ├── server.js                     # Fastify v5 + trustProxy + CORS + Rate-Limit (cf-connecting-ip/429) + Error Handler
    │   ├── controller.js                 # Validasi Ajv, piiGuard, Idempotency Lock, & 10 Endpoint HTTP (+ alias)
    │   └── ws_handshake.js               # HandshakeWebSocketHub (/api/v1/ws/handshake & /ws/handshake)
    ├── broker/
    │   └── rabbitmq.js                   # RabbitMQBroker (Channel Reuse, durable queues, DLX ezsign.dlx + DLQ bindings)
    ├── repository/
    │   ├── database.js                   # DatabaseRepository (pg.Pool + ensureSchema 7 tabel ezsign + idempotency lock)
    │   ├── redis_store.js                # MiddlewareRedisStore (Web3 challenge TTL & anti-replay nonce NX)
    │   └── ezsign_api.js                 # EzsignApiRepository (verifyUUID timeout 100-200ms)
    ├── service/
    │   └── logger_core.js                # LoggerCoreService (issueWeb3Challenge, process, processEip191OfflineAudit)
    └── utils/
        ├── config.js                     # Pemuat .env absolut & Pino logger dengan redaksi field sensitif
        ├── crypto.js                     # generateUserHash (HMAC-SHA256) & generateSimulatedSignature (Web2)
        └── errors.js                     # Hierarki AppError (ValidationFailError, ExternalAPIError, DatabaseError, dll.)
```

---

## 4. Peta Endpoint HTTP & WebSocket Terdaftar (`controller.js` & `ws_handshake.js`)

Seluruh rute API diekspos baik dengan prefiks `/api/v1/*` maupun alias tanpa prefiks:

| Method & Path (dan Alias) | Handler | Fungsi & Validasi Utama | Kode Respons |
| :--- | :--- | :--- | :---: |
| `GET /health` | `server.js` | Status kesehatan layanan (`{ status: 'UP', timestamp, correlation_id }`). Hanya bebas rate-limit pada probe loopback murni. | `200` |
| `POST /api/v1/web3/challenge` (`/web3/challenge`) | `handleWeb3Challenge` | Cek `piiGuard`, validasi `uuid` & `walletAddress`, hitung `userHash`, canonical `dataHash`, nonce acak `uint128`, dan `digest` EIP-712. Simpan ke Redis (`ttlSeconds` 1–3600, default 300s). | `200`, `400` |
| `POST /api/v1/verify-identity` (`/verify-identity`, `/api/v1/log`, `/log`) | `handleVerifyIdentity` | Validasi Ajv (`verifyIdentitySchema`), `piiGuard` sebelum lock, `Idempotency-Key` lock di DB, percabangan `web2` → `web2_pending_signature_queue` vs `web3` (strict `_validateAndConsumeWeb3Payload`) → `web3_ready_queue`, update status `verification_requests` bila `BTID_CONSENT` + broadcast WS. | `202`, `400`, `401`, `409`, `429`, `500` |
| `POST /api/v1/web3/verify-eip191` (`/web3/verify-eip191`) | `handleVerifyEip191` | Validasi `piiGuard`, `Idempotency-Key`, verifikasi tanda tangan EIP-191 + anti-tampering `canonicalMessage`, catat `audit_log_cache` (`EIP191_VERIFIED`, `offline_eip191_attested`), sinkronkan `BTID_CONSENT`. | `200`, `400`, `401`, `409`, `500` |
| `POST /api/v1/credentials/btid` (`/credentials/btid`) | `handleIssueBtid` | Penerbitan BTID otoritatif ke `ezsign.btid_credentials` dengan `Idempotency-Key`, validasi `ethers.isAddress`, kalkulasi deterministik `BTID-<year>-<p1>-<p2>`, simpan metadata visa & status liveness. | `201`, `400`, `409`, `500` |
| `GET /api/v1/immigration/evoa` (`/immigration/evoa`) | `handleImmigrationLookup` | Lookup otoritatif status e-VOA berdasarkan query `passportHash` (mengembalikan `visaType`, `stayExpiry`, `source: 'immigration_authority'`). | `200`, `400` |
| `GET /api/v1/merchants/resolve` (`/merchants/resolve`) | `handleResolveMerchant` | Resolusi merchant konsorsium berdasarkan query `nmid` dari `ezsign.konsorsium_merchants`. | `200`, `400`, `404`, `500` |
| `POST /api/v1/verification/requests` (`/verification/requests`) | `handleCreateVerificationRequest` | Validasi Dynamic QR (`v=1&sessionId=...&nonce=...&exp=...&wallet=...&btid=...`) via `verifyStrictEip191Signature`, cek expiry, anti-replay atomik `ezsign:qr:used_nonce:*`, simpan DB, push `consent_request` via WebSocket. | `201`, `400`, `401`, `409`, `500` |
| `GET /api/v1/verification/requests` (`/verification/requests`) | `handleListVerificationRequests` | Polling fallback permintaan `PENDING` (belum kedaluwarsa) milik `wallet` dengan filter opsional `?since=`. | `200`, `400`, `500` |
| `GET /api/v1/verification/requests/:sessionId` | `handleGetVerificationRequestById` | Detail sesi verifikasi lengkap + join `on_chain_tx_hash` & `chain_status` dari `ezsign.audit_log_cache`. | `200`, `400`, `404`, `500` |
| `POST /api/v1/verification/requests/:sessionId/respond` | `handleRespondVerificationRequest` | Persetujuan atau penolakan (`APPROVED` / `REJECTED`) atas sesi verifikasi + broadcast event `consent_approved` / `consent_rejected` via WebSocket. | `200`, `400`, `404`, `500` |
| `POST /api/v1/notifications/register-token` | `handleRegisterPushToken` | Registrasi/upsert token FCM perangkat Android per `(wallet_address, platform)` ke `ezsign.device_push_tokens`. | `200`, `400`, `500` |
| `WS /api/v1/ws/handshake` (`/ws/handshake`) | `HandshakeWebSocketHub` | Upgrade WebSocket dengan parameter query `?wallet=&sessionId=`, mendukung aksi JSON `ping` (`pong`/`heartbeat_ack`) dan `subscribe` (`subscribed`). | Upgrade `101` |

---

## 5. Spesifikasi Infrastruktur Proxy, Rate Limiter, Database, & Broker

### 5.1 Hardening Fastify Server (`middleware/src/api/server.js`)
- **`trustProxy: true`:** Membaca IP asal dari header proxy `cloudflared` alih-alih selalu membaca socket loopback `127.0.0.1`.
- **Bucket Per-Klien (`getRateLimitClientIp`):** Prioritas `request.headers['cf-connecting-ip']` → elemen pertama `request.headers['x-forwarded-for']` → `request.ip` → `request.socket?.remoteAddress`.
- **Bypass Probe Kesehatan Internal (`isInternalLoopbackHealthCheck`):** Melewati rate-limit *hanya* jika path adalah `/health`, header `cf-connecting-ip` & `x-forwarded-for` **absen**, dan IP socket termasuk `127.0.0.1` / `::1` / `::ffff:127.0.0.1`. Permintaan `GET https://api.nenorae.my.id/health` dari luar tetap dikenai limit.
- **CORS Headers:** Mengizinkan `Content-Type`, `Authorization`, `Idempotency-Key`, `idempotency-key`, `x-correlation-id`, `x-request-id`.
- **Respons `HTTP 429` Akurat:** `errorResponseBuilder` mengembalikan `statusCode: context.statusCode || 429` (mencegah `@fastify/rate-limit@11.2.0` jatuh ke error 500) dan `setErrorHandler` mempertahankan `error.error?.code` (`RATE_LIMIT_EXCEEDED` / `RATE_LIMIT_BANNED`) serta status `4xx` lainnya tanpa kebocoran stack trace.

### 5.2 Skema PostgreSQL (`database.js` & `docs/migrasi_database/002_qrypta_backend_tables.sql`)
Skema `ezsign` menampung **7 tabel aktif** yang dijamin keberadaannya oleh migrasi SQL maupun `DatabaseRepository.ensureSchema()`:
1. `ezsign.identity_mappings` (relasi `uuid` ↔ `user_hash`, `verification_count`)
2. `ezsign.audit_log_cache` (siklus `QUEUED` → `SUBMITTED` → `CONFIRMED` / `FAILED` / `EIP191_VERIFIED`, `error_stage`, `updated_at`)
3. `ezsign.btid_credentials` (kredensial BTID unik per `(passport_hash, wallet_address)`)
4. `ezsign.konsorsium_merchants` (registri merchant konsorsium berbasis `nmid`)
5. `ezsign.verification_requests` (sesi handshake QR dinamis `PENDING` / `APPROVED` / `REJECTED`)
6. `ezsign.device_push_tokens` (token FCM per `(wallet_address, platform)`)
7. `ezsign.idempotency_keys` (kunci lock idempoten per `(idempotency_key, endpoint)` dengan stale processing recovery > 60 detik, deteksi payload mismatch `409 IDEMPOTENCY_KEY_MISMATCH`, dan TTL 24 jam)

### 5.3 Redis & RabbitMQ (`redis_store.js` & `rabbitmq.js`)
- **`MiddlewareRedisStore`:** Mengelola kunci `ezsign:web3:challenge:nonce:<nonce>`, `ezsign:web3:challenge:id:<id>`, konsumsi atomik (`SET ... NX EX`) pada `ezsign:web3:used_nonce:<nonce>`, dan anti-replay QR `ezsign:qr:used_nonce:<nonce>`.
- **`RabbitMQBroker`:** Mendeklarasikan exchange `ezsign.dlx` (`direct`, durable) serta binding antrean mati `web2_pending_signature_queue_dlq` dan `web3_ready_queue_dlq`, dengan channel reuse dan pesan persisten (`persistent: true`).

---

## 6. Tata Letak & Hasil Pengujian Terkini (Konsolidasi Fase B)

Seluruh pengujian legacy (`test-e2e/` dan skrip tumpang tindih) telah dikonsolidasikan ke dalam tiga direktori standar:
1. **`tests/unit/` (`npm run test:unit`):** Unit test Node murni (`node:test`) tanpa ketergantungan jaringan eksternal:
   - `crypto.test.js`, `piiGuard.test.js`, `rateLimitServer.test.js`, dan `gapResolver.test.js`.
   - **Hasil Eksekusi (`2026-12-16`):** **`13 / 13` test lulus (`0` fail, `~1.106 ms`)**.
2. **`tests/internal/` (`npm run test:internal`):** Suite audit white-box internal (`01_web2_upstream_and_pii.js`, `02_mixed_load_and_race.js` 1.000 tx, `03_infra_chaos.sh`, `04_worker_nonce_recovery.js`, `05_db_hardening.js`) mengarah ke endpoint Cloudflare publik.
3. **`test-e2e-brutal-external/` (`npm run test:prod`):** Suite black-box kanonikal terhadap `https://*.nenorae.my.id` (`01_ext_security_and_port_probe.sh`, `02_ext_web2_web3_torture.js`, `03_ext_qrypta_handshake_flow.js`, `04_ext_qrypscan_explorer_audit.js`; mencatat `69/69` check lulus pada Fase A/B `2026-12-15`).
