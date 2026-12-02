VALUE: Medium  
TITLE: Compute guardian power once per render  
LOCATION: realms/r8-quests/render.gno:57; realms/r8-quests/render.gno:67  
WHAT: Compute `power := GuardianPower(addr)` once and derive `chance := rules.GuardianChance(power)`. Reuse these values in both guardian display branches.  
BENEFIT: For an existing character, reduces two artifact/technique traversals to one and two full player snapshots to one per render. Estimated from code: approximately 50% less power-calculation work; total render gas savings are unmeasured.  
EFFORT: Small

VALUE: Medium  
TITLE: Index equipped artifacts for combat-power reads  
LOCATION: realms/r8-quests/quests.gno:252  
WHAT: Add an artifact-realm getter that calculates combat contribution from an equipped-artifact index maintained by equipment and ownership mutations. Preserve the per-artifact calculation `Power + Defense/2 + SpiritBonus/5`, including its integer rounding.  
BENEFIT: Estimated from visible loops: power calculation changes from O(A + T) to O(E + T), where A is owned artifacts, E is equipped artifacts, and T is learned techniques. Saves visiting unequipped inventory on every fight and power display, at the cost of maintaining the index; gas is unmeasured.  
EFFORT: Medium

VALUE: Medium  
TITLE: Batch and centralize quest reward grants  
LOCATION: realms/r8-quests/quests.gno:106; realms/r8-quests/quests.gno:190  
WHAT: Introduce one quests-authorized player mutator that applies XP, spirit, material and reputation rewards in the existing order, and invoke it from both completion paths. Place it after completion marking and, for guardian victories, after HP restoration.  
BENEFIT: Estimated from call sites: guardian reward dispatch falls from three cross-realm calls to one; quests awarding all four fields fall from four to one. Also centralizes duplicated reward handling and accommodates future guardian spirit rewards consistently; player-internal read savings cannot be established from the supplied code.  
EFFORT: Medium

VALUE: Medium  
TITLE: Give the guardian quest the correct completion instructions  
LOCATION: realms/r8-quests/render.gno:17  
WHAT: Make the instructions quest-specific: show `FightGuardian` for ashen-guardian and explain that victory automatically completes the quest and grants rewards. Show `CompleteQuest(questID)` for the other quests.  
BENEFIT: Removes guidance toward a call that cannot successfully complete the guardian quest: before victory its requirement fails, and after victory it is already completed. Concrete UX improvement established from the control flow; avoided failed-call gas is unmeasured.  
EFFORT: Small

VALUE: Low  
TITLE: Reuse player snapshots and avoid unnecessary copies  
LOCATION: realms/r8-quests/quests.gno:68; realms/r8-quests/quests.gno:167; realms/r8-quests/quests.gno:250  
WHAT: Load the player in `CompleteQuest` only for the stage/membership branches, retaining the sect ID for the achievement call. Extract a private power helper accepting the already-known stage so `FightGuardian` can reuse `p.Stage`, while the public `GuardianPower` wrapper retains its character check.  
BENEFIT: Estimated from explicit calls: removes one full player copy for first-steps and craftsmans-proof claims, and one redundant player copy plus existence check per accepted fight. Mutator-internal reads are outside this count; gas is unmeasured.  
EFFORT: Small

VALUE: Low  
TITLE: Persist the guardian record once per attempt  
LOCATION: realms/r8-quests/quests.gno:174  
WHAT: Remove the initial `guardian[me] = rec` assignment and retain the final assignment in each outcome branch. Attempts, height and best power remain in the local record until its outcome fields are populated.  
BENEFIT: Reduces guardian-record map assignments from two to one per resolved fight, estimated directly from the code. A downstream panic already reverts the transaction, so the preliminary write provides no rollback benefit; gas savings are unmeasured.  
EFFORT: Small

VALUE: Low  
TITLE: Show current guardian cooldown availability  
LOCATION: realms/r8-quests/render.gno:55  
WHAT: Use the existing combat record and one `runtime.ChainHeight()` read to display remaining cooldown blocks or “ready now.” Display “completed” when the guardian quest has already been won.  
BENEFIT: Players can determine availability without calculating block differences or submitting a rejected attempt. Reuses the record already loaded by the page; UX benefit is evident from the displayed information, with no measured gas saving.  
EFFORT: Small

REJECTED: Replacing `PlayerHasCrafted` with an index—the implementation is absent, so this unit does not establish that it scans artifacts or needs changing.

REJECTED: Batching per-quest requirement checks in Render—the pages print requirement text and completion flags; they never evaluate those requirements.

REJECTED: Deduplicating power, chance or cooldown-record reads inside `FightGuardian`—power and chance are each calculated once, and the guardian record is fetched once.
