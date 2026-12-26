#!/usr/bin/env bash
# Removes a git worktree together with its databases.
# Usage: scripts/worktree-remove.sh <path of the worktree>
set -euo pipefail

target="$(cd "${1:?Give the path of the worktree}" && pwd -P)"
cd "$(dirname "${BASH_SOURCE[0]}")/.."
inside="$(git rev-parse --show-prefix)"
main="$(git worktree list --porcelain | sed -n '1s/^worktree //p')"

[ "$target" != "$(cd "$main" && pwd -P)" ] || {
  echo "That is the main checkout, not a worktree." >&2
  exit 1
}
git worktree list --porcelain | grep -Fxq "worktree $target" || {
  echo "Not a worktree of this repo: $target" >&2
  exit 1
}
[ -z "$(git -C "$target" status --porcelain)" ] || {
  echo "The worktree has uncommitted work. Commit it or discard it first:" >&2
  git -C "$target" status --short >&2
  exit 1
}

for app in "$target/$inside" "$target/${inside}"apps/*/; do
  if [ -f "$app/.env.local" ] && [ -f "$app/scripts/db.ts" ]; then
    (cd "$app" && node scripts/db.ts drop)
  fi
done
# --force, because git counts ignored files such as node_modules. The check above keeps real work safe.
cd "$main"
git worktree remove --force "$target"
echo "Removed $target. Its branch is still there."
