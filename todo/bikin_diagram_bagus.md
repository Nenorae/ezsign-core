# TASK: Generate Final Academic Diagrams via MCP draw.io (A4 Print-Ready)

Kamu bertindak sebagai Principal Systems Architect & Technical Illustrator.
Tugasmu adalah membuat file `.drawio` final untuk Bab 4 Tugas Akhir menggunakan MCP `draw.io`, berpedoman mutlak pada `ARCHITECTURE_SSOT.md` dan `DIAGRAM_AUDIT_REPORT.md`.

## ATURAN VISUAL MUTLAK (JIKA DILANGGAR = GAGAL)
1. **Wajib Light Mode (Siap Cetak A4 LaTeX):**
   - Kanvas putih bersih (`#ffffff`), teks hitam pekat (`#1a1a1a`), font `Helvetica` atau `Arial`.
   - Ukuran font: Judul diagram `14pt` bold, Nama Kanonik di dalam kotak `12pt` bold, subteks/label panah `10–11pt` (DILARANG di bawah `10pt`).
   - Palet warna pastel lembut konsisten per layer (border tipis 1px):
     - Clients & Edge: `#dae8fc` (border `#6c8ebf`)
     - EzSign Backend & Async Pipeline: `#d5e8d4` (border `#82b366`)
     - Shared Infrastructure (Redis/Vault/DB): `#fff2cc` (border `#d6b656`)
     - Blockchain & Smart Contracts: `#e1d5e7` (border `#9673a6`)
     - QrypScan Indexing & API: `#ffe6cc` (border `#d79b00`)
2. **Diet Teks Ekstrem (Anti-Dinding Teks):**
   - Setiap kotak HANYA boleh berisi **1 baris Nama Kanonik (bold) + maksimal 2–3 frasa pendek** (maksimal 5 kata per baris). Khusus `fig_01` (Master), HANYA Nama Kanonik tanpa bullet point.
   - **DILARANG** menulis kalimat lengkap, paragraf, atau membuat kotak "Catatan", "Klarifikasi", "Celah Konfigurasi", atau "Legenda Panjang". Semua penjelasan tekstual akan ditulis di narasi LaTeX, bukan di gambar.
   - **Label Panah:** Maksimal 2–4 kata (contoh: `POST /verify-identity`, `HINCRBY +1`, `delegatecall`, `WS Block`).
3. **Layout Bersih:** Gunakan `edgeStyle=orthogonalEdgeStyle;rounded=1;`, jarak antar-node minimal `50px`, dan pastikan tidak ada teks terpotong atau garis menabrak kotak.
4. **Lokasi Output:** Simpan semua file di `./ezsign-core/docs/diagrams_final/`.

## ATURAN PEMECAHAN DIAGRAM TERKENDALI (AUTO-SPLIT GUARDRAIL)
Kamu DIIZINKAN memecah satu target diagram menjadi dua file (`fig_XXa` dan `fig_XXb`) HANYA JIKA memenuhi salah satu syarat berikut:
1. **Sequence Diagram:** Memiliki lebih dari **7 partisipan (lifeline)** atau lebih dari **12 langkah panah**.
2. **Flowchart / Architecture:** Memiliki lebih dari **9 node** (pengecualian hanya untuk `fig_01_master_architecture`).

**Syarat Wajib Saat Memecah:**
- Dilarang memecah menjadi lebih dari 2 bagian (`a` dan `b`).
- Wajib mencantumkan **1 titik sambung eksplisit** di akhir `fig_XXa` dan awal `fig_XXb` (contoh: label `[Lanjut ke fig_06b: Queue web3_ready_queue]`) agar alur tetap kontinu.
- Untuk Sequence Diagram, jika komponen internal sudah memiliki diagram Level 3 sendiri (seperti Smart Contract di `fig_03`), gabungkan menjadi 1 lifeline tunggal alih-alih memecah diagram tanpa perlu.

## ATURAN FAKTA & KONSISTENSI SSOT
1. **Penamaan Kanonik 100%:** Wajib persis mengikuti Bagian 1 `ARCHITECTURE_SSOT.md`.
2. **Domain Tunggal:** Gunakan `*.nenorae.my.id` secara seragam di seluruh diagram.
3. **Zero Ghost Components:** DILARANG memasukkan `GovExceptions`, `Loket Imigrasi`, `PJP Eksternal`, `Hotel PMS`, `ScrDriving` / `SIM Cache`, `GoRouter`, `Riverpod v3`, `Dio`, `backfill.js`, atau `Node Monitor & Health API`.
4. **Koreksi Fakta Wajib:**
   - Status awal `ezsign.audit_log_cache` = `QUEUED` (bukan `PENDING`).
   - `ezsign.idempotency_keys` di `TimescaleDB (qrypscan_db)` (bukan `Redis State Store`).
   - EIP-712 Domain = `"EzSignLogging"` v`"1.0.0"`, `chainId=1337`.
   - `Timelock 48j` di `AccessControlManager` (bukan `EzSignLoggingProxy`).
   - `BTID_REVOKE` memanggil `recordVerification()` (bukan `revokeAuditRecord()`).
   - Jangan gambar panah `NACK -> DLQ` yang aktif di RabbitMQ (cukup tulis label antrean utama saja; celah DLX dijelaskan di teks LaTeX).

## DAFTAR LENGKAP 11 DIAGRAM FINAL

**BATCH 1 (Tier 1 — Inti Evolusi Bab 3):**
1. `fig_01_master_architecture.drawio` — Level 1 Master Architecture (22 komponen kanonik dalam 5 kontainer layer, HANYA Nama Kanonik tanpa bullet point, jalur komunikasi utama saja).
2. `fig_02a_async_pipeline.drawio` — Level 3 Pipeline Asinkron `EzSign TX-Worker` (maks. 8 node: Middleware, RabbitMQ, TX-Worker, Redis, TimescaleDB, Vault KMS, Besu, Indexer + panah singkat `Rollback / GapResolver`).
3. `fig_02b_vault_kms_signing.drawio` — Level 3 Mekanisme Signing `HashiCorp Vault KMS` (maks. 6 node: pemisahan `GUARANTOR_PRIVATE_KEY`, jalur `signMode: "local"` default vs `"plugin"` fallback, dan `eth-wallet-1..10`).
4. `fig_03_smart_contract_eip1967.drawio` — Level 3 Smart Contract Modular EIP-1967 (maks. 8 node: TX-Worker, Besu, Proxy, LogicV1, `AccessControlManager` [Timelock 48j], `NonceRegistry`, `AuditRecordLedger`, dan `GoldToken (IDRT)` — tiap kotak maks. 2 fungsi kunci).
5. `fig_04_qrypscan_indexing_monitoring.drawio` — Level 2 Indexing, Explorer & Monitoring 6 Komponen (`QrypScan Indexer` WS, `QrypScan Historical Indexer` CLI `indexer.js`, `QrypScan GraphQL & Verification API` + 6 health probe paralel, dan `QrypScan Explorer Frontend` termasuk RPC `ContractInteractor`).

**BATCH 2 (Tier 2 — Integrasi Klien & Kriptografi):**
6. `fig_05_web2_vs_web3_dual_queue.drawio` — Level 2 Alur Dual-Queue Web2 (`External Web2 Identity API` -> `web2_pending_signature_queue`) vs Web3 (`web3_ready_queue`).
7. `fig_06_seq_btid_audit_e2e.drawio` — Level 2 Sequence Penerbitan BTID & Audit EIP-712 On-Chain (SSOT Alur A hingga `CONFIRMED`).
8. `fig_07_signature_verification_map.drawio` — Level 3 Peta Verifikasi Kriptografi 5 Titik (S1–S5 dengan `"EzSignLogging"` v`"1.0.0"`, nama kanonik, pemisahan Web2/Web3).

**BATCH 3 (Tier 3 — Realisasi Prototipe Qrypta):**
9. `fig_08_seq_dynamic_qr_handshake.drawio` — Level 2 Sequence Dynamic Rotating QR Handshake Real-Time (SSOT Alur C).
10. `fig_09_seq_idrt_payment_outbox.drawio` — Level 2 Sequence Pembayaran IDRT (Levy/QRIS), Revoke (`recordVerification()`) & Fallback Outbox Offline EIP-191 (`POST /web3/verify-eip191`).
11. `fig_10_icao9303_epassport_flow.drawio` — Level 3 Alur Pembacaan e-Paspor ICAO 9303 pada `Qrypta Mobile App` (MRZ TD3 -> BAC/PACE -> LDS -> Passive Auth -> `LIVENESS_MODE="simulated"`, tanpa `GovExceptions`).

## TARGET BATCH SAAT INI
Kerjakan HANYA **BATCH 1** (`fig_01`, `fig_02a`, `fig_02b`, `fig_03`, `fig_04`) terlebih dahulu. Timpa file lama jika sudah ada. Setelah selesai, laporkan ringkasan jumlah node tiap file lalu berhenti agar saya bisa meninjau visualnya sebelum lanjut ke Batch 2.