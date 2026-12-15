require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config({ path: "../.env" });

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      evmVersion: "paris",
    },
  },

  networks: {
    // Hardhat built-in untuk testing cepat
    hardhat: {
      chainId: 1337,
      gas: "auto",
      gasPrice: 0,
      initialBaseFeePerGas: 0,
      allowUnlimitedContractSize: true,
    },

    // Besu QBFT lokal — Node RPC (Node 5/6)
    besu_local: {
      url: process.env.BESU_RPC_URL || "http://127.0.0.1:8545",
      chainId: parseInt(process.env.BESU_CHAIN_ID || "1337"),
      gasPrice: 0,
      gas: 8_000_000,
      // Accounts: diambil dari env atau gunakan default Hardhat
      accounts: process.env.DEPLOYER_PRIVATE_KEY
        ? [process.env.DEPLOYER_PRIVATE_KEY]
        : [],
      timeout: 60_000,
    },

    // Besu QBFT production
    besu: {
      url:
        process.env.EXTERNAL_RPC_URL ||
        (process.env.BESU_RPC_URL && !/^(https?:\/\/)?(127\.0\.0\.1|localhost)(:\d+)?/i.test(process.env.BESU_RPC_URL)
          ? process.env.BESU_RPC_URL
          : "https://besu.nenorae.my.id"),
      chainId: parseInt(process.env.BESU_CHAIN_ID || "1337"),
      gasPrice: 0,
      gas: 8_000_000,
      accounts: process.env.DEPLOYER_PRIVATE_KEY
        ? [process.env.DEPLOYER_PRIVATE_KEY]
        : [],
      timeout: 120_000,
    },
  },

  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },

  mocha: {
    timeout: 120_000,
  },
};
