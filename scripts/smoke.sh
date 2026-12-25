#!/usr/bin/env bash
# Smoke test a deployed stack: health, readiness, and (with an API key) the main flow: add a client, open a recommendation,
# wait for the worker to draft the note, then check that approval needs the warnings accepted and refuses a promised return.
# Use a key made for this test: it adds a client and notes to its own account. It can run again on the same database.
# Usage: scripts/smoke.sh <base-url> [api-key]
set -euo pipefail
BASE="${1:?usage: smoke.sh <base-url> [api-key]}"
KEY="${2:-}"
fail() { echo "SMOKE FAIL: $*" >&2; exit 1; }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

[ "$(status "$BASE/healthz")" = 200 ] || fail "healthz"
[ "$(status "$BASE/readyz")" = 200 ] || fail "readyz"
[ "$(status "$BASE/v1/notes")" = 401 ] || fail "notes were served without a key"

if [ -n "$KEY" ]; then
  AUTH=(-H "authorization: Bearer $KEY" -H "content-type: application/json")
  send() { curl -s -X "$1" "$BASE$2" "${AUTH[@]}" -d @-; }
  get() { curl -sf "$BASE$1" "${AUTH[@]}"; }
  id_of() { grep -o '"id":[0-9]*' | head -1 | grep -o '[0-9]*'; }

  CLIENT=$(echo "{\"label\":\"Smoke $(date +%s)-$RANDOM\",\"age\":58,\"annualIncome\":185000,\"netWorth\":1400000,\"liquidNetWorth\":320000,\"experience\":\"good\",\"riskTolerance\":\"moderate\",\"timeHorizonYears\":12,\"liquidityNeeds\":\"low\",\"objective\":\"growth\"}" \
    | send POST /v1/clients | id_of) || fail "add a client"
  NOTE=$(echo "{\"clientId\":$CLIENT,\"recommendation\":{\"kind\":\"trade\",\"product\":\"Northwind Infrastructure Fund\",\"productRisk\":\"high\",\"amount\":40000,\"liquidity\":\"locked\",\"lockupYears\":5,\"rationale\":\"Adds real assets.\"}}" \
    | send POST /v1/notes | id_of) || fail "open a note"
  for _ in $(seq 1 60); do BODY=$(get "/v1/notes/$NOTE"); echo "$BODY" | grep -q '"status":"review"' && break; sleep 1; done
  echo "$BODY" | grep -q '"status":"review"' || fail "the note was not drafted: $BODY"
  echo "$BODY" | grep -q 'Suitability note: Smoke' || fail "the draft has no heading: $BODY"
  echo '{"approver":"Smoke"}' | send POST "/v1/notes/$NOTE/approve" | grep -q 'Fill in what the draft left open first' || fail "approved a draft with gaps"
  echo '{"text":"The client will see 9% a year, guaranteed.","baseVersion":1}' | send PUT "/v1/notes/$NOTE/text" | grep -q '"version":2' || fail "save an edit"
  echo '{"approver":"Smoke","acknowledged":["risk_above_tolerance"]}' | send POST "/v1/notes/$NOTE/approve" | grep -q 'promises a result' \
    || fail "approved a note that promises a return"
  echo '{"text":"Edited by the smoke test.","baseVersion":2}' | send PUT "/v1/notes/$NOTE/text" | grep -q '"version":3' || fail "save a second edit"
  echo '{"approver":"Smoke"}' | send POST "/v1/notes/$NOTE/approve" | grep -q 'Accept every warning first: risk_above_tolerance' || fail "approved without the warning accepted"
  echo '{"approver":"Smoke","acknowledged":["risk_above_tolerance"]}' | send POST "/v1/notes/$NOTE/approve" | grep -q '"status":"approved"' || fail "approve"
  [ "$(echo '{"text":"x","baseVersion":3}' | status -X PUT "$BASE/v1/notes/$NOTE/text" "${AUTH[@]}" -d @-)" = 409 ] || fail "an approved note changed"
fi
echo "smoke ok: $BASE"
