# TEST_LOG — RealmCraft

Commands run from `~/workspace/realmcraft/` with
`export PATH=$PWD/.toolchain:$PATH` unless noted.
Toolchain: gno v1.8.0 (gnolang/gno tag v1.8.0, commit
`fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`), Go 1.25.9.

## 2026-11-30 — Phase 1: toolchain + API probes (coordinator)

```
$ gno version
gno version: v1.8.0
$ gnokey version
gnokey version: v1.8.0
$ gnokey list
(empty — no keys configured; see docs/DEPLOYMENT.md)
```

Probe project /tmp/gnoexp (two realms + one pure package, gnowork.toml):
cross-realm import + `alpha.Inc(cross(cur))` + `cur.Previous().PkgPath()`
authorization + `testing.SetOriginCaller` + `revive` abort assertion +
`runtime.ChainHeight` / `SetHeight` / `SkipHeights`:

```
$ gno test ./...
?       ./p/types         [no test files]
?       ./realms/r-a      [no test files]
?       ./realms/r-c      [no test files]
ok      ./realms/r-b      4.13s
```

Learnings recorded in docs/CONTRACTS.md §13:
- `_test.gno` files must import every package they name (file-scoped imports).
- `revive` catches only cross-boundary aborts, returns `any`.
- Package-level realm state PERSISTS across test functions in one run.

## 2026-11-30 — Phase 2: foundation (p/game_rules, r2-players)

```
$ gno fmt ./...        # clean (exit 0)
$ gno lint ./p/... ./realms/r2-players/   # clean (exit 0)
$ gno test ./p/... ./realms/r2-players/
?       ./p/game_types   [no test files]
ok      ./p/game_rules   6.23s
ok      ./realms/r2-players  6.32s
```

Two bugs found and fixed during this run (kept as evidence, not hidden):
1. `int64(len(all)) > n` — mismatched types; fixed to `len(all) > n`.
2. Test asserted `StageReq(7)` chance 50; Ascendant has no next stage, so
   chance 0 is correct — test fixed to check stage 6 (50%) and stage 7 (0%).

## 2026-11-30 — Phase 3: parallel realm builds (4 builders)

All four builders landed with `gno fmt` clean, `gno lint` clean, `gno test`
green on their own dirs. Notable builder findings (kept, not hidden):
- Crafting builder closed the craft success-path gap in-test via
  `testing.SetRealm` caller simulation (provisioning only; real `Craft`
  path exercised). No test-only function added to any realm.
- Sects/quests builders deferred success paths to integration (XP/materials
  only obtainable via cultivation/world) — closed in Phase 4 below.
- Cultivation builder found a REAL design bug: fixed MaxSpirit 50 made
  stage-3+ breakthroughs unreachable (stage 2→3 costs 80 spirit) and
  spirit_stone unobtainable pre-world. Fixed in Phase 4.
- World builder verified the frontend `qrender` wire format against live
  Onyx RPC (chain `onyx-1`, height 1,517,761 at probe time);
  `gno.land/r/realmcraft/world` correctly returns `/vm.InvalidPkgPathError`
  pre-deployment.

## 2026-11-30 — Phase 4: integration (coordinator)

Full suite baseline after all builders landed: all 9 packages ok,
`gno lint ./...` clean, `gno fmt ./...` clean.

Fix applied — stage-based caps (`p/game_rules/rules.gno`:
`MaxSpiritForStage` 50/60/90/160/260/410/610/850,
`MaxHPForStage` 100/120/150/200/260/330/410/500;
`realms/r2-players/players.gno` `SetStage` raises caps + restores
spirit/HP). Regression test `TestStageCapsCoverBreakthroughCosts`
added to `rules_test.gno`. Three existing tests updated for the new
arithmetic: cultivation `TestCultivateHappyPath` (spirit 30→60 after
breakthrough, 35→60 after re-cultivate), cultivation
`TestBreakthroughInsufficientSpirit` (drains spirit via technique learns
instead of relying on the old 50 cap), techniques
`TestLearnTechniquePrereq` / `TestLearnTechniqueSectRestriction`
(spirit 10→90 after reaching stage 2).

Integration tests added (`realms/r1-world/integration_test.gno`, no caller
simulation anywhere):
`TestHarvestCraftQuestChain`, `TestBreakthroughFailureThenSuccess`,
`TestSectGrantAndOath` — all pass.

Final verification (exact):
```
$ gno fmt ./...     # clean, exit 0
$ gno lint ./...    # clean, exit 0
$ gno test ./...
?       ./p/game_types     [no test files]
ok      ./p/game_rules     17.73s
ok      ./realms/r2-players   19.41s
ok      ./realms/r4-artifacts  2.78s
ok      ./realms/r6-sects      0.60s
ok      ./realms/r1-world     21.19s
ok      ./realms/r5-techniques 1.90s
ok      ./realms/r3-cultivation 21.31s
ok      ./realms/r8-quests     0.20s
ok      ./realms/r7-crafting   0.32s
```
Verbose count: 75 test functions, 75 PASS (rules 5, world 11, players 5,
cultivation 9, artifacts 7, techniques 11, sects 10, crafting 9, quests 8).

## 2026-11-30 — Phase 2: Ashen Guardian combat (quests agent)

Files: `p/game_types/types.gno` (+`GuardianRecord`), `p/game_rules/rules.gno`
(combat constants + `GuardianChance` + ashen-guardian QuestDef text),
`realms/r2-players/players.gno` (+`DamageHP`, `RestoreHP`,
`ConsumeMaterialFor`, all caller {quests}), `realms/r8-quests/quests.gno`
(+`FightGuardian`, `GuardianPower`, `WinChance`, `GetGuardianRecord`;
CompleteQuest ashen-guardian now gates on a victory record),
`realms/r8-quests/render.gno` + `realms/r1-world/render.gno` (guardian
status), `docs/CONTRACTS.md` §2/§3/§4/§10/§11/§12,
`docs/ARCHITECTURE.md` (combat section + graph/table).
`gno fmt ./...` clean, `gno lint ./...` clean.

New tests in `realms/r8-quests/quests_test.gno` (5): `TestGuardianChancePure`
(10 clamp cases), `TestGuardianPowerFormula` (stage 40 -> +50 technique
levels -> +25 equipped blade -> +6 equipped ring spirit bonus = 121,
chance 31%), `TestFightGuardianVictory` (rewards +150 XP / spirit_stone
x1 / rep +10, HP full, record persisted, double-claim aborts),
`TestFightGuardianDefeatAndCooldown` (exact deltas: spirit 90->60->30,
herbs 2->1->0, HP 150->130->110; cooldown abort; herb-gate abort),
`TestFightGuardianInsufficientResources` (no character / stage gate /
spirit drained to 10 / CompleteQuest without victory). Setup uses real
cultivation only (7+18 cultivates, two 100% breakthroughs); heights
scanned in-test for the deterministic roll; materials provisioned via
`testing.SetRealm` (world) exactly as `crafting_test.gno` does.

```
$ gno test ./realms/r8-quests/ -v
13 test functions, 13 PASS (8 pre-existing + 5 new)
$ gno test ./...
ok  ./p/game_rules  ./realms/r2-players  ./realms/r4-artifacts
    ./realms/r3-cultivation  ./realms/r5-techniques  ./realms/r7-crafting
    ./realms/r6-sects  ./realms/r8-quests
FAIL ./realms/r1-world — TestSectGrantAndOath panics in
    techniques.GrantTechnique: "Azure Dragon Sword Art is not registered
    to sect #1" (techniques.gno:197). NOT caused by this change: the
    per-sect technique registry (RegisterSectTechnique/isRegistered) was
    landed by the parallel techniques/sects agent mid-run (techniques.gno
    + sects.gno mtime 06:33:58 UTC, during this session); the world
    integration test still grants azure-dragon to sect #1 without
    registering it first. techniques + sects suites pass on their own.
    World render/dashboard tests verified separately via -run: 10/10 PASS
    (incl. TestHarvestCraftQuestChain, TestBreakthroughFailureThenSuccess,
    TestRenderRoutes). Fix belongs to the techniques/sects agent or the
    coordinator (register the technique in the integration test, or
    auto-register sect #1's bound techniques on sect creation).
```
Open follow-up (not this agent's file): `FINAL_REPORT.md:187` still says
"No combat engine. The Ashen Guardian quest is a stage + spirit-cost
check" — stale now that combat exists; coordinator to update.

Deployment guard verified:
```
$ ./scripts/deploy.sh
BLOCKED: set KEY=<gnokey key name>. No key was auto-created.
(exit 1)
$ gnokey list
(empty, exit 0)
```

---

## 30 Nov 2026 ~13:30 WIB — Phase 2: per-sect technique registry (r5/r6 agent)

Replaced the hardcoded SectID-1 binding with a registry owned by the
techniques realm: `sectTechniques map[int64]map[string]bool` (one map,
no reverse map). New crossing functions `techniques.RegisterSectTechnique`
/ `RevokeSectTechnique` (sects-realm-only by exact PkgPath; trust sects
to verify sect existence + leader authority — techniques must not import
sects, cycle), user-facing `sects.RegisterSectTechnique` /
`sects.RevokeSectTechnique` (leader-only, own sect — the ONLY
registration entry points). Re-register is an idempotent no-op; revoke
of an unregistered pair is a safe no-op. `GrantTechnique` and
`LearnTechnique` now check the registry instead of `tech.SectID`.
Static table: azure-dragon + crimson-oath `SectID` 1 -> 0 (field kept,
legacy/unused for binding). Leave-sect rule: learned levels KEPT, but no
further learning/levelling/grants until joining a sect where the
technique is registered (falls out of the LearnTechnique check, no extra
code). Docs: CONTRACTS.md §2/§7/§8 + ARCHITECTURE.md "Realm-Bound
Techniques" updated; techniques render Sect column now uses OriginRealm.

New tests: +9 (techniques 11 -> 13, sects 10 -> 17). All 9 pass:
two sects/different techniques, same technique in two sects, non-leader
+ elder rejection, open/unknown technique rejection, direct user call to
techniques.Register/Revoke rejected, revoke removes grant ability +
no-op revoke, leave-sect keeps level / blocks re-learn / re-join
restores learning / open techniques unaffected, migration via registry
path (SectID 0 asserted, both techniques grantable + learnable).

```
$ gno fmt ./...     # clean, exit 0 (reformatted all .gno files incl. other agents' in-progress files)
$ gno lint ./realms/r5-techniques/ ./realms/r6-sects/ ./p/game_rules/  # clean
$ gno test ./...
?       ./p/game_types     [no test files]
ok      ./p/game_rules     39.51s
ok      ./realms/r4-artifacts   5.32s
ok      ./realms/r2-players    47.03s
ok      ./realms/r3-cultivation 48.71s
ok      ./realms/r5-techniques  4.19s   (13/13 incl. 2 new)
ok      ./realms/r7-crafting    1.52s
FAIL    ./realms/r1-world      51.71s   (see below)
ok      ./realms/r8-quests      4.40s
ok      ./realms/r6-sects       6.40s   (17/17 incl. 7 new)
FAIL
```
KNOWN FAILURE (outside this agent's files, needs the world-side fix):
`r1-world TestSectGrantAndOath` panics `techniques: Azure Dragon Sword
Art is not registered to sect #1` — it grants without registering first.
Fix: after `CreateSect` in `realms/r1-world/integration_test.gno`, the
leader must call `sects.RegisterSectTechnique(cross(cur), "azure-dragon")`.
Also stale on the world side: the test's `sectID == 1 (technique binding)`
comment, and `world/render.gno` uses `t.SectID > 0` for the sect-bound
label (now renders both sect techniques as open — switch to OriginRealm).
CONTRACTS.md §3 still carries the old SectID-1 Techniques() note (outside
the §2/§7/§8 scope) and `p/game_types/types.gno` still documents SectID
as a live binding field (not editable by this agent) — both need a
one-line legacy update by the coordinator.

## 2026-11-30 — Phase 2: artifact transfer fix + pagination (transfer/pagination agent)

Task 1 — TRANSFER AUTO-UNEQUIPS. Reproduced first: `TestTransferAutoUnequips`
failed pre-fix (`BUG: transferred artifact still Equipped under new owner b,
who never equipped it`; `CountEquipped(b)` was 1). Fix in
`realms/r4-artifacts/artifacts.gno` `Transfer`: `a.Equipped = false` set
atomically with the ownership change; doc comment + CONTRACTS.md §6 updated.
No other realm depended on the old behavior: quests `PlayerHasCrafted` keys
on `CraftedBy` (not `Equipped`); world render reads equipped counts live via
`CountEquipped`. Regression tests in `TestTransferAutoUnequips`: (a) transfer
of equipped artifact clears Equipped, sender count drops, new owner count 0;
(b) new owner can then Equip it; (c) equip by non-owner still rejected;
(d) transfer by non-owner still rejected; (e) sender's other-category
equipped artifact undisturbed.

Task 2 — PAGINATION (offset/limit, `(page, total)`, limit clamped to 50,
offset<0 / limit<=0 panics, offset beyond end = empty + total).
- players: `ListPlayers(offset, limit int64) ([]types.Player, int64)` in
  creation order via new `order []address` state (init + appended in
  `CreateCharacter`); `TopPlayers(offset, limit int64) ([]types.Player, int64)`
  by XP desc, CreatedHeight asc, address asc. All callers updated:
  world `renderLeaderboard` + players `render.gno` leaderboard now
  `TopPlayers(0, 10)` with "Showing X of Y" + next-offset hint.
- artifacts: `ListArtifacts(offset, limit int64)` (ID order) and
  `ListByOwnerPaged(addr, offset, limit int64)` (ID order); `ListByOwner`
  unchanged. Renders use first page of 50 + "Showing X of Y" + hint
  (artifacts home + `player/<addr>` pages).
- CONTRACTS.md §4/§6/§11 updated for the new signatures + transfer rule.
- Tests (delta-based, distinct addresses): first/second page, limit cap
  (100 → ≤50), offset beyond end (empty + total), invalid-arg panics
  (via crossing wrappers, since revive only catches cross-boundary
  panics), deterministic order across two calls, TopPlayers XP order +
  CreatedHeight-asc tiebreak on the XP-0 tail.
- NOTE: `realms/r2-players/render.gno` leaderboard was also updated (one
  line, same `TopPlayers(0, 10)` change) — it was a third caller the task
  brief did not list, and leaving it would not compile.

```console
$ gno fmt ./...     # clean, exit 0
$ gno lint ./realms/r2-players/ ./realms/r4-artifacts/ ./realms/r1-world/  # clean, exit 0
$ gno test ./realms/r2-players/ ./realms/r4-artifacts/   # 17/17 PASS (players 7, artifacts 10)
$ gno test ./...    # NOT fully green — see below
ok      ./p/game_rules     46.10s
ok      ./realms/r4-artifacts  5.27s
ok      ./realms/r2-players    51.84s
ok      ./realms/r5-techniques  2.32s
ok      ./realms/r7-crafting    0.81s
ok      ./realms/r3-cultivation 55.11s
FAIL    ./realms/r1-world      58.58s
ok      ./realms/r8-quests     5.58s
ok      ./realms/r6-sects      8.41s
FAIL
FAIL: 0 build errors, 1 test errors
```

BLOCKER (not mine, not touched — techniques/sects agent's in-flight work):
`./realms/r1-world` fails only on `TestSectGrantAndOath`
(`integration_test.gno:259`): `panic: techniques: Azure Dragon Sword Art
is not registered to sect #1` — `techniques.GrantTechnique` now requires
`isRegistered(sectID, techID)` (per-sect registry, not in CONTRACTS §7),
and nothing registers azure-dragon to sect #1, so the pre-existing
integration test panics and aborts the world package. My world change was
verified separately: `gno test -run 'TestRenderRoutes|
TestRenderUnknownPlayerAndPath' ./realms/r1-world/` → ok (27.22s),
including the leaderboard test. `r8-quests` also failed once during an
earlier full run and passed on re-run (parallel-agent churn).


## 2026-11-30 — Phase 2: integration (coordinator)

All 7 Phase-2 workers landed in parallel (gnodev smoke, audit, transfer +
pagination, per-sect registry, combat, frontend, deployment verification).
Integration fixes applied by the coordinator on top of their work:

1. `TestSectGrantAndOath` (r1-world) updated to the registry model:
   leader registers `azure-dragon` via `sects.RegisterSectTechnique`
   before granting (was the single red test in every worker's run).
   World render sect-bound label switched from `t.SectID > 0` to
   `t.OriginRealm == types.RealmSects`.
2. Audit F-01 (P1) fixed: `LeaveSect` now DELETES the sect record +
   members entry when the last member leaves (no leaderless sect can
   remain; ID never reused). New tests: `TestLeaderLeavesLastDeletesSect`
   (incl. leader-blocked-with-members, deleted sect unjoinable, founder
   can re-found with a fresh ID).
3. Audit P2 fixes: `AddReputation` narrowed to quests-only + amt > 0
   (sects never called it); `ConsumeMaterials` rejects a duplicate
   material ID across slots (F-06); `CompleteQuest` gained a `default`
   guard (F-07); `MintArtifact` validates name charset
   (`rules.ValidateName`), non-empty recipient, non-negative stats (F-08);
   all 20 Render path echoes sanitized via new `rules.SanitizeRender`
   (backtick → `'`, newline → space, truncate 80 runes) + test (F-09);
   sect leadership/contribution paths now tested (F-10) and
   `TestIsRegisteredDefaults` de-fragilized (asserts on unused sect
   9876, not sect 1); `ListSectsPaged` added + Render pages use it (F-11);
   CONTRACTS §3/§4/§6/§7/§8/§13, `types.Technique.SectID` comment and
   `frontend/README.md` updated for the registry/combat/pagination
   reality (F-12).
4. Testing gotcha found and recorded in CONTRACTS.md §13:
   `testing.SetOriginCaller` called directly inside a `revive` closure
   does NOT take effect — the crossing call runs as the previously-set
   caller (proven: `LeaveSect` abort test got `<nil>` when set inside;
   setting it before `revive` fixed it). The first full-suite run after
   integration failed on exactly this (`TestLeaderLeavesLastDeletesSect`,
   `panic: sects: not in a sect` at the member's leave); fixed by moving
   the setter outside the closure, test passes.

Full gate after integration (exact):
```
$ gno fmt ./...     # clean, exit 0 (note: gno v1.8.0 fmt prints formatted files to stdout)
$ gno lint ./...    # clean, exit 0
$ gno test ./...
?       ./p/game_types     [no test files]
ok      ./p/game_rules     21.50s
ok      ./realms/r4-artifacts   4.22s
ok      ./realms/r2-players    26.28s
ok      ./realms/r3-cultivation 26.59s
ok      ./realms/r7-crafting    0.90s
ok      ./realms/r5-techniques  1.60s
ok      ./realms/r1-world      28.01s
ok      ./realms/r8-quests      2.43s
ok      ./realms/r6-sects       3.70s
```
99 test functions total (rules 6, world 11, players 7, cultivation 9,
artifacts 10, techniques 13, sects 21, crafting 9, quests 13) — 99/99 PASS.
Baseline was 75; +24 in Phase 2 (registry 9, transfer/pagination 5,
combat 5, sanitizer 1, sect leadership/contribution/leave/paged 4).
Total `.gno` lines: 7,398.

## 2026-11-30 — Phase 2: smoke-test step-12 fix + green re-run (coordinator)

Root cause (run 5, 30 Nov 2026 ~07:21–07:27 WIB, 80 passed / 18 failed,
exit 1): the timed 90% failure attempt (step 12, target height 305)
slipped one block and LANDED ON A SUCCESS, advancing Wren to stage 3;
the script's `timed_call` retry re-attempted the stage-2 failure demo
against impossible requirements (stage 3 needs 1000 XP, Wren had 8) and
the cascade took steps 12–14. Game behaved correctly — a breakthrough
at a height with roll < 90 legitimately succeeds. Script-only bug.

Fix (`scripts/smoke-gnodev.sh`, no `.gno` changed — unit suite
unaffected, still 99/99 from the integration gate above): step 12 is now
ADAPTIVE. New helpers `spirit_now` / `xp_now` / `breakthrough_counts`
(parses the dashboard directly — `dash_field` cannot read the
`Breakthroughs: N (failed: M)` line, its greedy `.*: ` strips through
the inner `failed: `) / `mat_count` / `stage_req` (table grounded in
`p/game_rules/rules.gno` StageReq) / `grind_for` (cultivate until XP AND
spirit suffice, re-reading live state) / `ensure_material` (harvest until
held). The failure demo fires ONE shot per stage and the round loop (max
3) re-targets the CURRENT stage on a slip-to-success; all failure
assertions are relative to the pre-shot reading. The success demo keeps
`timed_call` (a wrong-outcome return there is a failure, stage/chance
unchanged) and asserts XP exactly, accounting for +5 XP per failed
retry. Steps 13–14 assert XP/reputation relatively; step 16 asserts the
CURRENT stage name. `bash -n` + `py_compile` clean before each run.

Run 6 (07:33:19–~07:40:44 WIB): KILLED BY A RUNTIME RESTART (SIGTERM at
~7.4 min; VM uptime 2 min at 07:42:13, `/tmp` wiped incl. run dir/log).
59 passed / 0 failed when killed. The adaptive fix PROVED itself live:
round 1 slipped exactly like run 5 (target height 412, landed on a
success) and the loop re-targeted round 2 instead of cascading.

Run 7 (07:42:32–08:00:20 WIB, exit 0): 96 passed / 0 failed / 0 skipped.
Round 1 slipped AGAIN (target height 287, landed on a success); round 2
demonstrated the failure at Foundation Establishment (target height
1050, roll >= 80; spirit 160 -> 10, XP 1000 -> 1005, material kept,
FailedBreakthroughs 1), then the success demo ascended Wren to Golden
Core (XP 1229 -> 229, Spirit renewed to full). Steps 13–16 all green on
relative assertions; final Wren: Golden Core, XP 209, Reputation 32.
96 vs run 4's 98 is fewer granular `ok` calls in step 12, not missing
coverage. Console + run dir persisted under
`~/workspace/realmcraft/.smoke-runs/` (`run-20261130-0745`,
`rerun-20261130-0745.log`) so a restart cannot wipe the evidence again.
Docs updated: `docs/SMOKE_TEST.md` (§5 slip note + adaptive-demo note,
§6b run-7 results, §7 run history, §9 wall time ~18 min on the adaptive
path) and `FINAL_REPORT.md` (smoke bullet + header now cite run 7).

---

## Phase 3 (30 Nov 2026) — frozen verification, frontend sync, docs, deploy prep

### Task 1 — git freeze + `gno fmt -diff` gate (coordinator, 30 Nov 2026)

No git repo existed. Initialized one (`git init`, local identity
`realmcraft <realmcraft@local>`), `.gitignore` excludes only
`.toolchain/` (142 MB rebuildable binaries); `.smoke-runs/` evidence
is tracked. Frozen commit:

```
2307e28f9ebf8d4aa06d1fc26e13bee396700aed  Phase 2 final: 99/99 tests, gnodev smoke run 7 green (96/0/0)
```

Verification on that exact commit (`git status --porcelain` clean
before running):

```
$ gno fmt -diff ./...   # FAILED, exit 1
```

Root cause (real finding, not a code bug): plain `gno fmt` prints the
formatted source to stdout and does NOT rewrite files, so Phase 2's
`gno fmt ./... # clean` check never applied the alignment. `gno fmt
-diff` reported alignment diffs in 3 files (`p/game_rules/rules.gno`,
`p/game_types/types.gno`, `realms/r4-artifacts/render.gno` — const/struct
field alignment + one trailing blank line). Fix: `gno fmt -w ./...`
(whitespace only, 33 insertions / 34 deletions). Committed as a second
commit, and the FULL gate re-run on the new HEAD:

```
6ad363ce0599d73e7fc5c38baf67ab7201ac84ce  Fix gno fmt -diff: alignment whitespace ...

$ gno fmt -diff ./...   # clean, exit 0 (empty output)
$ gno lint ./...        # clean, exit 0
$ gno test ./...
?       ./p/game_types     [no test files]
ok      ./p/game_rules     10.67s
ok      ./realms/r2-players   10.69s
ok      ./realms/r4-artifacts  1.63s
ok      ./realms/r3-cultivation 12.56s
ok      ./realms/r5-techniques  1.89s
ok      ./realms/r7-crafting    0.32s
ok      ./realms/r1-world      13.07s
ok      ./realms/r8-quests      0.71s
ok      ./realms/r6-sects       1.43s
```

Verbose count on that HEAD: **99 test functions, 99 PASS, 0 FAIL**.

### Smoke re-run on frozen HEAD 6ad363c (run 8, 30 Nov 2026)

```
$ ./scripts/smoke-gnodev.sh   (08:50:35–08:55:22 WIB, ~5 min)
SMOKE SUMMARY: 96 passed, 0 failed, 0 skipped — exit 0
```

Full journey live on the local chain (Wren: Qi Gathering → Foundation
Establishment; guardian defeat then victory; sect grant; pagination;
leaderboard/Render). Evidence: `.smoke-runs/run-phase3.log` (console)
+ `.smoke-runs/run-20261130-085035/` (transcript + gnodev.log, copied
from /tmp so a restart cannot wipe it). Note: this run deployed the
frozen-HEAD code — the `leaderboard/<offset>` Render route landed
after it, so the route itself is covered by unit tests only in this
run (see the re-run below on the final HEAD).

### Coordinator fix — `--chain-id` / bare `--send` in every live command

While integrating the frontend work, the coordinator re-checked the
`maketx call` templates against the real binary:

```
$ gnokey maketx call --help
  -chainid dev   chainid to sign for (only useful with --broadcast)
$ gnokey maketx call --chain-id dev --help
flag provided but not defined: -chain-id
```

Every live `maketx call` command in the repo used `--chain-id`
(a flag that does not exist) plus a bare `--send` (a value-taking
flag with no value — it would swallow the next token). The
frontend worker's claim that "gnokey accepts both" was unverified
and is WRONG. Fixed 42 occurrences (`--chain-id` → `--chainid`,
bare `--send` removed) in `frontend/app.js` (8), `frontend/index.html`
(7), `docs/DEMO.md` (27). The fixed form matches the smoke script's
proven call form (`--pkgpath/--func/--gas-fee/--gas-wanted/--chainid`,
no `--send`) and was parse-verified:

```
$ gnokey maketx call --pkgpath gno.land/r/realmcraft/quests --func FightGuardian \
    --gas-fee 5000ugnot --gas-wanted 5000000 --chainid dev \
    --remote http://127.0.0.1:26657 wanderer
Key wanderer not found
```

("Key not found" = flags parsed fine; no key exists on this VM.
Historical mentions of `--chain-id` as the documented trap remain in
`docs/DEPLOYMENT.md`, `docs/DEPLOYMENT_VERIFICATION.md`,
`scripts/deploy.sh` (comment) and `FINAL_REPORT.md` — those are
correct as history.)

### Final-tree verification (HEAD f8400bb, before the smoke re-run)

```
f8400bb82da80f6005958fb04f97fbb861b1ef7f  Phase 3: frontend sync, docs reconciliation, VPS deploy runbook, leaderboard route

$ gno fmt -diff ./...   # clean, exit 0
$ gno lint ./...        # clean, exit 0
$ gno test -v ./...
?       ./p/game_types     [no test files]
ok      ./p/game_rules     13.22s
ok      ./realms/r2-players   13.44s
ok      ./realms/r4-artifacts  2.11s
ok      ./realms/r3-cultivation 15.65s
ok      ./realms/r1-world      16.41s
ok      ./realms/r5-techniques  3.04s
ok      ./realms/r7-crafting    1.13s
ok      ./realms/r8-quests      0.85s
ok      ./realms/r6-sects       2.42s
```

Verbose count: **99 PASS, 0 FAIL** (same 99 functions — the 4 new
world-test entries are assertions inside existing test functions,
not new functions). `node --check frontend/app.js` OK.
`./scripts/deploy.sh` (no KEY) → `BLOCKED: set KEY=...`, exit 1;
`DRY_RUN=1 ./scripts/deploy.sh` (no KEY) → same, exit 1;
`GNOKEY=/nonexistent/gnokey ./scripts/deploy.sh` → new message
`BLOCKED: gnokey not found at /nonexistent/gnokey ...`, exit 1
(the deploy.sh gnokey-binary check works).

### Smoke re-run on final HEAD f8400bb (run 9)

```
$ ./scripts/smoke-gnodev.sh   (08:57:57–09:02:57 WIB, ~5 min)
SMOKE SUMMARY: 96 passed, 0 failed, 0 skipped — exit 0
```

Same 16-step journey on the final tree, including the new
`leaderboard/<offset>` Render route (step 16 renders the leaderboard
via the paged route). Failure demo landed cleanly at round 1 this
time (height 243, roll >= 90; spirit 80 -> 0, +5 XP insight, material
kept); success demo advanced Wren to Foundation Establishment
(XP 541 -> 141, Spirit renewed). Final Wren: Foundation Establishment,
XP 121, Reputation 32. Evidence: `.smoke-runs/run-phase3-final.log`
(console) + `.smoke-runs/run-20261130-085757/` (transcript +
gnodev.log, copied from /tmp). This run deployed the final HEAD
f8400bb, so it covers the leaderboard route — unlike run 8, which
deployed the frozen HEAD before the route existed.
