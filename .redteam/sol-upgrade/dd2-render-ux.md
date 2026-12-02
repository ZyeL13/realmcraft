VALUE: High
TITLE: Show when cultivation and guardian attempts become available
LOCATION: realms/r3-cultivation/render.gno:71; realms/r1-world/render.gno:234; realms/r8-quests/render.gno:55
WHAT: Show “ready now” or remaining blocks and the ready-at height, using `lastCultivate` for cultivation and `LastAttemptHeight` for guardian attempts; expose a read-only cultivation status getter for the world aggregator. Calculate against one `runtime.ChainHeight()` read per render, matching the actions’ cooldown boundaries and first-attempt rules.
BENEFIT: Cultivation currently shows only a historical height locally and no cooldown status in the world view; guardian status shows the cooldown duration without calculating readiness. This makes recurring actions understandable without manual block arithmetic or failed attempts; UX impact is inferred from the code, with no measured gas saving.
EFFORT: Medium

VALUE: Medium
TITLE: Make existing pagination reachable through Render
LOCATION: realms/r2-players/render.gno:20; realms/r4-artifacts/render.gno:26; realms/r6-sects/render.gno:15; realms/r1-world/render.gno:320; realms/r1-world/render.gno:358
WHAT: Add offset routes and clickable Previous/Next links for the players leaderboard, artifact catalog and owner lists, and both sect directories, reusing the existing paged getters and their 10/50 limits. Distinguish an empty collection from an out-of-range offset, and include recovery navigation even when the returned page is empty.
BENEFIT: Players can browse beyond rank 10 and artifact/sect entry 50: current pages either advertise getter calls instead of Render routes or provide no continuation. Also fixes the world leaderboard saying “No cultivators yet” for an out-of-range page despite displaying a nonzero total; these thresholds and behaviors are directly established by the code.
EFFORT: Medium

VALUE: Medium
TITLE: Show recipe material shortages on the crafting profile
LOCATION: realms/r7-crafting/render.gno:24; realms/r7-crafting/render.gno:34
WHAT: Add a recipe checklist to `player/<address>` showing material names, required quantities, owned quantities, positive shortages, and whether material requirements are satisfied; cache each distinct material lookup across recipes. Link missing materials to matching world locations, and show character-creation guidance for the checklist when appropriate while retaining the address-owned artifact view.
BENEFIT: Currently recipe costs and personal holdings live on separate pages, while the crafting profile shows ownership statistics rather than preparation for the next craft. The checklist removes manual reconciliation; the proposed cache requires at most one material lookup per distinct required material, estimated from the proposed design rather than benchmarked.
EFFORT: Medium

VALUE: Medium
TITLE: Make the dashboard a working navigation hub
LOCATION: realms/r1-world/render.gno:162; realms/r1-world/render.gno:185; realms/r5-techniques/render.gno:52
WHAT: Replace the dashboard’s code-span hints with clickable links to complete `player/<address>/inventory`, `player/<address>/techniques`, and `player/<address>/cultivation` routes, and add address-specific links into crafting, quests, and the relevant sect page. Give destination pages a dashboard/home link and ensure empty states link to the relevant library, recipes, or locations.
BENEFIT: The dashboard currently abbreviates two destinations as `/techniques` and `/cultivation`, which are not world Render routes, and an empty techniques profile exits without a library link. Players gain a continuous browsing path without constructing realm URLs and address suffixes themselves; this is a code-derived UX improvement.
EFFORT: Small

VALUE: Medium
TITLE: Bound growing inventories and sect rosters
LOCATION: realms/r1-world/render.gno:183; realms/r7-crafting/render.gno:36; realms/r6-sects/render.gno:56
WHAT: Use `ListByOwnerPaged` for world inventory and crafting artifact rows, and add stable, indexed member pagination to sect details. Preserve inventory-wide statistics separately from the displayed slice, especially crafting’s “crafted artifacts still owned” count, using maintained summaries where necessary to avoid retaining a full scan.
BENEFIT: Both owner views currently render every artifact, crafting traverses its complete owner list twice, and sect details render every member. For a collection of size n and page size k, emitted rows and row-string construction fall from O(n) to O(k), estimated from the code; equivalent total read-cost savings require indexed getters and non-scanning summaries, whose implementations are not supplied.
EFFORT: Large

REJECTED: Forcing every realm to use the same page size — 10 leaderboard rows and 50 compact catalog rows are reasonable; reachable controls and consistent offset behavior matter more.

REJECTED: Requiring a character to view artifact ownership — artifacts intentionally belong to addresses, including addresses without characters.

REJECTED: Paginating the stage table and current rule catalogs — stages are bounded, and the supplied code provides no evidence that the other catalogs are large enough to justify additional navigation.
