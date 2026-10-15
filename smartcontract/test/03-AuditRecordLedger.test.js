/**
 * @title Test — AuditRecordLedger
 * @notice Unit test untuk ledger catatan audit (create, revoke, batch revoke)
 */

const { expect } = require("chai");
const hre = require("hardhat");
const { ethers } = hre;
const { AuditStatus } = require("./helpers");

describe("AuditRecordLedger", function () {
  let arl, admin, authorizedCaller, attacker;
  const auditId = ethers.keccak256(ethers.toUtf8Bytes("audit-001"));
  const userHash = ethers.keccak256(ethers.toUtf8Bytes("user-123"));
  const dataHash = ethers.keccak256(ethers.toUtf8Bytes("data-abc"));

  beforeEach(async function () {
    [admin, authorizedCaller, attacker] = await ethers.getSigners();
    const ARL = await ethers.getContractFactory("AuditRecordLedger");
    arl = await ARL.deploy(admin.address);
    await arl.waitForDeployment();

    await arl.setAuthorizedCaller(authorizedCaller.address, true);
  });

  // ══════════════════════════════════════════════════════════════
  // CREATE RECORD
  // ══════════════════════════════════════════════════════════════

  describe("Create Record", function () {
    it("harus bisa create record", async function () {
      await expect(
        arl.connect(authorizedCaller).createRecord(auditId, userHash, dataHash, admin.address)
      )
        .to.emit(arl, "AuditRecordCreated")
        .withArgs(auditId, userHash, dataHash, admin.address, (ts) => ts > 0);

      expect(await arl.getStatus(auditId)).to.equal(AuditStatus.ACTIVE_VALID);
      expect(await arl.recordExists(auditId)).to.be.true;
      expect(await arl.totalRecords()).to.equal(1);
    });

    it("harus menyimpan data record dengan benar", async function () {
      await arl.connect(authorizedCaller).createRecord(auditId, userHash, dataHash, admin.address);

      const record = await arl.getRecord(auditId);
      expect(record.status).to.equal(AuditStatus.ACTIVE_VALID);
      expect(record.userHash).to.equal(userHash);
      expect(record.dataHash).to.equal(dataHash);
      expect(record.recordedBy).to.equal(admin.address);
      expect(record.revokedAt).to.equal(0);
    });

    it("harus revert jika auditId duplikat", async function () {
      await arl.connect(authorizedCaller).createRecord(auditId, userHash, dataHash, admin.address);
      await expect(
        arl.connect(authorizedCaller).createRecord(auditId, userHash, dataHash, admin.address)
      ).to.be.revertedWithCustomError(arl, "ARL_RecordAlreadyExists");
    });

    it("harus revert jika auditId zero", async function () {
      await expect(
        arl.connect(authorizedCaller).createRecord(ethers.ZeroHash, userHash, dataHash, admin.address)
      ).to.be.revertedWithCustomError(arl, "ARL_ZeroAuditId");
    });

    it("harus revert jika userHash zero", async function () {
      await expect(
        arl.connect(authorizedCaller).createRecord(auditId, ethers.ZeroHash, dataHash, admin.address)
      ).to.be.revertedWithCustomError(arl, "ARL_ZeroHash");
    });

    it("harus revert jika unauthorized", async function () {
      await expect(
        arl.connect(attacker).createRecord(auditId, userHash, dataHash, admin.address)
      ).to.be.revertedWithCustomError(arl, "ARL_Unauthorized");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // REVOKE RECORD
  // ══════════════════════════════════════════════════════════════

  describe("Revoke Record", function () {
    beforeEach(async function () {
      await arl.connect(authorizedCaller).createRecord(auditId, userHash, dataHash, admin.address);
    });

    it("harus bisa revoke record", async function () {
      await expect(
        arl.connect(authorizedCaller).revokeRecord(auditId, "regulatory compliance")
      )
        .to.emit(arl, "AuditRecordRevoked");

      const record = await arl.getRecord(auditId);
      expect(record.status).to.equal(AuditStatus.REVOKED);
      expect(record.revokedAt).to.be.greaterThan(0);
      expect(record.revocationReason).to.equal("regulatory compliance");
    });

    it("harus revert jika sudah di-revoke", async function () {
      await arl.connect(authorizedCaller).revokeRecord(auditId, "reason");
      await expect(
        arl.connect(authorizedCaller).revokeRecord(auditId, "reason again")
      ).to.be.revertedWithCustomError(arl, "ARL_AlreadyRevoked");
    });

    it("harus revert jika record tidak ada", async function () {
      const fakeId = ethers.keccak256(ethers.toUtf8Bytes("non-existent"));
      await expect(
        arl.connect(authorizedCaller).revokeRecord(fakeId, "reason")
      ).to.be.revertedWithCustomError(arl, "ARL_RecordNotFound");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // BATCH REVOKE
  // ══════════════════════════════════════════════════════════════

  describe("Batch Revoke", function () {
    const auditIds = [];

    beforeEach(async function () {
      auditIds.length = 0;
      for (let i = 0; i < 5; i++) {
        const id = ethers.keccak256(ethers.toUtf8Bytes(`audit-batch-${i}`));
        auditIds.push(id);
        await arl.connect(authorizedCaller).createRecord(
          id, userHash, dataHash, admin.address
        );
      }
    });

    it("harus bisa batch revoke", async function () {
      await expect(
        arl.connect(authorizedCaller).batchRevokeRecords(auditIds, "mass revocation")
      ).to.emit(arl, "AuditRecordBatchRevoked");

      for (const id of auditIds) {
        expect(await arl.getStatus(id)).to.equal(AuditStatus.REVOKED);
      }
    });

    it("harus revert jika batch kosong", async function () {
      await expect(
        arl.connect(authorizedCaller).batchRevokeRecords([], "reason")
      ).to.be.revertedWithCustomError(arl, "ARL_EmptyBatch");
    });

    it("harus revert jika batch terlalu besar (>200)", async function () {
      const bigBatch = Array.from({ length: 201 }, (_, i) =>
        ethers.keccak256(ethers.toUtf8Bytes(`big-${i}`))
      );
      await expect(
        arl.connect(authorizedCaller).batchRevokeRecords(bigBatch, "reason")
      ).to.be.revertedWithCustomError(arl, "ARL_BatchTooLarge");
    });

    it("harus revert jika reason kosong", async function () {
      await expect(
        arl.connect(authorizedCaller).batchRevokeRecords(auditIds, "")
      ).to.be.revertedWithCustomError(arl, "ARL_InvalidReason");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // PAUSE
  // ══════════════════════════════════════════════════════════════

  describe("Pause", function () {
    it("harus block create saat paused", async function () {
      await arl.togglePause();
      await expect(
        arl.connect(authorizedCaller).createRecord(auditId, userHash, dataHash, admin.address)
      ).to.be.revertedWithCustomError(arl, "ARL_Paused");
    });

    it("view functions tetap jalan saat paused", async function () {
      await arl.connect(authorizedCaller).createRecord(auditId, userHash, dataHash, admin.address);
      await arl.togglePause();

      expect(await arl.getStatus(auditId)).to.equal(AuditStatus.ACTIVE_VALID);
      expect(await arl.totalRecords()).to.equal(1);
    });
  });
});
