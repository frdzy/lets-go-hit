#!/usr/bin/env bash
# Prepares this checkout: git options, packages, Postgres, ports, .env.local, databases.
# Works in the main checkout and in any git worktree. Safe to run again.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

say() { printf '\n==> %s\n' "$*"; }
fail() {
  printf '\nSetup stopped: %s\n' "$*" >&2
  exit 1
}

command -v node >/dev/null || fail "Node is missing. Install the version in .node-version."
node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' ||
  fail "Node $(node --version) is too old. Install the version in .node-version."
command -v pnpm >/dev/null || fail "pnpm is missing. See https://pnpm.io/installation."

if git rev-parse --git-dir >/dev/null 2>&1; then
  say "Git: rebase on pull, no local merge commits"
  # Worktrees share these options. Skip a write that changes nothing, because
  # two setups that write at the same time would fight over git's config lock.
  [ "$(git config --get pull.rebase || true)" = "true" ] || git config pull.rebase true
  [ "$(git config --get merge.ff || true)" = "only" ] || git config merge.ff only
fi

say "Packages"
if [ -f pnpm-lock.yaml ]; then
  pnpm install --frozen-lockfile --prefer-offline
else
  pnpm install --prefer-offline
fi

if node scripts/setup.ts --needs-database; then
  say "Postgres"
  bash scripts/postgres.sh
fi

say "Ports, .env.local and app setup"
node scripts/setup.ts
