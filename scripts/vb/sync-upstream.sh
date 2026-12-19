#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

UPSTREAM_REF="${1:-upstream/main}"
FORK_BRANCH="${VB_FORK_BRANCH:-vb-automations-fork}"
BASE_FILE="vb/UPSTREAM_BASE"
MERGE_BRANCH="merge/upstream-$(date -u +%Y-%m-%d)"
PATCH_FILE="$(mktemp)"
trap 'rm -f "$PATCH_FILE"' EXIT

if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree has changes. Commit or stash them first."
  exit 1
fi

if ! git remote get-url upstream >/dev/null 2>&1; then
  git remote add upstream https://github.com/activepieces/activepieces.git
fi
git remote set-url --push upstream DISABLED
git fetch upstream --tags --quiet

started=$(date +%s)
base=$(git show "$FORK_BRANCH:$BASE_FILE" | tr -d '[:space:]')
target=$(git rev-parse "$UPSTREAM_REF^{commit}")
if [ "$base" = "$target" ]; then
  echo "Already at $target. Nothing to sync."
  exit 0
fi

git switch --quiet -C "$MERGE_BRANCH" "$FORK_BRANCH"
git diff --binary "$base" "$target" -- . \
  ':(exclude)packages/ee' \
  ':(exclude)packages/server/api/src/app/ee' > "$PATCH_FILE"
echo "Upstream changed $(git diff --name-only "$base" "$target" -- . ':(exclude)packages/ee' ':(exclude)packages/server/api/src/app/ee' | wc -l | tr -d ' ') MIT files ($(git rev-list --count "$base..$target") commits)."

if ! git apply --3way --index "$PATCH_FILE"; then
  echo "Conflicts to fix by hand:"
  git diff --name-only --diff-filter=U
  echo "Fix them, keeping every VB-SEAM line, then: git add -A && echo $target > $BASE_FILE && git add $BASE_FILE && git commit"
  exit 2
fi

bun install --silent
git add bun.lock
echo "$target" > "$BASE_FILE"
git add "$BASE_FILE"
git commit --quiet --no-verify -m "chore: sync upstream ${base:0:10}..${target:0:10}"

bash scripts/vb/check-no-ee.sh
bun scripts/vb/check-brand.ts
if ! bun scripts/vb/check-pieces.ts; then
  echo "Upstream changed a piece version. Update its pin in vb/pieces-allowlist.json on $MERGE_BRANCH."
  exit 3
fi
if ! bun test scripts/vb; then
  echo "A script check failed. If a template pins an old piece version, update it in vb/templates on $MERGE_BRANCH."
  exit 4
fi

echo "Sync took $(( $(date +%s) - started )) seconds on $MERGE_BRANCH. Next: run the VB tests and the e2e test, then merge $MERGE_BRANCH into $FORK_BRANCH."
