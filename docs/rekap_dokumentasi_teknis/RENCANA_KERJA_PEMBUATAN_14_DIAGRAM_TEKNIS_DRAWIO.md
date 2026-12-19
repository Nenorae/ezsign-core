# RENCANA KERJA: PEMBUATAN ULANG 14 DIAGRAM TEKNIS MONOKROM (`draw.io` via MCP `@drawio/mcp`)

**Mahasiswa:** Ganendra Wishnu Wardhana (**Rendra**) — NRP `2423600032`  
**Tanggal Pembuatan Rencana:** `2026-12-18`  
**Status Saat Ini:** 🟡 **Sedang Berjalan (Semua 14 Diagram Kelompok A, B, & C Selesai; Masuk Fase 4 — Export & Integrasi LaTeX)**  
**Dokumen Aturan Main & Blueprint Teknis:** [05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md](../docs/revisi_pa1_rendra/05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md)  
**Target Rekap Saat Selesai:** `docs/rekap_dokumentasi_teknis/REKAP_KERJA_14_DIAGRAM_TEKNIS_DRAWIO.md`

---

## 1. Tujuan & Mandat Teknis

Mengganti seluruh diagram hasil HTML/CSS (`generate_diagrams.mjs`) yang terkesan artifisial dan kurang teknis dengan **14 diagram rekayasa native `.drawio`** melalui MCP `@drawio/mcp`, mengikuti gaya monokrom Proposal Bab 3 ACC ([bab3.tex](/home/ganen/buku-pa-pens-latex/chapters/bab3.tex)) beserta aturan baku:

1. **Gaya Monokrom Akademik:** Kanvas `#FFFFFF`, garis `#111827`/`#374151`, latar aksen netral `#F3F4F6`, tanpa gradasi, tanpa shadow, tanpa warna pelangi/pill badge; status belum final (`[Purwarupa L1]`, `[Simulasi]`, `[Pending PA2]`) ditandai `dashed=1`.
2. **Judul Internal + Caption LaTeX:** Header judul tipis 1 baris di puncak kanvas (mengikuti `arsitektur_jaringan_qbft.png` dan `skema_keamanan_mitigasi_db.png` pada Bab 3) tanpa nomor ganda.
3. **Ringkas & Anti-Melebar:** Kanvas `740–880 × 360–540 px` (batas keras `920 × 600 px`) agar tercetak proporsional pada `width=0.85\textwidth` (`14.0 cm` di `format_buku.tex`, `15.5 cm` di `format_progres.tex`).
4. **Notasi Standar & Rumus Matematis Nyata:** UML Use Case (`umlActor`+`ellipse`), Sequence (`umlLifeline`), Flowchart (`rhombus`), Topology (`swimlane`+`cylinder3`), konektor `libavoid`/`elk`, serta penyematan rumus aktual (`4.1`–`4.6`).
5. **Integritas Berkas ACC (`READ-ONLY`):** `bab1.tex`–`bab3.tex`, `main_*.tex`, `config/*`, dan `formats/*` dijaga `0` byte perubahan sesuai [CHECKSUMS_READONLY_BAB1_BAB3.sha256](../docs/revisi_pa1_rendra/CHECKSUMS_READONLY_BAB1_BAB3.sha256).

---

## 2. Daftar Fase & Pelacakan Kemajuan

### Fase 0 — Penetapan Aturan Main & Blueprint Teknis
- [x] **0.1** Audit kesenjangan diagram lama vs aset Proposal Bab 3 ACC & spesifikasi LaTeX (`format_buku.tex`, `format_progres.tex`, `formatting.tex`).
- [x] **0.2** Penulisan aturan baku lengkap & blueprint 14 diagram di [05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md](../docs/revisi_pa1_rendra/05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md).
- [x] **0.3** Pemasangan & smoke test MCP `@drawio/mcp` (`DRAWIO_BROWSER=off`) pada Antigravity CLI (`agy`).

### Fase 1 — Kelompok A: Batas Lingkup & Use Case (2 Diagram)
- [x] **1.1** `diag_01`: `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_01_batas_lingkup.drawio` + link `app.diagrams.net`
- [x] **1.2** `diag_02`: `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_02_use_case_qrypta.drawio` + link `app.diagrams.net`

### Fase 2 — Kelompok B: Alur Protokol, Use Case Modular, & Peta Kriptografi (6 Diagram)
- [x] **2.1** `diag_03`: `diag_03_uc1a_icao9303.drawio` (Activity/Flowchart + rumus check digit mod-10 & `K_seed`/`PACE-GM`)
- [x] **2.2** `diag_04`: `diag_04_uc1b_wallet_btid.drawio` (UML Sequence + rumus `EIP-712`)
- [x] **2.3** `diag_05`: `diag_05_uc2_consent_merchant.drawio` (UML Sequence Dynamic QR 45s + Consent)
- [x] **2.4** `diag_06`: `diag_06_uc3_revoke_outbox.drawio` (Decision Flowchart Online vs Hive Outbox `EIP-191`)
- [x] **2.5** `diag_07`: `diag_07_uc5_uc6_pembayaran.drawio` (UML Sequence Levy & QRIS `[Purwarupa L1]` + `CRC16-CCITT`)
- [x] **2.6** `diag_08`: `diag_08_peta_signature.drawio` (Cryptographic Flow 5 Titik Tanda Tangan + rumus)

### Fase 3 — Kelompok C: Pipeline Blockchain, Arsitektur Subsistem, & Topologi Pengujian (6 Diagram)
- [x] **3.1** `diag_09`: `diag_09_pipeline_ke_blockchain.drawio` (Pipeline 7 Tahap + `GapResolver` + rumus `HMAC` & `ecrecover`)
- [x] **3.2** `diag_10`: `diag_10_arsitektur_qrypta.drawio` (Arsitektur 4 Lapis `Qrypta`)
- [x] **3.3** `diag_11`: `diag_11_arsitektur_ezsign_core.drawio` (Topologi Keamanan `ezSign Core` Zero-Exposure Origin)
- [x] **3.4** `diag_12`: `diag_12_besu_qbft_smart_contract.drawio` (Besu QBFT 6-Node + Proxy `EIP-1967` + rumus kuorum `N=6, F=1, Q_min=4`)
- [x] **3.5** `diag_13`: `diag_13_arsitektur_qrypscan.drawio` (Pipeline Indexer + TimescaleDB + GraphQL/Next.js)
- [x] **3.6** `diag_14`: `diag_14_topologi_pengujian.drawio` (Topologi Pengujian Berlapis `L0–L4` & Black-Box Cloudflare)

### Fase 4 — Export PDF/PNG, Integrasi LaTeX (`bab4.tex`), & Penutupan Dokumentasi
- [ ] **4.1** Export 14 diagram `.drawio` via `app.diagrams.net` / VS Code *Draw.io Integration* menjadi PDF vektor (& PNG 300 DPI) ke `/home/ganen/buku-pa-pens-latex/assets/pa1_modular/`.
- [ ] **4.2** Perbarui [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex) (`width=0.85\textwidth`, tambah persamaan bernomor `(4.1)`–`(4.6)` & `diag_14`).
- [ ] **4.3** Uji kompilasi `make progres`, `make progres-v2`, `make buku` (`0` error) + inspeksi halaman + audit `sha256sum -c CHECKSUMS_READONLY_BAB1_BAB3.sha256` (`24/24 OK`).
- [ ] **4.4** Tulis `REKAP_KERJA_14_DIAGRAM_TEKNIS_DRAWIO.md` di `docs/rekap_dokumentasi_teknis/`, pindahkan rencana ini dari `todo/`, dan perbarui indeks `todo/README.md` + `docs/README.md`.
