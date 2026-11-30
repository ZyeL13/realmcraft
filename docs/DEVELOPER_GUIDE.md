# RealmCraft — Developer Guide

Toolchain: **gno v1.8.0**. Binaries in
`~/workspace/realmcraft/.toolchain/` (`gno`, `gnokey`). The binding
interface spec is `docs/CONTRACTS.md` — read it in full before changing
anything; if a signature must change, update CONTRACTS.md first and notify
the coordinator. Do not change CONTRACTS.md silently.

## Layout

```
p/game_types/    types.gno            shared structs + realm path constants
p/game_rules/    rules.gno            pure tables: stages, locations, recipes,
                                      techniques, quests, name validation, roll
realms/r1-world/     world.gno, render.gno, world_test.gno
realms/r2-players/   players.gno, render.gno, players_test.gno
realms/r3-cultivation/  ...  realms/r8-quests/   (same shape)
frontend/        index.html, app.js    static demo page (see frontend/README.md)
docs/            CONTRACTS.md (frozen), ARCHITECTURE.md, DEVELOPER_GUIDE.md,
                 DEPLOYMENT.md, DEMO.md
```

Every realm is one Go-style Gno package: `gnomod.toml`
(`module = "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/<name>"`, `gno = "0.9"`),
`<name>.gno` (implementation), `render.gno` (`Render(path string) string`),
`<name>_test.gno` (tests). Pure packages have no `render.gno`.

## Interface rules

1. **Crossing functions first param is `cur realm`.** Public mutating
   realm functions are crossing functions: `func Foo(cur realm, x int)`.
   Users call them via MsgCall; other realms call them as
   `other.Foo(cross(cur), x)`.
2. **Authenticate users with `cur.Previous()`.**
   `cur.Previous().IsUserCall()` is true only for a direct user call;
   `cur.Previous().Address()` is the caller. Never use
   `chain/runtime/unsafe.OriginCaller()` for authorization.
3. **Authenticate realms by exact `PkgPath()`.** Interrealm mutators check
   `cur.Previous().PkgPath()` against the `types.Realm*` constants and
   panic otherwise. Add a new caller by adding its path to the allow-list
   in the owning realm — and to CONTRACTS.md §4–§10.
4. **Reads are plain functions** (no `cur` param). Cross-realm reads work
   as non-crossing calls, e.g. `players.GetPlayer(addr)`.
5. **All failures are `panic("clear message")`.** No error returns for
   auth/rules violations. The only non-panic failure is a game outcome
   (failed breakthrough), which returns `(bool, string)` and persists.
6. **Return value copies** from getters — never pointers or maps aliasing
   realm state. Copy maps before returning them.
7. **Keep the dependency graph acyclic** (see `docs/ARCHITECTURE.md`).
   If realm A needs to call realm B and B already calls A, the design is
   wrong: move the shared fact into `players`/`rules`, or invert the call.
8. **Do not import `gno.land/p/nt/...`** (uassert/testutils/sanitize) —
   they are not in this workspace. Use plain `t.Errorf`, literal test
   addresses, and `rules.ValidateName`.
9. **`Render(path string) string` returns markdown.** Escape nothing by
   hand beyond the validated charsets: player/sect names are charset-
   validated at creation; sect mottos are validated (≤ 80 chars, name
   charset + `.,!?'"-`) in `sects.CreateSect`. Never interpolate raw user
   input into a header outside those charsets.
10. **State lives in package-level vars, initialized in `init()`.**
    `init(cur realm)` only if an init is needed; omit otherwise.

## How to run tests

```sh
cd ~/workspace/realmcraft
export PATH=/home/hatch/workspace/realmcraft/.toolchain:$PATH
gno fmt ./...        # must be clean (check with gno fmt, apply by hand)
gno test ./... -v    # whole workspace; or one realm:
gno test ./realms/r1-world/ -v
```

Test conventions (CONTRACTS.md §13, enforced):

- Test file `<realm>_test.gno`, same package, `import "testing"`.
- Every test takes `(cur realm, t *testing.T)`.
- Addresses: literal bech32, 42 chars, `g1` + name + zeros, e.g.
  `g1alice00000000000000000000000000000000000` (the players realm's
  proven set: alice, bob, carol, dave, erin). Use a **distinct address per
  test** — realm state persists across test functions in one run.
- Assert **relative** changes (before/after deltas), never absolute totals.
- Simulate a user call with `testing.SetOriginCaller(addr)` then
  `Foo(cross(cur))`. Set the height with `testing.SetHeight(n)` /
  `testing.SkipHeights(n)` when a test depends on block height.
- Assert aborts with `revive(func(){ ... })` (returns the panic as `any`;
  type-assert to `string` and check a substring). Note: `revive` only
  catches cross-boundary aborts — a panic in a non-crossing function
  called directly is not caught; test those paths through a crossing
  wrapper or via Render output.
- Minimum coverage per realm: happy path; duplicate/repeat rejection;
  unauthorized caller (call an interrealm mutator as a user via
  `cross(cur)` and expect an abort); invalid inputs; double-claim where
  applicable.

### Note: sibling realms and test runs

`gno test ./realms/r1-world/` resolves imports from the local workspace
tree (via each package's `gnomod.toml` module path). If a sibling realm
directory is still empty, the run fails at setup trying to fetch it from
`rpc.gno.land` — that is a missing-sibling blocker, not a failure in your
code. The world realm was verified this way: `gno test` against
contract-shaped stub siblings (reads only, in `/tmp`) passed 8/8; the
real-workspace run will go green once r3–r8 land. Re-run the real
workspace after each sibling lands; do not edit the world realm to work
around a missing sibling.

## How to add a new realm

1. Add a row to CONTRACTS.md §1 (module path), §12 (dependency graph),
   and a new §N section with the full interface. Get the coordinator's
   agreement before writing code.
2. Add the path constant to `p/game_types/types.gno`
   (`RealmNew = "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/new"`).
3. Create `realms/rN-new/` with `gnomod.toml`, `new.gno`,
   `render.gno`, `new_test.gno` (see §14 layout).
4. Write the implementation to the contract: crossing functions for
   mutations (user auth via `cur.Previous()`, realm auth via `PkgPath()`),
   plain functions for reads, panics for rule violations.
5. If other realms must call it, add the caller to their allow-lists and
   to CONTRACTS.md. If it must call other realms, keep the graph acyclic
   and add its row to the dependency graph.
6. Write tests per the conventions above, run `gno fmt` + `gno test`,
   and add the realm to `docs/DEPLOYMENT.md` in dependency order.
7. Update `frontend/index.html` (realms table) and `docs/DEMO.md` if the
   new realm changes the playable path.

## How to add a new technique

Techniques are data, not code — they live in `rules.Techniques()`
(`p/game_rules/rules.gno`):

```go
{
    ID: "storm-fist", Name: "Storm Fist",
    Desc: "A fist like weather.",
    MinStage: types.StageQiGathering,
    EnergyCost: 30, Prereq: "ninefold-temper",
    OriginRealm: "", SectID: 0, MaxLevel: 3,
},
```

- `ID` must be unique and kebab-case; `Prereq` is another technique's ID
  (or `""`).
- For a **sect-bound** technique, set `OriginRealm: types.RealmSects`
  and `SectID` to the bound sect's ID. The enforcement already exists in
  `techniques.LearnTechnique` (sect membership check) and
  `techniques.GrantTechnique` (origin/sect re-verification) — no realm
  code changes needed. Note the current bound set is SectID 1 (the first
  sect created); binding to a later sect means that sect's ID.
- No other file changes: the world realm's techniques Render route lists
  `rules.Techniques()` automatically. Add a test in the techniques realm
  (learn at/below MinStage, prereq enforcement, sect restriction).

## How to add a new recipe

Recipes are data in `rules.Recipes()` (`p/game_rules/rules.gno`):

```go
{
    ID: "frost-ring", Name: "Ring of Frost",
    ResultName: "Ring of Frost", ResultCategory: "Ring", ResultRarity: 1,
    ResultPower: 0, ResultDefense: 0, ResultSpirit: 15,
    Mats: [3]types.MaterialReq{
        {ID: "moon_petal", Amt: 2},
    },
    MaterialOrigin: "Ancient Sect Library",
},
```

- `Mats` holds up to 3 entries; leave unused slots as zero values
  (`{ID: "", Amt: 0}`) — `players.ConsumeMaterials` skips empty IDs, and
  `crafting` checks all three before deducting any.
- `ResultCategory` must be one of Weapon|Armor|Ring|Talisman|Treasure|
  Relic; `ResultRarity` 0..4 (see `types.RarityName`).
- `MaterialOrigin` is the human-readable place the materials come from;
  it becomes part of the artifact's provenance (`CraftHistory` is built
  from the mats + origin + crafter name by the crafting realm).
- Use only material IDs in `rules.IsMaterial` (spirit_herb, iron_ore,
  spirit_stone, beast_core, moon_petal, ancient_shard). A new material ID
  requires adding it to `IsMaterial`/`MaterialName`, a location or quest
  that grants it (otherwise it is unobtainable), and a CONTRACTS.md update.
- No other file changes: crafting lists `rules.Recipes()` automatically.
  Add a test in the crafting realm (missing-material panic, atomic
  consumption, minted artifact stats + provenance).

## How to add a new quest

Quests are data in `rules.Quests()` **plus** a completion check in the
quests realm (`realms/r8-quests/quests.gno`, `CompleteQuest`):

1. Add the `QuestDef` to `rules.Quests()`: ID, name, desc, `Requirement`
   (human-readable), rewards (`RewardXP`, `RewardSpirit`,
   `RewardMaterial`/`RewardMaterialAmt`, `RewardReputation`).
2. Add the check in `CompleteQuest`'s per-quest switch, following the
   existing pattern: verify the condition (read other realms' getters
   only), apply any cost (e.g. `players.SpendSpirit`) *before* marking
   completed, then mark completed FIRST and grant rewards after.
   Reward material goes through `players.AddMaterial`; a sect-linked quest
   also calls `sects.RecordAchievement`.
3. Update CONTRACTS.md §3 (quest list) and §10 (completion check).
4. No world-realm changes: `/world/quests` lists `rules.Quests()`
   automatically. Add a test in the quests realm (condition unmet → panic,
   double-claim → panic, rewards granted exactly once).

## How to add a new location

Locations are data in `rules.Locations()` (`p/game_rules/rules.gno`):

```go
{
    ID: "ember-peaks", Name: "Ember Peaks",
    Desc: "Volcanic ridges where fire qi condenses.",
    MaterialID: "spirit_stone", MaterialAmt: 1,
    MinStage: types.StageFoundation,
    Danger: "Lava flows; ash storms.",
},
```

- `ID` must be unique and kebab-case; `MaterialID` must be a known
  material (`rules.IsMaterial`); `MinStage` gates access in
  `world.Harvest` (no code change needed).
- One material type per location — that is the design. If a location
  should grant a material nothing else grants, check the progression:
  breakthrough costs (CONTRACTS.md §3 `StageReq`) must stay obtainable
  *before* the stage that needs them (e.g. spirit_stone is needed at Qi
  Gathering, so it must be harvestable at Body Tempering at the latest).
- No other file changes: `world.ListLocations`, the world Render routes,
  and the frontend location table pick it up automatically — but update
  the frontend table and `docs/DEMO.md` by hand, and update CONTRACTS.md
  §3 (location list). Add a test in the world realm (harvest success,
  stage gate, cooldown).
