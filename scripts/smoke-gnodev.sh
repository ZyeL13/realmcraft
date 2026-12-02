#!/usr/bin/env bash
# RealmCraft gnodev smoke test — full gameplay journey on a local dev chain.
#
# What it does:
#   1. Creates two throwaway local-only gnokey keys (smoke-wren, smoke-rowan)
#      in a scratch keybase (default /tmp/realmcraft-smoke/gnokey).
#   2. Starts `gnodev local` from the repo root. gnodev AUTO-DEPLOYS the
#      workspace packages at startup (no addpkg step exists for gnodev):
#      the 10 package dirs are passed explicitly, in dependency order.
#      `-empty-blocks` is REQUIRED: gnodev local defaults to
#      CreateEmptyBlocks=false (see contribs/gnodev/command_local.go),
#      so without it the height only advances when a tx lands and every
#      cooldown wait would hang forever.
#      Every key in the gnodev keybase is pre-funded, so no faucet is needed.
#   3. Drives the full journey with REAL deployed-realm calls
#      (gnokey maketx call + vm/qrender + vm/qeval against the local RPC),
#      asserting on real chain output at every step.
#   4. Kills the chain on exit (trap). The chain is in-memory: a fresh
#      process is a fresh chain, so every run starts clean.
#
# Ports (deterministic; override with env):
#   RPC  127.0.0.1:26657  (SMOKE_RPC_PORT)
#   Web  127.0.0.1:8888   (SMOKE_WEB_PORT)
# Chain id: dev. Deployer: gnodev's built-in devtest account.
#
# Usage:
#   scripts/smoke-gnodev.sh [--keep] [--force] [--build-gnodev]
#     --keep          reuse the existing scratch keybase (same addresses)
#     --force         kill a stale gnodev already listening on our ports
#     --build-gnodev  build .toolchain/gnodev first if it is missing
#                     (needs Go >= 1.25.9 via GOTOOLCHAIN=auto and a TMPDIR
#                     with room: the link step fails on a small /tmp)
#
# Exit code: 0 only if every non-skipped step PASSED.
# Step results are printed as they run and summarised at the end; the full
# transcript plus per-call outputs are kept in $RUN_DIR (default
# /tmp/realmcraft-smoke/run-<timestamp>).
#
# Phase-2 functions are detected from the realm SOURCE at run time
# (grep for the function definition). If one is absent, its steps are
# SKIPPED and recorded as pending — never faked.
set -u
# NOTE: no `set -e` — step failures are collected and reported, not fatal,
# except for infrastructure steps (keys, chain start, deploy check).

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DRIVER="$ROOT/scripts/smoke-driver/gnoq.py"
TOOLCHAIN="$ROOT/.toolchain"
GNODEV="$TOOLCHAIN/gnodev"
GNOKEY="$TOOLCHAIN/gnokey"

RPC_PORT="${SMOKE_RPC_PORT:-26657}"
WEB_PORT="${SMOKE_WEB_PORT:-8888}"
RPC="127.0.0.1:$RPC_PORT"
WEB="127.0.0.1:$WEB_PORT"
CHAIN_ID="dev"

KEY_HOME="${SMOKE_KEY_HOME:-/tmp/realmcraft-smoke/gnokey}"
RUN_DIR="${SMOKE_RUN_DIR:-/tmp/realmcraft-smoke/run-$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$RUN_DIR"
GNODEV_LOG="$RUN_DIR/gnodev.log"
TRANSCRIPT="$RUN_DIR/transcript.log"

KEY_A="smoke-wren"    # player A (Wren) — the main journey account
KEY_B="smoke-rowan"   # player B (Rowan) — second account for the sect flow
NAME_A="Wren"
NAME_B="Rowan"

KEEP_KEYS=0
FORCE=0
BUILD_GNODEV=0
for arg in "$@"; do
  case "$arg" in
    --keep) KEEP_KEYS=1 ;;
    --force) FORCE=1 ;;
    --build-gnodev) BUILD_GNODEV=1 ;;
    *) echo "unknown arg: $arg (see header)" >&2; exit 2 ;;
  esac
done

# ---------------------------------------------------------------- utilities
PASS_COUNT=0
FAIL_COUNT=0
SKIP_COUNT=0
FAILED_STEPS=()
STEP="preflight"

log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$TRANSCRIPT"; }
step() { STEP="$1"; log "=== STEP: $1"; }
ok()   { PASS_COUNT=$((PASS_COUNT + 1)); log "PASS: $1"; }
bad()  { FAIL_COUNT=$((FAIL_COUNT + 1)); FAILED_STEPS+=("$STEP: $1"); log "FAIL: $1"; }
skip() { SKIP_COUNT=$((SKIP_COUNT + 1)); log "SKIP: $1"; }
fatal() { log "FATAL: $1"; summary; exit 1; }

summary() {
  log "------------------------------------------------------------"
  log "SMOKE SUMMARY: $PASS_COUNT passed, $FAIL_COUNT failed, $SKIP_COUNT skipped"
  if [ "${#FAILED_STEPS[@]}" -gt 0 ]; then
    for f in "${FAILED_STEPS[@]}"; do log "  FAILED: $f"; done
  fi
  log "run dir: $RUN_DIR"
  log "gnodev log: $GNODEV_LOG"
}

height() { python3 "$DRIVER" height "$RPC"; }

wait_height() { # wait until height >= $1 (timeout $2 seconds, default 600).
  # Blocks are ~1s on an idle VM but the shared VM can stall them badly
  # under CPU pressure; warn if the height does not move for 60s.
  local target="$1" timeout="${2:-600}" start now h last_h last_move
  start="$(date +%s)"; last_h=-1; last_move="$start"
  while true; do
    h="$(height 2>/dev/null || echo 0)"
    if [ "$h" -ge "$target" ]; then echo "$h"; return 0; fi
    now="$(date +%s)"
    if [ "$h" != "$last_h" ]; then last_h="$h"; last_move="$now"; fi
    if [ $((now - last_move)) -ge 60 ]; then
      log "WARN: chain height stalled at $h for 60s+ (VM CPU pressure?) — still waiting for $target" >&2
      last_move="$now"
    fi
    if [ $((now - start)) -ge "$timeout" ]; then
      echo "timeout waiting for height $target (at $h)" >&2; return 1
    fi
    sleep 0.2
  done
}

# qrender <pkgpath> <path> — prints decoded markdown, exit != 0 on chain error
qrender() { python3 "$DRIVER" render "$RPC" "$1" "$2"; }

# qeval <expr> — prints the decoded primitive result, e.g. "(56 int64)"
qeval() { python3 "$DRIVER" qeval "$RPC" "$1"; }

# qeval_int <expr> — first integer in the qeval result
qeval_int() {
  local out
  out="$(qeval "$1")" || return 1
  echo "$out" | grep -oE '\-?[0-9]+' | head -1
}

# render_contains <pkgpath> <path> <needle...> — all needles must appear
render_contains() {
  local pkg="$1" path="$2"; shift 2
  local md
  md="$(qrender "$pkg" "$path")" || { echo "qrender $pkg:$path failed" >&2; return 1; }
  local needle
  for needle in "$@"; do
    if ! grep -qF -- "$needle" <<<"$md"; then
      echo "render $pkg:$path missing: $needle" >&2
      echo "--- render output ---" >&2; echo "$md" >&2; echo "--- end ---" >&2
      return 1
    fi
  done
  return 0
}

# dash_field <addr> <label> — value of "- <label>: <value>" on the dashboard
dash_field() {
  local md
  md="$(qrender "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "player/$1")" || return 1
  echo "$md" | grep -F -- "- $2:" | head -1 | sed 's/.*: //; s/\*\*//g'
}

# call <key> <pkgpath> <func> [args...]
# Runs gnokey maketx call, saves full output to $RUN_DIR/last-call.txt,
# echoes it, and returns gnokey's exit code. The empty-passphrase keys
# are read via -insecure-password-stdin (local dev only).
CALL_OUT="$RUN_DIR/last-call.txt"
call() {
  local key="$1" pkg="$2" func="$3"; shift 3
  local args=() a
  for a in "$@"; do args+=(--args "$a"); done
  CALL_OUT="$RUN_DIR/last-call.txt"
  printf '\n' | "$GNOKEY" -home "$KEY_HOME" -insecure-password-stdin \
    -remote "$RPC" maketx call --pkgpath "$pkg" --func "$func" \
    "${args[@]}" --gas-fee 100000ugnot --gas-wanted 20000000 \
    --chainid "$CHAIN_ID" "$key" >"$CALL_OUT" 2>&1
  local rc=$?
  cat "$CALL_OUT"
  return $rc
}

# call_height — HEIGHT: value from the last call output (0 if absent)
call_height() { grep -E '^HEIGHT:' "$CALL_OUT" | grep -oE '[0-9]+' | head -1; }

# call_ok <desc> <key> <pkgpath> <func> [args...] — call must succeed (exit 0)
call_ok() {
  local desc="$1"; shift
  local out rc
  out="$(call "$@")"; rc=$?
  echo "$out" | tee -a "$TRANSCRIPT" >/dev/null
  echo "$out"
  if [ $rc -ne 0 ]; then bad "$desc: maketx failed (exit $rc): $(echo "$out" | tail -3 | tr '\n' ' ')"; return 1; fi
  return 0
}

# call_must_fail <desc> <key> <pkgpath> <func> [args...] — call must abort
call_must_fail() {
  local desc="$1"; shift
  local out rc
  out="$(call "$@")"; rc=$?
  echo "$out" | tee -a "$TRANSCRIPT" >/dev/null
  echo "$out"
  if [ $rc -eq 0 ] && ! grep -qiE 'error|abort|panic' <<<"$out"; then
    bad "$desc: expected abort but call succeeded: $(echo "$out" | head -3 | tr '\n' ' ')"
    return 1
  fi
  return 0
}

# call_must_fail_msg <desc> <substr> <key> <pkgpath> <func> [args...] —
# like call_must_fail, but the abort must also carry the expected panic
# text, so a failure for the WRONG reason cannot pass vacuously.
call_must_fail_msg() {
  local desc="$1" substr="$2"; shift 2
  local out rc
  out="$(call "$@")"; rc=$?
  echo "$out" | tee -a "$TRANSCRIPT" >/dev/null
  echo "$out"
  if [ $rc -eq 0 ] && ! grep -qiE 'error|abort|panic' <<<"$out"; then
    bad "$desc: expected abort but call succeeded: $(echo "$out" | head -3 | tr '\n' ' ')"
    return 1
  fi
  if ! grep -qF -- "$substr" <<<"$out"; then
    bad "$desc: aborted but without expected text '$substr': $(echo "$out" | grep -iE 'error|panic' | head -2 | tr '\n' ' ')"
    return 1
  fi
  return 0
}

# roll <height> <addr> <attempts> — deterministic roll, Go-faithful
roll() { python3 "$DRIVER" roll "$1" "$2" "$3"; }

# find_run <addr> <attempts> <chance> <win|lose> <runlen> — first height of
# a run of <runlen> consecutive heights with the wanted roll outcome
find_run() { python3 "$DRIVER" find-run "$RPC" "$1" "$2" "$3" "$4" "$5"; }

# timed_call <key> <pkgpath> <func> <addr> <attempts> <chance> <win|lose>
#             <success-marker> <failure-marker> [retry-wait-blocks] [runlen]
# Fires the call so it lands inside a <runlen>-block run of heights whose
# roll outcome matches the want, and verifies the returned outcome matches.
# runlen defaults to 2 (landing is precise — both timed fights in the
# baseline landed exactly on the first target height — so a 2-block run
# absorbs a 1-block slip). Use runlen 1 ONLY where a 2-block run cannot
# exist: at 90% chance the deterministic roll never produces two
# consecutive rolls >= 90 for these addresses (verified over 250..3000),
# so the failure demonstration targets a single height.
# Retries up to 3 runs (tx may land a block late). A call that PANICS
# changes no state, so its retry reuses the same attempt number; a call
# that RETURNS the other outcome DID record an attempt, so the retry uses
# attempts+1 and waits <retry-wait-blocks> first (the guardian's
# 15-block cooldown) before re-targeting. Prints call output.
# Returns 0 iff the observed outcome matched the want.
timed_call() {
  local key="$1" pkg="$2" func="$3" addr="$4" attempts="$5" chance="$6"
  local want="$7" ok_mark="$8" bad_mark="$9" retry_wait="${10:-0}" runlen="${11:-2}"
  local try target h out rc want_mark landed_h
  if [ "$want" = "win" ]; then want_mark="$ok_mark"; else want_mark="$bad_mark"; fi
  for try in 1 2 3; do
    target="$(find_run "$addr" "$attempts" "$chance" "$want" "$runlen")" || return 1
    log "timed $func: attempt $try targeting heights $target (runlen $runlen, want $want, chance $chance%, attempts $attempts)"
    h="$(wait_height $((target - 1)) 300)" || { log "timed $func: wait failed"; continue; }
    out="$(call "$key" "$pkg" "$func")"; rc=$?
    echo "$out" | tee -a "$TRANSCRIPT" >/dev/null
    echo "$out"
    if [ $rc -ne 0 ]; then log "timed $func: call errored (exit $rc), retrying"; continue; fi
    if grep -qF -- "$want_mark" <<<"$out"; then
      log "timed $func: observed wanted outcome ($want) at height $(call_height)"
      return 0
    fi
    log "timed $func: landed on the other outcome, retrying (got: $(echo "$out" | grep -oE 'roll [0-9]+ against [0-9]+' | head -1))"
    # A recorded attempt advances the on-chain attempt counter: the next
    # retry must target with attempts+1 (else it aims at a stale roll).
    attempts=$((attempts + 1))
    if [ "$retry_wait" -gt 0 ]; then
      landed_h="$(call_height)"
      if [ -n "$landed_h" ]; then
        wait_height $((landed_h + retry_wait)) 600 >/dev/null || log "timed $func: cooldown wait failed"
      fi
    fi
  done
  return 1
}

# cultivate_times <n> — cultivate n times, honouring the 5-block cooldown
LAST_CULT_H=0
cultivate_times() {
  local n="$1" i h out rc
  for ((i = 1; i <= n; i++)); do
    if [ "$LAST_CULT_H" -gt 0 ]; then
      wait_height $((LAST_CULT_H + 5)) 600 >/dev/null || return 1
    fi
    out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation" "Cultivate")"; rc=$?
    echo "$out" | tee -a "$TRANSCRIPT" >/dev/null
    # UP-17: the reply reports the spirit actually gained — +0 at full
    # spirit, +5 after spending — so match the shape, not the +5.
    if [ $rc -ne 0 ] || ! grep -qE '\+8 XP, \+[0-9]+ spirit' <<<"$out"; then
      echo "cultivate #$i failed: $out" >&2; return 1
    fi
    h="$(call_height)"; [ -n "$h" ] && LAST_CULT_H="$h"
  done
  return 0
}

# harvest_wait <loc> — wait out the 10-block per-location harvest cooldown
declare -A LAST_HARVEST=()
harvest_wait() {
  local loc="$1" last="${LAST_HARVEST[$loc]:-0}"
  if [ "$last" -gt 0 ]; then wait_height $((last + 10)) 600 >/dev/null || return 1; fi
  return 0
}
harvest() { # harvest <loc> — waits for cooldown, calls, records height.
  # Called DIRECTLY (not in $(...)): it updates LAST_HARVEST in this shell.
  # Result text lands in $HARVEST_OUT.
  local loc="$1" out rc h
  harvest_wait "$loc" || return 1
  out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "Harvest" "$loc")"; rc=$?
  echo "$out" | tee -a "$TRANSCRIPT" >/dev/null
  HARVEST_OUT="$out"
  if [ $rc -ne 0 ]; then return 1; fi
  h="$(call_height)"; [ -n "$h" ] && LAST_HARVEST[$loc]="$h"
  return 0
}
HARVEST_OUT=""

# has_int_result <output> <n> — maketx prints a returned integer as "(n int...)"
has_int_result() { grep -qE "\($2 int" <<<"$1"; }

# Phase-2 presence detection (source of truth: the realm source at run time)
has_fn() { grep -q "func $1" "$ROOT/realms/$2" 2>/dev/null; }

# ============================================================ preflight
step "preflight"
command -v python3 >/dev/null || fatal "python3 not found"
command -v curl >/dev/null || fatal "curl not found"
[ -x "$GNOKEY" ] || fatal "gnokey missing: $GNOKEY"
if [ ! -x "$GNODEV" ]; then
  if [ "$BUILD_GNODEV" = 1 ]; then
    log "building gnodev (takes minutes; needs Go >= 1.25.9)..."
    (cd ~/workspace/gno-src && export PATH=/home/hatch/workspace/.go-install/go/bin:$PATH
     export GOTOOLCHAIN=auto TMPDIR="${TMPDIR:-/home/hatch/workspace/.tmp-gobuild}"
     mkdir -p "$TMPDIR"
     GOBIN="$TOOLCHAIN" make install.gnodev) || fatal "gnodev build failed"
  else
    fatal "gnodev missing: $GNODEV — re-run with --build-gnodev, or build it with: cd ~/workspace/gno-src && GOTOOLCHAIN=auto TMPDIR=/home/hatch/workspace/.tmp-gobuild GOBIN=$TOOLCHAIN make install.gnodev"
  fi
fi
log "gnodev: $GNODEV"
"$GNODEV" --help 2>&1 | head -3 | tee -a "$TRANSCRIPT" >/dev/null
bash -n "$0" || fatal "script fails bash -n (syntax error)"
python3 -m py_compile "$DRIVER" || fatal "gnoq.py fails py_compile"
ok "toolchain present (gnodev, gnokey, python3, curl)"

# Phase-2 presence detection (from source, at run time — never assumed)
HAVE_FIGHT=0; HAVE_LISTPLAYERS=0; HAVE_LISTARTIFACTS=0; HAVE_TOPPAGED=0; HAVE_REGSECT=0
has_fn "FightGuardian" "r8-quests/quests.gno" && HAVE_FIGHT=1
has_fn "ListPlayers" "r2-players/players.gno" && HAVE_LISTPLAYERS=1
has_fn "ListArtifacts" "r4-artifacts/artifacts.gno" && HAVE_LISTARTIFACTS=1
has_fn "TopPlayers" "r2-players/players.gno" && HAVE_TOPPAGED=1
has_fn "RegisterSectTechnique" "r6-sects/sects.gno" && HAVE_REGSECT=1
log "phase-2 presence: FightGuardian=$HAVE_FIGHT ListPlayers=$HAVE_LISTPLAYERS ListArtifacts=$HAVE_LISTARTIFACTS TopPlayers=$HAVE_TOPPAGED RegisterSectTechnique=$HAVE_REGSECT"
# TopPlayers(offset,limit) is the paginated form; verify the signature.
if [ "$HAVE_TOPPAGED" = 1 ]; then
  if grep -q "func TopPlayers(offset, limit int64)" "$ROOT/realms/r2-players/players.gno"; then
    log "TopPlayers has the paginated (offset, limit) signature"
  else
    log "TopPlayers present but WITHOUT the paginated signature — pagination steps will be skipped"
    HAVE_TOPPAGED=0
  fi
fi

# ============================================================ keys
step "keys"
if [ "$KEEP_KEYS" = 0 ]; then
  rm -rf "$KEY_HOME"
fi
mkdir -p "$KEY_HOME"
ensure_key() { # ensure_key <name> — creates if absent, prints address.
  # NOTE: all logging here goes to STDERR — stdout must carry ONLY the
  # address, because the caller captures it with $(ensure_key ...).
  local name="$1" addr
  addr="$("$GNOKEY" -home "$KEY_HOME" list 2>/dev/null | grep -F " $name " | grep -oE 'g1[0-9a-z]+' | head -1 || true)"
  if [ -z "$addr" ]; then
    log "creating throwaway local-only key $name (empty passphrase, unencrypted — dev chain only)" >&2
    local out
    out="$(printf '\n' | "$GNOKEY" -home "$KEY_HOME" -insecure-password-stdin add "$name" 2>&1)"
    echo "$out" | grep -v -i mnemonic | tee -a "$TRANSCRIPT" >/dev/null
    addr="$(echo "$out" | grep -oE 'g1[0-9a-z]+' | head -1 || true)"
    [ -n "$addr" ] || fatal "could not create key $name: $out"
  else
    log "reusing key $name ($addr)" >&2
  fi
  echo "$addr"
}
ADDR_A="$(ensure_key "$KEY_A")"
ADDR_B="$(ensure_key "$KEY_B")"
log "player A: $NAME_A = $ADDR_A (key $KEY_A)"
log "player B: $NAME_B = $ADDR_B (key $KEY_B)"
ok "keys ready (keybase $KEY_HOME)"

# ============================================================ start chain
step "start gnodev"
if curl -s -m 2 "http://$RPC/status" >/dev/null 2>&1; then
  if [ "$FORCE" = 1 ]; then
    log "RPC $RPC already answers — --force: killing stale gnodev processes"
    pkill -f 'gnodev local' || true
    sleep 2
    curl -s -m 2 "http://$RPC/status" >/dev/null 2>&1 && fatal "port $RPC still busy after --force kill"
  else
    fatal "RPC $RPC already answers (stale gnodev?). Stop it or re-run with --force."
  fi
fi
GNODEV_PID=""
cleanup() {
  if [ -n "${GNODEV_PID:-}" ] && kill -0 "$GNODEV_PID" 2>/dev/null; then
    log "stopping gnodev (pid $GNODEV_PID)"
    kill "$GNODEV_PID" 2>/dev/null || true
    wait "$GNODEV_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT
cd "$ROOT"
log "starting: gnodev local -home $KEY_HOME -node-rpc-listener $RPC -web-listener $WEB -no-examples -no-watch -empty-blocks <10 package dirs>"
"$GNODEV" local -home "$KEY_HOME" \
  -node-rpc-listener "$RPC" -web-listener "$WEB" \
  -no-examples -no-watch -empty-blocks \
  ./p/game_types ./p/game_rules \
  ./realms/r2-players ./realms/r3-cultivation ./realms/r4-artifacts \
  ./realms/r5-techniques ./realms/r6-sects ./realms/r7-crafting \
  ./realms/r8-quests ./realms/r1-world \
  >"$GNODEV_LOG" 2>&1 &
GNODEV_PID=$!
log "gnodev pid $GNODEV_PID, log $GNODEV_LOG"
# wait for readiness: /status answers AND height advances past 1
ready=0
for _ in $(seq 1 120); do
  if h="$(height 2>/dev/null)" && [ "$h" -ge 1 ]; then ready=1; break; fi
  kill -0 "$GNODEV_PID" 2>/dev/null || fatal "gnodev died during startup — see $GNODEV_LOG"
  sleep 1
done
[ "$ready" = 1 ] || fatal "gnodev did not become ready in 120s — see $GNODEV_LOG"
ok "gnodev ready at height $(height) (rpc $RPC, web $WEB, chain-id $CHAIN_ID)"

# ============================================================ deploy check
step "deploy check (gnodev auto-deploys the workspace at startup)"
for spec in \
  "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world:" \
  "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players:" \
  "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation:" \
  "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts:" \
  "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques:" \
  "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects:" \
  "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting:" \
  "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests:" ; do
  pkg="${spec%%:*}"
  if qrender "$pkg" "" >/dev/null 2>&1; then ok "deployed: $pkg"; else bad "deployed: $pkg (qrender failed)"; fi
done
# pure packages have no Render; prove them via a qeval on rules.
if [ "$(qeval_int 'gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/rules.MaxSpiritForStage(0)')" = "50" ]; then
  ok "deployed: gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/rules (MaxSpiritForStage(0)=50 via qeval)"
else
  bad "deployed: gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/rules (qeval MaxSpiritForStage(0) != 50)"
fi
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "" "RealmCraft" "Azure River"; then
  ok "world home renders"
else
  bad "world home render"
fi

# ============================================================ 1. character
step "1. create character"
if call_ok "CreateCharacter Wren" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players" "CreateCharacter" "$NAME_A"; then
  ok "CreateCharacter tx accepted"
fi
if [ "$(qeval_int 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.TotalPlayers()')" = "1" ]; then
  ok "TotalPlayers() == 1"
else bad "TotalPlayers() != 1"; fi
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "player/$ADDR_A" \
    "# Wren" "Stage: **Mortal**" "XP: 0" "HP: 100/100" "Spirit: 50/50" "Reputation: 0"; then
  ok "dashboard shows Wren, Mortal, XP 0, HP 100/100, Spirit 50/50"
else bad "dashboard after CreateCharacter"; fi
if [ "$(qeval_int "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.GetMaterial(address(\"$ADDR_A\"), \"spirit_herb\")")" = "2" ] \
   && [ "$(qeval_int "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.GetMaterial(address(\"$ADDR_A\"), \"iron_ore\")")" = "1" ]; then
  ok "starter materials: spirit_herb x2, iron_ore x1"
else bad "starter materials wrong"; fi
if call_must_fail_msg "duplicate CreateCharacter" "character already exists" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players" "CreateCharacter" "$NAME_A"; then
  ok "duplicate character rejected"
fi

# ============================================================ 2. harvest
step "2. harvest"
if harvest azure-river && grep -qF "You harvest 2x Spirit Herb" <<<"$HARVEST_OUT"; then
  ok "harvest azure-river: +2 spirit_herb"
else bad "harvest azure-river: $HARVEST_OUT"; fi
if [ "$(qeval_int "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.GetMaterial(address(\"$ADDR_A\"), \"spirit_herb\")")" = "4" ]; then
  ok "spirit_herb now x4"
else bad "spirit_herb != 4 after harvest"; fi
if call_must_fail_msg "immediate re-harvest (cooldown)" "needs time to recover" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "Harvest" "azure-river"; then
  ok "harvest cooldown enforced (10 blocks)"
fi
if call_must_fail_msg "harvest above stage" "stage too low" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "Harvest" "celestial-trial"; then
  ok "stage gate enforced (celestial-trial needs Golden Core)"
fi

# ============================================================ 3. cultivate
step "3. cultivate x7"
if cultivate_times 7; then ok "7x Cultivate accepted (+8 XP each)"; else bad "cultivate loop"; fi
if [ "$(dash_field "$ADDR_A" "XP")" = "56" ]; then ok "XP == 56 after 7 cultivates"; else bad "XP != 56 (got $(dash_field "$ADDR_A" "XP"))"; fi

# ============================================================ 4. breakthrough 1
step "4. breakthrough 0->1 (100%)"
if out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation" "Breakthrough")" \
   && grep -qF "ascended to Body Tempering" <<<"$out"; then
  ok "Breakthrough #1 succeeded: ascended to Body Tempering"
else bad "Breakthrough #1: $out"; fi
if [ "$(dash_field "$ADDR_A" "Stage")" = "Body Tempering" ] \
   && [ "$(dash_field "$ADDR_A" "XP")" = "6" ] \
   && [ "$(dash_field "$ADDR_A" "Spirit")" = "60/60" ]; then
  ok "stage 1 state: XP 6, Spirit 60/60 (breakthrough renewal)"
else bad "stage 1 state wrong: stage=$(dash_field "$ADDR_A" "Stage") xp=$(dash_field "$ADDR_A" "XP") spirit=$(dash_field "$ADDR_A" "Spirit")"; fi

# ============================================================ 5. harvest + craft
step "5. harvest more, craft Ember Blade"
if harvest forgotten-mountain && grep -qF "You harvest 1x Spirit Stone" <<<"$HARVEST_OUT"; then
  ok "harvest forgotten-mountain: +1 spirit_stone"
else bad "harvest forgotten-mountain: $HARVEST_OUT"; fi
if harvest ashen-ruins && grep -qF "You harvest 2x Iron Ore" <<<"$HARVEST_OUT"; then
  ok "harvest ashen-ruins: +2 iron_ore (total 3)"
else bad "harvest ashen-ruins: $HARVEST_OUT"; fi
ART1=""
if out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting" "Craft" "ember-blade")"; then
  echo "$out" | tee -a "$TRANSCRIPT" >/dev/null
  ART1="$(echo "$out" | grep -oE '\([0-9]+ int' | grep -oE '[0-9]+' | head -1)"
  if [ "$ART1" = "1" ]; then ok "Craft ember-blade returned artifact id 1"; else bad "Craft ember-blade id != 1 (got '$ART1')"; fi
else bad "Craft ember-blade failed: $out"; fi
if [ "$(qeval_int 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts.TotalArtifacts()')" = "1" ]; then
  ok "TotalArtifacts() == 1"
else bad "TotalArtifacts() != 1"; fi
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "player/$ADDR_A/inventory" \
    "Ember Blade" "Rare" "Power 25" "Forged by Wren"; then
  ok "inventory shows Ember Blade (Rare, Power 25, provenance)"
else bad "inventory after craft"; fi

# ============================================================ 6. technique + quests
step "6. learn technique, complete first quests"
if call_ok "LearnTechnique ninefold-temper" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques" "LearnTechnique" "ninefold-temper"; then
  ok "LearnTechnique ninefold-temper accepted"
fi
if [ "$(qeval_int "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques.GetLevel(address(\"$ADDR_A\"), \"ninefold-temper\")")" = "1" ]; then
  ok "ninefold-temper level 1"
else bad "ninefold-temper level != 1"; fi
if out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests" "CompleteQuest" "first-steps")" \
   && grep -qF "Quest complete: First Steps" <<<"$out"; then
  ok "quest first-steps complete (+50 XP)"
else bad "quest first-steps: $out"; fi
if out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests" "CompleteQuest" "craftsmans-proof")" \
   && grep -qF "Quest complete: Craftsman's Proof" <<<"$out"; then
  ok "quest craftsmans-proof complete (+200 XP)"
else bad "quest craftsmans-proof: $out"; fi
if [ "$(dash_field "$ADDR_A" "XP")" = "256" ] && [ "$(dash_field "$ADDR_A" "Reputation")" = "17" ]; then
  ok "XP 256, Reputation 17 after both quests"
else bad "XP/rep after quests: xp=$(dash_field "$ADDR_A" "XP") rep=$(dash_field "$ADDR_A" "Reputation")"; fi
if call_must_fail_msg "double-claim first-steps" "already completed" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests" "CompleteQuest" "first-steps"; then
  ok "double quest claim rejected"
fi

# ============================================================ 7. breakthrough 2
step "7. breakthrough 1->2 (100%)"
if out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation" "Breakthrough")" \
   && grep -qF "ascended to Qi Gathering" <<<"$out"; then
  ok "Breakthrough #2 succeeded: ascended to Qi Gathering"
else bad "Breakthrough #2: $out"; fi
if [ "$(dash_field "$ADDR_A" "Stage")" = "Qi Gathering" ] \
   && [ "$(dash_field "$ADDR_A" "XP")" = "106" ] \
   && [ "$(dash_field "$ADDR_A" "Spirit")" = "90/90" ]; then
  ok "stage 2 state: XP 106, Spirit 90/90"
else bad "stage 2 state wrong: stage=$(dash_field "$ADDR_A" "Stage") xp=$(dash_field "$ADDR_A" "XP") spirit=$(dash_field "$ADDR_A" "Spirit")"; fi

# ============================================================ 8. gear up
step "8. craft plate + ring, equip all three"
if harvest spirit-forest && grep -qF "You harvest 1x Beast Core" <<<"$HARVEST_OUT"; then
  ok "harvest spirit-forest: +1 beast_core"
else bad "harvest spirit-forest: $HARVEST_OUT"; fi
if harvest ashen-ruins && grep -qF "You harvest 2x Iron Ore" <<<"$HARVEST_OUT"; then
  ok "harvest ashen-ruins again: iron_ore back to 2 (cooldown waited out)"
else bad "harvest ashen-ruins #2: $HARVEST_OUT"; fi
if harvest forgotten-mountain && grep -qF "You harvest 1x Spirit Stone" <<<"$HARVEST_OUT"; then
  ok "harvest forgotten-mountain again: spirit_stone x2 total"
else bad "harvest forgotten-mountain #2: $HARVEST_OUT"; fi
if out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting" "Craft" "mountain-plate")" \
   && has_int_result "$out" 2; then
  ok "Craft mountain-plate returned artifact id 2"
else bad "Craft mountain-plate: $out"; fi
if out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting" "Craft" "spirit-ring")" \
   && has_int_result "$out" 3; then
  ok "Craft spirit-ring returned artifact id 3"
else bad "Craft spirit-ring: $out"; fi
for id in 1 2 3; do
  if call_ok "Equip artifact $id" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts" "Equip" "$id"; then
    ok "Equip artifact #$id accepted"
  fi
done
if [ "$(qeval_int "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts.CountEquipped(address(\"$ADDR_A\"))")" = "3" ]; then
  ok "CountEquipped() == 3 (Weapon + Armor + Ring)"
else bad "CountEquipped() != 3"; fi

# ============================================================ 9. power up
step "9. level techniques, check combat power"
if call_ok "LearnTechnique ninefold-temper L2" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques" "LearnTechnique" "ninefold-temper" \
   && call_ok "LearnTechnique ninefold-temper L3" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques" "LearnTechnique" "ninefold-temper" \
   && call_ok "LearnTechnique void-step L1" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques" "LearnTechnique" "void-step"; then
  ok "ninefold-temper -> 3, void-step -> 1"
fi
POWER="$(qeval_int "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests.GuardianPower(address(\"$ADDR_A\"))")"
CHANCE="$(qeval_int "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests.WinChance(address(\"$ADDR_A\"))")"
if [ "$POWER" = "126" ] && [ "$CHANCE" = "36" ]; then
  ok "GuardianPower 126, WinChance 36% (40 stage + 25 blade + 15 plate + 6 ring + 30 + 10 techniques)"
else bad "power/chance wrong: power=$POWER chance=$CHANCE (expected 126/36)"; fi

# ============================================================ 10-11. combat
if [ "$HAVE_FIGHT" = 1 ]; then
  step "10. FightGuardian — defeat on a timed losing height"
  # attempts=1 for the first fight; roll uses attempts AFTER increment (=1).
  if out="$(timed_call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests" "FightGuardian" "$ADDR_A" 1 "$CHANCE" lose "Victory!" "Defeat." 15)" \
     && grep -qF "Defeat." <<<"$out"; then
    ok "FightGuardian #1: defeat observed (roll >= 36)"
  else bad "FightGuardian #1 (expected defeat): $out"; fi
  FIGHT1_H="$(call_height)"
  [ -n "$FIGHT1_H" ] || bad "could not read FightGuardian #1 height from tx output"
  if [ "$(dash_field "$ADDR_A" "HP")" = "130/150" ]; then
    ok "defeat cost 20 HP (130/150)"
  else bad "HP after defeat != 130/150 (got $(dash_field "$ADDR_A" "HP"))"; fi
  if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "player/$ADDR_A" "last: defeat"; then
    ok "dashboard records the defeat"
  else bad "dashboard does not record defeat"; fi

  step "11. FightGuardian — victory on a timed winning height"
  # restore the 30 spirit the defeat cost: 3 cultivates (+24 XP, +15 spirit)
  if cultivate_times 3; then ok "3x Cultivate to restore fight spirit (XP now 130)"; else bad "cultivate before fight #2"; fi
  # attempts=2 for the second fight; 15-block guardian cooldown applies.
  if [ -n "${FIGHT1_H:-}" ]; then wait_height $((FIGHT1_H + 15)) 600 >/dev/null || bad "wait for guardian cooldown"; fi
  if out="$(timed_call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests" "FightGuardian" "$ADDR_A" 2 "$CHANCE" win "Victory!" "Defeat." 15)" \
     && grep -qF "Victory!" <<<"$out"; then
    ok "FightGuardian #2: victory observed (roll < 36)"
  else bad "FightGuardian #2 (expected victory): $out"; fi
  if qeval "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests.IsCompleted(address(\"$ADDR_A\"), \"ashen-guardian\")" | grep -q "true"; then
    ok "ashen-guardian IsCompleted == true"
  else bad "ashen-guardian not completed after victory"; fi
  if [ "$(dash_field "$ADDR_A" "XP")" = "280" ] \
     && [ "$(dash_field "$ADDR_A" "HP")" = "150/150" ] \
     && [ "$(dash_field "$ADDR_A" "Reputation")" = "27" ]; then
    ok "victory rewards: XP 280, HP restored 150/150, Reputation 27"
  else bad "victory state wrong: xp=$(dash_field "$ADDR_A" "XP") hp=$(dash_field "$ADDR_A" "HP") rep=$(dash_field "$ADDR_A" "Reputation")"; fi
  if call_must_fail_msg "FightGuardian after victory" "already defeated" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests" "FightGuardian"; then
    ok "second victory rejected (guardian already defeated)"
  fi
  if call_must_fail_msg "CompleteQuest ashen-guardian after victory" "already completed" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests" "CompleteQuest" "ashen-guardian"; then
    ok "ashen-guardian cannot be claimed twice (no double reward)"
  fi
else
  skip "FightGuardian absent from source (pending Phase-2) — combat steps 10-11 skipped"
fi

# --- adaptive breakthrough demo helpers (step 12) ---
# Run 5 (30 Nov 2026 ~07:21 WIB, 80 passed / 18 failed) exposed the
# fragility: the timed "lose" attempt slipped one block and LANDED ON A
# SUCCESS, so Wren advanced to stage 3 and the script's retry re-attempted
# the stage-2 failure demo against impossible requirements (stage 3 needs
# 1000 XP, Wren had 8). A breakthrough success is IRREVERSIBLE state
# advance, so the failure demo must re-target Wren's CURRENT stage instead
# of retrying a fixed stage. The loop below does exactly that (max 3
# stages; a slip-to-success at stage s needs a late landing AND a winning
# roll, so three in a row is far below 1%).
# NOTE: timed_call is NOT used for the failure demo — its retry assumes the
# same stage/chance, which is exactly what a slip-to-success invalidates.
# The failure demo fires ONE shot per stage and lets the round loop adapt.
spirit_now() { dash_field "$ADDR_A" "Spirit" | cut -d/ -f1; }
xp_now() { dash_field "$ADDR_A" "XP"; }
# breakthrough_counts — echoes "<successes> <failed>". Parses the dashboard
# directly: dash_field cannot read this line, its greedy '.*: ' strips
# through the inner "failed: ".
breakthrough_counts() {
  local md line
  md="$(qrender "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "player/$ADDR_A")" || return 1
  line="$(echo "$md" | grep -F -- "- Breakthroughs: " | head -1)"
  echo "$line" | sed -E 's/.*Breakthroughs: ([0-9]+) \(failed: ([0-9]+)\).*/\1 \2/'
}
mat_count() { # mat_count <material-id> — live GetMaterial
  qeval_int "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.GetMaterial(address(\"$ADDR_A\"), \"$1\")"
}
# stage_req <stage-name> — echoes "<xp>|<spirit>|<material>|<mat_n>|<chance>|<next_stage>"
# Grounded in p/game_rules/rules.gno StageReq (verified 30 Nov 2026).
stage_req() {
  case "$1" in
    "Qi Gathering") echo "400|80|spirit_stone|1|90|Foundation Establishment" ;;
    "Foundation Establishment") echo "1000|150|spirit_stone|2|80|Golden Core" ;;
    "Golden Core") echo "2500|250|beast_core|1|70|Nascent Soul" ;;
    *) echo "" ;;
  esac
}
# grind_for <need_xp> <need_spirit> — cultivate until both are met.
# Re-reads live state after each batch (spirit caps per stage).
grind_for() {
  local need_xp="$1" need_spirit="$2" xp sp n nsp i
  for i in 1 2 3 4 5 6 7 8; do
    xp="$(xp_now)"; sp="$(spirit_now)"
    [ -n "$xp" ] && [ -n "$sp" ] || return 1
    if [ "$xp" -ge "$need_xp" ] && [ "$sp" -ge "$need_spirit" ]; then return 0; fi
    # +8 XP / +5 spirit per cultivate; take the larger of the two deficits.
    n=$(( (need_xp - xp + 7) / 8 ))
    if [ "$sp" -lt "$need_spirit" ]; then
      nsp=$(( (need_spirit - sp + 4) / 5 ))
      [ "$nsp" -gt "$n" ] && n="$nsp"
    fi
    [ "$n" -lt 1 ] && n=1
    cultivate_times "$n" || return 1
  done
  xp="$(xp_now)"; sp="$(spirit_now)"
  [ -n "$xp" ] && [ -n "$sp" ] && [ "$xp" -ge "$need_xp" ] && [ "$sp" -ge "$need_spirit" ]
}
# ensure_material <material> <amount> <harvest-location> — harvest until held
ensure_material() {
  local mat="$1" amt="$2" loc="$3" have
  have="$(mat_count "$mat")"
  [ -n "$have" ] || return 1
  while [ "$have" -lt "$amt" ]; do
    if harvest "$loc" && grep -qF "You harvest" <<<"$HARVEST_OUT"; then
      log "ensure_material: harvested $loc ($mat now $(mat_count "$mat")/$amt)"
    else
      echo "ensure_material: harvest $loc failed: $HARVEST_OUT" >&2; return 1
    fi
    have="$(mat_count "$mat")"
  done
  return 0
}

# ============================================================ 12. breakthrough — failure, then success (adaptive stage)
step "12. breakthrough — failure at a timed height, then success (adaptive stage)"
FAIL_DEMO_DONE=0
DEMO_STAGE=""; DEMO_REQ=""
for _round in 1 2 3; do
  STAGE_NOW="$(dash_field "$ADDR_A" "Stage")"
  REQ="$(stage_req "$STAGE_NOW")"
  if [ -z "$REQ" ]; then bad "failure demo: no requirements known for stage '$STAGE_NOW'"; break; fi
  IFS='|' read -r NEED_XP NEED_SPIRIT NEED_MAT NEED_MAT_N CHANCE NEXT_STAGE <<<"$REQ"
  case "$NEED_MAT" in
    spirit_stone) MAT_LOC="forgotten-mountain" ;;
    beast_core) MAT_LOC="spirit-forest" ;;
    *) bad "failure demo: no harvest location for material '$NEED_MAT'"; break ;;
  esac
  log "failure demo round $_round at stage '$STAGE_NOW' (need $NEED_XP XP, $NEED_SPIRIT spirit, $NEED_MAT x$NEED_MAT_N, chance $CHANCE%)"
  if ! grind_for "$NEED_XP" "$NEED_SPIRIT"; then bad "grind before failure demo (stage $STAGE_NOW)"; break; fi
  if ! ensure_material "$NEED_MAT" "$NEED_MAT_N" "$MAT_LOC"; then bad "material before failure demo (stage $STAGE_NOW)"; break; fi
  XP0="$(xp_now)"; SP0="$(spirit_now)"; MAT0="$(mat_count "$NEED_MAT")"
  read -r BR_OK BR_FAIL <<<"$(breakthrough_counts)"
  if [ -z "$BR_OK" ] || [ -z "$BR_FAIL" ]; then bad "could not read breakthrough counts"; break; fi
  ATTEMPTS=$((BR_OK + BR_FAIL))
  log "failure demo: attempts=$ATTEMPTS (ok $BR_OK, failed $BR_FAIL), xp=$XP0 spirit=$SP0 $NEED_MAT=$MAT0"
  # ONE shot at this stage: a failure demonstrates the branch; a success
  # (block slip) advances the stage and the next round re-targets it.
  TARGET="$(find_run "$ADDR_A" "$ATTEMPTS" "$CHANCE" lose 1)" || { bad "find_run failed for failure demo (stage $STAGE_NOW)"; break; }
  log "failure demo: targeting height $TARGET (want roll >= $CHANCE, attempts $ATTEMPTS)"
  wait_height $((TARGET - 1)) 300 || { bad "wait for failure-demo height"; break; }
  OUT="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation" "Breakthrough")"; RC=$?
  echo "$OUT" | tee -a "$TRANSCRIPT" >/dev/null
  if [ "$RC" -ne 0 ]; then
    log "failure demo attempt errored (exit $RC): $(echo "$OUT" | tail -3 | tr '\n' ' ') — re-reading state and retrying the round"
    continue
  fi
  if grep -qF "breakthrough failed" <<<"$OUT"; then
    ok "Breakthrough failure observed at stage $STAGE_NOW (roll >= $CHANCE)"
    if [ "$(spirit_now)" = "$((SP0 - NEED_SPIRIT))" ] && [ "$(xp_now)" = "$((XP0 + 5))" ]; then
      ok "failure persisted: spirit spent ($SP0 -> $((SP0 - NEED_SPIRIT))), +5 XP insight ($XP0 -> $((XP0 + 5)))"
    else bad "failure state wrong: spirit=$(spirit_now) (want $((SP0 - NEED_SPIRIT))) xp=$(xp_now) (want $((XP0 + 5)))"; fi
    if [ "$(dash_field "$ADDR_A" "Stage")" = "$STAGE_NOW" ] && [ "$(mat_count "$NEED_MAT")" = "$MAT0" ]; then
      ok "failure kept the material ($NEED_MAT x$MAT0) and the stage ($STAGE_NOW)"
    else bad "failure changed stage/material: stage=$(dash_field "$ADDR_A" "Stage") $NEED_MAT=$(mat_count "$NEED_MAT")"; fi
    read -r BR_OK2 BR_FAIL2 <<<"$(breakthrough_counts)"
    if [ "$BR_FAIL2" = "$((BR_FAIL + 1))" ] && [ "$BR_OK2" = "$BR_OK" ]; then
      ok "dashboard records FailedBreakthroughs $BR_FAIL2"
    else bad "dashboard failed-breakthrough count: ok=$BR_OK2 failed=$BR_FAIL2 (want ok=$BR_OK failed=$((BR_FAIL + 1)))"; fi
    FAIL_DEMO_DONE=1
    DEMO_STAGE="$STAGE_NOW"; DEMO_REQ="$REQ"
    break
  else
    log "failure demo round $_round landed on a SUCCESS instead (block slip) — Wren is now $(dash_field "$ADDR_A" "Stage"); re-demoing at the new stage"
    continue
  fi
done
[ "$FAIL_DEMO_DONE" = 1 ] || bad "failure demo never landed a failure in 3 stages"
# --- success demo at the same stage (a failure does not change the stage).
# timed_call retries are safe here: a wrong-outcome return is a FAILURE,
# which spends spirit and adds +5 XP but leaves the stage (and chance)
# unchanged; the XP assertion below accounts for failed retries exactly.
if [ "$FAIL_DEMO_DONE" = 1 ]; then
  IFS='|' read -r NEED_XP NEED_SPIRIT NEED_MAT NEED_MAT_N CHANCE NEXT_STAGE <<<"$DEMO_REQ"
  if ! grind_for "$(xp_now)" "$NEED_SPIRIT"; then bad "grind before success demo (stage $DEMO_STAGE)"; fi
  XP1="$(xp_now)"
  read -r BR_OK1 BR_FAIL1 <<<"$(breakthrough_counts)"
  if [ -z "$BR_OK1" ] || [ -z "$BR_FAIL1" ]; then
    bad "could not read breakthrough counts (success demo)"
  else
  ATT1=$((BR_OK1 + BR_FAIL1))
  if OUT="$(timed_call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation" "Breakthrough" "$ADDR_A" "$ATT1" "$CHANCE" win "ascended to $NEXT_STAGE" "breakthrough failed")" \
     && grep -qF "ascended to $NEXT_STAGE" <<<"$OUT"; then
    ok "Breakthrough success observed at stage $DEMO_STAGE (roll < $CHANCE)"
  else bad "Breakthrough success demo (stage $DEMO_STAGE): $OUT"; fi
  read -r BR_OK2 BR_FAIL2 <<<"$(breakthrough_counts)"
  RETRIES_FAILED=$((BR_FAIL2 - BR_FAIL1))
  if [ "$(dash_field "$ADDR_A" "Stage")" = "$NEXT_STAGE" ] \
     && [ "$(xp_now)" = "$((XP1 + 5 * RETRIES_FAILED - NEED_XP))" ] \
     && [ "$(spirit_now)" = "$(dash_field "$ADDR_A" "Spirit" | cut -d/ -f2)" ]; then
    ok "stage advanced to $NEXT_STAGE: XP $XP1 -> $(xp_now) (cost $NEED_XP, +5 x$RETRIES_FAILED failed retries), Spirit renewed to full"
  else bad "stage-advance state wrong: stage=$(dash_field "$ADDR_A" "Stage") xp=$(xp_now) (want $((XP1 + 5 * RETRIES_FAILED - NEED_XP))) spirit=$(dash_field "$ADDR_A" "Spirit")"; fi
  fi
fi

# ============================================================ 14. sect flow
step "13. found sect, second account joins, sect technique grant"
XP_BEFORE_SECT="$(xp_now)"
if out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects" "CreateSect" "Azure Sect" "The river remembers.")" \
   && has_int_result "$out" 1; then
  ok "CreateSect returned sect id 1 (cost 100 XP)"
else bad "CreateSect: $out"; fi
if [ "$(xp_now)" = "$((XP_BEFORE_SECT - 100))" ]; then ok "XP $XP_BEFORE_SECT -> $(xp_now) after sect cost"; else bad "XP != $((XP_BEFORE_SECT - 100)) after CreateSect (got $(xp_now))"; fi
if call_ok "CreateCharacter Rowan" "$KEY_B" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players" "CreateCharacter" "$NAME_B"; then
  ok "second character Rowan created"
fi
if [ "$(qeval_int 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.TotalPlayers()')" = "2" ]; then
  ok "TotalPlayers() == 2"
else bad "TotalPlayers() != 2"; fi
if call_ok "JoinSect 1" "$KEY_B" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects" "JoinSect" "1"; then
  ok "Rowan joined sect #1"
fi
if [ "$HAVE_REGSECT" = 1 ]; then
  # Before registration, Rowan cannot learn the sect technique directly.
  # NOTE: LearnTechnique checks stage BEFORE the sect registry, and
  # azure-dragon needs Qi Gathering while Rowan is Mortal — so this call
  # fails on the stage gate, not the registry gate. The registry gate
  # itself is proven by the GrantSectTechnique check below (grants do not
  # check stage, so an unregistered grant fails ONLY on registration).
  LEARN_OUT="$(call "$KEY_B" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques" "LearnTechnique" "azure-dragon")"; LEARN_RC=$?
  echo "$LEARN_OUT" | tee -a "$TRANSCRIPT" >/dev/null
  if [ "$LEARN_RC" -ne 0 ] && grep -qF "requires stage Qi Gathering" <<<"$LEARN_OUT"; then
    ok "direct learn fails on the stage gate first (stage check precedes registry check)"
  else
    bad "LearnTechnique azure-dragon before registration (rc=$LEARN_RC): $LEARN_OUT"
  fi
  # Granting an unregistered technique must fail.
  if call_must_fail_msg "GrantSectTechnique unregistered crimson-oath" "not registered" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects" "GrantSectTechnique" "$ADDR_B" "crimson-oath"; then
    ok "grant of unregistered technique rejected"
  fi
  # Register azure-dragon to sect #1, then grant it to Rowan.
  if call_ok "RegisterSectTechnique azure-dragon" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects" "RegisterSectTechnique" "azure-dragon"; then
    ok "RegisterSectTechnique azure-dragon accepted (leader only)"
  fi
  if qeval "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques.IsRegistered(1, \"azure-dragon\")" | grep -q "true"; then
    ok "IsRegistered(1, azure-dragon) == true"
  else bad "IsRegistered(1, azure-dragon) != true"; fi
  if call_ok "GrantSectTechnique Rowan azure-dragon" "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects" "GrantSectTechnique" "$ADDR_B" "azure-dragon"; then
    ok "GrantSectTechnique accepted"
  fi
  if [ "$(qeval_int "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques.GetLevel(address(\"$ADDR_B\"), \"azure-dragon\")")" = "1" ]; then
    ok "Rowan learned azure-dragon at level 1 via sect grant (grant bypasses stage)"
  else bad "Rowan azure-dragon level != 1"; fi
  # After registration the direct-learn path opens, but Rowan is Mortal and
  # azure-dragon needs Qi Gathering — the error must now be the stage gate,
  # proving the registry gate is what changed.
  LEARN2_OUT="$(call "$KEY_B" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques" "LearnTechnique" "azure-dragon")"; LEARN2_RC=$?
  echo "$LEARN2_OUT" | tee -a "$TRANSCRIPT" >/dev/null
  if [ "$LEARN2_RC" -eq 0 ]; then
    bad "Rowan learned azure-dragon directly despite Mortal stage"
  elif grep -qF "requires stage Qi Gathering" <<<"$LEARN2_OUT"; then
    ok "direct learn now fails on the stage gate (not the registry gate)"
  else
    bad "direct learn after registration (rc=$LEARN2_RC): $LEARN2_OUT"
  fi
else
  skip "RegisterSectTechnique absent from source (pending Phase-2) — per-sect registry steps skipped"
fi

# ============================================================ 15. sect oath
step "14. sect oath quest"
XP_BEFORE_OATH="$(xp_now)"; REP_BEFORE_OATH="$(dash_field "$ADDR_A" "Reputation")"
if out="$(call "$KEY_A" "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests" "CompleteQuest" "sect-oath")" \
   && grep -qF "Quest complete: Sect Oath" <<<"$out"; then
  ok "quest sect-oath complete (+80 XP)"
else bad "quest sect-oath: $out"; fi
if [ "$(xp_now)" = "$((XP_BEFORE_OATH + 80))" ] && [ "$(dash_field "$ADDR_A" "Reputation")" = "$((REP_BEFORE_OATH + 5))" ]; then
  ok "final Wren state: XP $(xp_now), Reputation $(dash_field "$ADDR_A" "Reputation") (+80 XP, +5 rep from the oath)"
else bad "final Wren state wrong: xp=$(xp_now) (want $((XP_BEFORE_OATH + 80))) rep=$(dash_field "$ADDR_A" "Reputation") (want $((REP_BEFORE_OATH + 5)))"; fi
if [ "$(qeval_int 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects.GetSectReputation(1)')" = "5" ]; then
  ok "sect reputation +5 from the oath"
else bad "sect reputation != 5"; fi
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects" "" "Azure Sect" "2 members" \
   && render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects" "sects/1" "Oathsworn" "Achievements: 1"; then
  ok "sects list shows Azure Sect (2 members); detail page shows Oathsworn, Achievements: 1"
else bad "sects render after oath"; fi

# ============================================================ 16. pagination
step "15. paginated lists (ListPlayers / ListArtifacts / TopPlayers)"
page_check() { # page_check <expr> <expect_len> <expect_total> <expect_first_name> <name_field_idx>
  # qeval-json returns {"results":[...]} of Gno typed values: result 0 is the
  # page slice (V.Base.List of StructValues), result 1 is the total as a
  # base64 little-endian int64 in its "N" field. Name lives at Fields[1]
  # for Player and Fields[2] for Artifact (see p/game_types/types.gno).
  local expr="$1" elen="$2" etotal="$3" ename="$4" nidx="$5" raw
  raw="$(python3 "$DRIVER" qeval-json "$RPC" "$expr" 2>&1)" || { echo "qeval-json failed: $raw" >&2; return 1; }
  echo "$raw" | tee -a "$TRANSCRIPT" >/dev/null
  python3 - "$raw" "$elen" "$etotal" "$ename" "$nidx" <<'PYEOF' || return 1
import base64, json, sys
raw, elen, etotal, ename, nidx = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4], int(sys.argv[5])
try:
    data = json.loads(raw)
except Exception as e:
    print("qeval-json output is not JSON: %r (%s)" % (raw[:200], e)); sys.exit(1)
try:
    results = data["results"]
    page = results[0]
    base = ((page.get("V") or {}).get("Base") or {})
    backing = base.get("List") or []
    # A Gno slice value carries its Length AND Offset separately from the
    # backing array: len(List) is the CAPACITY. The page is
    # List[Offset:Offset+Length].
    plen = int((page.get("V") or {}).get("Length", len(backing)))
    off = int((page.get("V") or {}).get("Offset", 0))
    items = backing[off:off + plen]
    total = int.from_bytes(base64.b64decode(results[1]["N"]), "little", signed=True)
except Exception as e:
    print("unexpected qeval-json shape: %r (%s)" % (raw[:300], e)); sys.exit(1)
if len(items) != elen:
    print("page len %d != %d" % (len(items), elen)); sys.exit(1)
if total != etotal:
    print("total %d != %d" % (total, etotal)); sys.exit(1)
if elen > 0:
    try:
        name = items[0]["V"]["Fields"][nidx]["V"]["value"]
    except Exception as e:
        print("cannot read first name: %s" % e); sys.exit(1)
    if name != ename:
        print("first name %r != %r" % (name, ename)); sys.exit(1)
print("page ok: len=%d total=%d first=%s" % (elen, etotal, ename))
PYEOF
}
if [ "$HAVE_LISTPLAYERS" = 1 ] && [ "$HAVE_TOPPAGED" = 1 ] && [ "$HAVE_LISTARTIFACTS" = 1 ]; then
  if page_check 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.ListPlayers(0, 1)' 1 2 "Wren" 1; then
    ok "ListPlayers(0,1): [Wren], total 2"
  else bad "ListPlayers(0,1)"; fi
  if page_check 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.ListPlayers(1, 1)' 1 2 "Rowan" 1; then
    ok "ListPlayers(1,1): [Rowan], total 2"
  else bad "ListPlayers(1,1)"; fi
  if page_check 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.ListPlayers(5, 10)' 0 2 "" 1; then
    ok "ListPlayers(5,10): empty page, total 2 (offset past end)"
  else bad "ListPlayers(5,10)"; fi
  if page_check 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.TopPlayers(0, 1)' 1 2 "Wren" 1; then
    ok "TopPlayers(0,1): [Wren] first (highest XP)"
  else bad "TopPlayers(0,1)"; fi
  if page_check 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.TopPlayers(1, 1)' 1 2 "Rowan" 1; then
    ok "TopPlayers(1,1): [Rowan] second"
  else bad "TopPlayers(1,1)"; fi
  if page_check 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts.ListArtifacts(0, 2)' 2 3 "Ember Blade" 2; then
    ok "ListArtifacts(0,2): [Ember Blade, ...], total 3"
  else bad "ListArtifacts(0,2)"; fi
  if page_check 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts.ListArtifacts(2, 2)' 1 3 "Ring of Flowing Qi" 2; then
    ok "ListArtifacts(2,2): [Ring of Flowing Qi], total 3"
  else bad "ListArtifacts(2,2)"; fi
  # invalid pagination must panic
  if out="$(python3 "$DRIVER" qeval-json "$RPC" 'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players.ListPlayers(0, 0)' 2>&1)"; then
    bad "ListPlayers(0,0) should fail but returned: $out"
  else
    ok "ListPlayers(0,0) rejected (limit must be > 0)"
  fi
else
  skip "paginated list functions absent from source (pending Phase-2) — pagination steps skipped"
fi

# ============================================================ 17. leaderboard + render
step "16. leaderboard + Render checks"
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "leaderboard" "Wren" "Rowan"; then
  ok "leaderboard renders both players"
else bad "leaderboard render"; fi
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "player/$ADDR_A/techniques" "Ninefold Body Tempering" "Void Step"; then
  ok "techniques page lists learned techniques"
else bad "techniques render"; fi
STAGE_FINAL="$(dash_field "$ADDR_A" "Stage")"
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "player/$ADDR_A/cultivation" "$STAGE_FINAL"; then
  ok "cultivation page shows current stage ($STAGE_FINAL)"
else bad "cultivation render"; fi
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "artifacts" "Artifacts forged: 3"; then
  ok "world artifacts route shows 3 forged artifacts"
else bad "artifacts render"; fi
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts" "" "Ember Blade" "Mountain Heart Plate" "Ring of Flowing Qi"; then
  ok "artifacts realm home lists all three forged artifacts"
else bad "artifacts realm render"; fi
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "world/quests" "First Steps" "Ashen Guardian" "Sect Oath"; then
  ok "quests route lists the quests"
else bad "quests render"; fi
if render_contains "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world" "does-not-exist" "mists shift"; then
  ok "unknown path renders the 'mists shift' page"
else bad "unknown-path render"; fi

# ============================================================ summary
summary
log "accounts: A=$ADDR_A (Wren) B=$ADDR_B (Rowan); rpc $RPC web $WEB chain-id $CHAIN_ID"
if [ "$FAIL_COUNT" -gt 0 ]; then exit 1; fi
exit 0
