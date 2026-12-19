# 05. Aturan Main & Blueprint Teknis Pembuatan 15 Diagram Buku PA (`draw.io` via MCP `@drawio/mcp`)

**Proyek:** `Qrypta` × `ezSign Core` × `Hyperledger Besu` × `QrypScan` *(Seluruhnya Karya Penulis sesuai Proposal Bab 1–3)*  
**Penulis:** Ganendra Wishnu Wardhana (**Rendra**) — NRP `2423600032`  
**Tanggal Penetapan:** `2026-12-18` *(Revisi 2: Anti-Overlap, Mockup Check-in/Sewa, Vault KMS `vault-ethereum`, & Penyelarasan Proposal)*  
**Status Dokumen:** **Aturan Baku & Blueprint Teknis Aktif (15 Diagram)**  
**Rujukan Wajib:**
- Proposal Bab 1–3 ACC (*Read-Only*): [`bab1.tex`](/home/ganen/buku-pa-pens-latex/chapters/bab1.tex), [`bab2.tex`](/home/ganen/buku-pa-pens-latex/chapters/bab2.tex), [`bab3.tex`](/home/ganen/buku-pa-pens-latex/chapters/bab3.tex)
- Konfigurasi Format Buku & Progres PA: [`formatting.tex`](/home/ganen/buku-pa-pens-latex/config/formatting.tex), [`format_buku.tex`](/home/ganen/buku-pa-pens-latex/formats/format_buku.tex), [`format_progres.tex`](/home/ganen/buku-pa-pens-latex/formats/format_progres.tex)
- Kunci Checksum Berkas *Read-Only*: [`CHECKSUMS_READONLY_BAB1_BAB3.sha256`](./CHECKSUMS_READONLY_BAB1_BAB3.sha256)
- Mockup Ekosistem: [`bali-tourist-id Mock Up Final Version.html`](../../bali-tourist-id%20Mock%20Up%20Final%20Version.html)
- Referensi Teknis Kode Aktual: [`01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md`](./01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md), [`02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md`](./02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md), [`03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md`](./03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md)

---

## 1. Latar Belakang Revisi & Prinsip Anti-Overlap

1. **Keselarasan Proposal Bab 1–3:** Sesuai Tujuan 1–3 di `bab1.tex` dan perancangan di `bab3.tex`, **Penulis sendiri merancang dan membangun seluruh ekosistem Web 2.5 (`Qrypta`, `ezSign Core`, `Hyperledger Besu QBFT`, dan `QrypScan`)**. Pada aplikasi klien `Qrypta`, lingkup fitur difokuskan **hanya pada Penyimpanan & Manajemen *Digital Identity* dan Pembayaran QR**, sementara **Portal/Server Resmi Pemerintah & Imigrasi**, **Aplikasi/PMS/Rental Merchant**, dan **Switching PJP/Perbankan** adalah sistem eksternal.
2. **Eliminasi Tumpang Tindih (*Single Responsibility per Diagram*):**
   - `diag_01` fokus **hanya** pada peta interaksi 4 subsistem karya penulis vs 3 aktor eksternal (tidak menggambar ulang jeroan antrean/DB/TX-Worker).
   - `diag_09` fokus pada **alur pesan asinkron TX-Worker** dari ingress `/api/v1/verify-identity` hingga terindeks di `QrypScan`.
   - `diag_10` **(BARU)** fokus khusus pada **mekanisme internal HashiCorp Vault KMS & plugin `vault-ethereum`** (*Shamir unseal*, `eth-wallet-1..10`, alasan bypass bug `gasLimit=21000` `/sign-tx`, resolusi kunci 5-lapis termasuk `sys/raw/logical` + `HDNodeWallet`, `signTransactionLocal` `EIP-155`, & pemisahan `Guarantor EIP-712`).
   - `diag_12` fokus murni pada **isolasi jaringan & keamanan origin (`Zero-Exposure Origin` Cloudflare + UFW + `127.0.0.1`)**, tidak mengulang alur langkah TX-Worker.
3. **Kesesuaian Fakta Kode Sumber:** Tidak ada endpoint/event/fungsi/port fiktif di dalam diagram (pakai `/api/v1/verify-identity`, `/verification/requests/:sessionId/respond`, `recordVerification`, `revokeAuditRecord`, `WORKER` role, port P2P `:30303`–`:30308`, event `LogSaved` / `AuditRecordCreated` / `AuditRecordRevoked`, tabel `public.ezsign_audit_events`).

---

## 2. Aturan Baku Gaya Visual, Warna, Judul, & Tipografi (`draw.io`)

### 2.1 Palet Warna Monokrom Akademik (Sesuai Bab 3 ACC)
1. **Kanvas Halaman:** `#FFFFFF` (`adaptiveColors="auto"` pada `<mxGraphModel>`).
2. **Garis & Teks Utama:** `#111827`.
3. **Isi Komponen Standar:** `#FFFFFF` dengan garis `#111827`, `strokeWidth=1.2`.
4. **Isi Pembeda Struktural (Header Bar / Swimlane / Terminator):** `#F3F4F6` atau `#F9FAFB`, garis `#111827`.
5. **Komponen Penekanan Inti / Lingkup Fokus Penulis (`Qrypta`, `Vault KMS`, `Besu/Proxy`):** `#FFFFFF` dengan **`strokeWidth=2;strokeColor=#111827`**.
6. **Batas Zona Eksternal / Purwarupa L1 / Simulasi / Pending PA 2:** **`dashed=1;dashPattern=6 4;strokeColor=#4B5563;fillColor=#F9FAFB;`** disertai label eksplisit (`[Purwarupa L1]`, `[Simulasi]`, `[Pending PA2]`, atau `[Eksternal]`).
7. **Larangan Visual Mutlak:** Tanpa warna pelangi, tanpa `gradientColor`, tanpa `shadow=1`, tanpa *pill badge* HTML, tanpa sudut terlalu bulat (`rounded=0` untuk komponen teknis, `rounded=1;arcSize=50` khusus terminator).

### 2.2 Standar Judul Internal & Tipografi
- Setiap diagram memiliki **1 header judul tipis di puncak bingkai** (`fillColor=#F3F4F6;strokeColor=#111827;fontFamily=Helvetica;fontSize=11.5;fontStyle=1;`) tanpa nomor ganda (`Gambar 4.x` dikelola LaTeX).
- Font utama `Helvetica`: judul `11.5–12 pt`, judul blok `10–10.5 pt`, sub-label `8.5–9 pt`, label konektor `8.5 pt` dengan `labelBackgroundColor=#FFFFFF;`.
- Maksimal **3–4 baris ringkas** per kotak; hindari kalimat panjang.

### 2.3 Dimensi Kanvas & Notasi XML `@drawio/mcp`
- **Dimensi Target:** Lebar **`780–880 px`** (batas keras `≤ 920 px`), Tinggi **`380–540 px`** (batas keras `≤ 600 px`) agar proporsional pada `width=0.85\textwidth` di `bab4.tex`.
- **Notasi Resmi:** Use Case memakai `shape=umlActor` + `ellipse`; Sequence memakai lifeline/kolom vertikal + panah sinkron solid / balasan `dashed=1`; Activity/Flowchart memakai `rhombus` + terminator; DB/Antrean/Storage memakai `shape=cylinder3`.
- **Aturan Keterhubungan (`Zero Orphan` untuk Node Fungsional):** Setiap node komponen yang bermakna harus terhubung konektor (kecuali frame/zona pembungkus dan kotak rumus/legenda). Gunakan `routing: "libavoid"` untuk layout arsitektur/UML/sequence terukur atau `postLayout: "elk"` untuk flowchart bercabang.

---

## 3. Persamaan Matematis Resmi yang Disematkan (`(4.1)`–`(4.6)`)

| No | Topik & Sumber Kode Aktual | Bentuk Ringkas di Diagram | Disematkan di |
| :-: | :--- | :--- | :---: |
| **4.1** | Check Digit MRZ TD3 (`MrzParser`) | `D = (Σ vᵢ·wᵢ) mod 10, w ∈ {7,3,1}` | `diag_03` |
| **4.2** | Derivasi BAC & PACE-GM (`BacCrypto`, `PaceCrypto`) | `K_seed = SHA-1(MRZ)[0..15]`, `G̃ = s·G + H` | `diag_03` |
| **4.3** | Pseudonimisasi Zero-PII (`middleware/src/utils/crypto.js`) | `userHash = HMAC-SHA256(K_salt, UUID)` | `diag_01`, `diag_08`, `diag_09` |
| **4.4** | Dual EIP-712 & `ecrecover` (`SignatureValidator.sol`) | `d = Keccak256(0x1901 ∥ D ∥ S)`, `ecrecover(d,v,r,s)` | `diag_04`, `diag_05`, `diag_08`, `diag_09` |
| **4.5** | Checksum EMVCo QRIS (`qris_parser.dart`) | `CRC16-CCITT (poly 0x1021, init 0xFFFF)` | `diag_07` |
| **4.6** | Kuorum Besu QBFT 6-Node (lanjutan Eq. `3.1`) | `N=6 → F=⌊(N-1)/3⌋=1, Q_min=⌈(2N+1)/3⌉=4/6` | `diag_13` |

---

## 4. Blueprint Rinci 15 Diagram (`diag_01` s.d. `diag_15`)

### Kelompok A — Ekosistem Proposal, Batas Lingkup Klien, & Use Case (2 Diagram)

#### 1. `diag_01` — Peta Ekosistem Web 2.5 (`Qrypta` × `ezSign` × `Besu` × `QrypScan`) & Batas Lingkup
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_01_batas_lingkup.drawio`
- **Judul Internal:** `Peta Ekosistem Web 2.5 Karya Penulis dan Batas Interaksi Aktor Eksternal`
- **Tugas Tunggal:** Memetakan kepemilikan karya penulis sesuai Proposal Bab 1–3 + penandaan tegas modul klien penulis (**hanya Penyimpanan *Digital Identity* & Pembayaran QR**) vs 3 entitas eksternal dari mockup. *Tidak menduplikasi isi internal RabbitMQ/Redis/TX-Worker/DB.*
- **Struktur:**
  - **Bingkai Besar Solid (`Karya Penulis — Proposal Bab 1–3`):**
    1. `Klien Qrypta (Android)` (`strokeWidth=2`): sub-blok solid `1. Penyimpanan Digital Identity [Selesai L0/L1/APK]` & sub-blok putus-putus `2. Pembayaran QR (Levy & QRIS) [Purwarupa L1]`.
    2. `Backend ezSign Core`: Fastify v5 + `piiGuard` + Policy + RabbitMQ + TX-Worker + Vault KMS (`vault-ethereum`).
    3. `Hyperledger Besu QBFT (6-Node)` (`strokeWidth=2`): `EzSignLoggingProxy (EIP-1967)` + `GoldToken`.
    4. `QrypScan Portal`: Indexer WS + TimescaleDB + GraphQL + Next.js (`/audits`, `/monitor`).
  - **Zona Eksternal (`dashed=1`, `Di Luar Lingkup Implementasi Penulis`):**
    - `Merchant (POS / Hotel PMS / Rental)`
    - `Pemerintah & Imigrasi (e-VOA / CSCA PKD / Bapenda)`
    - `Switching PJP / Perbankan QRIS [Integrasi PA2-1]`
  - **Konektor:** Qrypta ↔ ezSign (`HTTPS/WSS Zero-PII`), Qrypta ↔ Merchant (`DynQR 45s & Consent`), Qrypta --→ Besu (`GoldToken EIP-155 [L1]`) & --→ Switching PJP (`PA2-1`), ezSign → Besu (`Relayer EIP-155 Gas=0`), ezSign ↔ Gov/Imigrasi (`e-VOA / Policy / Audit`), Besu → QrypScan (`WSS :8546`).

#### 2. `diag_02` — Use Case Diagram Ekosistem Terintegrasi (*Tourist*, *Merchant*, *Gov/Imigrasi*, *ezSign*)
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_02_use_case_qrypta.drawio`
- **Judul Internal:** `Use Case Diagram Ekosistem Bali Tourist ID (Fokus Klien Qrypta & Integrasi)`
- **Tipe:** UML Use Case (`umlActor` + `ellipse` + system boundaries).
- **Struktur:**
  - **Aktor Kiri:** `Wisatawan`
  - **Aktor Kanan:** `Merchant (Hotel/Rental/Café/eSIM/Tour)`, `Pemerintah & Imigrasi (Bapenda/Imigrasi)`, `Switching PJP [PA2-1]`
  - **System Boundary Karya Penulis (`Web 2.5 End-to-End`):**
    - **Sub-Zona Klien `Qrypta` (`strokeWidth=2` — Fokus: *Penyimpanan Digital Identity & Pembayaran QR*):**
      - `UC-1: Onboarding ICAO 9303 & Simpan BTID/Key` (oval) → `«include»` `Verifikasi NFC & Passive Auth`
      - `UC-2: Dynamic QR 45s & Selective Consent` (oval) → `«include»` `Otorisasi EIP-712 / EIP-191`
      - `UC-3: Revoke, Outbox Offline, & Lapor Akses` (oval)
      - `UC-4: Unggah Kredensial Mengemudi (SIM/IDP)` (oval)
      - `UC-5: Pembayaran QR (Levy & QRIS) [Purwarupa L1]` (oval `dashed=1`)
    - **Sub-Zona Backend & Ledger Karya Penulis (`ezSign Core × Besu × QrypScan`):**
      - `UC-6: Filter Policy, Dual EIP-712, & Vault Relayer` (oval)
      - `UC-7: Inspeksi Audit Publik QrypScan` (oval)
  - **Sub-Zona Aktor Eksternal (`dashed=1` — Di Luar Lingkup Pembangunan Penulis):**
    - `UC-E1: Hotel Check-in & Ekspor PMS` (Merchant)
    - `UC-E2: Sewa Kendaraan & Cek Kelayakan SIM` (Merchant)
    - `UC-E3: Assisted Verification, Policy, & Kill Switch` (Pemerintah/Imigrasi)

---

### Kelompok B — Protokol Identitas, Alur Check-in & Sewa, Pembayaran QR, & Kriptografi (6 Diagram)

#### 3. `diag_03` — `UC-1A`: Protokol e-Paspor ICAO Doc 9303 & *Assisted Verification*
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_03_uc1a_icao9303.drawio`
- **Judul Internal:** `UC-1A: Protokol e-Paspor ICAO Doc 9303 (Non-QR) dan Jalur Assisted Verification`
- **Alur:** `Mulai` → `1. OCR MRZ TD3 (mod-10 7-3-1)` → `2. Tap NFC IsoDep` → Decision `BAC Diterima?` (`Ya` → `3A. BAC 3DES`, `SW=6982` → `3B. PACE-GM`) → `4. Baca LDS (DG1, DG2, SOD)` + `Brankas AES-256-GCM` → `5. Passive Auth (CSCA→DSC)` → Decision `Valid?` (`Ya` → `6. Liveness [Simulasi]` → `Selesai`; `Gagal / Error` `dashed=1` → `Catat Exception & Assisted Verification (Bandara)`).

#### 4. `diag_04` — `UC-1B`: Penyimpanan *Digital Identity* Lokal, Wallet Non-Custodial, & `BTID_ISSUED`
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_04_uc1b_wallet_btid.drawio`
- **Judul Internal:** `UC-1B: Penyimpanan Digital Identity Lokal, Wallet, BTID, dan Log BTID_ISSUED`
- **Tipe:** UML Sequence (4 Lifeline: `Qrypta App`, `Brankas Lokal (Keystore/AES/Hive)`, `ezSign Gateway (Fastify+Redis)`, `TX-Worker + Vault & Besu`).
- **Alur:** `1. Derivasi BIP-39/44 & simpan kunci + foto AES-256-GCM + BTID ke Hive/Keystore` → `2. GET /immigration/evoa (passportHash)` → `3. POST /credentials/btid (+Idempotency)` → `4. POST /web3/challenge` → `5. Cek digest EIP-712 lokal & sign` → `6. POST /verify-identity (BTID_ISSUED)` → `7. Relayer TX-Worker + Vault KMS → recordVerification()`.

#### 5. `diag_05` — `UC-2`: *Selective Disclosure* untuk *Hotel Check-in (`PMS`)* & *Sewa Kendaraan (`Driving Credential`)*
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_05_uc2_consent_merchant.drawio`
- **Judul Internal:** `UC-2: Alur Selective Disclosure (Hotel Check-in PMS dan Sewa Kendaraan)`
- **Tipe:** UML Sequence terstruktur (4 Lifeline: `Qrypta (Turis)`, `Merchant App (Hotel / Rental)`, `ezSign (Gateway+Policy+WS)`, `TX-Worker & Besu`) dengan 2 blok `alt` bisnis nyata dari mockup:
  1. `1. Tampil Dynamic QR 45s (EIP-191)`
  2. `2. MerchantScan & pilih template (hotel_checkin / vehicle_rental)` → `3. POST /verification/requests`
  3. `4. ezSign cek EIP-191, kunci Redis NX, & filter DEFAULT_POLICY`
  4. `5. Push WS /ws/handshake (consent_request)` → `6. Review di Qrypta (Ask / Reject / Approve EIP-712 + local_auth)`
  5. `7. POST /verification/requests/:sessionId/respond + POST /verify-identity (BTID_CONSENT)`
  6. **Blok `alt` [Hotel Check-in (`hotel_checkin`)]:** `8a. Terima atribut terverifikasi → Room 508 → Ekspor JSON ke PMS Hotel ("biometrics": null)`
  7. **Blok `alt` [Sewa Kendaraan (`vehicle_rental`)]:** `8b. Cek panel Rental eligibility → jika SIM belum verified: minta via ScrDriving (not_provided→submitted→pending→verified) → Approve Rental (RNT-...)`
  8. `9. TX-Worker + Vault KMS → recordVerification()` (log consent on-chain).

#### 6. `diag_06` — `UC-3`: Privasi Pasca-Berbagi, `Revoke` (`Online` vs `Outbox`), & Pelaporan
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_06_uc3_revoke_outbox.drawio`
- **Judul Internal:** `UC-3: Kontrol Privasi, Pencabutan Akses (Revoke), Outbox Offline, dan Pelaporan`
- **Alur:** Dari `ScrPrivacy`:
  - Aksi A (`Stop future access`): cek `Online & Server OK?` → **Online:** `Sign EIP-712 (BTID_REVOKE)` → `POST /verify-identity` → `202: REVOKED` / `4xx: ServerRejected`; **Offline / 5xx:** `Sign EIP-191 JSON Kanonikal` → `Hive Outbox (pending_sync)` → `OutboxWorker` → `POST /web3/verify-eip191` → `EIP191_VERIFIED`.
  - Aksi B (`Report unexpected access` `dashed=1`): kirim laporan → buka kasus di antrean `GovExceptions` & audit.

#### 7. `diag_07` — `UC-PAY`: Pembayaran QR (`Tourist Levy` & `QRIS IDRT`) `[Purwarupa L1]`
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_07_uc5_uc6_pembayaran.drawio`
- **Judul Internal:** `UC-PAY: Alur Pembayaran QR Klien Qrypta (Levy dan QRIS IDRT — Purwarupa L1)`
- **Tipe:** UML Sequence (4 Lifeline: `Qrypta UI & Isolate`, `ezSign Gateway`, `Besu RPC (GoldToken) / PJP [PA2-1]`, `Merchant POS & TxRecovery`).
- **Alur:** `1. Pilih Levy atau Scan QRIS → QrisParser Isolate (CRC16)` → `2. GET /merchants/resolve?nmid=` → `3. Double-tap guard + local_auth + WalletNonceManager` → `4. Sign EIP-155 GoldToken.transfer [Purwarupa L1]` (plus jalur eksternal PJP settlement `PA2-1` `dashed=1`) → `5. TxRecoveryService poll receipt 0x1` → `6. Kirim log audit EIP-712 ke ezSign & tampilkan Payment Confirmation ke Merchant (0 PII paspor)`.

#### 8. `diag_08` — Aliran Kriptografi 5 Titik Tanda Tangan (*Who Signs What & How*)
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_08_peta_signature.drawio`
- **Judul Internal:** `Peta Aliran Kriptografi dan Verifikasi Lima Titik Tanda Tangan`
- **Isi:** 5 alur paralel ringkas (`Payload → Signer & Rumus → Verifikator`) yang selaras penuh dengan `diag_03`–`diag_07` & `diag_09`–`diag_10`.

---

### Kelompok C — Pipeline `ezSign`, Vault KMS & `vault-ethereum`, Subsistem, & Pengujian (7 Diagram)

#### 9. `diag_09` — Pipeline Eksekusi Asinkron `ezSign Core` (Gateway → TX-Worker → Besu → Indexer)
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_09_pipeline_ke_blockchain.drawio`
- **Judul Internal:** `Alur Pencatatan Asinkron ezSign Core (Gateway hingga Besu dan QrypScan)`
- **Koreksi Wajib Kode Aktual:**
  1. `1. Fastify Gateway`: `POST /api/v1/verify-identity` (bukan `/audit/log`), `piiGuard`, `userHash = HMAC(K_salt, UUID)`, `Idempotency-Key`.
  2. `2. RabbitMQ Broker` (`shape=cylinder3`): `web2_pending_signature_queue` & `web3_ready_queue` (`prefetch=1`), DLX `ezsign.dlx`.
  3. **`3. TX-Worker (Orkestrator)`**: mengonsumsi pesan, memilih 1/10 `WALLET_POOL` (*round-robin*), mengambil nonce atomik dari `Redis 7 (HINCRBY)`, memanggil `AbiEncoder` (`guarantorSig` + calldata `recordVerification 0x3726ace7`), mendelegasikan signing `EIP-155` ke `Vault KMS` (lihat rincian di `diag_10`), lalu **TX-Worker sendiri** mengirim `eth_sendRawTransaction` ke Besu dan meng-update `PostgreSQL ezsign.audit_log_cache (SUBMITTED)`!
  4. **Pemulihan Nonce Tegas Terpisah (`dashed=1`):**
     - Jalur A (*Error Absolut di `catch`*): **Atomic Rollback** `Redis HINCRBY -1` + NACK ke DLQ.
     - Jalur B (**`GapResolver` cron 60s**): cek `latest` vs `pending` Besu vs `redisNonce` → resync atau suntik *empty tx* `0 ETH` via Vault + Besu.
  5. `5. Besu QBFT + Proxy EIP-1967` (`strokeWidth=2`): `EzSignLoggingLogicV1` (`ecrecover` ganda, `NonceRegistry`) → emit `LogSaved(auditId, userHash, dataHash, guarantor, nonce, ts, ver)`.
  6. `6. QrypScan Indexer → TimescaleDB` (`shape=cylinder3`): WS `listener.js` → `public.ezsign_audit_events` & `ezsign.audit_log_cache` (`CONFIRMED`).

#### 10. `diag_10` *(BARU)* — Mekanisme Internal `HashiCorp Vault KMS` & Plugin `vault-ethereum`
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_10_vault_kms_plugin_ethereum.drawio`
- **Judul Internal:** `Mekanisme Kerja HashiCorp Vault KMS dan Plugin vault-ethereum (signMode: local vs plugin)`
- **Tujuan:** Menjelaskan utuh bagaimana Vault KMS dan plugin `vault-ethereum v0.3.0` bekerja sesuai `vault-config.hcl`, `setup-vault.sh`, `ezsign-ctl.sh`, dan `tx-worker/src/services/vault.js`:
  - **Zona 1 — Siklus Hidup & Penyimpanan Vault (`127.0.0.1:8200`):**
    - `vault-config.hcl`: `storage "file"` (`vault-data/`), `raw_storage_endpoint = true`, `plugin_directory`.
    - `ezsign-ctl.sh`: `vault operator init` + **Shamir Unseal** (`.vault-credentials.json`).
    - **Plugin `vault-ethereum v0.3.0`** (mount `ethereum/`): `setup-vault.sh` membangkitkan `eth-wallet-1..10` → menyimpan `BIP-39 mnemonic + index` terenkripsi di `vault-data/logical/{mountUuid}/accounts/`.
  - **Zona 2 — Mengapa Bypass Plugin `/sign-tx` & Resolusi Kunci 5-Lapis (`vault.js`):**
    - **Limitasi Plugin (`signMode='plugin'`):** `POST /v1/ethereum/accounts/{name}/sign-tx` menimpa `gasLimit=21000` (*Intrinsic gas exceeded* untuk `recordVerification`), `gasPrice=10`, & tanpa `chainId` (`EIP-155`). Hanya dipakai sebagai **fallback**.
    - **Mode Aktif (`signMode='local'` — Default):**
      1. `WalletManager` petakan `WALLET_POOL[i]` → `eth-wallet-(i+1)`.
      2. `_getPrivateKey()` resolusi berjenjang: `(1) keyCache` → `(2) Env WALLET_KEY_*` → `(3) GET /ethereum/accounts/{n}/export` → `(4) GET /ethereum/accounts/{n}` → `(5) GET /sys/mounts (UUID) + GET /sys/raw/logical/{uuid}/accounts/{n}` lalu derivasi `HDNodeWallet (m/44'/60'/0'/0/idx)`.
      3. `signTransactionLocal()`: `ethers.Wallet.signTransaction({ type: 0, chainId: 1337, gasLimit: 500000, gasPrice: 0, nonce, to, data })` → `SIGNED_RAW_TX (EIP-155)` dikembalikan ke `TX-Worker` untuk dikirim ke Besu.
  - **Pemisahan Kunci Kriptografis:** Kotak penegas bahwa **`GUARANTOR_PRIVATE_KEY`** (`EIP-712` di `AbiEncoder`) terpisah dari **10 Relayer Keys (`WORKER_ROLE`)** di Vault KMS.

#### 11. `diag_11` — Arsitektur Internal 4 Lapis `Qrypta` (Karya Penulis)
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_11_arsitektur_qrypta.drawio`
- **Judul Internal:** `Arsitektur Internal Empat Lapis Aplikasi Qrypta (Identitas Digital dan Pembayaran QR)`
- **Perbaikan:** Menambahkan konektor eksplisit antar-modul pada 4 lapisan (UI → Riverpod & `AppFailure` → Engines ICAO/Web3/QRIS/WS → `Android Keystore`/`AES-256-GCM`/`Hive CE`), bukan sekadar panah antar-pita; tandai modul `PaymentController` & `QrisParser` dengan `dashed=1` `[Purwarupa L1]`.

#### 12. `diag_12` — Topologi Jaringan & Isolasi Keamanan `ezSign Core` (*Zero-Exposure Origin*)
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_12_arsitektur_ezsign_core.drawio`
- **Judul Internal:** `Topologi Jaringan dan Isolasi Keamanan ezSign Core (Zero-Exposure Origin)`
- **Tugas Tunggal:** Fokus pada batas jaringan & keamanan (`Public Internet` [`Qrypta`, `Merchant`, `Gov`] → `DMZ Edge Cloudflare Tunnel *.nenorae.my.id` → `Zona Loopback 127.0.0.1 + UFW` mengisolasi port `3000`, `6379`, `5432`, `5672`, `8200`, `8545` via `api/besu/indexer/explorer.nenorae.my.id`).

#### 13. `diag_13` — Konsensus `Hyperledger Besu QBFT` 6-Node & Smart Contract `EIP-1967`
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_13_besu_qbft_smart_contract.drawio`
- **Judul Internal:** `Konsensus Hyperledger Besu QBFT 6-Node dan Smart Contract EIP-1967`
- **Perbaikan Fakta Kode:** Port P2P `besu-node0` s.d. `besu-node5` ditulis akurat **`:30303`–`:30308`**; fungsi di `EzSignLoggingLogicV1` ditulis akurat (`recordVerification`, `recordVerificationBatch`, `revokeAuditRecord`); `AccessControlManager` menampilkan peran `ADMIN`, **`WORKER`**, `GUARANTOR`, & `Timelock 48j`; dan `GoldToken` (`[Purwarupa L1]`) terhubung dengan garis `dashed=1` ke `besu-node5` (`:8545`).

#### 14. `diag_14` — Subsistem Pengindeksan & Portal Audit `QrypScan`
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_14_arsitektur_qrypscan.drawio`
- **Judul Internal:** `Arsitektur Pengindeksan Event dan Portal Audit QrypScan`
- **Perbaikan Fakta Kode:** Event dari Besu WS `:8546` ditulis akurat (`LogSaved`, `AuditRecordCreated`, `AuditRecordRevoked`, `BatchLogSaved`, `Transfer`), skema TimescaleDB ditulis akurat (`public.ezsign_audit_events` + blok/tx hypertable dan `ezsign.audit_log_cache`), serta akses pengguna/auditor (`Turis`, `Merchant`, `Pemerintah`) via Cloudflare Tunnel (`explorer.nenorae.my.id` & `indexer.nenorae.my.id`, rute `/audits`, `/audit/[id]`, `/monitor`).

#### 15. `diag_15` — Topologi Pengujian Berlapis (`L0–L4`, Chaos, & Black-Box Cloudflare)
- **Berkas:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_15_topologi_pengujian.drawio`
- **Judul Internal:** `Topologi Pengujian Berlapis Sistem (Unit, Integrasi, Chaos, dan Black-Box Eksternal)`
- **Perbaikan Anti-Overlap:** Menggambarkan runner uji di tiap zona terhubung ke target sistemnya (Flutter/Node/Hardhat → lokal, `01–05` internal → `127.0.0.1` stack, Runner Eksternal → Cloudflare `*.nenorae.my.id`, Oracle → Besu Live, & Rencana `L4` → HP NFC + e-Paspor RI `[Pending PA2-2]`).

---

## 5. Alur Export & Checklist Audit 10-Poin

1. Setiap `.drawio` ditulis/diperbarui melalui MCP `@drawio/mcp` (`create_drawio_file` / `set_page`) lalu divalidasi melalui `open_drawio_xml` (`DRAWIO_BROWSER=off`) untuk menghasilkan daftar tautan `https://app.diagrams.net/...`.
2. Seluruh 15 `.drawio` dirender otomatis melalui Google Chrome *headless* + `viewer-static.min.js` menjadi **PDF vektor (ter-crop presisi)** di `/home/ganen/buku-pa-pens-latex/assets/pa1_modular/` dan **PNG `300 DPI`** di `docs/revisi_pa1_rendra/diagrams_16x9/`, lalu **diinspeksi visual satu per satu**.
3. Setiap diagram wajib lulus 10 poin: monokrom teknik, judul internal 1 baris, dimensi `≤ 920×600 px`, notasi UML/Sequence/Activity/Topology resmi, nol *orphan* bermakna, bebas tabrakan teks/garis, teks padat teknis, rumus akurat, batas kepemilikan sesuai Proposal Bab 1–3 & fokus klien (*Digital Identity Storage + QR Payment*), serta `sha256sum -c CHECKSUMS_READONLY_BAB1_BAB3.sha256` tetap **`24/24 OK`**.
