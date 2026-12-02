VALUE: High  
TITLE: Index normalized names during character creation  
LOCATION: realms/r2-players/players.gno:96  
WHAT: Maintain a `map[string]bool` of occupied names keyed by `foldName(name)`, normalize the requested name once, and replace the scan with a lookup and insertion. Populate the index once from existing players before using it for registrations.  
BENEFIT: Changes uniqueness checking from O(n) to O(1) with respect to player count. The supplied measurement of approximately 143,000 gas per existing player implies scan costs of approximately 14.3M gas at 100 players and 71.5M at 500; these totals are extrapolations from that measurement. The trade-off is one stored index entry per player, one lookup/write per registration, and a one-time O(n) backfill; index overhead is unmeasured.  
EFFORT: Medium

VALUE: Medium  
TITLE: Fetch only the requested creation-order page  
LOCATION: realms/r2-players/players.gno:435  
WHAT: In `ListPlayers`, calculate the total from `len(order)`, return early for an out-of-range offset, and fetch only the addresses within the requested window. Allocate the result for that window, preserving existing pagination validation; the supplied code has no player deletion, so `order` contains exactly the registered players.  
BENEFIT: Reduces player lookups, record materialization, and temporary storage from O(n) to O(k), where k is the returned page size, capped at 50. A ten-entry page at 1,000 players needs ten player lookups instead of 1,000, while an out-of-range request becomes O(1). These are estimates from the code; gas savings are unmeasured.  
EFFORT: Small

VALUE: Medium  
TITLE: Make leaderboard pagination accessible through Render  
LOCATION: realms/r2-players/render.gno:20  
WHAT: Add a `leaderboard/<offset>` route with previous/next links based on the total returned by `TopPlayers`, keeping `leaderboard` as the first page. Number entries from `offset+1` and link each name to its `player/<address>` profile.  
BENEFIT: Players can browse ranks beyond the first ten and open profiles directly. Currently, Render exposes only the first page; the displayed `TopPlayers(10, 10)` instruction requires using a separate function-call interface.  
EFFORT: Small

VALUE: Low  
TITLE: Cache inventories across material checks and deductions  
LOCATION: realms/r2-players/players.gno:260  
WHAT: Read `inventory := materials[from]` once and reuse it for balance checks and deductions in `ConsumeMaterials`, `ConsumeMaterial`, and `ConsumeMaterialFor`. Preserve the existing validation and duplicate-material rejection.  
BENEFIT: For three nonempty requirements, `ConsumeMaterials` reduces outer inventory-map lookups from six to one; each single-material consumer reduces them from two to one. These counts come from the code, and gas savings are unmeasured; the benefit is bounded but applies to every successful consumption.  
EFFORT: Small

VALUE: Low  
TITLE: Skip unchanged resource assignments  
LOCATION: realms/r2-players/players.gno:152  
WHAT: In `GrantSpirit`, `RestoreHP`, and `DamageHP`, retain the original resource value, perform the existing arithmetic and clamping, and assign the player record back only if the resulting value differs. Keep authorization, amount validation, and character-existence checks before any early return.  
BENEFIT: Avoids one full `Player` map assignment for each unchanged result, including capped grants, capped healing, and zero damage. The assignment reduction follows from the code; actual gas savings and the frequency of these cases are unmeasured.  
EFFORT: Small

VALUE: Low  
TITLE: Read the profile record with one lookup  
LOCATION: realms/r2-players/render.gno:41  
WHAT: Replace the `HasPlayer(addr)` followed by `GetPlayer(addr)` sequence with `p, ok := players[addr]`, retaining the current unknown-character response when `ok` is false.  
BENEFIT: Reduces successful profile rendering from two player-map lookups to one and removes the getter return path. This is a static operation count; gas savings are unmeasured.  
EFFORT: Small

REJECTED: Repeated leaderboard calls or total calculations — Render calls `TopPlayers` once, and `validatePage` plus the total calculations perform constant work.

REJECTED: Paginating profile materials — the profile performs six direct keyed reads, so its inventory rendering is already bounded.

REJECTED: Suppressing identical harvest-ledger writes — no supplied caller demonstrates repeated identical heights; adding a read and comparison has no established benefit.
