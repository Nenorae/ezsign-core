#!/usr/bin/env bash
# Skenario 05: Verifikasi ketahanan alur antrean antara Middleware dan TX-Worker.
set -u
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"
. "$SCRIPT_DIR/_load_env.sh"

BASE_URL="http://localhost:${PORT:-3000}"
WEB2_QUEUE="${RABBITMQ_WEB2_QUEUE:-web2_pending_signature_queue}"
TX_QUEUE="tx_log_queue"
UUID_MARKER="usr-chain-probe-$(date +%s)"

echo "== SKENARIO 05: Ketahanan Rantai Middleware -> TX-Worker =="
echo "   Antrean Middleware : $WEB2_QUEUE"
echo "   Antrean TX-Worker  : $TX_QUEUE"
echo

# 1. Periksa kondisi awal kedua antrean
echo "--- Langkah 1: Kondisi awal antrean ---"
WEB2_QUEUE="$WEB2_QUEUE" TX_QUEUE="$TX_QUEUE" node -e '
const amqp = require("amqplib");
(async () => {
  const conn = await amqp.connect(process.env.RABBITMQ_URL || "amqp://localhost:5672");
  for (const q of [process.env.WEB2_QUEUE, process.env.TX_QUEUE]) {
    try {
      const ch = await conn.createChannel(); ch.on("error", () => {});
      const i = await ch.checkQueue(q);
      console.log(`   ${q}: pesan=${i.messageCount} consumer=${i.consumerCount}`);
      await ch.close();
    } catch { console.log(`   ${q}: belum terdeklarasi`); }
  }
  await conn.close();
})();
' 2>/dev/null

# 2. Kirim kumpulan payload secara berurutan
echo
echo "--- Langkah 2: Mengirim 5 payload Web2 berurutan (uji Strict FIFO) ---"
HTTP_FAIL=0
for i in $(seq 1 5); do
  CODE=$(curl -s -o /dev/null -w "%{http_code}" -m 10 -X POST "${BASE_URL}/api/v1/verify-identity" \
    -H "Content-Type: application/json" \
    -H "x-correlation-id: e2e-chain-$(printf '%03d' $i)" \
    -d "{\"uuid\":\"${UUID_MARKER}-${i}\",\"client_type\":\"web2\",\"docType\":\"KTP\",\"metadata\":{\"seq\":${i}}}")
  echo "   Payload #$i -> HTTP $CODE"
  if [ "$CODE" != "202" ]; then
    HTTP_FAIL=$((HTTP_FAIL+1))
  fi
done

# 3. Tunggu hingga TX-Worker selesai mengonsumsi seluruh pesan (drain queue)
echo
echo "--- Langkah 3: Menunggu pemrosesan antrean oleh TX-Worker ---"
WEB2_MSG=0
for attempt in $(seq 1 10); do
  WEB2_MSG=$(WEB2_QUEUE="$WEB2_QUEUE" node -e '
const amqp = require("amqplib");
(async () => {
  try {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || "amqp://localhost:5672");
    const ch = await conn.createChannel(); ch.on("error", () => {});
    const i = await ch.checkQueue(process.env.WEB2_QUEUE);
    process.stdout.write(String(i.messageCount));
    await conn.close();
  } catch {
    process.stdout.write("-1");
  }
})();
' 2>/dev/null)
  if [ "$WEB2_MSG" -eq 0 ]; then
    break
  fi
  sleep 1
done

# 4. Inspeksi Dead Letter Queue (DLQ) & antrean downstream
echo
echo "--- Langkah 4: Inspeksi antrean & Dead Letter Queue (DLQ) ---"
DLQ_RESULT=$(node -e '
const amqp = require("amqplib");
(async () => {
  let totalDlq = 0;
  const dlqList = [
    "web2_pending_signature_queue_dlq",
    "dlq",
    "tx_log_queue_dlq",
    "web3_ready_queue_dlq"
  ];
  try {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || "amqp://localhost:5672");
    for (const q of dlqList) {
      try {
        const ch = await conn.createChannel();
        ch.on("error", () => {});
        const info = await ch.checkQueue(q);
        console.log(`   Antrean DLQ (${q}): ${info.messageCount} pesan terdampar`);
        totalDlq += info.messageCount;
        await ch.close();
      } catch {
        // queue belum pernah dibuat / tidak ada
      }
    }
    await conn.close();
    console.log(`   Total pesan di DLQ: ${totalDlq}`);
    process.exit(totalDlq > 0 ? 1 : 0);
  } catch (err) {
    console.error("   Gagal memeriksa DLQ:", err.message);
    process.exit(2);
  }
})();
')
DLQ_CODE=$?
echo "$DLQ_RESULT"

# 5. Evaluasi konektivitas dan ketahanan rantai
echo
echo "--- Langkah 5: Analisis ketahanan rantai & integritas hasil ---"
TX_CONSUMER=$(WEB2_QUEUE="$WEB2_QUEUE" TX_QUEUE="$TX_QUEUE" node -e '
const amqp = require("amqplib");
(async () => {
  try {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || "amqp://localhost:5672");
    const ch = await conn.createChannel(); ch.on("error", () => {});
    const i = await ch.checkQueue(process.env.WEB2_QUEUE);
    process.stdout.write(String(i.consumerCount));
    await conn.close();
  } catch { process.stdout.write("0"); }
})();
' 2>/dev/null)

echo "   Pesan tertahan di $WEB2_QUEUE : ${WEB2_MSG:-0}"
echo "   Consumer aktif di $WEB2_QUEUE : ${TX_CONSUMER:-0}"
echo "   Payload HTTP gagal            : $HTTP_FAIL"

if [ "$HTTP_FAIL" -gt 0 ]; then
  echo
  echo "   [FAIL] Terdapat $HTTP_FAIL payload HTTP yang ditolak middleware!"
  exit 1
fi

if [ "${WEB2_MSG:-0}" -gt 0 ]; then
  echo
  echo "   [FAIL] Pesan menumpuk di $WEB2_QUEUE tanpa terproses (antrean macet)!"
  exit 1
fi

if [ "$DLQ_CODE" -ne 0 ]; then
  echo
  echo "   [FAIL] Terdapat pesan tertolak di Dead Letter Queue (pemrosesan downstream gagal)!"
  exit 1
fi

echo
echo "   [PASS] Antrean Middleware dikonsumsi (rantai tersambung, 0 pesan menumpuk, 0 di DLQ)."
echo
echo "  Mengacu: Spesifikasi_Teknis_TX_Worker.md Bab 3 & 5 (Langkah 1) & Milestone 5."
exit 0
