'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const piiGuard = require('../../shared/piiGuard');

test('piiGuard: menolak seluruh key PII sensitif secara case-insensitive termasuk nested object dan array', () => {
  const badPayloads = [
    { nik: '3275998877660002' },
    { fullName: 'Budi Santoso' },
    { full_name: 'Siti Aminah' },
    { identityNumber: '3201001122334455' },
    { passport_number: 'A1234567' },
    { no_ktp: '3201' },
    { dob: '1990-01-01' },
    { dateOfBirth: '1990-01-01' },
    { address: 'Jl. Raya Kuta No. 1' },
    { phone: '+628123456789' },
    { email: 'turis@example.com' },
    { nested: { deep: { NIK: '1234' } } },
    { items: [{ ok: 1 }, { FullName: 'Nested Array PII' }] }
  ];

  for (const payload of badPayloads) {
    assert.throws(
      () => piiGuard.assertNoPiiInMetadata(payload),
      (err) =>
        err instanceof piiGuard.PiiValidationError &&
        err.statusCode === 400 &&
        err.code === 'VALIDATION_PII_FORBIDDEN',
      `Harus menolak payload: ${JSON.stringify(payload)}`
    );
  }
});

test('piiGuard: menolak nilai string berisi pola 16-digit NIK meskipun nama key netral', () => {
  assert.throws(
    () => piiGuard.assertNoPiiInMetadata({ note: 'Pemegang 3275998877660002 terdaftar' }),
    (err) => err.code === 'VALIDATION_PII_FORBIDDEN' && err.reason === 'STRING_CONTAINS_16_DIGIT_NIK'
  );
});

test('piiGuard: mengizinkan seluruh key metadata resmi Qrypta & nilai hex 0x', () => {
  const validQryptaMetadata = {
    actor: 'did:btid:BTID-2026-1234-5678',
    actorWallet: '0x4eeDAE5A93aB51B1D6e83da585C4575060b8ba50',
    actorRef: 'BTID-2026-1234-5678',
    walletAddress: '0x4eeDAE5A93aB51B1D6e83da585C4575060b8ba50',
    org: 'Bali Coffee House - Canggu',
    role: 'Tourist',
    action: 'Identity shared with merchant',
    purpose: 'cafe_checkin',
    record: 'sess-1765000000000',
    result: 'Approved',
    sharedAttributesCount: 3,
    attributeKeys: ['name', 'nationality', 'id_validity'],
    canonicalDigest: '0x' + '1'.repeat(64),
    txHash: '0x' + '9'.repeat(64),
    auditRef: 'AUD-12345',
    zone: 'external',
    flow: 'web3',
    idx: 0,
    test: 'idem-10x',
    liveness: { mode: 'SIMULATED', verified: false }
  };

  assert.doesNotThrow(() => piiGuard.assertNoPiiInMetadata(validQryptaMetadata));
  assert.doesNotThrow(() => piiGuard.assertNoPiiInMetadata(undefined));
  assert.doesNotThrow(() => piiGuard.assertNoPiiInMetadata(null));
});
