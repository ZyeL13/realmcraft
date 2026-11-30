# RealmCraft — Phase 2 Security Audit

**Auditor:** security-audit subagent (read-only) · **Date:** 30 Nov 2026, ~13:26–13:40 WIB
(06:26–06:40 UTC) · **Toolchain:** gno v1.8.0 · **Work dir:** `~/workspace/realmcraft/`

**Scope:** all 10 implementation files (`p/game_types/types.gno`,
`p/game_rules/rules.gno`, `realms/r1-world/world.gno` + `render.gno`,
`r2-players`, `r3-cultivation`, `r4-artifacts`, `r5-techniques`,
`r6-sects`, `r7-crafting`, `r8-quests` — implementation + `render.gno`
each) and all 11 `_test.gno` files, read in full. `docs/CONTRACTS.md`,
`docs/ARCHITECTURE.md`, `docs/VERIFIED_APIS.md`, `FINAL_REPORT.md` read
first as the spec baseline.

**Result at a glance:** 0 P0 · 2 P1 · 9 P2 · suite RED (1 failing test, see
F-02). No authentication bypass found. No `unsafe.OriginCaller` anywhere
in non-test code. No `revive` (panic-catching) anywhere in non-test code.
The single most severe finding is **F-01: the leaderless-sect dead-end**
— a solo founder who leaves leaves a sect that can never have a leader
again. The Phase-1 transfer-equipped bug is **FIXED** in this snapshot
and covered by a passing test.

---

## 0. Concurrent modification — READ THIS FIRST

This audit ran **while four other agents were landing Phase-2 work in
the same files**. The code changed under the audit, twice, in ways that
change verdicts:

| Time (UTC) | What changed while auditing |
|---|---|
| ~06:26–06:28 | First read pass saw Phase-1 code (no combat, no registry, no pagination, `Transfer` without auto-unequip, `TopPlayers(n int)`). |
| ~06:28–06:30 | Transfer fix, per-sect registry, combat, pagination landed mid-audit. First `gno test` run (06:28) failed to **build** `r8-quests` (`GetGuardianRecord`/`GuardianPower` undefined, `techniques` import unused) — the quests agent had committed call sites before definitions. That failure was transient and is NOT the audited result. |
| ~06:30–06:34 | Registry + pagination + combat tests landed. Second `gno test` run (06:34) builds clean and fails on exactly **one** test (F-02). |

**Every verdict below is against the snapshot fingerprinted in
Appendix A (md5sums, 06:34 UTC).** If any file's md5 differs from
Appendix A, the verdicts on that file must be re-checked — in
particular `realms/r8-quests/quests.gno` (combat agent still active:
no combat tests exist yet) and `realms/r1-world/integration_test.gno`
(stale, see F-02).

Files that did **not** change during the audit (mtime 06:28:24, i.e.
pre-audit state): `r1-world/world.gno`, `r1-world/world_test.gno`,
`r3-cultivation/*`, `r7-crafting/*`, `r6-sects/render.gno`. All other
implementation files changed mid-audit and were re-read after the
change; line numbers below are from the final snapshot.

---

## 1. Method

1. Read the four spec docs, then every implementation and test file.
2. Grepped for `unsafe.OriginCaller`, `revive`, `IsUser()`/`IsUserRun()`,
   and every cross-realm call site; enumerated all 13 user-facing
   mutators and all 16 interrealm mutators and checked each caller
   check by hand.
3. Traced every multi-step mutation for ordering and for map-value
   copy-back (read struct → mutate copy → write back).
4. Ran `gno test ./...` twice (read-only; nothing fixed). Full log of
   run 2: `/tmp/audit-phase2-testrun.txt` (kept on the audit VM only,
   not in the repo).
5. Checked each Phase-1 limitation against the current code rather
   than trusting the report, and audited each new Phase-2 surface
   (combat, registry, pagination) as it landed.

Severity scale (per the task): **P0** = exploitable state corruption;
**P1** = auth/validation gap, permanent state dead-end, or suite-blocking
defect; **P2** = missing test / hardening / docs staleness.

---

## 2. Per-realm findings table

| Realm | Verdict | Findings |
|---|---|---|
| p/game_types | PASS with notes | `GuardianRecord` added (types.gno:206–214). `Technique.SectID` now a documented legacy field (types.gno:126; rules.gno:336–340) — dead for binding, still rendered in one place (F-04). |
| p/game_rules | PASS with notes | `GuardianChance` (rules.gno:182–190) and guardian consts (rules.gno:172–178) sound. `BreakthroughRoll` MinInt64 edge (INFO-04). Quest table: ashen-guardian is now a combat quest (rules.gno:394–399). |
| r1-world | **FAIL** (test) | F-02: `TestSectGrantAndOath` panics. F-04: technique list mislabels sect-bound techniques. Otherwise Harvest + Render aggregator sound. |
| r2-players | PASS with notes | F-05 (AddReputation), F-06 (ConsumeMaterials dup-ID). New `DamageHP`/`RestoreHP`/`ConsumeMaterialFor` correctly narrow-scoped. Pagination sound. |
| r3-cultivation | PASS with notes | Breakthrough failure path verified intentional and complete. Success-path spirit cost nullified by renewal (INFO-02, documented). No changes in this snapshot. |
| r4-artifacts | PASS | **Transfer-equipped bug FIXED** (artifacts.gno:118) + passing regression test. F-08 (MintArtifact validation depth). Pagination sound. |
| r5-techniques | PASS with notes | Registry auth + semantics sound; cross-sect rejection enforced at two layers and tested. F-02 is the consumer-side fallout, not a defect here. |
| r6-sects | **P1** | F-01: leaderless-sect dead-end (sects.gno:156–166). F-11: `ListSects` still unpaginated. Registry wrappers correctly leader-only. |
| r7-crafting | PASS | Atomic consumption + mint ordering sound. No changes in this snapshot. |
| r8-quests | PASS with notes (untested surface) | F-03: `FightGuardian` has **zero tests**. Combat logic itself audited sound (see §4). CompleteQuest ashen-guardian gate reworked correctly. F-07: no-`default` switch trap. |

---

## 3. Per-check verdicts (checklist §1–§8)

### 3.1 Authorization — PASS (with one over-broad allow-list, F-05)

- **All 13 user-facing mutators require a direct user call** via
  `requireUser` → `cur.Previous().IsUserCall()` (not `IsUser()`, so
  `/e/` run realms cannot call): `CreateCharacter`
  (players.gno:74), `Cultivate`/`Breakthrough` (cultivation.gno:48/68),
  `Transfer`/`Equip`/`Unequip` (artifacts.gno:105/125/143),
  `LearnTechnique` (techniques.gno:107), `CreateSect`/`JoinSect`/
  `LeaveSect`/`TransferLeadership`/`Promote`/`Demote`/`Contribute`/
  `GrantSectTechnique`/`RegisterSectTechnique`/`RevokeSectTechnique`
  (sects.gno:90/128/156/169/188/203/219/259/238/249), `Craft`
  (crafting.gno:69), `CompleteQuest`/`FightGuardian`
  (quests.gno:56/137), `Harvest` (world.gno:41). Verified by reading
  each function, not by sampling.
- **All 16 interrealm mutators check exact `PkgPath()`** (single path
  via `requireCaller`, or an explicit allow-list via
  `requireAnyCaller`): `GrantXP {cultivation, quests}`,
  `SpendXP {cultivation, sects}`, `GrantSpirit {cultivation, quests}`,
  `SpendSpirit {cultivation, techniques, quests}`, `SetStage
  {cultivation}`, `SetSect {sects}`, `AddReputation {quests, sects}`,
  `AddMaterial {world, quests}`, `ConsumeMaterial {cultivation}`,
  `ConsumeMaterials {crafting}`, `RecordHarvest {world}`,
  `RecordBreakthrough {cultivation}`, `DamageHP {quests}`,
  `RestoreHP {quests}`, `ConsumeMaterialFor {quests}`,
  `MintArtifact {crafting}`, `GrantTechnique {sects}`,
  `RegisterSectTechnique {sects}`, `RevokeSectTechnique {sects}`,
  `RecordAchievement {quests}`. A user calling any of them directly
  has `PkgPath() == ""` and is rejected; this is test-proven for
  `GrantXP`/`AddMaterial` (players_test.gno:82–113), `MintArtifact`
  (artifacts_test.gno:24–41), `GrantTechnique`
  (techniques_test.gno:268–288), `RecordAchievement`
  (sects_test.gno:168–189), `RegisterSectTechnique`/
  `RevokeSectTechnique` (techniques_test.gno:336–360).
- **No `unsafe.OriginCaller` in non-test code** (grep: only
  `testing.SetOriginCaller` in `_test.gno` files). No `IsUser()` /
  `IsUserRun()` / `AssertOriginCall` use.
- **No interrealm mutator allow-list is too broad in an exploitable
  way**, with one exception: `AddReputation` allows `sects`, which
  never calls it (verified: the only caller in non-test code is
  quests.gno:98). See F-05.
- **New Phase-2 mutators are correctly scoped:** `DamageHP` /
  `RestoreHP` / `ConsumeMaterialFor` are quests-only and the author
  deliberately did **not** widen `ConsumeMaterial`'s allow-list
  (players.gno:315–317 comment) — good. `RegisterSectTechnique` /
  `RevokeSectTechnique` are sects-only at the techniques layer, and
  the sects wrappers are leader-only (`requireLeader`,
  sects.gno:238–257), so a leader can only register to their **own**
  sect — no cross-sect registration path exists.
- **One-hop trust is as documented and holds:** every cross-realm
  call passes an address its own realm authenticated (`me` from
  `requireUser`), except `GrantSectTechnique`, which passes a
  caller-chosen `memberAddr` — but only after verifying membership in
  the caller's own sect (sects.gno:266–268), and the techniques realm
  re-verifies the registry binding. No realm passes an
  attacker-controlled address unchecked.

### 3.2 State consistency / atomicity — PASS (one real dead-end, F-01)

- **No `revive` in non-test code** (grep): no realm catches a panic
  and continues. Every panic aborts the whole tx and reverts all
  writes in it. Therefore "local state written before a cross-realm
  call that can panic" is safe wherever it occurs — and it does occur
  (`JoinSect` writes membership before `SetSect`, sects.gno:128–143;
  `LeaveSect` deletes before `SetSect`, sects.gno:156–166;
  `FightGuardian` writes the attempt record before charging costs,
  quests.gno:164–172; `CreateSect` spends XP before creating the sect,
  sects.gno:95–115). In each case a later panic reverts the earlier
  write; the ordering is not load-bearing. The one place ordering
  *is* load-bearing is the deliberate non-panic failure path — see
  next bullet.
- **Breakthrough failure path is intentional, complete, and tested:**
  on `roll >= chance`, `Breakthrough` (cultivation.gno:86–91) spends
  only spirit (`SpendSpirit`), records the failure
  (`RecordBreakthrough(me, false)`), grants +5 XP insight
  (`GrantXP(me, 5)`), and returns `(false, ...)` — no panic, so the
  failure outcome persists. Verified end-to-end by
  `TestBreakthroughFailureThenSuccess` (integration_test.gno:151–207):
  after a forced failure the player is stage 2, XP 405 (400 + 5
  insight), spirit 10 (90 − 80), 1 failed attempt, spirit stone kept.
  The material is **not** consumed on failure (checked before the
  roll, consumed only on success, cultivation.gno:96–98) — matches
  the contract. Success path spends XP + spirit + material, then
  `SetStage`, then records success (cultivation.gno:93–103).
- **Quest completion is marked before rewards** (quests.gno:95–100)
  and **FightGuardian victory marks completed before granting**
  (quests.gno:176–196). Under tx-abort semantics the mark-first
  order is belt-and-braces rather than load-bearing (a reward panic
  would revert the mark too), but it is harmless and the
  double-claim rejection is test-proven
  (integration_test.gno:91–101).
- **FightGuardian defeat path is intentional and complete:**
  costs (30 spirit + 1 spirit herb) are charged before the roll and
  persist on defeat; the attempt record (`Attempts`, `Defeats`,
  `LastAttemptHeight`, `LastOutcome`, `BestPower`) is written twice —
  once before the roll (quests.gno:164–172) and once after the
  outcome (quests.gno:197–200) — both writes are to the same local
  map and the second is a superset, so no inconsistency. HP loss is
  capped so HP never drops below 1 (quests.gno:201–206). See F-03:
  none of this is test-proven yet.
- **Map-value copy-back audit — no bugs found.** Every read-mutate-
  write-back was checked: players `GrantXP`/`SpendXP`/`GrantSpirit`/
  `SpendSpirit`/`SetStage`/`SetSect`/`AddReputation`/
  `RecordBreakthrough` (all `players[x] = p`); artifacts `Transfer`/
  `Equip`/`Unequip` (incl. the same-category unequip loop,
  artifacts.gno:131–137, which writes back each touched entry);
  sects `JoinSect`/`LeaveSect`/`TransferLeadership`/`Promote`/
  `Demote`/`Contribute`/`RecordAchievement` (all write `sects[id]`
  and `members[id][addr]` back); techniques `LearnTechnique`/
  `GrantTechnique` (map-of-maps: the inner map is a reference, no
  copy-back needed, and nil-map creation is handled); quests
  `completed` (map-of-maps reference); crafting `craftCounts`
  (direct map assignment). The `sects.RecordAchievement` drop-oldest
  re-slice (sects.gno:285–287) is safe: `GetSect` returns a deep copy
  (`copySect`, sects.gno:304–311), so no external alias survives.
- **One real inconsistency: F-01 (leaderless sect).** Not a
  copy-back bug — a missing state transition (see §5).

### 3.3 Duplicate operations — PASS (with test gaps, F-03/F-10)

Proven by tests: duplicate character (players_test.gno:44–61);
double quest claim (integration_test.gno:91–101); double harvest
inside cooldown (world_test.gno, `TestHarvestCooldown`); double
cultivate inside cooldown (cultivation_test.gno:101–126, heights
200/201/204 rejected, 205 accepted); duplicate sect join — rejected
by the `SectID != 0` check (sects.gno:137–139; abort path tested in
sects_test.gno:144–166 via leader-ops-without-sect, and join-success
is now covered by `secMember` helpers in sects_test.gno:323+);
technique at max level (techniques_test.gno:94–128, both learn and
grant paths: grant-at-max panics, techniques.gno:208–210);
idempotent re-register (sects_test.gno:368–395) and safe no-op revoke
(sects_test.gno:420–437); idempotent unequip (artifacts_test.gno:206–216);
duplicate craft bounded only by materials
(crafting_test.gno:214–245 — two crafts succeed, third aborts, counts
unchanged). **Gaps:** no test for double-`FightGuardian` inside the
15-block cooldown, for fighting after victory, or for completing
ashen-guardian twice via the two paths (F-03); no test for
leader-leaves-last-member or for re-joining a sect after leaving
outside the registry tests (F-10).

### 3.4 Interrealm failure handling — PASS

Call-site ordering inventory (all 15 sites): cultivation
`GrantXP`/`GrantSpirit` then local `lastCultivate` write
(cultivation.gno:55–58); breakthrough spends before `SetStage`
(cultivation.gno:93–103); sects `SpendXP` before local creation
(sects.gno:95) — note the task brief's hypothetical ("SpendXP
insufficient AFTER the sect was created") does **not** occur: the
spend is first; sects `SetSect` after local writes (sects.gno:115,
142, 165); sects `Contribute` spends before local writes
(sects.gno:217–230); sects `GrantSectTechnique` checks, then calls
(techniques.gno:259–270); quests marks, then grants, then
`RecordAchievement` last (quests.gno:95–113); crafting checks, then
`ConsumeMaterials`, then `MintArtifact`, then local counts
(crafting.gno:69–92); world `AddMaterial` then `RecordHarvest`
(world.gno:41–63); quests `FightGuardian` validates, then records,
then charges, then resolves (quests.gno:137–208). In every case a
panic in any cross-realm call aborts the tx and reverts all writes
in it, so no half-applied state can land. No realm catches panics.

### 3.5 Numeric / input validation — PASS with findings F-05–F-08

- Negative/zero amounts: `GrantXP`/`SpendXP`/`GrantSpirit`/
  `SpendSpirit`/`AddMaterial`/`ConsumeMaterial`/`ConsumeMaterials`/
  `ConsumeMaterialFor` all require `amt > 0` (or `amt <= 0` panics);
  `Contribute` enforces 10..1000 (sects.gno:221–223); `DamageHP`/
  `RestoreHP` reject `amt < 0` (players.gno:283–310 — note `amt == 0`
  is allowed, harmless). **Exception: `AddReputation` has no amount
  check at all** (F-05).
- Names: `ValidateName` (2–24, `[A-Za-z0-9 _-]`, no leading/trailing/
  double spaces) enforced in `CreateCharacter` and `CreateSect`;
  `ValidateMotto` (≤80, names charset + `.,!?'"`) enforced in
  `CreateSect`. Both test-proven with 7 bad names / 3 bad mottos.
- Unknown IDs: unknown location / recipe / technique / quest all
  panic with "unknown …" and are test-proven. `JoinSect(0/1/999)`
  panics "sect not found" (sects_test.gno:101–117).
- Overflow: XP/spirit/reputation additions are unbounded `int64`
  adds, but every caller passes small constants (8, 5, 50–200,
  10..1000) — overflowing would need ~10^18 repeated operations.
  Not exploitable; no fix proposed beyond the `AddReputation`
  bound in F-05.
- Empty-address / self-transfer: both rejected and test-proven
  (artifacts_test.gno:145–169). Transfer to an address **without a
  character** is allowed — by design (artifacts are address-owned,
  not character-owned); the recipient can still `Equip` (ownership
  is the only check). INFO, not a finding.
- Leader-transfer edges: transfer to non-member panics
  (sects.gno:176–179); transfer to self panics (sects.gno:172–174);
  leader leaving with members panics (sects.gno:159–161); **leader
  leaving as last member is allowed and bricks the sect** (F-01).
- `SetStage` validates the stage range (players.gno:166–168) and can
  only be called by cultivation with `p.Stage+1`. `SetSect` validates
  `sectID >= 0` but **cannot validate that the sect exists** — the
  check would need importing `sects`, which imports `players` (a
  cycle). All three call sites pass validated IDs (created-then-set,
  existence-checked join, or 0 on leave). INFO, no fix available
  without restructuring; the sects-side checks are the enforcement
  point and are all present.
- `GuardianChance` clamps to [10, 90] (rules.gno:182–190); power is
  `stage*20 + equipped power + equipped defense/2 + technique
  levels*10 + equipped spirit bonus/5` (quests.gno:241–258) — no
  overflow path at realistic values. A fresh Qi Gathering player
  (power 40, no artifacts/techniques) has a 10% win chance; each
  attempt costs 30 spirit + 1 herb. That is a steep but intentional
  gate, not a validation bug.

### 3.6 Render safety — P2 (F-09)

- Player/sect names and mottos are charset-validated at creation,
  so the `# <name>` headers and `"motto"` quotes in Render cannot
  carry markdown metacharacters — with two cosmetic exceptions:
  names may start/end with `_` (only spaces are forbidden), so a
  name like `_x_` renders as italic; mottos may contain `"` (inside
  the `"<motto>"` quoting). Cosmetic only; no fix proposed beyond
  noting it.
- **Real finding (F-09): every Render's unknown-path fallback
  interpolates the raw caller-controlled `path` string into
  markdown inside backticks** — e.g. world/render.gno:70,
  players/render.gno:77, quests/render.gno:75 (same pattern in
  cultivation, artifacts, techniques, sects, crafting renders).
  A path containing a backtick closes the code span and the rest of
  the string is rendered as markdown — a crafted realm URL can
  inject links/images into the gnoweb page. Same for the echoed
  `parts[1]` address segment in "Unknown cultivator" pages. No
  state impact; phishing/cosmetic. Fix: strip/escape backticks (and
  `[`/`]`/`(`/`)`) from echoed path segments, or stop echoing them.
- `MintArtifact` validates name **length only**, not charset
  (artifacts.gno:75–77). Safe today because the only caller
  (crafting) passes static recipe names, but the function is the
  enforcement point and currently accepts `**`, backticks,
  `[x](https://…)` — which Render then interpolates into `# <name>`
  headers and `**<name>**` lists (artifacts/render.gno). See F-08.
- `CraftHistory` is built from a validated player name + static
  recipe strings (crafting.gno:35–50) — safe. Achievement names
  reaching Render come only from the static `"Oathsworn"` string
  (quests.gno:112) — safe, though `RecordAchievement` itself
  accepts any non-empty name from the quests realm (sects.gno:277–279).
- `GuardianRecord` fields reaching Render are numbers/enums
  (world/render.gno:137–147, quests/render.gno:54–71) — safe.

### 3.7 Known Phase-1 limitations — re-checked

| Limitation (FINAL_REPORT) | Current status |
|---|---|
| Transfer keeps equipped state | **FIXED.** `Transfer` now clears `Equipped` atomically with the ownership change (artifacts.gno:117–120; comment at :100–104). Proven by `TestTransferAutoUnequips` (artifacts_test.gno:287–367, incl. new-owner-can-equip, non-owner-equip-rejected, other-category undisturbed). Consequence verified: the transfer path can no longer inflate `GuardianPower` (combat counts only equipped artifacts of the owner). |
| Sect-bound techniques bind to sect ID 1 | **SUPERSEDED by the per-sect registry.** Static `SectID` is now 0 for all techniques (rules.gno:336–340, 365/371) and binding lives only in `techniques.sectTechniques` (techniques.gno:47–55). Any sect's leader may register either sect technique; grants/learns require registration. The old "first sect" demo flow no longer works without an explicit register step — and the stale integration test (F-02), stale world render (F-04), and stale docs (§7/F-12) are the fallout. |
| Unpaginated lists | **PARTIALLY FIXED.** `ListPlayers`/`TopPlayers` (players.gno:402–445) and `ListArtifacts`/`ListByOwnerPaged` (artifacts.gno:197–220) are now paginated (offset/limit, validated, limit clamped to 50, total returned); render call sites updated (players/render.gno:21, world/render.gno:332, artifacts/render.gno:25/76). **Still unpaginated:** `ListSects` (sects.gno:314–323), used by both sect renders — see F-11. Per-address lists (`ListByOwner`, `LearnedList`, `CompletedList`) are bounded by one player's data and are acceptable unpaginated. |
| Quest gate (not combat) | **SUPERSEDED — combat exists.** `FightGuardian` (quests.gno:137–208) is a real deterministic fight with costs, cooldown, HP loss, and victory rewards; ashen-guardian completion now requires a victory (quests.gno:84–88). Render surfaces it (world/render.gno:285–295, quests/render.gno:54–71). **But it has zero tests** (F-03). |

### 3.8 New Phase-2 surface — PASS with findings F-02/F-03/F-04

- **Combat (`FightGuardian` + `DamageHP`/`RestoreHP`/
  `ConsumeMaterialFor` + `GuardianChance`/`GuardianPower`/
  `WinChance`/`GetGuardianRecord`): auth correct (`requireUser`,
  quests.gno:138); validation order correct (character → completed →
  stage → spirit → herb → cooldown, all before any mutation,
  quests.gno:139–160); costs persist on defeat by design; victory
  marks completed before granting (no double-claim: victory requires
  `!IsCompleted`, and `CompleteQuest` requires `Victories >= 1` **and**
  `!IsCompleted`, so the two paths cannot both pay out); defeat HP
  floor (never below 1) correct; cooldown is per-player, 15 blocks,
  first fight exempt (`Attempts > 0` guard, quests.gno:158); the
  roll reuses `BreakthroughRoll` with the post-increment attempt
  count, so retries never replay (deterministic/timing-manipulable
  by documented design). One cosmetic wart: at HP 1 the defeat
  message says "You lose 0 HP" (quests.gno:201–207). **Zero tests
  exist for any of it** (F-03).
- **Registry (`RegisterSectTechnique`/`RevokeSectTechnique` in
  techniques.gno:145–183 + sects.gno:238–257; `IsRegistered`,
  techniques.gno:228–231): auth correct at both layers; open and
  unknown techniques rejected on register (techniques.gno:155–163);
  idempotent re-register; safe no-op revoke; grant requires
  registration (techniques.gno:196–198); learn requires registration
  in the player's current sect (techniques.gno:135–137); leave keeps
  levels but blocks further learning/levelling, re-joining restores
  it — all test-proven (sects_test.gno:323–559, seven tests;
  techniques_test.gno:336–360). **Fallout:** stale integration test
  (F-02), stale world render (F-04), stale docs (F-12). Also note
  `RevokeSectTechnique` validates nothing (unknown tech ID / sect
  ID are silent no-ops) — harmless by design.
- **Pagination (`validatePage`/`pagePlayers`/`ListPlayers`/
  `TopPlayers` in players.gno:368–445; `validatePage`/
  `pageArtifacts`/`ListArtifacts`/`ListByOwnerPaged` in
  artifacts.gno:167–220): validation correct (offset ≥ 0, limit > 0,
  clamp to 50, panics carry the realm name); offset-beyond-end
  returns empty + total (not an error); no integer-overflow path
  (`end = offset + limit` is only computed when `offset < total`,
  and `limit ≤ 50`, so it cannot wrap); `TopPlayers` order is now
  fully deterministic (XP desc, CreatedHeight asc, address asc —
  fixes the old map-iteration tie nondeterminism); `ListPlayers`
  order comes from the new append-only `order` slice
  (players.gno:22–27, appended in `CreateCharacter` at :105 — no
  deletion path exists, so no stale entries). Test-proven
  (players_test.gno:158–316, artifacts_test.gno:375–493: page
  windows, cap-at-50, beyond-end, determinism). **Breaking change:**
  `TopPlayers(n int) []Player` became `TopPlayers(offset, limit
  int64) ([]Player, int64)` — CONTRACTS.md §4 is stale and any
  external caller using the old signature breaks; render call sites
  were updated in the same change.

---

## 4. Findings (prioritized fix list)

### P1

**F-01 — Leader leaving as last member bricks the sect forever (sects.gno:156–166).**
`LeaveSect` allows the leader to leave when `MemberCount == 1`:
it deletes the membership, decrements the count to 0, and clears
the player's `SectID` — but leaves `sects[id].Leader` pointing at
the departed address and the sect itself in place. After that, no
member can ever become leader: `requireLeader` needs rank Leader,
and `TransferLeadership`/`Promote`/`RegisterSectTechnique` all
require the current leader, who is no longer a member (`mySect`
panics for them). Anyone may still `JoinSect` the leaderless sect
and be stuck as a permanent Member; the sect can never register or
grant techniques again, and Render keeps showing the departed
leader. Reachable by an ordinary user action, permanent, no
recovery path. **Fix (pick one):** (a) on last-member leave, delete
the sect record and its `members[id]` entry (safe: `ListSects`
iterates `1..nextSectID` and skips missing entries; sect IDs are
never reused, so stale registry entries for that ID are
unreachable); or (b) forbid the last member from leaving at all
(worse: a solo founder could never leave their own sect). Add a
test: founder leaves solo sect → `GetSect` absent (or leave
rejected, per the chosen fix) → a later `JoinSect` to that ID
aborts "sect not found".

**F-02 — Suite is RED: `TestSectGrantAndOath` fails on the registry migration (integration_test.gno:259 → techniques.gno:197).**
`gno test ./...` (run 2, 06:34 UTC): 8 packages ok, `r1-world`
FAIL — panic `techniques: Azure Dragon Sword Art is not registered
to sect #1`, via `sects.GrantSectTechnique` (sects.gno:268). The
test grants azure-dragon to a sect-1 member without registering it
first; under the new registry that is correctly rejected. The code
is right per the new design; **the test is stale**. This also means
the grant→oath end-to-end path is currently unverified.
**Fix (test-only):** in `TestSectGrantAndOath`, after the founder
creates sect 1, register the technique first
(`sects.RegisterSectTechnique(cross(cur), "azure-dragon")` as the
leader) before granting. Do not "fix" this by auto-registering in
`CreateSect` — the registry tests establish explicit registration
as the intended design. Re-run the full suite after the fix.

### P2

**F-03 — `FightGuardian` and the reworked ashen-guardian gate have zero tests.**
No test anywhere references `FightGuardian`, `GuardianPower`,
`WinChance`, or `GetGuardianRecord` (grep over all `_test.gno`:
zero hits). Untested paths: victory (rewards + HP restore +
completion marking), defeat (cost persistence + HP floor + record),
15-block cooldown (second fight inside it aborts; after it
succeeds), fight-after-victory aborts, `CompleteQuest` for
ashen-guardian without a victory aborts, and no double payout via
the two paths. This is the flagship new Phase-2 surface; it must
not ship untested. **Fix:** add a quests/integration test file
covering at minimum: a forced victory at a hand-picked height
(same `intFindHeight` technique as
`TestBreakthroughFailureThenSuccess`), a forced defeat (spirit/herb
spent, HP −20 floored at 1, record updated), cooldown rejection,
and the `CompleteQuest`-after-victory "already completed" abort.
Note the old `TestAshenGuardianStageGate` (quests_test.gno) still
passes but only exercises the pre-fight stage gate.

**F-04 — World render mislabels sect-bound techniques (world/render.gno:213–214).**
The technique-library section still branches on the dead legacy
field (`if t.SectID > 0`), which is now 0 for every technique, so
no technique is ever labeled sect-bound in the world render — while
`techniques/render.gno:33–34` was already fixed to branch on
`t.OriginRealm == types.RealmSects`. Players reading the world page
will believe azure-dragon/crimson-oath are open, try
`LearnTechnique`, and be rejected. **Fix:** mirror the techniques
render: branch on `OriginRealm == types.RealmSects` and label
"sect-bound (register via your sect leader)"; consider also listing
which sects have registered it (needs a registry read — there is
`IsRegistered(sectID, techID)` but no list-all-registrations read;
adding one is optional).

**F-05 — `AddReputation` has no amount validation and an over-broad allow-list (players.gno:191–196).**
It is the only players mutator without an `amt` check: it accepts
0 and **negative** amounts, and its allow-list includes `sects`,
which never calls it (only quests.gno:98 does, always positive).
Not exploitable with the current deployed code (both callers are
trusted, immutable realms), but the function is the enforcement
point and its own comment ("may be negative only via internal
use") describes a use that does not exist. **Fix:** require
`amt > 0` (panic otherwise, like `GrantXP`), and drop
`types.RealmSects` from the allow-list unless a sects-side caller
is added — or document explicitly why negative reputation is a
supported operation and who may use it.

**F-06 — `ConsumeMaterials` can drive a balance negative if a recipe ever repeats a material ID (players.gno:232–254).**
The check loop validates each of the 3 slots against the **full**
balance, then the deduct loop subtracts all three. If two slots
carried the same material (e.g. iron_ore x2 + iron_ore x2 with a
balance of 3), both checks pass (3 ≥ 2) and the deduction lands at
−1. Unreachable with the current static recipes (no recipe repeats
an ID), so latent only. **Fix:** aggregate amounts per material ID
before checking (sum duplicates, then check once per ID).

**F-07 — `CompleteQuest`'s requirement switch has no `default` case (quests.gno:70–96).**
A future quest added to `rules.Quests()` without a matching `case`
would complete with **no requirement check at all** — only the
generic existence/completed checks — and pay out its rewards.
**Fix:** add `default: panic("quests: no requirement check for quest: " + questID)`.

**F-08 — `MintArtifact` validates name length but not charset, and does not validate `to` or stats (artifacts.gno:65–103).**
It accepts any non-empty ≤24-char name (including `**`, backticks,
`[x](https://…)`), any `to` address (including `address("")` and
addresses with no character), and negative `power`/`defense`/
`spiritBonus`. Safe today only because the sole caller (crafting)
passes static recipe data and an authenticated address. **Fix:**
apply `rules.ValidateName` to the name, require `to != address("")`,
require `power, defense, spiritBonus >= 0`.

**F-09 — Render echoes raw caller-controlled path segments into markdown (all 8 `render.gno` files).**
Unknown-path fallbacks interpolate `path` verbatim inside
backticks (e.g. world/render.gno:70, players/render.gno:77,
quests/render.gno:75), and "Unknown cultivator/artifact/sect"
pages echo `parts[1]` verbatim. A path containing a backtick
breaks out of the code span; the remainder renders as markdown
(links/images) on the gnoweb page. No state impact; phishing /
defacement via crafted realm URLs. **Fix:** strip or escape
backticks (and `[`/`]`/`(`/`)`) from echoed segments, or stop
echoing the path entirely.

**F-10 — Sect success paths still partly untested; one registry test is order-fragile.**
`TransferLeadership`, `Contribute` (success), `Demote` (success),
and leader-leaves-last-member have **no** success-path test
(`Promote` is only exercised as setup in
sects_test.gno:397–418; `CreateSect`/`JoinSect`/`LeaveSect`
success paths are now covered by the `secFounder`/`secMember`
helpers in sects_test.gno:323+). Separately,
`TestIsRegisteredDefaults` (techniques_test.gno:362–369) asserts
the registry is empty — but realm state persists across test
functions in one package run, so it breaks if any earlier test in
the techniques package ever registers sect 1. **Fix:** add the
four missing success-path tests (fold the leader-leave case into
the F-01 fix's test); make `TestIsRegisteredDefaults` use a fresh
sect ID that no other test can have registered (e.g. 99991) instead
of asserting about sect 1.

**F-11 — `ListSects` is still unpaginated (sects.gno:314–323).**
Players and artifacts got pagination in this snapshot; sects did
not. Both sect renders (`sects/render.gno:13`,
`world/render.gno:308`) iterate all sects. Fine at current scale,
same known limitation as before — now inconsistent with the rest
of the codebase. **Fix:** add `ListSects(offset, limit int64)
([]types.Sect, int64)` mirroring `ListArtifacts`, keep `ListSects`
as a thin wrapper or update the two render call sites.

**F-12 — Docs still describe the superseded SectID==1 binding.**
`docs/CONTRACTS.md` §7 ("`tech.SectID == sectID`", "bound to SectID
1"), §12; `docs/ARCHITECTURE.md` ("Realm-Bound Techniques" — sect
ID 1); `FINAL_REPORT.md` ("bind to sect ID 1", "grant bypasses
stage" — the latter is still true and should be kept, but the
binding sentence is now wrong); `docs/CONTRACTS.md` §4
(`TopPlayers(n int) []types.Player` — now
`TopPlayers(offset, limit int64) ([]types.Player, int64)`).
**Fix:** coordinator to update the four docs to the registry
model (binding lives in `techniques.sectTechniques`; `SectID` is
a legacy 0 field) and the new `TopPlayers` signature. Code needs
no change.

### INFO (checked, no fix required — recorded so nobody re-audits them)

- **INFO-01 — Success-path spirit cost is nullified by renewal (by
  design).** `Breakthrough` spends the spirit cost, then `SetStage`
  restores spirit to the new stage maximum (cultivation.gno:94–98;
  players.gno:164–177). The spirit cost is therefore a **gate** on
  success but a real cost on failure. This is the documented
  "breakthrough renewal" (CONTRACTS.md §4) and is asserted by
  tests (cultivation_test.gno:66–96 expects spirit 60/90/160
  restored). Game-balance note only.
- **INFO-02 — Deterministic rolls are timing-manipulable (by
  design).** `BreakthroughRoll` (rules.gno) and the guardian roll
  (quests.gno:173) both depend on public height + address + attempt
  count; a player can pick a winning height. Documented as "choose
  an auspicious hour" in ARCHITECTURE.md and in the render text.
  Not a vulnerability in this game's threat model.
- **INFO-03 — `SetSect` cannot validate sect existence (import
  cycle).** `players` cannot import `sects`. All call sites pass
  validated IDs; no fix available without restructuring. Accepted.
- **INFO-04 — `BreakthroughRoll` MinInt64 edge.** `h = h*31 + b`
  can overflow `int64` (wraps, Go semantics); if `h` lands exactly
  on `MinInt64`, `-h` overflows back to itself and `h % 100` is
  negative, making the roll auto-succeed. Requires an exact
  2^63 collision; negligible. No fix proposed.
- **INFO-05 — Sect names are not unique.** Two sects may share a
  name; identity is by ID everywhere it matters (grants, registry,
  membership). Cosmetic only.
- **INFO-06 — `LearnTechnique` prereq panic message can be empty.**
  `pre, _ := rules.GetTechnique(tech.Prereq)` (techniques.gno:131)
  ignores the lookup failure; a dangling prereq ID would panic
  with "requires first learning " and no name. All current prereqs
  are valid; data-level only.
- **INFO-07 — `ConsumeMaterial` (cultivation-only) does not check
  `IsMaterial`, unlike its sibling `ConsumeMaterialFor`.** Outcome
  is still safe: an unknown ID reads balance 0 and panics
  "insufficient material". Message precision only.
- **INFO-08 — `FightGuardian` defeat message says "lose 0 HP" at
  HP 1** (quests.gno:201–207: `dmg` is clamped to `p.HP-1`, which
  is 0). Cosmetic.
- **INFO-09 — `RevokeSectTechnique` validates nothing.** Unknown
  tech/sect IDs are silent no-ops (techniques.gno:172–183).
  Harmless by design (revoke is idempotent cleanup).
- **INFO-10 — `GuardianPower` uses the unpaginated `ListByOwner`.**
  Correct: it needs all equipped artifacts; the list is
  per-player and small. The paginated getters are for external
  listing, not for this computation.

---

## 5. Explicit non-findings (checked and sound)

- No auth bypass: every user-facing mutator requires `IsUserCall`;
  every interrealm mutator requires an exact `PkgPath`; no
  `unsafe.OriginCaller`; no `IsUser()` misuse.
- No panic-catching: no `revive` in non-test code; no half-applied
  state can land from a cross-realm panic (tx abort reverts all
  writes in the tx).
- No map copy-back bug in any realm (all read-mutate-write sites
  checked; see §3.2).
- No double-spend / double-claim in any tested path; cooldowns
  (harvest 10, cultivate 5, guardian 15) are enforced before any
  mutation and are fail-closed on clock skew (`now - last < N`
  with a negative delta panics rather than allowing).
- No duplicate-registration or cross-sect grant hole: registry
  enforces binding at two layers (sects membership check +
  techniques registry check) and both are test-proven, including
  same-technique-two-sects and revoke-then-re-grant.
- Pagination helpers are sound (validation, clamping, empty-page,
  no overflow, deterministic order); `order` slice cannot go stale
  (append-only, no deletion path).
- Crafting atomicity holds: all materials checked before any
  deduction, both in `Craft` (crafting.gno:74–82) and inside
  `ConsumeMaterials` (players.gno:236–252); failed crafts consume
  nothing (test-proven).
- `LearnedList` returns a copy (mutation of the returned map does
  not touch state — test-proven, techniques_test.gno:316–328);
  `GetSect`/`ListSects` deep-copy achievements (sects.gno:304–311);
  getters return value copies elsewhere.

---

## 6. Test-run record (read-only runs, nothing fixed)

Command: `export PATH=$PWD/.toolchain:/home/hatch/workspace/.go-install/go/bin:$PATH; gno test ./...`

- **Run 1 (06:28 UTC, mid-edit):** `r8-quests` and `r1-world`
  failed to **build** — `quests.gno:84/155: GetGuardianRecord
  undefined`, `quests.gno:162: GuardianPower undefined`,
  `techniques imported and not used`. Transient: the combat agent
  had landed call sites before definitions. Not the audited result.
- **Run 2 (06:34 UTC, audited):** exit 1, 0 build errors,
  1 test error.
  ```
  ok  ./p/game_rules       35.42s
  ok  ./realms/r4-artifacts  5.38s
  ok  ./realms/r3-cultivation 43.30s
  ok  ./realms/r2-players    43.38s
  FAIL ./realms/r1-world     45.41s   <- TestSectGrantAndOath only
  ok  ./realms/r7-crafting    2.48s
  ok  ./realms/r5-techniques  5.12s
  ok  ./realms/r8-quests      4.07s
  ok  ./realms/r6-sects       6.53s
  ?   ./p/game_types  [no test files]
  ```
  Failing test: `TestSectGrantAndOath` — panic `techniques: Azure
  Dragon Sword Art is not registered to sect #1`
  (techniques.gno:197 ← sects.gno:268 ←
  integration_test.gno:259). All other 93 test functions pass.
  Full log: `/tmp/audit-phase2-testrun.txt` (audit VM only).
- **Test counts:** 94 test functions total (rules 5, world 8,
  integration 3, players 7, cultivation 9, artifacts 10, techniques
  13, sects 17, crafting 9, quests 13) — up from 75 in Phase 1.
  New since Phase 1: transfer auto-unequip, pagination (4),
  registry (9), sect success-path helpers.

`gno fmt` / `gno lint` were **not** re-run (read-only audit scope
was the test suite per the task; the parallel agents are still
editing, so a fmt/lint verdict would be stale on arrival —
coordinator to run them after integration).

---

## Appendix A — Audited snapshot fingerprint (06:34 UTC, 30 Nov 2026)

If any md5 below differs, re-audit that file.

```
c3cd8f080e3f6f667a928833b29a5da8  p/game_types/types.gno
88e1b39cbef829e0c7693dc9c0f253d0  p/game_rules/rules.gno
d16dcc81017168c0bac2323e56980873  realms/r1-world/integration_test.gno
9cfa454353ff3af65aee626be043537b  realms/r1-world/render.gno
21dfd7deabfffde08abba3f2b2112624  realms/r1-world/world.gno
540405e6cbdf3825129290f868ca5291  realms/r1-world/world_test.gno
8b3c67b07eb26fa43813f04021c43ef1  realms/r2-players/players.gno
f185c24b2862eda4b28c56882497b923  realms/r2-players/players_test.gno
c62fda52241d165852cd43b16a5bee87  realms/r2-players/render.gno
6fe141fa653b6501ee52bbbdbec94d72  realms/r3-cultivation/cultivation.gno
ede4b158181736365e70a61e37adce03  realms/r3-cultivation/cultivation_test.gno
999526e118eff12323bf201ac6e9e5cb  realms/r3-cultivation/render.gno
c6ce6d046b66d57dd2ae0638a33ed707  realms/r4-artifacts/artifacts.gno
a93632c8db46f7ccf624862efc4269e0  realms/r4-artifacts/artifacts_test.gno
1dd93cb92e2c6b424a5cb0e43e768619  realms/r4-artifacts/render.gno
01419e5ceaf1a5a00bf1fe7e881597d5  realms/r5-techniques/render.gno
8e8671b3b11a5d711f817b5d58b1efc3  realms/r5-techniques/techniques.gno
0f6cfb5a4ea8888ec95dbe6b7070d7b8  realms/r5-techniques/techniques_test.gno
cd284486f89bb137c66ba2102238b934  realms/r6-sects/render.gno
ddcd8841c2f83b7e01739776366c10df  realms/r6-sects/sects.gno
fbbf5ffd640080db924bc8016056edba  realms/r6-sects/sects_test.gno
7dd66778caa778a5f5f2b0b3186663d4  realms/r7-crafting/crafting.gno
72c2aaad70b3586b0c651efe0a7fed38  realms/r7-crafting/crafting_test.gno
7a93322700595f154f891c167fb68b4f  realms/r7-crafting/render.gno
ad0a6aed3242e10c294b7275ae60652d  realms/r8-quests/quests.gno
b76bc21deea02993698be96c47dc9964  realms/r8-quests/quests_test.gno
9b17dac51bf8fb6a72e5977390fc85ab  realms/r8-quests/render.gno
```

## Appendix B — Checklist coverage

- §1 Authorization: 13 user-facing + 19 interrealm mutators
  checked (incl. 3 new combat mutators, 2 new registry mutators);
  `OriginCaller`/`IsUser`/`revive` greps clean in non-test code.
- §2 Atomicity: 12 multi-step mutations traced; all map
  copy-back sites checked; breakthrough failure path verified
  against its integration test.
- §3 Duplicates: 10 duplicate/replay cases checked (8 test-proven,
  2 gaps: F-03, F-10).
- §4 Interrealm ordering: all 15 cross-realm call sites checked.
- §5 Numeric/input: amount/name/ID/overflow/transfer/leader edges
  checked; 4 findings (F-05–F-08, incl. 2 latent-only).
- §6 Render: all 8 `render.gno` files checked; 1 finding (F-09).
- §7 Phase-1 limitations: all 4 re-checked (2 fixed, 1 partially
  fixed, 1 superseded).
- §8 Phase-2 surface: combat, registry, pagination all audited
  (3 findings: F-02, F-03, F-04).

## 7. Integration disposition (coordinator, 30 Nov 2026)

Every finding above was dispositioned during Phase-2 integration. The
suite is green after all of them (99/99, see `TEST_LOG.md`).

| Finding | Verdict | Disposition |
|---|---|---|
| F-01 (P1) leaderless sect | FIXED | `LeaveSect` deletes the sect + members entry on last-member leave (`realms/r6-sects/sects.gno`). New `TestLeaderLeavesLastDeletesSect` (incl. leader-blocked-with-members, deleted sect unjoinable, founder re-founds with a fresh ID). |
| F-02 (P1) red suite / stale integration test | FIXED | `TestSectGrantAndOath` registers `azure-dragon` via `sects.RegisterSectTechnique` before granting (`realms/r1-world/integration_test.gno`). |
| F-03 (P2) combat paths untested | FIXED (by combat worker) | 5 new tests in `realms/r8-quests/quests_test.gno` (chance formula, power formula, victory, defeat+cooldown, insufficient resources) + gnodev smoke steps 10–11 (live defeat then victory). |
| F-04 (P2) world render mislabels sect-bound techniques | FIXED | `realms/r1-world/render.gno` now branches on `t.OriginRealm == types.RealmSects` ("sect-bound (registered per sect)"). |
| F-05 (P2) `AddReputation` no amount check, over-broad allow-list | FIXED | Allow-list narrowed to `{quests}` (sects never called it — verified by grep) + `amt > 0` required (`realms/r2-players/players.gno`, `docs/CONTRACTS.md` §4). |
| F-06 (P2) `ConsumeMaterials` duplicate material → negative balance | FIXED | Duplicate non-empty material ID across the three slots now panics (`realms/r2-players/players.gno`). Latent with current recipes; no recipe repeats a material. |
| F-07 (P2) `CompleteQuest` switch has no `default` | FIXED | `default:` panics "no requirement check for quest" (`realms/r8-quests/quests.gno`). Unreachable today (ID validated above) — guards future quests. |
| F-08 (P2) `MintArtifact` validates name length only | FIXED | Now validates name charset (`rules.ValidateName`), non-empty recipient, non-negative stats (`realms/r4-artifacts/artifacts.gno`, `docs/CONTRACTS.md` §6). |
| F-09 (P2) Render echoes raw path segments (markdown injection) | FIXED | New `rules.SanitizeRender` (backtick → `'`, newline/CR → space, truncate 80 runes) applied at all 20 echo sites across the 8 `render.gno` files + `TestSanitizeRender`. |
| F-10 (P2) sect success paths partly untested; `TestIsRegisteredDefaults` order-fragile | FIXED | New `TestTransferLeadershipPromoteDemote`, `TestContribute`, `TestLeaderLeavesLastDeletesSect`; `TestIsRegisteredDefaults` now asserts on unused sect 9876 instead of sect 1. |
| F-11 (P2) `ListSects` unpaginated | FIXED | `ListSectsPaged(offset, limit)` added (`realms/r6-sects/sects.gno`, limit clamped 50) + `TestListSectsPaged`; sects + world Render lists use the first page with "Showing X of Y". |
| F-12 (P2) docs describe superseded SectID==1 binding | FIXED | `docs/CONTRACTS.md` §2/§3/§7, `p/game_types/types.gno` field comment, `frontend/README.md` updated to the registry model; `docs/ARCHITECTURE.md` was already updated by the registry worker. |

Notes: the auditor's snapshot fingerprint (Appendix A, 06:34 UTC) predates
these fixes — verdicts above were re-checked against the final tree by
the coordinator (full suite green + smoke re-run). One new testing
gotcha found during integration and recorded in `docs/CONTRACTS.md`
§13: `SetOriginCaller` called directly inside a `revive` closure does
not take effect; set the caller before `revive`.
