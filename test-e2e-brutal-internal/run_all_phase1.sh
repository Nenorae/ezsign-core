#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/.."

echo "=========================================================================="
echo "  EZSIGN-CORE FASE 1 — SUITE UJI BRUTAL DALAM SERVER (ZERO FAKE-PASS)"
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

run_step "01_brutal_web2_upstream.js" node "$SCRIPT_DIR/01_brutal_web2_upstream.js"
run_step "02_brutal_web3_crypto_attacks.js" node "$SCRIPT_DIR/02_brutal_web3_crypto_attacks.js"
run_step "03_brutal_web3_eip712_e2e.js" node "$SCRIPT_DIR/03_brutal_web3_eip712_e2e.js"
run_step "04_brutal_mixed_load_and_race.js" node "$SCRIPT_DIR/04_brutal_mixed_load_and_race.js"
run_step "05_brutal_infra_chaos.sh" bash "$SCRIPT_DIR/05_brutal_infra_chaos.sh"

echo ""
echo "=========================================================================="
echo "  STATUS AKHIR SUITE FASE 1: $([ "$OVERALL" -eq 0 ] && echo 'LULUS SEMUA' || echo 'ADA KEGAGALAN (CEK DETAIL)')"
echo "=========================================================================="
exit $OVERALL
