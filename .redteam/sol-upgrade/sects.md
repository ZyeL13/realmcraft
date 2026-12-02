VALUE: Medium
TITLE: Page sects without copying the full directory
LOCATION: realms/r6-sects/sects.gno:379
WHAT: Have `ListSectsPaged` use `len(liveIDs)` for the total and copy only sects in the requested `liveIDs[offset:end]` range.
BENEFIT: Estimated from code, not measured: each page currently visits all N live sects and deep-copies every sect, including its achievements, before retaining at most 50. Paging directly reduces that work from O(N) to O(limit).
EFFORT: Small

VALUE: Medium
TITLE: Paginate sect member details
LOCATION: realms/r6-sects/render.gno:56
WHAT: Add member pages capped at 50 entries, backed by a per-sect address index updated on join and leave, and link to them from the sect detail page.
BENEFIT: Estimated from code, not measured: detail rendering currently formats all M member records and produces output proportional to M. Pages would bound rendering and output to 50 members. The current loop reads membership records directly; it does not fetch each player record.
EFFORT: Medium

VALUE: Low
TITLE: Reuse the character record when creating or joining a sect
LOCATION: realms/r6-sects/sects.gno:98,137
WHAT: Assign the result of `mustHaveCharacter(me)` to `p` in `CreateSect` and `JoinSect`, then remove the subsequent `players.GetPlayer(me)` calls.
BENEFIT: Estimated from code, not measured: removes one redundant full `Player` value copy from each create or join call.
EFFORT: Small

REJECTED:

- `RecordAchievement` checks the capped slice length in O(1), and `AchievementCount` is incremented directly; there is no achievement-count scan to replace.
- The sect registry wrappers validate sect existence and leadership, while the techniques realm checks whether a technique is sect-bound; the checks cover different conditions.
- Deleting a sect scans `liveIDs` and shifts the ordered slice, but sect deletion is infrequent and preserving ID order requires removal work; an added ordered index does not appear worthwhile.
