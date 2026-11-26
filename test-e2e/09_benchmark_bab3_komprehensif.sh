#!/usr/bin/env bash
# Skenario 09: Master Benchmark Komprehensif Skripsi Bab 3
# Menjalankan pengujian menyeluruh terhadap seluruh matriks Bab 3
# dan mengekspor seluruh metrik kinerja ke berkas CSV.

set -u
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"
. "$SCRIPT_DIR/_load_env.sh"

echo "=========================================================================="
echo "  SKENARIO 09: MASTER EMPIRICAL BENCHMARK SKRIPSI BAB 3 (CSV EXPORT)"
echo "=========================================================================="

node scripts/benchmark_bab3_komprehensif.js
EXIT_CODE=$?

if [ $EXIT_CODE -eq 0 ]; then
  echo
  echo ">>> [SUKSES MUTLAK] SELURUH MATRIKS PENGUJIAN BAB 3 LULUS DAN TEREKSPOR KE CSV <<<"
  exit 0
else
  echo
  echo ">>> [GAGAL] TERDAPAT SKENARIO BAB 3 YANG TIDAK MEMENUHI SLA <<<"
  exit 1
fi
