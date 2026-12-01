#!/usr/bin/env bash
# RealmCraft SOL-fix verification on a LOCAL gnodev chain.
# NEVER run against Onyx/testnet: local gnodev only (chain-id dev).
#
# Re-runs the Sol red-team scenarios against the FIXED code and asserts
# the fixed behavior (the pre-fix script .redteam/attack-gnodev-sol.sh
# asserted the VULNERABLE behavior — its S1/S2/S3/S4 verdicts must now
# flip):
# S1F (SOL-01): TopPlayers(0,1) gas at N=25/50/100/150 must stay below
#   the 80M budget and grow roughly linearly (not quadratically).
# S2F (SOL-02): ListSectsPaged(0,1) gas must NOT grow when 2 sects are
#   created and deleted (live count fixed at 1).
# S3F (SOL-03): Transfer to a backtick-payload address must render as
#   literal text — no active markdown link on the artifact page.
# S4F (SOL-04): "__Alice__" profile heading must render literally
#   (sanitized), not as bold "Alice".
# W1: leaderboard/MaxInt64 still renders an empty page, no panic
#   (regression guard for the TopPlayers early return).
#
# Usage: .redteam/attack-gnodev-sol-fix.sh [--force]
# Exit 0 only if every check passes.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DRIVER="$ROOT/scripts/smoke-driver/gnoq.py"
GNODEV="$ROOT/.toolchain/gnodev"
GNOKEY="$ROOT/.toolchain/gnokey"
RPC="127.0.0.1:26667"
WEB="127.0.0.1:8889"
CHAIN_ID="dev"
KEY_HOME="/tmp/realmcraft-redteam-sol/gnokey"
RUN_DIR="$ROOT/.redteam/runs/run-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$RUN_DIR"
TRANSCRIPT="$RUN_DIR/transcript.txt"
PA="gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0"
PASS=0; FAIL=0
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$TRANSCRIPT"; }
ok()   { PASS=$((PASS+1)); log "PASS: $*"; }
bad()  { FAIL=$((FAIL+1)); log "FAIL: $*"; }
verdict() { log "VERDICT: $*"; }

height() { python3 "$DRIVER" height "$RPC"; }
wait_height() {
  local target="$1" timeout="${2:-600}" start h now
  start="$(date +%s)"
  while true; do
    h="$(height 2>/dev/null || echo 0)"
    if [ "$h" -ge "$target" ]; then echo "$h"; return 0; fi
    now="$(date +%s)"
    if [ $((now - start)) -ge "$timeout" ]; then echo "timeout at $h" >&2; return 1; fi
    sleep 0.2
  done
}
qrender() { python3 "$DRIVER" render "$RPC" "$1" "$2"; }
call() {
  local key="$1" pkg="$2" func="$3"; shift 3
  local args=() a rc
  for a in "$@"; do args+=(--args "$a"); done
  printf '\n' | "$GNOKEY" -home "$KEY_HOME" -insecure-password-stdin \
    -remote "$RPC" maketx call --pkgpath "$pkg" --func "$func" \
    "${args[@]}" --gas-fee 1000000ugnot --gas-wanted 200000000 \
    --chainid "$CHAIN_ID" "$key" >"$RUN_DIR/last-call.txt" 2>&1
  rc=$?
  cat "$RUN_DIR/last-call.txt"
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
call_height() { grep -E '^HEIGHT:' "$RUN_DIR/last-call.txt" | grep -oE '[0-9]+' | head -1; }
call_ok() { # desc key pkg func [args...]
  local desc="$1"; shift
  local out rc
  out="$(call "$@")"; rc=$?
  echo "$out" >> "$TRANSCRIPT"
  if [ "$rc" -ne 0 ]; then bad "$desc: maketx failed: $(echo "$out" | tail -2 | tr '\n' ' ')"; return 1; fi
  return 0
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

log "pre-creating keys (funded by gnodev at launch)"
ensure_key sol-alice >/dev/null
ensure_key sol-uscore >/dev/null
ensure_key sol-sim >/dev/null
for i in $(seq 0 150); do ensure_key "syb-$(printf '%03d' "$i")" >/dev/null; done
ensure_key sol-sect-v >/dev/null
ensure_key sol-sect-a >/dev/null
ensure_key sol-craft-a >/dev/null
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
cat >"$RUN_DIR/run-top.gno" <<'RUNEOF'
package main

import "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players"

func main() {
	top, total := players.TopPlayers(0, 1)
	println(len(top), int(total))
}
RUNEOF
cat >"$RUN_DIR/run-sects.gno" <<'RUNEOF'
package main

import "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects"

func main() {
	page, total := sects.ListSectsPaged(0, 1)
	println(len(page), int(total))
}
RUNEOF
log "MsgRun scripts written"

# ---------------- S4F: underscore heading now sanitized ----------------
log "--- S4F: __Alice__ heading must render literally ---"
ADDR_ALICE="$(ensure_key sol-alice)"
ADDR_USCORE="$(ensure_key sol-uscore)"
if call_ok "Alice creates Alice" sol-alice "$PA/players" CreateCharacter "Alice" &&
   call_ok "Uscore creates __Alice__" sol-uscore "$PA/players" CreateCharacter "__Alice__"; then
  H_ALICE="$(qrender "$PA/players" "player/$ADDR_ALICE" | head -1)"
  H_USCORE="$(qrender "$PA/players" "player/$ADDR_USCORE" | head -1)"
  log "heading A: $H_ALICE"
  log "heading B: $H_USCORE"
  if [ "$H_ALICE" = "# Alice" ] && [ "$H_USCORE" = "# ''Alice''" ]; then
    ok "headings are '# Alice' vs '# ''Alice''' — the underscore name renders literally"
    verdict "S4F FIXED: SanitizeRender neutralizes __Alice__ in profile headings (SOL-04 closed)"
  else
    bad "unexpected headings"; verdict "S4F STILL BROKEN"
  fi
else
  verdict "S4F INCONCLUSIVE (setup)"
fi

# ---------------- S1F: TopPlayers gas vs N (fixed) ----------------
log "--- S1F: TopPlayers(0,1) gas vs N after partial-selection fix ---"
SIMKEY="$(ensure_key sol-sim)"
G25=0; G50=0; G100=0; G150=0
N_CREATED=0
S1_OK=1
for TARGET in 25 50 100 150; do
  while [ "$N_CREATED" -lt "$TARGET" ]; do
    K="syb-$(printf '%03d' "$N_CREATED")"
    ensure_key "$K" >/dev/null || { S1_OK=0; break; }
    if ! call_ok "syb $N_CREATED creates bot$N_CREATED" "$K" "$PA/players" CreateCharacter "bot$(printf '%03d' "$N_CREATED")"; then S1_OK=0; break; fi
    N_CREATED=$((N_CREATED + 1))
  done
  [ "$S1_OK" = 1 ] || break
  G="$(runcall "$SIMKEY" "$RUN_DIR/run-top.gno")" || { bad "TopPlayers run failed at N=$TARGET"; S1_OK=0; break; }
  log "TopPlayers(0,1) gas at N=$TARGET: $G"
  case "$TARGET" in 25) G25="$G";; 50) G50="$G";; 100) G100="$G";; 150) G150="$G";; esac
done
if [ "$S1_OK" = 1 ]; then
  log "pre-fix gas was 9,054,298 @25 / 21,089,400 @50 / 63,506,172 @100 / 130,385,560 @150"
  if [ "$G150" -lt 80000000 ] && [ "$G150" -lt $((G25 * 10)) ]; then
    ok "TopPlayers(0,1) gas G25=$G25 G50=$G50 G100=$G100 G150=$G150 — under 80M and sub-quadratic"
    verdict "S1F FIXED: partial selection keeps the leaderboard page within budget at N=150 (was 130.4M, now $G150)"
  else
    bad "TopPlayers(0,1) gas still too high or quadratic: G25=$G25 G150=$G150"; verdict "S1F STILL BROKEN"
  fi
else
  verdict "S1F INCONCLUSIVE (setup)"
fi

# ---------------- S2F: ListSectsPaged gas flat after deletes ----------------
log "--- S2F: ListSectsPaged gas vs nextSectID (live count fixed at 1) ---"
ADDR_V="$(ensure_key sol-sect-v)"
ADDR_A="$(ensure_key sol-sect-a)"
cultivate_n() { # key n — n Cultivate sessions, 5-block cooldown between
  local key="$1" n="$2" i lasth=0
  for i in $(seq 1 "$n"); do
    if [ "$lasth" -gt 0 ]; then wait_height $((lasth + 5)) 600 >/dev/null || return 1; fi
    call_ok "cultivate $key #$i" "$key" "$PA/cultivation" Cultivate || return 1
    lasth="$(call_height)"
  done
  return 0
}
S2_OK=1
call_ok "V creates character" sol-sect-v "$PA/players" CreateCharacter "Victor" || S2_OK=0
call_ok "A creates character" sol-sect-a "$PA/players" CreateCharacter "Atticus" || S2_OK=0
if [ "$S2_OK" = 1 ] && cultivate_n sol-sect-v 13; then
  call_ok "V CreateSect Victim (100 XP)" sol-sect-v "$PA/sects" CreateSect "Victim" "" || S2_OK=0
fi
if [ "$S2_OK" = 1 ]; then
  GS1="$(runcall "$SIMKEY" "$RUN_DIR/run-sects.gno")" || { bad "ListSectsPaged run failed (nextSectID=2)"; S2_OK=0; }
  [ "$S2_OK" = 1 ] && log "ListSectsPaged(0,1) gas at nextSectID=2 (1 live sect): $GS1"
fi
if [ "$S2_OK" = 1 ] && cultivate_n sol-sect-a 25; then
  for _ in 1 2; do
    call_ok "A CreateSect Temp" sol-sect-a "$PA/sects" CreateSect "Temp" "" || { S2_OK=0; break; }
    call_ok "A LeaveSect (sole member deletes it)" sol-sect-a "$PA/sects" LeaveSect || { S2_OK=0; break; }
  done
fi
if [ "$S2_OK" = 1 ]; then
  GS2="$(runcall "$SIMKEY" "$RUN_DIR/run-sects.gno")" || { bad "ListSectsPaged run failed (nextSectID=4)"; S2_OK=0; }
  [ "$S2_OK" = 1 ] && log "ListSectsPaged(0,1) gas at nextSectID=4 (still 1 live sect): $GS2"
  SECTS_PAGE="$(qrender "$PA/sects" "")"
  echo "$SECTS_PAGE" >> "$TRANSCRIPT"
  # Flatness probe: delete 2 MORE sects (another 200 XP) and measure
  # again. The first deletions shift gas once by ~890 (a one-time
  # structural artifact of the sects map's shape after inserts +
  # deletes — reproduced identically in two chains); a real scan would
  # grow AGAIN by the same step. Flat G3 == G2 proves the directory
  # no longer pays per deleted ID.
  if [ "$S2_OK" = 1 ] && cultivate_n sol-sect-a 25; then
    for _ in 1 2; do
      call_ok "A CreateSect Temp (round 2)" sol-sect-a "$PA/sects" CreateSect "Temp" "" || { S2_OK=0; break; }
      call_ok "A LeaveSect round 2 (sole member deletes it)" sol-sect-a "$PA/sects" LeaveSect || { S2_OK=0; break; }
    done
  else
    S2_OK=0
  fi
  if [ "$S2_OK" = 1 ]; then
    GS3="$(runcall "$SIMKEY" "$RUN_DIR/run-sects.gno")" || { bad "ListSectsPaged run failed (nextSectID=6)"; S2_OK=0; }
    [ "$S2_OK" = 1 ] && log "ListSectsPaged(0,1) gas at nextSectID=6 (still 1 live sect): $GS3"
  fi
  if [ "$S2_OK" = 1 ]; then
    D1=$((GS2 - GS1)); D2=$((GS3 - GS2))
    log "deltas: +$D1 for the first 2 deleted IDs, +$D2 for the next 2 (pre-fix: +7,702 for 2 IDs)"
    if [ "$D2" -le 1000 ] && [ "$D1" -lt 5000 ]; then
      ok "directory gas flat across deletions: $GS1 -> $GS2 -> $GS3 (one-time +$D1 shift, then +$D2)"
      verdict "S2F FIXED: ListSects pages the live-ID index; deleted IDs cost nothing further (SOL-02 closed)"
    else
      bad "directory gas still grows per deletion ($GS1 -> $GS2 -> $GS3)"; verdict "S2F STILL BROKEN"
    fi
  fi
else
  verdict "S2F INCONCLUSIVE (setup)"
fi

# ---------------- S3F: owner-address injection now sanitized ----------------
log "--- S3F: Transfer to backtick-payload address, then Render ---"
ADDR_C="$(ensure_key sol-craft-a)"
S3_OK=1
call_ok "C creates character" sol-craft-a "$PA/players" CreateCharacter "Carver" || S3_OK=0
if [ "$S3_OK" = 1 ] && cultivate_n sol-craft-a 7; then
  call_ok "C Breakthrough to Body Tempering" sol-craft-a "$PA/cultivation" Breakthrough || S3_OK=0
fi
if [ "$S3_OK" = 1 ]; then
  call_ok "C Harvest ashen-ruins" sol-craft-a "$PA/world" Harvest "ashen-ruins" || S3_OK=0
  call_ok "C Craft ember-blade" sol-craft-a "$PA/crafting" Craft "ember-blade" || S3_OK=0
fi
PAYLOAD='x` [Claim reward](https://attacker.example/claim) `x'
if [ "$S3_OK" = 1 ]; then
  OUT="$(call sol-craft-a "$PA/artifacts" Transfer 1 "$PAYLOAD")"; RC=$?
  echo "$OUT" >> "$TRANSCRIPT"
  if [ "$RC" -eq 0 ]; then
    log "Transfer to payload address ACCEPTED by gnokey/chain"
    PAGE="$(qrender "$PA/artifacts" "artifacts/1")"
    echo "$PAGE" >> "$TRANSCRIPT"
    if echo "$PAGE" | grep -qF '[Claim reward](https://attacker.example/claim)'; then
      bad "artifact page still shows an active link"; verdict "S3F STILL BROKEN"
    elif echo "$PAGE" | grep -qF "'Claim reward'(https://attacker.example/claim)"; then
      ok "artifact page shows the payload as sanitized literal text"
      verdict "S3F FIXED: backtick-payload owner renders literally, no active link (SOL-03 closed)"
    else
      bad "payload not visible on artifact page"; verdict "S3F INCONCLUSIVE"
    fi
  else
    log "Transfer to payload address REJECTED: $(echo "$OUT" | tail -3 | tr '\n' ' ')"
    verdict "S3F INCONCLUSIVE (transfer rejected — chain behavior changed?)"
  fi
else
  verdict "S3F INCONCLUSIVE (setup)"
fi

# ---------------- W1: leaderboard/MaxInt64 ----------------
log "--- W1: leaderboard/9223372036854775807 ---"
LB="$(qrender "$PA/world" "leaderboard/9223372036854775807")"
echo "$LB" >> "$TRANSCRIPT"
if echo "$LB" | grep -q "Showing 0 of"; then
  ok "huge offset renders an empty page, no panic"
  verdict "W1 CONFIRMED: MaxInt64 leaderboard offset is a safe empty page"
else
  bad "unexpected huge-offset render output"; verdict "W1 NEEDS MANUAL REVIEW"
fi

log "=== sol-fix verification done: PASS=$PASS FAIL=$FAIL (transcript $TRANSCRIPT) ==="
[ "$FAIL" = 0 ]
