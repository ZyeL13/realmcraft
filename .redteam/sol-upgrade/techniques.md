VALUE: Medium
TITLE: Render learned techniques without scanning the catalog
LOCATION: realms/r5-techniques/render.gno:51
WHAT: Build a shared, immutable ID→technique/catalog-position index once, then render the player view by iterating `learned[addr]` and sorting only those entries by catalog position. Preserve `LearnedList`’s defensive copy for external callers.
BENEFIT: Estimated from code: with T catalog techniques and k learned techniques, replaces O(T+k) traversal and a k-entry map copy with O(k log k) rendering work. Adds O(T) initialization and index storage; the saving is strongest when k ≪ T. Gas has not been measured.
EFFORT: Medium

VALUE: Low
TITLE: Reuse the learned map during mutations
LOCATION: realms/r5-techniques/techniques.gno:115
WHAT: In both `LearnTechnique` and `GrantTechnique`, fetch the player’s learned map once and use it for the current level, prerequisite check where applicable, and final update. Preserve allocation after successful validation and spirit spending.
BENEFIT: Estimated from code: removes one outer `learned[addr]` lookup per successful grant or prerequisite-free learn, and two per successful learn with a prerequisite. The operations remain O(1); this is a small constant saving.
EFFORT: Small

VALUE: Low
TITLE: Make the player technique page actionable
LOCATION: realms/r5-techniques/render.gno:58
WHAT: Include each learned technique’s ID and energy cost, and show the corresponding `LearnTechnique("<id>")` command when below maximum level. Add a library link to the empty learned-list view.
BENEFIT: Players can identify and price their next level-up directly from their technique page. The required data is already available in each technique record, so this needs no additional player or registry reads.
EFFORT: Small

REJECTED: Sect-registry indexing — `isRegistered` already uses nested maps; each sect-bound learn or grant performs one registry check, with no collection scan.

REJECTED: Recursive prerequisites or duplicate target-level checks — each mutation reads the target level once; learning checks only the immediate prerequisite, and its extra technique lookup occurs only to construct a failure message.

REJECTED: Consolidating grant and learn validation — the paths have different eligibility and payment rules, and learning never calls granting; their overlapping existence/max-level checks do not duplicate work within one call.
