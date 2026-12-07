#!/usr/bin/env bash
# RealmCraft testnet deployment (Onyx, chain-id onyx-1).
#
# Flags verified against gnokey v1.8.0 (`gnokey maketx addpkg --help`,
# 30 Nov 2026): single-dash Go flags -pkgpath, -pkgdir, -gas-fee,
# -gas-wanted, -max-deposit, -chainid, -remote, -simulate. There is NO
# --chain-id flag and NO bare --send broadcast flag: -send is a "send
# amount" (coins) flag that takes a value, and -broadcast defaults to
# true, so addpkg broadcasts unless -simulate only is passed.
#
# PREREQUISITES (all must be true before this runs):
#   1. A gnokey key exists:  gnokey list  shows your key, e.g. "realmcraft"
#   2. That key is funded with testnet ugnot from https://faucet.gno.land
#      (this script checks the balance and refuses on a confirmed zero;
#      if the balance query itself cannot reach the RPC it warns and
#      continues — the first addpkg simulation will fail fast instead)
#   3. The key has an EMPTY password (created with Enter at both
#      passphrase prompts). maketx is invoked with
#      -insecure-password-stdin and an empty line piped on stdin, so
#      the deploy runs non-interactively. A password-protected key
#      CANNOT deploy through this script (maketx would prompt on a
#      TTY that does not exist); use an interactive terminal instead.
#      Never put a password in a file.
#
# ENVIRONMENT NOTE: gnokey's RPC client dials the remote directly and
# ignores proxy env vars (verified in gno v1.8.0 source:
# tm2/pkg/bft/rpc/lib/client/http/client.go, custom Transport with a raw
# net.Dial, no Proxy field). On a host whose egress goes through an HTTP
# proxy, gnokey cannot reach the Onyx RPC at all (observed 30 Nov 2026:
# "tls: first record does not look like a TLS handshake"). Run this
# script from a host with direct internet egress (e.g. the VPS).
#
# The script REFUSES to run when the key is missing or confirmed
# unfunded. It never creates keys and never prints mnemonics. Deployment
# order follows the dependency graph (pure packages first, then base
# realms, then dependents) — see docs/DEPLOYMENT.md.
#
# Usage: KEY=realmcraft7 ./scripts/deploy.sh
#   Dry run (simulate all 10 packages, broadcast none — needs a key,
#   because signing precedes simulation): DRY_RUN=1 KEY=realmcraft7 ./scripts/deploy.sh
#   Optional overrides: RPC, CHAINID, GAS_FEE, GAS_WANTED, MAX_DEPOSIT, SIMULATE
set -euo pipefail

KEY="${KEY:-}"
RPC="${RPC:-https://rpc.onyx.testnets.gno.land:443}"
CHAINID="${CHAINID:-onyx-1}"
GAS_FEE="${GAS_FEE:-100000ugnot}"
GAS_WANTED="${GAS_WANTED:-100000000}"
# Gas defaults measured on Onyx 30 Nov 2026 (DRY_RUN, 10/10 OK), raised
# 2 Dec 2026 (re-submission #6): sects simulation used 80,628,494 gas —
# past the old 80M cap — and artifacts broadcast at 79,083,535. Wanted is
# a cap, not a charge: the fee stays ~gas-used/1000 (1ugnot/1000gas), so
# 100M costs nothing extra. The old defaults (5,000ugnot / 5,000,000)
# failed: players alone used 37,970,282 gas ("out of gas" in simulation).
# Storage deposit ceiling per package. Start here; if the chain rejects a
# package for insufficient deposit, raise MAX_DEPOSIT and re-run (addpkg is
# idempotent per path only for NEW paths — a failed deploy leaves the path free).
# The chain charges per newly-stored byte x StoragePrice; an empty
# -max-deposit falls back to the chain DefaultDeposit (see
# gno.land/pkg/sdk/vm/keeper.go processStorageDeposit). Read the required
# figure from `-simulate only` output at deploy time; do not invent one.
MAX_DEPOSIT="${MAX_DEPOSIT:-1000000ugnot}"
# -simulate: test = simulate, then broadcast if simulation passes (default);
# only = dry run, never broadcasts. DRY_RUN=1 forces "only".
SIMULATE="${SIMULATE:-test}"
if [ "${DRY_RUN:-0}" = "1" ]; then
  SIMULATE="only"
fi

GNOKEY="${GNOKEY:-$(dirname "$0")/../.toolchain/gnokey}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# The gnokey binary must exist before any key check runs: without it the
# `gnokey list` test below would mis-report "no gnokey keys" instead of
# "no gnokey binary" (matters on the VPS, where .toolchain/ is excluded
# from the copied tree and GNOKEY must point at the VPS-built binary).
if [ ! -x "$GNOKEY" ]; then
  echo "BLOCKED: gnokey not found at $GNOKEY (set GNOKEY=/path/to/gnokey)." >&2
  exit 1
fi

if [ -z "$KEY" ]; then
  echo "BLOCKED: set KEY=<gnokey key name>. No key was auto-created." >&2
  exit 1
fi
if [ -z "$("$GNOKEY" list 2>/dev/null)" ]; then
  echo "BLOCKED: no gnokey keys on this machine (gnokey list is empty)." >&2
  echo "Create one with: gnokey add $KEY   (then fund it at https://faucet.gno.land)" >&2
  exit 1
fi

# Funds check (best-effort): resolve the key's address from `gnokey list`
# ("N. <name> (<type>) - addr: g1... pub: ...") and query its balance.
# - A confirmed zero/empty ugnot balance refuses the run.
# - A failed query (e.g. gnokey cannot reach the RPC from this host, see
#   ENVIRONMENT NOTE above) only warns: the first addpkg simulation is
#   the authoritative check and will fail fast on an unfunded key.
KEY_ADDR="$("$GNOKEY" list 2>/dev/null | awk -v key="$KEY" 'index($0, key) {for (i = 1; i <= NF; i++) if ($i == "addr:") print $(i + 1)}' | head -n 1)"
if [ -n "$KEY_ADDR" ]; then
  BAL_TMP="$(mktemp)"
  if "$GNOKEY" query "bank/balances/$KEY_ADDR" -remote "$RPC" > "$BAL_TMP" 2>&1; then
    BAL_AMT="$(grep -o '"amount":"[0-9]*"' "$BAL_TMP" | head -n 1 | grep -o '[0-9]*' || true)"
    if [ -z "${BAL_AMT:-}" ]; then
      # gnokey v1.8.0 'query' prints 'data: "<N>ugnot"', not JSON -- parse that.
      # (30 Nov 2026: the JSON-only parse found nothing and the script
      # wrongly refused a funded key as zero-balance.)
      BAL_AMT="$(grep -o '[0-9][0-9]*ugnot' "$BAL_TMP" | head -n 1 | sed 's/ugnot//' || true)"
    fi
    if [ -z "${BAL_AMT:-}" ] || [ "$BAL_AMT" = "0" ]; then
      echo "BLOCKED: key $KEY ($KEY_ADDR) has no ugnot balance." >&2
      echo "Fund it at https://faucet.gno.land, then re-run." >&2
      rm -f "$BAL_TMP"
      exit 1
    fi
    echo "Key $KEY ($KEY_ADDR) balance: ${BAL_AMT}ugnot (query ok)."
  else
    echo "WARNING: could not query balance for $KEY_ADDR (gnokey cannot reach $RPC from this host?)." >&2
    echo "Continuing — the first addpkg simulation will fail fast if the key is unfunded." >&2
    echo "If this host sits behind a proxy, run the deploy from a host with direct egress." >&2
  fi
  rm -f "$BAL_TMP"
else
  echo "WARNING: could not resolve an address for key $KEY from 'gnokey list'; skipping balance check." >&2
fi

deploy() {
  local pkgpath="$1" pkgdir="$2"
  echo "=== addpkg $pkgpath  (from $pkgdir)  [simulate=$SIMULATE]"
  # Empty line on stdin = the key's empty password (see header note 3).
  printf '\n' | "$GNOKEY" maketx addpkg \
    -pkgpath "$pkgpath" -pkgdir "$pkgdir" \
    -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" \
    -max-deposit "$MAX_DEPOSIT" \
    -simulate "$SIMULATE" -insecure-password-stdin \
    -chainid "$CHAINID" -remote "$RPC" "$KEY"
}

# Pure packages first.
deploy "gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types" "$ROOT/p/game_types"
deploy "gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/rules" "$ROOT/p/game_rules"
# Base realm, then dependents in dependency order.
# (artifacts and cultivation are independent of each other; both depend
# only on players/types/rules, so their relative order is free.)
deploy "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players"     "$ROOT/realms/r2-players"
deploy "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts"   "$ROOT/realms/r4-artifacts"
deploy "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation" "$ROOT/realms/r3-cultivation"
deploy "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques"  "$ROOT/realms/r5-techniques"
deploy "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects"       "$ROOT/realms/r6-sects"
deploy "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting"    "$ROOT/realms/r7-crafting"
deploy "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests"      "$ROOT/realms/r8-quests"
deploy "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world"       "$ROOT/realms/r1-world"

if [ "$SIMULATE" = "only" ]; then
  echo "=== dry run done (nothing broadcast). Re-run without DRY_RUN=1 to deploy."
else
  echo "=== deployed. Verify at:"
  echo "https://latest.testnets.gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world"
fi
