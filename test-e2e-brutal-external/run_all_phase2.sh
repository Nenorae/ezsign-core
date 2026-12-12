#!/usr/bin/env bash
# ==============================================================================
# FASE 2 RUNNER — SUITE UJI BRUTAL LUAR JARINGAN (PORTABLE, ZERO FAKE-PASS)
# Dapat dijalankan di komputer terpisah (cukup salin folder test-e2e-brutal-external
# lalu jalankan: npm install && ./run_all_phase2.sh).
# ==============================================================================
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PARENT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

export EXTERNAL_API_URL="${EXTERNAL_API_URL:-https://api.nenorae.my.id}"
export EXTERNAL_GRAPHQL_URL="${EXTERNAL_GRAPHQL_URL:-https://indexer.nenorae.my.id/graphql}"
export EXTERNAL_EXPLORER_URL="${EXTERNAL_EXPLORER_URL:-https://explorer.nenorae.my.id}"
export EXTERNAL_RPC_URL="${EXTERNAL_RPC_URL:-https://besu.nenorae.my.id}"
export EXTERNAL_WS_URL="${EXTERNAL_WS_URL:-}"
export EXTERNAL_PROBE_HOSTS="${EXTERNAL_PROBE_HOSTS:-}"
export EXT_RESULTS_DIR="${EXT_RESULTS_DIR:-results}"

while [ $# -gt 0 ]; do
  case "$1" in
    --api-url) export EXTERNAL_API_URL="${2:-}"; shift 2 ;;
    --ws-url) export EXTERNAL_WS_URL="${2:-}"; shift 2 ;;
    --graphql-url) export EXTERNAL_GRAPHQL_URL="${2:-}"; shift 2 ;;
    --explorer-url) export EXTERNAL_EXPLORER_URL="${2:-}"; shift 2 ;;
    --rpc-url) export EXTERNAL_RPC_URL="${2:-}"; shift 2 ;;
    --probe-hosts) export EXTERNAL_PROBE_HOSTS="${2:-}"; shift 2 ;;
    --results-dir) export EXT_RESULTS_DIR="${2:-}"; shift 2 ;;
    *)
      echo "Argumen tidak dikenal: $1"
      echo "Penggunaan: $0 [--api-url URL] [--ws-url WSS] [--graphql-url URL] [--explorer-url URL] [--rpc-url URL] [--probe-hosts IP1,IP2] [--results-dir DIR]"
      exit 2
      ;;
  esac
done

export NODE_PATH="$SCRIPT_DIR/node_modules:$PARENT_DIR/node_modules${NODE_PATH:+:$NODE_PATH}"
mkdir -p "$SCRIPT_DIR/$EXT_RESULTS_DIR"

echo "=========================================================================="
echo "  EZSIGN-CORE FASE 2 — SUITE UJI BRUTAL LUAR JARINGAN (ZERO FAKE-PASS)"
echo "  API         : $EXTERNAL_API_URL"
echo "  WS          : ${EXTERNAL_WS_URL:-<auto wss:// from API URL>}"
echo "  GraphQL     : $EXTERNAL_GRAPHQL_URL"
echo "  Explorer    : $EXTERNAL_EXPLORER_URL"
echo "  RPC         : $EXTERNAL_RPC_URL"
echo "  Probe Hosts : ${EXTERNAL_PROBE_HOSTS:-<auto from resolved DNS>}"
echo "  Results     : $SCRIPT_DIR/$EXT_RESULTS_DIR"
echo "=========================================================================="

OVERALL=0

run_step() {
  local label="$1"
  shift
  echo ""
  echo ">>> Menjalankan: $label <<<"
  if "$@"; then
    echo ">>> [OK] $label selesai (exit 0)"
  else
    echo ">>> [GAGAL] $label gagal (exit $?)"
    OVERALL=1
  fi
}

run_step "01_ext_security_and_port_probe.sh" bash "$SCRIPT_DIR/01_ext_security_and_port_probe.sh"
run_step "02_ext_web2_web3_torture.js" node "$SCRIPT_DIR/02_ext_web2_web3_torture.js"
run_step "03_ext_qrypta_handshake_flow.js" node "$SCRIPT_DIR/03_ext_qrypta_handshake_flow.js"
run_step "04_ext_qrypscan_explorer_audit.js" node "$SCRIPT_DIR/04_ext_qrypscan_explorer_audit.js"

echo ""
echo "=========================================================================="
echo "  STATUS AKHIR SUITE FASE 2: $([ "$OVERALL" -eq 0 ] && echo 'LULUS SEMUA' || echo 'GAGAL (CEK DETAIL JSON & LOG)')"
echo "=========================================================================="
exit $OVERALL
