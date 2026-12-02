VALUE: High  
TITLE: Read only the requested global artifact page  
LOCATION: realms/r4-artifacts/artifacts.gno:207  
WHAT: Use the current consecutive-ID, no-deletion invariant to fetch only the requested IDs, obtaining the total from `len(artifacts)`. Return immediately when `offset >= total`, before allocating or reading artifacts.  
BENEFIT: Estimated from code: O(N) artifact reads and temporary storage become O(L), where L is the capped page size. At 10,000 artifacts and a 50-item page, reads fall from 10,000 to 50—a 99.5% reduction in artifact reads, including on the home Render page; actual gas savings are unmeasured.  
EFFORT: Small

VALUE: High  
TITLE: Index equipped artifacts by owner and category  
LOCATION: realms/r4-artifacts/artifacts.gno:141  
WHAT: Introduce an owner→category→artifact-ID map so `Equip` replaces only the previous slot occupant, keeping `Artifact.Equipped` synchronized through `Equip`, `Unequip`, and `Transfer`. Backfill existing equipped records, delete slots when cleared, and implement `CountEquipped` using the length of the owner's slot map.  
BENEFIT: Both existing loops inspect the entire global collection, including artifacts belonging to other players. Estimated from code: `Equip` becomes O(1), reading at most the target and previous occupant, and `CountEquipped` becomes O(1); at 10,000 artifacts, both 10,000-record scans disappear, in exchange for constant-size index updates during equipment changes.  
EFFORT: Medium

VALUE: High  
TITLE: Serve inventory reads from an ordered owner index  
LOCATION: realms/r4-artifacts/artifacts.gno:220  
WHAT: Backfill sorted artifact-ID slices per owner, append IDs on mint, and remove/insert IDs in order on transfer. Use these slices for both owner-list functions, taking the total from the slice length and loading only the requested records for paged reads.  
BENEFIT: Estimated from code: `ListByOwnerPaged` becomes O(L) and `ListByOwner` becomes O(K), where K is the owner's inventory size, replacing O(N) global scans. For 10,000 global artifacts and 20 owned artifacts, the first inventory page reads 20 records instead of 10,000; preserving ID order with sorted slices adds O(K_sender + K_recipient) ID shifts per transfer, a tradeoff favoring frequent inventory reads.  
EFFORT: Medium

VALUE: Medium  
TITLE: Store an ever-crafted flag instead of scanning provenance  
LOCATION: realms/r4-artifacts/artifacts.gno:249  
WHAT: Add an address→boolean ever-crafted map, backfill it from existing `CraftedBy` values, and set the crafter's flag in `MintArtifact`. Implement `PlayerHasCrafted` as a flag lookup and retain flags across transfers.  
BENEFIT: Estimated from code: at illustrative collection sizes of 1,000–10,000 artifacts, an address that has never crafted currently requires 1,000–10,000 artifact inspections per check; the flag requires one lookup. Successful checks can already exit early, but the flag also makes those consistently O(1), costs one small assignment per mint, and stores only one entry per distinct crafter; absolute gas savings are unmeasured.  
EFFORT: Small

VALUE: Medium  
TITLE: Make artifact lists navigable beyond the first page  
LOCATION: realms/r4-artifacts/render.gno:28  
WHAT: Add offset-bearing Render routes for global and owner lists, such as `page/<offset>` and `player/<address>/<offset>`, with previous/next links using the paged getters. Link listed artifact names to their existing `artifacts/<id>` detail pages.  
BENEFIT: Both current Render lists always request offset zero and display a function-call snippet as the next-page instruction. Once either list exceeds 50 entries, players need direct function calls or known artifact IDs to inspect omitted items; actual navigation would expose the complete collection and its provenance through the rendered interface.  
EFFORT: Small

REJECTED: Transfer scan reduction — `Transfer` already performs one artifact lookup and one write; auto-unequip clears the stored flag without scanning inventories or repeating ownership validation.

REJECTED: Mint provenance string builders — `MintArtifact` receives completed `history` and `materialOrigin` strings and assigns them directly; the supplied unit contains no construction loop to optimize.

REJECTED: Detail-page record batching — the detail route calls `GetArtifact` once and reads owner/crafter addresses from that copy; there are no separate player-record reads to combine.
