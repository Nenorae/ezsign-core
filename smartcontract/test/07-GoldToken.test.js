/**
 * @title Test — GoldToken (IDRT)
 * @notice Unit test untuk kontrak ERC-20 GoldToken: deploy, mint onlyOwner,
 *         transfer, approve/transferFrom, transferOwnership, dan guard zero-address/balance.
 */

const { expect } = require("chai");
const hre = require("hardhat");
const { ethers } = hre;

describe("GoldToken", function () {
  const INITIAL_WHOLE = 1_000_000n;
  const DECIMALS = 18n;
  const INITIAL_SCALED = INITIAL_WHOLE * 10n ** DECIMALS;

  let token;
  let owner, alice, bob, spender;

  beforeEach(async function () {
    [owner, alice, bob, spender] = await ethers.getSigners();
    const GoldToken = await ethers.getContractFactory("GoldToken");
    token = await GoldToken.deploy("Indonesian Rupiah Token", "IDRT", INITIAL_WHOLE);
    await token.waitForDeployment();
  });

  describe("Deployment", function () {
    it("harus menginisialisasi metadata, owner, dan initial supply dengan 18 desimal", async function () {
      expect(await token.name()).to.equal("Indonesian Rupiah Token");
      expect(await token.symbol()).to.equal("IDRT");
      expect(await token.decimals()).to.equal(18);
      expect(await token.owner()).to.equal(owner.address);
      expect(await token.totalSupply()).to.equal(INITIAL_SCALED);
      expect(await token.balanceOf(owner.address)).to.equal(INITIAL_SCALED);
    });

    it("harus mendukung deploy dengan initial supply 0", async function () {
      const GoldToken = await ethers.getContractFactory("GoldToken");
      const emptyToken = await GoldToken.deploy("Zero Token", "ZIDRT", 0);
      await emptyToken.waitForDeployment();

      expect(await emptyToken.totalSupply()).to.equal(0n);
      expect(await emptyToken.balanceOf(owner.address)).to.equal(0n);
    });
  });

  describe("Mint (onlyOwner)", function () {
    it("owner harus bisa melakukan mint ke alamat tujuan", async function () {
      const amount = ethers.parseUnits("250000", 18);
      await expect(token.mint(alice.address, amount))
        .to.emit(token, "Transfer")
        .withArgs(ethers.ZeroAddress, alice.address, amount);

      expect(await token.balanceOf(alice.address)).to.equal(amount);
      expect(await token.totalSupply()).to.equal(INITIAL_SCALED + amount);
    });

    it("harus revert jika non-owner memanggil mint", async function () {
      await expect(
        token.connect(alice).mint(alice.address, 100n)
      ).to.be.revertedWithCustomError(token, "GT_NotOwner");
    });

    it("harus revert jika mint ke zero address", async function () {
      await expect(
        token.mint(ethers.ZeroAddress, 100n)
      ).to.be.revertedWithCustomError(token, "GT_ZeroAddress");
    });
  });

  describe("Transfer", function () {
    it("harus memindahkan saldo dan emit Transfer", async function () {
      const amount = ethers.parseUnits("50000", 18);
      await expect(token.transfer(alice.address, amount))
        .to.emit(token, "Transfer")
        .withArgs(owner.address, alice.address, amount);

      expect(await token.balanceOf(alice.address)).to.equal(amount);
      expect(await token.balanceOf(owner.address)).to.equal(INITIAL_SCALED - amount);
    });

    it("harus revert jika transfer ke zero address", async function () {
      await expect(
        token.transfer(ethers.ZeroAddress, 100n)
      ).to.be.revertedWithCustomError(token, "GT_ZeroAddress");
    });

    it("harus revert GT_InsufficientBalance jika saldo tidak cukup", async function () {
      const amount = ethers.parseUnits("10", 18);
      await expect(
        token.connect(alice).transfer(bob.address, amount)
      )
        .to.be.revertedWithCustomError(token, "GT_InsufficientBalance")
        .withArgs(0n, amount);
    });
  });

  describe("Approve & TransferFrom", function () {
    it("harus menyetujui allowance dan mengurangi allowance saat transferFrom", async function () {
      const funded = ethers.parseUnits("1000", 18);
      const allowanceAmt = ethers.parseUnits("600", 18);
      const spendAmt = ethers.parseUnits("250", 18);
      await token.transfer(alice.address, funded);

      await expect(token.connect(alice).approve(spender.address, allowanceAmt))
        .to.emit(token, "Approval")
        .withArgs(alice.address, spender.address, allowanceAmt);

      expect(await token.allowance(alice.address, spender.address)).to.equal(allowanceAmt);

      await expect(
        token.connect(spender).transferFrom(alice.address, bob.address, spendAmt)
      )
        .to.emit(token, "Transfer")
        .withArgs(alice.address, bob.address, spendAmt);

      expect(await token.balanceOf(bob.address)).to.equal(spendAmt);
      expect(await token.balanceOf(alice.address)).to.equal(funded - spendAmt);
      expect(await token.allowance(alice.address, spender.address)).to.equal(
        allowanceAmt - spendAmt
      );
    });

    it("tidak mengurangi allowance jika disetel MaxUint256", async function () {
      const funded = ethers.parseUnits("500", 18);
      const spendAmt = ethers.parseUnits("100", 18);
      await token.transfer(alice.address, funded);
      await token.connect(alice).approve(spender.address, ethers.MaxUint256);

      await token.connect(spender).transferFrom(alice.address, bob.address, spendAmt);
      expect(await token.allowance(alice.address, spender.address)).to.equal(ethers.MaxUint256);
    });

    it("harus revert jika approve ke zero address", async function () {
      await expect(
        token.approve(ethers.ZeroAddress, 100n)
      ).to.be.revertedWithCustomError(token, "GT_ZeroAddress");
    });

    it("harus revert GT_InsufficientAllowance jika allowance tidak cukup", async function () {
      await token.transfer(alice.address, 500n);
      await token.connect(alice).approve(spender.address, 100n);

      await expect(
        token.connect(spender).transferFrom(alice.address, bob.address, 200n)
      )
        .to.be.revertedWithCustomError(token, "GT_InsufficientAllowance")
        .withArgs(100n, 200n);
    });

    it("harus revert GT_InsufficientBalance jika allowance cukup tetapi saldo tidak cukup", async function () {
      await token.connect(alice).approve(spender.address, 500n);

      await expect(
        token.connect(spender).transferFrom(alice.address, bob.address, 200n)
      )
        .to.be.revertedWithCustomError(token, "GT_InsufficientBalance")
        .withArgs(0n, 200n);
    });
  });

  describe("Ownership", function () {
    it("owner harus bisa transferOwnership dan owner lama kehilangan hak mint", async function () {
      await expect(token.transferOwnership(alice.address))
        .to.emit(token, "OwnershipTransferred")
        .withArgs(owner.address, alice.address);

      expect(await token.owner()).to.equal(alice.address);
      await expect(token.mint(bob.address, 100n)).to.be.revertedWithCustomError(
        token,
        "GT_NotOwner"
      );
      await token.connect(alice).mint(bob.address, 100n);
      expect(await token.balanceOf(bob.address)).to.equal(100n);
    });

    it("harus revert jika non-owner memanggil transferOwnership atau newOwner zero address", async function () {
      await expect(
        token.connect(alice).transferOwnership(bob.address)
      ).to.be.revertedWithCustomError(token, "GT_NotOwner");

      await expect(
        token.transferOwnership(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(token, "GT_ZeroAddress");
    });
  });
});
