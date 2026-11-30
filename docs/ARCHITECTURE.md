# RealmCraft — Architecture

A cultivation RPG on Gno.land (gno v1.8.0). Eight realms, two pure packages.
The binding interface spec is `docs/CONTRACTS.md` — this document explains
*why* it is shaped that way. If the two disagree, CONTRACTS.md wins.

## Dependency graph

```
types  <-  rules          (rules imports types; both pure, no state)
players    -> types, rules
cultivation -> players, types, rules
artifacts  -> types, rules
techniques -> players, types, rules
sects      -> players, techniques, types, rules
crafting   -> players, artifacts, types, rules
quests     -> players, artifacts, techniques, sects, types, rules
world      -> players, cultivation, artifacts, techniques, sects, quests, types, rules
```

The graph is acyclic by construction. Deployment order follows it
(see `docs/DEPLOYMENT.md`): `types`, `rules`, `players`, then
`cultivation` / `artifacts` / `techniques` (any order), `sects`,
`crafting`, `quests`, `world` last — the world realm is the Render
aggregator and reads every other realm.

Real cross-realm integrations (each is a tested call path, not a diagram):

1. `crafting -> artifacts.MintArtifact` + `players.ConsumeMaterials`
   (a craft atomically consumes materials, then mints).
2. `sects -> techniques.GrantTechnique` (a sect bestows a sect-bound
   technique on a member).
3. `quests -> sects.RecordAchievement` (the Sect Oath quest writes into
   the sect's legacy).
4. `world -> players.AddMaterial` + `players.RecordHarvest` (harvest).
5. `cultivation -> players.SetStage` / `GrantXP` / `SpendXP` /
   `SpendSpirit` / `ConsumeMaterial` / `RecordBreakthrough`.
6. `quests -> players.SpendSpirit` / `ConsumeMaterialFor` / `DamageHP` /
   `RestoreHP` + `artifacts.ListByOwner` + `techniques.LearnedList`
   (Ashen Guardian combat: the quests realm owns the encounter and its
   per-player record; it reads equipped artifacts and technique levels
   and charges costs through the players realm's quests-only mutators).

## Trust model

- **Users authenticate via `cur.Previous()`.** A user-facing crossing
  function requires `cur.Previous().IsUserCall()` and takes the address
  from `cur.Previous().Address()`. Never use
  `chain/runtime/unsafe.OriginCaller()` for authorization (tx.origin
  phishing class — a malicious contract could otherwise call on a user's
  behalf). Each realm's `requireUser` helper enforces this.
- **Realms authenticate each other by exact package path.** An interrealm
  mutator (e.g. `players.GrantXP`) checks
  `cur.Previous().PkgPath()` against an allow-list of realm paths
  (`types.RealmCultivation`, `types.RealmQuests`, …) and panics otherwise.
  The path constants live in `p/game_types` and are the single source of
  truth. A user calling such a mutator directly has `PkgPath() == ""` and
  is rejected.
- **Trust is transitive at one hop.** An interrealm mutator trusts the
  calling realm to pass the true user address — that realm authenticated
  the user itself via its own `cur.Previous()`. The path check is the
  enforcement point; there is no deeper attestation. Documented in every
  realm file header (see `realms/r2-players/players.gno`).
- **Reads are open.** Read-only functions are plain functions (no `cur`
  param). Any realm — and any user, via `Render`/`qeval` — can read any
  realm's public state. There is no private on-chain state in RealmCraft;
  privacy comes from not storing secrets, never from access control.
- **Failures are panics with clear messages.** No error returns for
  auth/rules violations; a panic aborts the whole transaction, so no
  partial state change can land. The one exception is the breakthrough
  *failure outcome*: a failed breakthrough is a game event, not a rule
  violation, so `Breakthrough` returns `(false, "...")` and persists the
  failed attempt (spirit is spent, XP is not) instead of panicking.
- **Getters return value copies**, never pointers or maps aliasing realm
  state (e.g. `techniques.LearnedList` returns a copy of the map).

## State ownership

One owner per fact; everyone else reads through that owner's functions.

| Fact | Owner | Readers (via) |
|---|---|---|
| Character (stage, XP, HP, spirit, reputation, sect id) | `players` (`players` map) | all realms (`GetPlayer`, `HasPlayer`, `TopPlayers`) |
| Material inventory | `players` (`materials` map) | world, cultivation, crafting, quests (`GetMaterial`) |
| Harvest ledger (last harvest height per location) | `players` (`lastHarvest` map) | world (`GetLastHarvest`) |
| Last cultivate height | `cultivation` | cultivation only |
| Artifacts | `artifacts` (`artifacts` map, `nextID` from 1) | world, crafting, quests (`ListByOwner`, `GetArtifact`, `PlayerHasCrafted`) |
| Learned techniques (level per technique) | `techniques` (`learned` map) | world, sects, quests (`LearnedList`, `GetLevel`; quests sums levels for guardian combat power) |
| Sects + members + achievements | `sects` (`sects`, `members` maps, `nextSectID` from 1) | world, quests (`ListSects`, `GetSect`, `GetMember`) |
| Craft counts | `crafting` (`craftCounts`, `totalCrafted`) | crafting only (+ world home via artifacts total) |
| Quest completions | `quests` (`completed` map) | world (`CompletedList`, `IsCompleted`) |
| Ashen Guardian combat record | `quests` (`guardian` map) | world, quests render (`GetGuardianRecord`, `GuardianPower`, `WinChance`) |
| Static tables (locations, recipes, techniques, quests, stage costs) | `rules` (pure functions, no state) | everyone |

No realm writes another realm's maps. All cross-realm writes go through
the owning realm's public crossing functions, which enforce their own
caller checks. The world realm holds **no game state at all** — its
`Harvest` writes only via `players`, and its `Render` only reads.

## Original mechanics

### Living Artifacts provenance

An artifact is not just stats. Every artifact carries `OriginRealm`,
`CraftedBy`, `CraftHistory`, and `MaterialOrigin` — e.g.
`"Forged by Wren from 3x iron_ore at Ashen Ruins"`. Provenance is written
once at mint time by `crafting` (via `artifacts.MintArtifact`) and is
inspectable forever by any realm or reader (`/player/<addr>/inventory`,
`/artifacts/<id>`). A crafted artifact is therefore a permanent,
attributable record: quests can check `PlayerHasCrafted(addr)` (did *you*
forge it?) and anyone can trace an artifact back to the hands and the
ground it came from. Transfer and equip do not rewrite provenance.

### Realm-Bound Techniques

Most techniques are open library: meet the stage, know the prerequisite,
pay spirit, learn it. Two techniques — Azure Dragon Sword Art and Crimson
Oath Guard — are **sect-bound**: they carry `OriginRealm == RealmSects`.
Binding is **per-sect, in a registry owned by the techniques realm**:
`sectTechniques map[int64]map[string]bool` (sect ID → set of technique
IDs registered to that sect). The static table carries `SectID == 0` for
every technique — the `Technique.SectID` field is legacy and unused for
binding — so any sect, not just the first one created, can own sect
techniques, and the same technique can be registered to many sects
independently.

Registration is leader-only through the sects realm:
`sects.RegisterSectTechnique` (caller must be the Leader of their own
sect) calls `techniques.RegisterSectTechnique`, which verifies the caller
is exactly the sects realm and trusts it to have verified sect existence
and leader authority (techniques cannot import sects — that would be a
cycle — so the PkgPath check is the enforcement point, the same trust
model as `GrantTechnique`). Re-registering is an idempotent no-op;
`sects.RevokeSectTechnique` removes a registration (no-op if absent).

Binding is enforced twice, both against the registry:
`sects.GrantSectTechnique` (Leader/Elder, same-sect member) bestows any
technique registered to the caller's sect, and
`techniques.GrantTechnique` re-verifies the registration; and
`techniques.LearnTechnique` refuses a sect-bound technique unless the
player's current sect has it registered. A technique can therefore be
*owned by a community*, not just by a player — and leaving the sect means
losing access to learning it further, while keeping what was already
learned: already-learned sect techniques are KEPT (knowledge cannot be
unlearned), but the player cannot learn/level them further and cannot
receive new grants for them until they join a sect where the technique is
registered. That rule falls out of the `LearnTechnique` registry check;
there is no revocation on leaving.

### Sect Legacy

A sect accumulates more than members: `Reputation` (raised by member
contributions, 1 rep per 10 XP contributed, and by quest achievements),
`AchievementCount`, and an `Achievements` list (capped at 20, oldest
dropped). Achievements are written cross-realm — the Sect Oath quest calls
`sects.RecordAchievement` — so a sect's legacy is a shared record of what
its members did in the wider world, readable from the world realm's sect
list. Leadership is a real responsibility: a leader cannot leave while
other members remain without transferring leadership first.

### Deterministic breakthrough roll

`rules.BreakthroughRoll(height, addr, attempts)` returns 0..99:
`h = height; for each address byte b: h = h*31 + b; h += attempts*101;
roll = |h| % 100`. Success iff `roll < chance`. It is **documented as
timing-manipulable, not secure randomness**: a player can read the height
and choose when to attempt — "choose an auspicious hour" is an intended
mechanic, not a bug. Attempt count is part of the input, so retries do not
replay the same roll. Costs are asymmetric by design: on failure only
spirit is spent (plus a small +5 XP "insight"); on success XP, spirit, and
materials are all spent and the stage advances.

### Ashen Guardian combat

The quests realm owns the game's first combat encounter — no new realm,
no circular dependency (quests already owned quest completion state).
`FightGuardian()` is the only fight entry point, and it follows the
same failure discipline as `Breakthrough`: a *defeat is a game event,
not a rule violation*, so it returns `(false, "...")` and persists the
spent costs and the defeat record instead of panicking. Only validation
rejections panic, before any mutation: no character, quest already
completed, stage below Qi Gathering, spirit below 30, fewer than 1
spirit herb, or a fight inside the 15-block cooldown.

Power is computed from live state, not stored stats: `stage*20 +
equipped artifact power + equipped defense/2 + total technique
levels*10 + equipped spirit bonus/5`. The guardian's power is a fixed
120 (`rules.GuardianPower`); win chance is `clamp(30 + (power - 120),
10, 90)`. The roll reuses `rules.BreakthroughRoll(height, addr,
attempts)` with the guardian attempt count, so the same
timing-manipulable, "choose an auspicious hour" mechanic governs
breakthroughs and fights alike, and retries never replay a roll.

Costs are charged before the roll and persist even on defeat: 30 spirit
(`players.SpendSpirit`) + 1 spirit herb (via the quests-only
`players.ConsumeMaterialFor` — `ConsumeMaterial` itself stays
cultivation-only and its allow-list was not widened). A defeat costs 20
HP through the quests-only `players.DamageHP`, floored so HP never
drops below 1 ("left barely standing") — there is no soft-lock, and
cultivation is untouched (no HP regen was added there). A victory marks
the ashen-guardian quest completed first, grants its rewards (150 XP,
spirit_stone x1, rep +10), and restores HP to full via the quests-only
`players.RestoreHP` ("the guardian's fall renews you"). Because the
reward is granted by `FightGuardian`, `CompleteQuest("ashen-guardian")`
can no longer double-grant: a victory always completes the quest, so a
later claim aborts as "already completed", and a claim without a victory
aborts as "defeat the Ashen Guardian first".

### Harvest cooldowns

Each location recovers independently: `players.lastHarvest[addr][locID]`
stores the block height of the last harvest there, and `world.Harvest`
requires `now - last >= rules.HarvestCooldownBlocks` (10 blocks), with
the first harvest always allowed (`last == 0`). Cooldowns are per
(player, location), so harvesting Azure River does not block the Ashen
Ruins — the world stays wide even while one spot rests. The check happens
before any state change, and the harvest ledger is written only after the
material grant succeeds, so a failed grant can never leave a stale
cooldown behind.
