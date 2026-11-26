#!/usr/bin/env node
/**
 * test-e2e/test_milestone_5_rigorous.js
 * 
 * Pengujian Ketat Milestone 5: Remedi & Penegakan Integritas Test Suite E2E (P-06)
 * Membuktikan bahwa:
 * 1. Skrip 00, 05, 07, 08 tidak lagi menghasilkan 'fake pass' / unconditional exit 0.
 * 2. Skrip menghasilkan exit code 1 saat terdeteksi kegagalan sistem downstream, antrean macet, DLQ terisi, atau transaksi nihil.
 * 3. Skrip menghasilkan exit code 0 HANYA jika seluruh tahap tervalidasi sukses secara faktual.
 */

'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { execSync, spawnSync } = require('child_process');
const amqp = require('amqplib');
const axios = require('axios');
const { ethers } = require('ethers');

let passCount = 0;
let failCount = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    console.log(`  [PASS] ${testName} ${details ? '(' + details + ')' : ''}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${testName} ${details ? '(' + details + ')' : ''}`);
    failCount++;
  }
}

async function runMilestone5RigorousTests() {
  console.log('================================================================');
  console.log('   TEST SUITE RIIL MILESTONE 5: INTEGRITAS TEST SUITE E2E       ');
  console.log('================================================================\n');

  // -------------------------------------------------------------
  // BAGIAN 1: Uji Penegakan Integritas M5.1 (00_prasyarat_dan_info.sh)
  // -------------------------------------------------------------
  console.log('--- 1. Validasi Integritas 00_prasyarat_dan_info.sh (M5.1) ---');
  
  // 1.1 Eksekusi normal harus exit 0
  const normal00 = spawnSync('bash', ['test-e2e/00_prasyarat_dan_info.sh'], {
    encoding: 'utf8',
    cwd: path.resolve(__dirname, '..')
  });
  assert(normal00.status === 0, 'M5.1-1: Eksekusi normal 00_prasyarat_dan_info.sh menghasilkan exit 0', `status: ${normal00.status}`);
  assert(normal00.stdout.includes('SIAP UNTUK PENGUJIAN'), 'M5.1-2: Output memuat status SIAP UNTUK PENGUJIAN');

  // 1.2 Eksekusi dengan kegagalan prasyarat (RPC Besu salah port) harus exit 1 (TIDAK LAGI FAKE PASS EXIT 0)
  const fail00 = spawnSync('bash', ['test-e2e/00_prasyarat_dan_info.sh'], {
    encoding: 'utf8',
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, BESU_RPC_URL: 'http://127.0.0.1:59999' }
  });
  assert(fail00.status === 1, 'M5.1-3: Deteksi kegagalan RPC Besu tegas menghasilkan exit code 1', `status: ${fail00.status}`);
  assert(fail00.stdout.includes('PRASYARAT BELUM LENGKAP'), 'M5.1-4: Output mencerminkan status PRASYARAT BELUM LENGKAP');

  // -------------------------------------------------------------
  // BAGIAN 2: Uji Penegakan Integritas M5.2 (05_rantai_middleware_txworker.sh)
  // -------------------------------------------------------------
  console.log('\n--- 2. Validasi Integritas 05_rantai_middleware_txworker.sh (M5.2) ---');

  // 2.1 Eksekusi normal harus exit 0
  const normal05 = spawnSync('bash', ['test-e2e/05_rantai_middleware_txworker.sh'], {
    encoding: 'utf8',
    cwd: path.resolve(__dirname, '..')
  });
  assert(normal05.status === 0, 'M5.2-1: Eksekusi normal 05_rantai_middleware_txworker.sh menghasilkan exit 0', `status: ${normal05.status}`);
  assert(normal05.stdout.includes('Total pesan di DLQ: 0'), 'M5.2-2: Inspeksi Dead Letter Queue (DLQ) aktif dan bernilai 0');
  assert(normal05.stdout.includes('0 pesan menumpuk'), 'M5.2-3: Pesan terproses tanpa penumpukan di antrean middleware');

  // 2.2 Uji Penolakan Mutlak jika DLQ terisi pesan gagal (simulasi injeksi pesan DLQ)
  const rmqConn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
  const ch = await rmqConn.createChannel();
  const testDlqName = 'web2_pending_signature_queue_dlq';
  await ch.assertQueue(testDlqName, { durable: true });
  await ch.sendToQueue(testDlqName, Buffer.from(JSON.stringify({ error: 'simulated_failure', reason: 'unit_test' })));
  await ch.close();
  await rmqConn.close();

  const failDlq05 = spawnSync('bash', ['test-e2e/05_rantai_middleware_txworker.sh'], {
    encoding: 'utf8',
    cwd: path.resolve(__dirname, '..')
  });
  assert(failDlq05.status === 1, 'M5.2-4: Keberadaan pesan di DLQ tegas memicu kegagalan exit code 1', `status: ${failDlq05.status}`);
  assert(failDlq05.stdout.includes('Terdapat pesan tertolak di Dead Letter Queue'), 'M5.2-5: Pesan galat DLQ dilaporkan secara eksplisit');

  // Bersihkan kembali DLQ pengujian
  const cleanConn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
  const cleanCh = await cleanConn.createChannel();
  await cleanCh.purgeQueue(testDlqName);
  await cleanCh.deleteQueue(testDlqName);
  await cleanCh.close();
  await cleanConn.close();

  // -------------------------------------------------------------
  // BAGIAN 3: Uji Penegakan Integritas M5.3 (07_end_to_end_onchain.sh)
  // -------------------------------------------------------------
  console.log('\n--- 3. Validasi Integritas 07_end_to_end_onchain.sh (M5.3) ---');

  // 3.1 Eksekusi normal harus exit 0 dan membuktikan mined receipt status 0x1
  const normal07 = spawnSync('bash', ['test-e2e/07_end_to_end_onchain.sh'], {
    encoding: 'utf8',
    cwd: path.resolve(__dirname, '..')
  });
  assert(normal07.status === 0, 'M5.3-1: Eksekusi normal 07_end_to_end_onchain.sh menghasilkan exit 0', `status: ${normal07.status}`);
  assert(normal07.stdout.includes('status=0x1 (SUCCESS)'), 'M5.3-2: Mined transaction receipt berstatus 0x1 (SUCCESS)');
  assert(normal07.stdout.includes('STATUS E2E: LULUS'), 'M5.3-3: Output akhir mencatat STATUS E2E: LULUS');

  // 3.2 Uji Penolakan Mutlak jika transaksi wallet pool nihil (simulasi WALLET_POOL dompet fiktif)
  const fail07 = spawnSync('bash', ['test-e2e/07_end_to_end_onchain.sh'], {
    encoding: 'utf8',
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, WALLET_POOL: '0x000000000000000000000000000000000000dEaD' }
  });
  assert(fail07.status === 1, 'M5.3-4: Transaksi on-chain nihil tegas memicu kegagalan exit code 1 (TIDAK LAGI FAKE PASS)', `status: ${fail07.status}`);
  assert(fail07.stdout.includes('STATUS E2E: GAGAL'), 'M5.3-5: Output mencatat STATUS E2E: GAGAL');

  // -------------------------------------------------------------
  // BAGIAN 4: Uji Penegakan Integritas M5.4 (08_beban_konkuren.sh)
  // -------------------------------------------------------------
  console.log('\n--- 4. Validasi Integritas 08_beban_konkuren.sh (M5.4) ---');

  // 4.1 Eksekusi beban dengan downstream verification harus exit 0
  const normal08 = spawnSync('bash', ['test-e2e/08_beban_konkuren.sh'], {
    encoding: 'utf8',
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, TOTAL: '50', CONCURRENCY: '25' }
  });
  assert(normal08.status === 0, 'M5.4-1: Eksekusi beban konkuren 08_beban_konkuren.sh menghasilkan exit 0', `status: ${normal08.status}`);
  assert(normal08.stdout.includes('Antrean telah tuntas dikonsumsi oleh TX-Worker'), 'M5.4-2: Verifikasi downstream antrean tuntas dikonsumsi (drain)');
  assert(normal08.stdout.includes('Tidak ada pesan yang dialihkan ke DLQ'), 'M5.4-3: Verifikasi downstream 0 pesan dialihkan ke DLQ');
  assert(normal08.stdout.includes('Nonce seluruh dompet tetap sinkron (Drift = 0)'), 'M5.4-4: Verifikasi downstream nonce drift = 0 terjaga');

  // -------------------------------------------------------------
  // BAGIAN 5: Validasi Eksekusi Penuh Runner (run_all.sh)
  // -------------------------------------------------------------
  console.log('\n--- 5. Validasi Runner Terpadu (run_all.sh) ---');
  const runAll = spawnSync('bash', ['test-e2e/run_all.sh'], {
    encoding: 'utf8',
    cwd: path.resolve(__dirname, '..')
  });
  assert(runAll.status === 0, 'M5-Runner: run_all.sh menghasilkan exit code 0', `status: ${runAll.status}`);
  assert(runAll.stdout.includes('Total: 9  |  Lulus: 9  |  Gagal: 0'), 'M5-Runner: Seluruh 9 skenario teruji LULUS secara faktual');

  // -------------------------------------------------------------
  // KESIMPULAN
  // -------------------------------------------------------------
  console.log('\n================================================================');
  console.log(`HASIL AKHIR TEST SUITE MILESTONE 5: ${passCount} LULUS, ${failCount} GAGAL`);
  console.log('================================================================');
  
  if (failCount === 0) {
    console.log('>>> SEMUA PENGUJIAN MILESTONE 5 LULUS SESUAI FAKTA NYATA <<<');
    process.exit(0);
  } else {
    console.error('>>> TERDAPAT PENGUJIAN MILESTONE 5 YANG GAGAL <<<');
    process.exit(1);
  }
}

runMilestone5RigorousTests().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
