VALUE: High  
TITLE: Paginate artifact inventories before loading records  
LOCATION: realms/r1-world/render.gno:183  
WHAT: Add an owner-indexed `ListByOwnerPaged` getter and a `player/<addr>/inventory/<offset>` route, with the existing inventory route showing the first 20 artifacts. Return a total and provide previous/next navigation.  
BENEFIT: Estimated from the code: artifact records returned and rows formatted fall from O(A) for A owned artifacts to O(min(20, A)) per page, provided pagination selects owner IDs before loading records. This bounds inventory rendering as collections grow; gas was not measured.  
EFFORT: Medium

VALUE: Medium  
TITLE: Fetch dashboard counts without returning entire collections  
LOCATION: realms/r1-world/render.gno:141  
WHAT: Replace `ListByOwner` plus `CountEquipped` with one artifact-count summary getter, and add count-only getters for learned techniques and completed/total quests. Use those scalar results instead of fetching collections solely to take `len`.  
BENEFIT: Estimated from the call sites: five count-related realm reads become four, and four complete collection results are avoided. This removes collection return/copy work proportional to owned artifacts, learned techniques, completed quests and quest definitions; remaining counting costs depend on the getter implementations.  
EFFORT: Medium

VALUE: Medium  
TITLE: Expose subsequent sect pages  
LOCATION: realms/r1-world/render.gno:321  
WHAT: Add `sects/<offset>` routing, pass the offset into `renderSects`, and render previous/next navigation using the total returned by `ListSectsPaged`.  
BENEFIT: The world UI currently exposes only the first 50 sects despite displaying the full total. This makes later sects reachable through the existing paginated API, with at most 50 sect rows per page.  
EFFORT: Small

VALUE: Medium  
TITLE: Correct dashboard subpage routes  
LOCATION: realms/r1-world/render.gno:162  
WHAT: Build a shared `/player/<addr>/` prefix and use it for all three advertised subpage paths, including techniques and cultivation.  
BENEFIT: Two of the three displayed paths currently lead to the unknown-path page because `/techniques` and `/cultivation` are unsupported root routes. Correcting them gives every dashboard usable directions to those sections.  
EFFORT: Small

VALUE: Low  
TITLE: Reuse catalogue results within each render  
LOCATION: realms/r1-world/render.gno:209  
WHAT: Fetch `techniques.ListTechniques()` once and reuse the result for both sections. Likewise, cache `rules.Locations()` in `renderHome` before obtaining its length and iterating it.  
BENEFIT: Estimated from the code: each techniques page avoids one complete catalogue realm read, and each home page avoids one location-list retrieval. Each catalogue is obtained once instead of twice; the display loops retain their existing linear cost.  
EFFORT: Small

VALUE: Low  
TITLE: Give empty leaderboard pages accurate recovery directions  
LOCATION: realms/r1-world/render.gno:358  
WHAT: Distinguish `total == 0` from an offset beyond the available results. For an out-of-range offset with existing players, show an explicit empty-page message and a route back to the first or last valid page before returning.  
BENEFIT: An oversized offset currently claims that no cultivators exist and suppresses navigation, even when the displayed total is positive. This provides accurate feedback and a usable recovery path.  
EFFORT: Small

REJECTED: Harvest ledger/grant duplication — one explicit `GetLastHarvest` and one `RecordHarvest` appear; the grant uses the already-fetched location fields. No additional ledger read or linear location scan is established without the getter bodies.

REJECTED: Home/leaderboard N+1 reads — home makes two distinct realm reads, `TotalPlayers` and `TotalArtifacts`; leaderboard makes one `TopPlayers` read and renders its returned rows without per-row reads.

REJECTED: Route parsing and player-section re-fetching — offset/address parsing occurs once, and dispatch selects one player renderer with one explicit `GetPlayer`; the four section handlers do not execute together.
