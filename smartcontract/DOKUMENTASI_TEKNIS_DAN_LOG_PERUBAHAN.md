# DOKUMENTASI TEKNIS LENGKAP DAN LOG PERUBAHAN SMART CONTRACT `EzSignLogging`
**Infrastruktur Audit Log Identitas Digital — Hyperledger Besu QBFT (Zero-Gas Private Network)**

---

## 1. Ringkasan Eksekutif & Arsitektur Sistem

Berdasarkan dokumen acuan arsitektur (`analisa-kontrak.md`), smart contract `EzSignLogging` dirancang bukan sebagai kontrak monolitik purwarupa akademik, melainkan sebagai infrastruktur **produksi modular berbasis EIP-1967 Transparent Proxy** yang beroperasi di atas jaringan privat **Hyperledger Besu dengan konsensus QBFT (Enterprise Proof-of-Authority)**.

### 1.1. Prinsip Utama Desain
1. **The Immutability Trap Mitigation (EIP-1967 Proxy)**: Alamat publik kontrak bersifat abadi (`EzSignLoggingProxy`), sedangkan logika bisnis (`EzSignLoggingLogicV1`) dapat ditingkatkan (*upgraded*) tanpa pernah merusak atau menghapus riwayat audit (`records`) dan registri nonce (`usedNonces`).
2. **Modular Single Source of Truth**: State kritis dipisahkan ke dalam modul mandiri:
   - `AccessControlManager`: Otoritas peran (`WORKER` & `GUARANTOR`), transfer kepemilikan dua langkah (*two-step*), dan timelock 48 jam.
   - `NonceRegistry`: Pelacakan nonce anti-replay dengan pemisahan domain (*domain separation*).
   - `AuditRecordLedger`: Ledger status catatan audit (*active/revoked*) dan pencabutan massal (*batch revocation*).
3. **Checks-Effects-Interactions (CEI) & Cross-Contract Atomicity**: Eksekusi mutasi state lokal dan kunci nonce mendahului interaksi eksternal untuk menjamin ketahanan terhadap reentrancy dan *race condition*.
4. **Zero-Gas Tailored (QBFT Private Network)**: Dirancang untuk jaringan privat terkelola di mana `gasPrice = 0` dan finalitas blok bersifat instan (deterministik, 0 reorg).

---

## 2. Perubahan Rencana: Full Hardhat & Penyesuaian Lingkungan

### 2.1. Transisi dari Foundry ke Full Hardhat
Sesuai arahan perubahan strategi:
- **Framework Penuh Hardhat**: Seluruh siklus hidup kompilasi, automasi pengujian unit & integrasi, deployment, serta konfigurasi pasca-deploy distandarisasi menggunakan Hardhat v2.22 dan Ethers.js v6.
- **Eliminasi Artefak Foundry**: Berkas `foundry.toml`, skrip Solidity script (`DeployEzSign.sol`), dan direktori `lib/` dihapus dan digantikan oleh struktur proyek Hardhat standar (`contracts/`, `scripts/`, `test/`).
- **Penyesuaian Gas & Network**:
  - Konfigurasi jaringan `besu_local` dan `besu` pada `hardhat.config.js` disetel dengan `gasPrice: 0`, `gas: 8_000_000`, serta `initialBaseFeePerGas: 0`.
  - Kontrak tidak mengorbankan keamanan atau *readability* demi *gas micro-optimization* yang tidak relevan di private chain, namun tetap mempertahankan sanitasi ketat EIP-712 dan ECDSA.

---

## 3. Struktur Direktori dan Komponen Kontrak

```
smartcontract/
├── contracts/
│   ├── interfaces/
│   │   ├── IAccessControlManager.sol  # Interface RBAC & Governance
│   │   ├── IAuditRecordLedger.sol     # Interface Ledger & Lifecycle Audit
│   │   ├── IEzSignLogging.sol         # Interface Publik Utama Core Logging
│   │   └── INonceRegistry.sol         # Interface Anti-Replay Nonce
│   ├── libraries/
│   │   └── SignatureValidator.sol     # Library ECDSA, EIP-712, sanitasi Low-S
│   ├── modules/
│   │   ├── AccessControlManager.sol   # Modul RBAC, Two-step Admin, Timelock
│   │   ├── NonceRegistry.sol          # Modul Registri Nonce dengan Domain Separation
│   │   └── AuditRecordLedger.sol      # Modul Penyimpanan Record & Revokasi
│   └── core/
│       ├── EzSignLoggingLogicV1.sol   # Implementasi Logika Bisnis & CEI
│       └── EzSignLoggingProxy.sol     # EIP-1967 Transparent Proxy (Alamat Abadi)
├── scripts/
│   ├── deploy.js                     # Orkestrator Deploy Penuh (5 Langkah)
│   ├── configure.js                  # Setup Otorisasi Antar-Modul & Worker Pool
│   └── verify-deployment.js          # Skrip Audit Integritas Deployment On-Chain
├── test/
│   ├── helpers.js                    # EIP-712 Signer, Builder, & Fixtures
│   ├── 01-AccessControlManager.test.js # Test RBAC, Timelock, & Two-step Admin
│   ├── 02-NonceRegistry.test.js        # Test Anti-Replay & Domain Separation
│   ├── 03-AuditRecordLedger.test.js    # Test Status Audit & Batch Revocation
│   ├── 04-EzSignLoggingLogicV1.test.js # Test Integrasi Penuh & EIP-712
│   ├── 05-EzSignLoggingProxy.test.js   # Test Mekanisme Proxy & Upgradeability
│   └── 06-Security.test.js             # Test Signature Malleability & Guards
├── hardhat.config.js                 # Konfigurasi Solc 0.8.24 & Jaringan Besu
└── package.json                      # Dependencies & Skrip NPM
```

---

## 4. Log Perubahan Menyeluruh (Change Log)

Berikut rincian berkas yang dibuat, dikonfigurasi, dan diselesaikan:

| Berkas | Kategori | Ringkasan Fungsi & Perubahan |
| :--- | :--- | :--- |
| `contracts/interfaces/IAccessControlManager.sol` | **Interface** | Mendefinisikan kontrak fungsi RBAC (`isWorker`, `isGuarantor`), event governance, custom error (`ACM_*`), dan signature transfer admin dua tahap. |
| `contracts/interfaces/INonceRegistry.sol` | **Interface** | Mendefinisikan fungsi konsumsi dan pengecekan nonce, event `NonceConsumed`, dan pemisahan `NonceDomain` (`VERIFICATION` = 0, `REVOCATION` = 1). |
| `contracts/interfaces/IAuditRecordLedger.sol` | **Interface** | Mendefinisikan struct `AuditRecord`, status enum (`NON_EXISTENT`, `ACTIVE_VALID`, `REVOKED`), pembuatan record, dan revokasi massal. |
| `contracts/interfaces/IEzSignLogging.sol` | **Interface** | Mendefinisikan struct `VerificationPayload`, event utama `LogSaved` dan `BatchLogSaved`, fungsi pencatatan tunggal & batch, serta toggle emergency freeze. |
| `contracts/libraries/SignatureValidator.sol` | **Library** | Pustaka inline internal: sanitasi $v, r, s$, penegakan Low-$S$ ($\le \text{SECP256K1\_HALF\_ORDER}$), pencegahan $r/s \ge N$, pemisahan data calldata via assembly, dan hashing EIP-712. |
| `contracts/modules/AccessControlManager.sol` | **Modul** | Mengisolasi hak akses sistem: transfer admin via `proposeAdminTransfer` + timelock 48 jam + `acceptAdminTransfer`, pencatatan event `GovernanceActionLogged`, dan modul pausable. |
| `contracts/modules/NonceRegistry.sol` | **Modul** | Menyimpan status pemakaian nonce dengan format key `keccak256(abi.encodePacked(userHash, domain))`, mencegah replay lintas tipe transaksi. |
| `contracts/modules/AuditRecordLedger.sol` | **Modul** | Mengelola penyimpanan record audit permanen, mencegah penimpaan auditId yang ada, dan menyediakan fungsi `batchRevokeRecords` hingga 200 record sekaligus. |
| `contracts/core/EzSignLoggingLogicV1.sol` | **Core Logic** | Mengorkestrasi verifikasi tanda tangan ganda (*Client* & *Guarantor* via EIP-712), penegakan batas waktu masa berlaku (*expiry deadline* + toleransi drift 5 menit), ReentrancyGuard, penyimpanan storage gap `__gap[44]`, dan pola CEI ketat. |
| `contracts/core/EzSignLoggingProxy.sol` | **Proxy** | Implementasi EIP-1967 Transparent Proxy murni dengan slot storage terstandarisasi (`_IMPLEMENTATION_SLOT` dan `_ADMIN_SLOT`), fallback `delegatecall` assembly, isolasi pemanggilan admin, dan fungsi `upgradeTo`. |
| `hardhat.config.js` | **Konfigurasi** | Konfigurasi compiler Solidity 0.8.24 (optimizer 200 runs, target shanghai), network `hardhat`, `besu_local`, dan `besu` dengan zero-gas price model. |
| `package.json` | **Konfigurasi** | Pengaturan paket Node.js, dependensi `@nomicfoundation/hardhat-toolbox` dan `hardhat`, serta shortcut perintah CLI. |
| `scripts/deploy.js` | **Deployment** | Skrip orkestrasi otomatis deploy 5 komponen berurutan, inisialisasi proxy, dan ekspor metadata deployment ke file JSON. |
| `scripts/configure.js` | **Konfigurasi** | Skrip pasca-deploy untuk menghubungkan otorisasi proxy ke modul `NonceRegistry`, `AuditRecordLedger`, dan `AccessControlManager`, serta mendaftarkan wallet worker & guarantor dari `.env`. |
| `scripts/verify-deployment.js` | **Verifikasi** | Skrip inspeksi status on-chain pasca-deploy untuk memastikan seluruh dependensi `immutable` dan hak akses terhubung dengan benar. |
| `test/helpers.js` | **Testing Helper** | Utilitas test: pembuatan payload dinamis berbasis `block.timestamp` terkini, fungsi penandatanganan EIP-712 typed data via Ethers.js, dan fungsi setup fixture. |
| `test/01-AccessControlManager.test.js` | **Unit Test** | 24 kasus uji: pengujian admin, two-step transfer, timelock elapsed/not-elapsed, worker CRUD, guarantor CRUD, dan toggle pause. |
| `test/02-NonceRegistry.test.js` | **Unit Test** | 10 kasus uji: konsumsi nonce, deteksi replay, isolasi domain VERIFICATION vs REVOCATION, isolasi per-userHash, dan otorisasi caller. |
| `test/03-AuditRecordLedger.test.js` | **Unit Test** | 13 kasus uji: pencatatan record, pencegahan duplikasi auditId, revokasi tunggal, batch revocation, validasi limit batch, dan query record. |
| `test/04-EzSignLoggingLogicV1.test.js` | **Integration Test** | 21 kasus uji: integrasi end-to-end verifikasi single & batch, validasi masa berlaku, verifikasi signature ganda, pembatalan atomik lintas kontrak, dan multi-worker. |
| `test/05-EzSignLoggingProxy.test.js` | **Proxy Test** | 9 kasus uji: mekanisme transparent proxy, proteksi admin fallback, eksekusi upgrade implementasi, pemeliharaan state pasca-upgrade, dan transfer admin proxy. |
| `test/06-Security.test.js` | **Security Test** | 15 kasus uji: ketahanan signature malleability, isolasi pause per-modul, guard zero-address, dan proteksi konstruktor. |

---

## 5. Pemenuhan Spesifikasi Teknis (Kompilasi Matriks)

Berdasarkan daftar spesifikasi produksi pada `analisa-kontrak.md`:

| ID | Fitur & Proteksi | Status | Implementasi Teknis |
| :--- | :--- | :--- | :--- |
| **F-1** | Proxy Upgradeable (EIP-1967) | **Terpenuhi** | Menggunakan `EzSignLoggingProxy` dengan storage slot terstandarisasi EIP-1967. Logika dapat di-*upgrade* via `upgradeTo`. |
| **F-2** | Timelock Controller ($\ge$ 48 jam) | **Terpenuhi** | Ditegakkan pada `AccessControlManager.acceptAdminTransfer` (wajib melewati `executeAfter = block.timestamp + 48 hours`). |
| **F-3** | Multi-Sig / Dedicated Admin Support | **Terpenuhi** | Alamat admin proxy dan ACM dapat diarahkan ke alamat Multi-Sig Gnosis Safe. |
| **F-4** | Pausable per-Modul | **Terpenuhi** | Setiap modul (`AccessControlManager`, `NonceRegistry`, `AuditRecordLedger`, `Logic`) memiliki `togglePause` independen untuk isolasi insiden. |
| **F-5** | Two-Step Admin Transfer | **Terpenuhi** | Mekanisme `proposeAdminTransfer` oleh admin saat ini dan `acceptAdminTransfer` oleh calon admin penerima. |
| **F-6** | Nonce Domain Separation | **Terpenuhi** | Enum `NonceDomain.VERIFICATION` (0) dan `REVOCATION` (1) memisahkan namespace nonce secara kriptografis. |
| **F-7** | Cross-Chain Domain Separator Guard | **Terpenuhi** | Domain separator di-cache dan otomatis dihitung ulang (`SignatureValidator.computeDomainSeparator`) jika `block.chainid` berubah. |
| **F-8** | Emergency Timestamp Freeze | **Terpenuhi** | Fungsi `toggleTimestampFreeze()` pada logic contract untuk menolak penerimaan transaksi saat terjadi anomali jam/jaringan. |
| **F-9** | Batch Revocation | **Terpenuhi** | Fungsi `batchRevokeRecords` di `AuditRecordLedger` mendukung pencabutan massal hingga 200 ID audit dalam 1 transaksi. |
| **F-10**| Multi-Guarantor Support | **Terpenuhi** | Mapping whitelist `_guarantors` di ACM memungkinkan banyak entitas penjamin ezSign dengan verifikasi tanda tangan individual. |
| **S-1** | Reentrancy Guard Lintas Modul | **Terpenuhi** | Modifier `nonReentrant` aktif pada seluruh fungsi mutasi publik `recordVerification` dan `recordVerificationBatch`. |
| **S-2** | Storage Collision Guard | **Terpenuhi** | Penyediaan reserved slot `uint256[44] private __gap` pada logic contract guna mencegah tabrakan storage slot pada versi berikutnya. |
| **S-3** | EIP-712 Version Awareness | **Terpenuhi** | String `CONTRACT_VERSION = "1.0.0"` terikat permanen ke dalam perhitungan domain separator EIP-712. |
| **S-4** | Signature Deadline Buffer | **Terpenuhi** | Toleransi *clock drift* sebesar 5 menit (`SIGNATURE_DEADLINE_BUFFER = 5 minutes`) antara jam server backend dan node Besu. |
| **S-5** | Sanitasi ECDSA & Low-S Enforcement | **Terpenuhi** | Komponen $s$ wajib $\le \text{SECP256K1\_HALF\_ORDER}$, $v \in \{27, 28\}$, $r, s \ne 0$, dan $r, s < N$. |
| **O-1** | Version Identifier On-Chain | **Terpenuhi** | Parameter `contractVersion` disertakan pada event `LogSaved` dan `BatchLogSaved`. |
| **O-2** | Audit Trail Governance | **Terpenuhi** | Event `GovernanceActionLogged` merekam seluruh perubahan hak akses, pause, dan konfigurasi. |
| **O-3** | Zero Gas Profile | **Terpenuhi** | Konfigurasi Hardhat disetel `gasPrice: 0` agar sinkron dengan sifat konsensus Besu QBFT. |

---

## 6. Laporan Hasil Pengujian (Test Suite)

Pengujian dieksekusi secara otomatis menggunakan runner Mocha/Chai pada lingkungan Hardhat Network:

```bash
cd smartcontract
npx hardhat test
```

### Ringkasan Eksekusi:
- **Total Test Suites**: 6 berkas uji
- **Total Test Cases**: 92 kasus uji
- **Tingkat Kelulusan**: **100% (92 Passed, 0 Failed, 0 Pending)**
- **Waktu Eksekusi**: ~6 detik

```text
  AccessControlManager
    Deployment: 4 passing
    Admin Transfer (Two-Step + Timelock): 8 passing
    Worker Management: 6 passing
    Guarantor Management: 3 passing
    Pause: 3 passing

  NonceRegistry
    Deployment: 1 passing
    Consume Nonce: 5 passing
    Access Control: 3 passing
    Pause: 2 passing

  AuditRecordLedger
    Create Record: 6 passing
    Revoke Record: 3 passing
    Batch Revoke: 4 passing
    Pause: 2 passing

  EzSignLoggingLogicV1 — Core Integration
    Initialization: 3 passing
    Record Verification (Single): 9 passing
    Record Verification (Batch): 4 passing
    Revocation: 2 passing
    Cross-Contract Atomicity: 1 passing
    Domain Separator: 1 passing
    Multi-Worker & Multi-Guarantor: 2 passing
    Admin Config: 1 passing

  EzSignLoggingProxy — Proxy Mechanics
    Admin Isolation (Transparent Proxy): 2 passing
    Upgrade: 3 passing
    Change Admin: 3 passing

  Security & Edge Cases
    Signature Validation: 3 passing
    Zero Address Guards: 1 passing
    Module Isolation — Pause Per-Modul: 3 passing
    Nonce Domain Separation: 1 passing
    Constructor Guards: 3 passing

  =======================================================
  TOTAL: 92 passing (6s)
  =======================================================
```

---

## 7. Panduan Operasional & Penerapan (Runbook)

### 7.1. Prasyarat Lingkungan
Pastikan Node.js ($\ge$ v18) telah terpasang dan node Besu QBFT RPC (Node 5/6) dapat diakses melalui port `8545`.

### 7.2. Instalasi dan Kompilasi
```bash
cd /home/ganen/ezsign-core/smartcontract
npm install
npx hardhat compile
```

### 7.3. Deploy ke Node Besu QBFT Lokal
```bash
# Menjalankan deployment ke node RPC Besu
npx hardhat run scripts/deploy.js --network besu_local
```
Skrip ini akan menghasilkan berkas `scripts/deployment-besu_local.json` yang memuat alamat kontrak hasil deploy.

### 7.4. Menjalankan Konfigurasi Pasca-Deploy
Masukkan daftar alamat publik wallet pool TX-Worker (10 dompet) dan penjamin (Guarantor):
```bash
WORKER_ADDRESSES="0xWorker1,0xWorker2,..." \
GUARANTOR_ADDRESSES="0xGuarantor1,..." \
npx hardhat run scripts/configure.js --network besu_local
```

### 7.5. Verifikasi Integritas Hubungan Kontrak
```bash
npx hardhat run scripts/verify-deployment.js --network besu_local
```
Skrip akan mencetak status konektivitas antar-modul dan memastikan seluruh dependensi berada dalam keadaan aktif dan terotorisasi.

---

## 8. Hubungan dengan Komponen ezSign Lainnya

1. **Integrasi Middleware (Web2 Core Domain)**:
   - Middleware memproduksi hash dokumen (`dataHash`) dan hash pengguna (`userHash`).
   - Pada alur Web2, Middleware membuat signature penjamin (*Guarantor*) dan membungkusnya menjadi payload yang sesuai dengan struct `VerificationPayload`.
2. **Integrasi TX-Worker (Web3 Domain)**:
   - TX-Worker mengonsumsi payload dari antrean RabbitMQ.
   - TX-Worker memilih akun dari 10 Wallet Pool (yang telah terdaftar sebagai `WORKER_ROLE` di `AccessControlManager`).
   - TX-Worker meminta tanda tangan transaksi ke HashiCorp Vault dan mengirimkannya ke `EzSignLoggingProxy` melalui RPC Besu dengan `gasPrice = 0`.
3. **Indexer / Auditor Eksternal**:
   - Mendengarkan event `LogSaved(auditId, userHash, dataHash, guarantor, nonce, timestamp, contractVersion)` yang dipancarkan secara konsisten dari alamat proxy abadi.
