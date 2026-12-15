#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
mkdir -p "$SCRIPT_DIR/results"

SKIP_CHAOS="${SKIP_CHAOS:-false}"
for arg in "$@"; do
  case "$arg" in
    --skip-chaos) SKIP_CHAOS="true" ;;
  esac
done

echo "=========================================================================="
echo "  EZSIGN-CORE INTERNAL AUDIT SUITE (PRIVATE INFRASTRUCTURE + CLOUDFLARE)  "
echo "  API     : ${EXTERNAL_API_URL:-https://api.nenorae.my.id}"
echo "  RPC     : ${EXTERNAL_RPC_URL:-https://besu.nenorae.my.id}"
echo "  GraphQL : ${EXTERNAL_GRAPHQL_URL:-https://indexer.nenorae.my.id/graphql}"
echo "=========================================================================="

OVERALL=0

run_step() {
  local name="$1"
  shift
  echo ""
  echo ">>> Menjalankan: $name <<<"
  if "$@"; then
    echo ">>> [OK] $name selesai (exit 0)"
  else
    echo ">>> [GAGAL] $name gagal (exit $?)"
    OVERALL=1
  fi
}

cd "$REPO_ROOT"

run_step "01_web2_upstream_and_pii.js" node "$SCRIPT_DIR/01_web2_upstream_and_pii.js"
run_step "05_db_hardening.js" node "$SCRIPT_DIR/05_db_hardening.js"
run_step "04_worker_nonce_recovery.js" node "$SCRIPT_DIR/04_worker_nonce_recovery.js"
run_step "02_mixed_load_and_race.js" node "$SCRIPT_DIR/02_mixed_load_and_race.js"

if [ "$SKIP_CHAOS" != "true" ]; then
  run_step "03_infra_chaos.sh" bash "$SCRIPT_DIR/03_infra_chaos.sh"
else
  echo ""
  echo ">>> [SKIP] 03_infra_chaos.sh dilewati (SKIP_CHAOS=true)"
fi

echo ""
echo "=========================================================================="
echo "  STATUS AKHIR AUDIT INTERNAL: $([ "$OVERALL" -eq 0 ] && echo 'LULUS SEMUA' || echo 'GAGAL')"
echo "=========================================================================="
exit $OVERALL
