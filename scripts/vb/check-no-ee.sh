#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
fail=0
for dir in packages/ee packages/server/api/src/app/ee; do
  if [ -e "$dir" ]; then
    echo "Paid-license directory must not exist: $dir"
    fail=1
  fi
done
if grep -rnE "from ['\"][./]*(ee/|.*/app/ee/)|['\"]@activepieces/ee|['\"]ee-embed-sdk['\"]|packages/ee/" \
  --include='*.ts' --include='*.tsx' --include='*.json' \
  packages/server/api/src packages/web/src packages/server/worker/src tsconfig.base.json package.json 2>/dev/null \
  | grep -v "core/shared/src/lib/ee" | grep -v "/vb/" ; then
  echo "Found imports of paid-license code"
  fail=1
fi
if [ "$fail" -ne 0 ]; then
  exit 1
fi
echo "No paid-license code found"
