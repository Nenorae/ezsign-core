# STRATEGI ARSITEKTUR DAN REKAYASA SMART CONTRACT `EzSignLogging`
## Analisis Keputusan: Satu Kontrak vs Multi-Kontrak, Best Practice, dan Realisme Jadwal untuk Sistem Produksi

> **Status Dokumen:** Keputusan arsitektural final pra-implementasi
> **Konteks Produksi:** Sistem ini akan **langsung dioperasikan oleh perusahaan ezSign** sebagai infrastruktur *logging* audit identitas digital, bukan sekadar purwarupa akademik.
> **Kaitannya dengan dokumen lain:** Dokumen ini adalah keputusan arsitektural yang mendahului dan mengunci keputusan implementasi pada `rancangan_smart_contract_ezsiglogging.md`.

---

## RINGKASAN EKSEKUTIF (BLUF — Bottom Line Up Front)

1. **Keputusan:** Bangun sistem dengan **arsitektur modular multi-kontrak berbasis Proxy (EIP-1967)** sejak awal, **BUKAN** satu kontrak monolitik. Alasannya bukan estetika, melainkan **risiko operasional dan hukum nyata** karena ini dipakai perusahaan: sistem yang tidak bisa di-*upgrade* tanpa kehilangan data audit = sistem yang gagal saat ada *bug* kriptografis.
2. **Justifikasi:** Alasan utama bukan "karena lebih keren", tapi karena **data audit tidak boleh hilang** saat perbaikan logika. Satu kontrak = *bug* sekecil apa pun = *redeploy* = seluruh riwayat `records` dan `usedNonces` hilang = **kegagalan audit legal**.
3. **Realisme Jadwal:** Kajian arsitektural ini menambah **±8–12 minggu** dari estimasi implementasi naif, tetapi **menghemat risiko berbulan-bulan** *rewrite* pasca-deploy. Ini investasi, bukan pemborosan waktu.
4. **Prinsip Pengunci:** *"You don't get to be forgiven for a bug in an audit system."* Best practice ditetapkan **sekarang**, karena di sistem audit, biaya kesalahan pasca-produksi tidak terbatas pada uang — tapi kredibilitas hukum.

---

## 1. KONTEKS KEPUTUSAN: MENGAPA INI BERBEDA DARI PROYEK BIASA

### 1.1. Tiga Realitas yang Mengubah Segalanya

| Dimensi | Proyek Kuliah Biasa | Sistem `EzSignLogging` (Produksi ezSign) |
| :--- | :--- | :--- |
| **Konsekuensi bug** | Nilai buruk | Kegagalan audit hukum, kehilangan kredibilitas perusahaan |
| **Toleransi downtime** | Tidak masalah | Dituntut 24/7 karena menyangkut verifikasi identitas |
| **Toleransi kehilangan data audit** | Dapat diampuni | **Nol** — data audit adalah bukti hukum permanen |
| **Perubahan logika pasca-deploy** | Jarang | Pasti terjadi (regulasi, algoritma, integrasi) |
| **Audit pihak ketiga** | Tidak ada | Kemungkinan besar diaudit regulator / pihak eksternal |
| **Jumlah pengguna** | 1 (Anda) | Ribuan hingga puluhan ribu pemilik identitas |

### 1.2. Realitas Keempat: "The Immutability Trap"
*Smart contract* bersifat *immutable* secara desain. Ini keunggulan sekaligus **jebakan mematikan**:

> Jika Anda men-*deploy* satu kontrak monolitik dan 3 bulan kemudian menemukan kesalahan pada fungsi `recordVerificationBatch` (misalnya batas 50 elemen terlalu kecil untuk lonjakan trafik, atau aturan low-$s$ ternyata memblokir sebagian *wallet* BIP-39 tertentu), maka Anda **tidak bisa** memperbaikinya pada alamat yang sama. Anda harus:
> 1. Deploy alamat baru.
> 2. Memigrasikan `records` (tidak mungkin jika tidak ada mekanisme *traversal*).
> 3. Memigrasikan `usedNonces` (tidak mungkin — tidak ada iterasi mapping di Solidity).
> 4. Meminta seluruh pemegang identitas memverifikasi ulang.
>
> Pada sistem audit, ini bukan "bug kecil" — ini **bencana operasional**.

**Kesimpulan Bagian 1:** Sifat *immutable* + sifat **wajib-bisa diperbaiki** pada sistem audit = **wajib arsitektur upgradeable sejak hari pertama.**

---

## 2. KEPUTUSAN ARSITEKTURAL: ANALISIS MENDALAM

### 2.1. Mengapa BUKAN Satu Kontrak Monolitik

Meskipun rancangan awal `rancangan_smart_contract_ezsiglogging.md` mendefinisikan monolitik dan secara teknis PoC-nya *valid*, analisis untuk **konteks produksi** membalikkan kesimpulan itu karena 7 masalah berikut:

#### Masalah 1: Ukuran Bytecode Mendekati Batas Kritis
| Komponen | Estimasi Bytecode |
| :--- | :--- |
| Validasi EIP-712 + ECDSA sanitasi | ~3 KB |
| RBAC + Governance | ~2 KB |
| Core Logging + Batching | ~4 KB |
| Revocation + Query | ~3 KB |
| Custom Errors + Events + Structs | ~2 KB |
| **Estimasi Fase 1** | **~14 KB** |
| Fitur wajib tambahan (lihat [Bagian 3](#3-fitur-wajib-produksi-yang-belum-ada-di-dokumen-awal)) | **+8–10 KB** |
| **Estimasi Fase Produksi** | **~22–24 KB** |
| **Batas EVM (EIP-170)** | **24.576 byte** |
| **Margin tersisa** | **±0–2 KB (NOL/berbahaya)** |

Kesimpulan: **Monolitik akan mentok atau bahkan gagal deploy** saat fitur produksi ditambahkan.

#### Masalah 2: Trust Boundary Bertabrakan
Satu kontrak memaksakan `admin`, `worker`, dan `guarantor` berbagi satu ruang state dan satu alamat. Jika `admin` (yang memegang `pause`) dikompromikan, penyerang dapat menghentikan seluruh operasi. Dalam arsitektur modular, kompromi `AccessControlManager` tidak secara otomatis melumpuhkan `NonceRegistry` dan `AuditLedger`.

#### Masalah 3: Tidak Bisa Upgrade
Sudah dijelaskan di Bagian 1.2 — ini alasan pembunuh.

#### Masalah 4: Tidak Ada Bug Bounty / Audit Stop-Gap
Sistem produksi harus bisa di-*pause* per-modul. Modul `NonceRegistry` yang bermasalah harus bisa di-*swap*, tanpa menyentuh `AuditLedger` yang sedang menyimpan bukti hukum.

#### Masalah 5: Tidak Bisa Reuse
Logika `SignatureValidator` (validasi $v, r, s$, low-$s$, digest EIP-712) akan dipakai ulang di:
- Kontrak sistem *wallet* Qrypta (test-harness).
- Modul KYC.
- Kontrak escrow (jika ada).
Monolitik memaksa *copy-paste* → sumber inkonsistensi keamanan.

#### Masalah 6: Overhead Debugging & Testing Produksi
Ini argumen **berlawanan** yang harus diakui jujur: multi-kontrak membuat *trace* lebih panjang dan pengujian lebih rumit. Namun ini **biaya sekali bayar** di awal, sedangkan monolitik menunda biaya pada momen terburuk (pasca-insiden).

#### Masalah 7: Kontradiksi dengan Batasan Proposal Anda
Lihat kembali proposal Anda: fokus eksplisit pada **Long-Term Validation (LTV)** dan **jejak audit permanen**. Sistem LTV yang tidak bisa di-*upgrade* saat algoritma kepatuhan berubah **bukan** sistem LTV — itu sistem yang cepat kedaluwarsa.

### 2.2. Mengapa Multi-Kontrak Modular (Proxy Pattern)

Arsitektur yang dipilih: **EIP-1967 Transparent Proxy + Modular Logic + Interface-based Interlinking.**

```
+──────────────────────────────────────────────────────────────────────────+
│                    ARSITEKTUR FINAL: EZSIGNLOGGING V1                    │
+──────────────────────────────────────────────────────────────────────────+

     [ Klien / TX-Worker (Master Wallet via KMS) ]
                        │
                        │ eth_sendRawTx  (alamat TETAP selamanya)
                        ▼
     +──────────────────────────────────────────────+
     │      EzSignLoggingCore (EIP-1967 PROXY)      │  ← Alamat publik abadi
     │  - Storage utama (records, usedNonces, RBAC) │    (tidak pernah berubah)
     │  - Fallback → delegatecall ke Implementation │
     +───────────────────────┬──────────────────────+
                             │ delegatecall()
                             ▼
     +──────────────────────────────────────────────+
     │      EzSignLoggingLogicV1 (IMPLEMENTATION)   │  ← Bisa di-upgrade via
     │  - recordVerification()                      │    proposal multi-sig
     │  - recordVerificationBatch()                 │
     │  - revokeAuditRecord()                       │
     │  - Query & Governance                        │
     +───────────────────────┬──────────────────────+
              ┌──────────────┼──────────────┬───────────────────┐
              ▼              ▼              ▼                   ▼
     +────────────+ +────────────+ +────────────+     +────────────────+ 
     │ Signature  │ │ NonceRegis │ │ AccessCon  │     │  AuditRecord   │
     │ Validator  │ │  try       │ │ trolManag  │     │  Ledger        │
     │ (Library   │ │ (Modular   │ │ (Modular   │     │  (Modular      │
     │  internal) │ │  Contract) │ │  Contract) │     │   Contract)    │
     +────────────+ +────────────+ +────────────+     +────────────────+
       Inline        Anti-Replay     RBAC + Pause          Ledger status
       (0 gas          Isolation       terisolasi            audit record
        overhead)
```

### 2.3. Tanggung Jawab Tiap Modul (Single Responsibility)

| Modul | Tipe | Tanggung Jawab Tunggal | Bisa di-Pause Sendiri? | Bisa di-Upgrade? |
| :--- | :--- | :--- | :--- | :--- |
| `EzSignLoggingCore` | Proxy EIP-1967 | Menyimpan semua state + fallback delegatecall | — | ✅ (ganti impl) |
| `EzSignLoggingLogicV1` | Implementation | Logika bisnis inti & validasi | ✅ (via Pausable) | ✅ (v2, v3, ...) |
| `SignatureValidator` | `library internal` | Validasi ECDSA & sanitasi low-$s$ | — (inline) | ✅ (recompile) |
| `NonceRegistry` | Kontrak terpisah | Pelacakan & penguncian nonce anti-replay | ✅ | ✅ (own proxy) |
| `AccessControlManager` | Kontrak terpisah | RBAC, whitelist, transfer admin | ⚠️ (hati-hati) | ✅ (own proxy) |
| `AuditRecordLedger` | Kontrak terpisah | Status audit & revocation | ✅ | ✅ (own proxy) |

---

## 3. FITUR WAJIB PRODUKSI YANG BELUM ADA DI DOKUMEN AWAL

Ini adalah daftar fitur yang **harus ada** sebelum menyentuh produksi. Inilah alasan riil bytecode membengkak dan monolitik menjadi tidak layak.

### 3.1. Fitur Fungsional Wajib
| # | Fitur | Mengapa Wajib di Produksi |
| :--- | :--- | :--- |
| F-1 | **Proxy Upgradeable (EIP-1967)** | Perbaikan bug tanpa kehilangan data audit. |
| F-2 | **Timelock Controller** | Setiap upgrade ditunda ≥48 jam agar bisa di-review publik. |
| F-3 | **Multi-Sig Admin (Gnosis Safe-style)** | Satu admin EOA tunggal = *single point of failure*. |
| F-4 | **Pausable per-Modul** | Isolasi insiden tanpa melumpuhkan seluruh sistem. |
| F-5 | **Two-Step Admin Transfer** | Cegah admin baru salah alamat = kontrak mati permanen. |
| F-6 | **Nonce Domain Separation** | Nonce verifikasi vs nonce revocation harus terpisah namespace. |
| F-7 | **Domain Separator Cross-Chain Guard** | Sudah ada, perlu hardening (EIP-712 + EIP-1271 opsional). |
| F-8 | **Emergency Timestamp Freeze** | Kemampuan menghentikan penerimaan `expiryTimestamp` lama saat insiden. |
| F-9 | **Batch Revocation** | Pencabutan massal (regulasi memaksa cabut 10.000 kredensial sekaligus). |
| F-10 | **Multi-Guarantor Support** | Otoritas ezSign tidak boleh satu kunci; perlu rotasi & pemisahan peran. |

### 3.2. Fitur Kriptografi & Keamanan Wajib
| # | Fitur | Mengapa Wajib |
| :--- | :--- | :--- |
| S-1 | **Reentrancy Guard (lintas modul)** | Begitu ada `CALL`, re-entrancy menjadi ancaman nyata. |
| S-2 | **Storage Collision Guard** | Proxy pattern rawan tabrakan slot storage antar-versi. |
| S-3 | **EIP-712 Version Awareness** | Jika `version` di domain tidak dikunci, signature lama tetap valid pasca-upgrade. |
| S-4 | **Signature Deadline Buffer** | Toleransi *clock drift* antara server dan node Besu. |
| S-5 | **Fuzz-Tested ECDSA Path** | Jalur `ecrecover` adalah jalur terserang; wajib di-*fuzz* (Echidna/Foundry). |
| S-6 | **Formal Invariant Testing** | "Tidak ada dua `auditId` identik", "nonce sekali pakai", dll. |

### 3.3. Fitur Operasional & Observabilitas
| # | Fitur | Mengapa Wajib |
| :--- | :--- | :--- |
| O-1 | **Version Identifier On-Chain** | Setiap event `LogSaved` harus memuat versi kontrak yang menghasilkannya. |
| O-2 | **Audit Trail of Governance** | Setiap perubahan peran harus ter-*log* permanen (tidak bisa dihapus). |
| O-3 | **Gas Report Baseline (CI)** | Regresi gas harus terdeteksi otomatis di pipeline. |
| O-4 | **Storage Gap (`__gap[50]`)** | Reserved slot untuk upgrade tanpa tabrakan. |

---

## 4. MEKANISME PENYAMBUNGAN KONTRAK (INTERLINKING) — REKAYASA DETAIL

### 4.1. Prinsip Utama: Dependency Injection via `immutable`

**Anti-pattern:** Menyimpan alamat kontrak lain di variabel `mutable` yang di-*set* setelah konstruksi → membuka vektor serangan di mana admin bisa mengubah alamat target.
**Pattern yang benar:** Kunci alamat dependensi sebagai `immutable` pada implementasi saat deploy.

```solidity
// DI DALAM: EzSignLoggingLogicV1.sol
interface INonceRegistry {
    function consumeNonce(bytes32 userHash, uint256 nonce) external returns (bool);
    function isNonceUsed(bytes32 userHash, uint256 nonce) external view returns (bool);
}

interface IAccessControlManager {
    function isWorkerAuthorized(address worker) external view returns (bool);
    function isGuarantorAuthorized(address guarantor) external view returns (bool);
}

contract EzSignLoggingLogicV1 is Initializable, PausableUpgradeable, ReentrancyGuardUpgradeable {
    INonceRegistry public immutable nonceRegistry;      // ← dikunci
    IAccessControlManager public immutable accessControl; // ← dikunci

    constructor(address _nonceRegistry, address _accessControl) {
        // NOTE: Karena PROXY, ini adalah constructor IMPLEMENTASI, bukan state proxy.
        // Alamat disimpan sebagai immutable code constant, BUKAN storage.
        nonceRegistry = INonceRegistry(_nonceRegistry);
        accessControl = IAccessControlManager(_accessControl);
    }
    // ...
}
```

### 4.2. Pola Interaksi Sekuensial yang Aman untuk Sistem Produksi

Gunakan **Checks-Effects-Interactions (CEI)** secara ketat, plus urutan panggilan antar-modul yang deterministik:

```
Fungsi: recordVerification(payload, clientSig, guarantorSig)
════════════════════════════════════════════════════════════════════════
FASE CHECKS (nol mutasi state, nol interaksi eksternal)
  C1. modifier whenNotPaused
  C2. accessControl.isWorkerAuthorized(msg.sender)  ← staticcall READ-ONLY
  C3. block.timestamp <= payload.expiryTimestamp
  C4. nonceRegistry.isNonceUsed(userHash, nonce) == false  ← staticcall READ-ONLY
  C5. validasi signature → ecrecover (library inline, nol interaksi)
────────────────────────────────────────────────────────────────────────
FASE EFFECTS (mutasi state lokal — urutan ini tidak boleh dibalik)
  E1. nonceRegistry.consumeNonce(userHash, nonce) → true   ← LOCK DULU
  E2. records[auditId] = AuditRecord({status: ACTIVE_VALID, ...})
  E3. totalAuditsRecorded++
────────────────────────────────────────────────────────────────────────
FASE INTERACTIONS (baru interaksi eksternal / emit)
  I1. auditLedger.markActive(auditId)   ← setelah state lokal aman
  I2. emit LogSaved(...)
════════════════════════════════════════════════════════════════════════
```

**Aturan mutlak:** Guard `nonReentrant` pada semua fungsi yang melakukan `CALL` eksternal. Karena kini ada `CALL` lintas-modul, `ReentrancyGuardUpgradeable` **wajib** dipasang.

### 4.3. Skenario "Anti-Tabrakan" Lintas Kontrak (Jawaban Langsung)

Pertanyaan Anda: *"Apakah smart contract bisa saling berinteraksi secara sekuensial dan tidak bertabrakan?"*

**Jawaban:** **Ya, dijamin oleh tiga lapis mekanisme, dan Anda tidak perlu membuat antrean manual di dalam kontrak.**

#### Lapis 1 — Nonce Akun (Serialisasi Level Protokol)
Setiap transaksi dari Master Wallet TX-Worker di-*serialize* oleh protokol berdasarkan nonce akun. Ini **antrean FIFO gratis** dari protokol. Transaksi #102 tidak akan pernah final sebelum #101.

#### Lapis 2 — Atomisitas Transaksi (All-or-Nothing Lintas Kontrak)
Satu transaksi yang memanggil `Core → NonceRegistry → AuditLedger` berjalan sebagai **satu unit atomik**. Jika `AuditLedger` gagal, maka `NonceRegistry.consumeNonce` juga ter-*rollback*. Tidak ada state parsial.

```
Transaksi #101 (atomic envelope):
  ├─ Core.recordVerification
  │    ├─ NonceRegistry.consumeNonce(A, 5)  ✅
  │    ├─ records[auditId] = ACTIVE          ✅
  │    └─ AuditLedger.markActive(auditId)    ❌ REVERT (misal: ledger paused)
  └─ HASIL: SELURUH transaksi di-rollback.
           usedNonces[A][5] kembali false → tidak ada deadlock nonce.
           nonce akun TX-Worker 101 "terbakar" (perilaku EVM standar).
```

#### Lapis 3 — Finality QBFT (Anti-Reorg & Deterministic Ordering)
QBFT menjamin *instant finality*: tidak ada *fork*, tidak ada *reorg*, urutan dalam blok **deterministik dan disepakati**. Tidak ada MEV/front-running liar pada private Besu.

**Kesimpulan:** Anda **tidak perlu** membangun antrean on-chain. Antrean sudah menjadi properti inheren EVM + QBFT. Fokus Anda adalah memastikan **urutan panggilan internal fungsi menentukan state final yang konsisten** (via CEI).

### 4.4. Sinkronisasi State Lintas Kontrak: Sumber Tunggal Kebenaran

Untuk menghindari duplikasi state yang bisa *desync*, terapkan prinsip:

| Data | Tempat Tinggal Tunggal (Single Source) | Modul Lain Mengaksesnya Via |
| :--- | :--- | :--- |
| Status nonce | `NonceRegistry.usedNonces` | `staticcall` (read) |
| Status audit (ACTIVE/REVOKED) | `AuditRecordLedger.records` | `staticcall` (read) |
| Whitelist worker/guarantor | `AccessControlManager` | `staticcall` (read) |
| `totalAuditsRecorded`, `paused` | Proxy storage (Core) | internal |

Aturan: **menulis hanya di tempat tinggal tunggal, membaca ke tempat tinggal tunggal.** Tidak ada duplikasi state = tidak ada risiko desinkronisasi.

---

## 5. BEST PRACTICE YANG DITETAPKAN SEKARANG (BUKAN NANTI)

Filosofi Anda benar: *"lebih baik mengatur best practice sekarang daripada nanti."* Berikut standar yang Anda **kunci** sebelum menulis baris kode pertama.

### 5.1. Standar Pengembangan (Development Standards)

| Area | Standar yang Dikunci | Alasan |
| :--- | :--- | :--- |
| **Solidity Version** | `^0.8.24` (pin persis: `0.8.24`) | Rilis stabil, bug *immutable* known issues minimal. |
| **Framework** | **Foundry** (utama) + Hardhat (deploy script) | Foundry untuk *fuzz/invariant testing*; Hardhat untuk ekosistem. |
| **Library Standar** | OpenZeppelin Contracts `v5.x` + `Upgradeable` | Jangan menulis ulang RBAC/Proxy/Pausable dari nol. |
| **Storage Pattern** | EIP-7201 *Namespaced Storage* | Cegah tabrakan slot antar-upgrade. |
| **AccessControl** | OZ `AccessControlUpgradeable` + `TimelockController` | Pemodelan peran yang dapat diaudit. |
| **Proxy** | EIP-1967 Transparent (OZ `TransparentUpgradeableProxy`) | Jangan pakai *diamond* kecuali kontrak >3 modul independen. |
| **Error Handling** | `Custom Errors` (bukan `require` string) | Hemat gas & mudah di-*decode* pada test. |
| **Event Standard** | Sesuai rancangan (indexed ≤3 topik) | Konsisten dengan Indexer Engine. |

### 5.2. Standar Keamanan (Security Standards)

1. **Checks-Effects-Interactions (CEI)** — wajib di setiap fungsi yang menyentuh `CALL`. 
2. **ReentrancyGuardUpgradeable** — di semua fungsi mutasi publik yang melakukan interaksi eksternal.
3. **Two-Step Admin Transfer** — `transferAdmin` + `acceptAdmin` (cegah alamat salah).
4. **Timelock ≥ 48 jam** untuk semua upgrade & perubahan RBAC.
5. **Rate Limiting / Back-pressure** pada `recordVerificationBatch` (cegah serangan pengisian blok).
6. **Signature Deadline Buffer** — toleransi clock drift 5 menit antara middleware & node.
7. **Explicit Zero-Address Check** di setiap input `address`.
8. **Low-S Enforcement** (sudah ada) + **High-V Check** (sudah ada) + **EIP-1271 opsional**.
9. **Domain Separator Recomputation** saat `chainid` berubah (sudah ada, perlu diuji).
10. **No `selfdestruct`, no `delegatecall` ke alamat dinamis, no `tx.origin`.**

### 5.3. Standar Pengujian (Testing Standards)

| Tingkat | Alat | Target Cakupan | Wajib Sebelum Deploy Produksi? |
| :--- | :--- | :--- | :--- |
| **Unit Test** | Foundry `forge test` | 100% cabang fungsi | ✅ |
| **Fuzz Test** | Foundry fuzzing | Jalur `ecrecover`, `packing`, batas array | ✅ |
| **Invariant Test** | Foundry `invariant` | Nonce once-only, auditId unik, konservasi status | ✅ |
| **Differential Test** | Foundry + reference impl | Proxy vs impl langsung = state identik | ✅ |
| **Gas Snapshot** | `forge snapshot` | Deteksi regresi gas di CI | ✅ |
| **Fork Test** | Foundry fork Besu QBFT lokal | Perilaku di jaringan nyata | ✅ |
| **Upgrade Test** | OZ Upgrades plugin | State terpelihara setelah upgrade | ✅ |
| **Audit Pihak Ketua** | Eksternal | Sebelum produksi penuh | ⚠️ Sangat disarankan |

### 5.4. Standar CI/CD (DevOps Standards)

```
Pipeline Wajib (setiap push):
  1. forge fmt --check         → format konsisten
  2. forge build               → compile bersih
  3. forge test                → semua test lulus
  4. forge test --gas-report   → tidak ada regresi gas
  5. forge coverage            → coverage ≥ 95%
  6. slither .                 → static analysis nol high/medium
  7. mythril (opsional)        → symbolic execution
  8. forge snapshot --check    → gas snapshot cocok
  9. OZ upgrades validate      → storage layout kompatibel dengan versi sebelumnya
```

### 5.5. Standar Tata Kelola Kunci (Key Governance)

- **Deployer key:** Hanya untuk deploy; private key di HSM/KMS, tidak pernah di repo.
- **Admin key:** Multi-sig (misal 3-dari-5 kepercayaan) di balik Timelock.
- **TX-Worker key:** Satu-satunya key *hot* di KMS worker (sudah ada), beroperasi hanya sebagai `WORKER_ROLE`.
- **Guarantor key:** Dipisah per-tujuan; rotasi berkala; tidak dipakai untuk operasional.

---

## 6. REALISME JADWAL: "BUTUH BERAPA LAMA LAGI?"

Ini bagian yang Anda minta jujur. Saya akan hitung realistis, bukan optimis-mahal.

### 6.1. Perbandingan Dua Jalur

#### Jalur A — Monolitik (Naif)
*Asumsi: hanya untuk memenuhi proposal akademik, belum produksi.*

| Tahap | Estimasi | Catatan |
| :--- | :--- | :--- |
| Setup Foundry + OZ | 0.5 minggu | |
| Implementasi `EzSignLogging.sol` (semua di satu file) | 2 minggu | Logika dari `rancangan_...md` |
| Unit test dasar | 1 minggu | |
| Integrasi Uji ke Besu | 1 minggu | |
| **TOTAL (PoC akademik)** | **± 4.5 minggu** | ✅ Cukup untuk sidang |

#### Jalur B — Produksi Modular (Yang dipilih)
*Asumsi: siap dipakai ezSign, upgradeable, teruji.*

| Tahap | Estimasi (minggu) | Catatan |
| :--- | :--- | :--- |
| **Fase 0 — Fondasi & Standar** | | |
| Setup Foundry, CI/CD, gas baseline, Slither | 1 | Sekali bayar, investasi CI di atas |
| Setup OZ Upgrades + EIP-7201 namespaced storage | 1 | Krusial untuk upgradeability |
| **Fase 1 — Modul Inti** | | |
| `SignatureValidator` library (+ fuzz test ECDSA) | 1.5 | Jalur kriptografi paling kritis |
| `AccessControlManager` (RBAC + Timelock + two-step) | 1 | Termasuk test upgrade |
| `NonceRegistry` (domain-separated nonce) | 1 | |
| `AuditRecordLedger` (status + revocation + batch revoke) | 1.5 | |
| **Fase 2 — Orkestrasi** | | |
| `EzSignLoggingLogicV1` (core + batching + CEI) | 2.5 | Menyambung semua modul |
| `EzSignLoggingCore` (EIP-1967 Proxy + storage gap) | 1 | |
| **Fase 3 — Pengujian Berat** | | |
| Invariant & fuzz testing menyeluruh | 2 | Wajib untuk produksi |
| Upgrade simulation (v1 → v2 → v1) | 1 | Validasi storage layout |
| Gas optimization pass | 1 | |
| **Fase 4 — Integrasi & Validasi** | | |
| Integrasi ke Besu QBFT + Indexer | 1.5 | |
| Negative/attack simulation (FUN-03) | 1 | |
| Dokumentasi teknis + runbook | 1 | |
| **Fase 5 — Audit & Hardening** | | |
| Perbaikan temuan audit internal | 1.5 | |
| Audit eksternal (paralel, jika ada) | 2–4 | Bisa paralel, tidak blocking |
| **TOTAL (Produksi Modular)** | **± 23–25 minggu** | **± 5.5–6 bulan** |

### 6.2. Analisis Delta
| Metrik | Monolitik | Produksi Modular | Delta |
| :--- | :--- | :--- | :--- |
| Waktu | 4.5 minggu | 23–25 minggu | **+19–20 minggu** |
| Risiko bug kripto pasca-deploy | Tinggi | Rendah (teruji) | — |
| Risiko kehilangan data audit | **Tinggi (nihil upgrade)** | Rendah | — |
| Siap produksi ezSign | ❌ Tidak | ✅ Ya | — |

### 6.3. Rekomendasi Jadwal Hibrida (Nyata & Pragmatis)
Ini adalah strategi paling masuk akal untuk konteks Anda (akademik + transisi produksi):

```
MINGGU 1–6   : Jalur B Fase 0–1 (fondasi + modul inti)  [dapat diuji]
MINGGU 7–12  : Jalur B Fase 2 (orkestrasi + proxy)      [PoC sidang siap]
─────────────────────────────────────────────────────────  ← Milestone Sidang
MINGGU 13–18 : Fase 3 (invariant/fuzz testing berat)
MINGGU 19–23 : Fase 4 (integrasi Besu + indexer)
MINGGU 24–25 : Fase 5 (hardening)
─────────────────────────────────────────────────────────  ← Milestone Produksi
```

**Keuntungan strategi hibrida:**
- Pada **minggu 12**, Anda sudah memiliki PoC *upgradeable* yang lulus proposal → aman untuk sidang.
- Lanjutan ke produksi tidak memerlukan *rewrite*, hanya *hardening*.
- Anda menampilkan keahlian (memilih arsitektur produksi) tanpa mengorbankan tenggat akademik.

---

## 7. RISIKO, MITIGASI, DAN TRADE-OFF YANG DIUNTUNGKAN

### 7.1. Apa yang Anda "KORBANKAN" dengan Memilih Modular
Jujur di sini — tak ada makan siang gratis:

1. **+19 minggu waktu** dibanding monolitik naif.
2. **Kompleksitas trace** lebih tinggi untuk debugging.
3. **Overhead gas `CALL`** (±2600 gas per panggilan lintas kontrak). *Catatan:* pada private Besu dengan model gas nol/tetap, ini **tidak signifikan secara finansial**, hanya secara TPS teoritis.
4. **Kurva pembelajaran** Foundry + OZ Upgrades + storage layout.

### 7.2. Apa yang Anda "DAPATKAN" sebagai Kompensasi
1. **Sistem yang tidak perlu dibongkar** saat ada bug/regulasi baru.
2. **Data audit tidak akan pernah hilang** karena upgrade.
3. **Isolasi insiden** per-modul.
4. **Kredibilitas engineering** di mata ezSign — Anda membangun sistem *production-grade*, bukan tugas kuliah.
5. **Reusability** modul `SignatureValidator` untuk Qrypta.

### 7.3. Matriks Risiko

| Risiko | Probabilitas | Dampak | Mitigasi |
| :--- | :--- | :--- | :--- |
| Bug kripto pasca-deploy | Sedang | Katastrofik | Fuzz+invariant test wajib sebelum produksi |
| Storage collision saat upgrade | Rendah (jika EIP-7201) | Katastrofik | `forge inspect storage`, OZ validate |
| Kompromi admin key | Rendah | Tinggi | Multi-sig + Timelock |
| Front-running pada private Besu | Sangat rendah | Rendah | Node RPC terverifikasi |
| Deadline akademik terlewat | Sedang | Sedang | Strategi hibrida (Milestone minggu 12) |
| Scope creep (tambah fitur terus) | Tinggi | Sedang | **Fitur freeze setelah Bagian 3 disetujui** |

---

## 8. KEPUTUSAN FINAL DAN PRINSIP PENGUNCI

### 8.1. Keputusan yang Dikunci
1. ✅ **Arsitektur:** Modular multi-kontrak berbasis **EIP-1967 Transparent Proxy**.
2. ✅ **Alamat publik abadi:** `EzSignLoggingCore` (Proxy) — inilah yang dipakai selamanya.
3. ✅ **Modul:** `Logic` (upgradeable) + `SignatureValidator` (library) + `NonceRegistry` + `AccessControlManager` + `AuditRecordLedger`.
4. ✅ **Interlinking:** Dependency Injection via `immutable` + interface + CEI + ReentrancyGuard.
5. ✅ **Best Practice ditetapkan sekarang:** Foundry-first, OZ v5, EIP-7201, multi-sig + timelock, CI dengan Slither + gas snapshot.
6. ✅ **Jadwal:** Strategi hibrida — PoC modular siap minggu 12, produksi minggu 25.

### 8.2. Prinsip Pengunci (Untuk Diingat Sepanjang Proyek)
> **"Sistem audit yang tidak bisa diperbaiki adalah sistem audit yang akan gagal pada saat paling tidak boleh gagal."**
>
> **"Upgradeability bukan kemewahan; ia adalah asuransi terhadap ketidaksempurnaan manusia yang tak terhindarkan."**

### 8.3. Checkpoint Sebelum Menulis Kode Pertama
- [ ] Setujui arsitektur modular (Bagian 2).
- [ ] Kunci daftar fitur produksi (Bagian 3) — *freeze*.
- [ ] Setujui standar pengembangan, keamanan, pengujian, CI (Bagian 5).
- [ ] Setujui jadwal hibrida dan tentukan tanggal Milestone Sidang (Bagian 6.3).
- [ ] Finalisasi alamat multi-sig, timelock, dan konfigurasi KMS.

Setelah lima poin di atas disetujui, **implementasi dapat dimulai pada `EzSignLoggingLogicV1` tanpa ragu**, karena seluruh fondasi keputusan telah terkunci dan tidak akan berubah di tengah jalan.

---

## LAMPIRAN A — PETA JALAN IMPLEMENTASI (RINGKAS)

| Urutan | Artefak | Bergantung Pada | Definition of Done |
| :--- | :--- | :--- | :--- |
| 1 | `SignatureValidator.sol` (library) | — | Fuzz test ECDSA 100% lulus, gas < X |
| 2 | `IAccessControlManager.sol` + impl | OZ AccessControl | Unit + upgrade test lulus |
| 3 | `INonceRegistry.sol` + impl | — | Invariant "nonce once-only" lulus |
| 4 | `IAuditRecordLedger.sol` + impl | — | Revocation + batch revoke lulus |
| 5 | `EzSignLoggingLogicV1.sol` | 1–4 | CEI + ReentrancyGuard terpasang |
| 6 | `EzSignLoggingCore.sol` (Proxy) | 5 | OZ validate storage layout |
| 7 | Test suite (unit/fuzz/invariant/upgrade) | 1–6 | Coverage ≥ 95%, 0 high Slither |
| 8 | Deploy script + CI | 7 | Pipeline hijau di semua push |
| 9 | Integrasi Besu + Indexer | 8 | FUN-03/PERF-01/SEC-01 lulus |
| 10 | Runbook + dokumentasi produksi | 9 | Dapat diserahkan ke tim ezSign |

---

**Dokumen ini adalah keputusan arsitektural final.** Setiap perubahan terhadap keputusan di Bagian 8 wajib melalui persetujuan ulang tertulis, bukan revisi diam-diam.
