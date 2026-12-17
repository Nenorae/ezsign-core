#!/usr/bin/env bash
# ==============================================================================
# korelasi_log_server.sh — Korelasi Timestamp Sesi HP ↔ Log Server VM
# ==============================================================================
# Pemakaian:
#   ./korelasi_log_server.sh --window bukti_uji/20261217_.../session_window.txt
#   ./korelasi_log_server.sh --start 2026-12-17T02:00:00Z --end 2026-12-17T02:05:00Z [--wallet 0x...] [--tx 0x...]
# ==============================================================================
set -euo pipefail

EZSIGN_DIR="${EZSIGN_DIR:-/home/ganen/ezsign-core}"
WINDOW_FILE=""
START_UTC=""
END_UTC=""
MARGIN_SEC="15"
FILTER_WALLET=""
FILTER_TX=""

while [ $# -gt 0 ]; do
  case "$1" in
    --window) WINDOW_FILE="${2:-}"; shift 2 ;;
    --start) START_UTC="${2:-}"; shift 2 ;;
    --end) END_UTC="${2:-}"; shift 2 ;;
    --margin) MARGIN_SEC="${2:-15}"; shift 2 ;;
    --wallet) FILTER_WALLET="${2:-}"; shift 2 ;;
    --tx) FILTER_TX="${2:-}"; shift 2 ;;
    *) echo "Argumen tidak dikenal: $1"; exit 2 ;;
  esac
done

if [ -n "$WINDOW_FILE" ]; then
  if [ ! -f "$WINDOW_FILE" ]; then
    echo "[ERROR] File window tidak ditemukan: $WINDOW_FILE"
    exit 1
  fi
  START_UTC="$(awk -F= '/^start_utc=/{print $2}' "$WINDOW_FILE" | tr -d '\r')"
  END_UTC="$(awk -F= '/^end_utc=/{print $2}' "$WINDOW_FILE" | tr -d '\r')"
fi

if [ -z "$START_UTC" ] || [ -z "$END_UTC" ]; then
  echo "Pakai: $0 --window <session_window.txt> [--margin 15] [--wallet 0x...] [--tx 0x...]"
  echo "   atau $0 --start <ISO_UTC> --end <ISO_UTC> [--margin 15]"
  exit 1
fi

python3 - "$EZSIGN_DIR" "$START_UTC" "$END_UTC" "$MARGIN_SEC" "$FILTER_WALLET" "$FILTER_TX" <<'PY'
import datetime as dt
import json
import re
import sys
from pathlib import Path

ezsign_dir = Path(sys.argv[1])
start_s, end_s = sys.argv[2], sys.argv[3]
margin = int(sys.argv[4])
wallet = sys.argv[5].lower()
tx = sys.argv[6].lower()

def parse_iso(s: str) -> dt.datetime:
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))

t0 = parse_iso(start_s) - dt.timedelta(seconds=margin)
t1 = parse_iso(end_s) + dt.timedelta(seconds=margin)

ISO_RE = re.compile(r"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)")

print(f"=== KORELASI LOG SERVER ({t0.isoformat()} .. {t1.isoformat()}) ===")
if wallet:
    print(f"Filter Wallet : {wallet}")
if tx:
    print(f"Filter TX     : {tx}")

for log_name in ("middleware.log", "tx-worker.log"):
    log_path = ezsign_dir / log_name
    print(f"\n--- {log_name} ---")
    if not log_path.exists():
        print("(file tidak ada)")
        continue
    matches = []
    for raw_line in log_path.read_text(errors="ignore").splitlines():
        ts = None
        if raw_line.startswith("{"):
            try:
                obj = json.loads(raw_line)
                t_val = obj.get("time") or obj.get("timestamp")
                if isinstance(t_val, str):
                    ts = parse_iso(t_val)
            except Exception:
                pass
        if ts is None:
            m = ISO_RE.search(raw_line)
            if m:
                try:
                    ts = parse_iso(m.group(1))
                except Exception:
                    pass
        if ts is not None and t0 <= ts <= t1:
            low = raw_line.lower()
            if wallet and wallet not in low:
                continue
            if tx and tx not in low:
                continue
            matches.append(raw_line)
    print(f"Baris cocok: {len(matches)}")
    for line in matches[:80]:
        print(line[:300])
    if len(matches) > 80:
        print(f"... ({len(matches) - 80} baris tambahan dipotong)")
PY
