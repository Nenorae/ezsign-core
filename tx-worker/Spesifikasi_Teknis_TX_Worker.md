# Spesifikasi Teknis TX-Worker pada Sistem `ezsign-core`

**Pembaruan Terakhir:** `2026-12-16` *(mencakup pembaruan M1–M6, Monitoring M1 `error_stage`/Heartbeat, Fase 0 `K-W3` Strict Web3 & DLQ, serta Fase A `GapResolver` Mempool Guard)*

---

## 1. Deskripsi dan Peran Utama

**TX-Worker** (`tx-worker/src/index.js`) adalah komponen inti pada lapisan **Web3 & Logging Domain** yang bertugas mengeksekusi pencatatan log audit on-chain secara asinkron penuh. TX-Worker memisahkan lalu lintas sinkron HTTP/Fastify di `middleware/` dari proses penandatanganan KMS, pengelolaan nonce paralel, dan injeksi transaksi ke **Hyperledger Besu QBFT (`chainId: 1337`, Zero-Gas Network)**.

### Batasan & Prinsip Operasional Terkini
- **Asinkron Penuh (`Strict FIFO` per antrean, `prefetch = 1`):** Memisahkan konsumen untuk alur Web2 (`web2_pending_signature_queue`) dan Web3 (`web3_ready_queue`).
- **KMS-Governed Signing dengan Parameter Zero-Gas Eksplisit:** Kunci privat dompet worker dikelola terpusat oleh HashiCorp Vault KMS (`WALLET_POOL`, 10 alamat terdaftar sebagai `WORKER_ROLE` di `AccessControlManager`). Saat mode `local` (default M1), `VaultService` mengekstrak kunci dari Vault via endpoint terotorisasi dan menandatangani objek transaksi `ethers.Wallet` secara eksplisit (`type: 0` EIP-155, `chainId: 1337`, `gasLimit: 500000`, `gasPrice: 0`) guna mencegah cacat override `gas_limit = 21000` & `gas_price = 10` oleh plugin biner `vault-ethereum`.
- **Zero Besu Nonce Polling Saat Runtime:** Kueri RPC `eth_getTransactionCount` hanya dilakukan saat startup (`initializeNonceState`) dan oleh cron rekonsiliasi (`GapResolver`) setiap 60 detik. Selama pemrosesan pesan normal, alokasi nonce bersifat atomik murni melalui Redis `HINCRBY`.
- **Zero Web2 Fallback untuk Klien Web3 (`K-W3`):** Pesan dengan `clientType === 'web3'` yang membawa signature tidak sah (`'0x'`, spoofing, high-$s$, expired, atau tanpa `walletAddress`/`nonce`/`expiryTimestamp`) ditolak keras pada `WORKER_ABI_ENCODE` (`VALIDATION_WEB3_SIG_INVALID`) dan di-NACK ke Dead Letter Queue (`web3_ready_queue_dlq`).

---

## 2. Arsitektur Komponen & Struktur Berkas (`tx-worker/src/`)

| Berkas | Peran Teknis |
| :--- | :--- |
| **`src/config.js`** | Pemuat tunggal `.env` (via `DOTENV_CONFIG_PATH` / path absolut relatif ke root), konfigurasi `besu`, `rabbitmq.queues` (`RABBITMQ_TX_QUEUES`), `vault` (`signMode: 'local'|'plugin'`), `redis` (`ezsign:wallet_nonces`), `db` (`DB_TXWORKER_POOL_MAX=3`), `tx` (`gasLimit: 500000`, `gasPrice: 0`), `wallet.pool`, serta ABI `EzSignLoggingLogicV1`. |
| **`src/index.js`** | Orkestrator utama: `initializeNonceState()`, loop heartbeat Redis (`ezsign:worker:heartbeat`, TTL `15s`, interval `5.000 ms`), `processMessage()`, pelacakan `errorStage`, pencatatan status DB (`SUBMITTED`/`FAILED`), rollback nonce atomik, serta `startWorker()`. |
| **`src/core/walletManager.js`** | Pemilih dompet *round-robin* deterministik: `WALLET_POOL[Math.abs(Math.floor(messageIndex)) % poolSize]`. |
| **`src/core/txBuilder.js`** | Perakit objek transaksi unsigned: `{ to, data, nonce, gasLimit: 500000, gasPrice: 0, chainId: 1337 }`. |
| **`src/core/abiEncoder.js`** | Pembuat calldata resmi `recordVerification` (`0x3726ace7`) dan `recordVerificationBatch` (`0x11411d5b`), komputasi domain separator & EIP-712 digest identik `SignatureValidator.sol`, penandatanganan `guarantorSignature`, serta penegak validasi ketat `clientType === 'web3'`. |
| **`src/services/vault.js`** | Klien HashiCorp Vault KMS (`signTransactionLocal` EIP-155, resolusi kunci multi-lapis + cache memori, serta fallback `signTransactionPlugin`). |
| **`src/services/besu.js`** | Klien JSON-RPC Node 5 (`sendRawTransaction`, `getTransactionCount`, dan `getTxPoolStatusForAddress` dengan fallback aman untuk node tanpa modul `TXPOOL`). |
| **`src/services/rabbitmq.js`** | Klien AMQP `prefetch(1)`, deklarasi `ezsign.dlx` + antrean DLQ (`web2_pending_signature_queue_dlq`, `web3_ready_queue_dlq`), `consumeMultiple`, `ack`, dan `nack(msg, false)`. |
| **`src/services/redis.js`** | State store atomik hash `ezsign:wallet_nonces` (`getAndIncrementNonce`, `decrementNonce` dengan underflow guard `< 0`, `setNonce`, `getAllNonceFields`, `removeNonce`). |
| **`src/services/db.js`** | Pool minimal PostgreSQL (`max: 3`, `search_path=ezsign,public`) untuk memperbarui `ezsign.audit_log_cache` (`updateStatusSubmitted`, `updateStatusFailed` dengan `error_stage`). |
| **`src/jobs/gapResolver.js`** | Cron Job mitigasi anomali nonce setiap `60.000 ms` dengan guard mempool `latest` vs `pending` vs `redisNonce` & konfirmasi lintas siklus `gapConfirmationMs = 55000`. |

---

## 3. Alur Pemrosesan & Mekanisme Inti

### 3.1 Inisialisasi Startup & Pembersihan Residu (`initializeNonceState`)
1. Mengambil `WALLET_POOL` dari `config.wallet.pool` (gagal startup jika kosong).
2. **Pembersihan Entri Stale (`M-06`):** Mengambil seluruh field di hash Redis `ezsign:wallet_nonces` (`HKEYS`) dan menghapus field dompet lama yang tidak lagi termasuk dalam `WALLET_POOL` aktif.
3. **Kalibrasi Nonce Awal:** Untuk setiap dompet aktif, menanyakan `eth_getTransactionCount(wallet, 'pending')` dan `('latest')`, lalu menyimpan `pendingNonce >= latestNonce ? pendingNonce : latestNonce` ke Redis (`HSET ezsign:wallet_nonces`).

### 3.2 Heartbeat Observabilitas (`sendHeartbeat`)
- Setelah `gapResolver.start()`, worker langsung menulis timestamp ISO-8601 ke key Redis **`ezsign:worker:heartbeat`** dengan **`TTL = 15` detik** (`SETEX`) dan memperbaruinya setiap **`5.000 ms`**.
- Pada shutdown bersih (`SIGINT` / `SIGTERM`), timer dibersihkan dan key `ezsign:worker:heartbeat` dihapus agar dashboard `/monitor` QrypScan langsung mendeteksi status `DOWN`.

### 3.3 Konsumsi Multi-Queue & Dead Letter Exchange (`rabbitmq.js`)
- `Vault`/Broker memastikan exchange durable **`ezsign.dlx`** (`direct`) terikat ke dua antrean DLQ:
  - Routing key `web2_pending_signature_queue` → **`web2_pending_signature_queue_dlq`**
  - Routing key `web3_ready_queue` → **`web3_ready_queue_dlq`**
- `consumeMultiple(config.rabbitmq.queues, processMessage)` membuka konsumsi paralel dengan `prefetch(1)` pada masing-masing antrean (`web2_pending_signature_queue,web3_ready_queue`).
- Payload cacat JSON maupun kegagalan absolut saat pemrosesan di-NACK (`requeue = false`) sehingga langsung dialihkan ke DLQ tanpa memblokir antrean utama.

### 3.4 Konstruksi Calldata EIP-712 Dual Signature (`abiEncoder.js`)
1. **Validasi Ketat Klien Web3 vs Web2 (`ensureValidClientSignature`):**
   - **Jika `clientType === 'web3'`:**
     - Wajib menyertakan `claimedWallet`, `nonce`, dan `expiryTimestamp` (belum kedaluwarsa, `> nowSec`); bila invalid melempar `Web3SignatureValidationError` (`VALIDATION_WEB3_SIG_INVALID`).
     - Jika `dataHashMode === 'canonical'`, `processMessage` di `index.js` memverifikasi bahwa `explicitDataHash` cocok dengan `web3Crypto.computeCanonicalDataHash({ userHash, docType, timestamp, metadata })`.
     - Memvalidasi ECDSA 65-byte (`v ∈ {27,28}`, low-$s$) dan memverifikasi bahwa `recoverStrictDigestSigner(digest, clientSignature)` sama persis dengan `claimedWallet`. **Tidak ada fallback ke signature virtual Web2.**
   - **Jika `clientType === 'web2'`:**
     - Jika pesan membawa signature 65-byte yang valid (dengan normalisasi `v=0/1 -> 27/28` dan low-$s$), signature tersebut dipertahankan; jika tidak (misal HMAC simulasi non-ECDSA), `abiEncoder` menandatangani digest menggunakan dompet deterministik `keccak256("ezsign:web2:client:" + userHash)`.
2. **Penandatanganan Guarantor:** `signGuarantorDigest(digest)` menandatangani digest EIP-712 menggunakan `GUARANTOR_PRIVATE_KEY` (`signingKey.sign(digest)` tanpa prefix `personal_sign`).
3. **ABI Encoding:** Merakit calldata `recordVerification((userHash, dataHash, nonce, expiryTimestamp, guarantor), clientSignature, guarantorSignature)` (selector `0x3726ace7`). Tersedia pula `encodeRecordVerificationBatch` (`0x11411d5b`) untuk pemrosesan massal.

### 3.5 Penandatanganan KMS EIP-155 (`vault.js`)
- `signTransaction(walletAddress, rawTxObject)` memilih `signTransactionLocal` secara default (`signMode = 'local'`).
- **Resolusi Private Key Berjenjang (`_getPrivateKey`):**
  1. Memori `this.keyCache` / `this.walletCache`.
  2. Variabel lingkungan `WALLET_KEY_<ACCOUNT_NAME>` (bila disetel).
  3. Endpoint Vault Export: `GET /v1/{mountPath}/accounts/{accountName}/export`.
  4. Endpoint Vault Read: `GET /v1/{mountPath}/accounts/{accountName}`.
  5. Raw Storage Vault + Derivasi HD: `GET /v1/sys/raw/logical/{mountUuid}/accounts/{accountName}` → `ethers.HDNodeWallet.fromPhrase(parsed.mnemonic, '', "m/44'/60'/0'/0/${index}")` dengan verifikasi kecocokan alamat terhadap `walletAddress`.
- **Penandatanganan Lokal Terkalibrasi:** `wallet.signTransaction({ to, data, nonce, gasLimit: 500000n, gasPrice: 0n, chainId: 1337, type: 0, value })` menghasilkan `SIGNED_RAW_TX` berstandar EIP-155 tanpa distorsi gas limit `21000` dari plugin lama. Jika resolusi lokal gagal, fallback ke `signTransactionPlugin` (`POST .../sign-tx`).

### 3.6 Penanganan Error, `errorStage`, & Atomic Nonce Rollback (`index.js` & `db.js`)
1. **Tahap `errorStage`:** Variabel `currentStage` dilacak sepanjang pipeline (`WORKER_ABI_ENCODE` → `WORKER_REDIS_NONCE` → `WORKER_VAULT_SIGN` → `WORKER_BESU_RPC`) dan diklasifikasikan ulang secara presisi pada blok `catch` sebelum disimpan melalui `dbService.updateStatusFailed(...)` ke `ezsign.audit_log_cache`.
2. **Transaksi Sukses:** Memperbarui `ezsign.audit_log_cache` menjadi `status = 'SUBMITTED'`, `tx_hash`, `submitted_at = NOW()` lalu memanggil `rabbitmqService.ack(msg)`.
3. **Timeout (`ETIMEDOUT` / `ECONNABORTED`):** Tetap `ack(msg)` dan **tidak** mengurangi nonce Redis (asumsi transaksi mungkin sedang tertahan di mempool).
4. **Kegagalan Absolut (`else`):**
   - Jika error mengandung `'nonce too low'` atau `'too distant'`: menyelaraskan ulang nonce Redis ke `Math.max(pendingNonce, latestNonce)` dari Besu RPC (`setNonce`).
   - Selain itu, bila nonce sempat di-increment (`nonceIncremented === true`): mengeksekusi **`redisService.decrementNonce(selectedWallet)`** (`HINCRBY -1` dengan guard `< 0 -> 0`), lalu memanggil `rabbitmqService.nack(msg, false)` agar pesan mendarat di DLQ.

---

## 4. Mitigasi Anomali Nonce & Mempool Guard (`gapResolver.js`)

`GapResolver.checkAndResolve(walletAddress, threshold = 5)` dieksekusi setiap 60 detik untuk memulihkan anomali nonce tanpa pernah menimpa transaksi sehat yang sedang antre di mempool Besu:

1. **Kueri Status Tiga Titik:** Mengambil `rpcNonce` (`'latest'`), `pendingNonce` (`'pending'`, menandai `pendingLookupOk`), dan `redisNonce` dari Redis.
2. **Kasus 1 (`redisNonce < rpcNonce`):** Redis tertinggal dari state on-chain/mempool → langsung menyelaraskan Redis ke `Math.max(rpcNonce, pendingNonce)` (`action: 'resync_behind'`).
3. **Kasus 2 (`redisNonce - rpcNonce > threshold`):**
   - **Fail-Closed jika Query `'pending'` Gagal:** Mengembalikan `{ resolved: false, action: 'pending_query_failed' }` tanpa menyuntikkan transaksi kosong.
   - **Healthy Backlog Guard (`pendingNonce >= redisNonce`):** Seluruh nonce `[rpcNonce .. redisNonce - 1]` sudah berurutan rapi di mempool dan hanya menunggu finalisasi blok QBFT (`blockperiodseconds = 10`). `GapResolver` menghapus kandidat suspect dan mengembalikan `{ resolved: false, action: 'mempool_healthy_backlog' }`.
   - **Subkasus 2a (`pendingNonce === rpcNonce` — Deteksi Phantom Drift):** Memeriksa `besuService.getTxPoolStatusForAddress(walletAddress)` (`txpool_besuTransactions` / `txpool_content`; mengembalikan `null` dengan aman bila RPC `TXPOOL` nonaktif `-32604`). Jika tidak ada transaksi `queued` di atas `rpcNonce`, mempool benar-benar kosong sehingga Redis langsung disinkronkan ke `rpcNonce` (`action: 'resync_drift'`).
   - **Subkasus 2b (`rpcNonce < pendingNonce < redisNonce` — Target Presisi `missingNonce = pendingNonce`):** Nonce `[rpcNonce .. pendingNonce - 1]` dipastikan sehat di mempool sehingga **tidak pernah** ditimpa. Kandidat lubang nonce adalah tepat `missingNonce = pendingNonce`.
   - **Konfirmasi Lintas Siklus (`gapConfirmationMs = 55000`):** Jika RPC `TXPOOL` tidak aktif, kandidat gap pada `missingNonce` wajib teramati macet minimal 2 siklus (`>= 55 detik`) pada `this.suspectGaps` sebelum menandatangani & menyuntikkan transaksi kosong `0 ETH` ke diri sendiri (`action: 'inject_empty_tx'`).
   - **Fallback Known Transaction:** Jika injeksi kosong ditolak node dengan `'known transaction'` / `'nonce too low'` / `'underpriced'`, Redis diselaraskan ke `Math.max(rpcNonce, pendingNonce)` (`action: 'resync_pending'`).

---

## 5. Verifikasi Terkait (`2026-12-15` & `2026-12-16`)

1. **Unit Test Node (`tests/unit/gapResolver.test.js`, `tests/unit/crypto.test.js` — dijalankan ulang `2026-12-16`):**
   - **13 / 13 lulus** (`GapResolver` membuktikan `mempool_healthy_backlog`, `resync_drift`, dan injeksi tepat di `missingNonce = pendingNonce`).
2. **Audit Beban Campuran & Recovery (`tests/internal/02_mixed_load_and_race.js`, `03_infra_chaos.sh`, `04_worker_nonce_recovery.js` — `2026-12-15`):**
   - **`1.000 / 1.000` `CONFIRMED`** (`status = 0x1`), **`gapResolverEmptyTxInjections = 0`**, `nonceTooLowCount = 0`, `25/25` calldata oracle valid, `25/25` queue poison masuk ke DLQ, pemulihan `SIGKILL` `tx-worker` + `vault` + restart `redis` (`20/20` selamat), dan `totalDrift = 0`.
