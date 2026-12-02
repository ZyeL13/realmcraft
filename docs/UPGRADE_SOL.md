# RealmCraft — Sol Upgrade Review (Round 3)

**Date:** 2 Dec 2026, ~06:46–07:53 WIB (23:46–00:53 UTC 1 Dec)
**Reviewer:** gpt-6.1-sol via OpenCode 1.19.6 + Xingchi (`custom.xingchi`,
GPT-public group, 1x rate)
**Code under review:** `~/workspace/realmcraft/` at commit `8b2d885`
(RT-01/RT-02 + SOL-01/02/03/04 all fixed; PA namespace
`g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0`; 8 realms + 2 pure packages,
~7,500 lines of `.gno`, gno v1.8.0)
**Scope:** upgrade review only — NOT a security audit. Report only —
no code changes, nothing touches the chain, keys, or wallets. All gas
measurements ran on a LOCAL gnodev chain only.

**Status (2 Dec 2026, ~08:20–09:10 WIB): UP-01 + UP-02 + UP-03 FIXED
(commit `9dda4b1`, re-submitted to Onyx as re-submission #4) — see
§ 6 "Fixed". UP-04 + UP-05 FIXED (commit `7d9a5d9`, re-submitted to
Onyx as re-submission #5) — see § 7 "Fixed". UP-06 and all other
items remain open.**

## Verdict

Yes — there is still meaningful upgrade headroom, and it is
concentrated, not scattered: **the same three structural patterns
repeat across the codebase** — (1) paged lists that materialize the
whole collection before slicing it, (2) global scans where an index
would do, and (3) Render pages that advertise function calls instead
of clickable routes. The top 5 items below are all VERIFIED against
the code, two of them MEASURED on gnodev. No item here is a
correctness bug or a security issue; the game works as designed, it
just pays O(N) on paths that could be O(page) or O(1).

## Method

1. **Chunked Sol review — 12 calls** (9 units + 3 deep dives:
   dd1-gas, dd2-render-ux, dd3-architecture), each prompt carrying
   the unit's full source plus a neutral upgrade brief (gas hotspots,
   redundant reads/writes, loop costs, Render efficiency,
   validation/UX gaps, code quality). Do-not-re-report list covered
   RT-01, RT-02, RT-03 (refuted), SOL-01 (partial selection),
   SOL-02 (live-sect index), SOL-03/SOL-04 (SanitizeRender extended).
2. **No content-filter blocks this round.** The neutral upgrade
   framing passed Xingchi on the first attempt for all 12 prompts
   (the round-2 adversarial framing had been blocked deterministically
   by `cyber_policy`; the same `sanitize()` step from
   `.redteam/gen_prompts_sol.py` was kept as a safety net).
   One transport failure: the first dd1-gas attempt died with an
   upstream interruption (`response.failed`, 0 bytes out); the retry
   succeeded. Prompts: `.redteam/prompts-upgrade/` (generator
   `.redteam/gen_prompts_upgrade.py`); driver:
   `.redteam/run_upgrade.sh` (fresh `hsurr:` surrogate per run).
3. **Triage + verification by the coordinator.** Every ranked item
   was checked against the cited code (marked VERIFIED) or measured
   on local gnodev (marked MEASURED). Sol's bare numbers are marked
   ESTIMATED and are not presented as measurements. Items that did
   not survive the check are listed in §4, not in the ranking.
4. **Deduplication.** Sol proposed the same fix from several angles
   (e.g. window-first pagination appears in players, artifacts,
   sects, dd1, and dd3; the equipped index in artifacts, quests,
   and dd1). The ranking below merges duplicates into one item with
   all affected locations.

**Sol cost:** 12 review calls + probe + 1 dd1 retry = 14 OpenCode
runs (21 session rows in OpenCode's local DB,
`~/.local/share/opencode/`). Token totals for the round window:
**647,448 input + 16,542 output + 149,386 reasoning**
(+186,913 cache reads) = **813,376 tokens**. Dollar cost is NOT
measurable: Xingchi reports `cost: 0.0` on every session (no
usage/cost in its OpenAI-compatible responses), same as round 2;
the account balance is ~$1,300 in the 1x-rate GPT-public group.
No 429/402; no call truncated. Raw outputs:
`.redteam/sol-upgrade/<unit>.md`; prompts:
`.redteam/prompts-upgrade/<unit>.txt`.

**Verification legend:** MEASURED = reproduced on local gnodev with
numbers in this report. VERIFIED = confirmed by reading the cited
code (location + behavior both check out). ESTIMATED = Sol's number
from reading the code, not re-measured.

## 1. Measured gas (local gnodev, `.redteam/measure-upgrade-gas.sh`)

Transcript: `.redteam/runs/run-20261202-005139-measure/transcript.txt`.
Same 151-key setup as the round-2 attack script; `MsgRun` via
`gnokey maketx run --simulate only`.

| N (players) | `ListPlayers(0,10)` | `ListPlayers(0,50)` | `TopPlayers(0,10)` (post-fix control) |
|---:|---:|---:|---:|
| 0 | 2,810,730 | — | — |
| 25 | 5,348,570 | — | — |
| 50 | 7,695,531 | — | — |
| 100 | 12,389,180 | — | — |
| 150 | 17,082,898 | 17,082,898 | 31,093,996 |

- **Slope is linear and constant: ~93,875 gas per registered
  player** (successive differences 93,878 / 93,873 / 93,874).
  Fixed overhead is ~2.8M gas (the N=0 call). Extrapolated,
  `ListPlayers` crosses an 80M-gas budget at **~810 players**.
- **`(0,50)` costs exactly the same as `(0,10)` at N=150**
  (17,082,898 both) — proof the full collection is copied before
  paging; page size changes nothing.
- **Cross-check on the name scan:** the last `CreateCharacter` in
  the run cost 26,552,738 gas at N=150, matching round 2's
  simulation (26,855,496). The ~143k-gas-per-player registration
  slope from round 2 reproduces.

## 2. Ranked upgrade list (highest value first)

### UP-01 — Window-first pagination for all three directory lists (High, MEASURED, Small)

- **Location:** `realms/r2-players/players.gno:438` (`ListPlayers`),
  `realms/r4-artifacts/artifacts.gno:210` (`ListArtifacts`),
  `realms/r6-sects/sects.gno:368` (`ListSectsPaged` via `ListSects`).
- **What:** slice the window first, then fetch/copy only the
  requested records — `order[offset:end]`, contiguous artifact IDs
  `offset+1..end`, `liveIDs[offset:end]` with `copySect` only for
  the window. Return early when `offset >= total`.
- **Benefit (MEASURED for players):** `ListPlayers(0,10)` falls
  from 2.81M + ~94k×N to ~2.81M + ~94k×10 at any N — at N=150
  that is 17.08M → ~3.75M; at N=800 it is the difference between
  working and exceeding 80M. The same shape holds for artifacts
  (full ID-range walk + copy per page) and sects (full directory
  copy including achievements per page) — VERIFIED by code read,
  numbers ESTIMATED there.
- **Effort:** Small per function; Medium if done as one shared
  pagination helper (dd3's version of the same item).

### UP-02 — Index folded character names (High, MEASURED, Medium)

- **Location:** `realms/r2-players/players.gno:96`
  (`CreateCharacter` uniqueness scan).
- **What:** maintain a `map[string]bool` of occupied names keyed
  by `foldName(name)`; one lookup + one insert per registration
  instead of scanning `order` and folding every existing name.
  Backfill once from existing players (on the parked deployment
  there are none yet, so the backfill is trivial).
- **Benefit (MEASURED, round 2 + cross-checked this round):**
  registration costs ~143k gas per existing player (4.99M @N=0 →
  26.55M @N=150). It already exceeds the 20M default gas-wanted
  at **N≈103** and an 80M budget at **~N≈525**. After the fix,
  registration is O(1) in player count.
- **Effort:** Medium (new index + backfill + keeping it in sync
  with the only writer, `CreateCharacter`).

### UP-03 — Index equipped slots instead of scanning every artifact (High, VERIFIED, Medium)

- **Location:** `realms/r4-artifacts/artifacts.gno:141` (`Equip`),
  `:261` (`CountEquipped`), `realms/r8-quests/quests.gno:251`
  (`GuardianPower` via `ListByOwner`).
- **What:** maintain an owner/category → equipped artifact ID
  index, updated in `Equip`, `Unequip`, and `Transfer`; use it
  for equipping, counting, and combat-power reads. Backfill once
  from existing equipped records.
- **Benefit (VERIFIED pattern; numbers ESTIMATED):** `Equip` and
  `CountEquipped` each iterate the whole `artifacts` map today
  (confirmed by code read); `GuardianPower` calls `ListByOwner`,
  which scans all IDs `1..nextID`. After the fix all three are
  O(1)-ish (bounded by the category count for power). This is the
  single change that helps fights, equips, and the dashboard at
  once. Note: dd1's model coefficients (16–24k gas per record)
  are guesses — the measured `ListPlayers` slope (~94k/record)
  suggests real per-record costs run HIGHER than dd1 modeled, so
  the saving is likely larger than its tables show, not smaller.
- **Effort:** Medium (index + three writers kept in sync).

### UP-04 — Use the existing crafting counter for Craftsman's Proof (Medium, VERIFIED, Small)

- **Location:** `realms/r8-quests/quests.gno:88`
  (`PlayerHasCrafted` call site),
  `realms/r4-artifacts/artifacts.gno:250`
  (`PlayerHasCrafted`), `realms/r7-crafting/crafting.gno:114`
  (`CraftCount`).
- **What:** have the quest check `crafting.CraftCount(me) > 0`
  instead of scanning all artifacts for `CraftedBy == addr`.
- **Benefit (VERIFIED):** `CraftCount` already exists, is
  incremented in `Craft` in the same transaction as the mint, and
  returns `craftCounts[addr]` — every craft mints exactly one
  artifact with `CraftedBy == me`, so `CraftCount > 0` is exactly
  equivalent to `PlayerHasCrafted`. This beats the alternative Sol
  proposed (a new ever-crafted flag in artifacts): no new state,
  no backfill. No import cycle: crafting imports only
  rules/types/artifacts/players and contains zero references to
  quests; reads are open (no allow-list issue).
- **Effort:** Small (one import + one call-site change).

### UP-05 — Ordered owner index for artifact lists (Medium, VERIFIED, Medium)

- **Location:** `realms/r4-artifacts/artifacts.gno:223,234`
  (`ListByOwnerPaged`, `ListByOwner`).
- **What:** maintain an owner → ID-sorted artifact slice
  (append on mint, ordered removal/insertion on transfer);
  paginate the slice before loading records.
- **Benefit (VERIFIED pattern; numbers ESTIMATED):** both
  functions inspect every artifact minted by everyone even when
  the requested owner has none. After the fix, paged reads are
  O(L) and full owner reads O(U). One fix serves three consumers:
  the artifacts pages, the world inventory (UP-10), and the
  crafting profile — plus it shrinks `GuardianPower`'s input
  (it currently calls `ListByOwner`). Trade-off: transfers pay
  O(U_sender + U_recipient) slice shifts.
- **Effort:** Medium.

### UP-06 — Fix the dashboard's broken subpage routes (Medium, VERIFIED, Small)

- **Location:** `realms/r1-world/render.gno:162` (dashboard
  "More:" line).
- **What:** build the shared `/player/<addr>/` prefix and use it
  for all three advertised subpages (inventory, techniques,
  cultivation) instead of printing bare `/techniques` and
  `/cultivation`.
- **Benefit (VERIFIED):** world `Render` only dispatches
  `player/...` and `leaderboard/...` (confirmed by the dispatch
  code) — the two bare paths land on the "Unknown path" page.
  Every player who follows the dashboard's own directions hits a
  dead end today. Trivial fix, high visibility.
- **Effort:** Small.

### UP-07 — Give the guardian quest correct completion instructions (Medium, VERIFIED, Small)

- **Location:** `realms/r8-quests/render.gno:17` (quest list page).
- **What:** make instructions quest-specific: show
  `FightGuardian` for ashen-guardian (victory auto-completes it)
  and `CompleteQuest(questID)` for the other three.
- **Benefit (VERIFIED):** the list page tells players to call
  `CompleteQuest(questID)` for all four quests, but
  `CompleteQuest` panics for ashen-guardian ("requires defeating
  the guardian (call FightGuardian)", `quests.gno:85`). Players
  are guided toward a call that can never succeed for that quest.
- **Effort:** Small.

### UP-08 — Compute guardian power once per render; write the guardian record once per fight (Medium, VERIFIED, Small)

- **Location:** `realms/r8-quests/render.gno:57,67`;
  `realms/r8-quests/quests.gno:174` (+ outcome branches).
- **What:** compute `power := GuardianPower(addr)` once and
  derive `chance := rules.GuardianChance(power)`; reuse in both
  display branches. In `FightGuardian`, drop the preliminary
  `guardian[me] = rec` write and keep only the per-outcome write.
- **Benefit (VERIFIED):** `WinChance(addr)` itself calls
  `GuardianPower(addr)` (`quests.gno:265-266`), so each render
  branch today computes power twice — two full `ListByOwner`
  scans plus two technique-list copies per page view. The record
  write is also doubled per fight; the preliminary write provides
  no rollback benefit (a panic reverts the whole tx anyway).
- **Effort:** Small.

### UP-09 — Show cooldown readiness, not just history (Medium, VERIFIED, Medium)

- **Location:** `realms/r3-cultivation/render.gno:71`;
  `realms/r1-world/render.gno:234`;
  `realms/r8-quests/render.gno:55`.
- **What:** show "ready now" or remaining blocks + ready-at
  height, from `lastCultivate` / `LastAttemptHeight` against one
  `runtime.ChainHeight()` read per render; expose a read-only
  cultivation-status getter for the world aggregator.
- **Benefit (VERIFIED):** cultivation shows only "Last cultivated
  at height N"; the quests page states the 15-block cooldown
  without computing readiness; the world dashboard shows guardian
  attempts with no availability. Players currently do block
  arithmetic by hand or submit a rejected attempt to learn they
  are on cooldown.
- **Effort:** Medium (world side needs the new getter).

### UP-10 — Make existing pagination reachable through Render (Medium, VERIFIED, Medium)

- **Location:** `realms/r2-players/render.gno:20`;
  `realms/r4-artifacts/render.gno:28`;
  `realms/r6-sects/render.gno:15`;
  `realms/r1-world/render.gno:320,358`;
  `realms/r1-world/render.gno:183`;
  `realms/r7-crafting/render.gno:36`;
  `realms/r6-sects/render.gno:56`.
- **What:** add offset routes + Previous/Next links for the
  players leaderboard, artifact catalog + owner lists, both sect
  directories, and sect member lists; distinguish an empty
  collection from an out-of-range offset (with recovery links).
- **Benefit (VERIFIED):** the players leaderboard shows only the
  first 10 with a `TopPlayers(10, 10)` function-call hint; the
  artifacts home/owner lists show only the first 50 with a
  `ListArtifacts(50, 50)` hint; the world sects page shows only
  the first 50 with no offset route; sect detail renders ALL
  members; world inventory renders ALL owned artifacts.
  **Nuance Sol missed:** the WORLD leaderboard already paginates
  (`leaderboard/<offset>` with prev/next, `render.gno:352+`), so
  browsing beyond rank 10 is possible via world — the gap is the
  players-realm page, not the feature. Also confirmed: an
  out-of-range world leaderboard offset says "No cultivators yet"
  even when the displayed total is positive (empty-page vs
  empty-collection confusion).
- **Effort:** Medium (routes + links; member pagination needs the
  per-sect address index).

### UP-11 — Batch player mutations per cultivation action (Medium, VERIFIED, Medium)

- **Location:** `realms/r3-cultivation/cultivation.gno:48,53-54,89-100`.
- **What:** add player-side operations that apply each action's
  changes in one pass (XP + spirit for `Cultivate`; costs, stage,
  and breakthrough count per `Breakthrough` outcome), and let the
  operation validate the character so `Cultivate` stops fetching
  a full player record just to check existence.
- **Benefit (VERIFIED by counting calls):** `Cultivate` performs
  2 player mutations + 1 unused `GetPlayer` copy; a failed
  breakthrough 3 mutations; a successful one 4–5. Batching cuts
  each action to one mutation.
- **Effort:** Medium (new mutators + call-site changes).

### UP-12 — Remove the duplicate material-availability check in Craft (Medium, VERIFIED, Small)

- **Location:** `realms/r7-crafting/crafting.gno:84`;
  `realms/r2-players/players.gno:265` (`ConsumeMaterials`).
- **What:** delete `Craft`'s preliminary `GetMaterial` loop and
  delegate availability validation to `ConsumeMaterials`, whose
  documented contract already checks every material before
  deducting — and improve its failure message to name the
  material, required amount, and available amount.
- **Benefit (VERIFIED):** removes one getter call + comparison
  per required material on every successful craft; validation
  gains one authoritative implementation. **Caveat:** the
  preflight's message ("missing X xN") is friendlier than the
  mutator's ("insufficient material: X") — keep the detail by
  improving the mutator message, don't just delete the loop.
- **Effort:** Small.

### UP-13 — Fetch dashboard counts without returning entire collections (Medium, VERIFIED, Medium)

- **Location:** `realms/r1-world/render.gno:141`.
- **What:** add count-only getters (artifact-count summary,
  learned-technique count, completed/total quest counts) and use
  those scalars instead of `ListByOwner` + `CountEquipped` +
  `LearnedList` + `CompletedList` + `ListQuests()` just to take
  `len`.
- **Benefit (VERIFIED):** five count-related realm reads become
  four, and four complete collection results are avoided per
  dashboard render — including a full `ListByOwner` global scan
  just to count owned artifacts.
- **Effort:** Medium (new getters; overlaps UP-05's owner index).

### UP-14 — Construct only the requested catalog record (Medium, VERIFIED, Medium)

- **Location:** `p/game_rules/rules.gno:317` (`GetLocation`),
  `:362` (`GetRecipe`), `:414` (`GetTechnique`), `:458`
  (`GetQuest`).
- **What:** make the four getters dispatch on ID directly
  instead of iterating the full catalog slice built by
  `Locations()` / `Recipes()` / `Techniques()` / `Quests()`;
  keep each row defined once, with the list APIs assembling them
  in current order.
- **Benefit (VERIFIED):** every single-record lookup today
  constructs the whole catalog (6 locations, 3 recipes, 6
  techniques, 4 quests) and then scans it. Absolute gas at
  current catalog sizes is small — this is structural hygiene
  that matters if catalogs grow.
- **Effort:** Medium.

### UP-15 — Page sect member details (Low, VERIFIED, Medium)

- **Location:** `realms/r6-sects/render.gno:56`.
- **What:** add member pages capped at 50 entries, backed by a
  per-sect address index updated on join/leave, linked from the
  sect detail page.
- **Benefit (VERIFIED):** detail rendering formats ALL member
  records today (membership records read directly, no per-member
  player fetch — Sol correctly noted that). Bounds rendering and
  output to 50 members.
- **Effort:** Medium.

### UP-16 — One material registry for recognition and display names (Low, VERIFIED, Small)

- **Location:** `p/game_rules/rules.gno:239` (`IsMaterial`,
  `MaterialName`).
- **What:** add one pure material lookup returning
  `(name string, ok bool)`; delegate both functions to it,
  preserving `MaterialName`'s fallback of returning an unknown
  ID unchanged (confirmed in code).
- **Benefit (VERIFIED):** adding a material today means updating
  two independent six-entry switch lists — a concrete drift
  source. No gas claim.
- **Effort:** Small.

### UP-17 — Report spirit actually gained (Low, VERIFIED, Small)

- **Location:** `realms/r3-cultivation/cultivation.gno:54-56`;
  `realms/r2-players/players.gno:152` (`GrantSpirit`).
- **What:** have `GrantSpirit` return the amount actually added
  after the cap, and use it in `Cultivate`'s response.
- **Benefit (VERIFIED):** `GrantSpirit` clamps at `MaxSpirit`
  (confirmed), but `Cultivate` always replies "+8 XP, +5 spirit"
  — players at/near the cap are told they gained spirit they did
  not get.
- **Effort:** Small.

### UP-18 — Reuse the character record when creating/joining a sect (Low, VERIFIED, Small)

- **Location:** `realms/r6-sects/sects.gno:98,137`.
- **What:** assign `mustHaveCharacter(me)`'s result to `p` in
  `CreateSect` and `JoinSect` and drop the subsequent
  `players.GetPlayer(me)` calls.
- **Benefit (VERIFIED):** removes one redundant full `Player`
  value copy from each create/join call. Same pattern (discard
  then re-fetch) is the dd3 "one player lookup convention" item
  in miniature.
- **Effort:** Small.

### UP-19 — Reuse catalogue results within each render (Low, VERIFIED, Small)

- **Location:** `realms/r1-world/render.gno:96-97,209,220`.
- **What:** fetch `rules.Locations()` once in `renderHome` (it is
  called twice: once for `len`, once to iterate) and
  `techniques.ListTechniques()` once per techniques page (called
  twice, lines 209 and 220).
- **Benefit (VERIFIED):** each duplicated call rebuilds a full
  catalog slice. Small absolute saving, zero risk.
- **Effort:** Small.

### UP-20 — Show artifact stats before players spend materials (Low, VERIFIED, Small)

- **Location:** `realms/r7-crafting/render.gno:26`.
- **What:** display `ResultPower`, `ResultDefense`, and
  `ResultSpirit` beside each recipe's result, using the same
  labels as the artifact pages.
- **Benefit (VERIFIED):** players can compare exact equipment
  bonuses before crafting; the fields are already in the loaded
  recipe, so zero new realm reads.
- **Effort:** Small.

### UP-21 — Make technique + crafting pages actionable (Low, VERIFIED, Small–Medium)

- **Location:** `realms/r5-techniques/render.gno:58`;
  `realms/r7-crafting/render.gno:24,34`.
- **What:** on the player technique page, show each learned
  technique's ID and energy cost plus the `LearnTechnique("<id>")`
  command when below max level, and link the empty state to the
  library. On the crafting profile, add a per-recipe checklist
  (required vs owned vs shortage, cached to one lookup per
  distinct material) with links to the matching world locations.
- **Benefit (VERIFIED):** the data is already loaded on both
  pages; players currently reconcile recipe costs against
  holdings held on separate pages by hand.
- **Effort:** Small (techniques); Medium (crafting checklist).

### UP-22 — Architecture consolidations (Medium, VERIFIED, Small–Medium)

From dd3 — three targeted extractions, no rewrites of working
systems:
- **Shared pagination primitives** (`realms/r2-players/players.gno:404`,
  `realms/r4-artifacts/artifacts.gno:177`,
  `realms/r6-sects/sects.gno:349`): extract duplicated validation
  + bounds arithmetic into scalar helpers in `rules`, and make
  the three directory reads fetch only the requested window
  (this is UP-01 implemented as one helper instead of three
  one-off fixes). Effort Medium.
- **One player lookup convention** (`realms/r2-players/players.gno:366`,
  `realms/r3-cultivation/cultivation.gno:39`,
  `realms/r5-techniques/techniques.gno:72`,
  `realms/r6-sects/sects.gno:60`): add a non-panicking
  `players.LookupPlayer(addr) (types.Player, bool)` and use it in
  the duplicated `mustHaveCharacter` implementations and other
  existence-plus-fetch paths. Each sect create/join drops from
  three identity lookups to one. Effort Medium.
- **Consolidate quest completion + reward execution**
  (`realms/r8-quests/quests.gno:102,184`): extract completion-map
  init, the completion mark, and the standard reward grants into
  one private helper used by `CompleteQuest` and guardian victory
  (overlaps UP-08's reward-batching proposal from the quests
  unit). Effort Small. Related: **one reward mutator**
  (`quests.gno:106,190`) collapsing 3–4 cross-realm reward calls
  per completion into one. Effort Medium.
- **Smaller extractions:** share recipe material formatting
  between `BuildCraftHistory` and crafting `render.gno`'s
  `formatMats` (one duplicated loop; keep player-name
  sanitization in `BuildCraftHistory`); derive player-facing
  tuning text from rule constants (cultivation 8/5 gains,
  Guardian 30-spirit/1-herb/15-block text — six independently
  repeated numbers); initialize character caps from
  `MaxHPForStage`/`MaxSpiritForStage` instead of four hardcoded
  Mortal values. All Small, all VERIFIED by code read.

### UP-23 — Small constant savings (Low, VERIFIED, Small)

Verified individually, each worth a few map lookups per call —
bundle into one cleanup pass, don't ship separately:
- Cache `inventory := materials[from]` once in
  `ConsumeMaterials`/`ConsumeMaterial`/`ConsumeMaterialFor`
  (`players.gno:260`): 6 outer lookups → 1 for three requirements.
- Skip unchanged resource assignments in `GrantSpirit` /
  `RestoreHP` / `DamageHP` (`players.gno:152`): don't write the
  `Player` record back when the value didn't change.
- One lookup for the profile record: replace
  `HasPlayer` + `GetPlayer` with a direct map read
  (`players/render.gno:41`).
- Reuse the learned map during mutations
  (`techniques.gno:115`): fetch `learned[addr]` once per
  `LearnTechnique`/`GrantTechnique` instead of two or three times.
- Sum technique levels without copying the learned map
  (`techniques.gno:242`, `quests.gno:256`): a read helper summing
  `learned[addr]` directly instead of `LearnedList`'s copy —
  note the technique catalog is 6 entries today, so this is
  trivially small in absolute terms.

## 3. Corrections to Sol's model (coordinator's notes)

- **dd1's CreateCharacter model underestimates the measured cost
  ~2x.** dd1 models ~72k gas per existing player and an 80M
  crossover at ~1,100 players. Measured (round 2, reproduced this
  round): ~143k gas per existing player — 4.99M @N=0 → 26.55M
  @N=150. The 80M crossover is ~525 players, and the 20M default
  gas-wanted is already crossed at N≈103.
- **dd1's per-entry coefficients (16–24k gas) are guesses, and the
  one measured slope runs higher.** `ListPlayers` costs ~94k gas
  per player record (copy + append), ~4–6x dd1's assumed 16k. Its
  ranking is directionally right but its tables are lower bounds:
  the upgrades are worth MORE than modeled, not less.
- **The world leaderboard already paginates.** Sol's players-unit
  item (leaderboard beyond rank 10 unreachable) is true only for
  the players-realm page; the world page has
  `leaderboard/<offset>` with Previous/Next. Ranked accordingly.
- **"Maximum six slots" for the equipped index is Sol's
  assumption, not verified.** The bound is the number of artifact
  categories; the report does not assert a specific count.
- **dd1's top-5 ranking and the unit rankings disagree on
  ordering** (dd1 ranks CreateCharacter #1 by modeled gas;
  the units rank the equipped index and pagination higher by
  frequency). This report ranks by a blend: measured cost × how
  often the path runs × effort.

## 4. Checked and rejected (not worth doing)

From Sol's own REJECTED lists, all confirmed by the coordinator:

- **Techniques catalog index** (`techniques/render.gno:51`):
  the player view scans the full catalog, but the catalog is 6
  techniques — the saving is negligible until the catalog grows.
- **Guardian computation caching:** `GuardianPower` is bounded
  arithmetic; a cache adds machinery for negligible work.
- **Removing `Recipe.Name` / `ResultName`:** separate fields by
  design (labels may diverge from artifact names).
- **Shared `requireUser` extraction:** eight tiny, consistent
  implementations; a helper would trade local checks for plumbing.
- **Removing `types.Technique.SectID`:** explicitly retained for
  compatibility; binding already uses the registry.
- **`liveIDs` position index for `LeaveSect` delete:** deletion is
  rare and the ordered shift can't be removed by an index alone.
- **Sect-member indexing for lookups:** membership actions already
  use direct member-map lookups; nothing scans the population.
- **Paginating the stage table / bounded catalogs:** fixed small
  sizes; no evidence they justify navigation.
- **Forcing one page size everywhere:** 10 leaderboard rows vs 50
  catalog rows are both reasonable; reachability matters more.
- **Ever-crafted flag in artifacts:** superseded by UP-04
  (`CraftCount` already exists — no new state needed).
- **Suppressing identical harvest-ledger writes:** no caller
  demonstrates repeated identical heights.
- **Paginating profile materials:** the profile does six direct
  keyed reads; already bounded.
- **Per-recipe material availability caching:** the home renderer
  performs no material balance reads.
- **Requiring a character to view artifact ownership:** artifacts
  intentionally belong to addresses, including ones without
  characters.

## 5. Suggested order (if the user approves a fix round)

1. **UP-01 + UP-02 + UP-03** — the three gas items with measured
   backing; all three are the same "stop scanning everything"
   shape, and together they bound every hot path (registration,
   directories, equipment, combat power).
2. **UP-04 + UP-05** — the two index items that close the
   remaining per-call scans (quest check, owner lists).
3. **UP-06 + UP-07 + UP-08 + UP-09 + UP-10** — the Render/UX
   batch: all Small except UP-09/UP-10 (Medium), all verifiable
   by reading a page, no gas risk.
4. **UP-11 + UP-12 + UP-13 + UP-14 + UP-22 + UP-23** — the
   cleanup batch (batched mutators, single-owner validation,
   count getters, catalog dispatch, architecture extractions,
   constant savings). Ship as one commit.
5. **UP-15 – UP-21** — polish, only if a release-2 pass is
   wanted; each is independently shippable.

Note: any fix round re-submits the changed packages to Onyx
(same pattern as the RT and SOL fix rounds — packages are still
parked under gpao, so fixes land in the live version via
re-submission as the same submitter). No re-submission was done
in this round.

## 6. Fixed — UP-01 + UP-02 + UP-03 (2 Dec 2026)

User approved the top three items ("Gas, kerjain UP-01 + UP-02 +
UP-03", 2 Dec 07:56 WIB). Code commit `9dda4b1` ("Implement UP-01
window-first pagination, UP-02 name index, UP-03 equipped-slot
index"); 7 files changed (players, artifacts, sects, quests + their
tests). Only UP-01/02/03 — UP-04/UP-05 and all other items untouched.

- **UP-01:** window-first pagination — `ListPlayers` slices
  `order[offset:end]` and copies only the window; `ListArtifacts`
  fetches only IDs `offset+1..end`; `ListSectsPaged` slices
  `liveIDs[offset:end]` and deep-copies only window sects. Exact
  semantics preserved (ordering, offset/limit, total). Tests:
  `TestListPlayersWindowFirst`, `TestListArtifactsWindowFirst`,
  `TestListSectsPagedWindowFirst` (differential vs raw state).
- **UP-02:** folded-name index `names map[string]bool` in players
  (keyed by the existing `foldName` helper) — one lookup + one insert
  per registration; RT-01 semantics unchanged (same panic message).
  Test: `TestNameIndexRetainsEarlyNames`.
- **UP-03:** equipped-slot index `equipped map[address]map[string]int64`
  in artifacts (owner → category → artifact ID), maintained in
  Equip/Unequip/Transfer; new `EquippedList(addr)` feeds
  `GuardianPower` directly; `ListByOwner` unchanged (UP-05 out of
  scope). Test: `TestEquippedList`; GuardianPower values unchanged
  (existing `TestGuardianPowerFormula`).

Gas before → after (gnodev, same 150-key scenario as § 2;
before `.redteam/runs/run-20261202-011135-upfix/measure.txt`, after
`.redteam/runs/run-20261202-012209-upfix/measure.txt`, after-numbers
reproduced identically in 3 runs):

| Call | Before | After | Improvement |
|---|---|---|---|
| `ListPlayers(0,10)` @N=150 | 17,082,898 | 5,105,419 | 3.35x |
| `CreateCharacter` @N=150 | 26,552,738 | 11,356,406 | 2.34x |
| `ListArtifacts(0,10)` @K=15 | 4,058,175 | 3,524,917 | 1.15x (K=10→15: +480,228 → +25,300) |
| `CountEquipped` @K=0→15 | 2,389,934 → 3,727,777 | 2,457,692 at every K | exactly flat (O(1)) |
| `GuardianPower` @K=0→15 | 7,081,364 → 8,772,936 | 7,248,490 at every K | exactly flat (O(1)) |
| `Equip(1)` @K=5→15 | 3,411,946 → 4,356,846 | 3,717,414 → 3,810,024 | slope +94k → +9.3k/artifact |
| `ListSectsPaged(0,1)` @S=2 | 3,953,636 | 3,819,521 | S=1→S=2: +91,819 → +5,777 |

Honest residual: reads/writes still carry state-load cost, so
`ListPlayers`/`CreateCharacter` are not perfectly flat (slopes
~15.7k and ~43k gas/player remain, vs ~95k/~146k before); the small
fixed overhead at tiny N is real (`CreateCharacter` @N=0 costs ~288k
more than before — the index insert). Verification: `gno fmt -diff`
clean, lint clean, **112/112 tests** (107 + 5 new), gnodev smoke
96/0/0. Re-submission #4 (players, artifacts, sects, quests only):
4/4 `success:true`, heights 1561623–1561626, balance 96,570,100 →
96,170,100ugnot; still 9/9 parked. Full table:
`docs/DEPLOYMENT.md` § Re-submission #4.

## 7. Fixed — UP-04 + UP-05 (2 Dec 2026)

User approved the next two items ("Lanjut", 2 Dec 08:41 WIB, after the
UP-01+02+03 round). Code commit `7d9a5d9` ("Implement UP-04 CraftCount
for Craftsman's Proof, UP-05 ordered owner index"); 5 files changed
(artifacts, quests + their tests, `docs/CONTRACTS.md` § 10 — one
clause naming the new quest check, no signature changed). Only
UP-04/UP-05 — UP-06 and all other items untouched.

- **UP-04:** Craftsman's Proof now reads `crafting.CraftCount(me) > 0`
  instead of `artifacts.PlayerHasCrafted(me)`. Equivalence verified by
  code read: `Craft` increments the counter in the same transaction as
  the mint, and every craft mints exactly one artifact with
  `CraftedBy == me`. No new state, no backfill, no import cycle
  (crafting imports only rules/types/artifacts/players).
  `PlayerHasCrafted` is NOT deleted: the artifacts Render page still
  uses it for its "Has crafted" line — it cannot use `CraftCount`
  (that would be an artifacts → crafting → artifacts import cycle).
  Test: `TestCraftsmansProofUsesCraftCount` (count 0 → abort; count 1
  after one craft; still 1 after transfer-away; quest completes);
  the RT-02 test `TestCraftsmansProofAfterTransferAway` still passes
  unchanged.
- **UP-05:** ordered owner index `byOwner map[address][]int64` in
  artifacts (owner → ascending artifact IDs). Writers: `MintArtifact`
  (append — IDs strictly increasing, so the slice stays sorted) and
  `Transfer` (binary-search ordered removal from the sender, ordered
  insertion into the recipient). Readers: `ListByOwnerPaged` pages the
  ID slice first and loads only the window; `ListByOwner` loads only
  the owner's IDs. `GuardianPower` untouched (already on the UP-03
  equipped index). Tests: `TestListByOwnerPagedWindowFirst`
  (differential vs full-scan oracle, offset/limit matrix incl. edges,
  zero-artifact owner) and `TestOwnerIndexTransferKeepsOrder` (middle
  insertion, transfer to an empty slice, append at the end, ownership
  agrees with the index).

Gas before → after (gnodev, M5 scenario: one crafter mints 15
ember-blades, IDs 1–2 transferred to a second owner; before
`.redteam/runs/run-20261202-014328-up05/measure.txt`, after
`.redteam/runs/run-20261202-015420-up05/measure.txt`; measurement
script `.redteam/measure-up05.sh`, isolated gnodev binary + ports
26677/8899 + separate keybase):

| Call | Before | After | Improvement |
|---|---|---|---|
| `ListByOwnerPaged(target,0,10)` @K=15 | 4,132,099 | 3,290,863 | slope ~91k → ~5.1k/artifact (18x); K=15 −20% |
| `ListByOwner(target)` @K=15 | 3,930,037 | 3,090,764 | same shape; K=15 −21% |
| `CompleteQuest(craftsmans-proof)` sim @K=5→15 | 6,880,028 → 6,930,648 | 6,710,587 at every K | exactly flat (O(1)) |
| `Craft` (mint, real tx) #15 | 7,658,102 | 8,042,658 | +384,556 (one extra index store) |
| `Transfer` sim @K=15 | 3,199,891 | 4,248,789 | +1,048,898 fixed (see below) |

Correction to this report's own prediction: the trade-off is NOT the
O(U) slice shifts. A focused probe
(`.redteam/measure-up05-probe.sh`, 3 identical runs) simulated
Transfer of the OLDEST crafter artifact (#3, shifts 12 slice
elements) vs the NEWEST (#15, no shifts) at K=15: 4,248,789 vs
4,249,016 — a 227-gas difference. The ~+1.03M Transfer surcharge and
the ~+360–385k Craft surcharge are FIXED costs of the index stores
(two stores per transfer, one per mint), not of the shifts. Reads
dominate the game while transfers are rare, so the trade stands — but
the write surcharge is real and flat. Residual: the read calls' K=0
base rose ~+204k (the new map loads even when empty); slopes are
~5.1k gas/artifact, not zero.

Verification: `gno fmt -diff` clean, lint clean, **115/115 tests**
(112 + 3 new), gnodev smoke 96/0/0. Re-submission #5 (artifacts,
quests only): 2/2 `success:true`, heights 1562075 and 1562077 (not
consecutive — 1562076 is another submitter's tx), balance 96,170,100
→ 95,970,100ugnot; still 9/9 parked. Full table:
`docs/DEPLOYMENT.md` § Re-submission #5.

## 5. Fixed — UP-06–UP-10 Render/UX batch (2 Dec 2026, commit `da7d7af`)

User approved §5 step 3 ("Gas", 2 Dec 09:13 WIB). All five items
implemented, verified, and re-submitted as re-submission #6 (7/7
`success:true`, heights 1562585–1562606; full table:
`docs/DEPLOYMENT.md` § Re-submission #6).

- **UP-06 — Fixed.** `realms/r1-world/render.gno`: the dashboard
  "More:" line builds the shared `/player/<addr>/` prefix and uses
  it for inventory, techniques, and cultivation. Verified on local
  gnodev: the dashboard shows
  `` `/player/<addr>/inventory` ``, `` `/player/<addr>/techniques` ``,
  `` `/player/<addr>/cultivation` `` and no bare `/techniques` or
  `/cultivation`. Regression test:
  `TestRenderDashboardLinksAndReadiness`.
- **UP-07 — Fixed.** `realms/r8-quests/render.gno`: the quest list
  is quest-specific — ashen-guardian shows "Complete with:
  `FightGuardian()`" (victory auto-completes it) and the other
  three show "Complete with: `CompleteQuest(\"<id>\")`". The page
  never prints `CompleteQuest("ashen-guardian")` anymore. Verified
  by rendering the quest list on local gnodev. Regression test:
  `TestRenderGuardianInstructions`.
- **UP-08 — Fixed.** `realms/r8-quests/render.gno` +
  `quests.gno`: the status page computes `power :=
  GuardianPower(addr)` once and derives `chance :=
  rules.GuardianChance(power)`, reusing both in the display
  branches; `FightGuardian` drops the preliminary `guardian[me] =
  rec` write (per-outcome writes kept — a panic reverts the tx
  anyway). Note, correcting this report: the benefit text's "two
  full ListByOwner scans" was stale — UP-03 moved GuardianPower to
  the equipped index and UP-05 indexed owner lists, so the saving
  is smaller now; the double-compute itself was still real. The
  outcome is identical: status page shows "Combat power 126 — win
  chance 36%", matching the live getters, and the existing
  `TestFightGuardianDefeatAndCooldown` (which pins the post-defeat
  record exactly) still passes. Regression test:
  `TestRenderGuardianPowerChanceConsistent`.
- **UP-09 — Fixed.** `realms/r3-cultivation/cultivation.gno` +
  `render.gno`, `realms/r8-quests/render.gno`,
  `realms/r1-world/render.gno`: new read-only getter
  `LastCultivateHeight(addr) (int64, bool)`; the cultivation player
  page, the quest status page, and the world dashboard show "ready
  now" or remaining blocks + ready-at height, each against one
  `runtime.ChainHeight()` read per render. Verified on local gnodev
  at known heights: first cultivate at height 24 → "ready in 3
  blocks (height 29)" at 26, "ready now" at 29; guardian defeat at
  height 98 → "Ready to fight again in 10 blocks (height 113)" at
  103, "Ready to fight again now" at 113 (dashboard shows the same
  readiness). Regression tests:
  `TestRenderCultivateReadiness`, `TestRenderGuardianReadiness`.
- **UP-10 — Fixed.** `realms/r2-players/render.gno`,
  `realms/r4-artifacts/render.gno` + `artifacts.gno`,
  `realms/r6-sects/render.gno` + `sects.gno`,
  `realms/r1-world/render.gno`, `realms/r7-crafting/render.gno`:
  offset routes + Previous/Next links for the players leaderboard
  (`leaderboard/<offset>`, 10/page), artifact catalog
  (`catalog/<offset>`, 50/page) + owner lists
  (`player/<addr>/<offset>`, 50/page), both sect directories
  (`sects/page/<offset>`, `sects/<offset>`, 50/page), sect member
  lists (`sects/<id>/members/<offset>`, 50/page, join order via the
  new per-sect `memberOrder` index maintained on join/leave), the
  world inventory (`player/<addr>/inventory/<offset>`, 10/page), and
  the crafting profile (`player/<addr>/<offset>`, 50/page). An
  out-of-range offset is an empty page with an out-of-range note
  and a recovery link — never the empty-collection text; the world
  leaderboard's out-of-range page no longer says "No cultivators
  yet" when the total is positive. New getter
  `CountOwnedCraftedBy(addr)` (artifacts) keeps the crafting
  profile's crafted-still-owned count exact while its list pages.
  Verified on local gnodev at page 1 / page 2 / out-of-range with
  12 characters, 11 artifacts, and a 2-member sect. Regression
  tests: `TestLeaderboardPaged`, `TestCatalogPaged`,
  `TestOwnerPaged`, `TestCountOwnedCraftedBy`,
  `TestListMembersPaged`, `TestRenderSectMembersPaged`,
  `TestRenderInventoryPaged`, `TestRenderSectsPaged`,
  `TestRenderPlayerPaged`.

Verification: `gno fmt -diff` clean, lint clean, **129/129 tests**
(115 + 14 new), gnodev smoke 96/0/0, qrender verification 85/0 on
an isolated local chain (renamed `gnodev-qr` binary, ports
26679/8897, separate keybase). `docs/CONTRACTS.md` updated for the
new routes and getters; `docs/TUTORIAL.md` §11 lists the full
subpage routes and the new paged Render routes. Re-submission #6
(players, artifacts, cultivation, sects, crafting, quests, world):
7/7 `success:true`, heights 1562585–1562606, total gas
410,653,921; balance 95,970,100 → 95,270,100ugnot; still 9/9
parked. Gas-wanted lesson: sects used 80,628,494 gas — past the old
80M `deploy.sh` cap — so the default is now 100M.

Remaining open from this review: UP-11 onwards.

## 8. Fixed — UP-11 + UP-12 + UP-13 + UP-14 + UP-22 + UP-23 cleanup batch (2 Dec 2026, commit `04ed3da`)

Scope note: this commit also completed UP-17, UP-18, and UP-19, which
were inseparable from the UP-11/UP-22 work (ApplyCultivate's return
value IS the UP-17 mechanism; mustHaveCharacter's return IS UP-18; the
UP-22 render edits touched the same lines as UP-19). Batch B below
therefore covers UP-15, UP-16, UP-20, and UP-21 only.

- UP-11: new players-side batched ops — `ApplyCultivate` (one write:
  +XP, up-to-+spirit capped, returns spirit actually gained),
  `ApplyBreakthroughFailure` (one write: spirit cost +
  `FailedBreakthroughs++` + `BreakthroughInsightXP`), and
  `ApplyBreakthroughSuccess` (one write: costs + `Stage++` + caps via
  `MaxSpiritForStage`/`MaxHPForStage` + Spirit/HP renewed to the new
  maxima + `Breakthroughs++`). `Cultivate` now does an existence-only
  `HasPlayer` check, then one `ApplyCultivate`. Failure = 1 write;
  success = 1 player write + a separate `ConsumeMaterial` (material
  inventory, not the player record). Exact outcomes preserved — already
  pinned by the pre-existing `TestBreakthroughFailureThenSuccess`
  (XP 400→405 insight, spirit 90→10, `FailedBreakthroughs` 1, spirit
  stone kept).
- UP-12: Craft's preliminary `GetMaterial` loop deleted;
  `ConsumeMaterials` already checks every material before deducting.
  Its failure message (and `ConsumeMaterial`/`ConsumeMaterialFor`)
  now names the material, the required amount, and the amount held:
  `"players: insufficient material: <id> (need <n>, have <m>)"`.
- UP-13: count-only getters — `artifacts.CountOwned(addr)` (from the
  UP-05 `byOwner` index, O(1)), `techniques.LearnedCount(addr)`,
  `quests.CompletedCount(addr)` + `quests.TotalQuests()`; the world
  dashboard render uses these scalars instead of `ListByOwner` +
  `LearnedList` + `CompletedList` + `len(ListQuests())`.
- UP-14: `GetLocation`/`GetRecipe`/`GetTechnique`/`GetQuest` now
  dispatch on ID directly via switches; each row defined once; the
  list APIs assemble the same rows in ID order.
- UP-17 (done in this batch): `GrantSpirit` now returns `int64` gained
  after the cap; `Cultivate` replies `"+8 XP, +<gained> spirit"` (e.g.
  `+0` at full spirit). Grants still +8 XP and up to +5 spirit.
  Partial gains of 1–4 are unreachable through current tuning (every
  spirit amount in the game is a multiple of 5). `scripts/smoke-gnodev.sh`
  assertion updated to a regex; `docs/TUTORIAL.md` (3 spots) and
  `docs/DEMO.md` updated to "up to +5 spirit".
- UP-18 (done in this batch): `CreateSect` and `JoinSect` assign
  `mustHaveCharacter(me)`'s result to `p` and drop the second
  `players.GetPlayer(me)` call.
- UP-19 (done in this batch): `rules.Locations()` fetched once in
  `renderHome`; `techniques.ListTechniques()` once per techniques page
  (`allTechs`); `ListQuests()` once in the quests render (`allQuests`).
- UP-22: (a) `rules.ValidatePage(offset, limit, who)` (panics with
  realm-prefixed messages, clamps limit to new `MaxPageSize = 50`) +
  `rules.PageWindow(total, offset, limit) (start, end)`; every realm's
  `validatePage` delegates with its own name (panic wording unchanged).
  (b) `players.LookupPlayer(addr) (types.Player, bool)` (non-panicking);
  used in `mustHaveCharacter` in cultivation/techniques/sects,
  `MemberSect`, `CompleteQuest`, `FightGuardian`, `Craft`. (c) quests
  `markCompleted` + `grantRewards` private helpers (one reward mutator:
  XP, spirit, material, reputation, each only when positive) shared by
  `CompleteQuest` and guardian victory; mark-completed-FIRST-then-grant
  order preserved. Smaller extractions: `formatRecipeMats` shared by
  `BuildCraftHistory` and the crafting render's `formatMats`;
  `guardianRequirement()` in rules (byte-identical string, pinned by
  test); guardian cost/cooldown/defeat text in quests + world renders;
  cultivation 8/5 gains + insight XP in `Cultivate`/`Breakthrough`/
  render (new const `BreakthroughInsightXP = 5`, new const
  `GuardianHerbID = "spirit_herb"`); `CreateCharacter` caps from
  `rules.MaxHPForStage`/`MaxSpiritForStage(types.StageMortal)` instead
  of hardcoded 100/100/50/50. `SetStage`/`RecordBreakthrough` are
  KEPT (frozen binding interface). The report's claimed UP-22 benefit
  "two full ListByOwner scans" is stale (UP-03/UP-05 already indexed
  those paths) — the double-compute itself was still real.
- UP-23: `ConsumeMaterials`/`ConsumeMaterial`/`ConsumeMaterialFor`
  cache `inventory := materials[from]` once; `GrantSpirit`/`RestoreHP`/
  `DamageHP` skip the record write-back when the value didn't change;
  players render profile uses one direct map read instead of
  `HasPlayer` + `GetPlayer`; techniques `LearnTechnique`/`GrantTechnique`
  fetch the learned map once and reuse it;
  `techniques.TotalLevels(addr)` sums `learned[addr]` directly (used
  by `GuardianPower` in quests, replacing the `LearnedList` copy).

Verification: `gno fmt -diff` clean, lint clean, **137/137 tests**
(129 + 8 new: `TestCatalogDispatchEquivalence`,
`TestGuardianRequirementText`, `TestValidatePageAndPageWindow`,
`TestLookupPlayer`, `TestCultivateSpiritMessage`,
`TestLearnedCountAndTotalLevels`, `TestCompletedCountAndTotalQuests`,
`TestCountOwned`), gnodev smoke 96/0/0 (isolated run dir
`.redteam/runs/run-20261202-up11-23-smoke/`, ports 27657/18888; the
smoke confirmed the UP-11 failure path live: "failure kept the
material (spirit_stone x2) and the stage", "dashboard records
FailedBreakthroughs 1"). `docs/CONTRACTS.md` updated for the new
signatures/getters. Re-submission #7 (combined with Batch B — one
re-submission of only the changed packages): rules
`sc6vK5N1XDP9av/YxetEnluwD8Am1EJ1U0YZTYr+dFE=` h1563614, players
`jQD90S4JHuGCE5c81PzlQWLBBPoR6TVd/pJ7tgMOBOg=` h1563615, artifacts
`bYAFD9XW6rfy9X+KpLDAcZM/fH0ykGETOAFlbaHfsII=` h1563616, cultivation
`o9Mh6hfy2UHBRA2miXWN6hUKxYUT/FlHJX+gGNZHrjg=` h1563617, techniques
`RQ32Arhgh62SF68tbbdMjdOFUoKosy/OlHV5N3RBtfw=` h1563618, sects
`oxz1iMDjMtPTEgJLjscMKm/mRDaF4mpJdl+KZGCZl+c=` h1563619, crafting
`m8bSk4J1FYr4zjCYivIvYk9UqdxkyZmxOn+uO9ylLSQ=` h1563620, quests
`2gqUAqyUispQ4mecRBfi2iXxXu07VdhjPwXs/rEr4pk=` h1563621, world
`stjDD621SLUrWdocpo7DZm8uZDHUChm97kWsLhnje74=` h1563622; all 9
`success:true`, total gas 518,693,638; balance 95,270,100 →
94,370,100ugnot; still 9/9 parked.

## 9. Fixed — UP-15–UP-21 polish batch (2 Dec 2026, commit TBD)

Actual content: UP-15 (verified covered by UP-10, no code change),
UP-16, UP-20, UP-21. UP-17, UP-18, and UP-19 were already completed
in Batch A above (commit `04ed3da`).

- UP-15: VERIFIED COVERED by UP-10 — `realms/r6-sects/render.gno`
  already has `sects/<id>/members/<offset>` (50/page via
  `ListMembersPaged` + the `memberOrder` index, Previous/Next links,
  out-of-range note distinct from the empty-sect text); each member
  row shows address, rank, contribution XP. Verified by rendering on
  a local chain (qrender run
  `.redteam/runs/run-20261202-up11-23-qrender/`, 16/16 checks):
  `sects/1` "Showing 2 of 2 members", `sects/1/members/0` lists
  both members, `sects/1/members/50` shows the out-of-range note.
  No code change; noted in `docs/CONTRACTS.md`.
- UP-16: `rules.MaterialLookup(id) (name string, ok bool)` is the
  single registry (one six-entry switch); `IsMaterial` and
  `MaterialName` delegate to it, preserving the fallback of returning
  an unknown ID unchanged.
- UP-20: the crafting home recipe list shows each result's stats
  beside the result with the artifact pages' labels:
  `**Ember Blade** — Rare Weapon (Power 25, Defense 0, Spirit Bonus 0)`,
  `**Ring of Flowing Qi** — Epic Ring (Power 0, Defense 0, Spirit Bonus 30)`,
  `**Mountain Heart Plate** — Epic Armor (Power 0, Defense 30, Spirit Bonus 0)`.
  Zero new realm reads.
- UP-21: (a) the techniques realm player page shows each learned
  technique's ID + energy cost + `LearnTechnique("<id>")` command
  when below max level, "max level" at the cap; the empty state links
  to the library. The same treatment was applied to the world's
  `player/<addr>/techniques` page (the page the dashboard links to —
  its Learned section was a second copy of the same list). (b) The
  crafting profile (first page only) now has a "Recipe checklist —
  your materials" section: per recipe, required vs owned vs shortage,
  holdings read once per distinct material (cached map), each shortage
  naming the harvest location (`harvest at Ashen Ruins
  (/world/locations)` etc., resolved from `rules.Locations()` by
  `MaterialID`); recipes with all materials held read "ready to craft".

Verification: `gno fmt -diff` clean, lint clean, **141/141 tests**
(137 + 4 new: `TestMaterialLookup`,
`TestRenderPlayerPageActionable`, `TestRenderRecipeStats`,
`TestRenderProfileChecklist`; the cultivation home gains text
"up to +5 spirit" is also pinned by an added assertion in the
existing `TestRender`), gnodev smoke 96/0/0 (isolated run dir
`.redteam/runs/run-20261202-up11-23-smoke2/`, ports 27658/18889), qrender verification
**16/16** on an isolated local chain (renamed `gnodev-qr` binary,
ports 26679/8897, separate keybase): UP-17 `+8 XP, +0 spirit` at
full spirit and `+8 XP, +5 spirit` after spending; UP-15 member
pages; UP-20 stats on all three recipes; UP-21b checklist shortages
with harvest locations; UP-21a learned lines with ID/cost/command
on both technique pages; UP-13 dashboard counts ("Artifacts: 0 owned
(0 equipped)", "Techniques learned: 1", "Quests completed: 0 of 4");
UP-22 cultivation home gains text + guardian cost text.
`docs/CONTRACTS.md` updated (MaterialLookup, recipe-stats +
checklist renders, actionable technique lines, UP-15 covered note).
`docs/TUTORIAL.md` unchanged — it already documents "Power 25" for
Ember Blade and no Batch B fix changes a player-facing instruction,
message, or route it documents. Re-submission #7 (combined with
Batch A — one re-submission of only the changed packages): same 9
txs as Batch A above (heights 1563614–1563622, all `success:true`,
total gas 518,693,638; balance 95,270,100 → 94,370,100ugnot; still
9/9 parked).

Remaining open from this review: none — UP-01 through UP-23 are all
fixed or verified covered.

