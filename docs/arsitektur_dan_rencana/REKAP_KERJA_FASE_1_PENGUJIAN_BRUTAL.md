# Rekap Kerja Fase 1 — Suite Uji Brutal Dalam Server (`ezsign-core/test-e2e-brutal-internal/`)

**Dokumen Rujukan:**
- [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md)
- [REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md)

**Target Fase:** Fase 1 — Suite Uji Brutal Dalam Server (White-Box, Kriptografi Web2/Web3, Beban Campuran, & Chaos Engineering)  
**Tanggal Eksekusi & Verifikasi Akhir:** 2026-12-11  
**Prinsip Evaluasi:** **Zero Fake-Pass** (seluruh KPI diuji nyata terhadap layanan aktif tanpa bypass; kegagalan nyata dicatat `GAGAL` beserta bukti empiris dan akar masalah teknis di kode/konfigurasi).

---

## 1. Ringkasan Eksekutif Status KPI Fase 1

Dari 5 skrip uji brutal yang dibangun dan dijalankan pada [test-e2e-brutal-internal](file:///home/ganen/ezsign-core/test-e2e-brutal-internal), **3 suite berstatus `LULUS` penuh** dan **2 suite berstatus `GAGAL` akibat 2 temuan cacat riil di sistem produksi** (total **55/59 check lulus**, **4 check gagal**, tanpa *fake pass*):

| Skrip Target | Deskripsi KPI Fase 1 | Status | Skor Check | Ringkasan Bukti Empiris / Akar Masalah Kegagalan |
| :--- | :--- | :---: | :---: | :--- |
| [01_brutal_web2_upstream.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/01_brutal_web2_upstream.js) | Jalur Web2 nyata (`MOCK_EZSIGN_API=false`) vs HTTP stub: `200 Valid` E2E, `404`, `500`, `Latency >250ms`, & injeksi NIK/PII mentah | **GAGAL** | `16 / 17` | Skenario `200 Valid` (`62.64 ms`, block `#1716`, `0x1`, terindeks GraphQL), `404` (`400`), `500` (`502`), timeout `350 ms` diputus `164.63 ms` (`502`), serta PII top-level/UUID semua **LULUS**. Namun sub-uji `(e2)` **GAGAL** karena PII di dalam objek `metadata` (`nik`, `fullName`, `identityNumber`) diterima `HTTP 202` dan diteruskan mentah ke broker RabbitMQ. |
| [02_brutal_web3_crypto_attacks.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/02_brutal_web3_crypto_attacks.js) | 8 vektor serangan Web3 HTTP + injeksi langsung payload cacat ke `web3_ready_queue` (nol fallback Web2) | **LULUS** | `12 / 12` | **8/8 vektor serangan HTTP ditolak tegas (`400`/`401`)**, replay 5x paralel hanya meloloskan 1 tx (`202`) & menolak 4 (`401`), dan **4/4 payload racun langsung di `web3_ready_queue`** ditolak TX-Worker (`FAILED`, `WORKER_ABI_ENCODE`, `tx_hash=null`, masuk `web3_ready_queue_dlq`), `totalDrift = 0`. |
| [03_brutal_web3_eip712_e2e.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/03_brutal_web3_eip712_e2e.js) | Web3 E2E autentik 20 dompet independen + oracle dekode calldata `ecrecover` on-chain + QrypScan GraphQL | **LULUS** | `9 / 9` | **20/20** diterima `202` (`avg 21.69 ms`, `p95 29.51 ms`), **20/20** `CONFIRMED` (`0x1`), **20/20** calldata `ecrecover(digest, clientSignature) === walletKlienAsli` & guarantor cocok, **20/20** event `LogSaved` terindeks di DB & GraphQL, `totalDrift = 0`. |
| [04_brutal_mixed_load_and_race.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/04_brutal_mixed_load_and_race.js) | Beban campuran `1.000` tx (`500 Web2 + 500 Web3`) + `50` racun acak @ konkurensi `60` | **GAGAL** | `5 / 8` | `1.000/1.000` valid diterima `202` (`8.233 ms`, `124.5 req/s`), `25/25` racun HTTP ditolak `4xx`, `25/25` racun antrean ke DLQ tanpa memblokir antrean, `0` error `nonce too low`, `totalDrift = 0`. Namun hanya **`954/1.000` `CONFIRMED`** (`21/25` sampel Web3) karena **`GapResolver` menyuntikkan `46` transaksi kosong (`0 ETH` ke diri sendiri)** yang menimpa/menggusur tepat **`46` transaksi valid** di mempool Besu (`rpcTxNull = 46/46`). |
| [05_brutal_infra_chaos.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/05_brutal_infra_chaos.sh) | Chaos Engineering: 2/6 & 3/6 validator Besu mati, kill/restart paksa `tx-worker` + `vault` + `redis`, `GapResolver`, & `syncLag == 0` | **LULUS** | `13 / 13` | Konsensus tetap jalan saat `2/6` validator mati (`10/10` mined `0x1`), berhenti aman saat `3/6` mati (`totalDrift=0`) lalu pulih (`3/3` mined), `20/20` transaksi selamat pasca `SIGKILL` `tx-worker` + `vault` & restart `redis` (`0` hilang, `0` duplikat, `DLQ=0`), `GapResolver` memulihkan drift `+7 -> 0`, dan QrypScan `syncLag === 0` (`SYNCED`). |

---

## 2. Artifak Suite Uji yang Dibangun

Seluruh berkas suite uji ditempatkan di [test-e2e-brutal-internal](file:///home/ganen/ezsign-core/test-e2e-brutal-internal):

- [_common.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/_common.js): Utilitas terpusat untuk HTTP client (`fetch` + `AbortController`), JSON-RPC Besu, GraphQL QrypScan, PostgreSQL pool (`ezsign,public`), RabbitMQ (`amqplib`), audit nonce Redis vs RPC (`checkNonceDrift`), pembuat signature high-`s` malleable (`makeMalleableHighSSignature`), dekoder calldata `recordVerification` + `ecrecover` (`decodeRecordVerificationCalldata`), dan `TestReporter` JSON.
- [01_brutal_web2_upstream.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/01_brutal_web2_upstream.js): Menguji proses `node middleware/index.js` terisolasi di port `3091` dengan `MOCK_EZSIGN_API=false` terhadap server stub HTTP upstream lokal (`EZSIGN_API_TIMEOUT=150`), serta inspeksi byte-level RabbitMQ (`web2_pending_signature_queue`), PostgreSQL, dan Besu.
- [02_brutal_web3_crypto_attacks.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/02_brutal_web3_crypto_attacks.js): Menguji 8 vektor serangan kriptografi di gerbang HTTP dan 4 vektor racun injeksi langsung ke `web3_ready_queue`.
- [03_brutal_web3_eip712_e2e.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/03_brutal_web3_eip712_e2e.js): Menguji 20 dompet Web3 independen end-to-end hingga verifikasi kriptografis calldata on-chain dan GraphQL.
- [04_brutal_mixed_load_and_race.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/04_brutal_mixed_load_and_race.js): Menguji beban acak 500 Web2 + 500 Web3 + 25 racun HTTP + 25 racun queue pada konkurensi 60 hingga mempool kosong, disertai audit receipt, sampel calldata Web3, log `tx-worker`, dan `GapResolver`.
- [05_brutal_infra_chaos.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/05_brutal_infra_chaos.sh) & [_chaos_helper.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/_chaos_helper.js): Orkestrator fault injection node Besu (`node0`, `node1`, `node2`), `tx-worker`, `vault`, `redis-server`, pengujian `GapResolver`, dan verifikasi `syncLag == 0`.
- [run_all_phase1.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/run_all_phase1.sh): Runner berurutan untuk kelima skrip Fase 1 (mengembalikan exit code `1` jika ada suite yang gagal).
- Hasil JSON mentah setiap eksekusi tersimpan di [results](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/results).

---

## 3. Rincian Eksekusi Teknis & Hasil Verifikasi Per Suite

### 3.1 Suite 01 — Web2 Real Upstream (`01_brutal_web2_upstream.js`) — **GAGAL (`16/17`)**

**Rujukan hasil:** [01_brutal_web2_upstream.json](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/results/01_brutal_web2_upstream.json)  
**Setup:** Server HTTP stub upstream lokal di `http://127.0.0.1:44649/api/v1` dan instance riil [middleware/index.js](file:///home/ganen/ezsign-core/middleware/index.js) di `127.0.0.1:3091` dengan `MOCK_EZSIGN_API=false`, `EZSIGN_API_TIMEOUT=150`, `NODE_ENV=production`.

1. **Skenario `(a)` Upstream `200 Valid` — LULUS (`5/5`):**
   - Middleware memanggil `GET /api/v1/users/web2-valid-1796959345084/verify` ke stub HTTP dengan header `x-correlation-id: p1-w2-valid-1796959345084` dan merespons `HTTP 202` dalam `62.64 ms`.
   - `tx-worker` memproses pesan ke Besu: `tx_hash = 0x3728b58e96f44ee439b9879a9cbcc2486cad1e20448fcb7f2f8ad3bb2eed2102`, blok `#1716`, receipt `status = 0x1`.
   - QrypScan GraphQL (`auditCacheByCorrelationId` & `auditEventsByTx`) mengembalikan status `CONFIRMED` beserta event `AuditRecordCreated` dan `LogSaved`.
2. **Skenario `(b)` Upstream `404` — LULUS (`2/2`):**
   - Respons HTTP `400 VALIDATION_FAILED` (`12.9 ms`), `0` baris di `ezsign.audit_log_cache` dan `ezsign.identity_mappings`.
3. **Skenario `(c)` Upstream `500` — LULUS (`2/2`):**
   - Respons HTTP `502 EXTERNAL_API_ERROR` (`6.68 ms`), `0` baris di `ezsign.audit_log_cache` dan `ezsign.identity_mappings`.
4. **Skenario `(d)` Latency `350 ms` (`> 250 ms`) — LULUS (`2/2`):**
   - Klien [ezsign_api.js](file:///home/ganen/ezsign-core/middleware/src/repository/ezsign_api.js#L9-L62) memutus panggilan pada batas timeout `150 ms`; middleware mengembalikan `HTTP 502 EXTERNAL_API_ERROR` dalam `164.63 ms` (`< 300 ms`), `0` baris ditulis ke DB atau antrean.
5. **Skenario `(e)` Injeksi NIK/PII Mentah — PARSIAL (`3/4` LULUS, `1` GAGAL):**
   - **`(e1)` & `(e3)` Top-level PII + NIK di `uuid` (`LULUS`):** Payload menyertakan `uuid: "web2-pii-3201887766550001-..."`, `nik`, `identityNumber`, dan `fullName` di level root. [controller.js](file:///home/ganen/ezsign-core/middleware/src/api/controller.js#L150-L164) membuang atribut root ilegal dan mengganti `uuid` dengan `userHash` HMAC (`0xdc0703784e66341c7d2f0e0b4162779259fc228c69232a97b39bed55ac31b5b5`). Terbukti `0` byte PII mentah di RabbitMQ (`msgLen=378`), `audit_log_cache`, `public.ezsign_audit_events`, dan Besu calldata/logs (`tx=0x5e5350877b43e77696255752f8e6491387b07409853c5b3a60fe48e59a7b51f9`).
   - **`(e2)` PII di dalam objek `metadata` (`GAGAL`):** Payload menyertakan `metadata: { nik: "3275998877660002", fullName: "Siti_Metadata_PII_1796959345084", identityNumber: "3275998877660002" }`.
     - **Bukti Kegagalan:** Middleware menerima permintaan (`HTTP 202`) dan menerbitkan payload JSON ke `web2_pending_signature_queue` **berisi plaintext `nik`, `fullName`, dan `identityNumber`**.
     - **Akar Masalah:** Skema Ajv `verifyIdentitySchema` di [controller.js](file:///home/ganen/ezsign-core/middleware/src/api/controller.js#L48) menerima `metadata: { type: 'object' }` tanpa validasi/larangan key PII, dan [logger_core.js](file:///home/ganen/ezsign-core/middleware/src/service/logger_core.js#L361) meneruskan `metadata` tanpa sanitasi ke broker RabbitMQ.
     - **Catatan `(e4)` (`LULUS`):** Pada hilir DB `audit_log_cache`, `public.ezsign_audit_events`, dan calldata Besu (`tx=0x38ecaf6f8163d5ece89b7c578dc2856dc46e40c767b70e7cd0beee9ef457e4ad`), PII mentah tersebut tidak muncul karena `tx-worker` meng-hash `metadata` menjadi `dataHash` sebelum eksekusi transaksi.
6. **Skenario `(f)` Drift Akhir — LULUS:** `totalDrift = 0` di seluruh 10 dompet pool.

---

### 3.2 Suite 02 — Serangan Kriptografi Web3 (`02_brutal_web3_crypto_attacks.js`) — **LULUS (`12/12`)**

**Rujukan hasil:** [02_brutal_web3_crypto_attacks.json](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/results/02_brutal_web3_crypto_attacks.json)

| Uji Serangan | Target | Hasil Observasi Nyata | Status |
| :--- | :--- | :--- | :---: |
| **Vektor 1:** `signature: "0x"` & kosong `""` | Middleware HTTP | Ditolak `HTTP 400` (`VALIDATION_WEB3_SIG_INVALID` & schema error) | **LULUS** |
| **Vektor 2:** Random 65-byte garbage | Middleware HTTP | Ditolak `HTTP 400` / `HTTP 401 VALIDATION_WEB3_SIGNER_MISMATCH` | **LULUS** |
| **Vektor 3:** Signer Spoofing (dompet B tanda tangan klaim A) | Middleware HTTP | Ditolak `HTTP 401 VALIDATION_WEB3_SIGNER_MISMATCH` | **LULUS** |
| **Vektor 4:** High-`s` Malleability (`s > SECP256K1_HALF_ORDER`) | Middleware HTTP | Ditolak `HTTP 400 VALIDATION_WEB3_SIG_INVALID` (`isHighS=true`) | **LULUS** |
| **Vektor 5:** `v` invalid (`0`, `1`, `99`) & `r = 0` | Middleware HTTP | 4/4 sub-uji ditolak `HTTP 400 VALIDATION_WEB3_SIG_INVALID` | **LULUS** |
| **Vektor 6:** Payload Tampering (`docType` & `metadata` diubah) | Middleware HTTP | Ditolak `HTTP 400 VALIDATION_WEB3_PAYLOAD_TAMPERED` | **LULUS** |
| **Vektor 7:** Replay Attack 5x paralel (`Idempotency-Key` beda) | Middleware + Redis | Tepat `1x HTTP 202` (confirmed `0x08aded68...7189`), `4x HTTP 401` | **LULUS** |
| **Vektor 8:** Expired Challenge (`ttlSeconds=1`, tunggu `2.2s`) | Middleware + Redis | Ditolak `HTTP 401 VALIDATION_WEB3_CHALLENGE_EXPIRED` | **LULUS** |
| **Injeksi Langsung Queue (`web3_ready_queue`):** `0x`, spoofing, high-`s`, expired | TX-Worker (`abiEncoder.js`) | 4/4 `FAILED` (`error_stage = WORKER_ABI_ENCODE`, `tx_hash = null`), nol fallback virtual Web2, 4/4 masuk `web3_ready_queue_dlq`, `totalDrift = 0` | **LULUS** |

---

### 3.3 Suite 03 — Web3 EIP-712 End-to-End Autentik (`03_brutal_web3_eip712_e2e.js`) — **LULUS (`9/9`)**

**Rujukan hasil:** [03_brutal_web3_eip712_e2e.json](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/results/03_brutal_web3_eip712_e2e.json)

- **Jumlah Dompet Uji:** `20` dompet Web3 independen (`ethers.Wallet.createRandom()`).
- **Latensi HTTP `/verify-identity`:** `min 15.36 ms | avg 21.69 ms | p50 18.49 ms | p95 29.51 ms | p99 29.51 ms | max 45.97 ms`.
- **Verifikasi Lintas Lapis:**
  - `20/20` diterima Middleware `HTTP 202`.
  - `20/20` berstatus `CONFIRMED` di `ezsign.audit_log_cache`.
  - `20/20` receipt Besu berstatus `0x1` (contoh `txHash`: `0x5902956d...ddf9`, `0xcc5b65c0...d56b`, `0x182ed1cb...0441`).
  - **Oracle Kriptografi On-Chain:** `20/20` dekode calldata `recordVerification` membuktikan `ethers.recoverAddress(digest, clientSignature) === walletKlienAsli` dan `guarantorSignature` cocok `0xFE3B557E8Fb62b89F4916B721be55cEb828dBd73`.
  - `20/20` event `LogSaved` terverifikasi di receipt log, tabel `public.ezsign_audit_events`, dan QrypScan GraphQL (`auditCacheByCorrelationId` + `auditEventsByTx`).
  - `totalDrift = 0` pada seluruh 10 dompet pool.

---

### 3.4 Suite 04 — Beban Campuran Brutal Web2 + Web3 (`04_brutal_mixed_load_and_race.js`) — **GAGAL (`5/8`)**

**Rujukan hasil:** [04_brutal_mixed_load_and_race.json](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/results/04_brutal_mixed_load_and_race.json)  
**Konfigurasi Beban:** `500 Web2 + 500 Web3 EIP-712 sah + 25 racun HTTP + 25 racun antrean langsung`, diacak dengan Fisher-Yates shuffle pada konkurensi `60`.

- **Metrik Kinerja & Ketahanan yang LULUS (`5/8`):**
  - `1.000/1.000` request valid diterima `HTTP 202` (`500/500 Web2`, `500/500 Web3`) dalam `8.233 ms` (`124.50 req/s`).
  - Latensi Web2 `/verify-identity`: `min 52.74 | avg 213.36 | p50 176.25 | p95 439.13 | p99 864.58 | max 867.91 ms`.
  - Latensi Web3 penuh (`challenge + signTypedData + verify-identity`): `min 187.41 | avg 725.96 | p50 609.06 | p95 1456.45 | p99 1877.60 | max 1923.08 ms`.
  - `25/25` racun HTTP di tengah beban ditolak `4xx`.
  - `25/25` racun antrean langsung (`web3_ready_queue`) diisolasi TX-Worker ke `FAILED` (`WORKER_ABI_ENCODE`) & `web3_ready_queue_dlq` tanpa memblokir antrean (`prefetch=1`).
  - `0` kemunculan error `'nonce too low'` di `tx-worker.log` dan `0` nonce drift (`totalDrift = 0`) di seluruh 10 wallet pool.

- **Kegagalan Nyata yang Ditemukan (`3/8` Check GAGAL):**
  - `CONFIRMED` di `ezsign.audit_log_cache`: **`954 / 1.000`** (`46` tertahan selamanya di `SUBMITTED`).
  - Mined `status === 0x1` di Besu: **`954 / 1.000`**.
  - Audit kriptografi 25 sampel Web3 acak: **`21 / 25`** (4 sampel Web3 ikut termasuk ke dalam 46 transaksi yang hilang dari mempool).
  - **Bukti & Akar Masalah Teknis (`GapResolver` Mempool Overwrite Bug):**
    1. Konfigurasi [genesis.json](file:///home/ganen/besu/genesis.json#L5-L15) menggunakan `blockperiodseconds = 10` dan `gasLimit = 0x47b760` (`4.700.000`, muat ~21 transaksi per blok -> butuh ~480 detik untuk menguras 1.000 transaksi).
    2. `tx-worker` mengirim seluruh 1.000 transaksi ke mempool Besu dalam ~10 detik (~100 transaksi tertunda per dompet pool).
    3. Setiap 60 detik, [gapResolver.js](file:///home/ganen/ezsign-core/tx-worker/src/jobs/gapResolver.js#L52-L108) mengevaluasi `(redisNonce - latestRpcNonce) > threshold` (`threshold = 5`). Ketika `pendingNonce > latestRpcNonce` (padahal **seluruh nonce berurutan lengkap di mempool tanpa gap**), cabang `pendingNonce !== rpcNonce` pada baris `79-99` menyuntikkan transaksi kosong `0 ETH` ke diri sendiri (`input: "0x"`) pada `nonce = latestRpcNonce` dengan `gasPrice = 0`.
    4. Karena Besu mengizinkan penggantian transaksi berbiaya nol pada nonce yang sama, transaksi kosong dari `GapResolver` **menimpa/menggusur transaksi `EzSign` valid dari mempool**. Tercatat tepat **`gapResolverEmptyTxInjections = 46`** di `tx-worker.log` — sama persis dengan **`46` transaksi `SUBMITTED` yang hilang dari Besu RPC (`rpcTxNullSample = 46/46`)** (contoh nyata: tx kosong `0x289b6056dcdd5244b254da929b8db667223f16b41bfe00d0b95e2560866b6199` pada nonce `222` dompet `0xc6F1bd16BbCd115416B1d1Bfe117e0657eb9d6Af` ditambang di blok `#1828` dengan `input: "0x"`).

---

### 3.5 Suite 05 — Chaos Engineering & Pemulihan (`05_brutal_infra_chaos.sh`) — **LULUS (`13/13`)**

**Rujukan hasil:** [05_brutal_infra_chaos.json](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/results/05_brutal_infra_chaos.json)

1. **Fase 5A — Matikan 2/6 Validator Besu (`node0` & `node1`) Saat Beban Berjalan (`LULUS`):**
   - Tersisa `4/6` node aktif (memenuhi kuorum QBFT $\lceil 2 \times 6 / 3 \rceil = 4$).
   - `10/10` transaksi (`5 Web2 + 5 Web3`) diterima `202` dan seluruhnya ditambang `0x1` (`block 1779 -> 1780`), `0` duplikat, `DLQ = 0`.
2. **Fase 5B — Matikan Validator ke-3 (`node2`, tersisa `3/6`) (`LULUS`):**
   - Konsensus QBFT berhenti memproduksi blok (`block 1780 -> 1780` selama 15 detik).
   - 3 transaksi yang dikirim tertahan aman di mempool, `totalDrift = 0` (tidak korup).
   - Setelah `node0`, `node1`, `node2` dinyalakan ulang (`6/6` aktif, `peerCount = 5`), seluruh `3/3` transaksi tertunda otomatis ditambang `0x1` dan `CONFIRMED` (`0` duplikat).
3. **Fase 5C — Kill & Restart Paksa `tx-worker`, `vault`, & `redis-server` di Tengah Antrean (`LULUS`):**
   - 20 transaksi valid (`10 Web2 + 10 Web3`) dikirim ke antrean; pada kondisi *in-flight*, `tx-worker` dan `vault` di-`SIGKILL` dan `redis-server` di-restart.
   - Setelah Vault dinyalakan + di-unseal dan `tx-worker` dipulihkan (heartbeat Redis aktif), seluruh **`20/20` transaksi berstatus `CONFIRMED` (`0x1`)**, `0` pesan hilang, `0` duplikat, `DLQ = 0`.
   - Uji eksplisit `GapResolver` dengan injeksi phantom drift `+7` pada `WALLET_POOL[0]` (`125 -> 132` saat mempool kosong) melakukan aksi `resync_drift` dan memulihkan `totalDrift = 0`.
   - Verifikasi akhir QrypScan GraphQL `systemHealth`: semua 6 layanan `UP`, `blockHeight = 1782`, `peerCount = 5`, `syncLag = 0`, `syncStatus = "SYNCED"`.

---

## 4. Tindakan Korektif yang Disarankan Sebelum Fase 2 / Produksi

Dua celah kritis yang terungkap oleh pengujian brutal Fase 1 ini perlu ditambal sebelum pengujian skala beban eksternal:
1. **Sanitasi/Penolakan PII di `metadata` (`01` — Check `e2`):**
   Tambahkan validasi/penolakan eksplisit pada [controller.js](file:///home/ganen/ezsign-core/middleware/src/api/controller.js) / [logger_core.js](file:///home/ganen/ezsign-core/middleware/src/service/logger_core.js) untuk menolak `HTTP 400` atau menghapus/memblokir field sensitif (`nik`, `identityNumber`, `fullName`, `passportNumber`, serta pola 16-digit NIK) di dalam `metadata` sebelum diterbitkan ke RabbitMQ.
2. **Perbaikan Logika Mempool di `GapResolver` (`04` — 46 Transaksi Tertimpa):**
   Perbaiki [gapResolver.js](file:///home/ganen/ezsign-core/tx-worker/src/jobs/gapResolver.js#L66-L109) agar **tidak menyuntikkan transaksi kosong di `nonce = latestRpcNonce`** ketika `eth_getTransactionCount(wallet, 'pending') > latestRpcNonce` dan nonce tersebut berurutan sehat di mempool (mis. inspeksi `txpool_content` / konfirmasi bahwa tidak ada transaksi berumur lama yang benar-benar macet sebelum menyuntikkan dummy tx, atau jangan pernah menimpa transaksi aktif saat `pendingNonce === redisNonce`).
