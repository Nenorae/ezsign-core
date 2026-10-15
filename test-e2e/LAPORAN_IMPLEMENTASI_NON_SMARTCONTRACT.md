# Laporan Implementasi Solusi Non-Smart-Contract (M-01 s.d. M-07)

- **Referensi Solusi**: `SKENARIO_SOLUSI_NON_SMARTCONTRACT.md`
- **Tanggal Implementasi**: 2026-10-04
- **Lingkungan**: `/home/ganen/ezsign-core`
- **Status**: Seluruh M-01 s.d. M-07 **DITERAPKAN** dan **DIVERIFIKASI**.

---

## 1. Ringkasan Perubahan Berkas

| ID | Masalah | Berkas yang Diubah | Status |
|:---|:--------|:-------------------|:------:|
| M-01 | Skema payload antrean | `tx-worker/src/index.js`, `middleware/src/service/logger_core.js` | DITERAPKAN |
| M-02 | ABI Encoding di TX-Worker | `tx-worker/src/core/abiEncoder.js` (baru) | DITERAPKAN |
| M-03 | Antarmuka Vault KMS | `tx-worker/src/services/vault.js`, `tx-worker/src/config.js`, `.env` | DITERAPKAN |
| M-04 | Race condition uji 03 | `test-e2e/03_zero_pii_leak.sh` | DITERAPKAN |
| M-05 | `BESU_CHAIN_ID` di `.env` | `.env` | DITERAPKAN |
| M-06 | Residu nonce Redis | `tx-worker/src/index.js`, `tx-worker/src/services/redis.js` | DITERAPKAN |
| M-07 | Validasi persistensi DB | `.env`, `test-e2e/04_persistensi_mapping.sh` | DITERAPKAN |

---

## 2. Rincian Implementasi & Bukti Verifikasi

### M-01 — Skema Payload Antrean
- **Middleware** (`logger_core.js`): blok penyalinan `encodedData` dihapus. Payload antrean
  kini hanya memuat data audit mentah (`userHash`, `docType`, `timestamp`, `metadata`,
  `clientType`, `signature`).
- **TX-Worker** (`index.js`): tidak lagi membaca `encodedData`/`data`. Memvalidasi
  `userHash` + `signature`, lalu merakit calldata sendiri via `abiEncoder`.
- **Bukti**:
  - Payload antrean hasil HTTP request: tidak ada field `encodedData`/`data`.
  - Simulasi `processMessage` dengan payload audit mentah → `Tx Injected` + **ACK**.
  - Payload cacat (tanpa `userHash`/`signature`) → error yang tepat + **NACK** ke DLQ.

### M-02 — Modul ABI Encoder
- Berkas baru `tx-worker/src/core/abiEncoder.js` berbasis `ethers.Interface`.
- Fail-fast saat konstruksi bila `ABI_LOG_SAVED_FUNCTION` tidak valid.
- Mendukung penyesuaian tipe argumen (`string`, `uint*`, `int*`, `address`, `bool`,
  `bytes`, `bytes32`) dan normalisasi timestamp.
- **Bukti**: `encodeLogSaved('0x'+'ab'*32,'KTP',1791003753)` → calldata valid yang
  dapat di-decode balik (round-trip) oleh `ethers`; selector `0xa42d9267`.

### M-03 — Antarmuka Vault KMS (vault-ethereum)
- `vault.js` ditulis ulang: memetakan `walletAddress → eth-wallet-N` (berdasarkan
  urutan `WALLET_POOL`) dan memanggil
  `POST /v1/ethereum/accounts/{name}/sign-tx`.
- `config.js`: menambah `vault.mountPath`, `vault.accountPrefix`, `vault.ethRpcUrl`.
- **Perbaikan penting**: menyetel `encoding: "hex"` **dan mengirim `data` tanpa
  prefiks `0x`** — ditemukan saat pengujian bahwa plugin vault-ethereum men-decode
  `data` sebagai byte mentah hanya pada mode ini (default `utf8` menandatangani string).
- **Bukti**: `signTransaction(pool[0], unsignedTx)` menghasilkan `signed_transaction`
  RLP yang valid; `data` hasil decode **byte-exact** sama dengan calldata asli dan
  dapat di-decode via `abiEncoder.iface`.

### M-04 — Race Condition Uji 03
- `03_zero_pii_leak.sh`: menangguhkan TX-Worker sementara via `SIGSTOP`
  (`pgrep -f "[n]ode .*tx-worker/src/index.js"`), dengan `trap` untuk `SIGCONT`.
- **Perbaikan tambahan**: karena TX-Worker memakai `prefetch(1)`, broker tetap
  mengirim satu pesan ke buffer-nya saat di-SIGSTOP. Ditambahkan langkah **pesan
  pemanas (warm-up)** untuk mengisi slot prefetch agar pesan probe sesungguhnya
  tertahan di antrean dan dapat dibaca sniffer.
- **Bukti**: skenario 03 **PASS 4/4** saat TX-Worker aktif; proses TX-Worker
  otomatis dilanjutkan kembali (`SIGCONT`) setelah pengujian.

### M-05 — `BESU_CHAIN_ID`
- `.env`: menambah `BESU_CHAIN_ID=1337` tepat di bawah `BESU_RPC_URL`.
- **Bukti**: `txBuilder.buildUnsignedTx()` tidak lagi melempar error chainId.

### M-06 — Residu Nonce Redis
- `redis.js`: menambah `getAllNonceFields()` dan `removeNonce()`.
- `index.js`: `initializeNonceState()` menghapus field nonce yang tidak ada di
  `WALLET_POOL` (best-effort) sebelum sinkronisasi.
- **Bukti**: `redis-cli HLEN ezsign:wallet_nonces` berubah dari **20 → 10**;
  log startup menampilkan `[Init] Removed stale wallet entry: 0x...` untuk 10 alamat lama.

### M-07 — Validasi Persistensi Basis Data
- `.env`: `ALLOW_IN_MEMORY_DB=false`; PostgreSQL disiapkan (`ezsign_db`, user
  `postgres/password`). Tabel `identity_mappings` dibuat otomatis oleh `ensureSchema()`.
- `04_persistensi_mapping.sh`: ditambahkan **Opsi B** — bila mode in-memory aktif,
  idempotensi tetap divalidasi via HTTP (hash konsisten), bukan dilewati.
- **Bukti**: Langkah 4 kini menampilkan `[PASS] Baris ditemukan: <uuid>|<user_hash>`
  (baris nyata di PostgreSQL).

---

## 3. Hasil Pengujian Ulang (Sebagian, tanpa node Besu)

| Skrip | Hasil | Catatan |
|:------|:-----:|:--------|
| `01_uji_crypto.sh` | **PASS 6/6** | — |
| `02_validasi_skema_http.sh` | **PASS 8/8** | — |
| `03_zero_pii_leak.sh` | **PASS 4/4** | M-04: lulus meski TX-Worker aktif |
| `04_persistensi_mapping.sh` | **PASS** | M-07: baris PostgreSQL terverifikasi |

> Catatan: Skrip 00, 05, 06, 07, 08 bergantung pada ketersediaan node Besu RPC dan
> `SMART_CONTRACT_ADDRESS` (ruang lingkup smart-contract). Node Besu tidak aktif
> saat implementasi ini; verifikasi M-01/M-02/M-03 dilakukan secara terarah
> (unit + integrasi Vault) karena hal tersebut di luar cakupan dokumen ini.

---

## 4. Prasyarat Operasional Tambahan (Bukan Perubahan Kode)

Agar seluruh rangkaian E2E hijau, pastikan:
1. **Node Besu** (chainId `1337`) aktif pada `BESU_RPC_URL`.
2. **Vault** `ethereum/config` menunjuk ke RPC yang sama
   (`vault write ethereum/config rpc_url=... chain_id=1337`).
3. **PostgreSQL** aktif dengan kredensial sesuai `DATABASE_URL` dan tabel
   `identity_mappings` (dibuat otomatis).
4. `SMART_CONTRACT_ADDRESS` terisi (prasyarat smart-contract, di luar cakupan).
