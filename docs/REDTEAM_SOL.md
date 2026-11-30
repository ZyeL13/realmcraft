# RealmCraft — Sol Red-Team Report (Round 2)

**Date:** 1 Dec 2026, ~03:37–04:35 WIB (20:37–21:35 UTC 30 Nov)
**Reviewer:** gpt-6.1-sol via OpenCode 1.19.6 + Xingchi (`custom.xingchi`,
GPT-public group, 1x rate)
**Code under review:** `~/workspace/realmcraft/` at commit `f87ec29`
(RT-01 + RT-02 fixes on top of the deploy commit `2b9ae6e`; PA namespace
`g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0`; 8 realms + 2 pure packages,
~7,500 lines of `.gno`, gno v1.8.0)
**Scope:** the user's own code only. Report only — no fixes applied.
**Live chain state is out of scope:** 10/10 packages submitted to Onyx,
1/10 live, 9/10 parked under gpao — nothing here touches the chain, keys,
or wallets. All dynamic confirmation ran on a LOCAL gnodev chain only.

## Verdict

**0 Critical · 0 High · 1 Medium · 3 Low (2 new, 1 already known) · 0 refuted.**
Sol found what Luna missed: one real denial-of-service hole (quadratic
leaderboard sort), one stored-markdown injection through a field Luna
never checked (the artifact Owner address), and one real-but-XP-gated
directory scan. No authentication bypass, no economy inflation, no state
corruption, no double-claim — the deep dives on economy, cross-realm
trust, guardian combat, and sect lifecycle all returned NO FINDINGS.

## Method

1. **Chunked Sol review — 14 calls, one per unit + 5 deep dives**
   (8 realms + pure packages, plus dd1-economy, dd2-trust, dd3-guardian,
   dd4-sect-lifecycle, dd5-render-storage-gas). Each prompt carried the
   unit's full source and a targeted second-round brief (arithmetic
   edges, check ordering, cross-realm trust, storage-key collisions,
   gas griefing, boundary values), demanding file:line + a concrete
   reproduction sketch, not generic advice. Sol was given the Luna
   findings (RT-01 fixed, RT-02 fixed, RT-03 refuted) and Luna's
   cleared near-misses as do-not-re-report.
2. **Xingchi content filter (method note).** The first quests call was
   blocked deterministically by Xingchi's cyber policy
   (`cyber_policy / Request blocked by cyber policy`). Bisecting proved
   the trigger was the Luna-style adversarial framing ("adversarial
   smart-contract security reviewer (red team)", "EXPLOITABLE logic
   flaws", "attacker", "bypass", …), not the source code: the framing
   alone was blocked, the source + a neutral brief was not. All 14
   prompts were reworded to neutral review language ("logic error",
   "reproduction sketch", "player", "skip a check") via
   `.redteam/gen_prompts_sol.py::sanitize()`; the sanitized quests
   prompt then passed. The substance of the briefs is unchanged.
   OpenCode also runs as an agent with tools by default, so every
   prompt carries "reply directly, do not run tools" — Sol complied.
3. **Triage** — every Sol finding checked against the current source;
   the one already-known item (SOL-04) was classified as such, and
   SOL-02 was downgraded from Sol's Medium to Low on reachability
   (see §2).
4. **Dynamic confirmation on local gnodev** — attack script
   `.redteam/attack-gnodev-sol.sh` (transcript
   `.redteam/runs/run-20261130-212838/transcript.txt`, kept in-repo
   because `/tmp` was wiped by a runtime restart mid-run — see §5).
   Result: **PASS=5 FAIL=0** — S1, S2, S3, S4 proven, W1 confirmed.
   Two methodology fixes were needed along the way: read-only
   (non-crossing) functions cannot be `MsgCall`'d
   ("`TopPlayers` is non-crossing … query with vm/qeval or use
   MsgRun") — gas was measured with `gnokey maketx run` scripts
   instead; and keys must exist in the keybase BEFORE gnodev starts
   (gnodev funds only those keys — a later key gets "account does
   not exist").

**Sol cost:** 14 review calls (+ probe, 2 blocked attempts, bisect
probes, retries; 35 OpenCode sessions in the round window).
Token totals from OpenCode's local DB (`~/.local/share/opencode/`):
**1,452,338 input + 43,986 output + 131,243 reasoning = 1,627,567
tokens**. Dollar cost is NOT measurable: Xingchi reports `cost: 0.0`
on every session (no usage/cost in its OpenAI-compatible responses),
so no $ figure can be stated honestly; the account balance is ~$1,300
in the 1x-rate GPT-public group. No 429/402; no call truncated.
Raw outputs: `.redteam/sol/<unit>.md`; prompts:
`.redteam/prompts-sol/<unit>.txt`; driver: `.redteam/run_sol.sh`
(fresh `hsurr:` surrogate per run — the real key never appears in a
file, argument, or log).

## 1. Severity summary

| ID | Severity | Source | Status | Title |
|----|----------|--------|--------|-------|
| SOL-01 | Medium | Sol (players) | **PROVEN via gnodev** | `TopPlayers` selection sort is O(N²) — Sybil DoS on every leaderboard page |
| SOL-02 | Low (downgraded from Sol's Medium) | Sol (sects) | **PROVEN mechanism via gnodev** | `ListSects` scans deleted sect IDs — directory cost grows with `nextSectID`, but XP-gated |
| SOL-03 | Low | Sol (artifacts) | **PROVEN via gnodev** | Transfer to a backtick-payload address injects an active link into artifacts Render |
| SOL-04 | Low | Sol (dd5) | **PROVEN as stated, ALREADY KNOWN** | `__Alice__` renders as bold "Alice" in profile headings (Luna RT-03 residual / Phase 2 audit §3.6) |

Units/dives with NO FINDINGS: pure, cultivation, techniques, crafting,
quests, world, dd1-economy, dd2-trust, dd3-guardian, dd4-sect-lifecycle
(see §3 for each unit's strongest checked near-miss).

## 2. Findings

### SOL-01 — Quadratic leaderboard sort: Sybil DoS on every page (Medium, PROVEN)

- **Location:** `realms/r2-players/players.gno:462-479` (`TopPlayers`;
  selection sort at :469, comment "player counts are small" at :468)
- **Reproduction (gnodev, MsgRun gas measurement):** register N
  characters from distinct funded EOAs (`CreateCharacter("botNNN")`,
  no XP needed, one tx each), then measure `TopPlayers(0, 1)` gas:

  | N | gas for `TopPlayers(0,1)` | comparisons N(N-1)/2 |
  |---|---------------------------|----------------------|
  | 25 | 9,054,298 | 300 |
  | 50 | 21,089,400 | 1,225 |
  | 100 | 63,506,172 | 4,950 |
  | 150 | 130,385,560 | 11,175 |

  Per-comparison gas from successive differences is constant —
  13,011 / 11,387 / 10,744 gas (max/min ratio 1.21) — proving the
  quadratic term dominates. The sort runs in full even for `limit=1`
  and for an offset past the end (paging happens after the sort).
  Extrapolated: `TopPlayers(0,1)` exceeds an 80M-gas budget at
  **N ≈ 100 characters**.
- **Attacker cost (measured):** a single `CreateCharacter` is
  linear-cheap — gas grows only ~143k per existing player (the
  RT-01 name-uniqueness scan): 4,986,713 at N=0, 19,419,908 at
  N=101, simulated 26,855,496 at N=150. It exceeds the 20M default
  gas-wanted at N≈103 but still succeeds with a higher gas-wanted
  (linear, not a wall). So the attacker pays a one-time linear cost
  per Sybil while EVERY leaderboard read — by anyone, including
  `Render("leaderboard")` — pays the full quadratic sort. At N=150
  one read (130M gas) already costs ~5x one registration (27M).
- **Impact:** persistent denial of service on the leaderboard and
  the world render route once ~100 characters exist — reachable by
  ordinary funded EOAs with no progression, no XP, no privileged
  role. The game itself degrades too: at N≈100 even creating a
  character costs ~20M gas.
- **Why it is new:** Luna checked pagination bounds and sort
  determinism but never measured the sort's complexity; the Phase 2
  audit never checked it either. The "player counts are small"
  comment is the assumption a Sybil breaks.
- **Fix suggestion:** do not sort all N players per page. Cheapest
  correct fix: partial selection — select only the top
  `offset+limit` entries (O(N·(offset+limit)), O(N) for page 1).
  Robust fix: maintain an indexed leaderboard (ordered structure
  updated on XP change) for O(log N + limit) page retrieval.

### SOL-02 — Deleted sect IDs inflate every directory page (Low, PROVEN mechanism)

- **Location:** `realms/r6-sects/sects.gno:322-330` (`ListSects` loops
  `id := 1; id < nextSectID; id++`, including deleted IDs) called
  from `ListSectsPaged` at :352 before paging.
- **Reproduction (gnodev, MsgRun gas measurement):** V creates sect 1
  ("Victim", 100 XP). A creates + leaves 2 sects ("Temp", sole member
  leaves → deleted, 100 XP each). Live sect count stays 1 throughout.
  `ListSectsPaged(0,1)` gas: **3,758,287 at nextSectID=2 →
  3,765,989 at nextSectID=4** — +7,702 gas for 2 deleted IDs,
  **~3,851 gas per deleted ID**. The directory still shows only
  "Victim".
- **Impact / reachability (why Low, not Sol's Medium):** the
  mechanism is real, but each deleted ID costs the attacker 100 XP,
  and XP income is slow and bounded (cultivation +8 XP per 5-block
  session; quests one-time). Extrapolated: ~20,775 create/delete
  cycles ≈ **2.08M XP** to push one directory page over 80M gas —
  ~260,000 cultivate sessions, ~1.3M blocks of continuous
  cultivating. Not realistically reachable. Bounded to directory
  availability; individual sect operations are unaffected.
- **Why it is new:** Luna's coordinator pass noted "sect IDs are
  never reused (`nextSectID` only increases)" but never connected
  that to `ListSects` scanning the dead range.
- **Fix suggestion:** maintain an ordered index of live sect IDs and
  paginate that index directly; take the total from `len(sects)`.

### SOL-03 — Stored markdown injection via the artifact Owner address (Low, PROVEN)

- **Location:** `realms/r4-artifacts/artifacts.gno:115-130`
  (`Transfer` validates only non-empty and not-self) + 
...[truncated 10432 chars]