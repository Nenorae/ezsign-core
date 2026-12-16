# Rencana Kerja: Penyusunan Dokumentasi Teknis Atas Progres yang Belum Terdokumentasi (`ezsign-core` × `qrypscan` × `qrypta`)

> [!NOTE]
> **Status Arsip (Selesai 100% — `2026-12-16`):** Seluruh Workstream `W-DOC-1` s.d. `W-DOC-4` pada rencana kerja ini telah diselesaikan dan diverifikasi secara nyata tanpa *fake pass*. Lihat laporan lengkap hasil eksekusi pada [REKAP_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md](./REKAP_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md).

**Tanggal Penyusunan:** 16 Desember 2026  
**Cakupan:** Seluruh progres kode/fitur yang **sudah diimplementasikan** di `qrypscan`, `qrypta`, dan `ezsign-core`, namun **belum memiliki dokumen teknis maupun laporan rekap kerja (`REKAP_*`)**.  
**Prinsip Utama:** **Zero Fake-Pass** — seluruh klaim, status, nama simbol, dan hasil uji yang ditulis ke dokumen teknis wajib diverifikasi langsung dari kode sumber dan eksekusi nyata. Pekerjaan yang memang belum dikerjakan di kode tidak boleh dibuatkan laporan selesai terlebih dahulu.

---

## Ringkasan Peta Kesenjangan Dokumentasi

| Workstream | Repositori Target | Progres Kode yang Sudah Ada | Kekosongan Dokumentasi yang Harus Ditulis | Prioritas |
| :--- | :--- | :--- | :--- | :---: |
| **W-DOC-1** | `qrypscan` + `ezsign-core` | Portal Audit `/audits`, `/audit/[id]`, `/audit/user/[userHash]`, GraphQL `ezsign` (`4c0ec33`) | Belum ada `REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md` untuk menutup `RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md`. | **P0** |
| **W-DOC-2** | `qrypscan` (+ `besu`) | Modul `ezsign`, `monitor` (`/monitor`, `9fa7ad3`), `token` (`4783edc`), `ezsignEventProcessor`, & fix verifikasi kontrak (4 Des) | `SYSTEM_TECHNICAL_DOCUMENTATION.md` & doc teknis modular `qrypscan` belum diperbarui; `REKAP_KERJA_MILESTONE_4.md` & `README.md` monitoring di `qrypscan` belum tersinkron/ter-commit. | **P1** |
| **W-DOC-3** | `qrypta` | Implementasi `K-W3` EIP-712/191 Fase 0 (`web3_eip712_signer.dart`, 19 file WIP, `external_test.json`, `292/292` tests) | Di `qrypta/docs/work/`, laporan progres masih berhenti per 3 Des 2026; belum ada laporan khusus Fase 0 `K-W3` maupun entri di `PROGRESS.md` & `qrypta/docs/README.md`. | **P1** |
| **W-DOC-4** | `ezsign-core` | `GoldToken.sol`, `shared/{web3Crypto,piiGuard,errorStages}.js`, Qrypta APIs, `002_qrypta_backend_tables.sql`, rate-limit Cloudflare, `GapResolver` mempool guard, & `tests/{unit,internal}` | `smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md` (9 Okt), `middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md` (1 Okt), dan `tx-worker/Spesifikasi_Teknis_TX_Worker.md` (16 Sep) belum dimutakhirkan. | **P2** |

---

## Workstream 1 (P0): Penutupan Rekap Portal Audit EzSign (`qrypscan` × `ezsign-core`)

**Rujukan Rencana:** [RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md](../rekap_portal_audit/RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md)  
**Target Output:** [REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md](../rekap_portal_audit/REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md) (di `ezsign-core`)

### Cakupan Verifikasi & Penulisan
1. **Verifikasi Backend GraphQL (`/home/ganen/qrypscan/api/src/features/ezsign/`):**
   - [x] Verifikasi ulang kesesuaian `ezsign.schema.js`, `ezsign.resolver.js`, dan `ezsign.service.js` (`latestAuditEvents`, `auditStats`, `auditEvent`, `auditEventsByUser`, `auditCacheByCorrelationId`, `auditEventsByTx`, `auditCacheByTxHash`).
2. **Verifikasi Frontend Explorer (`/home/ganen/qrypscan/frontend/`):**
   - [x] Verifikasi rute & komponen Tahap 2–7: `lib/api.js` (zero hardcoded IP & `console.log`), `components/layout/Header.js`, `components/SearchBar.js`, `pages/audits.js`, `pages/audit/[id].js` (termasuk fungsi *Print* `window.print()` dan unduh bukti JSON `Blob`), `pages/audit/user/[userHash].js`, `pages/index.js` + `components/LatestAuditEvents.js`, dan `pages/tx/[txHash].js`.
   - [x] Catat secara jujur temuan di luar lingkup rencana (mis. sisa fallback `100.92.191.4` pada `components/ContractDetails.js` & `components/ContractInteractor.js`) agar tidak ada blind spot yang disembunyikan.
3. **Verifikasi Build & Uji Live (Tahap 8):**
   - [x] Catat hasil `next build` produksi terbaru dan hasil eksekusi aktual [04_ext_qrypscan_explorer_audit.js](../../test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js) (`HTTP 200` pada `/audits` & rute dinamis, `0` kebocoran IP internal).
4. **Penutupan Item `todo/`:**
   - [x] Buat folder `docs/rekap_portal_audit/` di `ezsign-core` dan simpan `REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md`.
   - [x] Pindahkan `todo/RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md` ke `docs/rekap_portal_audit/`, lalu perbarui [todo/README.md](../../todo/README.md) dan [docs/README.md](../README.md).

---

## Workstream 2 (P1): Pembaruan Dokumentasi Teknis & Sinkronisasi Monitoring (`qrypscan`)

**Lokasi Target:** `/home/ganen/qrypscan/` (dan sinkronisasi salinan ke `/home/ganen/besu/docs/laporan_monitoring/`)

### Cakupan Pekerjaan Dokumentasi
1. **Sinkronisasi Dokumentasi Monitoring di `qrypscan`:**
   - [x] Perbarui `/home/ganen/qrypscan/docs/laporan_monitoring/README.md` agar mencantumkan baris **Rekap Kerja Milestone 4** (`REKAP_KERJA_MILESTONE_4.md`) dan status **Milestone 5 (Belum Dikerjakan)**, selaras dengan [docs/laporan_monitoring/README.md](../laporan_monitoring/README.md).
   - [x] Rapikan dan commit perubahan dokumentasi monitoring di `qrypscan` (`REKAP_KERJA_MILESTONE_4.md` yang masih untracked serta `rencana_pembuatan_sistem_monitoring_terpadu.md` yang termodifikasi).
   - [x] Salin `REKAP_KERJA_MILESTONE_4.md`, `rencana_pembuatan_sistem_monitoring_terpadu.md`, dan `README.md` terbaru ke `/home/ganen/besu/docs/laporan_monitoring/` agar ketiga repo tidak berbeda versi.
2. **Pembaruan Dokumentasi Teknis Arsitektur QrypScan (Pasca-Komit `8ea06af`):**
   - [x] Mutakhirkan `/home/ganen/qrypscan/SYSTEM_TECHNICAL_DOCUMENTATION.md` untuk menambahkan modul yang belum tercantum:
     - **Backend API:** modul `features/ezsign/` (query audit & cache off-chain), modul `features/monitor/` (`systemHealth`, `pipelineMonitor`, `pipelineSummary`, timeout 2.000 ms, in-memory cache 4s), dan pembaruan `features/contracts/` (verifikasi bytecode/compiler/proxy per 4 Des 2026).
     - **Frontend:** halaman `/audits`, `/audit/[id]`, `/audit/user/[userHash]`, `/monitor`, komponen `components/ezsign/*`, `components/monitor/*`, `LatestAuditEvents.js`, dan pemisahan `GRAPHQL_INTERNAL_URL` SSR vs `NEXT_PUBLIC_GRAPHQL_API_URL` di `lib/api.js`.
     - **Indexer:** `src/ezsignProcessor.js`, `src/processors/ezsignEventProcessor.js`, `src/db/queries/ezsign.js`, `src/db/schemas/07_ezsign_schema.sql` & `08_ezsign_audit_events.sql`, dan `src/jobs/auditLogCleanupJob.js`.
   - [x] Mutakhirkan dokumentasi teknis per direktori di `qrypscan` (`api/src/features/TECHNICAL_DOCUMENTATION.md`, `frontend/TECHNICAL_DOCUMENTATION.md`, `frontend/components/TECHNICAL_DOCUMENTATION.md`, `indexer/src/processors/TECHNICAL_DOCUMENTATION.md`, `indexer/src/jobs/TECHNICAL_DOCUMENTATION.md`, serta `indexer/src/db/TECHNICAL_DOCUMENTATION.md` & `indexer/src/TECHNICAL_DOCUMENTATION.md`).
   - [x] Periksa dan perbarui `/home/ganen/qrypscan/README.md` serta status implementasi `/home/ganen/qrypscan/api/src/features/token/TOKEN_SERVICES_PLAN.md` (jelaskan bagian mana yang sudah menjadi fitur `tokenAsset` dan mana yang belum diimplementasikan).

---

## Workstream 3 (P1): Dokumentasi Progres Fase 0 (`K-W3` EIP-712/191) di Repo `qrypta`

**Lokasi Target:** `/home/ganen/qrypta/docs/`  
**Rujukan Bukti:** [REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md](../rekap_pengujian_brutal/REKAP_KERJA_FASE_0_PENGUJIAN_BRUTAL.md#L84-L96)

### Cakupan Pekerjaan Dokumentasi
1. **Buat Laporan Kerja Khusus Fase 0 di `qrypta/docs/work/`:**
   - [x] Buat dokumen baru (`/home/ganen/qrypta/docs/work/FASE_0_KW3_EIP712_SIGNER_REPORT.md`) yang mendokumentasikan secara teknis seluruh perubahan pada 19 file modifikasi + `web3_eip712_signer.dart`:
     - Implementasi `Web3Eip712Signer` (`requestAndSignChallenge`, `computeVerificationDigest`, `signRawDigest`, `signEip191Message`) yang selaras dengan domain kontrak `EzSignLogging` v`1.0.0` (`chainId: 1337`).
     - Eliminasi seluruh fallback dummy signature `'0x'`/`'0x0'` di `audit_dispatcher_service.dart`, `verification_transaction_service.dart`, `payment_controller.dart`, `btid_issued_screen.dart`, `consent_request_screen.dart`, dan `privacy_audit_screen.dart`.
     - Pembaruan `tools/merchant_sim/merchant_sim.dart` (tanda tangan dinamis QR `v`, `exp`, `sig`), `tools/seed_staging.sh` (minting `GoldToken` IDRT on-chain + upsert `ezsign.konsorsium_merchants`), dan penambahan `env/external_test.json` (`*.nenorae.my.id`).
     - Pembaruan 8 berkas unit test (`milestone2..6`, `phase4`, `phase7`, `phase9`) beserta hasil `flutter analyze` (`0` error; 150 info/warning pra-existing dicatat jujur), `flutter test` (`292/292`), dan `./tools/reality_guard.sh` (`13/13 PASS`).
2. **Mutakhirkan Indeks Progres `qrypta`:**
   - [x] Tambahkan ringkasan dan log aktivitas Fase 0 (`K-W3` & `*.nenorae.my.id`) pada `/home/ganen/qrypta/docs/work/PROGRESS.md` serta catat secara jujur item yang masih tertunda menuju Fase 3 (`RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md`).
   - [x] Perbarui `/home/ganen/qrypta/docs/README.md` agar menautkan laporan Fase 0 dan berkas laporan `DG2_FASE_1..6` yang belum masuk daftar.

---

## Workstream 4 (P2): Pemutakhiran Dokumentasi Teknis Komponen Inti `ezsign-core`

**Lokasi Target:** `smartcontract/`, `middleware/`, `tx-worker/` di `/home/ganen/ezsign-core`

Ketiga dokumen teknis komponen inti telah dimutakhirkan agar mencerminkan arsitektur produksi terbaru (Fase 0, Monitoring M1–M4, dan Fase A–B):

1. **[smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md](../../smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md):**
   - [x] Tambahkan dokumentasi kontrak ERC-20 [GoldToken.sol](../../smartcontract/contracts/tokens/GoldToken.sol) (`IDRT`), skrip [deploy-idrt.js](../../smartcontract/scripts/deploy-idrt.js), artefak [deployment-idrt-besu.json](../../smartcontract/scripts/deployment-idrt-besu.json), unit test [07-GoldToken.test.js](../../smartcontract/test/07-GoldToken.test.js) (15 unit test `GoldToken`; total **`107` test lulus**), serta konfigurasi network `besu` di [hardhat.config.js](../../smartcontract/hardhat.config.js) (`https://besu.nenorae.my.id`).
2. **[middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md](../../middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md):**
   - [x] Tambahkan dokumentasi modul bersama [shared/web3Crypto.js](../../shared/web3Crypto.js), [shared/piiGuard.js](../../shared/piiGuard.js), dan [shared/errorStages.js](../../shared/errorStages.js).
   - [x] Dokumentasikan endpoint baru pasca-1 Okt: `POST /api/v1/web3/challenge`, `POST /api/v1/web3/verify-eip191`, `POST /api/v1/credentials/btid`, `GET /api/v1/immigration/evoa`, `GET /api/v1/merchants/resolve`, `POST/GET /api/v1/verification/requests` & `:sessionId/respond`, WebSocket `/api/v1/ws/handshake`, dan `POST /api/v1/notifications/register-token`.
   - [x] Dokumentasikan tabel baru PostgreSQL (`002_qrypta_backend_tables.sql`), hardening rate-limiter berbasis `cf-connecting-ip` + pengecualian `/health` loopback + respons `HTTP 429`, serta pemindahan pengujian ke `tests/unit/`, `tests/internal/`, dan `test-e2e-brutal-external/`.
3. **[tx-worker/Spesifikasi_Teknis_TX_Worker.md](../../tx-worker/Spesifikasi_Teknis_TX_Worker.md):**
   - [x] Mutakhirkan bagian penandatanganan KMS (penanganan EIP-155 `chainId: 1337` dan `gasLimit: 500000` dengan `ethers.Wallet` terkalibrasi kunci Vault), ABI encoding `recordVerification(...)` dengan EIP-712 dual signature, konsumsi multi-queue (`web2_pending_signature_queue` & `web3_ready_queue` + DLQ), Redis heartbeat `TTL 15s` + `error_stage`, penghapusan fallback Web2 untuk `clientType='web3'` (`VALIDATION_WEB3_SIG_INVALID`), serta logika guard mempool pada [gapResolver.js](../../tx-worker/src/jobs/gapResolver.js).

---

## Catatan Ketergantungan (Dokumentasi yang Belum Boleh Dibuat Sebelum Implementasinya Selesai)

Sesuai aturan **Zero Fake-Pass**, tiga dokumentasi berikut **tetap menunggu** penyelesaian kode/uji pada berkas TODO masing-masing dan tidak dimasukkan ke daftar penulisan dokumentasi saat ini:
1. `docs/laporan_monitoring/REKAP_KERJA_MILESTONE_5.md` → baru ditulis setelah [TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md](../../todo/TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md) dikerjakan.
2. Laporan teknis Fase 3 Android & hasil uji fisik L4 (`E1`–`E24`) → baru ditulis setelah [RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md](../../todo/RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md) dan Fase 3 pada [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](../../todo/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md) dieksekusi nyata.
3. Rekap Fase 4 / Fase E (`benchmark_komprehensif_v2.js`, grafik `v2`, dan pembaruan `DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.*`) → baru ditulis setelah seluruh pengujian Fase 3 selesai.

---

## Kriteria Penyelesaian (*Definition of Done*)

- [x] **W-DOC-1 selesai:** `docs/rekap_portal_audit/REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md` terbit berdasarkan verifikasi nyata kode `qrypscan`, dan `RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md` pindah dari `todo/` ke `docs/rekap_portal_audit/`.
- [x] **W-DOC-2 selesai:** Dokumentasi teknis `qrypscan` (`SYSTEM_TECHNICAL_DOCUMENTATION.md` + modul terkait) dan `qrypscan/docs/laporan_monitoring/README.md` mutakhir mencakup seluruh fitur terpasang (`ezsign`, `monitor`, `token`, `contracts`).
- [x] **W-DOC-3 selesai:** Laporan Fase 0 `K-W3` dan pembaruan `PROGRESS.md` + `docs/README.md` tersedia di `/home/ganen/qrypta/docs/`.
- [x] **W-DOC-4 selesai:** Ketiga dokumentasi teknis komponen inti (`smartcontract/`, `middleware/`, `tx-worker/`) di `ezsign-core` mencerminkan kode & skema uji terkini.
- [x] Seluruh indeks di [todo/README.md](../../todo/README.md) dan [docs/README.md](../README.md) diperbarui mengikuti status terbaru.
