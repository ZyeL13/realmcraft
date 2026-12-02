VALUE: Medium  
TITLE: Batch player updates per action  
LOCATION: `realms/r3-cultivation/cultivation.gno`:48, 53-54, 89-100  
WHAT: Add player-side operations that apply each cultivation action’s changes in one pass: XP and spirit for `Cultivate`, and the costs, stage, and breakthrough count for each `Breakthrough` outcome. Let the cultivation operation validate the character, so `Cultivate` does not fetch a full player record just to check that one exists.  
BENEFIT: The source shows 2 player mutations for `Cultivate`, 3 for a failed breakthrough, and 4–5 for a successful one. Batching reduces each action to one mutation and removes the unused `GetPlayer` copy in `Cultivate`. Any additional storage read/write savings are estimated from the mutator pattern; gas was not measured.  
EFFORT: Medium

VALUE: Low  
TITLE: Report spirit actually gained  
LOCATION: `realms/r3-cultivation/cultivation.gno`:54-56  
WHAT: Have `GrantSpirit` return the amount it actually added after applying the spirit cap, and use that amount in `Cultivate`’s response.  
BENEFIT: Players at or near their spirit cap get accurate feedback instead of being told they gained +5 spirit. No extra player read is needed if the mutator returns the delta.  
EFFORT: Small

REJECTED:

- `StageReq` is called once in `Breakthrough`, using the stage from the already fetched player record.
- The cooldown map is read once and written only after the grants succeed; caching or reordering would not improve this path.
- The Render page loops over a fixed stage table and reads one player, so its work does not grow with the player collection.
