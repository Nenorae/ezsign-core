#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SRC_DIR = '/home/ganen/ezsign-core/docs/revisi_pa1_rendra/diagrams_src';
const DRAWIO_DIR = path.join(SRC_DIR, 'drawio');

const DIAGS = [
  { id: 'diag_01', grp: 'A', file: 'diag_01_batas_lingkup.drawio', title: 'Peta Ekosistem Web 2.5 Karya Penulis dan Batas Interaksi Aktor Eksternal' },
  { id: 'diag_02', grp: 'A', file: 'diag_02_use_case_qrypta.drawio', title: 'Use Case Diagram Ekosistem Bali Tourist ID (Fokus Klien Qrypta & Integrasi)' },
  { id: 'diag_03', grp: 'B', file: 'diag_03_uc1a_icao9303.drawio', title: 'UC-1A: Protokol e-Paspor ICAO Doc 9303 (Non-QR) & Jalur Assisted Verification' },
  { id: 'diag_04', grp: 'B', file: 'diag_04_uc1b_wallet_btid.drawio', title: 'UC-1B: Penyimpanan Digital Identity Lokal, Wallet, BTID, & Log BTID_ISSUED' },
  { id: 'diag_05', grp: 'B', file: 'diag_05_uc2_consent_merchant.drawio', title: 'UC-2: Alur Selective Disclosure (Hotel Check-in PMS & Sewa Kendaraan)' },
  { id: 'diag_06', grp: 'B', file: 'diag_06_uc3_revoke_outbox.drawio', title: 'UC-3: Kontrol Privasi, Pencabutan Akses (Revoke), Outbox Offline, & Pelaporan' },
  { id: 'diag_07', grp: 'B', file: 'diag_07_uc5_uc6_pembayaran.drawio', title: 'UC-PAY: Alur Pembayaran QR Klien Qrypta (Levy & QRIS IDRT — Purwarupa L1)' },
  { id: 'diag_08', grp: 'B', file: 'diag_08_peta_signature.drawio', title: 'Peta Aliran Kriptografi dan Verifikasi Lima Titik Tanda Tangan' },
  { id: 'diag_09', grp: 'C', file: 'diag_09_pipeline_ke_blockchain.drawio', title: 'Alur Pencatatan Asinkron ezSign Core (Gateway hingga Besu dan QrypScan)' },
  { id: 'diag_10', grp: 'C', file: 'diag_10_vault_kms_plugin_ethereum.drawio', title: 'Mekanisme Kerja HashiCorp Vault KMS & Plugin vault-ethereum (signMode)' },
  { id: 'diag_11', grp: 'C', file: 'diag_11_arsitektur_qrypta.drawio', title: 'Arsitektur Internal Empat Lapis Aplikasi Qrypta (Identitas & Pembayaran QR)' },
  { id: 'diag_12', grp: 'C', file: 'diag_12_arsitektur_ezsign_core.drawio', title: 'Topologi Jaringan dan Isolasi Keamanan ezSign Core (Zero-Exposure Origin)' },
  { id: 'diag_13', grp: 'C', file: 'diag_13_besu_qbft_smart_contract.drawio', title: 'Konsensus Hyperledger Besu QBFT 6-Node dan Smart Contract EIP-1967' },
  { id: 'diag_14', grp: 'C', file: 'diag_14_arsitektur_qrypscan.drawio', title: 'Arsitektur Pengindeksan Event dan Portal Audit QrypScan' },
  { id: 'diag_15', grp: 'C', file: 'diag_15_topologi_pengujian.drawio', title: 'Topologi Pengujian Berlapis Sistem (Unit, Integrasi, Chaos, & Black-Box)' }
];

function buildDrawioUrl(filePath) {
  const xml = fs.readFileSync(filePath, 'utf8');
  // Preserve exact routed <mxGraphModel> or <mxfile> deterministically
  const inner = xml.match(/<mxGraphModel[\s\S]*<\/mxGraphModel>/);
  const payloadXml = inner ? inner[0] : xml;
  const compressed = zlib.deflateRawSync(Buffer.from(encodeURIComponent(payloadXml), 'utf8')).toString('base64');
  // Round-trip sanity check
  const check = decodeURIComponent(zlib.inflateRawSync(Buffer.from(compressed, 'base64')).toString('utf8'));
  if (!check.includes('</mxGraphModel>')) {
    throw new Error(`Round-trip deflate check failed for ${filePath}`);
  }
  return `https://app.diagrams.net/?grid=0&pv=0&border=10&edit=_blank#R${encodeURIComponent(compressed)}`;
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const rows = DIAGS.map((d, idx) => ({
  no: idx + 1,
  ...d,
  url: buildDrawioUrl(path.join(DRAWIO_DIR, d.file))
}));

// 1. Markdown
const mdLines = [
  '# Daftar Tautan 15 Diagram Teknis Draw.io (Siap Klik)',
  '',
  'Buka berkas ini di **Antigravity IDE / VS Code** lalu tekan **`Ctrl+Shift+V` (Open Preview)** untuk mengklik setiap diagram tanpa perlu menyalin URL panjang.  ',
  'Alternatif lain: buka [DRAWIO_BUKA_SEMUA_15_DIAGRAM.html](./DRAWIO_BUKA_SEMUA_15_DIAGRAM.html) di browser desktop, atau pakai [DRAWIO_LINKS_15_DIAGRAM.txt](./DRAWIO_LINKS_15_DIAGRAM.txt).',
  '',
  '| No | ID | Judul Diagram | Berkas Sumber | Tautan Draw.io Web |',
  '| :-: | :--- | :--- | :--- | :--- |'
];
for (const r of rows) {
  mdLines.push(`| ${r.no} | \`${r.id}\` | ${r.title} | [${r.file}](./drawio/${r.file}) | [Buka ${r.id} di app.diagrams.net](${r.url}) |`);
}
fs.writeFileSync(path.join(SRC_DIR, 'DRAWIO_LINKS_15_DIAGRAM.md'), mdLines.join('\n') + '\n');

// 2. TXT
const txtLines = [
  'DAFTAR TAUTAN 15 DIAGRAM TEKNIS PA 1 (DRAW.IO WEB)',
  '==================================================',
  ''
];
for (const r of rows) {
  txtLines.push(`${String(r.no).padStart(2, '0')}. [${r.id}] ${r.title}`);
  txtLines.push(`    Source: drawio/${r.file}`);
  txtLines.push(`    URL   : ${r.url}`);
  txtLines.push('');
}
fs.writeFileSync(path.join(SRC_DIR, 'DRAWIO_LINKS_15_DIAGRAM.txt'), txtLines.join('\n'));

// 3. HTML Launcher
const trHtml = rows.map(r => `  <tr>
    <td class="num">${r.no}</td>
    <td><span class="badge">${r.grp}</span> <code>${r.id}</code></td>
    <td><strong>${escapeHtml(r.title)}</strong><div class="sub"><code>drawio/${escapeHtml(r.file)}</code></div></td>
    <td class="actions">
      <a class="btn" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">Buka di Draw.io</a>
      <button class="btn-sec" type="button" data-url="${escapeHtml(r.url)}" onclick="copyUrl(this)">Salin URL</button>
    </td>
  </tr>`).join('\n');

const htmlOut = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>15 Diagram Teknis PA 1 — Peluncur Draw.io Web</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; max-width: 1040px; margin: 28px auto; padding: 0 16px; color: #111827; background: #F9FAFB; }
  h1 { font-size: 20px; margin-bottom: 6px; }
  p.note { font-size: 13px; color: #374151; margin-top: 0; }
  table { width: 100%; border-collapse: collapse; background: #FFF; border: 1px solid #D1D5DB; font-size: 13px; }
  th, td { padding: 10px 12px; border-bottom: 1px solid #E5E7EB; text-align: left; vertical-align: middle; }
  th { background: #F3F4F6; font-weight: 600; }
  td.num { width: 32px; text-align: center; color: #4B5563; }
  .sub { margin-top: 3px; font-size: 11.5px; color: #4B5563; }
  .badge { display: inline-block; padding: 1px 6px; border: 1px solid #111827; font-size: 11px; font-weight: 600; margin-right: 4px; background: #F3F4F6; }
  td.actions { white-space: nowrap; width: 215px; }
  .btn { display: inline-block; background: #111827; color: #FFF; text-decoration: none; padding: 6px 11px; border-radius: 3px; font-size: 12px; font-weight: 600; margin-right: 6px; }
  .btn:hover { background: #374151; }
  .btn-sec { background: #FFF; color: #111827; border: 1px solid #9CA3AF; padding: 5px 10px; border-radius: 3px; font-size: 12px; cursor: pointer; }
  .btn-sec:hover { background: #F3F4F6; }
</style>
</head>
<body>
  <h1>Peluncur 15 Diagram Teknis PA 1 (Qrypta &times; ezSign Core &times; Vault KMS &times; Besu &times; QrypScan)</h1>
  <p class="note">Klik <strong>Buka di Draw.io</strong> untuk membuka diagram langsung di <code>app.diagrams.net</code>. Varian ekspor resmi tersedia di <code>diagrams_a4/</code>, <code>diagrams_16x9/</code>, dan <code>assets/pa1_modular/</code>.</p>
  <table>
    <thead>
      <tr><th>#</th><th>ID</th><th>Judul &amp; Sumber .drawio</th><th>Aksi</th></tr>
    </thead>
    <tbody>
${trHtml}
    </tbody>
  </table>
  <script>
    function copyUrl(btn) {
      navigator.clipboard.writeText(btn.getAttribute('data-url')).then(() => {
        const prev = btn.textContent;
        btn.textContent = 'Tersalin!';
        setTimeout(() => { btn.textContent = prev; }, 1200);
      });
    }
  </script>
</body>
</html>
`;

fs.writeFileSync(path.join(SRC_DIR, 'DRAWIO_BUKA_SEMUA_15_DIAGRAM.html'), htmlOut);
console.log(`Generated DRAWIO_LINKS_15_DIAGRAM.{md,txt} & HTML launcher (${rows.length} entries, all round-trip verified).`);
