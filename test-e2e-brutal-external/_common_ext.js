'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const tls = require('node:tls');
const net = require('node:net');
const { URL } = require('node:url');
const { ethers } = require('ethers');

// Zero Hardcoded Localhost & Zero Server-Internal Dependencies:
// Seluruh URL target dibaca dari environment variable atau argumen CLI.
// Nilai default menunjuk ke domain publik resmi ekosistem Qrypta x EzSign.
function parseCliArgs(argv = process.argv.slice(2)) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k.startsWith('--') && i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      args[k.slice(2)] = argv[i + 1];
      i++;
    } else if (k.startsWith('--')) {
      args[k.slice(2)] = 'true';
    }
  }
  return args;
}

const CLI_ARGS = parseCliArgs();

function getSetting(cliKey, envKey, defaultVal) {
  return CLI_ARGS[cliKey] || process.env[envKey] || defaultVal;
}

function deriveDefaultWsUrl(apiUrl) {
  try {
    const u = new URL(apiUrl);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    u.pathname = u.pathname.replace(/\/+$/, '') + '/api/v1/ws/handshake';
    u.search = '';
    return u.toString();
  } catch {
    return 'wss://api.nenorae.my.id/api/v1/ws/handshake';
  }
}

const EXTERNAL_API_URL = getSetting('api-url', 'EXTERNAL_API_URL', 'https://api.nenorae.my.id').replace(/\/+$/, '');
const EXTERNAL_GRAPHQL_URL = getSetting('graphql-url', 'EXTERNAL_GRAPHQL_URL', 'https://indexer.nenorae.my.id/graphql');
const EXTERNAL_EXPLORER_URL = getSetting('explorer-url', 'EXTERNAL_EXPLORER_URL', 'https://explorer.nenorae.my.id').replace(/\/+$/, '');
const EXTERNAL_RPC_URL = getSetting('rpc-url', 'EXTERNAL_RPC_URL', 'https://besu.nenorae.my.id');
const EXTERNAL_WS_URL = getSetting('ws-url', 'EXTERNAL_WS_URL', deriveDefaultWsUrl(EXTERNAL_API_URL));
const RESULTS_DIR = path.resolve(
  __dirname,
  getSetting('results-dir', 'EXT_RESULTS_DIR', 'results')
);

const CONFIG = {
  apiUrl: EXTERNAL_API_URL,
  wsUrl: EXTERNAL_WS_URL,
  graphqlUrl: EXTERNAL_GRAPHQL_URL,
  explorerUrl: EXTERNAL_EXPLORER_URL,
  rpcUrl: EXTERNAL_RPC_URL,
  resultsDir: RESULTS_DIR,
  probeHosts: getSetting('probe-hosts', 'EXTERNAL_PROBE_HOSTS', '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
};

// Pure client-side EIP-712 & Secp256k1 helpers (tanpa import file server internal)
const SECP256K1_HALF_ORDER = BigInt(
  '0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0'
);
const SECP256K1_ORDER = BigInt(
  '0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141'
);
const DOMAIN_TYPEHASH = ethers.keccak256(
  ethers.toUtf8Bytes('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)')
);
const VERIFICATION_TYPEHASH = ethers.keccak256(
  ethers.toUtf8Bytes(
    'VerificationPayload(bytes32 userHash,bytes32 dataHash,uint256 nonce,uint256 expiryTimestamp,address guarantor)'
  )
);

const CONTRACT_ABI = [
  'function recordVerification((bytes32 userHash, bytes32 dataHash, uint256 nonce, uint256 expiryTimestamp, address guarantor) payload, bytes clientSignature, bytes guarantorSignature) external returns (bytes32 auditId)',
  'event LogSaved(bytes32 indexed auditId, bytes32 indexed userHash, bytes32 dataHash, address indexed guarantor, uint256 nonce, uint64 timestamp, string contractVersion)'
];
const CONTRACT_IFACE = new ethers.Interface(CONTRACT_ABI);

function isLoopbackHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.startsWith('127.');
}

function validateExternalUrl(rawUrl, expectedProtocols = ['https:']) {
  try {
    const u = new URL(rawUrl);
    const protoOk = expectedProtocols.includes(u.protocol);
    const nonLoopback = !isLoopbackHost(u.hostname);
    return {
      valid: protoOk && nonLoopback,
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' || u.protocol === 'wss:' ? '443' : '80'),
      isHttpsOrWss: protoOk,
      isNonLoopback: nonLoopback
    };
  } catch (err) {
    return { valid: false, error: err.message };
  }
}

class TestReporter {
  constructor(suiteName, jsonFileName = null) {
    this.suiteName = suiteName;
    this.jsonOutPath = jsonFileName ? path.join(CONFIG.resultsDir, jsonFileName) : null;
    this.checks = [];
    this.metrics = {};
    this.startedAt = new Date().toISOString();
    this.targets = {
      apiUrl: CONFIG.apiUrl,
      wsUrl: CONFIG.wsUrl,
      graphqlUrl: CONFIG.graphqlUrl,
      explorerUrl: CONFIG.explorerUrl,
      rpcUrl: CONFIG.rpcUrl
    };
  }

  check(condition, name, detail = '') {
    const passed = Boolean(condition);
    this.checks.push({ name, passed, detail });
    const badge = passed ? '[PASS]' : '[FAIL]';
    console.log(`  ${badge} ${name}${detail ? ` — ${detail}` : ''}`);
    return passed;
  }

  setMetric(key, value) {
    this.metrics[key] = value;
  }

  summarize() {
    const passed = this.checks.filter((c) => c.passed).length;
    const failed = this.checks.length - passed;
    const finishedAt = new Date().toISOString();
    const report = {
      suite: this.suiteName,
      startedAt: this.startedAt,
      finishedAt,
      targets: this.targets,
      passed,
      failed,
      total: this.checks.length,
      overallStatus: failed === 0 ? 'LULUS' : 'GAGAL',
      metrics: this.metrics,
      checks: this.checks
    };

    if (this.jsonOutPath) {
      fs.mkdirSync(path.dirname(this.jsonOutPath), { recursive: true });
      fs.writeFileSync(this.jsonOutPath, JSON.stringify(report, null, 2), 'utf8');
    }

    console.log('\n' + '='.repeat(76));
    console.log(`RINGKASAN ${this.suiteName}: PASS=${passed} | FAIL=${failed} | STATUS=${report.overallStatus}`);
    console.log('='.repeat(76));
    return report;
  }
}

async function httpRequest(url, { method = 'GET', headers = {}, body = undefined, timeoutMs = 10000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const finalHeaders = { ...headers };
    let finalBody = body;
    if (body !== undefined && typeof body !== 'string' && !Buffer.isBuffer(body)) {
      finalBody = JSON.stringify(body);
      if (!finalHeaders['Content-Type'] && !finalHeaders['content-type']) {
        finalHeaders['Content-Type'] = 'application/json';
      }
    }
    const res = await fetch(url, {
      method,
      headers: finalHeaders,
      body: finalBody,
      signal: controller.signal
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return {
      ok: res.ok,
      status: res.status,
      headers: Object.fromEntries(res.headers.entries()),
      body: parsed,
      rawText: text,
      durationMs: Math.round((performance.now() - t0) * 100) / 100
    };
  } catch (err) {
    const causeMsg = err.cause ? `${err.cause.code || ''} ${err.cause.message || ''}`.trim() : '';
    return {
      ok: false,
      status: 0,
      headers: {},
      body: null,
      rawText: '',
      networkError: causeMsg ? `${err.message} (${causeMsg})` : err.message,
      durationMs: Math.round((performance.now() - t0) * 100) / 100
    };
  } finally {
    clearTimeout(timer);
  }
}

async function rpcCall(method, params = [], rpcUrl = CONFIG.rpcUrl) {
  const res = await httpRequest(rpcUrl, {
    method: 'POST',
    body: { jsonrpc: '2.0', id: Date.now(), method, params },
    timeoutMs: 10000
  });
  if (res.networkError) {
    throw new Error(`RPC network error: ${res.networkError}`);
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`RPC HTTP ${res.status}: ${res.rawText.slice(0, 240)}`);
  }
  if (res.body?.error) {
    throw new Error(`RPC ${method} error: ${res.body.error.message || JSON.stringify(res.body.error)}`);
  }
  return res.body?.result;
}

async function graphqlQuery(query, variables = {}, graphqlUrl = CONFIG.graphqlUrl) {
  const res = await httpRequest(graphqlUrl, {
    method: 'POST',
    body: { query, variables },
    timeoutMs: 12000
  });
  if (res.networkError) {
    throw new Error(`GraphQL network error: ${res.networkError}`);
  }
  if (res.status !== 200) {
    throw new Error(`GraphQL HTTP ${res.status}: ${res.rawText.slice(0, 240)}`);
  }
  if (res.body?.errors?.length) {
    throw new Error(`GraphQL error: ${res.body.errors.map((e) => e.message).join('; ')}`);
  }
  return { data: res.body?.data, durationMs: res.durationMs };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForCondition(fn, timeoutMs = 45000, intervalMs = 600) {
  const deadline = Date.now() + timeoutMs;
  let lastVal = null;
  while (Date.now() < deadline) {
    try {
      lastVal = await fn();
      if (lastVal) return lastVal;
    } catch {
      // Transient polling error ignored until timeout
    }
    await sleep(intervalMs);
  }
  return lastVal;
}

function inspectTlsCertificate(hostname, port = 443, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: hostname,
        port: Number(port),
        servername: hostname,
        rejectUnauthorized: true,
        timeout: timeoutMs
      },
      () => {
        const cert = socket.getPeerCertificate(true);
        const authorized = socket.authorized;
        const authError = socket.authorizationError || null;
        const proto = socket.getProtocol();
        socket.end();
        resolve({
          connected: true,
          authorized,
          authorizationError: authError,
          protocol: proto,
          subject: cert?.subject || null,
          issuer: cert?.issuer || null,
          subjectaltname: cert?.subjectaltname || null,
          validFrom: cert?.valid_from || null,
          validTo: cert?.valid_to || null
        });
      }
    );
    socket.on('timeout', () => {
      socket.destroy();
      resolve({ connected: false, authorized: false, error: 'TLS_TIMEOUT' });
    });
    socket.on('error', (err) => {
      resolve({ connected: false, authorized: false, error: `${err.code || 'TLS_ERR'}: ${err.message}` });
    });
  });
}

function probeTcpPort(host, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    let settled = false;
    const finish = (state, detail = '') => {
      if (settled) return;
      settled = true;
      sock.destroy();
      resolve({ host, port, state, detail });
    };
    sock.setTimeout(timeoutMs);
    sock.on('connect', () => finish('OPEN', 'TCP handshake succeeded'));
    sock.on('timeout', () => finish('TIMEOUT', `No SYN-ACK within ${timeoutMs}ms`));
    sock.on('error', (err) => {
      if (err.code === 'ECONNREFUSED') {
        finish('REFUSED', err.code);
      } else {
        finish('BLOCKED', err.code || err.message);
      }
    });
    sock.connect(port, host);
  });
}

function canonicalizeValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      const v = value[key];
      if (v !== undefined) {
        sorted[key] = canonicalizeValue(v);
      }
    }
    return sorted;
  }
  return value;
}

function canonicalJsonStringify(obj) {
  return JSON.stringify(canonicalizeValue(obj));
}

function makeMalleableHighSSignature(digest, wallet) {
  const sigObj = ethers.Signature.from(wallet.signingKey.sign(digest));
  const sBig = BigInt(sigObj.s);
  let highS = sBig;
  let flippedV = sigObj.v;
  if (sBig <= SECP256K1_HALF_ORDER) {
    highS = SECP256K1_ORDER - sBig;
    flippedV = sigObj.v === 27 ? 28 : 27;
  }
  return ethers.concat([sigObj.r, ethers.toBeHex(highS, 32), ethers.toBeHex(flippedV, 1)]);
}

function computeDomainSeparator(domain) {
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ['bytes32', 'bytes32', 'bytes32', 'uint256', 'address'],
      [
        DOMAIN_TYPEHASH,
        ethers.keccak256(ethers.toUtf8Bytes(String(domain.name))),
        ethers.keccak256(ethers.toUtf8Bytes(String(domain.version))),
        BigInt(domain.chainId),
        ethers.getAddress(domain.verifyingContract)
      ]
    )
  );
}

function computeVerificationDigest(domain, payload) {
  const domainSep = computeDomainSeparator(domain);
  const structHash = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ['bytes32', 'bytes32', 'bytes32', 'uint256', 'uint256', 'address'],
      [
        VERIFICATION_TYPEHASH,
        payload.userHash,
        payload.dataHash,
        BigInt(payload.nonce),
        BigInt(payload.expiryTimestamp),
        ethers.getAddress(payload.guarantor)
      ]
    )
  );
  return ethers.keccak256(
    ethers.solidityPacked(['string', 'bytes32', 'bytes32'], ['\x19\x01', domainSep, structHash])
  );
}

function decodeRecordVerificationCalldata(inputData, domain) {
  const decoded = CONTRACT_IFACE.decodeFunctionData('recordVerification', inputData);
  const payloadTuple = decoded[0];
  const clientSignature = decoded[1];
  const guarantorSignature = decoded[2];

  const payloadObj = {
    userHash: payloadTuple.userHash ?? payloadTuple[0],
    dataHash: payloadTuple.dataHash ?? payloadTuple[1],
    nonce: (payloadTuple.nonce ?? payloadTuple[2]).toString(),
    expiryTimestamp: Number(payloadTuple.expiryTimestamp ?? payloadTuple[3]),
    guarantor: ethers.getAddress(payloadTuple.guarantor ?? payloadTuple[4])
  };

  const digest = computeVerificationDigest(domain, payloadObj);
  const recoveredClient = ethers.getAddress(ethers.recoverAddress(digest, clientSignature));
  const recoveredGuarantor = ethers.getAddress(ethers.recoverAddress(digest, guarantorSignature));

  return {
    payload: payloadObj,
    clientSignature,
    guarantorSignature,
    digest,
    recoveredClient,
    recoveredGuarantor
  };
}

async function requestChallengeAndSign({
  apiUrl = CONFIG.apiUrl,
  wallet,
  uuid,
  docType = 'KTP',
  metadata = {},
  timestamp = Math.floor(Date.now() / 1000),
  ttlSeconds = 300
}) {
  const chRes = await httpRequest(`${apiUrl}/api/v1/web3/challenge`, {
    method: 'POST',
    body: {
      uuid,
      walletAddress: wallet.address,
      docType,
      metadata,
      timestamp,
      ttlSeconds
    }
  });
  if (chRes.networkError) {
    throw new Error(`Challenge network error: ${chRes.networkError}`);
  }
  if (chRes.status !== 200 || !chRes.body?.data) {
    throw new Error(`Challenge gagal HTTP ${chRes.status}: ${chRes.rawText}`);
  }
  const ch = chRes.body.data;
  const signature = await wallet.signTypedData(ch.domain, ch.types, ch.message);
  return { ch, signature, challengeDurationMs: chRes.durationMs };
}

function calculateLatencyStats(values) {
  if (!values.length) {
    return { count: 0, min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0, jitterStdDevMs: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const avg = sum / sorted.length;
  const variance = sorted.reduce((acc, v) => acc + (v - avg) ** 2, 0) / sorted.length;
  return {
    count: sorted.length,
    min: Math.round(sorted[0] * 100) / 100,
    avg: Math.round(avg * 100) / 100,
    p50: Math.round(pick(0.5) * 100) / 100,
    p95: Math.round(pick(0.95) * 100) / 100,
    p99: Math.round(pick(0.99) * 100) / 100,
    max: Math.round(sorted[sorted.length - 1] * 100) / 100,
    jitterStdDevMs: Math.round(Math.sqrt(variance) * 100) / 100
  };
}

module.exports = {
  CONFIG,
  CONTRACT_ABI,
  CONTRACT_IFACE,
  SECP256K1_HALF_ORDER,
  SECP256K1_ORDER,
  TestReporter,
  validateExternalUrl,
  isLoopbackHost,
  httpRequest,
  rpcCall,
  graphqlQuery,
  sleep,
  waitForCondition,
  inspectTlsCertificate,
  probeTcpPort,
  makeMalleableHighSSignature,
  canonicalizeValue,
  canonicalJsonStringify,
  computeDomainSeparator,
  computeVerificationDigest,
  decodeRecordVerificationCalldata,
  requestChallengeAndSign,
  calculateLatencyStats,
  randomId: () => crypto.randomUUID()
};
