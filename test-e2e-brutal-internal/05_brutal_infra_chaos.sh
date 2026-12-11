#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BESU_DIR="/home/ganen/besu"
HELPER="$SCRIPT_DIR/_chaos_helper.js"
OUT_JSON="$SCRIPT_DIR/results/05_brutal_infra_chaos.json"
CREDS_FILE="$REPO_ROOT/.vault-credentials.json"

mkdir -p "$SCRIPT_DIR/results"

PASS=0
FAIL=0
CHECKS_JSON="[]"

record_check() {
  local ok="$1" name="$2" detail="$3"
  if [ "$ok" = "1" ]; then
    echo "  [PASS] $name${detail:+ — $detail}"
    PASS=$((PASS + 1))
  else
    echo "  [FAIL] $name${detail:+ — $detail}"
    FAIL=$((FAIL + 1))
  fi
  CHECKS_JSON="$(node -e '
    const arr = JSON.parse(process.argv[1]);
    arr.push({ name: process.argv[2], passed: process.argv[3] === "1", detail: process.argv[4] });
    process.stdout.write(JSON.stringify(arr));
  ' "$CHECKS_JSON" "$name" "$ok" "$detail")"
}

kill_besu_node() {
  local idx="$1"
  local pids
  pids="$(pgrep -f "org\.hyperledger\.besu\.Besu.*--config-file=config-node${idx}\.toml" || true)"
  if [ -n "$pids" ]; then
    kill -9 $pids 2>/dev/null || true
  fi
}

start_besu_node() {
  local idx="$1"
  if ! pgrep -f "org\.hyperledger\.besu\.Besu.*--config-file=config-node${idx}\.toml" >/dev/null 2>&1; then
    (
      cd "$BESU_DIR/node${idx}" && \
      JAVA_HOME=/usr/lib/jvm/java-25-openjdk-amd64 \
      PATH="/opt/besu/bin:$JAVA_HOME/bin:$PATH" \
      setsid nohup besu --config-file="config-node${idx}.toml" >> "node${idx}.log" 2>&1 </dev/null &
    )
  fi
}

ensure_vault_up() {
  export VAULT_ADDR="http://127.0.0.1:8200"
  if ! pgrep -x vault >/dev/null 2>&1; then
    (cd "$REPO_ROOT" && setsid nohup vault server -config="$REPO_ROOT/vault-config.hcl" >> "$REPO_ROOT/vault.log" 2>&1 </dev/null &)
    for _ in $(seq 1 20); do
      if curl -s "$VAULT_ADDR/v1/sys/seal-status" >/dev/null 2>&1; then
        break
      fi
      sleep 0.5
    done
  fi
  local sealed
  sealed="$(curl -s "$VAULT_ADDR/v1/sys/seal-status" | jq -r '.sealed // true' 2>/dev/null || echo "true")"
  if [ "$sealed" = "true" ] && [ -f "$CREDS_FILE" ]; then
    local unseal_key
    unseal_key="$(jq -r '.unseal_keys_b64[0] // empty' "$CREDS_FILE" 2>/dev/null || true)"
    if [ -n "$unseal_key" ]; then
      vault operator unseal "$unseal_key" >/dev/null 2>&1 || true
    fi
  fi
}

ensure_tx_worker_up() {
  if ! pgrep -f "[n]ode .*tx-worker/src/index.js" >/dev/null 2>&1; then
    (cd "$REPO_ROOT" && setsid nohup node tx-worker/src/index.js >> "$REPO_ROOT/tx-worker.log" 2>&1 </dev/null &)
    sleep 2
  fi
}

cleanup_restore() {
  start_besu_node 0
  start_besu_node 1
  start_besu_node 2
  ensure_vault_up
  ensure_tx_worker_up
}
trap cleanup_restore EXIT INT TERM

echo "=== [05] BRUTAL INFRASTRUCTURE CHAOS & RECOVERY ENGINEERING ==="

# Pre-flight
node "$HELPER" clear_dlq >/dev/null
PRE_DRIFT="$(node "$HELPER" check_drift 2>&1 || true)"
if echo "$PRE_DRIFT" | grep -q '"totalDrift":0'; then
  record_check 1 "Pre-flight: Drift awal === 0 dan DLQ bersih" "$PRE_DRIFT"
else
  record_check 0 "Pre-flight: Drift awal === 0" "$PRE_DRIFT"
fi

# ==============================================================================
# FASE 5A: Matikan 2 dari 6 validator Besu saat beban berjalan
# ==============================================================================
echo ""
echo "--- Fase 5A: Matikan 2 dari 6 Validator Besu (node0 & node1) Saat Beban Berjalan ---"
kill_besu_node 0
kill_besu_node 1
sleep 2
BESU_ALIVE_5A="$(pgrep -f "org\.hyperledger\.besu\.Besu.*--config-file" | wc -l || echo 0)"
if [ "$BESU_ALIVE_5A" -eq 4 ]; then
  record_check 1 "5A.1: 2 validator dimatikan, tersisa 4/6 node Besu aktif" "alive=${BESU_ALIVE_5A}"
else
  record_check 0 "5A.1: Expected 4/6 node Besu aktif" "alive=${BESU_ALIVE_5A}"
fi

INFO_5A_BEFORE="$(node "$HELPER" block_info)"
BLK_5A_BEFORE="$(echo "$INFO_5A_BEFORE" | jq -r '.blockNumber')"

SEND_5A_OUT="$(node "$HELPER" send 10 p1-chaos-5a 2>&1 || echo "FAIL")"
if echo "$SEND_5A_OUT" | grep -q '"accepted":10'; then
  record_check 1 "5A.2: 10 transaksi (5 Web2 + 5 Web3) dikirim saat 2 validator mati" "accepted=10/10"
else
  record_check 0 "5A.2: Pengiriman beban saat 2 validator mati gagal" "$SEND_5A_OUT"
fi

VERIFY_5A_OUT="$(node "$HELPER" verify_batch p1-chaos-5a 60000 2>&1 || true)"
INFO_5A_AFTER="$(node "$HELPER" block_info)"
BLK_5A_AFTER="$(echo "$INFO_5A_AFTER" | jq -r '.blockNumber')"

if [ "$BLK_5A_AFTER" -gt "$BLK_5A_BEFORE" ] && echo "$VERIFY_5A_OUT" | grep -q '"ok":true'; then
  record_check 1 "5A.3: Konsensus QBFT tetap berjalan (4/6) dan 10/10 transaksi mined 0x1 tanpa duplikat" "block ${BLK_5A_BEFORE}->${BLK_5A_AFTER}, ${VERIFY_5A_OUT}"
else
  record_check 0 "5A.3: Konsensus QBFT terhenti atau ada transaksi gagal saat 2/6 validator mati" "block ${BLK_5A_BEFORE}->${BLK_5A_AFTER}, ${VERIFY_5A_OUT}"
fi

# ==============================================================================
# FASE 5B: Matikan validator ke-3 (node2) -> Konsensus berhenti -> Cek Redis & Recovery
# ==============================================================================
echo ""
echo "--- Fase 5B: Matikan Validator ke-3 (node2) -> Konsensus Berhenti & Cek Integritas Nonce ---"
kill_besu_node 2
sleep 4
BESU_ALIVE_5B="$(pgrep -f "org\.hyperledger\.besu\.Besu.*--config-file" | wc -l || echo 0)"
INFO_5B_HALT="$(node "$HELPER" block_info)"
BLK_5B_HALT="$(echo "$INFO_5B_HALT" | jq -r '.blockNumber')"

SEND_5B_OUT="$(node "$HELPER" send 3 p1-chaos-5b 2>&1 || echo "FAIL")"
sleep 15
INFO_5B_AFTER="$(node "$HELPER" block_info)"
BLK_5B_AFTER="$(echo "$INFO_5B_AFTER" | jq -r '.blockNumber')"
DRIFT_5B="$(node "$HELPER" check_drift 2>&1 || true)"

if [ "$BESU_ALIVE_5B" -eq 3 ] && [ "$BLK_5B_AFTER" -eq "$BLK_5B_HALT" ]; then
  record_check 1 "5B.1: Dengan 3/6 validator mati, konsensus QBFT berhenti memproduksi blok baru" "alive=${BESU_ALIVE_5B}, block=${BLK_5B_HALT}->${BLK_5B_AFTER}"
else
  record_check 0 "5B.1: Perilaku konsensus saat 3/6 validator mati tidak sesuai ekspektasi halt" "alive=${BESU_ALIVE_5B}, block=${BLK_5B_HALT}->${BLK_5B_AFTER}"
fi

if echo "$DRIFT_5B" | grep -q '"totalDrift":0'; then
  record_check 1 "5B.2: Nonce Redis vs Besu pending tetap sinkron (0 korupsi) saat konsensus berhenti" "$DRIFT_5B"
else
  record_check 0 "5B.2: Terjadi korupsi / drift nonce saat konsensus berhenti" "$DRIFT_5B"
fi

echo "  Memulihkan node0, node1, node2 Besu..."
start_besu_node 0
start_besu_node 1
start_besu_node 2

RESTORED_6=0
for _ in $(seq 1 30); do
  ALIVE_NOW="$(pgrep -f "org\.hyperledger\.besu\.Besu.*--config-file" | wc -l || echo 0)"
  PEERS_NOW="$(node "$HELPER" block_info 2>/dev/null | jq -r '.peerCount // 0' || echo 0)"
  if [ "$ALIVE_NOW" -ge 6 ] && [ "$PEERS_NOW" -ge 5 ]; then
    RESTORED_6=1
    break
  fi
  sleep 1
done

VERIFY_5B_OUT="$(node "$HELPER" verify_batch p1-chaos-5b 120000 2>&1 || true)"
if [ "$RESTORED_6" -eq 1 ] && echo "$VERIFY_5B_OUT" | grep -q '"ok":true'; then
  record_check 1 "5B.3: Seluruh 6/6 validator pulih & 3 transaksi tertunda di mempool otomatis mined 0x1" "$VERIFY_5B_OUT"
else
  record_check 0 "5B.3: Pemulihan klaster Besu atau penambangan transaksi tertunda gagal" "restored6=${RESTORED_6}, ${VERIFY_5B_OUT}"
fi

# ==============================================================================
# FASE 5C: Restart Paksa tx-worker, Vault, & Redis di Tengah Antrean + GapResolver + SyncLag
# ==============================================================================
echo ""
echo "--- Fase 5C: Kill & Restart Paksa tx-worker, Vault, dan Redis di Tengah Antrean ---"
SEND_5C_OUT="$(node "$HELPER" send 20 p1-chaos-5c 2>&1 || echo "FAIL")"
# Tunggu sangat singkat agar tx-worker mulai memproses beberapa pesan (mid-queue!)
sleep 0.25

TX_PIDS_5C="$(pgrep -f "[n]ode .*tx-worker/src/index.js" || true)"
VAULT_PIDS_5C="$(pgrep -x vault || true)"
[ -n "$TX_PIDS_5C" ] && kill -9 $TX_PIDS_5C 2>/dev/null || true
[ -n "$VAULT_PIDS_5C" ] && kill -9 $VAULT_PIDS_5C 2>/dev/null || true
sudo systemctl restart redis-server

sleep 1
TX_DOWN_CHK="$(pgrep -f "[n]ode .*tx-worker/src/index.js" | wc -l || echo 0)"
VAULT_DOWN_CHK="$(pgrep -x vault | wc -l || echo 0)"
REDIS_ACTIVE_CHK="$(systemctl is-active redis-server || echo inactive)"
if [ "$TX_DOWN_CHK" -eq 0 ] && [ "$VAULT_DOWN_CHK" -eq 0 ] && [ "$REDIS_ACTIVE_CHK" = "active" ]; then
  record_check 1 "5C.1: tx-worker & Vault dimatikan paksa (SIGKILL) + Redis di-restart di tengah antrean" "txDown=true, vaultDown=true, redis=active"
else
  record_check 0 "5C.1: Gagal memicu restart paksa layanan" "tx=${TX_DOWN_CHK}, vault=${VAULT_DOWN_CHK}, redis=${REDIS_ACTIVE_CHK}"
fi

echo "  Memulihkan Vault (unseal) dan TX-Worker..."
ensure_vault_up
ensure_tx_worker_up

HB_OK=0
for _ in $(seq 1 20); do
  HB_VAL="$(redis-cli GET ezsign:worker:heartbeat 2>/dev/null || true)"
  if [ -n "$HB_VAL" ]; then
    HB_OK=1
    break
  fi
  sleep 0.5
done

if [ "$HB_OK" -eq 1 ]; then
  record_check 1 "5C.2: Vault ter-unseal & TX-Worker pulih dengan heartbeat Redis aktif" "heartbeat=${HB_VAL}"
else
  record_check 0 "5C.2: Heartbeat TX-Worker tidak muncul setelah pemulihan" ""
fi

VERIFY_5C_OUT="$(node "$HELPER" verify_batch p1-chaos-5c 90000 2>&1 || true)"
if echo "$VERIFY_5C_OUT" | grep -q '"ok":true'; then
  record_check 1 "5C.3: 20/20 pesan valid tuntas CONFIRMED (0 hilang, 0 duplikat, DLQ=0)" "$VERIFY_5C_OUT"
else
  record_check 0 "5C.3: Terdapat pesan hilang, gagal, atau duplikat pasca restart paksa" "$VERIFY_5C_OUT"
fi

# Uji eksplisit GapResolver dengan injeksi phantom drift +7
GAP_OUT="$(node "$HELPER" test_gap_resolver 2>&1 || true)"
if echo "$GAP_OUT" | grep -q '"totalDriftAfter":0'; then
  record_check 1 "5C.4: GapResolver menyembuhkan phantom nonce drift +7 secara otomatis ke 0" "$GAP_OUT"
else
  record_check 0 "5C.4: GapResolver gagal menyembuhkan drift" "$GAP_OUT"
fi

# Cek totalDrift === 0
DRIFT_FINAL="$(node "$HELPER" check_drift 2>&1 || true)"
if echo "$DRIFT_FINAL" | grep -q '"totalDrift":0'; then
  record_check 1 "5C.5: Audit akhir totalDrift === 0 di seluruh 10 dompet pool" "$DRIFT_FINAL"
else
  record_check 0 "5C.5: Masih terdapat nonce drift pasca pemulihan" "$DRIFT_FINAL"
fi

# Cek QrypScan mengejar ketertinggalan blok hingga syncLag == 0
SYNC_OUT="$(node "$HELPER" check_qrypscan_sync 25000 2>&1 || true)"
if echo "$SYNC_OUT" | grep -q '"ok":true'; then
  record_check 1 "5C.6: QrypScan sinkron dengan Besu (syncLag === 0, syncStatus === SYNCED)" "$SYNC_OUT"
else
  record_check 0 "5C.6: QrypScan gagal sinkronisasi penuh (syncLag != 0)" "$SYNC_OUT"
fi

node -e '
  const fs = require("fs");
  const checks = JSON.parse(process.argv[1]);
  const pass = Number(process.argv[2]);
  const fail = Number(process.argv[3]);
  const report = {
    suite: "FASE_1_05_BRUTAL_INFRA_CHAOS",
    finishedAt: new Date().toISOString(),
    passed: pass,
    failed: fail,
    total: checks.length,
    overallStatus: fail === 0 ? "LULUS" : "GAGAL",
    checks
  };
  fs.writeFileSync(process.argv[4], JSON.stringify(report, null, 2));
' "$CHECKS_JSON" "$PASS" "$FAIL" "$OUT_JSON"

echo ""
echo "=========================================================================="
echo "RINGKASAN FASE_1_05_BRUTAL_INFRA_CHAOS: PASS=$PASS | FAIL=$FAIL | STATUS=$([ "$FAIL" -eq 0 ] && echo LULUS || echo GAGAL)"
echo "=========================================================================="

[ "$FAIL" -eq 0 ] || exit 1
