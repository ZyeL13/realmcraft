# RealmCraft — Final Report: UP-11 through UP-23 (2 Dec 2026)

The last two §5 batches of the Sol upgrade review
(`docs/UPGRADE_SOL.md`) are complete and re-submitted to Onyx
testnet as re-submission #7. This closes the review: UP-01 through
UP-23 are all fixed or verified covered.

Local HEAD: `c54c609` (Batch A `04ed3da`, Batch B `c54c609`).
VPS HEAD verified identical before re-submission.

## Batch A — cleanup (UP-11 + UP-12 + UP-13 + UP-14 + UP-22 + UP-23)

Commit `04ed3da` — "Implement UP-11+12+13+14+22+23 cleanup batch"
(24 files, 928 insertions, 371 deletions).

- **UP-11** — Batched player mutations. New players-side ops:
  `ApplyCultivate(cur, to, xp, spirit) int64` (one write: +XP,
  up-to-+spirit capped, returns spirit actually gained),
  `ApplyBreakthroughFailure(cur, to, spiritCost)` (one write:
  spirit cost + `FailedBreakthroughs++` + `BreakthroughInsightXP`),
  `ApplyBreakthroughSuccess(cur, to, xpCost, spiritCost)` (one
  write: costs + `Stage++` + caps via `MaxSpiritForStage` /
  `MaxHPForStage` + Spirit/HP renewed to the new maxima +
  `Breakthroughs++`). `Cultivate` now does an existence-only
  `HasPlayer` check, then one `ApplyCultivate`. Failure = 1 write;
  success = 1 player write + a separate `ConsumeMaterial`
  (material inventory, not the player record). Exact outcomes
  preserved — already pinned by the pre-existing
  `TestBreakthroughFailureThenSuccess` (XP 400→405 insight, spirit
  90→10, `FailedBreakthroughs` 1, spirit stone kept).
- **UP-12** — Craft's preliminary `GetMaterial` loop deleted;
  `ConsumeMaterials` already checks every material before
  deducting. Its failure message (and `ConsumeMaterial` /
  `ConsumeMaterialFor`) now names the material, the required
  amount, and the amount held:
  `"players: insufficient material: <id> (need <n>, have <m>)"`.
- **UP-13** — Count-only getters: `artifacts.CountOwned(addr)`
  (from the UP-05 `byOwner` index, O(1)),
  `techniques.LearnedCount(addr)`, `quests.CompletedCount(addr)` +
  `quests.TotalQuests()`; the world dashboard render uses these
  scalars instead of `ListByOwner` + `LearnedList` +
  `CompletedList` + `len(ListQuests())`.
- **UP-14** — `GetLocation` / `GetRecipe` / `GetTechnique` /
  `GetQuest` now dispatch on ID directly via switches; each row
  defined once; the list APIs assemble the same rows in ID order.
- **UP-22** — Architecture consolidations. (a)
  `rules.ValidatePage(offset, limit, who)` (panics with
  realm-prefixed messages, clamps limit to new `MaxPageSize = 50`)
  + `rules.PageWindow(total, offset, limit) (start, end)`; every
  realm's `validatePage` delegates with its own name (panic wording
  unchanged). (b) `players.LookupPlayer(addr) (types.Player, bool)`
  (non-panicking); used in `mustHaveCharacter` in
  cultivation/techniques/sects, `MemberSect`, `CompleteQuest`,
  `FightGuardian`, `Craft`. (c) quests `markCompleted` +
  `grantRewards` private helpers (one reward mutator: XP, spirit,
  material, reputation, each only when positive) shared by
  `CompleteQuest` and guardian victory;
  mark-completed-FIRST-then-grant order preserved. Smaller
  extractions: `formatRecipeMats` shared by `BuildCraftHistory`
  and the crafting render's `formatMats`; `guardianRequirement()`
  in rules (byte-identical string, pinned by test); guardian
  cost/cooldown/defeat text in quests + world renders; cultivation
  8/5 gains + insight XP in `Cultivate` / `Breakthrough` / render
  (new const `BreakthroughInsightXP = 5`, new const
  `GuardianHerbID = "spirit_herb"`); `CreateCharacter` caps from
  `rules.MaxHPForStage` / `MaxSpiritForStage(types.StageMortal)`
  instead of hardcoded 100/100/50/50. `SetStage` /
  `RecordBreakthrough` are KEPT (frozen binding interface). The
  report's claimed UP-22 benefit "two full ListByOwner scans" is
  stale (UP-03/UP-05 already indexed those paths) — the
  double-compute itself was still real.
- **UP-23** — `ConsumeMaterials` / `ConsumeMaterial` /
  `ConsumeMaterialFor` cache `inventory := materials[from]` once;
  `GrantSpirit` / `RestoreHP` / `DamageHP` skip the record
  write-back when the value didn't change; players render profile
  uses one direct map read instead of `HasPlayer` + `GetPlayer`;
  techniques `LearnTechnique` / `GrantTechnique` fetch the learned
  map once and reuse it; `techniques.TotalLevels(addr)` sums
  `learned[addr]` directly (used by `GuardianPower` in quests,
  replacing the `LearnedList` copy-and-sum).
- **UP-17, UP-18, UP-19 — completed in this batch, not Batch B.**
  They were inseparable from the UP-11/UP-22 work
  (`ApplyCultivate`'s return value IS the UP-17 mechanism;
  `mustHaveCharacter`'s return IS UP-18; the UP-22 render edits
  touched the same lines as UP-19). UP-17: `GrantSpirit` returns
  `int64` gained after the cap; `Cultivate` replies
  `"+8 XP, +<gained> spirit"` (e.g. `+0` at full spirit). Grants
  still +8 XP and up to +5 spirit. Partial gains of 1–4 are
  unreachable through current tuning (every spirit amount in the
  game is a multiple of 5). UP-18: `CreateSect` and `JoinSect`
  assign `mustHaveCharacter(me)`'s result to `p` and drop the
  second `players.GetPlayer(me)` call. UP-19: `rules.Locations()`
  fetched once in `renderHome`; `techniques.ListTechniques()` once
  per techniques page; `ListQuests()` once in the quests render.

Verification (Batch A): `gno fmt -diff` clean, lint clean,
**137/137 tests** (129 + 8 new), gnodev smoke **96/0/0**
(`.redteam/runs/run-20261202-up11-23-smoke/`, ports 27657/18888;
the smoke confirmed the UP-11 failure path live: "failure kept
the material (spirit_stone x2) and the stage", "dashboard records
FailedBreakthroughs 1").

## Batch B — polish (UP-15–UP-21)

Commit `c54c609` — "Implement UP-15–UP-21 polish batch"
(10 files, 424 insertions, 28 deletions). Actual content: UP-15
(verified covered), UP-16, UP-20, UP-21.

- **UP-15 — VERIFIED COVERED by UP-10, no code change.**
  `realms/r6-sects/render.gno` already has
  `sects/<id>/members/<offset>` (50/page via `ListMembersPaged` +
  the `memberOrder` index, Previous/Next links, out-of-range note
  distinct from the empty-sect text); each member row shows address,
  rank, contribution XP. Verified by rendering on a local chain:
  `sects/1` "Showing 2 of 2 members", `sects/1/members/0` lists
  both members, `sects/1/members/50` shows the out-of-range note.
- **UP-16** — `rules.MaterialLookup(id) (name string, ok bool)` is
  the single registry (one six-entry switch); `IsMaterial` and
  `MaterialName` delegate to it, preserving the fallback of
  returning an unknown ID unchanged.
- **UP-20** — The crafting home recipe list shows each result's
  stats beside the result with the artifact pages' labels:
  `**Ember Blade** — Rare Weapon (Power 25, Defense 0, Spirit Bonus 0)`,
  `**Ring of Flowing Qi** — Epic Ring (Power 0, Defense 0, Spirit Bonus 30)`,
  `**Mountain Heart Plate** — Epic Armor (Power 0, Defense 30, Spirit Bonus 0)`.
  Zero new realm reads.
- **UP-21** — (a) The techniques realm player page shows each
  learned technique's ID + energy cost + `LearnTechnique("<id>")`
  command when below max level, "max level" at the cap; the empty
  state links to the library. The same treatment was applied to the
  world's `player/<addr>/techniques` page (the page the dashboard
  links to — its Learned section was a second copy of the same
  list). (b) The crafting profile (first page only) now has a
  "Recipe checklist — your materials" section: per recipe, required
  vs owned vs shortage, holdings read once per distinct material
  (cached map), each shortage naming the harvest location
  (`harvest at Ashen Ruins (/world/locations)` etc., resolved from
  `rules.Locations()` by `MaterialID`); recipes with all materials
  held read "ready to craft".

Verification (Batch B): `gno fmt -diff` clean, lint clean,
**141/141 tests** (137 + 4 new: `TestMaterialLookup`,
`TestRenderPlayerPageActionable`, `TestRenderRecipeStats`,
`TestRenderProfileChecklist`; the cultivation home gains text
"up to +5 spirit" is also pinned by an added assertion in the
existing `TestRender`), gnodev smoke **96/0/0**
(`.redteam/runs/run-20261202-up11-23-smoke2/`, ports 27658/18889),
qrender **16/16** (`.redteam/runs/run-20261202-up11-23-qrender/`,
renamed `gnodev-qr` binary, ports 26679/8897, separate keybase):
UP-17 `+8 XP, +0 spirit` at full spirit and `+8 XP, +5 spirit`
after spending; UP-15 member pages; UP-20 stats on all three
recipes; UP-21b checklist shortages with harvest locations; UP-21a
learned lines with ID/cost/command on both technique pages; UP-13
dashboard counts ("Artifacts: 0 owned (0 equipped)", "Techniques
learned: 1", "Quests completed: 0 of 4"); UP-22 cultivation home
gains text + guardian cost text. Two script defects found and
fixed during that run (keys must exist before `gnodev local`
starts, or they are never pre-funded — `UnknownAddressError`; the
gains-text check pointed at the cultivation player page instead of
the home page) — both in the verification script, not the game
code.

## Re-submission #7 (2 Dec 2026)

Changed-package set from `git diff b7552a6..c54c609`: rules,
players, cultivation, artifacts, techniques, sects, crafting,
quests, world — everything except `types` (unchanged and live).
Parked status checked FIRST via `vm/qinertpaths` at height
1,563,599: 9/9 parked, `types` live — no changed package was live.
Simulated first (`-simulate only`, 9/9 OK), then broadcast
(`-simulate test`), same flags as `deploy.sh`
(`KEY=realmcraft7`, empty password via `-insecure-password-stdin`,
`GAS_WANTED=100000000`). One defect during the run: the broadcast
script was written to /tmp, which was 100% full (512M tmpfs) — the
script never reached the VPS and nothing broadcast; it was
rewritten under `.redteam/runs/` and re-run cleanly.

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

All 9 txs `success:true`, verified individually via
`/tx?hash=` (height + `success:true` in the `Log` field +
`GasUsed`). Heights 1563614–1563622, consecutive. Total gas used
518,693,638. Balance 95,270,100 → **94,370,100ugnot** (spent
900,000ugnot = 9 × 100,000 fee). Still **9/9 parked** afterwards
— the fresh submissions replaced the parked entries; gpao
enablement still pending. The hourly gpao watch keeps running.

## Re-submission #8 (3 Dec 2026)

No code changes since #7 — identical code, re-submitted fresh to
reset gpao's reoffer clock (same rationale as #2), after the 5th
gpao stall notice (04:32 WIB 3 Dec). VPS HEAD verified `c54c609` =
local code HEAD, tree md5-verified. Parked status checked FIRST
via `vm/qinertpaths` at height 1,588,325: 9/9 parked, `types` live
— no package was live. Simulated first (`-simulate only`, 9/9
OK), then broadcast (`-simulate test`), same flags as `deploy.sh`
(`KEY=realmcraft7`, empty password via `-insecure-password-stdin`,
`GAS_WANTED=100000000`).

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

All 9 txs `success:true`, verified individually via
`/tx?hash=` (height + `success:true` in the `Log` field +
`GasUsed`). Heights 1588363–1588371, consecutive. Total gas used
519,352,978. Balance 94,370,100 → **93,470,100ugnot** (spent
900,000ugnot = 9 × 100,000 fee). Still **9/9 parked** afterwards
— the fresh submissions replaced the parked entries; gpao
enablement still pending. The hourly gpao watch keeps running.

## Docs updated

- `docs/UPGRADE_SOL.md` — "Fixed" sections §8 (Batch A) and §9
  (Batch B) with re-submission #7 details; "Remaining open: none".
- `docs/CONTRACTS.md` — Batch A signatures/getters; Batch B
  `MaterialLookup`, recipe-stats + checklist renders, actionable
  technique lines, UP-15 covered note.
- `docs/DEPLOYMENT.md` — "Re-submission #7" section with the tx
  table.
- `docs/DEPLOYMENT.md` — "Re-submission #8" section with the tx
  table (3 Dec 2026, no code changes, fresh-submission retry).
- `docs/TUTORIAL.md` — unchanged (it already documents "Power 25"
  for Ember Blade; no Batch B fix changes a player-facing
  instruction, message, or route it documents).

## Still open (not this task)

gpao enablement: 1/10 live (`types`), 9/9 parked. When the watch
reports 10/10 live, the full live verification + frontend NOT YET
DEPLOYED banner removal follow (main agent's job).
