# Dokumentasi Teknis Arsitektur Jaringan Eksternal & Cloudflare Tunnel (`nenorae.my.id`)

| Atribut | Nilai |
| :--- | :--- |
| **Nama Dokumen** | Arsitektur Jaringan Eksternal, Isolasi Loopback & Cloudflare Tunnel |
| **Host Origin** | `ganen-vm` (`10.91.128.104/24` LAN, `100.73.28.17/32` Tailscale, NAT Egress `103.24.56.35`) |
| **Domain Publik** | `nenorae.my.id` (`api`, `indexer`, `explorer`, `besu`) |
| **Cloudflare Tunnel UUID** | `36be31e7-e29f-4f49-a3ee-890045a10e10` |
| **Versi `cloudflared`** | `2026.12.0` (`built 2026-12-03-14:52 UTC`, protokol `quic`) |
| **Tanggal Penyusunan** | 11 Desember 2026 |
| **Dokumen Terkait** | [RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/RENCANA_KERJA_PENGUJIAN_BRUTAL_WEB2_WEB3.md), [PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/PANDUAN_SETUP_EKSTERNAL_CLOUDFLARE_NENORAE.md), [REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md) |

---

## 1. Ringkasan Eksekutif & Latar Belakang Masalah

Ekosistem **EZSign / Qrypta / QrypScan** berjalan di dalam VM lokal (`ganen-vm`) yang berada di balik jaringan NAT privat (`10.91.128.104/24` pada antarmuka `ens34`, dengan IP egress NAT publik `103.24.56.35`). Sebelum implementasi arsitektur ini, akses dari perangkat eksternal terhambat oleh tiga masalah utama:

1. **Tidak Tersedia Port-Forwarding Router Publik (`80/tcp`, `443/tcp`)**
   VM tidak memiliki IP publik langsung dan tidak terdapat penerusan port masuk dari `103.24.56.35` menuju `10.91.128.104`. Konfigurasi [Caddyfile](file:///home/ganen/ezsign-core/Caddyfile) untuk `*.qrypta.id` tidak dapat menerima trafik internet publik (`caddy.service` berstatus `inactive`), serta klaster K3s (`k3s.service`) berstatus `inactive`.
2. **Keterbatasan Tailscale untuk Pengujian Eksternal (`K-NET` Opsi A)**
   Antarmuka `tailscale0` (`100.73.28.17/32`) hanya membentuk jaringan overlay VPN privat (`CertDomains: None`), sehingga tidak memenuhi skenario akses internet publik HTTPS tanpa autentikasi VPN dan gagal pada perangkat uji di luar jaringan Tailscale.
3. **Permukaan Serangan & Blind Spot Firewall Awal**
   Beberapa layanan aplikasi (`3000`, `3001`, `4000`, `8545`, `8546`) sebelumnya terikat ke `0.0.0.0`, sementara port kontrol K3s (`6443/tcp`) terbuka di UFW (`ALLOW IN Anywhere`). Selain itu, container Docker menggunakan chain `DOCKER` di `iptables` yang melewati penyaringan `INPUT` UFW.

### Solusi Arsitektur Terpilih

Sistem kini menerapkan arsitektur **Zero-Exposure Origin + Cloudflare Tunnel Outbound**:
- **Cloudflare Tunnel (`cloudflared`)** membangun koneksi keluar (`outbound QUIC`) dari `ganen-vm` menuju jaringan edge Anycast Cloudflare, mempublikasikan 4 subdomain HTTPS valid dengan TLS 1.3 tanpa membuka satu pun port inbound pada router NAT.
- **Strict Loopback Binding (`127.0.0.1`)** memaksa seluruh layanan origin (`3000`, `3001`, `4000`, `5432`, `5672`, `6379`, `8200`, `8545`, `8546`, `15672`) hanya mendengarkan antarmuka `lo`. Satu-satunya penghubung ke internet luar adalah daemon `cloudflared`.
- **Defense-in-Depth Perimeter** memadukan `ufw` (`default deny incoming`) dengan aturan `iptables DOCKER-USER` untuk mencegah kebocoran port container melalui antarmuka `ens34` maupun `tailscale0`.

---

## 2. Diagram Arsitektur Sistem

### 2.1 Topologi Jaringan End-to-End, Firewall & Isolasi Origin

Diagram berikut menggambarkan pemisahan zona eksternal, edge Cloudflare, perimeter firewall host, daemon `cloudflared`, dan isolasi seluruh layanan ke loopback `127.0.0.1`.

```mermaid
flowchart TB
    subgraph ZONA_EKSTERNAL["Zona Eksternal (Internet Publik dan Klien Uji Terpisah)"]
        CLIENT["Klien Eksternal (Browser, Aplikasi Qrypta, Suite Uji Fase 2)"]
    end

    subgraph CLOUDFLARE_EDGE["Cloudflare Edge Anycast (104.21.69.182 / 172.67.211.124 | TLS 1.3 Let's Encrypt)"]
        DNS_API["api.nenorae.my.id (HTTPS + WSS)"]
        DNS_IDX["indexer.nenorae.my.id (HTTPS GraphQL)"]
        DNS_EXP["explorer.nenorae.my.id (HTTPS Web UI)"]
        DNS_RPC["besu.nenorae.my.id (HTTPS JSON-RPC)"]
    end

    subgraph PERIMETER_VM["Perimeter Jaringan Host ganen-vm (Blocked Direct Ingress)"]
        NIC_LAN["ens34: 10.91.128.104/24 (Egress NAT 103.24.56.35)"]
        NIC_TS["tailscale0: 100.73.28.17/32 (VPN Tailnet)"]
        FW_UFW["UFW Policy (Default Deny Inbound | 6443/tcp khusus tailscale0 | k3s inactive)"]
        FW_DOCKER["iptables DOCKER-USER (DROP 5432,5672,15672,6379,8200 pada ens34 dan tailscale0)"]
    end

    subgraph HOST_ORIGIN["Host ganen-vm (Zona Origin Terisolasi)"]
        TUNNEL["cloudflared systemd daemon (v2026.12.0 | Tunnel 36be31e7... | Fallback HTTP 404)"]

        subgraph LOOPBACK_PUBLIC["Layanan Dipublikasikan via Tunnel (Binding 127.0.0.1)"]
            SVC_API["Fastify Middleware + WS Hub (127.0.0.1:3000)"]
            SVC_EXP["Next.js QrypScan Frontend (127.0.0.1:3001)"]
            SVC_IDX_API["QrypScan Apollo GraphQL API (127.0.0.1:4000)"]
            SVC_BESU_RPC["Besu Node 5 JSON-RPC HTTP (127.0.0.1:8545)"]
        end

        subgraph LOOPBACK_INTERNAL["Layanan Internal Tertutup (Binding 127.0.0.1 / ::1 - Tanpa Ekspos Tunnel)"]
            SVC_PG["PostgreSQL TimescaleDB Container (127.0.0.1:5432)"]
            SVC_RMQ["RabbitMQ AMQP dan Mgmt (127.0.0.1:5672, 15672)"]
            SVC_REDIS["Redis Server (127.0.0.1:6379, ::1:6379)"]
            SVC_VAULT["HashiCorp Vault KMS (127.0.0.1:8200)"]
            SVC_BESU_WS["Besu Node 5 WebSocket Event (127.0.0.1:8546)"]
            SVC_WORKER["EZSign Web2/Web3 TX-Worker"]
            SVC_INDEXER["QrypScan Blockchain Indexer"]
        end
    end

    CLIENT -->|"HTTPS / WSS Port 443"| DNS_API
    CLIENT -->|"HTTPS Port 443"| DNS_IDX
    CLIENT -->|"HTTPS Port 443"| DNS_EXP
    CLIENT -->|"HTTPS Port 443"| DNS_RPC

    CLIENT -.->|"Ditolak (NAT / Timeout / Refused)"| NIC_LAN
    NIC_LAN --> FW_UFW
    NIC_TS --> FW_UFW
    NIC_LAN --> FW_DOCKER
    NIC_TS --> FW_DOCKER

    TUNNEL ==>|"Outbound QUIC Tunnel"| CLOUDFLARE_EDGE

    TUNNEL -->|"Ingress HTTP/1.1"| SVC_API
    TUNNEL -->|"Ingress HTTP"| SVC_EXP
    TUNNEL -->|"Ingress HTTP"| SVC_IDX_API
    TUNNEL -->|"Ingress HTTP JSON-RPC"| SVC_BESU_RPC

    SVC_EXP -->|"SSR GRAPHQL_INTERNAL_URL"| SVC_IDX_API
    SVC_API --> SVC_RMQ
    SVC_API --> SVC_REDIS
    SVC_API --> SVC_PG
    SVC_API --> SVC_VAULT
    SVC_API --> SVC_BESU_RPC
    SVC_WORKER --> SVC_RMQ
    SVC_WORKER --> SVC_VAULT
    SVC_WORKER --> SVC_BESU_RPC
    SVC_IDX_API --> SVC_PG
    SVC_INDEXER -->|"WS Event Sync"| SVC_BESU_WS
    SVC_INDEXER --> SVC_PG
```

### 2.2 Alur WebSocket Upgrade (`HTTP/1.1` vs Jebakan `HTTP/2`) & Split-Horizon SSR QrypScan

Diagram sekuens berikut menjelaskan dua mekanisme jaringan kritis yang diselesaikan selama pengerasan eksternal: negosiasi protokol WebSocket melewati proxy Cloudflare, serta pemisahan rute GraphQL antara render sisi server (*Server-Side Rendering*) dan eksekusi browser klien.

```mermaid
sequenceDiagram
    participant C as Klien Eksternal
    participant CF as Cloudflare Edge (ALPN TLS 1.3)
    participant CFD as cloudflared (ganen-vm)
    participant API as Fastify API (127.0.0.1:3000)
    participant SSR as Next.js SSR (127.0.0.1:3001)
    participant GQL as GraphQL API (127.0.0.1:4000)

    Note over C,API: Kasus A1 - Klien HTTP/2 Default (Jebakan ALPN pada curl)
    C->>CF: TLS ALPN h2 + Header Upgrade websocket
    CF->>CFD: Teruskan sebagai HTTP GET biasa (tanpa HTTP/1.1 Upgrade)
    CFD->>API: GET /api/v1/ws/handshake
    API-->>CFD: 404 Not Found (tidak cocok HTTP upgrade listener)
    CFD-->>CF: HTTP/2 404
    CF-->>C: HTTP/2 404 Not Found

    Note over C,API: Kasus A2 - Klien Memaksa HTTP/1.1 (RFC 6455 Valid)
    C->>CF: HTTP/1.1 + Connection Upgrade + Upgrade websocket
    CF->>CFD: Forward HTTP/1.1 Upgrade ke tunnel
    CFD->>API: Upgrade ke HandshakeWebSocketHub (/api/v1/ws/handshake)
    API-->>CFD: HTTP/1.1 101 Switching Protocols
    CFD-->>CF: 101 Switching Protocols
    CF-->>C: Koneksi WSS Full-Duplex Terbuka

    Note over C,GQL: Kasus B - Split-Horizon QrypScan Explorer
    C->>CF: GET https://explorer.nenorae.my.id/contracts
    CF->>CFD: Forward ke 127.0.0.1:3001
    CFD->>SSR: Render Halaman SSR (typeof window === undefined)
    SSR->>GQL: POST http://127.0.0.1:4000/graphql (GRAPHQL_INTERNAL_URL)
    GQL-->>SSR: JSON Data Kontrak (Internal Loopback)
    SSR-->>C: HTML SSR + JS Bundle Client (NEXT_PUBLIC_GRAPHQL_API_URL)
    C->>CF: POST https://indexer.nenorae.my.id/graphql (Client Query)
    CF->>CFD: Forward ke 127.0.0.1:4000
    CFD->>GQL: GraphQL Request dari Browser Eksternal
    GQL-->>C: JSON GraphQL Response via HTTPS
```

---

## 3. Topologi Antarmuka Jaringan & Resolusi DNS Publik

### 3.1 Antarmuka Jaringan `ganen-vm`

Berdasarkan inspeksi `ip -brief addr` pada host `ganen-vm`:

| Antarmuka | Alamat IPv4 | Alamat IPv6 | Fungsi & Kebijakan |
| :--- | :--- | :--- | :--- |
| `lo` | `127.0.0.1/8` | `::1/128` | Antarmuka loopback utama; satu-satunya titik binding seluruh layanan aplikasi, database, KMS, dan RPC node |
| `ens34` | `10.91.128.104/24` | Link-local / LAN | Antarmuka jaringan lokal VM di balik NAT router (`103.24.56.35`); digunakan sebagai jalur keluar (`outbound`) daemon `cloudflared` |
| `tailscale0` | `100.73.28.17/32` | `fd7a:115c:a1e0::d92e:1c12/128` | Jaringan overlay Tailscale (`ganen-vm.tail46042b.ts.net.`, `CertDomains: None`); hanya digunakan untuk akses SSH admin dan manajemen K3s (`6443/tcp`) |
| `br-*` (4 bridge) | `172.18.0.1/16`, `172.19.0.1/16`, `172.21.0.1/16`, `172.22.0.1/16` | — | Jaringan internal Docker bridge (misalnya container PostgreSQL `qrypscan_db_container` berkomunikasi via `172.18.0.1`) |

### 3.2 Pemetaan Subdomain Publik & Sertifikat Edge

Domain utama **`nenorae.my.id`** didelegasikan pengelolaannya ke Cloudflare DNS menggunakan catatan `CNAME` terproksi (*Proxied / Orange Cloud*) yang menunjuk ke hostname tunnel `36be31e7-e29f-4f49-a3ee-890045a10e10.cfargotunnel.com`.

Verifikasi `dig +short` dan jabat tangan TLS menunjukkan seluruh subdomain mengarah ke IP Anycast Cloudflare berikut dengan sertifikat Edge TLSv1.3 terbitan **Let's Encrypt** (berlaku hingga `Mar 11 07:33:36 2027 GMT`):

| Hostname Publik | Resolusi DNS Publik (Anycast Cloudflare) | Target Origin Lokal | Fungsi Layanan |
| :--- | :--- | :--- | :--- |
| `api.nenorae.my.id` | IPv4: `104.21.69.182`, `172.67.211.124`<br>IPv6: `2606:4700:3036::6815:45b6`, `2606:4700:3031::ac43:d37c` | `http://127.0.0.1:3000` | Fastify Middleware REST API (`/health`, `/api/v1/*`) & WebSocket Handshake Hub (`wss://api.nenorae.my.id/api/v1/ws/handshake`) |
| `indexer.nenorae.my.id` | Sama (`104.21.69.182`, `172.67.211.124` & IPv6) | `http://127.0.0.1:4000` | QrypScan Express + Apollo Server GraphQL API (`/graphql`, `/health`, `/api`, `/verify`, `/contract/verify`, `/images`) |
| `explorer.nenorae.my.id` | Sama (`104.21.69.182`, `172.67.211.124` & IPv6) | `http://127.0.0.1:3001` | Antarmuka Web Next.js v14.2.5 QrypScan Block Explorer (SSR + Client SPA) |
| `besu.nenorae.my.id` | Sama (`104.21.69.182`, `172.67.211.124` & IPv6) | `http://127.0.0.1:8545` | Endpoint JSON-RPC HTTP Hyperledger Besu Node 5 (`Chain ID: 1337`, API `ETH`, `NET`, `QBFT`, `WEB3`) |

> [!NOTE]
> Jika sebuah permintaan datang dengan `Host` header di luar 4 subdomain di atas, aturan ingress terakhir (`- service: http_status:404`) langsung menolak permintaan tersebut pada level `cloudflared` tanpa menyentuh layanan lokal apa pun.

---

## 4. Konfigurasi `cloudflared` & Layanan `systemd`

### 4.1 Berkas Konfigurasi Ingress Tunnel

Lokasi: `/etc/cloudflared/config.yml`

```yaml
tunnel: 36be31e7-e29f-4f49-a3ee-890045a10e10
credentials-file: /etc/cloudflared/36be31e7-e29f-4f49-a3ee-890045a10e10.json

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
```

> [!IMPORTANT]
> Berkas `/etc/cloudflared/36be31e7-e29f-4f49-a3ee-890045a10e10.json` berisi kredensial privat tunnel yang diterbitkan Cloudflare. Berkas tersebut harus tetap dibatasi hak aksesnya pada sistem (`root`/owner-only) dan tidak boleh disertakan ke repositori Git maupun dokumentasi.

### 4.2 Definisi Unit `systemd`

Lokasi: `/etc/systemd/system/cloudflared.service`

```ini
[Unit]
Description=Cloudflare Tunnel client
After=network-online.target
Wants=network-online.target

[Service]
TimeoutStartSec=15
Type=notify
ExecStart=/usr/local/bin/cloudflared --no-autoupdate --config /etc/cloudflared/config.yml tunnel run
Restart=on-failure
RestartSec=5s

[Install]
WantedBy=multi-user.target
```

Daemon ini berjalan persisten pada level sistem (`active`) menggunakan protokol **QUIC** keluar dari `ganen-vm` menuju POP edge Cloudflare, dengan pemulihan otomatis (`Restart=on-failure`, jeda `5s`) apabila koneksi terputus.

---

## 5. Isolasi Binding Socket Loopback (`127.0.0.1`)

### 5.1 Jebakan Routing Same-Host Loopback (`dev lo`)

Pada pengujian awal sebelum pengerasan, pemindaian port lokal dari dalam `ganen-vm` yang menargetkan IP LAN `10.91.128.104` atau IP Tailscale `100.73.28.17` menunjukkan beberapa port aplikasi terbuka (`OPEN`). Hal ini disebabkan oleh dua faktor gabungan:
1. Aplikasi masih mengikat socket ke wildcard `0.0.0.0`.
2. Kernel Linux merutekan paket asal-host yang ditujukan ke IP antarmuka host sendiri melalui antarmuka internal `lo`, sehingga paket tersebut melewati filter `INPUT` pada `ens34`/`tailscale0`.

Dengan mengubah seluruh konfigurasi binding aplikasi agar secara eksplisit menargetkan **`127.0.0.1`**, kernel hanya menerima koneksi lokal dari host `ganen-vm` itu sendiri (termasuk dari proses `cloudflared`), dan langsung mengembalikan `Connection refused` bagi permintaan lintas antarmuka fisik maupun VPN.

### 5.2 Matriks Binding Port Seluruh Layanan

Tabel berikut merangkum konfigurasi binding seluruh layanan beserta status aktual port berdasarkan inspeksi sistem (`ss -tlpn`):

| Port & Protokol | Layanan | Pengaturan Sumber Binding | Status Loopback (`127.0.0.1`) | Eksposur Cloudflare Tunnel | Status Aktual Pasca Penutupan Besu |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `3000/tcp` | `ezsign-core` Fastify Middleware + WS | [ezsign-core/.env](file:///home/ganen/ezsign-core/.env): `HOST=127.0.0.1`, `PORT=3000` | `127.0.0.1:3000` | Ya (`api.nenorae.my.id`) | **LISTEN** (`node`, PID `3301124`) |
| `3001/tcp` | `qrypscan` Next.js Frontend | [start_services.sh](file:///home/ganen/qrypscan/start_services.sh): `next start -p 3001 -H 127.0.0.1` | `127.0.0.1:3001` | Ya (`explorer.nenorae.my.id`) | **LISTEN** (`next-server`, PID `3304353`) |
| `4000/tcp` | `qrypscan` Apollo GraphQL API | [qrypscan/.env](file:///home/ganen/qrypscan/.env): `HOST=127.0.0.1` | `127.0.0.1:4000` | Ya (`indexer.nenorae.my.id`) | **LISTEN** (`node`, PID `3304249`) |
| `5432/tcp` | PostgreSQL / TimescaleDB (`qrypscan_db_container`) | Docker port publish `"127.0.0.1:5432->5432/tcp"` | `127.0.0.1:5432` | Tidak (Internal Only) | **LISTEN** |
| `5672/tcp` | RabbitMQ AMQP Broker | Binding loopback lokal | `127.0.0.1:5672` | Tidak (Internal Only) | **LISTEN** |
| `15672/tcp` | RabbitMQ Management UI | Binding loopback lokal | `127.0.0.1:15672` | Tidak (Internal Only) | **LISTEN** |
| `6379/tcp` | Redis Server | Binding loopback lokal | `127.0.0.1:6379` & `[::1]:6379` | Tidak (Internal Only) | **LISTEN** |
| `8200/tcp` | HashiCorp Vault KMS (`file` storage) | Binding loopback lokal | `127.0.0.1:8200` | Tidak (Internal Only) | **LISTEN** (`vault`, PID `3300984`) |
| `8545/tcp` | Hyperledger Besu Node 5 RPC HTTP | [config-node5.toml](file:///home/ganen/besu/node5/config-node5.toml): `rpc-http-host="127.0.0.1"` | `127.0.0.1:8545` (saat aktif) | Ya (`besu.nenorae.my.id`) | **STOPPED** (Besu cluster dimatikan) |
| `8546/tcp` | Hyperledger Besu Node 5 WebSocket | [config-node5.toml](file:///home/ganen/besu/node5/config-node5.toml): `rpc-ws-host="127.0.0.1"` | `127.0.0.1:8546` (saat aktif) | Tidak (Internal Indexer Only) | **STOPPED** (Besu cluster dimatikan) |
| `6443/tcp` | Kubernetes / K3s Control Plane API | UFW dibatasi khusus `tailscale0` | Dibatasi ke `tailscale0` | Tidak (Admin Tailscale Only) | **INACTIVE** (`k3s.service` `inactive`) |

> [!NOTE]
> Pada arsitektur Hyperledger Besu 6-node (`node0` s.d. `node5`), hanya Node 5 yang mengaktifkan antarmuka JSON-RPC HTTP (`8545`) dan WebSocket (`8546`). Node `0`–`4` berkomunikasi antar-peer P2P secara internal (`127.0.0.1:30303`), dan URL RPC pada [ezsign-core/.env](file:///home/ganen/ezsign-core/.env) (`BESU_RPC_URL` dan `VAULT_ETH_RPC_URL`) serta [qrypscan/.env](file:///home/ganen/qrypscan/.env) (`BESU_HTTP_URL` dan `BESU_WS_URL`) seluruhnya diarahkan ke `127.0.0.1`.

---

## 6. Keamanan Perimeter: UFW & Mitigasi Bypass Docker `iptables`

### 6.1 Blind Spot `ufw` terhadap Container Docker

Kebijakan `Default: deny (incoming)` pada `ufw` hanya bekerja pada chain `INPUT` milik `iptables`. Ketika sebuah container Docker dijalankan dengan mapping port ke `0.0.0.0`, Docker menambahkan aturan `DNAT` di chain `PREROUTING` dan mengizinkan lalu lintas lewat chain `DOCKER` pada tabel `filter` (tahap `FORWARD`), sehingga trafik dari antarmuka fisik `ens34` maupun VPN `tailscale0` dapat **melewati UFW sepenuhnya**.

Selain itu, sebelum pengerasan dilakukan, aturan UFW mencantumkan `6443/tcp ALLOW IN Anywhere` yang membuka endpoint API K3s di semua antarmuka.

### 6.2 Implementasi Defense-in-Depth

Tiga lapisan proteksi diterapkan secara bersamaan:

1. **Binding Container ke Loopback**
   Container database PostgreSQL (`qrypscan_db_container`) dipetakan secara eksplisit dengan `"127.0.0.1:5432->5432/tcp"`.
2. **Pemfilteran pada Chain `DOCKER-USER` (`iptables`)**
   Chain `DOCKER-USER` dievaluasi sebelum aturan `DOCKER`, memblokir seluruh koneksi TCP masuk pada `tailscale0` dan `ens34` menuju port sensitif (`5432`, `5672`, `15672`, `6379`, `8200`) dengan aksi `DROP`.
3. **Pengerasan Aturan `ufw status verbose`**
   - Kebijakan bawaan: `Default: deny (incoming), allow (outgoing), deny (routed)`.
   - Pembatasan K3s API (`6443/tcp`): Aturan publik dihapus (`ufw delete allow 6443/tcp`) dan diganti menjadi khusus antarmuka VPN Tailscale (`ufw allow in on tailscale0 to any port 6443 proto tcp`, berlaku untuk aturan IPv4 `[30]` dan IPv6 `[50]`).
   - Penolakan eksplisit (`DENY IN`) pada `10.91.128.104`, `100.73.28.17`, `ens34`, dan `tailscale0` (IPv4 & IPv6) untuk port internal `5432`, `5672`, `15672`, `6379`, dan `8200`.
   - Izin masuk (`ALLOW IN`) hanya tersisa untuk antarmuka lokal/container (`lo`, `cni0`, `flannel.1`, `docker0`), administrasi & tunnel/VPN (`22/tcp`, `41641/udp`), HTTP/HTTPS lokal (`80/tcp`, `443/tcp`), serta `6443/tcp` khusus `tailscale0`.

---

## 7. Detail Integrasi Aplikasi untuk Jalur Eksternal

### 7.1 Penanganan WebSocket Upgrade & Jebakan HTTP/2 ALPN

Pada [ws_handshake.js](file:///home/ganen/ezsign-core/middleware/src/api/ws_handshake.js#L29), modul `HandshakeWebSocketHub` menggunakan pustaka `ws` (`new WebSocketServer({ noServer: true })`) yang menempel langsung pada event HTTP `upgrade` server Node/Fastify untuk path `/api/v1/ws/handshake` dan `/ws/handshake`.

Ketika klien seperti `curl` memanggil `https://api.nenorae.my.id/api/v1/ws/handshake` tanpa paksaan versi HTTP:
- Klien dan Cloudflare Edge menegosiasikan **`HTTP/2` (`h2`)** melalui ekstensi TLS ALPN.
- Header `Connection: Upgrade` dan `Upgrade: websocket` tidak berlaku sesuai standar di dalam frame HTTP/2, sehingga Cloudflare meneruskannya ke origin `127.0.0.1:3000` sebagai permintaan HTTP `GET` biasa.
- Karena tidak ada handler HTTP `GET` non-upgrade di Fastify untuk rute tersebut, server merespons **`404 Not Found`** (dibuktikan oleh keberadaan header `x-correlation-id` dari Fastify pada respons `HTTP/2 404`).

**Solusi Pengujian & Klien:**
Klien WebSocket RFC 6455 (seperti pustaka `ws` di Node.js atau `curl --http1.1`) menegosiasikan HTTP/1.1 di jalur upgrade sehingga `cloudflared` meneruskan header `Upgrade: websocket` apa adanya, menghasilkan respons **`HTTP/1.1 101 Switching Protocols`**:

```bash
curl --http1.1 -i -N \
  -H "Connection: Upgrade" \
  -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" \
  -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  https://api.nenorae.my.id/api/v1/ws/handshake | head -n 10
```

### 7.2 Split-Horizon GraphQL Routing pada Next.js SSR (`qrypscan/frontend`)

Sebelum diperbaiki, jika URL GraphQL di-hardcode menjadi alamat lokal `127.0.0.1:4000`, bundle JavaScript klien browser mencoba mengakses `127.0.0.1` pada perangkat pengguna akhir (*broken*). Sebaliknya, jika seluruhnya diarahkan ke URL publik tanpa pemisahan, render sisi server (*SSR*) di `ganen-vm` harus memutar keluar ke Cloudflare Edge lalu kembali masuk ke mesin yang sama.

Implementasi di [lib/api.js](file:///home/ganen/qrypscan/frontend/lib/api.js) menerapkan pola **Split-Horizon**:

```js
const getApiUrl = () => {
  if (typeof window === "undefined" && process.env.GRAPHQL_INTERNAL_URL) {
    return process.env.GRAPHQL_INTERNAL_URL;
  }
  if (process.env.NEXT_PUBLIC_GRAPHQL_API_URL) {
    return process.env.NEXT_PUBLIC_GRAPHQL_API_URL;
  }
  if (typeof window !== "undefined" && window.location.hostname) {
    return `http://${window.location.hostname}:4000/graphql`;
  }
  return "http://localhost:4000/graphql";
};
```

Dukungan environment di [qrypscan/.env](file:///home/ganen/qrypscan/.env) dan skrip peluncur [start_services.sh](file:///home/ganen/qrypscan/start_services.sh):
- **Saat SSR di Server (`typeof window === "undefined"`):** Next.js membaca variabel non-publik `GRAPHQL_INTERNAL_URL=http://127.0.0.1:4000/graphql` (disuntikkan saat runtime oleh `dotenv -e ../.env -- npx next start -p 3001 -H 127.0.0.1`). Variabel ini tidak pernah masuk ke bundle JS browser.
- **Saat Eksekusi Browser Klien:** Next.js melakukan *inlining* variabel build-time `NEXT_PUBLIC_GRAPHQL_API_URL=https://indexer.nenorae.my.id/graphql`. Inspeksi hasil kompilasi pada chunk produksi `_app-2dd20ad02e4788ea.js` membuktikan endpoint publik `https://indexer.nenorae.my.id/graphql` tertanam bersih tanpa ada kebocoran string `127.0.0.1`, `100.73.28.17`, maupun `qrypta.id`.

### 7.3 Penyelarasan Klien Aplikasi & Suite Uji Eksternal

Seluruh target endpoint eksternal diselaraskan ke domain `*.nenorae.my.id`:
- Konfigurasi aplikasi Flutter Qrypta pada [external_test.json](file:///home/ganen/qrypta/env/external_test.json): mengarahkan `RPC_URL` (`https://besu.nenorae.my.id`), `GRAPHQL_URL` (`https://indexer.nenorae.my.id/graphql`), dan `EZSIGN_API_URL` (`https://api.nenorae.my.id`).
- Suite pengujian kotak hitam eksternal di [run_all_phase2.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/run_all_phase2.sh) beserta modul [_common_ext.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/_common_ext.js) dan [01_ext_security_and_port_probe.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/01_ext_security_and_port_probe.sh): menggunakan `*.nenorae.my.id` sebagai target default untuk pengujian jarak jauh lintas jaringan internet.

---

## 8. Verifikasi Empiris & Status Operasional Terkini

### 8.1 Hasil Verifikasi Suite Pengujian Eksternal (`*.nenorae.my.id`)

Pengujian ujung-ke-ujung melewati Cloudflare Tunnel dijalankan menggunakan suite [run_all_phase2.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/run_all_phase2.sh) saat seluruh layanan (termasuk 6 node Besu) dalam kondisi aktif:

| Modul Pengujian Eksternal | Hasil | Rincian Teknis Teramati |
| :--- | :--- | :--- |
| [01_ext_security_and_port_probe.sh](file:///home/ganen/ezsign-core/test-e2e-brutal-external/01_ext_security_and_port_probe.sh) | **34 / 34 LULUS** | Seluruh probe port ke `10.91.128.104`, `100.73.28.17`, dan `103.24.56.35` terblokir (`REFUSED` / `TIMEOUT`); resolusi DNS Cloudflare & sertifikat TLS 1.3 tervalidasi; tidak ada port privat (`5432`, `5672`, `6379`, `8200`, `8546`, `6443`) yang dapat diakses eksternal |
| [02_ext_web2_web3_torture.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/02_ext_web2_web3_torture.js) | **14 / 15 GAGAL** | Jalur jaringan Web2 (`avg 127.24ms`), Web3 (`avg 336.01ms`, `p95 456.94ms`, `jitter 138.77ms`), GraphQL (`avg 94.95ms`), dan RPC (`avg 110.77ms`) lulus penuh; **1 kegagalan non-jaringan pada `[2F] Rate-limit 429`** (`sent=5250, 200=5250, 429=0`) akibat bug konfigurasi rate-limiter aplikasi yang sengaja ditangguhkan sesuai prioritas perbaikan jaringan |
| [03_ext_qrypta_handshake_flow.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/03_ext_qrypta_handshake_flow.js) | **12 / 12 LULUS** | Jabat tangan WSS (`wsPushLatency=69.04ms`, `wsApproveLatency=75.48ms`) serta transaksi on-chain consent (`0x1e0b0707160e715906f987fc1a9ddb36836ce9d9fd9fa51a719f0299450782b4`) dan revoke (`0x776de5a8811a7be8919905d373b341fb3d1d4229865711683852b54c39c3c2ec`) sukses penuh lewat Cloudflare Tunnel |
| [04_ext_qrypscan_explorer_audit.js](file:///home/ganen/ezsign-core/test-e2e-brutal-external/04_ext_qrypscan_explorer_audit.js) | **11 / 11 LULUS** | Seluruh `14/14` JS chunks halaman Explorer dimuat normal tanpa kebocoran IP internal; sinkronisasi `besu=2154 / rpc=2154` (`syncLag=0`, `SYNCED`) melalui `besu.nenorae.my.id` & `indexer.nenorae.my.id` |

Rekap log mentah tersimpan di [cloudflare_phase2_verify.log](file:///home/ganen/ezsign-core/test-e2e-brutal-external/results/cloudflare_phase2_verify.log) beserta empat berkas JSON hasilnya di direktori `results/`.

### 8.2 Status Operasional Terkini (Pasca Penghentian Cluster Besu)

Sesuai instruksi operasional terbaru untuk menonaktifkan node blockchain sementara:
- **Seluruh 6 node Hyperledger Besu telah dihentikan (`[STOPPED] (0 Node)`)** dan port `127.0.0.1:8545` serta `127.0.0.1:8546` tidak lagi terbuka.
- Karena port WebSocket Besu (`127.0.0.1:8546`) tertutup, proses `qrypscan/indexer` ikut berhenti otomatis.
- Layanan berikut tetap aktif dan listening pada loopback `127.0.0.1`: `cloudflared` (`active`), PostgreSQL (`5432`), RabbitMQ (`5672`, `15672`), Redis (`6379`), HashiCorp Vault (`8200`), Fastify Middleware API (`3000`), TX-Worker, QrypScan GraphQL API (`4000`), dan QrypScan Next.js Frontend (`3001`).

> [!WARNING]
> Selama klaster Besu dalam status `STOPPED`, permintaan eksternal menuju `https://besu.nenorae.my.id` akan menerima balasan **`502 Bad Gateway`** dari Cloudflare Edge karena origin `127.0.0.1:8545` belum aktif, begitu pula endpoint Web3 di Fastify yang memerlukan RPC node.

---

## 9. Runbook Operasional & Troubleshooting

### 9.1 Urutan Startup Layanan yang Benar

Untuk mencegah proses anak mati ketika shell non-interaktif keluar dan mencegah `qrypscan/indexer` gagal akibat `ECONNREFUSED 127.0.0.1:8546`, jalankan komponen dengan urutan ketat berikut:

1. **Pastikan Tunnel & Firewall Aktif:**
   ```bash
   sudo systemctl status cloudflared --no-pager
   sudo ufw status verbose
   sudo iptables -L DOCKER-USER -n -v
   ```
2. **Jalankan Ekosistem Backend & Besu Terlebih Dahulu:**
   Gunakan `systemd-run --user` (atau session persisten) agar seluruh daemon bertahan di latar belakang:
   ```bash
   cd /home/ganen/ezsign-core
   ./ezsign-ctl.sh start
   ```
   Tunggu hingga `ss -tlpn | grep -E ':(8545|8546)\b'` memastikan Hyperledger Besu Node 5 sudah siap menerima koneksi JSON-RPC dan WebSocket.
3. **Jalankan Layanan QrypScan (`api`, `frontend`, `indexer`):**
   ```bash
   cd /home/ganen/qrypscan
   ./start_services.sh
   ```
   *(Catatan: Jika dijalankan dari skrip otomasi/subshell non-interaktif, bungkus dengan `systemd-run --user` agar `nohup` tidak ikut terminasi ketika subshell berakhir).*

### 9.2 Checklist Pemeriksaan Kesehatan Jaringan Harian

| Pemeriksaan | Perintah Verifikasi | Kriteria Sehat |
| :--- | :--- | :--- |
| Status `cloudflared` | `systemctl is-active cloudflared` | Output `active` |
| Binding Socket Origin | `ss -tlpn \| grep -E ':(3000\|3001\|4000\|5432\|5672\|6379\|8200\|8545\|8546)\b'` | Seluruh IP terikat ke `127.0.0.1` atau `[::1]`, nol binding `0.0.0.0` atau `*` |
| Healthcheck HTTPS Publik | `curl -fsS https://api.nenorae.my.id/health` | HTTP `200 OK` |
| Jabat Tangan WebSocket Eksternal | `curl --http1.1 -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" https://api.nenorae.my.id/api/v1/ws/handshake \| head -n 5` | `HTTP/1.1 101 Switching Protocols` |
| Aturan Proteksi Docker | `sudo iptables -L DOCKER-USER -n -v` | Rule `DROP tcp` pada `ens34` & `tailscale0` untuk `5432,5672,15672,6379,8200` |

### 9.3 Matriks Troubleshooting Cepat

| Gejala | Akar Masalah yang Sering Terjadi | Tindakan Perbaikan |
| :--- | :--- | :--- |
| Cloudflare mengembalikan **`502 Bad Gateway`** pada `besu.nenorae.my.id` | Besu Node 5 sedang `STOPPED` sehingga `127.0.0.1:8545` tidak listening | Jalankan `./ezsign-ctl.sh start` di `/home/ganen/ezsign-core` dan tunggu port `8545`/`8546` terbuka |
| `curl` ke `/api/v1/ws/handshake` membalas **`HTTP/2 404`** | `curl` menegosiasikan HTTP/2 ALPN dan mengirimkan HTTP `GET` biasa tanpa upgrade HTTP/1.1 | Tambahkan flag `--http1.1` pada `curl` atau gunakan klien WebSocket RFC 6455 |
| `qrypscan/indexer` langsung mati saat startup | `start_services.sh` dijalankan sebelum Besu membuka port `127.0.0.1:8546` (`ECONNREFUSED`) | Pastikan Besu aktif dan `8546` berstatus `LISTEN`, lalu restart `qrypscan/start_services.sh` |
| Browser di `explorer.nenorae.my.id` gagal query ke `127.0.0.1:4000` | Bundle frontend dibuild tanpa `NEXT_PUBLIC_GRAPHQL_API_URL=https://indexer.nenorae.my.id/graphql` | Periksa [qrypscan/.env](file:///home/ganen/qrypscan/.env), rebuild `npm run build` di `/home/ganen/qrypscan/frontend`, lalu restart Next.js |
| Port internal (`5432` / `6379`) terdeteksi terbuka dari `ens34` | Container Docker baru mem-publish `0.0.0.0` dan aturan `DOCKER-USER` belum diterapkan | Paksa publish `"127.0.0.1:<port>:<port>"` pada container dan pastikan rule `DROP` aktif di chain `DOCKER-USER` |

### 9.4 Catatan Item Aplikasi Non-Jaringan yang Ditangguhkan

Sesuai prioritas pengerasan jaringan terlebih dahulu, hal-hal berikut merupakan perilaku aplikasi non-jaringan yang tetap terbuka untuk fase perbaikan berikutnya (di luar cakupan Cloudflare Tunnel):
- Kegagalan uji `[2F] Rate-limit 429` pada `ezsign-core` (`RATE_LIMIT_MAX=5000`, `RATE_LIMIT_WINDOW=1 minute` belum memicu `429` pada burst 5.250 request).
- Sanitasi metadata PII dan perbaikan logika antrean `gapResolver.js` sebagaimana dicatat pada [REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md](file:///home/ganen/ezsign-core/docs/arsitektur_dan_rencana/REKAP_KERJA_FASE_2_PENGUJIAN_BRUTAL.md).
