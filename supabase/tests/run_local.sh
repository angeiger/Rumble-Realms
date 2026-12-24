#!/usr/bin/env bash
# =============================================================================
# Runs the database tests against a local PostgreSQL (no Supabase, no Docker).
#
#   bash supabase/tests/run_local.sh          # run and clean up
#   bash supabase/tests/run_local.sh --keep   # keep the database for a look
#
# Steps:
#   1. Create a fresh database rr_test, load setup_local.sql (minimal Supabase
#      stand-in), apply every file in supabase/migrations/ in order, load the
#      test helpers and fixtures, run every *.test.sql.
#   2. Concurrency: several sessions call the online functions at the same time
#      (storm/).
#   3. Upgrade: in a second database rr_test_upgrade the online migration runs
#      on a database that already holds players and bot matches (upgrade/).
# The first error stops the run (exit code != 0). The databases are dropped at
# the end.
#
# Requires a local PostgreSQL server (sudo apt-get install postgresql
# postgresql-contrib). Connects as OS user postgres via peer authentication
# (sudo), so no password is needed or stored anywhere.
# =============================================================================
set -euo pipefail

DB_NAME="rr_test"
UPGRADE_DB="rr_test_upgrade"
# The upgrade test puts its data in before this migration.
UPGRADE_FROM="20261224120000_online.sql"
STORM_WORKERS=6
STORM_ROUNDS=250
TESTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATIONS_DIR="$(cd "${TESTS_DIR}/../migrations" && pwd)"
KEEP=0
[[ "${1:-}" == "--keep" ]] && KEEP=1

# Files are piped via stdin, because the postgres OS user may not be able to
# read the home directory. Query results are discarded (-o /dev/null);
# errors and notices still appear on stderr.
pg() { sudo -u postgres "$@"; }
# Runs the file $1 in the database $2 (default: rr_test).
run_sql() {
  local file="$1" db="${2:-${DB_NAME}}"
  echo "  -> $(basename "$(dirname "${file}")")/$(basename "${file}")"
  pg psql -X -q -v ON_ERROR_STOP=1 --single-transaction -o /dev/null -d "${db}" < "${file}"
}
cleanup() {
  if [[ "${KEEP}" -eq 0 ]]; then
    pg dropdb --if-exists --force "${DB_NAME}" 2>/dev/null || true
    pg dropdb --if-exists --force "${UPGRADE_DB}" 2>/dev/null || true
  fi
}

pg psql -X -q -v ON_ERROR_STOP=1 -d postgres \
  -c "set client_min_messages = warning" -c "drop database if exists ${DB_NAME} with (force)" \
  -c "drop database if exists ${UPGRADE_DB} with (force)"
trap cleanup EXIT
pg createdb "${DB_NAME}"
pg createdb "${UPGRADE_DB}"

echo "Supabase stand-in:"
run_sql "${TESTS_DIR}/setup_local.sql"

echo "Migrations:"
shopt -s nullglob
migrations=("${MIGRATIONS_DIR}"/*.sql)
if [[ ${#migrations[@]} -eq 0 ]]; then
  echo "No migrations found in ${MIGRATIONS_DIR}" >&2
  exit 1
fi
for file in "${migrations[@]}"; do
  run_sql "${file}"
done

echo "Test helpers and fixtures:"
run_sql "${TESTS_DIR}/helpers.sql"
run_sql "${TESTS_DIR}/fixtures.sql"

echo "Tests:"
for file in "${TESTS_DIR}"/*.test.sql; do
  run_sql "${file}"
done

echo "Concurrency (${STORM_WORKERS} sessions, ${STORM_ROUNDS} calls each):"
run_sql "${TESTS_DIR}/storm/setup.sql"
workers=()
for ((i = 1; i <= STORM_WORKERS; i++)); do
  pg psql -X -q -v ON_ERROR_STOP=1 -o /dev/null -d "${DB_NAME}" \
    -c "set role service_role" -c "call tests.storm(${i}, ${STORM_ROUNDS})" &
  workers+=("$!")
done
for worker in "${workers[@]}"; do wait "${worker}"; done
run_sql "${TESTS_DIR}/storm/check.sql"

echo "Upgrade of a database with players and bot matches:"
run_sql "${TESTS_DIR}/setup_local.sql" "${UPGRADE_DB}"
run_sql "${TESTS_DIR}/helpers.sql" "${UPGRADE_DB}"
seeded=0
for file in "${migrations[@]}"; do
  if [[ "$(basename "${file}")" == "${UPGRADE_FROM}" ]]; then
    run_sql "${TESTS_DIR}/upgrade/before.sql" "${UPGRADE_DB}"
    seeded=1
  fi
  run_sql "${file}" "${UPGRADE_DB}"
done
if [[ "${seeded}" -ne 1 ]]; then
  echo "Migration ${UPGRADE_FROM} not found" >&2
  exit 1
fi
run_sql "${TESTS_DIR}/upgrade/after.sql" "${UPGRADE_DB}"

count=0
for db in "${DB_NAME}" "${UPGRADE_DB}"; do
  count=$((count + $(pg psql -X -At -d "${db}" -c 'select count(*) from tests.results')))
done
echo "OK: ${count} assertions passed."
if [[ "${KEEP}" -eq 1 ]]; then
  echo "Database ${DB_NAME} kept (sudo -u postgres psql -d ${DB_NAME})."
fi
