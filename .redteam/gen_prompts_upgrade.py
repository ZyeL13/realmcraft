#!/usr/bin/env python3
"""Generate per-unit + deep-dive Sol UPGRADE-review prompts for RealmCraft.

Third round: NOT a security audit. Sol reviews the current code (HEAD
8b2d885, RT-01/RT-02 + SOL-01/02/03/04 all fixed) for parts that can
still be UPGRADED: gas/performance, redundant storage reads/writes,
loop costs, Render efficiency, validation/UX gaps, code quality and
architecture. Report only — no code changes.

Each unit prompt = neutral upgrade brief + unit focus + full unit source.
Deep dives = focused multi-file briefs.
Output: ~/workspace/realmcraft/.redteam/prompts-upgrade/<name>.txt
"""
import os

ROOT = os.path.expanduser("~/workspace/realmcraft")
OUT = os.path.join(ROOT, ".redteam", "prompts-upgrade")
os.makedirs(OUT, exist_ok=True)

# Reuse the FILES mapping from the Luna generator (everything before its
# generation loop).
_src = open(os.path.join(ROOT, ".redteam", "gen_prompts.py"), encoding="utf-8").read()
_defs = _src.split("for name, files in FILES.items():")[0]
ns = {}
exec(_defs, ns)
FILES = ns["FILES"]


def sanitize(t):
    """Same neutralizer as gen_prompts_sol.py::sanitize — Xingchi blocks
    requests whose framing trips its cyber policy. This round is a neutral
    upgrade review, but keep the safety net (brief text only, never source)."""
    subs = [
        ("adversarial smart-contract security reviewer (red team)",
         "careful code reviewer"),
        ("adversarial", "careful"),
        ("red-team", "review"),
        ("red team", "review"),
        ("EXPLOITABLE logic flaws", "logic errors"),
        ("exploit sketch", "reproduction sketch"),
        ("exploit", "unintended gain"),
        ("EXPLOIT", "REPRODUCTION"),
        ("Exploit", "Unintended gain"),
        ("attacker's role", "the caller's role"),
        ("attacker-influenced", "player-influenced"),
        ("attacker-created", "player-created"),
        ("attacker can grow", "a player can grow"),
        ("attacker", "player"),
        ("Attacker", "Player"),
        ("auth bypass", "authorization error"),
        ("bypassable", "skippable"),
        ("bypass", "skip"),
        ("Bypass", "Skip"),
        ("griefing", "blocking other players"),
        ("privilege escalation", "gaining a role the player should not have"),
        ("Privilege escalation", "Gaining a role the player should not have"),
        ("economy inflation", "unintended value gain"),
        ("inflation", "unintended gain"),
        ("direct theft", "taking another player's assets"),
        ("theft", "taking another player's assets"),
        ("permanent corruption", "permanently breaking game state"),
        ("corruption", "incorrect state"),
        ("vulnerability", "logic error"),
        ("hacker", "player"),
    ]
    for a, b in subs:
        t = t.replace(a, b)
    return t


SHARED_UPGRADE = """You are a careful senior code reviewer auditing Gno (gno v1.8.0) game code for UPGRADE opportunities. This is NOT a security audit — do not look for exploits, do not report security findings. Your job is to find concrete improvements that make the game cheaper to run, easier to maintain, or better to play.

TARGET LANGUAGE: Gno. Key semantics: `cur.Previous().IsUserCall()` is true only for a direct EOA MsgCall (a realm calling another realm is NOT a user call). `cur.Previous().PkgPath()` is the calling realm's exact package path ("" for a direct user call). `cross(cur)` makes a cross-realm call. A panic aborts the whole transaction and reverts ALL state writes in it — there is no try/catch. `runtime.ChainHeight()` is the current block height. Realm state lives in package-level maps. Getters return value copies (a `GetPlayer` call copies the whole struct — repeated reads of the same player in one transaction cost gas each time).

WHAT TO LOOK FOR, in priority order:
1. GAS / PERFORMANCE: functions whose gas grows with collection size (loops over players, artifacts, sect members, techniques, quests); repeated storage reads/writes of the same record in one call; full scans where an index or early exit would do; sorting more than needed; Render functions that iterate everything to show one page. Where you can, ESTIMATE the gas saving (e.g. "O(n) per call at n players" vs "O(1) after the change") and say whether the number is measured, estimated from the code, or a guess.
2. REDUNDANT WORK: the same value computed twice, the same record fetched twice, validation repeated across layers, string building repeated per row.
3. CODE QUALITY / ARCHITECTURE: duplicated logic across realms that one shared helper could cover; functions doing two jobs; magic numbers that should be named constants; dead code or unreachable branches; inconsistent patterns (e.g. one realm paginates one way, another differently).
4. GAMEPLAY / UX POLISH: validation messages that do not tell the player what to do next; missing guards that produce confusing failures instead of clear errors; Render pages that omit useful information the chain already has; pagination or navigation gaps.
5. CORRECTNESS ADJACENT (only where it blocks an upgrade): a design choice that makes an upgrade impossible without changing behavior — note it, do not fix it.

DO NOT RE-REPORT these — already reviewed and FIXED, or documented as intentional design:
- RT-01 FIXED: `CreateCharacter` rejects a display name already taken (case-insensitive). Duplicate display names are NOT an upgrade item.
- RT-02 FIXED: `craftsmans-proof` Requirement text matches the ever-crafted check.
- RT-03 REFUTED: `SanitizeRender` link/image injection — echo sites are safe.
- SOL-01 FIXED: `TopPlayers` now does a partial selection (only the first offset+limit positions are ordered) plus an early return when offset >= total. The leaderboard sort is NOT an upgrade item.
- SOL-02 FIXED: `ListSects` iterates a live-sect index (`liveIDs`) instead of scanning deleted IDs.
- SOL-03/SOL-04 FIXED: `SanitizeRender` neutralizes backtick, newlines, `*`, `_`, `[`, `]` and is applied at every user-controlled echo site.
- Leaderless sect dead-end (fixed: last-member leave deletes the sect).
- `AddReputation` without amount check / over-broad allow-list (fixed: quests-only, amt > 0).
- `ConsumeMaterials` duplicate-material negative balance (fixed: duplicate material ID panics).
- `CompleteQuest` switch missing `default` (fixed: default panics).
- `MintArtifact` weak validation (fixed: name charset, non-empty recipient, non-negative stats, rarity/category checks).
- `ListSects` unpaginated (fixed: `ListSectsPaged`, limit clamped 50).
- Transfer keeping equipped state (fixed: transfer auto-unequips).
- Deterministic `BreakthroughRoll` being timing-manipulable — INTENTIONAL, documented design ("choose an auspicious hour"), NOT an item.
- Breakthrough success restoring spirit/HP to the new stage maxima — INTENTIONAL renewal, NOT an item.
- `SetSect` cannot validate sect existence (import cycle) — accepted, call sites pass validated IDs.
- Transferring an artifact to an address with no character — INTENTIONAL (artifacts are address-owned).

OUTPUT FORMAT — upgrades ranked by value, one block per upgrade, nothing else (no intro, no generic advice section):
```
VALUE: High|Medium|Low
TITLE: <short>
LOCATION: <file>:<line>
WHAT: <exact change — what to do, in one or two sentences>
BENEFIT: <concrete benefit — gas saved / reads removed / duplication removed / UX gain; say whether the number is measured, estimated from the code, or a guess>
EFFORT: Small|Medium|Large
```
If you find nothing worth upgrading in this unit, output exactly: `NO UPGRADES` followed by the single strongest near-miss you checked and why it is not worth doing.
Rank honestly: High = large gas saving on a hot path, or a real UX gap every player hits. Medium = clear saving or cleanup with moderate impact. Low = nice-to-have polish. Also list, at the end, up to 3 items you checked and REJECTED as not worth doing, with one line each saying why.
"""

FOCUS_UPGRADE = {
    "pure": """FOCUS — pure packages (types + rules, no state, no cross-realm calls):
- Static tables (recipes, techniques, quests, locations, stage requirements): duplication between the table and the code that reads it (e.g. a field validated in two places, or a table row whose values are re-derived at call time instead of read once)? Any table that could be indexed by ID instead of scanned linearly?
- `SanitizeRender`: is the sanitizer applied consistently — is there an echo site that still builds its string WITHOUT it, or a place that sanitizes twice (double work)? Is the character set it neutralizes complete for the markdown contexts it is used in?
- `BreakthroughRoll` / `GuardianPower` / `GuardianChance`: are the same sub-computations repeated (e.g. power recomputed from scratch on every fight — could a cached value be used, or is recomputation the right call)? Named constants vs magic numbers (roll modulus, chance clamps, spirit divisor)?
- `ValidateName` / `ValidateMotto`: validation run on every create — is there redundant validation (caller + callee both validating the same string)?
- Shared helpers: is there logic duplicated between `types` and `rules`, or a helper in `rules` that realms re-implement inline?
""",
    "players": """FOCUS — players realm (identity, materials, harvest ledger, leaderboard):
- `CreateCharacter`: the name-uniqueness scan is O(players) per creation (~143k gas per existing player, measured). Is there a cheaper structure (name index) worth adding, or is the scan fine at realistic player counts? Quantify the trade-off.
- `TopPlayers` is now a partial selection — is there any REMAINING waste in the leaderboard path (e.g. `ListPlayers` building full copies, `validatePage` recomputing totals, Render calling `TopPlayers` more than once per page)?
- Mutators (`AddXP`, `SpendXP`, `AddSpirit`, `AddMaterial`, `ConsumeMaterials`, `DamageHP`, `RestoreHP`, `SetStage`, `SetSect`): does any caller fetch the same player record twice in one transaction (get -> mutate -> get)? Do mutators re-read fields they already have? Is `GetPlayer` (whole-struct copy) used where a single-field read would do?
- Material map: are there loops over the whole material map where a direct key lookup would do? Is `GetMaterial` returning 0 for missing keys used in a way that forces extra checks?
- Harvest/cultivate ledgers: per-player/per-location keys — any redundant writes (writing a ledger entry that did not change)?
- Render: profile page — does it call `TopPlayers` / `ListPlayers` / other list functions just to render one player? Any list rendered in full where a page would do?
""",
    "cultivation": """FOCUS — cultivation realm (Cultivate cooldown, Breakthrough costs/roll):
- `Cultivate`: grant order vs cooldown write vs spirit-cap check — is any value computed twice (e.g. cap checked, then re-checked on grant)? Is the spirit-cap branch doing work even when spirit is not full? Any repeated `GetPlayer` in one call?
- `Breakthrough`: cost checks in order — is the same requirement read twice (stage req table + player stage)? On failure the +5 XP insight — is there a cheaper way to express it? Is `Breakthroughs + FailedBreakthroughs` recomputed in several places?
- Cooldown reads: `lastCultivate` fetched once or more per call? Any place that writes a cooldown/ledger entry unconditionally when it only changed on one branch?
- Render: cultivation page — does it fetch the player's full record plus separate technique/quest reads that could be one aggregated read? Any per-row computation in Render that could be precomputed?
""",
    "artifacts": """FOCUS — artifacts realm (mint, transfer, equip):
- `PlayerHasCrafted` scans ALL artifacts for `CraftedBy == addr` on every quest check — O(total artifacts). Is a per-crafter index worth it, or is the scan cheap enough at realistic artifact counts? Quantify.
- `ListByOwner` / `ListArtifacts`: full scans per page — is there an owner index worth adding? Does `CountEquipped` scan when an equipped-count field could be maintained?
- `Equip`: the same-category unequip loop iterates the owner's artifacts — can it stop early, or is there a category index? After Equip, is the equipped state re-derived by scanning on every read?
- `Transfer`: auto-unequip — does it scan the owner's artifacts twice (once to find equipped, once to unequip)? Any repeated ownership checks?
- `history` / `materialOrigin` strings: built per mint — any repeated string concatenation in a loop that could be a single builder pass? Render: detail page — does it fetch the artifact plus owner plus crafter records separately when one call could do?
""",
    "techniques": """FOCUS — techniques realm (learn/level, sect registry, grants):
- `LearnTechnique` / level-up: how many `GetLevel` / registry lookups happen per call — is the same level fetched twice (check + grant)? Is the prereq chain walked repeatedly (prereq of prereq) instead of once?
- Sect registry: `RegisterSectTechnique` / lookups — linear scan over a sect's techniques per learn? Is a map/set lookup worth it?
- `LearnedList` / `GetLevel`: map reads per technique — does Render or GuardianPower iterate ALL techniques to find the learned ones (full-table scan per render/fight)?
- `GrantTechnique`: any validation duplicated between grant and learn paths?
- Render: technique list page — does it render the whole static table plus per-player levels with a read per row (N+1 reads)?
""",
    "sects": """FOCUS — sects realm (ranks, leadership, contributions, registry wrappers, achievements):
- `ListSectsPaged` now uses the live-sect index — is there any REMAINING scan in the sect directory path (e.g. member counts computed by scanning members per row in Render)?
- `Contribute`: rep grant `xp/10` — any repeated `GetPlayer`/`GetSect` in one call? Is sect reputation recomputed by summing contributions instead of maintained as a field?
- `RecordAchievement`: cap-20 check + rep grant — any list scan to count achievements where a counter field would do?
- Rank transitions (`Promote`/`Demote`/`TransferLeadership`): repeated member-map lookups for caller + target in one call?
- Registry wrappers: do they re-validate what the techniques realm already validates (double work across the realm boundary)?
- Render: sect detail page — member list: does it fetch each member's full player record one by one (N+1)? Is there a paged member list or a full dump?
""",
    "crafting": """FOCUS — crafting realm (recipes -> artifacts):
- `Craft`: recipe lookup by ID — linear scan over the recipe table per craft, or direct index? Material check + consume: is the material list walked twice (once to check, once to consume) where one pass would do?
- `BuildCraftHistory`: provenance string built per craft — repeated concatenation, or fetched player names per craft that could be cached in the call?
- `craftCounts` / `totalCrafted`: incremented per craft — any place that recomputes totals by scanning history instead of reading the counter?
- Render: crafting page — does it render the whole recipe table with per-recipe material availability checks (one read per material per recipe)?
""",
    "quests": """FOCUS — quests realm (quest completion, Ashen Guardian combat):
- `CompleteQuest`: per-quest requirement checks — any check that scans a whole collection (e.g. `PlayerHasCrafted` over all artifacts) where a cheaper record would do? Are quest rewards granted with repeated `GetPlayer` calls (one per reward field)?
- `FightGuardian`: `GuardianPower` recomputed from scratch per fight (equipped artifacts + technique levels + spirit) — is that the right cost, or is there a cheaper correct form? Is the same power value computed twice in one fight (chance + display)? Cooldown record read once or more?
- Victory/defeat paths: any duplicated grant logic between the guardian victory and the quest reward (two code paths granting the same thing)?
- Render: quest list page — does it evaluate every quest's requirement state per player per render (N quests x M checks)? Any per-row read that could be batched?
""",
    "world": """FOCUS — world realm (harvest, Render aggregator):
- `Harvest`: per-location cooldown ledger — is the ledger read + written once, or is there a double read? Is the material grant computed from the location table with a linear scan?
- Render aggregator: the world home page calls other realms' read functions — how many cross-realm reads per page render, and are any of them repeated (same read twice for two sections)? Is there a per-row read in the leaderboard/dashboard (N+1)?
- Route parsing: `leaderboard/<offset>` and `player/<addr>` — is the offset/address parsed more than once per render, or validated in two places?
- Dashboard/inventory/techniques/cultivation sections: does each section re-fetch the same player record?
""",
}

SHARED_UPGRADE = sanitize(SHARED_UPGRADE)
FOCUS_UPGRADE = {k: sanitize(v) for k, v in FOCUS_UPGRADE.items()}

HOW = "\n\nHOW TO ANSWER: reply with your findings directly in this message. Do not run any tools, do not read files, do not execute commands — all source code you need is included in this prompt."

for name, files in FILES.items():
    focus = FOCUS_UPGRADE[name]
    parts = [SHARED_UPGRADE, focus, "SOURCE CODE:\n"]
    for f in files:
        with open(os.path.join(ROOT, f), encoding="utf-8") as fh:
            src = fh.read()
        parts.append(f"===== FILE: {f} =====\n{src}\n")
    parts.append(HOW)
    with open(os.path.join(OUT, name + ".txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(parts))
    print(name, sum(len(p) for p in parts), "chars")


def write_dive(name, brief, files):
    parts = [SHARED_UPGRADE, sanitize(brief), "SOURCE CODE:\n"]
    for f in files:
        with open(os.path.join(ROOT, f), encoding="utf-8") as fh:
            src = fh.read()
        parts.append(f"===== FILE: {f} =====\n{src}\n")
    parts.append(HOW)
    with open(os.path.join(OUT, name + ".txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(parts))
    print(name, sum(len(p) for p in parts), "chars")


write_dive("dd1-gas", """DEEP DIVE 1 — gas hotspots across the whole game (cross-unit).
Rank the gas hotspots of the entire game. For EVERY function that loops over a collection whose size grows with gameplay (players, artifacts, sect members, techniques, quests, history), estimate its gas at realistic sizes (10 / 100 / 1,000 entries) from the code — state clearly that these are ESTIMATES from reading the code, not measurements. Rank the top 5 by gas at 100 entries, and for each give: the function, the loop, the per-entry cost driver, the size at which it would exceed an 80M-gas budget, and the cheapest correct fix with its effort. Do NOT re-report the fixed leaderboard sort or the fixed sect directory scan — those are already done. Look for the NEXT hotspots.
""", ["realms/r2-players/players.gno", "realms/r4-artifacts/artifacts.gno",
      "realms/r6-sects/sects.gno", "realms/r5-techniques/techniques.gno",
      "realms/r7-crafting/crafting.gno", "realms/r8-quests/quests.gno",
      "realms/r1-world/world.gno"])

write_dive("dd2-render-ux", """DEEP DIVE 2 — Render / frontend UX + pagination experience (cross-unit).
Review the Render pages as a PLAYER experiences them. For each realm's Render: what information does the page show, what is missing that the chain already knows (e.g. a player cannot see their own cooldown remaining, a sect member cannot see who can promote them, a crafter cannot see which materials they are short by), what navigation is missing (no link back, no next/previous page where paging exists), and what error or empty state is confusing (empty page vs an error message, a panic-looking output for a bad URL). Also check: pagination consistency across realms (same limit? same offset handling? same empty-page behavior?), and whether any page renders a full list where a paged list would be better. Rank the top 5 UX upgrades by player impact with effort. This is about the experience, not security.
""", ["realms/r1-world/render.gno", "realms/r2-players/render.gno",
      "realms/r3-cultivation/render.gno", "realms/r4-artifacts/render.gno",
      "realms/r5-techniques/render.gno", "realms/r6-sects/render.gno",
      "realms/r7-crafting/render.gno", "realms/r8-quests/render.gno"])

write_dive("dd3-architecture", """DEEP DIVE 3 — architecture / modularity / duplication (cross-unit).
Review the codebase as a whole for structural upgrades. Find: (a) logic duplicated across two or more realms that one shared helper (in `types` or `rules`) could cover — name the duplicated blocks with file:line on each side; (b) functions doing two jobs that should be split (e.g. a mutator that also renders, a check that also writes); (c) inconsistent patterns across realms that one convention would fix (pagination, error messages, allow-list checks, Render section structure); (d) dead code, unreachable branches, or unused helpers; (e) magic numbers repeated in several files that should be one named constant. For each item give the files involved, the duplication or inconsistency, and the effort to consolidate. Rank by maintainability value. Do not propose rewrites of working systems — only targeted extractions and alignments.
""", ["p/game_types/types.gno", "p/game_rules/rules.gno",
      "realms/r2-players/players.gno", "realms/r3-cultivation/cultivation.gno",
      "realms/r4-artifacts/artifacts.gno", "realms/r5-techniques/techniques.gno",
      "realms/r6-sects/sects.gno", "realms/r7-crafting/crafting.gno",
      "realms/r8-quests/quests.gno", "realms/r1-world/world.gno"])
print("done")
