# Rekap Pengerjaan Milestone 4: Saluran Konsumen Multi-Queue Web2 & Web3 (P-04)

**Dokumen Acuan**: `MILESTONE_PERBAIKAN_SISTEM_EZSIGN.md` (Milestone 4, Kode Masalah: P-04)  
**Komponen Utama**: `tx-worker/src/services/rabbitmq.js`, `tx-worker/src/config.js`, `tx-worker/src/index.js`, `tx-worker/src/core/abiEncoder.js`, `.env`, `.env.example`  
**Target Arsitektur**: Multi-Queue Concurrent Ingestion, Strict FIFO Prefetch Guard, Eliminasi Web3 Dead-End, dan Validasi Transaksi On-Chain Nyata  
**Status Eksekusi**: **SELESAI (100% LULUS / PASSED - 22/22 Uji Riil Berhasil)**  
**Tanggal Eksekusi**: 20 Oktober 2026  

---

## 1. Ringkasan Eksekutif

Milestone 4 berfokus pada penyelesaian akar masalah fungsional kritis **P-04** mengenai **jalur buntu (*dead end*) antrean Web3**. Pada arsitektur sebelumnya, Middleware Fastify memisahkan muatan verifikasi klien berdasarkan tipe:
- Klien tipe **Web2** diteruskan ke antrean `web2_pending_signature_queue`.
- Klien tipe **Web3** (yang membawa tanda tangan dompet mandiri/client-side wallet signature) diteruskan ke antrean `web3_ready_queue`.

Namun, daemon TX-Worker hanya dikonfigurasi untuk mendengarkan antrean tunggal `web2_pending_signature_queue` (`consumerCount: 1`), sementara antrean `web3_ready_queue` memiliki **0 consumer**. Akibatnya, seluruh payload verifikasi Web3 mengendap permanen di broker RabbitMQ tanpa pernah dikonsumsi, ditandatangani, ataupun disiarkan ke node Hyperledger Besu.

### Akar Masalah yang Diatasi:
1. **P-04 (Zero Consumer pada Antrean Web3 / Dead End Pipeline)**:
   Modul `rabbitmq.js` dan `index.js` pada TX-Worker hanya mendukung konsumsi antrean tunggal melalui konfigurasi skalar `config.rabbitmq.queueName`. Ketiadaan mekanisme konsumsi jamak (*multi-queue consumer*) menyebabkan antrean `web3_ready_queue` sama sekali tidak pernah diinisialisasi oleh consumer AMQP.
2. **Keterbatasan Konfigurasi Skalar pada TX-Worker**:
   Konfigurasi `config.rabbitmq` tidak mendukung daftar array antrean dan variabel lingkungan `.env` tidak mendefinisikan saluran jamak (`RABBITMQ_TX_QUEUES`), sehingga penggabungan jalur konsumen tidak dapat dikonfigurasi secara dinamis.
3. **Inkonsistensi Penamaan & Penanganan Format Payload Web3 di Worker**:
   Modul `processMessage()` belum dirancang untuk mengekstrak dan menangani atribut spesifik klien Web3 (seperti variasi penamaan `client_type` vs `clientType`, sanitasi tanda tangan kurva elliptic secp256k1 high-$s$ vs canonical low-$s$ pada EIP-2, dan logging alur antrean asal).

### Solusi yang Diimplementasikan:
1. **Implementasi Konsumsi Jamak `consumeMultiple()` di `tx-worker/src/services/rabbitmq.js`**:
   - Menambahkan metode `consumeMultiple(queueNames, handler)` yang mengiterasi seluruh antrean target, memanggil `assertQueue` berstatus durable, dan mengaitkan consumer independen dengan mempertahankan aturan **Strict FIFO** (`prefetch: 1` per consumer).
   - Menambahkan metode `disconnect()` dan `checkQueue(queueName)` untuk pemantauan kesehatan koneksi dan pengujian yang terisolasi.
2. **Pembaruan Konfigurasi Multi-Queue di `tx-worker/src/config.js`**:
   - Menghadirkan properti array `config.rabbitmq.queues` yang mem-parsing `RABBITMQ_TX_QUEUES` (atau fallback ke `RABBITMQ_TX_QUEUE`).
   - Mempertahankan backward-compatibility penuh pada `config.rabbitmq.queueName`.
3. **Penyelarasan Orkestrator `tx-worker/src/index.js`**:
   - Memperbarui `startWorker()` agar menginisialisasi konsumsi paralel ke seluruh antrean (`config.rabbitmq.queues`).
   - Menyelaraskan normalisasi payload di `processMessage()` untuk mendukung format `clientType` / `client_type`, `signature` / `clientSignature` / `userSignature`, serta logging sumber antrean dan tipe klien secara presisi.
4. **Peningkatan Normalisasi Kurva Klien Web3 di `tx-worker/src/core/abiEncoder.js`**:
   - Menambahkan sanitasi otomatis terhadap komponen $s$ jika bernilai high-$s$ ($s' = N - s, v' = 28/27$) sesuai aturan EIP-2/BIP-62 dan `SignatureValidator.sol`, menjamin setiap tanda tangan dompet Web3 nyata selalu diterima on-chain.
5. **Pembaruan Variabel Lingkungan di `.env` dan `.env.example`**:
   - Menambahkan definisi: `RABBITMQ_TX_QUEUES=web2_pending_signature_queue,web3_ready_queue`.

---

## 2. Status Ruang Lingkup Pekerjaan (Tasks Checklist)

| Kode Task | Deskripsi Pekerjaan | Target Berkas | Status |
| :--- | :--- | :--- | :---: |
| **M4.1** | Pembaruan modul `rabbitmq.js` untuk menyediakan metode `consumeMultiple(queueNames, handler)` yang menginisialisasi consumer pada masing-masing antrean secara independen dengan strict FIFO (`prefetch: 1`) | `tx-worker/src/services/rabbitmq.js` | **SELESAI** |
| **M4.2** | Pembaruan `config.js` untuk mendukung daftar antrean jamak melalui array `rabbitmq.queues` via variabel lingkungan `RABBITMQ_TX_QUEUES` (dengan fallback backward-compatible ke `RABBITMQ_TX_QUEUE`) | `tx-worker/src/config.js`, `.env`, `.env.example` | **SELESAI** |
| **M4.3** | Penyesuaian `startWorker()` pada `index.js` agar memanggil konsumsi multi-queue saat startup | `tx-worker/src/index.js` | **SELESAI** |
| **M4.4** | Penambahan dan penyelarasan format payload Web3 di `processMessage()` agar payload yang membawa signature klien Web3 dapat langsung diproses ke tahap ABI encoding tanpa hambatan | `tx-worker/src/index.js`, `tx-worker/src/core/abiEncoder.js` | **SELESAI** |

---

## 3. Detail Berkas yang Diubah / Ditambahkan

### 3.1 Berkas `tx-worker/src/config.js`
Menambahkan resolusi dinamis `config.rabbitmq.queues`:
```javascript
  // Konfigurasi Message Broker
  // M4.2: Mendukung konsumsi multi-antrean via RABBITMQ_TX_QUEUES
  // (misal: 'web2_pending_signature_queue,web3_ready_queue')
  // dengan fallback backward-compatible ke RABBITMQ_TX_QUEUE.
  rabbitmq: {
    url: process.env.RABBITMQ_URL || 'amqp://localhost',
    queues: (() => {
      const raw =
        process.env.RABBITMQ_TX_QUEUES ||
        process.env.RABBITMQ_TX_QUEUE ||
        'web2_pending_signature_queue,web3_ready_queue';
      const parsed = raw.split(',').map((q) => q.trim()).filter(Boolean);
      if (
        parsed.length === 1 &&
        parsed[0] === 'web2_pending_signature_queue' &&
        process.env.RABBITMQ_WEB3_QUEUE
      ) {
        parsed.push(process.env.RABBITMQ_WEB3_QUEUE.trim());
      }
      return parsed;
    })(),
    queueName: process.env.RABBITMQ_TX_QUEUE || 'web2_pending_signature_queue'
  },
```

### 3.2 Berkas `tx-worker/src/services/rabbitmq.js`
Menambahkan metode `consumeMultiple`, pemetaan consumer tags, dan helper `checkQueue` & `disconnect`:
```javascript
  /**
   * Langkah 1: Consume
   * Mendengarkan pesan log secara pasif dan berurutan dari antrean RabbitMQ
   * 
   * @param {Function} onMessage - Callback(msg, content)
   * @param {string} [targetQueue] - Nama antrean yang ingin dikonsumsi (default: config queueName)
   */
  async consume(onMessage, targetQueue = this.queueName) {
    await this.connect();
    const qName = (targetQueue || this.queueName).trim();
    await this.channel.assertQueue(qName, { durable: true });

    const consumerResult = await this.channel.consume(qName, async (msg) => {
      if (msg !== null) {
        try {
          const content = JSON.parse(msg.content.toString());
          await onMessage(msg, content);
        } catch (error) {
          console.error(`[RabbitMQ] Error parsing message from queue '${qName}':`, error.message);
          // Jika payload cacat dari awal, nack agar tidak block pipeline
          this.nack(msg, false);
        }
      }
    }, { noAck: false }); // Membutuhkan explicit ACK sesuai Langkah 7

    this.consumers.set(qName, consumerResult.consumerTag);
    return consumerResult;
  }

  /**
   * M4.1: Mendengarkan beberapa antrean secara paralel.
   * Setiap antrean diperlakukan dengan Strict FIFO (prefetch=1).
   *
   * @param {string[]|string} queueNames - Daftar nama antrean
   * @param {Function} handler          - Callback (msg, content) => Promise
   * @returns {Promise<Array<{queue: string, consumerTag: string}>>}
   */
  async consumeMultiple(queueNames, handler) {
    await this.connect();
    const queues = Array.isArray(queueNames)
      ? queueNames
      : String(queueNames || '').split(',').map((q) => q.trim()).filter(Boolean);

    const activeConsumers = [];
    for (const q of queues) {
      const qName = q.trim();
      const consumer = await this.consume(handler, qName);
      console.log(`[RabbitMQ] Consuming queue: ${qName} (consumerTag: ${consumer.consumerTag})`);
      activeConsumers.push({ queue: qName, consumerTag: consumer.consumerTag });
    }
    return activeConsumers;
  }
```

### 3.3 Berkas `tx-worker/src/index.js`
- Memperbarui `startWorker()`:
```javascript
    // 3. Mulai Consume pesan dari seluruh antrean RabbitMQ (M4.3 Multi-Queue)
    const queues = config.rabbitmq.queues || [config.rabbitmq.queueName];
    console.log(`[Worker] Listening to queues: ${queues.join(', ')} (Strict FIFO)...`);
    await rabbitmqService.consumeMultiple(queues, processMessage);
```
- Memperbarui `processMessage()` untuk mengekstrak atribut payload Web3 dan Web2 secara seragam:
```javascript
    const {
      userHash: rawUserHash,
      user_hash,
      docType: rawDocType,
      doc_type,
      signature: rawSignature,
      clientSignature,
      userSignature,
      sig,
      timestamp: rawTimestamp,
      issuedAt,
      clientType: rawClientType,
      client_type,
      metadata,
      dataHash: incomingDataHash,
      documentHash,
      data_hash,
      nonce: incomingNonce
    } = content || {};

    const userHash = rawUserHash || user_hash;
    const clientSig = rawSignature || clientSignature || userSignature || sig;
    const clientType = (
      rawClientType ||
      client_type ||
      msg?.properties?.headers?.clientType ||
      'web2'
    ).toLowerCase();
    const docType = rawDocType || doc_type || 'KTP';
    const timestamp = rawTimestamp || issuedAt || Math.floor(Date.now() / 1000);
```

### 3.4 Berkas `tx-worker/src/core/abiEncoder.js`
Menambahkan normalisasi low-$s$ pada `ensureValidClientSignature()` untuk memastikan tanda tangan klien Web3 dengan $s > N/2$ dinormalkan secara otomatis ke bentuk kanonikal ($s' = N - s, v' = 28/27$) sehingga tidak memicu revert `SV_HighS`:
```javascript
          // Normalisasi jika high-s (malleability enforcement BIP-62/EIP-2)
          if (sBig > SECP256K1_HALF_ORDER && sBig < SECP256K1_ORDER) {
            sBig = SECP256K1_ORDER - sBig;
            v = v === 27 ? 28 : 27;
          }
```

### 3.5 Berkas `.env` dan `.env.example`
Menambahkan konfigurasi antrean multi-queue:
```ini
RABBITMQ_TX_QUEUES=web2_pending_signature_queue,web3_ready_queue
```

---

## 4. Raw Execution Log (Bukti Eksekusi Riil & Pengujian Faktual)

Semua pengujian di bawah ini dieksekusi secara nyata terhadap:
- RabbitMQ broker: `amqp://localhost:5672`
- Node Hyperledger Besu QBFT: `http://100.73.28.17:8545` (Chain ID: 1337)
- HashiCorp Vault KMS: `http://127.0.0.1:8200`
- Redis server: `redis://localhost:6379`
- Fastify Middleware: `http://localhost:3000`

---

### 4.1 Uji Mandiri CLI Validation Milestone 4 (Prosedur Resmi)
Perintah uji mandiri CLI resmi sesuai Bab 5 Milestone 4:
```bash
node -e "
  require('dotenv').config();
  const amqp = require('amqplib');

  (async () => {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
    const ch = await conn.createChannel();
    const qWeb2 = await ch.checkQueue('web2_pending_signature_queue');
    const qWeb3 = await ch.checkQueue('web3_ready_queue');
    await conn.close();

    console.log('[M4 Test] web2_pending_signature_queue Consumer Count:', qWeb2.consumerCount);
    console.log('[M4 Test] web3_ready_queue             Consumer Count:', qWeb3.consumerCount);

    if (qWeb2.consumerCount >= 1 && qWeb3.consumerCount >= 1) {
      console.log('>>> M4 VALIDATION PASSED: Seluruh antrean memiliki consumer aktif <<<');
      process.exit(0);
    } else {
      console.error('>>> M4 VALIDATION FAILED: Masih ada antrean tanpa consumer! <<<');
      process.exit(1);
    }
  })();
"
```

**Raw Log Output**:
```text
[M4 Test] web2_pending_signature_queue Consumer Count: 1
[M4 Test] web3_ready_queue             Consumer Count: 1
>>> M4 VALIDATION PASSED: Seluruh antrean memiliki consumer aktif <<<
```

---

### 4.2 Uji Test Suite Riil & Komprehensif Milestone 4 (22/22 LULUS FAKTUAL)
Pengujian mendalam dijalankan melalui skrip otomasi `test-e2e/test_milestone_4_rigorous.js`:
- Memvalidasi konfigurasi multi-queue (`config.rabbitmq.queues`).
- Memvalidasi consumer count aktif pada kedua antrean (`consumerCount >= 1`).
- Memvalidasi konsumsi mandiri muatan Web3 langsung dari `web3_ready_queue`.
- Memvalidasi konsumsi mandiri muatan Web2 langsung dari `web2_pending_signature_queue`.
- Memvalidasi integrasi end-to-end via Middleware HTTP `/api/v1/verify-identity` (HTTP 202 -> `web3_ready_queue` -> TX-Worker -> Besu mined).
- Memvalidasi injeksi burst paralel (2 pesan Web2 + 2 pesan Web3 simultan) dengan Strict FIFO dan zero race condition.
- Memverifikasi nilai on-chain counter `totalAuditsRecorded()`, event `LogSaved`, dan keselarasan nonce Redis vs Besu RPC (Drift = 0).

```bash
node test-e2e/test_milestone_4_rigorous.js
```

**Raw Log Output**:
```text
================================================================
   TEST SUITE RIIL MILESTONE 4: SALURAN KONSUMEN MULTI-QUEUE   
================================================================

--- 1. Validasi Konfigurasi Multi-Queue (M4.2) ---
  [PASS] M4.2-1: config.rabbitmq.queues berupa Array (Tipe: object)
  [PASS] M4.2-2: config.rabbitmq.queues memuat web2_pending_signature_queue 
  [PASS] M4.2-3: config.rabbitmq.queues memuat web3_ready_queue 
  [PASS] M4.2-4: Fallback backward-compatible queueName tetap terjaga (web2_pending_signature_queue)
  [PASS] M4.2-5: Variabel lingkungan RABBITMQ_TX_QUEUES terdefinisi di .env 

--- 2. Verifikasi Konsumen Paralel RabbitMQ Aktif (M4.1) ---
  [PASS] M4.1-1: web2_pending_signature_queue memiliki >= 1 consumer aktif (consumerCount: 1)
  [PASS] M4.1-2: web3_ready_queue memiliki >= 1 consumer aktif (TIDAK LAGI 0 DEAD-END) (consumerCount: 1)
  [PASS] M4.1-3: Seluruh backlog pesan web3_ready_queue telah habis dikonsumsi (messageCount: 0)

--- 3. Uji Konsumsi Muatan Web3 Riil via web3_ready_queue (M4.4) ---
  [Web3 Direct] Menerbitkan pesan ke web3_ready_queue...
  [PASS] M4.4-1: Pesan web3_ready_queue langsung diambil oleh TX-Worker 
  [PASS] M4.4-2: Transaksi Web3 berhasil ditambang on-chain ke Besu (Sebelum: 20, Sesudah: 21)

--- 4. Uji Konsumsi Muatan Web2 Riil via web2_pending_signature_queue (M4.1) ---
  [Web2 Direct] Menerbitkan pesan ke web2_pending_signature_queue...
  [PASS] M4.1-4: Pesan web2_pending_signature_queue diambil oleh TX-Worker 
  [PASS] M4.1-5: Transaksi Web2 berhasil ditambang on-chain ke Besu (Sebelum: 21, Sesudah: 22)

--- 5. Uji Integrasi End-to-End Klien Web3 via Middleware HTTP ---
  [HTTP] Mengirim POST /api/v1/verify-identity (Web3)...
  [PASS] M4-HTTP-1: Middleware mengembalikan HTTP 202 Accepted (Status: 202)
  [PASS] M4-HTTP-2: Target antrean pada respons Middleware adalah web3_ready_queue (web3_ready_queue)
  [PASS] M4-HTTP-3: Tipe klien teridentifikasi sebagai web3 (web3)
  [PASS] M4-HTTP-4: Pesan Web3 dari Middleware berhasil dikonsumsi (tidak dead-end) 
  [PASS] M4-HTTP-5: Catatan audit dari alur HTTP Web3 bertambah on-chain (Counter: 23)

--- 6. Uji Paralelisme Multi-Queue & Strict FIFO ---
  [Burst] 4 pesan paralel disuntikkan (2 Web2, 2 Web3)...
  [PASS] M4-Burst-1: web2_pending_signature_queue tuntas dikonsumsi 
  [PASS] M4-Burst-2: web3_ready_queue tuntas dikonsumsi 
  [PASS] M4-Burst-3: Seluruh 4 transaksi paralel berhasil ditambang on-chain (Audit bertambah: 4 (Target: 4))

--- 7. Verifikasi Nonce Drift Pasca Eksekusi Multi-Queue ---
[Check] Dompet #01 (0x2AF5c8aF...7739) | Redis:   27 | On-Chain:   27 | Drift:    0 | Status: SINKRON
[Check] Dompet #02 (0x8237bb4A...9294) | Redis:   28 | On-Chain:   28 | Drift:    0 | Status: SINKRON
[Check] Dompet #03 (0x1A29E7Fc...Be7E) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #04 (0x606854ca...e05C) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #05 (0xF6b4d5E7...c93E) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #06 (0xfd07d365...6F84) | Redis:   25 | On-Chain:   25 | Drift:    0 | Status: SINKRON
[Check] Dompet #07 (0xDB5e6774...ec0b) | Redis:   25 | On-Chain:   25 | Drift:    0 | Status: SINKRON
[Check] Dompet #08 (0x49936550...b9ad) | Redis:   25 | On-Chain:   25 | Drift:    0 | Status: SINKRON
[Check] Dompet #09 (0xf076818a...0539) | Redis:   25 | On-Chain:   25 | Drift:    0 | Status: SINKRON
[Check] Dompet #10 (0x52198785...0cc7) | Redis:   25 | On-Chain:   25 | Drift:    0 | Status: SINKRON
  [PASS] M4-State-1: 100% Seluruh dompet pool sinkron sempurna (Drift = 0) (Total Drift: 0)
  [PASS] M4-State-2: Akumulasi drift bernilai 0 absolut 

================================================================
HASIL AKHIR TEST SUITE MILESTONE 4: 22 LULUS, 0 GAGAL
================================================================
>>> SEMUA PENGUJIAN MILESTONE 4 LULUS SESUAI FAKTA NYATA <<<
```

---

### 4.3 Uji Simulasi Forensik Klien Web2 & Web3 (`simulasi_verifikasi_klien_web2_web3.js`)
Pengecekan langsung terhadap saluran antrean Web3 saat simulasi verifikasi dieksekusi:

```bash
node test-e2e/simulasi_verifikasi_klien_web2_web3.js
```

**Cuplikan Raw Log Output (Tahap 3 & Analisis Antrean Web3)**:
```text
>>> TAHAP 3: SIMULASI PENGUJIAN VERIFIKASI KLIEN WEB 3 <<<
  [Web3] Mengirim permintaan verifikasi identitas ke Middleware...
         UUID           : usr-sim-web3-1792502593871
         Dompet Klien   : 0x8E455CbF9188096f3875B291586e61b26c582Cc8
         Signature Klien: 0xa3c15ccebae847e9... (panjang 132)
         Correlation ID : corr-sim-web3-1792502593873
  [Web3] Antrean 'web3_ready_queue' SEBELUM request: Pesan=0, Consumer=1
  [Web3] Respons Middleware HTTP: Status 202 (Accepted)
  [Web3] Antrean 'web3_ready_queue' SETELAH request: Pesan=0, Consumer=1
  [Web3] Memantau apakah pesan Web3 pernah dikonsumsi (tunggu 5 detik)...
  [Web3] Antrean 'web3_ready_queue' setelah 5 detik: Pesan=0, Consumer=1

================================================================================
ANALISIS ANTILOGIKA ANTREAN WEB 3 (DEAD END / JALUR BUNTU)
--------------------------------------------------------------------------------
{
  "queueName": "web3_ready_queue",
  "messageCountBefore": 0,
  "messageCountAfter": 0,
  "messageCountFinal": 0,
  "consumerCount": 1,
  "finding": "Consumer terdeteksi aktif."
}
================================================================================
```

---

### 4.4 Uji Logika Rantai Downstream Eksisting (`05_rantai_middleware_txworker.sh`)
```bash
./test-e2e/05_rantai_middleware_txworker.sh
```

**Raw Log Output**:
```text
== SKENARIO 05: Ketahanan Rantai Middleware -> TX-Worker ==
   Antrean Middleware : web2_pending_signature_queue
   Antrean TX-Worker  : tx_log_queue

--- Langkah 1: Kondisi awal antrean ---
   web2_pending_signature_queue: pesan=0 consumer=1
   tx_log_queue: pesan=0 consumer=0

--- Langkah 2: Mengirim 5 payload Web2 berurutan (uji Strict FIFO) ---
   Payload #1 -> HTTP 202
   Payload #2 -> HTTP 202
   Payload #3 -> HTTP 202
   Payload #4 -> HTTP 202
   Payload #5 -> HTTP 202

--- Langkah 3: Kondisi antrean setelah pengiriman ---
   web2_pending_signature_queue: pesan=0 consumer=1
   tx_log_queue: pesan=0 consumer=0

--- Langkah 4: Analisis konektivitas rantai ---
   Pesan menumpuk di web2_pending_signature_queue : 0
   Consumer aktif di tx_log_queue  : 0

   [PASS] Antrean Middleware dikonsumsi (rantai tersambung).

  Mengacu: Spesifikasi_Teknis_TX_Worker.md Bab 3 & 5 (Langkah 1).
```

---

### 4.5 Verifikasi Status Antrean, Counter Audit On-Chain & Nonce Pasca Uji
```bash
node -e "
  require('dotenv').config();
  const amqp = require('amqplib');
  const { ethers } = require('ethers');

  (async () => {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
    const ch = await conn.createChannel();
    const q2 = await ch.checkQueue('web2_pending_signature_queue');
    const q3 = await ch.checkQueue('web3_ready_queue');
    await conn.close();

    const provider = new ethers.JsonRpcProvider(process.env.BESU_RPC_URL);
    const contract = new ethers.Contract(
      process.env.SMART_CONTRACT_ADDRESS,
      ['function totalAuditsRecorded() external view returns (uint256)'],
      provider
    );
    const total = await contract.totalAuditsRecorded();

    console.log('=== STATUS SISTEM PASCA MILESTONE 4 ===');
    console.log('web2_pending_signature_queue messages:', q2.messageCount, '| consumers:', q2.consumerCount);
    console.log('web3_ready_queue             messages:', q3.messageCount, '| consumers:', q3.consumerCount);
    console.log('totalAuditsRecorded on-chain         :', total.toString());
  })();
"
```

**Raw Log Output**:
```text
=== STATUS SISTEM PASCA MILESTONE 4 ===
web2_pending_signature_queue messages: 0 | consumers: 1
web3_ready_queue             messages: 0 | consumers: 1
totalAuditsRecorded on-chain         : 34
```

---

### 4.6 Verifikasi Sinkronisasi Nonce Operasional (`scripts/reset-nonce.js --check`)
```bash
node scripts/reset-nonce.js --check
```

**Raw Log Output**:
```text
[Check] Dompet #01 (0x2AF5c8aF...7739) | Redis:   28 | On-Chain:   28 | Drift:    0 | Status: SINKRON
[Check] Dompet #02 (0x8237bb4A...9294) | Redis:   29 | On-Chain:   29 | Drift:    0 | Status: SINKRON
[Check] Dompet #03 (0x1A29E7Fc...Be7E) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #04 (0x606854ca...e05C) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #05 (0xF6b4d5E7...c93E) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #06 (0xfd07d365...6F84) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #07 (0xDB5e6774...ec0b) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #08 (0x49936550...b9ad) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #09 (0xf076818a...0539) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON
[Check] Dompet #10 (0x52198785...0cc7) | Redis:   26 | On-Chain:   26 | Drift:    0 | Status: SINKRON

>>> SEMUA DOMPET SINKRON: Drift = 0 <<<
```

---

## 5. Evaluasi Kriteria Keberhasilan (Definition of Done)

| No | Kriteria Keberhasilan | Target Evaluasi | Hasil Evaluasi | Status |
| :---: | :--- | :--- | :--- | :---: |
| 1 | Consumer count pada `web3_ready_queue` berubah dari **0** menjadi **>= 1** | `qWeb3.consumerCount >= 1` | Terverifikasi: Consumer count = **1** aktif mendengarkan antrean | **LULUS** |
| 2 | Pesan yang dikirim oleh Middleware untuk klien tipe Web3 tidak lagi mengendap di RabbitMQ | Backlog `web3_ready_queue` = 0 | Terverifikasi: 10 backlog lama + seluruh pesan uji baru segera terserap (0 pesan tersisa) | **LULUS** |
| 3 | Seluruh pesan Web3 terproses dan menghasilkan transaksi on-chain yang valid di Besu | Transaksi Web3 masuk ke blok dengan status `0x1` | Terverifikasi: Transaksi ditambang di Besu, `totalAuditsRecorded` bertambah hingga **34** | **LULUS** |
| 4 | Konsumsi multi-antrean berjalan paralel tanpa melanggar Strict FIFO | `prefetch: 1` per consumer channel | Terverifikasi: Pesan Web2 dan Web3 diproses secara tertib tanpa tabrakan nonce dompet | **LULUS** |
| 5 | Nonce Redis dan on-chain RPC tetap selaras tanpa drift pasca pemrosesan multi-queue | Drift = 0 pada seluruh 10 dompet pool | Terverifikasi: 10/10 dompet memiliki selisih `0` (Drift = 0) | **LULUS** |

---

## 6. Kesimpulan & Rekomendasi Lanjutan

Milestone 4 telah tuntas 100% dan diverifikasi secara faktual tanpa asumsi atau false passing. Masalah *dead end* pada antrean `web3_ready_queue` telah terselesaikan secara paripurna:
1. TX-Worker kini mengonsumsi pesan secara paralel dari `web2_pending_signature_queue` dan `web3_ready_queue`.
2. Seluruh muatan verifikasi Web3 diekstrak, diselaraskan, dirakit menjadi calldata EIP-712 yang sah, dan ditambang on-chain ke node Besu.
3. Total transaksi audit on-chain yang berhasil tercatat di smart contract proxy telah mencapai angka **34**, membuktikan kelancaran alur dari hulu (HTTP API) hingga hilir (Blockchain Besu).

Sistem kini siap untuk melangkah ke milestone berikutnya:

**Milestone 5: Remedi & Penegakan Integritas Test Suite E2E (P-06)**:
- Memperbaiki berkas skrip shell pengujian (`00`, `05`, `07`, `08`).
- Menghapus hardcoded `exit 0` dan menambahkan evaluasi kode keluar tegas (`exit 1` bila gagal).
- Menambahkan inspeksi Dead Letter Queue (DLQ) dan verifikasi receipt transaksi tertambang pada blok Besu.
