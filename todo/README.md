# Daftar Pekerjaan Tertunda & Dokumen Belum Ada Rekap Kerja (`todo/`)

Direktori ini khusus menampung **dokumen rencana (`RENCANA_*`) dan daftar tugas (`TODO_*`) yang milestonenya belum selesai dikerjakan atau belum memiliki dokumen rekap kerja (`REKAP_*`)**.

> [!NOTE]
> Berkas `TODO_MATRIKS_PENGUJIAN_BAB3.md` (29/29 asersi Bab 3, 5 Nov 2026) seluruhnya sudah berstatus `[x] Lulus`, sehingga telah dipindahkan ke [docs/data_pengujian/TODO_MATRIKS_PENGUJIAN_BAB3.md](../docs/data_pengujian/TODO_MATRIKS_PENGUJIAN_BAB3.md) agar folder `todo/` ini hanya memuat pekerjaan yang masih aktif/tertunda.

---

## Ringkasan Backlog Aktif (Urutan Prioritas Eksekusi)

| Urutan | Berkas di `todo/` | Status Saat Ini | Apa yang Belum Selesai | Target Rekap Saat Selesai |
| :---: | :--- | :---: | :--- | :--- |
| **1** | [RENCANA_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md](./RENCANA_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md) | ⬜ **Belum Dikerjakan (Siap Dieksekusi)** | Penyusunan dokumentasi teknis & rekap atas progres yang **sudah diimplementasikan di kode** namun belum terdokumentasi: rekap Portal Audit `qrypscan`, pembaruan `SYSTEM_TECHNICAL_DOCUMENTATION.md` & sinkronisasi monitoring di `qrypscan`, laporan Fase 0 `K-W3` di `qrypta/docs/work/`, serta pemutakhiran doc teknis `smartcontract/`, `middleware/`, dan `tx-worker/` di `ezsign-core`. | Buat/mutakhirkan berkas teknis di masing-masing repo (`ezsign-core`, `qrypscan`, `qrypta`) lalu arsipkan/pindahkan rencana ini saat W-DOC-1 s.d. W-DOC-4 tuntas. |
| **2** | [RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md](./RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md) | ⚠️ **Implementasi Ada / Belum Ada Rekap** | Kode backend GraphQL (`latestAuditEvents`, `auditStats`) & halaman Next.js (`/audits`, `/audit/[id]`, `/audit/user/[userHash]`, `LatestAuditEvents`, `/tx/[txHash]`, `SearchBar.js`) **sudah ada di `/home/ganen/qrypscan`** sejak 22 Okt 2026 dan diuji di `04_ext_qrypscan_explorer_audit.js`. **Belum ada:** verifikasi checklist detail Tahap 1–8 (mis. ekspor JSON/cetak sertifikat) dan **dokumen rekap kerja resminya** *(bagian dari W-DOC-1)*. | Buat `docs/rekap_portal_audit/REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md`, lalu pindahkan berkas rencana ini ke folder tersebut. |
| **3** | [RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md](./RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md) | ⬜ **Belum Dikerjakan** | Seluruh perbaikan **P0 (#1–#4)**, keputusan **P1 (#5–#6)**, dan hardening **P2 (#7–#9)** di repo `/home/ganen/qrypta` belum diterapkan (mis. `txRecoveryServiceProvider`, `main.dart` recovery & `outboxWorker`, `payment_controller`/`erc20_service`, `network_security_config.xml`, `_deriveWsUrl`, `verify_web3_signature.js`, pembaruan `L4_E2E_TEST_SHEET.md`, dan rebuild APK `*.nenorae.my.id`). | Catat di `qrypta/docs/work/` (atau `docs/rekap_pengujian_brutal/REKAP_KERJA_FASE_3_PENGUJIAN_BRUTAL.md` bersama hasil Fase 3), lalu pindahkan rencana ini dari `todo/`. |
| **4** | [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](./RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md) | 🟡 **Parsial (Fase 3 & 4 Belum)** | • **Fase 0, 1, 2, & A/B:** Sudah selesai & direkap di [docs/rekap_pengujian_brutal/](../docs/rekap_pengujian_brutal/).<br>• **Sisa minor Fase 2 / D.1 (A.4.1):** Aktifkan **HSTS** di Dashboard Cloudflare `nenorae.my.id`, lalu ulangi `./run_all_phase2.sh` dari laptop eksternal dengan `tailscale down` & uji probe IPv6 dual-stack.<br>• **Fase 3:** Uji lapangan perangkat fisik HP Android NFC (`E1`–`E24`) & ≥ 2 e-Paspor RI.<br>• **Fase 4 (Fase E):** Regenerasi dataset CSV/grafik `v2` (`benchmark_komprehensif_v2.js`, `generate_visuals_v2.py`) & penutupan `REALITY_GATE_STATUS.md`. | Buat `REKAP_KERJA_FASE_3_PENGUJIAN_BRUTAL.md` & `REKAP_KERJA_FASE_4_PENGUJIAN_BRUTAL.md` di [docs/rekap_pengujian_brutal/](../docs/rekap_pengujian_brutal/), lalu pindahkan berkas master plan ini ke sana. |
| **5** | [TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md](./TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md) | ⬜ **Belum Dikerjakan** | **Milestone 5** dari [rencana_pembuatan_sistem_monitoring_terpadu.md](../docs/laporan_monitoring/rencana_pembuatan_sistem_monitoring_terpadu.md): deploy container Prometheus & Grafana, aktifkan native metrics (Besu, RabbitMQ, Vault, Fastify), buat Custom Exporter Node.js, dan export JSON Dashboard Grafana. *(Milestone 1–4 sudah selesai.)* | Buat `docs/laporan_monitoring/REKAP_KERJA_MILESTONE_5.md`, perbarui [docs/laporan_monitoring/README.md](../docs/laporan_monitoring/README.md), lalu hapus/arsipkan file TODO ini. |

---

## Catatan Dokumen Lain di Luar `docs/`

- **[rencana_pengerjaan_qryptaXezsigncore.md](../rencana_pengerjaan_qryptaXezsigncore.md)** (di root repo): Rencana integrasi awal Qrypta Flutter × ezSign Core (Milestone 1–6). Pekerjaannya telah dilanjutkan dan didokumentasikan pada repositori `qrypta` (`/home/ganen/qrypta/docs/work/PROGRESS.md`, `PHASE_0..10`, dan `DG2_FASE_1..6`).
- **Dokumen Bedah Teknis di root (`BEDAH_TEKNIS_BALI_TOURIST_ID_*.md`)**: Merupakan dokumen analisis arsitektur konseptual dari `bali-tourist-id Mock Up Final Version.html` (bukan daftar milestone kode `ezsign-core`).

---

## Tatacara Menutup Item `todo/`

Ikuti alur baku di [docs/README.md](../docs/README.md):
1. Kerjakan milestone yang ada di berkas rencana/TODO terkait.
2. Tulis dokumen rekap hasil kerja (`REKAP_*`) di folder modul masing-masing di dalam `docs/` dengan bukti riil (*Zero Fake-Pass*).
3. Jika **seluruh** milestone dalam sebuah berkas di `todo/` sudah selesai dan punya `REKAP_*`, pindahkan berkas `RENCANA_*` tersebut ke folder modul rekapnya (atau hapus berkas `TODO_*` turunan) lalu perbarui tabel di `todo/README.md` dan `docs/README.md`.
