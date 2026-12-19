# Rekap Pekerjaan: Rekonstruksi 15 Diagram Ekosistem, Alur Mockup, Vault KMS (`vault-ethereum`), & Integrasi Laporan PA 1

**Proyek:** `Qrypta` × `ezSign Core` × `Hyperledger Besu QBFT` × `QrypScan`  
**Mahasiswa / Penulis:** Ganendra Wishnu Wardhana (**Rendra**) — NRP `2423600032`  
**Tanggal Penyelesaian:** `2026-12-18`  
**Rencana Induk yang Ditutup:**
- Item `#4`: [RENCANA_KERJA_PEMBUATAN_14_DIAGRAM_TEKNIS_DRAWIO.md](./RENCANA_KERJA_PEMBUATAN_14_DIAGRAM_TEKNIS_DRAWIO.md) *(dilanjutkan & dirampungkan oleh item #5)*
- Item `#5`: [RENCANA_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md](./RENCANA_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md)

---

## 1. Ringkasan Eksekutif & Penyelarasan Lingkup Proposal

Pekerjaan ini menuntaskan rekonstruksi menyeluruh dokumentasi referensi, 15 diagram teknis `.drawio` monokrom akademik, ekspor aset vektor PDF & PNG `300 DPI` (`A4` & `16:9`), peluncur web `app.diagrams.net`, serta pembaruan lengkap [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex) dan [bab5.tex](/home/ganen/buku-pa-pens-latex/chapters/bab5.tex) sesuai standar *Zero Fake-Pass*:

1. **Keselarasan Penuh terhadap Proposal Bab 1–3 (*Read-Only*):**  
   Mengoreksi kekeliruan dokumen revisi sebelumnya yang melabeli `ezSign Core`, `Hyperledger Besu`, dan `QrypScan` sebagai *"Infrastruktur Mitra / tim ezSign"*. Sesuai Proposal Bab 1–3, **penulis sendiri merancang dan membangun keempat subsistem Web 2.5 inti** (`Qrypta`, `ezSign Core`, `Besu QBFT 26.8.1`, dan `QrypScan`).
2. **Batas Fokus Modul Klien `Qrypta` vs Aktor Eksternal (Mockup HTML):**
   - **Fokus Fitur Aplikasi Klien (`Qrypta`):** Dibatasi secara tegas **hanya pada Penyimpanan & Manajemen *Digital Identity*** (`ICAO 9303`, `Keystore`/`AES-256-GCM`/`Hive`, `BTID`, `Dynamic QR 45s`, `Consent EIP-712`, `Revoke`/Outbox, `ScrDriving`) serta **Pembayaran QR (`Tourist Levy` & `QRIS IDRT` — `[Purwarupa L1]`)**.
   - **Sistem Eksternal (Di Luar Lingkup Penulis):** Portal/Server resmi Pemerintah & Imigrasi (`e-VOA`, `ICAO PKD` `CSCA RI`, `GovExceptions`, RKUD Bapenda), sistem operasional Merchant (`POS`, `Hotel PMS`, desk rental & cek fisik SIM), jaringan *Switching PJP/Perbankan QRIS* (*settlement* IDR dijadwalkan di **`PA2-1`**), dan layanan vertikal sekunder mockup (`eSIM`, asuransi, transport, darurat).
3. **Dekonstruksi Mockup HTML & Penghapusan Overlap Diagram:**
   - Memisahkan tanggung jawab tunggal setiap diagram (`diag_01` s.d. `diag_15`), memperbaiki seluruh nama endpoint/event/port agar sesuai kode sumber aktual (`/api/v1/verify-identity`, `/api/v1/verification/requests/:sessionId/respond`, port P2P `:30303`–`:30308`, `blockperiodseconds: 10`, `recordVerification`, `WORKER_ROLE`, `LogSaved`, `public.ezsign_audit_events`, domain `api/besu/indexer/explorer.nenorae.my.id`, dan rute `/audits`, `/audit/[id]`, `/audit/user/[userHash]`, `/monitor`).
   - Memasukkan skenario mockup nyata: ***Hotel Check-in + Ekspor JSON PMS (`"biometrics": null`)***, ***Sewa Kendaraan (`vehicle_rental`) + Verifikasi 2-Tahap `Driving Credential` (`ScrDriving`)***, ***Assisted Verification (`GovExceptions`)***, dan ***Report Unexpected Access***.
4. **Diagram & Subbab Baru: HashiCorp Vault KMS & Plugin `vault-ethereum v0.3.0` (`diag_10` + §4.4.5):**
   - Menggambarkan siklus inisialisasi (`vault-config.hcl`, Shamir unseal `.vault-credentials.json`, mount `ethereum/` untuk `eth-wallet-1..10`), mengapa mode produksi memakai `signMode: 'local'` alih-alih endpoint `/sign-tx` plugin yang memaksa `gas_limit=21000` / `gas_price=10` / tanpa `chainId`, resolusi kunci 5-lapis (`keyCache` → `WALLET_KEY_*` → `/export` → `/accounts` → `sys/mounts` + `sys/raw/logical/{uuid}/accounts/{n}` + `HDNodeWallet`), penandatanganan RLP `EIP-155` (`ethers.Wallet.signTransaction`), serta pemisahan `GUARANTOR_PRIVATE_KEY` (`AbiEncoder`) vs 10 relayer `WORKER_ROLE`.

---

## 2. Daftar Artefak yang Dihasilkan & Diperbarui

### 2.1 Dokumen Referensi (`docs/revisi_pa1_rendra/`)
- [01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md](../revisi_pa1_rendra/01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md)
- [02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md](../revisi_pa1_rendra/02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md)
- [03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md](../revisi_pa1_rendra/03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md)
- [04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md](../revisi_pa1_rendra/04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md)
- [05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md](../revisi_pa1_rendra/05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md)
- [README.md](../revisi_pa1_rendra/README.md)

### 2.2 15 Diagram `.drawio`, Skrip Ekspor, & Hasil Render

Seluruh 15 diagram dibuat dengan `@drawio/mcp` (`create_drawio_file`), diverifikasi URL `app.diagrams.net` via `build_links_15.mjs` (*round-trip* `deflateRaw`/`inflateRaw`, plus validasi contoh `diag_01` lewat `open_drawio_xml`), dan dirender menggunakan Google Chrome *headless* + `viewer-static.min.js` ([export_diagrams.mjs](../revisi_pa1_rendra/diagrams_src/export_diagrams.mjs)) menjadi PDF vektor di `/home/ganen/buku-pa-pens-latex/assets/pa1_modular/`, PNG `A4` 3× DPR di `diagrams_a4/`, serta PNG slide `3840×2160` (`16:9`) di `diagrams_16x9/`.

| No | ID | Judul & Tugas Diagram | Sumber `.drawio` | Dimensi SVG Render |
| :-: | :--- | :--- | :--- | :---: |
| 1 | `diag_01` | Peta Ekosistem Web 2.5 Karya Penulis & Batas Aktor Eksternal | [diag_01_batas_lingkup.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_01_batas_lingkup.drawio) | `865×531 px` |
| 2 | `diag_02` | Use Case Ekosistem Bali Tourist ID (Fokus Klien & Eksternal) | [diag_02_use_case_qrypta.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_02_use_case_qrypta.drawio) | `871×535 px` |
| 3 | `diag_03` | `UC-1A`: Protokol ICAO Doc 9303 (Non-QR) & *Assisted Verification* | [diag_03_uc1a_icao9303.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_03_uc1a_icao9303.drawio) | `891×499 px` |
| 4 | `diag_04` | `UC-1B`: Penyimpanan Lokal, Wallet, `BTID`, & Log `BTID_ISSUED` | [diag_04_uc1b_wallet_btid.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_04_uc1b_wallet_btid.drawio) | `865×523 px` |
| 5 | `diag_05` | `UC-2`: *Selective Disclosure* (*Hotel Check-in PMS* & *Sewa Kendaraan*) | [diag_05_uc2_consent_merchant.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_05_uc2_consent_merchant.drawio) | `865×549 px` |
| 6 | `diag_06` | `UC-3`: Privasi, `Revoke` (`Online`/Outbox `EIP-191`), & Pelaporan | [diag_06_uc3_revoke_outbox.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_06_uc3_revoke_outbox.drawio) | `865×443 px` |
| 7 | `diag_07` | `UC-PAY`: Pembayaran QR Klien (`Levy` & `QRIS` `[Purwarupa L1]`) | [diag_07_uc5_uc6_pembayaran.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_07_uc5_uc6_pembayaran.drawio) | `865×527 px` |
| 8 | `diag_08` | Peta Aliran Kriptografi & Verifikasi 5 Titik Tanda Tangan | [diag_08_peta_signature.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_08_peta_signature.drawio) | `866×521 px` |
| 9 | `diag_09` | Pipeline Pencatatan Asinkron `ezSign Core` (Gateway → TX-Worker → Besu → QrypScan) | [diag_09_pipeline_ke_blockchain.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_09_pipeline_ke_blockchain.drawio) | `905×519 px` |
| 10 | `diag_10` | Mekanisme Internal `HashiCorp Vault KMS` & `vault-ethereum` (`signMode`) | [diag_10_vault_kms_plugin_ethereum.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_10_vault_kms_plugin_ethereum.drawio) | `863×535 px` |
| 11 | `diag_11` | Arsitektur Internal 4 Lapis `Qrypta` (Identitas & Pembayaran QR) | [diag_11_arsitektur_qrypta.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_11_arsitektur_qrypta.drawio) | `865×535 px` |
| 12 | `diag_12` | Topologi Jaringan & Isolasi Keamanan `ezSign Core` (*Zero-Exposure*) | [diag_12_arsitektur_ezsign_core.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_12_arsitektur_ezsign_core.drawio) | `863×516 px` |
| 13 | `diag_13` | Konsensus `Hyperledger Besu QBFT` 6-Node & Smart Contract `EIP-1967` | [diag_13_besu_qbft_smart_contract.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_13_besu_qbft_smart_contract.drawio) | `863×535 px` |
| 14 | `diag_14` | Arsitektur Pengindeksan Event & Portal Audit `QrypScan` | [diag_14_arsitektur_qrypscan.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_14_arsitektur_qrypscan.drawio) | `866×513 px` |
| 15 | `diag_15` | Topologi Pengujian Berlapis (`L0–L4`, Chaos, & Black-Box Cloudflare) | [diag_15_topologi_pengujian.drawio](../revisi_pa1_rendra/diagrams_src/drawio/diag_15_topologi_pengujian.drawio) | `863×523 px` |

- Tautan Web `app.diagrams.net`: [DRAWIO_LINKS_15_DIAGRAM.md](../revisi_pa1_rendra/diagrams_src/DRAWIO_LINKS_15_DIAGRAM.md), [DRAWIO_LINKS_15_DIAGRAM.txt](../revisi_pa1_rendra/diagrams_src/DRAWIO_LINKS_15_DIAGRAM.txt), dan [DRAWIO_BUKA_SEMUA_15_DIAGRAM.html](../revisi_pa1_rendra/diagrams_src/DRAWIO_BUKA_SEMUA_15_DIAGRAM.html).

---

## 3. Bukti Verifikasi Build LaTeX & Keutuhan Berkas *Read-Only*

1. **Verifikasi SHA-256 Berkas ACC (`bab1.tex`–`bab3.tex`, `main_*.tex`, `config/*`, `formats/*`):**  
   Perintah `sha256sum -c /home/ganen/ezsign-core/docs/revisi_pa1_rendra/CHECKSUMS_READONLY_BAB1_BAB3.sha256` menghasilkan **`24/24 OK`** (`0 byte` modifikasi).
2. **Hasil Kompilasi LaTeX (`make clean && make progres && make progres-v2 && make buku`):**
   - `build/main_progres.pdf`: **56 halaman** (`4.947.369 bytes`), `0` error, `0` undefined/multiply-defined ref.
   - `build/main_progres_v2.pdf`: **68 halaman** (`4.964.664 bytes`), `0` error, `0` undefined/multiply-defined ref.
   - `build/main_buku.pdf`: **97 halaman** (`5.283.755 bytes`), `0` error, `0` undefined/multiply-defined ref.
3. **Inspeksi Visual:** Seluruh 15 PNG hasil render (`diagrams_a4/` + contoh `diagrams_16x9/`) dan 4 halaman contoh PDF buku hasil kompilasi (`hal. fisik 58, 76, 80, 83`) telah diperiksa secara visual untuk memastikan garis tajam, tipografi monokrom terbaca, serta bebas tumpang tindih.
4. **Kejujuran Status (*Honest Gaps* Tetap Dipertahankan):**
   - Pembayaran QR (`Levy` & `QRIS IDRT`) berstatus `[Purwarupa L1]` (integrasi PJP & RKUD dituntaskan di `PA2-1`).
   - Liveness wajah tetap `[Simulasi / Demo]` (`LIVENESS_MODE="simulated"`).
   - Uji fisik NFC `L4` & penyematan sertifikat `CSCA RI` resmi menunggu fase `PA2-2`/`PA2-3`.
