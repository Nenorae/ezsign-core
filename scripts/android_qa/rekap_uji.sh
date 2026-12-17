#!/usr/bin/env bash
# ==============================================================================
# rekap_uji.sh — Harness Perekaman Bukti Uji Lapangan Android (Zero-Load Laptop)
# ==============================================================================
# Pemakaian:
#   ./rekap_uji.sh <nama_skenario> [package_id]
#   ANDROID_SERIAL=<serial> ./rekap_uji.sh E18_nfc_dg2
#   ./rekap_uji.sh -s <serial> E20_network_recovery com.example.qrypta
#
# Fitur:
#   - Mencatat window UTC & lokal untuk korelasi dengan middleware.log / tx-worker.log
#   - Menyimpan full adb logcat (-v threadtime) termasuk [QA_EVENT] & crash cold-start
#   - Mengambil snapshot dumpsys meminfo (before/after) & gfxinfo (jank)
#   - Merekam layar multi-segmen (180s/segmen) dengan hardware encoder HP + clean SIGINT
#   - Menarik seluruh segmen .mp4 ke laptop & menjalankan analisa_uji.py otomatis
# ==============================================================================
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERIAL="${ANDROID_SERIAL:-}"

if [ "${1:-}" = "-s" ] || [ "${1:-}" = "--serial" ]; then
  SERIAL="${2:-}"
  shift 2
fi

SCENARIO="${1:-}"
if [ -z "$SCENARIO" ]; then
  echo "Pakai: $0 [-s <serial>] <nama_skenario> [package_id]"
  echo "Contoh: $0 E18_nfc_dg2"
  echo "        $0 E18e_memory_leak com.example.qrypta"
  exit 1
fi

PKG="${2:-com.example.qrypta}"
TS="$(date +%Y%m%d_%H%M%S)"
SAFE_SCENARIO="$(printf '%s' "$SCENARIO" | tr -cs 'A-Za-z0-9._-' '_' | sed 's/^_\|_$//g')"
OUT_DIR="${BUKTI_DIR:-$SCRIPT_DIR/bukti_uji}/${TS}_${SAFE_SCENARIO}"
STOP_FLAG="/tmp/qrypta_rec_stop_${TS}_$$"

adb_cmd() {
  if [ -n "$SERIAL" ]; then
    adb -s "$SERIAL" "$@"
  else
    adb "$@"
  fi
}

if ! command -v adb >/dev/null 2>&1; then
  echo "[ERROR] Perintah 'adb' tidak ditemukan. Pasang android-platform-tools di laptop."
  exit 1
fi

# Validasi koneksi HP sebelum memulai perekaman
STATE_ERR=""
if ! STATE_OUT="$(adb_cmd get-state 2>&1)"; then
  STATE_ERR="$STATE_OUT"
fi
if [ "${STATE_OUT:-}" != "device" ]; then
  echo "[ERROR] Perangkat Android tidak siap (state: ${STATE_ERR:-$STATE_OUT})."
  echo "Daftar perangkat terdeteksi:"
  adb devices -l
  echo "Tips: Aktifkan USB Debugging, cabut-colok kabel USB, atau set ANDROID_SERIAL=<serial>."
  exit 1
fi

ACTIVE_SERIAL="$(adb_cmd get-serialno 2>/dev/null | tr -d '\r' || echo "${SERIAL:-default}")"
if printf '%s' "$ACTIVE_SERIAL" | grep -q ':'; then
  echo "[WARN] Terdeteksi ADB via TCP/IP ($ACTIVE_SERIAL)."
  case "$SCENARIO" in
    *E20*|*E24*|*e20*|*e24*|*offline*|*airplane*)
      echo "[WARN] Skenario $SCENARIO mengubah WiFi/Mode Pesawat — WAJIB pakai kabel USB (Aturan #10)!"
      ;;
  esac
fi

mkdir -p "$OUT_DIR"
rm -f "$STOP_FLAG"

START_UTC="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
START_LOCAL="$(date +"%Y-%m-%d %H:%M:%S %z")"

DEV_MODEL="$(adb_cmd shell getprop ro.product.model 2>/dev/null | tr -d '\r' || true)"
DEV_BRAND="$(adb_cmd shell getprop ro.product.brand 2>/dev/null | tr -d '\r' || true)"
DEV_ANDROID="$(adb_cmd shell getprop ro.build.version.release 2>/dev/null | tr -d '\r' || true)"
DEV_SDK="$(adb_cmd shell getprop ro.build.version.sdk 2>/dev/null | tr -d '\r' || true)"
DEV_ABI="$(adb_cmd shell getprop ro.product.cpu.abi 2>/dev/null | tr -d '\r' || true)"
USB_CFG="$(adb_cmd shell getprop sys.usb.config 2>/dev/null | tr -d '\r' || true)"
APP_VER="$(adb_cmd shell dumpsys package "$PKG" 2>/dev/null | awk -F= '/versionName=/{print $2; exit}' | tr -d '\r' || true)"
APP_CODE="$(adb_cmd shell dumpsys package "$PKG" 2>/dev/null | awk '/versionCode=/{print $1; exit}' | sed 's/versionCode=//' | tr -d '\r' || true)"

{
  echo "scenario=${SCENARIO}"
  echo "package=${PKG}"
  echo "adb_serial=${ACTIVE_SERIAL}"
  echo "device=${DEV_BRAND} ${DEV_MODEL} (Android ${DEV_ANDROID} SDK ${DEV_SDK}, ${DEV_ABI})"
  echo "app_version=${APP_VER:-unknown} (${APP_CODE:-unknown})"
  echo "start_utc=${START_UTC}"
  echo "start_local=${START_LOCAL}"
} > "$OUT_DIR/session_window.txt"

{
  echo "brand=${DEV_BRAND}"
  echo "model=${DEV_MODEL}"
  echo "android_release=${DEV_ANDROID}"
  echo "sdk=${DEV_SDK}"
  echo "abi=${DEV_ABI}"
  echo "usb_config=${USB_CFG}"
  echo "app_version=${APP_VER:-unknown}"
  echo "app_version_code=${APP_CODE:-unknown}"
} > "$OUT_DIR/device_info.txt"

if printf '%s' "$USB_CFG" | grep -qi 'rndis'; then
  echo "[WARN] USB Tethering (rndis) terdeteksi aktif di HP. Matikan USB tethering agar HP memakai 4G/WiFi asli!"
fi

echo "[1/4] Baseline memori & reset statistik frame ($PKG pada ${DEV_BRAND} ${DEV_MODEL})..."
if adb_cmd shell pidof -s "$PKG" >/dev/null 2>&1; then
  adb_cmd shell dumpsys meminfo "$PKG" | tr -d '\r' > "$OUT_DIR/meminfo_before_full.txt" || true
  grep -E "TOTAL PSS|TOTAL:|TOTAL[[:space:]]+[0-9]|Native Heap|Dalvik Heap|Graphics|EGL mtrack|GL mtrack" \
    "$OUT_DIR/meminfo_before_full.txt" > "$OUT_DIR/meminfo_before.txt" || true
  if [ ! -s "$OUT_DIR/meminfo_before.txt" ]; then
    head -n 30 "$OUT_DIR/meminfo_before_full.txt" > "$OUT_DIR/meminfo_before.txt" || true
  fi
else
  echo "(app belum berjalan - cold start)" > "$OUT_DIR/meminfo_before.txt"
fi
adb_cmd shell dumpsys gfxinfo "$PKG" reset >/dev/null 2>&1 || true
adb_cmd logcat -c

echo "[2/4] Mulai rekam full logcat & layar multi-segmen (encode di HP)..."
adb_cmd logcat -v threadtime > "$OUT_DIR/full_logcat.txt" &
LOG_PID=$!

record_loop() {
  local part=1
  while [ ! -f "$STOP_FLAG" ]; do
    local remote_seg
    remote_seg="$(printf "/sdcard/uji_%s_p%02d.mp4" "$TS" "$part")"
    if ! adb_cmd shell screenrecord --time-limit 180 "$remote_seg" >/dev/null 2>&1; then
      break
    fi
    part=$((part + 1))
  done
}
record_loop &
REC_PID=$!

CLEANED=0
cleanup() {
  if [ "$CLEANED" -eq 1 ]; then
    return
  fi
  CLEANED=1
  trap - INT TERM EXIT
  touch "$STOP_FLAG"
  echo ""
  echo "[3/4] Menyelesaikan rekaman video & mengambil metrik akhir..."
  adb_cmd shell "pkill -2 screenrecord || killall -2 screenrecord" >/dev/null 2>&1 || true
  sleep 2
  kill "$LOG_PID" "$REC_PID" >/dev/null 2>&1 || true
  wait "$LOG_PID" "$REC_PID" >/dev/null 2>&1 || true
  rm -f "$STOP_FLAG"

  END_UTC="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  END_LOCAL="$(date +"%Y-%m-%d %H:%M:%S %z")"
  echo "end_utc=${END_UTC}" >> "$OUT_DIR/session_window.txt"
  echo "end_local=${END_LOCAL}" >> "$OUT_DIR/session_window.txt"

  if adb_cmd shell pidof -s "$PKG" >/dev/null 2>&1; then
    adb_cmd shell dumpsys meminfo "$PKG" | tr -d '\r' > "$OUT_DIR/meminfo_after_full.txt" || true
    grep -E "TOTAL PSS|TOTAL:|TOTAL[[:space:]]+[0-9]|Native Heap|Dalvik Heap|Graphics|EGL mtrack|GL mtrack" \
      "$OUT_DIR/meminfo_after_full.txt" > "$OUT_DIR/meminfo_after.txt" || true
    if [ ! -s "$OUT_DIR/meminfo_after.txt" ]; then
      head -n 30 "$OUT_DIR/meminfo_after_full.txt" > "$OUT_DIR/meminfo_after.txt" || true
    fi
  else
    echo "(app mati saat selesai)" > "$OUT_DIR/meminfo_after.txt"
  fi

  adb_cmd shell dumpsys gfxinfo "$PKG" 2>/dev/null | tr -d '\r' > "$OUT_DIR/gfxinfo_after_full.txt" || true
  grep -E "Total frames rendered|Janky frames|50th|90th|95th|99th" \
    "$OUT_DIR/gfxinfo_after_full.txt" > "$OUT_DIR/gfxinfo_after.txt" || true

  echo "[4/4] Menarik seluruh segmen video ke laptop..."
  local seg base
  for seg in $(adb_cmd shell "ls /sdcard/uji_${TS}_p*.mp4 2>/dev/null || true" | tr -d '\r'); do
    base="$(basename "$seg")"
    if adb_cmd pull "$seg" "$OUT_DIR/$base" >/dev/null 2>&1; then
      adb_cmd shell rm -f "$seg" >/dev/null 2>&1 || true
    fi
  done

  echo "=== SELESAI ==="
  echo "Folder bukti : $OUT_DIR"
  echo "Window UTC   : $START_UTC -> $END_UTC"
  echo "QA Events    : $(grep -c '\[QA_EVENT\]' "$OUT_DIR/full_logcat.txt" 2>/dev/null || echo 0)"
  echo "Baris error  : $(grep -iEc 'FATAL EXCEPTION|AndroidRuntime:.*Exception|ANR in|NfcBacFailed|NfcTagLost|NfcDataMismatch|TagLostException|NetworkUnreachable|SSLHandshakeException' "$OUT_DIR/full_logcat.txt" 2>/dev/null || echo 0)"

  if command -v python3 >/dev/null 2>&1 && [ -f "$SCRIPT_DIR/analisa_uji.py" ]; then
    echo ""
    python3 "$SCRIPT_DIR/analisa_uji.py" "$OUT_DIR" | tee "$OUT_DIR/analisa_ringkas.txt" || true
  fi
}

trap cleanup INT TERM

echo "=== TESTING AKTIF ($SCENARIO): Eksekusi di HP via USB, tekan Ctrl+C jika selesai ==="
adb_cmd logcat -v time | grep -iE --line-buffered "flutter|QA_EVENT|AndroidRuntime|FATAL|ANR|Nfc|IsoDep|SSL|OkHttp|$PKG" || true
cleanup
