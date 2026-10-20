/**
 * @title Configure EzSign — Post-Deployment Setup
 * @notice Mengotorisasi proxy lintas kontrak, menambahkan worker dan guarantor.
 *
 * Prasyarat: deployment-{network}.json harus ada (dari scripts/deploy.js)
 *
 * Yang dilakukan:
 *   1. Otorisasi Proxy sebagai consumer di NonceRegistry
 *   2. Otorisasi Proxy sebagai caller di AuditRecordLedger
 *   3. Otorisasi Proxy sebagai caller di AccessControlManager
 *   4. Tambahkan daftar worker (wallet pool TX-Worker)
 *   5. Tambahkan daftar guarantor
 */

const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [admin] = await hre.ethers.getSigners();
  const network = hre.network.name;

  // ════════════════════════════════════════════════════════════════
  // LOAD DEPLOYMENT INFO
  // ════════════════════════════════════════════════════════════════
  const deployPath = path.join(__dirname, `deployment-${network}.json`);
  if (!fs.existsSync(deployPath)) {
    console.error(`❌ File ${deployPath} tidak ditemukan. Jalankan deploy.js dulu.`);
    process.exit(1);
  }

  const deployment = JSON.parse(fs.readFileSync(deployPath, "utf8"));
  const c = deployment.contracts;

  console.log("═══════════════════════════════════════════════════════════");
  console.log("  EZSIGN LOGGING — POST-DEPLOYMENT CONFIGURATION");
  console.log("═══════════════════════════════════════════════════════════");
  console.log(`  Network : ${network}`);
  console.log(`  Admin   : ${admin.address}`);
  console.log(`  Proxy   : ${c.EzSignLoggingProxy}`);
  console.log("═══════════════════════════════════════════════════════════\n");

  // ════════════════════════════════════════════════════════════════
  // KONFIGURASI: Alamat worker dan guarantor
  // Sesuaikan dengan wallet pool TX-Worker Anda
  // ════════════════════════════════════════════════════════════════
  const WORKERS = (process.env.WORKER_ADDRESSES || "").split(",").filter(Boolean);
  const GUARANTORS = (process.env.GUARANTOR_ADDRESSES || "").split(",").filter(Boolean);

  // ════════════════════════════════════════════════════════════════
  // Attach kontrak
  // ════════════════════════════════════════════════════════════════
  const acm = await hre.ethers.getContractAt("AccessControlManager", c.AccessControlManager);
  const nr = await hre.ethers.getContractAt("NonceRegistry", c.NonceRegistry);
  const arl = await hre.ethers.getContractAt("AuditRecordLedger", c.AuditRecordLedger);

  const proxyAddr = c.EzSignLoggingProxy;

  // ════════════════════════════════════════════════════════════════
  // STEP 1: Otorisasi Proxy di NonceRegistry
  // ════════════════════════════════════════════════════════════════
  console.log("[1/5] Otorisasi Proxy di NonceRegistry...");
  let tx = await nr.setAuthorizedConsumer(proxyAddr, true);
  await tx.wait();
  console.log("  ✅ NonceRegistry.setAuthorizedConsumer(proxy, true)");

  // ════════════════════════════════════════════════════════════════
  // STEP 2: Otorisasi Proxy di AuditRecordLedger
  // ════════════════════════════════════════════════════════════════
  console.log("[2/5] Otorisasi Proxy di AuditRecordLedger...");
  tx = await arl.setAuthorizedCaller(proxyAddr, true);
  await tx.wait();
  console.log("  ✅ AuditRecordLedger.setAuthorizedCaller(proxy, true)");

  // ════════════════════════════════════════════════════════════════
  // STEP 3: Otorisasi Proxy di AccessControlManager
  // ════════════════════════════════════════════════════════════════
  console.log("[3/5] Otorisasi Proxy di AccessControlManager...");
  tx = await acm.setAuthorizedCaller(proxyAddr, true);
  await tx.wait();
  console.log("  ✅ AccessControlManager.setAuthorizedCaller(proxy, true)");

  // ════════════════════════════════════════════════════════════════
  // STEP 4: Tambahkan Workers
  // ════════════════════════════════════════════════════════════════
  console.log(`[4/5] Menambahkan ${WORKERS.length} worker(s)...`);
  for (const worker of WORKERS) {
    const addr = worker.trim();
    if (addr) {
      const alreadyWorker = await acm.isWorker(addr);
      if (alreadyWorker) {
        console.log(`  ℹ️  Worker sudah terdaftar: ${addr}`);
      } else {
        tx = await acm.addWorker(addr);
        await tx.wait();
        console.log(`  ✅ Worker ditambahkan: ${addr}`);
      }
    }
  }
  if (WORKERS.length === 0) {
    console.log("  ⚠️  Tidak ada WORKER_ADDRESSES di env. Tambahkan manual nanti.");
  }

  // ════════════════════════════════════════════════════════════════
  // STEP 5: Tambahkan Guarantors
  // ════════════════════════════════════════════════════════════════
  console.log(`[5/5] Menambahkan ${GUARANTORS.length} guarantor(s)...`);
  for (const guarantor of GUARANTORS) {
    const addr = guarantor.trim();
    if (addr) {
      const alreadyGuarantor = await acm.isGuarantor(addr);
      if (alreadyGuarantor) {
        console.log(`  ℹ️  Guarantor sudah terdaftar: ${addr}`);
      } else {
        tx = await acm.addGuarantor(addr);
        await tx.wait();
        console.log(`  ✅ Guarantor ditambahkan: ${addr}`);
      }
    }
  }
  if (GUARANTORS.length === 0) {
    console.log("  ⚠️  Tidak ada GUARANTOR_ADDRESSES di env. Tambahkan manual nanti.");
  }

  // ════════════════════════════════════════════════════════════════
  // VERIFIKASI
  // ════════════════════════════════════════════════════════════════
  console.log("\n── Verifikasi konfigurasi ──");

  const isNrAuth = await nr.isAuthorizedConsumer(proxyAddr);
  const isArlAuth = await arl.isAuthorizedCaller(proxyAddr);
  const isAcmAuth = await acm.isAuthorizedCaller(proxyAddr);
  const workerCount = await acm.getWorkerCount();
  const guarantorCount = await acm.getGuarantorCount();

  console.log(`  NonceRegistry authorized  : ${isNrAuth}`);
  console.log(`  AuditRecordLedger authorized : ${isArlAuth}`);
  console.log(`  AccessControlManager authorized : ${isAcmAuth}`);
  console.log(`  Total workers             : ${workerCount}`);
  console.log(`  Total guarantors          : ${guarantorCount}`);

  console.log("\n═══════════════════════════════════════════════════════════");
  console.log("  KONFIGURASI SELESAI");
  console.log("═══════════════════════════════════════════════════════════\n");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Configuration gagal:", error);
    process.exit(1);
  });
