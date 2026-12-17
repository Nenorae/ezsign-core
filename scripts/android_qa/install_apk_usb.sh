#!/usr/bin/env bash
# ==============================================================================
# install_apk_usb.sh — Installer APK Rilis Otomatis via USB (Zero-Load Laptop)
# ==============================================================================
# Pemakaian:
#   ./install_apk_usb.sh [--fresh] [--apk path/to/file.apk] [-s <serial>]
#
# Fitur:
#   - Memilih APK --split-per-abi sesuai ABI CPU HP (arm64-v8a / armeabi-v7a)
#   - Memverifikasi checksum SHA-256 bila file .sha256 tersedia
#   - Memeriksa kesiapan NFC & USB debugging HP sebelum memulai E1-E24
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERIAL="${ANDROID_SERIAL:-}"
FRESH_INSTALL=0
CUSTOM_APK=""
PKG="com.example.qrypta"

while [ $# -gt 0 ]; do
  case "$1" in
    -s|--serial) SERIAL="${2:-}"; shift 2 ;;
    --fresh) FRESH_INSTALL=1; shift ;;
    --apk) CUSTOM_APK="${2:-}"; shift 2 ;;
    *) echo "Argumen tidak dikenal: $1"; exit 2 ;;
  esac
done

adb_cmd() {
  if [ -n "$SERIAL" ]; then
    adb -s "$SERIAL" "$@"
  else
    adb "$@"
  fi
}

command -v adb >/dev/null 2>&1 || { echo "[ERROR] 'adb' tidak ditemukan."; exit 1; }

STATE="$(adb_cmd get-state 2>/dev/null || true)"
if [ "$STATE" != "device" ]; then
  echo "[ERROR] HP Android belum terhubung atau belum diizinkan USB Debugging."
  adb devices -l
  exit 1
fi

ABI="$(adb_cmd shell getprop ro.product.cpu.abi | tr -d '\r')"
MODEL="$(adb_cmd shell getprop ro.product.model | tr -d '\r')"
BRAND="$(adb_cmd shell getprop ro.product.brand | tr -d '\r')"
ANDROID_VER="$(adb_cmd shell getprop ro.build.version.release | tr -d '\r')"
HAS_NFC="$(adb_cmd shell pm has-feature android.hardware.nfc 2>/dev/null | tr -d '\r' || echo unknown)"
NFC_STATE="$(adb_cmd shell dumpsys nfc 2>/dev/null | grep -m1 -E 'mState=' | tr -d '\r' || echo unknown)"

echo "=================================================================="
echo "  PERSIAPAN PERANGKAT FISIK ANDROID"
echo "  Perangkat   : $BRAND $MODEL (Android $ANDROID_VER, ABI: $ABI)"
echo "  Hardware NFC: $HAS_NFC ($NFC_STATE)"
echo "=================================================================="

APK_PATH="$CUSTOM_APK"
if [ -z "$APK_PATH" ]; then
  for candidate in \
    "$SCRIPT_DIR/apks/app-${ABI}-release.apk" \
    "$SCRIPT_DIR/app-${ABI}-release.apk" \
    "$SCRIPT_DIR/apks/app-release.apk" \
    "$SCRIPT_DIR/app-release.apk" \
    "/home/ganen/qrypta/build/app/outputs/flutter-apk/app-${ABI}-release.apk" \
    "/home/ganen/qrypta/build/app/outputs/flutter-apk/app-release.apk"; do
    if [ -f "$candidate" ]; then
      APK_PATH="$candidate"
      break
    fi
  done
fi

if [ -z "$APK_PATH" ] || [ ! -f "$APK_PATH" ]; then
  echo "[ERROR] File APK rilis untuk ABI '$ABI' tidak ditemukan."
  echo "Salin APK dari VM ke $SCRIPT_DIR/apks/ atau jalankan dengan --apk <path>."
  exit 1
fi

if [ -f "${APK_PATH}.sha256" ] && command -v sha256sum >/dev/null 2>&1; then
  echo "Memverifikasi SHA-256 $(basename "$APK_PATH")..."
  (cd "$(dirname "$APK_PATH")" && sha256sum -c "$(basename "$APK_PATH").sha256")
fi

if [ "$FRESH_INSTALL" -eq 1 ]; then
  echo "Menghapus instalasi lama $PKG (--fresh untuk cold-start E1)..."
  adb_cmd uninstall "$PKG" >/dev/null 2>&1 || true
fi

echo "Memasang $(basename "$APK_PATH") ($(du -h "$APK_PATH" | cut -f1))..."
adb_cmd install -r "$APK_PATH"

echo "✅ APK terpasang pada $BRAND $MODEL ($ABI)."
if printf '%s' "$NFC_STATE" | grep -qi 'off'; then
  echo "⚠️  NFC saat ini OFF di HP. Nyalakan NFC di Pengaturan HP sebelum uji E18!"
fi
