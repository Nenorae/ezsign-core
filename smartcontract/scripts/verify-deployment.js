/**
 * @title Verify Deployment
 * @notice Memverifikasi semua kontrak ter-deploy dengan benar dan saling terhubung
 */

const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const network = hre.network.name;
  const deployPath = path.join(__dirname, `deployment-${network}.json`);

  if (!fs.existsSync(deployPath)) {
    console.error(`❌ File ${deployPath} tidak ditemukan.`);
    process.exit(1);
  }

  const deployment = JSON.parse(fs.readFileSync(deployPath, "utf8"));
  const c = deployment.contracts;

  console.log("═══════════════════════════════════════════════════════════");
  console.log("  EZSIGN LOGGING — DEPLOYMENT VERIFICATION");
  console.log("═══════════════════════════════════════════════════════════\n");

  let allPassed = true;

  function check(label, condition) {
    if (condition) {
      console.log(`  ✅ ${label}`);
    } else {
      console.log(`  ❌ ${label}`);
      allPassed = false;
    }
  }

  // Attach via proxy (sebagai non-admin agar bisa akses fallback)
  // Catatan: Pada Transparent Proxy, admin tidak boleh memanggil fungsi implementasi via fallback.
  // Gunakan caller address acak/non-admin untuk static call.
  const nonAdminSigner = await hre.ethers.getImpersonatedSigner("0x0000000000000000000000000000000000000001").catch(() => null) 
    || new hre.ethers.VoidSigner("0x0000000000000000000000000000000000000001", hre.ethers.provider);

  const logic = (await hre.ethers.getContractAt("EzSignLoggingLogicV1", c.EzSignLoggingProxy)).connect(nonAdminSigner);
  const acm = await hre.ethers.getContractAt("AccessControlManager", c.AccessControlManager);
  const nr = await hre.ethers.getContractAt("NonceRegistry", c.NonceRegistry);
  const arl = await hre.ethers.getContractAt("AuditRecordLedger", c.AuditRecordLedger);

  // Cek kontrak version
  const version = await logic.CONTRACT_VERSION();
  check(`Contract version = "${version}"`, version === "1.0.0");

  // Cek maxBatchSize
  const batchSize = await logic.maxBatchSize();
  check(`maxBatchSize = ${batchSize}`, batchSize > 0n);

  // Cek immutable dependencies
  const nrAddr = await logic.nonceRegistry();
  check(`nonceRegistry → ${nrAddr}`, nrAddr.toLowerCase() === c.NonceRegistry.toLowerCase());

  const acmAddr = await logic.accessControl();
  check(`accessControl → ${acmAddr}`, acmAddr.toLowerCase() === c.AccessControlManager.toLowerCase());

  const arlAddr = await logic.auditLedger();
  check(`auditLedger → ${arlAddr}`, arlAddr.toLowerCase() === c.AuditRecordLedger.toLowerCase());

  // Cek otorisasi lintas kontrak
  const proxyAddr = c.EzSignLoggingProxy;
  const isNrAuth = await nr.isAuthorizedConsumer(proxyAddr);
  check(`NonceRegistry authorized proxy`, isNrAuth);

  const isArlAuth = await arl.isAuthorizedCaller(proxyAddr);
  check(`AuditRecordLedger authorized proxy`, isArlAuth);

  // Cek admin
  const admin = await acm.admin();
  check(`ACM admin = ${admin}`, admin !== hre.ethers.ZeroAddress);

  // Cek paused states
  const acmPaused = await acm.isPaused();
  check(`ACM not paused`, !acmPaused);

  const nrPaused = await nr.isPaused();
  check(`NonceRegistry not paused`, !nrPaused);

  const arlPaused = await arl.isPaused();
  check(`AuditRecordLedger not paused`, !arlPaused);

  const logicPaused = await logic.isPaused();
  check(`Logic not paused`, !logicPaused);

  console.log("\n═══════════════════════════════════════════════════════════");
  if (allPassed) {
    console.log("  ✅ SEMUA VERIFIKASI LULUS");
  } else {
    console.log("  ❌ ADA VERIFIKASI YANG GAGAL — PERIKSA OUTPUT DI ATAS");
  }
  console.log("═══════════════════════════════════════════════════════════\n");
  return allPassed;
}

main()
  .then((ok) => process.exit(ok ? 0 : 1))
  .catch((error) => {
    console.error("❌ Verification gagal:", error);
    process.exit(1);
  });
