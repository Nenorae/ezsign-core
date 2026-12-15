# Rencana Konsolidasi & Penghapusan Test Tumpang Tindih (Target Skema Produksi Cloudflare)

| Atribut | Nilai |
| :--- | :--- |
| **Dokumen** | Rencana Penghapusan Test Tumpang Tindih & Standarisasi Pengujian Produksi |
| **Tanggal** | 12 Desember 2026 |
| **Baseline Git** | `main` @ `6a8b302` (pasca-push Fase 2 & dokumentasi Cloudflare Tunnel) |
| **Target Produksi Publik** | `https://api.nenorae.my.id`, `wss://api.nenorae.my.id/api/v1/ws/handshake`, `https://indexer.nenorae.my.id/graphql`, `https://explorer.nenorae.my.id`, `https://besu.nenorae.my.id` |
| **Status** | Rencana Siap Eksekusi (Belum Menghapus Berkas) |

---

## 1. Latar Belakang & Prinsip Standarisasi

Repositori `ezsign-core` saat ini menampung **30+ skrip pengujian** dari 5 gelombang pengembangan berbeda (`smartcontract/test/`, `test-e2e/`, skrip milestone/forensik, `benchmark_bab3_komprehensif.js`, `test-e2e-brutal-internal/`, dan `test-e2e-brutal-external/`). Penumpukan ini menimbulkan tiga masalah utama:

1. **Tumpang Tindih 2–4 Lapis:** Skenario yang sama (uji beban 1.000 request, Zero-PII, validasi Web2/Web3, nonce drift, dan audit QrypScan) diuji berulang oleh skrip lama dan skrip baru dengan tingkat ketegasan berbeda.
2. **Skrip Lama Rusak Terhadap Skema Produksi:** Setelah hardening **Fase 0 (`K-W3`)** di [logger_core.js](file:///home/ganen/ezsign-core/middleware/src/service/logger_core.js), [abiEncoder.js](file:///home/ganen/ezsign-core/tx-worker/src/core/abiEncoder.js), dan [tx-worker/src/index.js](file:///home/ganen/ezsign-core/tx-worker/src/index.js) yang mewajibkan alur **Two-Step EIP-712 Challenge–Sign** (`/api/v1/web3/challenge`) dan menghapus fallback Web2 untuk `client_type: "web3"`, sejumlah skrip lama kini gagal atau mengandung *hardcoded fake-pass*.
3. **Ketergantungan `localhost` / `127.0.0.1` / `100.73.28.17`:** Seluruh skrip lama menembak alamat lokal atau IP Tailscale, padahal seluruh layanan publik kini telah online via **Cloudflare Tunnel (`*.nenorae.my.id`)** sesuai [ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/ARSITEKTUR_JARINGAN_DAN_TUNNEL_CLOUDFLARE.md).

### Prinsip Pengujian Baru (Zero Overlap, Production-First)

1. **Satu Sumber Kebenaran (*Single Source of Truth*):** Setiap kapabilitas sistem hanya diuji oleh tepat satu suite kanonikal.
2. **Skema Produksi Terkini Saja:** Wajib mengikuti protokol Web2 + Web3 EIP-712 (`EzSignLogging` v`1.0.0` via `/api/v1/web3/challenge`), EIP-191 Offline Audit (`/api/v1/web3/verify-eip191`), Qrypta Dynamic QR + WebSocket handshake, serta QrypScan GraphQL/Explorer.
3. **Zero `localhost` untuk Seluruh Uji Endpoint Layanan:** Semua pengujian API Gateway, WebSocket, GraphQL, Explorer, dan Besu JSON-RPC **wajib menembak domain Cloudflare produksi (`https://*.nenorae.my.id` & `wss://api.nenorae.my.id/...`)**.
4. **Pemisahan Tegas Layanan Publik vs Infrastruktur Privat:** Sesuai arsitektur *Zero-Exposure Origin*, PostgreSQL (`5432`), RabbitMQ (`5672`/`15672`), Redis (`6379`), dan HashiCorp Vault (`8200`) sengaja tidak diekspos ke Cloudflare. Pengujian yang menyentuh port/komponen privat tersebut dipisahkan secara eksplisit sebagai **Audit Internal Non-Endpoint** atau **Unit Test Terisolasi**, bukan test API `localhost`.

---

## 2. Pemetaan Target Endpoint Produksi Cloudflare

Seluruh skrip pengujian publik dan jalur HTTP/RPC/GraphQL pada suite aktif wajib menggunakan variabel target produksi berikut (tanpa fallback `localhost` untuk endpoint publik):

| Layanan | Variabel Lingkungan | Target Produksi Cloudflare |
| :--- | :--- | :--- |
| Middleware REST API | `EXTERNAL_API_URL` | `https://api.nenorae.my.id` |
| WebSocket Handshake | `EXTERNAL_WS_URL` | `wss://api.nenorae.my.id/api/v1/ws/handshake` |
| QrypScan GraphQL | `EXTERNAL_GRAPHQL_URL` | `https://indexer.nenorae.my.id/graphql` |
| QrypScan Explorer UI | `EXTERNAL_EXPLORER_URL` | `https://explorer.nenorae.my.id` |
| Besu JSON-RPC | `EXTERNAL_RPC_URL` | `https://besu.nenorae.my.id` |

---

## 3. Matriks Keputusan Penghapusan & Konsolidasi Per Berkas

### 3.1 Berkas yang **DIHAPUS** (Total 21 Berkas Pengujian & Skrip Usang)

| Berkas Target Hapus | Alasan Penghapusan (Tumpang Tindih / Rusak / `localhost`) | Digantikan Oleh |
| :--- | :--- | :--- |
| [test-e2e/run_all.sh](file:///home/ganen/ezsign-core/test-e2e/run_all.sh) | Runner legacy `test-e2e/00..08` berbasis `localhost`. | [run_all_phase2.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/run_all_phase2.sh) & `npm test` terpadu |
| [test-e2e/_load_env.sh](file:///home/ganen/ezsign-core/test-e2e/_load_env.sh) | Helper shell khusus untuk skrip bash `test-e2e/*.sh` yang dihapus. | Node `dotenv` / argumen CLI di `_common_ext.js` |
| [test-e2e/00_prasyarat_dan_info.sh](file:///home/ganen/ezsign-core/test-e2e/00_prasyarat_dan_info.sh) | Hardcode `localhost`, masih memeriksa antrean usang `tx_log_queue`. | [01_ext_security_and_port_probe.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/01_ext_security_and_port_probe.sh) + query `systemHealth` di [04_ext_qrypscan_explorer_audit.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js) |
| [test-e2e/01_uji_crypto.sh](file:///home/ganen/ezsign-core/test-e2e/01_uji_crypto.sh) | Wrapper bash hanya untuk `crypto.js`, belum menguji `shared/web3Crypto.js`. | Dipindah ke unit test Node murni (`test/unit/crypto.test.js`) |
| [test-e2e/02_validasi_skema_http.sh](file:///home/ganen/ezsign-core/test-e2e/02_validasi_skema_http.sh) | **RUSAK** di kasus positif Web3 (mengharapkan HTTP `202` untuk signature dummy tanpa `walletAddress`/`challengeId`); target `localhost:3000`. | [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) (`2C`, `2D`) via Cloudflare |
| [test-e2e/03_zero_pii_leak.sh](file:///home/ganen/ezsign-core/test-e2e/03_zero_pii_leak.sh) | Tumpang tindih dengan `01_brutal_web2_upstream.js`, meng-`purge` queue, menembak `localhost:3000`, dan tidak mendeteksi kebocoran PII dalam `metadata`. | [01_brutal_web2_upstream.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/01_brutal_web2_upstream.js) (bagian Zero-PII RMQ/DB) |
| [test-e2e/04_persistensi_mapping.sh](file:///home/ganen/ezsign-core/test-e2e/04_persistensi_mapping.sh) | Menembak `localhost:3000` + CLI `psql`, fallback in-memory lama. | Asersi idempoten `identity_mappings` diserap ke `01_brutal_web2_upstream.js` |
| [test-e2e/05_rantai_middleware_txworker.sh](file:///home/ganen/ezsign-core/test-e2e/05_rantai_middleware_txworker.sh) | Menembak `localhost:3000`, mengecek `tx_log_queue` usang, tumpang tindih dengan E2E Web2 & mixed load. | [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) + [04_brutal_mixed_load_and_race.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/04_brutal_mixed_load_and_race.js) |
| [test-e2e/06_txworker_nonce_kms.sh](file:///home/ganen/ezsign-core/test-e2e/06_txworker_nonce_kms.sh) | 100% tumpang tindih dengan `test_milestone_3_rigorous.js` dan berisiko race condition Redis jika worker aktif. | `test_milestone_3_rigorous.js` (yang dirapikan) |
| [test-e2e/07_end_to_end_onchain.sh](file:///home/ganen/ezsign-core/test-e2e/07_end_to_end_onchain.sh) | Menembak `localhost:3000`, hanya Web2, tidak mencocokkan `tx_hash` spesifik (rawan salah korelasi blok). | [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) (`2A`, `2B`) via Cloudflare |
| [test-e2e/08_beban_konkuren.sh](file:///home/ganen/ezsign-core/test-e2e/08_beban_konkuren.sh) | Menembak `localhost:3000`, hanya mengirim Web2 (variabel `isWeb3` tidak terpakai), tidak memverifikasi `CONFIRMED`/`0x1` untuk 1.000 tx. | [04_brutal_mixed_load_and_race.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/04_brutal_mixed_load_and_race.js) (diarahkan ke Cloudflare) |
| [test-e2e/09_benchmark_bab3_komprehensif.sh](file:///home/ganen/ezsign-core/test-e2e/09_benchmark_bab3_komprehensif.sh) | Wrapper untuk `benchmark_bab3_komprehensif.js` yang rusak. | Data uji baru dari suite produksi Cloudflare + `04_brutal_mixed_load_and_race.js` |
| [scripts/benchmark_bab3_komprehensif.js](file:///home/ganen/ezsign-core/scripts/benchmark_bab3_komprehensif.js) | **RUSAK** pada 500 req Web3 (domain fiktif `"ezSign Identity Registry"`), menembak `127.0.0.1:3000`, dan mengandung 10+ `recordResult(..., true)` *hardcoded fake-pass*. | Suite produksi Cloudflare + skrip agregator CSV jujur (jika butuh regenerasi CSV) |
| [test-e2e/test_m3_lifecycle.js](file:///home/ganen/ezsign-core/test-e2e/test_m3_lifecycle.js) | Menembak `127.0.0.1:3000`, hardcode path `/home/ganen/qrypscan/indexer/src/indexer.js` & `apollo.js`. | [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) + [04_ext_qrypscan_explorer_audit.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js) |
| [test-e2e/test_milestone_4_rigorous.js](file:///home/ganen/ezsign-core/test-e2e/test_milestone_4_rigorous.js) | **RUSAK** di Kelompok 3, 5, dan 6 karena skema Web3 lama tanpa `/web3/challenge`, `walletAddress`, atau `expiryTimestamp`; menembak `localhost:3000`. | [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) + [04_brutal_mixed_load_and_race.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/04_brutal_mixed_load_and_race.js) |
| [test-e2e/test_milestone_5_rigorous.js](file:///home/ganen/ezsign-core/test-e2e/test_milestone_5_rigorous.js) | Meta-test yang hanya memvalidasi perbaikan exit code `00`, `05`, `07`, `08`, dan men-spawn ulang `run_all.sh`. | Penegakan exit code sudah menyatu pada `run_all_phase2.sh` & suite Fase 1 |
| [test-e2e/test_milestone_6_rigorous.js](file:///home/ganen/ezsign-core/test-e2e/test_milestone_6_rigorous.js) | Audit historis DoD Milestone 6 yang bergantung pada file teks statis `LOG_SIMULASI_VERIFIKASI_WEB2_WEB3_POST_FIX.txt` & hardcode `100.73.28.17`. | [03_ext_qrypta_handshake_flow.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js) & [04_ext_qrypscan_explorer_audit.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js) |
| [test-e2e/simulasi_verifikasi_klien_web2_web3.js](file:///home/ganen/ezsign-core/test-e2e/simulasi_verifikasi_klien_web2_web3.js) | **RUSAK** di alur Web3, menembak `localhost:3000`/`100.73.28.17`, menimpa log root. | [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) via Cloudflare |
| [scripts/simulasi_live_onchain_web2_web3.js](file:///home/ganen/ezsign-core/scripts/simulasi_live_onchain_web2_web3.js) | **RUSAK** di alur Web3 tanpa `/web3/challenge`, hardcode `localhost:3000`/`100.73.28.17`. | [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) & [03_ext_qrypta_handshake_flow.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js) |
| [test-e2e-brutal-internal/03_brutal_web3_eip712_e2e.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/03_brutal_web3_eip712_e2e.js) | **100% Tumpang Tindih** dengan `02_ext_web2_web3_torture.js` (bagian `2B`), bedanya versi ini menembak `127.0.0.1:3000`. | [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) (`WEB3_COUNT` dibuat configurable 5–20 via env) |
| [test-e2e-brutal-internal/02_brutal_web3_crypto_attacks.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/02_brutal_web3_crypto_attacks.js) | Bagian HTTP (8 vektor) tumpang tindih dengan `02_ext_web2_web3_torture.js` (`2C`), tetapi masih menembak `127.0.0.1:3000`. | Pindahkan vektor HTTP (`v=0/1/99`, `r=0`, 65-byte garbage, expired TTL, 5x parallel replay) ke `02_ext_web2_web3_torture.js`; pindahkan uji *direct queue poison* ke skrip audit worker internal |

*(Catatan dokumentasi lama di `test-e2e/`: berkas `README.md`, `HASIL_DAN_CATATAN_PERBAIKAN.md`, `HASIL_PENGUJIAN_2026-10-03.*`, `LAPORAN_IMPLEMENTASI_NON_SMARTCONTRACT.md`, `PERUBAHAN_PERBAIKAN_VARIABEL.md`, dan `SKENARIO_SOLUSI_NON_SMARTCONTRACT.md` dipindahkan ke `docs/archive/legacy-test-e2e/` atau dihapus bila tidak lagi diperlukan, agar direktori `test-e2e/` benar-benar bersih.)*

---

### 3.2 Berkas yang **DIPERTAHANKAN & DIMIGRASIKAN** ke Skema Produksi Cloudflare

#### A. Suite Utama Produksi Cloudflare (`test-e2e-brutal-external/` — Zero `localhost`)
Suite ini menjadi **gerbang verifikasi utama (Primary Production Suite)** karena sudah memakai skema Web2 + Web3 EIP-712 + Qrypta + QrypScan dan menembak domain Cloudflare `https://*.nenorae.my.id`:

| Berkas | Peran Kanonikal | Penyempurnaan yang Direncanakan |
| :--- | :--- | :--- |
| [01_ext_security_and_port_probe.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/01_ext_security_and_port_probe.sh) | Audit DNS, WebPKI TLS 1.3, WSS upgrade, CORS, dan penutupan port internal (`5432, 5672, 15672, 6379, 8200`) & backend mentah (`3000, 4000, 3001, 8545`). | Pertahankan apa adanya; sudah bersih & sesuai arsitektur Cloudflare Tunnel. |
| [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) | Uji E2E Web2, E2E Web3 EIP-712 + oracle `ecrecover` calldata, serangan kriptografi Web3, malformed/oversized payload, duplicate `Idempotency-Key` 10x + `409`, dan burst rate-limit `429`. | **Serap & tutup gap:**<br>1. Jadikan `WEB3_COUNT` configurable via env (`EXTERNAL_WEB3_COUNT`, default `5`, bisa `20`).<br>2. Tambahkan vektor `02_brutal_web3_crypto_attacks.js` yang belum ada: random 65-byte garbage, `v=0/1/99`, `r=0`, expired challenge (`ttlSeconds=1`), dan 5x parallel replay race.<br>3. Tambahkan uji `POST /api/v1/web3/verify-eip191` (valid vs signer mismatch/tamper) yang saat ini belum teruji di repo. |
| [03_ext_qrypta_handshake_flow.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js) | Simulasi penuh ekosistem Qrypta (`credentials/btid`, `immigration/evoa`, `notifications/register-token`, `merchants/resolve`, 2-way WSS `/ws/handshake`, Dynamic QR secp256k1 + anti-replay `409`, `BTID_CONSENT`, `BTID_REVOKE`). | **Tutup gap:** Tambahkan uji negatif alur penolakan via `POST /api/v1/verification/requests/:sessionId/respond` (`status: "REJECTED"`) + verifikasi push WSS `consent_rejected` ke merchant. |
| [04_ext_qrypscan_explorer_audit.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js) | Audit seluruh halaman QrypScan Explorer (`/`..`/contracts` + rute detail dinamis), scan chunk `_next/static/*.js` bebas `localhost`/`100.73.28.17`, SSR `__NEXT_DATA__`, stress GraphQL 10x paralel, dan akurasi `systemHealth` vs `https://besu.nenorae.my.id`. | Pertahankan apa adanya; sudah bersih & menyeluruh. |
| [_common_ext.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/_common_ext.js) & [run_all_phase2.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/run_all_phase2.sh) | Helper black-box portabel & runner suite produksi. | Pertahankan sifat portabel (zero dependensi internal server agar tetap bisa dijalankan dari mesin luar jaringan). |

#### B. Suite Unit Kontrak (`smartcontract/`)
| Berkas | Peran Kanonikal | Penyempurnaan yang Direncanakan |
| :--- | :--- | :--- |
| [smartcontract/test/01..06](file:///home/ganen/ezsign-core/smartcontract/test) | Unit & integration test kontrak Solidity di Hardhat EVM (RBAC, NonceRegistry, AuditRecordLedger, LogicV1, Proxy EIP-1967, Security). | 1. Tambah unit test [GoldToken.sol](file:///home/ganen/ezsign-core/smartcontract/contracts/tokens/GoldToken.sol) (`07-GoldToken.test.js`: deploy, mint `onlyOwner`, transfer, approve/transferFrom, zero-address & insufficient balance revert).<br>2. Lengkapi test kosong pada [04-EzSignLoggingLogicV1.test.js:425](file:///home/ganen/ezsign-core/smartcontract/test/04-EzSignLoggingLogicV1.test.js#L425) dengan skenario proxy admin terpisah agar tidak kosong.<br>3. Bersihkan duplikasi kecil di `06-Security.test.js` (nonce domain separation yang sudah diuji di `02`). |
| [smartcontract/hardhat.config.js](file:///home/ganen/ezsign-core/smartcontract/hardhat.config.js) & [verify-deployment.js](file:///home/ganen/ezsign-core/smartcontract/scripts/verify-deployment.js) | Verifikasi kontrak ter-deploy di Besu QBFT. | Ubah default network `besu` di `hardhat.config.js` agar membaca `EXTERNAL_RPC_URL` / `BESU_RPC_URL` dengan fallback produksi `https://besu.nenorae.my.id` (bukan `127.0.0.1:8545`), sehingga `npx hardhat run scripts/verify-deployment.js --network besu` bisa mengecek chain langsung via Cloudflare. |

#### C. Suite Audit & Chaos Internal Server (Khusus Komponen Non-Publik)
Komponen ini **hanya** dijalankan dari dalam server untuk menguji lapisan yang sengaja diblokir dari Cloudflare (PostgreSQL `5432`, RabbitMQ `5672`, Redis `6379`, Vault `8200`, OS process), dengan seluruh pemanggilan RPC/GraphQL/API tetap diarahkan ke endpoint **Cloudflare (`https://*.nenorae.my.id`)**:

| Berkas | Peran Unik yang Dipertahankan | Perubahan Agar Selaras Skema Produksi |
| :--- | :--- | :--- |
| [01_brutal_web2_upstream.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/01_brutal_web2_upstream.js) | Menguji jalur `MOCK_EZSIGN_API=false` (`404`, `500`, timeout `150ms`), Zero-PII langsung pada payload RabbitMQ (`nik`/`fullName` root & `metadata`), dan serapan uji idempoten `identity_mappings` (dari `04_persistensi_mapping.sh`). | Hapus duplikasi pengecekan E2E `200 Valid -> GraphQL` (sudah diuji di `02_ext_web2_web3_torture.js`), atau arahkan cek RPC/GraphQL-nya ke `https://besu.nenorae.my.id` & `https://indexer.nenorae.my.id/graphql`. |
| [04_brutal_mixed_load_and_race.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/04_brutal_mixed_load_and_race.js) | Stress test campuran 1.000 request (500 Web2 + 500 Web3 EIP-712 + 25 HTTP poison + 25 queue poison), audit `1000/1000` `CONFIRMED` & `0x1`, log `nonce too low == 0`, dan `totalDrift === 0`. | Ubah [_common.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/_common.js) agar `middlewareUrl`, `besuRpcUrl`, dan `graphqlUrl` default-nya mengarah ke **`https://api.nenorae.my.id`**, **`https://besu.nenorae.my.id`**, dan **`https://indexer.nenorae.my.id/graphql`** (bukan `127.0.0.1`), serta serap 4 kasus *direct queue poison* dari `02_brutal_web3_crypto_attacks.js` jika perlu diuji terpisah. |
| [05_brutal_infra_chaos.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/05_brutal_infra_chaos.sh) + [_chaos_helper.js](file:///home/ganen/ezsign-core/test-e2e-brutal-internal/_chaos_helper.js) | Chaos engineering: mematikan 2/6 & 3/6 validator Besu, `SIGKILL` `tx-worker` & `vault`, restart `redis`, audit `GapResolver`, dan cek `syncLag === 0`. | Arahkan `sendBatch`, `block_info`, dan `check_qrypscan_sync` di `_chaos_helper.js` agar memukul endpoint Cloudflare (`https://*.nenorae.my.id`) lewat `_common.js` yang sudah diperbarui. |
| [test-e2e/test_m4_hardening.js](file:///home/ganen/ezsign-core/test-e2e/test_m4_hardening.js) | Audit pool DB `<= 60%`, backup terenkripsi AES-256-GCM + dry-run restore, alert antrean `QUEUED` stuck, kompresi TimescaleDB, dan konsistensi `docker-compose.yml` / `.env.example`. | Pindahkan dari `test-e2e/` ke direktori baru (mis. `tests/internal/test_db_hardening.js`) agar folder `test-e2e/` bisa dihapus bersih. |
| [test-e2e/test_milestone_3_rigorous.js](file:///home/ganen/ezsign-core/test-e2e/test_milestone_3_rigorous.js) | Uji atomik Redis `decrementNonce`, underflow guard `0`, 50 concurrent +/-, `reset-nonce.js`, rollback/timeout/`nonce too low` di `processMessage`, dan empty tx EIP-155 signing. | Pindahkan ke `tests/internal/test_worker_nonce_recovery.js`, ubah RPC ke `EXTERNAL_RPC_URL` (`https://besu.nenorae.my.id`), hapus bagian `GapResolver` yang sudah diuji `05_brutal_infra_chaos.sh` (atau isolasi kunci Redis agar aman jika worker berjalan). |
| **Baru:** Unit Test Kripto Node (`tests/unit/crypto.test.js`) | Menggantikan `01_uji_crypto.sh` sekaligus menguji modul kritis `shared/web3Crypto.js` (`canonicalJsonStringify`, `computeCanonicalDataHash`, `computeVerificationDigest`, `parseAndValidateStrictEcdsaSignature`, `verifyStrictEip712Signature`, `verifyStrictEip191Signature`) tanpa memerlukan service aktif. | Dibuat baru menggunakan `node:test` + `node:assert` (zero dependency tambahan). |

---

## 4. Struktur Direktori Target Pasca-Konsolidasi

```text
ezsign-core/
├── package.json                          # Tambah script runner terpadu (test:unit, test:prod, test:internal)
├── smartcontract/
│   └── test/                             # Layer 1A: Unit & Proxy Solidity (01..06 + 07-GoldToken.test.js)
├── tests/                                # Layer 1B & Layer 3 (menggantikan test-e2e/ lama)
│   ├── unit/
│   │   └── crypto.test.js                # Unit test murni shared/web3Crypto.js & middleware/src/utils/crypto.js
│   └── internal/                         # Audit white-box komponen privat (DB/RMQ/Redis/Vault/Chaos)
│       ├── _common.js                    # Endpoint publik default ke https://*.nenorae.my.id (zero 127.0.0.1 API)
│       ├── _chaos_helper.js
│       ├── 01_web2_upstream_and_pii.js   # Dari 01_brutal_web2_upstream.js + upsert DB check
│       ├── 02_mixed_load_and_race.js     # Dari 04_brutal_mixed_load_and_race.js + direct queue poison
│       ├── 03_infra_chaos.sh             # Dari 05_brutal_infra_chaos.sh
│       ├── 04_worker_nonce_recovery.js   # Dari test_milestone_3_rigorous.js
│       ├── 05_db_hardening.js            # Dari test_m4_hardening.js
│       └── run_internal_audit.sh
└── test-e2e-brutal-external/             # Layer 2 (UTAMA): Black-Box Produksi via Cloudflare (https://*.nenorae.my.id)
    ├── 01_ext_security_and_port_probe.sh
    ├── 02_ext_web2_web3_torture.js       # + vektor Web3 lengkap & POST /web3/verify-eip191
    ├── 03_ext_qrypta_handshake_flow.js   # + uji REJECTED /verification/requests/:sessionId/respond
    ├── 04_ext_qrypscan_explorer_audit.js
    ├── _common_ext.js
    ├── package.json
    └── run_all_phase2.sh
```

*(Catatan: Direktori `test-e2e-brutal-external/` dapat tetap memakai namanya agar referensi dokumen & panduan setup yang sudah ada tidak putus, atau dipanggil langsung melalui `npm run test:prod` dari `package.json` root).*

---

## 5. Prasyarat Kode & Operasional Sebelum Menjalankan Suite Produksi Penuh

Agar suite produksi Cloudflare (`test-e2e-brutal-external/`) dan uji beban (`02_mixed_load_and_race.js`) dapat lulus **100% secara jujur**, tiga cacat sistem yang telah terdeteksi di Fase 1 dan Fase 2 wajib diselesaikan sebelum atau bersamaan dengan eksekusi konsolidasi:

1. **Cluster Besu & QrypScan Indexer Aktif:** Pastikan `./ezsign-ctl.sh start` dan `/home/ganen/qrypscan/start_services.sh` berjalan agar `https://besu.nenorae.my.id` tidak membalas `502 Bad Gateway`.
2. **Bug Rate-Limit Window di [ezsign-ctl.sh](file:///home/ganen/ezsign-core/ezsign-ctl.sh#L57):** Perbaiki pemuatan `.env` (`export $(grep ... | xargs -d '\n')` yang memotong `RATE_LIMIT_WINDOW=1 minute` menjadi `1` ms) agar uji burst `HTTP 429` pada `02_ext_web2_web3_torture.js` lulus.
3. **Sanitasi PII `metadata` & Bug Mempool `GapResolver`:**
   - Tolak atau sanitasi key sensitif (`nik`, `identityNumber`, `fullName`) di dalam objek `metadata` pada [controller.js](file:///home/ganen/ezsign-core/middleware/src/api/controller.js) / [logger_core.js](file:///home/ganen/ezsign-core/middleware/src/service/logger_core.js).
   - Perbaiki [gapResolver.js](file:///home/ganen/ezsign-core/tx-worker/src/jobs/gapResolver.js#L66-L109) agar tidak menyuntikkan transaksi kosong di `latestRpcNonce` saat mempool masih penuh transaksi berurutan yang sehat (`pendingNonce === redisNonce`).

---

## 6. Tahapan Eksekusi Rencana (Checklist Implementasi)

### Fase A — Memperkaya Suite Produksi Cloudflare & Memperbaiki Endpoint Target
- [ ] Perbarui `test-e2e-brutal-external/02_ext_web2_web3_torture.js` untuk mencakup: `EXTERNAL_WEB3_COUNT`, vektor `v=0/1/99`, `r=0`, random 65-byte garbage, expired challenge, 5x parallel replay race, dan uji `POST /api/v1/web3/verify-eip191`.
- [ ] Perbarui `test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js` untuk menguji `POST /api/v1/verification/requests/:sessionId/respond` (`REJECTED` + WS push `consent_rejected`).
- [ ] Perbarui `test-e2e-brutal-internal/_common.js` (dan `_chaos_helper.js`) agar URL API, GraphQL, dan Besu RPC default-nya menunjuk ke `https://api.nenorae.my.id`, `https://indexer.nenorae.my.id/graphql`, dan `https://besu.nenorae.my.id` (bukan `127.0.0.1`).
- [ ] Perbarui `smartcontract/hardhat.config.js` agar network `besu` mendukung endpoint produksi `https://besu.nenorae.my.id`.

### Fase B — Relokasi Unit/Internal Test & Penambahan Test Gap
- [ ] Buat `tests/unit/crypto.test.js` (`node:test`) untuk `shared/web3Crypto.js` & `middleware/src/utils/crypto.js`.
- [ ] Buat `smartcontract/test/07-GoldToken.test.js` dan perbaiki test kosong di `04-EzSignLoggingLogicV1.test.js:425`.
- [ ] Pindahkan dan rapikan `test_m4_hardening.js`, `test_milestone_3_rigorous.js`, dan skrip `test-e2e-brutal-internal/` (`01`, `04`, `05`) ke `tests/internal/`.

### Fase C — Penghapusan Berkas Tumpang Tindih & Usang
- [ ] Hapus seluruh skrip usang di `test-e2e/` (`00..09`, `run_all.sh`, `_load_env.sh`, `test_m3_lifecycle.js`, `test_milestone_4..6_rigorous.js`, `simulasi_verifikasi_klien_web2_web3.js`), serta arsipkan dokumen historisnya jika masih diperlukan.
- [ ] Hapus `scripts/benchmark_bab3_komprehensif.js` dan `scripts/simulasi_live_onchain_web2_web3.js`.
- [ ] Hapus `test-e2e-brutal-internal/02_brutal_web3_crypto_attacks.js` dan `03_brutal_web3_eip712_e2e.js` setelah vektor uniknya masuk ke Layer 2 & Layer 3.
- [ ] Perbarui `package.json` root (`test`, `test:unit`, `test:contracts`, `test:prod`, `test:internal`), `README.md`, dan `docs/README.md` agar tidak lagi mereferensikan skrip yang dihapus.

### Fase D — Verifikasi Pasca-Konsolidasi (Wajib Hijau)
1. **Unit & Kontrak:**
   ```bash
   cd /home/ganen/ezsign-core/smartcontract && npx hardhat test
   node --test /home/ganen/ezsign-core/tests/unit/crypto.test.js
   ```
2. **Suite Produksi Cloudflare (Dari Luar Jaringan / Tanpa Localhost):**
   ```bash
   cd /home/ganen/ezsign-core/test-e2e-brutal-external
   ./run_all_phase2.sh \
     --api-url https://api.nenorae.my.id \
     --graphql-url https://indexer.nenorae.my.id/graphql \
     --explorer-url https://explorer.nenorae.my.id \
     --rpc-url https://besu.nenorae.my.id \
     --probe-hosts 103.24.56.35
   ```
3. **Audit Internal Non-Endpoint (Dari Host Server Saat Maintenance/QA):**
   ```bash
   cd /home/ganen/ezsign-core
   bash tests/internal/run_internal_audit.sh
   ```
