# RENCANA KERJA REVISI DOKUMENTASI, DIAGRAM MODULAR, & PENYAJIAN DATA PROGRES PA 1 (`Qrypta` × `ezSign Core`)

> [!NOTE]
> **Status Arsip (Selesai 100% — `2026-12-18`):** Seluruh Fase 0–6 pada rencana kerja ini telah diselesaikan dan diverifikasi secara nyata tanpa *fake pass* (`24/24` checksum `bab1`–`bab3` utuh, `13` diagram modular varian `A4` & `16:9`, pembaruan `bab4.tex`/`bab5.tex` terkompilasi bersih `0` error/warning, serta dokumen referensi teknis & panduan presentasi). Lihat rekap lengkap di [REKAP_KERJA_REVISI_PROGRES_PA1.md](./REKAP_KERJA_REVISI_PROGRES_PA1.md) dan paket hasil di [docs/revisi_pa1_rendra/](../revisi_pa1_rendra/README.md).

**Mahasiswa:** Ganendra Wishnu Wardhana (**Rendra**) — NRP `2423600032`  
**Judul PA:** *Qrypta: Inovasi Dompet Digital QR-Blockchain untuk Inklusi Keuangan Terdesentralisasi yang Aman Menuju Indonesia Berdaya Saing Global*  
**Tanggal Pembaruan Rencana:** `2026-12-18` *(Direvisi: diagram dibuat modular per use case, fokus pada lingkup Rendra yaitu **Verifikasi Data Identitas & Pembayaran**, serta mencatat jujur bahwa modul pembayaran belum didiskusikan/difinalisasi dengan tim `ezSign`)*  
**Status Saat Ini:** ✅ **Selesai 100% & Diarsipkan di `docs/rekap_dokumentasi_teknis/`**  
**Target Output:**
1. Paket **13 Diagram Modular Ringkas** (masing-masing berfokus pada 1 topik/use case agar tidak besar & rumit; tersedia varian **A4 LaTeX** & **Slide `16:9` `300 DPI`**)
2. Pembaruan **[bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex)** & **[bab5.tex](/home/ganen/buku-pa-pens-latex/chapters/bab5.tex)** di `/home/ganen/buku-pa-pens-latex` (`bab1.tex`–`bab3.tex` tetap **`READ-ONLY`**)
3. Struktur **Slide Presentasi Revisi Progres PA 1** + Panduan Penjelasan Teknis (Protokol Paspor **ICAO Doc 9303**, Peta Tanda Tangan, & Kamus Library)

> [!IMPORTANT]
> **Prinsip Desain Revisi Ini:**
> 1. **Diagram Modular (Bukan Diagram Raksasa):** Satu diagram hanya menjelaskan satu *use case* atau satu subsistem secara jernih (~5–9 komponen atau 6–9 langkah), sehingga mudah dibaca di halaman A4 maupun slide presentasi.
> 2. **Pusat Gravitasi pada Lingkup Rendra (`Qrypta`):** Fokus utama pembahasan dan use case berada pada **Verifikasi Data Identitas** dan **Pembayaran** di sisi aplikasi Qrypta. Infrastruktur `ezSign`, `Besu`, dan `QrypScan` dijelaskan dalam modul diagram terpisah agar alur hingga masuk ke blockchain tetap jelas tanpa mengaburkan batas lingkup.
> 3. **Kejujuran Teknis Status Pembayaran (*Zero Fake-Pass*):** Di PA 1, alur **Verifikasi Identitas & Audit Trail EIP-712** sudah terintegrasi penuh hingga ke blockchain melalui `ezsign-core`, sedangkan alur **Pembayaran (Tourist Levy & QRIS IDRT)** baru selesai pada level **purwarupa klien Qrypta** (*parser EMVCo QRIS, transfer token ERC-20 `GoldToken` IDRT, nonce manager, & log audit*) dan **belum difinalisasi/didiskusikan mekanisme settlement & integrasi bisnisnya dengan tim `ezSign`** — hal ini dijadikan agenda utama **PA 2**.

---

## 1. Diagnosa Kesenjangan & Pemetaan Revisi Dospem

### 1.1 Akar Masalah Dokumen PA 1 Saat Ini
- [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex) & [bab5.tex](/home/ganen/buku-pa-pens-latex/chapters/bab5.tex) (`27 Nov 2026`) serta [README_PANDUAN_PRESENTASI.md](../../visualisasi_hasil_uji/README_PANDUAN_PRESENTASI.md) (`4 Nov 2026`) hanya menceritakan benchmark awal `ezSign` (`500` tx, `93,1` TPS, `2s` block time) dan belum memaparkan progres `Qrypta` (`Phase 0–10`, `DG2 Fase 1–6`, `Fase 0 K-W3`, `Fase 3 P0–P2`) maupun data terbaru `ezsign-core` (`15–16 Des 2026`).
- Belum ada pemisahan tegas antara **lingkup kerja Rendra (`Qrypta`)** dan **lingkup tim `ezSign`**, belum ada diagram step-by-step per *use case*, nama protokol paspor (**ICAO Doc 9303**) belum ditegaskan (sehingga tercampur dengan istilah QR), dan belum ada peta siapa menandatangani apa.

### 1.2 Matriks Pemetaan Permintaan Dospem -> Artefak Target

| Poin Revisi Dospem (`2026-12-18`) | Solusi Konkret dalam Rencana Ini | Output & Lokasi Target |
| :--- | :--- | :--- |
| **Batas lingkupku vs yang ngerjain `ezSign`** | Pisahkan tegas kotak **Lingkup Rendra (`Qrypta`: Identitas & Pembayaran Klien)** vs **Partner (`ezsign-core`, `Besu`, `QrypScan`)**, disertai titik serah-terima API/kriptografinya. | `diag_01` + Tabel Batas Lingkup di Subbab `4.1` |
| **Peran, use case, & diagram step-by-step modular** | Pecah menjadi **1 diagram Use Case** + **5 diagram modular per Use Case** (masing-masing ringkas 6–9 langkah) + **1 diagram alur masuk blockchain** terpisah. | `diag_02` s.d. `diag_07` & `diag_09` |
| **Mana yang ditandatangani, siapa & teknisnya** | 1 diagram + 1 tabel khusus memetakan 5 titik tanda tangan + verifikasi PKI paspor (`CSCA/DSC`, `EIP-191`, `EIP-155`, `Dual EIP-712`). | `diag_08` + Tabel Kriptografi di Subbab `4.3` |
| **Protokol paspor yang benar (bukan QR)** | Jabarkan standar **ICAO Doc 9303** (*Optical MRZ TD3* -> *NFC ISO/IEC 14443 & 7816-4* -> *BAC 3DES* / *PACE-ECDH-GM-AES* -> *LDS DG1/DG2/SOD* -> *Passive Auth*) dan batasi **QR** khusus untuk *Dynamic QR 45s* & *EMVCo QRIS*. | `diag_03` + Subbab `4.3.1` |
| **Paham semua library secara teknis** | Kamus teknis lengkap fungsi & cara kerja tiap library di `Qrypta` (lingkup inti) + `ezSign`/`QrypScan` (pengetahuan sistem pendukung). | Tabel Kamus Library di Subbab `4.3.3` |
| **Bagaimana blockchain bekerja & arsitektur tiap sistem** | 4 diagram arsitektur subsistem kecil & terpisah (`Qrypta`, `ezSign Backend`, `Besu QBFT 6-Node + Smart Contract EIP-1967`, `QrypScan + TimescaleDB`). | `diag_10` s.d. `diag_13` + Subbab `4.2` |
| **Data progres PA 1 informatif & manfaatnya** | Tabel & ringkasan progres nyata `Qrypta` (`24/24` temuan, `305/305` test, `13/13` reality guard, APK `7/7`, oracle `9/9`) + verifikasi integrasi `ezSign` (`1.000/1.000` tx `0x1`, `69/69` eksternal) lengkap dengan **kolom manfaat** & catatan jujur status pembayaran. | Subbab `4.5` & Slide 12–13 |
| **Rencana pengembangan PA 2 rinci & jelas** | 6 paket kerja PA 2, dimulai dari **koordinasi & finalisasi arsitektur pembayaran bersama tim `ezSign`**, lalu uji fisik NFC `L4`, CSCA RI, upgrade Liveness nyata, Prometheus/Grafana M5, dan Buku PA Final. | Subbab `5.2` & Slide 14 |

---

## 2. Aturan Baku & Batasan Teknis Pengerjaan

1. **`Bab 1` s.d. `Bab 3` `READ-ONLY`:** [bab1.tex](/home/ganen/buku-pa-pens-latex/chapters/bab1.tex), [bab2.tex](/home/ganen/buku-pa-pens-latex/chapters/bab2.tex), [bab3.tex](/home/ganen/buku-pa-pens-latex/chapters/bab3.tex), `main_*.tex`, `config/*`, dan `formats/*` sudah ACC dan dilarang diubah. Revisi hanya menyentuh [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex), [bab5.tex](/home/ganen/buku-pa-pens-latex/chapters/bab5.tex), aset gambar/tabelnya, serta materi slide presentasi.
2. **Aturan Anti-Kerumitan Diagram:**
   - **Maksimal 1 topik per diagram.** Jangan menggabungkan proses NFC paspor, pembayaran QRIS, dan antrean RabbitMQ dalam satu kanvas.
   - **Maksimal 5–9 node/aktor atau 6–9 panah langkah per diagram** agar font tetap besar (`>= 10–11 pt` pada lebar cetak `14.0 cm`) dan terbaca jelas di kelas/ruang sidang.
   - Siapkan 2 varian: **Varian LaTeX A4** (tanpa judul besar di dalam gambar karena sudah ada `\caption{}` otomatis di [formatting.tex](/home/ganen/buku-pa-pens-latex/config/formatting.tex)) dan **Varian Slide `16:9` (`300 DPI`)** dengan header ringkas.
3. **Prinsip *Zero Fake-Pass*:**
   - Jangan melebih-lebihkan fitur yang belum final: status **Pembayaran (`Levy` & `QRIS IDRT`)** ditulis jujur sebagai *purwarupa klien Qrypta yang menunggu penyelarasan arsitektur settlement dengan tim `ezSign`*; **Liveness** ditulis jujur berstatus `SIMULASI/DEMO`; **CSCA RI** & **Uji Fisik NFC `L4`** dicatat sebagai target PA 2.
4. **Kesesuaian Tooling Host:** Menggunakan `/usr/bin/google-chrome`, `/usr/bin/pdftoppm`, `/usr/bin/latexmk`, `/usr/bin/pdflatex`, `/usr/bin/node`, dan `/usr/bin/python3` (`matplotlib 3.11.2`, `pandas 3.1.0`) — tanpa bergantung pada `mmdc` atau `graphviz dot`.

---

## 3. Rencana Kerja Rinci Per Fase

### FASE 0: Penguncian Dokumen ACC, Definisi Batas Lingkup, & Template Diagram Modular
**Tujuan:** Menetapkan pagar ruang lingkup yang jelas untuk Rendra dan menyiapkan kerangka template diagram modular yang seragam.

- [x] **0.1 Kunci Checksum `bab1.tex`–`bab3.tex`:** Catat SHA-256 `chapters/bab1.tex`, `chapters/bab2.tex`, dan `chapters/bab3.tex` di `/home/ganen/buku-pa-pens-latex/` untuk pembuktian nol perubahan.
- [x] **0.2 Finalisasi Matriks Batas Lingkup & Status Kesiapan:**

| Domain / Lapisan | Kepemilikan | Sub-Fitur Nyata | Status di PA 1 |
| :--- | :--- | :--- | :--- |
| **Identitas Digital (`Qrypta` Klien)** | **Lingkup Rendra (Inti)** | OCR MRZ TD3, NFC `BAC`/`PACE-GM`, `DG1`/`DG2` OpenJPEG, Passive Auth `EF.SOD`/`CSCA`, Brankas Foto AES-256-GCM, Non-Custodial Wallet `BIP-39`/`BIP-44`, Penerbitan BTID, Dynamic QR 45s (`EIP-191`), Selective Consent (`EIP-712` + `defaultPolicy` 5 kategori), Revoke & Offline Outbox (`EIP-191`) | ✅ **Selesai di Level L0/L1/APK & Integrasi Server `ezSign`** *(L4 NFC fisik, CSCA RI, & upgrade Liveness ke PA 2)* |
| **Pembayaran Klien (`Qrypta` Klien)** | **Lingkup Rendra (Belum Final Integrasi Bisnis)** | Parser EMVCo QRIS (`Isolate` + `CRC16`), cek merchant konsorsium (`/merchants/resolve`), alur UI/controller Levy Rp 150.000 & QRIS memakai token ERC-20 `GoldToken` (`IDRT`), `WalletNonceManager`, `TxStateMachine` | 🟡 **Purwarupa Klien Berjalan di L1** *(Belum didiskusikan & difinalisasi arsitektur settlement/gateway-nya dengan tim `ezSign` -> Agenda Utama PA 2)* |
| **Backend Logging (`ezsign-core`)** | **Infrastruktur Tim `ezSign` (Dipahami & Diintegrasikan Rendra)** | Fastify Gateway, `piiGuard`, Challenge Redis, RabbitMQ Multi-Queue + DLX, TX-Worker + `Guarantor` + Vault KMS, `GapResolver`, Smart Contract `EzSignLoggingProxy` (EIP-1967) & `GoldToken` | ✅ **Operasional & Teruji (`120` unit test, `1.000` mixed load, `69/69` eksternal)** *(Pembahasan kontrak/API pembayaran lanjutan masuk PA 2)* |
| **Blockchain & Explorer (`besu` + `qrypscan`)** | **Infrastruktur Tim `ezSign` (Dipahami Rendra)** | Kluster Hyperledger Besu `26.8.1` QBFT 6-node (`chainId 1337`), Indexer WS, TimescaleDB PostgreSQL 16, GraphQL API, Portal Audit `/audits` & `/monitor` | ✅ **Operasional** *(Observabilitas Prometheus/Grafana M5 masuk PA 2)* |

- [x] **0.3 Siapkan Generator Diagram Modular (`HTML/SVG -> Chrome Headless` / `Python Matplotlib`):**
  Buat gaya visual baku yang ringan: palet warna konsisten (mis. **Teal/Toska** untuk area **Lingkup Rendra / Qrypta**, **Biru/Slate** untuk **ezSign Core**, **Ungu/Indigo** untuk **Blockchain Besu**, **Oranye/Amber** untuk status **Purwarupa / Pending PA 2**), maksimal 5–9 blok per kanvas, garis panah bernomor jelas.

**Kriteria Lulus Fase 0:** Checksum Bab 1–3 tercatat, matriks batas lingkup + status jujur pembayaran disetujui, dan template renderer menghasilkan 1 diagram contoh yang jernih pada lebar `14.0 cm`.

---

### FASE 1: Penyusunan Paket Referensi Teknis (Protokol Paspor, Peta Tanda Tangan, & Kamus Library)
**Tujuan:** Menyediakan catatan teknis ringkas dan tepat sasaran agar Rendra menguasai penuh setiap istilah yang tertulis di diagram.

- [x] **1.1 Ringkasan Teknis Protokol Paspor (**ICAO Doc 9303** — Bukan QR!) vs Fungsi QR:**
  1. **Optical MRZ (*Machine Readable Zone*, Part 3 TD3):** 2 baris × 44 karakter di halaman paspor, dicek memakai *check digit* modulo 10 bobot `7-3-1`. Dibaca kamera + OCR (`google_mlkit_text_recognition`), **bukan QR code**. Outputnya (`No. Paspor`, `DOB`, `Expiry`) menjadi kunci masuk pembuka chip.
  2. **Lapisan Fisik & Transportasi:** **ISO/IEC 14443 (Type A/B, 13,56 MHz)** dan **ISO/IEC 7816-4** (`IsoDep` APDU, `SELECT AID A0000002471001`).
  3. **Kontrol Akses & Saluran Terenkripsi (*Part 11* & *BSI TR-03110*):**
     - **BAC (*Basic Access Control*):** `SHA-1(MRZ_info)` -> kunci $K_{enc}, K_{mac}$ -> *mutual authentication* -> saluran terenkripsi **2-key 3DES-CBC** + **ISO/IEC 9797-1 Retail MAC Algorithm 3** (`SSC` 8 byte).
     - **PACE (*Password Authenticated Connection Establishment*):** Fallback otomatis bila chip menolak BAC (`6982`). Protokol di Qrypta: **`PACE-ECDH-GM-AES-CBC-CMAC-128/192/256`** (`EF.CardAccess` -> `MSE:Set AT` -> `GENERAL AUTHENTICATE` Step 1–4, *Generic Mapping* kurva NIST/Brainpool -> **AES-CBC + AES-CMAC RFC 4493**, `SSC` 16 byte).
  4. **Struktur Data (*LDS*, *Part 10*) & *Passive Authentication (PA)*:** Membaca `EF.COM` (Tag `5C`), `EF.DG1` (MRZ chip, dicocokkan ulang dengan kamera), `EF.DG2` (foto wajah **ISO/IEC 19794-5** JPEG / JPEG 2000), dan `EF.SOD` (**CMS/PKCS#7 `SignedData`**). PA memvalidasi hash `DG1`/`DG2` ke `EF.SOD`, tanda tangan `EF.SOD` dengan **DSC**, serta rantai **CSCA -> DSC** X.509.
  5. **Posisi QR yang Sebenarnya:** Hanya untuk **Dynamic Rotating QR (45 detik)** saat berbagi identitas ke merchant dan **EMVCo QRIS** saat pembayaran di kasir.

- [x] **1.2 Ringkasan Teknis Peta Tanda Tangan (*Who Signs What & How*):**
  1. **Otoritas Negara (`CSCA -> DSC -> EF.SOD`):** Menandatangani sertifikat & hash isi paspor (RSA / ECDSA) -> **diverifikasi lokal di HP Qrypta**.
  2. **Dynamic QR 45s (`EIP-191`):** Ditandatangani **Wisatawan** (`EthPrivateKey` Qrypta via `personal_sign`) atas `{v, sessionId, nonce, exp, wallet, btid}` -> diverifikasi **Middleware Fastify** + Redis anti-replay.
  3. **Pembayaran Token IDRT (`EIP-155`):** Ditandatangani **Wisatawan** (`EthPrivateKey` Qrypta via `web3dart`) sebagai transaksi EVM langsung ke kontrak `GoldToken` di Besu *(catatan: alur settlement final masih dibahas dengan tim ezSign pada PA 2)*.
  4. **Audit Trail Online (`Dual Signature EIP-712` + `Relayer EIP-155`):**
     - **Penandatangan 1 (`clientSignature`):** **Wisatawan** di Qrypta menandatangani digest **EIP-712** (`EzSignLogging` v`1.0.0`, `chainId: 1337`, `EzSignLoggingProxy 0x2E1f...Dd8`) atas `VerificationPayload(userHash, dataHash, nonce, expiryTimestamp, guarantor)` via `Web3Eip712Signer.signRawDigest` (65 byte, `v ∈ {27, 28}`, low-$s$).
     - **Penandatangan 2 (`guarantorSignature`):** **Guarantor** (`GUARANTOR_PRIVATE_KEY` di `tx-worker/src/core/abiEncoder.js`) menandatangani digest EIP-712 yang sama.
     - **Pengirim Blok (`msg.sender`):** **TX-Worker Pool** (`1` dari `10` `WALLET_POOL`) membungkus pemanggilan `recordVerification(...)` dengan transaksi **EIP-155** via **HashiCorp Vault KMS** (`gasPrice: 0`, `gasLimit: 500000`), sehingga wisatawan tidak perlu gas untuk mencatat audit!
  5. **Audit Offline Outbox (`EIP-191`):** Saat sinyal mati, **Wisatawan** menandatangani JSON kanonikal via `signEip191Message` ke Hive `OutboxRepository` -> dikirim ke `/api/v1/web3/verify-eip191` saat online.

- [x] **1.3 Kamus Teknis Seluruh Library (`Qrypta` & `ezSign Core`/`QrypScan`):**
  - **Lingkup Qrypta:** `wallet (0.0.13)` (BIP-39/32/44 `m/44'/60'/0'/0/0`), `web3dart (2.7.3)` (EIP-155, EIP-191, raw ECDSA, ERC-20 ABI, JSON-RPC), `pointycastle (3.9.1)` (3DES-CBC, AES-CMAC RFC 4493, ECDH, ASN.1 DER `exactDerBytes`, RSA-PSS/ECDSA, AES-256-GCM), `crypto (3.0.8)` (SHA-1/224/256/512, HMAC-SHA256 Zero-PII), `nfc_manager (4.4.0)` (`IsoDep` APDU), `camera (0.12.2)` + `google_mlkit_text_recognition (1.0.2)` (OCR MRZ), `jp2-android (1.1.0)` (OpenJPEG JNI via Kotlin `MethodChannel`), `qr_flutter (4.1.0)` & `mobile_scanner (7.5.0)` (QR transaksi), `flutter_secure_storage (9.2.4)` + `local_auth (2.3.0)` (Keystore + biometrik), `hive_ce (2.23.3)`, `flutter_riverpod (2.6.1)`.
  - **Infrastruktur Pendukung (`ezSign` & `QrypScan`):** `fastify (^5.12.5)` + `@fastify/rate-limit (^11.2.0)` + `@fastify/cors (^11.3.0)`, `amqplib (^2.0.1)`, `ethers (^6.17.0 / ^6.14.4)`, `redis (^4.7.0)`, `pg (^8.23.0)`, `Hardhat (^2.22.0)` + `Solidity 0.8.24`, `Hyperledger Besu 26.8.1`, `HashiCorp Vault`, `@apollo/server (^4.12.2)`, `Next.js 14.2.5`, `solc (^0.8.30)`.

**Kriteria Lulus Fase 1:** Ketiga tabel/materi teknis (Protokol Paspor, Peta Tanda Tangan, & Kamus Library) terverifikasi 100% sesuai kode aktual dan siap masuk Bab 4 & Slide.

---

### FASE 2: Produksi Paket 13 Diagram Modular (Ringkas, Fokus Per Use Case, & Mudah Dibaca)
**Tujuan:** Membuat 13 diagram kecil & terfokus (bukan 1 diagram besar yang penuh sesak). Setiap diagram dirancang agar muat nyaman di **1 slide 16:9** atau **setengah halaman A4**.

#### Kelompok A — Gambaran Umum & Batas Lingkup (2 Diagram)
| Kode | Judul Diagram | Isi Ringkas (Maks 6–8 Blok/Panah) |
| :--- | :--- | :--- |
| **`diag_01`** | **Peta Batas Lingkup Sistem (`Qrypta` vs `ezSign` vs `Besu/QrypScan`)** | 3 zona berbatas jelas: **(1) Lingkup Rendra (`Qrypta` App):** Identitas Paspor & Pembayaran Klien *(status pembayaran: purwarupa, pending koordinasi ezSign)*; **(2) Partner `ezSign Core`:** Fastify API, RabbitMQ, TX-Worker, Vault KMS, Smart Contract; **(3) `Besu QBFT & QrypScan`:** 6 Validator, Indexer, Explorer. |
| **`diag_02`** | **Use Case Diagram Fokus Aplikasi Qrypta** | 4 aktor (*Wisatawan*, *Merchant*, *Otoritas/Imigrasi*, *Backend `ezSign`/Besu*) + 2 kelompok use case inti: **A. Verifikasi Identitas (`UC-1` Onboarding Paspor & BTID, `UC-2` Dynamic QR & Consent Hotel/Rental/Cafe/eSIM/Tur, `UC-3` Revoke & Offline Outbox, `UC-4` Cek Audit QrypScan)** dan **B. Pembayaran (`UC-5` Tourist Levy & `UC-6` EMVCo QRIS / Transfer IDRT — label purwarupa)**. |

#### Kelompok B — Diagram Modular Per Use Case di Lingkup Rendra (6 Diagram Fokus)
| Kode | Judul Diagram | Alur Langkah Bernomor (Maks 6–8 Step per Diagram!) |
| :--- | :--- | :--- |
| **`diag_03`** | **`UC-1A`: Protokol Pembacaan & Validasi e-Paspor (ICAO Doc 9303)** | `1.` Kamera + ML Kit baca MRZ TD3 (mod-10, *Bukan QR!*) → `2.` Tap NFC `IsoDep` (ISO 14443 / 7816-4) → `3.` Handshake `BAC` (3DES) atau fallback `6982` ke `PACE-ECDH-GM` (AES-CMAC) → `4.` Baca `DG1` (cek silang MRZ), `DG2` (foto OpenJPEG → AES-256-GCM lokal), `EF.SOD` → `5.` `Passive Auth` cek hash & rantai `DSC/CSCA` → `6.` Liveness `[SIMULASI]`. |
| **`diag_04`** | **`UC-1B`: Penerbitan Wallet Non-Custodial, BTID, & Log Awal (`BTID_ISSUED`)** | `1.` Derivasi kunci `BIP-39`/`BIP-44` (`m/44'/60'/0'/0/0`) di Android Keystore → `2.` Cek e-VOA (`GET /immigration/evoa`) → `3.` Terbitkan `BTID` (`POST /credentials/btid`) → `4.` Minta challenge (`POST /web3/challenge`) → `5.` Qrypta verifikasi digest & tanda tangan **EIP-712** (`clientSignature`) → `6.` Kirim ke `POST /verify-identity` (`ezSign` teruskan ke Besu). |
| **`diag_05`** | **`UC-2`: Berbagi Identitas Selektif ke Merchant (Hotel, Rental Motor, Kafe, eSIM)** | `1.` Qrypta buat Dynamic QR 45s (**EIP-191**) → `2.` Merchant scan & `POST /verification/requests` → `3.` Middleware cek signature + Redis anti-replay & push **WebSocket** → `4.` Wisatawan tinjau atribut sesuai `defaultPolicy` (*0 PII/biometrik mentah*) & konfirmasi biometrik → `5.` Qrypta tanda tangan **EIP-712** (`BTID_CONSENT`) → `6.` Kirim ke `ezSign` -> status balik ke Merchant & kartu bukti lokal. |
| **`diag_06`** | **`UC-3`: Pencabutan Akses (`Revoke`) & Ketahanan Offline (`Outbox EIP-191`)** | Percabangan sederhana 2 jalur: **Jalur Online:** Tekan *Stop access* -> tanda tangan **EIP-712** `BTID_REVOKE` -> `POST /verify-identity`. **Jalur Offline (Sinyal Mati):** Tanda tangan **EIP-191** `personal_sign` -> simpan di Hive `OutboxRepository` (status `pending_sync`) -> saat sinyal kembali, `OutboxWorker` kirim idempoten (`Idempotency-Key`) ke `POST /web3/verify-eip191` -> `EIP191_VERIFIED`. |
| **`diag_07`** | **`UC-5 & UC-6`: Alur Pembayaran Klien Qrypta (Levy & EMVCo QRIS — *Purwarupa PA 1*)** | `1.` Scan QRIS (`mobile_scanner` + `QrisParser` `Isolate` + `CRC16`) atau pilih tagihan Levy Rp 150.000 → `2.` Cek merchant konsorsium (`GET /merchants/resolve`) → `3.` Biometrik + `WalletNonceManager` → `4.` Wisatawan tanda tangan EVM Tx **EIP-155** (`GoldToken.transfer`) langsung ke Besu RPC → `5.` `TxRecoveryService` cek receipt `0x1` → `6.` Kirim audit **EIP-712** (`BTID_LEVY/QRIS_PAYMENT`) + *Badge catatan jujur: integrasi settlement final dengan tim ezSign dibahas di PA 2*. |
| **`diag_08`** | **Peta Tanda Tangan Kriptografis (*Siapa Tanda Tangan Apa & Teknisnya*)** | Diagram tabel visual 5 baris: (1) `CSCA/DSC -> EF.SOD` (Otoritas Negara, diverifikasi Qrypta), (2) `Dynamic QR` (**EIP-191**, Wisatawan), (3) `Token Transfer` (**EIP-155**, Wisatawan), (4) `Audit Log Online` (**Dual EIP-712**: Wisatawan + Guarantor, dibungkus **EIP-155** oleh TX-Worker KMS), (5) `Offline Outbox` (**EIP-191**, Wisatawan). |

#### Kelompok C — Alur Masuk Blockchain & Arsitektur Subsistem (5 Diagram Modular)
| Kode | Judul Diagram | Isi Ringkas (Maks 6–8 Komponen/Langkah) |
| :--- | :--- | :--- |
| **`diag_09`** | **Bagaimana Payload Qrypta Masuk ke Blockchain (`ezSign` Pipeline Step-by-Step)** | Sambungan langsung dari titik akhir `diag_04`–`diag_07`: `1.` Fastify (`piiGuard` + HMAC `userHash` + `Idempotency-Key`) → `2.` RabbitMQ `web3_ready_queue` (`prefetch=1`, DLX) → `3.` TX-Worker ambil nonce atomik Redis `HINCRBY` → `4.` Tambah `guarantorSignature` (**EIP-712**) & encode calldata `recordVerification` → `5.` Vault KMS tanda tangan **EIP-155** → `6.` Besu eksekusi `EzSignLoggingProxy` (`ecrecover` dual sig) & `emit LogSaved` → `7.` QrypScan Indexer simpan ke TimescaleDB (`CONFIRMED`). |
| **`diag_10`** | **Arsitektur Internal Qrypta (Lingkup Rendra)** | Diagram blok 4 lapis (*Presentation 5 Tab* -> *Riverpod Logic* -> *Core/NFC/OCR/Crypto/OpenJPEG Services* -> *Android Keystore + AES-256-GCM + Hive Outbox*). |
| **`diag_11`** | **Arsitektur Internal `ezSign Core` (Backend Partner)** | Diagram blok alur aman: `Cloudflare Tunnel` (Zero-Exposure loopback) -> `Fastify Middleware` -> `Redis 7` + `PostgreSQL ezsign.*` -> `RabbitMQ` -> `TX-Worker` + `HashiCorp Vault KMS` + `GapResolver`. |
| **`diag_12`** | **Cara Kerja Blockchain Besu QBFT & Smart Contract EIP-1967** | Panel atas: **6 Validator QBFT** (`node0`–`node5`, `node5` buka HTTP `:8545` & WS `:8546`, siklus 10s `PRE-PREPARE -> PREPARE -> COMMIT`, kuorum $\ge 4/6$, $F=1$, 0 fork). Panel bawah: **EIP-1967 Proxy** (`EzSignLoggingProxy`) -> `EzSignLoggingLogicV1` (`Checks-Effects-Interactions`) -> `SignatureValidator` + 3 Modul (`AccessControl`, `NonceRegistry`, `AuditLedger`) + `GoldToken`. |
| **`diag_13`** | **Arsitektur `QrypScan` & TimescaleDB (`UC-4` Audit & Monitoring)** | `Besu WS` -> `listener.js`/`indexer.js` (`ezsignEventProcessor`) -> `TimescaleDB` (`public.*` hypertable terkompresi + `ezsign.*`) -> `Apollo GraphQL (:4000)` -> `Next.js Explorer` (`/audits`, `/audit/[id]`, `/monitor`). |

- [x] **2.1 Tulis sumber 13 diagram modular** di `docs/revisi_pa1_rendra/diagrams_src/` (aturan ketat: ringkas, bernomor urut, tanpa kepadatan teks berlebih).
- [x] **2.2 Render dua varian (`A4` PDF/PNG & Slide `16:9`)** memakai Google Chrome Headless / Python Matplotlib dan lakukan **inspeksi visual** satu per satu untuk memastikan teks besar, kontras tinggi, dan tidak ada panah bertabrakan.

**Kriteria Lulus Fase 2:** 13 diagram modular ter-render tajam, tiap diagram mudah dipahami dalam < 15 detik saat presentasi, dan memisahkan dengan jelas lingkup Rendra vs `ezSign`.

---

### FASE 3: Penyajian Data Progres PA 1 yang Informatif & Manfaatnya
**Tujuan:** Menyajikan angka riil terbaru (`Des 2026`) untuk progres Rendra (dan verifikasi ekosistem `ezSign`) disertai penjelasan **manfaat konkret** dan **kejujuran status**.

- [x] **3.1 Kumpulkan & Verifikasi Data Factual Progres Qrypta (Lingkup Rendra):**
  1. **Eliminasi Fallback Palsu:** **`24/24` temuan (`F-01`–`F-24`)** selesai ([PROGRESS.md](file:///home/ganen/qrypta/docs/work/PROGRESS.md)), `reality_guard.sh` **`13/13` PASS**. → *Manfaat: Aplikasi bebas dari hash palsu, saldo fiktif, dan silent error.*
  2. **Kesiapan Uji Unit, Widget, & Build Rilis Android:** **`305/305` test lulus**, `flutter analyze` **`0` error**, APK rilis produksi (`111,3 MB`, `env/prod.json`) lulus **`7/7`** `check_apk_release.sh`. → *Manfaat: Membuktikan stabilitas logika identitas/kripto sebelum uji lapangan & siap dipasang di HP Android nyata dengan TLS ketat.*
  3. **Verifikasi Kripto Live ke Blockchain Besu (`verify_web3_signature.js`):** **`9/9` cek lulus** pada transaksi Besu `#2294` & `#2295`. → *Manfaat: Membuktikan di blockchain bahwa penandatangan audit adalah kunci privat asli milik wisatawan di HP, bukan dompet virtual server.*
  4. **Cakupan Uji Protokol Paspor & QRIS (L1):** Vektor resmi **ICAO Doc 9303 Appendix D.1** (`BAC`), vektor resmi **RFC 4493 AES-128-CMAC** + `PACE-GM` kurva NIST/Brainpool, X.509/CMS RSA/ECDSA nyata (`DG2 Fase 3`), dan **`32` fixture QRIS nyata** (`Isolate` + `CRC16`). → *Manfaat: Memastikan pembacaan chip paspor modern maupun QRIS merchant Indonesia berjalan tanpa macet UI dan sesuai standar internasional.*
- [x] **3.2 Kumpulkan & Verifikasi Data Ekosistem Pendukung (`ezsign-core` × `qrypscan`):**
  - Ringkaskan sebagai **"Pembuktian Kesiapan Infrastruktur Pendukung yang Diintegrasikan Qrypta"**: `13/13` Node unit + `107/107` Hardhat contracts, **`1.000/1.000`** mixed load (`500 Web2 + 500 Web3`) `CONFIRMED` status `0x1`, `0` nonce drift di 10 worker pool, **`13/13`** uji chaos (`4/6` lanjut, `3/6` halt aman, `SIGKILL` pulih `20/20`), **`69/69`** uji black-box eksternal via Cloudflare (`4.945` HTTP 200 vs `168` HTTP 429, `0` 5xx, WS Qrypta `77–117 ms`), serta portal `QrypScan` mengindeks `6.688` audit (`3.344` confirmed), DB pool `43/100` (`43%`).
- [x] **3.3 Susun Tabel Utama Progres PA 1 + Manfaat + Tabel Honest Gaps:**
  - Setiap baris progres wajib memiliki 4 kolom: **Komponen/Progres → Bukti Terukur (`Des 2026`) → Manfaat Teknis & Pengguna → Batas Status Saat Ini**.
  - Cantumkan tabel **Rekonsiliasi Desain Bab 3 ACC -> Realisasi Aktual** (karena `bab3.tex` *read-only*).
  - Cantumkan tabel **Keterbatasan Jujur (*Honest Gaps*) PA 1**: (1) Pembayaran masih purwarupa klien & **belum didiskusikan/diselaraskan dengan tim `ezSign`**, (2) Uji fisik perangkat NFC HP + e-Paspor RI (`L4`) belum dilakukan, (3) Sertifikat resmi CSCA Imigrasi RI belum di-drop ke `assets/certs/csca/`, (4) Liveness wajah masih berstatus `SIMULASI/DEMO`, (5) HSTS Cloudflare & uji IPv6 eksternal masih pending.

**Kriteria Lulus Fase 3:** Tersedia tabel siap LaTeX (`tblr`/`longtblr`) yang menyajikan progres + manfaat secara informatif dan jujur.

---

### FASE 4: Penyusunan Rencana Pengembangan PA 2 yang Rinci & Jelas
**Tujuan:** Menjabarkan roadmap konkret PA 2 yang langsung menindaklanjuti seluruh *honest gaps* dari Fase 3.

- [x] **4.1 Rinci 6 Paket Kerja PA 2 (Terurut Prioritas):**
  1. **Paket PA2-1 — Koordinasi Teknis & Finalisasi Arsitektur Pembayaran bersama Tim `ezSign` *(Prioritas Utama)*:**
     - Diskusi & sinkronisasi kontrak/API pembayaran antara `Qrypta` dan `ezSign` (penentuan skema *settlement* IDRT/QRIS/Tourist Levy, peran *Treasury* Bapenda/Merchant, alur *on-ramp/off-ramp* atau integrasi PJP/payment gateway, validasi *payment receipt* di backend `ezSign`, serta pembagian logika smart contract pembayaran vs logging).
     - *Target Selesai:* Spesifikasi kontrak API pembayaran disepakati, modul pembayaran `Qrypta` terhubung penuh ke skema backend `ezSign` final, dan teruji end-to-end.
  2. **Paket PA2-2 — Uji Lapangan Perangkat Fisik Hardware `L4` (`29` Skenario):**
     - Eksekusi lembar [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md) (`E1`–`E24` + destruktif `E3b` OCR glare & `E18e` memory leak 5–10× `DG2`) pada **≥ 2 HP Android NFC fisik** & **≥ 2 buku e-Paspor RI fisik** melalui jaringan 4G/WiFi publik, direkam dengan `rekap_uji.sh` + `analisa_uji.py` serta diverifikasi `verify_tx.sh` & `verify_web3_signature.js`.
  3. **Paket PA2-3 — Trust Anchor CSCA RI & Peningkatan Liveness Biometrik Nyata:**
     - Penambahan sertifikat publik **CSCA Direktorat Jenderal Imigrasi RI** (`.der`/`.pem` ICAO PKD) ke `assets/certs/csca/` agar Passive Auth paspor RI berstatus `GENUINE` (serta evaluasi *Active Authentication* bila chip mendukung).
     - Upgrade modul **Liveness & Face Matching 1:1** dari `SIMULASI/DEMO` menjadi deteksi *anti-spoofing* nyata (ML Kit Face Detection + pencocokan wajah terhadap foto chip `EF.DG2` secara lokal di perangkat).
  4. **Paket PA2-4 — Penyempurnaan Interaksi Multi-Peran & Hardening Publik:**
     - Integrasi penuh alur **Merchant Terminal** & **Government Exception Queue** (`/gov/exceptions` untuk `ReportUnexpectedAccess`) sesuai kebutuhan demo sidang akhir, pengaktifan **HSTS** Cloudflare + uji dual-stack **IPv6**, dan evaluasi push notifikasi background FCM penuh.
  5. **Paket PA2-5 — Observabilitas Lanjutan (`Monitoring Milestone 5`):**
     - Implementasi Prometheus + Grafana sesuai [TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md](../../todo/TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md) untuk perekaman historis saat stress test PA 2.
  6. **Paket PA2-6 — Bank Data `v2`, Penutupan *Reality Gate*, & Buku PA Final:**
     - Eksekusi penuh [RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md](../../todo/RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md) pasca uji L4 (`17` CSV + grafik `v2`), pembaruan status [REALITY_GATE_STATUS.md](file:///home/ganen/qrypta/docs/work/REALITY_GATE_STATUS.md) menuju **GO**, dan penyusunan final Buku Proyek Akhir (`make buku`).
- [x] **4.2 Buat Tabel Jadwal & Matriks Risiko PA 2** (misal mitigasi bila sertifikat CSCA RI resmi belum diperoleh atau ada kendala koordinasi PJP pada simulasi pembayaran).

**Kriteria Lulus Fase 4:** Rencana PA 2 terstruktur lengkap dalam tabel & poin rinci untuk `bab5.tex` dan slide akhir.

---

### FASE 5: Pembaruan `bab4.tex` & `bab5.tex`, Slide Presentasi, & Uji Kompilasi PDF
**Tujuan:** Mengintegrasikan 13 diagram modular, penjelasan step-by-step, data progres PA 1 + manfaatnya, dan rencana PA 2 ke LaTeX dan bahan presentasi.

- [x] **5.1 Pembaruan [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex) (maks depth `\subsection`, Bab 1–3 `READ-ONLY`):**
  - `4.1 Ruang Lingkup Implementasi dan Rekonsiliasi Arsitektur`
    - `4.1.1 Batas Lingkup Pengembangan (Qrypta vs ezSign Core)` (`diag_01` + Tabel Lingkup)
    - `4.1.2 Rekonsiliasi Desain Bab 3 terhadap Realisasi Aktual` (Tabel spesifikasi + rekonsiliasi)
  - `4.2 Peran Aktor, Use Case, dan Arsitektur Subsistem`
    - `4.2.1 Peran Aktor dan Skenario Use Case Aplikasi Qrypta` (`diag_02` + Tabel Use Case)
    - `4.2.2 Arsitektur Internal Qrypta dan Infrastruktur Pendukung` (`diag_10`, `diag_11`, `diag_12`, `diag_13` + penjelasan QBFT & EIP-1967)
  - `4.3 Protokol Teknis Paspor, Kriptografi Tanda Tangan, dan Pustaka Sistem`
    - `4.3.1 Protokol Verifikasi e-Paspor ICAO Doc 9303 (Non-QR) vs Peran QR` (`diag_03`)
    - `4.3.2 Pemetaan Teknis Tanda Tangan Kriptografis (Who Signs What)` (`diag_08` + Tabel 5 titik signature)
    - `4.3.3 Analisis Teknis Pustaka (Library) Sistem` (Tabel kamus library Qrypta & infrastruktur)
  - `4.4 Alur Kerja Step-by-Step Per Use Case hingga Masuk Blockchain`
    - `4.4.1 Alur Onboarding Paspor, Penerbitan Wallet, dan BTID` (`diag_03`, `diag_04`)
    - `4.4.2 Alur Selective Disclosure Consent dan Ketahanan Offline` (`diag_05`, `diag_06`)
    - `4.4.3 Alur Purwarupa Pembayaran IDRT (Levy dan QRIS) dan Batasan Integrasi` (`diag_07`)
    - `4.4.4 Alur Pencatatan Asinkron ezSign hingga Blok Hyperledger Besu` (`diag_09`)
  - `4.5 Hasil Progres PA 1, Manfaat Terukur, dan Evaluasi Jujur`
    - `4.5.1 Progres Aplikasi Qrypta dan Manfaatnya` (Tabel Progres -> Bukti -> Manfaat)
    - `4.5.2 Data Verifikasi Ekosistem Terintegrasi dan Keterbatasan Saat Ini` (Tabel uji Des 2026 + Honest Gaps)
- [x] **5.2 Pembaruan [bab5.tex](/home/ganen/buku-pa-pens-latex/chapters/bab5.tex):**
  - `5.1 Kesimpulan Progres PA 1`
  - `5.2 Rencana Pengembangan PA 2` (6 Paket Kerja `PA2-1` s.d. `PA2-6` termasuk koordinasi pembayaran dengan `ezSign`, lengkap dengan tabel jadwal & kriteria selesai)
- [x] **5.3 Susun Panduan Slide Presentasi Revisi Progres PA 1 (~15 Slide Ringkas, 1 Diagram = 1 Slide):**
  Setiap diagram modular mendapat 1 slide khusus agar dosen pembimbing bisa membaca setiap alur step-by-step tanpa tulisan kecil menumpuk.
- [x] **5.4 Uji Kompilasi LaTeX & Inspeksi Halaman:**
  Jalankan `make progres` dan `make progres-v2` di `/home/ganen/buku-pa-pens-latex/`, cek **0 error** & **0 warning undefined reference**, lalu render PDF ke PNG (`pdftoppm -png -r 150`) untuk memastikan tidak ada gambar/tabel terpotong.

**Kriteria Lulus Fase 5:** PDF Progres PA 1 (`V1` & `V2`) terkompilasi bersih (`0` error), semua 13 diagram modular terbaca jelas, dan slide presentasi siap dipaparkan.

---

### FASE 6: Audit Silang Akhir & Penutupan Dokumentasi (*Zero Fake-Pass*)
- [x] **6.1 Verifikasi Checksum `bab1.tex`–`bab3.tex`:** Pastikan `0` byte berubah pada Bab 1–3.
- [x] **6.2 Audit Konsistensi Fakta:** Pastikan tidak ada klaim berlebih pada fitur pembayaran (`belum final koordinasi dengan tim ezSign`), Liveness (`SIMULASI`), maupun L4 hardware (`Pending PA 2`).
- [x] **6.3 Penutupan Rencana:** Setelah dieksekusi penuh, tulis rekap kerja di `docs/rekap_dokumentasi_teknis/REKAP_KERJA_REVISI_PROGRES_PA1.md`, pindahkan file rencana ini dari `todo/`, dan perbarui indeks [todo/README.md](../../todo/README.md) serta [docs/README.md](../README.md).
