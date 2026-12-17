# RENCANA KERJA: PEMBENTUKAN BANK DATA EMPIRIS, TABEL, GRAFIK, & DIAGRAM SISTEM LENGKAP (`ezsign-core` v2)

**Cakupan Sistem:** `ezsign-core` (`smartcontract/`, `shared/`, `middleware/`, `tx-worker/`, `scripts/`) × Infrastruktur Runtime (`Besu 6-Node QBFT`, `HashiCorp Vault KMS`, `RabbitMQ`, `Redis`, `TimescaleDB PostgreSQL 16`, `Cloudflare Tunnel`) × Integrasi Hilir (`qrypscan` & `qrypta`) × Integrasi Penulisan LaTeX (`/home/ganen/buku-pa-pens-latex`)  
**Tanggal Penyusunan:** `2026-12-16` *(diperbarui dengan penyesuaian template LaTeX PENS & batasan Bab 1–3 ACC)*  
**Status Saat Ini:** ⬜ **Rencana Kerja Disetujui untuk Antrean (`todo/`) — Belum Dieksekusi**  
**Keterkaitan Dokumen Lain:** Mengembangkan & merinci bagian **Fase 4 / Fase E (Tahap 5)** pada [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](./RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md#L366-L374) agar tidak hanya mencakup uji eksternal/internal, tetapi memotret **keseluruhan siklus hidup sistem (Dibuat, Dijalankan, & Diuji)** berbasis fakta kuantitatif, bukan sekadar label `PASS/LULUS`, serta langsung siap masuk ke **Sidang Progres 1** dan **Buku Tugas Akhir (Bab 4 & Bab 5)** di [buku-pa-pens-latex](/home/ganen/buku-pa-pens-latex).

---

## 1. Latar Belakang, Tujuan, & Prinsip Baku

### 1.1 Masalah yang Diselesaikan Rencana Ini
1. **Kesenjangan Era Dataset:** Bank data CSV di [data_hasil_uji_csv/](../data_hasil_uji_csv/) dan [docs/data_pengujian/](../docs/data_pengujian/) berasal dari pengujian baseline Bab 3 (`4–5 November 2026`, mode lokal `block_time = 2.0s`, 92 test kontrak, sebelum `GoldToken`, `ProxyAdmin`, `shared/piiGuard.js`, `GapResolver` v2, rate-limiter `HTTP 429`, `tests/unit/`, `tests/internal/`, dan `test-e2e-brutal-external/` via Cloudflare `*.nenorae.my.id`).
2. **Kebutuhan Data Kuantitatif Penuh (Anti "Pass-Pass"):** Laporan, presentasi, maupun dokumentasi teknis membutuhkan **angka empiris terukur** di seluruh tiga dimensi:
   - **Bagaimana Sistem Dibuat:** Komposisi baris kode (LOC), dependensi, ukuran bytecode vs batas EIP-170 (`24,576 B`), desain ABI & penyimpanan, rute API, tabel skema basis data, serta aturan validasi.
   - **Bagaimana Sistem Dijalankan:** Urutan boot 7-layanan ([ezsign-ctl.sh](../ezsign-ctl.sh)), topologi port & eksposur Cloudflare Tunnel, alokasi *connection pool* (`43/100`), parameter gas/nonce/heartbeat/cron, dan alur transaksi asinkron.
   - **Bagaimana Sistem Diuji:** Cakupan & *code coverage* unit test Node.js + Solidity (termasuk fungsi/cabang yang belum tercakup), konsumsi gas riil per metode kontrak, kurva *throughput* & *mempool drain* beban campuran `1.000` transaksi, latensi persentil (`min/p50/avg/p95/p99/max/jitter`) lintas protokol (HTTP Web2, EIP-712 Web3, WebSocket, Besu RPC, GraphQL), *rate-limit burst*, matriks penutupan port, dan pemulihan *chaos engineering*.
3. **Pemisahan Arsip Lama vs Dataset Kanonikal Baru:** Berkas baseline Bab 3 di [data_hasil_uji_csv/](../data_hasil_uji_csv/) dan [docs/data_pengujian/](../docs/data_pengujian/) **tidak ditimpa/dihapus**, melainkan tetap dipertahankan sebagai pembanding historis era November 2026. Dataset dan visualisasi baru ditempatkan pada struktur baru `docs/data_pengujian_v2/` (terlacak Git) dengan struktur paralel setara `data_hasil_uji_csv/`.

### 1.2 Aturan Baku (*Zero Fake-Pass & Zero Fabrication*)
1. **Dilarang Mengarang atau Menginterpolasi Angka:** Seluruh baris CSV wajib diekstrak secara programatik dari:
   - Inspeksi statis & artefak kompilasi nyata (`smartcontract/artifacts/`, `package.json`, source AST/regex).
   - Output eksekusi nyata unit test & coverage (`node --test --experimental-test-coverage`, `REPORT_GAS=true npx hardhat test`, `npx hardhat coverage`).
   - Output JSON/log nyata pengujian internal & eksternal (`tests/internal/results/`, `test-e2e-brutal-external/results_post_ab/` atau run baru saat kluster aktif) serta kueri status infrastruktur langsung (`audit_connection_pools.js`, `monitor_database_health.js`, Besu JSON-RPC).
2. **Transparansi Keterbatasan & Celah (*Honest Gap Reporting*):**
   - Celah *unit test* (mis. 5 fungsi 0% hit pada `EzSignLoggingLogicV1.sol` atau modul Node yang hanya diuji via integrasi) dicatat eksplisit pada CSV & tabel cakupan.
   - Keterbatasan infrastruktur luar (mis. status `IPv6 ENETUNREACH` dari VM tanpa rute IPv6, atau `hsts=missing` bila belum diaktifkan di Cloudflare Dashboard) wajib dicatat apa adanya (`SKIP/UNVERIFIED` / `MISSING`), dilarang diubah menjadi `PASS`.
3. **Pemisahan Konteks Timestamp & Lingkungan:** Setiap berkas CSV dan ringkasan JSON wajib menyertakan metadata `era` / `source_run` agar data November 2026 dan Desember 2026 tidak pernah tercampur dalam satu agregasi grafik tanpa label pembeda.
4. **Kesesuaian Tooling Host:** Lingkungan Linux pada VM target telah memiliki `Python 3` (`pandas 3.1.0`, `numpy 2.5.4`, `matplotlib 3.11.2`, `seaborn 0.13.2`, `nbformat 5.11.1`), `/usr/bin/google-chrome`, `/usr/bin/pdftoppm`, `Node.js v22.22.1`, dan `Hardhat v2.29.1` (tanpa `scipy`, `mmdc`, maupun `graphviz dot`). Seluruh skrip generator wajib bergantung **hanya** pada pustaka dan biner yang terverifikasi tersedia.

### 1.3 Batasan Baku Penulisan Template LaTeX (`/home/ganen/buku-pa-pens-latex`)
1. **Bab 1 s.d. Bab 3 DILARANG DIUBAH (`READ-ONLY`):** Berkas [bab1.tex](/home/ganen/buku-pa-pens-latex/chapters/bab1.tex), [bab2.tex](/home/ganen/buku-pa-pens-latex/chapters/bab2.tex), dan [bab3.tex](/home/ganen/buku-pa-pens-latex/chapters/bab3.tex) (beserta `main_*.tex`, `config/*`, dan `formats/*`) **sudah ACC dosen dan bersifat final**. Seluruh pembaruan implementasi, eksperimen, grafik, tabel, kesimpulan, dan rencana lanjutan **HANYA boleh dituangkan pada [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex) dan [bab5.tex](/home/ganen/buku-pa-pens-latex/chapters/bab5.tex)** (serta berkas aset gambar/tabel pendukung yang dipanggil dari kedua bab tersebut, dan opsional [lampiran.tex](/home/ganen/buku-pa-pens-latex/pages/lampiran.tex) bila dibutuhkan khusus Buku PA Final).
2. **Jembatan Ilmiah Bab 3 ACC -> Realisasi Aktual (di Awal Bab 4):** Karena Bab 3 tidak boleh disentuh sementara implementasi mengalami penyempurnaan (mis. `MariaDB/PostgreSQL` -> `TimescaleDB PostgreSQL 16`, penambahan `HashiCorp Vault KMS` & `Redis 7`, `Cloudflare Tunnel`, Besu `26.8.1` dengan 6 simpul aktif QBFT, `blockperiodseconds = 10` saat hardening produksi, serta perluasan dari `500` ke `1.000` tx campuran + unit test `120` item), awal Bab 4 **wajib memuat subbab/tabel rekonsiliasi desain vs realisasi** agar perbedaan tersebut terbaca sebagai peningkatan rekayasa yang terukur, bukan kontradiksi dengan Bab 3.
3. **Kepatuhan Format `buku-pa-pens-latex`:**
   - **Satu Sumber untuk Progres & Buku PA:** [main_progres.tex](/home/ganen/buku-pa-pens-latex/main_progres.tex) (`oneside`, `\textwidth = 15.5 cm`, spasi `1.15`) dan [main_buku.tex](/home/ganen/buku-pa-pens-latex/main_buku.tex) (`twoside`, margin `4cm/3cm`, `\textwidth = 14.0 cm`, spasi `1.5`) meng-`\input` berkas `bab4.tex` & `bab5.tex` yang sama. Maka seluruh gambar/tabel di `bab4.tex` wajib nyaman dibaca pada lebar terkecil (`14.0 cm`, atau `0.85\textwidth = 11.9 cm`).
   - **Varian Gambar Cetak A4 vs Slide `16:9`:** Varian LaTeX **tidak boleh** menanam judul besar/badge slide di dalam gambar karena [formatting.tex](/home/ganen/buku-pa-pens-latex/config/formatting.tex#L85-L106) sudah mencetak caption otomatis *italic* (`Gambar 4.x` / `Tabel 4.x`). Buat dua varian: (a) **Varian LaTeX A4** (rasio cetak buku + PDF vektor/PNG 300 DPI tanpa judul internal), dan (b) **Varian Slide Progres 1 (`16:9`)** untuk PPT sidang.
   - **Format Tabel Wajib `tabularray` (`tblr` / `longtblr`):** Mengikuti `\SetTblrInner` di [formatting.tex](/home/ganen/buku-pa-pens-latex/config/formatting.tex#L109-L141) (`hlines, vlines`, `row{1}={bg=gray!20, font=\bfseries, halign=c}`, font `\small`, `rowhead=1`).
   - **Kedalaman Heading (`secnumdepth=2`):** Struktur `bab4.tex` & `bab5.tex` dibatasi hingga `\section` (`4.1`) dan `\subsection` (`4.1.1`) untuk penomoran Daftar Isi yang bersih (`\subsubsection` tidak bernomor).

---

## 2. Target Struktur Output Akhir

```text
ezsign-core/
├── scripts/
│   ├── collect_system_facts_v2.js          # Kolektor fakta Build + Runtime + Unit Test + Log Audit -> 17 CSV + master JSON
│   ├── render_diagrams_v2.mjs              # Opsional/pendamping: render file .mmd ke .svg/.png resolusi tinggi via Chrome headless
│   └── generate_visuals_v2.py              # Generator 8 grafik (300 DPI), tabel ringkasan, & notebook v2 (tanpa scipy)
└── docs/
    ├── data_pengujian_v2/                  # Bank data kanonikal terbaru (tracked di Git)
    │   ├── DATA_FAKTA_SISTEM_LENGKAP_V2.json
    │   ├── DATA_FAKTA_SISTEM_LENGKAP_V2.md
    │   ├── csv/                            # 17 berkas CSV granular (Pilar Dibuat, Dijalankan, & Diuji)
    │   │   ├── 01_arsitektur_komponen_loc.csv
    │   │   ├── 02_smartcontract_artefak_bytecode_gas.csv
    │   │   ├── 03_api_endpoint_dan_skema_db.csv
    │   │   ├── 04_runtime_topologi_port_dan_layanan.csv
    │   │   ├── 05_alokasi_pool_dan_storage_db.csv
    │   │   ├── 06_siklus_eksekusi_end_to_end_parameter.csv
    │   │   ├── 07_unit_test_node_detail.csv
    │   │   ├── 08_unit_test_smartcontract_coverage.csv
    │   │   ├── 09_smartcontract_method_gas_profile.csv
    │   │   ├── 10_internal_web2_dan_pii_audit.csv
    │   │   ├── 11_internal_mixed_load_1000tx_latensi.csv
    │   │   ├── 12_internal_mixed_load_mempool_timeseries.csv
    │   │   ├── 13_internal_chaos_dan_nonce_recovery.csv
    │   │   ├── 14_external_port_probe_dan_tls.csv
    │   │   ├── 15_external_serangan_kripto_dan_ratelimit.csv
    │   │   ├── 16_external_latensi_web2_web3_ws_graphql.csv
    │   │   └── 17_komparasi_historis_bab3_vs_des2026.csv
    │   ├── diagram/                        # 6 diagram arsitektur & alur (.mmd + .svg/.png)
    │   │   ├── diag_01_arsitektur_sistem_e2e.{mmd,png}
    │   │   ├── diag_02_arsitektur_smartcontract_eip1967.{mmd,png}
    │   │   ├── diag_03_urutan_boot_dan_lifecycle_daemon.{mmd,png}
    │   │   ├── diag_04_sequence_alur_web2_web3_qrypta.{mmd,png}
    │   │   ├── diag_05_state_machine_nonce_dan_error_recovery.{mmd,png}
    │   │   └── diag_06_piramida_pengujian_4_lapis.{mmd,png}
    │   ├── grafik/                         # 8 grafik empiris 300 DPI rasio 16:9 (untuk Slide Sidang Progres 1 / PPT)
    │   │   ├── grafik_01_komposisi_kode_dan_bytecode_eip170.png
    │   │   ├── grafik_02_runtime_pool_db_dan_kompresi_timescaledb.png
    │   │   ├── grafik_03_unit_test_coverage_node_dan_solidity.png
    │   │   ├── grafik_04_konsumsi_gas_smartcontract_per_fungsi.png
    │   │   ├── grafik_05_distribusi_latensi_lintas_protokol.png
    │   │   ├── grafik_06_kurva_drain_mempool_1000tx_campuran.png
    │   │   ├── grafik_07_ketahanan_keamanan_port_serangan_dan_ratelimit.png
    │   │   └── grafik_08_chaos_engineering_dan_nonce_drift_audit.png
    │   ├── latex/                          # Artifak khusus Buku PA & Laporan Progres (buku-pa-pens-latex)
    │   │   ├── figures/                    # Varian cetak A4 (.pdf/.png 300 DPI, tanpa judul ganda di dalam gambar)
    │   │   ├── tables/                     # Berkas .tex siap \input{} (format tblr / longtblr sesuai formatting.tex)
    │   │   └── BAB4_BAB5_BLUEPRINT.md      # Peta struktur subbab, grafik, & tabel untuk bab4.tex & bab5.tex
    │   └── Visualisasi_Sistem_Lengkap_V2.ipynb
    └── rekap_pengujian_brutal/
        └── REKAP_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md  # Dibuat saat penutupan Fase 6

└── (Target Integrasi di /home/ganen/buku-pa-pens-latex/ — HANYA Bab 4, Bab 5, & asetnya; Bab 1–3 READ-ONLY)
    ├── assets/v2/                          # Salinan figure/diagram varian A4 siap pakai \includegraphics
    ├── tables/v2/                          # Salinan tabel tblr/longtblr siap \input{} dari bab4.tex
    ├── chapters/bab4.tex                   # Diperbarui: implementasi aktual, eksperimen, grafik, & analisis lengkap
    └── chapters/bab5.tex                   # Diperbarui: kesimpulan progres berbasis angka & sisa rencana menuju PA final
```

---

## 3. Rencana Kerja Per Fase

### FASE 0: Persiapan Infrastruktur Data, Instrumentasi Skrip Uji, & Penyelarasan Target
**Tujuan:** Menyiapkan fondasi eksekusi agar seluruh data internal/eksternal/unit test terekam ke format terstruktur tanpa celah *stdout-only*.

1. **Verifikasi Kesiapan Ekosistem & Lingkungan Eksekusi:**
   - [ ] Jalankan `./ezsign-ctl.sh status` untuk memastikan 7 layanan (`TimescaleDB`, `RabbitMQ`, `Redis`, `Besu 6-node`, `Vault KMS unsealed`, `Middleware :3000`, `TX-Worker`) serta layanan `qrypscan` (`API :4000`, `Indexer`, `Frontend :3001`) dalam kondisi `UP` dan `syncLag === 0`.
   - [ ] Pastikan direktori target `docs/data_pengujian_v2/{csv,diagram,grafik}` dibuat tanpa memodifikasi `data_hasil_uji_csv/` maupun `docs/data_pengujian/`.
2. **Penambahan Output Terstruktur pada Skrip Uji yang Masih Berupa Teks:**
   - [ ] **Instrumentasi [tests/internal/05_db_hardening.js](../tests/internal/05_db_hardening.js):** Tambahkan penulisan berkas `tests/internal/results/05_db_hardening.json` di akhir eksekusi agar metrik aktual (alokasi pool `43/100`, ukuran backup raw/terenkripsi, SHA-256, jumlah baris terpulihkan `identity_mappings` & `audit_log_cache`, detail seluruh hypertable TimescaleDB `chunks`/`compressedChunks`/`totalBytes`/`compressionRatio`, dan status alert `CRITICAL`->bersih) tersimpan sebagai artifak mesin yang dapat diaudit ulang.
   - [ ] **Instrumentasi [tests/internal/02_mixed_load_and_race.js](../tests/internal/02_mixed_load_and_race.js):** Tambahkan ekspor JSON/CSV per-permintaan (`latencyMs`, `clientType`, `statusCode`, `correlationId`, `txHash`, `blockNumber`, `gasUsed`, `receiptStatus`) serta array `timeseries` per-interval polling ke `tests/internal/results/02_mixed_load_and_race.json` (saat ini baru mencetak ringkasan persentil di JSON dan log interval di `.log`).
3. **Konfigurasi Standar Gaya Visual, Skema Metadata, & Guardrail LaTeX:**
   - [ ] Tetapkan skema metadata standar pada `DATA_FAKTA_SISTEM_LENGKAP_V2.json`: `generated_at_utc`, `host`, `git_commit_sha`, `node_version`, `solc_version`, `besu_block_height_snapshot`, dan `source_artifacts`.
   - [ ] Tetapkan dua profil render pada `generate_visuals_v2.py`: profil **`slide_16x9`** (`300 DPI`, header judul lengkap untuk PPT Sidang Progres 1) dan profil **`latex_a4`** (rasio cetak buku untuk lebar `14.0 cm` / `0.85\textwidth`, tanpa judul/badge di dalam kanvas, font proporsional 10–11pt, ekspor `.pdf`/`.png` 300 DPI).
   - [ ] Verifikasi ketersediaan toolchain kompilasi LaTeX di `/home/ganen/buku-pa-pens-latex` (`which latexmk pdflatex bibtex`) dan catat hash SHA-256 baseline `chapters/bab1.tex`, `chapters/bab2.tex`, `chapters/bab3.tex` untuk membuktikan ketiganya tidak pernah disentuh hingga akhir Fase 6.

**Kriteria Kelulusan Fase 0:** Direktori `docs/data_pengujian_v2/` (termasuk `latex/{figures,tables}/`) siap, seluruh layanan aktif `UP`, skrip `02` dan `05` di `tests/internal/` lolos `node --check`, serta toolchain `latexmk`/`pdflatex` dan checksum *read-only* Bab 1–3 tercatat.

---

### FASE 1: Koleksi Data Empiris Pilar 1 — Bagaimana Sistem Ini Dibuat (*Build, Arsitektur, Kontrak, & Skema*)
**Tujuan:** Menghasilkan 3 berkas CSV faktual yang membedah anatomi kode sumber, kontrak pintar, API, dan basis data `ezsign-core`.

1. **Inspeksi Komposisi Kode Sumber & Dependensi (`01_arsitektur_komponen_loc.csv`):**
   - [ ] Hitung otomatis jumlah berkas, baris kode total (LOC), baris komentar vs logika efektif, dan dependensi langsung dari [package.json](../package.json) & [smartcontract/package.json](../smartcontract/package.json) untuk setiap domain: `shared/`, `middleware/`, `tx-worker/`, `smartcontract/contracts/`, `scripts/`, `tests/unit/`, `tests/internal/`, dan `test-e2e-brutal-external/`.
   - [ ] Kolom CSV: `layer`, `component_dir`, `file_name`, `language`, `loc_total`, `key_libraries`, `primary_responsibility`.
2. **Ekstraksi Artefak Smart Contract & Parameter Tata Kelola (`02_smartcontract_artefak_bytecode_gas.csv`):**
   - [ ] Baca seluruh file non-`.dbg.json` di `smartcontract/artifacts/contracts/`, hitung ukuran `init_bytecode_bytes` dan `runtime_bytecode_bytes` serta rasio terhadap batas EIP-170 (`24,576 bytes`).
   - [ ] Gabungkan dengan parameter tata kelola & alamat produksi dari [deployment-besu.json](../smartcontract/scripts/deployment-besu.json), [deployment-idrt-besu.json](../smartcontract/scripts/deployment-idrt-besu.json), serta konstanta kontrak (`solc 0.8.24`, `optimizer runs=200`, `evmVersion=paris`, `timelock=172800s`, `initialMaxBatchSize=50`, `ABSOLUTE_MAX_BATCH=200`, `SIGNATURE_DEADLINE_BUFFER=300s`, `MAX_EXPIRY_WINDOW=604800s`, `__gap[44]`).
   - [ ] Kolom CSV: `contract_name`, `category`, `sol_loc`, `init_bytes`, `runtime_bytes`, `eip170_limit_bytes`, `eip170_pct`, `deployed_address`, `chain_id`, `key_constants_or_guards`.
3. **Inventarisasi Permukaan API, Antrean, & Skema Basis Data (`03_api_endpoint_dan_skema_db.csv`):**
   - [ ] Parse rute HTTP/WebSocket dari [controller.js](../middleware/src/api/controller.js), [server.js](../middleware/src/api/server.js), dan [ws_handshake.js](../middleware/src/api/ws_handshake.js) (12 endpoint bisnis + alias `/api/v1/*`, `/health`, dan `/api/v1/ws/handshake`), lengkap dengan skema validasi, status HTTP sukses/tolak, dan mekanisme idempotensi/rate-limit.
   - [ ] Ekstrak daftar 7 tabel `ezsign.*` dari [database.js](../middleware/src/repository/database.js) (jumlah kolom, indeks, constraint `UNIQUE`, TTL), daftar 5 hypertable `public.*` QrypScan, daftar 2 antrean utama + DLX `ezsign.dlx` + 2 DLQ di RabbitMQ, serta daftar 18 key PII terlarang + regex 16-digit di [piiGuard.js](../shared/piiGuard.js).
   - [ ] Kolom CSV: `surface_type`, `identifier`, `schema_or_protocol`, `indexes_or_bindings`, `validation_and_guard_rules`, `ttl_or_retention`, `source_file`.

**Kriteria Kelulusan Fase 1:** Terbentuk `01_arsitektur_komponen_loc.csv`, `02_smartcontract_artefak_bytecode_gas.csv`, dan `03_api_endpoint_dan_skema_db.csv` dengan nilai 100% cocok terhadap sumber kode dan artefak `smartcontract/artifacts/`.

---

### FASE 2: Koleksi Data Empiris Pilar 2 — Bagaimana Sistem Ini Dijalankan (*Runtime, Orkestrasi, Topologi, & Pool*)
**Tujuan:** Mengkuantifikasi konfigurasi operasional nyata saat ekosistem hidup (boot sequence, binding port, pool DB, kompresi penyimpanan, dan parameter pipeline).

1. **Audit Spesifikasi Host Nyata, Topologi Layanan, Boot Sequence, & Port (`04_runtime_topologi_port_dan_layanan.csv`):**
   - [ ] Kumpulkan spesifikasi aktual mesin penguji (`ganen-vm`: CPU cores/model via `lscpu`, total RAM via `free -h`, disk via `df -h`, OS via `/etc/os-release`, serta versi biner `besu`, `vault`, `docker`, `node`, `psql`, `rabbitmqctl`, `redis-server`, `cloudflared`) guna memperbarui `tab:spek_lingkungan_uji` di `bab4.tex` secara 100% faktual.
   - [ ] Ekstrak urutan startup 7 langkah dari [ezsign-ctl.sh](../ezsign-ctl.sh), konfigurasi [docker-compose.yml](../docker-compose.yml), dan [vault-config.hcl](../vault-config.hcl).
   - [ ] Rekam status live (unit systemd / container Docker, alamat bind `127.0.0.1` vs `0.0.0.0`, port internal vs port publik Cloudflare `443`, mekanisme healthcheck/heartbeat, jumlah node validator Besu `6/6` & peer count `5`).
   - [ ] Kolom CSV: `boot_order`, `service_name`, `runtime_host_type`, `internal_ports`, `bind_address`, `public_subdomain`, `public_exposed`, `healthcheck_mechanism`, `live_status_snapshot`.
2. **Audit Kapasitas Pool Basis Data, Hypertable TimescaleDB, & Disaster Recovery (`05_alokasi_pool_dan_storage_db.csv`):**
   - [ ] Jalankan [audit_connection_pools.js](../scripts/audit_connection_pools.js) dan [monitor_database_health.js](../scripts/monitor_database_health.js) secara langsung (serta hasil `05_db_hardening.json`) untuk merekam angka live:
     - Pool per komponen (`qrypscan api: 20`, `ezsign middleware: 10`, `qrypscan indexer: 10`, `ezsign tx-worker: 3`, total `43 / 100` `max_connections` vs ambang aman `60%`) beserta jumlah koneksi aktif aktual di `pg_stat_activity`.
     - Metrik tiap hypertable (`public.blocks`, `public.transactions`, `public.event_logs`, `public.ezsign_audit_events`, `public.token_transfers`): `chunks`, `compressed_chunks`, `total_bytes`, `table_bytes`, `index_bytes`, dan `compression_ratio_pct`.
     - Metrik backup terenkripsi AES-256-GCM & dry-run restore (`raw_size_bytes`, `enc_size_bytes`, durasi, jumlah baris `identity_mappings` dan `audit_log_cache` terpulihkan).
3. **Parameter Operasional Siklus Transaksi End-to-End (`06_siklus_eksekusi_end_to_end_parameter.csv`):**
   - [ ] Catat seluruh parameter waktu, batas, dan *retry/recovery* di jalur runtime: Fastify (`RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW`, `keyGenerator` prioritas `cf-connecting-ip`), Web2 API timeout (`100–200 ms`, default `150 ms`), RabbitMQ (`prefetch = 1`, `persistent = true`), Redis (`ezsign:wallet_nonces`, `ezsign:worker:heartbeat` TTL `15s` / interval `5s`), `GapResolver` (interval `60,000 ms`, `gapThreshold = 5`, `gapConfirmationMs = 55,000 ms`), KMS EIP-155 (`type = 0`, `chainId = 1337`, `gasLimit = 500,000`, `gasPrice = 0`, `WALLET_POOL = 10` dompet), dan Besu QBFT (`blockperiodseconds`, `gasLimit = 0x47b760`).

**Kriteria Kelulusan Fase 2:** Terbentuk `04_runtime_topologi_port_dan_layanan.csv`, `05_alokasi_pool_dan_storage_db.csv`, dan `06_siklus_eksekusi_end_to_end_parameter.csv` dengan data live terkini dari VM.

---

### FASE 3: Koleksi Data Empiris Pilar 3A — Unit Test, *Code Coverage*, Konsumsi Gas, & Celah Uji
**Tujuan:** Mengubah hasil unit test dari sekadar *"13 passing / 107 passing"* menjadi metrik rekayasa kuantitatif (durasi per test, jumlah asersi, *coverage* baris/cabang/fungsi, konsumsi gas min/avg/max, serta daftar celah fungsi yang belum teruji).

1. **Eksekusi & Parsing Unit Test Node.js (`07_unit_test_node_detail.csv`):**
   - [ ] Jalankan `node --test --experimental-test-coverage --test-reporter=spec tests/unit/*.test.js` (dan parser custom atau `--test-reporter=tap`/`json` agar durasi per kasus uji terekam presisi hingga 0.01 ms).
   - [ ] Ekstrak dari blok tabel coverage Node.js: `% line`, `% branch`, `% funcs`, dan rentang `uncovered lines` per berkas di `shared/`, `middleware/src/`, dan `tx-worker/src/`.
   - [ ] Kolom CSV: `record_type` (`test_case` / `module_coverage`), `file_path`, `test_or_module_name`, `assertions_count`, `duration_ms`, `line_cov_pct`, `branch_cov_pct`, `func_cov_pct`, `uncovered_summary`, `status`.
2. **Eksekusi & Parsing Coverage Solidity (`08_unit_test_smartcontract_coverage.csv`):**
   - [ ] Jalankan `cd smartcontract && npx hardhat coverage` dan parse `smartcontract/coverage.json` secara otomatis untuk mendapatkan angka eksak `% Stmts`, `% Branch`, `% Funcs`, `% Lines`, jumlah `describe`, `it()`, `expect()`, serta daftar **nama fungsi dan nomor baris yang 0% hit** per berkas `.sol` (mis. `revokeAuditRecord`, `batchRevokeAuditRecords`, `toggleTimestampFreeze`, `togglePause`, `isPaused` pada `EzSignLoggingLogicV1.sol`, dsb.).
   - [ ] Kolom CSV: `contract_file`, `test_file`, `describe_count`, `test_cases_count`, `expect_count`, `stmts_cov_pct`, `branch_cov_pct`, `funcs_cov_pct`, `lines_cov_pct`, `uncovered_functions`.
3. **Eksekusi & Parsing Gas Report Hardhat (`09_smartcontract_method_gas_profile.csv`):**
   - [ ] Jalankan `cd smartcontract && REPORT_GAS=true npx hardhat test` dan parse seluruh tabel **Methods** (`Contract`, `Method`, `Min`, `Max`, `Avg`, `# calls`) dan **Deployments** (`Min`, `Max`, `Avg`, `% of 60,000,000 block limit`), termasuk perhitungan rasio efisiensi `recordVerificationBatch(5)` vs 5× `recordVerification`.
   - [ ] Kolom CSV: `entry_type` (`method` / `deployment`), `contract`, `method_or_target`, `min_gas`, `max_gas`, `avg_gas`, `calls_count`, `block_limit_pct`, `notes`.
4. **Penutupan Celah Unit Test *(Opsional — Konfirmasi Eksekusi Sebelum Berjalan)*:**
   - [ ] Catat sebagai item keputusan sebelum penutupan Fase 3: apakah cakupan unit test direkam **apa adanya** (jujur terhadap 5 fungsi uncovered di `LogicV1` dan jalur `gapConfirmationMs` di `GapResolver`), **atau** ditambahkan unit test baru terlebih dahulu lalu diukur ulang (*before vs after coverage*). Default rencana ini: **merekam fakta jujur terlebih dahulu**, dengan rekomendasi ekspansi unit test terpisah jika diperlukan.

**Kriteria Kelulusan Fase 3:** Terbentuk `07`, `08`, `09` CSV dari eksekusi live terbaru; seluruh angka persentase coverage dan gas cocok 100% dengan output `node --test --experimental-test-coverage`, `npx hardhat coverage`, dan `REPORT_GAS=true`.

---

### FASE 4: Koleksi Data Empiris Pilar 3B — Audit Internal, Beban Campuran 1.000 Tx, & *Chaos Engineering*
**Tujuan:** Mengumpulkan data beresolusi tinggi (per-request dan time-series) dari eksekusi nyata suite internal white-box (`tests/internal/`).

1. **Eksekusi Suite Audit Internal Terpadu (`./tests/internal/run_internal_audit.sh`):**
   - [ ] Jalankan `01_web2_upstream_and_pii.js`, `05_db_hardening.js` (yang sudah menulis `05_db_hardening.json` pada Fase 0), `04_worker_nonce_recovery.js`, `02_mixed_load_and_race.js` (dengan ekspor granular per-request & time-series), serta `03_infra_chaos.sh`.
   - [ ] *(Catatan keamanan data produksi)*: Pastikan layanan kembali stabil dan `syncLag === 0`, `totalDrift === 0`, `dlq === 0` pasca chaos `03_infra_chaos.sh`.
2. **Pembentukan 4 Dataset CSV Internal (`10` s.d. `13`):**
   - [ ] **`10_internal_web2_dan_pii_audit.csv`:** Latensi upstream nyata (`MOCK_EZSIGN_API=false`) untuk skenario `200 Valid`, `404 Not Found`, `500 Internal Error`, `>200ms Timeout` (`ExternalAPIError`), status isolasi RabbitMQ/DB (`cacheRows`, `mapRows`), serta matriks uji penolakan PII (`top-level`, `nested object`, `nested array`, `16-digit NIK`, `0 byte` di RMQ/DB/Besu).
   - [ ] **`11_internal_mixed_load_1000tx_latensi.csv`:** 1.000 baris transaksi valid (`500 Web2` + `500 Web3 EIP-712` @ concurrency `60`) + 50 baris injeksi racun (`25 HTTP poison` + `25 queue poison`), lengkap dengan `request_idx`, `client_type`, `is_poison`, `http_status`, `http_latency_ms`, `final_db_status`, `error_stage`, `dlq_routed`, `tx_hash`, `block_number`, `receipt_status`, `gas_used`.
   - [ ] **`12_internal_mixed_load_mempool_timeseries.csv`:** Rangkaian waktu progres pengosongan antrean dan mempool (`t_elapsed_s`, `queue_web2_depth`, `queue_web3_depth`, `mempool_pending`, `db_queued`, `db_submitted`, `db_confirmed`, `db_failed`, `cumulative_confirm_rate_tx_per_sec`).
   - [ ] **`13_internal_chaos_dan_nonce_recovery.csv`:** Data kuantitatif seluruh fase chaos & pemulihan nonce:
     - `5A (4/6 Besu)`: `alive_validators=4`, `sent=10`, `mined=10`, `block_before`, `block_after`, `duplicates=0`.
     - `5B (3/6 Besu Halt & Recovery 6/6)`: `alive_validators=3`, `block_stagnant`, `redis_drift=0`, `recovered_validators=6`, `pending_mined=3`.
     - `5C (SIGKILL tx-worker + Vault + Restart Redis)`: `messages_in_flight=20`, `confirmed=20`, `lost=0`, `dlq=0`, `injected_phantom_drift=7`, `gap_resolver_action=resync_drift`, `final_drift=0`, `qrypscan_sync_lag=0`.
     - `M3 Recovery (04_worker_nonce_recovery)`: `100` concurrent `+/-` ops (`drift=0`), `848` pre-reset drift resolved, `2` stale wallets cleaned, NACK->DLQ rollback (`drift=0`), timeout ACK preserve nonce (`+1`), `nonce too low` auto-resync.

**Kriteria Kelulusan Fase 4:** Terbentuk `10`, `11`, `12`, `13` CSV dari run live terverifikasi; `1.000/1.000` tx valid berstatus `CONFIRMED` & `0x1`, `0` drift akhir, `0` error `nonce too low`, dan `0` injeksi empty-tx palsu oleh `GapResolver`.

---

### FASE 5: Koleksi Data Empiris Pilar 3C — Pengujian Black-Box Eksternal (`test-e2e-brutal-external/`) & Komparasi Historis
**Tujuan:** Mengekstrak metrik jaringan publik Cloudflare (`*.nenorae.my.id`), ketahanan serangan, *rate-limit burst*, latensi protokol hilir, dan membandingkan secara jujur terhadap era Bab 3 (Nov 2026).

1. **Verifikasi / Eksekusi Suite Produksi Eksternal (`npm run test:prod`):**
   - [ ] Gunakan artifak terbaru `test-e2e-brutal-external/results_post_ab/` (atau jalankan ulang `bash test-e2e-brutal-external/run_all_phase2.sh` bila ada perubahan konfigurasi edge seperti pengaktifan HSTS atau eksekusi dari laptop eksternal dual-stack IPv6 pada Fase D.1).
2. **Pembentukan 4 Dataset CSV Eksternal & Komparasi (`14` s.d. `17`):**
   - [ ] **`14_external_port_probe_dan_tls.csv`:** 45 baris probe port (5 target IP dari DNS `nenorae.my.id` + origin IP × 9 port `5432,5672,15672,6379,8200,3000,4000,3001,8545` dengan status faktual `TIMEOUT` vs `BLOCKED/ENETUNREACH/SKIP`) + 4 baris audit TLS/WSS/CORS (`TLSv1.3`, `Let's Encrypt`, `valid_to`, `hsts_header_status`, `wss_ping_pong_ms`).
   - [ ] **`15_external_serangan_kripto_dan_ratelimit.csv`:** Matriks lengkap vektor serangan (`0x`, `garbage_raw`, `garbage_lows`, `spoofing`, `high-s`, `v=0`, `v=1`, `v=99`, `r=0`, `tampering`, `replay`, `5x parallel replay race`, `expired challenge`, `EIP-191 spoof/tamper/badSig`, `malformed JSON`, `schema invalid`, `oversized >1MB`, `PII metadata`, `10x Idempotency-Key + 409 conflict`, `QR spoof/expired/replay 409`) dengan status HTTP & `error.code` aktual, ditambah rincian **Rate-Limit Burst** (`sent_count`, `status_200`, `status_429`, `status_5xx`, `cooldown_sec`).
   - [ ] **`16_external_latensi_web2_web3_ws_graphql.csv`:** Rekap statistik persentil (`count`, `min_ms`, `p50_ms`, `avg_ms`, `p95_ms`, `p99_ms`, `max_ms`, `jitter_stddev_ms`) untuk: HTTP Web2 (`02`), HTTP Web3 EIP-712 (`02`), HTTP Qrypta Handshake (`03`), WebSocket `consent_request` / `consent_approved` / `consent_rejected` (`03`), Besu RPC (`02`), GraphQL normal (`02`), GraphQL heavy (`04`), serta 6 rute halaman SSR Explorer (`/`, `/audits`, `/monitor`, `/blocks`, `/transactions`, `/contracts`) dan metrik `systemHealth` + `pipelineSummary`.
   - [ ] **`17_komparasi_historis_bab3_vs_des2026.csv`:** Tabel komparasi eksplisit antara **Baseline Bab 3 (`4–5 Nov 2026`)** dan **Sistem Kanonikal Produksi (`15–16 Des 2026`)** pada parameter: `environment`, `block_time_sec`, `unit_test_count`, `http_gateway_avg_ms`, `http_gateway_p99_ms`, `throughput_rps`, `web3_crypto_validation`, `pii_guard_scope`, `rate_limit_protection`, `total_audits_indexed`, dan `nonce_drift`.

**Kriteria Kelulusan Fase 5:** Terbentuk `14`, `15`, `16`, `17` CSV dengan catatan transparan atas setiap kondisi `SKIP/UNVERIFIED` atau `MISSING` (seperti IPv6/HSTS bila diuji dari VM tanpa rute IPv6).

---

### FASE 6: Generasi Diagram, Grafik 300 DPI, Tabel Master, Notebook, & Penutupan Dokumentasi
**Tujuan:** Mengolah seluruh 17 berkas CSV & `DATA_FAKTA_SISTEM_LENGKAP_V2.json` menjadi artifak visual lengkap siap pakai untuk laporan, skripsi, maupun presentasi.

1. **Pembangunan 6 Diagram Sistem Penuh (`docs/data_pengujian_v2/diagram/`):**
   - Tulis sumber `.mmd` (Mermaid) terstruktur berbasis angka riil (bukan diagram generik) dan render ke `.svg` + `.png` resolusi tinggi melalui `scripts/render_diagrams_v2.mjs` (menggunakan `google-chrome --headless` + bundel Mermaid lokal/HTML atau kanvas vektor presisi agar 100% identik dengan sumber teks):
     - `diag_01_arsitektur_sistem_e2e`: Arsitektur berlapis lengkap dengan port, IP loopback, pool size (`43/100`), alamat kontrak, dan Cloudflare Tunnel.
     - `diag_02_arsitektur_smartcontract_eip1967`: Relasi `EzSignLoggingProxy` -> `EzSignLoggingLogicV1` -> `SignatureValidator`, `AccessControlManager`, `NonceRegistry`, `AuditRecordLedger`, dan `GoldToken`, beserta ukuran runtime bytecode (`B`) & % batas EIP-170.
     - `diag_03_urutan_boot_dan_lifecycle_daemon`: Flowchart startup 7 tahap `ezsign-ctl.sh`, dependensi container/systemd, dan shutdown cleanup (`ezsign:worker:heartbeat`).
     - `diag_04_sequence_alur_web2_web3_qrypta`: Sequence diagram 4 alur transaksi (`Web2`, `Web3 EIP-712 2-step`, `Offline EIP-191`, `Qrypta QR + WS Handshake`).
     - `diag_05_state_machine_nonce_dan_error_recovery`: State machine status cache DB (`QUEUED -> SUBMITTED -> CONFIRMED/FAILED`), jalur `error_stage` (7 konstanta), atomic rollback vs timeout ACK, dan pohon keputusan `GapResolver` (`mempool_healthy_backlog`, `resync_behind`, `resync_drift`, `inject_empty_tx` 2-siklus `55s`).
     - `diag_06_piramida_pengujian_4_lapis`: Piramida pengujian 4 lapis (`13` Node Unit + `107` Contract Unit + `65` Internal Audit/Chaos + `69` External Black-Box = `254` verifikasi) beserta batas lingkungan masing-masing lapis.
2. **Pembangunan 8 Grafik Empiris 300 DPI (`scripts/generate_visuals_v2.py` -> `docs/data_pengujian_v2/grafik/`):**
   - [ ] `grafik_01_komposisi_kode_dan_bytecode_eip170.png`: Bar horizontal LOC per komponen (`9,550` LOC source + `6,986` LOC test) & perbandingan ukuran init/runtime bytecode 7 kontrak terhadap garis batas EIP-170 (`24,576 B`).
   - [ ] `grafik_02_runtime_pool_db_dan_kompresi_timescaledb.png`: Stacked bar alokasi connection pool (`43/100` vs batas `60%`) & komparasi ukuran *before vs after compression* hypertable TimescaleDB + ukuran backup AES-256-GCM.
   - [ ] `grafik_03_unit_test_coverage_node_dan_solidity.png`: Grouped bar chart Line/Branch/Function/Statement coverage per modul Node.js & per berkas Solidity, dengan label anotasi jumlah test dan fungsi uncovered.
   - [ ] `grafik_04_konsumsi_gas_smartcontract_per_fungsi.png`: Dumbbell/bar chart `min–avg–max` gas seluruh metode kontrak + perbandingan biaya gas per item single (`235,631`) vs batch (`165,459`, hemat `29.8%`).
   - [ ] `grafik_05_distribusi_latensi_lintas_protokol.png`: Perbandingan `p50 / avg / p95 / p99 / max` lintas protokol (`Web2 Internal`, `Web3 Internal`, `Web2 Eksternal`, `Web3 Eksternal`, `Qrypta HTTP`, `WebSocket Push`, `Besu RPC`, `GraphQL Normal vs Heavy`).
   - [ ] `grafik_06_kurva_drain_mempool_1000tx_campuran.png`: Grafik *dual-axis time-series* `0s`–`497.5s` pada beban campuran 1.000 transaksi (`Queue -> Mempool Pending -> CONFIRMED` + laju penambangan blok QBFT 10 detik).
   - [ ] `grafik_07_ketahanan_keamanan_port_serangan_dan_ratelimit.png`: Panel komposit: (a) Rate-Limit Burst (`4,945` HTTP 200 vs `168` HTTP 429 vs `0` 5xx), (b) Heatmap `45` probe port (`TIMEOUT` IPv4 vs `SKIP` IPv6), (c) Breakdown penolakan vektor serangan kripto, PII, & payload ilegal (`400/401/409/413/DLQ`).
   - [ ] `grafik_08_chaos_engineering_dan_nonce_drift_audit.png`: Garis timeline blok & state validator selama Chaos (`6/6 -> 4/6 -> 3/6 halt -> 6/6 pulih -> SIGKILL -> GapResolver +7->0`) + grouped bar konsistensi nonce 10 dompet pool (`Redis == Besu`, drift `0`).
3. **Penyusunan Dokumen Tabel Master, Generator Tabel LaTeX (`tblr`/`longtblr`), & Jupyter Notebook:**
   - [ ] Tulis `docs/data_pengujian_v2/DATA_FAKTA_SISTEM_LENGKAP_V2.md` memuat seluruh tabel ringkas terformat rapi untuk ketiga pilar (Dibuat, Dijalankan, Diuji).
   - [ ] Hasilkan berkas tabel `.tex` siap `\input{}` (`docs/data_pengujian_v2/latex/tables/*.tex`) memakai lingkungan `tblr` dan `longtblr` sesuai [formatting.tex](/home/ganen/buku-pa-pens-latex/config/formatting.tex) dengan escaping otomatis (`\_`, `\%`, `\&`) dan pemenggalan aman string hex (`\texttt{\small ...}`).
   - [ ] Render **varian cetak A4** untuk 8 grafik & 6 diagram ke `docs/data_pengujian_v2/latex/figures/` (tanpa judul ganda di dalam gambar, proporsional lebar `14.0 cm`), dan hasilkan `docs/data_pengujian_v2/Visualisasi_Sistem_Lengkap_V2.ipynb` serta uji eksekusi seluruh selnya.
4. **Integrasi ke `/home/ganen/buku-pa-pens-latex/` (HANYA `bab4.tex` & `bab5.tex`) + Uji Kompilasi PDF:**
   - [ ] Tulis peta integrasi `docs/data_pengujian_v2/latex/BAB4_BAB5_BLUEPRINT.md` dan salin aset figure & tabel terverifikasi ke `/home/ganen/buku-pa-pens-latex/assets/v2/` dan `tables/v2/`.
   - [ ] Perbarui **hanya** [bab4.tex](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex) (memuat rekonsiliasi desain Bab 3 -> realisasi aktual, spek VM aktual, anatomi implementasi, hasil unit test + coverage + gas, integrasi & beban 1.000 tx, chaos engineering, audit keamanan DB, dan uji eksternal black-box Cloudflare + Qrypta) dan [bab5.tex](/home/ganen/buku-pa-pens-latex/chapters/bab5.tex) (kesimpulan progres berbasis metrik riil + sisa rencana menuju Sidang Akhir: uji lapangan HP Android fisik `E1`–`E24`, HSTS/IPv6 eksternal, & Prometheus/Grafana Milestone 5).
   - [ ] Jalankan kompilasi penuh `make progres`, `make progres-v2`, dan `make buku` di `/home/ganen/buku-pa-pens-latex/`; pastikan **0 error** LaTeX, **0 warning *undefined reference/citation***, tidak ada tabel/gambar terpotong di halaman A4 (`pdftoppm` + inspeksi visual), dan pastikan `chapters/bab1.tex`, `chapters/bab2.tex`, `chapters/bab3.tex` **0 perubahan** (verifikasi via `git diff` & checksum SHA-256 Fase 0).
5. **Verifikasi Akhir & Penutupan Dokumentasi (SOP [docs/README.md](../docs/README.md)):**
   - [ ] Audit silang setiap angka di 17 CSV, 8 PNG (16:9 & A4), 6 diagram, berkas `.tex`, dan Markdown terhadap sumber JSON/log mentah (0 perbedaan, 0 `NaN`, 0 grafik bertumpuk).
   - [ ] Tulis rekap kerja nyata ke `docs/rekap_pengujian_brutal/REKAP_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md`.
   - [ ] Pindahkan berkas rencana ini dari `todo/` ke `docs/rekap_pengujian_brutal/`, lalu perbarui status pada [todo/README.md](./README.md), [docs/README.md](../docs/README.md), dan kaitannya dengan Fase 4 pada [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](./RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md).

---

## 4. Matriks Keterlacakan Output (Pilar -> CSV -> Grafik & Diagram)

| Pilar | Berkas CSV Sumber (`docs/data_pengujian_v2/csv/`) | Grafik & Diagram Target |
| :--- | :--- | :--- |
| **Dibuat** | `01_arsitektur_komponen_loc.csv`<br>`02_smartcontract_artefak_bytecode_gas.csv`<br>`03_api_endpoint_dan_skema_db.csv` | `grafik_01_komposisi_kode_dan_bytecode_eip170.png`<br>`diag_01_arsitektur_sistem_e2e`<br>`diag_02_arsitektur_smartcontract_eip1967` |
| **Dijalankan** | `04_runtime_topologi_port_dan_layanan.csv`<br>`05_alokasi_pool_dan_storage_db.csv`<br>`06_siklus_eksekusi_end_to_end_parameter.csv` | `grafik_02_runtime_pool_db_dan_kompresi_timescaledb.png`<br>`diag_03_urutan_boot_dan_lifecycle_daemon`<br>`diag_04_sequence_alur_web2_web3_qrypta`<br>`diag_05_state_machine_nonce_dan_error_recovery` |
| **Diuji (Unit)** | `07_unit_test_node_detail.csv`<br>`08_unit_test_smartcontract_coverage.csv`<br>`09_smartcontract_method_gas_profile.csv` | `grafik_03_unit_test_coverage_node_dan_solidity.png`<br>`grafik_04_konsumsi_gas_smartcontract_per_fungsi.png`<br>`diag_06_piramida_pengujian_4_lapis` |
| **Diuji (Internal & Chaos)** | `10_internal_web2_dan_pii_audit.csv`<br>`11_internal_mixed_load_1000tx_latensi.csv`<br>`12_internal_mixed_load_mempool_timeseries.csv`<br>`13_internal_chaos_dan_nonce_recovery.csv` | `grafik_05_distribusi_latensi_lintas_protokol.png`<br>`grafik_06_kurva_drain_mempool_1000tx_campuran.png`<br>`grafik_08_chaos_engineering_dan_nonce_drift_audit.png` |
| **Diuji (Eksternal & Historis)** | `14_external_port_probe_dan_tls.csv`<br>`15_external_serangan_kripto_dan_ratelimit.csv`<br>`16_external_latensi_web2_web3_ws_graphql.csv`<br>`17_komparasi_historis_bab3_vs_des2026.csv` | `grafik_05_distribusi_latensi_lintas_protokol.png`<br>`grafik_07_ketahanan_keamanan_port_serangan_dan_ratelimit.png`<br>Tabel Komparasi Era Bab 3 vs Des 2026 |

---

## 5. Peta Penempatan Konten ke `chapters/bab4.tex` & `chapters/bab5.tex` (`Bab 1–3 READ-ONLY`)

Karena **Bab 1, Bab 2, dan Bab 3 sudah di-ACC oleh dosen pembimbing dan tidak boleh diubah**, seluruh progres realisasi, data empiris, grafik, dan pembahasan dituangkan sepenuhnya di **Bab 4** dan **Bab 5** (yang dipakai bersama oleh `main_progres.tex` untuk Sidang Progres 1 dan `main_buku.tex` untuk Buku PA Final):

| Berkas LaTeX (Hanya Ini yang Diedit) | Subbab Target (`\section` / `\subsection`, maks depth 2) | Isi Fakta, Tabel (`tblr`/`longtblr`), & Gambar (A4) yang Dimasukkan |
| :--- | :--- | :--- |
| **`chapters/bab4.tex`** | **4.1 Lingkungan Pengujian & Realisasi Desain Bab 3** | • `4.1.1 Spesifikasi Infrastruktur Aktual` (Tabel host VM, Besu `26.8.1`, Vault KMS, Redis 7, TimescaleDB, Cloudflare Tunnel)<br>• `4.1.2 Rekonsiliasi & Evolusi Implementasi dari Desain Bab 3` (penjelasan ilmiah evolusi `MariaDB` -> `TimescaleDB`, `4+2` -> `6` simpul aktif QBFT, `block time 2s -> 10s`, penambahan Vault/Redis/Qrypta API tanpa mengubah `bab3.tex`)<br>• Diagram `diag_01` (Arsitektur E2E) & `diag_03` (Boot 7-tahap) |
| **`chapters/bab4.tex`** | **4.2 Hasil Implementasi Komponen Inti & Tata Kelola Runtime** | • `4.2.1 Anatomi Kode Sumber & Kontrak Pintar EIP-1967` (`grafik_01` LOC & Bytecode vs EIP-170, `diag_02`, tabel alamat kontrak)<br>• `4.2.2 Alokasi Pool Basis Data & Efisiensi TimescaleDB` (`grafik_02` pool `43/100` & kompresi hypertable + AES-256-GCM) |
| **`chapters/bab4.tex`** | **4.3 Hasil Pengujian Unit & Konsumsi Gas Smart Contract** | • `4.3.1 Cakupan Pengujian Unit Node.js & Solidity` (`grafik_03` Line/Branch/Func coverage + catatan jujur fungsi uncovered)<br>• `4.3.2 Profil Konsumsi Gas On-Chain` (`grafik_04` gas per metode + efisiensi batching `recordVerificationBatch` ~29,8%) |
| **`chapters/bab4.tex`** | **4.4 Pengujian Integrasi, Beban Campuran, & Ketahanan Chaos** | • `4.4.1 Audit Upstream Web2 & Proteksi Zero-PII` (latensi `200/404/500/timeout` & penolakan PII `0 byte`)<br>• `4.4.2 Uji Beban Campuran 1.000 Transaksi & Kurva Mempool` (`grafik_05`, `grafik_06` kurva `0s–497.5s`, `diag_04`, `diag_05`)<br>• `4.4.3 Pengujian Chaos Engineering & Pemulihan Nonce` (`grafik_08` `4/6 -> 3/6 halt -> 6/6 -> SIGKILL -> GapResolver +7->0`) |
| **`chapters/bab4.tex`** | **4.5 Pengujian Black-Box Jaringan Publik & Alur Qrypta** | • `4.5.1 Audit Keamanan Permukaan Publik, Port, & Rate-Limit` (`grafik_07` burst `5.113` req `429`, `45` probe port, catatan jujur `IPv6`/`HSTS`)<br>• `4.5.2 Kinerja End-to-End Qrypta Handshake WS & QrypScan` (latensi WS `77–117 ms`, GraphQL heavy, & tabel ringkas pemenuhan `FUN-01..04`, `PERF-01`, `SEC-01` vs Bab 3) |
| **`chapters/bab5.tex`** | **5.1 Kesimpulan Progres** | • Merangkum seluruh pencapaian kuantitatif terukur (120 unit test, `1.000/1.000` mixed load `0x1`, `0` drift, `43%` pool DB, `69/69` black-box Cloudflare, `4.548+` audit terindeks) yang menjawab langsung target Bab 3. |
| **`chapters/bab5.tex`** | **5.2 Rencana Tahap Selanjutnya (Menuju Buku PA Final)** | • Menghapus poin lama yang sudah selesai (`1.000` tx `PERF-01`, `SEC-01`, API Qrypta), menggantinya dengan sisa nyata di `todo/`: uji perangkat fisik HP Android NFC (`E1`–`E24`) & e-Paspor RI, aktivasi HSTS + uji IPv6 dual-stack luar jaringan, dan observabilitas Prometheus/Grafana (Milestone 5). |
