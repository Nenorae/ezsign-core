# 05. Aturan Main & Blueprint Teknis Pembuatan Diagram Buku PA (`draw.io` via MCP `@drawio/mcp`)

**Proyek:** `Qrypta` × `ezSign Core` × `Hyperledger Besu` × `QrypScan`  
**Penulis:** Ganendra Wishnu Wardhana (**Rendra**) — NRP `2423600032`  
**Tanggal Penetapan:** `2026-12-18`  
**Status Dokumen:** **Aturan Baku & Blueprint Teknis (Pra-Eksekusi Pembuatan Diagram)**  
**Rujukan Wajib:**
- Proposal Bab 3 ACC (*Read-Only*): [`bab3.tex`](/home/ganen/buku-pa-pens-latex/chapters/bab3.tex) & [`bab2.tex`](/home/ganen/buku-pa-pens-latex/chapters/bab2.tex)
- Konfigurasi Format Buku & Progres PA: [`formatting.tex`](/home/ganen/buku-pa-pens-latex/config/formatting.tex), [`format_buku.tex`](/home/ganen/buku-pa-pens-latex/formats/format_buku.tex), [`format_progres.tex`](/home/ganen/buku-pa-pens-latex/formats/format_progres.tex)
- Kunci Checksum Berkas *Read-Only*: [`CHECKSUMS_READONLY_BAB1_BAB3.sha256`](./CHECKSUMS_READONLY_BAB1_BAB3.sha256)
- Referensi Teknis Kode Aktual: [`01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md`](./01_BATAS_LINGKUP_DAN_REKONSILIASI_SISTEM.md), [`02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md`](./02_REFERENSI_TEKNIS_PASPOR_SIGNATURE_DAN_LIBRARY.md), [`03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md`](./03_DATA_PROGRES_PA1_MANFAAT_DAN_RENCANA_PA2.md)

---

## 1. Latar Belakang & Diagnosis Kegagalan Versi Sebelumnya

Pembuatan 13 diagram sebelumnya melalui [`generate_diagrams.mjs`](./diagrams_src/generate_diagrams.mjs) (HTML/CSS dirender Chrome Headless ke `diagrams_a4/` dan `diagrams_16x9/`) ditolak karena tidak memenuhi standar penulisan teknik maupun gaya visual proposal Bab 3.

### 1.1 Perbandingan Kegagalan Versi Lama vs Referensi Bab 3 ACC

| Aspek | Kegagalan Versi Lama (`generate_diagrams.mjs`) | Standar Referensi Proposal Bab 3 ACC |
| :--- | :--- | :--- |
| **Estetika & Warna** | Memakai 7 warna saturasi tinggi bergaya UI dashboard (`#0D9488`, `#2563EB`, `#6D28D9`, `#D97706`, `#059669`, `#E11D48`), badge kapsul, dan lingkaran angka warna-warni (*"AI banget"*). | **Monokrom teknik** (latar `#FFFFFF`, garis `#000000`/`#111827`, tanpa gradasi, tanpa shadow, tanpa dekorasi web). Lihat [`topologi_arsitektur_sistem.png`](/home/ganen/buku-pa-pens-latex/assets/topologi_arsitektur_sistem.png) & [`arsitektur_jaringan_qbft.png`](/home/ganen/buku-pa-pens-latex/assets/arsitektur_jaringan_qbft.png). |
| **Notasi Rekayasa** | Semua jenis diagram dipaksa menjadi kartu HTML membulat (`border-radius: 9px`), sehingga Use Case bukan UML Use Case dan alur interaksi tidak menunjukkan *lifeline* maupun *decision diamond*. | Memakai notasi teknik standar: kotak komponen tajam, `shape=cylinder3` untuk DB/antrean, batas zona `dashed`, garis sinkron solid vs asinkron putus-putus, panah orthogonal berlabel protokol. |
| **Kepadatan & Tata Letak** | Paragraf panjang di dalam kartu, kotak terputus dari panah di dalam kontainer (`diag_01`), dan ruang kosong menganga akibat U-turn baris atas→bawah (`diag_09`). | Ringkas, proporsional, tidak melebar kanan-kiri/atas-bawah (`width=0.85\textwidth` di `bab3.tex`), setiap elemen terhubung eksplisit. |
| **Judul Internal** | Dihapus di varian A4 sehingga gambar tampak "telanjang" bila dibuka di luar PDF LaTeX. | Diagram seperti [`arsitektur_jaringan_qbft.png`](/home/ganen/buku-pa-pens-latex/assets/arsitektur_jaringan_qbft.png) dan [`skema_keamanan_mitigasi_db.png`](/home/ganen/buku-pa-pens-latex/assets/skema_keamanan_mitigasi_db.png) memakai **header judul tipis 1 baris** di puncak diagram, tetap berdampingan dengan `\caption{}` LaTeX. |
| **Redundansi & Rumus** | `diag_08` menduplikasi isi tabel; belum menyertakan formulasi matematis implementasi. | Mengganti duplikasi tabel dengan aliran kriptografi dan menyertakan persamaan matematis aktual yang menyambung Persamaan `(2.1)`–`(2.4)` di Bab 2 & `(3.1)` di Bab 3. |

---

## 2. Aturan Baku Gaya Visual, Warna, Judul, & Tipografi (`draw.io`)

Seluruh file `.drawio` wajib mengikuti parameter gaya seragam berikut tanpa penyimpangan per diagram:

### 2.1 Palet Warna Monokrom Akademik (Maksimal 2 Netral + 1 Aksen Terkendali)
1. **Kanvas Halaman:** `#FFFFFF` (`adaptiveColors="auto"` pada `<mxGraphModel>`).
2. **Garis & Teks Utama:** `#111827` (hitam arang cetak tajam; alternatif `#000000`).
3. **Isi Komponen Standar (Modul / Aktor / Langkah):** `#FFFFFF` dengan garis `#111827`, `strokeWidth=1.2`.
4. **Isi Pembeda Struktural (Header Kontainer / Lapisan / Terminator / Decision):** `#F3F4F6` (abu-abu sangat muda) atau `#E5E7EB` (khusus header bar `swimlane`), garis `#111827`.
5. **Komponen Penekanan Inti (mis. Smart Contract / Validator Konsensus / Trust Anchor):** `#FFFFFF` atau `#F9FAFB` dengan garis tebal **`strokeWidth=2;strokeColor=#111827`** (mengikuti kotak tebal `Hyperledger Besu Node` pada [`topologi_arsitektur_sistem.png`](/home/ganen/buku-pa-pens-latex/assets/topologi_arsitektur_sistem.png)).
6. **Batas Zona / Domain / Kontainer:** `fillColor=none` (atau `#FAFAFA`), `strokeColor=#374151`, **`dashed=1;dashPattern=6 4;`** (`strokeWidth=1.2`).
7. **Penanda Status Kejujuran (*Zero Fake-Pass*):**
   - Fitur belum final (`[Purwarupa L1]`, `[Simulasi]`, `[Pending PA2]`) **dilarang** memakai kotak oranye/kuning mencolok.
   - Wajib ditandai dengan **border putus-putus (`dashed=1;strokeColor=#4B5563`) + latar `#F9FAFB` + label eksplisit `[Purwarupa L1]` / `[Simulasi]`** pada teks node serta 1 entri di legenda bawah.
8. **Daftar Larangan Visual Mutlak:**
   - **DILARANG** memakai `gradientColor`, `shadow=1`, `glass=1`, warna pelangi per kotak, *pill badge* HTML, lingkaran angka berwarna, atau ikon kartun/emoji.
   - **DILARANG** memakai sudut sangat membulat (`rounded=1;arcSize=20`). Gunakan sudut tajam (`rounded=0`) atau lengkung sangat halus (`rounded=1;arcSize=6`) khusus pada blok proses/terminator.

### 2.2 Standar Judul Internal Diagram (Override Aturan Lama)
Mengikuti mandat penulis dan pola Bab 3 ([`arsitektur_jaringan_qbft.png`](/home/ganen/buku-pa-pens-latex/assets/arsitektur_jaringan_qbft.png), [`skema_keamanan_mitigasi_db.png`](/home/ganen/buku-pa-pens-latex/assets/skema_keamanan_mitigasi_db.png)):
- Setiap diagram **wajib memiliki 1 blok judul di bagian paling atas kanvas** yang menyatu dalam bingkai terluar (atau sebagai header bar atas selebar kanvas konten).
- **Format Style Title Bar:**
  `rounded=0;whiteSpace=wrap;html=1;fillColor=#F3F4F6;strokeColor=#111827;strokeWidth=1.2;fontFamily=Helvetica;fontSize=11.5;fontStyle=1;fontColor=#111827;align=center;verticalAlign=middle;`
- **Format Isi Judul:** Singkat, teknis, dan jelas (contoh: `UC-1A: Protokol Verifikasi e-Paspor (ICAO Doc 9303 — Non-QR)`), tanpa nomor gambar (`Gambar 4.x` tetap dikelola otomatis oleh `\caption{}` LaTeX agar penomoran bab tidak pernah meleset).

### 2.3 Standar Tipografi & Keterbacaan Cetak
- **Font Keluarga Tunggal:** `fontFamily=Helvetica` untuk label diagram; untuk pengenal endpoint, alamat kontrak, atau kode protokol singkat dapat memakai `<font face="Courier New">...</font>` (dengan `html=1`).
- **Skala Font Terkalibrasi terhadap Lebar Kanvas (`~760–860 px` → `11.9–13.0 cm` di A4):**
  - Judul header diagram: **`11.5–12 pt` bold**
  - Nama modul / judul lifeline / nama aktor: **`10.5–11 pt` bold**
  - Sub-label teknis (protokol, port, rumus singkat): **`9–9.5 pt` regular**
  - Label panah / konektor: **`9 pt`** (`labelBackgroundColor=default;defaultLabelBackgroundColor=page;`)
  - Catatan kaki / legenda 1 baris: **`8.5–9 pt`**
- **Aturan Anti-Potong:** Tidak boleh ada teks lebih kecil dari `8.5 pt` di dalam kanvas sehingga saat diskalakan ke `0.85\textwidth` (`11.9 cm` di Buku PA), ukuran efektif cetak minimal `~7.5–8.5 pt` dan tetap terbaca jelas.

---

## 3. Aturan Dimensi Kanvas & Anti-Melebar (A4 Buku PA vs Progres PA)

### 3.1 Batasan Geometris dari Template LaTeX Aktual
- **Buku PA Final ([`format_buku.tex`](/home/ganen/buku-pa-pens-latex/formats/format_buku.tex)):** Kertas A4 (`21.0 × 29.7 cm`), `inner=4 cm`, `outer=3 cm`, `top=3 cm`, `bottom=3 cm` → **`\textwidth = 14.0 cm`**, tinggi area isi efektif ≈ **`23.7 cm`**.
- **Laporan Progres PA ([`format_progres.tex`](/home/ganen/buku-pa-pens-latex/formats/format_progres.tex)):** Kertas A4, `left=3.0 cm`, `right=2.5 cm`, `top=2.5 cm`, `bottom=2.5 cm` → **`\textwidth = 15.5 cm`**.
- **Aturan Skalabilitas LaTeX:** Seluruh diagram di `bab4.tex` wajib disisipkan dengan **`width=0.85\textwidth`** (sama persis dengan seluruh gambar di [`bab3.tex`](/home/ganen/buku-pa-pens-latex/chapters/bab3.tex)), atau maksimal **`0.92\textwidth`** khusus untuk *sequence diagram* 4–5 *lifeline*.

### 3.2 Batasan Dimensi Kanvas `.drawio` (Ringkas, Tidak Melebar)
1. **Batas Lebar Maksimum Kanvas:** **`740–880 px`** (batas keras tidak boleh melebihi `920 px`).
2. **Batas Tinggi Maksimum Kanvas:** **`360–540 px`** (batas keras tidak boleh melebihi `600 px`).
   - Pada skala `0.85\textwidth` (`11.9 cm`), kanvas `800 × 480 px` tercetak setinggi **`7.1 cm`** — proporsional (~30% tinggi halaman), menyisakan ruang nyaman untuk `\caption{}` dan paragraf penjelasan di halaman yang sama.
3. **Aturan Lipat-Grid Terarah (Mencegah Diagram Memanjang):**
   - Dilarang menyusun > 4 kotak berderet horizontal satu baris.
   - Alur berurutan 5–8 langkah harus memakai pola **2 baris rapat (Z-flow / grid 3×2 atau 4×2 dengan jarak vertikal 50–70 px, tanpa ruang U-turn menganga)** atau **Sequence Diagram vertikal ringkas (4–5 lifeline)**.
   - Margin dalam kanvas (`padding` dari bingkai luar ke node paling tepi): `16–20 px` saja, tidak ada area putih kosong berlebih di tepi.

---

## 4. Aturan Notasi Teknis, Konektor, Kepadatan Isi, & XML `@drawio/mcp`

### 4.1 Pemetaan Jenis Diagram ke Notasi Standar
Setiap diagram wajib memakai notasi resminya (bukan kotak generik):

| Jenis Diagram | Bentuk / Notasi Wajib di `draw.io` | Gaya Konektor Wajib | Diagram Target |
| :--- | :--- | :--- | :--- |
| **Use Case Diagram (UML)** | Aktor `shape=umlActor` di luar kotak sistem; *system boundary* kotak solid; use case berbentuk `ellipse` | Asosiasi: garis lurus `endArrow=none`; Relasi `«include»`/`«extend»`: `dashed=1;endArrow=open;` | `diag_02` |
| **Sequence Diagram (UML)** | `umlLifeline` (atau Mermaid `sequenceDiagram` dikonversi rapi ke shape draw.io) dengan *activation bar* | Pesan sinkron: panah solid `endArrow=block;endFill=1;`; Balasan/asinkron: `dashed=1;endArrow=open;`; Blok `alt`/`opt` | `diag_04`, `diag_05`, `diag_07` |
| **Activity / Decision Flowchart** | Terminator `rounded=1;arcSize=50;`; Proses `rounded=0`; Keputusan `rhombus`; Storage lokal `shape=cylinder3` | `edgeStyle=orthogonalEdgeStyle;rounded=0;endArrow=block;`, label cabang di dekat titik keluar (`Ya` / `Tidak` / `SW=6982`) | `diag_03`, `diag_06` |
| **Arsitektur, Topologi, & Pipeline** | Zona `swimlane` / batas `dashed=1`; Service kotak tajam; DB/Queue/Redis/KMS `shape=cylinder3` atau modul berlabel tipe; Blockchain/Kontrak kotak tebal `strokeWidth=2` | `edgeStyle=orthogonalEdgeStyle;rounded=0;`, bernomor urut bila sekuensial (`1.`, `2.`, ...); `dashed=1` khusus jalur asinkron/audit/fallback | `diag_01`, `diag_09`, `diag_10`, `diag_11`, `diag_12`, `diag_13`, `diag_14` |
| **Aliran Kriptografi & Rumus** | Blok transformasi input → fungsi hash/domain separator → kunci penandatangan → fungsi verifikasi | Panah berarah berlabel operasi/algoritma (`HMAC`, `Keccak256`, `ecrecover`, `RSA/ECDSA`) | `diag_08` |

### 4.2 Aturan Keterhubungan & Kepadatan Teks
1. **Zero Orphan Rule:** Setiap node/komponen di dalam kanvas wajib terhubung minimal oleh satu konektor bermakna (kecuali kotak legenda/bingkai grup yang membungkus node terhubung).
2. **Aturan Kepadatan Teks per Node:**
   - Maksimal **3 baris** di dalam satu kotak:
     - Baris 1 (**Bold `10.5–11 pt`**): Nama komponen/tahap.
     - Baris 2 (`9–9.5 pt`): Protokol / endpoint / fungsi kunci / port (`POST /verify-identity`, `P2P:30301`, `AES-256-GCM`).
     - Baris 3 (opsional, `8.5–9 pt`): Rumus singkat atau catatan status `[Purwarupa L1]`.
   - **Dilarang** menaruh kalimat penjelasan panjang di dalam kotak diagram. Penjelasan naratif dan daftar field panjang ditempatkan di **teks paragraf atau Tabel LaTeX**.
3. **Aturan Label Konektor:**
   - Singkat dan teknis (`1–4` kata atau nama method/protokol): contoh `1. POST /web3/challenge`, `2. eth_sendRawTx`, `WSS :8546`, `APDU IsoDep`, `SW=6982 (PACE)`.
   - Gunakan `labelBackgroundColor=default;defaultLabelBackgroundColor=page;` agar teks label memutus garis dengan bersih.
4. **Konsistensi Semantik Garis + Legenda:**
   - **Garis Solid (`dashed=0`):** Aliran utama / panggilan sinkron / transaksi langsung.
   - **Garis Putus-putus (`dashed=1`):** Jalur asinkron (`RabbitMQ`/Event WS), jalur fallback (`PACE` / `Offline Outbox`), pembacaan audit/read-only, atau alur `[Purwarupa L1]`.
   - Diagram yang memakai lebih dari satu tipe garis wajib menyertakan **1 baris legenda ringkas** di sudut bawah kanvas.

### 4.3 Aturan Teknis XML untuk MCP `@drawio/mcp`
Mengacu langsung pada spesifikasi resmi server `drawio-mcp` (`v1.14.0`):
1. **Tool Utama:** Gunakan `create_drawio_file` untuk menulis file sumber tidak terkompresi (`docs/revisi_pa1_rendra/diagrams_src/drawio/diag_XX_*.drawio`) agar ramah Git diff, dan `open_drawio_xml` (`DRAWIO_BROWSER=off`) untuk menghasilkan tautan `https://app.diagrams.net/...` siap buka/export.
2. **Validitas XML Ketat:**
   - Skeleton: `<mxGraphModel adaptiveColors="auto"><root><mxCell id="0"/><mxCell id="1" parent="0"/>...</root></mxGraphModel>`.
   - **DILARANG** ada komentar XML `<!-- ... -->`.
   - Setiap `<mxCell>` wajib memiliki `id` unik.
   - Wajib `html=1` pada setiap style; ganti baris memakai `&lt;br&gt;` (bukan `\n`); escape `<`, `>`, `&`, `"` di dalam atribut `value`.
   - Setiap `edge="1"` wajib berbentuk non-self-closing dengan anak `<mxGeometry relative="1" as="geometry"/>`.
   - **Aturan Parent Container:** Setiap edge wajib memiliki `parent` berupa ID container terdalam yang memuat **kedua** ujungnya (`source` dan `target`), atau `parent="1"` jika melintasi dua container berbeda.
3. **Engine Routing & Layout:**
   - Untuk diagram arsitektur, topologi, use case, dan penempatan presisi: **posisikan node secara deterministik pada grid** lalu terapkan **`routing: "libavoid"`** agar seluruh konektor orthogonal otomatis mengitari kotak tanpa menembus bentuk apa pun.
   - Untuk flowchart murni yang bercabang kompleks: gunakan **`postLayout: "elk"`** (`direction: "horizontal"` atau `"vertical"`) atau penempatan grid terukur + `routing: "libavoid"`. Jangan pernah menggabungkan `postLayout: "elk"` dan `routing: "libavoid"` dalam satu panggilan.

---

## 5. Aturan Integrasi Rumus Matematis (Nyata Sesuai Kode & Menyambung Bab 2–3)

Bab 2 sudah menetapkan Persamaan `(2.1)`–`(2.4)` (`Hash Chaining`, `Q_A = d_A * G`, komponen `r` dan `s` ECDSA), dan Bab 3 menetapkan Persamaan `(3.1)` (`N = 3F + 1`). Seluruh rumus tambahan di Bab 4 dan di dalam diagram **wajib bersumber dari kode aktual** (nol rumus karangan):

| No | Topik & Sumber Kode Aktual | Bentuk Ringkas di Dalam Diagram (`draw.io` HTML) | Persamaan Resmi di `bab4.tex` (`\begin{equation}`) | Disematkan di Diagram |
| :-: | :--- | :--- | :--- | :---: |
| **4.1** | **Validasi Check Digit MRZ TD3** (`MrzParser` — ICAO Doc 9303 Part 3) | `D = (Σ vᵢ·wᵢ) mod 10, w ∈ {7,3,1}` | `D = \left(\sum_{i=0}^{n-1} v_i \cdot w_i\right) \bmod 10,\quad w_i \in \{7,3,1\}` | `diag_03` |
| **4.2** | **Derivasi Kunci BAC & Generic Mapping PACE** (`BacCrypto`, `PaceCrypto` — ICAO 9303 Part 11) | `K_seed = SHA-1(MRZ)[0..15]`<br>`G̃ = s·G + H` | `K_{\text{seed}} = \mathrm{SHA\text{-}1}(\mathrm{MRZ}_{\text{info}})_{0..15}, \quad \tilde{G} = s \cdot G + H` | `diag_03` |
| **4.3** | **Pseudonimisasi Zero-PII (`userHash`)** (`middleware/src/utils/crypto.js` L11) | `userHash = HMAC-SHA256(K_salt, UUID)` | `\mathrm{UserHash} = \mathrm{HMAC\text{-}SHA256}(K_{\text{salt}},\, \mathrm{trim}(\mathrm{UUID}))` | `diag_01`, `diag_08`, `diag_09` |
| **4.4** | **Digest Dual Signature EIP-712 & `ecrecover`** (`Web3Eip712Signer`, `SignatureValidator.sol`) | `d = Keccak256(0x1901 \|\| D \|\| S)`<br>`ecrecover(d, v, r, s) = Signer` | `d = \mathrm{Keccak256}\!\left(\texttt{0x1901} \parallel \mathrm{DomainSep} \parallel \mathrm{StructHash}\right)` | `diag_04`, `diag_05`, `diag_08`, `diag_09` |
| **4.5** | **Checksum EMVCo QRIS MPM** (`qris_parser.dart` L15–22, §4.6) | `CRC16-CCITT (poly 0x1021, init 0xFFFF)` | `\mathrm{CRC}_{16}(M) = \left(M(x)\cdot x^{16}\right) \bmod \left(x^{16} + x^{12} + x^5 + 1\right)` | `diag_07` |
| **4.6** | **Kuorum Konsensus Besu QBFT 6-Node** (lanjutan langsung Eq. `(3.1)` Bab 3) | `N=6 → F=⌊(N-1)/3⌋=1, Q_min = ⌈(2N+1)/3⌉ = 4/6` | `N = 6 \implies F = \left\lfloor \frac{N-1}{3} \right\rfloor = 1,\quad Q_{\min} = \left\lceil \frac{2N+1}{3} \right\rceil = 4` | `diag_12` |

*(Catatan teknis penulisan di `draw.io`: gunakan tag HTML `<sub>`, `<sup>`, dan simbol Unicode standar `Σ`, `⌊`, `⌋`, `⌈`, `⌉`, `∥`, `∈`, `→` agar tampil tajam di semua viewer `app.diagrams.net` dan VS Code tanpa bergantung pada CDN MathJax.)*

---

## 6. Peta Pembagian Peran Elemen Visual di Buku PA (Anti-Duplikasi)

Agar **Gambar Dokumentasi**, **Diagram**, **Grafik**, **Tabel**, dan **Rumus** di dalam buku saling melengkapi dan tidak tumpang tindih:

| Elemen Buku | Alat Pembuat / Sumber | Tugas Spesifik di Buku | Aturan Batasan |
| :--- | :--- | :--- | :--- |
| **Diagram (14 buah)** | MCP `@drawio/mcp` (`.drawio` → PDF/PNG) | Memodelkan struktur, batas sistem, aktor use case, sequence protokol, alur cabang, dan arsitektur | Gaya monokrom Bab 3, maksimal 6–9 blok/4–5 lifeline, tanpa dump tabel atau angka statistik panjang |
| **Grafik Kuantitatif** | Python `matplotlib` (`300 DPI`) dari data riil `tests/internal/results/` & `test-e2e-brutal-external/results_post_ab/` | Memvisualkan metrik empiris (kurva latensi p50/p95 Web2 vs Web3, throughput `1.000` tx, burst `HTTP 200` vs `429`, pool DB `43/100`, hasil chaos) | Latar putih, grid abu-abu tipis, maks 2–3 tone cetak, label sumbu + satuan + garis batas target, **tidak dibuat di draw.io** |
| **Gambar Dokumentasi** | Tangkapan layar UI nyata (`qrypta_onboarding_1..5`, `qrypscan_explorer_1..6`, foto uji L4 pada PA 2) | Membuktikan implementasi antarmuka aplikasi dan pengujian perangkat fisik | Disusun dalam grid `minipage` seragam dengan garis tepi tipis `0.5 pt` (`\fbox`) |
| **Tabel** | LaTeX `tblr` / `longtblr` ([`formatting.tex`](/home/ganen/buku-pa-pens-latex/config/formatting.tex)) | Memuat kamus library, daftar endpoint/skema DB, matriks 5 signature detail, angka hasil uji, dan *Honest Gaps* | Header `bg=gray!20`, `hlines, vlines`, `rowhead=1` |
| **Rumus** | LaTeX `\begin{equation}` bernomor per bab (`(4.1)`–`(4.6)`) | Menyediakan formalisasi matematis di narasi yang langsung selaras dengan simbol ringkas di diagram | Hanya rumus yang eksis di kode/protokol aktual |

---

## 7. Blueprint Rinci Seluruh 14 Diagram (`diag_01` s.d. `diag_14`)

Penambahan & penyempurnaan dari daftar lama (13 → 14 diagram):
- **`diag_08` diubah** dari "diagram tabel 5 baris" (duplikat `Tabel 4.5`) menjadi **Diagram Aliran Kriptografi & Formulasi Tanda Tangan (*Who Signs What & How*)**.
- **`diag_14` ditambahkan** sebagai **Topologi Pengujian Berlapis (`L0–L4` & Black-Box Cloudflare)** agar Subbab pengujian di Bab 4 memiliki padanan visual langsung terhadap `Gambar 3.6` ([`topologi_pengujian_infrastruktur.png`](/home/ganen/buku-pa-pens-latex/assets/topologi_pengujian_infrastruktur.png)) di Bab 3.

### Kelompok A — Batas Lingkup & Use Case (2 Diagram)

#### 1. `diag_01` — Peta Batas Lingkup Sistem & Titik Serah-Terima
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_01_batas_lingkup.drawio`
- **Penempatan Buku:** Subbab `4.1.1` (`\label{fig:batas_lingkup_sistem}`)
- **Judul Internal Diagram:** `Peta Batas Lingkup Sistem (Qrypta vs ezSign Core vs Besu & QrypScan)`
- **Tipe & Engine:** Architecture Boundary Diagram (gaya Bab 3 [`topologi_arsitektur_sistem.png`](/home/ganen/buku-pa-pens-latex/assets/topologi_arsitektur_sistem.png)) — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `840 × 440 px` (3 kolom zona berimbang; A4 `0.85\textwidth` ≈ `11.9 × 6.2 cm`)
- **Struktur Komponen & Alur:**
  - **Zona 1 (Kiri, batas solid tebal `Lingkup Penulis: Qrypta Android`):**
    - Sub-blok `Identitas Digital [Selesai L0/L1/APK]`: MRZ TD3, NFC ICAO 9303, OpenJPEG + AES-256-GCM, BIP-44, BTID, Consent EIP-712, Outbox.
    - Sub-blok `Pembayaran Klien [Purwarupa L1]` (border `dashed=1`): Parser QRIS Isolate, Cek Merchant, Levy/QRIS via `GoldToken`, `WalletNonceManager`.
  - **Zona 2 (Tengah, batas `dashed=1` `Mitra: ezSign Core`):**
    - `Fastify Gateway v5` (`piiGuard`, Challenge Redis, WS Hub)
    - `RabbitMQ + Redis 7` (`shape=cylinder3`)
    - `TX-Worker (10 Pool) + Vault KMS` (`Guarantor EIP-712`, `GapResolver`)
    - `PostgreSQL ezsign.*` (`shape=cylinder3`)
  - **Zona 3 (Kanan, batas `dashed=1` `Mitra: Besu & QrypScan`):**
    - `Besu 26.8.1 (6-Node QBFT)` (`strokeWidth=2`: `EzSignLoggingProxy`, `GoldToken`)
    - `QrypScan Indexer + TimescaleDB` (`Apollo :4000`, `/audits`, `/monitor`)
  - **Konektor Serah-Terima Eksplisit:**
    - `Qrypta Identitas` → `Fastify`: `1. HTTPS/WSS Cloudflare (0 byte PII/DG2)`
    - `Qrypta Pembayaran` --→ `Besu` (putus-putus): `2. EIP-155 GoldToken.transfer [Purwarupa]`
    - `Fastify` → `RabbitMQ` → `TX-Worker` → `Besu`: `3. Dual EIP-712 + Relayer EIP-155 (Gas=0)`
    - `Besu` → `QrypScan`: `4. WSS Events (:8546)`
- **Rumus Disematkan:** `userHash = HMAC-SHA256(K_salt, UUID)` pada titik `piiGuard`.

#### 2. `diag_02` — Use Case Diagram Fokus Aplikasi Qrypta (UML Asli)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_02_use_case_qrypta.drawio`
- **Penempatan Buku:** Subbab `4.2.1` (`\label{fig:use_case_qrypta}`)
- **Judul Internal Diagram:** `Use Case Diagram Ekosistem Qrypta (Lingkup Penulis)`
- **Tipe & Engine:** **UML Use Case Diagram Standar** (`umlActor` stickman + `ellipse` + boundary sistem) — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `800 × 470 px` (A4 `0.85\textwidth` ≈ `11.9 × 7.0 cm`)
- **Struktur Komponen & Alur:**
  - **Aktor Kiri:** `Wisatawan` (`umlActor`)
  - **Aktor Kanan (3 `umlActor`):** `Merchant`, `Otoritas Imigrasi (e-VOA)`, `Backend ezSign & Besu / QrypScan`
  - **System Boundary (`Aplikasi Qrypta Mobile`):**
    - Sub-grup A (`Identitas Digital — Inti PA 1`):
      - `UC-1: Onboarding Paspor & Terbit BTID` (oval)
      - `UC-2: Berbagi Identitas (Dynamic QR & Consent)` (oval)
      - `UC-3: Revoke Akses & Offline Outbox` (oval)
      - `UC-4: Inspeksi Audit QrypScan` (oval)
      - Oval pendukung internal `«include»`: `Verifikasi NFC ICAO 9303 & Tanda Tangan EIP-712`
    - Sub-grup B (`Pembayaran Klien — [Purwarupa L1, Pending PA2-1]`, border `dashed=1`):
      - `UC-5: Pembayaran Tourist Levy (IDRT)` (oval `dashed=1`)
      - `UC-6: Pembayaran EMVCo QRIS (IDRT)` (oval `dashed=1`)
  - **Konektor:** Asosiasi garis lurus (`endArrow=none`) aktor ↔ oval yang relevan; relasi `«include»` (`dashed=1;endArrow=open`) menuju oval verifikasi kripto/NFC.

---

### Kelompok B — Alur Protokol & Use Case Modular (6 Diagram)

#### 3. `diag_03` — `UC-1A`: Protokol Pembacaan & Validasi e-Paspor (ICAO Doc 9303 — Non-QR)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_03_uc1a_icao9303.drawio`
- **Penempatan Buku:** Subbab `4.3.1` (`\label{fig:protokol_icao9303}`)
- **Judul Internal Diagram:** `UC-1A: Alur Protokol e-Paspor ICAO Doc 9303 (Non-QR)`
- **Tipe & Engine:** **Activity / Decision Flowchart** (2 baris rapat terhubung + percabangan `rhombus`) — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `820 × 450 px`
- **Alur Komponen & Percabangan:**
  - `1. OCR MRZ TD3 (Optik, Non-QR)`: Kamera + ML Kit (2×44 char, konsensus 2 frame)
  - `2. Tap NFC IsoDep`: ISO 14443 / 7816-4 (`SELECT AID A0000002471001`)
  - **Decision `rhombus`:** `BAC Diterima?`
    - Cabang `Ya` → `3A. BAC`: 2-key 3DES-CBC + Retail MAC (`SSC` 8B)
    - Cabang `SW=6982` (`dashed=1`) → `3B. PACE-GM (Fallback)`: ECDH + AES-CMAC RFC 4493 (`SSC` 16B)
  - `4. Baca LDS (DG1, DG2, EF.SOD)`: Cross-check `DG1==MRZ`; decode `DG2` (OpenJPEG) → `Vault AES-256-GCM` (`shape=cylinder3`)
  - `5. Passive Authentication Lokal`: CMS `EF.SOD` → cek hash `DG1/DG2` & rantai `CSCA → DSC` (0 byte dikirim)
  - `6. Liveness Wajah [Simulasi / Demo]` (border `dashed=1`, terminator akhir)
- **Rumus Disematkan:**
  - Pada step `1`: `D = (Σ vᵢ·wᵢ) mod 10, w ∈ {7,3,1}`
  - Pada step `3A/3B`: `K_seed = SHA-1(MRZ)[0..15]`, `G̃ = s·G + H`

#### 4. `diag_04` — `UC-1B`: Penerbitan Wallet Non-Custodial, BTID, & Log Awal (`BTID_ISSUED`)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_04_uc1b_wallet_btid.drawio`
- **Penempatan Buku:** Subbab `4.4.1` (`\label{fig:alur_wallet_btid}`)
- **Judul Internal Diagram:** `UC-1B: Sequence Penerbitan Wallet, BTID, dan Log Awal (BTID_ISSUED)`
- **Tipe & Engine:** **UML Sequence Diagram** (`4 Lifeline`: `Qrypta App`, `Keystore Lokal`, `Middleware ezSign`, `Besu QBFT`) — `open_drawio_xml` (`routing: "libavoid"`)
- **Dimensi Kanvas Target:** `820 × 460 px`
- **Alur Pesan Bernomor:**
  1. `Qrypta → Keystore`: `1. Derivasi BIP-39/BIP-44 (m/44'/60'/0'/0/0)` + simpan `EthPrivateKey`
  2. `Qrypta → Middleware`: `2. GET /immigration/evoa (passportHash Zero-PII)` (balasan `-->>` status e-VOA / `self_declared`)
  3. `Qrypta → Middleware`: `3. POST /credentials/btid (+Idempotency-Key)` (balasan `-->>` `BTID-YYYY-NNNN-NNNN`)
  4. `Qrypta → Middleware`: `4. POST /web3/challenge` (balasan `-->>` `nonce 128-bit & digest`)
  5. `Qrypta ↔ Keystore`: `5. Verifikasi digest lokal == server & sign EIP-712 (clientSignature)`
  6. `Qrypta → Middleware`: `6. POST /verify-identity (BTID_ISSUED + clientSig)` (balasan `-->>` `HTTP 202 QUEUED`)
  7. `Middleware --→ Besu` (asinkron): `7. Relayer TX-Worker + Guarantor → recordVerification()`
- **Rumus Disematkan:** Catatan/kotak rumus pada step 5: `d = Keccak256(0x1901 || DomainSep || StructHash)`.

#### 5. `diag_05` — `UC-2`: Berbagi Identitas Selektif ke Merchant (`Dynamic QR` & `Consent`)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_05_uc2_consent_merchant.drawio`
- **Penempatan Buku:** Subbab `4.4.2` (`\label{fig:alur_consent_merchant}`)
- **Judul Internal Diagram:** `UC-2: Sequence Selective Disclosure Consent ke Merchant`
- **Tipe & Engine:** **UML Sequence Diagram** (`4 Lifeline`: `Qrypta (Wisatawan)`, `Terminal Merchant`, `Middleware + Redis`, `Besu QBFT`)
- **Dimensi Kanvas Target:** `820 × 470 px`
- **Alur Pesan Bernomor:**
  1. `Qrypta (self)`: `1. Generate Dynamic QR 45s (EIP-191 personal_sign)`
  2. `Merchant → Middleware`: `2. Scan QR & POST /verification/requests`
  3. `Middleware (self)`: `3. Cek sig EIP-191 + kunci Redis SET NX (used_nonce)`
  4. `Middleware --→ Qrypta`: `4. Push WS /ws/handshake (consent_request)`
  5. `Qrypta (self)`: `5. Filter defaultPolicy (5 kategori, 0 biometrik) + local_auth`
  6. `Qrypta → Middleware`: `6. Sign EIP-712 (BTID_CONSENT) & POST /approve`
  7. `Middleware --→ Merchant & Besu`: `7. Status APPROVED ke Merchant + antrean log ke Besu`

#### 6. `diag_06` — `UC-3`: Pencabutan Akses (`Revoke`) & Ketahanan Offline (`Outbox EIP-191`)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_06_uc3_revoke_outbox.drawio`
- **Penempatan Buku:** Subbab `4.4.2` (`\label{fig:alur_revoke_outbox}`)
- **Judul Internal Diagram:** `UC-3: Alur Pencabutan Akses (Revoke) dan Ketahanan Offline Outbox`
- **Tipe & Engine:** **Activity / Decision Flowchart** (2 jalur bercabang jelas dengan `rhombus`) — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `820 × 440 px`
- **Alur Komponen & Cabang:**
  - `1. Wisatawan Tekan "Stop Access"` → **Decision `rhombus`**: `Koneksi & Server OK?`
  - **Jalur Atas (Online — Garis Solid):**
    - `2A. Sign EIP-712 (BTID_REVOKE)` → `3A. POST /verify-identity` → **Decision:** `HTTP 202?` (4xx → `ServerRejected`; 202 → `Log On-Chain REVOKED`)
  - **Jalur Bawah (Offline / Error 5xx — Garis Putus-putus `dashed=1`):**
    - `2B. Sign EIP-191 (JSON Kanonikal)` → `3B. Simpan Hive Outbox (pending_sync)` (`shape=cylinder3`)
    - `4B. Sinyal Pulih → OutboxWorker` → `5B. POST /web3/verify-eip191 (+Idempotency-Key)` → `6B. Atestasi EIP191_VERIFIED & onItemSynced()`

#### 7. `diag_07` — `UC-5 & UC-6`: Alur Purwarupa Pembayaran Klien Qrypta (`Levy` & `QRIS IDRT`)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_07_uc5_uc6_pembayaran.drawio`
- **Penempatan Buku:** Subbab `4.4.3` (`\label{fig:alur_pembayaran}`)
- **Judul Internal Diagram:** `UC-5 & UC-6: Sequence Purwarupa Pembayaran Klien (Levy & QRIS IDRT)`
- **Tipe & Engine:** **UML Sequence Diagram** (`4 Lifeline`: `Qrypta UI & Isolate`, `Middleware ezSign`, `Besu RPC (GoldToken)`, `TxRecovery`) — seluruh zona settlement diberi garis batas `dashed=1` `[Purwarupa L1 — Integrasi Final PA2-1]`
- **Dimensi Kanvas Target:** `840 × 480 px`
- **Alur Pesan Bernomor:**
  1. `Qrypta`: `1. Pilih Levy Rp150rb (UC-5) atau Scan QRIS → QrisParser Isolate (UC-6)`
  2. `Qrypta → Middleware`: `2. GET /merchants/resolve?nmid=...` (khusus QRIS)
  3. `Qrypta (self)`: `3. Double-tap guard + local_auth + cek balanceOf & WalletNonceManager`
  4. `Qrypta → Besu`: `4. Sign EIP-155 GoldToken.transfer(to, amount) langsung ke RPC` (`[Purwarupa L1]`)
  5. `TxRecovery ↔ Besu`: `5. Poll receipt 0x1 (TxStateMachine)`
  6. `Qrypta → Middleware`: `6. Kirim log audit EIP-712 (BTID_LEVY / QRIS_PAYMENT)`
- **Rumus Disematkan:** `CRC16-CCITT (poly 0x1021, init 0xFFFF)` pada blok parser QRIS step 1.

#### 8. `diag_08` — Peta Aliran Kriptografi & Otorisasi 5 Titik Tanda Tangan (*Who Signs What*)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_08_peta_signature.drawio`
- **Penempatan Buku:** Subbab `4.3.2` (`\label{fig:peta_tanda_tangan}`)
- **Judul Internal Diagram:** `Peta Aliran Kriptografi dan Verifikasi Lima Titik Tanda Tangan`
- **Tipe & Engine:** **Cryptographic Data-Flow Diagram (5 Jalur Paralel Ringkas: Muatan → Penandatangan & Formula → Verifikator)** — Grid XML + `routing: "libavoid"` *(menggantikan versi lama yang menduplikasi tabel)*
- **Dimensi Kanvas Target:** `840 × 490 px`
- **Struktur 5 Jalur Paralel Terstruktur (Kolom `1. Sumber/Payload` → `2. Signer & Standar/Rumus` → `3. Verifikator`):**
  1. `Chip e-Paspor (DG1, DG2, SOD)` → `Negara (CSCA → DSC): X.509 & CMS RSA/ECDSA` → `Qrypta Lokal (PassiveAuth, 0B ke server)`
  2. `Session QR (45s, nonce, btid)` → `Wisatawan: EIP-191 personal_sign (secp256k1)` → `Merchant & Fastify + Redis SET NX`
  3. `Transfer IDRT (GoldToken)` → `Wisatawan: EIP-155 Raw EVM Tx [Purwarupa]` → `6 Validator Besu QBFT`
  4. `Audit Online (userHash = HMAC(K,UUID))` → `Dual EIP-712 (Wisatawan + Guarantor: Keccak256(0x1901||D||S)) + Relayer EIP-155 (Vault KMS)` → `Fastify + Solidity ecrecover(d,v,r,s)`
  5. `Audit Offline (JSON Kanonikal)` → `Wisatawan: EIP-191 + Hive + Idempotency-Key` → `Fastify (/verify-eip191 → EIP191_VERIFIED)`

---

### Kelompok C — Alur Masuk Blockchain, Arsitektur Subsistem, & Topologi Pengujian (6 Diagram)

#### 9. `diag_09` — Alur Pencatatan Asinkron 7 Tahap dari Gateway `ezSign` hingga `Besu` & `QrypScan`
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_09_pipeline_ke_blockchain.drawio`
- **Penempatan Buku:** Subbab `4.4.4` (`\label{fig:pipeline_blockchain}`)
- **Judul Internal Diagram:** `Alur Pencatatan Asinkron 7 Tahap (ezSign Gateway hingga Besu & QrypScan)`
- **Tipe & Engine:** **Pipeline Architecture Diagram (2 Baris Terpadu gaya Bab 3, tanpa gap kosong)** — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `840 × 440 px`
- **Komponen & Alur Terhubung:**
  - **Zona `Web2 Ingress & Queue` (Baris Atas, Kiri → Kanan):**
    - `1. Fastify Gateway`: `piiGuard`, HMAC `userHash`, cek `clientSig`, `Idempotency-Key`
    - `2. RabbitMQ` (`shape=cylinder3`): `web3_ready_queue (prefetch=1)`, gagal → `ezsign.dlx`
    - `3. TX-Worker & Redis` (`shape=cylinder3`): 10 `WALLET_POOL` round-robin + Redis `HINCRBY`
    - `4. AbiEncoder (Dual EIP-712)`: tambah `guarantorSig`, encode `recordVerification (0x3726ace7)`
  - **Zona `Web3 Signing, Ledger & Indexer` (Baris Bawah, Kanan → Kiri atau Kiri → Kanan terhubung langsung ke Node 4 di atasnya):**
    - `5. HashiCorp Vault KMS`: tanda tangan Raw Tx `EIP-155` (`gasPrice=0, gasLimit=500000`), status `SUBMITTED`
    - `6. Besu QBFT + Proxy EIP-1967` (`strokeWidth=2`): `EzSignLoggingLogicV1` (`ecrecover` dual sig), emit `LogSaved`
    - `7. QrypScan Indexer → TimescaleDB` (`shape=cylinder3`): WS `listener.js` → `CONFIRMED`
  - **Jalur Mitigasi (`dashed=1`):** `GapResolver (cron 60s)` + `Redis HINCRBY -1` terhubung langsung antara `5/6` dan `3`.
  - **Rumus Disematkan:** `userHash = HMAC-SHA256(K_salt, UUID)` pada Step 1 & `ecrecover(d,v,r,s)` pada Step 6.

#### 10. `diag_10` — Arsitektur Internal Empat Lapis Aplikasi `Qrypta` (Lingkup Penulis)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_10_arsitektur_qrypta.drawio`
- **Penempatan Buku:** Subbab `4.2.2` (`\label{fig:arsitektur_qrypta}`)
- **Judul Internal Diagram:** `Arsitektur Internal Empat Lapis Aplikasi Qrypta (Lingkup Penulis)`
- **Tipe & Engine:** **Layered Block Architecture** (`4` lapisan horizontal tersusun vertikal dengan dependensi satu arah atas → bawah) — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `800 × 470 px`
- **Struktur 4 Lapisan:**
  - `Lapis 1 — Presentation (UI)`: `TabHome`, `TabPay`, `TabId`, `TabExplore`, `TabProfile`, `Sync Center`
  - `Lapis 2 — State & Error Handling`: `flutter_riverpod` Providers, `AppFailure` (11 kelas error terstruktur), `PaymentController [Purwarupa L1]` (`dashed=1`)
  - `Lapis 3 — Domain & Protocol Engines`: `ICAO 9303 Engine` (ML Kit OCR, NFC `IsoDep`, BAC/PACE, OpenJPEG), `Web3 Signer` (`EIP-712/191/155`), `QrisParser (Isolate)` (`dashed=1`), `WS Client`
  - `Lapis 4 — Secure Storage & Hardware`: `Android Keystore (FlutterSecureStorage + local_auth)` (`shape=cylinder3`), `Vault AES-256-GCM (DG2)` (`shape=cylinder3`), `Hive CE (Outbox & TxIntent)` (`shape=cylinder3`)
  - **Konektor:** Panah dependensi tegas antar-lapisan + panah keluar menuju `Hardware NFC/Kamera` dan `Cloudflare HTTPS/WSS`.

#### 11. `diag_11` — Arsitektur Internal Backend `ezSign Core` (Isolasi *Zero-Exposure Origin*)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_11_arsitektur_ezsign_core.drawio`
- **Penempatan Buku:** Subbab `4.2.2` (`\label{fig:arsitektur_ezsign}`)
- **Judul Internal Diagram:** `Arsitektur Backend ezSign Core dengan Isolasi Zero-Exposure Origin`
- **Tipe & Engine:** **Network & Security Zone Architecture** (gaya Bab 3 [`arsitektur_jaringan_qbft.png`](/home/ganen/buku-pa-pens-latex/assets/arsitektur_jaringan_qbft.png)) — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `840 × 450 px`
- **Struktur Zona & Alur:**
  - **Luar (`Public Internet`):** `Qrypta & Merchant Clients` → `Cloudflare Edge & Tunnel (*.nenorae.my.id)`
  - **Batas Keamanan (`Firewall UFW + Loopback 127.0.0.1` — `dashed=1`):**
    - `Fastify v5 Gateway (:3000)`: `trustProxy`, rate-limit `429`, `piiGuard`, WS Hub
    - `State & Queue`: `Redis 7 (:6379)` (`shape=cylinder3`), `PostgreSQL ezsign.* (:5432)` (`shape=cylinder3`), `RabbitMQ + DLX (:5672)` (`shape=cylinder3`)
    - `Worker & Security`: `TX-Worker (10 Pool + GapResolver)`, `HashiCorp Vault KMS (:8200)` (`strokeWidth=2`)
  - **Keluaran ke Ledger:** `TX-Worker → Besu Node 5 (127.0.0.1:8545)`

#### 12. `diag_12` — Mekanisme Konsensus `Hyperledger Besu QBFT` 6-Node & `Smart Contract EIP-1967`
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_12_besu_qbft_smart_contract.drawio`
- **Penempatan Buku:** Subbab `4.2.2` (`\label{fig:arsitektur_besu_kontrak}`)
- **Judul Internal Diagram:** `Konsensus Hyperledger Besu QBFT 6-Node dan Smart Contract EIP-1967`
- **Tipe & Engine:** **Dual-Zone Technical Architecture** (mengadopsi langsung gaya [`arsitektur_jaringan_qbft.png`](/home/ganen/buku-pa-pens-latex/assets/arsitektur_jaringan_qbft.png) di Bab 3) — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `840 × 500 px`
- **Struktur Dua Zona Terhubung:**
  - **Zona Atas (`Kluster Hyperledger Besu 26.8.1 — chainId 1337, gasPrice=0, 10s`):**
    - 6 Validator (`node0`–`node4` P2P, `node5` Validator + RPC HTTP `:8545` & WS `:8546`) terhubung dalam topologi konsensus QBFT (`PRE-PREPARE → PREPARE → COMMIT`).
    - Kotak rumus kuorum: `N=6 → F=⌊(N-1)/3⌋=1, Q_min=4/6 (0 fork; ≤3/6 safe halt)`.
  - **Zona Bawah (`EVM Smart Contracts — Solidity 0.8.24`):**
    - `EzSignLoggingProxy (EIP-1967, 0x2E1f...Dd8)` → `delegatecall` → `EzSignLoggingLogicV1` (`CEI + nonReentrant + SignatureValidator`)
    - 3 Modul State terhubung: `AccessControlManager (Timelock 48h)`, `NonceRegistry`, `AuditRecordLedger` (`shape=cylinder3` / storage)
    - Kontrak terpisah: `GoldToken (ERC-20 IDRT, 0x338F...Be5)` (`dashed=1` terkait jalur purwarupa)

#### 13. `diag_13` — Arsitektur Subsistem Pengindeksan & Portal Audit `QrypScan`
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_13_arsitektur_qrypscan.drawio`
- **Penempatan Buku:** Subbab `4.2.2` (`\label{fig:arsitektur_qrypscan}`)
- **Judul Internal Diagram:** `Arsitektur Pengindeksan Event dan Portal Audit QrypScan`
- **Tipe & Engine:** **Data Pipeline Architecture** (mengadopsi pola [`arsitektur_sinkronisasi_offchain.png`](/home/ganen/buku-pa-pens-latex/assets/arsitektur_sinkronisasi_offchain.png) di Bab 3) — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `840 × 410 px`
- **Komponen & Alur:**
  - `Besu Node 5 (:8546 WS)` → `qrypscan/indexer` (`listener.js`, `indexer.js` catch-up, `ezsignEventProcessor`)
  - `TimescaleDB PostgreSQL 16` (`shape=cylinder3`): dua zona skema `public.*` (hypertable 1d / kompresi 7d) + `ezsign.*` (`audit_log_cache → CONFIRMED`)
  - `Apollo Server v4 GraphQL (:4000)` (`auditStats`, `latestAuditEvents`, `systemHealth`)
  - `Next.js 14.2.5 Portal` (`/audits`, `/audit/[id]`, `/audit/user/[userHash]`, `/monitor`)
  - Akses keluar via `Cloudflare Tunnel` (`explorer.nenorae.my.id`, `indexer.nenorae.my.id`) ke `Wisatawan / Merchant / Auditor`.

#### 14. `diag_14` *(Tambahan Baru)* — Topologi Pengujian Berlapis & Verifikasi Publik (`L0–L4` & Black-Box)
- **Berkas Sumber:** `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_14_topologi_pengujian.drawio`
- **Penempatan Buku:** Subbab `4.5.2` (`\label{fig:topologi_pengujian_aktual}`, padanan aktual `Gambar 3.6` di Bab 3)
- **Judul Internal Diagram:** `Topologi Pengujian Berlapis Sistem (Unit, Integrasi, Chaos, dan Black-Box Eksternal)`
- **Tipe & Engine:** **Test Infrastructure Topology** (gaya [`topologi_arsitektur_sistem.png`](/home/ganen/buku-pa-pens-latex/assets/topologi_arsitektur_sistem.png) Bab 3) — Grid XML + `routing: "libavoid"`
- **Dimensi Kanvas Target:** `840 × 430 px`
- **Struktur Komponen & Cakupan Terverifikasi:**
  - **Zona 1 (`Uji Statis & Unit — L0/L1`):** `Flutter Test (309/309)` + `reality_guard (13/13)` + `APK Check (7/7)`, `Node Unit (13/13)`, `Hardhat Contract (107/107)`
  - **Zona 2 (`Uji Integrasi & Chaos Internal`):** `01_web2_upstream (17/17)`, `02_mixed_load (1.000/1.000 tx, 0 drift)`, `03_chaos & 04_recovery (13/13, 20/20)`, `05_db_hardening (6/6)` → menargetkan kluster lokal `127.0.0.1`
  - **Zona 3 (`Uji Black-Box Eksternal & Oracle Live`):** Runner Eksternal → `Cloudflare HTTPS/WSS` → `69/69 cek lulus` + `verify_web3_signature.js (9/9 blok #2294–#2295)`
  - **Zona 4 (`Uji Fisik Perangkat Keras — [Pending PA2-2]`, `dashed=1`):** `>= 2 HP NFC Android` + `>= 2 e-Paspor RI fisik` (`29 Skenario L4` lewat 4G/WiFi publik).

---

## 8. Alur Eksekusi, Proses Export CLI-Only, & Checklist Audit Mutu

### 8.1 Alur Eksekusi via MCP `@drawio/mcp` (Tanpa `draw.io Desktop`)
Karena VM berjalan *headless* (`DISPLAY=unset`, tanpa binary `drawio` Desktop):
1. Setiap diagram dibuat melalui tool MCP `create_drawio_file` ke direktori terstruktur:
   `docs/revisi_pa1_rendra/diagrams_src/drawio/diag_01_*.drawio` s.d. `diag_14_*.drawio`.
2. Untuk setiap file yang selesai dibuat, jalankan `open_drawio_xml` (`DRAWIO_BROWSER=off`) agar memperoleh **URL `https://app.diagrams.net/...`** yang langsung dapat dibuka di browser laptop pengguna (atau dibuka langsung di tab VS Code Remote-SSH lewat ekstensi **Draw.io Integration** `hediet.vscode-drawio`).
3. **Alur Export ke Buku LaTeX:**
   - Dari `app.diagrams.net` atau VS Code *Draw.io Integration*, pengguna melakukan **File → Export as → PDF** (centang *Crop*, *Transparent* opsional, simpan ke `/home/ganen/buku-pa-pens-latex/assets/pa1_modular/diag_XX_*.pdf`) dan/atau **PNG (`300 DPI` / zoom `200%–300%`)** untuk arsip & slide.
   - Setelah seluruh PDF masuk ke `assets/pa1_modular/`, [`bab4.tex`](/home/ganen/buku-pa-pens-latex/chapters/bab4.tex) disesuaikan memakai `width=0.85\textwidth` (dan ditambahkan persamaan bernomor `(4.1)`–`(4.6)` serta rujukan `diag_14`), lalu dikompilasi ulang dengan `make progres`, `make progres-v2`, dan `make buku`, dilanjutkan render halaman `pdftoppm` untuk inspeksi visual akhir.

### 8.2 Checklist Audit Mutu 10-Poin (Wajib Lulus Per Diagram)
Sebelum suatu diagram dinyatakan selesai, periksa kesepuluh poin berikut:
1. [ ] **Monokrom Teknik:** Tidak ada warna pelangi, gradasi, bayangan, atau pill badge; maksimal netral `#FFFFFF`, `#F3F4F6`, `#111827`/`#374151`.
2. [ ] **Judul Internal Ada:** Header judul 1 baris di puncak diagram jelas, ringkas, dan tanpa nomor gambar ganda.
3. [ ] **Dimensi Ringkas:** Kanvas ≤ `920 × 600 px` (target `760–860 × 380–520 px`), tidak melebar kanan-kiri ataupun menjulang atas-bawah.
4. [ ] **Notasi Resmi:** Use Case memakai `umlActor`+`ellipse`, Sequence memakai `umlLifeline`, Flowchart memakai `rhombus`, DB/Antrean memakai `shape=cylinder3`.
5. [ ] **Keterhubungan Penuh:** 0 kotak mengambang (*orphan*), seluruh panah menempel presisi pada `source` dan `target`.
6. [ ] **Bebas Tabrakan:** Tidak ada garis menembus kotak lain atau label menimpa teks/garis (`routing: "libavoid"` / `postLayout: "elk"` + `labelBackgroundColor=default`).
7. [ ] **Teks Padat & Teknis:** Maksimal 3 baris per kotak, tidak ada kalimat naratif panjang di dalam diagram.
8. [ ] **Rumus Akurat:** Setiap persamaan pada diagram (`diag_01`, `03`, `04`, `05`, `07`, `08`, `09`, `12`) sesuai kode sumber aktual.
9. [ ] **Kejujuran Status (*Zero Fake-Pass*):** Pembayaran ditandai `[Purwarupa L1]`, Liveness `[Simulasi]`, uji L4 `[Pending PA2-2]` dengan garis putus-putus.
10. [ ] **Keutuhan Bab 1–3 (`READ-ONLY`):** `sha256sum -c CHECKSUMS_READONLY_BAB1_BAB3.sha256` tetap **`24/24 OK`**.
