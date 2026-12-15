# Catatan Perubahan Perbaikan Kesalahan Variabel

Dokumen ini mencatat seluruh perubahan yang dilakukan pada komponen Middleware dan TX-Worker untuk memperbaiki kesalahan variabel lingkungan, penyelarasan nama antrean, dan penyelarasan skema payload antrean.

## 1. Ruang Lingkup

Perbaikan dibatasi pada komponen berikut:

- `middleware` (produsen pesan antrean)
- `tx-worker` (konsumen pesan antrean)

Bagian smart contract dan blockchain tidak diubah. Berkas dan variabel berikut tidak disentuh:

- `SMART_CONTRACT_ADDRESS` dan nilai placeholder-nya
- `BESU_CHAIN_ID` dan pembacaan konfigurasi chain ID
- `BESU_RPC_URL` dan seluruh logika RPC node (Besu)
- Definisi ABI, alamat kontrak, dan parameter transaksi on-chain

## 2. Ringkasan Perbaikan

| ID | Masalah | Tindakan Perbaikan |
| :--- | :--- | :--- |
| K-01 | Nama antrean produsen berbeda dengan konsumen (`web2_pending_signature_queue` dibanding `tx_log_queue` yang hardcoded) | Ditambahkan satu variabel bersama `RABBITMQ_TX_QUEUE`. Middleware mempublikasikan ke `txQueue`, TX-Worker mengonsumsi dari `RABBITMQ_TX_QUEUE`. |
| K-02 | Skema payload tidak selaras; TX-Worker membutuhkan `encodedData` yang tidak dikirim Middleware | Middleware kini meneruskan field `encodedData` (fallback ke `data`) pada payload antrean. TX-Worker membaca `encodedData` dengan fallback `data`. |
| K-07 | `VAULT_ADDR` dan `REDIS_URL` hanya memakai nilai fallback internal | Dicantumkan secara eksplisit pada berkas `.env`. |
| E-09 | Log injeksi variabel `.env` oleh dotenv memenuhi keluaran log | Pemanggilan dotenv diubah menjadi mode `quiet: true`. |
| E-10 | Pemanggilan `dotenv.config()` berulang hingga lima kali pada modul TX-Worker | Pemuatan dotenv dipusatkan sekali pada `tx-worker/src/config.js` dengan penjaga global, dan pada `middleware/src/utils/config.js`. Seluruh modul membaca dari konfigurasi terpusat. |

## 3. Perubahan Berkas `.env`

### 3.1 Variabel yang Ditambahkan

| Variabel | Nilai | Keterangan |
| :--- | :--- | :--- |
| `RABBITMQ_TX_QUEUE` | `web2_pending_signature_queue` | Antrean bersama yang dipakai Middleware (produsen) dan TX-Worker (konsumen). |
| `VAULT_ADDR` | `http://127.0.0.1:8200` | Alamat Vault KMS dicantumkan eksplisit. |
| `REDIS_URL` | `redis://localhost:6379` | Alamat Redis state store dicantumkan eksplisit. |

### 3.2 Konteks Penempatan

Bagian Message Broker:

```
RABBITMQ_URL=amqp://localhost:5672
RABBITMQ_QUEUE=ezsign_logging_queue
RABBITMQ_WEB2_QUEUE=web2_pending_signature_queue
RABBITMQ_WEB3_QUEUE=web3_ready_queue
RABBITMQ_TX_QUEUE=web2_pending_signature_queue
```

Bagian Vault dan Wallet Pool:

```
VAULT_ADDR=http://127.0.0.1:8200
REDIS_URL=redis://localhost:6379
```

## 4. Perubahan Berkas Middleware

### 4.1 `middleware/src/utils/config.js`

Perubahan:

1. Pemanggilan dotenv diubah menjadi senyap.
2. Ditambahkan properti `txQueue` pada objek `config`.

Sebelum:

```javascript
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
```

Sesudah:

```javascript
dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true });
```

Sebelum:

```javascript
  rabbitmqUrl: RABBITMQ_URL,
  secretKey: SECRET_KEY,
  web2Queue: process.env.RABBITMQ_WEB2_QUEUE || 'web2_pending_signature_queue',
  web3Queue: process.env.RABBITMQ_WEB3_QUEUE || 'web3_ready_queue',
```

Sesudah:

```javascript
  rabbitmqUrl: RABBITMQ_URL,
  secretKey: SECRET_KEY,
  txQueue: process.env.RABBITMQ_TX_QUEUE || process.env.RABBITMQ_WEB2_QUEUE || 'web2_pending_signature_queue',
  web2Queue: process.env.RABBITMQ_WEB2_QUEUE || 'web2_pending_signature_queue',
  web3Queue: process.env.RABBITMQ_WEB3_QUEUE || 'web3_ready_queue',
```

### 4.2 `middleware/src/service/logger_core.js`

Perubahan:

1. Ditambahkan properti `this.txQueue` pada konstruktor.
2. Ditambahkan pengisian field `encodedData` pada payload antrean.
3. Target antrean untuk klien Web2 diubah dari `web2Queue` menjadi `txQueue`.

Penambahan pada konstruktor:

```javascript
    this.txQueue =
      dependencies.config?.txQueue ||
      process.env.RABBITMQ_TX_QUEUE ||
      this.web2Queue;
```

Penambahan field payload:

```javascript
    const encodedData = payload.encodedData || payload.data;
    if (encodedData) {
      queuedPayload.encodedData = encodedData;
    }
```

Perubahan target antrean Web2:

```javascript
      targetQueue = this.txQueue;
      await this.rabbitmq.publishToQueue(this.txQueue, queuedPayload, {
        headers: {
          correlationId: context.correlationId || '',
          clientType: 'web2'
        }
      });
```

### 4.3 `middleware/index.js`

Perubahan:

1. Nilai `txQueue` diteruskan dari konfigurasi ke `LoggerCoreService`.

Sebelum:

```javascript
    config: {
      web2Queue: config.web2Queue,
      web3Queue: config.web3Queue
    }
```

Sesudah:

```javascript
    config: {
      txQueue: config.txQueue,
      web2Queue: config.web2Queue,
      web3Queue: config.web3Queue
    }
```

## 5. Perubahan Berkas TX-Worker

### 5.1 `tx-worker/src/config.js`

Perubahan:

1. Pemuatan dotenv dipusatkan sekali dengan penjaga global dan mode senyap.
2. Nama antrean konsumen diambil dari `RABBITMQ_TX_QUEUE`, bukan lagi hardcoded `tx_log_queue`.

Sebelum:

```javascript
require('dotenv').config();
...
  rabbitmq: {
    url: process.env.RABBITMQ_URL || 'amqp://localhost',
    queueName: 'tx_log_queue'
  },
```

Sesudah:

```javascript
const path = require('path');

if (!global.__EZSIGN_DOTENV_LOADED__) {
  require('dotenv').config({
    path: path.resolve(process.cwd(), '.env'),
    quiet: true
  });
  global.__EZSIGN_DOTENV_LOADED__ = true;
}
...
  rabbitmq: {
    url: process.env.RABBITMQ_URL || 'amqp://localhost',
    queueName: process.env.RABBITMQ_TX_QUEUE || 'web2_pending_signature_queue'
  },
```

### 5.2 `tx-worker/src/services/rabbitmq.js`

Perubahan:

1. Menghapus pemanggilan dotenv lokal.
2. Menggunakan konfigurasi terpusat untuk URL dan nama antrean.

Sebelum:

```javascript
require('dotenv').config();
const amqp = require('amqplib');

class RabbitMQService {
  constructor() {
    this.url = process.env.RABBITMQ_URL || 'amqp://localhost';
    this.queueName = 'tx_log_queue';
    this.connection = null;
    this.channel = null;
  }
```

Sesudah:

```javascript
const amqp = require('amqplib');
const config = require('../config');

class RabbitMQService {
  constructor() {
    this.url = config.rabbitmq.url;
    this.queueName = config.rabbitmq.queueName;
    this.connection = null;
    this.channel = null;
  }
```

### 5.3 `tx-worker/src/index.js`

Perubahan:

1. Menghapus pemanggilan dotenv lokal dan memuat konfigurasi terpusat.
2. Catatan log koneksi memakai nama antrean dari konfigurasi.
3. Dokumentasi pembacaan payload `encodedData` diselaraskan.

Sebelum:

```javascript
require('dotenv').config();
const walletManager = require('./core/walletManager');
```

Sesudah:

```javascript
const config = require('./config');
const walletManager = require('./core/walletManager');
```

Sebelum:

```javascript
    console.log('[Worker] Connecting and listening to tx_log_queue (Strict FIFO)...');
```

Sesudah:

```javascript
    console.log(`[Worker] Connecting and listening to ${config.rabbitmq.queueName} (Strict FIFO)...`);
```

### 5.4 `tx-worker/src/core/txBuilder.js`

Perubahan:

1. Menghapus pemanggilan dotenv lokal.
2. Mengambil nilai dari konfigurasi terpusat tanpa mengubah nilai default.

Sebelum:

```javascript
require('dotenv').config();

class TxBuilder {
  constructor() {
    this.smartContractAddress = process.env.SMART_CONTRACT_ADDRESS || '';
    this.chainId = process.env.BESU_CHAIN_ID ? parseInt(process.env.BESU_CHAIN_ID, 10) : undefined;
    this.gasLimit = 500000;
    this.gasPrice = 0;
  }
```

Sesudah:

```javascript
const config = require('../config');

class TxBuilder {
  constructor() {
    this.smartContractAddress = config.tx.smartContractAddress;
    this.chainId = config.besu.chainId;
    this.gasLimit = config.tx.gasLimit;
    this.gasPrice = config.tx.gasPrice;
  }
```

Catatan: nilai `gasLimit` (500000) dan `gasPrice` (0) tetap sama karena sumber nilai pada `config.tx`. Logika smart contract dan chain ID tidak diubah.

### 5.5 `tx-worker/src/core/walletManager.js`

Perubahan:

1. Menghapus pemanggilan dotenv lokal.
2. Sumber `WALLET_POOL` diambil dari konfigurasi terpusat.

Sebelum:

```javascript
require('dotenv').config();

class WalletManager {
  constructor() {
    const walletsEnv = process.env.WALLET_POOL || '';
    this.walletPool = walletsEnv.split(',').map(w => w.trim()).filter(w => w !== '');
```

Sesudah:

```javascript
const config = require('../config');

class WalletManager {
  constructor() {
    this.walletPool = config.wallet.pool;
```

### 5.6 `tx-worker/src/services/vault.js`

Perubahan:

1. Menghapus pemanggilan dotenv lokal.
2. URL dan token Vault diambil dari konfigurasi terpusat.

Sebelum:

```javascript
require('dotenv').config();
const axios = require('axios');

class VaultService {
  constructor() {
    this.vaultUrl = process.env.VAULT_ADDR || 'http://localhost:8200';
    this.vaultToken = process.env.VAULT_TOKEN || '';
  }
```

Sesudah:

```javascript
const axios = require('axios');
const config = require('../config');

class VaultService {
  constructor() {
    this.vaultUrl = config.vault.url;
    this.vaultToken = config.vault.token;
  }
```

Catatan: endpoint penandatanganan Vault tidak diubah pada tahap perbaikan variabel ini.

### 5.7 `tx-worker/src/services/redis.js`

Perubahan:

1. Menghapus pemanggilan dotenv lokal.
2. URL Redis dan hash key diambil dari konfigurasi terpusat.

Sebelum:

```javascript
require('dotenv').config();
const { createClient } = require('redis');

class RedisService {
  constructor() {
    this.client = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379'
    });
    ...
    this.hashKey = 'ezsign:wallet_nonces';
  }
```

Sesudah:

```javascript
const { createClient } = require('redis');
const config = require('../config');

class RedisService {
  constructor() {
    this.client = createClient({
      url: config.redis.url
    });
    ...
    this.hashKey = config.redis.hashKey;
  }
```

### 5.8 `tx-worker/src/services/besu.js`

Perubahan:

1. Menghapus pemanggilan dotenv lokal.
2. URL RPC diambil dari konfigurasi terpusat.

Sebelum:

```javascript
require('dotenv').config();
const axios = require('axios');

class BesuService {
  constructor() {
    this.rpcUrl = process.env.BESU_RPC_URL || 'http://localhost:8545';
  }
```

Sesudah:

```javascript
const axios = require('axios');
const config = require('../config');

class BesuService {
  constructor() {
    this.rpcUrl = config.besu.rpcUrl;
  }
```

Catatan: metode `sendRawTransaction` dan `getTransactionCount` tidak diubah.

## 6. Efek Pemetaan Antrean

| Komponen | Sebelum | Sesudah |
| :--- | :--- | :--- |
| Middleware (Web2) | `web2_pending_signature_queue` | `RABBITMQ_TX_QUEUE` (nilai: `web2_pending_signature_queue`) |
| TX-Worker (konsumen) | `tx_log_queue` (hardcoded) | `RABBITMQ_TX_QUEUE` (nilai: `web2_pending_signature_queue`) |

Hasil: nama antrean produsen dan konsumen menjadi identik. Antrean Web3 (`web3_ready_queue`) tidak diubah.

## 7. Efek Skema Payload

| Field | Middleware Mengirim | TX-Worker Membaca |
| :--- | :--- | :--- |
| `userHash` | Ya | Tidak dibutuhkan langsung |
| `docType` | Ya | Tidak dibutuhkan langsung |
| `timestamp` | Ya | Tidak dibutuhkan langsung |
| `metadata` | Ya | Tidak dibutuhkan langsung |
| `clientType` | Ya | Tidak dibutuhkan langsung |
| `signature` | Ya | Tidak dibutuhkan langsung |
| `encodedData` | Ya (dari payload klien, fallback `data`) | Ya (fallback `data`) |

Hasil: TX-Worker memperoleh field `encodedData` yang dibutuhkan pada `tx-worker/src/index.js`.

## 8. Hasil Verifikasi

| No | Butir Verifikasi | Hasil |
| :--- | :--- | :--- |
| 1 | Pemeriksaan sintaks `node --check` pada 12 berkas | Lulus |
| 2 | `config.rabbitmq.queueName` TX-Worker | `web2_pending_signature_queue` |
| 3 | `config.txQueue` Middleware | `web2_pending_signature_queue` |
| 4 | Kesamaan antrean produsen dan konsumen | Identik |
| 5 | Uji simulasi `LoggerCoreService.process()` | Publikasi ke antrean benar; payload memuat `encodedData` |
| 6 | Pemanggilan dotenv tersisa | Satu kali per komponen (`tx-worker/src/config.js`, `middleware/src/utils/config.js`) |
| 7 | Sisa string `tx_log_queue` pada kode aktif | Tidak ada |
| 8 | Pembacaan `process.env` langsung di TX-Worker di luar `config.js` | Tidak ada |

## 9. Catatan Tambahan

- `txBuilder.chainId` masih bernilai `undefined` karena `BESU_CHAIN_ID` belum diisi pada `.env`. Variabel ini termasuk kategori blockchain sehingga tidak diubah pada perbaikan ini.
- `SMART_CONTRACT_ADDRESS` masih bernilai placeholder. Variabel ini termasuk kategori smart contract sehingga tidak diubah pada perbaikan ini.
- Perbaikan integrasi endpoint Vault (K-03) dan modul ABI encoding (K-04) berada di luar lingkup perbaikan variabel dan tidak dikerjakan pada tahap ini.
