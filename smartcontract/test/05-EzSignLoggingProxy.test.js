/**
 * @title Test — EzSignLoggingProxy
 * @notice Test untuk EIP-1967 Transparent Proxy: upgrade, admin isolation, fallback
 */

const { expect } = require("chai");
const hre = require("hardhat");
const { ethers } = hre;
const { deployFullSystem, signPayload, makePayload } = require("./helpers");

describe("EzSignLoggingProxy — Proxy Mechanics", function () {
  let sys;

  beforeEach(async function () {
    sys = await deployFullSystem();
  });

  // ══════════════════════════════════════════════════════════════
  // TRANSPARENT PROXY: ADMIN ISOLATION
  // ══════════════════════════════════════════════════════════════

  describe("Admin Isolation (Transparent Proxy)", function () {
    it("admin proxy TIDAK bisa memanggil fallback (logic functions)", async function () {
      const proxyLogicAsAdmin = sys.proxyAsLogic.connect(sys.admin);

      await expect(
        proxyLogicAsAdmin.CONTRACT_VERSION()
      ).to.be.revertedWithCustomError(sys.proxy, "Proxy_AdminCannotFallback");
    });

    it("non-admin BISA memanggil logic functions via fallback", async function () {
      const proxyLogic = sys.proxyAsLogic.connect(sys.worker1);
      const version = await proxyLogic.CONTRACT_VERSION();
      expect(version).to.equal("1.0.0");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // UPGRADE
  // ══════════════════════════════════════════════════════════════

  describe("Upgrade", function () {
    it("admin harus bisa upgrade implementation", async function () {
      const LogicV2 = await ethers.getContractFactory("EzSignLoggingLogicV1");
      const logicV2 = await LogicV2.deploy(
        await sys.nr.getAddress(),
        await sys.acm.getAddress(),
        await sys.arl.getAddress()
      );
      await logicV2.waitForDeployment();

      await expect(
        sys.proxy.connect(sys.admin).upgradeTo(await logicV2.getAddress(), "0x")
      ).to.emit(sys.proxy, "Upgraded");
    });

    it("non-admin TIDAK bisa upgrade", async function () {
      const LogicV2 = await ethers.getContractFactory("EzSignLoggingLogicV1");
      const logicV2 = await LogicV2.deploy(
        await sys.nr.getAddress(),
        await sys.acm.getAddress(),
        await sys.arl.getAddress()
      );
      await logicV2.waitForDeployment();

      await expect(
        sys.proxy.connect(sys.attacker).upgradeTo(await logicV2.getAddress(), "0x")
      ).to.be.revertedWithCustomError(sys.proxy, "Proxy_NotAdmin");
    });

    it("state harus terpelihara setelah upgrade", async function () {
      // Record satu verifikasi dulu
      const payload = await makePayload({ guarantor: sys.guarantor1.address });
      const clientSig = await signPayload(sys.user1, sys.domain, payload);
      const guarantorSig = await signPayload(sys.guarantor1, sys.domain, payload);

      await sys.proxyAsLogic.connect(sys.worker1).recordVerification(
        payload, clientSig, guarantorSig
      );

      const totalBefore = await sys.proxyAsLogic.connect(sys.worker1).totalAuditsRecorded();
      expect(totalBefore).to.equal(1);

      // Upgrade
      const LogicV2 = await ethers.getContractFactory("EzSignLoggingLogicV1");
      const logicV2 = await LogicV2.deploy(
        await sys.nr.getAddress(),
        await sys.acm.getAddress(),
        await sys.arl.getAddress()
      );
      await logicV2.waitForDeployment();
      await sys.proxy.connect(sys.admin).upgradeTo(await logicV2.getAddress(), "0x");

      // State harus sama
      const proxyLogicNew = LogicV2.attach(sys.proxyAddr);
      const totalAfter = await proxyLogicNew.connect(sys.worker1).totalAuditsRecorded();
      expect(totalAfter).to.equal(totalBefore);
    });
  });

  // ══════════════════════════════════════════════════════════════
  // CHANGE ADMIN
  // ══════════════════════════════════════════════════════════════

  describe("Change Admin", function () {
    it("admin harus bisa transfer admin proxy", async function () {
      await expect(
        sys.proxy.connect(sys.admin).changeAdmin(sys.worker1.address)
      ).to.emit(sys.proxy, "AdminChanged");
    });

    it("harus revert jika new admin zero address", async function () {
      await expect(
        sys.proxy.connect(sys.admin).changeAdmin(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(sys.proxy, "Proxy_ZeroAddress");
    });

    it("setelah admin transfer, admin lama tidak bisa upgrade", async function () {
      // Transfer admin ke worker1
      await sys.proxy.connect(sys.admin).changeAdmin(sys.worker1.address);

      // Admin lama tidak bisa upgrade
      const LogicV2 = await ethers.getContractFactory("EzSignLoggingLogicV1");
      const logicV2 = await LogicV2.deploy(
        await sys.nr.getAddress(),
        await sys.acm.getAddress(),
        await sys.arl.getAddress()
      );
      await logicV2.waitForDeployment();

      await expect(
        sys.proxy.connect(sys.admin).upgradeTo(await logicV2.getAddress(), "0x")
      ).to.be.revertedWithCustomError(sys.proxy, "Proxy_NotAdmin");
    });
  });
});
