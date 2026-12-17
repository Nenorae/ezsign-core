#!/usr/bin/env bash
# ==============================================================================
# siapkan_bundel_laptop.sh — Paketkan Bundel Portabel Uji Laptop (Zero-Load)
# ==============================================================================
# Menghasilkan direktori & arsip dist/qrypta_android_qa_laptop.tar.gz berisi:
#   - APKs rilis produksi (arm64-v8a, armeabi-v7a, universal) + .sha256
#   - rekap_uji.sh, analisa_uji.py, install_apk_usb.sh
#   - e21_qr_negative_probe.js, generate_qris_test_suite.py, & kartu QRIS HTML/SVG
#   - Salinan bersih test-e2e-brutal-external/ (untuk verifikasi ulang Tahap 1 A.4.1)
#   - Panduan ringkas README_LAPTOP.md
# ==============================================================================
set -euo pipefail

EZSIGN_DIR="${EZSIGN_DIR:-/home/ganen/ezsign-core}"
QRYPTA_DIR="${QRYPTA_DIR:-/home/ganen/qrypta}"
QA_DIR="$EZSIGN_DIR/scripts/android_qa"
DIST_ROOT="$EZSIGN_DIR/dist"
BUNDLE_DIR="$DIST_ROOT/qrypta_android_qa_laptop"
TAR_PATH="$DIST_ROOT/qrypta_android_qa_laptop.tar.gz"

rm -rf "$BUNDLE_DIR"
mkdir -p "$BUNDLE_DIR/apks" "$BUNDLE_DIR/qris_cards" "$BUNDLE_DIR/bukti_uji"

# 1. Salin skrip laptop & probe
for f in \
  rekap_uji.sh \
  analisa_uji.py \
  install_apk_usb.sh \
  e21_qr_negative_probe.js \
  generate_qris_test_suite.py \
  README.md; do
  cp "$QA_DIR/$f" "$BUNDLE_DIR/$f"
done
chmod +x "$BUNDLE_DIR/rekap_uji.sh" "$BUNDLE_DIR/analisa_uji.py" "$BUNDLE_DIR/install_apk_usb.sh" "$BUNDLE_DIR/e21_qr_negative_probe.js" "$BUNDLE_DIR/generate_qris_test_suite.py"

# 2. Generate kartu QRIS E9 / E10 / E11 langsung di dalam bundel
python3 "$BUNDLE_DIR/generate_qris_test_suite.py" --out-dir "$BUNDLE_DIR/qris_cards"

# 3. Salin APK rilis beserta SHA-256
APK_DIR="$QRYPTA_DIR/build/app/outputs/flutter-apk"
COPIED_APKS=0
for apk_name in app-arm64-v8a-release.apk app-armeabi-v7a-release.apk app-release.apk; do
  if [ -f "$APK_DIR/$apk_name" ]; then
    cp "$APK_DIR/$apk_name" "$BUNDLE_DIR/apks/$apk_name"
    (cd "$BUNDLE_DIR/apks" && sha256sum "$apk_name" > "${apk_name}.sha256")
    COPIED_APKS=$((COPIED_APKS + 1))
  fi
done

if [ "$COPIED_APKS" -eq 0 ]; then
  echo "❌ Tidak ada APK rilis di $APK_DIR. Jalankan ./00_preflight_vm_dan_build.sh --build dulu."
  exit 1
fi

# 4. Salin bersih suite Fase 2 eksternal (tanpa node_modules & hasil lama)
mkdir -p "$BUNDLE_DIR/test-e2e-brutal-external/results"
for f in \
  01_ext_security_and_port_probe.sh \
  02_ext_web2_web3_torture.js \
  03_ext_qrypta_handshake_flow.js \
  04_ext_qrypscan_explorer_audit.js \
  _common_ext.js \
  package.json \
  run_all_phase2.sh \
  README.md; do
  cp "$EZSIGN_DIR/test-e2e-brutal-external/$f" "$BUNDLE_DIR/test-e2e-brutal-external/$f"
done
chmod +x "$BUNDLE_DIR/test-e2e-brutal-external/"*.sh "$BUNDLE_DIR/test-e2e-brutal-external/"*.js

# 5. Paketkan tarball portabel
(cd "$DIST_ROOT" && tar -czf "$(basename "$TAR_PATH")" "$(basename "$BUNDLE_DIR")")

echo "=================================================================="
echo "✅ Bundel Uji Laptop siap:"
echo "   Direktori : $BUNDLE_DIR"
echo "   Arsip     : $TAR_PATH ($(du -h "$TAR_PATH" | cut -f1))"
echo "   APK ikut  : $COPIED_APKS file (terverifikasi SHA-256)"
echo ""
echo "Perintah tarik dari laptop penguji:"
echo "  scp ganen@<IP_VM>:$TAR_PATH /tmp/"
echo "  tar -xzf /tmp/$(basename "$TAR_PATH") -C ~/"
echo "=================================================================="
