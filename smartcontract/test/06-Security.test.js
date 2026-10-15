/**
 * @title Test — Security & Edge Cases
 * @notice Test keamanan: signature malleability, reentrancy, zero-address,
 *         invalid signature components, pause isolation
 */

const { expect } = require("chai");
const hre = require("hardhat");
const { ethers } = hre;
const {
  deployFullSystem,
  signPayload,
  makePayload,
} = require("./helpers");

describe("Security & Edge Cases", function () {
  let sys;

  beforeEach(async function () {
    sys = await deployFullSystem();
  });

  // ══════════════════════════════════════════════════════════════
  // SIGNATURE SECURITY
  // ══════════════════════════════════════════════════════════════

  describe("Signature Validation", function () {
    it("harus revert jika signature length != 65 bytes", async function () {
      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const badSig = "0x" + "ab".repeat(64); // 64 bytes, bukan 65
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, badSig, guarantorSig)
      ).to.be.reverted; // SV_InvalidSignatureLength
    });

    it("harus revert jika signature dari orang lain (mismatch)", async function () {
      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const wrongGuarantorSig = await signPayload(sys.user2, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, wrongGuarantorSig)
      ).to.be.reverted; // SV_SignatureMismatch
    });

    it("harus revert dengan zero-filled signature", async function () {
      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const zeroSig = "0x" + "00".repeat(65);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, zeroSig, guarantorSig)
      ).to.be.reverted; // SV_ZeroR or SV_ZeroS or SV_InvalidV
    });
  });

  // ══════════════════════════════════════════════════════════════
  // ZERO ADDRESS GUARDS
  // ══════════════════════════════════════════════════════════════

  describe("Zero Address Guards", function () {
    it("harus revert jika guarantor address zero di payload", async function () {
      const payload = await makePayload({ guarantor: ethers.ZeroAddress });
      const sig = "0x" + "ab".repeat(65);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, sig, sig)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_ZeroAddress");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // MODULE ISOLATION (PAUSE PER-MODUL)
  // ══════════════════════════════════════════════════════════════

  describe("Module Isolation — Pause Per-Modul", function () {
    it("pause NonceRegistry harus block record tanpa mengganggu AuditRecordLedger", async function () {
      await sys.nr.togglePause();

      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, guarantorSig)
      ).to.be.reverted; // NR_Paused (bubbled up)

      expect(await sys.arl.totalRecords()).to.equal(0);
      expect(await sys.arl.isPaused()).to.be.false;
    });

    it("pause AuditRecordLedger harus block record", async function () {
      await sys.arl.togglePause();

      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      await expect(
        proxyLogic.recordVerification(payload, clientSig, guarantorSig)
      ).to.be.reverted; // ARL_Paused
    });

    it("pause AccessControlManager harus block penambahan worker baru", async function () {
      await sys.acm.togglePause();

      await expect(
        sys.acm.addWorker(sys.attacker.address)
      ).to.be.revertedWithCustomError(sys.acm, "ACM_Paused");

      expect(await sys.acm.isWorker(sys.worker1.address)).to.be.true;
    });
  });

  // ══════════════════════════════════════════════════════════════
  // NONCE DOMAIN SEPARATION
  // ══════════════════════════════════════════════════════════════

  describe("Nonce Domain Separation", function () {
    it("nonce di domain VERIFICATION tidak mempengaruhi domain REVOCATION", async function () {
      const userHash = ethers.keccak256(ethers.toUtf8Bytes("domain-test"));

      await sys.nr.consumeNonce(userHash, 0, 999);
      expect(await sys.nr.isNonceUsed(userHash, 1, 999)).to.be.false;

      await sys.nr.consumeNonce(userHash, 1, 999);
      expect(await sys.nr.isNonceUsed(userHash, 1, 999)).to.be.true;
    });
  });

  // ══════════════════════════════════════════════════════════════
  // CONSTRUCTOR GUARDS
  // ══════════════════════════════════════════════════════════════

  describe("Constructor Guards", function () {
    it("EzSignLoggingLogicV1 harus revert jika dependency zero", async function () {
      const Logic = await ethers.getContractFactory("EzSignLoggingLogicV1");

      await expect(
        Logic.deploy(ethers.ZeroAddress, await sys.acm.getAddress(), await sys.arl.getAddress())
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_ZeroAddress");

      await expect(
        Logic.deploy(await sys.nr.getAddress(), ethers.ZeroAddress, await sys.arl.getAddress())
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_ZeroAddress");

      await expect(
        Logic.deploy(await sys.nr.getAddress(), await sys.acm.getAddress(), ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(sys.proxyAsLogic, "EZL_ZeroAddress");
    });

    it("EzSignLoggingProxy harus revert jika implementation zero", async function () {
      const Proxy = await ethers.getContractFactory("EzSignLoggingProxy");
      await expect(
        Proxy.deploy(ethers.ZeroAddress, sys.admin.address, "0x")
      ).to.be.revertedWithCustomError(sys.proxy, "Proxy_ZeroAddress");
    });

    it("EzSignLoggingProxy harus revert jika admin zero", async function () {
      const Proxy = await ethers.getContractFactory("EzSignLoggingProxy");
      await expect(
        Proxy.deploy(await sys.logic.getAddress(), ethers.ZeroAddress, "0x")
      ).to.be.revertedWithCustomError(sys.proxy, "Proxy_ZeroAddress");
    });
  });
});
