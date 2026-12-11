#!/usr/bin/env node
'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const { ethers } = require('ethers');
const {
  CONFIG,
  web3Crypto,
  TestReporter,
  httpJson,
  makeDbPool,
  waitForCondition,
  sleep,
  getQueueMessageCounts,
  drainQueueMessages,
  publishDirectToQueue,
  checkNonceDrift,
  makeMalleableHighSSignature,
  requestChallengeAndSign
} = require('./_common');

async function main() {
  const reporter = new TestReporter(
    'FASE_1_02_BRUTAL_WEB3_CRYPTO_ATTACKS',
    path.join(__dirname, 'results/02_brutal_web3_crypto_attacks.json')
  );
  const db = makeDbPool();

  try {
    console.log('=== [02] BRUTAL WEB3 CRYPTOGRAPHIC ATTACKS (8 VEKTOR + INJEKSI LANGSUNG QUEUE) ===');
    const ts = Date.now();

    // Bersihkan sisa DLQ agar pengukuran delta akurat
    const preClearedDlq = await drainQueueMessages(CONFIG.web3Dlq);
    if (preClearedDlq.length > 0) {
      console.log(`  [Info] Membersihkan ${preClearedDlq.length} pesan sisa lama di ${CONFIG.web3Dlq}.`);
    }

    const walletA = ethers.Wallet.createRandom();
    const walletB = ethers.Wallet.createRandom();
    const baseUrl = CONFIG.middlewareUrl;

    // Helper kirim request Web3 ke middleware
    const sendVerify = async (body, corrId, headers = {}) =>
      httpJson(`${baseUrl}/api/v1/verify-identity`, {
        method: 'POST',
        headers: { 'x-correlation-id': corrId, ...headers },
        body
      });

    // Helper challenge tanpa sign
    const getChallenge = async (wallet, uuid, opts = {}) => {
      const res = await httpJson(`${baseUrl}/api/v1/web3/challenge`, {
        method: 'POST',
        body: {
          uuid,
          walletAddress: wallet.address,
          docType: opts.docType || 'KTP',
          metadata: opts.metadata || { src: 'attack-suite' },
          timestamp: opts.timestamp || Math.floor(Date.now() / 1000),
          ttlSeconds: opts.ttlSeconds ?? 300
        }
      });
      if (res.status !== 200) throw new Error(`Challenge gagal: ${res.status} ${res.rawText}`);
      return res.body.data;
    };

    // ------------------------------------------------------------------------
    // VEKTOR 1: signature: "0x" / kosong
    // ------------------------------------------------------------------------
    const ch1 = await getChallenge(walletA, `w3-atk1-${ts}`);
    const r1a = await sendVerify(
      {
        uuid: `w3-atk1-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: '0x',
        challengeId: ch1.challengeId,
        nonce: ch1.nonce,
        expiryTimestamp: ch1.expiryTimestamp,
        docType: ch1.docType,
        timestamp: ch1.timestamp,
        metadata: { src: 'attack-suite' }
      },
      `p1-atk1a-${ts}`
    );
    const r1b = await sendVerify(
      {
        uuid: `w3-atk1-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: '',
        challengeId: ch1.challengeId,
        nonce: ch1.nonce
      },
      `p1-atk1b-${ts}`
    );
    reporter.check(
      r1a.status >= 400 && r1a.status < 500 && r1b.status >= 400 && r1b.status < 500,
      'Vektor 1: signature "0x" dan kosong ditolak HTTP 4xx',
      `r1a=${r1a.status} (${r1a.body?.error?.code}), r1b=${r1b.status}`
    );

    // ------------------------------------------------------------------------
    // VEKTOR 2: Random 65-byte garbage
    // ------------------------------------------------------------------------
    const randomGarbage = '0x' + crypto.randomBytes(65).toString('hex');
    const validFormatGarbage =
      '0x' +
      crypto.randomBytes(32).toString('hex') +
      '0'.repeat(16) +
      crypto.randomBytes(24).toString('hex') +
      '1b';
    const r2a = await sendVerify(
      {
        uuid: `w3-atk1-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: randomGarbage,
        challengeId: ch1.challengeId,
        nonce: ch1.nonce,
        expiryTimestamp: ch1.expiryTimestamp,
        docType: ch1.docType,
        timestamp: ch1.timestamp,
        metadata: { src: 'attack-suite' }
      },
      `p1-atk2a-${ts}`
    );
    const r2b = await sendVerify(
      {
        uuid: `w3-atk1-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: validFormatGarbage,
        challengeId: ch1.challengeId,
        nonce: ch1.nonce,
        expiryTimestamp: ch1.expiryTimestamp,
        docType: ch1.docType,
        timestamp: ch1.timestamp,
        metadata: { src: 'attack-suite' }
      },
      `p1-atk2b-${ts}`
    );
    reporter.check(
      r2a.status >= 400 && r2a.status < 500 && r2b.status >= 400 && r2b.status < 500,
      'Vektor 2: Random 65-byte garbage ditolak HTTP 4xx',
      `r2a=${r2a.status}, r2b=${r2b.status} (${r2b.body?.error?.code})`
    );

    // ------------------------------------------------------------------------
    // VEKTOR 3: Signer Spoofing (Wallet B signs challenge issued for Wallet A)
    // ------------------------------------------------------------------------
    const ch3 = await getChallenge(walletA, `w3-atk3-${ts}`);
    const spoofSigB = await walletB.signTypedData(ch3.domain, ch3.types, ch3.message);
    const r3 = await sendVerify(
      {
        uuid: `w3-atk3-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: spoofSigB,
        challengeId: ch3.challengeId,
        nonce: ch3.nonce,
        expiryTimestamp: ch3.expiryTimestamp,
        docType: ch3.docType,
        timestamp: ch3.timestamp,
        metadata: { src: 'attack-suite' }
      },
      `p1-atk3-${ts}`
    );
    reporter.check(
      r3.status === 401 && r3.body?.error?.code === 'VALIDATION_WEB3_SIGNER_MISMATCH',
      'Vektor 3: Signer Spoofing (dompet B tanda tangani klaim dompet A) ditolak HTTP 401',
      `status=${r3.status}, code=${r3.body?.error?.code}`
    );

    // ------------------------------------------------------------------------
    // VEKTOR 4: High-S Malleability (s > SECP256K1_HALF_ORDER)
    // ------------------------------------------------------------------------
    const ch4 = await getChallenge(walletA, `w3-atk4-${ts}`);
    const highSSig = makeMalleableHighSSignature(ch4.digest, walletA);
    const highSScalar = BigInt('0x' + highSSig.slice(66, 130));
    const isActuallyHighS = highSScalar > web3Crypto.SECP256K1_HALF_ORDER;
    const r4 = await sendVerify(
      {
        uuid: `w3-atk4-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: highSSig,
        challengeId: ch4.challengeId,
        nonce: ch4.nonce,
        expiryTimestamp: ch4.expiryTimestamp,
        docType: ch4.docType,
        timestamp: ch4.timestamp,
        metadata: { src: 'attack-suite' }
      },
      `p1-atk4-${ts}`
    );
    reporter.check(
      isActuallyHighS &&
        r4.status === 400 &&
        r4.body?.error?.code === 'VALIDATION_WEB3_SIG_INVALID',
      'Vektor 4: High-S Malleability (s > SECP256K1_HALF_ORDER) ditolak EIP-2 low-s check HTTP 400',
      `isHighS=${isActuallyHighS}, status=${r4.status}, code=${r4.body?.error?.code}`
    );

    // ------------------------------------------------------------------------
    // VEKTOR 5: v invalid (0, 1, 99) & r = 0
    // ------------------------------------------------------------------------
    const ch5 = await getChallenge(walletA, `w3-atk5-${ts}`);
    const realSig5 = await walletA.signTypedData(ch5.domain, ch5.types, ch5.message);
    const sigV0 = realSig5.slice(0, 130) + '00';
    const sigV1 = realSig5.slice(0, 130) + '01';
    const sigV99 = realSig5.slice(0, 130) + '63';
    const sigR0 = '0x' + '0'.repeat(64) + realSig5.slice(66);

    const v5Results = [];
    for (const [label, sig] of [
      ['v=0', sigV0],
      ['v=1', sigV1],
      ['v=99', sigV99],
      ['r=0', sigR0]
    ]) {
      const res = await sendVerify(
        {
          uuid: `w3-atk5-${ts}`,
          client_type: 'web3',
          walletAddress: walletA.address,
          signature: sig,
          challengeId: ch5.challengeId,
          nonce: ch5.nonce,
          expiryTimestamp: ch5.expiryTimestamp,
          docType: ch5.docType,
          timestamp: ch5.timestamp,
          metadata: { src: 'attack-suite' }
        },
        `p1-atk5-${label}-${ts}`
      );
      v5Results.push({ label, status: res.status, code: res.body?.error?.code });
    }
    reporter.check(
      v5Results.every((x) => x.status === 400 && x.code === 'VALIDATION_WEB3_SIG_INVALID'),
      'Vektor 5: v invalid (0/1/99) dan r=0 semua ditolak HTTP 400 VALIDATION_WEB3_SIG_INVALID',
      JSON.stringify(v5Results)
    );

    // ------------------------------------------------------------------------
    // VEKTOR 6: Payload Tampering (ubah docType & metadata pasca-sign)
    // ------------------------------------------------------------------------
    const { ch: ch6, signature: sig6 } = await requestChallengeAndSign({
      baseUrl,
      wallet: walletA,
      uuid: `w3-atk6-${ts}`,
      docType: 'KTP',
      metadata: { src: 'attack-suite', amount: 100 }
    });
    const r6a = await sendVerify(
      {
        uuid: `w3-atk6-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: sig6,
        challengeId: ch6.challengeId,
        nonce: ch6.nonce,
        expiryTimestamp: ch6.expiryTimestamp,
        docType: 'PASPOR',
        timestamp: ch6.timestamp,
        metadata: { src: 'attack-suite', amount: 100 }
      },
      `p1-atk6a-${ts}`
    );
    const r6b = await sendVerify(
      {
        uuid: `w3-atk6-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: sig6,
        challengeId: ch6.challengeId,
        nonce: ch6.nonce,
        expiryTimestamp: ch6.expiryTimestamp,
        docType: 'KTP',
        timestamp: ch6.timestamp,
        metadata: { src: 'attack-suite', amount: 9999999 }
      },
      `p1-atk6b-${ts}`
    );
    reporter.check(
      r6a.status === 400 &&
        r6a.body?.error?.code === 'VALIDATION_WEB3_PAYLOAD_TAMPERED' &&
        r6b.status === 400 &&
        r6b.body?.error?.code === 'VALIDATION_WEB3_PAYLOAD_TAMPERED',
      'Vektor 6: Payload Tampering (docType & metadata dimodifikasi pasca-sign) ditolak HTTP 400',
      `r6a=${r6a.status}/${r6a.body?.error?.code}, r6b=${r6b.status}/${r6b.body?.error?.code}`
    );

    // ------------------------------------------------------------------------
    // VEKTOR 7: Replay Attack (kirim ulang signature & nonce challenge yang sama 5x)
    // ------------------------------------------------------------------------
    const { ch: ch7, signature: sig7 } = await requestChallengeAndSign({
      baseUrl,
      wallet: walletA,
      uuid: `w3-atk7-${ts}`,
      docType: 'KTP',
      metadata: { src: 'replay-test' }
    });
    const replayPayloads = Array.from({ length: 5 }, (_, idx) => ({
      corrId: `p1-atk7-${idx}-${ts}`,
      body: {
        uuid: `w3-atk7-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: sig7,
        challengeId: ch7.challengeId,
        nonce: ch7.nonce,
        expiryTimestamp: ch7.expiryTimestamp,
        dataHash: ch7.dataHash,
        docType: 'KTP',
        timestamp: ch7.timestamp,
        metadata: { src: 'replay-test' }
      }
    }));
    const replayResponses = await Promise.all(
      replayPayloads.map((p, i) =>
        sendVerify(p.body, p.corrId, { 'Idempotency-Key': `replay-idem-${ts}-${i}` })
      )
    );
    const replay202 = replayResponses.filter((r) => r.status === 202).length;
    const replay401 = replayResponses.filter((r) => r.status === 401).length;
    reporter.check(
      replay202 === 1 && replay401 === 4,
      'Vektor 7: Replay Attack 5x paralel hanya meloloskan 1 request dan menolak 4 sisanya HTTP 401',
      `202=${replay202}, 401=${replay401}, statuses=${replayResponses.map((r) => r.status).join(',')}`
    );

    // ------------------------------------------------------------------------
    // VEKTOR 8: Expired Challenge / Timestamp
    // ------------------------------------------------------------------------
    const { ch: ch8, signature: sig8 } = await requestChallengeAndSign({
      baseUrl,
      wallet: walletA,
      uuid: `w3-atk8-${ts}`,
      docType: 'KTP',
      metadata: { src: 'expiry-test' },
      ttlSeconds: 1
    });
    await sleep(2200);
    const r8 = await sendVerify(
      {
        uuid: `w3-atk8-${ts}`,
        client_type: 'web3',
        walletAddress: walletA.address,
        signature: sig8,
        challengeId: ch8.challengeId,
        nonce: ch8.nonce,
        expiryTimestamp: ch8.expiryTimestamp,
        dataHash: ch8.dataHash,
        docType: 'KTP',
        timestamp: ch8.timestamp,
        metadata: { src: 'expiry-test' }
      },
      `p1-atk8-${ts}`
    );
    reporter.check(
      r8.status === 401 && r8.body?.error?.code === 'VALIDATION_WEB3_CHALLENGE_EXPIRED',
      'Vektor 8: Expired Challenge ditolak HTTP 401 VALIDATION_WEB3_CHALLENGE_EXPIRED',
      `status=${r8.status}, code=${r8.body?.error?.code}`
    );

    // ------------------------------------------------------------------------
    // INJEKSI LANGSUNG KE web3_ready_queue (Uji TX-Worker tanpa Middleware)
    // ------------------------------------------------------------------------
    console.log('\n--- Injeksi Langsung Payload Web3 Cacat ke web3_ready_queue (Zero Fallback Web2) ---');
    const nowSec = Math.floor(Date.now() / 1000);
    const domain = web3Crypto.buildEip712Domain({
      name: CONFIG.contractName,
      version: CONFIG.contractVersion,
      chainId: CONFIG.chainId,
      verifyingContract: CONFIG.smartContractAddress
    });

    const poisonSpecs = [];

    // P1: signature: "0x"
    {
      const corrId = `p1-qpoison-0x-${ts}`;
      const uHash = ethers.keccak256(ethers.toUtf8Bytes(corrId));
      const dHash = web3Crypto.computeCanonicalDataHash({ userHash: uHash, docType: 'KTP', timestamp: nowSec, metadata: {} });
      poisonSpecs.push({
        label: 'DirectQueue signature=0x',
        corrId,
        payload: {
          userHash: uHash,
          docType: 'KTP',
          timestamp: nowSec,
          metadata: {},
          correlationId: corrId,
          clientType: 'web3',
          walletAddress: walletA.address,
          signature: '0x',
          dataHash: dHash,
          dataHashMode: 'canonical',
          nonce: '991001' + String(ts % 10000),
          expiryTimestamp: nowSec + 600,
          guarantor: CONFIG.guarantorAddress
        }
      });
    }

    // P2: Signer Spoofing di antrean langsung
    {
      const corrId = `p1-qpoison-spoof-${ts}`;
      const uHash = ethers.keccak256(ethers.toUtf8Bytes(corrId));
      const dHash = web3Crypto.computeCanonicalDataHash({ userHash: uHash, docType: 'KTP', timestamp: nowSec, metadata: {} });
      const nonce = '991002' + String(ts % 10000);
      const exp = nowSec + 600;
      const sigB = await walletB.signTypedData(domain, web3Crypto.EIP712_TYPES, {
        userHash: uHash,
        dataHash: dHash,
        nonce,
        expiryTimestamp: exp,
        guarantor: CONFIG.guarantorAddress
      });
      poisonSpecs.push({
        label: 'DirectQueue signer spoofing',
        corrId,
        payload: {
          userHash: uHash,
          docType: 'KTP',
          timestamp: nowSec,
          metadata: {},
          correlationId: corrId,
          clientType: 'web3',
          walletAddress: walletA.address,
          signature: sigB,
          dataHash: dHash,
          dataHashMode: 'canonical',
          nonce,
          expiryTimestamp: exp,
          guarantor: CONFIG.guarantorAddress
        }
      });
    }

    // P3: High-S Malleability langsung ke antrean
    {
      const corrId = `p1-qpoison-highs-${ts}`;
      const uHash = ethers.keccak256(ethers.toUtf8Bytes(corrId));
      const dHash = web3Crypto.computeCanonicalDataHash({ userHash: uHash, docType: 'KTP', timestamp: nowSec, metadata: {} });
      const nonce = '991003' + String(ts % 10000);
      const exp = nowSec + 600;
      const digest = web3Crypto.computeVerificationDigest({
        domain,
        payload: { userHash: uHash, dataHash: dHash, nonce, expiryTimestamp: exp, guarantor: CONFIG.guarantorAddress }
      });
      const highSSigDirect = makeMalleableHighSSignature(digest, walletA);
      poisonSpecs.push({
        label: 'DirectQueue High-S malleability',
        corrId,
        payload: {
          userHash: uHash,
          docType: 'KTP',
          timestamp: nowSec,
          metadata: {},
          correlationId: corrId,
          clientType: 'web3',
          walletAddress: walletA.address,
          signature: highSSigDirect,
          dataHash: dHash,
          dataHashMode: 'canonical',
          nonce,
          expiryTimestamp: exp,
          guarantor: CONFIG.guarantorAddress
        }
      });
    }

    // P4: Expired timestamp langsung ke antrean
    {
      const corrId = `p1-qpoison-expired-${ts}`;
      const uHash = ethers.keccak256(ethers.toUtf8Bytes(corrId));
      const dHash = web3Crypto.computeCanonicalDataHash({ userHash: uHash, docType: 'KTP', timestamp: nowSec, metadata: {} });
      const nonce = '991004' + String(ts % 10000);
      const exp = nowSec - 60;
      const sigExp = await walletA.signTypedData(domain, web3Crypto.EIP712_TYPES, {
        userHash: uHash,
        dataHash: dHash,
        nonce,
        expiryTimestamp: exp,
        guarantor: CONFIG.guarantorAddress
      });
      poisonSpecs.push({
        label: 'DirectQueue expired expiryTimestamp',
        corrId,
        payload: {
          userHash: uHash,
          docType: 'KTP',
          timestamp: nowSec,
          metadata: {},
          correlationId: corrId,
          clientType: 'web3',
          walletAddress: walletA.address,
          signature: sigExp,
          dataHash: dHash,
          dataHashMode: 'canonical',
          nonce,
          expiryTimestamp: exp,
          guarantor: CONFIG.guarantorAddress
        }
      });
    }

    // Seed row QUEUED di ezsign.audit_log_cache agar updateStatusFailed oleh TX-Worker tercatat
    for (const p of poisonSpecs) {
      await db.query(
        `INSERT INTO ezsign.audit_log_cache (user_hash, correlation_id, status, client_type, target_queue)
         VALUES ($1, $2, 'QUEUED', 'web3', $3)
         ON CONFLICT (correlation_id) DO NOTHING`,
        [p.payload.userHash, p.corrId, CONFIG.web3Queue]
      );
      await publishDirectToQueue(CONFIG.web3Queue, p.payload, {
        correlationId: p.corrId,
        headers: { correlationId: p.corrId, clientType: 'web3' }
      });
    }

    const allFailedInDb = await waitForCondition(async () => {
      const r = await db.query(
        `SELECT correlation_id, status, error_stage, tx_hash, error_message
         FROM ezsign.audit_log_cache WHERE correlation_id = ANY($1::text[])`,
        [poisonSpecs.map((x) => x.corrId)]
      );
      if (r.rowCount < poisonSpecs.length) return null;
      return r.rows.every((row) => row.status === 'FAILED') ? r.rows : null;
    }, 20000, 300);

    reporter.check(
      Boolean(allFailedInDb) &&
        allFailedInDb.every((row) => row.status === 'FAILED' && row.error_stage === 'WORKER_ABI_ENCODE' && !row.tx_hash),
      'DirectQueue: Seluruh 4 payload Web3 racun ditolak TX-Worker (FAILED, WORKER_ABI_ENCODE, txHash=null, nol fallback Web2)',
      allFailedInDb ? JSON.stringify(allFailedInDb.map((r) => ({ id: r.correlation_id, stage: r.error_stage }))) : 'tidak semua FAILED'
    );

    await sleep(500);
    const dlqCounts = await getQueueMessageCounts([CONFIG.web3Queue, CONFIG.web3Dlq]);
    const dlqMsgs = await drainQueueMessages(CONFIG.web3Dlq);
    const foundPoisonCorrIds = new Set(dlqMsgs.map((m) => m.correlationId));
    const allPoisonInDlq = poisonSpecs.every((p) => foundPoisonCorrIds.has(p.corrId));

    reporter.check(
      dlqCounts[CONFIG.web3Queue] === 0 && allPoisonInDlq && dlqMsgs.length >= poisonSpecs.length,
      `DirectQueue: Semua ${poisonSpecs.length} payload racun masuk ${CONFIG.web3Dlq} tanpa fallback Web2`,
      `web3_ready_queue=${dlqCounts[CONFIG.web3Queue]}, dlqCount=${dlqMsgs.length}`
    );

    const drift = await checkNonceDrift();
    reporter.check(drift.inSync && drift.totalDrift === 0, 'Zero Nonce Drift di seluruh 10 wallet pool pasca serangan', `totalDrift=${drift.totalDrift}`);

    // Wait for the 1 valid tx from Replay Vector 7 to also confirm cleanly
    const validReplayCorr = replayResponses
      .map((r, i) => (r.status === 202 ? replayPayloads[i].corrId : null))
      .find(Boolean);
    if (validReplayCorr) {
      const replayConfirmed = await waitForCondition(async () => {
        const r = await db.query(`SELECT status, tx_hash FROM ezsign.audit_log_cache WHERE correlation_id = $1`, [validReplayCorr]);
        return r.rows[0]?.status === 'CONFIRMED' ? r.rows[0] : null;
      }, 25000, 500);
      reporter.check(Boolean(replayConfirmed), 'Transaksi sah tunggal dari uji replay tetap terkonfirmasi on-chain', JSON.stringify(replayConfirmed));
    }

    reporter.setMetric('attackVectorsPassed', reporter.checks.filter((c) => c.passed).length);
  } finally {
    await db.end();
  }

  const summary = reporter.summarize();
  process.exit(summary.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL 02]', err);
  process.exit(1);
});
