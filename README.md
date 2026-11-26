# ezsign-core

Repositori inti sistem logging audit identitas digital **ezSign** berbasis arsitektur asinkron Web2–Web3 dengan jaringan blockchain privat Hyperledger Besu QBFT.

## Struktur Komponen

- **`smartcontract/`**: Smart contract modular berbasis EIP-1967 Transparent Proxy untuk Hyperledger Besu QBFT. Dikembangkan penuh dengan framework Hardhat dan Solidity 0.8.24.
  - [Dokumentasi Teknis dan Log Perubahan Smart Contract](smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md)
  - [Analisis Arsitektur dan Keputusan Desain](docs/arsitektur_dan_rencana/analisa-kontrak.md)
- **`middleware/`**: Logging Backend API (Web2 Core Domain) berbasis Fastify dan RabbitMQ.
  - [Dokumentasi Teknis Middleware](middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md)
- **`tx-worker/`**: Asynchronous transaction worker penandatanganan via HashiCorp Vault KMS dan injeksi transaksi ke RPC Besu.
  - [Spesifikasi Teknis TX-Worker](tx-worker/Spesifikasi_Teknis_TX_Worker.md)
- **`test-e2e/`**: Skrip dan laporan pengujian end-to-end integrasi sistem.
- **`docs/`**: Dokumentasi modular terpadu (Rekapitulasi Milestone, Migrasi Database, Arsitektur, Data Pengujian, dan Skripsi).
- **`visualisasi_hasil_uji/`**: Artifak grafis dan notebook visualisasi presentasi dosen (300 DPI, rasio 16:9).
