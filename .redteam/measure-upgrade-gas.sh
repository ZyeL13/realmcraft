#!/usr/bin/env bash
# RealmCraft Sol upgrade review — gas measurements on a LOCAL gnodev chain.
# NEVER run against Onyx/testnet: local gnodev only (chain-id dev).
#
# M1: ListPlayers(0,10) gas at N = 0/25/50/100/150 registered characters
#     (validates the upgrade-review claim that ListPlayers copies all N
#     player records before paging — O(N) per page).
# M2: ListPlayers(0,50) at N=150 (max page) + TopPlayers(0,10) at N=150
#     (post-fix control; fix verification measured TopPlayers(0,1)).
#
# Usage: .redteam/measure-upgrade-gas.sh [--force]
# Exit 0 only if every measurement parsed.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DRIVER="$ROOT/scripts/smoke-driver/gnoq.py"
GNODEV="$ROOT/.toolchain/gnodev"
GNOKEY="$ROOT/.toolchain/gnokey"
RPC="127.0.0.1:26667"
WEB="127.0.0.1:8889"
CHAIN_ID="dev"
KEY_HOME="/tmp/realmcraft-redteam-sol/gnokey"
RUN_DIR="$ROOT/.redteam/runs/run-$(date +%Y%m%d-%H%M%S)-measure"
mkdir -p "$RUN_DIR"
TRANSCRIPT="$RUN_DIR/transcript.txt"
PA="gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0"
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$TRANSCRIPT"; }

height() { python3 "$DRIVER" height "$RPC"; }
call() {
  local key="$1" pkg="$2" func="$3"; shift 3
  local args=() a rc
  for a in "$@"; do args+=(--args "$a"); done
  printf '\n' | "$GNOKEY" -home "$KEY_HOME" -insecure-password-stdin \
    -remote "$RPC" maketx call --pkgpath "$pkg" --func "$func" \
    "${args[@]}" --gas-fee 1000000ugnot --gas-wanted 200000000 \
    --chainid "$CHAIN_ID" "$key" >"$RUN_DIR/last-call.txt" 2>&1
  rc=$?
  cat "$RUN_DIR/last-call.txt" >> "$TRANSCRIPT"
  return $rc
}
runcall() {
  local key="$1" file="$2" rc gas
  printf '\n' | "$GNOKEY" -home "$KEY_HOME" -insecure-password-stdin \
    -remote "$RPC" maketx run --gas-fee 100000ugnot --gas-wanted 500000000 \
    --chainid "$CHAIN_ID" --simulate only "$key" "$file" >"$RUN_DIR/last-run.txt" 2>&1
  rc=$?
  cat "$RUN_DIR/last-run.txt" >> "$TRANSCRIPT"
  if [ "$rc" -ne 0 ]; then echo "RUNFAIL"; return 1; fi
  gas="$(grep -E '^GAS USED:' "$RUN_DIR/last-run.txt" | grep -oE '[0-9]+' | head -1)"
  [ -n "$gas" ] || { echo "RUNNOPARSE"; return 1; }
  echo "$gas"
}
ensure_key() {
  local name="$1" addr out
  addr="$("$GNOKEY" -home "$KEY_HOME" list 2>/dev/null | grep -F " $name " | grep -oE 'g1[0-9a-z]+' | head -1 || true)"
  if [ -z "$addr" ]; then
    out="$(printf '\n' | "$GNOKEY" -home "$KEY_HOME" -insecure-password-stdin add "$name" 2>&1)"
    addr="$(echo "$out" | grep -oE 'g1[0-9a-z]+' | head -1 || true)"
    [ -n "$addr" ] || { log "FATAL: could not create key $name"; exit 1; }
    unset out
  fi
  echo "$addr"
}

FORCE=0; [ "${1:-}" = "--force" ] && FORCE=1
if curl -s -m 2 "http://$RPC/status" >/dev/null 2>&1; then
  if [ "$FORCE" = 1 ]; then pkill -f 'gnodev local' || true; sleep 2; else
    log "FATAL: RPC $RPC already answers (stale gnodev?). Re-run with --force."; exit 1; fi
fi

log "pre-creating keys"
ensure_key meas-sim >/dev/null
for i in $(seq 0 150); do ensure_key "syb-$(printf '%03d' "$i")" >/dev/null; done
log "keys ready"

GNODEV_PID=""
cleanup() {
  if [ -n "${GNODEV_PID:-}" ] && kill -0 "$GNODEV_PID" 2>/dev/null; then
    kill "$GNODEV_PID" 2>/dev/null || true; wait "$GNODEV_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT
cd "$ROOT"
"$GNODEV" local -home "$KEY_HOME" \
  -node-rpc-listener "$RPC" -web-listener "$WEB" \
  -no-examples -no-watch -empty-blocks \
  ./p/game_types ./p/game_rules \
  ./realms/r2-players ./realms/r3-cultivation ./realms/r4-artifacts \
  ./realms/r5-techniques ./realms/r6-sects ./realms/r7-crafting \
  ./realms/r8-quests ./realms/r1-world \
  >"$RUN_DIR/gnodev.log" 2>&1 &
GNODEV_PID=$!
ready=0
for _ in $(seq 1 120); do
  if h="$(height 2>/dev/null)" && [ "$h" -ge 1 ]; then ready=1; break; fi
  kill -0 "$GNODEV_PID" 2>/dev/null || { log "FATAL: gnodev died — see $RUN_DIR/gnodev.log"; exit 1; }
  sleep 1
done
[ "$ready" = 1 ] || { log "FATAL: gnodev not ready in 120s"; exit 1; }
log "gnodev ready at height $(height)"

cat >"$RUN_DIR/run-list10.gno" <<'RUNEOF'
package main

import "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players"

func main() {
	list, total := players.ListPlayers(0, 10)
	println(len(list), int(total))
}
RUNEOF
cat >"$RUN_DIR/run-list50.gno" <<'RUNEOF'
package main

import "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players"

func main() {
	list, total := players.ListPlayers(0, 50)
	println(len(list), int(total))
}
RUNEOF
cat >"$RUN_DIR/run-top10.gno" <<'RUNEOF'
package main

import "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players"

func main() {
	top, total := players.TopPlayers(0, 10)
	println(len(top), int(total))
}
RUNEOF

measure() { # M1 at current N
  local n="$1" g10 g50 gtop
  g10="$(runcall meas-sim "$RUN_DIR/run-list10.gno")"
  log "M1 N=$n ListPlayers(0,10) gas: $g10"
  echo "N=$n ListPlayers(0,10): $g10" >> "$RUN_DIR/measure.txt"
  if [ "$n" = "150" ]; then
    g50="$(runcall meas-sim "$RUN_DIR/run-list50.gno")"
    log "M2 N=150 ListPlayers(0,50) gas: $g50"
    echo "N=150 ListPlayers(0,50): $g50" >> "$RUN_DIR/measure.txt"
    gtop="$(runcall meas-sim "$RUN_DIR/run-top10.gno")"
    log "M2 N=150 TopPlayers(0,10) gas: $gtop"
    echo "N=150 TopPlayers(0,10): $gtop" >> "$RUN_DIR/measure.txt"
  fi
}

measure 0
for i in $(seq 0 150); do
  name="syb-$(printf '%03d' "$i")"
  if ! call "$name" "$PA/players" CreateCharacter "bot$(printf '%03d' "$i")" >/dev/null 2>&1; then
    log "FATAL: CreateCharacter failed for $name"; exit 1
  fi
  n=$((i + 1))
  case "$n" in
    25|50|100|150) measure "$n" ;;
  esac
done
log "ALL MEASUREMENTS DONE — see $RUN_DIR/measure.txt"
cat "$RUN_DIR/measure.txt"
