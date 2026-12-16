# Panduan Setup Pengujian Jaringan Eksternal (`nenorae.my.id` + Cloudflare Tunnel Tanpa VPS)

**Tujuan:** Menghidupkan endpoint publik `HTTPS`/`WSS` dengan sertifikat WebPKI CA valid pada domain **`nenorae.my.id`** tanpa menyewa VPS publik, sehingga seluruh pengujian **Fase 0 (`0.6b`)**, **Fase 2** (`test-e2e-brutal-external`), dan **Fase 3** (`qrypta` APK rilis via 4G/WiFi luar) berjalan jujur tanpa *fake pass* dan tanpa VPN di sisi klien.

---

## Ringkasan Pemetaan Layanan & Subdomain

| Subdomain Target | Tujuan Origin Lokal di `ganen-vm` | Fungsi |
| :--- | :--- | :--- |
| `api.nenorae.my.id` | `http://127.0.0.1:3000` | EzSign Middleware REST API & WebSocket (`wss://api.nenorae.my.id/api/v1/ws/handshake`) |
| `indexer.nenorae.my.id` | `http://127.0.0.1:4000` | QrypScan GraphQL API (`/graphql`) |
| `explorer.nenorae.my.id` | `http://127.0.0.1:3001` | QrypScan Next.js Explorer Frontend |
| `besu.nenorae.my.id` | `http://127.0.0.1:8545` | Hyperledger Besu JSON-RPC Publik |

*(Jika salah satu subdomain di atas sudah dipakai keperluan lain di `nenorae.my.id`, cukup ganti dengan prefix lain, misalnya `ezsign-api.nenorae.my.id`, dll., lalu sesuaikan di semua langkah berikut.)*

---

## Tahap 1 — Setup Cloudflare DNS (Free Plan) untuk `nenorae.my.id`

1. Login/daftar ke akun **Cloudflare** (paket **Free**, tidak perlu kartu kredit untuk Tunnel CLI).
2. Klik **Add a Site** → masukkan **`nenorae.my.id`** → pilih **Free Plan**.
3. Cloudflare akan melakukan scan record DNS dari nameserver lama (`cwp1.indocenter.co.id`, `cwp2.indocenter.co.id`).
   - **Penting:** Pastikan record eksisting (`@`, `www`, `MX`, `TXT`, atau mail jika dipakai) ikut tersalin di halaman DNS Cloudflare agar layanan web/email Anda yang sudah ada tidak terputus.
4. Catat 2 **Nameserver** yang diberikan Cloudflare (mis. `xxx.ns.cloudflare.com` & `yyy.ns.cloudflare.com`).
5. Buka panel registrar/client area domain Anda (**Indocenter / Radnet**), ubah **Nameserver** `nenorae.my.id` dari `cwp1/cwp2.indocenter.co.id` ke 2 Nameserver Cloudflare tersebut.
6. Tunggu propagasi NS sampai status `nenorae.my.id` di Cloudflare berubah menjadi **Active** (biasanya beberapa menit hingga beberapa jam).
7. Di dashboard Cloudflare untuk `nenorae.my.id`, cek 3 pengaturan ini:
   - **SSL/TLS → Overview:** Pilih **`Full`** atau **`Flexible`** *(karena koneksi tunnel dari Cloudflare ke `ganen-vm` menuju origin `http://127.0.0.1:*`)*.
   - **Network → WebSockets:** Pastikan posisi **`ON`** *(wajib agar `wss://api.nenorae.my.id/api/v1/ws/handshake` berjalan)*.
   - **Security → Bots / WAF:** Pastikan *Bot Fight Mode* tidak memblokir request CLI Node.js / curl / burst API selama uji Fase 2.

---

## Tahap 2 — Install & Jalankan Cloudflare Tunnel (`cloudflared`) di `ganen-vm`

Jalankan perintah berikut di terminal **`ganen-vm`** (mode *locally-managed CLI tunnel* agar bebas dari prompt billing Zero Trust):

### 2.1 Pasang binary `cloudflared`
```bash
curl -sSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /tmp/cloudflared
sudo install -m 755 /tmp/cloudflared /usr/local/bin/cloudflared
rm -f /tmp/cloudflared
cloudflared --version
```

### 2.2 Login CLI & pilih `nenorae.my.id`
```bash
cloudflared tunnel login
```
- Buka URL yang muncul di terminal lewat browser, login ke Cloudflare, lalu pilih domain **`nenorae.my.id`** dan klik **Authorize**.
- Ini akan membuat berkas `/home/ganen/.cloudflared/cert.pem`.

### 2.3 Buat Tunnel & Daftarkan 4 Record DNS Subdomain
```bash
cloudflared tunnel create qrypta-ext
cloudflared tunnel list

cloudflared tunnel route dns qrypta-ext api.nenorae.my.id
cloudflared tunnel route dns qrypta-ext indexer.nenorae.my.id
cloudflared tunnel route dns qrypta-ext explorer.nenorae.my.id
cloudflared tunnel route dns qrypta-ext besu.nenorae.my.id
```
*(Perintah `route dns` otomatis membuat 4 CNAME proxied ke `<TUNNEL_UUID>.cfargotunnel.com` di DNS Cloudflare.)*

### 2.4 Buat Konfigurasi Ingress (`~/.cloudflared/config.yml`)
Ganti `<TUNNEL_UUID>` dengan UUID dari output `cloudflared tunnel list`:

```bash
TUNNEL_ID=$(cloudflared tunnel list | awk '/qrypta-ext/{print $1; exit}')
cat > ~/.cloudflared/config.yml <<EOF
tunnel: ${TUNNEL_ID}
credentials-file: /home/ganen/.cloudflared/${TUNNEL_ID}.json

ingress:
  - hostname: api.nenorae.my.id
    service: http://127.0.0.1:3000
  - hostname: indexer.nenorae.my.id
    service: http://127.0.0.1:4000
  - hostname: explorer.nenorae.my.id
    service: http://127.0.0.1:3001
  - hostname: besu.nenorae.my.id
    service: http://127.0.0.1:8545
  - service: http_status:404
EOF
```

### 2.5 Jalankan Tunnel (Test Lalu Pasang sebagai Service)
Untuk uji jalan langsung di foreground:
```bash
cloudflared tunnel run qrypta-ext
```
Atau pasang permanen sebagai systemd service di Ubuntu:
```bash
sudo mkdir -p /etc/cloudflared
sudo cp ~/.cloudflared/config.yml /etc/cloudflared/config.yml
sudo cp ~/.cloudflared/*.json /etc/cloudflared/
sudo sed -i 's|/home/ganen/.cloudflared|/etc/cloudflared|g' /etc/cloudflared/config.yml
sudo cloudflared service install
sudo systemctl enable --now cloudflared
sudo systemctl status cloudflared --no-pager
```

---

## Tahap 3 — Pastikan Layanan Backend & QrypScan Hidup + Verifikasi HTTPS/WSS

1. **Cek layanan `ezsign-core` & `qrypscan`:**
   ```bash
   cd /home/ganen/ezsign-core && ./ezsign-ctl.sh status
   curl -sf http://127.0.0.1:4000/health
   curl -sI http://127.0.0.1:3001/ | head -n 5
   ```
   Jika QrypScan belum menyala, jalankan:
   ```bash
   /home/ganen/qrypscan/start_services.sh
   ```

2. **Cek Firewall (`ufw`) tetap menjaga port internal tertutup:**
   ```bash
   sudo ufw status verbose
   ```
   Pastikan port `5432`, `5672`, `15672`, `6379`, `8200` (serta `3000, 4000, 3001, 8545` dari luar) tetap tertutup. Cloudflare Tunnel keluar dari dalam VM ke edge Cloudflare sehingga tidak butuh rule inbound baru.

3. **Verifikasi HTTPS & WSS publik dari luar (tanpa `-k`):**
   ```bash
   curl -sf https://api.nenorae.my.id/health
   curl -sf -X POST https://indexer.nenorae.my.id/graphql \
     -H "Content-Type: application/json" \
     -d '{"query":"{ systemHealth { syncStatus syncLag } }"}'
   curl -sI https://explorer.nenorae.my.id/ | head -n 5
   curl -sf -X POST https://besu.nenorae.my.id \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}'
   ```

---

## Tahap 4 — Sinkronisasi Konfigurasi QrypScan Frontend & Qrypta APK

Karena domain berubah dari `*.qrypta.id` ke **`*.nenorae.my.id`**, perbarui dua artefak klien berikut agar browser dan HP Android tidak memanggil domain lama:

### 4.1 Update & Rebuild QrypScan Frontend
1. Edit [qrypscan/.env](file:///home/ganen/qrypscan/.env):
   ```env
   NEXT_PUBLIC_GRAPHQL_API_URL=https://indexer.nenorae.my.id/graphql
   ```
2. Rebuild frontend dengan env tersebut lalu restart QrypScan:
   ```bash
   cd /home/ganen/qrypscan/frontend
   NEXT_PUBLIC_GRAPHQL_API_URL="https://indexer.nenorae.my.id/graphql" npm run build
   /home/ganen/qrypscan/stop_services.sh
   /home/ganen/qrypscan/start_services.sh
   ```
3. Pastikan bundle sudah menanam domain baru:
   ```bash
   grep -rn "indexer.nenorae.my.id" /home/ganen/qrypscan/frontend/.next/static/ | head -n 5
   ```

### 4.2 Update `external_test.json` & Rebuild APK Rilis Qrypta (Untuk Fase 3)
1. Edit [external_test.json](file:///home/ganen/qrypta/env/external_test.json):
   ```json
   {
     "FLAVOR": "staging",
     "RPC_URL": "https://besu.nenorae.my.id",
     "CHAIN_ID": "1337",
     "NETWORK_NAME": "Hyperledger Besu Bali Consortium (External TLS)",
     "CURRENCY_SYMBOL": "ETH",
     "GRAPHQL_URL": "https://indexer.nenorae.my.id/graphql",
     "EZSIGN_API_URL": "https://api.nenorae.my.id/api/v1",
     "IDRT_CONTRACT_ADDRESS": "0x338F940F4231662Dd9a689DdC4691450de932Be5",
     "IDRT_NAME": "Rupiah Token",
     "IDRT_SYMBOL": "IDRT",
     "IDRT_DECIMALS": "18",
     "BAPENDA_TREASURY_ADDRESS": "0x3565E871c841A8cE127B0e05Eb512a865F93845B",
     "LIVENESS_MODE": "simulated"
   }
   ```
2. Build ulang APK rilis & jalankan verifikasi APK:
   ```bash
   cd /home/ganen/qrypta
   flutter build apk --release --dart-define-from-file=env/external_test.json
   ./tools/check_apk_release.sh build/app/outputs/flutter-apk/app-release.apk
   ```

---

## Tahap 5 — Perbaikan Bug yang Sudah Terdeteksi (Agar Skor Fase 2 & Fase 3 Tidak Terjegal)

Sebelum menguji penuh, daftar temuan nyata dari Fase 1 & Diagnostik Fase 2 yang sebaiknya Anda bereskan:

1. **Bug Rate-Limiter (`02_ext_web2_web3_torture.js` check `429`):**
   - Di [ezsign-ctl.sh](file:///home/ganen/ezsign-core/ezsign-ctl.sh#L57), baris `export $(grep -v '^#' "$ENV_FILE" | xargs -d '\n')` memecah `RATE_LIMIT_WINDOW=1 minute` menjadi `"1"` (`1 ms`), sehingga `429` tidak pernah muncul. Ganti pemuatan `.env` agar aman terhadap spasi (atau set `RATE_LIMIT_WINDOW="1m"` / `"1 minute"` dengan parser aman) lalu restart middleware.
2. **Bug SSR QrypScan (`/contracts` HTTP 500 & `/blocks`/`/transactions` SSR `0`):**
   - Di [lib/api.js](file:///home/ganen/qrypscan/frontend/lib/api.js#L3-L11), pisahkan URL SSR internal (`GRAPHQL_INTERNAL_URL=http://127.0.0.1:4000/graphql` saat `typeof window === "undefined"`) dan tambahkan `try/catch` di [contracts.js](file:///home/ganen/qrypscan/frontend/pages/contracts.js#L92-L103), lalu rebuild frontend.
3. **2 Temuan Fase 1 (Untuk Beban Tinggi & Fase 3):**
   - Sanitasi/penolakan PII (`nik`, `fullName`, `identityNumber`) di dalam `metadata` pada [controller.js](file:///home/ganen/ezsign-core/middleware/src/api/controller.js) / [logger_core.js](file:///home/ganen/ezsign-core/middleware/src/service/logger_core.js).
   - Perbaikan logika mempool [gapResolver.js](file:///home/ganen/ezsign-core/tx-worker/src/jobs/gapResolver.js) agar tidak menimpa transaksi valid saat antrean blok padat.

---

## Tahap 6 — Menjalankan Uji Brutal Fase 2 dari Komputer Terpisah (Luar LAN & Luar Tailscale)

1. **Pastikan kondisi komputer penguji benar-benar eksternal:**
   - Gunakan koneksi internet terpisah (mis. hotspot 4G/5G atau WiFi berbeda).
   - **Matikan Tailscale / VPN** di komputer penguji.
2. **Ambil kode uji & pasang dependensi:**
   ```bash
   git clone <REPO_ANDA> ezsign-core   # atau git pull jika sudah ada
   cd ezsign-core/test-e2e-brutal-external
   npm install
   chmod +x *.sh *.js
   ```
   *(Atau cukup salin folder `test-e2e-brutal-external/` saja lewat `scp`.)*
3. **Jalankan seluruh suite Fase 2 menuju `nenorae.my.id`:**
   ```bash
   ./run_all_phase2.sh \
     --api-url https://api.nenorae.my.id \
     --graphql-url https://indexer.nenorae.my.id/graphql \
     --explorer-url https://explorer.nenorae.my.id \
     --rpc-url https://besu.nenorae.my.id \
     --probe-hosts 103.24.56.35
   ```
4. **Periksa hasil & simpan bukti:**
   - Cek ringkasan di terminal (`STATUS AKHIR SUITE FASE 2: LULUS SEMUA`, exit code `0`).
   - Cek laporan detail per skrip di `test-e2e-brutal-external/results/*.json`.

---

## Tahap 7 — Lanjut ke Fase 3 (Uji Perangkat Fisik HP Android `E1`–`E24`)

Setelah Fase 2 hijau dari komputer eksternal:
1. Install `qrypta/build/app/outputs/flutter-apk/app-release.apk` ke **≥ 2 HP Android NFC fisik** dengan jaringan **4G seluler (tanpa Tailscale)**.
2. Jalankan terminal merchant dari komputer eksternal:
   ```bash
   cd qrypta
   EZSIGN_API_URL=https://api.nenorae.my.id/api/v1 dart run tools/merchant_sim/merchant_sim.dart
   ```
3. Uji seluruh skenario `E1`–`E24` dan verifikasi setiap `txHash` lewat oracle `tools/verify_tx.sh` dengan `https://besu.nenorae.my.id`, lalu catat ke [L4_E2E_TEST_SHEET.md](file:///home/ganen/qrypta/docs/work/L4_E2E_TEST_SHEET.md).
