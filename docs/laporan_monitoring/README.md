# DOKUMENTASI SISTEM MONITORING TERPADU (SINGLE-PANE-OF-GLASS)
**Ekosistem: Hyperledger Besu × EzSign-Core × QrypScan × Qrypta**

Direktori ini memuat seluruh dokumen arsitektur, perencanaan kebutuhan, dan laporan rekap kerja per milestone (*zero fake pass*) untuk implementasi dashboard monitoring terpadu.

---

## 📑 Daftar Dokumen & Laporan Per Milestone

| Dokumen | Deskripsi | Status |
| :--- | :--- | :---: |
| [**Rencana Pembuatan Sistem Monitoring Terpadu**](./rencana_pembuatan_sistem_monitoring_terpadu.md) | Dokumen master kebutuhan sistem, arsitektur solusi terpadu, spesifikasi fungsional/non-fungsional, dan peta milestone 1–5. | **Approved** |
| [**Analisis Interaksi Sistem Monitoring**](./ANALISIS_INTERAKSI_SISTEM_MONITORING.md) | Analisis menyeluruh interaksi antar-layanan (Besu RPC, Vault KMS, RabbitMQ, Redis, Middleware, Indexer). | **Approved** |
| [**Dokumentasi Reset Blockchain & Redeployment**](./DOKUMENTASI_RESET_BLOCKCHAIN_DAN_REDEPLOYMENT.md) | Prosedur operasional reset state jaringan QBFT Besu 6-node, migrasi database, dan konfigurasi kontrak. | **Verified** |
| [**Rekap Kerja Milestone 1**](./REKAP_KERJA_MILESTONE_1.md) | **Ekspansi Skema Database & Error Instrumentation:** Penambahan kolom `error_stage` & `updated_at`, standarisasi konstanta tahap error, heartbeat Redis TTL 15s. | **Selesai (100%)** |
| [**Rekap Kerja Milestone 2**](./REKAP_KERJA_MILESTONE_2.md) | **Backend Aggregated Health Check & Pipeline API:** GraphQL schema & resolver (`systemHealth`, `pipelineMonitor`, `pipelineSummary`), strict timeout 2.000 ms, in-memory cache 4s. | **Selesai (100%)** |
| [**Rekap Kerja Milestone 3**](./REKAP_KERJA_MILESTONE_3.md) | **Laman Web Monitoring Terpadu (`/monitor`):** UI Single-Pane-of-Glass di Next.js frontend, 6 service health cards, visual 3-step pipeline stepper, drawer diagnostik error & saran perbaikan CLI, kontrol pause/resume. | **Selesai (100%)** |
| [**Rekap Kerja Milestone 4**](./REKAP_KERJA_MILESTONE_4.md) | **Chaos Testing & Validasi Demo:** Pengujian injeksi kegagalan (TX-Worker crash/STUCK, Vault down, Besu RPC outage, RabbitMQ flood) via CDP headless Chrome & validasi 0 connection leak. | **Selesai (100%)** |
| [**Milestone 5 — Prometheus + Grafana**](../../todo/TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md) | **Stack Observability Akademis (Pra-Bab 4):** Deploy Prometheus & Grafana, aktivasi native metrics (Besu, RabbitMQ, Vault, Fastify), Custom Exporter Node.js, dan Dashboard-as-Code JSON. | **Belum Dikerjakan** |

---

## 🚀 Panduan Menjalankan Layanan

Untuk menjalankan seluruh stack QrypScan (API port 4000, Frontend port 3001, Indexer WebSocket):
```bash
./start_services.sh
```

Untuk menghentikan seluruh layanan:
```bash
./stop_services.sh
```

Akses Dashboard Monitoring di Browser:
- **Lokal:** `http://localhost:3001/monitor`
- **Tailscale VPN:** `http://100.73.28.17:3001/monitor`
- **GraphQL Playground:** `http://localhost:4000/graphql`
