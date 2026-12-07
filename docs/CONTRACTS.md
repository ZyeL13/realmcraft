# RealmCraft — Interface Contracts (BINDING)

Toolchain: **gno v1.8.0** (commit `fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`,
built from gnolang/gno tag v1.8.0, Go 1.25.9). Binaries in
`~/workspace/realmcraft/.toolchain/` and `~/workspace/.go-install/gno-bin/`.
Run tests with `export PATH=$PWD/.toolchain:$PATH; gno test ./...` from
`~/workspace/realmcraft/`.

These contracts are FROZEN for this build. If a signature must change, update
this file first and notify the coordinator.

## 0. Verified toolchain facts (proven by probe in /tmp/gnoexp, 30 Nov 2026)

- Public mutating realm functions are **crossing functions**: first param
  `cur realm`, e.g. `func Foo(cur realm, x int)`. Users call them via MsgCall;
  other realms call them as `other.Foo(cross(cur), x)`.
- Caller identity inside a crossing function: `cur.Previous()` (a `realm`
  value). `cur.Previous().Address()` = immediate caller address,
  `cur.Previous().PkgPath()` = immediate caller realm path (`""` for a user
  EOA), `cur.Previous().IsUserCall()` = true only for a direct user call.
- NEVER use `chain/runtime/unsafe.OriginCaller()` for authorization
  (tx.origin phishing class; see gno-src AGENTS.md). Use `cur.Previous()`.
- Read-only functions are plain functions (no `cur` param). Cross-realm
  reads (e.g. `players.GetPlayer(addr)`) work as non-crossing calls.
- Tests: `func TestX(cur realm, t *testing.T)` in `*_test.gno`, same package.
  Test files must import every package they name (imports are file-scoped).
  `testing.SetOriginCaller(addr)` then `Foo(cross(cur))` simulates a user call.
  Cross-realm aborts are asserted with `revive(func(){ ... })` which returns
  the panic value as `any` (type-assert to `string`).
- `runtime.ChainHeight() int64` (`"chain/runtime"`); tests use
  `testing.SetHeight(n)` / `testing.SkipHeights(n)`.
- All failures are `panic("clear message")` (no error returns for auth/rules).
  A panic aborts the whole tx, so "failure costs X" mechanics must NOT panic:
  they return `(bool, string)` and persist the failure outcome instead.
- Do NOT import `gno.land/p/nt/...` (uassert/testutils/sanitize): they live in
  the gno repo examples, not in this workspace. Use plain `t.Errorf`,
  literal test addresses, and charset validation (see rules.ValidateName).
- Return VALUE copies from getters, never pointers/maps aliasing realm state.
- `init()` is the plain package init used by all seven realms to allocate
  their state maps (e.g. `func init() { players = make(...) }`).
  `init(cur realm)` is the alternative realm-init form (see foo20) — it is
  valid Gno but RealmCraft does not use it anywhere.
- `Render(path string) string` is a plain function returning markdown.

## 1. Realm paths (module names in each gnomod.toml, gno = "0.9")

| dir | module path |
|---|---|
| p/game_types | `gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types` |
| p/game_rules | `gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/rules` |
| realms/r1-world | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world` |
| realms/r2-players | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players` |
| realms/r3-cultivation | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation` |
| realms/r4-artifacts | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts` |
| realms/r5-techniques | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques` |
| realms/r6-sects | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects` |
| realms/r7-crafting | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting` |
| realms/r8-quests | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests` |

Path constants live in `p/game_types` as `RealmWorld`, `RealmPlayers`,
`RealmCultivation`, `RealmArtifacts`, `RealmTechniques`, `RealmSects`,
`RealmCrafting`, `RealmQuests`.

## 2. Shared types (p/game_types) — package `types`

```go
type Stage int
const ( StageMortal Stage = iota; StageBodyTempering; StageQiGathering;
  StageFoundation; StageGoldenCore; StageNascentSoul; StageSoulTransformation;
  StageAscendant )
func (s Stage) Name() string  // "Mortal", "Body Tempering", ...

type Player struct {
  Addr address; Name string; Stage Stage; XP int64
  HP int64; MaxHP int64; Spirit int64; MaxSpirit int64
  Reputation int64; SectID int64
  CreatedHeight int64; Breakthroughs int64; FailedBreakthroughs int64
}

type Artifact struct {
  ID int64; Owner address; Name string; Rarity int // 0 Common,1 Rare,2 Epic,3 Legendary,4 Mythic
  Category string // Weapon|Armor|Ring|Talisman|Treasure|Relic
  Power int64; Defense int64; SpiritBonus int64
  OriginRealm string; CraftedBy address; CraftHistory string; MaterialOrigin string
  CreatedHeight int64; Equipped bool
}
func RarityName(r int) string

type Technique struct {
  ID string; Name string; Desc string; MinStage Stage; EnergyCost int64
  Prereq string // technique ID or ""
  OriginRealm string // "" = open library; RealmSects = sect-bound
  SectID int64 // LEGACY, unused for binding: always 0 in the static table.
    // Sect binding lives ONLY in the techniques realm's per-sect registry
    // (sectTechniques map[int64]map[string]bool); see §7. Do not read this
    // field to decide sect access — read the registry instead.
  MaxLevel int
}

type Sect struct {
  ID int64; Name string; Motto string; Founder address; Leader address
  CreatedHeight int64; Reputation int64; MemberCount int64
  AchievementCount int64; Achievements []string
}
type Member struct {
  SectID int64; Addr address; Rank int // 0 Member, 1 Elder, 2 Leader
  JoinedHeight int64; Contribution int64
}
const ( RankMember = 0; RankElder = 1; RankLeader = 2 )

type MaterialReq struct { ID string; Amt int64 }
type Recipe struct {
  ID string; Name string; ResultName string; ResultCategory string
  ResultRarity int; ResultPower int64; ResultDefense int64; ResultSpirit int64
  Mats [3]MaterialReq; MaterialOrigin string
}

type Location struct {
  ID string; Name string; Desc string; MaterialID string; MaterialAmt int64
  MinStage Stage; Danger string
}

type QuestDef struct {
  ID string; Name string; Desc string; Requirement string
  RewardXP int64; RewardSpirit int64; RewardMaterial string; RewardMaterialAmt int64
  RewardReputation int64
}

type GuardianRecord struct {
  Attempts int64; Victories int64; Defeats int64
  LastAttemptHeight int64; LastOutcome string // "victory"/"defeat"/""
  BestPower int64
}
```

## 3. Rules (p/game_rules) — package `rules`, pure functions only

- `ValidateName(name string) bool` — 2..24 chars, `[A-Za-z0-9 _-]`, no
  leading/trailing space, no consecutive spaces.
- `StageReq(stage Stage) (xpCost, spiritCost int64, matID string, matAmt int64, chance int)`
  Table: to stage 1: 50 XP, 20 spirit, no mat, 100% chance. Stage 2: 150/40,
  no mat, 100%. Stage 3: 400/80, spirit_stone x1, 90%. Stage 4: 1000/150,
  spirit_stone x2, 80%. Stage 5: 2500/250, beast_core x1, 70%. Stage 6:
  6000/400, ancient_shard x1, 60%. Stage 7: 15000/600, ancient_shard x2, 50%.
  (Stage arg = CURRENT stage; requirement to reach stage+1.)
- `MaxSpiritForStage(stage Stage) int64` / `MaxHPForStage(stage Stage) int64` —
  caps grow with stage: spirit 50/60/90/160/260/410/610/850, HP
  100/120/150/200/260/330/410/500. INVARIANT (tested in rules_test):
  MaxSpirit(stage) >= spirit cost of breaking through FROM that stage.
  Added 30 Nov during integration: the original fixed MaxSpirit of 50 made
  stage-3+ breakthroughs unreachable (stage 2→3 costs 80 spirit).
- `BreakthroughRoll(height int64, addr address, attempts int64) int` —
  deterministic 0..99: `h = height; for each byte b of addr string: h = h*31 + int64(b); h += attempts*101; if h<0 {-h}; return h % 100`.
  Success iff roll < chance. Documented as timing-manipulable, NOT secure RNG.
- Ashen Guardian combat constants + `GuardianChance(power int64) int` —
  `GuardianPower int64 = 120` (guardian's fixed power),
  `GuardianCooldownBlocks int64 = 15`, `GuardianSpiritCost int64 = 30`,
  `GuardianHerbID string = "spirit_herb"`, `GuardianHerbCost int64 = 1`,
  `GuardianDefeatHP int64 = 20`. The ashen-guardian quest Requirement
  string is built by the unexported `guardianRequirement()` from these
  constants (UP-22), so the quest page can never describe stale tuning.
  Player combat power = `stage*20 + equipped artifact power + equipped
  defense/2 + total technique levels*10 + equipped spirit bonus/5`.
  `GuardianChance` = `clamp(30 + (power - 120), 10, 90)` percent: 30% at
  even power, +/-1% per power above/below, clamped to [10, 90]. The fight
  roll reuses `BreakthroughRoll(height, addr, attempts)` with the
  guardian attempt count, so retries never replay the same roll.
- `HarvestCooldownBlocks int64 = 10`
- `CultivateCooldownBlocks int64 = 5`; `CultivateXP int64 = 8`; `CultivateSpirit int64 = 5`;
  `BreakthroughInsightXP int64 = 5` (XP kept after a failed breakthrough, UP-22)
- `MaxPageSize int64 = 50`; `ValidatePage(offset, limit int64, who string) int64` —
  panics `"who: offset must be >= 0"` / `"who: limit must be > 0"`, clamps limit to
  MaxPageSize (UP-22: the shared pagination primitive — every realm's
  validatePage delegates to it with its own name, so the wording is
  unchanged); `PageWindow(total, offset, limit int64) (start, end int64)` —
  the `[offset, offset+limit)` window clamped to total; an offset at or past
  the end returns the empty window `(total, total)`.
- `StarterMaterials() [2]MaterialReq` — spirit_herb x2, iron_ore x1.
- `Locations() []Location` — 6 locations (verified against rules.gno):
  forgotten-mountain (spirit_stone x1, Body Tempering, "A cold, silent
  peak where spirit stones surface after storms."), azure-river
  (spirit_herb x2, Mortal, "Mist curls over blue water. Spirit herbs grow
  thick on the banks."), ashen-ruins (iron_ore x2, Body Tempering, "The
  burnt husk of an old sect. Iron ore glints in the rubble."),
  spirit-forest (beast_core x1, Qi Gathering, "Ancient trees hum with qi.
  Beast cores can be taken from fallen beasts."), sect-library
  (moon_petal x1, Qi Gathering, "Dusty shelves of forgotten manuals. Moon
  petals bloom between the pages."), celestial-trial (ancient_shard x1,
  Golden Core, "Floating stones above a sea of clouds. Ancient shards rain
  from the sky."). Material IDs: spirit_herb, iron_ore, spirit_stone,
  beast_core, moon_petal, ancient_shard. Note spirit_stone is harvestable
  at forgotten-mountain from Body Tempering — one stage BEFORE it is first
  needed (stage 2→3 breakthrough, Qi Gathering) — so the material is
  reachable in time.
- `GetLocation(id string) (types.Location, bool)`,
  `GetRecipe(id string) (types.Recipe, bool)`,
  `GetTechnique(id string) (types.Technique, bool)`,
  `GetQuest(id string) (types.QuestDef, bool)` — single-entry lookups that
  dispatch directly on ID (UP-14: no full-catalog scan — each row is
  defined once in its switch, and the list APIs assemble the same rows
  in ID order, so getter and list can never disagree).
- `IsMaterial(id string) bool` — true for the six material IDs above;
  used by players.AddMaterial / ConsumeMaterialFor to reject unknown IDs.
  Delegates to `MaterialLookup` (UP-16).
- `MaterialName(id string) string` — display names ("Spirit Herb",
  "Iron Ore", "Spirit Stone", "Beast Core", "Moon Petal", "Ancient Shard";
  unknown IDs pass through unchanged). Delegates to `MaterialLookup` (UP-16).
- `MaterialLookup(id string) (name string, ok bool)` — the single
  material registry (UP-16): one row per material; adding a material
  means adding one row here, and both functions above read it.
- `ValidateMotto(m string) bool` — at most 80 chars, same charset as
  names plus basic punctuation `.,!?'"`. `MaxMottoLen = 80`.
- `SanitizeRender(s string) string` — strips markdown-breaking characters
  (backticks → `'`, newlines/CR → space) and truncates to 80 runes before
  a caller-controlled string is interpolated into Render output (audit
  F-09, Phase 2).
- `MaxNameLen = 24`, `MinNameLen = 2`.
- `Recipes() []Recipe` — 3 recipes:
  ember-blade: 3x iron_ore -> "Ember Blade" Weapon Rare Power 25. Mats:
  iron_ore x3. MaterialOrigin "Ashen Ruins".
  spirit-ring: 2x spirit_herb + 1x spirit_stone -> "Ring of Flowing Qi" Ring
  Epic SpiritBonus 30. MaterialOrigin "Azure River Valley".
  mountain-plate: 2x iron_ore + 1x beast_core -> "Mountain Heart Plate" Armor
  Epic Defense 30. MaterialOrigin "Spirit Beast Forest".
- `Techniques() []Technique` — 6 techniques:
  ninefold-temper (Ninefold Body Tempering, min Mortal, cost 10, MaxLevel 3,
  open); void-step (Void Step, min Qi Gathering, cost 25, prereq
  ninefold-temper, MaxLevel 3, open); celestial-flame (Celestial Flame, min
  Foundation, cost 40, prereq void-step, MaxLevel 3, open);
  silent-mountain (Silent Mountain Meditation, min Mortal, cost 5, MaxLevel 5,
  open); azure-dragon (Azure Dragon Sword Art, min Qi Gathering, cost 35,
  OriginRealm RealmSects, SectID 0, MaxLevel 3, sect-bound — see note);
  crimson-oath (Crimson Oath Guard, min Foundation, cost 45, OriginRealm
  RealmSects, SectID 0, MaxLevel 3, sect-bound).
  NOTE (Phase 2 — per-sect registry, replaces the old SectID-1 binding):
  sect-bound techniques carry SectID 0 in this static table; the binding
  lives in the techniques realm's registry (`sectTechniques` map), filled
  by `sects.RegisterSectTechnique` (leader-only) and checked by
  `GrantTechnique` / `LearnTechnique` (registry lookup, not the static
  field). The `Technique.SectID` struct field is legacy/unused for
  binding — see §2.
- `Quests() []QuestDef` — 4 quests:
  first-steps (First Steps: hold >=3 spirit_herb; rewards 50 XP, 20 spirit,
  rep +2); ashen-guardian (Ashen Guardian: defeat the guardian via
  `FightGuardian` — stage >= Qi Gathering, 30 spirit + 1 spirit_herb per
  attempt, 15-block cooldown, power formula + 10-90% win chance vs guardian
  power 120; rewards 150 XP, spirit_stone x1, rep +10, granted by
  FightGuardian on victory — see §10); craftsmans-proof
  (Craftsman's Proof: own an artifact with CraftedBy == you; rewards 200 XP,
  50 spirit, rep +15); sect-oath (Sect Oath: SectID != 0; rewards 80 XP,
  10 spirit, rep +5; also records a sect achievement via sects realm).

## 4. Players realm (r2-players) — package `players`

State: `players map[address]Player`, `materials map[address]map[string]int64`,
`lastHarvest map[address]map[string]int64`, `total int64`,
`order []address` (creation order, appended in CreateCharacter — map
iteration order is not deterministic, so ListPlayers reads this slice).
Crossing (user-facing, require `cur.Previous().IsUserCall()`):
- `CreateCharacter(cur realm, name string)` — one per address (panic if
  exists), ValidateName or panic. Defaults: Stage Mortal, XP 0, HP/MaxHP 100,
  Spirit/MaxSpirit 50, Reputation 0, SectID 0, CreatedHeight =
  runtime.ChainHeight(). Grants starter materials (rules.StarterMaterials).
Crossing (interrealm mutators — verify `cur.Previous().PkgPath()` exactly):
- `GrantXP(cur realm, to address, amt int64)` — callers {cultivation, quests};
  amt > 0 or panic.
- `SpendXP(cur realm, from address, amt int64)` — callers {cultivation, sects};
  amt > 0, sufficient balance or panic.
- `GrantSpirit(cur realm, to address, amt int64) int64` — callers {cultivation, quests};
  amt > 0; cap at MaxSpirit (excess discarded). RETURNS the amount actually
  gained after the cap (UP-17 — 0 at full spirit); skips the record
  write-back when nothing changed (UP-23).
- `ApplyCultivate(cur realm, to address, xp, spirit int64) int64` — caller
  {cultivation} ONLY. One player-record write applying a cultivate session
  (+xp XP, up to +spirit spirit capped at MaxSpirit); returns the spirit
  actually gained. (UP-11: replaces the GrantXP + GrantSpirit pair in
  Cultivate.)
- `ApplyBreakthroughFailure(cur realm, to address, spiritCost int64)` —
  caller {cultivation} ONLY. One write: spirit cost + FailedBreakthroughs++
  + BreakthroughInsightXP. (UP-11: replaces SpendSpirit +
  RecordBreakthrough(false) + GrantXP(insight).)
- `ApplyBreakthroughSuccess(cur realm, to address, xpCost, spiritCost int64)` —
  caller {cultivation} ONLY. One write: XP/spirit costs + Stage++ with caps
  from MaxSpiritForStage/MaxHPForStage + Spirit/HP renewed to the new maxima
  + Breakthroughs++. (UP-11: replaces SpendXP + SpendSpirit + SetStage +
  RecordBreakthrough(true).) The older `SetStage` / `RecordBreakthrough`
  mutators are KEPT as the frozen binding interface — they are no longer
  called by Breakthrough, but they still exist with the same signatures.
- `SpendSpirit(cur realm, from address, amt int64)` — callers {cultivation,
  techniques, quests}; amt > 0, sufficient or panic.
- `SetStage(cur realm, addr address, stage types.Stage)` — caller {cultivation}.
  Sets the stage, raises MaxSpirit/MaxHP per rules, and restores Spirit/HP to
  the new maxima (breakthrough renewal).
- `SetSect(cur realm, addr address, sectID int64)` — caller {sects}.
- `AddReputation(cur realm, addr address, amt int64)` — caller {quests}
  ONLY (sects raises its own reputation internally and never calls this);
  amt must be > 0. (Audit F-05, Phase 2.)
- `AddMaterial(cur realm, to address, matID string, amt int64)` — callers
  {world, quests}; amt > 0; matID must be a known material or panic.
- `ConsumeMaterial(cur realm, from address, matID string, amt int64)` —
  callers {cultivation}; sufficient or panic
  `"players: insufficient material: <id> (need <n>, have <m>)"` (UP-12:
  the failure names the material, the required amount, and the amount
  held).
- `ConsumeMaterials(cur realm, from address, m1, m2, m3 types.MaterialReq)` —
  caller {crafting}; checks ALL three (skip empty IDs) BEFORE deducting any.
  A repeated material ID across the three slots panics (audit F-06, Phase 2).
  Failure panics with the same detailed message as ConsumeMaterial (UP-12).
- `RecordHarvest(cur realm, addr address, locID string, height int64)` —
  caller {world}.
- `RecordBreakthrough(cur realm, addr address, success bool)` — caller
  {cultivation}; increments Breakthroughs or FailedBreakthroughs.
- `DamageHP(cur realm, addr address, amt int64)` — caller {quests}; reduces
  HP by amt, floored at 0 (never negative). The quests realm caps the
  defeat damage itself so a fight never drops HP below 1. Skips the
  record write-back when HP didn't change (UP-23).
- `RestoreHP(cur realm, addr address, amt int64)` — caller {quests};
  restores HP by amt, capped at MaxHP (victory renewal). Skips the record
  write-back when HP didn't change (UP-23).
- `ConsumeMaterialFor(cur realm, from address, matID string, amt int64)` —
  caller {quests}; removes one material, sufficient balance or panic
  (same detailed message as ConsumeMaterial, UP-12);
  matID must be a known material (rules.IsMaterial) or panic.
  This is the quests realm's own narrow mutator — `ConsumeMaterial`
  stays cultivation-only and its allow-list is NOT widened.
Reads (plain functions): `HasPlayer(addr) bool`, `GetPlayer(addr) types.Player`
(panic "player not found" if missing), `LookupPlayer(addr address) (types.Player, bool)` —
the non-panicking lookup (UP-22: callers that need existence AND the record
use this instead of HasPlayer + GetPlayer), `GetMaterial(addr, matID) int64`,
`GetLastHarvest(addr, locID) int64`, `TotalPlayers() int64`,
`ListPlayers(offset, limit int64) ([]types.Player, int64)` — all players
in creation (insertion) order via the `order` slice (appended in
CreateCharacter; map iteration order is not deterministic), paginated,
plus the total count.
`TopPlayers(offset, limit int64) ([]types.Player, int64)` — top players by
XP desc, then CreatedHeight asc, then address asc (fully deterministic),
paginated, plus the total count.
Pagination rules (shared): offset < 0 or limit <= 0 panics with a clear
message; limit is clamped to 50 (never a panic); offset beyond the end
returns an empty slice + the total (not an error). Returns are value copies.
(UP-22: the validation + window arithmetic live in rules.ValidatePage /
rules.PageWindow; each realm's validatePage delegates with its own name,
so the panic wording is unchanged.)
Trust note: interrealm mutators trust the calling realm to pass the true user
address (it received it via its own `cur.Previous()`); the path check is the
enforcement point. Document this in the realm file header.
Render: `""` realm home; `"player/<addr>"` profile (incl. a `- Materials:`
line listing held materials); `"leaderboard"` top 10;
`"leaderboard/<offset>"` one page of 10 with Previous/Next links (UP-10:
an offset past the end is an empty page with an out-of-range note, not
the empty-collection text);
unknown path -> `"# The mists shift...\n\nUnknown path ..."` message.

## 5. Cultivation realm (r3-cultivation) — package `cultivation`

State: `lastCultivate map[address]int64`.
Crossing (user-facing):
- `Cultivate(cur realm) string` — user only, must have character; cooldown
  CultivateCooldownBlocks since lastCultivate (panic "still recovering" if
  too soon); one player-record write via players.ApplyCultivate
  (UP-11: was GrantXP + GrantSpirit, two mutations, plus a full-record
  fetch just to check existence); record height; return
  `"+8 XP, +<gained> spirit"` — the spirit figure is the amount actually
  gained after the cap (UP-17: +0 at full spirit), derived from
  rules.CultivateXP / rules.CultivateSpirit (UP-22).
- `Breakthrough(cur realm) (bool, string)` — user only; must have character;
  if Stage == Ascendant panic "already ascendant"; reqs from
  rules.StageReq(stage); checks XP/spirit/material (panic with clear message
  if unmet — NO state change); roll = rules.BreakthroughRoll(height, me,
  player.Breakthroughs+player.FailedBreakthroughs); if roll >= chance:
  players.ApplyBreakthroughFailure(me, cost) — one write: spirit cost +
  FailedBreakthroughs++ + BreakthroughInsightXP (UP-11, was three
  mutations); return (false, "failed..."). If success:
  players.ConsumeMaterial if matID != "", then
  players.ApplyBreakthroughSuccess(me, xpCost, spiritCost) — one write for
  the player state (UP-11, was four); return (true, "ascended to <name>").
  NOTE: on failure XP is NOT spent (only spirit), on success both are spent.
  The failure message's "+5 XP" insight figure comes from
  rules.BreakthroughInsightXP (UP-22).
Reads: `Requirements(stage types.Stage) (xp, spirit int64, matID string, matAmt int64, chance int)`,
`StageName(stage types.Stage) string`,
`LastCultivateHeight(addr address) (int64, bool)` (UP-09: read-only getter
for Render readiness — the height of the last Cultivate session and
whether the address has ever cultivated).
Render: `""` stage table + how breakthrough works; `"player/<addr>"` progress
(incl. cultivate readiness: "ready now" or remaining blocks + ready-at
height, from lastCultivate against one ChainHeight read — UP-09).

## 6. Artifacts realm (r4-artifacts) — package `artifacts`

State: `artifacts map[int64]types.Artifact`, `nextID int64` (starts at 1).
Crossing:
- `MintArtifact(cur realm, to address, name string, rarity int, category string, power, defense, spiritBonus int64, originRealm string, craftedBy address, history, materialOrigin string) int64` —
  caller {crafting} ONLY (verify PkgPath). Validate: rarity 0..4, category in
  the 6 known, name per rules.ValidateName (charset + length), recipient a
  non-empty address, stats non-negative (audit F-08, Phase 2). Assigns ID,
  CreatedHeight.
- `Transfer(cur realm, id int64, to address)` — user only, must own artifact,
  `to` must be a non-empty address and != owner. TRANSFER AUTO-UNEQUIPS
  (Phase-2 fix for the Phase-1 bug: an equipped artifact stayed Equipped
  after transfer, so the new owner owned an equipped artifact they never
  equipped): Transfer clears `Equipped` atomically with the ownership
  change. The new owner must Equip it explicitly. The sender's other
  equipped artifacts are untouched.
- `Equip(cur realm, id int64)` / `Unequip(cur realm, id int64)` — user only,
  must own; Equip unequips any other equipped artifact of same category.
Reads: `GetArtifact(id int64) (types.Artifact, bool)`,
`ListByOwner(addr address) []types.Artifact` (value copies, ID order),
`ListArtifacts(offset, limit int64) ([]types.Artifact, int64)` (ID order,
paginated, plus total),
`ListByOwnerPaged(addr address, offset, limit int64) ([]types.Artifact, int64)`
(ID order, paginated, plus total owned by addr),
`TotalArtifacts() int64`, `PlayerHasCrafted(addr address) bool`,
`CountEquipped(addr address) int`,
`CountOwned(addr address) int` (UP-13: owned-artifact count from the
owner index — the world dashboard used to load the whole owned list
just to count it),
`CountOwnedCraftedBy(addr address) int` (UP-10: how many artifacts addr
both owns AND crafted — scans only the owner's ID slice, so the crafting
profile can page the owned list while keeping the count exact).
Pagination rules: same as players (§4) — offset < 0 or limit <= 0 panics,
limit clamped to 50, offset beyond the end returns empty slice + total.
Render: `""` list/count (first page of 50 + "showing X of Y" + next-offset
hint when more); `"catalog/<offset>"` one page of 50 with Previous/Next
links (UP-10); `"artifacts/<id>"` detail with provenance;
`"player/<addr>"` that player's artifacts (first page of 50 + "showing X
of Y" + next-offset hint when more); `"player/<addr>/<offset>"` one page
of 50 with Previous/Next links (UP-10). An offset past the end is an
empty page with an out-of-range note, not the empty-collection text.

## 7. Techniques realm (r5-techniques) — package `techniques`

State: `learned map[address]map[string]int` (technique ID -> level),
`sectTechniques map[int64]map[string]bool` — the PER-SECT REGISTRY:
sect ID -> set of sect-bound technique IDs registered to that sect. This
registry is the SINGLE OWNER of the sect<->technique mapping (one map
only; no reverse map). The static table carries `SectID` 0 for every
technique; binding lives only here, so ANY sect — not just the first one
created — can own sect techniques. A sect-bound technique may be granted
to, or learned by, a player only through a sect where it is registered.
Crossing:
- `LearnTechnique(cur realm, techID string)` — user only; must have character;
  technique must exist; if already learned at MaxLevel panic; if learned,
  this call LEVELS IT UP (cost applies again); checks: stage >= MinStage,
  prereq learned (level >= 1), sect restriction (if
  tech.OriginRealm == RealmSects, the player's current SectID must have the
  technique registered — `sectTechniques[p.SectID][techID]` must be true;
  SectID 0 is rejected), energy via players.SpendSpirit(cross(cur),
  me, cost). Then level++.
  LEAVE-SECT RULE: already-learned sect techniques are KEPT (knowledge
  cannot be unlearned), but the player cannot learn/level them further and
  cannot receive new grants for them until they join a sect where the
  technique is registered. This falls out of the registry check above —
  there is no extra revocation code on leaving.
- `RegisterSectTechnique(cur realm, sectID int64, techID string)` — caller
  {sects} ONLY (exact PkgPath check). The technique must exist and its
  OriginRealm must be RealmSects; sectID must be > 0. Registers the pair
  in the registry. Registering an already-registered pair is an idempotent
  no-op success. TRUST: this realm trusts the sects realm to have verified
  sect existence + leader authority before calling (same trust model as
  GrantTechnique — techniques must NOT import sects, which would be a
  cycle: sects imports techniques).
- `RevokeSectTechnique(cur realm, sectID int64, techID string)` — caller
  {sects} ONLY (same trust model). Removes the mapping; revoking an
  unregistered pair is a safe no-op. Already-learned levels are kept.
- `GrantTechnique(cur realm, to address, techID string, sectID int64)` —
  caller {sects} ONLY; technique must exist, tech.OriginRealm == RealmSects,
  the technique must be REGISTERED to sectID in the registry
  (`sectTechniques[sectID][techID]` must be true — this replaces the old
  `tech.SectID == sectID` check), `to` must have a character, not already
  at MaxLevel; level = 1 if new else level++ (no energy cost — sect
  bestows it).
Reads: `GetTechnique(id string) (types.Technique, bool)`,
`ListTechniques() []types.Technique`, `GetLevel(addr address, techID string) int`,
`LearnedList(addr address) map[string]int` (return a COPY),
`LearnedCount(addr address) int` (UP-13: count from the learned map —
the dashboard used to copy the whole map just to count it),
`TotalLevels(addr address) int` (UP-23: sum of learned levels, summing
the map directly instead of copying it via LearnedList first),
`IsRegistered(sectID int64, techID string) bool` (registry lookup).
Render: `""` library table (sect-bound shown via OriginRealm, not SectID);
`"player/<addr>"` learned list — each learned technique shows its ID,
energy cost per level, and the `LearnTechnique("<id>")` command while
below max level ("max level" at the cap; UP-21); the empty state links
to the library (techniques realm home).

## 8. Sects realm (r6-sects) — package `sects`

State: `sects map[int64]types.Sect`, `members map[int64]map[address]types.Member`,
`nextSectID int64` (starts at 1).
Crossing (user-facing):
- `CreateSect(cur realm, name string, motto string) int64` — user only; must
  have character; ValidateName(name) (motto <= 80 chars, may be empty);
  player.SectID must be 0; cost 100 XP via players.SpendXP(cross(cur), me, 100);
  creates sect (Leader = founder), member rank Leader, players.SetSect(me, id).
  (UP-18: the mustHaveCharacter result is reused for the SectID check —
  no second GetPlayer fetch.)
- `JoinSect(cur realm, sectID int64)` — user only; sect exists; player.SectID==0;
  adds Member, MemberCount++, players.SetSect. (UP-18: same reuse.)
- `LeaveSect(cur realm)` — user only; must be in a sect; if Leader and
  MemberCount > 1 panic "transfer leadership first"; remove member,
  MemberCount--, players.SetSect(me, 0). If the last member leaves, the
  sect record is DELETED (no leaderless sect remains; the ID is never
  reused). (Audit F-01, Phase 2.)
- `TransferLeadership(cur realm, to address)` — user only; caller must be Leader;
  `to` must be a member (rank becomes Leader, caller becomes Elder).
- `Promote(cur realm, member address)` — Leader only; target Member -> Elder.
- `Demote(cur realm, member address)` — Leader only; target Elder -> Member.
- `Contribute(cur realm, xpAmt int64)` — user only; must be in a sect;
  xpAmt in 10..1000; players.SpendXP(me, xpAmt); sect.Reputation += xpAmt/10;
  member.Contribution += xpAmt.
- `GrantSectTechnique(cur realm, memberAddr address, techID string)` — user
  only; caller must be Leader or Elder of their sect; memberAddr must be a
  member of the SAME sect; then techniques.GrantTechnique(cross(cur),
  memberAddr, techID, sectID). Works for ANY technique registered to the
  caller's sect (see RegisterSectTechnique). (Techniques realm re-verifies
  the registration in its registry.)
- `RegisterSectTechnique(cur realm, techID string)` — user only; caller must
  be the LEADER of their sect (Elders excluded); registers a sect-bound
  technique to the caller's own sect via
  techniques.RegisterSectTechnique(cross(cur), sectID, techID). This and
  RevokeSectTechnique are the ONLY user-facing registration entry points.
  Registering an already-registered technique is an idempotent no-op.
- `RevokeSectTechnique(cur realm, techID string)` — user only; caller must
  be the LEADER of their sect; removes the technique's registration from
  the caller's own sect via techniques.RevokeSectTechnique. Revoking an
  unregistered technique is a safe no-op. Already-learned levels are kept.
Crossing (interrealm): `RecordAchievement(cur realm, sectID int64, name string)` —
  caller {quests} ONLY; appends to sect.Achievements (max 20, drop oldest),
  AchievementCount++, sect.Reputation += 5.
Reads: `GetSect(id int64) (types.Sect, bool)`, `ListSects() []types.Sect`,
`ListSectsPaged(offset, limit int64) ([]types.Sect, int64)` (ID order;
limit clamped to 50; offset beyond end returns empty + total),
`GetMember(sectID int64, addr address) (types.Member, bool)`,
`MemberSect(addr address) int64` (0 if none — read from players.LookupPlayer),
`GetSectReputation(id int64) int64` (panics "sect not found" if the sect
does not exist), `ListMembersPaged(sectID, offset, limit int64)
([]types.Member, int64)` (UP-10: one page of a sect's members in JOIN
order — founder first — plus the total; pages the per-sect member-order
index maintained on join/leave; offset beyond the end returns an empty
page + the total).
Render: `""` sect list (first page of 50 + Previous/Next links);
`"sects/page/<offset>"` one page of 50; `"sects/<id>"` detail incl.
members (first page of 50, join order) + achievements;
`"sects/<id>/members/<offset>"` one page of 50. An offset past the end
is an empty page with an out-of-range note, not the empty-collection text.
(UP-15 was already covered by UP-10's member pages — verified by
rendering `sects/1` + `sects/1/members/0` + `sects/1/members/50` on a
local chain: "Showing 2 of 2 members", out-of-range note at offset 50;
no code change.)

## 9. Crafting realm (r7-crafting) — package `crafting`

State: `craftCounts map[address]int64`, `totalCrafted int64`.
Crossing:
- `Craft(cur realm, recipeID string) int64` — user only; must have character;
  recipe must exist; materials are checked-and-deducted atomically by
  players.ConsumeMaterials(cross(cur), me, r.Mats[0], r.Mats[1], r.Mats[2])
  (UP-12: the preliminary GetMaterial loop is gone — ConsumeMaterials
  already checks every material before deducting any, and its failure now
  names the material, the required amount, and the amount held, so the
  old preflight's "missing <mat> x<amt>" detail is preserved in the new
  message); id := artifacts.MintArtifact(cross(cur),
  me, r.ResultName, r.ResultRarity, r.ResultCategory, r.ResultPower,
  r.ResultDefense, r.ResultSpirit, types.RealmCrafting, me,
  "Forged by <playerName> from <mats> at <origin>", r.MaterialOrigin);
  craftCounts[me]++, totalCrafted++; return id. History string format
  (built by the pure helper `BuildCraftHistory(playerName, r)`):
  `"Forged by <playerName> from 3x iron_ore at Ashen Ruins"` — build from
  recipe mats + MaterialOrigin + player name.
Reads: `GetRecipe(id string) (types.Recipe, bool)`, `ListRecipes() []types.Recipe`,
`CraftCount(addr address) int64`, `TotalCrafted() int64`.
Render: `""` recipe list + your craft count if address in path
`"player/<addr>"` (first page of 50 owned artifacts + global craft
counts); `"player/<addr>/<offset>"` one page of 50 with Previous/Next
links (UP-10; the crafted-still-owned count stays global via
`CountOwnedCraftedBy`, not page-scoped). An offset past the end is an
empty page with an out-of-range note, not the empty-collection text.
UP-20: the recipe list shows each result's stats beside the result
with the artifact pages' labels — `(Power N, Defense N, Spirit Bonus N)`.
UP-21: the profile (first page only) adds a per-recipe material
checklist — required vs owned vs shortage per material (holdings read
once per distinct material), each shortage naming the world location
that yields the material (`/world/locations`).

## 10. Quests realm (r8-quests) — package `quests`

State: `completed map[address]map[string]bool`,
`guardian map[address]types.GuardianRecord` (per-player Ashen Guardian
combat record: Attempts, Victories, Defeats, LastAttemptHeight,
LastOutcome `"victory"`/`"defeat"`/`""`, BestPower).
Crossing:
- `CompleteQuest(cur realm, questID string) string` — user only; must have
  character; quest must exist; panic "already completed" if done; per-quest
  checks (see rules.Quests): first-steps: GetMaterial(me, spirit_herb) >= 3.
  ashen-guardian: player.Stage >= StageQiGathering AND the player has a
  guardian victory on record (`Victories >= 1`) — the reward is granted
  by `FightGuardian` on victory, NOT by CompleteQuest; a victory always
  marks the quest completed first, so the victory check is unreachable
  in practice and exists as the documented gate (calling CompleteQuest
  without a victory panics "defeating the guardian"). No spirit is spent
  by CompleteQuest for ashen-guardian (the 30-spirit cost is paid per
  attempt inside FightGuardian). craftsmans-proof:
  crafting.CraftCount(me) > 0 (UP-04: exactly equivalent to the former
  artifacts.PlayerHasCrafted(me) check — every craft mints exactly one
  artifact with CraftedBy == me; PlayerHasCrafted itself is unchanged
  and still used by the artifacts Render page). sect-oath: player.SectID != 0.
  Mark completed FIRST, then grant rewards via the shared `grantRewards`
  helper (UP-22: one reward mutator — XP, spirit, material, reputation,
  each only when positive — replacing the 3–4 cross-realm calls each
  completion used to make; the completion mark itself is the shared
  `markCompleted` helper, used by CompleteQuest and the guardian victory);
  for sect-oath also sects.RecordAchievement(cross(cur), sectID, "Oathsworn").
  Return reward summary string.
- `FightGuardian(cur realm) (bool, string)` — user only; the Ashen
  Guardian combat encounter. Validation rejections panic BEFORE any
  mutation: no character; quest already completed ("guardian already
  defeated"); stage < Qi Gathering; spirit < 30; spirit_herb < 1;
  cooldown: `height - LastAttemptHeight < 15` (first attempt allowed).
  The combat OUTCOME never panics: costs (30 spirit via SpendSpirit +
  1 spirit_herb via ConsumeMaterialFor) are charged before the roll and
  persist on defeat; power = `stage*20 + equipped artifact power +
  equipped defense/2 + total technique levels*10 + equipped spirit
  bonus/5` (equipped = artifacts.ListByOwner with Equipped=true;
  technique levels = techniques.TotalLevels sum, UP-23 — the old code
  copied the learned map via LearnedList just to sum it); chance =
  `rules.GuardianChance(power)`; roll =
  `rules.BreakthroughRoll(height, me, attempts)` (attempt count AFTER
  increment); success iff roll < chance. Victory: Victories++,
  LastOutcome="victory", BestPower=max, mark completed FIRST (shared
  `markCompleted` helper), grant rewards via the shared `grantRewards`
  helper (150 XP, spirit_stone x1, rep +10 — the QuestDef rewards),
  RestoreHP to full; return (true, "Victory! ..."). Defeat: Defeats++,
  LastOutcome="defeat", DamageHP 20 floored so HP never drops below 1
  ("left barely standing", no soft-lock); return (false, "Defeat. ...").
  Attempt record (Attempts++, LastAttemptHeight, BestPower) is persisted
  before the roll in both branches.
Reads: `IsCompleted(addr, questID string) bool`, `GetQuest(id string)
  (types.QuestDef, bool)`, `ListQuests() []types.QuestDef`,
  `CompletedList(addr address) []string`,
  `CompletedCount(addr address) int` (UP-13: count from the completion
  map — the dashboard used to build the copied list just to count it),
  `TotalQuests() int` (UP-13: catalog size),
  `GetGuardianRecord(addr address) (types.GuardianRecord, bool)`,
  `GuardianPower(addr address) int64` (0 for an address with no
  character), `WinChance(addr address) int` (10..90, from live power).
Render: `""` quest list with requirements/rewards and a per-quest
  "Complete with" line — `FightGuardian()` for ashen-guardian (victory
  auto-completes it; `CompleteQuest` cannot claim it) and
  `CompleteQuest("<id>")` for the other three (UP-07); `"player/<addr>"`
  status incl. guardian record (attempts/victories/defeats, last outcome,
  best + current power, win chance — power computed once per render, chance
  derived from it, UP-08) and guardian readiness ("ready to fight again
  now" or remaining blocks + ready-at height, from LastAttemptHeight
  against one ChainHeight read — UP-09; a victory ends the fight for good).

## 11. World realm (r1-world) — package `world`

Crossing:
- `Harvest(cur realm, locID string) string` — user only; must have character;
  location must exist; player.Stage >= loc.MinStage (panic otherwise);
  cooldown: runtime.ChainHeight() - players.GetLastHarvest(me, locID) >=
  rules.HarvestCooldownBlocks (panic "the land needs time to recover" if too
  soon; first harvest allowed when last == 0); players.AddMaterial(cross(cur),
  me, loc.MaterialID, loc.MaterialAmt); players.RecordHarvest(cross(cur), me,
  locID, runtime.ChainHeight()); return message.
Reads: `GetLocation(id string) (types.Location, bool)`,
`ListLocations() []types.Location`.
Render (aggregator; call other realms' READ functions only):
- `""` — world home: what RealmCraft is, the 6 locations, how to begin
  (CreateCharacter), progression summary, links to routes.
- `"player"` — help: append address as `/player/<addr>`.
- `"player/<addr>"` — dashboard: profile (players), stage progress
  (cultivation.Requirements), cultivate readiness (from
  cultivation.LastCultivateHeight against one ChainHeight read — UP-09),
  equipped artifacts count, learned techniques, sect, quest completions,
  Ashen Guardian record (attempts/victories/defeats, last outcome,
  current power + win chance, guardian readiness — UP-09), and a "More:"
  line linking the real subpages with the shared
  `/player/<addr>/` prefix (UP-06: bare `/techniques` / `/cultivation`
  used to land on the unknown-path page). UP-13 note: the dashboard's
  counts (owned artifacts, learned techniques, completed/total quests)
  come from the count-only getters (artifacts.CountOwned,
  techniques.LearnedCount, quests.CompletedCount / quests.TotalQuests),
  not from loading the collections to count them.
- `"player/<addr>/inventory"` — materials + first page (10) of artifacts;
  `"player/<addr>/inventory/<offset>"` — one page (10) with Previous/Next
  links (UP-10).
- `"player/<addr>/techniques"` — learned techniques + library. The
  learned lines match the techniques realm page (ID, energy cost,
  `LearnTechnique("<id>")` command below max level — UP-21); the empty
  state points at the Library below.
- `"player/<addr>/cultivation"` — stage, XP progress, requirements, attempts.
- `"world"` / `"world/locations"` — location list + harvest info.
- `"world/quests"` — quest list (quests.ListQuests).
- `"artifacts"` — total count + link to artifacts realm.
- `"sects"` — sect list (first page of 50); `"sects/<offset>"` — one page
  of 50 with Previous/Next links (UP-10).
- `"leaderboard"` — players.TopPlayers(0, 10) (first page + "showing X of Y"
  + next-offset hint when more than 10); an offset past the end is an
  empty page with an out-of-range note, not the empty-collection text
  (UP-10).
- unknown -> `"# The mists shift...\n\nUnknown path ..."` message.
- Escape user names: names are charset-validated, but still never interpolate
  raw user input into markdown headers without the validated charset; sect
  mottos: validate (<= 80 chars, same charset as names + basic punctuation
  `.,!?'"-` — enforce in sects.CreateSect by rejecting other chars; document).

## 12. Dependency graph (must stay acyclic)

```
types <- rules (rules imports types)
players -> types, rules
cultivation -> players, types, rules
artifacts -> types, rules
techniques -> players, types, rules
sects -> players, techniques, types, rules
crafting -> players, artifacts, types, rules
quests -> players, artifacts, techniques, sects, types, rules
world -> players, cultivation, artifacts, techniques, sects, quests, types, rules
```
Interrealm integrations (real, tested): (1) crafting -> artifacts.MintArtifact
+ players.ConsumeMaterials; (2) sects -> techniques.GrantTechnique;
(3) quests -> sects.RecordAchievement; (4) world -> players.AddMaterial/
RecordHarvest; (5) cultivation -> players.SetStage/GrantXP/SpendXP/SpendSpirit/
ConsumeMaterial/RecordBreakthrough.
(6) quests -> players.SpendSpirit/ConsumeMaterialFor/DamageHP/RestoreHP
+ artifacts.ListByOwner + techniques.LearnedList (Ashen Guardian combat).

## 13. Test conventions (every realm)

- File `<realm>_test.gno`, package = realm package, `import "testing"`.
- Test addresses: literal `address("g1...")` — use these fixed values
  (all 42 chars, `g1` + name + zeros — verified against the test files;
  an earlier draft of this contract listed 41-char versions, one zero
  short each, which do NOT match the code):
  alice = `g1alice00000000000000000000000000000000000`,
  bob = `g1bob0000000000000000000000000000000000000`,
  carol = `g1carol00000000000000000000000000000000000`,
  dave = `g1dave000000000000000000000000000000000000`.
  (Probe-proven format: `g1` + name + zeros to 42 chars total. Other
  test files use the same shape with different names, e.g.
  `g1artpg1...`, `g1cultb...`, `g1ash...`.)
- Helper in each test file: `func asUser(cur realm, addr address)` — no;
  just call `testing.SetOriginCaller(addr)` before each user call.
- Every test function takes `(cur realm, t *testing.T)`.
- Panic/abort assertions: `revive(func(){ ... })`, type-assert to string,
  check substring. NOTE: `revive` only catches CROSS-boundary aborts
  (panics in a crossing function called via `Foo(cross(cur))`). A panic in
  a NON-crossing function called directly does NOT cross a boundary and is
  not caught by revive — test those paths through a crossing wrapper or via
  Render output instead. (Proven in /tmp/gnoexp probe.)
- `testing.SetOriginCaller` pitfall (proven 30 Nov, Phase 2 integration):
  in `TestLeaderLeavesLastDeletesSect`, calling `SetOriginCaller(lead)`
  directly inside a `revive` closure did NOT take effect — the crossing
  call inside ran as the previously-set caller (the member), so
  `LeaveSect` succeeded by leaving instead of aborting, and `secAbort`
  reported `got <nil>`. Moving the `SetOriginCaller` call to BEFORE the
  `revive`/`secAbort` fixed it. Prefer setting the caller before `revive`;
  if a `secAbort` test unexpectedly reports `got <nil>`, check this first.
  (Helper-based `secAbort` calls such as `secRegister` have worked with
  the setter inside the helper; the inline-closure shape is the one that
  bit us — do not assume either shape is safe without running the test.)
- State isolation: **package-level realm state PERSISTS across test
  functions in one `gno test` run** (proven 30 Nov: a character created in
  one test was still counted in the next). Write order-independent tests:
  use distinct addresses per test and assert RELATIVE changes (before/after
  deltas), never absolute totals. Do NOT rely on cross-test ordering.
- Required coverage per realm (minimum): happy path; duplicate/repeat rejection;
  unauthorized caller (wrong realm via a gamma-style probe or direct call with
  a different Previous realm — simplest: call the interrealm mutator as a USER
  via cross(cur) after SetOriginCaller and expect abort, since PkgPath "" !=
  expected realm path); invalid inputs (empty name, bad stage, missing
  materials, insufficient XP/spirit); double-claim where applicable.
- `gno fmt ./...` must be clean; `gno test ./...` green; `gno lint ./...` clean.

## 14. File layout per realm

```
realms/rN-name/
  gnomod.toml            # module = "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/<name>", gno = "0.9"
  <name>.gno             # implementation (package <name>)
  render.gno             # Render(path) + helpers (same package)
  <name>_test.gno        # tests
```
Pure packages: `p/game_types/types.gno`, `p/game_rules/rules.gno`
(+ `*_test.gno` for rules).
