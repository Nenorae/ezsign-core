#!/usr/bin/env bash
# ==============================================================================
# seed_wallet_hp.sh — Provisioning Saldo IDRT & Cek Merchant untuk HP Uji
# ==============================================================================
# Pemakaian:
#   ./seed_wallet_hp.sh --wallet <ALAMAT_WALLET_HP> [--amount 5000000]
#   ./seed_wallet_hp.sh --wallet <WALLET_UTAMA> --low-wallet <WALLET_E23>
#   ./seed_wallet_hp.sh --check <ALAMAT_WALLET_HP>
# ==============================================================================
set -euo pipefail

EZSIGN_DIR="${EZSIGN_DIR:-/home/ganen/ezsign-core}"
QRYPTA_DIR="${QRYPTA_DIR:-/home/ganen/qrypta}"
WALLET=""
LOW_WALLET=""
CHECK_WALLET=""
AMOUNT="5000000"

while [ $# -gt 0 ]; do
  case "$1" in
    --wallet) WALLET="${2:-}"; shift 2 ;;
    --low-wallet) LOW_WALLET="${2:-}"; shift 2 ;;
    --check) CHECK_WALLET="${2:-}"; shift 2 ;;
    --amount) AMOUNT="${2:-5000000}"; shift 2 ;;
    *) echo "Argumen tidak dikenal: $1"; exit 2 ;;
  esac
done

if [ -n "$CHECK_WALLET" ]; then
  node "$EZSIGN_DIR/scripts/android_qa/verify_field_oracle.js" --snapshot --wallet "$CHECK_WALLET"
  exit 0
fi

if [ -z "$WALLET" ]; then
  echo "Pakai: $0 --wallet <0x_WALLET_HP> [--amount 5000000] [--low-wallet <0x_WALLET_E23>]"
  echo "       $0 --check <0x_WALLET_HP>"
  exit 1
fi

echo "🌱 Seeding wallet utama HP: $WALLET ($AMOUNT IDRT)..."
RPC_URL="${RPC_URL:-http://127.0.0.1:8545}" \
  bash "$QRYPTA_DIR/tools/seed_staging.sh" --wallet "$WALLET" --amount "$AMOUNT"

if [ -n "$LOW_WALLET" ]; then
  echo ""
  echo "🌱 Seeding wallet saldo kurang (E23): $LOW_WALLET (50000 IDRT < 150000 IDRT)..."
  RPC_URL="${RPC_URL:-http://127.0.0.1:8545}" \
    bash "$QRYPTA_DIR/tools/seed_staging.sh" --wallet "$LOW_WALLET" --amount "50000"
fi

echo ""
echo "📊 Snapshot saldo pasca-seeding:"
node "$EZSIGN_DIR/scripts/android_qa/verify_field_oracle.js" --snapshot --wallet "$WALLET"
