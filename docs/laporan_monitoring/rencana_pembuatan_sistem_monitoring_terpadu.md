
# DOKUMEN KEBUTUHAN & RENCANA IMPLEMENTASI
## Sistem Monitoring Terpadu (Single-Pane-of-Glass)
**Ekosistem: Hyperledger Besu × EzSign-Core × QrypScan × Qrypta**

---

## 1. Ringkasan Eksekutif & Tujuan

Dokumen ini merancang pembangunan **Sistem Monitoring Terpadu** berbasis web tanpa membangun infrastruktur dari nol (*no reinvention of the wheel*), dengan memanfaatkan fondasi eksisting (`qrypscan/frontend`, `qrypscan/api`, dan `qrypscan_db`).

Sistem ini dirancang untuk menyelesaikan dua kebutuhan utama secara bertahap:
1. **Kebutuhan Operasional Harian & Presentasi Sidang (Prioritas Utama — Milestone 1–4):**
   - Menghilangkan kebiasaan berpindah-pindah tab dan membuka log terminal saat *debugging*.
   - Melacak perjalanan transaksi secara *real-time* dari awal hingga akhir (`QUEUED` $\rightarrow$ `SUBMITTED` $\rightarrow$ `CONFIRMED` / `FAILED`).
   - Menampilkan **lokasi komponen yang gagal** (`error_stage`) dan **alasan kegagalan** (`error_message`) secara langsung di antarmuka web, termasuk mendeteksi proses yang macet tanpa error (*silent failure*).
2. **Kebutuhan Pengujian Performa Akademis / Bab 4 (Prioritas Lanjutan — Milestone 5):**
   - Menambahkan *stack* **Prometheus + Grafana** serta 1 *Custom Exporter* ringan untuk merekam grafik *time-series* (TPS, latensi, kedalaman antrean, dan stabilitas 6 node Besu) saat *stress testing*.

---

## 2. Arsitektur Solusi Terpadu

Alih-alih membuat aplikasi web baru yang menambah beban koneksi ke PostgreSQL, halaman `/monitor` ditanamkan langsung pada `qrypscan/frontend` dan membaca data dari `qrypscan/api`.

```text
+-----------------------------------------------------------------------------+
|                    QRYPSCAN FRONTEND (/monitor - 1 Tab)                     |
|  [1] System Health Bar (6 Service)  |  [2] Live Pipeline & Error Tracker    |
|  [3] Optional: Embedded Grafana Panels (Tahap Lanjutan / Bab 4)             |
+--------------------------------------+--------------------------------------+
                                       | GraphQL / REST Polling (4 detik)
                                       v
+-----------------------------------------------------------------------------+
|                      QRYPSCAN API (Port 4000)                               |
|  - Endpoint / Resolver: systemHealth (In-Memory Cache 4 detik, Timeout 2s)  |
|  - Resolver: pipelineMonitor (Query 50 baris terakhir audit_log_cache)      |
+------+------------------+------------------+-------------------+------------+
       |                  |                  |                   |
       | HTTP/RPC (2s)    | AMQP/HTTP (2s)   | RESP (2s)         | SQL Pool (Existing)
       v                  v                  v                   v
+-------------+    +-------------+    +-------------+    +--------------------+
| Besu Node 5 |    |  RabbitMQ   |    |    Redis    |    |  PostgreSQL 16     |
| Vault KMS   |    |  Mgmt API   |    | - Nonces    |    |  (qrypscan_db)     |
| Middleware  |    |             |    | - Heartbeat |    |  audit_log_cache   |
+-------------+    +-------------+    +-------------+    +--------------------+
```

---

## 3. Spesifikasi Kebutuhan Sistem

### 3.1 Kebutuhan Fungsional (Functional Requirements)
- **FR-01 (Health Aggregation):** Menampilkan status hidup/mati (`UP`, `DEGRADED`, `DOWN`) beserta latensi respons (ms) dari 6 komponen inti: Besu Node 5 (RPC), HashiCorp Vault, RabbitMQ, Redis, EzSign Middleware, dan TX-Worker.
- **FR-02 (Pipeline Tracking):** Menampilkan daftar 50 transaksi audit terbaru dari `ezsign.audit_log_cache` dengan indikator progres visual (*stepper*) dari `QUEUED` $\rightarrow$ `SUBMITTED` $\rightarrow$ `CONFIRMED`.
- **FR-03 (Granular Error Visibility):** Menampilkan nama tahap yang gagal (`error_stage`) dan pesan error teknis (`error_message`) secara langsung saat status transaksi `FAILED`.
- **FR-04 (Silent Failure Detection):** Memberikan peringatan visual (`STUCK`) secara otomatis apabila transaksi tertahan di status `QUEUED` lebih dari 30 detik atau di `SUBMITTED` lebih dari 60 detik.
- **FR-05 (Sync & Nonce Awareness):** Menampilkan metrik *Indexer Sync Lag* ($\Delta = \text{BlockHeight}_{\text{Besu}} - \text{MAX}(\text{block\_number})_{\text{DB}}$) dan jumlah antrean aktif di RabbitMQ.
- **FR-06 (Search & Filter):** Memungkinkan pencarian cepat berdasarkan `correlation_id`, `tx_hash`, atau filter berdasarkan status (`ALL`, `QUEUED`, `SUBMITTED`, `CONFIRMED`, `FAILED`, `STUCK`).

### 3.2 Kebutuhan Non-Fungsional & Batasan Teknis (Constraints)
- **NFR-01 (Zero Connection Starvation):** Tidak boleh membuka *connection pool* PostgreSQL baru di luar pool eksisting `qrypscan/api` (batas aman saat ini 43/100 koneksi).
- **NFR-02 (Strict Probing Timeout):** Setiap pengecekan *health check* ke layanan eksternal wajib memiliki batas waktu (*timeout*) maksimal **2.000 ms** agar halaman monitoring tidak ikut *hang* saat salah satu layanan mati.
- **NFR-03 (Response Caching):** Hasil *health check* di sisi backend wajib di-*cache* di memori selama **3–5 detik** agar *polling* dari browser tidak membombardir Besu RPC, Vault, atau RabbitMQ.
- **NFR-04 (Presentation Ready):** Tampilan harus bersih, kontras warna jelas (Hijau/Kuning/Merah), dan mampu dibaca dengan mudah pada proyektor saat sidang/presentasi.

---

## 4. Rencana Implementasi Per Milestone

### MILESTONE 1: Ekspansi Skema Database & Error Instrumentation
**Target:** Memastikan setiap kegagalan di *backend* tercatat rapi di database beserta lokasi dan alasannya, serta memastikan `tx-worker` memiliki detak jantung (*heartbeat*).  
**Estimasi Waktu:** 0.5 Hari

#### Rincian Pekerjaan:
1. **Migrasi Skema `ezsign.audit_log_cache` (PostgreSQL):**
   Tambahkan 2 kolom baru (kolom `error_message TEXT` sudah ada di skema saat ini) beserta indeks untuk mempercepat query monitoring:
   ```sql
   -- Jalankan via: docker exec qrypscan_db_container psql -U postgres -d qrypscan_db
   ALTER TABLE ezsign.audit_log_cache
     ADD COLUMN IF NOT EXISTS error_stage VARCHAR(50),
     ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

   -- Backfill updated_at untuk baris eksisting agar tidak NULL
   UPDATE ezsign.audit_log_cache
     SET updated_at = COALESCE(confirmed_at, submitted_at, queued_at)
     WHERE updated_at IS NULL;
   
   -- Indeks komposit untuk query monitoring (sort + filter status)
   CREATE INDEX IF NOT EXISTS idx_audit_log_cache_updated_at
     ON ezsign.audit_log_cache (updated_at DESC);
   CREATE INDEX IF NOT EXISTS idx_audit_log_cache_status_updated
     ON ezsign.audit_log_cache (status, updated_at DESC);
   ```
   **Catatan Verifikasi**: Kolom `error_message TEXT` sudah tercipta oleh skema `ensureSchema()` di `middleware/src/repository/database.js` dan digunakan oleh `tx-worker/src/services/db.js` (fungsi `updateStatusFailed`). Tidak perlu menambahnya lagi.

2. **Standarisasi Konstanta `error_stage`:**
   Tetapkan daftar kode tahap kegagalan yang konsisten di seluruh kode Node.js:
   - `MIDDLEWARE_DB_WRITE` — Gagal menyimpan data awal ke PostgreSQL.
   - `MIDDLEWARE_RMQ_PUBLISH` — Gagal mengirim pesan ke RabbitMQ.
   - `WORKER_REDIS_NONCE` — Gagal mengambil/menambah *nonce* atomik di Redis.
   - `WORKER_VAULT_SIGN` — Gagal meminta tanda tangan transaksi ke HashiCorp Vault (misal: *sealed*, *token expired*, atau koneksi putus).
   - `WORKER_BESU_RPC` — Gagal mengirim transaksi mentah ke Besu Node 5 (`eth_sendRawTransaction` *revert* atau *rejected*).
   - `WORKER_ABI_ENCODE` — Gagal merakit calldata ABI (field audit tidak valid).
   - `INDEXER_SYNC_ERROR` — Gagal merekonsiliasi event dari WebSocket Besu ke PostgreSQL.

   **File konstanta**: Buat file baru `ezsign-core/shared/errorStages.js` yang di-require oleh middleware dan tx-worker:
   ```js
   // ezsign-core/shared/errorStages.js
   module.exports = Object.freeze({
     MIDDLEWARE_DB_WRITE:    'MIDDLEWARE_DB_WRITE',
     MIDDLEWARE_RMQ_PUBLISH: 'MIDDLEWARE_RMQ_PUBLISH',
     WORKER_REDIS_NONCE:    'WORKER_REDIS_NONCE',
     WORKER_VAULT_SIGN:     'WORKER_VAULT_SIGN',
     WORKER_BESU_RPC:       'WORKER_BESU_RPC',
     WORKER_ABI_ENCODE:     'WORKER_ABI_ENCODE',
     INDEXER_SYNC_ERROR:    'INDEXER_SYNC_ERROR',
   });
   ```

3. **Instrumentasi `try/catch` pada `ezsign-core/middleware` & `ezsign-core/tx-worker`:**

   **a) Modifikasi `tx-worker/src/services/db.js` — Fungsi `updateStatusFailed`:**
   Fungsi ini *sudah* menulis `error_message`, tetapi belum menulis `error_stage` dan `updated_at`. Ubah query SQL:
   ```js
   // SEBELUM (kode aktual saat ini):
   SET status = 'FAILED', error_message = $1
   WHERE correlation_id = $2
   
   // SESUDAH:
   SET status = 'FAILED', error_message = $1, error_stage = $4, updated_at = NOW()
   WHERE correlation_id = $2
   ```
   Tambahkan parameter `errorStage` pada signature fungsi: `async function updateStatusFailed({ correlationId, userHash, errorMessage, errorStage })`.

   **b) Modifikasi `tx-worker/src/services/db.js` — Fungsi `updateStatusSubmitted`:**
   Tambahkan `updated_at = NOW()` pada query UPDATE:
   ```sql
   SET status = 'SUBMITTED', tx_hash = $1, submitted_at = NOW(), updated_at = NOW()
   ```

   **c) Modifikasi `tx-worker/src/index.js` — Fungsi `processMessage`:**
   Pada setiap `catch` block yang menangani error spesifik, tentukan `errorStage` berdasarkan posisi gagal dalam pipeline:
   ```js
   // Contoh instrumentasi di blok catch utama:
   const STAGES = require('../shared/errorStages'); // atau path relatif
   let errorStage = 'WORKER_BESU_RPC'; // default
   const errMsg = (error.message || '').toLowerCase();
   if (errMsg.includes('vault') || errMsg.includes('sign'))
     errorStage = STAGES.WORKER_VAULT_SIGN;
   else if (errMsg.includes('redis') || errMsg.includes('nonce'))
     errorStage = STAGES.WORKER_REDIS_NONCE;
   else if (errMsg.includes('encode') || errMsg.includes('abi'))
     errorStage = STAGES.WORKER_ABI_ENCODE;

   await dbService.updateStatusFailed({
     correlationId,
     userHash,
     errorMessage: error.message,
     errorStage,   // <--- BARU
   });
   ```
   **Lokasi presisi dalam kode `tx-worker/src/index.js`**: Blok `catch` utama dimulai di sekitar baris yang mengandung `console.error('[Worker] Error processing message:', error.message);`. Di sana sudah ada pemanggilan `dbService.updateStatusFailed` — cukup tambahkan field `errorStage`.

   **d) Modifikasi `middleware/src/service/logger_core.js`:**
   Pada blok `catch` setiap pemanggilan repository (`this.database.saveMapping`, `this.rabbitmq.publishToQueue`):
   ```js
   // Di blok publish ke RabbitMQ — jika gagal:
   try {
     await this.rabbitmq.publishToQueue(...);
   } catch (pubErr) {
     // Catat ke audit_log_cache dengan error_stage
     if (typeof this.database.saveAuditLogCache === 'function') {
       await this.database.saveAuditLogCache({
         userHash, correlationId,
         status: 'FAILED',
         clientType: client_type,
         errorMessage: pubErr.message,
         // Catatan: saveAuditLogCache di database.js perlu diperluas
         // untuk menerima field errorStage (lihat poin 3e di bawah)
       });
     }
     throw pubErr; // tetap propagasi ke controller
   }
   ```

   **e) Modifikasi `middleware/src/repository/database.js` — Fungsi `saveAuditLogCache`:**
   Tambahkan field `errorStage` pada INSERT dan ON CONFLICT query:
   ```sql
   -- Tambahkan kolom error_stage pada INSERT VALUES:
   INSERT INTO ezsign.audit_log_cache (..., error_stage, ...)
   VALUES (..., $9, ...)
   ON CONFLICT (correlation_id) DO UPDATE SET
     ...,
     error_stage = COALESCE(EXCLUDED.error_stage, ezsign.audit_log_cache.error_stage),
     updated_at = NOW()
   ```

   **f) Modifikasi `qrypscan/indexer/src/processors/ezsignEventProcessor.js`:**
   Pada baris rekonsiliasi cache (`UPDATE ezsign.audit_log_cache SET status = 'CONFIRMED'`), tambahkan:
   ```sql
   SET status = 'CONFIRMED', block_number = $1, confirmed_at = NOW(), updated_at = NOW()
   ```

4. **Mekanisme Heartbeat `tx-worker` di Redis:**
   Tambahkan heartbeat pada `tx-worker/src/index.js` di fungsi `startWorker()`, tepat setelah `gapResolver.start()`:
   ```js
   // === Heartbeat Loop (sisipkan setelah gapResolver.start()) ===
   const HEARTBEAT_KEY = 'ezsign:worker:heartbeat';
   const HEARTBEAT_TTL = 15; // detik
   const HEARTBEAT_INTERVAL = 5000; // ms

   async function sendHeartbeat() {
     try {
       await redisService.connect(); // pastikan koneksi
       await redisService.client.setEx(
         HEARTBEAT_KEY,
         HEARTBEAT_TTL,
         new Date().toISOString()
       );
     } catch (err) {
       console.warn('[Heartbeat] Failed to write heartbeat:', err.message);
     }
   }
   // Kirim segera saat startup
   await sendHeartbeat();
   // Kirim periodik setiap 5 detik
   setInterval(sendHeartbeat, HEARTBEAT_INTERVAL);
   console.log(`[Worker] Heartbeat active → Redis key '${HEARTBEAT_KEY}' (TTL ${HEARTBEAT_TTL}s)`);
   ```
   **Catatan RedisService**: File `tx-worker/src/services/redis.js` sudah mengekspos `this.client` (instance `redis` createClient). Method `setEx` tersedia karena menggunakan library `redis` v4+. Tidak perlu menambah method baru di class `RedisService`.

#### Kriteria Penerimaan (*Definition of Done*):
- [ ] Kolom `error_stage` dan `updated_at` tersedia di `ezsign.audit_log_cache` (verifikasi: `docker exec qrypscan_db_container psql -U postgres -d qrypscan_db -c "\d ezsign.audit_log_cache"`).
- [ ] Simulasi mematikan Vault saat transaksi dikirim menghasilkan baris berstatus `FAILED` dengan `error_stage = 'WORKER_VAULT_SIGN'` dan pesan error yang jelas di database.
- [ ] Setiap transisi status (`QUEUED` → `SUBMITTED` → `CONFIRMED` dan `FAILED`) memperbarui kolom `updated_at`.
- [ ] Key `ezsign:worker:heartbeat` muncul di Redis saat `tx-worker` menyala (`redis-cli GET ezsign:worker:heartbeat`) dan otomatis hilang maksimal 15 detik setelah `tx-worker` dimatikan.

---

### MILESTONE 2: Backend Aggregated Health Check & Pipeline API
**Target:** Menyediakan satu sumber data terpadu di `qrypscan/api` (Port 4000) yang aman, cepat, dan tidak membebani database.  
**Estimasi Waktu:** 0.5 – 1 Hari

#### Rincian Pekerjaan:
1. **Membuat Service Agregasi `systemHealthService` di `qrypscan/api`:**

   **Lokasi file baru**: `qrypscan/api/src/features/monitor/monitor.service.js`

   **Pola arsitektur**: Service stateless dengan closure cache. Menjalankan seluruh pengecekan secara paralel (`Promise.allSettled`) dengan `AbortController` timeout **2.000 ms** per layanan dan **In-Memory Cache 4 detik**.

   **Pseudocode implementasi:**
   ```js
   // qrypscan/api/src/features/monitor/monitor.service.js
   import db from '../../core/db.js';
   
   let cachedHealth = null;
   let cacheTimestamp = 0;
   const CACHE_TTL_MS = 4000;
   
   async function fetchWithTimeout(url, options = {}, timeoutMs = 2000) {
     const controller = new AbortController();
     const timer = setTimeout(() => controller.abort(), timeoutMs);
     try {
       const res = await fetch(url, { ...options, signal: controller.signal });
       clearTimeout(timer);
       return res;
     } catch (err) {
       clearTimeout(timer);
       throw err;
     }
   }
   
   export async function getSystemHealth() {
     const now = Date.now();
     if (cachedHealth && (now - cacheTimestamp) < CACHE_TTL_MS) {
       return { ...cachedHealth, cached: true };
     }
   
     const [besuResult, vaultResult, rabbitResult, redisResult, middlewareResult, syncLagResult]
       = await Promise.allSettled([
         probeBesu(),
         probeVault(),
         probeRabbitMQ(),
         probeRedisAndWorker(),
         probeMiddleware(),
         computeSyncLag(),   // uses 'db' pool — no new connection
       ]);
   
     const health = {
       besu:       extractResult(besuResult),
       vault:      extractResult(vaultResult),
       rabbitmq:   extractResult(rabbitResult),
       redis:      extractResult(redisResult, 'redis'),
       txWorker:   extractResult(redisResult, 'txWorker'),
       middleware:  extractResult(middlewareResult),
       syncLag:    extractResult(syncLagResult),
       checkedAt:  new Date().toISOString(),
       cached:     false,
     };
     cachedHealth = health;
     cacheTimestamp = now;
     return health;
   }
   ```

   **Detail probe per layanan:**

   | Layanan | Endpoint Probe | Metode HTTP | Response → Status Logic |
   |---------|---------------|-------------|------------------------|
   | **Besu Node 5** | `POST http://127.0.0.1:8545` | JSON-RPC batch: `[{"method":"eth_blockNumber",...},{"method":"net_peerCount",...}]` | Parse hex `result` → `blockHeight`, `peerCount`. Status `UP` jika HTTP 200 dan data parseable. Menyimpan `blockHeight` untuk komputasi Sync Lag. |
   | **Vault KMS** | `GET http://127.0.0.1:8200/v1/sys/health` | HTTP GET (tanpa token — endpoint publik) | HTTP 200 → `UP` (initialized & unsealed). HTTP 429/473/501/503 → `DEGRADED` (sealed/standby/uninit). Timeout/error → `DOWN`. |
   | **RabbitMQ** | `GET http://127.0.0.1:15672/api/queues/%2F/web2_pending_signature_queue` dan `.../web3_ready_queue` | HTTP GET + Basic Auth `guest:guest` | Ambil `messages_ready` dan `messages_unacknowledged` per queue. Juga cek DLQ (queue yang nama mengandung `dlx` atau `dead`). `UP` jika HTTP 200. |
   | **Redis** + **TX-Worker** | TCP ke `127.0.0.1:6379` | Create ephemeral redis client → `PING` + `GET ezsign:worker:heartbeat` | Redis `UP` jika `PING` → `PONG`. TX-Worker `UP` jika key heartbeat ada dan berisi timestamp < 15 detik dari now. TX-Worker `DOWN` jika key null. **Penting**: Gunakan **createClient baru** dengan `socket.connectTimeout: 2000` dan segera `disconnect()` setelah baca — jangan pakai Redis singleton milik tx-worker. |
   | **Middleware API** | `GET http://127.0.0.1:3000/health` | HTTP GET | HTTP 200 + body `{"status":"UP"}` → `UP`. Catat latensi (ms). |
   | **Sync Lag** | SQL via pool eksisting `qrypscan/api` | `SELECT MAX(block_number) AS max_block FROM public.blocks;` | Hitung $\Delta = \text{besuBlockHeight} - \text{maxBlock}$. `SYNCED` jika lag ≤ 2. `LAGGING` jika 3-10. `STALE` jika > 10. |

   **Implementasi Redis probe tanpa mengganggu pool eksisting:**
   ```js
   import { createClient } from 'redis';
   
   async function probeRedisAndWorker() {
     const client = createClient({
       url: 'redis://127.0.0.1:6379',
       socket: { connectTimeout: 2000 },
     });
     try {
       await client.connect();
       await client.ping();
       const hb = await client.get('ezsign:worker:heartbeat');
       let workerStatus = 'DOWN';
       let workerLastSeen = null;
       if (hb) {
         const diff = Date.now() - new Date(hb).getTime();
         workerStatus = diff < 20000 ? 'UP' : 'STALE';
         workerLastSeen = hb;
       }
       // Bonus: Ambil nonce summary
       const nonces = await client.hGetAll('ezsign:wallet_nonces');
       return {
         redis: { status: 'UP', latencyMs: /*measure*/ },
         txWorker: { status: workerStatus, lastHeartbeat: workerLastSeen },
         walletNonces: nonces,
       };
     } catch (err) {
       return {
         redis: { status: 'DOWN', error: err.message },
         txWorker: { status: 'DOWN', error: 'Redis unreachable' },
       };
     } finally {
       await client.disconnect().catch(() => {});
     }
   }
   ```

2. **Menambahkan GraphQL Schema & Resolver di `qrypscan/api`:**

   **File baru**: `qrypscan/api/src/features/monitor/monitor.schema.js` dan `monitor.resolver.js`.

   **Catatan integrasi**: QrypScan API menggunakan `loadFilesSync` di `core/server.js` untuk auto-detect `typeDefs` dan `resolver` dari semua folder `features/`. Cukup buat folder `features/monitor/` dan taruh file schema + resolver. Tidak perlu modifikasi server core.

   **Schema GraphQL:**
   ```graphql
   # qrypscan/api/src/features/monitor/monitor.schema.js
   type ServiceHealth {
     status: String!           # UP | DEGRADED | DOWN
     latencyMs: Int
     error: String
     blockHeight: String       # Besu only
     peerCount: Int            # Besu only
     lastHeartbeat: String     # TX-Worker only
     queueReady: Int           # RabbitMQ only
     queueUnacked: Int         # RabbitMQ only
     dlqCount: Int             # RabbitMQ only
   }
   
   type WalletNonce {
     address: String!
     redisNonce: Int!
   }
   
   type SystemHealth {
     besu: ServiceHealth!
     vault: ServiceHealth!
     rabbitmq: ServiceHealth!
     redis: ServiceHealth!
     txWorker: ServiceHealth!
     middleware: ServiceHealth!
     syncLag: Int              # null jika Besu DOWN
     syncStatus: String        # SYNCED | LAGGING | STALE
     walletNonces: [WalletNonce]
     checkedAt: String!
     cached: Boolean!
   }
   
   type PipelineEntry {
     id: String!
     correlationId: String!
     userHash: String!
     clientType: String!
     status: String!
     targetQueue: String
     txHash: String
     blockNumber: String
     errorStage: String
     errorMessage: String
     queuedAt: String!
     submittedAt: String
     confirmedAt: String
     updatedAt: String!
     durationMs: Int           # computed: updatedAt/confirmedAt - queuedAt
     isStuck: Boolean!         # computed: QUEUED > 30s or SUBMITTED > 60s
   }
   
   type PipelineSummary {
     queued: Int!
     submitted: Int!
     confirmed: Int!
     failed: Int!
     stuck: Int!               # QUEUED > 30s union SUBMITTED > 60s
     avgDurationMs: Int
   }
   
   extend type Query {
     systemHealth: SystemHealth!
     pipelineMonitor(
       limit: Int = 50
       offset: Int = 0
       status: String          # ALL | QUEUED | SUBMITTED | CONFIRMED | FAILED
       search: String          # correlation_id or tx_hash substring
     ): [PipelineEntry]!
     pipelineSummary: PipelineSummary!
   }
   ```

   **Service SQL untuk `pipelineMonitor`** (file `monitor.service.js`):
   ```js
   export async function getPipelineEntries({ limit = 50, offset = 0, status, search }) {
     let where = 'WHERE 1=1';
     const params = [];
     let idx = 1;
   
     if (status && status !== 'ALL') {
       if (status === 'STUCK') {
         where += ` AND (
           (status = 'QUEUED' AND updated_at < NOW() - INTERVAL '30 seconds')
           OR (status = 'SUBMITTED' AND updated_at < NOW() - INTERVAL '60 seconds')
         )`;
       } else {
         where += ` AND status = $${idx++}`;
         params.push(status);
       }
     }
     if (search) {
       where += ` AND (correlation_id ILIKE $${idx} OR tx_hash ILIKE $${idx})`;
       params.push(`%${search}%`);
       idx++;
     }
   
     params.push(limit, offset);
     const query = `
       SELECT id, correlation_id, user_hash, client_type, status,
              target_queue, tx_hash, block_number,
              error_stage, error_message,
              queued_at, submitted_at, confirmed_at, updated_at
       FROM ezsign.audit_log_cache
       ${where}
       ORDER BY updated_at DESC
       LIMIT $${idx++} OFFSET $${idx++};
     `;
     const { rows } = await db.query(query, params);
     return rows.map(r => ({
       ...r,
       // Computed fields
       durationMs: computeDuration(r),
       isStuck: isEntryStuck(r),
     }));
   }
   
   function computeDuration(row) {
     const end = row.confirmed_at || row.updated_at || new Date();
     return Math.round(new Date(end) - new Date(row.queued_at));
   }
   function isEntryStuck(row) {
     const age = Date.now() - new Date(row.updated_at).getTime();
     if (row.status === 'QUEUED' && age > 30000) return true;
     if (row.status === 'SUBMITTED' && age > 60000) return true;
     return false;
   }
   ```

   **Service SQL untuk `pipelineSummary`:**
   ```sql
   SELECT
     COUNT(*) FILTER (WHERE status = 'QUEUED') AS queued,
     COUNT(*) FILTER (WHERE status = 'SUBMITTED') AS submitted,
     COUNT(*) FILTER (WHERE status = 'CONFIRMED') AS confirmed,
     COUNT(*) FILTER (WHERE status = 'FAILED') AS failed,
     COUNT(*) FILTER (
       WHERE (status = 'QUEUED' AND updated_at < NOW() - INTERVAL '30 seconds')
          OR (status = 'SUBMITTED' AND updated_at < NOW() - INTERVAL '60 seconds')
     ) AS stuck,
     ROUND(AVG(
       EXTRACT(EPOCH FROM (COALESCE(confirmed_at, NOW()) - queued_at)) * 1000
     ) FILTER (WHERE status = 'CONFIRMED')) AS avg_duration_ms
   FROM ezsign.audit_log_cache
   WHERE queued_at >= NOW() - INTERVAL '24 hours';
   ```

#### Kriteria Penerimaan (*Definition of Done*):
- [ ] Query `systemHealth` selalu merespons di bawah 2.5 detik meskipun 1 atau lebih layanan sedang mati total (dibuktikan dengan `time curl -s http://localhost:4000/graphql -H 'Content-Type: application/json' -d '{"query":"{systemHealth{besu{status}vault{status}}}"}'`).
- [ ] Pemanggilan `systemHealth` berulang kali dalam rentang 4 detik hanya mengeksekusi 1 kali *probe* ke layanan eksternal (dibuktikan dari log atau field `cached: true` pada response).
- [ ] Query `pipelineMonitor` mengembalikan daftar transaksi lengkap beserta `errorStage`, `errorMessage`, `durationMs`, dan `isStuck`.
- [ ] Query `pipelineSummary` mengembalikan hitungan akurat per status termasuk `stuck`.

---

### MILESTONE 3: Laman Web Monitoring Terpadu (`/monitor` di `qrypscan/frontend`)
**Target:** Membangun 1 halaman web interaktif, jernih, dan informatif di `qrypscan/frontend` yang langsung bisa dipakai untuk *debugging* harian maupun presentasi dosen.  
**Estimasi Waktu:** 1 Hari

#### Pra-syarat:
- Milestone 1 (skema `error_stage`, `updated_at`, heartbeat) dan Milestone 2 (resolver `systemHealth`, `pipelineMonitor`, `pipelineSummary`) sudah selesai dan terverifikasi via GraphQL Playground (`http://localhost:4000/graphql`).

#### Rincian Pekerjaan:
1. **Routing & Auto-Polling:**

   **a) Buat file halaman baru:** `qrypscan/frontend/pages/monitor.js`.
   Pola konsisten dengan halaman existing (`index.js`, `audits.js`). **TIDAK** menggunakan `getServerSideProps` karena data monitoring berubah terlalu cepat — gunakan client-side polling saja.

   **b) Tambah link navigasi di Header:**
   File: `qrypscan/frontend/components/layout/Header.js`
   Tambahkan link baru setelah blok `EzSign Audits`:
   ```jsx
   <Link
     href="/monitor"
     className={`px-3 py-2 rounded-md text-sm font-medium inline-flex
       items-center space-x-1.5 transition-colors ${
         router.pathname === '/monitor'
           ? 'bg-blue-600 text-white'
           : 'text-gray-300 hover:bg-gray-700 hover:text-white'
       }`}
   >
     <span>⚡ Monitor</span>
   </Link>
   ```

   **c) Pola polling & kontrol Pause/Resume:**
   ```jsx
   // Di monitor.js:
   import { gql, useQuery } from '@apollo/client';
   import { useState, useCallback } from 'react';
   
   const POLL_INTERVAL = 4000; // ms
   
   // Query gabungan agar 1 round-trip = semua data
   const MONITOR_QUERY = gql`
     query MonitorDashboard($limit: Int, $status: String, $search: String) {
       systemHealth {
         besu      { status blockHeight peerCount latencyMs error }
         vault     { status latencyMs error }
         rabbitmq  { status queueReady queueUnacked dlqCount latencyMs error }
         redis     { status latencyMs error }
         txWorker  { status lastHeartbeat error }
         middleware { status latencyMs error }
         syncLag
         syncStatus
         checkedAt
         cached
       }
       pipelineMonitor(limit: $limit, status: $status, search: $search) {
         id correlationId userHash clientType status
         targetQueue txHash blockNumber
         errorStage errorMessage
         queuedAt submittedAt confirmedAt updatedAt
         durationMs isStuck
       }
       pipelineSummary {
         queued submitted confirmed failed stuck avgDurationMs
       }
     }
   `;
   
   export default function MonitorPage() {
     const [isPaused, setIsPaused] = useState(false);
     const [statusFilter, setStatusFilter] = useState('ALL');
     const [searchTerm, setSearchTerm] = useState('');
   
     const { data, loading, refetch } = useQuery(MONITOR_QUERY, {
       variables: {
         limit: 50,
         status: statusFilter === 'ALL' ? null : statusFilter,
         search: searchTerm || null,
       },
       pollInterval: isPaused ? 0 : POLL_INTERVAL,
       fetchPolicy: 'network-only', // selalu fresh
     });
     // ... render sections
   }
   ```
   **Tombol Pause/Resume**: Cukup toggle `setIsPaused(!isPaused)`. Apollo Client otomatis berhenti/mulai polling saat `pollInterval` diubah ke `0`.

2. **Bagian 1 — System Health Top Bar (6 Kartu Status):**

   **Layout**: Grid 3×2 (desktop) / 2×3 (tablet) / 1×6 (mobile) menggunakan Tailwind `grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4`.

   **Pemetaan warna per kartu:**
   ```js
   function statusColor(status) {
     if (status === 'UP' || status === 'SYNCED') return 'bg-emerald-500'; // hijau
     if (status === 'DEGRADED' || status === 'LAGGING' || status === 'STALE') return 'bg-amber-500'; // kuning
     return 'bg-red-500'; // merah (DOWN)
   }
   ```

   **Konten spesifik per kartu:**
   | Kartu | Judul | Info Utama | Info Sekunder |
   |-------|-------|-----------|---------------|
   | Besu  | `⛓️ Besu RPC` | Block Height (big number) | `{peerCount} peers • {latencyMs}ms` |
   | Vault | `🔐 Vault KMS` | Status badge | `{latencyMs}ms` |
   | RabbitMQ | `📨 RabbitMQ` | `{queueReady} ready` | `{queueUnacked} unacked • {dlqCount} DLQ` — DLQ > 0 → badge kuning |
   | Redis | `💾 Redis` | Status badge | `{latencyMs}ms` |
   | TX-Worker | `⚙️ TX-Worker` | Status badge | `Last: {timeAgo(lastHeartbeat)}` |
   | Middleware | `🌐 Middleware` | Status badge | `{latencyMs}ms` |

   **Tambahan: Baris summary di bawah kartu:**
   ```jsx
   <div className="flex items-center space-x-6 mt-2 text-sm">
     <span>Sync Lag: <b>{syncLag ?? '?'}</b> block(s) [{syncStatus}]</span>
     <span>Pipeline 24h:
       🟢 {summary.confirmed}
       🟡 {summary.queued + summary.submitted}
       🔴 {summary.failed}
       ⚠️ {summary.stuck} stuck
     </span>
     <span>Avg E2E: <b>{summary.avgDurationMs ?? '-'}ms</b></span>
   </div>
   ```

3. **Bagian 2 — Live Pipeline Tracker (Tabel Utama):**

   **a) Bar filter:**
   ```jsx
   const STATUS_TABS = [
     { key: 'ALL',       label: 'Semua',    icon: '📋' },
     { key: 'QUEUED',    label: 'Antrean',   icon: '🔵' },
     { key: 'SUBMITTED', label: 'Diproses',  icon: '🟡' },
     { key: 'CONFIRMED', label: 'Berhasil',  icon: '🟢' },
     { key: 'FAILED',    label: 'Gagal',     icon: '🔴' },
     { key: 'STUCK',     label: 'Macet',     icon: '⚠️' },
   ];
   ```
   Masing-masing menampilkan badge hitungan dari `pipelineSummary`.

   **b) Visual Stepper (3 titik per baris):**
   Implementasi komponen `<PipelineStepper status={entry.status} isStuck={entry.isStuck} />`:
   ```jsx
   function PipelineStepper({ status, isStuck }) {
     const steps = [
       { label: 'Antrean',   done: ['QUEUED','SUBMITTED','CONFIRMED'].includes(status) },
       { label: 'Eksekusi',  done: ['SUBMITTED','CONFIRMED'].includes(status) },
       { label: 'On-Chain',  done: status === 'CONFIRMED' },
     ];
     const failedStep = status === 'FAILED' ? getFailedStepIndex(/*from errorStage*/) : -1;
     
     return (
       <div className="flex items-center space-x-1">
         {steps.map((s, i) => (
           <>
             <div className={`w-3 h-3 rounded-full ${
               failedStep === i ? 'bg-red-500'
               : s.done ? 'bg-emerald-500'
               : isStuck ? 'bg-amber-500 animate-pulse'
               : 'bg-gray-400'
             }`} title={s.label} />
             {i < 2 && <div className={`w-6 h-0.5 ${
               steps[i+1].done ? 'bg-emerald-500' : 'bg-gray-400'
             }`} />}
           </>
         ))}
       </div>
     );
   }
   ```
   **Mapping `error_stage` → step index untuk penanda merah:**
   - `MIDDLEWARE_*` → step 0 (Antrean)
   - `WORKER_*` → step 1 (Eksekusi)
   - `INDEXER_*` → step 2 (On-Chain)

   **c) Kolom tabel:**
   | Kolom | Lebar | Konten |
   |-------|-------|--------|
   | ID | 120px | `{correlationId.slice(0,8)}...` + tombol copy + badge `Web2`/`Web3` |
   | Pipeline | 140px | `<PipelineStepper>` |
   | Status | 80px | Badge warna + teks (`STUCK` jika `isStuck`) |
   | Durasi | 80px | `{durationMs}ms` atau `{(durationMs/1000).toFixed(1)}s` |
   | Tx Hash | 120px | Link ke `/tx/{txHash}` (potong 8 char + `...`) |
   | Updated | 100px | Time-ago format (`3s ago`, `1m ago`) |
   | Aksi | 40px | Tombol `🔍` → buka Error Inspector |

   **d) Animasi baris baru masuk:**
   Gunakan CSS transition `@keyframes fadeIn { from { opacity:0; background: rgba(59,130,246,0.1) } to { opacity:1; background:transparent } }` pada baris yang `updatedAt` berubah sejak polling terakhir. Bandingkan `data` lama vs baru di `useEffect`.

4. **Bagian 3 — Error Inspector Drawer / Modal:**

   **Komponen**: `<ErrorInspectorDrawer entry={selectedEntry} onClose={...} />`
   Drawer muncul dari kanan layar (Tailwind `fixed inset-y-0 right-0 w-96 z-50 transform transition-transform`).

   **Konten drawer:**
   ```jsx
   <div>
     {/* Header */}
     <h3>Detail Pipeline: {entry.correlationId}</h3>
     
     {/* Timeline vertikal */}
     <Timeline>
       <Step time={entry.queuedAt}   label="Masuk Antrean" active />
       <Step time={entry.submittedAt} label="Tx Terkirim"  active={!!entry.submittedAt} />
       <Step time={entry.confirmedAt} label="On-Chain"     active={!!entry.confirmedAt} />
     </Timeline>
     
     {/* Error Box (hanya tampil jika FAILED/STUCK) */}
     {(entry.status === 'FAILED' || entry.isStuck) && (
       <div className="mt-4 p-3 bg-red-900/30 border border-red-500 rounded">
         <p className="text-red-400 font-bold text-sm">
           ❌ Gagal di tahap: {entry.errorStage || 'Tidak diketahui'}
         </p>
         <pre className="text-xs text-red-300 mt-2 whitespace-pre-wrap">
           {entry.errorMessage || 'Tidak ada pesan error.'}
         </pre>
       </div>
     )}
     
     {/* Saran aksi otomatis */}
     {entry.errorStage && (
       <div className="mt-3 p-2 bg-gray-800 rounded text-xs">
         💡 <b>Saran:</b> {ERROR_STAGE_HINTS[entry.errorStage]}
       </div>
     )}
   </div>
   ```
   **Mapping saran aksi:**
   ```js
   const ERROR_STAGE_HINTS = {
     MIDDLEWARE_DB_WRITE:    'Periksa koneksi PostgreSQL dan ketersediaan container qrypscan_db_container.',
     MIDDLEWARE_RMQ_PUBLISH: 'Periksa status RabbitMQ: systemctl status rabbitmq-server',
     WORKER_REDIS_NONCE:    'Periksa Redis dan kunci ezsign:wallet_nonces: redis-cli HGETALL ezsign:wallet_nonces',
     WORKER_VAULT_SIGN:     'Periksa status unseal Vault: curl http://127.0.0.1:8200/v1/sys/health',
     WORKER_BESU_RPC:       'Periksa Besu Node 5: curl -X POST http://127.0.0.1:8545 -H "Content-Type:application/json" -d \'...eth_blockNumber...\'',
     WORKER_ABI_ENCODE:     'Payload audit tidak valid. Periksa field userHash/dataHash di pesan RabbitMQ.',
     INDEXER_SYNC_ERROR:    'Periksa proses indexer dan koneksi WebSocket ke ws://127.0.0.1:8546',
   };
   ```

#### Kriteria Penerimaan (*Definition of Done*):
- [ ] Seluruh status 6 layanan dan alur transaksi dapat dipantau dalam **1 tab browser** tanpa perlu membuka terminal.
- [ ] Saat transaksi dikirim dari Qrypta/Postman, perpindahan visual *stepper* dari `QUEUED` $\rightarrow$ `SUBMITTED` $\rightarrow$ `CONFIRMED` terlihat langsung di layar dalam jeda maksimal 4 detik.
- [ ] Fitur Pause/Resume berjalan lancar untuk keperluan presentasi.
- [ ] Error Inspector menampilkan `error_stage`, `error_message`, dan saran aksi yang relevan untuk setiap kegagalan.
- [ ] Halaman responsive dan terbaca jelas di tampilan proyektor (dark mode, kontras tinggi).

---

### MILESTONE 4: Pengujian Skenario Kegagalan (*Chaos Testing* & Validasi Demo)
**Target:** Memastikan halaman `/monitor` benar-benar akurat mendeteksi masalah nyata dan tidak mengganggu stabilitas sistem utama.  
**Estimasi Waktu:** 0.5 Hari

#### Rincian Pekerjaan:

**Catatan**: Pastikan seluruh layanan menyala terlebih dahulu via `./ezsign-ctl.sh start`, buka `/monitor` di browser, lalu jalankan skenario satu per satu.

1. **Uji Skenario 1 — TX-Worker Mati (*Silent Failure Test*):**
   ```bash
   # Terminal 1: Hentikan tx-worker
   pkill -f "node tx-worker/src/index.js"
   
   # Terminal 2: Kirim request audit
   curl -X POST http://127.0.0.1:3000/api/v1/verify-identity \
     -H 'Content-Type: application/json' \
     -d '{"uuid":"test-chaos-001","client_type":"web2","docType":"KTP"}'
   
   # Amati di /monitor:
   # - ≤15s: Kartu TX-Worker → MERAH (DOWN) karena key heartbeat expired
   # - ≤30s: Baris transaksi test-chaos-001 → badge STUCK kuning
   # - Pesan tetap tertahan di RabbitMQ (queueReady bertambah 1)
   ```
   **Hasil yang diharapkan:** Dalam 15 detik kartu TX-Worker berubah merah (`DOWN`); transaksi tetap di `QUEUED`, dan setelah 30 detik otomatis muncul label **`STUCK`**.

2. **Uji Skenario 2 — HashiCorp Vault Terkunci / Mati:**
   ```bash
   # Terminal 1: Matikan Vault
   pkill -f "vault server"
   
   # Terminal 2: Nyalakan tx-worker (agar coba proses pesan)
   cd /home/ganen/ezsign-core && node tx-worker/src/index.js &
   
   # Terminal 3: Kirim request
   curl -X POST http://127.0.0.1:3000/api/v1/verify-identity \
     -H 'Content-Type: application/json' \
     -d '{"uuid":"test-chaos-002","client_type":"web2","docType":"KTP"}'
   
   # Amati di /monitor:
   # - Kartu Vault → MERAH (DOWN)
   # - Baris transaksi → FAILED, error_stage = WORKER_VAULT_SIGN
   # - Klik baris → Error Inspector menampilkan pesan koneksi ditolak
   ```
   **Hasil yang diharapkan:** Kartu Vault merah (`DOWN`); transaksi langsung berubah menjadi `FAILED` dengan `error_stage = 'WORKER_VAULT_SIGN'` dan pesan error koneksi/seal terbaca di Error Inspector.

3. **Uji Skenario 3 — Besu Node 5 Bermasalah (Simulasi SPOF):**
   ```bash
   # Matikan hanya proses node5 (port 30308 + RPC 8545 + WS 8546)
   # Cari PID:
   ps aux | grep "config-node5" | grep -v grep
   kill <PID_NODE5>
   
   # Amati di /monitor:
   # - Kartu Besu → MERAH (DOWN), blockHeight = null
   # - Sync Lag → N/A atau STALE
   # - Halaman TETAP RESPONSIF (tidak hang/freeze)
   # - Jika ada tx diproses worker → FAILED dengan error_stage WORKER_BESU_RPC
   ```
   **Hasil yang diharapkan:** Kartu Besu merah (`DOWN`), halaman `/monitor` tetap responsif (tidak *freeze* berkat timeout 2 detik), dan *Sync Lag* terdeteksi.

4. **Uji Skenario 4 — RabbitMQ Overload / DLQ Test:**
   ```bash
   # Matikan tx-worker, kirim 25 request berturut-turut
   pkill -f "node tx-worker/src/index.js"
   for i in $(seq 1 25); do
     curl -s -X POST http://127.0.0.1:3000/api/v1/verify-identity \
       -H 'Content-Type: application/json' \
       -d "{\"uuid\":\"flood-$i\",\"client_type\":\"web2\",\"docType\":\"KTP\"}" &
   done; wait
   
   # Amati di /monitor:
   # - Kartu RabbitMQ: queueReady naik ke 25
   # - Kartu berubah KUNING jika > 20 ready
   # - Seluruh 25 baris muncul sebagai QUEUED, lalu STUCK setelah 30s
   ```

5. **Audit Beban Koneksi Database:**
   ```bash
   # Buka /monitor di browser selama 10 menit, lalu cek:
   docker exec qrypscan_db_container psql -U postgres -d qrypscan_db -c \
     "SELECT count(*) AS total_conn, 
             count(*) FILTER (WHERE state = 'active') AS active,
             count(*) FILTER (WHERE state = 'idle') AS idle
      FROM pg_stat_activity WHERE datname = 'qrypscan_db';"
   ```
   **Hasil yang diharapkan:** Jumlah koneksi aktif stabil dan tidak melebihi anggaran pool (tetap di bawah 50 koneksi). Idealnya nol penambahan koneksi baru karena `systemHealth` menggunakan pool eksisting dan probe Redis/RabbitMQ menggunakan koneksi ephemeral yang langsung ditutup.

#### Kriteria Penerimaan (*Definition of Done*):
- [ ] Seluruh 4 skenario kegagalan terdeteksi secara akurat di UI tanpa perlu membuka log terminal.
- [ ] Tidak terjadi *connection leak* atau lonjakan CPU/RAM berlebih pada `qrypscan/api` dan PostgreSQL.
- [ ] Halaman `/monitor` memiliki waktu respon ≤ 2.5 detik bahkan saat 2+ layanan DOWN (dibuktikan dengan Network tab di browser DevTools).
- [ ] Screenshot/rekaman layar setiap skenario disimpan untuk dokumentasi Bab 4.

---

### MILESTONE 5 (TAHAP LANJUTAN / PRA-BAB 4): Integrasi Prometheus + Grafana
**Target:** Melengkapi sistem dengan telemetri *time-series* standar industri untuk kebutuhan pengambilan data grafik performa, *load testing*, dan dokumentasi Bab 4 skripsi.  
**Estimasi Waktu:** 2 Hari *(Dikerjakan setelah Milestone 1–4 stabil)*

#### Rincian Pekerjaan:
1. **Deploy Stack Observability (Docker Compose):**
   - Tambahkan container `prometheus` (dengan batas retensi `--storage.tsdb.retention.time=7d` dan *memory limit* 512MB) serta `grafana` (*memory limit* 512MB).
2. **Aktivasi Native Metrics Bawaan:**
   - **Hyperledger Besu:** Aktifkan flag `--metrics-enabled --metrics-host=0.0.0.0 --metrics-port=9545` pada node Besu.
   - **RabbitMQ:** Aktifkan plugin `rabbitmq_prometheus` (port `15692`).
   - **HashiCorp Vault:** Konfigurasi blok `telemetry { prometheus_retention_time = "30s" }` untuk endpoint `/v1/sys/metrics`.
   - **Middleware (Fastify):** Tambahkan library `prom-client` pada endpoint `/metrics` untuk merekam durasi HTTP dan rasio error 4xx/5xx.
3. **Pembangunan 1 Custom Exporter Ringan (~100 baris Node.js):**
   - Mengekspos metrik bisnis yang tidak tersedia secara bawaan ke format Prometheus:
     - `ezsign_wallet_nonce_drift` (Selisih *nonce* Redis `ezsign:wallet_nonces` vs Besu RPC).
     - `qrypscan_indexer_sync_lag_blocks` (Selisih blok Besu vs PostgreSQL).
     - `ezsign_audit_cache_status_total` (Jumlah baris per status di `audit_log_cache`, di-*scrape* per 15 detik dengan 1 koneksi tunggal).
4. **Penyusunan Dashboard Grafana & Opsional Embed:**
   - Buat 1 dashboard berisi 5 baris (*row*) sesuai 5 domain telemetri (*Blockchain Core, KMS & Security, Queue & Worker, Pipeline Status, API Gateway*).
   - Export JSON dashboard ke repositori Git (*Dashboard-as-Code*) untuk keamanan konfigurasi.
   - *(Opsional)* Sematkan 2–3 panel grafik utama Grafana (misal: TPS & Latensi API) ke bagian bawah halaman `/monitor` via `<iframe>` agar tetap dalam 1 tab.

#### Kriteria Penerimaan (*Definition of Done*):
- [ ] Grafana menampilkan grafik historis 5 domain telemetri secara stabil saat dilakukan *stress testing*.
- [ ] File JSON dashboard tersimpan di Git sehingga dapat direproduksi otomatis jika container dibangun ulang.

---

## 5. Matriks Risiko & Mitigasi

| Risiko Teknis | Dampak | Mitigasi yang Diterapkan |
| :--- | :--- | :--- |
| **Connection Starvation PostgreSQL** | API GraphQL lambat atau gagal merespons karena batas 100 koneksi penuh. | Menggunakan pool eksisting `qrypscan/api`, menerapkan *in-memory cache* 4 detik pada backend, dan membatasi query tabel hanya 50 baris terakhir dengan indeks `updated_at DESC`. |
| **SPOF Besu Node 5** | Jika Node 5 mati, TX-Worker dan Indexer berhenti bersamaan, dan halaman monitoring ikut macet. | Memasang *timeout* ketat 2.000 ms pada semua *probe* di `systemHealthService` sehingga UI tetap responsif melaporkan status `DOWN`. |
| **Silent Failure di TX-Worker** | Transaksi nyangkut di `QUEUED` tanpa error di database. | Kombinasi Redis TTL *Heartbeat* (deteksi worker mati dalam 15 detik) + logika UI *Stuck Detector* (peringatan otomatis jika `QUEUED` > 30 detik). |
| **Overload RAM Server (Saat Milestone 5)** | Container Prometheus/Grafana mengganggu 6 node Besu yang berjalan di server yang sama. | Membatasi retensi Prometheus hanya 7 hari dan memasang *hard memory limit* di konfigurasi Docker Compose. |
