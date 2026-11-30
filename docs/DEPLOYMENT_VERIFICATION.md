# RealmCraft — Deployment Verification Log

**Date:** 30 Nov 2026, checks run 13:26–13:37 WIB (06:26–06:37 UTC)
**Verifier:** deployment-readiness agent (subagent)
**Toolchain:** gno v1.8.0 / gnokey v1.8.0
(`~/workspace/realmcraft/.toolchain/`, `gno version` / `gnokey version`
both report `v1.8.0`)
**Scope:** `scripts/deploy.sh`, `docs/DEPLOYMENT.md`, this file only.
No `.gno` file, frontend file, or other doc was edited. Realm code was
being edited by parallel agents during this verification — see §6.

## 1. Flag verification (`gnokey maketx addpkg`, v1.8.0)

Commands run (from `~/workspace/realmcraft`, toolchain on `PATH`):

```
gnokey maketx addpkg --help
gnokey --help
gnokey maketx --help
gno --help
```

Real flag list from `gnokey maketx addpkg --help` (verbatim):

| Flag | Default | Meaning |
|---|---|---|
| `-broadcast` | `true` | sign, simulate and broadcast |
| `-chainid` | `dev` | chainid to sign for (only useful with --broadcast) |
| `-config` | — | config file (optional) |
| `-gas-fee` | — | gas payment fee |
| `-gas-fee-margin` | `5` | percent to increase the simulated gas fee (only useful with `-simulate only`) |
| `-gas-wanted` | `0` | gas requested for tx |
| `-home` | `/home/hatch/.config/gno` | home directory |
| `-insecure-password-stdin` | `false` | WARNING! take password from stdin |
| `-master` | — | session account master's key name or bech32 address (optional) |
| `-max-deposit` | — | max storage deposit |
| `-memo` | — | any descriptive text |
| `-pkgdir` | — | path to package files (required) |
| `-pkgpath` | — | package path (required) |
| `-quiet` | `false` | suppress output during execution |
| `-remote` | `127.0.0.1:26657` | remote node URL |
| `-send` | — | send amount (coins sent with the tx — NOT a broadcast toggle) |
| `-simulate` | `test` | `test` = simulate, then broadcast if simulation passes (default); `skip` = no simulation; `only` = dry run, never broadcasts |

### P0 findings (both in the old `docs/DEPLOYMENT.md`, both FIXED)

**P0-1 — `--chain-id` does not exist.**
Test A: `gnokey maketx addpkg -pkgpath … -gas-fee 5000ugnot
-gas-wanted 5000000 --chain-id onyx-1 -remote … testkey`
→ `flag provided but not defined: -chain-id`, usage printed,
`error parsing commandline arguments: flag provided but not defined:
-chain-id`, **exit 1**. The real flag is `-chainid` (no hyphen).
`scripts/deploy.sh` already used `-chainid` (correct); only the doc
was wrong. Fixed in the doc: all ten commands now use
`-chainid onyx-1`. (Double-dash `--chainid` would also parse — Go
flags accept `-`/`--` — but the NAME must be `chainid`.)

**P0-2 — bare `--send` breaks the command.**
Test B (the old doc's exact command shape, with bare `--send` followed
by `--chain-id …`): usage printed, **exit 1**, no error line. Test D
isolated it (bare `-send` + correct `-chainid`): same result, exit 1.
Mechanism: `-send` is a string flag; bare, it consumes the next
argument (`-chainid` / `--chain-id`) as its value, the next token
(`onyx-1`) becomes the key name, and the remaining flags become
unexpected positional args → usage + exit 1. There is no broadcast
flag to pass: `-broadcast` defaults to `true`. Fixed in the doc:
`--send` removed from all ten commands.

### Dry-run mode (Test C)

`gnokey maketx addpkg -pkgpath gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types -pkgdir
./p/game_types -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit
1000000ugnot -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443
-simulate only testkey`
→ `Key testkey not found`, **exit 1**.
Verdict: the flag set parses cleanly and `-simulate only` is a real
dry-run mode; the failure is only the missing key. A true simulation
cannot run until a key exists, because signing precedes simulation.
`-max-deposit`, `-gas-fee`, `-gas-wanted`, `-pkgpath`, `-pkgdir`,
`-remote`, `-chainid` all accepted.

### `gnokey query` argument shape

`gnokey query --help` shows `query [flags] <path>` — exactly ONE
positional argument (source: `tm2/pkg/crypto/keys/client/query.go`,
`len(args) != 1` → usage). Test F confirmed: `gnokey query auth
-remote … <address>` (two positionals) prints usage, exit 1.
Correct forms: `gnokey query bank/balances/<address> -remote <rpc>`
and `gnokey query auth/accounts/<address> -remote <rpc>`. The old
doc's `gnokey query auth --remote … <address>` was wrong; fixed.
(Test E/G: with a correct single-path form the command reaches the
RPC call — it then fails on transport, see §7 — proving the path form
parses.)

### Quirk (not a failure)

`gnokey --help`, `gnokey maketx --help`, and `gnokey maketx addpkg
--help` print usage and exit **1**; `gno --help` exits 0. Do not treat
a gnokey `--help` exit 1 as an error.

### `gno` subcommands (for the pre-deploy gate)

`gno --help` lists: `bug, clean, doc, env, fix, fmt, list, lint, mod,
repl, run, test, tool, version`. `gno fmt` defaults to printing
formatted source to stdout (`-w=false`); it does NOT rewrite files
unless `-w` is passed. The correct read-only cleanliness check is
`gno fmt -diff ./...` (prints diffs, exits 1 if any). `gno mod`
subcommands are `download, graph, init, tidy, why` — there is no
`mod verify`; package validation is `gno fmt -diff` + `gno lint` +
`gno test`.

## 2. Onyx testnet facts (docs vs live chain)

### Live RPC — `curl https://rpc.onyx.testnets.gno.land:443/status`, 30 Nov 2026 06:28:01 UTC / 13:28:01 WIB

| Fact | Observed |
|---|---|
| `network` | `onyx-1` |
| `latest_block_height` | `1518096` |
| `latest_block_time` | `2026-11-30T06:27:59.578136002Z` |
| `catching_up` | `false` |
| Node build | `v1.8.0-rc.1` |
| Moniker | `gno-core-rpc-public-i-0093c339287ae2ba8` |

### Live qrender — same time, `vm/qrender` for `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world`

`ResponseBase.Error` `@type: /vm.InvalidPkgPathError`,
`package not found: gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world`. **World realm is
still not deployed.** (Supersedes the Phase-1 height 1517761.)

### Docs — `docs.gno.land` (search, crawled 2 days before this check)

- Getting-started page: testnet `-chainid onyx-1`, `-remote
  https://rpc.onyx.testnets.gno.land:443`; faucet at
  **faucet.gno.land**; `gnokey query bank/balances/<addr> -remote
  https://rpc.latest.testnets.gno.land:443`.
- Networks page: Onyx / Test17, RPC
  `https://rpc.onyx.testnets.gno.land:443`, chain ID `onyx-1`;
  `https://rpc.latest.testnets.gno.land:443` always points at the
  current testnet (today Onyx); Onyx launched 2026-09-28T00:00:00Z.
- Independent guide (Hazen) agrees on RPC/chain-id/faucet and lists
  gnoweb `https://onyx.testnets.gno.land`.

### Faucet — `https://faucet.gno.land`, fetched 30 Nov 2026 06:30 UTC

Page title "Gno Faucet Hub": **Onyx Faucet — Available** ("The latest
gno.land testnet, running chain onyx-1"). Faucet URL confirmed live.
(A secondary URL, `onyx.testnets.gno.land/faucet`, appears in the blog
and one guide; the canonical docs URL `faucet.gno.land` is what the
doc and script use, and it is live.)

### Verdict

Docs and live chain **agree**: chain-id `onyx-1`, RPC
`https://rpc.onyx.testnets.gno.land:443`, faucet
`https://faucet.gno.land`. No disagreement found. The values used in
`docs/DEPLOYMENT.md` and `scripts/deploy.sh` are correct.

## 3. Deploy order vs the real dependency graph

Non-test imports re-read 30 Nov 2026 13:36 WIB (after parallel edits):

| Package | Imports (realmcraft only) |
|---|---|
| types | — |
| rules | types |
| players | types, rules |
| cultivation | players, types, rules |
| artifacts | types, rules |
| techniques | players, types, rules |
| sects | players, techniques, types, rules |
| crafting | players, artifacts, types, rules |
| quests | players, artifacts, sects, **techniques** (NEW — not in the Phase-1 graph), types, rules |
| world | players, cultivation, artifacts, techniques, sects, quests, types, rules |

Script + doc order: types → rules → players → artifacts →
cultivation → techniques → sects → crafting → quests → world.
**Verdict: VALID topological order.** Every package's imports are
deployed before it, including the new `quests → techniques` edge
(techniques #6 < quests #9). Steps 4–6 (artifacts, cultivation,
techniques) are mutually independent and freely reorderable. The old
doc table listed cultivation #4 / artifacts #5; the script listed
artifacts #4 / cultivation #5 — both valid. The doc table is now
aligned to the script order to remove the discrepancy.
`gnowork.toml` is **0 bytes** (empty workspace file); packages resolve
via their per-package `gnomod.toml` (`module =
"gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/…"`, `gno = "0.9"`), all ten verified present
and matching `docs/CONTRACTS.md` §1.

## 4. Storage deposit — real mechanism (v1.8.0)

- Flag: `-max-deposit` (verified in `addpkg --help`; `deploy.sh`
  passes `-max-deposit 1000000ugnot`).
- Source: `gno.land/pkg/sdk/vm/keeper.go`, `processStorageDeposit`.
  The chain charges per newly-stored byte × the chain's `StoragePrice`
  param; if `MaxDeposit` is empty it falls back to the chain's
  `DefaultDeposit` param. Deposit is locked per realm storage diff
  and refunded for released storage.
- Too low: the tx fails with an aggregated insufficient-deposit error
  and the package path stays free (a failed deploy leaves the path
  deployable — re-run with a higher `MAX_DEPOSIT`).
- Estimation: there is **no separate estimate command**. The estimate
  IS `-simulate only` output — run the dry run, read the deposit/gas
  it reports, set `-max-deposit` above it, then broadcast.
  `-gas-fee-margin` (default 5%) applies only with `-simulate only`.
- No deposit amount is stated anywhere in the doc or script: the
  starting ceiling (1,000,000 ugnot) is a ceiling, not a measured
  requirement. The actual figure must be recorded in the deployment
  log at deploy time.

## 5. Key / funds check (read-only)

```
$ gnokey list            → (empty output), exit 0
$ ls ~/.gnokey           → No such file or directory
$ ls ~/.config/gno       → data/ pkg/ exist (v1.8.0 default home)
```

**No key exists. No key was created. No funds, no balances, no tx
hashes, no deployment results exist or were invented.**

`scripts/deploy.sh` refusal, re-verified 30 Nov 2026:

```
$ ./scripts/deploy.sh
BLOCKED: set KEY=<gnokey key name>. No key was auto-created.   (exit 1)

$ KEY=testkey ./scripts/deploy.sh
BLOCKED: no gnokey keys on this machine (gnokey list is empty).
Create one with: gnokey add testkey   (then fund it at https://faucet.gno.land)   (exit 1)
```

Note: the old script's header claimed it "refuses to run when the
key is missing or unfunded", but it only checked key existence. A
balance check is now implemented (resolve address from `gnokey list`
output format `N. <name> (<type>) - addr: g1… pub: …`, then `gnokey
query bank/balances/<addr> -remote $RPC`): confirmed-zero balance
refuses; an unreachable RPC only warns and continues, because the
first `addpkg` simulation is the authoritative check there (see §7).
`gnokey list` address extraction was dry-tested against a synthetic
line of the exact format.

## 6. Dry-run results (no key, nothing broadcast)

### Gate runs

| Run | Time (UTC) | `gno fmt ./...` | `gno fmt -diff ./...` | `gno lint ./...` | `gno test ./...` |
|---|---|---|---|---|---|
| 1 | ~06:29 | exit 0 (prints formatted source to stdout; does not rewrite — `-w=false` default) | — | exit 0 | **FAIL** — r1-world + r2-players: `TopPlayers` called with 1 arg, signature wanted `(int64, int64)` returning 2 values |
| 2 | 06:33–06:35 | — | exit 1, 3 files differ | exit 0 | **FAIL** — r1-world only: `TestSectGrantAndOath` panics `techniques: Azure Dragon Sword Art is not registered to sect #1` |
| 3 | 06:36–06:37 | — | (same 3 files, see below) | — | **FAIL** — same single failure; other 8 packages ok (`rules, players, artifacts, cultivation, techniques, sects, crafting, quests`) |

`gno fmt -diff` differing files (whitespace/alignment only):
`p/game_rules/rules.gno`, `p/game_types/types.gno`,
`realms/r4-artifacts/render.gno`.

### What the failures are (parallel edits in flight, NOT deploy-script issues)

Realm files were being edited throughout this verification
(mtimes: `artifacts_test.gno` 06:27, then a wave 06:28–06:31 across
`players/sects/crafting/quests/techniques/artifacts/rules/types`,
last write `quests_test.gno` 06:31:09 UTC; quiet for the final runs).
The tree changed under the gate:

1. **Pagination feature landed mid-verification.** `TopPlayers`
   changed from `TopPlayers(n int) []types.Player`
   (`docs/CONTRACTS.md` §4) to `TopPlayers(offset, limit int64)
   ([]types.Player, int64)`. At run 1 the render call sites in
   `r1-world/render.gno:310` and `r2-players/render.gno:21` still used
   the old 1-arg form → 2 package failures. By run 2 the call sites
   were updated (`TopPlayers(0, 10)`) and those failures cleared.
   The new signature **contradicts frozen `CONTRACTS.md` §4** — the
   owning agent needs to update the contract (or revert the
   signature). Deploy order is unaffected.
2. **Per-sect technique registration landed mid-verification.**
   `techniques.GrantTechnique` now gates on an `isRegistered` check
   and panics `Azure Dragon Sword Art is not registered to sect #1`.
   `TestSectGrantAndOath` (world integration test) creates sect #1
   and grants `azure-dragon` without registering it first, so it
   panics. This is the one remaining test failure at the end of this
   verification. It looks like the follow-up from `FINAL_REPORT.md`
   ("Sect-bound techniques bind to sect ID 1") being implemented now.
3. **New content observed in passing:** guardian-combat tuning
   (`GuardianCooldownBlocks`, `GuardianDefeatHP`,
   `FightGuardian()` referenced on the quests realm), and the new
   `quests → techniques` import. Test durations grew vs Phase 1
   (players 42s, cultivation 44s, rules 37s).

**Gate verdict: NOT GREEN at end of verification.** `gno lint` is
clean; `gno test` is 8/9 packages with the single
`TestSectGrantAndOath` failure above; `gno fmt -diff` has 3 files
with alignment diffs. Do not deploy until the owning agent lands the
fix and the gate is green on the exact tree being deployed. No `.gno`
file was touched by this agent; all of the above is reported, not fixed.

## 7. gnokey ↔ RPC transport finding (new, blocks deploy FROM THIS VM)

`gnokey query bank/balances/<addr> -remote
https://rpc.onyx.testnets.gno.land:443` fails from this VM:

```
--= Error =--
Data: unable to call RPC method abci_query, unable to send request,
Post "https://rpc.onyx.testnets.gno.land:443":
tls: first record does not look like a TLS handshake
```

Same failure for `auth/<addr>` form and for a no-scheme remote
(`http://rpc.onyx.testnets.gno.land:443` → `malformed HTTP status
code "Other"`, i.e. plaintext HTTP to a TLS port). Meanwhile `curl`
to the same RPC succeeds (status + qrender, §2).

Root cause, from the v1.8.0 source
(`~/workspace/gno-src/tm2/pkg/bft/rpc/lib/client/http/client.go`):
`defaultHTTPClient` builds `&http.Client{Transport:
&http.Transport{DisableCompression: true, DialContext: <raw
net.Dial>}}` — a literal `http.Transport` has a nil `Proxy`, so
**gnokey ignores `http_proxy`/`https_proxy` entirely** and dials
directly. This VM's direct egress is blocked (`curl --noproxy` →
`000`); the direct dial is intercepted and answers plaintext, hence
the TLS error. `maketx` simulation/broadcast use the same client
(`tm2/pkg/crypto/keys/client/maketx.go:436`,
`rpcclient.NewHTTPClient`), so **broadcasting from this VM would fail
the same way even with a funded key**. This is an environment
limitation, not an RPC outage and not a script bug. Mitigation:
run the deploy from a host with direct internet egress (e.g. the
VPS). `scripts/deploy.sh` and `docs/DEPLOYMENT.md` now document this.

## 8. Corrections made

### `scripts/deploy.sh`

| Before | After |
|---|---|
| Header claimed refusal "when the key is missing or unfunded" but only checked key existence | Balance check implemented (address from `gnokey list` → `gnokey query bank/balances/<addr>`); confirmed-zero refuses, unreachable RPC warns + continues |
| No dry-run mode | `DRY_RUN=1` (forces `-simulate only`) and `SIMULATE` override; `deploy()` passes `-simulate "$SIMULATE"` explicitly |
| Header did not state flag provenance | Header records flags verified vs v1.8.0 help, the `--chain-id` / `--send` traps, and the proxy limitation |
| No environment note | Proxy/direct-egress note added |
| (flags themselves were already correct: `-pkgpath -pkgdir -gas-fee -gas-wanted -max-deposit -chainid -remote`) | Unchanged; order unchanged (already a valid topo order) |

### `docs/DEPLOYMENT.md`

| Before | After |
|---|---|
| All ten commands used `--chain-id onyx-1` + bare `--send` (P0: exit 1, verified) | All ten use `-chainid onyx-1`, no `--send`, plus `-max-deposit 1000000ugnot`; single-dash forms matching `--help` verbatim |
| No `-max-deposit` in commands; "append the storage-deposit flag/value" | `-max-deposit` in every command + a mechanism section (per-byte × StoragePrice, DefaultDeposit fallback, too-low → tx fails, path stays free, `-simulate only` is the estimator) |
| Deploy-order table: cultivation #4, artifacts #5 (script had the reverse) | Table aligned to the script (artifacts #4, cultivation #5) with an imports column and the new `quests → techniques` edge |
| Unblock step 3: `gnokey query auth --remote … <address>` (invalid: two positionals) | `gnokey query bank/balances/<address> -remote …` (+ `auth/accounts/<address>` form), with the one-positional rule noted |
| Pre-deploy gate: `gno fmt ./...` only | `gno fmt -diff ./...` (read-only check; plain `gno fmt` prints to stdout, needs `-w` to rewrite) + lint + test; gate-not-green warning with pointer here |
| Height 1517761 (Phase 1) | Height 1518096 @ 2026-11-30 06:27:59 UTC / 13:27:59 WIB, node build v1.8.0-rc.1 |
| No dry-run section | `-simulate only` per-package example + `DRY_RUN=1 … ./scripts/deploy.sh` |
| No environment note | gnokey proxy-blindness note + run-from-direct-egress-host instruction |
| Faucet stated without verification | Faucet verified live (Gno Faucet Hub, Onyx Available, 06:30 UTC) |

## 9. Remaining blocker + unblock commands

**Blocker (unchanged): no gnokey key, no funds. Nothing is deployed.**

1. On a machine with browser access **and direct internet egress**:
   `gnokey add <keyname>` (keep the mnemonic offline).
2. Fund it: `https://faucet.gno.land` (Onyx Faucet, paste the `g1…`
   address, pick testnet).
3. Verify: `gnokey list` and
   `gnokey query bank/balances/<address> -remote https://rpc.onyx.testnets.gno.land:443`
   (expect non-zero `ugnot`).
4. From the repo root on that host, with the gate green:
   `gno fmt -diff ./... && gno lint ./... && gno test ./...`
5. Dry run first: `DRY_RUN=1 KEY=<keyname> ./scripts/deploy.sh`
   (simulates all ten, broadcasts nothing). Read the deposit/gas
   from the simulation output; raise `MAX_DEPOSIT` if a package
   reports insufficient deposit.
6. Deploy: `KEY=<keyname> ./scripts/deploy.sh`, confirming each
   `addpkg` lands before the next.
7. Verify live: the `curl …/abci_query?path=vm/qrender…` command in
   `docs/DEPLOYMENT.md`, then the `docs/DEMO.md` walk-through.

## 10. Incomplete / open items

- **True addpkg simulation unrun:** `-simulate only` was verified
  only up to key lookup (`Key testkey not found`). A real simulation
  (deposit/gas figures per package) requires a funded key and a host
  whose gnokey can reach the RPC (§7). No gas/deposit figures are
  claimed here.
- **Gate not green** (§6): one failing test
  (`TestSectGrantAndOath`, sect-registration panic) + three
  fmt-diff files, both from parallel edits still landing at the end
  of this verification. Re-run the gate on the final tree before
  deploying.
- **Contract drift:** `TopPlayers` pagination signature contradicts
  frozen `CONTRACTS.md` §4; the new `quests → techniques` edge and
  guardian-combat additions are not in `CONTRACTS.md` §12 / §3 yet.
  Owning agent to update the contract doc (out of this agent's file
  scope).
- **Gas starting values** (`5000ugnot` / `5000000`) are Phase-1
  values, not measured against a real `addpkg`; simulation output at
  deploy time governs.
