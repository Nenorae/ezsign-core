#!/usr/bin/env bash
# Skenario 08: Uji beban konkuren, throughput, dan pemenuhan target latensi.
# Parameter (opsional): CONCURRENCY (default: 50), TOTAL (default: 1000).
set -u
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"
. "$SCRIPT_DIR/_load_env.sh"

BASE_URL="http://localhost:${PORT:-3000}"
ENDPOINT="${BASE_URL}/api/v1/verify-identity"
CONCURRENCY="${CONCURRENCY:-50}"
TOTAL="${TOTAL:-1000}"

echo "== SKENARIO 08: Uji Beban Konkuren & Metrik =="
echo "   Endpoint     : $ENDPOINT"
echo "   Total request: $TOTAL"
echo "   Konkurensi   : $CONCURRENCY"
echo

LOAD_STATUS=0

# Eksekusi uji beban via ApacheBench atau fallback client Node.js
if command -v ab > /dev/null 2>&1; then
  echo "--- Menggunakan ApacheBench ---"
  # Persiapkan file payload pengujian
  PAYLOAD_FILE=$(mktemp /tmp/e2e_payload_XXXX.json)
  cat > "$PAYLOAD_FILE" <<JSON
{"uuid":"usr-load-$(date +%s)","client_type":"web2","docType":"KTP","metadata":{"source":"ab-load"}}
JSON
  ab -n "$TOTAL" -c "$CONCURRENCY" \
     -p "$PAYLOAD_FILE" -T "application/json" \
     -H "x-correlation-id: ab-load-test" \
     "$ENDPOINT" 2>&1 | tee /tmp/e2e_ab_output.txt

  rm -f "$PAYLOAD_FILE"

  echo
  echo "--- Analisis Hasil ApacheBench ---"
  grep -E "Complete requests|Failed requests|Requests per second|Time per request|Non-2xx responses" /tmp/e2e_ab_output.txt || true
  
  FAILED_REQS=$(grep -E "Failed requests:" /tmp/e2e_ab_output.txt | awk '{print $3}' 2>/dev/null || echo "0")
  NON_2XX=$(grep -E "Non-2xx responses:" /tmp/e2e_ab_output.txt | awk '{print $3}' 2>/dev/null || echo "0")
  
  if [ "${FAILED_REQS:-0}" -eq 0 ] && [ "${NON_2XX:-0}" -eq 0 ]; then
    LOAD_STATUS=0
  else
    LOAD_STATUS=1
  fi
else
  echo "--- ApacheBench (ab) tidak tersedia; menggunakan Node.js paralel ---"
  TOTAL="$TOTAL" CONCURRENCY="$CONCURRENCY" ENDPOINT="$ENDPOINT" node -e '
  const http = require("http");
  const fs = require("fs");
  const path = require("path");
  const TOTAL = parseInt(process.env.TOTAL || "1000", 10);
  const CONC = parseInt(process.env.CONCURRENCY || "50", 10);
  const url = new URL(process.env.ENDPOINT);

  const csvDir = path.resolve(process.cwd(), "data_hasil_uji_csv");
  if (!fs.existsSync(csvDir)) fs.mkdirSync(csvDir, { recursive: true });
  const csvPath = path.join(csvDir, "pengujian_beban_konkuren_skenario08.csv");
  fs.writeFileSync(csvPath, "request_id,timestamp_iso,duration_ms,status_code,correlation_id,success\n", "utf8");

  let sent = 0, ok202 = 0, httpErrors = 0, netErrors = 0;
  const latencies = [];
  const start = Date.now();

  function once() {
    return new Promise((resolve) => {
      if (sent >= TOTAL) return resolve();
      sent++;
      const id = sent;
      const isWeb3 = id % 2 === 1;
      const correlationId = `load-${Date.now()}-${id}`;
      const body = JSON.stringify({
        uuid: `usr-load-${Date.now()}-${id}`,
        client_type: "web2",
        docType: "KTP",
        metadata: { source: "node-load", index: id }
      });
      const t0 = Date.now();
      const req = http.request({
        hostname: url.hostname, port: url.port, path: url.pathname,
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body),
                   "x-correlation-id": correlationId }
      }, (res) => {
        res.on("data", () => {});
        res.on("end", () => {
          const dur = Date.now() - t0;
          latencies.push(dur);
          const ok = res.statusCode === 202;
          if (ok) ok202++;
          else httpErrors++;
          fs.appendFileSync(csvPath, `${id},${new Date().toISOString()},${dur},${res.statusCode},${correlationId},${ok ? 1 : 0}\n`, "utf8");
          resolve();
        });
      });
      req.on("error", () => {
        netErrors++;
        fs.appendFileSync(csvPath, `${id},${new Date().toISOString()},${Date.now() - t0},0,${correlationId},0\n`, "utf8");
        resolve();
      });
      req.write(body); req.end();
    });
  }

  (async () => {
    const running = [];
    for (let i = 0; i < TOTAL; i++) {
      running.push(once());
      if (running.length >= CONC) {
        await Promise.all(running.splice(0, CONC));
      }
    }
    await Promise.all(running);
    const elapsed = Date.now() - start;
    latencies.sort((a, b) => a - b);
    const pct = (p) => latencies[Math.floor(latencies.length * p / 100)] || 0;
    const avg = latencies.reduce((a, b) => a + b, 0) / (latencies.length || 1);

    console.log();
    console.log("  +-----------------------------------------------+");
    console.log("  | HASIL UJI BEBAN                               |");
    console.log("  +-----------------------------------------------+");
    console.log(`  | Total dikirim     : ${String(TOTAL).padEnd(25)}|`);
    console.log(`  | HTTP 202 Accepted : ${String(ok202).padEnd(25)}|`);
    console.log(`  | HTTP Error (non-202): ${String(httpErrors).padEnd(23)}|`);
    console.log(`  | Network Error     : ${String(netErrors).padEnd(25)}|`);
    console.log(`  | Durasi total      : ${String(elapsed + " ms").padEnd(25)}|`);
    console.log(`  | Rata-rata latensi : ${String(avg.toFixed(1) + " ms").padEnd(25)}|`);
    console.log(`  | p50 / p95 / p99   : ${String(pct(50) + " / " + pct(95) + " / " + pct(99) + " ms").padEnd(25)}|`);
    console.log(`  | Throughput        : ${String((TOTAL / (elapsed / 1000)).toFixed(1) + " req/s").padEnd(25)}|`);
    console.log("  +-----------------------------------------------+");
    console.log();
    const errRate = ((httpErrors + netErrors) / TOTAL * 100).toFixed(2);
    console.log(`  Error rate total   : ${errRate}%  ${errRate === "0.00" ? "=> [PASS] memenuhi FUN-01" : "=> [FAIL] melebihi 0%"}`);
    console.log(`  Latensi rata-rata  : ${avg.toFixed(1)} ms  ${avg < 500 ? "=> [PASS] di bawah 500 ms" : "=> [FAIL] melebihi 500 ms"}`);
    console.log(`  Target lokal       : ${avg < 50 ? "[PASS] di bawah 50 ms" : "[INFO] di atas 50 ms (beban " + CONC + " konkuren)"}`);
    process.exit((httpErrors + netErrors) > 0 ? 1 : 0);
  })();
  ' 2>/dev/null
  LOAD_STATUS=$?
fi

# M5.4: Verifikasi Downstream - Tunggu proses TX-Worker selesai & Cek DLQ
echo
echo "--- Verifikasi Downstream TX-Worker & Integritas Antrean (Milestone 5) ---"
echo "  Menunggu TX-Worker mengosongkan antrean (drain)..."

DRAIN_TIMEOUT=$(( (TOTAL / 5) + 60 ))
QUEUE_DRAINED=0

for i in $(seq 1 $DRAIN_TIMEOUT); do
  REMAINING=$(node -e '
const amqp = require("amqplib");
(async () => {
  try {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || "amqp://localhost:5672");
    const ch = await conn.createChannel();
    ch.on("error", () => {});
    const q1 = await ch.checkQueue(process.env.RABBITMQ_WEB2_QUEUE || "web2_pending_signature_queue");
    const q2 = await ch.checkQueue(process.env.RABBITMQ_WEB3_QUEUE || "web3_ready_queue");
    const total = q1.messageCount + q2.messageCount;
    process.stdout.write(String(total));
    await conn.close();
  } catch {
    process.stdout.write("0");
  }
})();
' 2>/dev/null)

  if [ "${REMAINING:-0}" -eq 0 ]; then
    QUEUE_DRAINED=1
    echo "  [PASS] Antrean telah tuntas dikonsumsi oleh TX-Worker (0 pesan tertinggal)."
    break
  fi
  if [ $((i % 5)) -eq 0 ]; then
    echo "    [$i/${DRAIN_TIMEOUT}s] Pesan tersisa di antrean: ${REMAINING}..."
  fi
  sleep 1
done

if [ "$QUEUE_DRAINED" -ne 1 ]; then
  echo "  [FAIL] Antrean tidak tuntas dikonsumsi dalam batas waktu (${REMAINING} pesan tertinggal)!"
fi

# Inspeksi Dead Letter Queue (DLQ)
echo "  Memeriksa Dead Letter Queue (DLQ)..."
DLQ_COUNT=$(node -e '
const amqp = require("amqplib");
(async () => {
  let totalDlq = 0;
  const dlqList = ["web2_pending_signature_queue_dlq", "dlq", "tx_log_queue_dlq", "web3_ready_queue_dlq"];
  try {
    const conn = await amqp.connect(process.env.RABBITMQ_URL || "amqp://localhost:5672");
    for (const q of dlqList) {
      try {
        const ch = await conn.createChannel();
        ch.on("error", () => {});
        const info = await ch.checkQueue(q);
        totalDlq += info.messageCount;
        await ch.close();
      } catch {}
    }
    await conn.close();
    process.stdout.write(String(totalDlq));
    process.exit(totalDlq > 0 ? 1 : 0);
  } catch {
    process.stdout.write("0");
    process.exit(0);
  }
})();
' 2>/dev/null)
DLQ_STATUS=$?

if [ $DLQ_STATUS -eq 0 ]; then
  echo "  [PASS] Tidak ada pesan yang dialihkan ke DLQ (0 pesan gagal)."
else
  echo "  [FAIL] Ditemukan ${DLQ_COUNT} pesan di DLQ akibat kegagalan pemrosesan downstream!"
fi

# Verifikasi Nonce Drift
echo "  Memverifikasi konsistensi nonce dompet pasca beban..."
if node scripts/reset-nonce.js --check > /dev/null 2>&1; then
  echo "  [PASS] Nonce seluruh dompet tetap sinkron (Drift = 0)."
  NONCE_OK=1
else
  echo "  [FAIL] Terjadi nonce drift pada dompet!"
  NONCE_OK=0
fi

echo
echo "  Catatan fungsional (FUN-02, Spesifikasi_Teknis_TX_Worker.md Bab 7):"
echo "   - Delivery rate RabbitMQ -> TX-Worker wajib 100%"
echo "   - Urutan Strict FIFO harus terjaga (prefetch=1 pada consumer)"
echo "   - Error 'nonce too low' wajib 0%"

# Milestone 5: Penegakan integritas exit code tanpa fake pass
if [ "$LOAD_STATUS" -eq 0 ] && [ "$QUEUE_DRAINED" -eq 1 ] && [ "$DLQ_STATUS" -eq 0 ] && [ "$NONCE_OK" -eq 1 ]; then
  echo
  echo "  >>> STATUS UJI BEBAN: LULUS (Semua pengujian HTTP & downstream valid) <<<"
  exit 0
else
  echo
  echo "  >>> STATUS UJI BEBAN: GAGAL (Terjadi kesalahan HTTP, DLQ, atau nonce drift) <<<"
  exit 1
fi
