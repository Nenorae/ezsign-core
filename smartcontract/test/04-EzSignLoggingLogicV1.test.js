/**
 * @title Test — EzSignLoggingLogicV1 (Core Integration)
 * @notice Test integrasi penuh: recordVerification, batch, revocation,
 *         EIP-712 signature, CEI pattern, cross-contract atomicity
 */

const { expect } = require("chai");
const hre = require("hardhat");
const { ethers } = hre;
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const {
  deployFullSystem,
  signPayload,
  makePayload,
  computeAuditId,
  NonceDomain,
  AuditStatus,
} = require("./helpers");

describe("EzSignLoggingLogicV1 — Core Integration", function () {
  let sys; // full system object

  beforeEach(async function () {
    sys = await deployFullSystem();
  });

  // ══════════════════════════════════════════════════════════════
  // INITIALIZATION & PROXY
  // ══════════════════════════════════════════════════════════════

  describe("Initialization", function () {
    it("harus ter-initialize dengan benar via proxy", async function () {
      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      expect(await proxyLogic.CONTRACT_VERSION()).to.equal("1.0.0");
      expect(await proxyLogic.maxBatchSize()).to.equal(sys.MAX_BATCH);
      expect(await proxyLogic.totalAuditsRecorded()).to.equal(0);
      expect(await proxyLogic.timestampFrozen()).to.be.false;
    });

    it("harus revert double initialize", async function () {
      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(proxyLogic.initialize(10)).to.be.reverted;
    });

    it("immutable dependencies harus mengarah ke modul yang benar", async function () {
      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      expect(await proxyLogic.nonceRegistry()).to.equal(await sys.nr.getAddress());
      expect(await proxyLogic.accessControl()).to.equal(await sys.acm.getAddress());
      expect(await proxyLogic.auditLedger()).to.equal(await sys.arl.getAddress());
    });
  });

  // ══════════════════════════════════════════════════════════════
  // RECORD VERIFICATION (SINGLE)
  // ══════════════════════════════════════════════════════════════

  describe("Record Verification (Single)", function () {
    it("harus bisa record verifikasi dengan signature valid", async function () {
      const payload = await makePayload({ guarantor: sys.guarantor1.address });

      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);

      const tx = await proxyLogic.recordVerification(payload, clientSig, guarantorSig);
      const receipt = await tx.wait();

      // Harus emit LogSaved
      const logSavedEvent = receipt.logs.find((log) => {
        try {
          return proxyLogic.interface.parseLog(log)?.name === "LogSaved";
        } catch {
          return false;
        }
      });
      expect(logSavedEvent).to.not.be.undefined;

      // Verifikasi state
      expect(await proxyLogic.totalAuditsRecorded()).to.equal(1);

      // Nonce harus terpakai
      expect(
        await sys.nr.isNonceUsed(payload.userHash, NonceDomain.VERIFICATION, payload.nonce)
      ).to.be.true;

      // Audit record harus ada di ledger
      const auditId = computeAuditId(
        payload.userHash,
        payload.dataHash,
        payload.nonce,
        sys.chainId
      );
      expect(await sys.arl.getStatus(auditId)).to.equal(AuditStatus.ACTIVE_VALID);
    });

    it("harus revert jika bukan worker", async function () {
      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.attacker);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, guarantorSig)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_NotWorker");
    });

    it("harus revert jika timestamp expired", async function () {
      // Buat payload dengan expiry di masa lalu
      const latestBlock = await ethers.provider.getBlock("latest");
      const payload = await makePayload({
        guarantor: sys.guarantor1.address,
        expiryTimestamp: latestBlock.timestamp - 3600, // 1 jam yang lalu
      });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, guarantorSig)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_ExpiredTimestamp");
    });

    it("harus revert jika expiry terlalu jauh ke depan (>7 hari)", async function () {
      const latestBlock = await ethers.provider.getBlock("latest");
      const payload = await makePayload({
        guarantor: sys.guarantor1.address,
        expiryTimestamp: latestBlock.timestamp + 8 * 24 * 60 * 60, // +8 hari
      });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, guarantorSig)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_InvalidExpiryWindow");
    });

    it("harus revert jika guarantor tidak terdaftar", async function () {
      const payload = await makePayload({ guarantor: sys.attacker.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.attacker, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, guarantorSig)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_InvalidSignature");
    });

    it("harus revert pada nonce replay (anti-replay)", async function () {
      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await proxyLogic.recordVerification(payload, clientSig, guarantorSig);

      // Coba replay — harus revert
      await expect(
        proxyLogic.recordVerification(payload, clientSig, guarantorSig)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_DuplicateAuditId");
    });

    it("harus revert jika guarantor signature tidak cocok", async function () {
      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const badGuarantorSig = await signPayload(sys.user2, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, badGuarantorSig)
      ).to.be.reverted; // SV_SignatureMismatch
    });

    it("harus revert jika userHash zero", async function () {
      const payload = await makePayload({
        guarantor: sys.guarantor1.address,
        userHash: ethers.ZeroHash,
      });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, guarantorSig)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_ZeroHash");
    });

    it("harus revert jika dataHash zero", async function () {
      const payload = await makePayload({
        guarantor: sys.guarantor1.address,
        dataHash: ethers.ZeroHash,
      });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, guarantorSig)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_ZeroHash");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // RECORD VERIFICATION (BATCH)
  // ══════════════════════════════════════════════════════════════

  describe("Record Verification (Batch)", function () {
    it("harus bisa batch record 5 verifikasi", async function () {
      const payloads = [];
      const clientSigs = [];
      const guarantorSigs = [];

      for (let i = 1; i <= 5; i++) {
        const p = await makePayload({
          guarantor: sys.guarantor1.address,
          nonce: i,
          userHash: ethers.keccak256(ethers.toUtf8Bytes(`batch-user-${i}`)),
        });
        payloads.push(p);
        clientSigs.push(await signPayload(sys.user1, sys.domain, p));
        guarantorSigs.push(await signPayload(sys.guarantor1, sys.domain, p));
      }

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      const tx = await proxyLogic.recordVerificationBatch(payloads, clientSigs, guarantorSigs);
      await tx.wait();

      expect(await proxyLogic.totalAuditsRecorded()).to.equal(5);
    });

    it("harus revert jika batch kosong", async function () {
      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerificationBatch([], [], [])
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_EmptyBatch");
    });

    it("harus revert jika batch > maxBatchSize", async function () {
      const size = sys.MAX_BATCH + 1;
      const payloads = [];
      const sigs = [];
      const gSigs = [];

      for (let i = 0; i < size; i++) {
        const p = await makePayload({
          guarantor: sys.guarantor1.address,
          nonce: i + 1000,
          userHash: ethers.keccak256(ethers.toUtf8Bytes(`over-batch-${i}`)),
        });
        payloads.push(p);
        sigs.push(await signPayload(sys.user1, sys.domain, p));
        gSigs.push(await signPayload(sys.guarantor1, sys.domain, p));
      }

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerificationBatch(payloads, sigs, gSigs)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_BatchTooLarge");
    });

    it("harus revert jika array length mismatch", async function () {
      const p1 = await makePayload({ guarantor: sys.guarantor1.address, nonce: 100 });
      const sig = await signPayload(sys.user1, sys.domain, p1);
      const gSig = await signPayload(sys.guarantor1, sys.domain, p1);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerificationBatch([p1], [sig, sig], [gSig])
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_EmptyBatch");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // REVOCATION
  // ══════════════════════════════════════════════════════════════

  describe("Revocation", function () {
    let auditId;

    beforeEach(async function () {
      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      await sys.proxyAsLogic.connect(sys.worker1).recordVerification(
        payload, clientSig, guarantorSig
      );

      auditId = computeAuditId(
        payload.userHash,
        payload.dataHash,
        payload.nonce,
        sys.chainId
      );

      expect(await sys.arl.getStatus(auditId)).to.equal(AuditStatus.ACTIVE_VALID);
    });

    it("harus bisa revoke record langsung via ledger", async function () {
      await sys.arl.revokeRecord(auditId, "compliance requirement");
      expect(await sys.arl.getStatus(auditId)).to.equal(AuditStatus.REVOKED);

      const record = await sys.arl.getRecord(auditId);
      expect(record.revocationReason).to.equal("compliance requirement");
    });

    it("harus bisa batch revoke langsung via ledger", async function () {
      const ids = [auditId];
      for (let i = 2; i <= 3; i++) {
        const p = await makePayload({
          guarantor: sys.guarantor1.address,
          nonce: i,
          userHash: ethers.keccak256(ethers.toUtf8Bytes(`rev-user-${i}`)),
        });
        const cSig = await signPayload(sys.user1, sys.domain, p);
        const gSig = await signPayload(sys.guarantor1, sys.domain, p);
        await sys.proxyAsLogic.connect(sys.worker1).recordVerification(p, cSig, gSig);
        ids.push(computeAuditId(p.userHash, p.dataHash, p.nonce, sys.chainId));
      }

      await sys.arl.batchRevokeRecords(ids, "mass regulatory revocation");

      for (const id of ids) {
        expect(await sys.arl.getStatus(id)).to.equal(AuditStatus.REVOKED);
      }
    });
  });

  // ══════════════════════════════════════════════════════════════
  // CROSS-CONTRACT ATOMICITY
  // ══════════════════════════════════════════════════════════════

  describe("Cross-Contract Atomicity", function () {
    it("harus rollback semua state jika satu modul gagal", async function () {
      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      // Pre-consume nonce (simulasi race condition)
      await sys.nr.consumeNonce(payload.userHash, NonceDomain.VERIFICATION, payload.nonce);

      const prevTotal = await sys.proxyAsLogic.connect(sys.worker1).totalAuditsRecorded();

      await expect(
        sys.proxyAsLogic.connect(sys.worker1).recordVerification(
          payload, clientSig, guarantorSig
        )
      ).to.be.reverted;

      // State tidak berubah — atomicity terjaga
      expect(
        await sys.proxyAsLogic.connect(sys.worker1).totalAuditsRecorded()
      ).to.equal(prevTotal);
    });
  });

  // ══════════════════════════════════════════════════════════════
  // DOMAIN SEPARATOR & EIP-712
  // ══════════════════════════════════════════════════════════════

  describe("Domain Separator", function () {
    it("harus mengembalikan domain separator non-zero", async function () {
      const ds = await sys.proxyAsLogic.connect(sys.worker1).domainSeparator();
      expect(ds).to.not.equal(ethers.ZeroHash);
    });
  });

  // ══════════════════════════════════════════════════════════════
  // MULTIPLE WORKERS & GUARANTORS
  // ══════════════════════════════════════════════════════════════

  describe("Multi-Worker & Multi-Guarantor", function () {
    it("worker2 juga harus bisa record", async function () {
      const payload = await makePayload({
        guarantor: sys.guarantor2.address,
        nonce: 42,
      });
      const clientSig = await signPayload(sys.user2, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor2, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker2);
      await proxyLogic.recordVerification(payload, clientSig, guarantorSig);

      expect(await proxyLogic.totalAuditsRecorded()).to.equal(1);
    });

    it("guarantor1 dan guarantor2 bisa digunakan bergantian", async function () {
      // Record dengan guarantor1
      const p1 = await makePayload({ guarantor: sys.guarantor1.address, nonce: 1 });
      await sys.proxyAsLogic.connect(sys.worker1).recordVerification(
        p1,
        await signPayload(sys.user1, sys.domain, p1),
        await signPayload(sys.guarantor1, sys.domain, p1)
      );

      // Record dengan guarantor2
      const p2 = await makePayload({
        guarantor: sys.guarantor2.address,
        nonce: 2,
        userHash: ethers.keccak256(ethers.toUtf8Bytes("user-for-g2")),
      });
      await sys.proxyAsLogic.connect(sys.worker1).recordVerification(
        p2,
        await signPayload(sys.user1, sys.domain, p2),
        await signPayload(sys.guarantor2, sys.domain, p2)
      );

      expect(
        await sys.proxyAsLogic.connect(sys.worker1).totalAuditsRecorded()
      ).to.equal(2);
    });
  });

  // ══════════════════════════════════════════════════════════════
  // ADMIN CONFIG
  // ══════════════════════════════════════════════════════════════

  describe("Admin Config (via ProxyAdmin terpisah)", function () {
    // Transparent Proxy: ketika proxyAdmin != acmAdmin, admin ACM dapat memanggil
    // fungsi konfigurasi admin pada EzSignLoggingLogicV1 melalui proxy.
    it("harus bisa update maxBatchSize via proxy saat ProxyAdmin dipisahkan", async function () {
      await sys.proxy.connect(sys.admin).changeAdmin(sys.worker2.address);

      await expect(sys.proxyAsLogic.connect(sys.admin).setMaxBatchSize(100))
        .to.emit(sys.proxyAsLogic, "MaxBatchSizeUpdated")
        .withArgs(sys.MAX_BATCH, 100, sys.admin.address);

      expect(
        await sys.proxyAsLogic.connect(sys.worker1).maxBatchSize()
      ).to.equal(100);
    });

    it("harus revert jika non-admin memanggil setMaxBatchSize atau nilai batch di luar batas", async function () {
      await sys.proxy.connect(sys.admin).changeAdmin(sys.worker2.address);

      await expect(
        sys.proxyAsLogic.connect(sys.attacker).setMaxBatchSize(10)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_NotAdmin");

      await expect(
        sys.proxyAsLogic.connect(sys.admin).setMaxBatchSize(0)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_BatchTooLarge");

      await expect(
        sys.proxyAsLogic.connect(sys.admin).setMaxBatchSize(201)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_BatchTooLarge");
    });
  });
});
