#!/usr/bin/env bash
# Usage: DATABASE_URL=postgres://... supabase/tests/run.sh   (an EMPTY throwaway database)
set -euo pipefail
cd "$(dirname "$0")/.."
run() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qAt -f "$1"; }
run tests/stub.sql
for f in migrations/*.sql; do run "$f"; done
run tests/rls.sql
