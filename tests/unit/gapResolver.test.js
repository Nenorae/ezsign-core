'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const gapResolver = require('../../tx-worker/src/jobs/gapResolver');
const besuService = require('../../tx-worker/src/services/besu');
const redisService = require('../../tx-worker/src/services/redis');
const vaultService = require('../../tx-worker/src/services/vault');

test('GapResolver: TIDAK menyuntikkan empty tx saat antrean mempool berurutan sehat (pendingNonce >= redisNonce)', async (t) => {
  const origGetTxCount = besuService.getTransactionCount;
  const origGetPool = besuService.getTxPoolStatusForAddress;
  const origGetNonce = redisService.getNonce;
  const origSetNonce = redisService.setNonce;
  const origSignTx = vaultService.signTransaction;
  const origSendRaw = besuService.sendRawTransaction;

  let signCalls = 0;
  let sendCalls = 0;
  let setCalls = 0;

  t.after(() => {
    besuService.getTransactionCount = origGetTxCount;
    besuService.getTxPoolStatusForAddress = origGetPool;
    redisService.getNonce = origGetNonce;
    redisService.setNonce = origSetNonce;
    vaultService.signTransaction = origSignTx;
    besuService.sendRawTransaction = origSendRaw;
    gapResolver.suspectGaps.clear();
  });

  besuService.getTransactionCount = async (_addr, tag) => (tag === 'pending' ? 300 : 200);
  besuService.getTxPoolStatusForAddress = async () => null;
  redisService.getNonce = async () => 300;
  redisService.setNonce = async () => { setCalls++; };
  vaultService.signTransaction = async () => { signCalls++; return '0x'; };
  besuService.sendRawTransaction = async () => { sendCalls++; return '0x'; };

  const res = await gapResolver.checkAndResolve('0xc6F1bd16BbCd115416B1d1Bfe117e0657eb9d6Af', 5);
  assert.equal(res.resolved, false);
  assert.equal(res.action, 'mempool_healthy_backlog');
  assert.equal(signCalls, 0);
  assert.equal(sendCalls, 0);
  assert.equal(setCalls, 0);
});

test('GapResolver: melakukan resync_drift saat pendingNonce === rpcNonce dan mempool kosong', async (t) => {
  const origGetTxCount = besuService.getTransactionCount;
  const origGetPool = besuService.getTxPoolStatusForAddress;
  const origGetNonce = redisService.getNonce;
  const origSetNonce = redisService.setNonce;

  let savedNonce = null;
  t.after(() => {
    besuService.getTransactionCount = origGetTxCount;
    besuService.getTxPoolStatusForAddress = origGetPool;
    redisService.getNonce = origGetNonce;
    redisService.setNonce = origSetNonce;
    gapResolver.suspectGaps.clear();
  });

  besuService.getTransactionCount = async (_addr, tag) => (tag === 'pending' ? 125 : 125);
  besuService.getTxPoolStatusForAddress = async () => null;
  redisService.getNonce = async () => 132;
  redisService.setNonce = async (_addr, val) => { savedNonce = val; };

  const res = await gapResolver.checkAndResolve('0x4eeDAE5A93aB51B1D6e83da585C4575060b8ba50', 5);
  assert.equal(res.resolved, true);
  assert.equal(res.action, 'resync_drift');
  assert.equal(savedNonce, 125);
});

test('GapResolver: hanya menyuntikkan empty tx pada missingNonce = pendingNonce (bukan rpcNonce) setelah konfirmasi txpool queued gap', async (t) => {
  const origGetTxCount = besuService.getTransactionCount;
  const origGetPool = besuService.getTxPoolStatusForAddress;
  const origGetNonce = redisService.getNonce;
  const origSignTx = vaultService.signTransaction;
  const origSendRaw = besuService.sendRawTransaction;

  let injectedNonce = null;
  t.after(() => {
    besuService.getTransactionCount = origGetTxCount;
    besuService.getTxPoolStatusForAddress = origGetPool;
    redisService.getNonce = origGetNonce;
    vaultService.signTransaction = origSignTx;
    besuService.sendRawTransaction = origSendRaw;
    gapResolver.suspectGaps.clear();
  });

  // Nonce 200..204 sehat di pending, nonce 205 hilang, nonce 206..215 terparkir di queued
  besuService.getTransactionCount = async (_addr, tag) => (tag === 'pending' ? 205 : 200);
  besuService.getTxPoolStatusForAddress = async () => ({
    supported: true,
    method: 'txpool_content',
    pendingNonces: new Set([200, 201, 202, 203, 204]),
    queuedNonces: new Set([206, 207, 208])
  });
  redisService.getNonce = async () => 215;
  vaultService.signTransaction = async (_addr, tx) => {
    injectedNonce = tx.nonce;
    return '0xsigned';
  };
  besuService.sendRawTransaction = async () => '0x' + 'aa'.repeat(32);

  const res = await gapResolver.checkAndResolve('0x3e9BF40de1006B6CC74342Bc53C2be8371622364', 5);
  assert.equal(res.resolved, true);
  assert.equal(res.action, 'inject_empty_tx');
  assert.equal(res.missingNonce, 205);
  assert.equal(injectedNonce, 205);
});
