/**
 * @title Deploy EzSign Logging System
 * @notice Script deploy seluruh sistem EzSignLogging ke Hyperledger Besu QBFT
 *
 * Urutan deploy:
 *   1. AccessControlManager  — RBAC + two-step admin + timelock
 *   2. NonceRegistry         — anti-replay nonce dengan domain separation
 *   3. AuditRecordLedger     — ledger catatan audit
 *   4. EzSignLoggingLogicV1  — implementasi logika bisnis (DI via constructor)
 *   5. EzSignLoggingProxy    — EIP-1967 Transparent Proxy (alamat publik abadi)
 *
 * Setelah deploy, jalankan scripts/configure.js untuk konfigurasi otorisasi.
 */

const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const network = hre.network.name;

  console.log("═══════════════════════════════════════════════════════════");
  console.log("  EZSIGN LOGGING — DEPLOYMENT");
  console.log("═══════════════════════════════════════════════════════════");
  console.log(`  Network    : ${network}`);
  console.log(`  Chain ID   : ${(await hre.ethers.provider.getNetwork()).chainId}`);
  console.log(`  Deployer   : ${deployer.address}`);
  console.log(`  Balance    : ${hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer.address))} ETH`);
  console.log("═══════════════════════════════════════════════════════════\n");

  // ════════════════════════════════════════════════════════════════
  // KONFIGURASI DEPLOY
  // ════════════════════════════════════════════════════════════════

  const TIMELOCK_DURATION = 48 * 60 * 60; // 48 jam (detik)
  const INITIAL_MAX_BATCH_SIZE = 50;       // batch size awal

  // ════════════════════════════════════════════════════════════════
  // STEP 1: Deploy AccessControlManager
  // ════════════════════════════════════════════════════════════════
  console.log("[1/5] Deploying AccessControlManager...");
  const ACM = await hre.ethers.getContractFactory("AccessControlManager");
  const acm = await ACM.deploy(deployer.address, TIMELOCK_DURATION);
  await acm.waitForDeployment();
  const acmAddr = await acm.getAddress();
  console.log(`  ✅ AccessControlManager : ${acmAddr}`);

  // ════════════════════════════════════════════════════════════════
  // STEP 2: Deploy NonceRegistry
  // ════════════════════════════════════════════════════════════════
  console.log("[2/5] Deploying NonceRegistry...");
  const NR = await hre.ethers.getContractFactory("NonceRegistry");
  const nr = await NR.deploy(deployer.address);
  await nr.waitForDeployment();
  const nrAddr = await nr.getAddress();
  console.log(`  ✅ NonceRegistry        : ${nrAddr}`);

  // ════════════════════════════════════════════════════════════════
  // STEP 3: Deploy AuditRecordLedger
  // ════════════════════════════════════════════════════════════════
  console.log("[3/5] Deploying AuditRecordLedger...");
  const ARL = await hre.ethers.getContractFactory("AuditRecordLedger");
  const arl = await ARL.deploy(deployer.address);
  await arl.waitForDeployment();
  const arlAddr = await arl.getAddress();
  console.log(`  ✅ AuditRecordLedger    : ${arlAddr}`);

  // ════════════════════════════════════════════════════════════════
  // STEP 4: Deploy EzSignLoggingLogicV1 (Implementation)
  // ════════════════════════════════════════════════════════════════
  console.log("[4/5] Deploying EzSignLoggingLogicV1 (Implementation)...");
  const Logic = await hre.ethers.getContractFactory("EzSignLoggingLogicV1");
  const logic = await Logic.deploy(nrAddr, acmAddr, arlAddr);
  await logic.waitForDeployment();
  const logicAddr = await logic.getAddress();
  console.log(`  ✅ LogicV1 (impl)       : ${logicAddr}`);

  // ════════════════════════════════════════════════════════════════
  // STEP 5: Deploy EzSignLoggingProxy (EIP-1967)
  // ════════════════════════════════════════════════════════════════
  console.log("[5/5] Deploying EzSignLoggingProxy...");

  // Encode initialize(initialMaxBatchSize)
  const initData = Logic.interface.encodeFunctionData("initialize", [
    INITIAL_MAX_BATCH_SIZE,
  ]);

  const Proxy = await hre.ethers.getContractFactory("EzSignLoggingProxy");
  const proxy = await Proxy.deploy(logicAddr, deployer.address, initData);
  await proxy.waitForDeployment();
  const proxyAddr = await proxy.getAddress();
  console.log(`  ✅ Proxy (ALAMAT PUBLIK): ${proxyAddr}`);

  // ════════════════════════════════════════════════════════════════
  // SIMPAN HASIL DEPLOY
  // ════════════════════════════════════════════════════════════════
  const deployment = {
    network,
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
    timelockDuration: TIMELOCK_DURATION,
    initialMaxBatchSize: INITIAL_MAX_BATCH_SIZE,
    contracts: {
      AccessControlManager: acmAddr,
      NonceRegistry: nrAddr,
      AuditRecordLedger: arlAddr,
      EzSignLoggingLogicV1: logicAddr,
      EzSignLoggingProxy: proxyAddr,
    },
    note: "Jalankan scripts/configure.js setelah deploy untuk setup otorisasi lintas kontrak.",
  };

  const outPath = path.join(__dirname, `deployment-${network}.json`);
  fs.writeFileSync(outPath, JSON.stringify(deployment, null, 2));
  console.log(`\n  📄 Deployment info saved: ${outPath}`);

  console.log("\n═══════════════════════════════════════════════════════════");
  console.log("  DEPLOYMENT SELESAI — PENTING:");
  console.log("  Jalankan: npx hardhat run scripts/configure.js --network " + network);
  console.log("  untuk mengotorisasi proxy dan menambahkan worker/guarantor.");
  console.log("═══════════════════════════════════════════════════════════\n");

  return deployment;
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Deployment gagal:", error);
    process.exit(1);
  });
