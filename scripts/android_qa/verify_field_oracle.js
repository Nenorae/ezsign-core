#!/usr/bin/env node
/**
 * verify_field_oracle.js — Oracle Lintas-Lapis Uji Lapangan Android (E2..E24)
 *
 * Memverifikasi status nyata pada PostgreSQL (`ezsign.*`), Hyperledger Besu RPC,
 * QrypScan GraphQL, dan calldata EIP-712 (`verify_web3_signature.js`) tanpa
 * mempercayai layar HP semata.
 *
 * Pemakaian:
 *   node verify_field_oracle.js --snapshot --wallet <0x...>
 *   node verify_field_oracle.js --scenario E4 --wallet <0x...>
 *   node verify_field_oracle.js --scenario E5 --wallet <0x...>
 *   node verify_field_oracle.js --scenario E6 --wallet <0x...> --tx <txHash>
 *   node verify_field_oracle.js --scenario E9 --wallet <0x...> --tx <txHash> [--nmid ID1020000003311]
 *   node verify_field_oracle.js --scenario E19 --wallet <0x...> --tx1 <tx1> --tx2 <tx2>
 *   node verify_field_oracle.js --scenario E22 --wallet <0x...> --tx <tx1,tx2,...>
 *   node verify_field_oracle.js --scenario E24 --wallet <0x...> [--since 2026-12-17T00:00:00Z]
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const EZSIGN_DIR = process.env.EZSIGN_DIR || '/home/ganen/ezsign-core';
const QRYPTA_DIR = process.env.QRYPTA_DIR || '/home/ganen/qrypta';

function loadModule(pkgName) {
  try {
    return require(pkgName);
  } catch {
    return require(path.join(EZSIGN_DIR, 'node_modules', pkgName));
  }
}

const dotenv = loadModule('dotenv');
const { ethers } = loadModule('ethers');
const { Pool } = loadModule('pg');
const { verifyWeb3Transaction } = require(path.join(QRYPTA_DIR, 'tools', 'verify_web3_signature.js'));

const envPath = path.join(EZSIGN_DIR, '.env');
if (fs.existsSync(envPath)) {
  const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
  for (const [k, v] of Object.entries(parsed)) {
    if (!(k in process.env)) {
      process.env[k] = v;
    }
  }
}

const DEFAULT_RPC_URL = process.env.EXTERNAL_RPC_URL || process.env.RPC_URL || 'https://besu.nenorae.my.id';
const DEFAULT_DB_URL = process.env.DATABASE_URL || 'postgres://postgres:qrypta@localhost:5432/qrypscan_db';
const DEFAULT_IDRT = process.env.IDRT_CONTRACT_ADDRESS || '0x338F940F4231662Dd9a689DdC4691450de932Be5';
const DEFAULT_BAPENDA = process.env.BAPENDA_TREASURY_ADDRESS || '0x3565E871c841A8cE127B0e05Eb512a865F93845B';
const DEFAULT_GRAPHQL_URL = process.env.GRAPHQL_URL || 'https://indexer.nenorae.my.id/graphql';

const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
  'event Transfer(address indexed from, address indexed to, uint256 value)'
];

function parseArgs(argv) {
  const opts = { txList: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--scenario' && i + 1 < argv.length) opts.scenario = argv[++i].toUpperCase();
    else if (a === '--wallet' && i + 1 < argv.length) opts.wallet = argv[++i];
    else if (a === '--tx' && i + 1 < argv.length) {
      for (const h of argv[++i].split(',')) {
        if (h.trim()) opts.txList.push(h.trim());
      }
    } else if (a === '--tx1' && i + 1 < argv.length) opts.tx1 = argv[++i];
    else if (a === '--tx2' && i + 1 < argv.length) opts.tx2 = argv[++i];
    else if (a === '--nmid' && i + 1 < argv.length) opts.nmid = argv[++i];
    else if (a === '--session' && i + 1 < argv.length) opts.session = argv[++i];
    else if (a === '--since' && i + 1 < argv.length) opts.since = argv[++i];
    else if (a === '--rpc' && i + 1 < argv.length) opts.rpc = argv[++i];
    else if (a === '--snapshot') opts.snapshot = true;
    else if (a === '--help' || a === '-h') opts.help = true;
  }
  return opts;
}

async function queryGraphQlTx(graphqlUrl, txHash) {
  try {
    const res = await fetch(graphqlUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'query($h:String!){ transactionByHash(hash:$h){ hash blockNumber status from to } }',
        variables: { h: txHash.toLowerCase() }
      })
    });
    if (!res.ok) return null;
    const j = await res.json();
    return j?.data?.transactionByHash || null;
  } catch {
    return null;
  }
}

async function checkErc20Transfer({ provider, idrtAddr, txHash, expectedFrom, expectedTo, expectedWholeAmount = null }) {
  const receipt = await provider.getTransactionReceipt(txHash);
  const tx = await provider.getTransaction(txHash);
  if (!receipt || !tx) {
    throw new Error(`Transaksi ${txHash} belum ditemukan di RPC.`);
  }
  if (receipt.status !== 1) {
    throw new Error(`Transaksi ${txHash} gagal on-chain (status=${receipt.status}).`);
  }
  const iface = new ethers.Interface(ERC20_ABI);
  const idrt = new ethers.Contract(idrtAddr, ERC20_ABI, provider);
  const decimals = Number(await idrt.decimals());
  const transfers = [];
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== idrtAddr.toLowerCase()) continue;
    try {
      const parsed = iface.parseLog(log);
      if (parsed && parsed.name === 'Transfer') {
        transfers.push({
          from: ethers.getAddress(parsed.args[0]),
          to: ethers.getAddress(parsed.args[1]),
          valueRaw: parsed.args[2],
          valueFormatted: ethers.formatUnits(parsed.args[2], decimals)
        });
      }
    } catch {
      // ignore unrelated log
    }
  }
  const matched = transfers.find((t) => {
    const fromOk = !expectedFrom || t.from.toLowerCase() === expectedFrom.toLowerCase();
    const toOk = !expectedTo || t.to.toLowerCase() === expectedTo.toLowerCase();
    const amtOk =
      expectedWholeAmount === null ||
      t.valueRaw === BigInt(expectedWholeAmount) * (10n ** BigInt(decimals));
    return fromOk && toOk && amtOk;
  });
  return { receipt, tx, transfers, matched, decimals };
}

async function getWalletChainStats(rpcUrl, idrtAddr, wallet) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_chainId', params: [], id: 1 }),
    signal: AbortSignal.timeout(4000)
  });
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status} (${rpcUrl})`);
  }
  const rpcJson = await res.json();
  if (rpcJson.error || !rpcJson.result) {
    throw new Error(`RPC eth_chainId error: ${JSON.stringify(rpcJson.error || rpcJson)}`);
  }
  const chainId = Number(BigInt(rpcJson.result));
  const staticProvider = new ethers.JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true });
  try {
    const [ethWei, noncePending] = await Promise.all([
      staticProvider.getBalance(wallet),
      staticProvider.getTransactionCount(wallet, 'pending')
    ]);
    const idrt = new ethers.Contract(idrtAddr, ERC20_ABI, staticProvider);
    const [bal, dec, sym] = await Promise.all([idrt.balanceOf(wallet), idrt.decimals(), idrt.symbol()]);
    return {
      chainId,
      eth: ethers.formatEther(ethWei),
      noncePending,
      idrt: ethers.formatUnits(bal, dec),
      symbol: sym
    };
  } finally {
    staticProvider.destroy();
  }
}

async function getWalletDbRecords(pool, wallet, sinceIso = null) {
  const wLower = wallet.toLowerCase();
  const btidRes = await pool.query(
    `SELECT credential_id, btid_number, wallet_address, visa_type, visa_source, liveness_mode, liveness_verified, issued_at
     FROM ezsign.btid_credentials
     WHERE LOWER(wallet_address) = $1
     ORDER BY issued_at DESC`,
    [wLower]
  );

  const verifRes = await pool.query(
    `SELECT session_id, merchant_id, merchant_name, status, correlation_id, created_at, updated_at
     FROM ezsign.verification_requests
     WHERE LOWER(target_wallet) = $1
     ORDER BY created_at DESC
     LIMIT 25`,
    [wLower]
  );

  const btids = btidRes.rows.map((r) => r.btid_number);
  let auditRows = [];
  if (btids.length > 0) {
    const params = [btids];
    let sinceSql = '';
    if (sinceIso) {
      params.push(sinceIso);
      sinceSql = 'AND alc.queued_at >= $2::timestamptz';
    }
    const auditRes = await pool.query(
      `SELECT im.uuid AS btid, alc.correlation_id, alc.status, alc.client_type, alc.target_queue, alc.tx_hash, alc.block_number, alc.queued_at, alc.confirmed_at
       FROM ezsign.identity_mappings im
       JOIN ezsign.audit_log_cache alc ON alc.user_hash = im.user_hash
       WHERE im.uuid = ANY($1) ${sinceSql}
       ORDER BY alc.queued_at DESC
       LIMIT 50`,
      params
    );
    auditRows = auditRes.rows;
  }

  return { btidRows: btidRes.rows, verifRows: verifRes.rows, auditRows };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.scenario && !opts.snapshot)) {
    console.log('Pemakaian:');
    console.log('  node verify_field_oracle.js --snapshot --wallet <0x...>');
    console.log('  node verify_field_oracle.js --scenario E4|E5|E6|E9|E13|E14|E15|E17|E19|E22|E24 --wallet <0x...> [--tx <hash>]');
    process.exit(opts.help ? 0 : 1);
  }

  const rpcUrl = opts.rpc || DEFAULT_RPC_URL;
  let lazyProvider = null;
  const getProvider = () => {
    if (!lazyProvider) {
      lazyProvider = new ethers.JsonRpcProvider(rpcUrl);
    }
    return lazyProvider;
  };
  const pool = new Pool({ connectionString: DEFAULT_DB_URL });

  try {
    const wallet = opts.wallet ? ethers.getAddress(opts.wallet) : null;

    if (opts.snapshot) {
      if (!wallet) throw new Error('--wallet wajib untuk --snapshot');
      const [chain, db] = await Promise.all([
        getWalletChainStats(rpcUrl, DEFAULT_IDRT, wallet).catch((err) => ({
          error: err.message
        })),
        getWalletDbRecords(pool, wallet, opts.since)
      ]);
      console.log(JSON.stringify({ wallet, rpcUrl, chain, db }, null, 2));
      return;
    }

    const sc = opts.scenario;
    console.log(`=== [ORACLE FIELD QA] Skenario ${sc} ===`);

    if (sc === 'E4') {
      if (!wallet) throw new Error('--wallet wajib');
      const db = await getWalletDbRecords(pool, wallet);
      const ok = db.btidRows.length === 0;
      console.log(`  btid_credentials count=${db.btidRows.length} -> ${ok ? '✅ PASS (kosong)' : '❌ FAIL (ada data BTID)'}`);
      process.exit(ok ? 0 : 1);
    }

    if (sc === 'E5' || sc === 'E17') {
      if (!wallet) throw new Error('--wallet wajib');
      const db = await getWalletDbRecords(pool, wallet);
      const row = db.btidRows[0];
      const formatOk = Boolean(row && /^BTID-\d{4}-\d{4}-\d{4}$/.test(row.btid_number) && row.btid_number !== 'BTID-2026-4471-0938');
      const livenessOk = Boolean(row && row.liveness_mode === 'SIMULATED' && row.liveness_verified === false);
      console.log('  Record:', row || null);
      console.log(`  Format BTID : ${formatOk ? '✅ PASS' : '❌ FAIL'}`);
      console.log(`  Liveness    : ${livenessOk ? '✅ PASS (SIMULATED, verified=false)' : '❌ FAIL'}`);
      process.exit(formatOk && livenessOk ? 0 : 1);
    }

    if (sc === 'E6') {
      if (!wallet || opts.txList.length === 0) throw new Error('--wallet dan --tx wajib untuk E6');
      const res = await checkErc20Transfer({
        provider: getProvider(),
        idrtAddr: DEFAULT_IDRT,
        txHash: opts.txList[0],
        expectedFrom: wallet,
        expectedTo: DEFAULT_BAPENDA,
        expectedWholeAmount: 150000
      });
      const chain = await getWalletChainStats(rpcUrl, DEFAULT_IDRT, wallet);
      const ok = Boolean(res.matched);
      console.log(`  Block=#${res.receipt.blockNumber}, Transfers=${JSON.stringify(res.transfers)}`);
      console.log(`  Saldo Wallet Kini: ${chain.idrt} ${chain.symbol} (ETH=${chain.eth})`);
      console.log(`  E6 Verdict : ${ok ? '✅ PASS (150.000 IDRT -> Bapenda)' : '❌ FAIL'}`);
      process.exit(ok ? 0 : 1);
    }

    if (sc === 'E9') {
      if (!wallet || opts.txList.length === 0) throw new Error('--wallet dan --tx wajib untuk E9');
      const nmid = opts.nmid || 'ID1020000003311';
      const mRes = await pool.query('SELECT merchant_id, display_name, wallet_address FROM ezsign.konsorsium_merchants WHERE nmid=$1 LIMIT 1', [nmid]);
      if (mRes.rowCount === 0) throw new Error(`Merchant NMID ${nmid} tidak ada di DB.`);
      const merchant = mRes.rows[0];
      const res = await checkErc20Transfer({
        provider: getProvider(),
        idrtAddr: DEFAULT_IDRT,
        txHash: opts.txList[0],
        expectedFrom: wallet,
        expectedTo: merchant.wallet_address
      });
      const gql = await queryGraphQlTx(DEFAULT_GRAPHQL_URL, opts.txList[0]);
      console.log(`  Merchant : ${merchant.merchant_id} (${merchant.display_name}) -> ${merchant.wallet_address}`);
      console.log(`  Transfer : ${JSON.stringify(res.transfers)}`);
      console.log(`  QrypScan : ${gql ? `indexed block #${gql.blockNumber}` : 'belum/tidak terindeks saat cek'}`);
      process.exit(res.matched ? 0 : 1);
    }

    if (sc === 'E19') {
      if (!wallet || !opts.tx1 || !opts.tx2) throw new Error('--wallet, --tx1, dan --tx2 wajib untuk E19');
      const rpcProvider = getProvider();
      const [r1, t1, r2, t2] = await Promise.all([
        rpcProvider.getTransactionReceipt(opts.tx1),
        rpcProvider.getTransaction(opts.tx1),
        rpcProvider.getTransactionReceipt(opts.tx2),
        rpcProvider.getTransaction(opts.tx2)
      ]);
      const ok1 = r1 && r1.status === 1 && t1.from.toLowerCase() === wallet.toLowerCase();
      const ok2 = r2 && r2.status === 1 && t2.from.toLowerCase() === wallet.toLowerCase();
      const nonceSeq = Boolean(t1 && t2 && Number(t2.nonce) === Number(t1.nonce) + 1);
      console.log(`  TX1: status=${r1?.status}, nonce=${t1?.nonce}, block=${r1?.blockNumber}`);
      console.log(`  TX2: status=${r2?.status}, nonce=${t2?.nonce}, block=${r2?.blockNumber}`);
      console.log(`  Nonce Berurutan (N, N+1): ${nonceSeq ? '✅ PASS' : '❌ FAIL'}`);
      process.exit(ok1 && ok2 && nonceSeq ? 0 : 1);
    }

    if (sc === 'E22') {
      if (!wallet || opts.txList.length === 0) throw new Error('--wallet dan --tx wajib untuk E22');
      let allPass = true;
      for (const txHash of opts.txList) {
        const res = await verifyWeb3Transaction({ txHash, expectedWallet: wallet, rpcUrl });
        console.log(`  TX ${txHash}: block=#${res.blockNumber}, recoveredClient=${res.recoveredClient}, pass=${res.passed}`);
        if (!res.passed) allPass = false;
      }
      process.exit(allPass ? 0 : 1);
    }

    if (sc === 'E13' || sc === 'E14' || sc === 'E15' || sc === 'E24') {
      if (!wallet) throw new Error('--wallet wajib');
      const db = await getWalletDbRecords(pool, wallet, opts.since);
      console.log(`  BTIDs        : ${db.btidRows.map((r) => r.btid_number).join(', ') || 'none'}`);
      console.log(`  Verif Reqs   : ${db.verifRows.length}`);
      console.log(`  Audit Rows   : ${db.auditRows.length}`);
      for (const a of db.auditRows.slice(0, 12)) {
        console.log(`    - ${a.queued_at.toISOString()} | ${a.status} | ${a.target_queue} | tx=${a.tx_hash || '-'} | corr=${a.correlation_id}`);
      }
      if (sc === 'E24') {
        const eip191Rows = db.auditRows.filter((r) => r.status === 'EIP191_VERIFIED');
        const idemRes = await pool.query(
          `SELECT idempotency_key, status, response_status, created_at
           FROM ezsign.idempotency_keys
           WHERE endpoint = '/api/v1/web3/verify-eip191'
             ${opts.since ? 'AND created_at >= $1::timestamptz' : ''}
           ORDER BY created_at DESC
           LIMIT 20`,
          opts.since ? [opts.since] : []
        );
        const uniqueCorr = new Set(eip191Rows.map((r) => r.correlation_id));
        const ok = eip191Rows.length === 5 && uniqueCorr.size === 5;
        console.log(`  EIP191_VERIFIED rows=${eip191Rows.length} (unique=${uniqueCorr.size}), idempotency_keys=${idemRes.rowCount}`);
        console.log(`  E24 Verdict : ${ok ? '✅ PASS (tepat 5 entri unik)' : '⚠️  Cek jumlah/window --since'}`);
        process.exit(ok ? 0 : 1);
      }
      process.exit(0);
    }

    throw new Error(`Skenario tidak dikenal: ${sc}`);
  } finally {
    try {
      if (lazyProvider) lazyProvider.destroy();
    } catch {}
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`❌ [ORACLE ERROR] ${err.message}`);
  process.exit(1);
});
