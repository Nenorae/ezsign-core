# DOKUMENTASI TEKNIS LENGKAP DAN LOG PERUBAHAN SMART CONTRACT `EzSignLogging` & `GoldToken` (`IDRT`)
**Infrastruktur Audit Log Identitas Digital & Token Pembayaran — Hyperledger Besu QBFT (Zero-Gas Private Network)**

**Pembaruan Terakhir:** `2026-12-16` *(mencakup deployment Besu `2026-11-25`, deployment `GoldToken` IDRT `2026-12-10`, dan pembaruan suite uji/jaringan Fase B `2026-12-15`)*

---

## 1. Ringkasan Eksekutif & Arsitektur Sistem

Berdasarkan dokumen acuan arsitektur ([analisa-kontrak.md](../docs/arsitektur_dan_panduan/analisa-kontrak.md)), smart contract `EzSignLogging` dirancang sebagai infrastruktur **produksi modular berbasis EIP-1967 Transparent Proxy** yang beroperasi di atas jaringan privat **Hyperledger Besu dengan konsensus QBFT (Enterprise Proof-of-Authority, `chainId: 1337`, `gasPrice: 0`)**. Selain kontrak logging audit, paket `smartcontract/` juga mencakup kontrak ERC-20 `GoldToken` (`IDRT`) untuk pembayaran Bali Tourist Levy dan QRIS konsorsium Qrypta.

### 1.1. Prinsip Utama Desain
1. **The Immutability Trap Mitigation (EIP-1967 Proxy):** Alamat publik kontrak bersifat abadi (`EzSignLoggingProxy`), sedangkan logika bisnis (`EzSignLoggingLogicV1`) dapat ditingkatkan (*upgraded*) tanpa merusak atau menghapus riwayat audit (`records`) dan registri nonce (`usedNonces`).
2. **Modular Single Source of Truth:** State kritis dipisahkan ke dalam modul mandiri:
   - `AccessControlManager`: Otoritas peran (`WORKER` & `GUARANTOR`), transfer kepemilikan dua langkah (*two-step*), dan timelock 48 jam.
   - `NonceRegistry`: Pelacakan nonce anti-replay dengan pemisahan domain (`VERIFICATION` & `REVOCATION`).
   - `AuditRecordLedger`: Ledger status catatan audit (`NON_EXISTENT`, `ACTIVE_VALID`, `REVOKED`) dan pencabutan massal (`batchRevokeRecords` hingga 200 record).
3. **Checks-Effects-Interactions (CEI) & Cross-Contract Atomicity:** Eksekusi mutasi state lokal dan kunci nonce mendahului interaksi eksternal untuk menjamin ketahanan terhadap reentrancy (`ReentrancyGuard`) dan *race condition*.
4. **Zero-Gas Tailored (QBFT Private Network):** Dirancang untuk jaringan privat terkelola di mana `gasPrice = 0` dan finalitas blok bersifat instan (deterministik, 0 reorg).
5. **Ekosistem Pembayaran IDRT (`GoldToken`):** Kontrak ERC-20 standar (`decimals = 18`) dengan kontrol pencetakan `onlyOwner` (`mint`) untuk mendanai dompet wisatawan dan settlement merchant konsorsium Qrypta.

---

## 2. Konfigurasi Hardhat & Profil Jaringan (`hardhat.config.js` & `package.json`)

### 2.1. Compiler & Framework
- **Compiler:** Solidity `0.8.24` (`optimizer: { enabled: true, runs: 200 }`, `evmVersion: "paris"`).
- **Framework:** Hardhat `^2.22.0`, `@nomicfoundation/hardhat-toolbox` `^4.0.0`, `dotenv` membaca `../.env`.

### 2.2. Konfigurasi Jaringan (`hardhat.config.js`)
| Network | Target URL & Resolusi | Chain ID | Parameter Gas & Timeout | Kegunaan |
| :--- | :--- | :---: | :--- | :--- |
| **`hardhat`** | In-memory EVM | `1337` | `gas: "auto"`, `gasPrice: 0`, `initialBaseFeePerGas: 0`, `allowUnlimitedContractSize: true` | Unit & integration test suite |
| **`besu_local`** | `BESU_RPC_URL \|\| "http://127.0.0.1:8545"` | `BESU_CHAIN_ID \|\| 1337` | `gasPrice: 0`, `gas: 8_000_000`, `timeout: 60_000` | Operasi langsung ke RPC loopback Node 5 |
| **`besu`** | Prioritas `EXTERNAL_RPC_URL` → `BESU_RPC_URL` (hanya jika non-loopback) → fallback `"https://besu.nenorae.my.id"` | `BESU_CHAIN_ID \|\| 1337` | `gasPrice: 0`, `gas: 8_000_000`, `timeout: 120_000` | Verifikasi & deployment produksi melalui Cloudflare Tunnel |

### 2.3. Skrip NPM (`smartcontract/package.json`)
- `compile`: `npx hardhat compile`
- `test` / `test:verbose`: `npx hardhat test`
- `deploy:local` / `deploy:besu`: `npx hardhat run scripts/deploy.js --network besu_local|besu`
- `configure`: `npx hardhat run scripts/configure.js --network besu`
- `verify:deployment`: `npx hardhat run scripts/verify-deployment.js --network besu`

---

## 3. Struktur Direktori dan Komponen Kontrak

```text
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
│   ├── core/
│   │   ├── EzSignLoggingLogicV1.sol   # Implementasi Logika Bisnis & CEI
│   │   └── EzSignLoggingProxy.sol     # EIP-1967 Transparent Proxy (Alamat Abadi)
│   └── tokens/
│       └── GoldToken.sol              # Kontrak ERC-20 Rupiah Token (IDRT)
├── scripts/
│   ├── deploy.js                      # Orkestrator Deploy Inti (5 Langkah)
│   ├── deploy-idrt.js                 # Deployment Kontrak GoldToken (IDRT)
│   ├── configure.js                   # Setup Otorisasi Antar-Modul & Worker Pool
│   ├── verify-deployment.js           # Skrip Audit Integritas Deployment On-Chain
│   ├── deployment-besu.json           # Artefak Deployment Kontrak Inti (25 Nov 2026)
│   ├── deployment-besu_local.json     # Artefak Deployment Lokal (19 Okt 2026)
│   └── deployment-idrt-besu.json      # Artefak Deployment GoldToken IDRT (10 Des 2026)
├── test/
│   ├── helpers.js                     # EIP-712 Signer, Builder, & Fixtures
│   ├── 01-AccessControlManager.test.js # 24 test RBAC, Timelock, Two-step Admin
│   ├── 02-NonceRegistry.test.js        # 11 test Anti-Replay & Domain Separation
│   ├── 03-AuditRecordLedger.test.js    # 15 test Status Audit & Batch Revocation
│   ├── 04-EzSignLoggingLogicV1.test.js # 24 test Integrasi, EIP-712, & ProxyAdmin
│   ├── 05-EzSignLoggingProxy.test.js   # 8 test Mekanisme Proxy & Upgradeability
│   ├── 06-Security.test.js             # 10 test Malleability, Pause Isolation, & Guards
│   └── 07-GoldToken.test.js            # 15 test ERC-20 GoldToken (IDRT)
├── hardhat.config.js                  # Konfigurasi Solc 0.8.24 & Jaringan Besu
└── package.json                       # Dependencies & Skrip NPM
```

---

## 4. Alamat Deployment Produksi (`besu` — Chain ID `1337`)

### 4.1. Kontrak Inti `EzSignLogging` (`scripts/deployment-besu.json`, 25 Nov 2026)
- **Deployer / Admin:** `0xFE3B557E8Fb62b89F4916B721be55cEb828dBd73` (`timelockDuration: 172800` detik / 48 jam, `initialMaxBatchSize: 50`)
- **`AccessControlManager`:** `0x42699A7612A82f1d9C36148af9C77354759b210b`
- **`NonceRegistry`:** `0xa50a51c09a5c451C52BB714527E1974b686D8e77`
- **`AuditRecordLedger`:** `0x9a3DBCa554e9f6b9257aAa24010DA8377C57c17e`
- **`EzSignLoggingLogicV1`:** `0x9B8397f1B0FEcD3a1a40CdD5E8221Fa461898517`
- **`EzSignLoggingProxy`:** `0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8`

### 4.2. Kontrak Pembayaran `GoldToken` (`IDRT`) (`scripts/deployment-idrt-besu.json`, 10 Des 2026)
- **Nama / Simbol / Desimal:** `"Rupiah Token"` / `"IDRT"` / `18`
- **Alamat Kontrak:** `0x338F940F4231662Dd9a689DdC4691450de932Be5`
- **Owner:** `0xFE3B557E8Fb62b89F4916B721be55cEb828dBd73`
- **Deploy Tx Hash:** `0xe6176f4c290c279279aa6a1be6ab55c1a298591d704af275b0f78d9b1b2ac954` (`blockNumber: 943`)

---

## 5. Log Perubahan & Spesifikasi Komponen Terbaru

### 5.1. Kontrak Inti `EzSignLogging` (Oktober–Desember 2026)
| Berkas | Kategori | Ringkasan Fungsi & Perubahan |
| :--- | :--- | :--- |
| `contracts/interfaces/IAccessControlManager.sol` | **Interface** | Mendefinisikan kontrak RBAC (`isWorker`, `isGuarantor`), event governance, custom error (`ACM_*`), dan transfer admin dua tahap. |
| `contracts/interfaces/INonceRegistry.sol` | **Interface** | Mendefinisikan konsumsi/pengecekan nonce, event `NonceConsumed`, dan `NonceDomain` (`VERIFICATION = 0`, `REVOCATION = 1`). |
| `contracts/interfaces/IAuditRecordLedger.sol` | **Interface** | Mendefinisikan struct `AuditRecord`, enum status (`NON_EXISTENT`, `ACTIVE_VALID`, `REVOCED`), `createRecord`, dan `batchRevokeRecords`. |
| `contracts/interfaces/IEzSignLogging.sol` | **Interface** | Mendefinisikan struct `VerificationPayload`, event `LogSaved` & `BatchLogSaved`, serta kontrol `toggleTimestampFreeze`. |
| `contracts/libraries/SignatureValidator.sol` | **Library** | Sanitasi $v \in \{27,28\}$, $r, s \ne 0$, Low-$S$ ($\le \text{SECP256K1\_HALF\_ORDER}$), dan komputasi EIP-712 `EzSignLogging` v`1.0.0`. |
| `contracts/modules/AccessControlManager.sol` | **Modul** | Two-step admin transfer (`proposeAdminTransfer` + timelock 48 jam + `acceptAdminTransfer`), event `GovernanceActionLogged`, dan `togglePause`. |
| `contracts/modules/NonceRegistry.sol` | **Modul** | Menyimpan pemakaian nonce per `keccak256(abi.encodePacked(userHash, domain))`. |
| `contracts/modules/AuditRecordLedger.sol` | **Modul** | Ledger record audit permanen dan `batchRevokeRecords` hingga 200 record per transaksi. |
| `contracts/core/EzSignLoggingLogicV1.sol` | **Core Logic** | Verifikasi tanda tangan ganda *Client* & *Guarantor* via EIP-712, batas expiry (`SIGNATURE_DEADLINE_BUFFER = 5 minutes`), `nonReentrant`, storage gap `__gap[44]`, dan pola CEI. |
| `contracts/core/EzSignLoggingProxy.sol` | **Proxy** | EIP-1967 Transparent Proxy dengan `_IMPLEMENTATION_SLOT` & `_ADMIN_SLOT`, isolasi pemanggilan admin, dan `upgradeTo`. |

### 5.2. Kontrak ERC-20 `GoldToken.sol` (`IDRT`) & `deploy-idrt.js` (10 Des 2026)
- **`contracts/tokens/GoldToken.sol`:**
  - State: `name`, `symbol`, `decimals = 18` (constant), `totalSupply`, `owner`, `balanceOf`, `allowance`.
  - Custom errors: `GT_NotOwner()`, `GT_ZeroAddress()`, `GT_InsufficientBalance(uint256 available, uint256 required)`, `GT_InsufficientAllowance(uint256 available, uint256 required)`.
  - Fungsi:
    - `constructor(string _name, string _symbol, uint256 _initialWholeSupply)`: menetapkan `owner = msg.sender` dan menskalakan initial supply dengan `10 ** 18` bila `> 0`.
    - `transfer(address to, uint256 value)` & internal `_transfer`: menjaga nol `address(0)` dan kecukupan saldo.
    - `approve(address spender, uint256 value)` & `transferFrom(address from, address to, uint256 value)`: mendukung infinite allowance (`type(uint256).max`) tanpa decrement.
    - `mint(address to, uint256 amount)` (`onlyOwner`): mencetak token baru dengan validasi non-zero address.
    - `transferOwnership(address newOwner)` (`onlyOwner`): mengalihkan hak minting.
- **`scripts/deploy-idrt.js`:**
  - Membaca `IDRT_NAME` (`"Rupiah Token"`), `IDRT_SYMBOL` (`"IDRT"`), dan `IDRT_INITIAL_SUPPLY` (`100000000` whole tokens).
  - Men-deploy `GoldToken`, menunggu konfirmasi 1 blok, memverifikasi `name`, `symbol`, `decimals`, `totalSupply`, dan `owner`, lalu menulis artefak `scripts/deployment-idrt-<network>.json`.

### 5.3. Pembaruan Verifikasi & Suite Pengujian (Desember 2026)
- **`scripts/verify-deployment.js`:** Diperkeras agar mengembalikan `process.exit(1)` apabila salah satu dari 12 pemeriksaan otorisasi/keterhubungan modul gagal.
- **`test/04-EzSignLoggingLogicV1.test.js` (`L419–L448`):** Menguji `setMaxBatchSize(100)` menggunakan akun `ProxyAdmin` terpisah (`changeAdmin(worker2)`), memverifikasi event `MaxBatchSizeUpdated`, serta revert `EZL_NotAdmin` & `EZL_BatchTooLarge`.
- **`test/06-Security.test.js`:** Menghapus blok uji duplikat `Nonce Domain Separation` (sudah tercakup pada `02-NonceRegistry.test.js`).
- **`test/07-GoldToken.test.js` *(baru)*:** 15 unit test mencakup Deployment (`2`), Mint `onlyOwner` (`3`), Transfer (`3`), Approve & TransferFrom termasuk `MaxUint256` (`5`), dan Ownership (`2`).

---

## 6. Pemenuhan Spesifikasi Teknis (Kompilasi Matriks)

| ID | Fitur & Proteksi | Status | Implementasi Teknis |
| :--- | :--- | :--- | :--- |
| **F-1** | Proxy Upgradeable (EIP-1967) | **Terpenuhi** | `EzSignLoggingProxy` dengan storage slot EIP-1967; upgrade melalui `upgradeTo`. |
| **F-2** | Timelock Controller ($\ge$ 48 jam) | **Terpenuhi** | `AccessControlManager.acceptAdminTransfer` (`executeAfter = block.timestamp + 48 hours`). |
| **F-3** | Multi-Sig / Dedicated Admin Support | **Terpenuhi** | Admin proxy & ACM mendukung alamat eksternal/Multi-Sig. |
| **F-4** | Pausable per-Modul | **Terpenuhi** | `togglePause` independen per modul untuk isolasi insiden. |
| **F-5** | Two-Step Admin Transfer | **Terpenuhi** | `proposeAdminTransfer` + `acceptAdminTransfer`. |
| **F-6** | Nonce Domain Separation | **Terpenuhi** | `NonceDomain.VERIFICATION` (0) & `REVOCATION` (1). |
| **F-7** | Cross-Chain Domain Separator Guard | **Terpenuhi** | `SignatureValidator.computeDomainSeparator` memeriksa `block.chainid`. |
| **F-8** | Emergency Timestamp Freeze | **Terpenuhi** | `toggleTimestampFreeze()` pada `EzSignLoggingLogicV1`. |
| **F-9** | Batch Revocation | **Terpenuhi** | `batchRevokeRecords` mendukung hingga 200 audit ID per transaksi. |
| **F-10** | Multi-Guarantor Support | **Terpenuhi** | Whitelist `_guarantors` di `AccessControlManager`. |
| **F-11** | Pembayaran Ekosistem ERC-20 (`IDRT`) | **Terpenuhi** | `GoldToken.sol` (`decimals = 18`, `mint onlyOwner`, `MaxUint256` allowance). |
| **S-1..S-5** | ReentrancyGuard, `__gap[44]`, EIP-712 v`1.0.0`, 5m buffer, Low-S | **Terpenuhi** | Ditegakkan pada `EzSignLoggingLogicV1` dan `SignatureValidator`. |

---

## 7. Hasil Eksekusi Test Suite Terbaru (`2026-12-16`)

Pengujian dieksekusi langsung melalui `npm run test:contracts` (`cd smartcontract && npx hardhat test`):

```text
  AccessControlManager          : 24 passing
  NonceRegistry                 : 11 passing
  AuditRecordLedger             : 15 passing
  EzSignLoggingLogicV1          : 24 passing
  EzSignLoggingProxy            :  8 passing
  Security & Edge Cases         : 10 passing
  GoldToken                     : 15 passing
  =======================================================
  TOTAL: 107 passing (6s) — 0 failing, 0 pending
```

- **Verifikasi Deployment On-Chain (`--network besu`):** `npx hardhat run scripts/verify-deployment.js --network besu` terverifikasi `12/12` lulus melalui `https://besu.nenorae.my.id` saat kluster Besu aktif (Fase A/B, `2026-12-15`).

---

## 8. Panduan Operasional & Runbook

```bash
# 1. Kompilasi seluruh kontrak (Core + GoldToken)
cd /home/ganen/ezsign-core/smartcontract
npx hardhat compile

# 2. Jalankan seluruh 107 unit & security tests
npx hardhat test

# 3. Deploy kontrak inti & GoldToken (IDRT) via RPC publik/lokal
npx hardhat run scripts/deploy.js --network besu
npx hardhat run scripts/deploy-idrt.js --network besu

# 4. Otorisasi worker pool & guarantor, lalu verifikasi deployment
npx hardhat run scripts/configure.js --network besu
npx hardhat run scripts/verify-deployment.js --network besu
```
