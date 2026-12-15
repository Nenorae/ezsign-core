# Indeks Dokumentasi Modular ezSign Core

Dokumentasi repositori telah dirapikan ke dalam struktur modular berikut:

## 1. Rekapitulasi Milestone Pengerjaan (`docs/rekap_milestone/`)
- `MILESTONE_PERBAIKAN_SISTEM_EZSIGN.md`: Master roadmap dan acuan pengerjaan perbaikan sistem.
- `LAPORAN_PENYELESAIAN_PERBAIKAN_EZSIGN.md`: Laporan komprehensif penyelesaian seluruh milestone (1 s.d. 6).
- `LAPORAN_PROGRES_PPT_EZSIGN.md`: Bahan narasi dan struktur materi presentasi progres sistem.
- `REKAP_PENGERJAAN_MILESTONE_1.md`: Milestone 1 (KMS Vault Transit Engine & Gas Limit Fix).
- `REKAP_PENGERJAAN_MILESTONE_2.md`: Milestone 2 (Multi-Worker Concurrency & Round-Robin Pool).
- `REKAP_PENGERJAAN_MILESTONE_3.md`: Milestone 3 (Atomic Recovery, Nonce Drift Resolution & Rollback).
- `REKAP_PENGERJAAN_MILESTONE_4.md`: Milestone 4 (Multi-Queue RabbitMQ & Database Hardening).
- `REKAP_PENGERJAAN_MILESTONE_5.md`: Milestone 5 (Eliminasi Fake-Pass & Strict Exit Codes).
- `REKAP_PENGERJAAN_MILESTONE_6.md`: Milestone 6 (Forensic Audit, Event LogSaved, 2.714+ Audits Mined).

## 2. Migrasi & Pemodelan Basis Data (`docs/migrasi_database/`)
- `RENCANA_MIGRASI_DATABASE_TERPADU.md`: Rencana induk arsitektur migrasi database ke TimescaleDB PostgreSQL.
- `REKAP_MIGRASI_DATABASE_MILESTONE_1.md`: Migrasi skema dasar identity mapping.
- `REKAP_MIGRASI_DATABASE_MILESTONE_2.md`: Optimasi connection pool & isolasi peran user database.
- `REKAP_MIGRASI_DATABASE_MILESTONE_3.md`: Partisi hypertable time-series audit events.
- `REKAP_MIGRASI_DATABASE_MILESTONE_4.md`: Kompresi hypertable, sandbox disaster recovery AES-256-GCM.

## 3. Arsitektur & Perencanaan Sistem (`docs/arsitektur_dan_rencana/`)
- `RENCANA_PERBAIKAN_SISTEM_EZSIGN.md`: Desain perbaikan arsitektur sistem hulu-ke-hilir.
- `RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md`: Desain GraphQL dan UI Portal Audit QrypScan.
- `REKAP_PERUBAHAN_ENV_DAN_KESIAPAN_KONTRAK_2026-10-20.md`: Konfigurasi environment dan deployment Hyperledger Besu.
- `analisa-kontrak.md`: Analisis keamanan dan arsitektur smart contract EIP-1967.
- `PANDUAN_SIMULASI_VERIFIKASI_WEB2_WEB3.md`: Panduan eksekusi simulasi perutean klien Web2 dan Web3.
- `RENCANA_KONSOLIDASI_DAN_PENGHAPUSAN_TEST_PRODUKSI.md`: Rencana standarisasi suite pengujian produksi (`tests/unit/`, `tests/internal/`, `test-e2e-brutal-external/`).
- `REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md` / `FASE_1` / `FASE_2` / `FASE_A_DAN_B`: Rekap kerja pengujian brutal dan remediasi produksi.
- `bali-tourist-id Mock Up Final Version.html`: Purwarupa antarmuka implementasi use-case.

## 4. Bank Data, Arsip Legacy, & Bukti Hasil Uji (`docs/data_pengujian/` & `docs/archive/`)
- `DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.md`: Rekapitulasi lengkap metrik empiris, 262 poin assertion lulus, throughput, latensi, dan konsistensi nonce.
- `DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.json`: Dataset JSON mentah untuk pemrosesan visualisasi grafik.

## 5. Referensi Skripsi (`docs/skripsi/`)
- `bab 3 revisian draf 4 full..pdf..pdf`: Berkas draf Bab 3 metodologi dan desain sistem yang menjadi pedoman pengujian (FUN-01 s/d FUN-04, PERF-01, SEC-01).
