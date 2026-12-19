# Paket Dokumentasi & 15 Diagram Teknis Progres PA 1 (`Qrypta` × `ezSign Core` × `Besu` × `QrypScan`)

**Mahasiswa:** Ganendra Wishnu Wardhana (**Rendra**) — NRP `2423600032`  
**Judul PA:** *Qrypta: Inovasi Dompet Digital QR-Blockchain untuk Inklusi Keuangan Terdesentralisasi yang Aman Menuju Indonesia Berdaya Saing Global*  
**Tanggal Pembaruan:** `2026-12-18` *(Revisi Rekonstruksi Ekosistem, Mockup Check-in/Sewa, Vault KMS `vault-ethereum`, & Penyelarasan Proposal Bab 1–3)*  
**Rujukan Rencana Aktif:** [RENCANA_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md](../../todo/RENCANA_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md)

---

## 1. Tujuan, Keselarasan Proposal, & Prinsip Dokumentasi (*Zero Fake-Pass*)

Paket dokumentasi dan 15 diagram `.drawio` ini disusun untuk mendokumentasikan Progres PA 1 secara menyeluruh pada [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex), [bab5.tex](/home/ganen/buku-pa-pens-latex/chapters/bab5.tex), dan **18 Slide Presentasi Sidang Progres PA 1**:

1. **Kepemilikan Utuh Ekosistem Web 2.5 sesuai Proposal Bab 1–3:**  
   Berdasarkan Tujuan 1–3 pada `bab1.tex` serta arsitektur rancangan di `bab3.tex` (*read-only*), **penulis sendiri merancang dan membangun keempat subsistem inti ekosistem Web 2.5**: aplikasi mobile **`Qrypta`** (`Bali Tourist ID`), middleware & relayer **`ezSign Core`** (Fastify, Policy Engine, RabbitMQ, Redis, PostgreSQL, TX-Worker, HashiCorp Vault KMS + `vault-ethereum`, Smart Contract EIP-1967), jaringan izin **`Hyperledger Besu 26.8.1` QBFT 6-node**, dan portal audit **`QrypScan`** (Indexer WS + TimescaleDB + GraphQL + Next.js).
2. **Batas Lingkup Fokus Klien (`Qrypta`) & Sistem Eksternal (dari Mockup HTML):**
   - **Fokus Fitur Aplikasi Klien (`Qrypta`):** Difokuskan **hanya pada (a) Penyimpanan & Manajemen *Digital Identity*** (`BTID`, e-Paspor ICAO 9303, Dompet Non-Custodial, *Selective Consent*, `Revoke`/Outbox, *Driving Credential*) dan **(b) Pembayaran QR (`Tourist Levy` & `QRIS IDRT` — Purwarupa L1)**.
   - **Sistem Eksternal (Di Luar Lingkup Implementasi Penulis):** Server/Portal Resmi Pemerintah & Imigrasi (`e-VOA`, `ICAO PKD` `CSCA RI`, RKUD Bapenda, portal konsol staf Gov/Imigrasi), sistem internal Merchant (`POS`, `Hotel PMS`, proses fisik serah-terima sewa kendaraan), *Switching PJP/Perbankan* penyelesaian IDR nyata (*settlement* dijadwalkan di **`PA2-1`**), serta layanan pendukung tambahan pada mockup (`eSIM`, `asuransi`, `transport`, `darurat`).
3. **Eliminasi Tumpang Tindih (*Single Responsibility*) & Penambahan Vault KMS + Mockup Flows:**
   - Setiap diagram memiliki satu tanggung jawab yang jelas (`diag_01` s.d. `diag_15`), dibuat langsung dengan MCP `@drawio/mcp` (monokrom akademik, `≤ 920×600 px`, `Zero Orphan`), lalu dirender dengan Google Chrome *headless* + `viewer-static.min.js` menjadi PDF vektor (LaTeX `width=0.85\textwidth`) dan PNG resolusi tinggi (`diagrams_a4/` & `diagrams_16x9/`).
   - Menambahkan diagram khusus **`diag_10`** mengenai mekanisme **HashiCorp Vault KMS & plugin `vault-ethereum v0.3.0`** (*Shamir unseal*, `eth-wallet-1..10`, analisis bypass `/sign-tx` `gasLimit=21000` / tanpa `EIP-155`, resolusi kunci 5-lapis `sys/raw/logical` + `HDNodeWallet`, serta pemisahan kunci `Guarantor EIP-712` vs `Relayer WORKER_ROLE`).
   - Melengkapi skenario bisnis nyata dari mockup HTML pada `diag_02`, `diag_03`, `diag_05`, `diag_06`: ***Hotel Check-in + Ekspor JSON PMS*** (`"biometrics": null`), ***Sewa Kendaraan + Verifikasi 2-Tahap `Driving Credential` (`ScrDriving`)***, ***Assisted Verification*** saat onboarding gagal, dan ***Report Unexpected Access*** (`GovExceptions`).
4. **Kejujuran Teknis (*Zero Fake-Pass*) & Kunci Berkas *Read-Only*:**
   - **Identitas & Ekosistem:** `309/309` uji unit/widget Qrypta, `13/13` `reality_guard.sh`, `7/7` keamanan APK rilis, `1.000/1.000` beban campuran (`0 nonce drift`), `13/13` chaos, `6/6` uji isolasi DB, `69/69` black-box Cloudflare, dan `9/9` verifikasi kriptografi live Besu (`verify_web3_signature.js`).
   - **Status Jujur:** Pembayaran QR (`Levy` & `QRIS IDRT`) berstatus **`[Purwarupa L1]`** (*settlement* PJP & treasury RKUD/Merchant dituntaskan di **`PA2-1`**); Liveness biometrik wajah berstatus **`[Simulasi / Demo]`** (`LIVENESS_MODE="simulated"`); uji fisik NFC `L4` & sertifikat `CSCA RI` resmi dijadwalkan di **`PA2-2`**.
   - **Kepatuhan Berkas ACC:** `24` berkas ACC (`bab1.tex`–`bab3.tex`, `main_*.tex`, `config/*`, `formats/*`) terkunci oleh [CHECKSUMS_READONLY_BAB1_BAB3.sha256](./CHECKSUMS_READONLY_BAB1_BAB3.sha256) dengan `0 byte` perubahan.

---

## 2. Daftar Dokumen Referensi Utama

| Berkas | Peran & Isi Ringkas |
| :--- | :--- |
| [CHECKSUMS_READONLY_BAB1_BAB3.sha256](./CHECKSUMS_READONLY_BAB1_BAB3.sha256) | Kunci integritas SHA-256 untuk 24 berkas proposal & template ACC (`READ-ONLY`). |
| [01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md](./01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md) | Matriks kepemilikan selaras Proposal Bab 1–3, pemetaan aktor & use case mockup HTML (*Tourist*, *Merchant*, *Gov/Imigrasi*, *ezSign*), batas *Digital Identity Storage + QR Payment*, dan rekonsiliasi Bab 3 → Desember 2026. |
| [02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md](./02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md) | Rujukan teknis e-Paspor ICAO Doc 9303 vs QR, peta 5 titik tanda tangan kriptografis, dan kamus versi library terverifikasi termasuk `vault-ethereum v0.3.0`. |
| [03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md](./03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md) | Metrik uji PA 1 terverifikasi, manfaat teknis/ekosistem, tabel *Honest Gaps*, dan 6 paket rencana kerja PA 2 (`PA2-1` s.d. `PA2-6`). |
| [04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md](./04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md) | Panduan naskah 18 slide presentasi Sidang Progres PA 1 (15 diagram = 15 slide inti + 3 slide pengantar/penutup) dan simulasi tanya–jawab penguji. |
| [05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md](./05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md) | Standar visual monokrom akademik, persamaan `(4.1)`–`(4.6)`, prinsip anti-overlap, serta blueprint lengkap 15 diagram `.drawio`. |
| [diagrams_src/DRAWIO_LINKS_15_DIAGRAM.md](./diagrams_src/DRAWIO_LINKS_15_DIAGRAM.md) | Tautan `app.diagrams.net` tervalidasi `@drawio/mcp` dan pembuka instan [`DRAWIO_BUKA_SEMUA_15_DIAGRAM.html`](./diagrams_src/DRAWIO_BUKA_SEMUA_15_DIAGRAM.html). |

---

## 3. Peta 15 Diagram Teknis `.drawio` (Non-Overlapping)

| Kode | Kelompok | Topik Diagram | Sumber `.drawio` (`diagrams_src/drawio/`) | PDF Vektor Buku (`assets/pa1_modular/`) |
| :--- | :---: | :--- | :--- | :--- |
| **`diag_01`** | A | Peta Ekosistem Web 2.5 Karya Penulis & Batas Aktor Eksternal | `diag_01_batas_lingkup.drawio` | `diag_01_batas_lingkup_a4.pdf` |
| **`diag_02`** | A | Use Case Terintegrasi (*Tourist*, *Merchant*, *Gov/Imigrasi*, *ezSign*) | `diag_02_use_case_qrypta.drawio` | `diag_02_use_case_qrypta_a4.pdf` |
| **`diag_03`** | B | `UC-1A`: Protokol e-Paspor ICAO Doc 9303 & *Assisted Verification* | `diag_03_uc1a_icao9303.drawio` | `diag_03_uc1a_icao9303_a4.pdf` |
| **`diag_04`** | B | `UC-1B`: Penyimpanan *Digital Identity* Lokal, Wallet, & `BTID_ISSUED` | `diag_04_uc1b_wallet_btid.drawio` | `diag_04_uc1b_wallet_btid_a4.pdf` |
| **`diag_05`** | B | `UC-2`: *Selective Disclosure* (*Hotel Check-in PMS* & *Sewa Kendaraan*) | `diag_05_uc2_consent_merchant.drawio` | `diag_05_uc2_consent_merchant_a4.pdf` |
| **`diag_06`** | B | `UC-3`: Privasi Pasca-Berbagi, `Revoke` (`Online`/Outbox), & Pelaporan | `diag_06_uc3_revoke_outbox.drawio` | `diag_06_uc3_revoke_outbox_a4.pdf` |
| **`diag_07`** | B | `UC-PAY`: Pembayaran QR (`Tourist Levy` & `QRIS IDRT`) `[Purwarupa L1]` | `diag_07_uc5_uc6_pembayaran.drawio` | `diag_07_uc5_uc6_pembayaran_a4.pdf` |
| **`diag_08`** | B | Aliran Kriptografi & Verifikasi 5 Titik Tanda Tangan | `diag_08_peta_signature.drawio` | `diag_08_peta_signature_a4.pdf` |
| **`diag_09`** | C | Pipeline Eksekusi Asinkron `ezSign Core` (Gateway → TX-Worker → Besu → Indexer) | `diag_09_pipeline_ke_blockchain.drawio` | `diag_09_pipeline_ke_blockchain_a4.pdf` |
| **`diag_10`** | C | Mekanisme Internal `HashiCorp Vault KMS` & Plugin `vault-ethereum` *(BARU)* | `diag_10_vault_kms_plugin_ethereum.drawio` | `diag_10_vault_kms_plugin_ethereum_a4.pdf` |
| **`diag_11`** | C | Arsitektur Internal 4 Lapis `Qrypta` (Identitas Digital & Pembayaran QR) | `diag_11_arsitektur_qrypta.drawio` | `diag_11_arsitektur_qrypta_a4.pdf` |
| **`diag_12`** | C | Topologi Jaringan & Isolasi Keamanan `ezSign Core` (*Zero-Exposure Origin*) | `diag_12_arsitektur_ezsign_core.drawio` | `diag_12_arsitektur_ezsign_core_a4.pdf` |
| **`diag_13`** | C | Konsensus `Hyperledger Besu QBFT` 6-Node & Smart Contract `EIP-1967` | `diag_13_besu_qbft_smart_contract.drawio` | `diag_13_besu_qbft_smart_contract_a4.pdf` |
| **`diag_14`** | C | Subsistem Pengindeksan Event & Portal Audit `QrypScan` | `diag_14_arsitektur_qrypscan.drawio` | `diag_14_arsitektur_qrypscan_a4.pdf` |
| **`diag_15`** | C | Topologi Pengujian Berlapis (`L0–L4`, Chaos, & Black-Box Cloudflare) | `diag_15_topologi_pengujian.drawio` | `diag_15_topologi_pengujian_a4.pdf` |
