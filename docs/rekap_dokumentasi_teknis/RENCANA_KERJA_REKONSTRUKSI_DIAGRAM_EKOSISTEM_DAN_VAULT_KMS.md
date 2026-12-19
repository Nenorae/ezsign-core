# RENCANA KERJA: REKONSTRUKSI DIAGRAM EKOSISTEM (SELARAS PROPOSAL BAB 1–3), MOCKUP CHECK-IN/SEWA, & VAULT KMS (`vault-ethereum`)

**Mahasiswa:** Ganendra Wishnu Wardhana (**Rendra**) — NRP `2423600032`  
**Tanggal Pembuatan Rencana:** `2026-12-18` *(Diperbarui agar selaras 100% dengan Proposal ACC Bab 1–3)*  
**Status Saat Ini:** ✅ **Selesai 100% (Fase 0–5 Tuntas `2026-12-18`)**  
**Direkap Pada:** [REKAP_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md](./REKAP_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md)
**Menggantikan / Menyempurnakan:** Fase 4 pada [RENCANA_KERJA_PEMBUATAN_14_DIAGRAM_TEKNIS_DRAWIO.md](./RENCANA_KERJA_PEMBUATAN_14_DIAGRAM_TEKNIS_DRAWIO.md) *(ekspor PDF ke `bab4.tex` ditahan hingga rekonstruksi diagram & koreksi batas kepemilikan selesai)*  
**Sumber Acuan Wajib:**
- Proposal PA ACC (*Read-Only*): [bab1.tex](/home/ganen/buku-pa-pens-latex/chapters/bab1.tex), [bab2.tex](/home/ganen/buku-pa-pens-latex/chapters/bab2.tex), [bab3.tex](/home/ganen/buku-pa-pens-latex/chapters/bab3.tex), [abstrak.tex](/home/ganen/buku-pa-pens-latex/pages/abstrak.tex), [variables.tex](/home/ganen/buku-pa-pens-latex/config/variables.tex)
- Mockup Ekosistem: [bali-tourist-id Mock Up Final Version.html](../bali-tourist-id%20Mock%20Up%20Final%20Version.html)
- Blueprint Visual Draw.io: [05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md](../docs/revisi_pa1_rendra/05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md)
- Kode Aktual Penulis: [vault.js](../tx-worker/src/services/vault.js), [tx-worker index.js](../tx-worker/src/index.js), [gapResolver.js](../tx-worker/src/jobs/gapResolver.js), [controller.js](../middleware/src/api/controller.js), [EzSignLoggingLogicV1.sol](../smartcontract/contracts/core/EzSignLoggingLogicV1.sol), [AccessControlManager.sol](../smartcontract/contracts/modules/AccessControlManager.sol), [ezsignEventProcessor.js](../../qrypscan/indexer/src/processors/ezsignEventProcessor.js)
- Target Rekap Saat Selesai: `docs/rekap_dokumentasi_teknis/REKAP_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md`

---

## 1. Penyelarasan Lingkup Karya dengan Proposal ACC (`bab1`–`bab3`) & Fokus Klien

Mengacu langsung pada Proposal Bab 1–3 ([bab1.tex](/home/ganen/buku-pa-pens-latex/chapters/bab1.tex), [bab2.tex](/home/ganen/buku-pa-pens-latex/chapters/bab2.tex), [bab3.tex](/home/ganen/buku-pa-pens-latex/chapters/bab3.tex)) dan klarifikasi penulis (`2026-12-18`), **keseluruhan sistem Web 2.5 end-to-end (`Qrypta` × `ezSign Core` × `Hyperledger Besu QBFT` × `QrypScan`) adalah hasil rancangan dan implementasi Penulis sendiri**, bukan "infrastruktur mitra".

> [!IMPORTANT]
> **Koreksi Dokumen Revisi Sebelumnya:** Dokumen revisi pagi `2026-12-18` (`01_BATAS_LINGKUP...`, `03_DATA_PROGRES...`, `04_PANDUAN_SLIDE...`, `bab4.tex`, `bab5.tex`, serta `diag_01`/`diag_02`/`diag_11`) keliru melabeli `ezSign Core`, `Besu`, dan `QrypScan` sebagai *"Infrastruktur Mitra / tim ezSign"*. Seluruh narasi dan diagram tersebut **wajib dikoreksi** agar konsisten penuh dengan Proposal Bab 1–3.

### Peta Kepemilikan & Batas Lingkup yang Benar

| Zona / Subsistem | Kepemilikan | Cakupan Eksplisit | Penandaan Visual Wajib di Diagram |
| :--- | :---: | :--- | :--- |
| **1. Klien Mobile `Qrypta` *(Fokus Fitur Klien)*** | **Karya Penulis (Rendra)** | Di dalam ekosistem *Bali Tourist ID*, pengembangan aplikasi klien `Qrypta` difokuskan **HANYA pada dua domain:**<br>1. **Penyimpanan & Manajemen *Digital Identity*** di perangkat (`OCR MRZ TD3`, `NFC ICAO 9303 BAC/PACE`, `Passive Auth EF.SOD`, brankas foto `AES-256-GCM`, wallet non-kustodial `BIP-39/44` di `Android Keystore`, penyimpanan lokal `BTID` & status visa, `Dynamic QR 45s`, `Selective Disclosure Consent EIP-712`, `Revoke & Offline Outbox Hive`, serta pengunggahan/status `Driving Credential`).<br>2. **Pembayaran QR / QRIS** di sisi klien (`QrisParser Isolate + CRC16`, lookup `/merchants/resolve`, purwarupa L1 *Levy* & *QRIS* via `GoldToken EIP-155` + `WalletNonceManager` + log audit `EIP-712`). | Kotak batas **solid tebal (`strokeWidth=2`)** berlabel **`KARYA PENULIS — Klien Qrypta (Fokus: Penyimpanan Digital Identity & Pembayaran QR)`** |
| **2. Backend `ezSign Core`, KMS, Blockchain `Besu`, & `QrypScan`** | **Karya Penulis (Rendra)** *(Sesuai Proposal Bab 1–3)* | • **Tujuan 1 Proposal (`Message Broker` Asinkron):** Fastify Gateway v5 (`piiGuard`, HMAC `userHash`, `/ws/handshake`, `Idempotency-Key`), RabbitMQ multi-antrean + DLX, Redis 7 (`HINCRBY` nonce atomik & anti-replay).<br>• **Tujuan 3 Proposal (`Smart Contract Dual-Path`):** `TX-Worker` (`10 WALLET_POOL`, `AbiEncoder` Dual EIP-712 + `Guarantor`, `GapResolver`), **HashiCorp Vault KMS + plugin `vault-ethereum`**, Smart Contract EIP-1967 (`EzSignLoggingProxy/LogicV1` `ecrecover`, `AccessControlManager`, `NonceRegistry`, `AuditRecordLedger`, & `GoldToken`), serta kluster **Hyperledger Besu 26.8.1 QBFT 6-node**.<br>• **Bab 3 §3.3.4 & §3.3.7 (`QrypScan`):** `Indexer Engine` (`listener.js`, `indexer.js`), `TimescaleDB PostgreSQL 16`, `Apollo GraphQL`, & portal web `Next.js` (`/audits`, `/audit/[id]`, `/monitor`). | Kotak batas **solid** berlabel **`KARYA PENULIS — Infrastruktur Web 2.5 (ezSign Core × Besu QBFT × QrypScan)`** |
| **3. Sistem & Aktor Eksternal *(Di Luar Lingkup Pembangunan)*** | **Pihak Ketiga / Eksternal** | 1. **Sistem/Portal Resmi Pemerintah & Imigrasi:** server resmi Ditjen Imigrasi (`e-VOA`), `ICAO PKD` penerbit sertifikat `CSCA RI`, RKUD Bapenda, serta portal operasional petugas pemerintah (di proyek ini masih berupa data mock/simulasi & skenario konseptual).<br>2. **Sistem Internal Merchant & Payment Provider/PJP:** aplikasi POS kasir, *Property Management System* (`PMS`) hotel, sistem operasional & verifikasi fisik SIM agen rental, serta switching perbankan QRIS/BI-FAST & *settlement* Rupiah (`PA2-1`).<br>3. **Layanan Vertikal Sekunder Wisata:** operator eSIM, asuransi perjalanan, operator transportasi, dan call-center darurat. | Kotak batas **putus-putus (`dashed=1`)** berlabel **`Eksternal / Di Luar Lingkup Implementasi Penulis`** |

---

## 2. Ringkasan Audit Kesenjangan Diagram Saat Ini (Dasar Rekonstruksi)

Audit terhadap 14 berkas `.drawio` dan `bab4.tex` menemukan 5 masalah utama yang harus dibereskan sekaligus:

1. **Salah Penetapan Batas Kepemilikan:** `diag_01`, `diag_02`, `diag_11`, `01_BATAS_LINGKUP...`, `bab4.tex`, dan `bab5.tex` menyebut `ezSign Core`, `Besu`, dan `QrypScan` sebagai *"Mitra"* — bertentangan dengan Proposal `bab1.tex`–`bab3.tex` yang mana ketiganya (bersama `Qrypta`) adalah **karya Penulis**. Sebaliknya, batas fokus fitur klien `Qrypta` perlu ditegaskan **hanya pada Penyimpanan Digital Identity & Pembayaran QR**, sementara **Portal/Server Resmi Pemerintah-Imigrasi**, **Aplikasi/PMS/Rental Merchant**, dan **Switching PJP** adalah entitas eksternal.
2. **Sinkronisasi Artefak Belum Jalan:** File PDF di `/home/ganen/buku-pa-pens-latex/assets/pa1_modular/` masih keluaran generator lama [generate_diagrams.mjs](../docs/revisi_pa1_rendra/diagrams_src/generate_diagrams.mjs) dan `diag_14` belum masuk ke [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex).
3. **Tumpang Tindih (*Overlap*) Antar-Diagram:**
   - *Overlap Backend–Blockchain:* `Gambar 3.2` Bab 3, `diag_01`, `diag_09`, dan `diag_11` sama-sama menggambar rantai `Gateway → RabbitMQ/Redis → TX-Worker & Vault → Besu → QrypScan/DB`.
   - *Overlap Signature:* `diag_08` mengulang alur yang sudah ada di `diag_03`–`diag_07` sekaligus mirip `Tabel 4.5`.
   - *Overlap Indexer:* `diag_13` mengulang ujung kanan `diag_01` & `diag_09` serta paralel dengan `Gambar 3.3` Bab 3.
   - *Overlap Pengujian:* `diag_14` berisi daftar angka kelulusan (duplikat `Tabel 4.6` & `4.7`), belum memetakan jalur runner ke komponen target.
4. **Inkonsistensi Terhadap Kode Aktual:**
   - `diag_09` memakai `POST /api/v1/audit/log` (tidak ada di [controller.js](../middleware/src/api/controller.js); yang ada `/api/v1/verify-identity` & `/api/v1/log`), menggambar `Vault KMS` seolah mengirim `sendRawTx` ke Besu dan meng-update `SUBMITTED` (padahal **TX-Worker** orkestratornya), menyamakan `HINCRBY -1` (*atomic rollback*) dengan `GapResolver`, menulis `Emit LogSaved(userHash, merkleRoot)` (aktualnya `auditId, userHash, dataHash, guarantor, nonce, timestamp, contractVersion`), dan menulis tabel `public.tx_events` (aktualnya `public.ezsign_audit_events`).
   - `diag_05` menulis `POST /approve` (rute aktual: `POST /api/v1/verification/requests/:sessionId/respond`).
   - `diag_12` menulis fungsi `consentAudit / revokeAudit` (aktual: `recordVerification`, `recordVerificationBatch`, `revokeAuditRecord`, `batchRevokeAuditRecords`), mengabaikan peran `WORKER` pada `AccessControlManager`, menulis semua port P2P `node0–node4` seragam `:30303` (aktual: `:30303` s.d. `:30308`), dan membiarkan `GoldToken` tanpa konektor (*orphan*).
   - `diag_13` menulis event `ConsentGranted, AuditRevoked` (aktual: `LogSaved`, `AuditRecordCreated`, `AuditRecordRevoked`, `BatchLogSaved`).
   - `diag_10` hanya menghubungkan pita lapis luar tanpa konektor antar-komponen.
5. **Celah Materi Kritis yang Belum Ada di Diagram:**
   - **Cara kerja HashiCorp Vault KMS & plugin `vault-ethereum` v0.3.0** (mengapa `sign-tx` plugin menimpa `gasLimit=21000`/`gasPrice=10`/tanpa `chainId EIP-155`, dan bagaimana `signMode='local'` melakukan resolusi kunci 5-lapis termasuk `sys/raw/logical` + derivasi `HDNodeWallet`).
   - **Use case bisnis dari mockup HTML** terutama **Hotel Check-in (`hotel_checkin` → ekspor PMS)**, **Sewa Kendaraan (`vehicle_rental` → cek terpisah `Driving Credential` `ScrDriving` → `Approve Rental`)**, **Assisted Verification (`Exceptions`)**, serta peran **Pemerintah/Imigrasi** dan **5 Kategori Merchant**.

---

## 3. Hasil Analisis Mockup HTML ([bali-tourist-id Mock Up Final Version.html](../bali-tourist-id%20Mock%20Up%20Final%20Version.html))

### 3.1 Peta Interaksi Ekosistem Web 2.5 (Mockup + Realisasi Proposal)

```
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│ KARYA PENULIS (Proposal Bab 1–3): QRYPTA × EZSIGN CORE × BESU QBFT × QRYPSCAN                   │
│                                                                                                 │
│  [1. KLIEN QRYPTA — Fokus: Penyimpanan Digital Identity & Pembayaran QR]                       │
│   • Simpan e-Paspor lokal (ICAO 9303, AES-256-GCM) & Wallet BIP-44 (Keystore)                   │
│   • BTID, Status Visa/Levy, Dynamic QR 45s (EIP-191), Consent (EIP-712), Revoke/Outbox          │
│   • Upload/Status Driving Credential (SIM/IDP) │ Pembayaran QR (Levy & QRIS) [Purwarupa L1]     │
│         ▲                                              │                                        │
│         │ QR 45s / Consent / Driving Cred              │ EIP-712 Audit / QRIS / e-VOA Lookup    │
│         ▼                                              ▼                                        │
│  [2. EZSIGN CORE + VAULT KMS] ────────► [3. BESU QBFT 6-NODE] ────────► [4. QRYPSCAN PORTAL]    │
│   • Fastify + piiGuard + Policy          • EzSignLoggingProxy EIP-1967   • Indexer + TimescaleDB│
│   • RabbitMQ + Redis + TX-Worker         • Dual EIP-712 ecrecover        • GraphQL & /audits UI │
│   • Vault KMS (plugin vault-ethereum)    • GoldToken (ERC-20 IDRT)       • /monitor 6 layanan   │
└─────────┼──────────────────────────────────────────────┼───────────────────────┼────────────────┘
          │                                              │                       │
          ▼ (Eksternal — Di Luar Lingkup Penulis)        ▼                       ▼
┌────────────────────────────┐   ┌───────────────────────────────┐   ┌────────────────────────────┐
│ MERCHANT APP & POS / PMS   │   │ SWITCHING PJP / BANK (PA2-1)  │   │ PORTAL PEMERINTAH & IMIGRASI│
│ • Scan QR & pilih 9 Tpl    │   │ • Kliring & Settlement QRIS   │   │ • Ditjen Imigrasi (e-VOA,  │
│ • Hotel Check-in + PMS     │   │   Rupiah nyata & RKUD Bapenda │   │   CSCA PKD) & Bapenda      │
│ • Sewa Kendaraan + Cek SIM │   │   (PA1 masih simulasi token)  │   │ • Policy, Kill Switch,     │
│ • Café 18+ / eSIM / Tour   │   │                               │   │   Exceptions & Audit       │
└────────────────────────────┘   └───────────────────────────────┘   └────────────────────────────┘
```

### 3.2 Matriks Peran Aktor & Kepemilikan

| Entitas / Sistem | Sumber Acuan | Peran Utama dalam Ekosistem | Status Kepemilikan & Lingkup |
| :--- | :--- | :--- | :--- |
| **Turis (`Qrypta` / `TouristApp`)** | `bab1`–`bab3` + Mockup `ScrWelcome`–`ScrEvents` | Memverifikasi paspor 1× secara lokal, **menyimpan Digital Identity (`BTID`, kunci privat, foto terenkripsi, izin tinggal)**, membuat Dynamic QR 45s, menyetujui/mencabut *consent*, mengunggah SIM/IDP (`ScrDriving`), serta melakukan **pembayaran QR (Levy & QRIS)**. | ✅ **Karya Penulis (`Qrypta`)** — *Fokus modul klien: Penyimpanan Digital Identity & Pembayaran QR.* |
| **`ezSign Core`, `Vault KMS`, `Besu`, & `QrypScan`** | `bab1`–`bab3` (`Tujuan 1 & 3`) + `ezsign-core` + `qrypscan` | Jembatan Web 2.5 karya penulis: Gateway `Fastify` + `piiGuard` + filter `DEFAULT_POLICY`, antrean `RabbitMQ`, `TX-Worker` + `HashiCorp Vault KMS` (`vault-ethereum`), Smart Contract `Dual EIP-712`, jaringan `Besu QBFT`, dan portal `QrypScan`. | ✅ **Karya Penulis** *(Sesuai Proposal Bab 1–3; sebelumnya keliru dilabeli Mitra).* |
| **Merchant (`MerchantApp`, PMS Hotel, Rental, Kasir)** | Mockup `MerchantLogin`–`MerchantCounter` | Memindai Dynamic QR turis, memilih dari **9 Purpose Templates** sesuai kategori (`hotel`, `car`, `cafe`, `esim`, `tour`), mengeksekusi **Hotel Check-in + ekspor PMS**, menilai **Rental eligibility + verifikasi SIM**, mengecek umur `18+`, dan menerima status pembayaran QRIS. | ❌ **Eksternal / Di Luar Lingkup** *(Aktor mitra bisnis & sistem POS/PMS yang berinteraksi dengan `Qrypta × ezSign`).* |
| **Pemerintah & Imigrasi (`GovPortal`, PKD CSCA, PJP/RKUD)** | Mockup `GovOverview`–`GovCulture` | Menyediakan status izin masuk/tinggal (`e-VOA`, `Visa exempt`, `B211A`, `KITAS`), sertifikat `CSCA RI`, tarif & rekonsiliasi Levy, mengatur `DEFAULT_POLICY`, akreditasi & *kill switch* merchant, menyelesaikan antrean *Exceptions* (*Assisted Verification*), serta *Break-Glass Reveal* & audit (memanfaatkan data dari `ezSign`/`QrypScan`). | ❌ **Eksternal / Di Luar Lingkup** *(Aktor regulator, server resmi imigrasi/perbankan, & operasional portal pemda).* |

### 3.3 Katalog Lengkap Use Case dari Mockup HTML (15 Use Case Terpetakan)

#### A. Use Case Klien `Qrypta` — Fokus Lingkup: Penyimpanan Digital Identity & Pembayaran QR
1. **`UC-ID-01` — Onboarding e-Paspor ICAO 9303 & Penyimpanan Kredensial `BTID`:**
   - *Normal:* `OCR MRZ TD3 → Tap NFC IsoDep (BAC/PACE) → Passive Auth (EF.SOD / CSCA→DSC) → Liveness [Simulasi] → Derivasi Wallet BIP-44 (Keystore) + Enkripsi DG2 (AES-256-GCM) → Penerbitan BTID & Log BTID_ISSUED`.
   - *Exception / Fallback:* gagal OCR/NFC/CSCA/liveness (`ERRORS`) → memicu tiket `GovExceptions` + rute **`Assisted Verification`** di meja kedatangan bandara (`ScrSimple`).
2. **`UC-ID-02` — Penyimpanan & Inspeksi Kartu Identitas Digital + Izin Tinggal:**
   - `ScrIdTab` & `ScrVisa`: melihat kartu `BTID`, status verifikasi paspor, status Levy, rincian keamanan lokal, serta kelas visa & sisa hari izin tinggal (`e-VOA`/`Visa exempt`/`B211A`/`KITAS`).
3. **`UC-ID-03` — Pembangkitan Dynamic Rotating QR 45 Detik (`EIP-191`) & Handshake Sesi:**
   - `ScrQr` ↔ `MerchantScan`: menampilkan token QR satu kali (`QRT-...`, berlaku 45 detik, nol PII) agar merchant dapat mengirim permintaan terotentikasi.
4. **`UC-ID-04` — Selective Disclosure Consent (`ScrConsent` & `ScrShared`):**
   - Meninjau tujuan, alasan per atribut, status kebijakan (`Allowed`/`Conditional`), retensi, dan jaminan *Never shared*, lalu **Approve & share** (`EIP-712 BTID_CONSENT`), **Reject** (0 data dikirim), atau **Ask merchant** (modal pertanyaan).
5. **`UC-ID-05` — Kontrol Privasi, `Revoke` (`Online` / `Outbox`), & Pelaporan (`ScrPrivacy`):**
   - Melihat riwayat berbagi, mengunduh *consent receipt*, menekan **`Stop future access`** (`EIP-712 BTID_REVOKE` saat online atau **Offline Outbox `Hive` `EIP-191`** saat sinyal putus), atau menekan **`Report unexpected access`** ke antrean *Exceptions*.
6. **`UC-ID-06` — Pengelolaan & Unggah Kredensial Mengemudi Terpisah (`ScrDriving`):**
   - Turis mengunggah dokumen SIM / International Driving Permit (`not_provided → submitted → pending → verified`) secara terpisah dari identitas paspor untuk keperluan sewa kendaraan.
7. **`UC-PAY-01` — Pembayaran Bali Tourist Levy via QR/Wallet/Kartu (`ScrLevy` → `ScrLevyPay` → `ScrReceipt`):**
   - Membayar retribusi Rp 150.000 (`Qrypta` L1 memakai purwarupa `GoldToken` + log audit `BTID_LEVY_PAYMENT`) → memperbarui badge kartu `Levy paid` dan menerbitkan digital receipt `LVY-XXXXX`.
8. **`UC-PAY-02` — Pembayaran Retail QRIS Merchant (`ScrPay`):**
   - Memindai QRIS kasir (`QrisParser Isolate + CRC16` + `/merchants/resolve`) → otorisasi transfer (`GoldToken.transfer EIP-155` `[Purwarupa L1]`) → merchant menerima **`Payment confirmation` saja (0 data paspor)** + log `BTID_QRIS_PAYMENT`.

*(Layanan wisata sekunder pada mockup: `ScrEsim` eSIM, `ScrEmergency` SOS, `ScrSimple` Transport & Insurance, `ScrCulture`/`ScrEvents` budaya Bali — ditandai sebagai konsumen layanan hilir non-inti).*

#### B. Use Case Ekosistem pada Sisi Aktor Eksternal (`Merchant` & `Pemerintah/Imigrasi`)
9. **`UC-MCH-01` — Hotel Check-in (`hotel_checkin`) & Ekspor ke PMS (`ScrHotel` + `MerchantResult`):**
   - Pemicuan dari turis (`Start check-in`) atau resepsionis (`MerchantScan` → `hotel_checkin`) → pengisian kamar (`Room 508`) → ekspor JSON check-in ke **Property Management System (PMS)** hotel (`"biometrics": null`, `"consent_ref": "TX-..."`).
10. **`UC-MCH-02` — Sewa Kendaraan (`vehicle_rental`) & Verifikasi Kelayakan Mengemudi 2-Tahap (`MerchantResult` ↔ `ScrDriving`):**
    - Agen rental (`Island Drive Car Rental`) scan QR → kirim template `vehicle_rental` → panel **Rental eligibility** mengecek status `driving`: bila belum `verified`, agen menekan *"Ask for driving credential"* → turis unggah SIM/IDP di `ScrDriving` → agen menekan *"Review submitted document"* hingga `Verified — Category B` → **"Approve the rental"** & terbit perjanjian sewa (`RNT-...`).
11. **`UC-MCH-03` — Verifikasi Tujuan Spesifik Lainnya (`age_check`, `stay_validity`, `levy_check`, `esim_activation`, `tour_participation`, `emergency_support`, `payment_confirm`):**
    - Kafe hanya mendapat layar **`OVER 18 — VERIFIED`** tanpa tanggal lahir/paspor; operator eSIM memakai BTID tanpa unggah ulang foto paspor.
12. **`UC-GOV-01` — Pengawasan Imigrasi & Masa Tinggal (`GovImmigration`):**
    - Pemantauan distribusi visa, sisa hari tinggal, dan antrean pengingat perpanjangan (`<= 5 hari`) tanpa pelacakan lokasi individu.
13. **`UC-GOV-02` — Tata Kelola Merchant (*Kill Switch*) & Konfigurasi Kebijakan (`GovMerchants`, `GovConfig`):**
    - *Approve/Suspend/Restore/Rotate/Revoke* kredensial merchant, atur *template* yang diizinkan, ubah matriks `DEFAULT_POLICY` (`allowed`/`conditional`/`prohibited`), tarif Levy, dan retensi.
14. **`UC-GOV-03` — Penanganan *Exceptions*, Rekonsiliasi Levy, *Break-Glass Reveal*, & Audit (`GovExceptions`, `GovLevy`, `GovVisitors`, `GovAudit`):**
    - Resolusi kegagalan verifikasi/pembayaran/anomali merchant, pengungkapan terbatas ber-RBAC + wajib tujuan & nomor kasus (tanpa biometrik), serta inspeksi jejak audit.

#### C. Use Case Inti Mesin Web 2.5 Karya Penulis (`ezSign Core` × `Vault KMS` × `Besu` × `QrypScan`)
15. **`UC-SYS-01` — Orkestrasi Asinkron, Penandatanganan Vault KMS (`vault-ethereum`), & Audit On-Chain:**
    - Validasi `piiGuard` + `clientSignature` (`EIP-712`), antrean RabbitMQ (`web2_pending_signature_queue` & `web3_ready_queue` + DLX), pemilihan pool `WALLET_POOL` & nonce atomik Redis `HINCRBY`, tanda tangan `guarantorSignature` (`AbiEncoder`), resolusi kunci dari **HashiCorp Vault KMS (`vault-ethereum` storage vs `signMode='local'` bypass `gasLimit=21000`)**, injeksi transaksi `EIP-155` ke `EzSignLoggingProxy`, pemulihan `GapResolver`, dan pengindeksan `QrypScan`.

---

## 4. Blueprint Arsitektur Baru: 15 Diagram Modular Bebas Tumpang Tindih

| Kode | Kelompok | Judul & Tugas Tunggal Diagram | Koreksi Kepemilikan, Anti-Overlap, & Konten Baru |
| :--- | :---: | :--- | :--- |
| **`diag_01`** | **A** | **Peta Ekosistem Web 2.5 (`Qrypta` × `ezSign Core` × `Besu` × `QrypScan`) & Batas Aktor Eksternal** | **Selaras Proposal Bab 1–3:** Menandai **`Qrypta` (Penyimpanan Digital Identity & Pembayaran QR)** + **`ezSign Core` + `Besu` + `QrypScan`** sebagai **Karya Penulis**, serta **Merchant (POS/PMS/Rental)**, **Pemerintah/Imigrasi**, & **Switching PJP** sebagai **Eksternal**; hapus duplikasi internal TX-Worker/DB. |
| **`diag_02`** | **A** | **Use Case Diagram Ekosistem Terintegrasi (`Turis`, `Merchant`, `Pemerintah/Imigrasi`, `ezSign`)** | Memuat UC lengkap dari mockup (**Hotel Check-in + PMS**, **Sewa Kendaraan + Driving Credential**, **Assisted Verification**, **Levy & QRIS**, **Governance/Policy/Exceptions/Audit**) dengan batas tegas fokus modul klien penulis (*Digital Identity Storage & Pembayaran QR*) vs subsistem backend penulis (`ezSign`/`QrypScan`) vs aktor eksternal. |
| **`diag_03`** | **B** | **`UC-1A`: Protokol e-Paspor ICAO Doc 9303 (Non-QR) & Jalur `Assisted Verification`** | Menambahkan cabang kegagalan (`MRZ/NFC/CSCA/Liveness`) → tiket `GovExceptions` & rute *Assisted Verification* bandara. |
| **`diag_04`** | **B** | **`UC-1B`: Penyimpanan Digital Identity Lokal, Wallet Non-Custodial, `BTID`, & Log Awal** | Memperjelas penyimpanan lokal (`Keystore`, brankas `AES-256-GCM`, `Hive`) + sequence `/immigration/evoa`, `/credentials/btid`, `/web3/challenge`, & `/verify-identity`. |
| **`diag_05`** | **B** | **`UC-2`: Selective Disclosure untuk Hotel Check-in (`PMS`) & Sewa Kendaraan (`Driving Credential`)** | Memetakan handshake `Dynamic QR 45s` → `Policy Filter` → `Consent EIP-712` (`/verification/requests/:sessionId/respond` + `/verify-identity`) → cabang **Hotel Check-in + Ekspor PMS** dan cabang **Sewa Kendaraan + Loop `ScrDriving` (`Approve Rental`)**. |
| **`diag_06`** | **B** | **`UC-3`: Privasi, `Revoke` (`Online` vs `Offline Outbox`), & Pelaporan Penyalahgunaan** | Memperbarui dengan aksi `Stop future access` (`EIP-712` vs Hive `EIP-191`) + cabang `Report unexpected access` → `GovExceptions`. |
| **`diag_07`** | **B** | **`UC-PAY`: Alur Pembayaran QR (`Tourist Levy` & `QRIS Merchant`) — Purwarupa Klien L1 vs Settlement `PA2-1`** | Alur QRIS `Isolate` + `/merchants/resolve` + `GoldToken EIP-155` + audit `EIP-712`, merchant hanya menerima **`Payment confirmation` (0 PII)**, dan jembatan settlement PJP eksternal pada `PA2-1`. |
| **`diag_08`** | **B** | **Aliran Kriptografi 5 Titik Tanda Tangan (*Who Signs What & How*)** | Dirapikan agar tidak tumpang tindih tabel `Tabel 4.5`; penamaan seragam dengan `diag_03`–`diag_10`. |
| **`diag_09`** | **C** | **Pipeline Eksekusi Asinkron `ezSign Core` (Gateway → RabbitMQ → TX-Worker → Besu → Indexer)** | **Perbaikan aktual kode:** `/api/v1/verify-identity`, **TX-Worker** orkestrator utama, pisahkan *atomic rollback* `HINCRBY -1` vs cron `GapResolver`, event `LogSaved` aktual, dan tabel `public.ezsign_audit_events`. |
| **`diag_10`** | **C** | ***(BARU)* Mekanisme Internal HashiCorp Vault KMS & Plugin `vault-ethereum` (`signMode: local` vs `plugin`)** | **Diagram baru wajib:** `vault-config.hcl` + *Shamir unseal*, mount plugin `vault-ethereum` (`eth-wallet-1..10` BIP-39/HD), alasan bypass bug `sign-tx` plugin (`gasLimit=21000`, `gasPrice=10`, tanpa `EIP-155`), **5-lapis resolusi kunci** (`keyCache` → `ENV` → `/export` → `/accounts` → `sys/raw/logical` + `HDNodeWallet`) + `signTransactionLocal` (`EIP-155`, `gasLimit=500000`, `gasPrice=0`), fallback `sign-tx`, & pemisahan `Guarantor EIP-712` (`AbiEncoder`). |
| **`diag_11`** | **C** | **Arsitektur Internal `Qrypta` (Karya Penulis — Fokus: Penyimpanan Digital Identity & Pembayaran QR)** | Konektor eksplisit antar-komponen pada 4 lapisan (`UI` → `Riverpod/AppFailure` → `Engines` → `Keystore/AES-256-GCM/Hive`), menandai batas modul Identitas vs Pembayaran QR `[Purwarupa L1]`. |
| **`diag_12`** | **C** | **Topologi Jaringan & Isolasi Keamanan `ezSign Core` (`Zero-Exposure Origin` & Portal Eksternal)** | Fokus murni ke jaringan & keamanan (`Public Internet` → `Cloudflare Tunnel` → `UFW + Loopback 127.0.0.1` melayani `Qrypta`, `Merchant`, & `Gov`), tanpa mengulang alur pipeline TX-Worker. |
| **`diag_13`** | **C** | **Konsensus `Hyperledger Besu QBFT` 6-Node & Smart Contract `EIP-1967` + `GoldToken`** | Port P2P `node0–node5` (`:30303`–`:30308`), fungsi `recordVerification` / `recordVerificationBatch` / `revokeAuditRecord`, peran `WORKER` pada `AccessControlManager`, serta koneksi `:8545` ke `GoldToken`. |
| **`diag_14`** | **C** | **Arsitektur Pengindeksan Event & Portal Audit `QrypScan`** | Event aktual (`LogSaved`, `AuditRecordCreated`, `AuditRecordRevoked`, `BatchLogSaved`, `Transfer`) dan skema `public.ezsign_audit_events` + `ezsign.audit_log_cache`. |
| **`diag_15`** | **C** | **Topologi Pengujian Berlapis (`L0–L4`, Chaos, & Black-Box Cloudflare)** | Memetakan runner uji ke komponen target di 4 zona pengujian (mengurangi duplikasi tabel angka metrik `bab4.tex`). |

---

## 5. Daftar Fase & Pelacakan Kemajuan Eksekusi

### Fase 0 — Penyelarasan Dokumen Lingkup & Blueprint
- [x] **0.1** Koreksi narasi kepemilikan pada [01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md](../revisi_pa1_rendra/01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md), [02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md](../revisi_pa1_rendra/02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md), [03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md](../revisi_pa1_rendra/03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md), [04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md](../revisi_pa1_rendra/04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md), dan [README.md](../revisi_pa1_rendra/README.md) agar selaras Proposal Bab 1–3 (`Qrypta` + `ezSign Core` + `Besu` + `QrypScan` = **Karya Penulis**, fokus klien = **Penyimpanan Digital Identity & Pembayaran QR**, sedangkan sistem resmi Pemda/Imigrasi, Merchant POS/PMS, & PJP = **Eksternal**, plus `PA2-1` difokuskan ke finalisasi settlement PJP/QRIS tanpa menyebut *"tim ezSign"*).
- [x] **0.2** Perbarui [05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md](../revisi_pa1_rendra/05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md) menjadi blueprint **15 diagram anti-overlap** (memuat spesifikasi koreksi fakta kode & diagram baru `diag_10` Vault KMS + `vault-ethereum`).

### Fase 1 — Kelompok A: Ekosistem Proposal, Batas Lingkup Klien, & Use Case (2 Diagram)
- [x] **1.1** Rekonstruksi `diag_01_batas_lingkup.drawio` (4 subsistem karya penulis `Qrypta × ezSign × Besu × QrypScan` + fokus klien *Digital Identity Storage & Pembayaran QR* + aktor eksternal *Merchant/Gov-Imigrasi/PJP*, tanpa duplikasi detail internal TX-Worker/DB).
- [x] **1.2** Rekonstruksi `diag_02_use_case_qrypta.drawio` (UC lengkap mockup termasuk *Hotel Check-in + PMS*, *Sewa Kendaraan + Driving Credential*, *Assisted Verification*, *Levy & QRIS*, *Governance/Policy/Audit*, dan penandaan batas karya penulis vs aktor eksternal).

### Fase 2 — Kelompok B: Protokol, Alur Check-in & Sewa, Pembayaran QR, & Kriptografi (6 Diagram)
- [x] **2.1** Perbarui `diag_03_uc1a_icao9303.drawio` (tambah jalur *Exception* & *Assisted Verification*).
- [x] **2.2** Perbarui `diag_04_uc1b_wallet_btid.drawio` (perjelas penyimpanan lokal *Digital Identity*: `Keystore`/`AES-256-GCM`/`Hive` & alur `/immigration/evoa` + `BTID_ISSUED`).
- [x] **2.3** Rekonstruksi `diag_05_uc2_consent_merchant.drawio` (cakup handshake `Dynamic QR` → `Policy Filter` → `Consent EIP-712` `/verification/requests/:sessionId/respond` + `/verify-identity` → cabang **Hotel Check-in + Ekspor PMS** dan cabang **Sewa Kendaraan + Verifikasi Terpisah `ScrDriving` + `Approve Rental`**).
- [x] **2.4** Perbarui `diag_06_uc3_revoke_outbox.drawio` (tambah cabang *Report unexpected access* ke *Exceptions* selain `Revoke` online & `Outbox EIP-191`).
- [x] **2.5** Perbarui `diag_07_uc5_uc6_pembayaran.drawio` (pembayaran QR `Levy` & `QRIS` `[Purwarupa L1]`, konfirmasi tanpa PII ke merchant, & jembatan settlement PJP eksternal `PA2-1`).
- [x] **2.6** Haluskan `diag_08_peta_signature.drawio` (selaraskan penamaan dengan `diag_05`–`diag_10`, hilangkan kesan duplikasi tabel).

### Fase 3 — Kelompok C: Pipeline `ezSign`, Vault KMS & `vault-ethereum`, Subsistem, & Pengujian (7 Diagram)
- [x] **3.1** Perbaiki menyeluruh `diag_09_pipeline_ke_blockchain.drawio` (`/api/v1/verify-identity`, TX-Worker orkestrator, pisahkan *atomic rollback* `HINCRBY -1` vs `GapResolver`, signature event `LogSaved` aktual, tabel `public.ezsign_audit_events`).
- [x] **3.2** Buat diagram baru `diag_10_vault_kms_plugin_ethereum.drawio` (`vault-config.hcl` + *Shamir unseal* + plugin `vault-ethereum` `eth-wallet-1..10`, analisis bug `sign-tx` plugin vs `signMode='local'`, 5-lapis resolusi kunci + `sys/raw/logical` HD derivation, `EIP-155` lokal, & pemisahan `Guarantor EIP-712`).
- [x] **3.3** Perbarui & geser penomoran:
  - `diag_11_arsitektur_qrypta.drawio` (konektor eksplisit antar-komponen 4 lapis + batas modul *Penyimpanan Digital Identity* & *Pembayaran QR*).
  - `diag_12_arsitektur_ezsign_core.drawio` (fokus murni ke isolasi jaringan `Zero-Exposure Origin` + layanan ke klien/portal `api/besu/indexer/explorer.nenorae.my.id`).
  - `diag_13_besu_qbft_smart_contract.drawio` (port `:30303`–`:30308`, `blockperiodseconds: 10`, fungsi kontrak aktual, `WORKER` role di `AccessControlManager`, koneksi `GoldToken` ke `:8545`).
  - `diag_14_arsitektur_qrypscan.drawio` (event aktual & tabel `public.ezsign_audit_events` + `ezsign.audit_log_cache`, rute `/audits`, `/audit/[id]`, `/audit/user/[userHash]`, `/monitor`).
  - `diag_15_topologi_pengujian.drawio` (topologi runner uji → target uji antar-zona).

### Fase 4 — Validasi XML, Export PDF/PNG, & Pembaharuan Link
- [x] **4.1** Generasi seluruh 15 berkas `.drawio` melalui `@drawio/mcp` (`create_drawio_file`), validasi contoh URL lewat `open_drawio_xml`, serta pembangkitan deterministik + uji *round-trip* (`deflateRaw`/`inflateRaw`) untuk `DRAWIO_LINKS_15_DIAGRAM.md`, `DRAWIO_LINKS_15_DIAGRAM.txt`, dan `DRAWIO_BUKA_SEMUA_15_DIAGRAM.html`.
- [x] **4.2** Audit 10-poin mutu pada seluruh 15 diagram dan inspeksi visual setiap PNG hasil render Chrome headless + `viewer-static.min.js`.
- [x] **4.3** Export seluruh 15 `.drawio` menjadi PDF vektor (Crop) ke `/home/ganen/buku-pa-pens-latex/assets/pa1_modular/` (menggantikan aset generator lama) serta PNG 300 DPI ke `diagrams_a4/` dan `diagrams_16x9/`.

### Fase 5 — Pembaruan `bab4.tex` & `bab5.tex`, Uji Kompilasi LaTeX, & Penutupan Dokumentasi
- [x] **5.1** Perbarui [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex) dan [bab5.tex](/home/ganen/buku-pa-pens-latex/chapters/bab5.tex) (kepemilikan Proposal Bab 1–3, fokus klien *Digital Identity Storage & QR Payment*, 15 diagram `width=0.85\textwidth`, alur Hotel PMS & Rental `ScrDriving`, subbab 4.4.5 HashiCorp Vault KMS & `vault-ethereum`).
- [x] **5.2** Jalankan `make progres` (`56 hlm`), `make progres-v2` (`68 hlm`), `make buku` (`97 hlm`) dengan `0` error/peringatan referensi + inspeksi visual halaman PDF + pastikan `sha256sum -c CHECKSUMS_READONLY_BAB1_BAB3.sha256` tetap **`24/24 OK`** (`bab1.tex`–`bab3.tex` 0 byte perubahan).
- [x] **5.3** Tulis `docs/rekap_dokumentasi_teknis/REKAP_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md`, pindahkan rencana ini beserta item #4 dari `todo/`, serta perbarui `todo/README.md` dan `docs/README.md`.
