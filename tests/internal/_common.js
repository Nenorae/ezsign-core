'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');
const dotenv = require('dotenv');
const { Pool } = require('pg');
const amqp = require('amqplib');
const redis = require('redis');
const { ethers } = require('ethers');

const REPO_ROOT = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(REPO_ROOT, '.env'), quiet: true });

const web3Crypto = require(path.join(REPO_ROOT, 'shared/web3Crypto'));

const CONFIG = {
  repoRoot: REPO_ROOT,
  middlewareUrl: (process.env.EXTERNAL_API_URL || 'https://api.nenorae.my.id').replace(/\/+$/, ''),
  besuRpcUrl: process.env.EXTERNAL_RPC_URL || 'https://besu.nenorae.my.id',
  graphqlUrl: process.env.EXTERNAL_GRAPHQL_URL || 'https://indexer.nenorae.my.id/graphql',
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://localhost:5672',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  dbUrl:
    process.env.DATABASE_URL ||
    `postgresql://${encodeURIComponent(process.env.DB_USER || 'postgres')}:${encodeURIComponent(process.env.DB_PASSWORD || '')}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || 'qrypscan_db'}`,
  web2Queue: process.env.RABBITMQ_WEB2_QUEUE || 'web2_pending_signature_queue',
  web3Queue: process.env.RABBITMQ_WEB3_QUEUE || 'web3_ready_queue',
  web2Dlq: 'web2_pending_signature_queue_dlq',
  web3Dlq: 'web3_ready_queue_dlq',
  smartContractAddress: process.env.SMART_CONTRACT_ADDRESS || '0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8',
  guarantorAddress: process.env.GUARANTOR_ADDRESS || '0xFE3B557E8Fb62b89F4916B721be55cEb828dBd73',
  chainId: Number(process.env.BESU_CHAIN_ID || 1337),
  contractName: process.env.CONTRACT_NAME || 'EzSignLogging',
  contractVersion: process.env.CONTRACT_VERSION || '1.0.0',
  walletPool: (process.env.WALLET_POOL || '')
    .split(',')
    .map((w) => w.replace(/^["'\s]+|["'\s]+$/g, '').trim())
    .filter(Boolean)
};

const CONTRACT_ABI = [
  'function recordVerification((bytes32 userHash, bytes32 dataHash, uint256 nonce, uint256 expiryTimestamp, address guarantor) payload, bytes clientSignature, bytes guarantorSignature) external returns (bytes32 auditId)',
  'event LogSaved(bytes32 indexed auditId, bytes32 indexed userHash, bytes32 dataHash, address indexed guarantor, uint256 nonce, uint64 timestamp, string contractVersion)'
];
const CONTRACT_IFACE = new ethers.Interface(CONTRACT_ABI);

class TestReporter {
  constructor(suiteName, jsonOutPath = null) {
    this.suiteName = suiteName;
    this.jsonOutPath = jsonOutPath;
    this.checks = [];
    this.metrics = {};
    this.startedAt = new Date().toISOString();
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
      targets: {
        middlewareUrl: CONFIG.middlewareUrl,
        besuRpcUrl: CONFIG.besuRpcUrl,
        graphqlUrl: CONFIG.graphqlUrl
      },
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

    console.log('\n' + '='.repeat(74));
    console.log(`RINGKASAN ${this.suiteName}: PASS=${passed} | FAIL=${failed} | STATUS=${report.overallStatus}`);
    console.log('='.repeat(74));
    return report;
  }
}

async function httpJson(url, { method = 'GET', headers = {}, body = undefined, timeoutMs = 15000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const finalHeaders = { ...headers };
    let finalBody = body;
    if (body !== undefined && typeof body !== 'string') {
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
      status: res.status,
      headers: Object.fromEntries(res.headers.entries()),
      body: parsed,
      rawText: text,
      durationMs: Math.round((performance.now() - t0) * 100) / 100
    };
  } finally {
    clearTimeout(timer);
  }
}

async function rpcCall(method, params = [], rpcUrl = CONFIG.besuRpcUrl) {
  const res = await httpJson(rpcUrl, {
    method: 'POST',
    body: { jsonrpc: '2.0', id: Date.now(), method, params },
    timeoutMs: 12000
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`RPC HTTP ${res.status}: ${String(res.rawText || '').slice(0, 200)}`);
  }
  if (res.body?.error) {
    throw new Error(`RPC ${method} error: ${res.body.error.message || JSON.stringify(res.body.error)}`);
  }
  return res.body?.result;
}

async function graphqlQuery(query, variables = {}, graphqlUrl = CONFIG.graphqlUrl) {
  const res = await httpJson(graphqlUrl, {
    method: 'POST',
    body: { query, variables },
    timeoutMs: 12000
  });
  if (res.status !== 200) {
    throw new Error(`GraphQL HTTP ${res.status}: ${res.rawText}`);
  }
  if (res.body?.errors?.length) {
    throw new Error(`GraphQL error: ${res.body.errors.map((e) => e.message).join('; ')}`);
  }
  return res.body?.data;
}

function makeDbPool() {
  return new Pool({
    connectionString: CONFIG.dbUrl,
    options: '-c search_path=ezsign,public',
    max: 10
  });
}

async function waitForCondition(fn, timeoutMs = 45000, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs;
  let lastVal = null;
  while (Date.now() < deadline) {
    lastVal = await fn();
    if (lastVal) return lastVal;
    await sleep(intervalMs);
  }
  return lastVal;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getQueueMessageCounts(queueNames = [CONFIG.web2Queue, CONFIG.web3Queue, CONFIG.web2Dlq, CONFIG.web3Dlq]) {
  const conn = await amqp.connect(CONFIG.rabbitmqUrl);
  const counts = {};
  try {
    for (const q of queueNames) {
      const ch = await conn.createChannel();
      ch.on('error', () => {});
      try {
        const info = await ch.checkQueue(q);
        counts[q] = info.messageCount;
        await ch.close();
      } catch {
        counts[q] = -1;
      }
    }
  } finally {
    await conn.close();
  }
  return counts;
}

async function drainQueueMessages(queueName) {
  const conn = await amqp.connect(CONFIG.rabbitmqUrl);
  const messages = [];
  try {
    const ch = await conn.createChannel();
    await ch.assertQueue(queueName, { durable: true });
    while (true) {
      const msg = await ch.get(queueName, { noAck: false });
      if (!msg) break;
      const raw = msg.content.toString('utf8');
      let parsed = null;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = raw;
      }
      messages.push({
        raw,
        parsed,
        routingKey: msg.fields?.routingKey,
        headers: msg.properties?.headers || {},
        correlationId: msg.properties?.correlationId || parsed?.correlationId || null
      });
      ch.ack(msg);
    }
    await ch.close();
  } finally {
    await conn.close();
  }
  return messages;
}

async function publishDirectToQueue(queueName, payload, options = {}) {
  const conn = await amqp.connect(CONFIG.rabbitmqUrl);
  try {
    const ch = await conn.createChannel();
    await ch.assertQueue(queueName, { durable: true });
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    ch.sendToQueue(queueName, body, {
      persistent: true,
      contentType: 'application/json',
      correlationId: options.correlationId || payload.correlationId,
      headers: options.headers || {}
    });
    await ch.close();
  } finally {
    await conn.close();
  }
}

async function checkNonceDrift(rpcUrl = CONFIG.besuRpcUrl) {
  const client = redis.createClient({ url: CONFIG.redisUrl });
  await client.connect();
  try {
    let totalDrift = 0;
    const details = [];
    for (const walletAddress of CONFIG.walletPool) {
      const redisNonceStr = await client.hGet('ezsign:wallet_nonces', walletAddress);
      const redisNonce = redisNonceStr !== null ? parseInt(redisNonceStr, 10) : 0;
      const latestHex = await rpcCall('eth_getTransactionCount', [walletAddress, 'latest'], rpcUrl);
      const pendingHex = await rpcCall('eth_getTransactionCount', [walletAddress, 'pending'], rpcUrl);
      const latestNonce = parseInt(latestHex, 16);
      const pendingNonce = parseInt(pendingHex, 16);
      const drift = Math.abs(redisNonce - pendingNonce);
      totalDrift += drift;
      details.push({
        wallet: walletAddress,
        redisNonce,
        latestNonce,
        pendingNonce,
        drift,
        synced: redisNonce === pendingNonce || redisNonce === latestNonce
      });
    }
    return { inSync: totalDrift === 0, totalDrift, details };
  } finally {
    if (client.isOpen) await client.quit();
  }
}

function makeMalleableHighSSignature(digest, wallet) {
  const sigObj = ethers.Signature.from(wallet.signingKey.sign(digest));
  const sBig = BigInt(sigObj.s);
  const rHex = sigObj.r;
  let highS = sBig;
  let flippedV = sigObj.v;
  if (sBig <= web3Crypto.SECP256K1_HALF_ORDER) {
    highS = web3Crypto.SECP256K1_ORDER - sBig;
    flippedV = sigObj.v === 27 ? 28 : 27;
  }
  return ethers.concat([rHex, ethers.toBeHex(highS, 32), ethers.toBeHex(flippedV, 1)]);
}

function decodeRecordVerificationCalldata(inputData) {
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

  const domain = web3Crypto.buildEip712Domain({
    name: CONFIG.contractName,
    version: CONFIG.contractVersion,
    chainId: CONFIG.chainId,
    verifyingContract: CONFIG.smartContractAddress
  });

  const digest = web3Crypto.computeVerificationDigest({ domain, payload: payloadObj });
  const recoveredClient = ethers.recoverAddress(digest, clientSignature);
  const recoveredGuarantor = ethers.recoverAddress(digest, guarantorSignature);

  return {
    payload: payloadObj,
    clientSignature,
    guarantorSignature,
    digest,
    recoveredClient: ethers.getAddress(recoveredClient),
    recoveredGuarantor: ethers.getAddress(recoveredGuarantor)
  };
}

async function requestChallengeAndSign({
  baseUrl = CONFIG.middlewareUrl,
  wallet,
  uuid,
  docType = 'KTP',
  metadata = {},
  timestamp = Math.floor(Date.now() / 1000),
  ttlSeconds = 300
}) {
  const chRes = await httpJson(`${baseUrl}/api/v1/web3/challenge`, {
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
  if (chRes.status !== 200 || !chRes.body?.data) {
    throw new Error(`Challenge gagal HTTP ${chRes.status}: ${chRes.rawText}`);
  }
  const ch = chRes.body.data;
  const signature = await wallet.signTypedData(ch.domain, ch.types, ch.message);
  return { ch, signature };
}

function calculatePercentiles(values) {
  if (!values.length) return { min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    min: Math.round(sorted[0] * 100) / 100,
    avg: Math.round((sum / sorted.length) * 100) / 100,
    p50: Math.round(pick(0.5) * 100) / 100,
    p95: Math.round(pick(0.95) * 100) / 100,
    p99: Math.round(pick(0.99) * 100) / 100,
    max: Math.round(sorted[sorted.length - 1] * 100) / 100
  };
}

module.exports = {
  CONFIG,
  CONTRACT_ABI,
  CONTRACT_IFACE,
  web3Crypto,
  TestReporter,
  httpJson,
  rpcCall,
  graphqlQuery,
  makeDbPool,
  waitForCondition,
  sleep,
  getQueueMessageCounts,
  drainQueueMessages,
  publishDirectToQueue,
  checkNonceDrift,
  makeMalleableHighSSignature,
  decodeRecordVerificationCalldata,
  requestChallengeAndSign,
  calculatePercentiles,
  randomId: () => crypto.randomUUID()
};
