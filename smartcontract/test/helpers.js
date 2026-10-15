/**
 * @title helpers.js — Test Utilities
 * @notice Shared utilities untuk semua test EzSign
 */

const hre = require("hardhat");
const { ethers } = hre;

// ════════════════════════════════════════════════════════════════
// EIP-712 CONSTANTS (harus sesuai dengan SignatureValidator.sol)
// ════════════════════════════════════════════════════════════════

const DOMAIN_NAME = "EzSignLogging";
const DOMAIN_VERSION = "1.0.0";

const VERIFICATION_TYPEHASH = ethers.keccak256(
  ethers.toUtf8Bytes(
    "VerificationPayload(bytes32 userHash,bytes32 dataHash,uint256 nonce,uint256 expiryTimestamp,address guarantor)"
  )
);

// Nonce Domain enum — match INonceRegistry.NonceDomain
const NonceDomain = {
  VERIFICATION: 0,
  REVOCATION: 1,
};

// AuditStatus enum — match IAuditRecordLedger.AuditStatus
const AuditStatus = {
  NON_EXISTENT: 0,
  ACTIVE_VALID: 1,
  REVOKED: 2,
};

// ════════════════════════════════════════════════════════════════
// EIP-712 SIGNING HELPERS
// ════════════════════════════════════════════════════════════════

/**
 * Membangun EIP-712 domain separator secara manual
 */
function buildDomainSeparator(chainId, verifyingContract) {
  return {
    name: DOMAIN_NAME,
    version: DOMAIN_VERSION,
    chainId: chainId,
    verifyingContract: verifyingContract,
  };
}

/**
 * EIP-712 types untuk VerificationPayload
 */
const EIP712_TYPES = {
  VerificationPayload: [
    { name: "userHash", type: "bytes32" },
    { name: "dataHash", type: "bytes32" },
    { name: "nonce", type: "uint256" },
    { name: "expiryTimestamp", type: "uint256" },
    { name: "guarantor", type: "address" },
  ],
};

/**
 * Sign payload EIP-712 menggunakan signer ethers.js
 * @returns {string} Signature hex
 */
async function signPayload(signer, domain, payload) {
  const value = {
    userHash: payload.userHash,
    dataHash: payload.dataHash,
    nonce: payload.nonce,
    expiryTimestamp: payload.expiryTimestamp,
    guarantor: payload.guarantor,
  };

  return signer.signTypedData(domain, EIP712_TYPES, value);
}

/**
 * Membuat payload verifikasi standar
 * Gunakan await makePayload({...}) karena perlu baca block.timestamp on-chain
 */
async function makePayload(overrides = {}) {
  const latestBlock = await ethers.provider.getBlock("latest");
  const blockTs = latestBlock.timestamp;

  const defaults = {
    userHash: ethers.keccak256(ethers.toUtf8Bytes("user@example.com")),
    dataHash: ethers.keccak256(ethers.toUtf8Bytes("document-hash-abc")),
    nonce: 1,
    expiryTimestamp: blockTs + 3600, // +1 jam dari block timestamp
    guarantor: ethers.ZeroAddress, // harus di-override
  };

  return { ...defaults, ...overrides };
}

/**
 * Menghitung auditId secara identik dengan kontrak
 * auditId = keccak256(abi.encodePacked(userHash, dataHash, nonce, chainId))
 */
function computeAuditId(userHash, dataHash, nonce, chainId) {
  return ethers.solidityPackedKeccak256(
    ["bytes32", "bytes32", "uint256", "uint256"],
    [userHash, dataHash, nonce, chainId]
  );
}

// ════════════════════════════════════════════════════════════════
// FULL SYSTEM DEPLOY HELPER
// ════════════════════════════════════════════════════════════════

/**
 * Deploy seluruh sistem dan konfigurasi otorisasi
 * @returns Object dengan semua kontrak dan signers
 */
async function deployFullSystem() {
  const [admin, worker1, worker2, guarantor1, guarantor2, user1, user2, attacker] =
    await ethers.getSigners();

  const TIMELOCK_48H = 48 * 60 * 60;
  const MAX_BATCH = 50;

  // Deploy modul
  const ACM = await ethers.getContractFactory("AccessControlManager");
  const acm = await ACM.deploy(admin.address, TIMELOCK_48H);
  await acm.waitForDeployment();

  const NR = await ethers.getContractFactory("NonceRegistry");
  const nr = await NR.deploy(admin.address);
  await nr.waitForDeployment();

  const ARL = await ethers.getContractFactory("AuditRecordLedger");
  const arl = await ARL.deploy(admin.address);
  await arl.waitForDeployment();

  // Deploy implementation
  const Logic = await ethers.getContractFactory("EzSignLoggingLogicV1");
  const logic = await Logic.deploy(
    await nr.getAddress(),
    await acm.getAddress(),
    await arl.getAddress()
  );
  await logic.waitForDeployment();

  // Deploy proxy + initialize
  const initData = Logic.interface.encodeFunctionData("initialize", [MAX_BATCH]);
  const Proxy = await ethers.getContractFactory("EzSignLoggingProxy");
  const proxy = await Proxy.deploy(
    await logic.getAddress(),
    admin.address,
    initData
  );
  await proxy.waitForDeployment();

  // Attach logic ABI ke proxy address (untuk panggilan via proxy oleh NON-admin)
  // Transparent Proxy: admin TIDAK bisa memanggil fallback — jadi akses logic via worker/user
  const proxyAddr = await proxy.getAddress();
  const proxyAsLogic = Logic.attach(proxyAddr);

  // Konfigurasi otorisasi
  await nr.setAuthorizedConsumer(proxyAddr, true);
  await arl.setAuthorizedCaller(proxyAddr, true);
  await acm.setAuthorizedCaller(proxyAddr, true);

  // Tambahkan worker & guarantor
  await acm.addWorker(worker1.address);
  await acm.addWorker(worker2.address);
  await acm.addGuarantor(guarantor1.address);
  await acm.addGuarantor(guarantor2.address);

  // Domain EIP-712
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const domain = buildDomainSeparator(chainId, proxyAddr);

  return {
    // Kontrak
    acm,
    nr,
    arl,
    logic,       // implementation langsung
    proxy,       // proxy contract (admin-only functions)
    proxyAsLogic, // proxy diakses via Logic ABI (non-admin)

    // Signers
    admin,
    worker1,
    worker2,
    guarantor1,
    guarantor2,
    user1,
    user2,
    attacker,

    // Config
    domain,
    chainId,
    proxyAddr,
    TIMELOCK_48H,
    MAX_BATCH,
  };
}

module.exports = {
  DOMAIN_NAME,
  DOMAIN_VERSION,
  VERIFICATION_TYPEHASH,
  NonceDomain,
  AuditStatus,
  EIP712_TYPES,
  buildDomainSeparator,
  signPayload,
  makePayload,
  computeAuditId,
  deployFullSystem,
};
