/**
 * @title Test — NonceRegistry
 * @notice Unit test untuk nonce anti-replay dengan domain separation
 */

const { expect } = require("chai");
const hre = require("hardhat");
const { ethers } = hre;
const { NonceDomain } = require("./helpers");

describe("NonceRegistry", function () {
  let nr, admin, authorizedCaller, attacker;
  const userHash = ethers.keccak256(ethers.toUtf8Bytes("user-123"));

  beforeEach(async function () {
    [admin, authorizedCaller, attacker] = await ethers.getSigners();
    const NR = await ethers.getContractFactory("NonceRegistry");
    nr = await NR.deploy(admin.address);
    await nr.waitForDeployment();

    // Otorisasi caller
    await nr.setAuthorizedConsumer(authorizedCaller.address, true);
  });

  // ══════════════════════════════════════════════════════════════
  // DEPLOYMENT
  // ══════════════════════════════════════════════════════════════

  describe("Deployment", function () {
    it("harus revert jika admin zero address", async function () {
      const NR = await ethers.getContractFactory("NonceRegistry");
      await expect(NR.deploy(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(nr, "NR_Unauthorized");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // NONCE CONSUMPTION
  // ══════════════════════════════════════════════════════════════

  describe("Consume Nonce", function () {
    it("harus bisa consume nonce (VERIFICATION domain)", async function () {
      await expect(
        nr.connect(authorizedCaller).consumeNonce(userHash, NonceDomain.VERIFICATION, 1)
      )
        .to.emit(nr, "NonceConsumed")
        .withArgs(userHash, NonceDomain.VERIFICATION, 1);

      expect(
        await nr.isNonceUsed(userHash, NonceDomain.VERIFICATION, 1)
      ).to.be.true;
    });

    it("harus revert jika nonce sudah dipakai (anti-replay)", async function () {
      await nr.connect(authorizedCaller).consumeNonce(userHash, NonceDomain.VERIFICATION, 1);

      await expect(
        nr.connect(authorizedCaller).consumeNonce(userHash, NonceDomain.VERIFICATION, 1)
      ).to.be.revertedWithCustomError(nr, "NR_NonceAlreadyUsed");
    });

    it("harus memisahkan domain VERIFICATION dan REVOCATION", async function () {
      // Consume di VERIFICATION domain
      await nr.connect(authorizedCaller).consumeNonce(userHash, NonceDomain.VERIFICATION, 1);

      // Nonce yang sama di REVOCATION domain harus tetap available
      expect(
        await nr.isNonceUsed(userHash, NonceDomain.REVOCATION, 1)
      ).to.be.false;

      // Bisa consume di REVOCATION domain
      await nr.connect(authorizedCaller).consumeNonce(userHash, NonceDomain.REVOCATION, 1);

      expect(
        await nr.isNonceUsed(userHash, NonceDomain.REVOCATION, 1)
      ).to.be.true;
    });

    it("harus memisahkan nonce per userHash", async function () {
      const userHash2 = ethers.keccak256(ethers.toUtf8Bytes("user-456"));

      await nr.connect(authorizedCaller).consumeNonce(userHash, NonceDomain.VERIFICATION, 1);

      // User berbeda, nonce sama → harus available
      expect(
        await nr.isNonceUsed(userHash2, NonceDomain.VERIFICATION, 1)
      ).to.be.false;
    });

    it("harus revert jika userHash zero", async function () {
      await expect(
        nr.connect(authorizedCaller).consumeNonce(ethers.ZeroHash, NonceDomain.VERIFICATION, 1)
      ).to.be.revertedWithCustomError(nr, "NR_ZeroHash");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // ACCESS CONTROL
  // ══════════════════════════════════════════════════════════════

  describe("Access Control", function () {
    it("harus revert jika caller tidak diotorisasi", async function () {
      await expect(
        nr.connect(attacker).consumeNonce(userHash, NonceDomain.VERIFICATION, 1)
      ).to.be.revertedWithCustomError(nr, "NR_Unauthorized");
    });

    it("admin harus bisa consume nonce", async function () {
      await nr.connect(admin).consumeNonce(userHash, NonceDomain.VERIFICATION, 99);
      expect(
        await nr.isNonceUsed(userHash, NonceDomain.VERIFICATION, 99)
      ).to.be.true;
    });

    it("harus bisa revoke otorisasi consumer", async function () {
      await nr.setAuthorizedConsumer(authorizedCaller.address, false);
      await expect(
        nr.connect(authorizedCaller).consumeNonce(userHash, NonceDomain.VERIFICATION, 1)
      ).to.be.revertedWithCustomError(nr, "NR_Unauthorized");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // PAUSE
  // ══════════════════════════════════════════════════════════════

  describe("Pause", function () {
    it("harus block consume saat paused", async function () {
      await nr.togglePause();
      await expect(
        nr.connect(authorizedCaller).consumeNonce(userHash, NonceDomain.VERIFICATION, 1)
      ).to.be.revertedWithCustomError(nr, "NR_Paused");
    });

    it("view function tetap jalan saat paused", async function () {
      await nr.togglePause();
      // isNonceUsed adalah view — tidak terpengaruh pause
      const used = await nr.isNonceUsed(userHash, NonceDomain.VERIFICATION, 1);
      expect(used).to.be.false;
    });
  });
});
