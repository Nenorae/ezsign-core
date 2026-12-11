/**
 * @title Deploy GoldToken (IDRT)
 * @notice Deploy kontrak ERC-20 Rupiah Token (IDRT) ke jaringan Besu aktif
 *         dan menyimpan artefak deployment ke scripts/deployment-idrt-<network>.json.
 */

const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const networkName = hre.network.name;
  const netInfo = await hre.ethers.provider.getNetwork();
  const chainId = Number(netInfo.chainId);

  const TOKEN_NAME = process.env.IDRT_NAME || "Rupiah Token";
  const TOKEN_SYMBOL = process.env.IDRT_SYMBOL || "IDRT";
  const INITIAL_SUPPLY_WHOLE = BigInt(process.env.IDRT_INITIAL_SUPPLY || "100000000"); // 100 juta IDRT

  console.log("═══════════════════════════════════════════════════════════");
  console.log("  GOLDTOKEN (IDRT) — DEPLOYMENT");
  console.log("═══════════════════════════════════════════════════════════");
  console.log(`  Network  : ${networkName} (Chain ID: ${chainId})`);
  console.log(`  Deployer : ${deployer.address}`);
  console.log(`  Token    : ${TOKEN_NAME} (${TOKEN_SYMBOL}, 18 decimals)`);
  console.log(`  Supply   : ${INITIAL_SUPPLY_WHOLE.toString()} ${TOKEN_SYMBOL}`);

  const GoldToken = await hre.ethers.getContractFactory("GoldToken");
  const token = await GoldToken.deploy(TOKEN_NAME, TOKEN_SYMBOL, INITIAL_SUPPLY_WHOLE);
  await token.waitForDeployment();

  const tokenAddress = await token.getAddress();
  const deployTx = token.deploymentTransaction();
  const receipt = await deployTx.wait(1);

  const onChainName = await token.name();
  const onChainSymbol = await token.symbol();
  const onChainDecimals = Number(await token.decimals());
  const onChainSupply = await token.totalSupply();
  const onChainOwner = await token.owner();

  console.log(`  ✅ GoldToken (IDRT) deployed : ${tokenAddress}`);
  console.log(`  ✅ Block Number              : ${receipt.blockNumber}`);
  console.log(`  ✅ Tx Hash                   : ${deployTx.hash}`);
  console.log(`  ✅ On-chain name/symbol/dec  : ${onChainName} / ${onChainSymbol} / ${onChainDecimals}`);
  console.log(`  ✅ Total Supply (wei)        : ${onChainSupply.toString()}`);
  console.log(`  ✅ Owner                     : ${onChainOwner}`);

  const artifact = {
    network: networkName,
    chainId,
    contractName: "GoldToken",
    name: onChainName,
    symbol: onChainSymbol,
    decimals: onChainDecimals,
    address: tokenAddress,
    owner: onChainOwner,
    deployTxHash: deployTx.hash,
    blockNumber: receipt.blockNumber,
    deployedAt: new Date().toISOString()
  };

  const outPath = path.join(__dirname, `deployment-idrt-${networkName}.json`);
  fs.writeFileSync(outPath, JSON.stringify(artifact, null, 2));
  console.log(`  📄 Deployment artifact saved : ${outPath}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("❌ GoldToken deployment gagal:", err);
    process.exit(1);
  });
