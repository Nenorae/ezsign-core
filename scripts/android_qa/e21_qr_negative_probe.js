#!/usr/bin/env node
/**
 * e21_qr_negative_probe.js — Penguji Negatif Dynamic QR E21 (Tamper, Replay 409, Expired 400)
 *
 * Zero hardcoded localhost & zero external npm dependency (Node >= 18).
 *
 * Pemakaian:
 *   node e21_qr_negative_probe.js --qr '<JSON_QR_DARI_HP>' --mode all --wait-expiry
 *   node e21_qr_negative_probe.js --qr '<JSON_QR_DARI_HP>' --mode tamper
 *   node e21_qr_negative_probe.js --qr '<JSON_QR_DARI_HP>' --mode replay
 *   node e21_qr_negative_probe.js --qr '<JSON_QR_DARI_HP>' --mode expired --wait-expiry
 */

'use strict';

const fs = require('node:fs');
const readline = require('node:readline');

const DEFAULT_API_URL = process.env.EZSIGN_API_URL || 'https://api.nenorae.my.id/api/v1';

function parseArgs(argv) {
  const opts = { mode: 'all', apiUrl: DEFAULT_API_URL, waitExpiry: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--qr' && i + 1 < argv.length) opts.qr = argv[++i];
    else if (a === '--qr-file' && i + 1 < argv.length) opts.qrFile = argv[++i];
    else if (a === '--mode' && i + 1 < argv.length) opts.mode = argv[++i];
    else if (a === '--api-url' && i + 1 < argv.length) opts.apiUrl = argv[++i];
    else if (a === '--wait-expiry') opts.waitExpiry = true;
    else if (a === '--help' || a === '-h') opts.help = true;
  }
  return opts;
}

async function readStdinLine(promptText) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(promptText, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

function buildRequestBody(qrObj) {
  return {
    v: qrObj.v ?? 1,
    sessionId: String(qrObj.sessionId || qrObj.token || ''),
    nonce: String(qrObj.nonce || ''),
    exp: qrObj.exp,
    sig: qrObj.sig,
    merchantId: 'MCH-1042',
    merchantName: 'Bali Ocean Resort',
    merchantCategory: 'hotel',
    staffName: 'E21 Probe',
    staffRole: 'QA',
    purposeTemplate: 'hotel_checkin',
    requestedFields: ['name', 'nationality', 'id_validity'],
    retentionPolicy: 'Retained for 30 days',
    targetWallet: qrObj.wallet,
    targetBtid: qrObj.btid,
    timestamp: Math.floor(Date.now() / 1000)
  };
}

async function postVerification(apiUrl, body) {
  const cleanBase = apiUrl.replace(/\/+$/, '');
  const endpoint = cleanBase.endsWith('/api/v1')
    ? `${cleanBase}/verification/requests`
    : `${cleanBase}/api/v1/verification/requests`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body)
  });
  let parsed = null;
  const text = await res.text();
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text };
  }
  return { status: res.status, body: parsed };
}

function mutateLastChar(str) {
  if (!str || str.length === 0) return 'X';
  const last = str[str.length - 1];
  const repl = last === '0' ? '1' : '0';
  return str.slice(0, -1) + repl;
}

async function runTamperTest(apiUrl, qrObj) {
  console.log('\n[E21.1] Uji Tampering Payload Dynamic QR (ubah 1 karakter targetBtid)...');
  const tampered = buildRequestBody(qrObj);
  tampered.targetBtid = mutateLastChar(String(qrObj.btid || 'BTID-2026-0000-0000'));
  const res = await postVerification(apiUrl, tampered);
  const code = res.body?.error?.code || 'UNKNOWN';
  const pass = (res.status === 400 || res.status === 401) && !res.body?.success;
  console.log(`  HTTP ${res.status} (${code}) -> ${pass ? '✅ PASS (Tamper ditolak)' : '❌ FAIL'}`);
  return { name: 'tamper_btid', pass, status: res.status, code, body: res.body };
}

async function runReplayTest(apiUrl, qrObj) {
  console.log('\n[E21.2] Uji Replay Dynamic QR (kirim QR valid 2x berturut-turut)...');
  const reqBody = buildRequestBody(qrObj);
  const first = await postVerification(apiUrl, reqBody);
  const second = await postVerification(apiUrl, reqBody);

  const firstOk = first.status === 201;
  const secondCode = second.body?.error?.code || 'UNKNOWN';
  const secondRejected = second.status === 409 && secondCode === 'QR_NONCE_REPLAYED';
  console.log(`  Scan #1 : HTTP ${first.status} (status=${first.body?.status || first.body?.error?.code})`);
  console.log(`  Scan #2 : HTTP ${second.status} (${secondCode}) -> ${secondRejected ? '✅ PASS (409 QR_NONCE_REPLAYED)' : '❌ FAIL'}`);
  return {
    name: 'replay',
    pass: firstOk && secondRejected,
    firstStatus: first.status,
    secondStatus: second.status,
    secondCode
  };
}

async function runExpiredTest(apiUrl, qrObj, waitExpiry) {
  console.log('\n[E21.3] Uji Kedaluwarsa Dynamic QR (>45 detik)...');
  const expSec = Number(qrObj.exp || 0);
  let nowSec = Math.floor(Date.now() / 1000);

  if (expSec > nowSec) {
    const waitSec = expSec - nowSec + 2;
    if (!waitExpiry) {
      console.log(`  ⚠️  QR masih berlaku ${expSec - nowSec}s lagi. Jalankan ulang dengan --wait-expiry untuk menunggu otomatis.`);
      return { name: 'expired', pass: false, skipped: true, reason: 'qr_not_yet_expired' };
    }
    console.log(`  ⏳ Menunggu ${waitSec} detik hingga Dynamic QR melewati exp=${expSec}...`);
    await new Promise((r) => setTimeout(r, waitSec * 1000));
  }

  const reqBody = buildRequestBody(qrObj);
  const res = await postVerification(apiUrl, reqBody);
  const code = res.body?.error?.code || 'UNKNOWN';
  const pass = res.status === 400 && code === 'QR_TOKEN_EXPIRED';
  console.log(`  HTTP ${res.status} (${code}) -> ${pass ? '✅ PASS (400 QR_TOKEN_EXPIRED)' : '❌ FAIL'}`);
  return { name: 'expired', pass, status: res.status, code };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Pemakaian: node e21_qr_negative_probe.js --qr \'<JSON>\' [--mode all|tamper|replay|expired] [--wait-expiry] [--api-url URL]');
    process.exit(0);
  }

  let rawQr = opts.qr;
  if (!rawQr && opts.qrFile) {
    rawQr = fs.readFileSync(opts.qrFile, 'utf8').trim();
  }
  if (!rawQr) {
    rawQr = await readStdinLine('Tempel JSON Dynamic QR dari HP turis: ');
  }
  if (!rawQr) {
    console.error('❌ Payload QR kosong.');
    process.exit(1);
  }

  let qrObj;
  try {
    qrObj = JSON.parse(rawQr);
  } catch (err) {
    console.error(`❌ JSON Dynamic QR tidak valid: ${err.message}`);
    process.exit(1);
  }

  console.log('==================================================================');
  console.log('  E21 PROBE — DYNAMIC QR NEGATIVE VERIFICATION');
  console.log(`  API Target : ${opts.apiUrl}`);
  console.log(`  Session ID : ${qrObj.sessionId}`);
  console.log(`  Exp        : ${qrObj.exp} (now=${Math.floor(Date.now() / 1000)})`);
  console.log('==================================================================');

  const results = [];
  if (opts.mode === 'tamper' || opts.mode === 'all') {
    results.push(await runTamperTest(opts.apiUrl, qrObj));
  }
  if (opts.mode === 'replay' || opts.mode === 'all') {
    results.push(await runReplayTest(opts.apiUrl, qrObj));
  }
  if (opts.mode === 'expired' || opts.mode === 'all') {
    results.push(await runExpiredTest(opts.apiUrl, qrObj, opts.waitExpiry));
  }

  const failed = results.filter((r) => !r.pass);
  console.log('\n=== RINGKASAN E21 ===');
  for (const r of results) {
    console.log(`  - ${r.name}: ${r.pass ? 'PASS' : (r.skipped ? 'SKIPPED' : 'FAIL')}`);
  }
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(`❌ Error E21 probe: ${err.message}`);
  process.exit(1);
});
