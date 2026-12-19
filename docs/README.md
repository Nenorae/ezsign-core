# Indeks Dokumentasi Modular & Tatacara Kerja (`ezsign-core`)

Dokumentasi repositori telah dipisahkan secara tegas berdasarkan **status pengerjaan** dan **modulnya**, sehingga tidak lagi bercampur di satu folder:

- **`../todo/`** — Khusus berisi dokumen rencana (`RENCANA_*`) dan daftar tugas (`TODO_*`) yang **belum selesai dikerjakan atau belum memiliki dokumen rekap kerja**.
- **`docs/arsitektur_dan_panduan/`** *(sebelumnya `arsitektur_dan_rencana/`)* — Khusus berisi dokumen arsitektur sistem, analisis domain, purwarupa mockup, dan panduan setup operasional aktif.
- **`docs/rekap_*` / `docs/migrasi_database/` / `docs/laporan_monitoring/`** — Berisi hasil rekap kerja nyata (*Zero Fake-Pass*) yang **dipisahkan per modul**.
- **`docs/data_pengujian/`** — Bank data CSV/JSON dan daftar uji Bab 3 yang sudah selesai.
- **`docs/archive/`** — Arsip hasil uji dan panduan legacy yang sudah digantikan.

---

## 1. Peta Struktur Direktori

```text
ezsign-core/
├── todo/                                  # Backlog aktif: belum selesai / belum ada rekap kerja
│   ├── README.md                          # Urutan prioritas & ringkasan backlog aktif
│   ├── RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md
│   ├── RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md
│   └── TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md
└── docs/
    ├── README.md                          # Berkas ini: indeks status & tatacara kerja
    ├── arsitektur_dan_panduan/            # Arsitektur final, analisis, & panduan operasional
    ├── rekap_milestone/                   # Hasil kerja Modul 1: Perbaikan Sistem Core (M1–M6)
    ├── migrasi_database/                  # Hasil kerja Modul 2: Migrasi Database Terpadu (M1–M4)
    ├── laporan_monitoring/                # Hasil kerja Modul 3: Sistem Monitoring (M1–M4)
    ├── rekap_pengujian_brutal/            # Hasil kerja Modul 4: Pengujian Brutal & Konsolidasi
    ├── rekap_portal_audit/                # Hasil kerja Modul 5: Portal Audit QrypScan (Tahap 1–8)
    ├── rekap_dokumentasi_teknis/          # Hasil kerja Modul 6: Dokumentasi Teknis & Rekonstruksi Diagram PA 1
    ├── revisi_pa1_rendra/                 # Paket dokumen teknis, 15 diagram .drawio (A4 & 16:9), & slide PA 1
    ├── data_pengujian/                    # Bank data CSV/JSON & matriks uji Bab 3
    ├── archive/                           # Arsip hasil Fase 1, test-e2e lama, & panduan legacy
    └── skripsi/                           # Referensi naskah skripsi Bab 3
```

---

## 2. Dashboard Status: Mana yang Belum vs Mana yang Sudah

### A. BELUM SELESAI / BELUM ADA REKAP KERJA (`../todo/`)

| Berkas / Pekerjaan | Status | Keterangan Detail (Yang Sudah vs Yang Belum) | Target Folder Rekap |
| :--- | :---: | :--- | :--- |
| [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](../todo/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md) | 🟡 **Parsial (Fase 3B & 4 Belum)** | • **Sudah selesai & ada rekap:** Fase 0, Fase 1, Fase 2, Fase A/B, dan persiapan kode & APK Android Fase 3A (`P0–P2`) (lihat [rekap_pengujian_brutal/](./rekap_pengujian_brutal/)).<br>• **Sisa minor Fase 2 (`A.4.1`):** Aktivasi manual **HSTS** di Dashboard Cloudflare `nenorae.my.id`, serta rerun `run_all_phase2.sh` dari laptop eksternal (`tailscale down` + IPv6 bila tersedia).<br>• **Belum dikerjakan:** **Fase 3B** (uji perangkat fisik HP Android NFC `E1`–`E24` + destruktif `E3b` & `E18e` dengan arsitektur Zero-Load Laptop VM–USB–HP & ≥ 2 e-Paspor RI) dan **Fase 4 / Fase E** (dataset CSV/grafik `v2` & penutupan `REALITY_GATE_STATUS.md`). | [docs/rekap_pengujian_brutal/](./rekap_pengujian_brutal/) |
| [RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md](../todo/RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md) | ⬜ **Belum Dikerjakan (Fase 0–6)** | Rencana 7 fase penyusunan **17 CSV faktual**, **6 diagram**, **8 grafik 300 DPI** (`16:9` & cetak A4), tabel `tblr`/`longtblr`, & integrasi khusus ke `bab4.tex`/`bab5.tex` di `buku-pa-pens-latex` (`bab1`–`bab3` *read-only*). | [docs/rekap_pengujian_brutal/](./rekap_pengujian_brutal/) |
| [TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md](../todo/TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md) | ⬜ **Belum Dikerjakan** | Bagian **Milestone 5** dari [rencana_pembuatan_sistem_monitoring_terpadu.md](./laporan_monitoring/rencana_pembuatan_sistem_monitoring_terpadu.md): deploy Prometheus & Grafana, aktivasi native metrics (Besu, RabbitMQ, Vault, Fastify), pembuatan Custom Exporter Node.js, dan Dashboard-as-Code JSON. *(Milestone 1–4 sudah selesai.)* | [docs/laporan_monitoring/](./laporan_monitoring/) |

---

### B. SUDAH SELESAI & SUDAH ADA REKAP KERJA (Dipisahkan Per Modul)

#### Modul 1: Perbaikan Sistem Core (`docs/rekap_milestone/`) — ✅ Selesai 100% (M1–M6 + Env/Kontrak)
- [RENCANA_PERBAIKAN_SISTEM_EZSIGN.md](./rekap_milestone/RENCANA_PERBAIKAN_SISTEM_EZSIGN.md): Rencana induk perbaikan akar masalah `P-01` s.d. `P-06`.
- [MILESTONE_PERBAIKAN_SISTEM_EZSIGN.md](./rekap_milestone/MILESTONE_PERBAIKAN_SISTEM_EZSIGN.md): Peta jalan 6 milestone perbaikan sistem.
- [REKAP_PERUBAHAN_ENV_DAN_KESIAPAN_KONTRAK_2026-10-20.md](./rekap_milestone/REKAP_PERUBAHAN_ENV_DAN_KESIAPAN_KONTRAK_2026-10-20.md): Rekap penyelarasan `.env`, deployment 5 kontrak EIP-1967 Besu, dan otorisasi worker pool.
- [REKAP_PENGERJAAN_MILESTONE_1.md](./rekap_milestone/REKAP_PENGERJAAN_MILESTONE_1.md): Milestone 1 — KMS Vault Signing & Gas Limit / EIP-155 Fix.
- [REKAP_PENGERJAAN_MILESTONE_2.md](./rekap_milestone/REKAP_PENGERJAAN_MILESTONE_2.md): Milestone 2 — Rekonstruksi ABI Encoder & Dual Signature EIP-712.
- [REKAP_PENGERJAAN_MILESTONE_3.md](./rekap_milestone/REKAP_PENGERJAAN_MILESTONE_3.md): Milestone 3 — Tata Kelola Nonce Redis, Atomic Rollback, & Gap Recovery.
- [REKAP_PENGERJAAN_MILESTONE_4.md](./rekap_milestone/REKAP_PENGERJAAN_MILESTONE_4.md): Milestone 4 — Saluran Konsumen Multi-Queue Web2 & Web3 RabbitMQ.
- [REKAP_PENGERJAAN_MILESTONE_5.md](./rekap_milestone/REKAP_PENGERJAAN_MILESTONE_5.md): Milestone 5 — Eliminasi *Fake-Pass* & Penegakan Strict Exit Code E2E.
- [REKAP_PENGERJAAN_MILESTONE_6.md](./rekap_milestone/REKAP_PENGERJAAN_MILESTONE_6.md): Milestone 6 — Validasi Forensik End-to-End Holistik.
- [LAPORAN_PENYELESAIAN_PERBAIKAN_EZSIGN.md](./rekap_milestone/LAPORAN_PENYELESAIAN_PERBAIKAN_EZSIGN.md): Laporan penutupan resmi penyelesaian Milestone 1–6.
- [LAPORAN_PROGRES_PPT_EZSIGN.md](./rekap_milestone/LAPORAN_PROGRES_PPT_EZSIGN.md): Materi narasi progres sistem untuk presentasi.

#### Modul 2: Migrasi & Pemodelan Basis Data (`docs/migrasi_database/`) — ✅ Selesai 100% (M1–M4)
- [RENCANA_MIGRASI_DATABASE_TERPADU.md](./migrasi_database/RENCANA_MIGRASI_DATABASE_TERPADU.md): Rencana induk arsitektur migrasi ke TimescaleDB PostgreSQL 16 (skema `public` & `ezsign`).
- [002_qrypta_backend_tables.sql](./migrasi_database/002_qrypta_backend_tables.sql): Skrip migrasi SQL tabel Qrypta (`btid_credentials`, `konsorsium_merchants`, `verification_requests`, `device_push_tokens`, `idempotency_keys`) — dieksekusi & terverifikasi pada Fase 0.
- [REKAP_MIGRASI_DATABASE_MILESTONE_1.md](./migrasi_database/REKAP_MIGRASI_DATABASE_MILESTONE_1.md): Milestone 1 — Fondasi satu database dua schema & migrasi `identity_mappings`.
- [REKAP_MIGRASI_DATABASE_MILESTONE_2.md](./migrasi_database/REKAP_MIGRASI_DATABASE_MILESTONE_2.md): Milestone 2 — Hypertable `ezsign_audit_events` & `audit_log_cache`.
- [REKAP_MIGRASI_DATABASE_MILESTONE_3.md](./migrasi_database/REKAP_MIGRASI_DATABASE_MILESTONE_3.md): Milestone 3 — *Closing the loop* observabilitas siklus status & API GraphQL.
- [REKAP_MIGRASI_DATABASE_MILESTONE_4.md](./migrasi_database/REKAP_MIGRASI_DATABASE_MILESTONE_4.md): Milestone 4 — Hardening pool koneksi (43%), kompresi hypertable, & disaster recovery AES-256-GCM.

#### Modul 3: Sistem Monitoring Terpadu (`docs/laporan_monitoring/`) — 🟡 M1–M4 Selesai (100%), M5 di `../todo/`
- [README.md](./laporan_monitoring/README.md): Indeks & panduan menjalankan dashboard `/monitor`.
- [rencana_pembuatan_sistem_monitoring_terpadu.md](./laporan_monitoring/rencana_pembuatan_sistem_monitoring_terpadu.md): Spesifikasi kebutuhan & peta jalan Milestone 1–5.
- [ANALISIS_INTERAKSI_SISTEM_MONITORING.md](./laporan_monitoring/ANALISIS_INTERAKSI_SISTEM_MONITORING.md): Analisis interaksi antar-layanan (Besu, Vault, RabbitMQ, Redis, Middleware, Indexer).
- [DOKUMENTASI_RESET_BLOCKCHAIN_DAN_REDEPLOYMENT.md](./laporan_monitoring/DOKUMENTASI_RESET_BLOCKCHAIN_DAN_REDEPLOYMENT.md): Prosedur operasional reset Besu QBFT 6-node & redeployment.
- [REKAP_KERJA_MILESTONE_1.md](./laporan_monitoring/REKAP_KERJA_MILESTONE_1.md): Milestone 1 — Ekspansi skema `error_stage` & heartbeat Redis (`TTL 15s`).
- [REKAP_KERJA_MILESTONE_2.md](./laporan_monitoring/REKAP_KERJA_MILESTONE_2.md): Milestone 2 — Backend GraphQL `systemHealth`, `pipelineMonitor`, `pipelineSummary`.
- [REKAP_KERJA_MILESTONE_3.md](./laporan_monitoring/REKAP_KERJA_MILESTONE_3.md): Milestone 3 — Antarmuka Web `/monitor` (*Single-Pane-of-Glass*).
- [REKAP_KERJA_MILESTONE_4.md](./laporan_monitoring/REKAP_KERJA_MILESTONE_4.md): Milestone 4 — *Chaos Testing* & validasi demo via Headless Chrome CDP.
- **Milestone 5 (Belum):** Lihat [TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md](../todo/TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md).

#### Modul 4: Pengujian Brutal Web2/Web3 & Konsolidasi Suite (`docs/rekap_pengujian_brutal/`) — 🟡 Fase 0, 1, 2, A, B, & Persiapan Android Fase 3 Selesai; Fase 3 Hardware & Fase 4 di `../todo/`
- [RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md](./rekap_pengujian_brutal/RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md): Rencana standarisasi suite pengujian produksi & penghapusan 21 skrip tumpang tindih (sudah tuntas dieksekusi di Fase A & B).
- [REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md](./rekap_pengujian_brutal/REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md): Fase 0 — Pemulihan infra, deploy `GoldToken` IDRT, eliminasi fallback `'0x'` Web3 (`K-W3`), hardening firewall UFW/loopback. *(KPI `0.6b` pada domain lama `qrypta.id` selanjutnya diselesaikan melalui arsitektur Cloudflare Tunnel `nenorae.my.id`.)*
- [REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md](./rekap_pengujian_brutal/REKAP_KERJA_FASE_1_PENGUJIAN_BRUTAL.md): Fase 1 — Suite uji brutal dalam server (`01`–`05`), mengungkap bug `metadata` PII (`F1-01`) dan `GapResolver` (`F1-02`).
- [REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md](./rekap_pengujian_brutal/REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md): Fase 2 — Uji eksternal black-box via Cloudflare (`56/60`), inventaris menyeluruh masalah lintas komponen, & rencana Fase A–E.
- [REKAP_KERJA_FASE_A_DAN_B_PENGUJIAN_BRUTAL.md](./rekap_pengujian_brutal/REKAP_KERJA_FASE_A_DAN_B_PENGUJIAN_BRUTAL.md): Fase A & Fase B — Remediasi `server.js` (`HTTP 429` & `cf-connecting-ip`), `shared/piiGuard.js`, `gapResolver.js`, pembersihan string loopback frontend, penambahan unit/contract test (`13/13` & `107/107`), penghapusan 21 skrip legacy, serta re-verifikasi `69/69` eksternal & `1.000/1.000` mixed load.
- [RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md](./rekap_pengujian_brutal/RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md) & [REKAP_KERJA_PERSIAPAN_ANDROID_QRYPTA_FASE_3.md](./rekap_pengujian_brutal/REKAP_KERJA_PERSIAPAN_ANDROID_QRYPTA_FASE_3.md): Penyelesaian penuh P0 (`#1`–`#4`), P1 (`#5`–`#6`), P2 (`#7`–`#9`), fix EIP-55 `seed_staging.sh`, oracle live `verify_web3_signature.js`, `305/305` unit/widget test, & APK rilis produksi `env/prod.json` (`check_apk_release.sh` `7/7`).
- **Fase 3 Hardware & Fase 4 (Belum):** Lihat [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](../todo/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md).

#### Modul 5: Portal Audit Publik QrypScan (`docs/rekap_portal_audit/`) — ✅ Selesai 100% (Tahap 1–8 + Perbaikan Temuan)
- [RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md](./rekap_portal_audit/RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md): Spesifikasi arsitektur GraphQL & UI Portal Audit EzSign di QrypScan (Tahap 1–8).
- [REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md](./rekap_portal_audit/REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md): Rekap verifikasi nyata (`W-DOC-1`, 16 Des 2026) mencakup `ezsign.{schema,resolver,service}.js`, `/audits`, `/audit/[id]` (cetak & unduh JSON `Blob`), `/audit/user/[userHash]`, `LatestAuditEvents`, `/tx/[txHash]`, `next build` + `../.env`, uji live `HTTP/2 200` publik, serta **Bagian 6** (rekap perbaikan penuh seluruh temuan Bagian 5: eliminasi `100.92.191.4`/`100.73.28.17`/`0xFE3B...`, penghapusan `console.log` SSR, rumus `confirmationRate` dinamis, dan cap waktu konsensus UTC deterministik).

#### Modul 6: Pemutakhiran Dokumentasi Teknis, Diagram `.drawio`, & Progres PA 1 (`docs/rekap_dokumentasi_teknis/` & `docs/revisi_pa1_rendra/`) — ✅ Selesai 100% (`W-DOC-1..4`, Revisi PA 1, & Rekonstruksi 15 Diagram)
- [RENCANA_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md](./rekap_dokumentasi_teknis/RENCANA_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md) & [REKAP_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md](./rekap_dokumentasi_teknis/REKAP_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md): Pemutakhiran dokumentasi lintas repositori (`ezsign-core`, `qrypscan`, `besu`, `qrypta`) disertai bukti eksekusi test suite (`13/13` unit, `107/107` contracts, `292/292` Qrypta, `13/13` reality guard) tanpa fake-pass.
- [RENCANA_REVISI_DOKUMENTASI_DAN_DIAGRAM_PROGRES_PA1.md](./rekap_dokumentasi_teknis/RENCANA_REVISI_DOKUMENTASI_DAN_DIAGRAM_PROGRES_PA1.md) & [REKAP_KERJA_REVISI_PROGRES_PA1.md](./rekap_dokumentasi_teknis/REKAP_KERJA_REVISI_PROGRES_PA1.md): Paket awal revisi progres PA 1 (`2026-12-18`).
- [RENCANA_KERJA_PEMBUATAN_14_DIAGRAM_TEKNIS_DRAWIO.md](./rekap_dokumentasi_teknis/RENCANA_KERJA_PEMBUATAN_14_DIAGRAM_TEKNIS_DRAWIO.md), [RENCANA_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md](./rekap_dokumentasi_teknis/RENCANA_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md), & [REKAP_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md](./rekap_dokumentasi_teknis/REKAP_KERJA_REKONSTRUKSI_DIAGRAM_EKOSISTEM_DAN_VAULT_KMS.md): Audit, rekonstruksi menyeluruh **15 diagram teknis monokrom `.drawio`** bebas *overlap* via `@drawio/mcp`, selaras Proposal Bab 1–3 (`Qrypta` + `ezSign Core` + `Besu` + `QrypScan` karya penulis; fokus klien *Penyimpanan Digital Identity & Pembayaran QR*; aktor Pemda/Imigrasi/Merchant/PJP eksternal), alur mockup *Hotel Check-in + PMS* & *Sewa Kendaraan (`ScrDriving`)*, diagram khusus **`diag_10` Vault KMS + `vault-ethereum`**, ekspor Chrome headless (`diagrams_a4/`, `diagrams_16x9/`, `assets/pa1_modular/`), serta pembaruan `bab4.tex`/`bab5.tex` (`bab1`–`bab3` *read-only* `24/24 OK`; `56`/`68`/`97` hlm `0` error/ref warning).
- [Paket Dokumentasi & 15 Diagram Teknis (`docs/revisi_pa1_rendra/`)](./revisi_pa1_rendra/README.md): Indeks pusat dokumen `01`–`05`, checksum pengunci `bab1`–`bab3`, tautan web `app.diagrams.net` ([DRAWIO_LINKS_15_DIAGRAM.md](./revisi_pa1_rendra/diagrams_src/DRAWIO_LINKS_15_DIAGRAM.md)), skrip `export_diagrams.mjs` & `build_links_15.mjs`, `diagrams_a4/`, dan `diagrams_16x9/`.

---

### C. DOKUMEN ARSITEKTUR, PANDUAN AKTIF, DATA UJI, ARSIP, & REFERENSI

1. **Arsitektur & Panduan Operasional (`docs/arsitektur_dan_panduan/`):**
   - [analisa-kontrak.md](./arsitektur_dan_panduan/analisa-kontrak.md): Analisis arsitektur & keputusan desain Smart Contract EIP-1967 Transparent Proxy (sudah diimplementasikan di `smartcontract/`).
   - [ANALISIS_MOCKUP_BALI_TOURIST_ID.md](./arsitektur_dan_panduan/ANALISIS_MOCKUP_BALI_TOURIST_ID.md): Dekonstruksi alur sistem purwarupa Bali Tourist ID & pemetaan ke komponen skripsi.
   - [ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md](./arsitektur_dan_panduan/ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md): Desain *Zero-Exposure Origin*, strict loopback binding `127.0.0.1`, & runbook Cloudflare Tunnel `nenorae.my.id` (sudah aktif).
   - [PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md](./arsitektur_dan_panduan/PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md): Panduan step-by-step setup tunnel & uji eksternal (`Tahap 1–5` sudah berjalan; `Tahap 6–7` mengarah ke eksekusi Fase D/Fase 3 di `../todo/`).
   - [bali-tourist-id Mock Up Final Version.html](./arsitektur_dan_panduan/bali-tourist-id%20Mock%20Up%20Final%20Version.html): Salinan referensi purwarupa antarmuka HTML (identik dengan salinan di root repo).

2. **Bank Data & Hasil Uji Baseline Bab 3 (`docs/data_pengujian/`):**
   - [DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.md](./data_pengujian/DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.md): Rekapitulasi metrik empiris baseline (4 Nov 2026, 262 poin assertion).
   - [DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.json](./data_pengujian/DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.json): Dataset JSON mentah baseline.
   - [TODO_MATRIKS_PENGUJIAN_BAB3.md](./data_pengujian/TODO_MATRIKS_PENGUJIAN_BAB3.md): Checklist pengujian Bab 3 (5 Nov 2026 — **29/29 `[x] Lulus`**).
   - `csv/`: 8 berkas CSV baseline hasil pengujian Bab 3. *(Catatan: Pembaruan dataset `v2` pasca-perbaikan Web3 & Cloudflare dijadwalkan pada Fase 4 / Fase E di `../todo/`.)*

3. **Arsip Historis (`docs/archive/`):**
   - `fase1-results/`: 6 artifak JSON hasil mentah pengujian Fase 1 sebelum konsolidasi Fase B.
   - `legacy-test-e2e/`: 7 catatan historis dari direktori `test-e2e/` yang telah dihapus.
   - [legacy-guides/PANDUAN_SIMULASI_VERIFIKASI_WEB2_WEB3.md](./archive/legacy-guides/PANDUAN_SIMULASI_VERIFIKASI_WEB2_WEB3.md): Panduan simulasi lama (diarsipkan karena skrip acuannya sudah dihapus pada konsolidasi Fase B).

4. **Referensi Skripsi (`docs/skripsi/`):**
   - [bab 3 revisian draf 4 full..pdf..pdf](./skripsi/bab%203%20revisian%20draf%204%20full..pdf..pdf): Naskah acuan metodologi Bab 3.

5. **Dokumen di Root Repo & Komponen Teknis:**
   - [rencana_pengerjaan_qryptaXezsigncore.md](../rencana_pengerjaan_qryptaXezsigncore.md): Rencana integrasi awal Qrypta × ezSign Core; implementasinya dilanjutkan dan direkap di repositori `/home/ganen/qrypta/docs/work/PROGRESS.md` (`Phase 0–10` & `DG2 Fase 1–6`).
   - `BEDAH_TEKNIS_BALI_TOURIST_ID_*.md` (di root): Analisis konseptual mendalam terhadap 3 aplikasi pada mockup HTML (`Government Portal`, `Merchant App`, `Tourist App`).
   - Dokumentasi teknis per komponen kode: [Smart Contract](../smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md), [Middleware](../middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md), [TX-Worker](../tx-worker/Spesifikasi_Teknis_TX_Worker.md).

---

## 3. Tatacara Kerja Pengelolaan Dokumen, Milestone, & Rekap Kerja

Agar struktur dokumentasi tetap rapi, konsisten, dan langsung menunjukkan **mana yang belum** dan **mana yang sudah**, ikuti aturan baku berikut setiap kali merencanakan atau menyelesaikan pekerjaan:

### Langkah 1 — Cek Pekerjaan Sebelum Mulai (`../todo/`)
1. Selalu mulai dari [todo/README.md](../todo/README.md) untuk melihat daftar milestone/rencana yang statusnya masih ⬜ *Belum Dikerjakan*, 🟡 *Parsial*, atau ⚠️ *Belum Ada Rekap*.
2. **Dilarang** menaruh dokumen rencana aktif baru atau laporan hasil kerja (`REKAP_*`) ke dalam `docs/arsitektur_dan_panduan/`.

### Langkah 2 — Membuat Rencana Kerja Baru
1. Saat membuat rencana fitur/pengujian baru yang terdiri atas beberapa milestone:
   - Simpan berkasnya di `../todo/` dengan awalan `RENCANA_<NAMA_MODUL>.md` (atau `TODO_<NAMA_TUGAS>.md` bila berupa pecahan tugas dari rencana induk).
   - Daftarkan baris baru di [todo/README.md](../todo/README.md) dan bagian `A` pada [docs/README.md](./README.md).
2. Jika membuat dokumen arsitektur/desain murni atau panduan setup tanpa daftar milestone tertunda, simpan di `docs/arsitektur_dan_panduan/`.

### Langkah 3 — Menulis Rekap Kerja Saat Milestone Selesai (*Zero Fake-Pass*)
1. Setiap kali satu milestone/fase selesai dikerjakan, **wajib** tulis laporan rekap terpisah di folder modul masing-masing (jangan digabung ke folder arsitektur):
   - Modul Core / Kontrak → `docs/rekap_milestone/REKAP_PENGERJAAN_<...>.md`
   - Modul Basis Data → `docs/migrasi_database/REKAP_MIGRASI_DATABASE_<...>.md`
   - Modul Monitoring → `docs/laporan_monitoring/REKAP_KERJA_MILESTONE_<N>.md`
   - Modul Pengujian Brutal → `docs/rekap_pengujian_brutal/REKAP_KERJA_FASE_<N>_PENGUJIAN_BRUTAL.md`
   - Modul Portal Audit Frontend → `docs/rekap_portal_audit/REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md`
   - Modul Baru Lain → buat folder `docs/rekap_<nama_modul>/` khusus untuk modul tersebut.
2. Terapkan standar **Zero Fake-Pass**: cantumkan perintah uji yang dijalankan, metrik/log riil, `txHash`/bukti verifikasi, serta catat jujur bila ada bagian yang masih gagal atau *pending*.

### Langkah 4 — Menutup & Memindahkan Rencana yang Sudah Tuntas
1. **Belum tuntas sebagian** (contoh: masih ada Fase 3–4 yang belum dikerjakan) → biarkan `RENCANA_*.md` tetap di `../todo/`, lalu catat fase yang sudah selesai pada tabel status di `todo/README.md` dan `docs/README.md`.
2. **Seluruh milestone sudah selesai & seluruh `REKAP_*` sudah ditulis** →
   - Pindahkan berkas `RENCANA_*.md` dari `../todo/` ke folder `docs/rekap_<modul>/` milik modul tersebut (atau hapus/arsipkan berkas `TODO_*.md` pecahan yang sudah tuntas).
   - Jika suatu panduan lama sudah tidak valid karena skrip acuannya dihapus, pindahkan ke `docs/archive/legacy-guides/` dan beri catatan arsip di bagian atas berkas.
3. **Wajib perbarui indeks:** Setiap kali memindah atau menutup item, mutakhirkan status di [todo/README.md](../todo/README.md), `README.md` modul terkait (mis. [docs/laporan_monitoring/README.md](./laporan_monitoring/README.md)), dan [docs/README.md](./README.md).
