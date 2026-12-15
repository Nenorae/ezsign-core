'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { ethers } = require('ethers');

const web3Crypto = require('../../shared/web3Crypto');
const mwCrypto = require('../../middleware/src/utils/crypto');

function makeHighSSignature(digest, wallet) {
  const sigObj = ethers.Signature.from(wallet.signingKey.sign(digest));
  const sBig = BigInt(sigObj.s);
  let highS = sBig;
  let flippedV = sigObj.v;
  if (sBig <= web3Crypto.SECP256K1_HALF_ORDER) {
    highS = web3Crypto.SECP256K1_ORDER - sBig;
    flippedV = sigObj.v === 27 ? 28 : 27;
  }
  return ethers.concat([sigObj.r, ethers.toBeHex(highS, 32), ethers.toBeHex(flippedV, 1)]);
}

test('middleware/utils/crypto: generateUserHash deterministik & menolak UUID non-string/kosong', () => {
  const h1 = mwCrypto.generateUserHash('  user-123  ', 'unit-salt');
  const h2 = mwCrypto.generateUserHash('user-123', 'unit-salt');
  const h3 = mwCrypto.generateUserHash('user-456', 'unit-salt');

  assert.match(h1, /^0x[0-9a-f]{64}$/);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.throws(() => mwCrypto.generateUserHash('', 'unit-salt'), TypeError);
  assert.throws(() => mwCrypto.generateUserHash(null, 'unit-salt'), TypeError);
});

test('middleware/utils/crypto: generateSimulatedSignature menghasilkan hex 65-byte dengan v=1b', () => {
  const userHash = mwCrypto.generateUserHash('user-abc', 'unit-salt');
  const sig = mwCrypto.generateSimulatedSignature(userHash, 'unit-salt');
  assert.match(sig, /^0x[0-9a-f]{130}$/);
  assert.equal(sig.slice(-2), '1b');
});

test('shared/web3Crypto: canonicalJsonStringify & computeCanonicalDataHash independen terhadap urutan key', () => {
  const objA = { b: 2, a: 1, nested: { z: true, y: [3, { k: 'v', j: 'w' }] } };
  const objB = { nested: { y: [3, { j: 'w', k: 'v' }], z: true }, a: 1, b: 2 };

  assert.equal(web3Crypto.canonicalJsonStringify(objA), web3Crypto.canonicalJsonStringify(objB));

  const userHash = mwCrypto.generateUserHash('user-canon', 'salt');
  const hA = web3Crypto.computeCanonicalDataHash({
    userHash,
    docType: 'PASPOR',
    timestamp: 1700000000,
    metadata: { b: 2, a: 1, challengeId: 'ignored-transient' }
  });
  const hB = web3Crypto.computeCanonicalDataHash({
    userHash,
    docType: 'PASPOR',
    timestamp: 1700000000,
    metadata: { a: 1, b: 2 }
  });
  assert.equal(hA, hB);
});

test('shared/web3Crypto: parseAndValidateStrictEcdsaSignature menolak 0x, panjang salah, v=0/1/99, r=0, s=0, dan high-s', async () => {
  const wallet = ethers.Wallet.createRandom();
  const domain = web3Crypto.buildEip712Domain({
    chainId: 1337,
    verifyingContract: '0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8'
  });
  const payload = {
    userHash: ethers.keccak256(ethers.toUtf8Bytes('u1')),
    dataHash: ethers.keccak256(ethers.toUtf8Bytes('d1')),
    nonce: '123456',
    expiryTimestamp: Math.floor(Date.now() / 1000) + 600,
    guarantor: '0xFE3B557E8Fb62b89F4916B721be55cEb828dBd73'
  };

  const validSig = await wallet.signTypedData(domain, web3Crypto.EIP712_TYPES, payload);
  const parsed = web3Crypto.parseAndValidateStrictEcdsaSignature(validSig);
  assert.ok(parsed.v === 27 || parsed.v === 28);

  const digest = web3Crypto.computeVerificationDigest({ domain, payload });
  const highSSig = makeHighSSignature(digest, wallet);

  const invalidCases = [
    ['0x', '0x'],
    ['short hex', '0x1234'],
    ['v=0', validSig.slice(0, 130) + '00'],
    ['v=1', validSig.slice(0, 130) + '01'],
    ['v=99', validSig.slice(0, 130) + '63'],
    ['r=0', '0x' + '0'.repeat(64) + validSig.slice(66)],
    ['s=0', validSig.slice(0, 66) + '0'.repeat(64) + validSig.slice(130)],
    ['high-s', highSSig],
    ['random 64 bytes', '0x' + crypto.randomBytes(64).toString('hex')]
  ];

  for (const [label, sig] of invalidCases) {
    assert.throws(
      () => web3Crypto.parseAndValidateStrictEcdsaSignature(sig),
      (err) => err instanceof web3Crypto.Web3SignatureValidationError && err.code === 'VALIDATION_WEB3_SIG_INVALID',
      `Harus menolak signature cacat: ${label}`
    );
  }
});

test('shared/web3Crypto: verifyStrictEip712Signature & verifyStrictEip191Signature memulihkan signer tepat & menolak spoofing', async () => {
  const walletA = ethers.Wallet.createRandom();
  const walletB = ethers.Wallet.createRandom();
  const domain = web3Crypto.buildEip712Domain({
    chainId: 1337,
    verifyingContract: '0x2E1f232a9439C3D459FcEca0BeEf13acc8259Dd8'
  });
  const payload = {
    userHash: ethers.keccak256(ethers.toUtf8Bytes('u2')),
    dataHash: ethers.keccak256(ethers.toUtf8Bytes('d2')),
    nonce: '999999',
    expiryTimestamp: Math.floor(Date.now() / 1000) + 600,
    guarantor: '0xFE3B557E8Fb62b89F4916B721be55cEb828dBd73'
  };

  const eip712Sig = await walletA.signTypedData(domain, web3Crypto.EIP712_TYPES, payload);
  const res712 = web3Crypto.verifyStrictEip712Signature({
    domain,
    payload,
    signature: eip712Sig,
    expectedWallet: walletA.address
  });
  assert.equal(res712.recovered.toLowerCase(), walletA.address.toLowerCase());

  assert.throws(
    () =>
      web3Crypto.verifyStrictEip712Signature({
        domain,
        payload,
        signature: eip712Sig,
        expectedWallet: walletB.address
      }),
    (err) => err.code === 'VALIDATION_WEB3_SIGNER_MISMATCH' && err.statusCode === 401
  );

  const msg = web3Crypto.canonicalJsonStringify({ uuid: 'u2', action: 'consent' });
  const eip191Sig = await walletA.signMessage(msg);
  const recovered191 = web3Crypto.verifyStrictEip191Signature({
    message: msg,
    signature: eip191Sig,
    expectedWallet: walletA.address
  });
  assert.equal(recovered191.toLowerCase(), walletA.address.toLowerCase());

  assert.throws(
    () =>
      web3Crypto.verifyStrictEip191Signature({
        message: msg,
        signature: eip191Sig,
        expectedWallet: walletB.address
      }),
    (err) => err.code === 'VALIDATION_WEB3_SIGNER_MISMATCH' && err.statusCode === 401
  );
});

test('shared/web3Crypto: extractClaimedWallet memprioritaskan payload lalu metadata.actorWallet', () => {
  const w1 = ethers.Wallet.createRandom().address;
  const w2 = ethers.Wallet.createRandom().address;

  assert.equal(web3Crypto.extractClaimedWallet({ walletAddress: w1, metadata: { actorWallet: w2 } }), w1);
  assert.equal(web3Crypto.extractClaimedWallet({ metadata: { actorWallet: w2 } }), w2);
  assert.equal(web3Crypto.extractClaimedWallet({ walletAddress: 'invalid' }), null);
});
