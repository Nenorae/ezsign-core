# DOKUMENTASI TEKNIS & ANALISIS INTERAKSI EKOSISTEM
## Hyperledger Besu × EzSign-Core × QrypScan × Qrypta

Dokumen ini memetakan arsitektur interaksi, protokol komunikasi, topologi dependensi, dan spesifikasi data teknis antar-subsistem, mengacu pada **BAB 3 Revisian Draf 4** serta implementasi kode aktual (*ground truth*) di server. Dokumen ini menjadi fondasi spesifikasi teknis untuk perancangan **Laman Monitoring Terpadu Realtime**.

---

## 1. Peta Arsitektur Makro & Topologi Interaksi

Ekosistem terbagi ke dalam 4 domain operasional utama:
1. **Edge & Client Layer (`qrypta`)**: Aplikasi mobile Flutter (Tourist ID & Non-Custodial Wallet) yang beroperasi di perangkat pengguna.
2. **Web2 Core & Ingestion Gateway (`ezsign-core/middleware`)**: Gerbang REST API Fastify yang memisahkan PII (Personally Identifiable Information) dari jaringan blockchain.
3. **Asynchronous Execution & State Engine (`ezsign-core/tx-worker`, RabbitMQ, Redis, Vault KMS)**: Orkestrator pemrosesan transaksi berurutan, manajemen nonce, dan penandatanganan kriptografis terisolasi.
4. **Decentralized Ledger & Transparency Domain (`besu` & `qrypscan`)**: Kluster private blockchain QBFT 6-node dan mesin pengindeks/block explorer berbasis TimescaleDB dan GraphQL.

```
+---------------------------------------------------------------------------------------+
|                                EDGE CLIENT: QRYPTA (Flutter)                          |
|  - BTID Issuance Request                                                              |
|  - IDRT ERC-20 On-Chain Payment                                                       |
|  - Audit Dispatcher (Local Outbox SQLite)                                              |
+------------+-------------------------------+------------------------------+-----------+
             | REST HTTP                     | JSON-RPC                     | GraphQL
             | (Port 3000)                   | (Port 8545)                  | (Port 4000)
             v                               v                              v
+-------------------------+      +-----------------------+      +-----------------------+
|  EZSIGN MIDDLEWARE API  |      |   BESU NODE 5 (RPC)   |      |     QRYPSCAN API      |
|  (Fastify, Port 3000)   |      | (HTTP:8545, WS:8546)  |      | (Apollo/Express 4000) |
+------------+------------+      +---+---------------+---+      +-----------+-----------+
             |                       ^               ^                      |
             | AMQP (Port 5672)      | eth_sendRawTx | WebSocket            | SQL Pool (max 20)
             v                       | (Port 8545)   | (Port 8546)          v
+-------------------------+          |               |          +-----------------------+
|   RABBITMQ BROKER       |          |               |          |  TIMESCALEDB / PG16   |
| (Queues: web2/web3)     |          |               |          |     (qrypscan_db)     |
+------------+------------+          |               |          | - ezsign.*            |
             |                       |               |          | - public.*            |
             | Fetch FIFO            |               |          +-----------+-----------+
             v                       |               |                      ^
+-------------------------+          |               |                      |
|       TX-WORKER         +----------+               |                      | Ingest SQL
| - Nonce State (Redis)   |                          |                      | (Pool max 10)
| - Calldata ABI Encoder  |                          |                      |
| - Signer (Vault KMS)    +---+                      |                      |
+-------------------------+   | Vault AppRole        |                      |
                              | (Port 8200)          |                      |
                              v                      |                      |
                    +-------------------+            |                      |
                    |  HASHICORP VAULT  |            |                      |
                    | (vault-ethereum)  |            |                      |
                    +-------------------+            |                      |
                                                     |                      |
                                         +-----------+-----------+          |
                                         |   QRYPSCAN INDEXER    +----------+
                                         | - ezsignEventProcessor|
                                         | - blocks/txs/tokens   |
                                         +-----------------------+
```

---

## 2. Matriks Komunikasi Protokol, Port, & Interface Antar-Aplikasi

| Subsistem Asal | Subsistem Tujuan | Protokol | Port | Endpoint / Target | Sifat Eksekusi | Payload / Format Data |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `qrypta` | `ezsign-core/middleware` | HTTP REST (JSON) | `3000` | `POST /api/v1/verify-identity` | Sinkron (Client) $\rightarrow$ Asinkron (Antrean) | `{ uuid, client_type, signature, docType, metadata, timestamp }` |
| `qrypta` | `ezsign-core/middleware` | HTTP REST (JSON) | `3000` | `POST /api/v1/credentials/btid` | Sinkron | `{ passportHash, walletAddress, fullName, nationality, dob, docExpiry, ... }` |
| `qrypta` | `ezsign-core/middleware` | HTTP REST (JSON) | `3000` | `GET /api/v1/immigration/evoa` | Sinkron | Query params: `?passportHash=...` |
| `qrypta` | `ezsign-core/middleware` | HTTP REST (JSON) | `3000` | `GET /health` | Sinkron | Probe koneksi latensi (`UP` / `DOWN`) |
| `qrypta` | `besu` (Node 5) | JSON-RPC (HTTP) | `8545` | `/` (`eth_chainId`, `eth_blockNumber`, `eth_getBalance`, `eth_sendRawTransaction`) | Sinkron | Batch JSON-RPC 2.0 |
| `qrypta` | `qrypscan/api` | GraphQL over HTTP | `4000` | `/graphql` | Sinkron | Queries: `myAssets`, `discoverTokens`, Mutations |
| `ezsign-core/middleware` | PostgreSQL (`qrypscan_db`) | PostgreSQL Wire Protocol | `5432` | Database: `qrypscan_db`, Schema: `ezsign` | Sinkron | Prepared statements (`ezsign.identity_mappings`, `ezsign.audit_log_cache`) |
| `ezsign-core/middleware` | RabbitMQ | AMQP 0-9-1 | `5672` | Queues: `web2_pending_signature_queue`, `web3_ready_queue` | Asinkron | JSON serialized payload + metadata correlation ID |
| `ezsign-core/tx-worker` | RabbitMQ | AMQP 0-9-1 | `5672` | Channel consume (Strict FIFO, `prefetch: 1`) | Asinkron | Ingest pesan antrean |
| `ezsign-core/tx-worker` | Redis Server | RESP (Redis Protocol) | `6379` | Key: `ezsign:wallet_nonces` | Sinkron / Atomic | Hash commands: `HGET`, `HSET`, `HINCRBY` |
| `ezsign-core/tx-worker` | HashiCorp Vault | HTTP REST (JSON) | `8200` | `POST /v1/ethereum/accounts/:wallet/sign-tx` | Sinkron | Unsigned transaction payload $\rightarrow$ Raw signed hex |
| `ezsign-core/tx-worker` | `besu` (Node 5) | JSON-RPC (HTTP) | `8545` | Method: `eth_sendRawTransaction`, `eth_getTransactionCount` | Asinkron / Fire-and-forget | Raw signed hex string |
| `ezsign-core/tx-worker` | PostgreSQL (`qrypscan_db`) | PostgreSQL Wire Protocol | `5432` | Database: `qrypscan_db` | Sinkron | Update status `ezsign.audit_log_cache` (`SUBMITTED`, `FAILED`) |
| `besu` (Node 0-4) | `besu` (Semua Node) | DevP2P (RLPx/QBFT) | `30303 - 30308` | P2P Discovery & Consensus Messaging | P2P Engine | QBFT consensus blocks, round changes, commits |
| `qrypscan/indexer` | `besu` (Node 5) | WebSocket (WS) | `8546` | `ws://localhost:8546` (Ethers `WebSocketProvider`) | Asinkron Realtime | `provider.on("block")`, filter event logs |
| `qrypscan/indexer` | PostgreSQL (`qrypscan_db`) | PostgreSQL Wire Protocol | `5432` | Database: `qrypscan_db` | Sinkron (DB Tx) | Ingest block, receipts, logs, update `audit_log_cache` $\rightarrow$ `CONFIRMED` |
| `qrypscan/api` | PostgreSQL (`qrypscan_db`) | PostgreSQL Wire Protocol | `5432` | Database: `qrypscan_db` | Sinkron | Connection Pool max 20, GraphQL resolvers |
| `qrypscan/frontend` | `qrypscan/api` | GraphQL over HTTP | `4000` | `http://localhost:4000/graphql` | Polling (4s) / SSR | GraphQL queries |

---

## 3. Rincian Teknis Komponen & Siklus Hidup Data

### 3.1 Alur Ingestion & Pseudonimisitas Identitas (Middleware)
1. **Input Payload**: Menerima request dari client Web2 atau Web3 via endpoint `/api/v1/verify-identity`.
2. **PII Masking**: Middleware mengeksekusi HMAC-SHA256 bergaram (`SALT_SECRET`):
   $$\text{User\_Hash} = \text{HMAC-SHA256}(\text{uuid}, \text{salt})$$
3. **Database Relational Mapping**: Menyimpan mapping identitas internal ke `ezsign.identity_mappings`:
   - Kolom: `uuid` (unique), `user_hash`, `doc_type`, `client_type`, `verification_count`.
4. **Antrean Audit Cache**: Mencatat status entri awal ke `ezsign.audit_log_cache`:
   - Status: `QUEUED`.
   - Menghasilkan `correlation_id` unik (UUIDv4) untuk tracing end-to-end.
5. **Publish ke Message Broker**:
   - Jika `client_type == 'web2'`: Ditandatangani dengan simulated guarantor signature, dikirim ke `web2_pending_signature_queue`.
   - Jika `client_type == 'web3'`: Wajib menyertakan ECDSA signature client, dikirim ke `web3_ready_queue`.

### 3.2 Alur Pemrosesan Transaksi & Manajemen Nonce (TX-Worker)
1. **Startup Nonce Calibration**:
   - Kueri `eth_getTransactionCount(wallet, 'pending')` dan `('latest')` ke Besu RPC.
   - Nonce tertinggi disimpan ke Redis Hash `ezsign:wallet_nonces`.
2. **Pola Konsumsi Pesan**:
   - Berjalan dengan konfigurasi `prefetch: 1` (Strict FIFO per worker process).
   - Memilih alamat pengirim dari `WALLET_POOL` (10 dompet terdaftar) menggunakan algoritma Round-Robin berdasarkan `deliveryTag`.
3. **Atomic Nonce Increment**:
   - Mengeksekusi `HINCRBY ezsign:wallet_nonces <walletAddress> 1` di Redis secara atomik sebelum transaksi dirakit.
4. **Calldata Assembly & Dual Signature (EIP-712)**:
   - Modul `abiEncoder` merakit instruksi fungsi:
     ```solidity
     function recordVerification(
         bytes32 userHash,
         bytes32 dataHash,
         uint256 nonce,
         uint64 expiryTimestamp,
         address guarantor,
         bytes calldata clientSignature,
         bytes calldata guarantorSignature
     ) external;
     ```
5. **KMS Signing Delegation**:
   - Unsigned transaction JSON ditransmisikan ke Vault KMS (`/v1/ethereum/accounts/:wallet/sign-tx`). Kunci privat tidak pernah berada di memori Node.js TX-Worker.
6. **Injeksi On-Chain**:
   - Mengirim signed raw transaction ke Besu Node 5 via RPC `eth_sendRawTransaction`.
   - Mengubah status record pada database `ezsign.audit_log_cache` menjadi `SUBMITTED` beserta `tx_hash`.
7. **Resolusi Error & Rollback**:
   - Timeout $\rightarrow$ Asumsi pending di mempool, pesan di-ACK, nonce tidak di-decrement.
   - Revert / Reject mutlak $\rightarrow$ Nonce di Redis di-rollback atomik (`HINCRBY -1`), pesan di-NACK ke Dead Letter Queue (DLQ).

### 3.3 Alur Indexing & Event Synchronization (QrypScan Indexer)
1. **WebSocket Block Listening**:
   - Mendengarkan blok baru dari Besu Node 5 (`ws://127.0.0.1:8546`).
2. **Atomic Batch Ingestion**:
   - Ingesti dilakukan dalam unit transaksi SQL tunggal (`BEGIN` ... `COMMIT`).
   - Menyimpan blok (`public.blocks`), transaksi (`public.transactions`), dan receipts.
3. **EzSign Event Filtering & Topic Decoding**:
   - Memfilter topic0 terhadap kontrak target (`EZSIGN_PROXY_ADDRESS = 0x2E1f...` dan `AUDIT_RECORD_LEDGER_ADDRESS = 0x9a3D...`):
     - `LogSaved(bytes32,bytes32,bytes32,address,uint256,uint64,string)`
     - `AuditRecordCreated(bytes32,bytes32,bytes32,address,uint64)`
     - `AuditRecordRevoked(bytes32,bytes32,address,string,uint64)`
     - `BatchLogSaved(uint256,address,uint64,string)`
4. **Persistensi & Rekonsiliasi Status**:
   - Menyimpan event yang terurai ke tabel hypertable `public.ezsign_audit_events`.
   - Mengeksekusi rekonsiliasi atomik ke `ezsign.audit_log_cache`:
     ```sql
     UPDATE ezsign.audit_log_cache
     SET status = 'CONFIRMED', block_number = $1, confirmed_at = NOW()
     WHERE LOWER(tx_hash) = LOWER($2) AND status != 'CONFIRMED';
     ```

### 3.4 Alur Transaksi & Audit Edge Client (Qrypta)
1. **Penerbitan Kredensial BTID**:
   - Membaca MRZ/NFC paspor fisik $\rightarrow$ Generate `passportHash`.
   - Mengirim request ke Middleware `POST /api/v1/credentials/btid` dengan `Idempotency-Key`.
   - Menerima nomor BTID otoritatif: `BTID-YYYY-<NNNN>-<NNNN>`.
2. **Transaksi Finansial & Audit Dispatch**:
   - Menjalankan transaksi ERC-20 token IDRT langsung ke simpul Besu RPC (`eth_sendRawTransaction`) ke perbendaharaan Bapenda (`0x3565...`).
   - Memanggil `AuditDispatcherService` untuk mengirim jejak audit ke Middleware `POST /api/v1/verify-identity`.
   - **Outbox Pattern**: Jika Middleware offline/lambat, payload disimpan ke SQLite lokal (`outbox_item`), worker internal Flutter mencoba pengiriman ulang periodik dengan exponential backoff.

---

## 4. Evaluasi Kritis & Celah Arsitektur (Technical Blind Spots)

1. **SPOF pada Besu RPC Node 5**:
   - Dokumen BAB 3 merancang pemisahan fisik antara Node 5 (RPC HTTP 8545) dan Node 6 (WebSocket 8546).
   - **Fakta Implementasi**: Node 5 menjalankan *kedua* protokol (HTTP 8545 dan WS 8546). Jika Node 5 crash atau mengalami mempool deadlock, *kedua* subsistem vital (TX-Worker dan QrypScan Indexer) akan berhenti total.
2. **Batas Pengawasan Edge Client (`qrypta`)**:
   - `qrypta` adalah aplikasi mobile di tangan pengguna akhir. Merancang sistem monitoring dengan mencoba melakukan "scrape/ping" ke client adalah kekeliruan arsitektur.
   - **Solusi Realistis**: Pengawasan terhadap ekosistem mobile harus bersifat *inbound telemetry*, yaitu mengamati:
     - Volume request masuk pada Middleware per unit waktu.
     - Identifikasi kegagalan otentikasi atau request timeout.
     - Volume transaksi on-chain yang masuk ke kontrak IDRT dan Bapenda Treasury.
3. **Beban Koneksi Database (Connection Pool Budgeting)**:
   - Default PostgreSQL `max_connections` adalah 100.
   - Alokasi saat ini: Middleware (10) + TX-Worker (3) + Indexer (10) + QrypScan API (20) = 43 koneksi (43%).
   - Jika dashboard monitoring membuat koneksi baru tanpa pooling atau mengeksekusi query agregasi berat secara periodik pendek, hal ini akan memicu *connection starvation* dan latensi tinggi pada API GraphQL.
4. **Resiko Drift Nonce Redis**:
   - Jika Besu node me-restart atau transaksi tertahan di mempool melampaui batas TTL worker, nonce di Redis bisa mengalami desinkronisasi. Cron job `gapResolver` di TX-Worker wajib dipantau status detak jantungnya (*heartbeat*).

---

## 5. Rekomendasi Metrik untuk Laman Monitoring Terpadu

Untuk membangun laman monitoring yang presisi dan minim interferensi sistem, metrik dikelompokkan ke dalam 5 domain telemetri:

| Domain | Parameter Metrik | Sumber Pengambilan | Ambang Batas Kritis |
| :--- | :--- | :--- | :--- |
| **Blockchain Core** | Status Aktif 6 Node Besu | P2P Port Check / Process Check (`besu`) | Node aktif < 4 (konsensus QBFT terancam) |
| | Block Height & Minting Rate | JSON-RPC Node 5 (`eth_blockNumber`) | Tidak ada penambahan blok > 30 detik |
| | Mempool Pending Transactions | JSON-RPC Node 5 (`txpool_status` / pending count) | Pending tx > 100 |
| **KMS & Security** | Status Health Vault Server | HTTP GET `http://127.0.0.1:8200/v1/sys/health` | HTTP Code != 200 |
| | Wallet Pool Nonce Alignment | Redis `HGETALL ezsign:wallet_nonces` vs RPC | Desync delta > 0 |
| **Queue & Worker** | Kedalaman Antrean (Queue Depth) | RabbitMQ Management API (`/api/queues`) | Ready messages > 20 |
| | Unacked / DLQ Messages | RabbitMQ Management API | Unacked > 5 atau DLQ > 0 |
| | TX-Worker Daemon Status | PID Check / Process Heartbeat | TX-Worker mati |
| **Pipeline Status** | Akumulasi Antrean Audit | SQL: `SELECT COUNT(*) FROM ezsign.audit_log_cache WHERE status='QUEUED'` | Count > 20 tertahan > 5 menit |
| | Transaksi Gagal (Failed State) | SQL: `SELECT COUNT(*) FROM ezsign.audit_log_cache WHERE status='FAILED'` | Count bertambah |
| | Indexer Sync Lag | $\Delta = \text{BlockHeight}_{\text{Besu}} - \text{MAX}(\text{block\_number})_{\text{DB}}$ | Lag > 2 blok |
| **API Gateway & Edge** | Middleware HTTP Health | HTTP GET `http://127.0.0.1:3000/health` | Latensi > 500ms atau status != UP |
| | QrypScan GraphQL API | HTTP GET `http://127.0.0.1:4000/health` | Status != UP |
| | Qrypta Ingress Activity | Request rate pada `/api/v1/verify-identity` & `/credentials/btid` | Lonjakan error 4xx/5xx |
