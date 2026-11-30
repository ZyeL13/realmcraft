# RealmCraft — Deployment

## Target

- **Testnet:** Onyx
- **Chain ID:** `onyx-1`
- **RPC:** `https://rpc.onyx.testnets.gno.land:443`
  (alias that always points at the current testnet:
  `https://rpc.latest.testnets.gno.land:443`)
- **Web (realm browser):** `https://latest.testnets.gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world`
- **Faucet:** `https://faucet.gno.land` (testnet GNOT; Onyx Faucet listed
  Available, verified 30 Nov 2026)
- **Toolchain:** gno v1.8.0 — `gnokey` at
  `~/workspace/realmcraft/.toolchain/gnokey`
- **Source of truth for interfaces:** `docs/CONTRACTS.md` (frozen)
- **Verification log:** `docs/DEPLOYMENT_VERIFICATION.md` — every flag,
  endpoint and order claim below was re-verified against the v1.8.0
  toolchain and the live chain on 30 Nov 2026.

## Deployment status: FUNDED, NOT YET DEPLOYED — blocked on key passphrase prompt

- Key `realmcraft` exists on the VPS; address `g1tvaha80dyrg73z3tgx6m0wtsfymh2npfezaqd2`; balance **100000000ugnot (100 GNOT)**, verified via `gnokey query bank/balances/...` (30 Nov 2026 ~16:22 WIB).
- `scripts/deploy.sh` had a balance-parse bug: it grepped the query output for a JSON `"amount":"..."` field, but gnokey v1.8.0 `query` prints `data: "<N>ugnot"` — the parse found nothing and the script wrongly refused the funded key as zero-balance (dry run 30 Nov ~16:24 WIB). Fixed 30 Nov ~16:25 WIB (fallback parse of `data: "<N>ugnot"`; `bash -n` clean; md5-verified identical on VPS + local).
- Dry run 30 Nov ~16:26 WIB (`DRY_RUN=1 KEY=realmcraft ./scripts/deploy.sh` on the VPS) got past the balance check (`balance: 100000000ugnot (query ok)`) and **blocked at the first `addpkg`** (`gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types`, `[simulate=only]`): gnokey printed `Enter password.` then `inappropriate ioctl for device` and exited — no TTY on the non-interactive SSH session, so the key passphrase could not be entered. No package was simulated and nothing was broadcast. The script aborted via `set -e`; no stray processes remain.
- **Unblock:** run the deploy from an interactive terminal on the VPS (owner's own shell, where the passphrase can be typed at each `maketx` prompt), or add a documented non-interactive passphrase mechanism to `deploy.sh` first. Do NOT reset/recreate the key and do NOT pass the passphrase via chat or a file.

**Nothing has been deployed.** Verified 30 Nov 2026:

- `gnokey list` on this machine returns empty — there is **no gnokey key**
  in the keybase, and `~/.gnokey` does not exist (the v1.8.0 default home
  is `~/.config/gno`).
- No faucet funds have been obtained (there is no address to fund yet).
- Live chain check 30 Nov 2026 13:27:59 WIB: Onyx is at height **1518096**,
  `network: onyx-1`, `catching_up: false`, node build `v1.8.0-rc.1`;
  `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world` still returns
  `/vm.InvalidPkgPathError` ("package not found") — not deployed.

Do not report a deployment, a package path as live, or a transaction hash
until a real `addpkg` has been broadcast and confirmed. The frontend's
NOT YET DEPLOYED banner stays up until then.

### Unblock steps (owner)

1. Create a key: `gnokey add <keyname>` (follow the prompts; keep the
   mnemonic offline, never paste it into chat or a file).
2. Fund it at `https://faucet.gno.land`.
3. Confirm the key and balance before deploying anything:
   `gnokey list` and
   `gnokey query bank/balances/<address> -remote https://rpc.onyx.testnets.gno.land:443`
   (exactly one positional arg — the query path; `gnokey query auth <address>`
   is invalid, it takes a single `<path>` argument. The account query is
   `gnokey query auth/accounts/<address> -remote <rpc>`.)
4. Run the deploy from a host with **direct internet egress** (see
   Environment note below), then deploy in dependency order, one realm at
   a time, confirming each `addpkg` lands before deploying the next (a
   later realm's import of an undeployed path fails).

### Environment note — gnokey cannot use a proxy

`gnokey`'s RPC client dials the remote directly and ignores proxy env
vars (v1.8.0 source: `tm2/pkg/bft/rpc/lib/client/http/client.go` — a
custom `http.Transport` with a raw `net.Dial`, no `Proxy` field). From
this VM, whose egress goes through an HTTP proxy, every `gnokey query`
and `maketx` RPC call fails with
`tls: first record does not look like a TLS handshake` (verified 30 Nov
2026; `curl` to the same RPC works because it honours the proxy). This
does **not** mean the RPC is down — it means the deploy must run from a
host with direct egress (e.g. the VPS). `scripts/deploy.sh` warns and
continues when the balance query cannot reach the RPC; the first
`addpkg` simulation is the authoritative check there.

## Deploy order (dependency order — do not reorder)

Pure packages first, then realms from least to most dependent. Verified
against the real import graph (`docs/CONTRACTS.md` §12 + each package's
imports, re-checked 30 Nov 2026 — including the new `quests → techniques`
edge; the order below is a valid topological order):

| # | Package | Path | Directory | Imports (realmcraft) |
|---|---|---|---|---|
| 1 | types | `gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types` | `p/game_types` | — |
| 2 | rules | `gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/rules` | `p/game_rules` | types |
| 3 | players | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players` | `realms/r2-players` | types, rules |
| 4 | artifacts | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts` | `realms/r4-artifacts` | types, rules |
| 5 | cultivation | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation` | `realms/r3-cultivation` | players, types, rules |
| 6 | techniques | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques` | `realms/r5-techniques` | players, types, rules |
| 7 | sects | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects` | `realms/r6-sects` | players, techniques, types, rules |
| 8 | crafting | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting` | `realms/r7-crafting` | players, artifacts, types, rules |
| 9 | quests | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests` | `realms/r8-quests` | players, artifacts, sects, techniques, types, rules |
| 10 | world | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world` | `realms/r1-world` | players, cultivation, artifacts, techniques, sects, quests, types, rules |

Steps 4–6 are independent of each other (all depend only on players /
types / rules) and may run in any order; steps 7–10 must follow the table.
`scripts/deploy.sh` uses exactly this order.
Before deploying, run the full gate from the repo root:

```sh
cd ~/workspace/realmcraft
export PATH=/home/hatch/workspace/realmcraft/.toolchain:$PATH
gno fmt -diff ./...   # must exit 0 (no diffs); plain `gno fmt` prints to stdout, it does NOT rewrite files (needs -w)
gno lint ./...
gno test ./...
```

Note: the gate was **not green** at the 30 Nov 2026 verification — a
parallel edit was in flight (see `docs/DEPLOYMENT_VERIFICATION.md` §6).
Do not deploy until `gno test ./...` is green on the exact tree being
deployed.

## Commands

Replace `<keyname>` with the funded gnokey key name. Flags below are the
real v1.8.0 flags, copied from `gnokey maketx addpkg --help` (verified
30 Nov 2026). Go-flag syntax: single-dash `-flag value` (double-dash
`--flag` is accepted for the same names, but the flag NAME must match
exactly).

> **P0 correction (30 Nov 2026):** the previous version of this document
> used `--chain-id onyx-1` and a bare `--send`. Both are wrong and the
> commands failed: the real flag is `-chainid` (`--chain-id` → `flag
> provided but not defined: -chain-id`, exit 1), and `-send` is a *send
> amount* flag that takes a value — a bare `--send` swallows the next
> flag as its value and the command dies with usage + exit 1. There is
> no broadcast flag to pass: `-broadcast` defaults to `true`, so
> `addpkg` broadcasts unless `-simulate only` is given.

Starting values: `-gas-fee 5000ugnot -gas-wanted 5000000
-max-deposit 1000000ugnot`. `-simulate` defaults to `test` (simulate,
then broadcast if simulation passes). The gas/deposit starting values
are Phase-1 values, **not** verified against a real `addpkg` cost — the
simulation output at deploy time is the authority; if a tx fails for
gas or deposit, raise the value and re-run.

### Dry run first (needs a funded key — signing precedes simulation)

```sh
# Simulate one package without broadcasting:
gnokey maketx addpkg -pkgpath gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types -pkgdir ./p/game_types \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -simulate only -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# Or simulate all ten via the script (broadcasts nothing):
DRY_RUN=1 KEY=<keyname> ./scripts/deploy.sh
```

### Storage deposit — read it at deploy time, do not invent it

`addpkg` requires a **storage deposit** for the code stored on-chain,
carried by the `-max-deposit` flag (e.g. `-max-deposit 1000000ugnot`).
Mechanism, from the v1.8.0 chain source
(`gno.land/pkg/sdk/vm/keeper.go`, `processStorageDeposit`): the chain
charges per newly-stored byte × the chain's `StoragePrice` parameter; if
`-max-deposit` is empty it falls back to the chain's `DefaultDeposit`.
**If the declared max deposit is too low, the tx fails** with an
insufficient-deposit error and the package path stays free (a failed
deploy leaves the path deployable). There is no separate estimate
command — the estimate IS the `-simulate only` output: run the dry run,
read the deposit/gas it reports, set `-max-deposit` above it, then
broadcast. **This document does not state a required amount.** Record
the value actually used in the deployment log below.

### Per-package commands

```sh
# 1 — types (pure)
gnokey maketx addpkg -pkgpath gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types -pkgdir ./p/game_types \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# 2 — rules (pure)
gnokey maketx addpkg -pkgpath gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/rules -pkgdir ./p/game_rules \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# 3 — players
gnokey maketx addpkg -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players -pkgdir ./realms/r2-players \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# 4 — artifacts
gnokey maketx addpkg -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts -pkgdir ./realms/r4-artifacts \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# 5 — cultivation
gnokey maketx addpkg -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation -pkgdir ./realms/r3-cultivation \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# 6 — techniques
gnokey maketx addpkg -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques -pkgdir ./realms/r5-techniques \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# 7 — sects
gnokey maketx addpkg -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects -pkgdir ./realms/r6-sects \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# 8 — crafting
gnokey maketx addpkg -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting -pkgdir ./realms/r7-crafting \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# 9 — quests
gnokey maketx addpkg -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests -pkgdir ./realms/r8-quests \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

# 10 — world (Render aggregator, last)
gnokey maketx addpkg -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world -pkgdir ./realms/r1-world \
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit 1000000ugnot \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>
```

Each command's `-pkgdir` is relative to the repo root
(`~/workspace/realmcraft`). The scripted equivalent is
`KEY=<keyname> ./scripts/deploy.sh` (same flags, same order, plus a
balance check and a `DRY_RUN=1` mode).

## Verify after deploy

After each `addpkg`, confirm the package is live before continuing:

```sh
# Render the world home — should return the world markdown, not an error.
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qrender&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world:').decode())")"
```

A live package returns base64 markdown in `result.response.Value`. An
undeployed package returns `ResponseBase.Error` with
`@type: /vm.InvalidPkgPathError` — that is what the chain answers today
(verified 30 Nov 2026 13:27:59 WIB: Onyx is live at height 1518096, and
`gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world` is not deployed). Then walk the demo in
`docs/DEMO.md` end to end, and remove the frontend's NOT YET DEPLOYED
banner only after the live panel renders real data.

## Deployment log

| Date | Package | Tx hash | Deployer key | Storage deposit used | Notes |
|---|---|---|---|---|---|
| — | — | — | — | — | _No deployments yet. Key funded (100 GNOT, 30 Nov ~16:22 WIB); dry run 30 Nov ~16:26 WIB blocked on the key-passphrase prompt (no TTY) at the first addpkg — see status above._ |
