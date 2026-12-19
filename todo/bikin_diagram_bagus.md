# TASK: Generate Final Academic Diagrams via MCP draw.io

Kamu bertindak sebagai Principal Systems Architect & Technical Illustrator.
Tugasmu adalah membuat file `.drawio` final untuk Bab 4 Tugas Akhir menggunakan MCP `draw.io`, berpedoman mutlak pada `ARCHITECTURE_SSOT.md` dan `DIAGRAM_AUDIT_REPORT.md`.

## ATURAN MUTLAK (WAJIB DIPATUHI)
1. **Penamaan Kanonik 100%:** Setiap label komponen WAJIB menggunakan nama persis dari Bagian 1 `ARCHITECTURE_SSOT.md` (Canonical Component Registry). Dilarang mengganti istilah atau mengarang nama servis baru.
2. **Domain Tunggal:** Gunakan domain `*.nenorae.my.id` secara seragam di seluruh diagram (selaras dengan RAB Bab 3 & konfigurasi aktif `qrypta`/`qrypscan`). Jika menampilkan `Caddy Reverse Proxy`, tambahkan catatan kecil tentang sinkronisasi domain.
3. **Zero Ghost Components:** DILARANG KERAS memasukkan komponen fiktif dari diagram lama: `GovExceptions`, `Loket Imigrasi`, `PJP Eksternal`, `Hotel PMS`, `ScrDriving` / `SIM Cache`, `GoRouter`, `Riverpod v3`, `Dio`, `backfill.js`, atau `Node Monitor & Health API`.
4. **Koreksi Fakta Wajib:**
   - Status awal `ezsign.audit_log_cache` adalah `QUEUED` (bukan `PENDING`).
   - `ezsign.idempotency_keys` disimpan di `TimescaleDB (qrypscan_db)` (bukan `Redis State Store`).
   - EIP-712 Domain adalah `"EzSignLogging"` versi `"1.0.0"`, `chainId=1337`.
   - `Timelock 48j (172800s)` berada di `AccessControlManager` (bukan `EzSignLoggingProxy`).
   - Pencabutan oleh klien (`BTID_REVOKE`) memanggil `recordVerification()` (bukan `revokeAuditRecord()`).
   - Catat secara jujur pada pipeline RabbitMQ bahwa `ezsign.dlx` dideklarasikan tetapi `x-dead-letter-exchange` belum terikat pada `assertQueue`.
5. **Standar Visual Akademik (Siap Ekspor Vektor PDF untuk LaTeX):**
   - Latar belakang putih bersih, font seragam `Helvetica` atau `Arial` (judul 13pt bold, node 10–11pt, label panah 9pt).
   - Gunakan palet warna pastel lembut yang konsisten per layer di semua file:
     - Clients & Edge: Biru muda (`#dae8fc`, border `#6c8ebf`)
     - EzSign Backend & Async Pipeline: Hijau muda (`#d5e8d4`, border `#82b366`)
     - Shared Infrastructure (Redis/Vault/DB): Kuning/Krem (`#fff2cc`, border `#d6b656`)
     - Blockchain & Smart Contracts: Ungu muda (`#e1d5e7`, border `#9673a6`)
     - QrypScan Indexing & API: Oranye muda (`#ffe6cc`, border `#d79b00`)
   - **Layout Bersih:** Gunakan `edgeStyle=orthogonalEdgeStyle;rounded=1;`, beri jarak antar-node minimal 40–60px agar teks panah tidak menabrak kotak, dan pastikan tidak ada teks terpotong.
6. **Lokasi Output:** Simpan semua file di `./ezsign-core/docs/diagrams_final/`.

## DAFTAR LENGKAP 10 DIAGRAM FINAL
**BATCH 1 (Tier 1 — Inti Evolusi Bab 3):**
1. `fig_01_master_architecture.drawio` — Level 1 Master Architecture (seluruh 22 komponen kanonik, `flowchart LR` dari SSOT §4 Level 1, domain `*.nenorae.my.id`).
2. `fig_02_async_pipeline_txworker_vault.drawio` — Level 3 Pipeline Asinkron `EzSign TX-Worker` & `HashiCorp Vault KMS` (evolusi `diag_09` + `diag_10`: `QUEUED->SUBMITTED->CONFIRMED`, `idempotency_keys` di `TimescaleDB`, `HINCRBY` nonce + `heartbeat` di `Redis State Store`, `signMode: "local"` vs `"plugin"` di Vault, `GapResolver`, catatan celah DLX).
3. `fig_03_smart_contract_eip1967.drawio` — Level 3 Smart Contract Modular EIP-1967 (evolusi `diag_13`: `EzSignLoggingProxy` -> `delegatecall` -> `EzSignLoggingLogicV1` -> node terpisah `AccessControlManager` [Timelock 48j], `NonceRegistry`, `AuditRecordLedger`, serta `GoldToken (IDRT)`).
4. `fig_04_qrypscan_indexing_monitoring.drawio` — Level 2 Indexing, Explorer & Monitoring 6 Komponen (buat ulang `diag_14` sesuai SSOT Alur D: `QrypScan Indexer` WS, `QrypScan Historical Indexer` CLI `indexer.js`, `QrypScan GraphQL & Verification API` dengan 6 health probe paralel, dan `QrypScan Explorer Frontend` termasuk jalur RPC `ContractInteractor`).

**BATCH 2 (Tier 2 — Integrasi Klien & Kriptografi):**
5. `fig_05_web2_vs_web3_dual_queue.drawio` — Level 2 Alur Dual-Queue Web2 vs Web3 (SSOT Alur E: perbandingan jalur `client_type: "web2"` via `External Web2 Identity API` -> `web2_pending_signature_queue` vs `client_type: "web3"` -> `web3_ready_queue`).
6. `fig_06_seq_btid_audit_e2e.drawio` — Level 2 Sequence Penerbitan BTID & Audit EIP-712 On-Chain (buat ulang `diag_04` sesuai SSOT Alur A langkah 1–17 hingga `CONFIRMED`).
7. `fig_07_signature_verification_map.drawio` — Level 3 Peta Verifikasi Kriptografi 5 Titik (evolusi `diag_08`: S1–S5 dengan `"EzSignLogging"` v`"1.0.0"`, nama kanonik, dan pemisahan jalur Web2/Web3).

**BATCH 3 (Tier 3 — Realisasi Prototipe Qrypta):**
8. `fig_08_seq_dynamic_qr_handshake.drawio` — Level 2 Sequence Dynamic Rotating QR Handshake Real-Time (buat ulang `diag_05` sesuai SSOT Alur C: `Qrypta Mobile App`, `Merchant Simulator CLI`, `EzSign Handshake WebSocket Hub`, `EzSign Middleware API`, `Redis State Store`, `TimescaleDB (qrypscan_db)`).
9. `fig_09_seq_idrt_payment_outbox.drawio` — Level 2 Sequence Pembayaran IDRT (Levy/QRIS), Revoke & Fallback Outbox Offline EIP-191 (gabungan `diag_06` + `diag_07`: `merchants/resolve` khusus QRIS, `GoldToken (IDRT)`, polling receipt, cabang offline `OutboxWorker` -> `POST /web3/verify-eip191`, dan `BTID_REVOKE` via `recordVerification()`).
10. `fig_10_icao9303_epassport_flow.drawio` — Level 3 Alur Pembacaan e-Paspor ICAO 9303 pada `Qrypta Mobile App` (edit minor `diag_03`: MRZ TD3 -> BAC/PACE -> LDS -> Passive Auth -> `LIVENESS_MODE="simulated"`, tanpa `GovExceptions`).

## TARGET BATCH SAAT INI
Kerjakan HANYA **BATCH 1** (`fig_01` sampai `fig_04`) terlebih dahulu. Setelah selesai, laporkan ringkasan node dan edge tiap file lalu berhenti agar saya bisa meninjau visualnya sebelum lanjut ke Batch 2.