#!/usr/bin/env bash
set -u
ROOT="$PWD"
DRIVER="$ROOT/scripts/smoke-driver/gnoq.py"
GNODEV="$ROOT/.toolchain/gnodev"
GNOKEY="$ROOT/.toolchain/gnokey"
RPC="127.0.0.1:26667"; WEB="127.0.0.1:8889"; CHAIN_ID="dev"
KEY_HOME="/tmp/realmcraft-redteam-sol/gnokey"
RUN_DIR="$ROOT/.redteam/runs/run-s2flat-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$RUN_DIR"
OUT="$RUN_DIR/flat.txt"
PA="gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0"
height() { python3 "$DRIVER" height "$RPC"; }
wait_height() {
  local target="$1" start h now
  start="$(date +%s)"
  while true; do
    h="$(height 2>/dev/null || echo 0)"
    if [ "$h" -ge "$target" ]; then echo "$h"; return 0; fi
    now="$(date +%s)"
    if [ $((now - start)) -ge 600 ]; then return 1; fi
    sleep 0.2
  done
}
call() {
  local key="$1" pkg="$2" func="$3"; shift 3
  local args=() a rc
  for a in "$@"; do args+=(--args "$a"); done
  printf '\n' | "$GNOKEY" -home "$KEY_HOME" -insecure-password-stdin \
    -remote "$RPC" maketx call --pkgpath "$pkg" --func "$func" \
    "${args[@]}" --gas-fee 1000000ugnot --gas-wanted 200000000 \
    --chainid "$CHAIN_ID" "$key" >"$RUN_DIR/last-call.txt" 2>&1
  return $?
}
runcall() {
  local key="$1" file="$2" rc gas
  printf '\n' | "$GNOKEY" -home "$KEY_HOME" -insecure-password-stdin \
    -remote "$RPC" maketx run --gas-fee 100000ugnot --gas-wanted 500000000 \
    --chainid "$CHAIN_ID" --simulate only "$key" "$file" >"$RUN_DIR/last-run.txt" 2>&1
  rc=$?
  if [ "$rc" -ne 0 ]; then echo "RUNFAIL" >> "$OUT"; return 1; fi
  gas="$(grep -E '^GAS USED:' "$RUN_DIR/last-run.txt" | grep -oE '[0-9]+' | head -1)"
  echo "$gas" >> "$OUT"
}
call_height() { grep -E '^HEIGHT:' "$RUN_DIR/last-call.txt" | grep -oE '[0-9]+' | head -1; }
cultivate_n() {
  local key="$1" n="$2" i lasth=0
  for i in $(seq 1 "$n"); do
    if [ "$lasth" -gt 0 ]; then wait_height $((lasth + 5)) 600 >/dev/null || return 1; fi
    call "$key" "$PA/cultivation" Cultivate || return 1
    lasth="$(call_height)"
  done
  return 0
}
pkill -f 'gnodev local' 2>/dev/null || true; sleep 2
cd "$ROOT"
"$GNODEV" local -home "$KEY_HOME" -node-rpc-listener "$RPC" -web-listener "$WEB" \
  -no-examples -no-watch -empty-blocks \
  ./p/game_types ./p/game_rules ./realms/r2-players ./realms/r3-cultivation \
  ./realms/r4-artifacts ./realms/r5-techniques ./realms/r6-sects ./realms/r7-crafting \
  ./realms/r8-quests ./realms/r1-world >"$RUN_DIR/gnodev.log" 2>&1 &
GPID=$!
for _ in $(seq 1 120); do h="$(height 2>/dev/null)" && [ "$h" -ge 1 ] && break; sleep 1; done
cat >"$RUN_DIR/run-sects.gno" <<'RUNEOF'
package main
import "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects"
func main() {
	page, total := sects.ListSectsPaged(0, 1)
	println(len(page), int(total))
}
RUNEOF
echo "G0 empty-dir:" >> "$OUT"; runcall sol-sim "$RUN_DIR/run-sects.gno"
call sol-sect-v "$PA/players" CreateCharacter "Victor" || echo SETUPFAIL >> "$OUT"
call sol-sect-a "$PA/players" CreateCharacter "Atticus" || echo SETUPFAIL >> "$OUT"
cultivate_n sol-sect-v 13 || echo SETUPFAIL >> "$OUT"
call sol-sect-v "$PA/sects" CreateSect "Victim" "" || echo SETUPFAIL >> "$OUT"
echo "G1 1-live nextSectID=2:" >> "$OUT"; runcall sol-sim "$RUN_DIR/run-sects.gno"
cultivate_n sol-sect-a 25 || echo SETUPFAIL >> "$OUT"
for _ in 1 2; do call sol-sect-a "$PA/sects" CreateSect "Temp" ""; call sol-sect-a "$PA/sects" LeaveSect; done
echo "G2 1-live nextSectID=4 (2 deleted):" >> "$OUT"; runcall sol-sim "$RUN_DIR/run-sects.gno"
cultivate_n sol-sect-a 25 || echo SETUPFAIL >> "$OUT"
for _ in 1 2; do call sol-sect-a "$PA/sects" CreateSect "Temp" ""; call sol-sect-a "$PA/sects" LeaveSect; done
echo "G3 1-live nextSectID=6 (4 deleted):" >> "$OUT"; runcall sol-sim "$RUN_DIR/run-sects.gno"
kill $GPID 2>/dev/null; wait $GPID 2>/dev/null || true
echo "DONE" >> "$OUT"
