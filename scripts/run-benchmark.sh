#!/usr/bin/env bash
# Runs the assignment benchmark (50,000 transactions with 1, 5, 10 and 20 workers)
# against a running backend and saves the JSON results.
#
#   docker compose up -d --build
#   ./scripts/run-benchmark.sh                     # default: http://localhost:8080
#   BASE_URL=http://localhost:8081 ./scripts/run-benchmark.sh
#
# WARNING: every run resets the data, so all transaction history is deleted.
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8080}"
if [ -z "${BODY:-}" ]; then
  BODY='{"transactionCount":50000,"workerCounts":[1,5,10,20],"seed":42}'
fi
OUT="${OUT:-docs/performance/results.json}"

echo "Running benchmark against $BASE_URL (this takes several minutes)..."
curl -sS --fail-with-body -u "${BENCH_USER:-supervisor:Super@123}" -X POST "$BASE_URL/api/simulations" \
     -H 'Content-Type: application/json' -d "$BODY" -o "$OUT"
echo "Saved results to $OUT"
