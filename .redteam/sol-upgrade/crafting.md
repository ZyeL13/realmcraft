VALUE: Medium  
TITLE: Bound the player artifact page  
LOCATION: realms/r7-crafting/render.gno:36  
WHAT: Add an owner-indexed, paginated artifact query and render a bounded page with previous/next links. Maintain owned and self-crafted-still-owned counts alongside ownership changes so the summary does not require loading the entire inventory.  
BENEFIT: Estimated from code: the current renderer receives all n owned artifacts, traverses them twice, and emits n rows. An indexed query with maintained counts reduces retrieval and rendering work to O(page size); the current internal cost of ListByOwner is not shown.  
EFFORT: Medium

VALUE: Medium  
TITLE: Remove duplicate material availability validation  
LOCATION: realms/r7-crafting/crafting.gno:84  
WHAT: Remove Craft’s preliminary GetMaterial loop and delegate availability validation and deduction to ConsumeMaterials, whose documented contract already checks every material before deducting. Ensure its failure message identifies the missing material and required amount.  
BENEFIT: Estimated from code and the documented consumer contract: removes one material getter call and comparison per required material on every successful craft. Validation remains O(k) for k materials, with fewer reads and one place maintaining availability rules.  
EFFORT: Small

VALUE: Medium  
TITLE: Show artifact stats before players spend materials  
LOCATION: realms/r7-crafting/render.gno:26  
WHAT: Display ResultPower, ResultDefense, and ResultSpirit beside each recipe’s result, using the same labels as the artifact pages.  
BENEFIT: Players can compare the exact equipment bonuses before crafting. These fields are already present in the loaded recipe, so this adds zero realm reads, estimated from code; the additional cost is formatting and output.  
EFFORT: Small

VALUE: Low  
TITLE: Share recipe material formatting  
LOCATION: realms/r7-crafting/crafting.gno:56  
WHAT: Extract the identical material-list formatting in BuildCraftHistory and render.gno’s formatMats into a shared rules helper, then call it from both places. Keep player-name sanitization in BuildCraftHistory.  
BENEFIT: Removes one duplicated formatting loop and gives provenance and recipe pages a single definition of separators, quantities, and empty-slot handling. This is a maintenance improvement; no meaningful gas saving is established.  
EFFORT: Small

REJECTED: Recipe lookup indexing — rules.GetRecipe’s implementation is absent, so the supplied wrapper does not establish a linear scan or justify an index.

REJECTED: Per-recipe material availability caching — the home renderer performs no material balance reads; it only formats recipe data.

REJECTED: Additional player-name or craft-total caching — Craft fetches the player once, BuildCraftHistory performs no player lookup, and both craft totals already use direct counter reads.
