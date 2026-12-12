# Fase 2 — Suite Uji Brutal Dari Luar Jaringan (`test-e2e-brutal-external`)

Suite ini dirancang untuk dijalankan dari **komputer terpisah di luar jaringan server** (bukan `localhost`, tanpa akses SSH, database PostgreSQL, Redis, RabbitMQ, maupun Vault server). Seluruh pengujian bekerja **murni black-box** lewat `HTTPS`, `WSS`, `GraphQL`, dan JSON-RPC Besu publik.

---

## 1. Persiapan di Komputer Terpisah

### Prasyarat
- **Node.js >= 20** (termasuk `npm` dan `fetch`/`WebSocket` bawaan)
- **Bash** (`bash`)

### Langkah Instalasi Mandiri
Salin hanya folder `test-e2e-brutal-external/` ke komputer eksternal Anda, lalu pasang dependensi (`ethers` & `ws`):

```bash
# Di komputer server (atau tarik lewat scp/git)
scp -r ganen@<SERVER_IP>:/home/ganen/ezsign-core/test-e2e-brutal-external ./
cd test-e2e-brutal-external
npm install
chmod +x *.sh *.js
```

---

## 2. Konfigurasi Target Publik

Semua skrip membaca target dari environment variable atau argumen CLI (default mengarah ke `https://*.nenorae.my.id`, **tidak ada `localhost`** di dalam kode):

| Environment Variable | Argumen CLI | Contoh Nilai |
| :--- | :--- | :--- |
| `EXTERNAL_API_URL` | `--api-url` | `https://api.nenorae.my.id` |
| `EXTERNAL_WS_URL` | `--ws-url` | `wss://api.nenorae.my.id/api/v1/ws/handshake` *(opsional, otomatis diturunkan dari `EXTERNAL_API_URL`)* |
| `EXTERNAL_GRAPHQL_URL` | `--graphql-url` | `https://indexer.nenorae.my.id/graphql` |
| `EXTERNAL_EXPLORER_URL` | `--explorer-url` | `https://explorer.nenorae.my.id` |
| `EXTERNAL_RPC_URL` | `--rpc-url` | `https://besu.nenorae.my.id` |
| `EXTERNAL_PROBE_HOSTS` | `--probe-hosts` | `103.24.56.35` *(opsional; selain IP hasil DNS domain, IP publik asal server di sini juga ikut di-probe port internalnya)* |

---

## 3. Cara Menjalankan

### Jalankan Seluruh Suite (01–04)
```bash
export EXTERNAL_API_URL="https://api.nenorae.my.id"
export EXTERNAL_GRAPHQL_URL="https://indexer.nenorae.my.id/graphql"
export EXTERNAL_EXPLORER_URL="https://explorer.nenorae.my.id"
export EXTERNAL_RPC_URL="https://besu.nenorae.my.id"
export EXTERNAL_PROBE_HOSTS="103.24.56.35"

./run_all_phase2.sh
```

Atau langsung lewat argumen CLI:
```bash
./run_all_phase2.sh \
  --api-url https://api.nenorae.my.id \
  --graphql-url https://indexer.nenorae.my.id/graphql \
  --explorer-url https://explorer.nenorae.my.id \
  --rpc-url https://besu.nenorae.my.id \
  --probe-hosts 103.24.56.35
```

### Jalankan Per Skrip
```bash
./01_ext_security_and_port_probe.sh
node 02_ext_web2_web3_torture.js
node 03_ext_qrypta_handshake_flow.js
node 04_ext_qrypscan_explorer_audit.js
```

---

## 4. Cakupan Pengujian & Anti Fake-Pass

1. **`01_ext_security_and_port_probe.sh`**: Memverifikasi resolusi DNS, validitas sertifikat WebPKI TLS (strict CA & SAN, tanpa `-k`), respons HTTPS & WSS `ping/pong`, header CORS (`Origin` & `Idempotency-Key`), serta probe TCP negatif ke port internal (`5432, 5672, 15672, 6379, 8200`) dan port backend mentah (`3000, 4000, 3001, 8545`).
2. **`02_ext_web2_web3_torture.js`**: Menguji alur Web2 valid E2E, Web3 EIP-712 (5 dompet) + verifikasi oracle `ecrecover(digest, calldata.clientSignature) === walletKlien`, 5 serangan kriptografi (`0x`, spoofing, high-$s$, tampering, replay), payload malformed/oversized (`>1MB`), duplicate `Idempotency-Key` paralel 10x (+ conflict `409`), dan burst rate-limit menuju HTTP `429`.
3. **`03_ext_qrypta_handshake_flow.js`**: Mensimulasikan alur penuh tanpa Flutter (`POST /credentials/btid`, `GET /immigration/evoa`, `POST /notifications/register-token`, `GET /merchants/resolve`, 2 koneksi WSS dua arah, Dynamic QR secp256k1 + anti-replay `409`, Consent EIP-712 `< 5s`, dan `BTID_REVOKE` on-chain + terindeks di QrypScan).
4. **`04_ext_qrypscan_explorer_audit.js`**: Menguji seluruh halaman QrypScan Explorer (`/`, `/audits`, `/monitor`, `/blocks`, `/transactions`, `/contracts`, `/tx/:hash`, `/block/:num`, `/audit/:id`), memindai seluruh chunk `_next/static/*.js` agar bebas `localhost`/`100.73.28.17` aktif, memicu query GraphQL berat 10x paralel, dan mencocokkan `systemHealth` terhadap `eth_blockNumber` RPC.

Laporan JSON terstruktur tersimpan otomatis di `results/*.json`.
