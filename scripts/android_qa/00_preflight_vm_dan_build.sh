#!/usr/bin/env bash
# ==============================================================================
# 00_preflight_vm_dan_build.sh — Preflight VM & Build APK QA Telemetry (Tahap 2)
# ==============================================================================
# Pemakaian:
#   ./00_preflight_vm_dan_build.sh [--build] [--start-missing] [--skip-tests]
#
# Fungsi:
#   1. Mengecek status stack ezsign-core (DB, RabbitMQ, Redis, Besu, Vault, Middleware, Worker)
#   2. Mengecek QrypScan GraphQL + Explorer & endpoint publik Cloudflare *.nenorae.my.id (+ HSTS A.4.1)
#   3. Memastikan konsorsium_merchants ter-seed
#   4. Opsional --build: jalankan flutter analyze, flutter test, reality_guard.sh,
#      bangun APK release (--split-per-abi + universal) dengan env/prod.json + QA_TELEMETRY=true,
#      dan lolos ./tools/check_apk_release.sh
# ==============================================================================
set -u

EZSIGN_DIR="${EZSIGN_DIR:-/home/ganen/ezsign-core}"
QRYPTA_DIR="${QRYPTA_DIR:-/home/ganen/qrypta}"
DO_BUILD=0
START_MISSING=0
SKIP_TESTS=0

while [ $# -gt 0 ]; do
  case "$1" in
    --build) DO_BUILD=1; shift ;;
    --start-missing) START_MISSING=1; shift ;;
    --skip-tests) SKIP_TESTS=1; shift ;;
    *) echo "Argumen tidak dikenal: $1"; exit 2 ;;
  esac
done

FAILS=0
pass() { echo "  ✅ [PASS] $1"; }
warn() { echo "  ⚠️  [WARN] $1"; }
fail() { echo "  ❌ [FAIL] $1"; FAILS=$((FAILS + 1)); }

echo "=================================================================="
echo "  PREFLIGHT VM & PERSIAPAN UJI ANDROID QRYPTA × EZSIGN"
echo "=================================================================="

if [ "$START_MISSING" -eq 1 ]; then
  echo "[0] Menjalankan ./ezsign-ctl.sh start untuk memastikan semua layanan aktif..."
  (cd "$EZSIGN_DIR" && ./ezsign-ctl.sh start) || true
fi

echo ""
echo "[1/4] Memeriksa Layanan Lokal VM..."
(cd "$EZSIGN_DIR" && ./ezsign-ctl.sh status) || true

LOCAL_CHAIN="$(curl -sf -m 4 -X POST http://127.0.0.1:8545 -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}' | jq -r '.result // empty' 2>/dev/null || true)"
if [ "$LOCAL_CHAIN" = "0x539" ]; then
  pass "Besu RPC lokal aktif (eth_chainId=0x539 / 1337)"
else
  fail "Besu RPC lokal tidak merespons 0x539 (hasil: '${LOCAL_CHAIN:-down}'). Jalankan: ./ezsign-ctl.sh start"
fi

if curl -sf -m 4 http://127.0.0.1:3000/health | grep -q '"UP"'; then
  pass "Fastify Middleware lokal sehat (port 3000)"
else
  fail "Fastify Middleware lokal tidak merespons UP"
fi

if curl -sf -m 4 -X POST http://127.0.0.1:4000/graphql -H 'Content-Type: application/json' \
  -d '{"query":"{ __typename }"}' | grep -q 'Query'; then
  pass "QrypScan GraphQL lokal aktif (port 4000)"
else
  warn "QrypScan GraphQL lokal (port 4000) tidak merespons"
fi

echo ""
echo "[2/4] Memeriksa Endpoint Publik Cloudflare (*.nenorae.my.id) & HSTS (A.4.1)..."
for url in \
  "https://api.nenorae.my.id/health" \
  "https://explorer.nenorae.my.id" \
  "https://explorer.nenorae.my.id/monitor"; do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' -m 6 "$url" || echo 000)"
  if [ "$CODE" = "200" ]; then
    pass "GET $url -> HTTP $CODE"
  else
    fail "GET $url -> HTTP $CODE"
  fi
done

PUB_CHAIN="$(curl -sf -m 6 -X POST https://besu.nenorae.my.id -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}' | jq -r '.result // empty' 2>/dev/null || true)"
if [ "$PUB_CHAIN" = "0x539" ]; then
  pass "Publik RPC https://besu.nenorae.my.id -> eth_chainId=0x539"
else
  fail "Publik RPC https://besu.nenorae.my.id gagal (hasil: '${PUB_CHAIN:-error}')"
fi

HSTS_HDR="$(curl -sI -m 6 https://api.nenorae.my.id/health | grep -i '^strict-transport-security:' | tr -d '\r' || true)"
if [ -n "$HSTS_HDR" ]; then
  pass "HSTS (A.4.1) aktif: $HSTS_HDR"
else
  warn "HSTS (A.4.1) belum muncul di https://api.nenorae.my.id/health — aktifkan di Cloudflare Dashboard SSL/TLS -> Edge Certificates"
fi

echo ""
echo "[3/4] Memeriksa Merchant & Seeding DB (ID1020000003311)..."
if curl -sf -m 5 "https://api.nenorae.my.id/api/v1/merchants/resolve?nmid=ID1020000003311" | grep -q 'MCH-3311'; then
  pass "Merchant E9 (ID1020000003311) ter-resolve dari API publik"
else
  warn "Merchant ID1020000003311 belum ter-resolve; jalankan $QRYPTA_DIR/tools/seed_staging.sh"
fi

echo ""
echo "[4/4] Verifikasi Kode Qrypta & Build APK Rilis (QA_TELEMETRY=true)..."
if [ "$SKIP_TESTS" -eq 0 ]; then
  if (cd "$QRYPTA_DIR" && flutter analyze --no-fatal-infos --no-fatal-warnings && flutter test --reporter=compact && bash tools/reality_guard.sh); then
    pass "Qrypta flutter analyze, flutter test, & reality_guard.sh (13/13) LULUS"
  else
    fail "Verifikasi statis / unit test / reality guard Qrypta gagal"
  fi
fi

if [ "$DO_BUILD" -eq 1 ]; then
  echo "  -> Membangun APK split-per-abi & universal (env/prod.json + QA_TELEMETRY=true)..."
  if (cd "$QRYPTA_DIR" && \
    flutter build apk --release --split-per-abi --dart-define-from-file=env/prod.json --dart-define=QA_TELEMETRY=true && \
    flutter build apk --release --dart-define-from-file=env/prod.json --dart-define=QA_TELEMETRY=true); then
    pass "Build APK rilis selesai"
    for apk in \
      "$QRYPTA_DIR/build/app/outputs/flutter-apk/app-arm64-v8a-release.apk" \
      "$QRYPTA_DIR/build/app/outputs/flutter-apk/app-armeabi-v7a-release.apk" \
      "$QRYPTA_DIR/build/app/outputs/flutter-apk/app-release.apk"; do
      if [ -f "$apk" ]; then
        if (cd "$QRYPTA_DIR" && ./tools/check_apk_release.sh "$apk"); then
          pass "check_apk_release.sh LULUS: $(basename "$apk")"
        else
          fail "check_apk_release.sh GAGAL: $(basename "$apk")"
        fi
      fi
    done
  else
    fail "flutter build apk gagal"
  fi
else
  for apk in \
    "$QRYPTA_DIR/build/app/outputs/flutter-apk/app-arm64-v8a-release.apk" \
    "$QRYPTA_DIR/build/app/outputs/flutter-apk/app-release.apk"; do
    if [ -f "$apk" ]; then
      pass "Artefak APK tersedia: $apk ($(du -h "$apk" | cut -f1))"
    fi
  done
fi

echo ""
echo "=================================================================="
if [ "$FAILS" -eq 0 ]; then
  echo "  ✅ PREFLIGHT SELESAI TANPA ERROR FATAL"
else
  echo "  ⚠️  PREFLIGHT SELESAI DENGAN $FAILS KEGAGALAN (perbaiki sebelum uji HP)"
fi
echo "=================================================================="
exit "$FAILS"
