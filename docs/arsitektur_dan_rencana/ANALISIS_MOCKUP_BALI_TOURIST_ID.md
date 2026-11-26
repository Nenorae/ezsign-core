# ANALISIS ARSITEKTUR & DEKONSTRUKSI SISTEM MOCKUP BALI TOURIST ID
## Dokumen Acuan: `bali-tourist-id Mock Up Final Version.html` (ezSign × Bali Tourism Authority)

---

## 1. Ringkasan Eksekutif & Latar Belakang Domain

Berkas purwarupa interaktif `bali-tourist-id Mock Up Final Version.html` merepresentasikan implementasi kasus riil (*flagship use-case*) dari **ezSign Core Domain × QrypScan Explorer** untuk Pemerintah Provinsi Bali dan Otoritas Pariwisata Bali (*Bali Tourism Authority*).

### Masalah Fundamental di Lapangan (Real-World Pain Points):
1. **Kebocoran Retribusi Wisatawan (*Tourist Levy Leakage*)**: Berdasarkan Perda Bali No. 6/2023, setiap wisatawan mancanegara wajib membayar retribusi sebesar **Rp 150.000 (~$10 USD)**. Praktiknya, pemungutan manual di bandara/pelabuhan menimbulkan antrean panjang dan potensi kebocoran dana (*revenue leakage*).
2. **Penyalahgunaan Identitas & Pelanggaran Regulasi**: Wisatawan menyewa kendaraan bermotor menggunakan izin mengemudi bodong, overstaying visa, serta menjalankan usaha ilegal.
3. **Kerentanan Privasi Data Pribadi (PII Leakage)**: Hotel dan tempat penyewaan kendaraan masih memfotokopi paspor fisik wisatawan, yang berisiko tinggi terhadap kebocoran data dan melanggar UU PDP (UU No. 27/2022) serta regulasi internasional GDPR.
4. **Hambatan Finansial Wisatawan Asing**: Wisatawan kesulitan menggunakan ekosistem pembayaran nontunai nasional (QRIS) karena tidak memiliki rekening perbankan domestik Indonesia.

---

## 2. Dekonstruksi Alur Arsitektur (End-to-End Architectural Flow)

Ekosistem terbagi menjadi 4 entitas operasional:
- **Wisatawan (*Tourist / Visitor*)**: Aplikasi mobile / PWA untuk verifikasi identitas, pembayaran levy, kartu identitas digital, consent data, dan pembayaran QRIS.
- **Mitra Usaha (*Merchant*)**: Hotel, rental motor/mobil, kafe, atraksi wisata (memverifikasi data wisatawan via scan QR selektif).
- **Pemerintah (*Government / Tourism Authority*)**: Badan Pendapatan Daerah (Bapenda), Dinas Pariwisata, dan Imigrasi (dasbor pemantauan retribusi, audit log, penanganan exception).
- **Infrastruktur ezSign Core**: Middleware Fastify, RabbitMQ, HashiCorp Vault KMS, Hyperledger Besu QBFT, dan TimescaleDB PostgreSQL.

```
+-------------------------------------------------------------------------------------------------------------+
|                                              LAPISAN KLIEN                                                 |
|  [Tourist App (Passport NFC, Liveness, Dynamic QR)]      [Merchant App (Selective Scan)]   [Gov Dashboard]   |
+-------------------------------------------------------------------------------------------------------------+
                                       |                                    |                        |
                                HTTP/JSON Payload (Zero-PII Hash)     QR Scan Token              Audit Kueri
                                       v                                    v                        v
+-------------------------------------------------------------------------------------------------------------+
|                                         MIDDLEWARE GATEWAY (Web2)                                          |
|                                       Fastify Logging Backend API                                          |
|                     - Pseudonimisasi Hashing (SHA-256 + Salt/Pepper) -> User_Hash                           |
|                     - Evaluasi Matriks Kebijakan Akses (DEFAULT_POLICY Hotel/Car/Cafe)                      |
|                     - Validasi Kriptografis Kredensial Web2 (HMAC/EIP-712)                                 |
+-------------------------------------------------------------------------------------------------------------+
                                       |
                                Publish Pesan ke Broker
                                       v
+-------------------------------------------------------------------------------------------------------------+
|                                       MESSAGE BROKER (RabbitMQ)                                             |
|              Queue: web2_pending_signature_queue     |     Queue: web3_ready_queue                          |
|              (Menampung burst payload & memisahkan latensi jaringan konsensus)                              |
+-------------------------------------------------------------------------------------------------------------+
                                       |
                                Konsumsi FIFO Paralel
                                       v
+-------------------------------------------------------------------------------------------------------------+
|                                    TRANSACTION WORKER & KMS DAEMON                                          |
|  - Multi-Worker Pool (10 Worker Daemon)                                                                     |
|  - Redis Atomic Mutex Lock & Nonce Synchronizer (Zero Nonce Drift)                                          |
|  - HashiCorp Vault Transit Engine: Penandatanganan Transaksi on-chain via Master Wallet                     |
+-------------------------------------------------------------------------------------------------------------+
                                       |
                                eth_sendRawTransaction
                                       v
+-------------------------------------------------------------------------------------------------------------+
|                                 BLOCKCHAIN KONSORSIUM HYPERLEDGER BESU (Web3)                               |
|  - Algoritma Konsensus: QBFT (Quorum Byzantine Fault Tolerance)                                             |
|  - Smart Contract: AuditLedger.sol (EIP-1967 Transparent Upgradeable Proxy)                                 |
|  - Eksekusi: recordVerification(auditId, userHash, docType, guarantor, sig)                                |
|  - Emisi Event: emit LogSaved(auditId, userHash, timestamp, blockNumber)                                    |
+-------------------------------------------------------------------------------------------------------------+
                                       |
                                WebSocket Event Stream
                                       v
+-------------------------------------------------------------------------------------------------------------+
|                                   INDEXER ENGINE & TIME-SERIES DATABASE                                     |
|  - QrypScan Indexer (Resilient WebSocket Manager, Event Router, Atomic Processor)                           |
|  - TimescaleDB PostgreSQL 16 (Hypertables: transactions, event_logs, ezsign_audit_events)                     |
|  - Real-time GraphQL Subscription -> Update UI Klien & Dasbor Auditor Pemda                                |
+-------------------------------------------------------------------------------------------------------------+
```

---

## 3. Analisis Mendalam: Verifikasi Data Identitas (Onboarding Hulu)

Purwarupa mengimplementasikan standar **ICAO Doc 9303** (spesifikasi paspor biometrik internasional) dalam 4 tahap sekuensial:

```
[ScrMrz: Scan MRZ Paspor] 
       │ (Ekstraksi Nomor Paspor, Tanggal Lahir, Expiry Date, Check Digits)
       ▼
[ScrNfc: Pembacaan Chip RFID ePassport]
       │ 1. Interogasi ISO/IEC 7816 & 14443
       │ 2. Ekstraksi Data Group 1 (DG1: Teks MRZ resmi dari chip)
       │ 3. Ekstraksi Data Group 2 (DG2: Foto wajah biometrik resolusi tinggi)
       │ 4. Ekstraksi Document Security Object (EF.SOd)
       ▼
[ScrAuth: Passive & Active Authentication]
       │ 1. Verifikasi tanda tangan digital Document Signer (DS) pada EF.SOd menggunakan
       │    sertifikat CSCA (Country Signing CA) dari ICAO PKD (Public Key Directory).
       │ 2. Validasi hash DG1 & DG2 cocok dengan hash yang tertera di EF.SOd.
       │ 3. Active Authentication (AA) challenge-response untuk membuktikan chip tidak dikloning.
       ▼
[ScrLiveness: Deteksi Kehidupan & Pencocokan Wajah Biometrik]
       │ 1. Deteksi kedipan / micro-movement (3D anti-spoofing).
       │ 2. 1:1 Facial Matching antara tangkapan kamera langsung dan foto DG2 dari chip paspor.
       ▼
[ScrIssued: Penerbitan Bali Tourist ID]
       │ Penerbitan Kredensial Terdesentralisasi dengan Kunci Identitas Unik
```

### Isolasi Privasi (Zero-PII Enforcement):
- Data fisik paspor dan foto biometrik **TIDAK PERNAH dikirim mentah ke server, apalagi ke blockchain**.
- Komputasi verifikasi paspor berlangsung di sisi klien (*Edge Computing*).
- Hanya representasi matematis (`User_Hash` dan status verifikasi `isIdentityVerified = true`, `isPassportAuth = true`) yang ditransmisikan ke ezSign Core.

---

## 4. Analisis Mendalam: Logging Sistem & Audit Trail (Integrasi Web2-Web3)

Audit trail pada ekosistem ini bukan sekadar log file teks di server, melainkan **State Machine Audit Tervalidasi Kriptografis**.

### A. Struktur Data Audit Trail (Berdasarkan Mockup):
Setiap interaksi kritis menghasilkan entri audit terstruktur:
```json
{
  "ref": "AUD-90218",
  "at": "2026-08-11T07:55:00Z",
  "actor": "Ayu Pradnyani",
  "org": "Bali Tourism Authority",
  "role": "Tourism Operations Officer",
  "action": "Reviewed exception EXC-4462",
  "purpose": "Identity exception review",
  "record": "VER-88104",
  "result": "Assigned to reviewer"
}
```

### B. Matriks Kebijakan Pembagian Data (*Selective Disclosure Policy*):
Mockup mendefinisikan aturan ketat pembagian data berdasarkan jenis merchant (`DEFAULT_POLICY`):
1. **Hotel (`hotel`)**:
   - Diizinkan (*allowed*): Nama Lengkap, Kewarganegaraan, Status Verifikasi Paspor, Masa Berlaku ID, Status Pembayaran Levy, Bukti Pembayaran.
   - Bersyarat (*conditional*): Umur > 18, Tanggal Lahir, Nomor Paspor, Tanggal Menginap, Tipe Visa.
   - Dilarang Keras (*prohibited*): Izin Mengemudi (*driving license*), Data Biometrik Mentah.
2. **Penyewaan Kendaraan (`car`)**:
   - Diizinkan (*allowed*): Nama, Umur > 18, Izin Mengemudi Valid (*driving permit*), Masa Berlaku ID.
   - Dilarang Keras (*prohibited*): Tipe Visa, Data Biometrik Mentah.
3. **Kafe / F&B (`cafe`)**:
   - Diizinkan/Bersyarat: Hanya konfirmasi umur (18+/21+ untuk alkohol) dan bukti pembayaran. Seluruh atribut paspor **dilarang**.

### C. Alur On-Chain Logging via ezSign Core:
1. **Consent Granted**: Ketika wisatawan menyetujui pembagian data di `ScrConsent`, event ini menghasilkan `tx_hash` lokal.
2. **Asynchronous Ingestion**: Fastify menerima payload $\rightarrow$ RabbitMQ menahan antrean $\rightarrow$ TX-Worker mengambil pesan dan membungkusnya menjadi transaksi pemanggilan fungsi `recordVerification()` pada `AuditLedger.sol`.
3. **Immutable Mining**: Transaksi ditambang di blok Besu QBFT. Hash transaksi tercatat permanen di blockchain sebagai bukti sah di mata hukum (*non-repudiation*) jika terjadi sengketa hukum atau kriminalitas di kemudian hari.

---

## 5. Analisis Mendalam: Kebutuhan QRIS dengan Blockchain

Integrasi QRIS (Quick Response Code Indonesian Standard) dengan jaringan blockchain Hyperledger Besu merupakan salah satu inovasi paling kritis dalam proyek ini, menjembatani rel keuangan fiat perbankan Indonesia dengan keandalan ledger terdesentralisasi.

### A. Arsitektur Pembayaran Retribusi (Bali Tourist Levy — Rp 150.000)

```
[Wisatawan di ScrLevy] 
       │ Memilih metode pembayaran: QRIS (QR payment)
       ▼
[ezSign Gateway] 
       │ Request QRIS Dinamis ke Payment Gateway (BPD Bali / Midtrans / Xendit)
       │ Parameter: Amount = 150000, MCC = 9311 (Tax/Levy Pemprov Bali), Ref = LVY-XXXXX
       ▼
[Tampilan QRIS di Layar Wisatawan]
       │ Wisatawan melakukan scan dan pembayaran melalui aplikasi perbankan / e-wallet
       ▼
[Switching QRIS (BI-FAST / Artajasa / Rintis / Alto / Jalin)]
       │ Kliring & Settlement dana fiat langsung ke Rekening Kas Umum Daerah (RKUD) Bali
       ▼
[Webhook Notifikasi Pembayaran ke ezSign Middleware]
       │ Middleware memverifikasi HMAC signature dari Payment Gateway
       ▼
[Injeksi ke TX-Worker via RabbitMQ]
       │ Worker mengeksekusi recordVerification() ke Smart Contract Besu:
       │ - auditId: Hash dari receipt "LVY-77402"
       │ - userHash: Hash dari Tourist ID
       │ - docType: "BALI_TOURIST_LEVY_PAID"
       │ - metadata: Timestamp, Bank Ref, Amount (Rp 150.000)
       ▼
[Blok Besu Tertambang (0x1 Success)]
       │ Event LogSaved dipancarkan on-chain
       ▼
[Indexer & UI Update]
       │ Status Levy pada Tourist ID berubah seketika menjadi "PAID"
       │ Wisatawan mendapatkan Digital Receipt dengan hash transaksi on-chain
```

### B. Nilai Tambah Blockchain pada Integrasi QRIS:
1. **Rekonsiliasi Keuangan Tanpa Celah (*Zero Revenue Skimming*)**:
   - Pada sistem konvensional, oknum petugas dapat memanipulasi database off-chain untuk menyatakan retribusi "sudah lunas" tanpa ada uang masuk ke kas daerah.
   - Dengan blockchain, status `PAID` pada aplikasi turis **hanya valid jika memiliki receipt audit log on-chain** yang terekam pada blok Besu. Audit BPK/Bapenda cukup mencocokkan total event on-chain dengan mutasi rekening koran bank kustodian.
2. **Dual-Function Dynamic QR**:
   - Dynamic QR pada aplikasi turis (`ScrQr`) memiliki masa kedaluwarsa **45 detik** (*rolling token*).
   - Token ini dapat difungsikan ganda:
     a) Sebagai identitas verifikasi di gerbang masuk tempat wisata / imigrasi.
     b) Sebagai instruksi pembayaran retail QRIS di kasir merchant (*Merchant-Presented Mode* atau *Customer-Presented Mode*).
3. **Penyelesaian Sengketa Transaksi (*Chargeback & Exception Handling*)**:
   - Jika pembayaran QRIS berstatus pending atau terjadi kegagalan jaringan perbankan (`fail === 'levy'`), antrean pengecualian (`ScrLevyPay` $\rightarrow$ `exceptions: EXC-XXXXX`) secara otomatis mencatat audit kegagalan tersebut sehingga petugas operasional dapat melakukan penelusuran manual tanpa merugikan wisatawan.

---

## 6. Pemetaan Komponen Mockup ke Komponen Skripsi (Cross-Reference Matrix)

| Fitur / Layar pada Mockup | Komponen Teknis ezSign Core | Kode Uji di Bab 3 Skripsi |
| :--- | :--- | :---: |
| **Pendaftaran & Hashing Identitas** (`ScrMrz`, `ScrNfc`, `ScrAuth`) | Fastify Logging API, Generator User_Hash | `FUN-01` |
| **Antrean & Worker Kredensial** (`ScrIssued`, `ScrActivate`) | RabbitMQ Queue, TX-Worker, KMS Master Wallet | `FUN-02` |
| **Validasi Anti-Bypass On-Chain** | Smart Contract `AuditLedger.sol`, `ecrecover` | `FUN-03` |
| **Pembaruan UI Real-Time & Explorer** (`ScrReceipt`, QrypScan) | WebSocket Listener, Indexer Engine, TimescaleDB | `FUN-04` |
| **Throughput Pembayaran Konkuren** (`ScrPay`, `ScrLevyPay`) | Konkurensi Fastify & Redis Nonce Mutex Worker | `PERF-01` |
| **Audit Bapenda & Penolakan Mutasi Data** (`ScrPrivacy`, `AuditLog`) | Pertahanan Tiga Lapis Basis Data & Disaster Recovery | `SEC-01` |
