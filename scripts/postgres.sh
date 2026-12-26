#!/usr/bin/env bash
# Makes sure that a local Postgres server answers. Installs one only when none is there.
# Set LOCAL_POSTGRES_URL to use a server of your own, for example in CI.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

VERSION=18

ready() { node scripts/setup.ts --ping-database; }
wait_ready() {
  for _ in $(seq 1 30); do
    ready && return 0
    sleep 0.5
  done
  return 1
}

if ready; then
  echo "Postgres answers."
  exit 0
fi

if [ -n "${LOCAL_POSTGRES_URL:-}" ]; then
  wait_ready && exit 0
  echo "No Postgres server answers at LOCAL_POSTGRES_URL." >&2
  exit 1
fi

case "$(uname -s)" in
Darwin)
  command -v brew >/dev/null || {
    echo "Install Homebrew, or start Postgres $VERSION yourself." >&2
    exit 1
  }
  brew list "postgresql@$VERSION" >/dev/null 2>&1 || brew install "postgresql@$VERSION"
  brew services start "postgresql@$VERSION"
  ;;
Linux)
  as_root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi; }
  as_postgres() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else sudo -u postgres sh -c "$1"; fi; }
  if ! command -v pg_ctlcluster >/dev/null; then
    as_root apt-get update -q
    # Prefer the pinned version. Fall back to the version that the system offers.
    as_root apt-get install -yq "postgresql-$VERSION" || as_root apt-get install -yq postgresql
  fi
  as_root service postgresql start
  for _ in $(seq 1 30); do
    as_postgres "psql -qc 'select 1'" >/dev/null 2>&1 && break
    sleep 0.5
  done
  user="$(id -un)"
  as_postgres "psql -v ON_ERROR_STOP=1 -qc \"do \\\$\\\$ begin
    if not exists (select from pg_roles where rolname = '$user') then create role \\\"$user\\\"; end if;
  end \\\$\\\$; alter role \\\"$user\\\" login createdb password 'local'\""
  ;;
*)
  echo "Start Postgres $VERSION yourself, then set LOCAL_POSTGRES_URL." >&2
  exit 1
  ;;
esac

wait_ready || {
  echo "Postgres did not start." >&2
  exit 1
}
echo "Postgres answers."
