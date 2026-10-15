/**
 * @title Test — AccessControlManager
 * @notice Unit test untuk RBAC, two-step admin transfer, timelock, pause
 */

const { expect } = require("chai");
const hre = require("hardhat");
const { ethers } = hre;
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("AccessControlManager", function () {
  let acm, admin, newAdmin, worker, guarantor, attacker;
  const TIMELOCK = 48 * 60 * 60; // 48 jam

  beforeEach(async function () {
    [admin, newAdmin, worker, guarantor, attacker] = await ethers.getSigners();
    const ACM = await ethers.getContractFactory("AccessControlManager");
    acm = await ACM.deploy(admin.address, TIMELOCK);
    await acm.waitForDeployment();
  });

  // ══════════════════════════════════════════════════════════════
  // DEPLOYMENT
  // ══════════════════════════════════════════════════════════════

  describe("Deployment", function () {
    it("harus set admin dengan benar", async function () {
      expect(await acm.admin()).to.equal(admin.address);
    });

    it("harus set timelock duration", async function () {
      expect(await acm.timelockDuration()).to.equal(TIMELOCK);
    });

    it("harus revert jika admin zero address", async function () {
      const ACM = await ethers.getContractFactory("AccessControlManager");
      await expect(ACM.deploy(ethers.ZeroAddress, TIMELOCK))
        .to.be.revertedWithCustomError(acm, "ACM_ZeroAddress");
    });

    it("harus emit GovernanceActionLogged saat init", async function () {
      const ACM = await ethers.getContractFactory("AccessControlManager");
      const tx = await ACM.deploy(admin.address, TIMELOCK);
      await expect(tx.deploymentTransaction())
        .to.emit(tx, "GovernanceActionLogged");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // TWO-STEP ADMIN TRANSFER + TIMELOCK
  // ══════════════════════════════════════════════════════════════

  describe("Admin Transfer (Two-Step + Timelock)", function () {
    it("harus bisa propose admin transfer", async function () {
      await expect(acm.proposeAdminTransfer(newAdmin.address))
        .to.emit(acm, "AdminTransferProposed");

      expect(await acm.pendingAdmin()).to.equal(newAdmin.address);
    });

    it("harus revert propose jika bukan admin", async function () {
      await expect(acm.connect(attacker).proposeAdminTransfer(newAdmin.address))
        .to.be.revertedWithCustomError(acm, "ACM_NotAdmin");
    });

    it("harus revert propose jika sudah ada proposal aktif", async function () {
      await acm.proposeAdminTransfer(newAdmin.address);
      await expect(acm.proposeAdminTransfer(attacker.address))
        .to.be.revertedWithCustomError(acm, "ACM_ProposalAlreadyActive");
    });

    it("harus revert accept sebelum timelock berlalu", async function () {
      await acm.proposeAdminTransfer(newAdmin.address);
      await expect(acm.connect(newAdmin).acceptAdminTransfer())
        .to.be.revertedWithCustomError(acm, "ACM_TimelockNotElapsed");
    });

    it("harus bisa accept setelah timelock berlalu", async function () {
      await acm.proposeAdminTransfer(newAdmin.address);

      // Fast forward 48 jam + 1 detik
      await time.increase(TIMELOCK + 1);

      await expect(acm.connect(newAdmin).acceptAdminTransfer())
        .to.emit(acm, "AdminTransferAccepted")
        .withArgs(admin.address, newAdmin.address);

      expect(await acm.admin()).to.equal(newAdmin.address);
      expect(await acm.pendingAdmin()).to.equal(ethers.ZeroAddress);
    });

    it("harus revert accept jika bukan pending admin", async function () {
      await acm.proposeAdminTransfer(newAdmin.address);
      await time.increase(TIMELOCK + 1);

      await expect(acm.connect(attacker).acceptAdminTransfer())
        .to.be.revertedWithCustomError(acm, "ACM_NotPendingAdmin");
    });

    it("harus bisa cancel proposal", async function () {
      await acm.proposeAdminTransfer(newAdmin.address);
      await expect(acm.cancelAdminTransfer())
        .to.emit(acm, "AdminTransferCancelled");

      expect(await acm.pendingAdmin()).to.equal(ethers.ZeroAddress);
    });

    it("harus revert cancel jika tidak ada proposal", async function () {
      await expect(acm.cancelAdminTransfer())
        .to.be.revertedWithCustomError(acm, "ACM_NoActiveProposal");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // WORKER MANAGEMENT
  // ══════════════════════════════════════════════════════════════

  describe("Worker Management", function () {
    it("harus bisa tambah worker", async function () {
      await expect(acm.addWorker(worker.address))
        .to.emit(acm, "WorkerAdded")
        .withArgs(worker.address, admin.address);

      expect(await acm.isWorker(worker.address)).to.be.true;
      expect(await acm.getWorkerCount()).to.equal(1);
    });

    it("harus revert tambah worker zero address", async function () {
      await expect(acm.addWorker(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(acm, "ACM_ZeroAddress");
    });

    it("harus revert tambah worker duplikat", async function () {
      await acm.addWorker(worker.address);
      await expect(acm.addWorker(worker.address))
        .to.be.revertedWithCustomError(acm, "ACM_AlreadyWorker");
    });

    it("harus bisa hapus worker", async function () {
      await acm.addWorker(worker.address);
      await expect(acm.removeWorker(worker.address))
        .to.emit(acm, "WorkerRemoved");

      expect(await acm.isWorker(worker.address)).to.be.false;
      expect(await acm.getWorkerCount()).to.equal(0);
    });

    it("harus revert hapus worker yang tidak ada", async function () {
      await expect(acm.removeWorker(worker.address))
        .to.be.revertedWithCustomError(acm, "ACM_NotWorker");
    });

    it("harus revert jika bukan admin", async function () {
      await expect(acm.connect(attacker).addWorker(worker.address))
        .to.be.revertedWithCustomError(acm, "ACM_NotAdmin");
    });
  });

  // ══════════════════════════════════════════════════════════════
  // GUARANTOR MANAGEMENT
  // ══════════════════════════════════════════════════════════════

  describe("Guarantor Management", function () {
    it("harus bisa tambah guarantor", async function () {
      await expect(acm.addGuarantor(guarantor.address))
        .to.emit(acm, "GuarantorAdded")
        .withArgs(guarantor.address, admin.address);

      expect(await acm.isGuarantor(guarantor.address)).to.be.true;
      expect(await acm.getGuarantorCount()).to.equal(1);
    });

    it("harus revert tambah guarantor duplikat", async function () {
      await acm.addGuarantor(guarantor.address);
      await expect(acm.addGuarantor(guarantor.address))
        .to.be.revertedWithCustomError(acm, "ACM_AlreadyGuarantor");
    });

    it("harus bisa hapus guarantor", async function () {
      await acm.addGuarantor(guarantor.address);
      await acm.removeGuarantor(guarantor.address);
      expect(await acm.isGuarantor(guarantor.address)).to.be.false;
    });
  });

  // ══════════════════════════════════════════════════════════════
  // PAUSE
  // ══════════════════════════════════════════════════════════════

  describe("Pause", function () {
    it("harus bisa toggle pause", async function () {
      expect(await acm.isPaused()).to.be.false;
      await acm.togglePause();
      expect(await acm.isPaused()).to.be.true;
      await acm.togglePause();
      expect(await acm.isPaused()).to.be.false;
    });

    it("harus block addWorker saat paused", async function () {
      await acm.togglePause();
      await expect(acm.addWorker(worker.address))
        .to.be.revertedWithCustomError(acm, "ACM_Paused");
    });

    it("harus tetap bisa removeWorker saat paused", async function () {
      await acm.addWorker(worker.address);
      await acm.togglePause();
      // removeWorker tidak memerlukan whenNotPaused
      await acm.removeWorker(worker.address);
      expect(await acm.isWorker(worker.address)).to.be.false;
    });
  });
});
