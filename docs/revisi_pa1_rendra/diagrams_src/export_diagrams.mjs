#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WebSocket = require('/home/ganen/ezsign-core/node_modules/ws');

const REPO_ROOT = '/home/ganen/ezsign-core';
const DRAWIO_DIR = path.join(REPO_ROOT, 'docs/revisi_pa1_rendra/diagrams_src/drawio');
const OUT_A4_PNG_DIR = path.join(REPO_ROOT, 'docs/revisi_pa1_rendra/diagrams_a4');
const OUT_16X9_DIR = path.join(REPO_ROOT, 'docs/revisi_pa1_rendra/diagrams_16x9');
const OUT_PDF_DIR = '/home/ganen/buku-pa-pens-latex/assets/pa1_modular';
const LOCAL_VIEWER = '/home/ganen/.gemini/antigravity-cli/brain/c9930b3f-bb8d-454f-969c-31798ca12408/scratch/viewer-static.min.js';
const TMP_PROFILE = `/tmp/ezsign-drawio-chrome-prof-${process.pid}`;

fs.mkdirSync(OUT_A4_PNG_DIR, { recursive: true });
fs.mkdirSync(OUT_16X9_DIR, { recursive: true });
fs.mkdirSync(OUT_PDF_DIR, { recursive: true });
fs.rmSync(TMP_PROFILE, { recursive: true, force: true });
fs.mkdirSync(TMP_PROFILE, { recursive: true });

const viewerScriptUrl = fs.existsSync(LOCAL_VIEWER)
  ? '/viewer-static.min.js'
  : 'https://viewer.diagrams.net/js/viewer-static.min.js';

const filters = process.argv.slice(2);
const files = fs.readdirSync(DRAWIO_DIR)
  .filter(f => f.startsWith('diag_') && f.endsWith('.drawio'))
  .filter(f => filters.length === 0 || filters.some(k => f.startsWith(k)))
  .sort();

if (files.length === 0) {
  console.error('No diag_*.drawio files found in', DRAWIO_DIR);
  process.exit(1);
}

let currentXml = '';
let currentMode = 'a4';

const server = http.createServer((req, res) => {
  if (req.url === '/viewer-static.min.js' && fs.existsSync(LOCAL_VIEWER)) {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
    res.end(fs.readFileSync(LOCAL_VIEWER));
    return;
  }
  const payload = JSON.stringify({
    highlight: '#0000ff',
    nav: false,
    resize: true,
    xml: currentXml
  });
  const escapedAttr = payload.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    overflow: hidden;
  }
  #stage-a4 {
    display: block;
    width: 1300px;
    padding: 8px;
    background: #ffffff;
  }
  .geToolbarContainer, .mxTooltip, .mxPopupMenu {
    display: none !important;
    visibility: hidden !important;
  }
</style>
</head>
<body>
  <div id="stage-a4">
    <div class="mxgraph" style="max-width:100%;" data-mxgraph="${escapedAttr}"></div>
  </div>
  <script src="${viewerScriptUrl}"></script>
  <script>
    window.__renderDone = false;
    window.addEventListener('load', async () => {
      try {
        if (typeof GraphViewer !== 'undefined' && GraphViewer.processElements) {
          GraphViewer.processElements();
        }
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
      } catch (e) {
        window.__renderErr = String(e);
      } finally {
        window.__renderDone = true;
      }
    });
  </script>
</body>
</html>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const chrome = spawn('google-chrome', [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--disable-dev-shm-usage',
  '--remote-debugging-port=0',
  `--user-data-dir=${TMP_PROFILE}`,
  'about:blank'
], { stdio: ['ignore', 'pipe', 'pipe'] });

const wsBaseUrl = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Timeout waiting for Chrome DevTools WS')), 15000);
  chrome.stderr.on('data', chunk => {
    const match = chunk.toString().match(/DevTools listening on (ws:\/\/\S+)/);
    if (match) {
      clearTimeout(timer);
      resolve(match[1]);
    }
  });
});

const hostPort = wsBaseUrl.split('/')[2];
const targets = await (await fetch(`http://${hostPort}/json`)).json();
const pageTarget = targets.find(t => t.type === 'page');
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise(resolve => ws.once('open', resolve));

let msgId = 1;
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  const id = msgId++;
  const onMsg = raw => {
    const msg = JSON.parse(raw.toString());
    if (msg.id === id) {
      ws.off('message', onMsg);
      if (msg.error) reject(new Error(`${method}: ${JSON.stringify(msg.error)}`));
      else resolve(msg.result);
    }
  };
  ws.on('message', onMsg);
  ws.send(JSON.stringify({ id, method, params }));
});

await cdp('Page.enable');
await cdp('Runtime.enable');

try {
  for (let idx = 0; idx < files.length; idx++) {
    const file = files[idx];
    const base = file.replace(/\.drawio$/, '');
    currentXml = fs.readFileSync(path.join(DRAWIO_DIR, file), 'utf8');

    // Reset wide viewport before navigating so GraphViewer never shrinks
    await cdp('Emulation.setDeviceMetricsOverride', {
      width: 1400,
      height: 900,
      deviceScaleFactor: 3,
      mobile: false
    });

    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/render/${base}?t=${Date.now()}` });

    let bbox = null;
    for (let retry = 0; retry < 50; retry++) {
      const evalRes = await cdp('Runtime.evaluate', {
        expression: `(() => {
          const svg = document.querySelector('#stage-a4 svg');
          if (!window.__renderDone || !svg) return null;
          const r = svg.getBoundingClientRect();
          if (r.width < 100 || r.height < 100) return null;
          return {
            left: Math.floor(r.left),
            top: Math.floor(r.top),
            width: Math.ceil(r.width),
            height: Math.ceil(r.height)
          };
        })()`,
        returnByValue: true
      });
      if (evalRes.result && evalRes.result.value) {
        bbox = evalRes.result.value;
        break;
      }
      await new Promise(r => setTimeout(r, 120));
    }

    if (!bbox) { const dbg = await cdp("Runtime.evaluate", { expression: "JSON.stringify({ done: window.__renderDone, err: window.__renderErr, body: document.body.innerHTML.slice(0, 500) })", returnByValue: true }); console.error("DBG:", dbg.result.value);
      throw new Error(`Failed to render SVG for ${file}`);
    }

    await new Promise(r => setTimeout(r, 150));

    // Exact page size with 8px padding around SVG
    const padW = bbox.width + 16;
    const padH = bbox.height + 16;

    // 1) Cropped high-DPI PNG (diagrams_a4/)
    const a4PngShot = await cdp('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width: padW, height: padH, scale: 1 }
    });
    fs.writeFileSync(path.join(OUT_A4_PNG_DIR, `${base}_a4.png`), Buffer.from(a4PngShot.data, 'base64'));

    // 2) Cropped Vector PDF for LaTeX (assets/pa1_modular/)
    const pdfRes = await cdp('Page.printToPDF', {
      printBackground: true,
      paperWidth: padW / 96,
      paperHeight: padH / 96,
      marginTop: 0,
      marginBottom: 0,
      marginLeft: 0,
      marginRight: 0,
      pageRanges: '1'
    });
    fs.writeFileSync(path.join(OUT_PDF_DIR, `${base}_a4.pdf`), Buffer.from(pdfRes.data, 'base64'));

    // 3) 16:9 High-Res Slide PNG (3840x2160 via 1280x720 @3x DPR)
    await cdp('Runtime.evaluate', {
      expression: `(() => {
        const wrap = document.getElementById('stage-a4');
        const svg = wrap.querySelector('svg');
        const sw = ${bbox.width};
        const sh = ${bbox.height};
        const targetW = 1280;
        const targetH = 720;
        const scale = Math.min((targetW - 64) / sw, (targetH - 48) / sh);
        wrap.style.padding = '0';
        wrap.style.width = targetW + 'px';
        wrap.style.height = targetH + 'px';
        wrap.style.display = 'flex';
        wrap.style.alignItems = 'center';
        wrap.style.justifyContent = 'center';
        const inner = wrap.querySelector('.mxgraph');
        inner.style.transformOrigin = 'center center';
        inner.style.transform = 'scale(' + scale.toFixed(4) + ')';
      })()`
    });
    await cdp('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 3,
      mobile: false
    });
    await new Promise(r => setTimeout(r, 80));
    const slideShot = await cdp('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width: 1280, height: 720, scale: 1 }
    });
    fs.writeFileSync(path.join(OUT_16X9_DIR, `${base}_16x9.png`), Buffer.from(slideShot.data, 'base64'));

    console.log(`[${idx + 1}/${files.length}] Rendered ${base} (${bbox.width}x${bbox.height}px -> PDF + A4 PNG + 16:9 PNG)`);
  }
} catch (err) {
  console.error('Export error:', err);
  process.exitCode = 1;
} finally {
  try { ws.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
  await new Promise(r => setTimeout(r, 200));
  try { fs.rmSync(TMP_PROFILE, { recursive: true, force: true }); } catch {}
}
