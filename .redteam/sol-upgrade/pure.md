VALUE: Medium  
TITLE: Avoid constructing entire catalogs for single-record lookups  
LOCATION: p/game_rules/rules.gno:317  
WHAT: Make `GetLocation`, `GetRecipe`, `GetTechnique`, and `GetQuest` construct only the requested definition through pure ID dispatch. Keep each row defined once, with the existing list APIs assembling those definitions in their current order.  
BENEFIT: Estimated from code: successful lookups construct 1 catalog record instead of 6 locations, 3 recipes, 6 techniques, or 4 quests, and avoid constructing the temporary catalog slice. Worst-case ID comparisons may remain O(n), depending on dispatch implementation; gas savings are unmeasured.  
EFFORT: Medium

VALUE: Low  
TITLE: Derive Guardian quest instructions from combat tuning  
LOCATION: p/game_rules/rules.gno:436  
WHAT: Introduce named constants for `GuardianChance`’s baseline and chance bounds, and use them in that function. Generate the Guardian requirement’s costs, cooldown, guardian power, and chance range from those constants and the existing Guardian tuning constants.  
BENEFIT: Code inspection identifies six numeric settings independently repeated in the requirement: spirit cost, herb cost, cooldown, guardian power, and two chance bounds. Sharing their definitions keeps player instructions accurate when tuning changes; text formatting adds unmeasured work, so this is a maintenance benefit.  
EFFORT: Small

VALUE: Low  
TITLE: Use one material registry for recognition and display names  
LOCATION: p/game_rules/rules.gno:239  
WHAT: Add a pure material lookup returning `(name string, ok bool)` and delegate both `IsMaterial` and `MaterialName` to it. Preserve `MaterialName`’s existing fallback of returning an unknown ID unchanged.  
BENEFIT: Estimated from code: adding a material requires updating one six-entry registry instead of two independent ID lists. This removes a concrete source of recognition/display-name drift; no gas reduction is claimed.  
EFFORT: Small

REJECTED: Guardian computation caching — `GuardianPower` is already constant and `GuardianChance` performs bounded arithmetic; a cache adds machinery for negligible work.

REJECTED: Removing `Recipe.Name` or `ResultName` — their current equality does not establish redundancy; separate fields allow recipe labels and artifact names to diverge.

REJECTED: Validator or sanitizer call-site cleanup — no caller bodies are supplied, so redundant validation, double sanitization, or inconsistent application cannot be established.
