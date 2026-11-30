# RealmCraft — gnodev Smoke Test

**Status: GREEN.** Baseline run 4 (30 Nov 2026, 07:05:58–07:10:42 WIB):
**98 passed, 0 failed, 0 skipped, exit 0.** Every journey step asserted on real
chain output (gnokey `maketx call` / `vm/qeval` / `vm/qrender` against the
local dev chain). No realm, package, frontend, or deploy file was touched.

- Script: `scripts/smoke-gnodev.sh` (+ driver `scripts/smoke-driver/gnoq.py`)
- This doc: `docs/SMOKE_TEST.md`
- Run-4 console: `/tmp/smoke-baseline4-console.log`
- Run-4 dir: `/tmp/realmcraft-smoke/run-20261130-070558/` (`transcript.log`,
  `gnodev.log`, `last-call.txt`)
- Baseline: 75/75 unit tests green (per `FINAL_REPORT.md`); this smoke test
  is the on-chain complement, not a re-run of the unit suite.

> Numbering note: the script's steps 13–16 were numbered 14–17 in run 4's
> log (an old numbering gap); they were renumbered after the green run with
> no logic change. The table below uses the current numbering.

## 1. gnodev build

- gno source: `~/workspace/gno-src/`, **gno v1.8.0**.
- Installed Go is 1.24.6 (`~/workspace/.go-install/go/bin/go`) but the v1.8.0
  `go.mod` requires Go 1.25.9; `GOTOOLCHAIN=auto` downloads it.
- Working build command (run 30 Nov 2026 06:38 WIB):

```sh
cd ~/workspace/gno-src
export PATH=/home/hatch/workspace/.go-install/go/bin:$PATH
export GOTOOLCHAIN=auto TMPDIR=/home/hatch/workspace/.tmp-gobuild
GOBIN=/home/hatch/workspace/realmcraft/.toolchain make install.gnodev
```

- Result: `.toolchain/gnodev`, 66,807,348 bytes, next to `gno`/`gnokey`.
  `gnodev --help` and `gnodev local -h` verified.
- **There is no `gnodev version` subcommand** — the word is treated as a
  package directory. Version is established by the source tree (v1.8.0).
- **Linker gotcha:** the first build failed with `mapping output file
  failed: no space left on device` — Go's linker uses `/tmp` (tmpfs 512M,
  only ~184M free); `/home/hatch` had 127G free. The `TMPDIR=.../.tmp-gobuild`
  in the command above is the fix.

## 2. Deploy mechanism (verified)

**gnodev AUTO-DEPLOYS the workspace at startup — there is no `addpkg`
step.** The script runs from the repo root and passes the 10 package dirs
explicitly, in dependency order:

```
./p/game_types ./p/game_rules ./realms/r2-players ./realms/r3-cultivation
./realms/r4-artifacts ./realms/r5-techniques ./realms/r6-sects
./realms/r7-crafting ./realms/r8-quests ./realms/r1-world
```

Workspace root is detected from the cwd; `gnowork.toml` in the repo is
empty (0 bytes) but its presence marks the root. The script verifies the
deploy by `qrender`-ing every realm home and `qeval`-ing
`rules.MaxSpiritForStage(0) == 50`. All 10 packages confirmed deployed in
run 4 (step "deploy check", 9 PASS lines).

## 3. Ports, chain, accounts

| Item | Value (run 4) |
|---|---|
| RPC | `127.0.0.1:26657` (`SMOKE_RPC_PORT`) |
| Web | `127.0.0.1:8888` (`SMOKE_WEB_PORT`) |
| Chain ID | `dev` |
| Keybase | `/tmp/realmcraft-smoke/gnokey` (`SMOKE_KEY_HOME`) |
| Run dir | `/tmp/realmcraft-smoke/run-20261130-070558` (`SMOKE_RUN_DIR`) |
| Player A "Wren" | `g1cm9strs3z7pdwhlujq0lt26rmwj6y7zwln2tck` (key `smoke-wren`) |
| Player B "Rowan" | `g1zxjwuxu92yt4wfetzgwkp6ueae6tz6n3dcndky` (key `smoke-rowan`) |
| Final height | 330 |
| Tx count | 74 `TX HASH` lines in the transcript |

- Keys are created fresh per run with `printf '\n' | gnokey -home <dir>
  -insecure-password-stdin add <name>` (empty passphrase, unencrypted —
  local-dev only; `gnokey add` needs a TTY and fails non-interactively).
  **Every key in the gnodev keybase is pre-funded — no faucet needed.**
  Addresses change every run (fresh keys); the script never hard-codes them.
- gnodev is in-memory: a fresh process is a fresh chain (no data dir to
  clean). The devtest seed mnemonic is a public test vector from the gno
  repo; the script does not use it.
- Script flags: `--keep` (reuse scratch keybase), `--force` (pkill a stale
  gnodev on our ports), `--build-gnodev` (build gnodev if missing). A trap
  kills gnodev on exit; re-runs are supported.

## 4. gnodev quirks (all observed live)

- **`-empty-blocks` is REQUIRED.** `gnodev local` defaults to
  `emptyBlocks: false` (`contribs/gnodev/command_local.go:43`); without it
  the height only advances when a tx lands, so every cooldown wait hangs.
  With `-empty-blocks` (1s interval) the chain ticks ~1 block/s even at VM
  load ~6. Run 1 failed entirely for this reason (height stalled ~1 block
  per 120s).
- **`-no-watch` freezes code at startup.** Other agents edit realm code in
  parallel; a watch reload would replay txs mid-run.
- **`-no-examples`** skips loading the gno examples.
- **Gas:** the docs' starting values (`--gas-fee 2000ugnot --gas-wanted
  2000000`) are far too low. Observed gas used in run 4: CreateCharacter
  4,516,351; Breakthrough 5,992,639; FightGuardian 9,516,597; crafting up
  to ~7.3M. The script uses `--gas-fee 100000ugnot --gas-wanted 20000000`
  (block max gas is 10,000,000,000). Gas fee is a flat amount, not per-unit.
- **maketx call output:** success prints the return value as
  `(<value> <type>)` (e.g. `("You ascended to Foundation Establishment!"
  string)`, `(1 int64)`, `(true, "You ascended...")`), then `OK!`,
  `GAS USED`, `HEIGHT: <n>`, `TX HASH:`. A panicking call exits 1 with
  `--= Error =--` + `Data: <panic message>` + stack trace, `HEIGHT: 0`, no
  broadcast (the default `--simulate test` rejects before broadcast, so
  failed calls never land in a block).
- **Query wire formats:** `gnokey query vm/qeval --data
  "<pkgpath>.<Fn>(...)"` returns primitives (`(1 int64)`, `(false bool)`);
  `address("g1...")` works inside expressions. `vm/qrender --data
  "<pkgpath>:<path>"` returns the markdown. Via raw HTTP `/abci_query` the
  payload is `result.response.ResponseBase.Data` (base64), not a lowercase
  `value` key; `Data` must be URL-quoted base64. `vm/qeval_json` returns
  `{"results":[...]}` of Gno typed values: a slice page is `V.Base.List`
  (the BACKING ARRAY — its length is capacity, not page length) with
  separate `"Length"` and `"Offset"` string fields; the page is
  `List[Offset:Offset+Length]`. Player `Name` is `Fields[1]`, Artifact
  `Name` is `Fields[2]` (see `p/game_types/types.gno` field order).

## 5. Deterministic roll + timed calls

`BreakthroughRoll(height, addr, attempts)` (`p/game_rules/rules.gno`
141–152): `h = height`; for each byte `b` of the bech32 address string
`h = h*31 + b` (Go int64 wraparound); `h += attempts*101`; if `h < 0` then
`h = -h`; return `h % 100`. Success iff roll < chance.
`scripts/smoke-driver/gnoq.py` re-implements it in Python (wrap at each
step) and `find-run` finds the next run of N consecutive heights with a
wanted outcome (searches 1200 blocks ahead from current height+2).
`timed_call` waits until target−1, fires, and verifies the returned
outcome; up to 3 tries. Landing was precise in run 4 — all four timed
calls landed exactly on the first target height, first try — but runs
5–7 showed the runlen-1 failure shot slips OFTEN: a 1-block-late landing
at 90% chance hits a winning roll ~90% of the time, so the slip usually
lands on a SUCCESS (runs 5, 6 and 7 all slipped; see §7). The script now
treats a slip-to-success as an expected event, not a failure — the
adaptive step-12 loop re-targets the player's CURRENT stage (see §6,
run 7).

Two targeting facts the script encodes:

- **Runlen 2 for fights and for the 90% success.** A 2-block run absorbs
  a 1-block landing slip.
- **Runlen 1 for the 90% FAILURE.** At 90% chance the deterministic roll
  never produces two consecutive rolls ≥ 90 for these addresses — verified
  zero such pairs over heights 250–3000 for two different player addresses
  (125–274 single heights with roll ≥ 90 in that window, never two in a
  row). The failure demonstration therefore targets a single height. A
  mistimed landing on a SUCCESS advances the stage irreversibly, so the
  step-12 failure demo does NOT use `timed_call`'s retry (which assumes
  the same stage and chance) — it fires ONE shot per stage and lets the
  round loop re-target the CURRENT stage (see §6, run 7). The returned
  outcome is always verified against the want; a slip is logged, never
  silently accepted.
- **Retry semantics:** a call that PANICS changes no state, so its retry
  reuses the same attempt number; a call that RETURNS the other outcome DID
  record an attempt, so the retry uses attempts+1 and waits the guardian's
  15-block cooldown first (fights pass `retry-wait-blocks 15`).

**Adaptive breakthrough demo (step 12, since the run-5 fix).** The
failure demo reads live state before every shot — current stage (via the
dashboard), XP, spirit, material count, and `Breakthroughs (failed: N)`
(parsed directly from the dashboard render; `dash_field` cannot read
that line because its greedy `.*: ` strips through the inner
`"failed: "`) — then grinds (`grind_for`: cultivates until XP AND spirit
both suffice, re-reading live state) and tops up the material
(`ensure_material`: harvests the right location until held). Stage
requirements come from a table grounded in `p/game_rules/rules.gno`
`StageReq`: Qi Gathering 400 XP / 80 spirit / spirit_stone x1 / 90%,
Foundation 1000 / 150 / spirit_stone x2 / 80%, Golden Core 2500 / 250 /
beast_core x1 / 70%. If the single shot lands on a SUCCESS (block slip),
the round loop re-demos at the NEW stage (max 3 rounds); all failure
assertions are relative to the pre-shot reading (spirit −cost, XP +5,
material and stage unchanged, FailedBreakthroughs +1). The success demo
afterwards uses `timed_call` (safe there: a wrong-outcome return is a
FAILURE, which leaves stage and chance unchanged) and asserts XP
exactly, accounting for +5 XP per failed retry inside `timed_call`.
Steps 13–14 assert XP/reputation RELATIVELY (before/after deltas) for
the same reason, and the step-16 cultivation check asserts the CURRENT
stage name, so the whole tail of the journey survives a slipped
failure demo at any stage.

## 6. Results — run 4 (30 Nov 2026, 07:05:58–07:10:42 WIB)

98 passed / 0 failed / 0 skipped. Per-step evidence (heights are run-4
landing heights; tx hashes are base64 as printed by gnokey):

| Step | Result | Evidence |
|---|---|---|
| preflight | PASS | toolchain present; all 5 Phase-2 functions present in source at run time: `FightGuardian`, `ListPlayers`, `ListArtifacts`, `TopPlayers`, `RegisterSectTechnique`; `TopPlayers` has the paginated `(offset, limit)` signature |
| keys | PASS | Wren + Rowan created, keybase `/tmp/realmcraft-smoke/gnokey` |
| start gnodev | PASS | ready at height 3 after ~20s (deploy included); pid logged; RPC + web up |
| deploy check | PASS | all 10 packages render; `rules.MaxSpiritForStage(0)=50` |
| 1. create character | PASS | CreateCharacter accepted; `TotalPlayers()==1`; dashboard: Wren, Mortal, XP 0, HP 100/100, Spirit 50/50; starter materials spirit_herb x2, iron_ore x1; duplicate character rejected |
| 2. harvest | PASS | azure-river +2 herb (→x4); 10-block harvest cooldown enforced; stage gate enforced (celestial-trial needs Golden Core) |
| 3. cultivate x7 | PASS | +8 XP each; XP 56 (5-block cooldown honoured) |
| 4. breakthrough 0→1 | PASS | 100% chance; ascended to Body Tempering; XP 6, Spirit 60/60 |
| 5. harvest, craft Ember Blade | PASS | forgotten-mountain +1 stone; ashen-ruins +2 iron (total 3); craft returned artifact id 1; `TotalArtifacts()==1`; inventory: Ember Blade, Rare, Power 25, provenance |
| 6. learn technique, first quests | PASS | ninefold-temper L1; first-steps +50 XP; craftsmans-proof +200 XP; XP 256, Reputation 17; double quest claim rejected |
| 7. breakthrough 1→2 | PASS | 100% chance; ascended to Qi Gathering; XP 106, Spirit 90/90 |
| 8. craft plate + ring, equip | PASS | spirit-forest +1 beast_core; ashen-ruins +2 iron; forgotten-mountain stone x2; plate id 2, ring id 3; all three equipped; `CountEquipped()==3` |
| 9. level techniques, combat power | PASS | ninefold-temper → 3, void-step → 1; GuardianPower **126**, WinChance **36%** (40 stage + 25 blade + 15 plate + 6 ring + 30 + 10 techniques) |
| 10. FightGuardian — defeat | PASS | targeted heights 96/97, landed **96**, roll **46 ≥ 36** → defeat; HP 130/150 (−20); dashboard records the defeat |
| 11. FightGuardian — victory | PASS | 3x Cultivate (XP 130); targeted 114/115, landed **114**, roll **31 < 36** → victory; tx `+Q65v0XhvxNE2e4IUlSiQ8cMyZREjNT/sbUBrPQhB+I=`, gas 9,516,597; `ashen-guardian IsCompleted==true`; XP 280, HP 150/150, Reputation 27; second victory rejected; ashen-guardian cannot be claimed twice |
| 12. breakthrough 2→3 (fail then succeed) | PASS | 16x Cultivate (XP 408, Spirit 80); attempt 1 targeted height **218** (runlen 1), roll **91 ≥ 90** → failure; spirit 0/90, +5 XP insight (413), stage unchanged, `FailedBreakthroughs==1`; 16x Cultivate (XP 541, Spirit 80); attempt 2 targeted 314/315, landed **314**, ascended to Foundation Establishment; tx `I3NkISirGGPJNnTU/+be5VBlr3AjFq59UCdMjaQYdVg=`, gas 5,992,639; XP 141, Spirit 160/160 |
| 13. found sect, join, sect technique grant | PASS | CreateSect "Azure Sect" returned sect id 1 (100 XP → XP 41); Rowan created, `TotalPlayers()==2`, joined sect 1; direct learn fails on the **stage gate first** (stage check precedes registry check — see §8); grant of unregistered technique rejected; `RegisterSectTechnique azure-dragon` accepted (leader only); `IsRegistered(1, azure-dragon)==true`; grant accepted; Rowan learned azure-dragon L1 via grant (grant bypasses stage); direct learn still fails on the stage gate, not the registry gate |
| 14. sect oath quest | PASS | sect-oath +80 XP; final Wren XP 121, Reputation 32; sect reputation +5; sects list shows "Azure Sect (2 members)"; detail `sects/1` shows "Oathsworn", "Achievements: 1" |
| 15. paginated lists | PASS | `ListPlayers(0,1)=[Wren]`, `(1,1)=[Rowan]`, `(5,10)=[]`, total 2; `TopPlayers(0,1)=[Wren]`, `(1,1)=[Rowan]`; `ListArtifacts(0,2)=[Ember Blade, …]`, `(2,2)=[Ring of Flowing Qi]`, total 3; `ListPlayers(0,0)` rejected (limit must be > 0) |
| 16. leaderboard + Render | PASS | leaderboard renders both players; techniques page lists learned techniques; cultivation page shows "Foundation Establishment"; world artifacts route shows "Artifacts forged: 3"; artifacts realm home lists all three forged artifacts; quests route lists the quests; unknown path renders the "mists shift" page |

### Final on-chain state (Wren, run 4)

Stage Foundation Establishment, XP 121, Spirit 160/160, HP 150/150,
Reputation 32, sect 1 (Azure Sect) reputation 5, 3 artifacts equipped
(Ember Blade / Mountain Heart Plate / Ring of Flowing Qi), techniques
ninefold-temper 3, void-step 1; guardian record 2 attempts, 1 victory,
1 defeat; breakthroughs 3, failed breakthroughs 1. Rowan: Mortal, XP 0,
sect 1 member, azure-dragon L1.

## 6b. Results — run 7 (30 Nov 2026, 07:42:32–08:00:20 WIB)

96 passed / 0 failed / 0 skipped, exit 0. Steps 1–11 are identical to
run 4 (same deterministic checks, same values: GuardianPower 126,
WinChance 36%, victory XP 280 / HP 150/150 / Reputation 27). What
differs is the adaptive step 12 and its downstream relative assertions:

| Step | Result | Evidence |
|---|---|---|
| 12. breakthrough — failure, then success (adaptive stage) | PASS | Round 1 at Qi Gathering: ground to XP 408, Spirit 80, spirit_stone x2; targeted height **287** (runlen 1, want roll ≥ 90), landed on a **SUCCESS** (block slip) — Wren advanced to Foundation Establishment; loop re-targeted round 2. Round 2 at Foundation: 124x Cultivate to XP 1000 (Spirit 160/160 after renewal), harvested forgotten-mountain (spirit_stone 2/2); targeted height **1050** (want roll ≥ 80, attempts 3), roll ≥ 80 → **failure**; spirit 160 → 10, +5 XP insight (1000 → 1005), material kept, stage unchanged, `FailedBreakthroughs==1`. Success demo: 28x Cultivate to restore spirit (XP 1229); timed win, roll < 80 → ascended to **Golden Core**; XP 1229 → 229 (cost 1000, +5 x0 failed retries), Spirit renewed to full |
| 13. found sect, join, sect technique grant | PASS | CreateSect "Azure Sect" returned sect id 1 (XP 229 → 129, relative check); Rowan created, `TotalPlayers()==2`, joined sect 1; direct learn fails on the **stage gate first**; grant of unregistered crimson-oath rejected ("Crimson Oath Guard is not registered to sect #1"); `RegisterSectTechnique azure-dragon` accepted; `IsRegistered(1, azure-dragon)==true`; grant accepted; Rowan learned azure-dragon L1 via grant |
| 14. sect oath quest | PASS | sect-oath +80 XP; final Wren XP 209, Reputation 32 (relative checks); sect reputation +5; sects list + detail page as in run 4 |
| 15. paginated lists | PASS | same page checks as run 4, all green |
| 16. leaderboard + Render | PASS | same render checks as run 4, except the cultivation page now asserts the CURRENT stage — "Golden Core" |

### Final on-chain state (Wren, run 7)

Stage **Golden Core**, XP 209, Spirit full (260/260, the Golden Core
cap), HP 150/150, Reputation 32, sect 1 (Azure Sect) reputation 5,
3 artifacts equipped, techniques ninefold-temper 3, void-step 1;
guardian record 2 attempts, 1 victory, 1 defeat; breakthroughs 4,
failed breakthroughs 1. Rowan: Mortal, XP 0, sect 1 member,
azure-dragon L1. Last tx height observed: 1235.

## 7. Run history (what each run taught)

- **Run 1** (06:42 WIB): FAILED — script bug, not a realm bug: no
  `-empty-blocks`, so height stalled (~1 block per 120s); cascade of
  cooldown/XP failures. Every realm behaviour observed was correct.
- **Run 2** (06:52–06:56 WIB): 56 passed / 41 failed. Script bugs only:
  `ensure_key` log output polluted the captured address (stdout must carry
  only the address); `page_check` used backing-array capacity instead of
  the slice `Length`; wrong assumption about `LearnTechnique` check order;
  sects list render shows only the achievement count. No realm bugs.
- **Run 3** (06:58–07:04 WIB): 86 passed / 11 failed. The 90% failure
  attempt found no 2-block lose-run (see §5); the remaining failures were
  cascades (missing +5 insight XP) plus stage-name, slice-`Offset`, and
  render-check fixes.
- **Run 4** (07:05:58–07:10:42 WIB): **98 passed / 0 failed / 0 skipped,
  exit 0.** Fixes landed: runlen-1 failure targeting, `Offset`-aware page
  slicing, "Foundation Establishment" name, sects/artifacts render checks.
- **Run 5** (30 Nov 2026 ~07:21–07:27 WIB): **80 passed / 18 failed,
  exit 1.** Script bug, not a realm bug: the timed 90% failure attempt
  (step 12, target height 305) slipped one block and LANDED ON A SUCCESS,
  advancing Wren to stage 3; the script's retry re-attempted the stage-2
  failure demo against impossible requirements (stage 3 needs 1000 XP,
  Wren had 8) and the cascade took steps 12–14 (CreateSect failed on
  insufficient XP, sect-oath failed on no membership). The game behaved
  correctly throughout — a breakthrough at a height with roll < 90
  legitimately succeeds. Log: `/tmp/p2-smoke.log` (lost to the later
  runtime restart; the 80/18 count and cascade are recorded in
  `TEST_LOG.md`).
- **Run 6** (30 Nov 2026 07:33:19–~07:40:44 WIB): KILLED BY A RUNTIME
  RESTART (SIGTERM at ~7.4 min in; VM uptime was 2 min when checked at
  07:42:13, `/tmp` wiped including the run dir and log). Not a script or
  realm failure: 59 passed / 0 failed when killed, and the adaptive fix
  PROVED itself live — round 1 slipped exactly like run 5 (target height
  412, landed on a success, Wren advanced to Foundation Establishment)
  and the loop logged it and re-targeted round 2 at the new stage instead
  of cascading. Evidence: the console output delivered to the coordinator
  (59 PASS / 0 FAIL at 07:38:40, slip logged 07:40:31, round 2 started
  07:40:32); no log file survived the restart.
- **Run 7** (30 Nov 2026 07:42:32–08:00:20 WIB): **96 passed / 0 failed /
  0 skipped, exit 0.** Full green on the adaptive script. Round 1 slipped
  AGAIN (target height 287, landed on a success) and round 2 carried the
  failure demo at Foundation Establishment (see §6). 96 vs run 4's 98 is
  fewer granular `ok` calls in step 12 (grind/material steps log instead
  of passing checks), not missing coverage. Logs now persist under
  `~/workspace/realmcraft/.smoke-runs/` (run dir
  `run-20261130-0745`, console `rerun-20261130-0745.log`) so a restart
  cannot wipe the evidence again.
- **Run 8** (Phase 3, 30 Nov 2026 08:50:35–08:55:22 WIB): **96 passed / 0
  failed / 0 skipped, exit 0.** Re-run on the frozen verified HEAD
  `6ad363c`. Failure demo landed at round 1 (Qi Gathering, target
  height 254, roll >= 90). Evidence: `.smoke-runs/run-phase3.log` +
  `run-20261130-085035/`.
- **Run 9** (Phase 3, 30 Nov 2026 08:57:57–09:02:57 WIB): **96 passed / 0
  failed / 0 skipped, exit 0.** Re-run on the final Phase-3 HEAD
  `f8400bb`, covering the new `leaderboard/<offset>` Render route
  (step 16). Failure demo landed at round 1 (target height 243, roll
  >= 90; spirit 80 -> 0, +5 XP insight, material kept); success demo
  advanced Wren to Foundation Establishment (XP 541 -> 141). Final
  Wren: Foundation Establishment, XP 121, Reputation 32. Evidence:
  `.smoke-runs/run-phase3-final.log` + `run-20261130-085757/`.

## 8. Notes for the coordinator (no blockers)

All Phase-2 additions named in the task are present and exercised on-chain:
`quests.FightGuardian`, paginated `ListPlayers`/`ListArtifacts`/`TopPlayers
(offset, limit)`, per-sect technique registry (`RegisterSectTechnique`,
`IsRegistered`, `GrantSectTechnique`, `RevokeSectTechnique`). Differences
from `docs/CONTRACTS.md` worth knowing (all are script-side adjustments,
not failures):

- `TopPlayers` is paginated `(offset, limit)` in the code, not `TopPlayers(n
  int)` as written in CONTRACTS.md. Same for `ListPlayers`/`ListArtifacts`.
- Stage 3's display name is **"Foundation Establishment"**
  (`p/game_types/types.gno:45`), not "Foundation" as in the CONTRACTS
  shorthand.
- `LearnTechnique` checks in order: MaxLevel → **stage** → prereq →
  **sect registry**. A Mortal player fails a sect technique on the stage
  gate before ever reaching the registry check, so the registry gate can
  only be observed via the (stage-independent) grant path — which the
  script does.
- Sects list render shows no achievement names — only "Achievements: N" on
  the detail page `sects/<id>` (names listed there).
- World `artifacts` route shows only the forged count + links; artifact
  names live on the artifacts realm home and the player inventory page.
- `GrantTechnique` does not check MinStage (grant bypasses stage) — by
  design, exercised by Rowan learning azure-dragon as a Mortal.

## 9. Re-running

```sh
cd /home/hatch/workspace/realmcraft
./scripts/smoke-gnodev.sh            # full run, ~5 min, kills its chain on exit
./scripts/smoke-gnodev.sh --keep     # reuse the scratch keybase
./scripts/smoke-gnodev.sh --force    # pkill a stale gnodev on our ports first
./scripts/smoke-gnodev.sh --build-gnodev   # build gnodev if missing
SMOKE_RPC_PORT=26658 SMOKE_WEB_PORT=8889 ./scripts/smoke-gnodev.sh  # alt ports
```

Exit 0 iff every check passes; any FAIL prints a per-step PASS/FAIL
summary and exits 1. The chain is in-memory and per-run, so re-runs are
independent (fresh keys, fresh addresses, fresh heights). Expected
wall time ~5 minutes at ~1 block/s with `-empty-blocks` when the
failure demo lands first try at stage 2; ~18 minutes when it slips and
the adaptive loop re-demos at stage 3 (the 124-cultivate grind to
1000 XP dominates). To keep the evidence across a runtime restart,
pass a workspace run dir: `SMOKE_RUN_DIR=~/workspace/realmcraft/.smoke-runs/run-<ts>
./scripts/smoke-gnodev.sh` (the default `/tmp/realmcraft-smoke/` is
wiped by a restart — run 6's log was lost that way).
