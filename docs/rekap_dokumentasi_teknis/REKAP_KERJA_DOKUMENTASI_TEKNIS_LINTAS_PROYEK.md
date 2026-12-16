# Rekap Kerja: Penyusunan Dokumentasi Teknis Lintas Proyek (`W-DOC-1` s.d. `W-DOC-4`)

**Dokumen Rujukan Rencana:** [RENCANA_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md](./RENCANA_KERJA_DOKUMENTASI_TEKNIS_LINTAS_PROYEK.md)  
**Repositori Cakupan:** `/home/ganen/ezsign-core`, `/home/ganen/qrypscan`, `/home/ganen/besu`, `/home/ganen/qrypta`  
**Tanggal Eksekusi & Verifikasi:** `2026-12-16`  
**Prinsip Evaluasi:** **Zero Fake-Pass** — setiap nama berkas, simbol kode, endpoint, skema SQL, konfigurasi build, serta hasil eksekusi pengujian diverifikasi langsung dari kode sumber dan keluaran perintah aktual pada `2026-12-16`. Item yang implementasinya memang belum dikerjakan (Milestone 5 Prometheus/Grafana, Android Fase 3 & L4 fisik, Fase 4/E benchmark `v2`) tidak dibuatkan laporan selesai.

---

## 1. Ringkasan Eksekutif Penyelesaian (`W-DOC-1` – `W-DOC-4`)

| Workstream | Repositori Target | Hasil Dokumentasi yang Disusun / Dimutakhirkan | Verifikasi Langsung (`2026-12-16`) | Status |
| :--- | :--- | :--- | :--- | :---: |
| **W-DOC-1 (P0)** | `qrypscan` + `ezsign-core` | Terbit [REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md](../rekap_portal_audit/REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md); arsipkan [RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md](../rekap_portal_audit/RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md) dari `todo/`. | Audit source `ezsign.{schema,resolver,service}.js` + 7 berkas UI; `dotenv -e ../.env -- npm run build` (`14.2.5`) sukses + embed `https://indexer.nenorae.my.id/graphql`; live `HTTP 200` `/audits`, `/audit/[id]`, `/audit/user/[userHash]`; live GraphQL `auditStats` (`6688`). | ✅ **Selesai** |
| **W-DOC-2 (P1)** | `qrypscan` (+ `besu`) | Mutakhirkan `SYSTEM_TECHNICAL_DOCUMENTATION.md`, `README.md`, `api/src/features/TECHNICAL_DOCUMENTATION.md`, `TOKEN_SERVICES_PLAN.md`, `frontend/TECHNICAL_DOCUMENTATION.md`, `frontend/components/TECHNICAL_DOCUMENTATION.md`, `indexer/src/**/TECHNICAL_DOCUMENTATION.md`, & `docs/laporan_monitoring/README.md`; sinkronkan ke `besu/docs/laporan_monitoring/`. | Commit terpisah hanya untuk berkas dokumentasi di `qrypscan` (`6d5f0c7`) dan `besu` (`47ff916`), plus `diff -qr` 0 perbedaan antara `qrypscan/docs/laporan_monitoring` dan `besu/docs/laporan_monitoring`. | ✅ **Selesai** |
| **W-DOC-3 (P1)** | `qrypta` | Terbit `/home/ganen/qrypta/docs/work/FASE_0_KW3_EIP712_SIGNER_REPORT.md`; mutakhirkan `qrypta/docs/work/PROGRESS.md` & `qrypta/docs/README.md`. | Audit `web3_eip712_signer.dart` + diff 19 file WIP + `env/external_test.json`; `reality_guard.sh` **`13/13 PASS`**; `flutter analyze` **`0` error** *(150 info/warning pra-existing dicatat jujur)*; `flutter test` **`292/292` passing**. | ✅ **Selesai** |
| **W-DOC-4 (P2)** | `ezsign-core` | Mutakhirkan [smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md](../../smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md), [middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md](../../middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md), dan [tx-worker/Spesifikasi_Teknis_TX_Worker.md](../../tx-worker/Spesifikasi_Teknis_TX_Worker.md). | `npm run test:unit` (`tests/unit/*.test.js`) **`13/13` passing**; `npm run test:contracts` (`npx hardhat test`) **`107/107` passing** (termasuk `15` test `GoldToken`). | ✅ **Selesai** |
| **Penutupan Indeks** | `ezsign-core` | Terbit dokumen rekap ini, pindahkan kedua rencana tuntas dari `todo/`, mutakhirkan [todo/README.md](../../todo/README.md), [docs/README.md](../README.md), dan [README.md](../../README.md). | Seluruh tautan relatif lintas berkas terverifikasi ada & valid. | ✅ **Selesai** |

---

## 2. Rincian Output & Bukti Verifikasi Per Workstream

### 2.1 Workstream 1 (`W-DOC-1`): Portal Audit EzSign di QrypScan
- **Output Utama:** [docs/rekap_portal_audit/REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md](../rekap_portal_audit/REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md)
- **Rencana yang Ditutup:** [docs/rekap_portal_audit/RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md](../rekap_portal_audit/RENCANA_FRONTEND_PORTAL_AUDIT_EZSIGN.md) *(dipindahkan dari `todo/`)*
- **Temuan Teknis & Verifikasi Empiris (`2026-12-16`):**
  1. Backend GraphQL `api/src/features/ezsign/` (`ezsign.schema.js`, `ezsign.resolver.js`, `ezsign.service.js`) mengekspos 3 tipe (`EzSignAuditEvent`, `EzSignAuditCache`, `EzSignAuditStats` dengan `verifications24h`) dan 9 kueri (`auditEvent`, `auditEventsByUser`, `auditEventsByBlock`, `latestAuditEvents`, `auditEventsByTx`, `auditCacheByCorrelationId`, `auditCacheByTxHash`, `auditCacheByUser`, `auditStats`).
  2. Seluruh rute & komponen Tahap 2–7 (`/audits`, `/audit/[id]` dengan cetak sertifikat `window.print()` & unduh JSON `Blob`, `/audit/user/[userHash]`, `Header.js`, `SearchBar.js`, `pages/index.js` + `LatestAuditEvents.js`, `pages/tx/[txHash].js`, `lib/api.js`, dan `components/ezsign/*`) telah diverifikasi langsung.
  3. **Production Build & Live Probe (`2026-12-16`):**
     - `cd /home/ganen/qrypscan/frontend && npx dotenv -e ../.env -- npm run build` selesai exit code `0`; chunk `_app-2dd20ad02e4788ea.js` menyematkan `https://indexer.nenorae.my.id/graphql`.
     - Kueri live `127.0.0.1:4000/graphql` mengembalikan `totalAudits: 6688`, `confirmedAudits: 3344`, `queuedAudits: 0`, `totalUniqueUsers: 3331`, `verifications24h: 2202`.
     - Permintaan publik `https://explorer.nenorae.my.id/audits`, `/audit/0x2fd5...`, `/audit/user/0x8e2c...`, dan `/_next/static/chunks/pages/_app-2dd20ad02e4788ea.js` seluruhnya mengembalikan **`HTTP/2 200`**.
     - *Catatan jujur:* Pada `2026-12-16`, kluster Besu di host berada dalam status `[STOPPED]` (`./ezsign-ctl.sh status`), sehingga eksekusi penuh `04_ext_qrypscan_explorer_audit.js` tetap merujuk pada artefak valid `2026-12-15T12:07:39Z` ([results_post_ab/04_ext_qrypscan_explorer_audit.json](../../test-e2e-brutal-external/results_post_ab/04_ext_qrypscan_explorer_audit.json) — `11/11 LULUS`).
  4. **Blind Spot Awal yang Kemudian Diselesaikan Penuh (`2026-12-16`):** Sisa URL `100.92.191.4` pada `ContractDetails.js` & `ContractInteractor.js`, 4 baris `console.log` SSR pada `pages/contract/[address].js`, formula statis `confirmationRate`, serta timestamp/fallback `0xFE3B...` pada `audit/[id].js` seluruhnya telah diperbaiki penuh (lihat **Bagian 6** pada [REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md](../rekap_portal_audit/REKAP_KERJA_PORTAL_AUDIT_EZSIGN.md)).

---

### 2.2 Workstream 2 (`W-DOC-2`): Dokumentasi Teknis & Monitoring `qrypscan` (+ `besu`)
- **Commit Git Dokumentasi:**
  - `/home/ganen/qrypscan`: commit `6d5f0c7` (`main`, 13 berkas dokumentasi berubah — perubahan kode `contracts/*` dan `docker-compose.yml` tidak disentuh ke commit ini).
  - `/home/ganen/besu`: commit `47ff916` (`main`, 3 berkas `docs/laporan_monitoring/` disinkronkan identik dengan `qrypscan`).
- **Daftar Berkas yang Dimutakhirkan di `/home/ganen/qrypscan`:**
  1. `README.md` *(sebelumnya 0 byte)* — ikhtisar komponen `indexer/`, `api/`, `frontend/`, port loopback, endpoint Cloudflare, dan perintah build/schema.
  2. `SYSTEM_TECHNICAL_DOCUMENTATION.md` — konsolidasi arsitektur penuh mencakup `features/contracts/` (perbaikan 4 Des 2026: `maskImmutableReferences`, `findCachedSolcBinary`, `contract.model.js`), `features/ezsign/`, `features/monitor/` (`AbortController` 2.000 ms, `Promise.allSettled`, `CACHE_TTL_MS = 4000`, `DEGRADED` saat `dlqCount > 0 || queueReady > 20`, `STUCK > 30s/60s`), `features/token/`, pemisahan `GRAPHQL_INTERNAL_URL` vs `NEXT_PUBLIC_GRAPHQL_API_URL`, halaman `/audits` + `/audit/*` + `/monitor`, `ezsignEventProcessor.js`, `07_ezsign_schema.sql`, `08_ezsign_audit_events.sql`, dan `auditLogCleanupJob.js`.
  3. `api/src/features/TECHNICAL_DOCUMENTATION.md`
  4. `api/src/features/token/TOKEN_SERVICES_PLAN.md` *(penambahan status implementasi aktual: `tokenAsset` sudah aktif, sedangkan `discoverTokens`, `getAddressTokenBalances`, dan `api/src/core/blockchain.js` belum diimplementasikan)*
  5. `frontend/TECHNICAL_DOCUMENTATION.md` & `frontend/components/TECHNICAL_DOCUMENTATION.md`
  6. `indexer/src/TECHNICAL_DOCUMENTATION.md`, `indexer/src/db/TECHNICAL_DOCUMENTATION.md`, `indexer/src/processors/TECHNICAL_DOCUMENTATION.md`, & `indexer/src/jobs/TECHNICAL_DOCUMENTATION.md`
  7. `docs/laporan_monitoring/README.md` *(baris Milestone 4 & Milestone 5) + commit `REKAP_KERJA_MILESTONE_4.md` & `rencana_pembuatan_sistem_monitoring_terpadu.md`*.

---

### 2.3 Workstream 3 (`W-DOC-3`): Dokumentasi Fase 0 `K-W3` di `/home/ganen/qrypta/docs/`
- **Berkas Baru:** `/home/ganen/qrypta/docs/work/FASE_0_KW3_EIP712_SIGNER_REPORT.md`
- **Berkas Indeks Diperbarui:** `/home/ganen/qrypta/docs/work/PROGRESS.md` & `/home/ganen/qrypta/docs/README.md`
- **Cakupan Teknis yang Didokumentasikan:**
  1. `lib/src/core/services/blockchain/web3_eip712_signer.dart` (`Web3Eip712Signer`: `computeVerificationDigest`, `signRawDigest`, `signEip191Message`, `requestAndSignChallenge` dengan domain `EzSignLogging` v`1.0.0`, `chainId: 1337`).
  2. Penutupan 100% fallback `'0x'`/`'0x0'` di `audit_dispatcher_service.dart`, `verification_transaction_service.dart`, `btid_issued_screen.dart`, `payment_controller.dart`, `consent_request_screen.dart`, dan `privacy_audit_screen.dart` (termasuk outbox EIP-191 `/web3/verify-eip191` & penolakan rethrow 4xx `ServerRejected`).
  3. Pembaruan `tools/merchant_sim/merchant_sim.dart` (`v`, `exp`, `sig`), `tools/seed_staging.sh` (mint `GoldToken` IDRT `0x338F940F4231662Dd9a689DdC4691450de932Be5` + upsert 12 merchant konsorsium), `docker-compose.staging.yml`, `env/{dev,staging}.example.json`, `env/external_test.json` (`*.nenorae.my.id`), dan 8 unit test (`milestone2..6`, `phase4`, `phase7`, `phase9`).
  4. Penambahan indeks `docs/work/` lengkap pada `qrypta/docs/README.md` (menautkan `FASE_0_KW3_EIP712_SIGNER_REPORT.md`, `PHASE_0..10`, `DG2_FASE_1..6`, `HASIL_PERBAIKAN_EFCOM_TAG5C_*`, `PROGRESS.md`, `REALITY_GATE_STATUS.md`, & `L4_E2E_TEST_SHEET.md`).
- **Hasil Verifikasi Nyata (`2026-12-16`):**
  - `bash tools/reality_guard.sh` → **`13 / 13 [PASS]` (`[REALITY GUARD HIJAU]`)**
  - `flutter analyze` → **`0` error** *(dicatat jujur: `150 issues found` bertipe `info`/`warning` pra-existing sehingga command tanpa `--no-fatal-*` keluar dengan kode `1`)*
  - `flutter test --reporter=expanded` → **`+292: All tests passed!`** (`292 / 292`)
- **Item Tertunda yang Dicatat Jujur:** Backlog Android Fase 3 (`P0 #1–#4`, `P1 #5–#6`, `P2 #7–#9` di `RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md`) dan uji perangkat fisik NFC `L4` (`E1`–`E24`) belum dikerjakan dan tidak diklaim selesai.

---

### 2.4 Workstream 4 (`W-DOC-4`): Pemutakhiran Dokumentasi Komponen Inti `ezsign-core`
1. **[smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md](../../smartcontract/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md):**
   - Mendokumentasikan `GoldToken.sol` (`IDRT`, 18 desimal), `deploy-idrt.js`, artefak `deployment-besu.json` (`2026-11-25`) & `deployment-idrt-besu.json` (`2026-12-10`), `hardhat.config.js` (`besu` -> `https://besu.nenorae.my.id`), `verify-deployment.js`, serta `07-GoldToken.test.js` (`15` test).
2. **[middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md](../../middleware/DOKUMENTASI_TEKNIS_DAN_LOG_PERUBAHAN.md):**
   - Mendokumentasikan `shared/web3Crypto.js`, `shared/piiGuard.js`, `shared/errorStages.js`, seluruh endpoint baru Qrypta & Web3 (`/web3/challenge`, `/web3/verify-eip191`, `/credentials/btid`, `/immigration/evoa`, `/merchants/resolve`, `/verification/requests*`, `/notifications/register-token`, WS `/api/v1/ws/handshake`), skema 7 tabel `ezsign` (`002_qrypta_backend_tables.sql`), hardening rate-limit (`trustProxy`, `cf-connecting-ip`, bypass `/health` loopback murni, `HTTP 429`), dan konsolidasi pengujian `tests/{unit,internal}` + `test-e2e-brutal-external/`.
3. **[tx-worker/Spesifikasi_Teknis_TX_Worker.md](../../tx-worker/Spesifikasi_Teknis_TX_Worker.md):**
   - Mendokumentasikan penandatanganan KMS EIP-155 (`vault.js` `signTransactionLocal` `gasLimit: 500000`, `gasPrice: 0`, `chainId: 1337`), ABI encoder `recordVerification` (`0x3726ace7`) & `recordVerificationBatch` (`0x11411d5b`) dengan EIP-712 dual signature, penolakan ketat `clientType='web3'` (`VALIDATION_WEB3_SIG_INVALID`, nol fallback Web2), multi-queue (`web2_pending_signature_queue`, `web3_ready_queue`) + `ezsign.dlx` DLQ, Redis heartbeat `TTL 15s` + `error_stage`, atomic rollback `decrementNonce`, serta mempool guard pada `gapResolver.js` (`mempool_healthy_backlog`, `resync_drift`, `missingNonce = pendingNonce`, `gapConfirmationMs = 55000`).
- **Hasil Verifikasi Test Suite (`2026-12-16`):**
  - `npm run test:unit` (`node --test tests/unit/*.test.js`) → **`13 / 13` passing (`0` fail, `~1106 ms`)**
  - `npm run test:contracts` (`npx hardhat test`) → **`107 / 107` passing (`6s`)**: `AccessControlManager` (`24`), `NonceRegistry` (`11`), `AuditRecordLedger` (`15`), `EzSignLoggingLogicV1` (`24`), `EzSignLoggingProxy` (`8`), `Security & Edge Cases` (`10`), dan `GoldToken` (`15`).

---

## 3. Dokumentasi yang Sengaja Tetap Ditunda (Aturan Ketergantungan Zero Fake-Pass)

Ketiga laporan berikut **tidak** dibuat pada workstream ini karena implementasi atau pengujian fisiknya masih berada di `todo/`:
1. `docs/laporan_monitoring/REKAP_KERJA_MILESTONE_5.md` → menunggu penyelesaian [TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md](../../todo/TODO_MONITORING_MILESTONE_5_PROMETHEUS_GRAFANA.md).
2. Rekap perubahan Android Fase 3 & lembar uji fisik `L4` (`E1`–`E24`) → menunggu eksekusi [RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md](../../todo/RENCANA_PERUBAHAN_ANDROID_QRYPTA_FASE_3.md) dan Fase 3 pada [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](../../todo/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md).
3. Rekap Fase 4 / Fase E (`benchmark_komprehensif_v2.js`, grafik `v2`, dan `DATA_HASIL_UJI_KOMPREHENSIF_EZSIGN.*` v2) → menunggu selesainya seluruh pengujian Fase 3.
