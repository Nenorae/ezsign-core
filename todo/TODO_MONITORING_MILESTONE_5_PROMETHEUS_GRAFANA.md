# TODO: Monitoring Milestone 5 — Integrasi Prometheus + Grafana

**Dokumen Induk:** [rencana_pembuatan_sistem_monitoring_terpadu.md](../docs/laporan_monitoring/rencana_pembuatan_sistem_monitoring_terpadu.md#L859-L884)  
**Dokumen Pendahulu:** [REKAP_KERJA_MILESTONE_4.md](../docs/laporan_monitoring/REKAP_KERJA_MILESTONE_4.md#L358-L372)  
**Target Output Rekap:** `docs/laporan_monitoring/REKAP_KERJA_MILESTONE_5.md`  
**Status Saat Ini:** ⬜ **Belum Dikerjakan & Belum Ada Rekap Kerjanya**  

---

## Ringkasan Konteks

Milestone 1 s.d. Milestone 4 pada modul Sistem Monitoring Terpadu (`/monitor` di `qrypscan`) telah selesai dikerjakan dan seluruh laporan rekapnya tersedia di [docs/laporan_monitoring/](../docs/laporan_monitoring/).

Satu-satunya milestone yang tersisa pada rencana monitoring terpadu adalah **Milestone 5 (Tahap Lanjutan / Pra-Bab 4)** untuk melengkapi observabilitas dengan telemetri *time-series* Prometheus + Grafana.

---

## Daftar Pekerjaan (Milestone 5)

1. **Deploy Stack Observability (Docker Compose):**
   - [ ] Tambahkan container `prometheus` dengan batas retensi `--storage.tsdb.retention.time=7d` dan *memory limit* `512MB`.
   - [ ] Tambahkan container `grafana` dengan *memory limit* `512MB` dan binding port internal aman (selaras dengan arsitektur loopback `127.0.0.1` pada [ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md](../docs/arsitektur_dan_panduan/ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md)).

2. **Aktivasi Native Metrics Bawaan:**
   - [ ] **Hyperledger Besu:** Aktifkan flag `--metrics-enabled --metrics-host=127.0.0.1 --metrics-port=9545` pada node Besu yang ditargetkan.
   - [ ] **RabbitMQ:** Aktifkan plugin `rabbitmq_prometheus` (port `15692`).
   - [ ] **HashiCorp Vault:** Konfigurasikan blok `telemetry { prometheus_retention_time = "30s" }` untuk endpoint `/v1/sys/metrics`.
   - [ ] **Middleware (Fastify):** Tambahkan `prom-client` pada endpoint `/metrics` untuk merekam durasi HTTP dan rasio error `4xx`/`5xx`.

3. **Pembangunan Custom Exporter Ringan (~100 baris Node.js):**
   - [ ] Ekspos metrik `ezsign_wallet_nonce_drift` (selisih nonce Redis `ezsign:wallet_nonces` vs Besu RPC).
   - [ ] Ekspos metrik `qrypscan_indexer_sync_lag_blocks` (selisih blok Besu vs PostgreSQL).
   - [ ] Ekspos metrik `ezsign_audit_cache_status_total` (jumlah baris per status di `ezsign.audit_log_cache`, di-*scrape* per 15 detik dengan 1 koneksi tunggal).

4. **Penyusunan Dashboard Grafana & Opsional Embed:**
   - [ ] Buat 1 dashboard berisi 5 *row* domain telemetri (*Blockchain Core, KMS & Security, Queue & Worker, Pipeline Status, API Gateway*).
   - [ ] Export JSON dashboard ke repositori Git (*Dashboard-as-Code*).
   - [ ] *(Opsional)* Sematkan 2–3 panel grafik utama Grafana (mis. TPS & Latensi API) ke bagian bawah halaman `/monitor` via `<iframe>`.

---

## Kriteria Penerimaan (*Definition of Done*)

- [ ] Grafana menampilkan grafik historis 5 domain telemetri secara stabil saat dilakukan *stress testing*.
- [ ] File JSON dashboard tersimpan di Git sehingga dapat direproduksi otomatis jika container dibangun ulang.
- [ ] Beban koneksi PostgreSQL & konsumsi RAM server tetap stabil (tidak mengganggu 6 node Besu QBFT).
- [ ] Rekap hasil uji & bukti tangkapan layar ditulis ke `docs/laporan_monitoring/REKAP_KERJA_MILESTONE_5.md`, lalu [docs/laporan_monitoring/README.md](../docs/laporan_monitoring/README.md), [todo/README.md](./README.md), dan [docs/README.md](../docs/README.md) diperbarui.
