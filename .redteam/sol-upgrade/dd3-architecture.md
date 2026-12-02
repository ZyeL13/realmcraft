VALUE: Medium  
TITLE: Share pagination primitives and copy only the requested window  
LOCATION: realms/r2-players/players.gno:404; realms/r4-artifacts/artifacts.gno:177; realms/r6-sects/sects.gno:349  
WHAT: Extract the duplicated pagination validation and bounds arithmetic into scalar helpers in `rules`, preserving realm-specific error prefixes. In `ListPlayers`, `ListArtifacts`, and `ListSectsPaged`, calculate bounds before constructing results, reading only the requested window from `order`, the dense artifact IDs, or `liveIDs`.  
BENEFIT: Estimated from the code: these three directory reads change from O(N) record construction and temporary memory to O(k), where k ≤ 50; sect pages also deep-copy achievements only for returned records. Pagination policy and window arithmetic each gain one implementation.  
EFFORT: Medium

VALUE: Medium  
TITLE: Consolidate quest completion and reward execution  
LOCATION: realms/r8-quests/quests.gno:102; realms/r8-quests/quests.gno:184  
WHAT: Extract completion-map initialization, the completion mark, and standard `QuestDef` reward grants into one private helper used by `CompleteQuest` and guardian victory. Scope the helper to ordinary completion and rewards, with sect achievements and guardian HP renewal handled by their callers.  
BENEFIT: Code inspection identifies two completion sequences and duplicated XP/material/reputation payout blocks. One implementation also handles optional spirit rewards consistently; the Guardian currently specifies zero spirit, so this extraction preserves its present rewards.  
EFFORT: Small

VALUE: Medium  
TITLE: Adopt one player lookup convention and reuse returned records  
LOCATION: realms/r2-players/players.gno:366; realms/r3-cultivation/cultivation.gno:39; realms/r5-techniques/techniques.gno:72; realms/r6-sects/sects.gno:60  
WHAT: Add a non-panicking `players.LookupPlayer(addr) (types.Player, bool)` read and use it in the duplicated `mustHaveCharacter` implementations and other existence-plus-fetch paths, retaining caller-specific messages. In `CreateSect` at realms/r6-sects/sects.gno:96 and `JoinSect` at realms/r6-sects/sects.gno:135, reuse the initial returned player instead of discarding it and fetching again.  
BENEFIT: Estimated from the code: existence-plus-fetch paths need one player-map lookup instead of two. Each sect creation/join drops from three initial identity lookups to one and removes one redundant `GetPlayer` value copy, excluding subsequent mutator reads.  
EFFORT: Medium

VALUE: Medium  
TITLE: Give material consumption one balance-validation owner  
LOCATION: realms/r7-crafting/crafting.gno:84; realms/r2-players/players.gno:265  
WHAT: Remove `Craft`’s material-balance preflight and delegate balance validation to `players.ConsumeMaterials`. Enhance that mutator’s insufficient-material message with the material, required amount, and available amount, using the balance it already reads.  
BENEFIT: Estimated from the code: removes k `GetMaterial` calls and k duplicate balance comparisons per successful craft, where k is the number of non-empty recipe slots—one or two in current recipes, at most three. Material-balance validation and its diagnostic gain one authoritative implementation.  
EFFORT: Small

VALUE: Low  
TITLE: Initialize character caps from the existing stage rules  
LOCATION: realms/r2-players/players.gno:106; p/game_rules/rules.gno:130; p/game_rules/rules.gno:152  
WHAT: Compute Mortal HP and spirit maxima once using `rules.MaxHPForStage` and `rules.MaxSpiritForStage`, then use those values for both current and maximum fields during character creation. This aligns initialization with the existing `SetStage` implementation.  
BENEFIT: Code inspection identifies four hardcoded initializers duplicating the stage-cap rules. A Mortal-cap balance change would then update both new characters and stage transitions through the same rule functions.  
EFFORT: Small

VALUE: Low  
TITLE: Derive player-facing tuning text from rule constants  
LOCATION: realms/r3-cultivation/cultivation.gno:58; realms/r8-quests/quests.gno:155; realms/r8-quests/quests.gno:158; realms/r8-quests/quests.gno:211; p/game_rules/rules.gno:436  
WHAT: Format cultivation gains and Guardian cost/cooldown messages from their existing tuning constants. Extract a pure Guardian attempt-requirements formatter into `rules` for reuse by the quest requirement and encounter feedback.  
BENEFIT: Code inspection shows independently maintained copies of cultivation’s 8/5 gains and the Guardian’s 30-spirit, 1-herb, and 15-block requirements. Balance changes would automatically update the corresponding instructions and feedback.  
EFFORT: Small

REJECTED: Shared `requireUser` extraction—the eight implementations are tiny and already consistent; a shared helper would mostly exchange local boundary checks for argument plumbing.

REJECTED: Removing `types.Technique.SectID`—the field is explicitly retained for compatibility, and active binding already uses the registry.

REJECTED: Simplifying the Guardian-record gate at realms/r8-quests/quests.gno:84—successful fallthrough is unreachable under the supplied writers, but removing the check saves only one lookup on an already-rejected call.
