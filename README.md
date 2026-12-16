# ezsign-core

Repositori inti sistem logging audit identitas digital **ezSign** berbasis arsitektur asinkron Web2–Web3 dengan jaringan blockchain privat Hyperledger Besu QBFT.

## Struktur Komponen

- **`smartcontract/`**: Smart contract modular berbasis EIP-1967 Transparent Proxy untuk Hyperledger Besu QBFT. Dikembangkan penuh dengan framework Hardhat dan Solidity 0.8.24.
  - [Dokumentasi Teknis dan Log Perubahan Smart Contract](smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md)
  - [Analisis Arsitektur dan Keputusan Desain](docs/arsitektur_dan_panduan/analisa-kontrak.md)
- **`middleware/`**: Logging Backend API (Web2 Core Domain) berbasis Fastify dan RabbitMQ.
  - [Dokumentasi Teknis Middleware](middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md)
- **`tx-worker/`**: Asynchronous transaction worker penandatanganan via HashiCorp Vault KMS dan injeksi transaksi ke RPC Besu.
  - [Spesifikasi Teknis TX-Worker](tx-worker/Spesifikasi_Teknis_TX_Worker.md)
- **`tests/unit/`**: Unit test Node murni (`node:test`) untuk kriptografi EIP-712/EIP-191, `piiGuard`, rate-limiter Fastify, dan `GapResolver`.
- **`tests/internal/`**: Audit white-box komponen privat (Web2 upstream stub, RabbitMQ Zero-PII, mixed load 1.000 tx, chaos engineering, worker nonce recovery, dan DB hardening) yang diarahkan ke endpoint produksi Cloudflare.
- **`test-e2e-brutal-external/`**: Suite black-box produksi kanonikal (`npm run test:prod`) melalui domain Cloudflare publik (`https://*.nenorae.my.id`).
- **`docs/`**: Dokumentasi modular terpadu ([Indeks & Tatacara Kerja](docs/README.md): Rekapitulasi Milestone Core, Portal Audit QrypScan, Dokumentasi Teknis Lintas Proyek, Pengujian Brutal, Migrasi Database, Sistem Monitoring, Arsitektur & Panduan, Data Pengujian, Arsip Legacy, dan Skripsi).
- **`todo/`**: Daftar rencana kerja dan milestone aktif yang belum tuntas atau belum memiliki rekap kerja ([Daftar Backlog](todo/README.md)).
- **`visualisasi_hasil_uji/`**: Artifak grafis dan notebook visualisasi presentasi dosen (300 DPI, rasio 16:9).

## Menjalankan Pengujian

- `npm test` — Menjalankan unit test Node (`tests/unit/*.test.js`) dan unit test smart contract Hardhat (`smartcontract/test/*.test.js`).
- `npm run test:prod` — Menjalankan suite produksi black-box eksternal (`test-e2e-brutal-external/run_all_phase2.sh`).
- `npm run test:internal` — Menjalankan suite audit komponen internal (`tests/internal/run_internal_audit.sh`).
