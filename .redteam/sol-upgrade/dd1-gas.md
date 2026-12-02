VALUE: High  
TITLE: Index equipped slots instead of scanning every artifact  
LOCATION: `realms/r4-artifacts/artifacts.gno:141`; `realms/r4-artifacts/artifacts.gno:261`; `realms/r8-quests/quests.gno:251`  
WHAT: Maintain an owner/category → equipped artifact ID index in `Equip`, `Unequip`, and `Transfer`, then use its maximum six slots for equipping, counting equipment, and calculating equipped combat power. Backfill existing equipment once, preserving the current per-artifact rounding of `Defense/2` and `SpiritBonus/5`.  
BENEFIT: `Equip` and `CountEquipped` fall from O(A) global artifact scans to O(1); `GuardianPower` falls from O(A + U + T) to O(6 + T), where A is global artifacts, U is artifacts owned, and T is learned techniques. `FightGuardian` and `WinChance` inherit that improvement.

All numerical gas figures below are **illustrative source-reading ESTIMATES, not measurements**. The per-entry gas coefficients are explicitly guessed planning assumptions: the supplied code does not establish Gno v1.8.0 execution and storage costs. Tables estimate collection-dependent work, excluding fixed call overhead; their 80M crossovers are model scenarios, not established transaction limits.

For comparison, assume 12-byte names, 20 retained achievements per sect, and U = A/10. Artifact-path figures hold T at zero and show technique costs separately. Under this model, the top five at 100 entries are:

1. `CreateCharacter`: approximately 7.2M gas.
2. `ListSectsPaged`, through `ListSects`: approximately 6.0M.
3. `ListArtifacts`: approximately 2.4M.
4. `Equip`: approximately 2.0M.
5. `GuardianPower`: approximately 1.72M.

| Function and loop | Assumed cost driver | Gas at A = 10 / 100 / 1,000 | Approximate 80M crossover |
|---|---|---|---|
| **#4 `Equip`**: ranges over `artifacts` | 20k per artifact: full-record lookup/copy and ownership/equipment/category predicates | 0.20M / 2.0M / 20M | About 4,000 artifacts |
| **#5 `GuardianPower`**: calls `ListByOwner`, then ranges over returned artifacts | 16k × A global scan + 8k × U returned-record construction + 4k × U equipment checks | 0.172M / 1.72M / 17.2M, plus technique work | About 4,700 artifacts at U = A/10 and T = 0 |
| `CountEquipped`: ranges over `artifacts` | 16k per artifact: record copy and two predicates | 0.16M / 1.6M / 16M | — |

The exact ranking changes with ownership distribution and learned-technique count. The structural saving is certain: unrelated players’ artifacts stop contributing work to equipment actions and combat-power reads.  
EFFORT: Medium

VALUE: High  
TITLE: Select pagination windows before fetching and copying records  
LOCATION: `realms/r2-players/players.gno:438`; `realms/r4-artifacts/artifacts.gno:210`; `realms/r6-sects/sects.gno:368`  
WHAT: Make `ListPlayers` read only the requested window of `order`, and make `ListArtifacts` read only the requested contiguous artifact IDs, using the existing no-deletion invariants. In `ListSectsPaged`, calculate the window from `liveIDs` and call `copySect` only for that window, applying the existing pagination validation first.  
BENEFIT: Each paged function currently materializes the whole collection before slicing it. This is separate from the already-fixed leaderboard ordering and deleted-sect scan: these functions still fetch and copy every **live** record.

| Function and loop | Assumed cost driver | Gas at 10 / 100 / 1,000 records | Approximate 80M crossover |
|---|---|---|---|
| **#2 `ListSectsPaged` → `ListSects`**: ranges over `liveIDs` | 20k per sect for lookup/output construction + 2k per copied achievement; 60k per sect at 20 achievements | 0.60M / 6.0M / 60M | About 1,300 live sects |
| **#3 `ListArtifacts`**: visits IDs `1..nextID-1` | 24k per artifact for lookup, value copy, and append | 0.24M / 2.4M / 24M | About 3,300 artifacts |
| `ListPlayers`: ranges over `order` | 16k per player for lookup, value copy, and append | 0.16M / 1.6M / 16M | — |

`ListSects` itself has the same full traversal cost shown above; its nested work is counted once in the ranking. At lower achievement occupancy its cost is correspondingly smaller.

The paged implementations become O(L), or O(L × H) for sects with H ≤ 20 achievements, instead of O(N). A ten-record page removes approximately 90% of collection work at 100 records and 99% at 1,000 records; an out-of-range page can return before fetching any records. These percentages are derived from the code, not measured gas savings.  
EFFORT: Small

VALUE: Medium  
TITLE: Index folded character names  
LOCATION: `realms/r2-players/players.gno:96`  
WHAT: Replace the registration-time scan with a folded-name → address index, computing `foldName(name)` once and updating the index when registration succeeds. Backfill the index from existing players while preserving the current case-insensitive uniqueness behavior.  
BENEFIT: **Gas hotspot #1 in the illustrative model.** Every successful registration currently reads all existing player records and folds both the existing name and the unchanged candidate name on every iteration.

Assuming approximately 12k gas per player lookup/comparison and 2.5k per folded byte, two twelve-byte folds produce an estimated slope of 72k gas per existing player:

| Existing players | Estimated collection gas |
|---|---:|
| 10 | 0.72M |
| 100 | 7.2M |
| 1,000 | 72M |

The model crosses an 80M collection budget at approximately **1,100 existing players**; longer names increase the slope. The fix changes O(N × name length) into one bounded name fold and one index lookup. At 100 existing players, one registration eliminates 100 player-record reads and reduces 200 name folds to one. Its value is Medium because registration happens once per player.  
EFFORT: Medium

VALUE: Medium  
TITLE: Maintain an ordered ownership index for artifact lists  
LOCATION: `realms/r4-artifacts/artifacts.gno:223`; `realms/r4-artifacts/artifacts.gno:234`  
WHAT: Maintain an owner → ID-sorted artifact slice, appending on mint and performing ordered removal/insertion on transfer. Backfill it from existing IDs, then paginate that slice before loading records in `ListByOwnerPaged` and load only its IDs in `ListByOwner`.  
BENEFIT: Both functions currently inspect every artifact minted by everyone, even when the requested owner has no artifacts. Their modeled cost is approximately 16k × A for scanning plus 8k × U for constructing returned records:

| Function | Estimated gas at A = 10 / 100 / 1,000, U = A/10 |
|---|---|
| `ListByOwnerPaged` | 0.168M / 1.68M / 16.8M |
| `ListByOwner` | 0.168M / 1.68M / 16.8M |

These are worst-case full-scan costs regardless of requested page size. With dense ownership, U = A, each rises to approximately 0.24M / 2.4M / 24M, tying the modeled `ListArtifacts` cost.

Paged reads become O(L), and complete owner reads become O(U). Maintaining sorted slices introduces O(U_sender + U_recipient) shifting work on transfers; that is the concrete tradeoff for removing global scans while preserving current ID ordering.  
EFFORT: Medium

VALUE: Medium  
TITLE: Use the existing crafting counter for Craftsman’s Proof  
LOCATION: `realms/r8-quests/quests.gno:88`; `realms/r4-artifacts/artifacts.gno:250`  
WHAT: Have the quest check `crafting.CraftCount(me) > 0` through a new quests → crafting import. The supplied crafting path already increments that counter in the same transaction as the mint.  
BENEFIT: `PlayerHasCrafted` performs a global artifact scan despite an existing O(1) record of the same fact. A negative lookup always examines A artifacts; a positive lookup examines between one and A.

At an assumed 16k gas per artifact lookup/crafter comparison, the worst-case source-model estimate is **0.16M / 1.6M / 16M gas at 10 / 100 / 1,000 artifacts**. The quest replaces that scan with one counter lookup and adds no persistent index. Transaction rollback keeps the existing counter and mint consistent when crafting panics.  
EFFORT: Small

VALUE: Low  
TITLE: Calculate technique power without copying the learned map  
LOCATION: `realms/r5-techniques/techniques.gno:242`; `realms/r8-quests/quests.gno:256`; `realms/r8-quests/quests.gno:166`  
WHAT: Add a read helper that sums levels directly from `learned[addr]`, and use it in `GuardianPower` instead of constructing and iterating `LearnedList`. Add an internal power helper accepting the already-loaded player so `FightGuardian` can reuse its player record.  
BENEFIT: `LearnedList` copies T map entries, and `GuardianPower` immediately traverses the copy. Assuming 6k gas per copied entry and 2k per summed entry:

| Work | Estimated gas at T = 10 / 100 / 1,000 |
|---|---|
| `LearnedList` map construction | 0.06M / 0.60M / 6.0M |
| `GuardianPower` traversal of that copy | 0.02M / 0.20M / 2.0M |
| Direct sum replacing both | 0.02M / 0.20M / 2.0M |

This removes one allocation and T map writes while retaining O(T) calculation. Reusing the player also removes one `HasPlayer` lookup and one whole `GetPlayer` copy per fight. Learned IDs are bounded by the static technique library, whose size is not supplied; the 100/1,000-technique figures are content-expansion extrapolations, not established realistic current inventories.  
EFFORT: Small

REJECTED: `realms/r6-sects/sects.gno:179` — Last-member `LeaveSect` performs O(S) search/shifting in `liveIDs`; a guessed 4k-per-entry model gives roughly 0.04M / 0.40M / 4.0M at 10 / 100 / 1,000 live sects. Deletion is rare, and a position index alone cannot remove the ordered shift; a replacement ordered structure adds disproportionate complexity.

REJECTED: Bounded loops in `CompletedList`, `BuildCraftHistory`, `ConsumeMaterials`, name folding, and achievement copying — quest definitions are fixed at four, recipes/consumption have three slots, validated names have at most 24 bytes, and retained achievements have at most 20 entries. These do not acquire unbounded work as gameplay accumulates.

REJECTED: Sect-member indexing — the supplied membership actions already use direct member-map lookups; no function scans the sect’s member population.
