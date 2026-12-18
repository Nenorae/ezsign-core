#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SRC_HTML_DIR = path.join(__dirname, 'html');
const OUT_A4 = path.join(ROOT, 'diagrams_a4');
const OUT_SLIDE = path.join(ROOT, 'diagrams_16x9');

fs.mkdirSync(SRC_HTML_DIR, { recursive: true });
fs.mkdirSync(OUT_A4, { recursive: true });
fs.mkdirSync(OUT_SLIDE, { recursive: true });

const CSS_CORE = `
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: 'Liberation Sans', 'DejaVu Sans', 'Noto Sans', Arial, sans-serif;
  color: #0F172A;
  background: #FFFFFF;
  -webkit-font-smoothing: antialiased;
}
.mono { font-family: 'Liberation Mono', 'DejaVu Sans Mono', monospace; }
.bold { font-weight: 700; }
.muted { color: #475569; }

/* Semantic Zone Colors */
.t-teal   { border: 1.5px solid #0D9488; background: #F0FDFA; }
.t-teal-h { background: #0D9488; color: #FFFFFF; }
.t-blue   { border: 1.5px solid #2563EB; background: #EFF6FF; }
.t-blue-h { background: #2563EB; color: #FFFFFF; }
.t-purp   { border: 1.5px solid #6D28D9; background: #F5F3FF; }
.t-purp-h { background: #6D28D9; color: #FFFFFF; }
.t-amb    { border: 1.5px solid #D97706; background: #FFFBEB; }
.t-amb-h  { background: #D97706; color: #FFFFFF; }
.t-em     { border: 1.5px solid #059669; background: #ECFDF5; }
.t-em-h   { background: #059669; color: #FFFFFF; }
.t-rose   { border: 1.5px solid #E11D48; background: #FFF1F2; }
.t-rose-h { background: #E11D48; color: #FFFFFF; }
.t-slate  { border: 1.5px solid #475569; background: #F8FAFC; }
.t-slate-h{ background: #334155; color: #FFFFFF; }

.card, .zone, .step-card {
  min-width: 0;
  overflow-wrap: break-word;
}
.card {
  border-radius: 7px;
  padding: 5.5px 7.5px;
  background: #FFFFFF;
  position: relative;
}
.zone {
  border-radius: 9px;
  padding: 7px 8.5px;
  position: relative;
}
.zone-hdr {
  display: inline-block;
  font-size: 8.2px;
  font-weight: 700;
  letter-spacing: 0.25px;
  text-transform: uppercase;
  padding: 2px 7px;
  border-radius: 4px;
  margin-bottom: 5px;
}
.badge {
  display: inline-block;
  font-size: 7.4px;
  font-weight: 700;
  padding: 1.5px 5px;
  border-radius: 4px;
  line-height: 1.25;
  white-space: nowrap;
}
.b-ok   { background: #D1FAE5; color: #065F46; border: 1px solid #6EE7B7; }
.b-warn { background: #FEF3C7; color: #92400E; border: 1px solid #FCD34D; }
.b-info { background: #DBEAFE; color: #1E40AF; border: 1px solid #93C5FD; }
.b-teal { background: #CCFBF1; color: #115E59; border: 1px solid #5EEAD4; }
.b-purp { background: #EDE9FE; color: #5B21B6; border: 1px solid #C4B5FD; }
.b-rose { background: #FFE4E6; color: #9F1239; border: 1px solid #FDA4AF; }

.step-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  font-size: 8.8px;
  font-weight: 700;
  color: #FFFFFF;
  flex-shrink: 0;
}
.step-card {
  border-radius: 7px;
  padding: 6px 7.5px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.step-top {
  display: flex;
  align-items: center;
  gap: 5px;
}
.step-title {
  font-size: 9px;
  font-weight: 700;
  line-height: 1.2;
}
.step-body {
  font-size: 8px;
  line-height: 1.32;
  color: #1E293B;
}
.arrow-r {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #334155;
  font-weight: 700;
  font-size: 13px;
}
.arrow-d {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #334155;
  font-weight: 700;
  font-size: 13px;
  line-height: 1;
}
.legend-bar {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  font-size: 7.7px;
  color: #334155;
  padding: 3.5px 7px;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 5px;
}
.leg-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  margin-right: 3px;
  vertical-align: middle;
}
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 7px; }
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.col { display: flex; flex-direction: column; gap: 6px; }
.row { display: flex; flex-direction: row; gap: 6px; align-items: stretch; }
.note-box {
  border-radius: 6px;
  padding: 4.5px 7.5px;
  font-size: 7.8px;
  line-height: 1.3;
  gap: 12px;
}
.s-connector {
  width: 100%;
  height: 20px;
  display: block;
}
`;

// Crisp SVG S-bend arrow connecting end of Row 1 (right card) to start of Row 2 (left card)
const ROW_CONNECTOR_3COL = `
<svg class="s-connector" viewBox="0 0 510 20" preserveAspectRatio="none">
  <defs>
    <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
    </marker>
  </defs>
  <path d="M 425 1 L 425 10 L 85 10 L 85 18" fill="none" stroke="#475569" stroke-width="1.6" marker-end="url(#arr)"/>
</svg>`;

const ROW_CONNECTOR_4TO3 = `
<svg class="s-connector" viewBox="0 0 510 20" preserveAspectRatio="none">
  <defs>
    <marker id="arr43" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
    </marker>
  </defs>
  <path d="M 446 1 L 446 10 L 82 10 L 82 18" fill="none" stroke="#475569" stroke-width="1.6" marker-end="url(#arr43)"/>
</svg>`;

// Crisp inline SVG icons (no missing system emoji fonts)
const ICON_USER = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0D9488" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg>`;
const ICON_STORE = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1-5h16l1 5"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/></svg>`;
const ICON_GEAR = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
const ICON_SHIELD = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#6D28D9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l8 4v6c0 5-3.4 9-8 10-4.6-1-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/></svg>`;

const DIAGRAMS = [
  {
    id: 'diag_01_batas_lingkup',
    code: 'Diagram 1',
    title: 'Peta Batas Lingkup Sistem (Qrypta vs ezSign Core vs Besu & QrypScan)',
    subtitle: 'Pemisahan kepemilikan fitur klien (Lingkup Rendra) dengan infrastruktur backend, konsensus, dan explorer partner',
    scopeBadge: 'Gambaran Umum & Batas Lingkup',
    scopeClass: 'b-teal',
    a4HeightMm: 103,
    bodyHtml: `
      <div class="col" style="gap:5px; height:100%;">
        <div style="display:grid; grid-template-columns: 1.25fr 24px 1.05fr 24px 0.95fr; gap:3px; align-items:stretch; flex:1;">
          <!-- Zona 1: Lingkup Rendra -->
          <div class="zone t-teal col" style="gap:4.5px; justify-content:space-between;">
            <div>
              <span class="zone-hdr t-teal-h">1. LINGKUP RENDRA (QRYPTA APP)</span>
              <div class="card t-em col" style="gap:2.5px; margin-bottom:4.5px; padding:5px 6.5px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                  <span class="bold" style="font-size:8.5px;">A. Identitas Digital</span>
                  <span class="badge b-ok">Selesai L0/L1/APK</span>
                </div>
                <div class="step-body" style="font-size:7.6px;">
                  • OCR MRZ TD3 (ML Kit, non-QR)<br>
                  • NFC ICAO 9303 (BAC / PACE-GM)<br>
                  • DG1, DG2 OpenJPEG &rarr; AES-256-GCM<br>
                  • Passive Auth (EF.SOD) + Wallet BIP-44<br>
                  • BTID, DynQR 45s, Consent EIP-712, Outbox
                </div>
              </div>
              <div class="card t-amb col" style="gap:2.5px; padding:5px 6.5px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                  <span class="bold" style="font-size:8.5px;">B. Pembayaran Klien</span>
                  <span class="badge b-warn">Purwarupa L1</span>
                </div>
                <div class="step-body" style="font-size:7.6px;">
                  • Parser EMVCo QRIS (<span class="mono">Isolate</span> + CRC16)<br>
                  • Cek Merchant (<span class="mono">/merchants/resolve</span>)<br>
                  • Levy Rp 150rb &amp; QRIS via <span class="mono">GoldToken</span><br>
                  • <span class="mono">WalletNonceManager</span> &amp; <span class="mono">TxStateMachine</span>
                </div>
              </div>
            </div>
            <div class="note-box t-amb" style="font-size:7.2px; color:#92400E;">
              <b>Status Jujur:</b> Pembayaran masih purwarupa klien; skema settlement final belum difinalisasi dengan tim ezSign &rarr; <b>Agenda PA 2</b>.
            </div>
          </div>

          <!-- Arrow 1 -->
          <div class="col" style="justify-content:center; align-items:center; gap:4px;">
            <div class="arrow-r" style="font-size:14px; color:#0D9488;">&#8594;</div>
            <div style="font-size:6.8px; text-align:center; font-weight:700; color:#334155; writing-mode:vertical-rl; transform:rotate(180deg); letter-spacing:0.2px;">
              HTTPS / WSS Cloudflare (Zero-PII)
            </div>
            <div class="arrow-r" style="font-size:14px; color:#2563EB;">&#8594;</div>
          </div>

          <!-- Zona 2: Partner ezSign Core -->
          <div class="zone t-blue col" style="gap:4.5px; justify-content:space-between;">
            <div>
              <span class="zone-hdr t-blue-h">2. PARTNER: EZSIGN CORE</span>
              <div class="card t-slate col" style="gap:3px; padding:5px 6.5px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                  <span class="bold" style="font-size:8.4px;">API &amp; Relayer</span>
                  <span class="badge b-info">Operasional</span>
                </div>
                <div class="step-body" style="font-size:7.5px;">
                  • <b>Fastify v5:</b> <span class="mono">piiGuard</span> (0 PII), Challenge Redis, Limit <span class="mono">429</span>, WS Hub<br>
                  • <b>RabbitMQ:</b> <span class="mono">web2</span> / <span class="mono">web3</span> queue + <span class="mono">ezsign.dlx</span><br>
                  • <b>TX-Worker (10 Pool):</b> Nonce <span class="mono">HINCRBY</span>, Guarantor EIP-712, Vault KMS, <span class="mono">GapResolver</span><br>
                  • <b>PostgreSQL <span class="mono">ezsign.*</span>:</b> 7 tabel aktif
                </div>
              </div>
            </div>
            <div class="note-box t-blue" style="font-size:7.2px; color:#1E40AF;">
              <b>Serah-Terima:</b> Menerima <span class="mono">userHash</span>, <span class="mono">dataHash</span> &amp; <span class="mono">clientSignature</span> (<b>0 byte foto DG2/MRZ</b>). Wisatawan bebas gas audit.
            </div>
          </div>

          <!-- Arrow 2 -->
          <div class="col" style="justify-content:center; align-items:center; gap:4px;">
            <div class="arrow-r" style="font-size:14px; color:#6D28D9;">&#8594;</div>
            <div style="font-size:6.8px; text-align:center; font-weight:700; color:#334155; writing-mode:vertical-rl; transform:rotate(180deg); letter-spacing:0.2px;">
              EIP-155 Raw Tx &amp; WS Events
            </div>
          </div>

          <!-- Zona 3: Besu & QrypScan -->
          <div class="zone t-purp col" style="gap:4.5px; justify-content:space-between;">
            <div>
              <span class="zone-hdr t-purp-h">3. BESU &amp; QRYPSCAN</span>
              <div class="card t-slate col" style="gap:2.5px; padding:5px 6.5px; margin-bottom:4.5px;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span class="bold" style="font-size:8.2px;">Besu 26.8.1</span>
                  <span class="badge b-purp">6 Node</span>
                </div>
                <div class="step-body" style="font-size:7.4px;">
                  • <span class="mono">EzSignLoggingProxy</span><br>
                  • <span class="mono">GoldToken</span> (<span class="mono">0x338F...</span>)<br>
                  • <span class="mono">chainId 1337</span>, Gas=0, 10s
                </div>
              </div>
              <div class="card t-slate col" style="gap:2.5px; padding:5px 6.5px;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span class="bold" style="font-size:8.2px;">QrypScan UI</span>
                  <span class="badge b-ok">Live</span>
                </div>
                <div class="step-body" style="font-size:7.4px;">
                  • Indexer + TimescaleDB<br>
                  • Apollo GraphQL (<span class="mono">:4000</span>)<br>
                  • <span class="mono">/audits</span> &amp; <span class="mono">/monitor</span>
                </div>
              </div>
            </div>
            <div class="note-box t-purp" style="font-size:7.2px; color:#5B21B6;">
              <b>PA 2:</b> Prometheus &amp; Grafana (M5) + Uji Fisik L4.
            </div>
          </div>
        </div>

        <div class="legend-bar">
          <span><span class="leg-dot" style="background:#0D9488;"></span>Lingkup Inti Rendra (Qrypta)</span>
          <span><span class="leg-dot" style="background:#D97706;"></span>Purwarupa / Pending PA 2</span>
          <span><span class="leg-dot" style="background:#2563EB;"></span>Backend Partner (ezSign Core)</span>
          <span><span class="leg-dot" style="background:#6D28D9;"></span>Ledger Besu &amp; QrypScan</span>
        </div>
      </div>
    `
  },

  {
    id: 'diag_02_use_case_qrypta',
    code: 'Diagram 2',
    title: 'Use Case Diagram Fokus Aplikasi Qrypta (Lingkup Rendra)',
    subtitle: 'Pemetaan 4 aktor dan 6 skenario utama antara modul Verifikasi Identitas Digital dan Purwarupa Pembayaran',
    scopeBadge: 'Use Case Lingkup Rendra',
    scopeClass: 'b-teal',
    a4HeightMm: 86,
    bodyHtml: `
      <div class="col" style="gap:5px; height:100%;">
        <div style="display:grid; grid-template-columns: 80px 14px 1fr 14px 92px; gap:3px; align-items:center; flex:1;">
          <!-- Aktor Kiri -->
          <div class="col" style="gap:8px; align-items:center;">
            <div class="card t-teal" style="width:100%; text-align:center; padding:7px 5px;">
              <div style="display:flex; justify-content:center; margin-bottom:2px;">${ICON_USER}</div>
              <div class="bold" style="font-size:8.4px;">Wisatawan</div>
              <div class="muted" style="font-size:7px;">Pemegang Paspor &amp; Dompet HP</div>
            </div>
            <div class="note-box t-slate" style="font-size:7px; text-align:center; padding:4px;">
              Pegang kunci <span class="mono">BIP-44</span> &amp; otorisasi Biometrik
            </div>
          </div>

          <!-- Arrow Left -> System -->
          <div class="col" style="justify-content:space-around; height:70%; align-items:center;">
            <div class="arrow-r" style="color:#0D9488;">&#8594;</div>
            <div class="arrow-r" style="color:#D97706;">&#8594;</div>
          </div>

          <!-- Batas Sistem Qrypta -->
          <div class="zone t-teal col" style="gap:5.5px; height:100%; justify-content:space-between;">
            <span class="zone-hdr t-teal-h">BATAS SISTEM APLIKASI QRYPTA (FLUTTER ANDROID)</span>

            <div class="card t-em col" style="gap:4px; padding:5.5px 7.5px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span class="bold" style="font-size:8.2px; color:#065F46;">KELOMPOK A — VERIFIKASI IDENTITAS DIGITAL</span>
                <span class="badge b-ok">Inti PA 1</span>
              </div>
              <div class="grid-2" style="gap:4.5px;">
                <div class="card t-teal" style="padding:4px 6px;">
                  <div class="bold" style="font-size:8px;">UC-1: Onboarding &amp; BTID</div>
                  <div style="font-size:7.1px; color:#334155;">Scan MRZ + NFC ICAO 9303 + Wallet + Terbit BTID</div>
                </div>
                <div class="card t-teal" style="padding:4px 6px;">
                  <div class="bold" style="font-size:8px;">UC-2: Selective Consent</div>
                  <div style="font-size:7.1px; color:#334155;">Dynamic QR 45s + Policy 5 Kategori + EIP-712</div>
                </div>
                <div class="card t-teal" style="padding:4px 6px;">
                  <div class="bold" style="font-size:8px;">UC-3: Revoke &amp; Outbox</div>
                  <div style="font-size:7.1px; color:#334155;">Cabut Akses + Antrean Offline EIP-191</div>
                </div>
                <div class="card t-teal" style="padding:4px 6px;">
                  <div class="bold" style="font-size:8px;">UC-4: Cek Audit QrypScan</div>
                  <div style="font-size:7.1px; color:#334155;">Verifikasi Hash &amp; Sertifikat On-Chain</div>
                </div>
              </div>
            </div>

            <div class="card t-amb col" style="gap:4px; padding:5.5px 7.5px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span class="bold" style="font-size:8.2px; color:#92400E;">KELOMPOK B — PEMBAYARAN KLIEN (PURWARUPA)</span>
                <span class="badge b-warn">Pending PA 2</span>
              </div>
              <div class="grid-2" style="gap:4.5px;">
                <div class="card t-amb" style="padding:4px 6px;">
                  <div class="bold" style="font-size:8px;">UC-5: Tourist Levy Rp 150rb</div>
                  <div style="font-size:7.1px; color:#334155;">Transfer IDRT ke Bapenda + Audit EIP-712</div>
                </div>
                <div class="card t-amb" style="padding:4px 6px;">
                  <div class="bold" style="font-size:8px;">UC-6: EMVCo QRIS IDRT</div>
                  <div style="font-size:7.1px; color:#334155;">Parser TLV Isolate + Resolve Merchant + TX</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Arrow System -> Right Actors -->
          <div class="col" style="justify-content:space-around; height:80%; align-items:center;">
            <div class="arrow-r" style="color:#475569;">&#8596;</div>
            <div class="arrow-r" style="color:#2563EB;">&#8596;</div>
            <div class="arrow-r" style="color:#6D28D9;">&#8596;</div>
          </div>

          <!-- Aktor Kanan -->
          <div class="col" style="gap:5.5px;">
            <div class="card t-slate" style="text-align:center; padding:5.5px 5px;">
              <div style="display:flex; justify-content:center; margin-bottom:2px;">${ICON_STORE}</div>
              <div class="bold" style="font-size:8px;">Merchant</div>
              <div style="font-size:6.9px; color:#475569;">Hotel / Rental / Kafe / eSIM / Tur (UC-2, UC-6)</div>
            </div>
            <div class="card t-blue" style="text-align:center; padding:5.5px 5px;">
              <div style="display:flex; justify-content:center; margin-bottom:2px;">${ICON_GEAR}</div>
              <div class="bold" style="font-size:8px;">Backend ezSign &amp; Besu</div>
              <div style="font-size:6.9px; color:#475569;">BTID, Challenge, Relayer, Smart Contract</div>
            </div>
            <div class="card t-purp" style="text-align:center; padding:5.5px 5px;">
              <div style="display:flex; justify-content:center; margin-bottom:2px;">${ICON_SHIELD}</div>
              <div class="bold" style="font-size:8px;">Imigrasi &amp; QrypScan</div>
              <div style="font-size:6.9px; color:#475569;">Lookup e-VOA, CSCA, &amp; Explorer Audit</div>
            </div>
          </div>
        </div>
      </div>
    `
  },

  {
    id: 'diag_03_uc1a_icao9303',
    code: 'Diagram 3',
    title: 'UC-1A: Protokol Pembacaan & Validasi e-Paspor (ICAO Doc 9303 — Non-QR)',
    subtitle: 'Alur pembacaan optik MRZ TD3, komunikasi NFC ISO 14443/7816-4, BAC/PACE-GM, dekode foto DG2, dan Passive Auth lokal',
    scopeBadge: 'Lingkup Rendra: Identitas (Lokal HP)',
    scopeClass: 'b-teal',
    a4HeightMm: 79,
    bodyHtml: `
      <div class="col" style="gap:4px; height:100%; justify-content:space-between;">
        <div style="display:grid; grid-template-columns: 1fr 14px 1fr 14px 1fr; gap:3px; align-items:center;">
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">1</span>
              <span class="step-title">OCR MRZ TD3 (Bukan QR!)</span>
            </div>
            <div class="step-body">
              Kamera + <b>ML Kit</b> baca 2&times;44 char. Cek digit <b>mod-10 (7-3-1)</b> &amp; konsensus 2 frame &rarr; ekstrak <span class="mono">No, DOB, Expiry</span> (24 char).
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">2</span>
              <span class="step-title">Tap NFC IsoDep</span>
            </div>
            <div class="step-body">
              RF <b>ISO/IEC 14443</b> (13,56 MHz) &amp; APDU <b>ISO 7816-4</b>: <span class="mono">SELECT AID A0000002471001</span> + cek profil <span class="mono">EF.CardAccess</span>.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">3</span>
              <span class="step-title">BAC / Fallback PACE-GM</span>
            </div>
            <div class="step-body">
              <b>BAC:</b> 3DES-CBC + Retail MAC (<span class="mono">SSC 8B</span>). Jika chip tolak (<span class="mono">6982</span>) &rarr; <b>PACE-ECDH-GM</b> (AES-CMAC RFC 4493, <span class="mono">SSC 16B</span>).
            </div>
          </div>
        </div>

        ${ROW_CONNECTOR_3COL}

        <div style="display:grid; grid-template-columns: 1fr 14px 1fr 14px 1fr; gap:3px; align-items:center;">
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">4</span>
              <span class="step-title">Baca DG1, DG2, &amp; EF.SOD</span>
            </div>
            <div class="step-body">
              Cek silang <b>DG1</b> vs MRZ kamera (<span class="mono">NfcDataMismatch</span> jika beda). Dekode foto <b>DG2</b> (<span class="mono">OpenJPEG</span>) &rarr; Vault <b>AES-256-GCM</b>.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-em">
            <div class="step-top">
              <span class="step-num t-em-h">5</span>
              <span class="step-title">Passive Auth (PA) Lokal</span>
            </div>
            <div class="step-body">
              Parse CMS <span class="mono">EF.SOD</span>, cek hash <b>DG1/DG2</b>, validasi sig <b>DSC</b> (RSA/ECDSA) &amp; rantai <b>CSCA</b> (<span class="mono">UNVERIFIED</span> jika CSCA RI belum ada).
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-amb">
            <div class="step-top">
              <span class="step-num t-amb-h">6</span>
              <span class="step-title">Liveness [SIMULASI]</span>
            </div>
            <div class="step-body">
              Menampilkan badge permanen <b>SIMULASI / DEMO</b> (<span class="mono">verified: false</span>). <b>0 byte foto/MRZ</b> dikirim keluar ponsel.
            </div>
          </div>
        </div>

        <div class="note-box t-teal" style="display:flex; justify-content:space-between; font-size:7.5px;">
          <span><b>Zero-PII Rule R9:</b> Langkah 1&ndash;6 berjalan 100% lokal di HP Android.</span>
          <span><b>Posisi QR:</b> QR tidak pernah dipakai membaca paspor (khusus Dynamic QR &amp; QRIS).</span>
        </div>
      </div>
    `
  },

  {
    id: 'diag_04_uc1b_wallet_btid',
    code: 'Diagram 4',
    title: 'UC-1B: Penerbitan Wallet Non-Custodial, BTID, & Log Awal (BTID_ISSUED)',
    subtitle: 'Alur pembuatan kunci privat BIP-39/BIP-44 di Android Keystore hingga pencatatan audit awal EIP-712 ke ezSign Core',
    scopeBadge: 'Integrasi Qrypta → ezSign',
    scopeClass: 'b-teal',
    a4HeightMm: 79,
    bodyHtml: `
      <div class="col" style="gap:4px; height:100%; justify-content:space-between;">
        <div style="display:grid; grid-template-columns: 1fr 14px 1fr 14px 1fr; gap:3px; align-items:center;">
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">1</span>
              <span class="step-title">Derivasi Wallet BIP-44</span>
            </div>
            <div class="step-body">
              Bangkitkan mnemonic <b>BIP-39</b> (12 kata) &rarr; turunkan kunci EVM <span class="mono">m/44'/60'/0'/0/0</span> &rarr; simpan di <b>Android Keystore</b>.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-blue">
            <div class="step-top">
              <span class="step-num t-blue-h">2</span>
              <span class="step-title">Lookup Status e-VOA</span>
            </div>
            <div class="step-body">
              <span class="mono">GET /immigration/evoa</span> kirim <span class="mono">passportHash</span> (HMAC Zero-PII). Fallback jujur <span class="mono">self_declared</span> bila belum tersedia.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-blue">
            <div class="step-top">
              <span class="step-num t-blue-h">3</span>
              <span class="step-title">Penerbitan BTID Resmi</span>
            </div>
            <div class="step-body">
              <span class="mono">POST /credentials/btid</span> + <span class="mono">Idempotency-Key</span> &rarr; server terbitkan <span class="mono">BTID-YYYY-NNNN-NNNN</span>.
            </div>
          </div>
        </div>

        ${ROW_CONNECTOR_3COL}

        <div style="display:grid; grid-template-columns: 1fr 14px 1fr 14px 1fr; gap:3px; align-items:center;">
          <div class="step-card t-blue">
            <div class="step-top">
              <span class="step-num t-blue-h">4</span>
              <span class="step-title">Minta Challenge EIP-712</span>
            </div>
            <div class="step-body">
              <span class="mono">POST /web3/challenge</span> &rarr; Redis hasilkan <span class="mono">challengeId</span>, <span class="mono">nonce</span> uint128, <span class="mono">userHash</span>, <span class="mono">dataHash</span>, &amp; <span class="mono">digest</span>.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">5</span>
              <span class="step-title">Cek Digest &amp; Sign Lokal</span>
            </div>
            <div class="step-body">
              <span class="mono">Web3Eip712Signer</span> hitung ulang digest lokal (tolak jika beda) &rarr; <span class="mono">signRawDigest</span> hasilkan <span class="mono">clientSignature</span> (65B).
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-purp">
            <div class="step-top">
              <span class="step-num t-purp-h">6</span>
              <span class="step-title">Catat Audit BTID_ISSUED</span>
            </div>
            <div class="step-body">
              <span class="mono">POST /verify-identity</span> (<span class="mono">web3</span>) &rarr; <span class="mono">web3_ready_queue</span> &rarr; TX-Worker KMS rekam di Besu (bebas gas).
            </div>
          </div>
        </div>

        <div class="legend-bar" style="justify-content:space-between;">
          <span><span class="leg-dot" style="background:#0D9488;"></span>Diproses Lokal di HP Qrypta</span>
          <span><span class="leg-dot" style="background:#2563EB;"></span>Endpoint API Middleware ezSign</span>
          <span><span class="leg-dot" style="background:#6D28D9;"></span>Pipeline Menuju Besu</span>
        </div>
      </div>
    `
  },

  {
    id: 'diag_05_uc2_consent_merchant',
    code: 'Diagram 5',
    title: 'UC-2: Berbagi Identitas Selektif ke Merchant (Dynamic QR & Consent)',
    subtitle: 'Handshake dua arah Wisatawan–Merchant memakai Dynamic QR 45s EIP-191, WebSocket push, dan filter defaultPolicy',
    scopeBadge: 'Lingkup Rendra + WS ezSign',
    scopeClass: 'b-teal',
    a4HeightMm: 79,
    bodyHtml: `
      <div class="col" style="gap:4px; height:100%; justify-content:space-between;">
        <div style="display:grid; grid-template-columns: 1fr 14px 1fr 14px 1fr; gap:3px; align-items:center;">
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">1</span>
              <span class="step-title">Dynamic QR 45s (EIP-191)</span>
            </div>
            <div class="step-body">
              Qrypta tampilkan QR berotasi 45 detik berisi <span class="mono">{v, sessionId, nonce, exp, wallet, btid, sig}</span> bertanda tangan lokal.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-slate">
            <div class="step-top">
              <span class="step-num t-slate-h">2</span>
              <span class="step-title">Merchant Scan &amp; Request</span>
            </div>
            <div class="step-body">
              Terminal Merchant (Hotel, Rental, Kafe, eSIM, Tur) memindai QR &amp; kirim <span class="mono">POST /verification/requests</span>.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-blue">
            <div class="step-top">
              <span class="step-num t-blue-h">3</span>
              <span class="step-title">Anti-Replay &amp; Push WS</span>
            </div>
            <div class="step-body">
              Middleware cek sig EIP-191 + Redis <span class="mono">ezsign:qr:used_nonce:*</span> &rarr; kirim event <span class="mono">consent_request</span> via <b>WebSocket</b>.
            </div>
          </div>
        </div>

        ${ROW_CONNECTOR_3COL}

        <div style="display:grid; grid-template-columns: 1fr 14px 1fr 14px 1fr; gap:3px; align-items:center;">
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">4</span>
              <span class="step-title">Filter defaultPolicy &amp; Biometrik</span>
            </div>
            <div class="step-body">
              Layar <span class="mono">ConsentRequest</span> saring atribut per kategori (<b>biometrik: prohibited</b>) &amp; wajib otorisasi <span class="mono">local_auth</span>.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">5</span>
              <span class="step-title">Sign BTID_CONSENT (EIP-712)</span>
            </div>
            <div class="step-body">
              Qrypta ambil challenge baru &amp; tanda tangan persetujuan atribut (<span class="mono">clientSignature</span>) tanpa mengirim PII/foto mentah.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-em">
            <div class="step-top">
              <span class="step-num t-em-h">6</span>
              <span class="step-title">Ack &amp; Status ke Merchant</span>
            </div>
            <div class="step-body">
              <span class="mono">POST /verify-identity</span> ubah status sesi <span class="mono">APPROVED</span>, push WS <span class="mono">consent_approved</span> ke Merchant, &amp; simpan log lokal.
            </div>
          </div>
        </div>

        <div class="note-box t-slate" style="font-size:7.5px;">
          <b>Ketahanan Koneksi (Choice B Non-FCM):</b> Saat aplikasi dibuka/kembali, <span class="mono">AppLifecycleState.resumed</span> memanggil <span class="mono">syncMissedRequests()</span> ke <span class="mono">GET /verification/requests</span>.
        </div>
      </div>
    `
  },

  {
    id: 'diag_06_uc3_revoke_outbox',
    code: 'Diagram 6',
    title: 'UC-3: Pencabutan Akses (Revoke) & Ketahanan Offline (Outbox EIP-191)',
    subtitle: 'Percabangan jujur antara jalur online EIP-712 dan antrean offline Hive Outbox bertanda tangan EIP-191 tanpa status sukses palsu',
    scopeBadge: 'Lingkup Rendra: Resiliensi Offline',
    scopeClass: 'b-teal',
    a4HeightMm: 76,
    bodyHtml: `
      <div class="col" style="gap:5.5px; height:100%; justify-content:space-between;">
        <div class="card t-teal" style="display:flex; justify-content:space-between; align-items:center; padding:5px 8px; gap:8px;">
          <div style="font-size:8px; line-height:1.3;">
            <b>Pemicu Wisatawan:</b> Tekan <i>"Stop Access / Revoke"</i> di <span class="mono">PrivacyAuditScreen</span> &rarr; Verifikasi Biometrik (<span class="mono">local_auth</span>)
          </div>
          <span class="badge b-teal">Wajib Private Key</span>
        </div>

        <div class="grid-2" style="gap:8px; flex:1;">
          <div class="zone t-em col" style="gap:4.5px;">
            <span class="zone-hdr t-em-h">JALUR A — KONDISI ONLINE</span>
            <div class="step-card t-teal" style="padding:5px 7px;">
              <div class="step-top">
                <span class="step-num t-teal-h">1</span>
                <span class="step-title">Two-Step EIP-712 (BTID_REVOKE)</span>
              </div>
              <div class="step-body">Minta <span class="mono">/web3/challenge</span> + tanda tangan digest EIP-712 dengan kunci privat HP.</div>
            </div>
            <div class="arrow-d">&#8595;</div>
            <div class="step-card t-blue" style="padding:5px 7px;">
              <div class="step-top">
                <span class="step-num t-blue-h">2</span>
                <span class="step-title">Ack 202 Server &rarr; Synced</span>
              </div>
              <div class="step-body"><span class="mono">POST /verify-identity</span> masuk Besu via Worker. Jika ditolak 4xx, lempar <span class="mono">ServerRejected</span> (bukan outbox).</div>
            </div>
          </div>

          <div class="zone t-rose col" style="gap:4.5px;">
            <span class="zone-hdr t-rose-h">JALUR B — SINYAL MATI / 5XX</span>
            <div class="step-card t-rose" style="padding:5px 7px;">
              <div class="step-top">
                <span class="step-num t-rose-h">1</span>
                <span class="step-title">Sign EIP-191 &amp; Simpan Outbox</span>
              </div>
              <div class="step-body">Tandatangani JSON kanonikal (<span class="mono">personal_sign</span>) ke Hive <span class="mono">OutboxRepository</span> berstatus jujur <b><span class="mono">pending_sync</span></b>.</div>
            </div>
            <div class="arrow-d">&#8595;</div>
            <div class="step-card t-blue" style="padding:5px 7px;">
              <div class="step-top">
                <span class="step-num t-blue-h">2</span>
                <span class="step-title">Flush Saat Online (/verify-eip191)</span>
              </div>
              <div class="step-body"><span class="mono">OutboxWorker</span> kirim dgn <span class="mono">Idempotency-Key</span> &rarr; server catat <b><span class="mono">EIP191_VERIFIED</span></b> &amp; UI update via <span class="mono">onItemSynced</span>.</div>
            </div>
          </div>
        </div>
      </div>
    `
  },

  {
    id: 'diag_07_uc5_uc6_pembayaran',
    code: 'Diagram 7',
    title: 'UC-5 & UC-6: Alur Pembayaran Klien Qrypta (Levy & QRIS — Purwarupa PA 1)',
    subtitle: 'Alur parsing EMVCo QRIS di Isolate, lookup konsorsium, transfer ERC-20 GoldToken (EIP-155), dan pencatatan audit EIP-712',
    scopeBadge: 'Purwarupa PA 1 (Pending PA2-1)',
    scopeClass: 'b-warn',
    a4HeightMm: 82,
    bodyHtml: `
      <div class="col" style="gap:4px; height:100%; justify-content:space-between;">
        <div style="display:grid; grid-template-columns: 1fr 14px 1fr 14px 1fr; gap:3px; align-items:center;">
          <div class="step-card t-amb">
            <div class="step-top">
              <span class="step-num t-amb-h">1</span>
              <span class="step-title">QRIS Isolate / Tagihan Levy</span>
            </div>
            <div class="step-body">
              Pindai QRIS (<span class="mono">QrisParser</span> di <b>Isolate</b> + cek <b>CRC16</b> &amp; IDR 360) atau pilih <b>Tourist Levy Rp 150.000</b>.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-blue">
            <div class="step-top">
              <span class="step-num t-blue-h">2</span>
              <span class="step-title">Cek Tujuan Konsorsium</span>
            </div>
            <div class="step-body">
              QRIS: <span class="mono">GET /merchants/resolve?nmid=</span> (tolak jika tak terdaftar). Levy: ke <span class="mono">Bapenda Treasury</span> (<span class="mono">0x3565...</span>).
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-teal">
            <div class="step-top">
              <span class="step-num t-teal-h">3</span>
              <span class="step-title">Guard Double-Tap &amp; Saldo</span>
            </div>
            <div class="step-body">
              Tolak klik ganda (<span class="mono">isTransferring</span>), otorisasi <span class="mono">local_auth</span>, lalu cek saldo <span class="mono">GoldToken.balanceOf</span>.
            </div>
          </div>
        </div>

        ${ROW_CONNECTOR_3COL}

        <div style="display:grid; grid-template-columns: 1fr 14px 1fr 14px 1fr; gap:3px; align-items:center;">
          <div class="step-card t-amb">
            <div class="step-top">
              <span class="step-num t-amb-h">4</span>
              <span class="step-title">Sign EVM EIP-155 (IDRT)</span>
            </div>
            <div class="step-body">
              <span class="mono">WalletNonceManager</span> kunci nonce lokal vs pending &rarr; kirim <span class="mono">GoldToken.transfer</span> ke Besu RPC.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-purp">
            <div class="step-top">
              <span class="step-num t-purp-h">5</span>
              <span class="step-title">Polling Receipt 0x1</span>
            </div>
            <div class="step-body">
              <span class="mono">TxRecoveryService</span> verifikasi status <span class="mono">0x1</span>. Jika app tertutup, <span class="mono">StartupSyncCoordinator</span> memulihkan otomatis.
            </div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-blue">
            <div class="step-top">
              <span class="step-num t-blue-h">6</span>
              <span class="step-title">Log Audit &amp; Kuitansi Riil</span>
            </div>
            <div class="step-body">
              Kirim audit <b>EIP-712</b> (<span class="mono">BTID_LEVY/QRIS_PAYMENT</span>) atau outbox <span class="mono">EIP-191</span> &rarr; tampilkan kuitansi + <span class="mono">txHash</span> asli.
            </div>
          </div>
        </div>

        <div class="note-box t-amb" style="color:#92400E; font-size:7.5px;">
          <b>Catatan Kejujuran Status (Zero Fake-Pass):</b> Modul ini adalah <b>purwarupa klien Qrypta di L1</b>. Skema bisnis settlement Rupiah/PJP &amp; penyelarasan kontrak/API pembayaran bersama tim <b>ezSign</b> belum difinalisasi di PA 1 &rarr; <b>Paket Utama PA2-1</b>.
        </div>
      </div>
    `
  },

  {
    id: 'diag_08_peta_signature',
    code: 'Diagram 8',
    title: 'Peta Tanda Tangan Kriptografis (Who Signs What & How)',
    subtitle: 'Ringkasan visual 5 titik tanda tangan dan verifikasi kriptografis lintas paspor, QR, transaksi IDRT, audit online, dan outbox',
    scopeBadge: 'Kriptografi & Akuntabilitas',
    scopeClass: 'b-purp',
    a4HeightMm: 90,
    bodyHtml: `
      <div class="col" style="gap:4.5px; height:100%; justify-content:space-between;">
        <div style="display:grid; grid-template-columns: 1.05fr 0.95fr 1.25fr 1.0fr 1.05fr; gap:4px; background:#1E293B; color:#FFFFFF; padding:4.5px 6px; border-radius:5px; font-size:7.8px; font-weight:700;">
          <div>Titik / Konteks</div>
          <div>Penandatangan (Signer)</div>
          <div>Standar &amp; Mekanisme</div>
          <div>Verifikator</div>
          <div>Jaminan Keamanan</div>
        </div>

        <div style="display:grid; grid-template-columns: 1.05fr 0.95fr 1.25fr 1.0fr 1.05fr; gap:4px; align-items:center; padding:4.5px 6px; border-radius:6px;" class="t-teal">
          <div class="bold" style="font-size:8px;">1. Keaslian Chip Paspor</div>
          <div style="font-size:7.6px;"><b>Otoritas Negara</b><br>(<span class="mono">CSCA &rarr; DSC</span>)</div>
          <div style="font-size:7.5px;"><b>X.509 &amp; CMS EF.SOD</b><br>RSA / PSS / ECDSA atas hash DG1/DG2</div>
          <div style="font-size:7.6px;"><b>HP Qrypta Lokal</b><br>(<span class="mono">PassiveAuth</span>)</div>
          <div style="font-size:7.5px;">Chip asli negara, <b>0 byte PII</b> ke server</div>
        </div>

        <div style="display:grid; grid-template-columns: 1.05fr 0.95fr 1.25fr 1.0fr 1.05fr; gap:4px; align-items:center; padding:4.5px 6px; border-radius:6px;" class="t-teal">
          <div class="bold" style="font-size:8px;">2. Dynamic QR (45s)</div>
          <div style="font-size:7.6px;"><b>Wisatawan</b><br>(<span class="mono">EthPrivateKey</span>)</div>
          <div style="font-size:7.5px;"><b>EIP-191</b> (<span class="mono">personal_sign</span>)<br><span class="mono">v&amp;sessionId&amp;nonce&amp;exp...</span></div>
          <div style="font-size:7.6px;"><b>Merchant + Fastify</b><br>(Redis anti-replay)</div>
          <div style="font-size:7.5px;">QR satu kali pakai &amp; kedaluwarsa 45 detik</div>
        </div>

        <div style="display:grid; grid-template-columns: 1.05fr 0.95fr 1.25fr 1.0fr 1.05fr; gap:4px; align-items:center; padding:4.5px 6px; border-radius:6px;" class="t-amb">
          <div class="bold" style="font-size:8px;">3. Transfer Token IDRT</div>
          <div style="font-size:7.6px;"><b>Wisatawan</b><br>(<span class="mono">web3dart</span>)</div>
          <div style="font-size:7.5px;"><b>EIP-155</b> Raw Tx (<span class="mono">chainId 1337</span>)<br><span class="mono">GoldToken.transfer()</span></div>
          <div style="font-size:7.6px;"><b>Besu QBFT</b><br>(6 Validator)</div>
          <div style="font-size:7.5px;">Mutasi saldo riil (<i>Purwarupa PA 1</i>)</div>
        </div>

        <div style="display:grid; grid-template-columns: 1.05fr 0.95fr 1.25fr 1.0fr 1.05fr; gap:4px; align-items:center; padding:4.5px 6px; border-radius:6px;" class="t-blue">
          <div class="bold" style="font-size:8px;">4. Audit Trail Online</div>
          <div style="font-size:7.5px;"><b>Wisatawan</b> (<span class="mono">client</span>)<br>+ <b>Guarantor</b> + <b>Worker</b></div>
          <div style="font-size:7.4px;"><b>Dual EIP-712</b> (<span class="mono">EzSignLogging</span> v1, low-<i>s</i>) + Relayer <b>EIP-155</b> Vault</div>
          <div style="font-size:7.5px;">Fastify + Worker + <b>Solidity <span class="mono">ecrecover</span></b></div>
          <div style="font-size:7.5px;">Non-repudiation ganda &amp; <b>0 gas klien</b></div>
        </div>

        <div style="display:grid; grid-template-columns: 1.05fr 0.95fr 1.25fr 1.0fr 1.05fr; gap:4px; align-items:center; padding:4.5px 6px; border-radius:6px;" class="t-rose">
          <div class="bold" style="font-size:8px;">5. Offline Outbox</div>
          <div style="font-size:7.6px;"><b>Wisatawan</b><br>(<span class="mono">EthPrivateKey</span>)</div>
          <div style="font-size:7.5px;"><b>EIP-191</b> JSON kanonikal + <span class="mono">Idempotency-Key</span></div>
          <div style="font-size:7.6px;"><b>Fastify</b><br>(<span class="mono">/web3/verify-eip191</span>)</div>
          <div style="font-size:7.5px;">Tahan offline (<span class="mono">EIP191_VERIFIED</span>)</div>
        </div>
      </div>
    `
  },

  {
    id: 'diag_09_pipeline_ke_blockchain',
    code: 'Diagram 9',
    title: 'Bagaimana Payload Qrypta Masuk ke Blockchain (ezSign Pipeline)',
    subtitle: 'Alur asinkron 7 tahap dari endpoint Fastify melalui RabbitMQ, Redis HINCRBY, Vault KMS hingga indeksasi QrypScan',
    scopeBadge: 'Integrasi Qrypta → Besu',
    scopeClass: 'b-blue',
    a4HeightMm: 81,
    bodyHtml: `
      <div class="col" style="gap:4px; height:100%; justify-content:space-between;">
        <div style="display:grid; grid-template-columns: 1fr 12px 1fr 12px 1fr 12px 1fr; gap:2px; align-items:center;">
          <div class="step-card t-blue" style="padding:5px 6px;">
            <div class="step-top"><span class="step-num t-blue-h">1</span><span class="step-title" style="font-size:8.4px;">Fastify Ingress</span></div>
            <div class="step-body" style="font-size:7.4px;"><span class="mono">piiGuard</span> tolak PII (<span class="mono">400</span>), HMAC <span class="mono">userHash</span>, cek EIP-712, lock <span class="mono">Idempotency-Key</span>.</div>
          </div>
          <div class="arrow-r" style="font-size:12px;">&#8594;</div>
          <div class="step-card t-blue" style="padding:5px 6px;">
            <div class="step-top"><span class="step-num t-blue-h">2</span><span class="step-title" style="font-size:8.4px;">RabbitMQ Queue</span></div>
            <div class="step-body" style="font-size:7.4px;">Antrean <span class="mono">web3_ready_queue</span> (<span class="mono">prefetch=1</span>). Error fatal &rarr; <span class="mono">ezsign.dlx</span> DLQ.</div>
          </div>
          <div class="arrow-r" style="font-size:12px;">&#8594;</div>
          <div class="step-card t-blue" style="padding:5px 6px;">
            <div class="step-top"><span class="step-num t-blue-h">3</span><span class="step-title" style="font-size:8.4px;">Nonce Atomik</span></div>
            <div class="step-body" style="font-size:7.4px;">Pilih 1 dari 10 <span class="mono">WALLET_POOL</span> (round-robin) + Redis <span class="mono">HINCRBY</span> (0 collision).</div>
          </div>
          <div class="arrow-r" style="font-size:12px;">&#8594;</div>
          <div class="step-card t-blue" style="padding:5px 6px;">
            <div class="step-top"><span class="step-num t-blue-h">4</span><span class="step-title" style="font-size:8.4px;">Dual EIP-712</span></div>
            <div class="step-body" style="font-size:7.4px;"><span class="mono">abiEncoder</span> tambah <span class="mono">guarantorSig</span> &amp; rakit <span class="mono">recordVerification</span> (<span class="mono">0x3726ace7</span>).</div>
          </div>
        </div>

        ${ROW_CONNECTOR_4TO3}

        <div style="display:grid; grid-template-columns: 1fr 14px 1.2fr 14px 1.1fr; gap:3px; align-items:center;">
          <div class="step-card t-blue" style="padding:6px 7px;">
            <div class="step-top"><span class="step-num t-blue-h">5</span><span class="step-title">Vault KMS (EIP-155)</span></div>
            <div class="step-body">Tanda tangani Raw Tx Type-0 (<span class="mono">chainId 1337</span>, <span class="mono">gasLimit 500000</span>, <b><span class="mono">gasPrice 0</span></b>) &amp; simpan status <span class="mono">SUBMITTED</span>.</div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-purp" style="padding:6px 7px;">
            <div class="step-top"><span class="step-num t-purp-h">6</span><span class="step-title">Besu QBFT &amp; Proxy EIP-1967</span></div>
            <div class="step-body"><span class="mono">EzSignLoggingLogicV1</span> verifikasi <b><span class="mono">ecrecover</span></b> 2 signer, konsumsi nonce, catat ledger, &amp; pancarkan <span class="mono">LogSaved</span>.</div>
          </div>
          <div class="arrow-r">&#8594;</div>
          <div class="step-card t-em" style="padding:6px 7px;">
            <div class="step-top"><span class="step-num t-em-h">7</span><span class="step-title">QrypScan Indexer</span></div>
            <div class="step-body">WS <span class="mono">listener.js</span> tangkap event &rarr; simpan ke TimescaleDB &amp; perbarui cache menjadi <b><span class="mono">CONFIRMED</span></b>.</div>
          </div>
        </div>

        <div class="note-box t-slate" style="display:flex; justify-content:space-between; font-size:7.5px;">
          <span><b>Mitigasi:</b> Timeout RPC &rarr; nonce ditahan; gagal absolut &rarr; <span class="mono">HINCRBY -1</span> + <span class="mono">GapResolver</span> (60s).</span>
          <span><b>Latensi HTTP:</b> 202 instan (~223 ms avg).</span>
        </div>
      </div>
    `
  },

  {
    id: 'diag_10_arsitektur_qrypta',
    code: 'Diagram 10',
    title: 'Arsitektur Internal Aplikasi Qrypta (Lingkup Rendra)',
    subtitle: 'Desain 4 lapis aplikasi Flutter Android: Presentation (5 Tab), Riverpod Orchestration, Core/Crypto Services, & Local Vault',
    scopeBadge: 'Arsitektur Subsistem Qrypta',
    scopeClass: 'b-teal',
    a4HeightMm: 88,
    bodyHtml: `
      <div class="col" style="gap:5px; height:100%; justify-content:space-between;">
        <div class="zone t-teal" style="padding:5px 8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
            <span class="bold" style="font-size:8.4px; color:#115E59;">LAPIS 1 — PRESENTATION LAYER (5 TAB UTAMA &amp; LAYAR KHUSUS)</span>
            <span class="badge b-teal">Flutter UI</span>
          </div>
          <div style="display:grid; grid-template-columns: repeat(5, 1fr); gap:4px; text-align:center; font-size:7.5px;">
            <div class="card t-slate" style="padding:3.5px;"><b>TabHome</b><br>Saldo &amp; Status</div>
            <div class="card t-amb" style="padding:3.5px;"><b>TabPay</b><br>QRIS &amp; Levy</div>
            <div class="card t-teal" style="padding:3.5px;"><b>TabId</b><br>BTID &amp; DynQR</div>
            <div class="card t-slate" style="padding:3.5px;"><b>TabExplore</b><br>Konsorsium</div>
            <div class="card t-slate" style="padding:3.5px;"><b>TabProfile</b><br>Paspor &amp; Audit</div>
          </div>
        </div>

        <div class="zone t-blue" style="padding:5px 8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
            <span class="bold" style="font-size:8.4px; color:#1E40AF;">LAPIS 2 — STATE &amp; ORCHESTRATION (RIVERPOD 2.6.1)</span>
            <span class="badge b-info">AppFailure 11 Tipe</span>
          </div>
          <div class="grid-4" style="font-size:7.4px;">
            <div class="card t-slate" style="padding:3.5px 5px;"><b>Auth &amp; BTID</b><br><span class="mono">btidCredential</span></div>
            <div class="card t-slate" style="padding:3.5px 5px;"><b>VerificationCtrl</b><br>Consent &amp; Revoke</div>
            <div class="card t-amb" style="padding:3.5px 5px;"><b>PaymentCtrl</b><br>Guard Double-Tap</div>
            <div class="card t-slate" style="padding:3.5px 5px;"><b>StartupSync</b><br>Resume &amp; Health</div>
          </div>
        </div>

        <div class="zone t-teal" style="padding:5px 8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
            <span class="bold" style="font-size:8.4px; color:#115E59;">LAPIS 3 — CORE ENGINE: PROTOKOL PASPOR, KRIPTOGRAFI, &amp; JARINGAN</span>
            <span class="badge b-teal">Zero-PII Engine</span>
          </div>
          <div class="grid-3" style="font-size:7.4px;">
            <div class="card t-slate" style="padding:4px 6px;"><b>ICAO 9303 Pipeline</b><br><span class="mono">MrzExtractor</span> (ML Kit), <span class="mono">BacCrypto</span>, <span class="mono">PaceService</span>, <span class="mono">PassiveAuth</span>, <span class="mono">jp2-android</span></div>
            <div class="card t-slate" style="padding:4px 6px;"><b>Web3 &amp; Blockchain</b><br><span class="mono">Web3Eip712Signer</span>, <span class="mono">DynamicQrCrypto</span>, <span class="mono">WalletNonceManager</span>, <span class="mono">TxStateMachine</span></div>
            <div class="card t-slate" style="padding:4px 6px;"><b>QRIS &amp; Koneksi</b><br><span class="mono">QrisParser</span> (<span class="mono">Isolate</span>), <span class="mono">MerchantResolver</span>, <span class="mono">RealtimeChannel</span> WS, <span class="mono">OutboxWorker</span></div>
          </div>
        </div>

        <div class="zone t-em" style="padding:5px 8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
            <span class="bold" style="font-size:8.4px; color:#065F46;">LAPIS 4 — KEAMANAN PERANGKAT &amp; PERSISTENSI LOKAL</span>
            <span class="badge b-ok">TLS Strict + No Cleartext</span>
          </div>
          <div class="grid-3" style="font-size:7.4px;">
            <div class="card t-slate" style="padding:3.5px 6px;"><b>Android Keystore</b><br><span class="mono">flutter_secure_storage</span> (Kunci Privat &amp; AES-256)</div>
            <div class="card t-slate" style="padding:3.5px 6px;"><b>Brankas Foto DG2</b><br><span class="mono">AES-256-GCM</span> (<span class="mono">vault/passport_profile.enc</span>)</div>
            <div class="card t-slate" style="padding:3.5px 6px;"><b>Hive CE DB Lokal</b><br><span class="mono">OutboxRepository</span>, <span class="mono">TxIntent</span>, &amp; Audit Box</div>
          </div>
        </div>
      </div>
    `
  },

  {
    id: 'diag_11_arsitektur_ezsign_core',
    code: 'Diagram 11',
    title: 'Arsitektur Internal ezSign Core (Backend Partner)',
    subtitle: 'Isolasi Zero-Exposure Origin di belakang Cloudflare Tunnel, Fastify Gateway, RabbitMQ multi-queue, dan TX-Worker KMS',
    scopeBadge: 'Infrastruktur Partner: ezSign',
    scopeClass: 'b-blue',
    a4HeightMm: 80,
    bodyHtml: `
      <div class="col" style="gap:6px; height:100%; justify-content:space-between;">
        <div style="display:grid; grid-template-columns: 0.9fr 14px 1.25fr 14px 1.25fr; gap:3px; align-items:stretch; flex:1;">
          <div class="zone t-slate col" style="justify-content:space-between;">
            <div>
              <span class="zone-hdr t-slate-h">EDGE &amp; TUNNEL</span>
              <div class="card t-blue col" style="gap:3px; padding:5px 6.5px;">
                <div class="bold" style="font-size:8.3px;">Cloudflare Tunnel</div>
                <div class="step-body" style="font-size:7.5px;">
                  • Domain <span class="mono">api.nenorae.my.id</span> (TLS 1.3)<br>
                  • Zero-Exposure Origin: port DB, Broker, &amp; Vault diblokir UFW &amp; terikat ke <span class="mono">127.0.0.1</span>
                </div>
              </div>
            </div>
            <div class="note-box t-em" style="font-size:7.2px;">
              Uji port eksternal: seluruh port internal <span class="mono">TIMEOUT</span>.
            </div>
          </div>

          <div class="arrow-r">&#8594;</div>

          <div class="zone t-blue col" style="justify-content:space-between;">
            <div>
              <span class="zone-hdr t-blue-h">MIDDLEWARE &amp; STATE</span>
              <div class="card t-slate col" style="gap:3px; padding:5px 6.5px; margin-bottom:4px;">
                <div class="bold" style="font-size:8.3px;">Fastify v5 (:3000)</div>
                <div class="step-body" style="font-size:7.4px;">
                  • <span class="mono">trustProxy</span> + limit per <span class="mono">cf-connecting-ip</span> (<span class="mono">429</span>)<br>
                  • <span class="mono">piiGuard</span> + <span class="mono">web3Crypto</span> + WS Hub
                </div>
              </div>
              <div class="grid-2" style="gap:4px;">
                <div class="card t-slate" style="padding:4px 5px; font-size:7.2px;">
                  <b>Redis 7</b><br>Challenge TTL, NX replay, <span class="mono">HINCRBY</span>
                </div>
                <div class="card t-slate" style="padding:4px 5px; font-size:7.2px;">
                  <b>PostgreSQL</b><br>7 tabel skema <span class="mono">ezsign.*</span>
                </div>
              </div>
            </div>
            <div class="note-box t-blue" style="font-size:7.2px;">
              13 endpoint REST + WS <span class="mono">/ws/handshake</span>.
            </div>
          </div>

          <div class="arrow-r">&#8594;</div>

          <div class="zone t-blue col" style="justify-content:space-between;">
            <div>
              <span class="zone-hdr t-blue-h">BROKER &amp; TX-WORKER</span>
              <div class="card t-slate col" style="gap:2.5px; padding:4.5px 6px; margin-bottom:4px;">
                <div class="bold" style="font-size:8.1px;">RabbitMQ Multi-Queue</div>
                <div class="step-body" style="font-size:7.2px;">
                  <span class="mono">web2_pending_*</span> &amp; <span class="mono">web3_ready_queue</span> (<span class="mono">prefetch=1</span>) + <span class="mono">ezsign.dlx</span>
                </div>
              </div>
              <div class="card t-slate col" style="gap:2.5px; padding:4.5px 6px;">
                <div class="bold" style="font-size:8.1px;">TX-Worker &amp; Vault KMS</div>
                <div class="step-body" style="font-size:7.2px;">
                  • 10 <span class="mono">WALLET_POOL</span> (round-robin)<br>
                  • <span class="mono">abiEncoder</span> + Vault KMS EIP-155<br>
                  • Cron <span class="mono">GapResolver</span> (60s) &amp; Heartbeat <span class="mono">15s</span>
                </div>
              </div>
            </div>
            <div class="note-box t-purp" style="font-size:7.2px;">
              Menembak RPC Node 5 (<span class="mono">127.0.0.1:8545</span>).
            </div>
          </div>
        </div>
      </div>
    `
  },

  {
    id: 'diag_12_besu_qbft_smart_contract',
    code: 'Diagram 12',
    title: 'Cara Kerja Blockchain Besu QBFT 6-Node & Smart Contract EIP-1967',
    subtitle: 'Mekanisme konsensus Byzantine Fault Tolerance (kuorum >= 4/6, 0 fork) serta arsitektur modular proxy & GoldToken IDRT',
    scopeBadge: 'Infrastruktur Partner: Besu & Kontrak',
    scopeClass: 'b-purp',
    a4HeightMm: 90,
    bodyHtml: `
      <div class="col" style="gap:5.5px; height:100%; justify-content:space-between;">
        <div class="zone t-purp" style="padding:6px 8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <span class="bold" style="font-size:8.3px; color:#5B21B6;">PANEL ATAS — KLUSTER HYPERLEDGER BESU 26.8.1 QBFT (CHAIN ID 1337, GAS = 0)</span>
            <span class="badge b-purp">Block 10s · 0 Fork</span>
          </div>
          <div style="display:grid; grid-template-columns: 1.25fr 1fr; gap:7px; align-items:center;">
            <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:4px; text-align:center; font-size:7.5px;">
              <div class="card t-purp" style="padding:3.5px;"><b>node0</b><br>Validator</div>
              <div class="card t-purp" style="padding:3.5px;"><b>node1</b><br>Validator</div>
              <div class="card t-purp" style="padding:3.5px;"><b>node2</b><br>Validator</div>
              <div class="card t-purp" style="padding:3.5px;"><b>node3</b><br>Validator</div>
              <div class="card t-purp" style="padding:3.5px;"><b>node4</b><br>Validator</div>
              <div class="card t-blue" style="padding:3.5px;"><b>node5</b><br>Val + RPC/WS</div>
            </div>
            <div class="card t-slate col" style="gap:3px; padding:5px 7px;">
              <div class="bold" style="font-size:8px;">Siklus Finalitas Instan QBFT:</div>
              <div style="font-size:7.5px;"><b>PRE-PREPARE &rarr; PREPARE &rarr; COMMIT</b></div>
              <div style="font-size:7.4px; color:#334155;">
                • Kuorum: <b>&ge; 4 / 6 Validator</b> (<i>N</i> = 6, <i>F</i> = 1)<br>
                • <b>4/6 hidup:</b> konsensus tetap jalan<br>
                • <b>3/6 hidup:</b> <i>halt aman</i> (0 fork / 0 drift)
              </div>
            </div>
          </div>
        </div>

        <div class="zone t-slate" style="padding:6px 8px; flex:1; display:flex; flex-direction:column; justify-content:space-between;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <span class="bold" style="font-size:8.3px; color:#0F172A;">PANEL BAWAH — SMART CONTRACT MODULAR SOLIDITY 0.8.24</span>
            <span class="badge b-ok">107/107 Test Lulus</span>
          </div>
          <div style="display:grid; grid-template-columns: 1.05fr 14px 1.25fr 14px 1.15fr; gap:3px; align-items:center;">
            <div class="card t-purp" style="padding:5px 6px;">
              <div class="bold" style="font-size:8px;">EzSignLoggingProxy</div>
              <div style="font-size:7.2px;">EIP-1967 (<span class="mono">0x2E1f...Dd8</span>)<br>Alamat abadi &amp; <span class="mono">delegatecall</span> + isolasi <span class="mono">ProxyAdmin</span></div>
            </div>
            <div class="arrow-r" style="font-size:12px;">&#8594;</div>
            <div class="card t-blue" style="padding:5px 6px;">
              <div class="bold" style="font-size:8px;">EzSignLoggingLogicV1</div>
              <div style="font-size:7.2px;">Pola CEI &amp; <span class="mono">nonReentrant</span> + inline <b><span class="mono">SignatureValidator</span></b> (<span class="mono">ecrecover</span> Dual EIP-712, low-<i>s</i>)</div>
            </div>
            <div class="arrow-r" style="font-size:12px;">&#8594;</div>
            <div class="col" style="gap:3px;">
              <div class="card t-em" style="padding:3px 5px; font-size:7.1px;"><b>AccessControlManager:</b> RBAC &amp; Timelock 48j</div>
              <div class="card t-em" style="padding:3px 5px; font-size:7.1px;"><b>NonceRegistry:</b> Anti-replay per domain</div>
              <div class="card t-em" style="padding:3px 5px; font-size:7.1px;"><b>AuditRecordLedger:</b> Status &amp; Revoke</div>
            </div>
          </div>
          <div class="note-box t-amb" style="margin-top:4px; font-size:7.4px; color:#92400E;">
            <b>Kontrak Token Terpisah:</b> <span class="mono">GoldToken.sol</span> (<b>IDRT</b>, 18 desimal, <span class="mono">0x338F...Be5</span>) melayani transfer langsung dari Qrypta (<i>Purwarupa PA 1</i>).
          </div>
        </div>
      </div>
    `
  },

  {
    id: 'diag_13_arsitektur_qrypscan',
    code: 'Diagram 13',
    title: 'Arsitektur QrypScan & TimescaleDB (UC-4 Audit & Monitoring)',
    subtitle: 'Alur pengindeksan event on-chain secara real-time menuju TimescaleDB, Apollo GraphQL, dan Portal Audit Next.js',
    scopeBadge: 'Infrastruktur Partner: QrypScan',
    scopeClass: 'b-purp',
    a4HeightMm: 54,
    bodyHtml: `
      <div class="col" style="gap:5px; height:100%; justify-content:space-between;">
        <div style="display:grid; grid-template-columns: minmax(0,1.08fr) 10px minmax(0,1fr) 10px minmax(0,1.12fr) 10px minmax(0,1.05fr) 10px minmax(0,1.1fr); gap:2px; align-items:stretch; flex:1;">
          <div class="step-card t-purp" style="padding:5px 5.5px; justify-content:space-between;">
            <div>
              <div class="step-top"><span class="step-num t-purp-h">1</span><span class="step-title" style="font-size:8.2px;">Besu WS</span></div>
              <div class="step-body" style="font-size:7px; margin-top:3px;">Node 5 (<span class="mono">:8546</span>) siarkan event:<br>• <span class="mono">LogSaved</span><br>• <span class="mono" style="font-size:6.4px;">AuditRecordCreated</span><br>• <span class="mono">Revoked</span> &amp; <span class="mono">Transfer</span></div>
            </div>
            <span class="badge b-purp">Real-Time</span>
          </div>

          <div class="arrow-r" style="font-size:11px;">&#8594;</div>

          <div class="step-card t-blue" style="padding:5px 5.5px; justify-content:space-between;">
            <div>
              <div class="step-top"><span class="step-num t-blue-h">2</span><span class="step-title" style="font-size:8.2px;">Indexer</span></div>
              <div class="step-body" style="font-size:7px; margin-top:3px;"><span class="mono">listener.js</span> + <span class="mono">indexer.js</span> dekode event &amp; update status cache <span class="mono">CONFIRMED</span>.</div>
            </div>
            <span class="badge b-info">Atomik SQL</span>
          </div>

          <div class="arrow-r" style="font-size:11px;">&#8594;</div>

          <div class="step-card t-em" style="padding:5px 5.5px; justify-content:space-between;">
            <div>
              <div class="step-top"><span class="step-num t-em-h">3</span><span class="step-title" style="font-size:8.2px;">TimescaleDB</span></div>
              <div class="step-body" style="font-size:7px; margin-top:3px;">PostgreSQL 16 terpadu:<br>• <span class="mono">public.*</span> hypertable kompresi 7h<br>• <span class="mono">ezsign.*</span> cache</div>
            </div>
            <span class="badge b-ok">Pool 43/100</span>
          </div>

          <div class="arrow-r" style="font-size:11px;">&#8594;</div>

          <div class="step-card t-blue" style="padding:5px 5.5px; justify-content:space-between;">
            <div>
              <div class="step-top"><span class="step-num t-blue-h">4</span><span class="step-title" style="font-size:8.2px;">GraphQL API</span></div>
              <div class="step-body" style="font-size:7px; margin-top:3px;">Apollo v4 (<span class="mono">:4000</span>) ekspor <span class="mono">auditStats</span>, <span class="mono">auditEvent</span>, &amp; <span class="mono">systemHealth</span> (4s).</div>
            </div>
            <span class="badge b-info">HTTPS</span>
          </div>

          <div class="arrow-r" style="font-size:11px;">&#8594;</div>

          <div class="step-card t-teal" style="padding:5px 5.5px; justify-content:space-between;">
            <div>
              <div class="step-top"><span class="step-num t-teal-h">5</span><span class="step-title" style="font-size:8.2px;">Next.js UI</span></div>
              <div class="step-body" style="font-size:7px; margin-top:3px;">Portal Publik:<br>• <span class="mono">/audits</span> &amp; <span class="mono">/audit/[id]</span><br>• <span class="mono">/audit/user/*</span><br>• <span class="mono">/monitor</span> (6 layanan)</div>
            </div>
            <span class="badge b-teal">UC-4 Publik</span>
          </div>
        </div>

        <div class="note-box t-slate" style="display:flex; justify-content:space-between; font-size:7.3px;">
          <span><b>Zero-PII Explorer:</b> Hanya <span class="mono">userHash</span> &amp; <span class="mono">dataHash</span> tanpa data pribadi.</span>
          <span><b>Verifikasi Live:</b> <span class="mono">6.688</span> audit terindeks (<span class="mono">3.344</span> confirmed, <span class="mono">syncLag=0</span>).</span>
        </div>
      </div>
    `
  }
];

function buildA4Html(d) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
@page { size: 140mm ${d.a4HeightMm}mm; margin: 0; }
html, body {
  width: 140mm;
  height: ${d.a4HeightMm}mm;
  overflow: hidden;
  background: #FFFFFF;
}
.canvas-a4 {
  width: 140mm;
  height: ${d.a4HeightMm}mm;
  padding: 2.5mm;
  display: flex;
  flex-direction: column;
}
${CSS_CORE}
</style>
</head>
<body>
  <div class="canvas-a4">
    ${d.bodyHtml}
  </div>
</body>
</html>`;
}

function buildSlideHtml(d) {
  // Logical slide 1280x720 (rendered at 3x -> 3840x2160).
  // Available stage inside slide: ~1196px wide x ~550px tall.
  // Compute exact zoom factor so diagram NEVER clips vertically or horizontally!
  const a4HeightPx = (d.a4HeightMm / 25.4) * 96; // 96dpi CSS px
  const maxWZoom = 1185 / 529;
  const maxHZoom = 540 / a4HeightPx;
  const zoomFactor = Number(Math.min(maxWZoom, maxHZoom).toFixed(2));

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
html, body {
  width: 1280px;
  height: 720px;
  overflow: hidden;
  background: #FFFFFF;
}
.slide-frame {
  width: 1280px;
  height: 720px;
  padding: 24px 40px 18px 40px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: #FFFFFF;
}
.slide-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 2.5px solid #0F172A;
  padding-bottom: 9px;
  gap: 14px;
}
.slide-title {
  font-size: 21px;
  font-weight: 700;
  color: #0F172A;
  line-height: 1.2;
}
.slide-sub {
  font-size: 13px;
  color: #475569;
  margin-top: 3px;
}
.slide-pill {
  font-size: 12.5px;
  font-weight: 700;
  padding: 6px 13px;
  border-radius: 999px;
  white-space: nowrap;
}
.slide-stage {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.slide-diagram-zoom {
  width: 529px;
  height: ${a4HeightPx.toFixed(1)}px;
  zoom: ${zoomFactor};
}
.slide-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid #CBD5E1;
  padding-top: 7px;
  font-size: 11.5px;
  color: #64748B;
}
${CSS_CORE}
</style>
</head>
<body>
  <div class="slide-frame">
    <div class="slide-header">
      <div>
        <div class="slide-title"><span style="color:#0D9488;">[${d.code}]</span> ${d.title}</div>
        <div class="slide-sub">${d.subtitle}</div>
      </div>
      <div class="slide-pill ${d.scopeClass}">${d.scopeBadge}</div>
    </div>
    <div class="slide-stage">
      <div class="slide-diagram-zoom">
        ${d.bodyHtml}
      </div>
    </div>
    <div class="slide-footer">
      <span>Progres PA 1 &mdash; Qrypta &times; ezSign Core (Ganendra Wishnu Wardhana / 2423600032)</span>
      <span>Prinsip Zero Fake-Pass &bull; Desain Modular</span>
    </div>
  </div>
</body>
</html>`;
}

for (const d of DIAGRAMS) {
  const a4HtmlPath = path.join(SRC_HTML_DIR, `${d.id}_a4.html`);
  const a4PdfPath = path.join(OUT_A4, `${d.id}_a4.pdf`);
  const a4PngPrefix = path.join(OUT_A4, `${d.id}_a4`);
  const slideHtmlPath = path.join(SRC_HTML_DIR, `${d.id}_16x9.html`);
  const slidePngPath = path.join(OUT_SLIDE, `${d.id}_16x9.png`);

  fs.writeFileSync(a4HtmlPath, buildA4Html(d));
  fs.writeFileSync(slideHtmlPath, buildSlideHtml(d));

  execFileSync('google-chrome', [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-pdf-header-footer',
    `--print-to-pdf=${a4PdfPath}`,
    `file://${a4HtmlPath}`
  ]);

  execFileSync('pdftoppm', ['-png', '-r', '200', '-singlefile', a4PdfPath, a4PngPrefix]);

  execFileSync('google-chrome', [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--window-size=1280,720',
    '--force-device-scale-factor=3',
    `--screenshot=${slidePngPath}`,
    `file://${slideHtmlPath}`
  ]);

  const pdfPages = execFileSync('pdfinfo', [a4PdfPath]).toString().match(/Pages:\s+(\d+)/)?.[1];
  console.log(`Rendered ${d.id}: A4 PDF (${pdfPages} pg) + A4 PNG + Slide 16:9 PNG`);
}
console.log(`Done: ${DIAGRAMS.length} modular diagrams generated.`);
