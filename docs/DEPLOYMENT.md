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

## Deployment status: SUBMITTED 10/10, LIVE 1/10 — 9 packages parked under Onyx inert policy, awaiting gpao enablement

**Deployed 30 Nov 2026 from the VPS** (`KEY=realmcraft7`, deployer
`g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0`, empty-password key, funded
100 GNOT). All 10 `addpkg` transactions landed with `success:true`
(heights 1521792–1521801, consecutive; full table in § Deployment log).
Balance before: **100000000ugnot**; balance after deploy: **98470100ugnot**
(spent 1,529,900ugnot total ≈ 372,964 gas fees + ≈ 1,156,936
deposits/charges; per-package deposit figures were not printed by the
simulations — only the total is known). **After the RT-01 + RT-02
re-submission (30 Nov 2026, § Re-submission): 98270100ugnot** (spent a
further 200,000ugnot). **After the 2 Dec 2026 full re-submission
(§ Re-submission #2): 97370100ugnot** (spent a further 900,000ugnot).
**After the 2 Dec 2026 SOL-fix re-submission (§ Re-submission #3):
96570100ugnot** (spent a further 800,000ugnot). **After the 2 Dec
2026 UP-01+02+03 re-submission (§ Re-submission #4):
96170100ugnot** (spent a further 400,000ugnot). **After the 2 Dec
2026 UP-04+05 re-submission (§ Re-submission #5): 95970100ugnot**
(spent a further 200,000ugnot).

**But the game is NOT live yet.** Onyx runs `code_submission_policy=inert`
(active at genesis; proven from `misc/deployments/onyx.gno.land/README.md`
in gno v1.8.0 source). Under inert, `MsgAddPackage` stores the package
under `inert_pkg:<path>` and it is invisible to `GetPackage`/`qrender`/
`qfile` until an approver sends `MsgEnablePackage`. Only the gpao oracle
key (`g1yaee4f2qt8yyzse54wq7r897ndupnvxcyl6adz`) is in `PkgApprovers` —
**we cannot enable our own packages.**

Live state verified 30 Nov 2026 (two RPCs agree; Onyx height 1,522,031):

- **LIVE (1):** `gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types`
  — `qfile` lists its files; `qrender` returns `NoRenderDeclError`
  (expected: pure package, no Render).
- **PARKED (9):** rules, players, artifacts, cultivation, techniques,
  sects, crafting, quests, world — all present in `vm/qinertpaths`
  output; `qrender` returns `/vm.InvalidPkgPathError` ("package not
  found"); the web realm page returns HTTP 404.
- gpao (`contribs/gpao` in gno-src) watches blocks, verifies each
  submission off-chain (typecheck + preprocess), and broadcasts
  `MsgEnablePackage` on success. A submission whose imports are still
  parked is retried only on a **10-minute reoffer tick, at most 3
  reoffers** — so activation cascades one dependency level per tick:
  rules (imports types, now live) → players/artifacts/cultivation →
  techniques/sects/crafting/quests → world. Roughly 30–60 min for full
  activation if each reoffer succeeds first try. **This cascade has not
  yet been observed** — rules was still parked at the last check.

Do NOT call the game deployed until `qrender` on
`gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world` returns real
RealmCraft content. The frontend's NOT YET DEPLOYED banner stays up
until then.

### Why the personal-address namespace

Deploying to namespace `realmcraft` was REJECTED live: "not authorized
to deploy packages to namespace `realmcraft`" (`r/sys/names`
`checkNamespacePermission` — deploy authority needs either a PA
namespace = own address string, or a name registered in `r/sys/users`).
Public namereg v0 `Register` only accepts `nym-[a-z]{5,13}\d{3}` names
(free, price 0) — `realmcraft` does not qualify; arbitrary names need a
DAO-whitelisted controller / governance. The user approved PA deploy
30 Nov 16:52 WIB ("Gas, deploy di alamat sendiri"). All paths were
renamed `gno.land/[pr]/realmcraft/` →
`gno.land/[pr]/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/` (commit
`76a6e45`); PA simulation proven live before the rename
(`.../types` simulated "OK!", gas used 9,977,680).

### Earlier history (for the record)

- Key `realmcraft` (address `g1tvaha80dyrg73z3tgx6m0wtsfymh2npfezaqd2`)
  still holds 100 GNOT under a password-locked key — DO NOT touch it.
  Its mnemonic was recovered into `realmcraft2`/`realmcraft3` (same
  address — recover renames, never re-prompts for a passphrase, proven
  from gnokey source), so the password could not be bypassed. The deploy
  used the fresh empty-password key `realmcraft7` instead.
- `scripts/deploy.sh` balance-parse bug (gnokey prints
  `data: "<N>ugnot"`, not JSON `"amount"`) and the non-interactive
  passphrase prompt (`-insecure-password-stdin` + piped empty line) were
  fixed before the deploy; gas defaults raised to GAS_WANTED=80000000 /
  GAS_FEE=100000ugnot after dry-run measurements (sects alone used
  60,355,930 gas; total ≈ 372,954,582). Dry run #4 simulated 10/10 OK.
- SSH root cause (30 Nov 16:12 WIB): this VM's ssh runs as root and
  looks in `/root/.ssh/`; the key lives at
  `/home/hatch/.ssh/id_ed25519`. Always pass `-i` plus the proxy wrapper;
  helpers `~/workspace/ssh-vps.sh`, `~/workspace/ssh-vps-rsync.sh`.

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
`@type: /vm.InvalidPkgPathError` — that is what the chain answers for
`.../world` today (30 Nov 2026, Onyx height 1,522,031: world is
SUBMITTED but PARKED under the inert policy, not live — see status
above). A parked package is also listed by `vm/qinertpaths`. Then walk
the demo in `docs/DEMO.md` end to end, and remove the frontend's NOT
YET DEPLOYED banner only after the live panel renders real data.

## Deployment log

30 Nov 2026, VPS `/root/realmcraft`, `KEY=realmcraft7 ./scripts/deploy.sh`
(gas defaults GAS_WANTED=80000000, GAS_FEE=100000ugnot; full log
`/root/realmcraft/.deploy-real.log`, DEPLOY_EXIT=0). All 10 txs
`success:true`, verified individually via `/tx?hash=`. Heights
consecutive 1521792–1521801. Total gas used 372,963,815. Per-package
storage-deposit figures were not printed by the simulations — only the
total spend is known (1,529,900ugnot ≈ 372,964 fees + ≈ 1,156,936
deposits/charges).

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| types | `YSbKnw/Xl+Cr6vsjscZ3p1ZwIrY+wzrTNHw8hGlbwAY=` | 1521792 | 10,321,896 | LIVE |
| rules | `e+lnGuIyB3BZ2Qi2ms4r2+1fK2eMqwHlN3DL+KH57uw=` | 1521793 | 26,346,076 | PARKED (inert) |
| players | `mE6cwGU7t79K82Gi1AuWPRjYtYdH0mE9iqmCkzNSmes=` | 1521794 | 37,971,309 | PARKED (inert) |
| artifacts | `SSGCmquiEY7xajjQiK+VD0ZYa/Tpq2mX3xBgKXDTsj8=` | 1521795 | 45,940,059 | PARKED (inert) |
| cultivation | `TwkIC3Fk/0po+U6wNdyajyZpUGEfwOfaWf1LLSIGb0E=` | 1521796 | 27,640,811 | PARKED (inert) |
| techniques | `CyhqIBNstG2NVq1dOS4jSt3+xSjokador7SyiFC6PQs=` | 1521797 | 36,339,627 | PARKED (inert) |
| sects | `pTkNPc7Z3yBSzyHyzjAhaELuo/At1IDNG5Vrb8oUMgs=` | 1521798 | 60,356,957 | PARKED (inert) |
| crafting | `MyCHZ6TG8AeKVKY6AUhfy67LAsBK2qi27G0kRWmM2Z8=` | 1521799 | 26,157,890 | PARKED (inert) |
| quests | `NeEHv6p3ZSXUHOdT7JfdO0+29Lo1Y9eWrpNoLS20hWo=` | 1521800 | 49,326,339 | PARKED (inert) |
| world | `52m+Aokelq6zsPhyjQ85KJAljZR0cW8GU5v9cUmcNr8=` | 1521801 | 52,562,851 | PARKED (inert) |

Dry-run #4 (same day, GAS_WANTED=100000000, GAS_FEE=200000ugnot)
simulated 10/10 OK; per-package gas used: types 10,321,906; rules
26,345,049; players 37,970,282; artifacts 45,939,032; cultivation
27,639,784; techniques 36,338,600; sects 60,355,930; crafting 26,156,863;
quests 49,325,312; world 52,561,824 (total ≈ 372,954,582). Earlier dry
run #3 failed at players with "out of gas" at GAS_WANTED=30000000 —
that is what motivated the raise to 80,000,000.

### Re-submission — RT-01 + RT-02 fixes (30 Nov 2026, commit `5a8996d`)

Luna red-team fixes (`docs/REDTEAM_LUNA.md`): RT-01 name uniqueness in
`players.CreateCharacter`, RT-02 `craftsmans-proof` requirement text in
`rules`. Only the two changed packages were re-submitted (both parked;
`types` is live and `quests` code unchanged, so neither was touched).
Simulated first (`-simulate only`, both OK), then broadcast with the
same flags as `deploy.sh` (GAS_WANTED=80000000, GAS_FEE=100000ugnot),
`KEY=realmcraft7`, empty password via `-insecure-password-stdin`.

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| rules | `U7RtDOdUW/ic5E3ipg/rQBKj5zJTPs+BFlJBkgn7klg=` | 1522528 | 26,728,710 | PARKED (inert) |
| players | `MTXnnbjFYea1LnkZNAcZuELf2qxWzfZ5B77RG3IlML0=` | 1522534 | 41,294,843 | PARKED (inert) |

Both txs `success:true`, verified individually via `/tx?hash=`. Balance
98,470,100 → 98,270,100ugnot (spent 200,000ugnot ≈ 68,024 fees +
≈ 131,976 deposits/charges). Still 9/9 parked at height 1,522,536 —
the re-submissions replaced the parked entries (same paths, new
content); gpao enablement still pending.

### Re-submission #2 — full re-submit of all 9 parked packages (2 Dec 2026, commit `dc2bd32`)

After three 12h stall notices (04:32 + 16:32 WIB 1 Dec, 04:32 WIB
2 Dec) with gpao enabling nothing, the user approved ("Coba resubmit",
2 Dec 05:43 WIB) re-submitting all still-parked packages. Pre-check
(height 1,558,776): still 9/9 parked, nothing had gone live;
`types` was live and was NOT re-submitted. Code re-submitted was the
current local HEAD `dc2bd32` (Sol red-team report commit — report +
prompts + gnodev scripts only; the deployable package code is
identical to `5a8996d`, verified by `git diff 5a8996d dc2bd32 -- '*.gno'`
showing only `.redteam/runs/` helper files). SOL-01/02/03/04 fixes were
NOT applied — re-submission only, no code changes. VPS synced via the
tar-over-SSH method first (VPS HEAD verified `dc2bd32` = local HEAD).

Per-package `maketx addpkg` with the same flags as `deploy.sh`
(GAS_WANTED=80000000, GAS_FEE=100000ugnot, MAX_DEPOSIT=1000000ugnot),
`KEY=realmcraft7`, empty password via `-insecure-password-stdin`:
simulated first (`-simulate only`, 9/9 OK), then broadcast in
dependency order (rules, players, artifacts, cultivation, techniques,
sects, crafting, quests, world).

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| rules | `dXGhFl9L0KLibxiCW/usySnkP7NlmbQJBbIXrRInFXQ=` | 1558794 | 26,728,781 | PARKED (inert) |
| players | `9YGMCdasXxFBB1jdBWEAEogZR2YEajyQkI8cGk7tgQE=` | 1558795 | 41,338,114 | PARKED (inert) |
| artifacts | `EF0JeRMs/r9bQocC9bawnluCQ5CHzXAdeBgyyrDc7Gs=` | 1558796 | 46,627,750 | PARKED (inert) |
| cultivation | `SrhnxRofyy6T+jZSR8Ne3P0ZceVu9poCOU75lD13liI=` | 1558797 | 28,042,022 | PARKED (inert) |
| techniques | `ShDGHZ5Tx31mDf0sR87Kc03DOVnCbpBJIx+VwiJY0N4=` | 1558798 | 36,876,998 | PARKED (inert) |
| sects | `No/L+8PGxEGBHUPHylLp5ininRPJ4O9CmQpYtvuhWR4=` | 1558799 | 61,270,128 | PARKED (inert) |
| crafting | `E5rtpveIQgIbEO9Lj9Qev3Rofo0stli9vjITAuQWkZY=` | 1558800 | 26,535,641 | PARKED (inert) |
| quests | `lplzphVbiFhyFLle+kS83zwo8xkJlIDx0ZerSEpuIIY=` | 1558801 | 52,207,082 | PARKED (inert) |
| world | `kQeNhuTtA+aufPS7P657vC4++0mJ3K72fe3IbEcZYJk=` | 1558802 | 53,342,969 | PARKED (inert) |

All 9 txs `success:true`, verified individually via `/tx?hash=`
(height + gas used + `ResponseBase.Log` `msg:0,success:true` + no
error — all 9 match). Heights consecutive 1558794–1558802. Total gas
used 372,969,485. Balance 98,270,100 → 97,370,100ugnot (spent
900,000ugnot ≈ 372,969 fees + ≈ 527,031 deposits/charges). Still 9/9
parked after the re-submission — the fresh submissions replaced the
parked entries; gpao enablement still pending. The hourly gpao watch
keeps running; if gpao stays silent, the next decision is the user's
(another re-submit would only help if the first submissions exhausted
their 3 reoffers — not observable from our side).

### Re-submission #3 — SOL-01 + SOL-03/SOL-04 + SOL-02 fixes (2 Dec 2026, commits `0d08e85` + `1f9b2ee`)

User approved fixing all Sol red-team findings ("Gas, benerin SOL-01 +
SOL-03 + SOL-02", 2 Dec 05:56 WIB; SOL-04 closed by the SOL-03 fix).
What changed (full detail in `docs/REDTEAM_SOL.md` § 6 "Fixed", code
commits `0d08e85` + `1f9b2ee`):

- **SOL-01 (Medium, players):** `TopPlayers` was a full O(N²) selection
  sort — `TopPlayers(0,1)` cost 9,054,298 gas @N=25 → 130,385,560 @N=150,
  past the 80M budget at ~100 Sybil characters. Now a partial selection:
  only the first `offset+limit` positions are ordered, plus an early
  return when `offset >= total` (also closes the MaxInt64 `offset+limit`
  overflow). Post-fix gas (gnodev, same 150-key scenario):
  5,625,945 @25 / 8,107,772 @50 / 13,071,119 @100 / **18,034,582 @150**
  — 7.2x cheaper, still linear. Regression test
  `TestTopPlayersPartialSelection` (differential vs in-test full sort,
  ties straddling page boundaries).
- **SOL-03 (Low, artifacts) + SOL-04 (Low, players):** `SanitizeRender`
  (`p/game_rules/rules.gno`) now also neutralizes `*`, `_`, `[`, `]`
  (previously only backtick → `'` and newlines → space), applied at
  every user-controlled echo site: display names (players profile +
  leaderboard), Owner/CraftedBy (artifacts list + detail), sect
  name/motto + Leader/Founder/member addresses (sects), world
  dashboard/inventory/techniques/cultivation headings + leaderboard +
  sect name, cultivation/techniques headings, and the player name at
  build time inside `BuildCraftHistory` (sanitizing the stored string at
  render time would have mangled legitimate material IDs like
  `iron_ore`). System-defined strings (quest/technique/recipe/location/
  stage names — verified to contain no `_`/`*`/backtick) left untouched.
  Regression tests `TestRenderSanitizesUserNames`,
  `TestRenderSanitizesOwnerAddress`, `TestBuildCraftHistorySanitizesPlayerName`,
  `TestRenderSanitizesSectNameAndMotto`.
- **SOL-02 (Low, sects):** `ListSects` scanned `1..nextSectID`
  (~3,851 gas per deleted ID). Now a live-sect index `liveIDs []int64`
  (append on `CreateSect`, ordered removal on the sole-member delete
  branch of `LeaveSect`); `ListSects` iterates `liveIDs` only.
  Regression test `TestListSectsSkipsDeletedIDs`. Gas proof (gnodev):
  `ListSectsPaged(0,1)` 3,861,837 → 3,862,727 → 3,862,727 for 0 → 2 →
  4 deleted IDs — the +890 after the first deletions is a one-time
  structural shift (reproduced exactly in two chains; the empty-dir
  noise floor is exactly 3,630,521 x3), then exactly +0; pre-fix it grew
  +7,702 for the same 2 deletions.

Verification after the fixes: `gno fmt -diff` clean, lint clean,
**107/107 tests pass** (101 + 6 new), gnodev smoke 96/0/0
(`.smoke-runs/run-sol-fix.log`), gnodev fix verification PASS=5 FAIL=0
(`.redteam/attack-gnodev-sol-fix.sh`, transcript
`.redteam/runs/run-20261201-233231/transcript.txt`; S1F/S2F/S3F/S4F +
W1 MaxInt64 guard).

Pre-check (height 1,559,726): still 9/9 parked, nothing live except
`types` (not re-submitted); balance 97,370,100ugnot. VPS synced via the
tar-over-SSH method first (VPS HEAD verified `1f9b2ee` = local HEAD).
Only the 8 packages whose code actually changed were re-submitted
(`quests` unchanged, `types` live — neither touched), in dependency
order, with the same flags as `deploy.sh` (`KEY=realmcraft7`, empty
password via `-insecure-password-stdin`): simulated first
(`-simulate only`, 8/8 OK), then broadcast. One operator slip: the
first broadcast attempt ran with `PHASE=broadcast` set only in the
local shell, which SSH does not forward — it re-ran the simulation
instead (harmless, nothing broadcast); re-run with
`PHASE=broadcast` inside the remote command broadcast correctly.

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| rules | `vswnqMJ5ilp33su8oj3W/ROQcnWpZtYTqhpDlrOnSbc=` | 1559747 | 28,190,946 | PARKED (inert) |
| players | `nj8ncvD6WyoR6h1MD8KbAaVgdtgadsUG9Xblq/7qETw=` | 1559748 | 48,569,819 | PARKED (inert) |
| artifacts | `XnrQO14yACZY4Mc9Opcgm9j4GXLbM4nUdEOsYmZ4/yk=` | 1559749 | 48,457,691 | PARKED (inert) |
| cultivation | `WbX91O20GwKd4B8W1WiMfcl4k+DP6ryaKILJGkJDN1s=` | 1559750 | 28,070,116 | PARKED (inert) |
| techniques | `RZqT+l+hZx8a9mWYUkLCSDU2MS3MMq9oiOuyXO9u6pA=` | 1559751 | 36,905,092 | PARKED (inert) |
| sects | `NxiD8P+0tCtVqGwJpsLL9FLQSjvQJCTGHkDAw1K8x7o=` | 1559752 | 66,224,888 | PARKED (inert) |
| crafting | `+/0hgj1NU4lSls5lqwuBycpMmXKEZzOYs8DGFNmyZac=` | 1559753 | 27,927,571 | PARKED (inert) |
| world | `lNEBl/g4cSMIHdsMWUicacJP6onYNYQb13JN+dFRL/M=` | 1559754 | 53,567,541 | PARKED (inert) |

All 8 txs `success:true`, verified individually via `/tx?hash=`
(height + `success:true` — all 8 match). Heights consecutive
1559747–1559754. Total gas used 337,913,664. Balance 97,370,100 →
96,570,100ugnot (spent 800,000ugnot ≈ 337,914 fees + ≈ 462,086
deposits/charges). Still 9/9 parked afterwards — the fresh submissions
replaced the parked entries (quests still holds the #2 submission);
gpao enablement still pending. The hourly gpao watch keeps running.

### Re-submission #4 — UP-01 + UP-02 + UP-03 fixes (2 Dec 2026, commit `9dda4b1`)

User approved the top three Sol upgrade-review items ("Gas, kerjain
UP-01 + UP-02 + UP-03", 2 Dec 07:56 WIB; full detail in
`docs/UPGRADE_SOL.md` § 6 "Fixed"). Only UP-01/02/03 — UP-04/UP-05
and all other items are out of scope for this round.

- **UP-01 (High, players/artifacts/sects):** `ListPlayers`,
  `ListArtifacts`, `ListSectsPaged` copied the whole collection before
  slicing. Now window-first: `ListPlayers` slices `order[offset:end]`
  and copies only the window; `ListArtifacts` fetches only IDs
  `offset+1..end` (IDs are contiguous 1..nextID-1, never deleted);
  `ListSectsPaged` slices `liveIDs[offset:end]` and deep-copies only
  window sects. Exact semantics preserved (ordering, offset/limit,
  total; offset beyond end → empty + total). Regression tests
  `TestListPlayersWindowFirst`, `TestListArtifactsWindowFirst`,
  `TestListSectsPagedWindowFirst` (differential vs raw state, matrix
  incl. edges). Gas (gnodev, same 150-key scenario as the review):
  `ListPlayers(0,10)` 2,810,730 → 2,749,744 @N=0; 5,348,570 →
  4,015,315 @25; 7,695,531 → 4,233,418 @50; 12,389,180 → 4,669,386
  @100; 17,082,898 → **5,105,419** @150 — 3.35x cheaper; slope
  ~95k → ~15.7k gas/player (residual is state-load cost, not a scan).
  `ListArtifacts(0,10)` 2,618,962 → 2,535,661 @K=0; 3,577,947 →
  3,499,617 @K=10; 4,058,175 → **3,524,917** @K=15 (K=10→15 was
  +480,228 before, +25,300 after — page full at 10, the +25k is
  state-load noise). `ListSectsPaged(0,1)` 3,633,072 → 3,450,439 @S=0;
  3,953,636 → **3,819,521** @S=2 (S=1→S=2 was +91,819 before, +5,777
  after; S=0→S=1 is a one-time structural shift in both).
- **UP-02 (High, players):** `CreateCharacter` scanned all players
  for the RT-01 duplicate-name check (~143k gas per existing player).
  Now a folded-name index `names map[string]bool` keyed by the
  existing `foldName` helper — one lookup + one insert per
  registration. RT-01 semantics unchanged (case-insensitive
  uniqueness, same panic message "players: name already taken");
  names are never renamed/freed, so no backfill is needed. Regression
  test `TestNameIndexRetainsEarlyNames` (12 names; duplicate of the
  first + case-variant rejected, distinct succeeds). Gas (gnodev):
  `CreateCharacter` 4,598,937 → 4,886,561 @N=0 (the index insert costs
  ~288k more than a scan at N=0 — small fixed overhead); 8,282,496 →
  5,972,006 @25; 11,889,153 → 7,047,139 @50; 19,262,996 → 9,206,930
  @100; 26,552,738 → **11,356,406** @150 — 2.34x cheaper; slope ~146k
  → ~43k gas/player (residual is state serialization on write);
  the 20M default-gas crossover moves from N≈103 to N≈340.
- **UP-03 (High, artifacts/quests):** `Equip`/`CountEquipped` scanned
  the whole artifacts map and `GuardianPower` called `ListByOwner`
  (full global scan) per fight/render. Now an equipped-slot index
  `equipped map[address]map[string]int64` (owner → category → artifact
  ID), maintained in `Equip`/`Unequip`/`Transfer` (auto-unequip
  clears); new `EquippedList(addr)` (bounded by category count; order
  is map order — callers must not rely on it) feeds `GuardianPower`
  directly. `ListByOwner` itself unchanged (UP-05 is out of scope).
  Semantics unchanged (one equipped artifact per slot; GuardianPower
  values identical — covered by existing `TestGuardianPowerFormula`:
  115 with blade, 121 with blade+ring). Regression test
  `TestEquippedList` (equip/swap/unequip/transfer + set-compare).
  Gas (gnodev): `CountEquipped` 2,389,934 → 3,727,777 across K=0→15
  before, **exactly 2,457,692 at every K after** (O(1) confirmed);
  `GuardianPower` 7,081,364 → 8,772,936 before, **exactly 7,248,490
  at every K after**; `Equip(1)` 3,411,946 → 4,356,846 before
  (+94k/artifact), 3,717,414 → **3,810,024** after (+9.3k/artifact —
  state-load only).

Verification after the fixes: `gno fmt -diff` clean, lint clean,
**112/112 tests pass** (107 + 5 new; all 5 new tests individually
confirmed), gnodev smoke 96/0/0 (`.smoke-runs/run-up-fix2.log`),
gas before/after measured on local gnodev with the same 150-key
scenario as the review (`.redteam/measure-up-fix.sh`; before
`.redteam/runs/run-20261202-011135-upfix/measure.txt`, after
`.redteam/runs/run-20261202-012209-upfix/measure.txt` — after-numbers
reproduced identically in 3 separate runs; M1/M2 match the review
report exactly). Honest residual: reads/writes still carry
state-load cost, so M1/M2 are not perfectly flat — 3.35x / 2.34x
cheaper at N=150, not O(1).

Pre-check (height 1,561,613): still 9/9 parked, nothing live except
`types` (not re-submitted); balance 96,570,100ugnot. VPS synced via the
tar-over-SSH method first (VPS HEAD verified `9dda4b1` = local HEAD).
Only the 4 packages whose code actually changed were re-submitted
(`rules`, `cultivation`, `techniques`, `crafting`, `world` unchanged;
`types` live — none touched), in dependency order, with the same flags
as `deploy.sh` (`KEY=realmcraft7`, empty password via
`-insecure-password-stdin`): simulated first (`-simulate only`, 4/4
OK), then broadcast (`-simulate test`).

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| players | `1oy1cBnJnTEzFEm60IwJM6aOw4OowfueiMzpAyRzENg=` | 1561623 | 54,821,658 | PARKED (inert) |
| artifacts | `FVOT4U9Ui8RmeDVknB156xNXIHdvPf4sB8RPwW3q2dA=` | 1561624 | 57,048,636 | PARKED (inert) |
| sects | `OzvWOQjQp98c8rSrrohRegpA1GxpWyrPACGpyCa3x7c=` | 1561625 | 68,787,530 | PARKED (inert) |
| quests | `/8gW9eGYHtdzR9/bYu6zkueMQTB76C8pYhN0PG0zoH4=` | 1561626 | 52,374,687 | PARKED (inert) |

All 4 txs `success:true`, verified individually via `/tx?hash=`
(height + `success:true` — all 4 match). Heights consecutive
1561623–1561626. Total gas used 233,032,511. Balance 96,570,100 →
96,170,100ugnot (spent 400,000ugnot ≈ 233,033 fees + ≈ 166,967
deposits/charges). Still 9/9 parked afterwards — the fresh submissions
replaced the parked entries; gpao enablement still pending. The hourly
gpao watch keeps running.

### Re-submission #5 — UP-04 + UP-05 fixes (2 Dec 2026, commit `7d9a5d9`)

User approved the next two Sol upgrade-review items ("Lanjut", 2 Dec
08:41 WIB, after the UP-01+02+03 round; full detail in
`docs/UPGRADE_SOL.md` § 7 "Fixed"). Only UP-04/UP-05 — UP-06 and all
other items are out of scope for this round.

- **UP-04 (Medium, quests):** Craftsman's Proof read
  `artifacts.PlayerHasCrafted(me)` — a full scan of every artifact
  ever minted. Now reads `crafting.CraftCount(me) > 0`: exactly
  equivalent (every craft mints exactly one artifact with
  `CraftedBy == me`, counted in the same transaction as the mint),
  no new state, no backfill, no import cycle (crafting imports only
  rules/types/artifacts/players). `PlayerHasCrafted` is NOT deleted:
  the artifacts Render page still uses it for its "Has crafted"
  line (it cannot use `CraftCount` — that would be an
  artifacts → crafting → artifacts import cycle). Regression test
  `TestCraftsmansProofUsesCraftCount` (count 0 → abort; count 1 after
  one craft; still 1 after transfer-away; quest completes). The
  RT-02 test `TestCraftsmansProofAfterTransferAway` still passes
  unchanged. `docs/CONTRACTS.md` § 10 updated to name the new check
  (no signature changed).
- **UP-05 (Medium, artifacts):** `ListByOwnerPaged` / `ListByOwner`
  scanned every artifact minted by everyone even for an owner with
  none. Now an owner → ID-sorted slice index (`byOwner`): append on
  mint (IDs strictly increasing), ordered removal + insertion on
  transfer (binary search, sects-style slice edit); paged reads slice
  the IDs first and load only the window. `GuardianPower` untouched
  (already on the UP-03 equipped index). Regression tests
  `TestListByOwnerPagedWindowFirst` (differential vs full-scan oracle,
  offset/limit matrix incl. edges, zero-artifact owner) and
  `TestOwnerIndexTransferKeepsOrder` (middle insertion, transfer to an
  empty slice, append at the end, ownership agrees with the index).

Gas before → after (local gnodev, M5 scenario: one crafter mints 15
ember-blades, IDs 1–2 transferred to a second owner; before
`.redteam/runs/run-20261202-014328-up05/measure.txt`, after
`.redteam/runs/run-20261202-015420-up05/measure.txt`; measurement
script `.redteam/measure-up05.sh`, isolated gnodev binary + ports
26677/8899 + separate keybase so it cannot clash with parallel
smoke runs):

| Call | Before | After | Result |
|---|---|---|---|
| `ListByOwnerPaged(target,0,10)` @K=15 | 4,132,099 | **3,290,863** | slope ~91k → ~5.1k/artifact (18x); K=15 −20%; extrapolated K=150 ~17M → ~3.6M |
| `ListByOwner(target)` @K=15 | 3,930,037 | **3,090,764** | same shape; K=15 −21% |
| `CompleteQuest(craftsmans-proof)` sim @K=5→15 | 6,880,028 → 6,930,648 | **6,710,587 at every K** | exactly flat (O(1)); −170k to −220k |
| `Craft` (mint, real tx) #15 | 7,658,102 | 8,042,658 | +384,556 (one extra index store; #2: +356,607) |
| `Transfer` sim @K=15 | 3,199,891 | 4,248,789 | +1,048,898 fixed (see below) |

Honest trade-off (measured, not assumed): the writes pay for the
index. A focused probe (`.redteam/measure-up05-probe.sh`, 3 identical
runs) simulated Transfer of the OLDEST crafter artifact (#3, shifts
12 slice elements) vs the NEWEST (#15, no shifts) at K=15:
4,248,789 vs 4,249,016 — a 227-gas difference. The slice shifts the
report predicted are negligible; the ~+1.03M is a FIXED cost of the
two index stores (remove + insert), and the mint-side store costs
~+360–385k per craft. Reads dominate the game (every
inventory/dashboard/profile render lists an owner's artifacts) while
transfers are rare one-artifact user actions, so the trade is the
right one — but the per-write surcharge is real and flat, not
scaling with collection size. Residual base cost: the read calls'
K=0 base rose ~+204k (the new map loads even when empty), and
state-load cost remains, so the slopes are ~5.1k gas/artifact, not
zero. (Control: `Harvest` gas is identical before/after at
5,361,764 — the two measurement chains are comparable.)

Verification: `gno fmt -diff` clean (repo packages; the
`.redteam/runs/` noise files are pre-existing untracked scratch),
lint clean, **115/115 tests** (112 + 3 new), gnodev smoke 96/0/0
(`.smoke-runs/run-up05-fix.log`). Only the 2 packages whose code
actually changed were re-submitted (artifacts, quests — in
dependency order; rules/players/cultivation/techniques/sects/
crafting/world unchanged, types live — none touched), with the same
flags as `deploy.sh` (`KEY=realmcraft7`, empty password via
`-insecure-password-stdin`): simulated first (`-simulate only`, 2/2
OK — artifacts est. 68,858,357 gas, quests est. 55,146,610), then
broadcast (`-simulate test`). Synced to VPS via the tar-over-SSH
method first (VPS HEAD verified `7d9a5d9` = local HEAD).

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| artifacts | `tm3Z72Vu21ob+txiAxoBYAr6S3Dfwr4J0/HYP6rAmg0=` | 1562075 | 68,858,347 | PARKED (inert) |
| quests | `ceP0YBhygzAR9onO7Fqj0P5iiBGO1mytsKxBoLozqtg=` | 1562077 | 55,146,600 | PARKED (inert) |

Both txs `success:true`, verified individually via `/tx?hash=`
(height + `success:true` — both match). Heights 1562075 and 1562077
(not consecutive — height 1562076 is another submitter's tx). Total
gas used 124,004,947. Balance 96,170,100 → 95,970,100ugnot (spent
200,000ugnot ≈ 124,005 fees + ≈ 75,995 deposits/charges). Still 9/9
parked afterwards — the fresh submissions replaced the parked
entries; gpao enablement still pending. The hourly gpao watch keeps
running.

### Re-submission #6 — UP-06–UP-10 Render/UX batch (2 Dec 2026, commit `da7d7af`)

User approved the next five Sol upgrade-review items
(`docs/UPGRADE_SOL.md` §5 step 3). UP-06: the world dashboard's
"More:" line now builds the shared `/player/<addr>/` prefix and uses
it for inventory / techniques / cultivation (bare `/techniques` and
`/cultivation` used to land on the unknown-path page). UP-07: the
quest list now directs ashen-guardian to `FightGuardian()` (victory
auto-completes it) and the other three quests to
`CompleteQuest("<id>")` — `CompleteQuest("ashen-guardian")` can only
panic. UP-08: the quest status page computes `GuardianPower` once
per render and derives the chance from it (the report's "two full
ListByOwner scans" benefit was stale — UP-03/UP-05 had already
indexed those paths; the double-compute itself was still real);
`FightGuardian` drops the preliminary guardian-record write and keeps
only the per-outcome write (a panic reverts the tx anyway).
UP-09: cooldown readiness everywhere — the cultivation player page
shows "ready now" or remaining blocks + ready-at height from
`lastCultivate` (new read-only getter `LastCultivateHeight`), the
quest status page shows guardian readiness from `LastAttemptHeight`,
and the world dashboard aggregates both, each against one
`ChainHeight` read per render. UP-10: pagination is reachable
through Render — offset routes + Previous/Next links for the players
leaderboard, artifact catalog + owner lists, both sect directories,
sect member lists (new per-sect join-order index `memberOrder`,
maintained on join/leave), the world inventory (10/page) and sect
directory, and the crafting profile; an out-of-range offset is an
empty page with an out-of-range note, never the empty-collection
text; the world leaderboard's out-of-range page no longer says "No
cultivators yet" when the total is positive. New getter
`CountOwnedCraftedBy` (artifacts) keeps the crafting profile's
crafted-still-owned count exact while its list pages.

Verification: `gno fmt -diff` clean, lint clean, **129/129 tests**
(115 + 14 new regression tests, each new test individually PASS),
gnodev smoke 96/0/0, plus a dedicated qrender verification on an
isolated local chain (renamed `gnodev-qr` binary, ports 26679/8897,
separate keybase): **85/0** — dashboard links + readiness, quest
instructions, status power/chance matching the live getters
(GuardianPower 126, WinChance 36%), cultivate readiness at known
heights (first cultivate at height 24: "ready in 3 blocks (height
29)" at 26, "ready now" at 29), guardian readiness after a timed
defeat (landed height 98: "Ready to fight again in 10 blocks
(height 113)" at 103, "Ready to fight again now" at 113), and every
paged route at page 1 / page 2 / out-of-range (12 characters, 11
artifacts, 1 sect with 2 members). Two script defects found and
fixed during that run (missing azure-river harvest for the
first-steps herb requirement; one harvest per blade instead of the
two needed for 3 iron_ore) — both in the verification script, not
the game code. `docs/CONTRACTS.md` updated for the new routes and
getters; `docs/TUTORIAL.md` §11 now lists the full subpage routes
and the new paged Render routes.

Only the 7 packages whose code actually changed were re-submitted
(players, artifacts, cultivation, sects, crafting, quests, world —
in dependency order; rules/techniques unchanged, types live — none
touched), with the same flags as `deploy.sh` (`KEY=realmcraft7`,
empty password via `-insecure-password-stdin`): simulated first
(`-simulate only`, 7/7 OK), then broadcast (`-simulate test`).
Synced to VPS via the tar-over-SSH method first (VPS HEAD verified
`da7d7af` = local HEAD). Two broadcast-script defects found and
fixed during the run: `-simulate false` is not a valid gnokey
option (broadcast is `-simulate test`, which simulates then
broadcasts — the players broadcast had already gone through on the
corrected retry and was verified, never re-sent); and the
`success:true` check must read `/tx?hash=` (maketx prints `OK!`,
not `success:true`).

**Gas-wanted lesson:** sects simulation used 80,628,494 gas — past
the old 80M `GAS_WANTED` cap in `deploy.sh` (the member-order index
+ new render routes pushed it over; re-submission #4 sects used
68,787,530). The re-submission ran the remaining packages at
`GAS_WANTED=100000000` (a cap, not a charge). Artifacts broadcast
at 79,083,535 — also near the old cap. `scripts/deploy.sh` default
raised to 100M in this round so a future full deploy does not fail
the same way.

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| players | `NKcNkyYab4d2/SfY9HUEx6B4I/muJMN8APptSLntS7s=` | 1562585 | 61,698,668 | PARKED (inert) |
| artifacts | `oqiTM05SCJ8AnL0kUKiIS05hHXHLUHPL7ctzUS2zeeE=` | 1562593 | 79,083,535 | PARKED (inert) |
| cultivation | `xC2bEQ/C4rDmQkfgZ7CJQTDzxsysjf+glZNQcet9xr0=` | 1562595 | 31,454,606 | PARKED (inert) |
| sects | `H4nka91AgIW83K1BvQDO2Cwgu2dPCz3WPg3liAF9jCk=` | 1562601 | 80,628,484 | PARKED (inert) |
| crafting | `js02ttJ3yQdoYIC6gKef4Btb+lQVCmtS/lVKhUsE/Wg=` | 1562602 | 32,564,449 | PARKED (inert) |
| quests | `2Ofza1S0gNrQ8yEQpI19pMAW+9swyQcRMM+g9AvhX3A=` | 1562604 | 61,234,021 | PARKED (inert) |
| world | `BblNEaM9NDsZpVv4MS2I0z7lScZBLzuMqCMx8Di6a44=` | 1562606 | 63,990,158 | PARKED (inert) |

All 7 txs `success:true`, verified individually via `/tx?hash=`
(height + `success:true` — all match). Heights 1562585–1562606
(not consecutive — 1562586–1562592, 1562594, 1562596–1562600,
1562603, 1562605 are other submitters' txs). Total gas used
410,653,921. Balance 95,970,100 → 95,270,100ugnot (spent
700,000ugnot ≈ 410,654 fees + ≈ 289,346 deposits/charges). Still
9/9 parked afterwards — the fresh submissions replaced the parked
entries; gpao enablement still pending. The hourly gpao watch keeps
running.

### Re-submission #7 — UP-11–UP-23 cleanup + polish batches (2 Dec 2026, commits `04ed3da` + `c54c609`)

User approved queuing the last two §5 batches to completion with one
re-submission of only the packages that actually changed
(`docs/UPGRADE_SOL.md` §5 steps 4–5). Batch A (cleanup): UP-11
batched player mutations (`ApplyCultivate` /
`ApplyBreakthroughFailure` / `ApplyBreakthroughSuccess`, one write
per action; `Cultivate` existence-only `HasPlayer` check); UP-12
Craft preflight deleted, `ConsumeMaterials` failure message now
names material + required + held; UP-13 count-only getters
(`CountOwned`, `LearnedCount`, `CompletedCount`, `TotalQuests`)
used by the world dashboard; UP-14 catalog ID dispatch; UP-22
shared pagination primitives (`ValidatePage` / `PageWindow`,
`MaxPageSize = 50`), non-panicking `LookupPlayer`, quests
`markCompleted` + `grantRewards` shared by `CompleteQuest` and
guardian victory, shared recipe-material formatting, tuning text
derived from constants (`BreakthroughInsightXP = 5`,
`GuardianHerbID = "spirit_herb"`); UP-23 cached inventory map,
skip-unchanged resource writes, single profile lookup, direct
learned-map sums (`TotalLevels`). Batch A also completed UP-17
(`GrantSpirit` returns spirit actually gained; `Cultivate` replies
`"+8 XP, +<gained> spirit"`), UP-18 (`CreateSect`/`JoinSect` reuse
`mustHaveCharacter`'s result), and UP-19 (catalogue fetched once
per render) — inseparable from the UP-11/UP-22 work. Batch B
(polish): UP-15 verified already covered by UP-10 (sect member
pages `sects/<id>/members/<offset>`, 50/page — rendered and
confirmed on a local chain, no code change); UP-16 single material
registry `MaterialLookup`; UP-20 recipe results show stats
`(Power N, Defense N, Spirit Bonus N)`; UP-21 actionable technique
pages (learned ID + energy cost + `LearnTechnique("<id>")` command
below max level, on both the techniques realm and world pages) and
a crafting-profile per-recipe material checklist with harvest
locations. Nothing from the rejected list (§4) was implemented.

Verification: `gno fmt -diff` clean, lint clean, **141/141 tests**
(129 + 12 new regression tests across both batches), gnodev smoke
96/0/0 after each batch (Batch A run
`.redteam/runs/run-20261202-up11-23-smoke/`, Batch B run
`.redteam/runs/run-20261202-up11-23-smoke2/`, both isolated ports +
separate keybases), plus a dedicated qrender verification on an
isolated local chain (renamed `gnodev-qr` binary, ports 26679/8897,
separate keybase): **16/0** — UP-17 `+8 XP, +0 spirit` at full
spirit and `+8 XP, +5 spirit` after spending; UP-15 member pages
("Showing 2 of 2 members", out-of-range note at offset 50); UP-20
stats on all three recipes; UP-21b checklist shortages with harvest
locations; UP-21a learned lines with ID/cost/command on both
technique pages; UP-13 dashboard counts; UP-22 cultivation home
gains text + guardian cost text. Two script defects found and fixed
during that run (keys created after the chain started are never
pre-funded — `UnknownAddressError` — so keys must exist before
`gnodev local` starts; and the gains-text check pointed at the
cultivation player page instead of the home page) — both in the
verification script, not the game code. `docs/CONTRACTS.md`
updated for the new signatures/getters/renders; `docs/TUTORIAL.md`
unchanged (it already documents "Power 25" for Ember Blade; no
Batch B fix changes a player-facing instruction, message, or route
it documents).

All 9 packages whose code actually changed were re-submitted
(rules, players, artifacts, cultivation, techniques, sects,
crafting, quests, world — in dependency order; types unchanged and
live — not touched), with the same flags as `deploy.sh`
(`KEY=realmcraft7`, empty password via `-insecure-password-stdin`,
`GAS_WANTED=100000000`): simulated first (`-simulate only`, 9/9
OK), then broadcast (`-simulate test`). Synced to VPS via the
tar-over-SSH method first (VPS HEAD verified `c54c609` = local
HEAD); parked status checked FIRST via `vm/qinertpaths` (9/9
parked, types live — no changed package was live). One defect
found during the run: the broadcast script was written to /tmp,
which was 100% full (512M tmpfs) — the script never reached the
VPS and nothing broadcast; it was rewritten under
`.redteam/runs/` and re-run cleanly.

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| rules | `sc6vK5N1XDP9av/YxetEnluwD8Am1EJ1U0YZTYr+dFE=` | 1563614 | 40,081,061 | PARKED (inert) |
| players | `jQD90S4JHuGCE5c81PzlQWLBBPoR6TVd/pJ7tgMOBOg=` | 1563615 | 68,819,483 | PARKED (inert) |
| artifacts | `bYAFD9XW6rfy9X+KpLDAcZM/fH0ykGETOAFlbaHfsII=` | 1563616 | 81,027,338 | PARKED (inert) |
| cultivation | `o9Mh6hfy2UHBRA2miXWN6hUKxYUT/FlHJX+gGNZHrjg=` | 1563617 | 34,975,938 | PARKED (inert) |
| techniques | `RQ32Arhgh62SF68tbbdMjdOFUoKosy/OlHV5N3RBtfw=` | 1563618 | 42,021,248 | PARKED (inert) |
| sects | `oxz1iMDjMtPTEgJLjscMKm/mRDaF4mpJdl+KZGCZl+c=` | 1563619 | 80,909,099 | PARKED (inert) |
| crafting | `m8bSk4J1FYr4zjCYivIvYk9UqdxkyZmxOn+uO9ylLSQ=` | 1563620 | 39,630,912 | PARKED (inert) |
| quests | `2gqUAqyUispQ4mecRBfi2iXxXu07VdhjPwXs/rEr4pk=` | 1563621 | 65,690,913 | PARKED (inert) |
| world | `stjDD621SLUrWdocpo7DZm8uZDHUChm97kWsLhnje74=` | 1563622 | 65,537,646 | PARKED (inert) |

All 9 txs `success:true`, verified individually via `/tx?hash=`
(height + `success:true` in the `Log` field + `GasUsed` — all
match). Heights 1563614–1563622, consecutive (no other submitters'
txs in between). Total gas used 518,693,638. Balance 95,270,100 →
94,370,100ugnot (spent 900,000ugnot = 9 × 100,000 fee). Still 9/9
parked afterwards — the fresh submissions replaced the parked
entries; gpao enablement still pending. The hourly gpao watch
keeps running. This completes UP-01 through UP-23: every item in
the Sol upgrade review is now fixed or verified covered.

### Re-submission #8 — fresh-submission retry, no code changes (3 Dec 2026)

User tapped "Gas, resubmit #8" after the 5th gpao stall notice
(04:32 WIB 3 Dec; 12h window 17:32 2 Dec – 04:32 3 Dec, all 9/9
parked). No code changes since re-submission #7 — identical code,
re-submitted fresh to reset gpao's reoffer clock (same rationale as
re-submission #2, which followed the same pattern after stall
notices).

Pre-checks: VPS HEAD verified `c54c609` = local code HEAD, tree
md5-verified (`docs/DEPLOYMENT.md`, `realms/r1-world/world.gno`,
`p/game_rules/rules.gno` identical); parked status checked FIRST
via `vm/qinertpaths` at height 1,588,325: 9/9 parked, `types` live
— no package was live. Balance 94,370,100ugnot. Simulated first
(`-simulate only`, 9/9 OK), then broadcast (`-simulate test`),
same flags as `deploy.sh` (`KEY=realmcraft7`, empty password via
`-insecure-password-stdin`, `GAS_WANTED=100000000`). Script
`.redteam/runs/resubmit8.sh` (kept under the workspace, not /tmp —
the /tmp-full lesson from the #7 round); broadcast log
`/root/resubmit8-broadcast.log`.

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| rules | `x0LceZg7zY1bN2V0QI67+szUcmIcNNgHVMlWNA+3gxk=` | 1588363 | 40,266,961 | PARKED (inert) |
| players | `n+UBKE/X6t+4No2FyPXHO1yEYR/CKY0oSChWxREdunA=` | 1588364 | 68,929,383 | PARKED (inert) |
| artifacts | `qnQIwPqVu+LdNmE9sk/TI2GJO97aDvbIrzxM35d2srQ=` | 1588365 | 81,055,318 | PARKED (inert) |
| cultivation | `mck4JJ8vN7mlwubaVGtiuqzr/1mSlnVVJkz8oCis8ak=` | 1588366 | 35,030,258 | PARKED (inert) |
| techniques | `xhnE0si4xNtp47ATXTesJVfpNPjlbMprBWKal2q1z3E=` | 1588367 | 42,101,408 | PARKED (inert) |
| sects | `qRlxWbqo5sKmpZ49aGk4k8ifkQWqZvceSxpRvpqIf8U=` | 1588368 | 80,910,599 | PARKED (inert) |
| crafting | `NKa4VsidQHwMMaghcTADwe00tpEIAxcvpsCMNADcZdk=` | 1588369 | 39,740,492 | PARKED (inert) |
| quests | `MYAUitawhCnzKdTZ+jWKr0DZcsftux9unv3fKLe8dmE=` | 1588370 | 65,759,233 | PARKED (inert) |
| world | `ehUpF8zRGw6XohWAh0ODefr9pUWO1RZo3185ZXvOdWQ=` | 1588371 | 65,559,326 | PARKED (inert) |

All 9 txs `success:true`, verified individually via `/tx?hash=`
(height + `success:true` in the `Log` field + `GasUsed` — all
match). Heights 1588363–1588371, consecutive (no other submitters'
txs in between). Total gas used 519,352,978. Balance 94,370,100 →
93,470,100ugnot (spent 900,000ugnot = 9 × 100,000 fee). Still 9/9
parked afterwards — the fresh submissions replaced the parked
entries; gpao enablement still pending. The hourly gpao watch
keeps running.

### Re-submission #9 — fresh-submission retry, no code changes (8 Dec 2026)

User tapped "Merge + resubmit #9" after being told plainly that a
re-submission does not make the game playable — only gpao
enablement does, and 8 prior re-submissions all stayed parked.
No code changes since re-submission #8 — identical code,
re-submitted fresh to reset gpao's reoffer clock (same rationale
as re-submission #2 and #8). Safety check passed on the VPS:
`git diff 3b93720 0bcb970 -- realms/ p/` empty (game code
unchanged between the deployed tree and the merged branch).

Pre-checks: parked status checked FIRST via `vm/qinertpaths` at
height 1,706,250: 9/9 parked, `types` live — no package was live.
Balance 93,470,100ugnot. Simulated first (`-simulate only`, 9/9
OK), then broadcast (`-simulate test`), same flags as `deploy.sh`
(`KEY=realmcraft7`, empty password via `-insecure-password-stdin`,
`GAS_WANTED=100000000`). Script `.redteam/runs/resubmit9.sh`;
broadcast log `/root/resubmit9-broadcast.log`.

| Package | Tx hash | Height | Gas used | Status |
|---|---|---|---|---|
| rules | `qsQq/EecTA3Hx30dbCOWXbou/S8WAtjA8zJG+zResK8=` | 1706269 | 40,266,961 | PARKED (inert) |
| players | `MfhrZqM54Gthl3IhMLEYsMyl2UXS/yUv3vE2G0EXd5I=` | 1706270 | 68,929,383 | PARKED (inert) |
| artifacts | `mt5K35IMibuzkx4rDY6WB31Kf2NzI4da1ETufODDkxg=` | 1706271 | 81,055,318 | PARKED (inert) |
| cultivation | `gHXaCQt1oa5vc2UF6blxVEQ5LKE1u189n5MjNuNmOSE=` | 1706272 | 35,030,258 | PARKED (inert) |
| techniques | `L04soetZFMwsg7qO+eUlSCrW/LGu9NvFdMy2SVg3ADM=` | 1706273 | 42,101,408 | PARKED (inert) |
| sects | `InzLVyiCXk9PXemiWOU5GTsuz7Qb0cBNSeEQEI8d++c=` | 1706274 | 80,910,599 | PARKED (inert) |
| crafting | `s4oqEPrWxtJnz8Dm61vlvfooRvV+rnpJR57AvX9spWM=` | 1706275 | 39,740,492 | PARKED (inert) |
| quests | `B0IQ1KNGyGP5OUjIb2OC9GqGf4COixUSqu5g52R+LRQ=` | 1706280 | 65,759,233 | PARKED (inert) |
| world | `oZT13QKRJcm/s8xxkaUS05op1EX2/IXFOoa1Chm9rB4=` | 1706281 | 65,559,326 | PARKED (inert) |

All 9 txs `success:true`, verified individually via `/tx?hash=`
(height + `success:true` in the `Log` field + `GasUsed` — all
match). Heights 1706269–1706281, not fully consecutive (gap
1706276–1706279 between crafting and quests — other submitters'
txs in between). Total gas used 519,352,978 (identical to #8).
Balance 93,470,100 → 92,570,100ugnot (spent 900,000ugnot =
9 × 100,000 fee). Still 9/9 parked afterwards — the fresh
submissions replaced the parked entries; gpao enablement still
pending. The hourly gpao watch keeps running.

### Re-check activation (do this before claiming anything live)

```bash
RPC=https://rpc.onyx.testnets.gno.land:443
A=g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0
gnokey query vm/qinertpaths -remote $RPC | grep $A   # empty when all enabled
gnokey query vm/qrender -data "gno.land/r/$A/world:" -remote $RPC
gnokey query bank/balances/$A -remote $RPC
```

If a package is still parked after several reoffer ticks (~10 min each)
and gpao shows no enable tx, the only retry is re-submitting the parked
package as the same submitter (allowed per the inert-branch comment in
`keeper.go`) — but only after confirming it is not simply waiting on a
parked import.
