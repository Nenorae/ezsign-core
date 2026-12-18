# Paket Dokumentasi & Diagram Modular Revisi Progres PA 1 (`Qrypta` × `ezSign Core`)

**Mahasiswa:** Ganendra Wishnu Wardhana (**Rendra**) — NRP `2423600032`  
**Judul PA:** *Qrypta: Inovasi Dompet Digital QR-Blockchain untuk Inklusi Keuangan Terdesentralisasi yang Aman Menuju Indonesia Berdaya Saing Global*  
**Tanggal Penyusunan:** `2026-12-18`  
**Rujukan Rencana (Arsip Tuntas):** [RENCANA_REVISI_DOKUMENTASI_DAN_DIAGRAM_PROGRES_PA1.md](../rekap_dokumentasi_teknis/RENCANA_REVISI_DOKUMENTASI_DAN_DIAGRAM_PROGRES_PA1.md)  
**Rekap Pekerjaan:** [REKAP_KERJA_REVISI_PROGRES_PA1.md](../rekap_dokumentasi_teknis/REKAP_KERJA_REVISI_PROGRES_PA1.md)

---

## 1. Tujuan & Prinsip Revisi (*Zero Fake-Pass*)

Paket dokumentasi khusus ini disusun untuk menjawab seluruh poin revisi Dosen Pembimbing (`2026-12-18`) secara terstruktur, jujur, dan siap dipakai baik pada **Laporan Progres PA 1** (`/home/ganen/buku-pa-pens-latex/chapters/bab4.tex` & `bab5.tex`) maupun **Slide Presentasi Sidang Progres PA 1**:

1. **Batas Lingkup Tegas (`Qrypta` vs `ezSign Core`):** Memisahkan dengan jelas mana komponen yang dirancang & dikembangkan oleh **Rendra** pada aplikasi klien **`Qrypta`** (modul **Verifikasi Data Identitas** & purwarupa **Pembayaran Klien**), serta mana infrastruktur backend, blockchain, dan explorer yang dikerjakan tim **`ezSign`** (`ezsign-core`, `besu`, `qrypscan`) yang dipahami serta diintegrasikan oleh `Qrypta`.
2. **13 Diagram Modular Ringkas (Bukan Diagram Raksasa):** Setiap diagram hanya membahas **1 topik, 1 use case, atau 1 subsistem** (~5–9 node atau 6–8 langkah bernomor) dalam dua varian:
   - **Varian LaTeX A4 (`diagrams_a4/*.pdf` + `.png`):** Tanpa judul internal (menghindari duplikasi dengan `\caption{}` otomatis LaTeX), dirancang terbaca jelas pada lebar teks terkecil `14.0 cm` (`main_buku.tex`).
   - **Varian Slide `16:9` (`diagrams_16x9/*.png`):** Resolusi tinggi `3840 × 2160 px` (`16:9`), dilengkapi header ringkas & badge batas lingkup untuk presentasi.
3. **Kejujuran Teknis (*Zero Fake-Pass*):**
   - **Identitas Digital (`Qrypta`):** Tuntas pada level `L0`/`L1`/APK Produksi (`309/309` unit & widget test, `13/13` `reality_guard.sh`, `7/7` `check_apk_release.sh`, serta verifikasi live oracle `verify_web3_signature.js` `9/9` terhadap transaksi Besu `#2294` & `#2295`). Uji fisik NFC perangkat keras (`L4` 29 skenario) dan drop-in sertifikat **CSCA RI** resmi dijadwalkan pada PA 2.
   - **Pembayaran (`Levy` & `QRIS IDRT`):** Baru selesai pada level **purwarupa klien `Qrypta`** (*parser EMVCo QRIS TLV + CRC16 di `Isolate`, lookup `/merchants/resolve`, transaksi ERC-20 `GoldToken` IDRT dengan `WalletNonceManager` & `TxStateMachine`, dan log audit EIP-712*). Skema bisnis *settlement* final, integrasi gateway/PJP, serta sinkronisasi kontrak/API pembayaran **belum didiskusikan dan belum difinalisasi bersama tim `ezSign`** — dan ditetapkan sebagai **agenda prioritas utama PA 2 (`PA2-1`)**.
   - **Liveness Biometrik Wajah:** Tetap berstatus **`SIMULASI / DEMO`** (`LIVENESS_MODE="simulated"`, `verified: false`) sesuai Golden Rule R4.
4. **Kepatuhan Dokumen ACC (`READ-ONLY`):** Berkas `bab1.tex`, `bab2.tex`, `bab3.tex`, `main_*.tex`, `config/*`, dan `formats/*` di `/home/ganen/buku-pa-pens-latex` dikunci SHA-256 pada [CHECKSUMS_READONLY_BAB1_BAB3.sha256](./CHECKSUMS_READONLY_BAB1_BAB3.sha256) dan dijaga **0 byte perubahan**.

---

## 2. Daftar Dokumen Modular di Direktori Ini

| Berkas | Fase Terkait | Ringkasan Isi |
| :--- | :---: | :--- |
| [CHECKSUMS_READONLY_BAB1_BAB3.sha256](./CHECKSUMS_READONLY_BAB1_BAB3.sha256) | Fase 0 & 6 | Kunci SHA-256 berkas ACC (`bab1.tex`–`bab3.tex`, `main_*.tex`, `config/*`, `formats/*`). |
| [01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md](./01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md) | Fase 0 | Matriks batas lingkup `Qrypta` (Rendra) vs `ezSign`/`Besu`/`QrypScan`, titik serah-terima API & kripto, dan tabel rekonsiliasi Bab 3 ACC → realisasi Desember 2026. |
| [02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md](./02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md) | Fase 1 | Referensi teknis terverifikasi kode aktual: Protokol e-Paspor **ICAO Doc 9303** (Non-QR) vs peran QR, peta **5 tanda tangan kriptografis**, dan **kamus library lengkap** beserta versinya. |
| [03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md](./03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md) | Fase 3 & 4 | Data progres faktual PA 1 + **manfaat teknis & pengguna**, bukti kesiapan infrastruktur pendukung, tabel **Honest Gaps**, serta **6 Paket Kerja Rencana PA 2 (`PA2-1`–`PA2-6`)**, jadwal, dan matriks risiko. |
| [04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md](./04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md) | Fase 5 | Naskah dan struktur **16 Slide Presentasi** (*1 diagram modular = 1 slide*), lengkap dengan poin penyampaian lisan & simulasi Tanya–Jawab kritis Dospem/Penguji. |
| `diagrams_src/generate_diagrams.mjs` | Fase 2 | Generator HTML/SVG → Chrome Headless (PDF vektor A4 & PNG `16:9`) untuk ke-13 diagram modular. |
| `diagrams_a4/` & `diagrams_16x9/` | Fase 2 | Hasil render 13 diagram modular varian cetak A4 dan varian slide `16:9`. |

---

## 3. Peta 13 Diagram Modular

| Kode | Kelompok | Judul Diagram | Varian A4 (`diagrams_a4/`) | Varian Slide (`diagrams_16x9/`) |
| :--- | :---: | :--- | :--- | :--- |
| **`diag_01`** | A | Peta Batas Lingkup Sistem (`Qrypta` vs `ezSign` vs `Besu/QrypScan`) | `diag_01_batas_lingkup_a4.pdf` | `diag_01_batas_lingkup_16x9.png` |
| **`diag_02`** | A | Use Case Diagram Fokus Aplikasi `Qrypta` | `diag_02_use_case_qrypta_a4.pdf` | `diag_02_use_case_qrypta_16x9.png` |
| **`diag_03`** | B | `UC-1A`: Protokol Pembacaan & Validasi e-Paspor (ICAO Doc 9303) | `diag_03_uc1a_icao9303_a4.pdf` | `diag_03_uc1a_icao9303_16x9.png` |
| **`diag_04`** | B | `UC-1B`: Penerbitan Wallet Non-Custodial, BTID, & Log Awal | `diag_04_uc1b_wallet_btid_a4.pdf` | `diag_04_uc1b_wallet_btid_16x9.png` |
| **`diag_05`** | B | `UC-2`: Berbagi Identitas Selektif ke Merchant (`Dynamic QR` & `Consent`) | `diag_05_uc2_consent_merchant_a4.pdf` | `diag_05_uc2_consent_merchant_16x9.png` |
| **`diag_06`** | B | `UC-3`: Pencabutan Akses (`Revoke`) & Ketahanan Offline (`Outbox EIP-191`) | `diag_06_uc3_revoke_outbox_a4.pdf` | `diag_06_uc3_revoke_outbox_16x9.png` |
| **`diag_07`** | B | `UC-5 & UC-6`: Alur Pembayaran Klien `Qrypta` (Levy & QRIS — Purwarupa PA 1) | `diag_07_uc5_uc6_pembayaran_a4.pdf` | `diag_07_uc5_uc6_pembayaran_16x9.png` |
| **`diag_08`** | B | Peta Tanda Tangan Kriptografis (*Who Signs What & How*) | `diag_08_peta_signature_a4.pdf` | `diag_08_peta_signature_16x9.png` |
| **`diag_09`** | C | Bagaimana Payload `Qrypta` Masuk ke Blockchain (`ezSign` Pipeline) | `diag_09_pipeline_ke_blockchain_a4.pdf` | `diag_09_pipeline_ke_blockchain_16x9.png` |
| **`diag_10`** | C | Arsitektur Internal Aplikasi `Qrypta` (Lingkup Rendra) | `diag_10_arsitektur_qrypta_a4.pdf` | `diag_10_arsitektur_qrypta_16x9.png` |
| **`diag_11`** | C | Arsitektur Internal `ezSign Core` (Backend Partner) | `diag_11_arsitektur_ezsign_core_a4.pdf` | `diag_11_arsitektur_ezsign_core_16x9.png` |
| **`diag_12`** | C | Cara Kerja Blockchain Besu QBFT 6-Node & Smart Contract EIP-1967 | `diag_12_besu_qbft_smart_contract_a4.pdf` | `diag_12_besu_qbft_smart_contract_16x9.png` |
| **`diag_13`** | C | Arsitektur `QrypScan` & TimescaleDB (`UC-4` Audit & Monitoring) | `diag_13_arsitektur_qrypscan_a4.pdf` | `diag_13_arsitektur_qrypscan_16x9.png` |
