#!/usr/bin/env bash
# Safe backend start: loads .env, checks everything the backend needs, then starts it.
# Usage (from the project folder): ./scripts/start_backend.sh        (DEMO_MODE=0 ./scripts/start_backend.sh to disable the tamper demo)
set -uo pipefail
cd "$(dirname "$0")/.."
PY=python3; [ -x .venv/bin/python ] && PY=.venv/bin/python
[ -f .env ] || { echo "ERROR: .env not found in $(pwd)"; exit 1; }
set -a; source .env; set +a
export PGHOST="${PGHOST:-localhost}" PGPORT="${POSTGRES_PORT:-${PGPORT:-5432}}" PGDATABASE="${POSTGRES_DB:-${PGDATABASE:-academic_records}}"
export PGUSER="${POSTGRES_USER:-${PGUSER:-}}" PGPASSWORD="${POSTGRES_PASSWORD:-${PGPASSWORD:-}}" DEMO_MODE="${DEMO_MODE:-1}"
for v in PSEUDONYM_PEPPER JWT_SECRET; do [ -n "${!v:-}" ] || { echo "ERROR: $v is missing in .env"; exit 1; }; done
if [ -z "${ACCOUNTS_PASSWORD:-}" ]; then
  if [ -f secrets/.accounts_password ]; then ACCOUNTS_PASSWORD="$(cat secrets/.accounts_password)"
  else read -r -s -p "Accounts (keystore) password: " ACCOUNTS_PASSWORD; echo; fi
fi
export ACCOUNTS_PASSWORD
echo "Checking database, blockchain and signer keys..."
KEYSTORE="${KEYSTORE_DIR:-secrets/keystore}" "$PY" - <<'PYEOF' || exit 1
import json, os, sys, urllib.request
ok = True
try:
    import psycopg2; psycopg2.connect().close(); print("  database: OK")
except Exception as e:
    print("  database: FAILED ->", str(e).splitlines()[0]); ok = False
try:
    req = urllib.request.Request(os.environ.get("BESU_RPC", "http://127.0.0.1:8545"), data=b'{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}', headers={"content-type": "application/json"})
    print("  blockchain: OK (block", int(json.load(urllib.request.urlopen(req, timeout=5))["result"], 16), ")")
except Exception as e:
    print("  blockchain: FAILED -> Besu is not reachable (start it first):", e); ok = False
try:
    from eth_account import Account
    f = os.path.join(os.environ["KEYSTORE"], "admin1.json")
    Account.decrypt(json.load(open(f)), os.environ["ACCOUNTS_PASSWORD"]); print("  signer password: OK")
except ValueError:
    print("  signer password: WRONG (does not unlock the keystore). Run: python3 scripts/find_accounts_password.py"); ok = False
except Exception as e:
    print("  signer keystore: FAILED ->", e); ok = False
sys.exit(0 if ok else 1)
PYEOF
echo "All checks passed. Starting backend on http://127.0.0.1:8000 (DEMO_MODE=$DEMO_MODE). Press Ctrl+C to stop."
exec "$PY" -m uvicorn app.main:app --app-dir backend --port 8000
