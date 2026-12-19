#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

UPSTREAM_REF="${1:-upstream/main}"
FORK_BRANCH="${VB_FORK_BRANCH:-vb-automations-fork}"
MIT_BRANCH="upstream-mit"
MERGE_BRANCH="merge/upstream-$(date -u +%Y-%m-%d)"
PAID_DIRS=(packages/ee packages/server/api/src/app/ee)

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

git switch --quiet -C "$MIT_BRANCH" "$UPSTREAM_REF"
for dir in "${PAID_DIRS[@]}"; do
  if [ -e "$dir" ]; then
    git rm -r --quiet "$dir"
  fi
done
if ! git diff --cached --quiet; then
  git commit --quiet --no-verify -m "chore: remove paid-license folders from $UPSTREAM_REF"
fi

git switch --quiet -C "$MERGE_BRANCH" "$FORK_BRANCH"
if git merge --no-ff --no-edit --quiet "$MIT_BRANCH"; then
  echo "Merged $UPSTREAM_REF into $MERGE_BRANCH with no conflicts."
else
  echo "Conflicts to fix (only VB-SEAM files should need hand edits):"
  git diff --name-only --diff-filter=U
  echo "Files in the fork that carry VB-SEAM lines:"
  git grep -l "VB-SEAM:" -- packages | sort
  exit 2
fi

bash scripts/vb/check-no-ee.sh
bun scripts/vb/check-brand.ts

echo "Merge took $(( $(date +%s) - started )) seconds. Next: run the VB tests and the e2e test, then merge $MERGE_BRANCH into $FORK_BRANCH."
