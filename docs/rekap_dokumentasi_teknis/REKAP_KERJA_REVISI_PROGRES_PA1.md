# Rekap Kerja: Revisi Dokumentasi, 13 Diagram Modular, & Pembaruan Progres PA 1 (`Qrypta` × `ezSign Core`)

**Dokumen Rujukan Rencana:** [RENCANA_REVISI_DOKUMENTASI_DAN_DIAGRAM_PROGRES_PA1.md](./RENCANA_REVISI_DOKUMENTASI_DAN_DIAGRAM_PROGRES_PA1.md)  
**Mahasiswa:** Ganendra Wishnu Wardhana (**Rendra**) — NRP `2423600032`  
**Repositori Terdampak:** `/home/ganen/ezsign-core` & `/home/ganen/buku-pa-pens-latex` *(dengan verifikasi sumber kode langsung pada `/home/ganen/qrypta`, `/home/ganen/besu`, dan `/home/ganen/qrypscan`)*  
**Tanggal Eksekusi & Verifikasi:** `2026-12-18`  
**Status Keseluruhan:** ✅ **SELESAI 100% (Fase 0–6 Tuntas, Zero Fake-Pass)**

---

## 1. Ringkasan Eksekutif Penyelesaian (Fase 0–6)

Seluruh paket dokumentasi, diagram modular, materi presentasi, serta pembaruan `bab4.tex` dan `bab5.tex` untuk merespons revisi Dosen Pembimbing (`2026-12-18`) telah dikerjakan lengkap sesuai standar **Zero Fake-Pass**:

| Fase | Ruang Lingkup Pekerjaan | Output & Lokasi Artefak | Status |
| :---: | :--- | :--- | :---: |
| **Fase 0** | Penguncian SHA-256 `bab1`–`bab3` (`READ-ONLY`), batas lingkup tegas (`Qrypta` vs `ezSign`), rekonsiliasi Bab 3 ACC → realisasi aktual Des 2026, & template generator diagram | • [CHECKSUMS_READONLY_BAB1_BAB3.sha256](../revisi_pa1_rendra/CHECKSUMS_READONLY_BAB1_BAB3.sha256)<br>• [01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md](../revisi_pa1_rendra/01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md) | ✅ **Selesai** |
| **Fase 1** | Paket referensi teknis terverifikasi kode aktual: Protokol e-Paspor **ICAO Doc 9303** (non-QR) vs QR, Peta 5 Tanda Tangan (*Who Signs What*), & Kamus Library dengan versi aktual (`pubspec.lock`, `build.gradle.kts`, `package.json`) | • [02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md](../revisi_pa1_rendra/02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md) | ✅ **Selesai** |
| **Fase 2** | Generator & render **13 Diagram Modular Ringkas** dalam 2 varian: **A4 PDF vektor** (`140 mm` tanpa judul ganda) & **Slide `16:9` PNG (`3840 × 2160 px`)** + inspeksi visual satu per satu | • [generate_diagrams.mjs](../revisi_pa1_rendra/diagrams_src/generate_diagrams.mjs)<br>• `docs/revisi_pa1_rendra/diagrams_a4/*.{pdf,png}` (13×2)<br>• `docs/revisi_pa1_rendra/diagrams_16x9/*.png` (13)<br>• `/home/ganen/buku-pa-pens-latex/assets/pa1_modular/*.pdf` (13) | ✅ **Selesai** |
| **Fase 3** | Data progres PA 1 (`Qrypta`) + **manfaat teknis & pengguna**, bukti kesiapan infrastruktur (`ezSign Core` × `Besu` × `QrypScan`), & **Evaluasi Jujur (*Honest Gaps*)** | • [03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md](../revisi_pa1_rendra/03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md) (§1–§3) | ✅ **Selesai** |
| **Fase 4** | Rencana PA 2 terstruktur (**`PA2-1` s.d. `PA2-6`**, diawali koordinasi & finalisasi arsitektur pembayaran bersama tim `ezSign`), jadwal 16 minggu, & matriks risiko | • [03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md](../revisi_pa1_rendra/03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md) (§4) | ✅ **Selesai** |
| **Fase 5** | Pembaruan `bab4.tex` & `bab5.tex` (depth `\subsection`, format `tblr`/`longtblr`), Panduan Slide (~16 slide, 1 diagram = 1 slide + Q&A), serta kompilasi & inspeksi PDF (`make progres`, `make progres-v2`, `make buku`) | • `/home/ganen/buku-pa-pens-latex/chapters/bab4.tex`<br>• `/home/ganen/buku-pa-pens-latex/chapters/bab5.tex`<br>• [04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md](../revisi_pa1_rendra/04_PANDUAN_SLIDE_PRESENTASI_PROGRES_PA1.md) | ✅ **Selesai** |
| **Fase 6** | Audit SHA-256 `bab1`–`bab3` (`24/24 OK`), audit konsistensi klaim *Zero Fake-Pass*, arsip rencana dari `todo/`, & pembaruan indeks `todo/README.md` + `docs/README.md` | • Dokumen rekap ini & indeks di [README.md](../revisi_pa1_rendra/README.md) | ✅ **Selesai** |

---

## 2. Bukti Verifikasi Nyata (`2026-12-18`, Tanpa Fake-Pass)

### 2.1 Verifikasi Kode Sumber & Pengujian Otomatis Langsung
Seluruh angka yang dikutip pada dokumentasi markdown dan naskah LaTeX telah dijalankan dan diverifikasi ulang secara langsung pada `2026-12-18`:
1. **`/home/ganen/qrypta`:**
   - `bash tools/reality_guard.sh` → **`13/13 [PASS]`** (`🎉 [REALITY GUARD HIJAU]`, exit `0`).
   - `flutter test --reporter=compact` → **`309/309` lulus** (`0` failed, `0` skipped — naik dari `305` pada laporan `16 Des` setelah penambahan telemetri QA pada `17 Des`).
   - `flutter analyze --no-fatal-infos` → **`0` error** (`143` issues bertipe `info`/`warning` pra-existing dicatat jujur).
   - `./tools/check_apk_release.sh build/app/outputs/flutter-apk/app-release.apk` → **`7/7 [PASS]`** pada APK produksi (`107 MiB` / `112 MB`, built `2026-12-17 02:15`, SHA-256 `cf17428c8258061eed5dc0fb521e9490fdcddc03beba5d35bc8782b174be3b0c`).
   - Versi dependensi terverifikasi dari `pubspec.lock` & `android/app/build.gradle.kts` (`wallet 0.0.13`, `web3dart 2.7.3`, `pointycastle 3.9.1`, `crypto 3.0.8`, `nfc_manager 4.4.0`, `camera 0.12.2`, `google_mlkit_text_recognition 1.0.2`, `jp2-android 1.1.0`, `qr_flutter 4.1.0`, `mobile_scanner 7.5.0`, `flutter_secure_storage 9.2.4`, `local_auth 2.3.0`, `hive_ce 2.23.3`, `flutter_riverpod 2.6.1`).
2. **`/home/ganen/ezsign-core` & Infrastruktur Mitra:**
   - `npm run test:unit` (`node --test tests/unit/*.test.js`) → **`13/13` passing** (`~925 ms`).
   - `npm run test:contracts` (`npx hardhat test`) → **`107/107` passing** (`7s`).
   - Data integrasi, beban campuran `1.000/1.000`, chaos `13/13`, database `6/6`, dan eksternal Cloudflare `69/69` bersumber langsung dari artefak JSON `2026-12-15` di `tests/internal/results/` dan `test-e2e-brutal-external/results_post_ab/`.
   - Verifikasi konfigurasi aktual: `Hyperledger Besu 26.8.1` (`6` validator `node0`–`node5`, `blockperiodseconds: 10`), `WALLET_POOL` `10` akun di `.env`, dan `GoldToken` (`IDRT`) di `0x338F940F4231662Dd9a689DdC4691450de932Be5`.

### 2.2 Verifikasi Kompilasi LaTeX & Keutuhan Berkas ACC (`READ-ONLY`)
Setelah penyuntingan akhir `chapters/bab4.tex` dan `chapters/bab5.tex` di `/home/ganen/buku-pa-pens-latex`:
1. **`make progres`:** Exit code `0`, output `build/main_progres.pdf` (**55 halaman**), **`0` error / `0` warning / `0` undefined reference**, salinan di `output/progres/Progres_PA_Ganendra_Wishnu_Wardhana_2423600032_20261218_022533.pdf`.
2. **`make progres-v2`:** Exit code `0`, output `build/main_progres_v2.pdf` (**66 halaman**), **`0` error / `0` warning / `0` undefined reference**, salinan di `output/progres_v2/Progres_PA_V2_Ganendra_Wishnu_Wardhana_2423600032_20261218_022546.pdf`.
3. **`make buku` (uji lebar cetak tersempit `14,0 cm`):** Exit code `0`, output `build/main_buku.pdf` (**93 halaman**), **`0` error / `0` warning / `0` undefined reference**, salinan di `output/buku/Buku_PA_Ganendra_Wishnu_Wardhana_2423600032_20261218_022558.pdf`.
4. **Verifikasi Checksum Berkas `READ-ONLY` (`sha256sum -c CHECKSUMS_READONLY_BAB1_BAB3.sha256`):**
   - **24 / 24 berkas `OK`** (`bab1.tex`, `bab2.tex`, `bab3.tex`, seluruh `main_*.tex`, `config/*`, dan `formats/*` terverifikasi **0 byte perubahan**).

### 2.3 Inspeksi Visual Diagram & Halaman PDF
- Ke-13 diagram modular (`diagrams_a4/*.png` & `diagrams_16x9/*.png`) diinspeksi langsung secara visual: diperbaiki hingga bebas *overflow* horizontal/vertikal, bebas ikon emoji yang hilang (*fallback* SVG vektor), bebas pemenggalan kata janggal (`diag_13`), memiliki konektor aliran antar-baris yang tegas, serta bebas *clipping* pada rasio `16:9`.
- Halaman hasil render `pdftoppm -png -r 150` dari `main_progres_v2.pdf` (Bab 4 & Bab 5) diinspeksi visual dan dipastikan tabel `longtblr`/`tblr` maupun gambar PDF vektor terbaca rapi di dalam batas margin.

---

## 3. Audit Kejujuran (*Zero Fake-Pass*)

1. **Status Pembayaran:** Dinyatakan secara eksplisit pada `diag_01`, `diag_02`, `diag_07`, `diag_08`, `bab4.tex`, `bab5.tex`, dan dokumen pendukung bahwa **modul pembayaran (`Levy` & `QRIS IDRT`) baru selesai pada level purwarupa klien `Qrypta` (`L1`) dan belum didiskusikan maupun difinalisasi arsitektur settlement/bisnisnya dengan tim `ezSign`**, serta ditempatkan sebagai **`PA2-1` (Prioritas Utama)**.
2. **Liveness Wajah:** Konsisten berlabel **`SIMULASI / DEMO`** (`LIVENESS_MODE="simulated"`, `verified: false`).
3. **Sertifikat CSCA RI & Uji Fisik `L4`:** Dicatat jujur berstatus `UNVERIFIED_NO_TRUST_ANCHOR` (karena berkas `.pem`/`.der` resmi Ditjen Imigrasi RI belum ada di disk) dan `PENDING HARDWARE` (`29` skenario `L4` menunggu perangkat fisik NFC + e-Paspor RI pada PA 2).
4. **HSTS & IPv6:** Dicatat jujur menunggu aktivasi manual di Cloudflare Dashboard `nenorae.my.id` (`PA2-4`) dan pengujian pada koneksi dual-stack IPv6.
