# Daftar Pekerjaan Tertunda & Dokumen Belum Ada Rekap Kerja (`todo/`)

Direktori ini khusus menampung **dokumen rencana (`RENCANA_*`) dan daftar tugas (`TODO_*`) yang milestonenya belum selesai dikerjakan atau belum memiliki dokumen rekap kerja (`REKAP_*`)**.

> [!NOTE]
> - `TODO_MATRIKS_PENGUJIAN_BAB3.md` (29/29 asersi Bab 3, 5 Nov 2026) telah dipindahkan ke [docs/data_pengujian/TODO_MATRIKS_PENGUJIAN_BAB3.md](../docs/data_pengujian/TODO_MATRIKS_PENGUJIAN_BAB3.md).
> - `RENCANA_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md` (`W-DOC-1` s.d. `W-DOC-4`) dan `RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md` telah tuntas diverifikasi pada `2026-12-16` dan dipindahkan beserta rekapnya masing-masing ke [docs/rekap_dokumentasi_teknis/](../docs/rekap_dokumentasi_teknis/) serta [docs/rekap_portal_audit/](../docs/rekap_portal_audit/).
> - `RENCANA_REVISI_DOKUMENTASI_DAN_DIAGRAM_PROGRES_PA1.md` (batas lingkup `Qrypta` vs `ezSign`, **13 diagram modular** varian `A4` & `16:9`, protokol **ICAO Doc 9303**, peta 5 signature, kamus library, progres PA 1 + manfaat + kejujuran status pembayaran, rencana PA 2, panduan slide, & pembaruan `bab4.tex`/`bab5.tex` dengan `bab1`–`bab3` *read-only*) telah tuntas pada `2026-12-18` dan dipindahkan beserta rekapnya [REKAP_KERJA_REVISI_PROGRES_PA1.md](../docs/rekap_dokumentasi_teknis/REKAP_KERJA_REVISI_PROGRES_PA1.md) ke [docs/rekap_dokumentasi_teknis/](../docs/rekap_dokumentasi_teknis/) serta paket lengkap di [docs/revisi_pa1_rendra/](../docs/revisi_pa1_rendra/README.md).
> - `RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md` (**P0 #1–#4**, **P1 #5–#6**, **P2 #7–#9**, verifikasi `verify_web3_signature.js`, dan build APK rilis produksi `env/prod.json`) telah tuntas pada `2026-12-16` dan dipindahkan beserta rekapnya ke [docs/rekap_pengujian_brutal/](../docs/rekap_pengujian_brutal/REKAP_KERJA_PERSIAPAN_ANDROID_QRYPTA_FASE_3.md) (serta laporan detail di `/home/ganen/qrypta/docs/work/FASE_3_ANDROID_HARDENING_REPORT.md`).
> - `rangkuman_teknis_pengujian_flutter_ringan_vm_hp_usb_laptop.md` (SOP Zero-Load Laptop VM–HP USB, `rekap_uji.sh`, `analisa_uji.py`, `QA_TELEMETRY`, serta uji destruktif `E3b` & `E18e`) telah dianalisa, dikoreksi (`com.example.qrypta`, `--dart-define-from-file`, Zero-PII R9), dan digabung penuh ke master plan terpadu [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](./RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md) pada `2026-12-16`.

---

## Ringkasan Backlog Aktif (Urutan Prioritas Eksekusi)

| Urutan | Berkas di `todo/` | Status Saat Ini | Apa yang Belum Selesai | Target Rekap Saat Selesai |
| :---: | :--- | :---: | :--- | :--- |
| **1** | [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](./RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md) | 🟡 **Parsial (Fase 3B & 4 Belum)** | • **Fase 0, 1, 2, A/B, & Persiapan Android Fase 3A (`P0–P2`):** Sudah selesai & direkap di [docs/rekap_pengujian_brutal/](../docs/rekap_pengujian_brutal/).<br>• **Tahap 1 / Sisa minor Fase 2 (`A.4.1`):** Aktifkan manual **HSTS** di Cloudflare Dashboard `nenorae.my.id`, lalu verifikasi ulang `./run_all_phase2.sh` dari laptop eksternal (`tailscale down` + IPv6 bila tersedia).<br>• **Tahap 2–4 / Fase 3B (Terpadu VM–HP USB–Laptop):** Uji lapangan perangkat fisik HP Android NFC (`E1`–`E24` + destruktif `E3b` noise OCR & `E18e` memory leak 5–10× DG2) memakai `rekap_uji.sh`, `analisa_uji.py`, & ≥ 2 e-Paspor RI.<br>• **Tahap 5 / Fase 4 (Fase E):** Pipeline data & grafik `v2` (`collect_system_facts_v2.js`, `generate_visuals_v2.py`) & penutupan `REALITY_GATE_STATUS.md`. | Buat `REKAP_KERJA_FASE_3_PENGUJIAN_BRUTAL.md` & `REKAP_KERJA_FASE_4_PENGUJIAN_BRUTAL.md` di [docs/rekap_pengujian_brutal/](../docs/rekap_pengujian_brutal/), lalu pindahkan berkas master plan ini ke sana. |
| **2** | [RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md](./RENCANA_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md) | ⬜ **Belum Dikerjakan (Fase 0–6)** | Rencana rinci 7 fase (Fase 0–6) untuk mengekstrak **17 berkas CSV**, **6 diagram**, **8 grafik 300 DPI** (varian `16:9` Sidang Progres 1 & varian A4 LaTeX tanpa judul dobel), tabel `tblr`/`longtblr`, dan pembaruan **khusus `bab4.tex` & `bab5.tex`** di `buku-pa-pens-latex` (`bab1`–`bab3` *read-only* sudah ACC) berbasis angka riil tanpa label *"pass-pass"*. | Buat `REKAP_KERJA_DATA_DAN_VISUALISASI_SISTEM_LENGKAP.md` di [docs/rekap_pengujian_brutal/](../docs/rekap_pengujian_brutal/), lalu pindahkan berkas rencana ini ke sana. |
| **3** | [TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md](./TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md) | ⬜ **Belum Dikerjakan** | **Milestone 5** dari [rencana_pembuatan_sistem_monitoring_terpadu.md](../docs/laporan_monitoring/rencana_pembuatan_sistem_monitoring_terpadu.md): deploy container Prometheus & Grafana, aktifkan native metrics (Besu, RabbitMQ, Vault, Fastify), buat Custom Exporter Node.js, dan export JSON Dashboard Grafana. *(Milestone 1–4 sudah selesai.)* | Buat `docs/laporan_monitoring/REKAP_KERJA_MILESTONE_5.md`, perbarui [docs/laporan_monitoring/README.md](../docs/laporan_monitoring/README.md), lalu hapus/arsipkan file TODO ini. |
| **4** | [RENCANA_KERJA_PEMBUATAN_14_DIAGRAM_TEKNIS_DRAWIO.md](./RENCANA_KERJA_PEMBUATAN_14_DIAGRAM_TEKNIS_DRAWIO.md) | 🟡 **Sedang Berjalan (14/14 `.drawio` Selesai; Masuk Fase 4)** | Pembuatan ulang **14 diagram teknis monokrom `.drawio`** via MCP `@drawio/mcp` mengacu Proposal Bab 3 ACC (gaya monokrom cetak, judul internal, notasi UML/Sequence/Activity/Topology, + rumus `4.1`–`4.6`, & tambahan `diag_14`). Kelompok A (`diag_01`–`diag_02`), Kelompok B (`diag_03`–`diag_08`), dan Kelompok C (`diag_09`–`diag_14`) selesai; tersisa Fase 4 (export vektor PDF/PNG & integrasi `bab4.tex`). Blueprint lengkap di [05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md](../docs/revisi_pa1_rendra/05_ATURAN_MAIN_DAN_BLUEPRINT_DIAGRAM_TEKNIS_DRAWIO.md). | Buat `REKAP_KERJA_14_DIAGRAM_TEKNIS_DRAWIO.md` di [docs/rekap_dokumentasi_teknis/](../docs/rekap_dokumentasi_teknis/), lalu pindahkan berkas rencana ini ke sana. |

---

## Catatan Dokumen Lain di Luar `docs/`

- **[rencana_pengerjaan_qryptaXezsigncore.md](../rencana_pengerjaan_qryptaXezsigncore.md)** (di root repo): Rencana integrasi awal Qrypta Flutter × ezSign Core (Milestone 1–6). Pekerjaannya telah dilanjutkan dan didokumentasikan pada repositori `qrypta` (`/home/ganen/qrypta/docs/work/PROGRESS.md`, `PHASE_0..10`, `DG2_FASE_1..6`, dan `FASE_0_KW3_EIP712_SIGNER_REPORT.md`).
- **Dokumen Bedah Teknis di root (`BEDAH_TEKNIS_BALI_TOURIST_ID_*.md`)**: Merupakan dokumen analisis arsitektur konseptual dari `bali-tourist-id Mock Up Final Version.html` (bukan daftar milestone kode `ezsign-core`).

---

## Tatacara Menutup Item `todo/`

Ikuti alur baku di [docs/README.md](../docs/README.md):
1. Kerjakan milestone yang ada di berkas rencana/TODO terkait.
2. Tulis dokumen rekap hasil kerja (`REKAP_*`) di folder modul masing-masing di dalam `docs/` dengan bukti riil (*Zero Fake-Pass*).
3. Jika **seluruh** milestone dalam sebuah berkas di `todo/` sudah selesai dan punya `REKAP_*`, pindahkan berkas `RENCANA_*` tersebut ke folder modul rekapnya (atau hapus berkas `TODO_*` turunan) lalu perbarui tabel di `todo/README.md` dan `docs/README.md`.
