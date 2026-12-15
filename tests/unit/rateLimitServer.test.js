'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildServer } = require('../../middleware/src/api/server');

test('server rate-limit: membalas HTTP 429 (bukan 500), memisahkan bucket per cf-connecting-ip, dan mengecualikan /health loopback internal', async (t) => {
  const stubLoggerCore = {
    async issueWeb3Challenge() {
      return {};
    },
    async process() {
      return { status: 'QUEUED' };
    },
    async processEip191OfflineAudit() {
      return { status: 'EIP191_VERIFIED' };
    }
  };

  const server = await buildServer({
    logger: false,
    loggerCore: stubLoggerCore,
    rateLimit: { max: 3, timeWindow: '1 minute' }
  });

  t.after(async () => {
    await server.close();
  });

  // 1. Klien eksternal IP A via Cloudflare menghabiskan kuota max=3 lalu mendapat HTTP 429 terstruktur
  for (let i = 0; i < 3; i++) {
    const r = await server.inject({
      method: 'GET',
      url: '/health',
      headers: { 'cf-connecting-ip': '203.0.113.10', 'x-forwarded-for': '203.0.113.10' }
    });
    assert.equal(r.statusCode, 200);
  }

  const exceeded = await server.inject({
    method: 'GET',
    url: '/health',
    headers: { 'cf-connecting-ip': '203.0.113.10', 'x-forwarded-for': '203.0.113.10' }
  });
  assert.equal(exceeded.statusCode, 429);
  assert.equal(Number(exceeded.headers['x-ratelimit-remaining']), 0);
  assert.ok(exceeded.headers['retry-after'] !== undefined);
  const exceededJson = exceeded.json();
  assert.equal(exceededJson.success, false);
  assert.equal(exceededJson.error?.code, 'RATE_LIMIT_EXCEEDED');
  assert.match(exceededJson.error?.message || '', /Terlalu banyak permintaan/);

  // 2. Klien eksternal IP B tetap mendapat HTTP 200 karena bucket dipisah per IP klien
  const otherIp = await server.inject({
    method: 'GET',
    url: '/health',
    headers: { 'cf-connecting-ip': '198.51.100.77', 'x-forwarded-for': '198.51.100.77' }
  });
  assert.equal(otherIp.statusCode, 200);

  // 3. Probe internal QrypScan ke loopback /health (tanpa header cf-connecting-ip / x-forwarded-for)
  // tidak pernah terkena rate limit walaupun dipanggil melebihi batas max=3
  for (let i = 0; i < 6; i++) {
    const localProbe = await server.inject({
      method: 'GET',
      url: '/health',
      remoteAddress: '127.0.0.1'
    });
    assert.equal(localProbe.statusCode, 200);
  }
});
