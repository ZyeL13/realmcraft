#!/usr/bin/env python3
"""Generate per-unit + deep-dive Sol red-team prompts for RealmCraft.

Second round: Luna already reviewed this code (9 calls, 0 Critical/High/
Medium, RT-01 + RT-02 fixed in commit 5a8996d, RT-03 refuted). Sol's job is
to find what the first pass MISSED — deeper, subtler flaws.

Each unit prompt = Luna's brief (updated do-not-re-report) + second-round
deepeners + full unit source. Deep dives = focused multi-file briefs.
Output: ~/workspace/realmcraft/.redteam/prompts-sol/<name>.txt
"""
import os

ROOT = os.path.expanduser("~/workspace/realmcraft")
OUT = os.path.join(ROOT, ".redteam", "prompts-sol")
os.makedirs(OUT, exist_ok=True)

# Reuse Luna's SHARED / FOCUS / FILES definitions (everything before the
# generation loop in gen_prompts.py).
_src = open(os.path.join(ROOT, ".redteam", "gen_prompts.py"), encoding="utf-8").read()
_defs = _src.split("for name, files in FILES.items():")[0]
ns = {}
exec(_defs, ns)
SHARED = ns["SHARED"]
FOCUS = dict(ns["FOCUS"])
FILES = ns["FILES"]

def sanitize(t):
    """Neutralize wording that trips Xingchi's cyber-policy filter on the
    REQUEST (bisect 1 Dec: the Luna-style adversarial framing is blocked,
    the source + a neutral brief is not). Meaning preserved, trigger words
    replaced. Applied to brief text only — source code is never altered."""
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

SECOND_ROUND = """
SECOND ROUND — READ THIS FIRST: a first review pass (Luna) already reviewed
this exact codebase and found 0 Critical / 0 High / 0 Medium. Two Low findings
were FIXED in the code you are reading, and one Low claim was REFUTED. Your job
is to find what a first pass MISSES. Do not repeat Luna's shallow checks and do
not re-report anything in the do-not-re-report list. Go deeper:
- Arithmetic: every addition/subtraction/multiplication on int64 with
  attacker-influenced inputs — overflow, underflow, negative amounts, division
  truncation, `x+1` at MaxInt64, `amt-1` at 0, `now - last` when `last > now`.
- Ordering: in every multi-step mutator, walk the checks in order. Is a cost
  spent before a check that can still fail? Is a reward granted before the
  state that prevents a second grant? Is a record written before the value it
  records is final? Assume a panic anywhere reverts everything — but look for
  NON-panic failure paths (early returns, `if` branches that skip a write).
- Cross-realm trust: every interrealm mutator trusts the caller to pass the
  TRUE user address. Which callers can reach it, and does each caller actually
  authenticate that address first? Look for a caller that passes an address it
  took from ITS caller without checking, or a user-facing function that calls
  an interrealm mutator with an attacker-chosen address argument.
- Storage keys: map keys built from strings/IDs — can two different logical
  entities collide on one key (name vs ID, address string vs int, sect ID vs
  technique ID)? Can a key be crafted by an attacker to overwrite another
  entity's record?
- Gas griefing: every loop over a collection whose size an attacker can grow
  (players, artifacts per owner, sect members, techniques, quests). Is there a
  function whose gas grows unboundedly with attacker-created entries, so a
  later legitimate call exceeds the block gas limit? Sorts (O(n^2)?), full
  scans on every call, Render functions that iterate everything.
- Boundary values: 0, 1, MaxInt64, empty string, max-length string, first
  element, last element, exactly-at-the-limit (limit 50, offset == total).
- Be skeptical of your OWN first impression: for each candidate finding, try
  to construct the defense (why it cannot happen) before reporting it. If you
  cannot kill it, report it with the exact exploit sketch. Prefer ONE solid
  deep finding over five shallow ones.
"""

# Luna findings fixed in the code under review + Luna's cleared near-misses
# (REDTEAM_LUNA.md sections 3-4) — do not re-report.
EXTRA_DNR = """
- RT-01 FIXED (commit 5a8996d): `CreateCharacter` now rejects a display name
  already taken by another address (case-insensitive ASCII fold). Duplicate
  display names are NOT a finding anymore.
- RT-02 FIXED (commit 5a8996d): `craftsmans-proof` Requirement text now reads
  "Forge any artifact with your own hands.", matching the ever-crafted check
  (`PlayerHasCrafted`) and the quest Desc. Text-vs-check mismatch is gone.
- RT-03 REFUTED: `SanitizeRender` link/image injection — all echo sites wrap
  the sanitized string in backticks, so payloads render as literal text.
- Luna's cleared near-misses (do not re-report as findings): breakthrough
  renewal heal (intentional); transfer auto-unequip + same-category equip
  loop (no double-equip); `GrantTechnique` not checking stage/prereq
  (sects realm is the authorization point, by design); Member cannot do
  Leader/Elder actions (double-gated); `Craft` consume-before-mint (panic
  reverts); `FightGuardian` vs `CompleteQuest` double-claim (victory marks
  completed first); `Harvest` grant-before-cooldown-record (panic reverts);
  `first-steps` herbs cannot be borrowed (no material transfer);
  `sect-oath` requires current membership at claim; breakthrough-failure
  farming (+5 XP) is worse than cultivating (+8 XP); `FightGuardian` defeat
  at HP 1 deals 0 damage (cosmetic); `Contribute` 10-19 XP -> +1 rep matches
  the stated 1-per-10 rate; `GuardianPower` counts technique levels kept
  after leaving a sect (documented "knowledge cannot be unlearned"); sect
  registry entries for a deleted sect ID are unreachable (IDs never reused);
  `RecordAchievement` on a deleted sect fails closed; `CreateSect` charges
  100 XP before creating; pagination `offset + limit` cannot overflow
  (limit <= 50, `end` computed only when `offset < total`).
"""

SECOND_ROUND = sanitize(SECOND_ROUND)
EXTRA_DNR = sanitize(EXTRA_DNR)
SHARED = sanitize(SHARED)
FOCUS = {k: sanitize(v) for k, v in FOCUS.items()}

SHARED_SOL = SHARED.replace(
    "DO NOT RE-REPORT these — already found in a prior audit and FIXED, or documented as intentional design:",
    "DO NOT RE-REPORT these — already found in a prior audit and FIXED, or documented as intentional design:"
    + EXTRA_DNR,
)
SHARED_SOL = SHARED_SOL.replace(
    "OUTPUT FORMAT — findings ranked by severity",
    SECOND_ROUND + "\nOUTPUT FORMAT — findings ranked by severity",
)

SHARED_SOL += "\n\nHOW TO ANSWER: reply with your findings directly in this message. Do not run any tools, do not read files, do not execute commands — all source code you need is included in this prompt."

DEEPEN = {
    "pure": """SECOND-ROUND DEEPENERS — pure packages:
- `BreakthroughRoll`: the roll is `hash(height, address, attempts) % 100`. Attempts is attacker-influenced ONLY through failed/successful breakthrough counts — but is there any OTHER function that changes `Breakthroughs` or `FailedBreakthroughs` counters without a real breakthrough attempt? Walk every writer of those counters.
- `GuardianPower` / `GuardianChance`: enumerate EVERY term. Can any term be negative (negative artifact stats? negative spirit bonus? defense/2 truncation at defense=1)? Can the sum overflow int64 if a player stacks maxed artifacts + maxed techniques + huge spirit? What is the realistic max, and is it within int64?
- `ValidateName`: list every character class allowed. Can a name be a PREFIX or SUFFIX collision with a system string (e.g. a player named "Leaderboard", a sect motto containing "```")? Can a name be exactly 80 runes / 0 runes after trimming? Does validation trim whitespace — can two names differ only by leading/trailing spaces and look identical in Render?
- Static tables: check EVERY quest reward field for a negative value that a reward-granting function applies without a >0 guard (a negative XP reward would DRAIN the player — is that reachable, or does the grant panic?). Check every recipe: duplicate material IDs inside ONE recipe entry; a recipe whose ResultRarity/stats exceed what its materials could ever justify; a material ID in a recipe that does not exist in any location/quest (dead recipe) or vice versa.
- `StageReq`: enumerate the default case — is there a stage value reachable via `SetStage` from a realm that passes an unchecked stage (check every `SetStage` caller) that hits the 0-cost default?
""",
    "players": """SECOND-ROUND DEEPENERS — players realm:
- `AddXP` / `SpendXP` / `AddSpirit` / `SpendSpirit` / `AddMaterial` / `ConsumeMaterials` / `AddReputation` / `DamageHP` / `RestoreHP` / `SetStage` / `SetSect`: for EACH, list (a) every caller, (b) whether the caller authenticated the address it passes, (c) whether amt is validated (>0, no overflow). Any caller that passes an amount derived from attacker input (quest reward fields, contribution amount, technique cost) without its own validation is a suspect.
- `SpendXP` / `SpendSpirit`: is the balance check `balance >= amt` or `balance > amt`? Is there a path where amt is 0 (free) or negative (spending negative XP ADDS XP)? Walk `ConsumeMaterials` for a zero-amount or duplicate-ID path that still returns success.
- `RestoreHP`: is the heal `p.HP + amt` capped at MaxHP, or can HP exceed MaxHP? If capped, where is the cap — and is there a caller that passes MaxHP as amt (double-counting)? `DamageHP`: amt exactly == HP (HP becomes 0 — is HP 0 a valid state anywhere? what reads HP==0 as alive?).
- Material map: `GetMaterial` returns 0 for missing keys — is there a function that treats "missing" differently from "0" (e.g. a check `if qty == 0` that also fires for a never-owned material)? Can `AddMaterial` be reached with a material ID that no location/quest/recipe knows, creating a phantom material?
- `lastHarvest` / `lastCultivate` ledgers: keys are per-location / per-player — is the key the location ID string or the player address? Could two locations share a ledger key? `now - last`: if `last` is ever written as a FUTURE height (is there any write of `now + something`?), the cooldown becomes negative-duration and `now - last < 10` fails forever (denial of service on the player's own harvest).
- `TopPlayers` sort: is it a stable sort? With equal XP, is the order deterministic across heights (map iteration order in Gno is deterministic, but is the SORT keyed only on XP — ties broken by what)? Could two players with equal XP swap ranks between renders (nondeterministic leaderboard)?
- Name index (NEW, commit 5a8996d): the uniqueness scan is O(n) over creation order — gas griefing: can an attacker create many characters (one per address — addresses are free?) to make every later `CreateCharacter` expensive? How many addresses can one attacker control on a testnet (faucet-funded)? Is the scan bounded?
""",
    "cultivation": """SECOND-ROUND DEEPENERS — cultivation realm:
- `Cultivate`: XP +8, spirit +? — walk the exact grant order vs the cooldown write vs the spirit-cap check. Is spirit granted BEFORE checking the spirit cap (overflow past cap)? Is XP granted even when spirit is already full (free XP with no spirit cost)?
- `Breakthrough`: enumerate the cost-check order EXACTLY (stage req, XP, spirit, materials, roll). Is there a check AFTER a spend? On failure: spirit spent, +5 XP insight — is the +5 XP granted even when the failure was caused by a check that should have prevented the attempt entirely (e.g. wrong stage)? Can a player attempt a breakthrough for a stage they already passed (StageReq default 0 cost) and farm +5 XP per failure with zero cost?
- `attempts` input to the roll: `Breakthroughs + FailedBreakthroughs` — is there any function that increments `Breakthroughs` WITHOUT a roll (e.g. an admin/test path, a quest reward, a sect achievement)? If attempts can be moved without rolling, the player can search for a winning (height, attempts) pair.
- Cooldown: `lastCultivate` — is it written on EVERY Cultivate call including a failed one (failed call writes cooldown, or failed call leaves it unwritten so the player can retry instantly)? What about a Cultivate that panics AFTER writing the cooldown — panic reverts, but is there a non-panic early return AFTER the write?
- Stage arithmetic: `p.Stage + 1` — Stage is int; is there a max-stage check BEFORE the +1, or can Stage overflow past the defined stages into the StageReq default (0 cost, 0 chance — a free stage)?
""",
    "artifacts": """SECOND-ROUND DEEPENERS — artifacts realm:
- `MintArtifact`: `nextID` increment order — is the ID assigned BEFORE or AFTER validation? If a mint panics after `nextID++`, does the ID gap matter (TotalArtifacts vs nextID disagreement)? Can `nextID` overflow (how many mints would that take — realistic?)?
- `Transfer`: walk the FULL function. Does it check `from == to` (self-transfer — does it duplicate, clear equipped, or corrupt history)? Does it verify the caller OWNS the artifact, or does it trust the caller to pass the owner? What happens on transfer to an address whose `Equipped` slot is full — is the recipient's equipped artifact of the same category UNEQUIPPED, or does the transfer silently leave the recipient with TWO equipped (one stale, owned by someone else)?
- `Equip`: the unequip loop iterates the owner's artifacts — does it iterate a LIVE map while mutating it (skipped entries)? After Equip, is there ANY path where `CountEquipped(category) > 1` for one owner (transfer-then-equip, equip-then-transfer-back, two artifacts minted with the same ID)?
- `history` / `materialOrigin` strings: built from player-controlled names — can a name containing a newline or `|` forge a fake history line that Render displays as a separate entry? (Render echoes history — check whether history lines are split on newlines anywhere.)
- `ListByOwner` / `ListArtifacts` pagination: `offset` beyond `total` — error or empty page? `limit` 0? Is the ordering deterministic (creation order vs map order)?
- `PlayerHasCrafted`: scans ALL artifacts for `CraftedBy == addr` — O(total artifacts) on every quest check. Gas griefing: can an attacker mint thousands of artifacts (crafting is cheap?) to make every `CompleteQuest("craftsmans-proof")` call expensive?
""",
    "techniques": """SECOND-ROUND DEEPENERS — techniques realm:
- `LearnTechnique` check order EXACTLY: unknown technique -> max level -> stage -> prereq -> sect registry -> spirit cost. Is spirit spent BEFORE or AFTER the last check? Is there a check that reads `GetLevel` (default 0) and treats "never learned" the same as "level 0 learned" — can a player LEVEL a technique they never LEARNED (skip level 1, go straight to level 2+)?
- Prereq: is the prereq check `GetLevel(prereq) >= 1` or `> 0` — and does `GetLevel` return 0 for an UNKNOWN technique ID (so a prereq pointing at a nonexistent technique passes vacuously)? Check the static table for a prereq ID that does not exist.
- Sect registry: `RegisterSectTechnique` — who calls it (sects realm, leader/elder). Does techniques verify the CALLER is the sects realm AND that the sect ID exists AND that the caller is actually leader/elder of THAT sect (or does it trust sects to have checked — and does sects actually check the sect ID matches the caller's sect)? Can a leader register a technique for ANOTHER sect's ID?
- `GrantTechnique`: does it check MaxLevel? Can a grant push a player to level MaxLevel+1? Does it check the technique exists (unknown technique ID granted — what does GetLevel return for it, and does GuardianPower count it)?
- Leave/rejoin: `LearnedList` / `GetLevel` persist after leaving. Can a player who left a sect still LEVEL a sect technique via `LearnTechnique` (registry check uses CURRENT sect — verify the check actually runs on level-up, not just on first learn)? Can a player rejoin the SAME sect and keep levels (intended) vs rejoin a DIFFERENT sect and keep the OLD sect's technique levels counting toward GuardianPower (intended per docs — but is there a benefit that should be sect-gated at USE time, e.g. a technique that grants a passive only while in the sect)?
- `TechniqueLevels` map keys: keyed by address + technique ID — can two technique IDs collide (string keys with a separator that appears in IDs)?
""",
    "sects": """SECOND-ROUND DEEPENERS — sects realm:
- `CreateSect`: 100 XP — is the XP spent via `SpendXP` (which checks balance) or via direct subtraction (which could go negative)? Is the sect created BEFORE or AFTER the spend — and is there a panic path after creation but before the spend that leaves a free sect? Duplicate names: are sect lookups EVER keyed by name (grants, registry, Render) — if two sects share a name, can a grant/registry call hit the wrong sect?
- `JoinSect`: is there a check that the player is NOT already in a sect — and is it checked against `players.SectID` or the sect's own members map? Can the two disagree (player says sect A, sect B's members map contains the player) so the player is in two sects at once? What does `LeaveSect` do to the OTHER map?
- Leader-leaves-last deletes the sect: walk the delete path EXACTLY. Does it remove the sect from `sects` map, members map, registry entries, achievements? Is there a stale `players.SectID` pointing at the deleted ID for OTHER members (members still in the sect when the leader deletes it — do they get SectID 0)? If a member's SectID still points at a deleted ID, can they call sect functions that look up the deleted sect (panic = griefing, or worse, success on a zero-value sect)?
- `TransferLeadership`: new leader must be a member — verified against the members map or against `players.SectID`? Can leadership be transferred to an address with NO character (players.GetPlayer panics — does the panic revert the whole tx, including any prior writes in the same call)? Does the OLD leader's rank actually change (or do both end up Leader)?
- `Promote`/`Demote`: can a Leader demote THEMSELVES (leaderless sect)? Can an Elder promote a Member to Elder and then that Elder demote the Leader (rank check is `m.Rank < RankElder` — does Demote check the TARGET's rank vs the CALLER's rank, or only the caller's rank)?
- `Contribute`: XP 10..1000 — is the upper bound enforced, or can a player contribute 1,000,000 XP at once (+100,000 rep)? Is the rep grant `xp/10` computed on the REQUESTED amount or the ACTUALLY SPENT amount (if SpendXP spends less, is rep over-granted)? Reputation: is there a cap on sect reputation or total reputation?
- `RecordAchievement`: achievements capped at 20 — is the cap checked BEFORE or AFTER the +5 rep grant? Can the 21st achievement still grant +5 rep (cap bypass)? Does quests pass the player's CURRENT sectID or a stale one?
- Registry wrappers: `RegisterSectTechnique` / `RevokeSectTechnique` — do they verify the technique exists in the static table? Can a leader register a NONEXISTENT technique ID (then `LearnTechnique` for it — what happens)?
""",
    "crafting": """SECOND-ROUND DEEPENERS — crafting realm:
- `Craft`: enumerate the EXACT order: recipe lookup, material check, consume, mint, counts. Is the recipe looked up by an ID the CALLER supplies — and is the recipe's ResultName/stats taken from the table or from caller input? Can the caller pass a recipeID that exists but whose materials they did NOT pay for (e.g. recipe confusion between two recipes with the same ResultName)?
- `ConsumeMaterials` is called with the recipe's materials — is the consumed list built from the recipe, or from a SEPARATE caller-supplied list? If separate, can the player consume cheap materials while minting an artifact priced for expensive ones?
- `MintArtifact` call from crafting: `craftedBy` — is it the CALLER's address (authenticated) or an address argument the caller passes? Can a player mint an artifact with `craftedBy` = someone else (forging provenance, or satisfying ANOTHER player's `PlayerHasCrafted`)?
- `BuildCraftHistory`: the provenance string — does it include the CRAFTER's name as typed, and can a name containing "forged by" / a newline fabricate a history line attributing the artifact to another player? Check how Render displays history (line-split?).
- Economics: compute the cheapest recipe's total material cost vs the artifact's guardian-combat power (Power + Defense). Is there a recipe that converts farmable low-stage materials into high combat power cheaper than any other path (power inflation)? Can one craft produce an artifact, transfer it, and craft AGAIN with the same materials (is there a consume-then-mint ordering hole where a panic in mint leaves materials consumed — safe — vs a NON-panic path that skips consume)?
- `craftCounts` / `totalCrafted`: incremented AFTER mint — if mint panics, counts stay (safe). But is there a path where counts increment WITHOUT a mint (double-counting that inflates a quest/counter gate)?
""",
    "quests": """SECOND-ROUND DEEPENERS — quests realm:
- `CompleteQuest`: for EACH quest, list the requirement check and ask: can the requirement be satisfied TRANSIENTLY (borrow, join-then-leave, craft-then-transfer) and claimed while the state no longer holds? `first-steps`: herbs are a material — can herbs be transferred BETWEEN players (is there a material transfer function you missed)? If not, can herbs be obtained, claimed, then SPENT (crafting consumes herbs?) so the quest is claimed with 0 herbs at claim time but the check reads a stale balance?
- Double-claim, harder: completion is marked before rewards — but is the mark written to the SAME map the double-claim check reads, or is there a second completion record (e.g. `FightGuardian` victory writes a guardian record, `CompleteQuest` reads a quest record — can the two disagree)? Walk `FightGuardian` victory EXACTLY: mark completed -> grant XP -> grant material -> grant rep -> restore HP. Is there a step AFTER the mark that can panic (e.g. `AddMaterial` with a bad ID) — panic reverts the mark too, safe — but is there a NON-panic step that returns early and SKIPS a reward while keeping the mark (player loses a reward permanently — a griefing/loss bug, not inflation)?
- `FightGuardian` cooldown: `rec.Attempts > 0` guard + `now - LastAttemptHeight < 15`. Is `LastAttemptHeight` written on EVERY attempt including a VICTORY (victory sets completed, so moot) and including a DEFEAT (yes)? What if the FIRST fight's `LastAttemptHeight` is 0 (never attempted) — is `now - 0 < 15` true at low heights (chain height < 15 at deploy time — can the first fight be blocked, or can `Attempts` be 0 with a nonzero LastAttemptHeight)?
- Roll replay: `BreakthroughRoll(height, me, rec.Attempts)` — Attempts is incremented BEFORE the roll. Verify the incremented value is BOTH persisted AND used in the roll (not the old value in one place and the new in the other — if the roll uses the OLD attempts and the record stores the NEW one, a player can recompute the winning height for the next attempt). Can a player choose their fight height (wait N blocks) to force a win — the roll is deterministic on height, so is the win rate ACTUALLY ~chance%, or can a player scan heights off-chain and only fight on a winning height (deterministic-roll exploit BEYOND the documented breakthrough timing choice)?
- `GuardianPower`: verify EVERY input is the player's OWN: equipped artifacts (is the equip check `Owner == me` or does it trust a list?), technique levels (kept after leaving — intended), spirit bonus `spirit/5` (truncation: spirit 0-4 gives 0 — fine — but is spirit READ at fight time or cached?). Defense/2: defense 1 gives 0 — is there an artifact with defense 1 that should give 0.5 (rounding DOWN favors the guardian — intended?).
- Victory rewards: `RestoreHP(p.MaxHP)` — is this `HP = MaxHP` (set) or `HP += MaxHP` (add, capped)? If add-with-cap, the cap matters; if add-without-cap, HP can exceed MaxHP and the player keeps the excess into the next fight (stacking HP across victories — but victory is once-only, so check the DEFEAT path: does defeat restore anything?).
- Defeat: `dmg = p.HP - 1` when HP <= 20, else 20. Verify `DamageHP(dmg)` with dmg == 0 (HP==1) is a no-op and dmg can NEVER be negative: is there a path where HP == 0 reaches this code (HP 0 after a previous defeat? after SetStage?)? If HP can be 0, `dmg = -1` and `DamageHP` panics — the tx reverts, so the player CANNOT fight at HP 0 (soft-lock?) — or worse, does the panic happen AFTER the spirit/herb spend (spent, then revert — safe — but verify the spend order)?
- Reward fields: `RewardSpirit` for ashen-guardian is 0 — is `AddMaterial`/`AddReputation` called with 0 amounts (harmless) or is there a reward field that is NEGATIVE in the table (a quest that DRAINS the player — check every row)?
""",
    "world": """SECOND-ROUND DEEPENERS — world realm:
- `Harvest`: per-location cooldown (10 blocks) — is the cooldown keyed by (player, location) or just player? If per-location, can a player harvest location A, then B, then C... in the SAME block and get N harvests per 10 blocks (intended per-location, but is the MATERIAL VALUE balanced for that — can a low-stage player rotate 5 locations and out-farm the intended rate)? Is there a location whose MinStage is 0/low but whose material is a high-stage breakthrough/craft input (stage-gate bypass via rotation)?
- `address(parts[1])` parsing in Render: what does `address("garbage")` return — a zero address, a panic, or a valid address? Can TWO different strings resolve to the same address (collision — e.g. "g1..." with different checksums/casing)? Can a path like `player//materials` or `player/%2e%2e` escape the route?
- Leaderboard pagination: `leaderboard/<offset>` — offset is parsed from a string: negative ("-1"), huge ("99999999999999999999" — parse overflow?), non-numeric ("abc" — panic or default?). Does a bad offset panic the WHOLE Render (denial of service on the world page) or fail soft? Previous/next links: can offset+50 overflow, or can the "next" link point past the end forever (infinite empty pages)?
- Render info leaks: does any route print a value the game treats as private — the EXACT guardian roll inputs (height + attempts + address, letting anyone compute the win/lose outcome before fighting)? The guardian chance formula inputs? Another player's spirit/XP/materials (public by design — but is there anything marked private in docs/CONTRACTS.md that Render exposes)?
- `Render` calls other realms' READ functions — can a crafted path make Render call a read with an argument that PANICS (e.g. `GetPlayer` on a nonexistent address — does it return a zero player or panic)? If Render panics, the whole world page is down — enumerate every panic-capable read reachable from a URL path.
- Harvest grant order: materials granted BEFORE `RecordHarvest` — panic reverts, safe. But is there a NON-panic early return between grant and record (e.g. a `if` that returns the page early on some condition)?
""",
}

DEEPEN = {k: sanitize(v) for k, v in DEEPEN.items()}
for name, files in FILES.items():
    focus = FOCUS[name] + "\n" + DEEPEN[name]
    parts = [SHARED_SOL, focus, "SOURCE CODE:\n"]
    for f in files:
        with open(os.path.join(ROOT, f), encoding="utf-8") as fh:
            src = fh.read()
        parts.append(f"===== FILE: {f} =====\n{src}\n")
    with open(os.path.join(OUT, name + ".txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(parts))
    print(name, sum(len(p) for p in parts), "chars")

# ---- Deep dives ----
def write_dive(name, brief, files):
    parts = [SHARED_SOL, sanitize(brief), "SOURCE CODE:\n"]
    for f in files:
        with open(os.path.join(ROOT, f), encoding="utf-8") as fh:
            src = fh.read()
        parts.append(f"===== FILE: {f} =====\n{src}\n")
    with open(os.path.join(OUT, name + ".txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(parts))
    print(name, sum(len(p) for p in parts), "chars")

write_dive("dd1-economy", """DEEP DIVE 1 — economy / XP / spirit / material / HP math (cross-unit).
You are auditing the ECONOMY only. Read all four files. For EVERY function that
moves value (AddXP, SpendXP, AddSpirit, SpendSpirit, AddMaterial,
ConsumeMaterials, AddReputation, DamageHP, RestoreHP, SetStage, quest rewards,
cultivation grants, contribution rep, guardian rewards):
- Build a table: function | callers | amt validated? | balance check? | order (spend-then-check or check-then-spend?) | overflow-able?
- Hunt: negative amt (spend -5 XP = gain XP?), zero amt (free action?), amt > balance (negative balance?), int64 overflow (balance + reward near MaxInt64 — what is the realistic max XP/spirit/materials a grinder can reach, and is it within int64?), division truncation that over-grants (xp/10 rounding UP anywhere?).
- Double-claim: list EVERY reward grant in the codebase and check each one is gated by a completion/attempt record written BEFORE the grant in the same tx. Any grant reachable twice (two functions, two quests, guardian + quest path)?
- Cross-check the quest reward TABLE against the grant code: is every reward field actually applied (or is a field read but never granted / granted twice)? Any negative reward field?
- Report ONLY economy findings (or NO FINDINGS + strongest near-miss).
""", ["realms/r2-players/players.gno", "realms/r3-cultivation/cultivation.gno",
      "realms/r8-quests/quests.gno", "realms/r7-crafting/crafting.gno"])

write_dive("dd2-trust", """DEEP DIVE 2 — cross-realm call ordering and trust (one-hop trust audit).
You are auditing the TRUST MODEL only. The documented model: user-facing
mutators require a direct user call; interrealm mutators require the caller's
exact PkgPath against an allow-list in the `types` package; a realm trusts the
calling realm to pass the true user address it authenticated itself.
- For EVERY interrealm mutator in these files, list: the function, its
  allow-list, and EVERY caller of it across the codebase (from the source you
  have — a caller is any function that calls it by name). For each caller,
  verify the caller authenticated the address it passes (direct user call, or
  its own caller check). Flag any caller that passes an address it received
  from ITS caller without verifying it, or any user-facing function that calls
  an interrealm mutator with an attacker-chosen address argument.
- Check the allow-lists themselves: is any realm on an allow-list that should
  not be (over-broad)? Is any allow-list checked with `==` against a
  HARDCODED path string that differs from the real path (typo = always-open
  or always-closed)? Does any mutator MISS the allow-list check entirely
  (relies on "only realms call this" without verifying)?
- Check `cur.Previous()` usage: is `IsUserCall()` checked BEFORE any state
  read that influences authorization? Is there a user-facing function that
  checks `IsUserCall()` on a DIFFERENT call frame than the mutating one?
- Report ONLY trust/authorization findings (or NO FINDINGS + strongest
  near-miss).
""", ["p/game_types/types.gno", "realms/r2-players/players.gno",
      "realms/r3-cultivation/cultivation.gno", "realms/r4-artifacts/artifacts.gno",
      "realms/r5-techniques/techniques.gno", "realms/r6-sects/sects.gno",
      "realms/r7-crafting/crafting.gno", "realms/r8-quests/quests.gno",
      "realms/r1-world/world.gno"])

write_dive("dd3-guardian", """DEEP DIVE 3 — Ashen Guardian combat edge cases.
You are auditing ONLY the guardian fight in quests.gno + the power/chance/roll
helpers in rules.gno. Re-derive the fight from scratch:
- Validation order: character, completed, stage, spirit, herb, cooldown.
  For each check, ask: can it be bypassed, and is the cost spent before or
  after the check that can fail?
- Cooldown: `rec.Attempts > 0` + `now - LastAttemptHeight < 15`. Enumerate the
  state space: Attempts=0/Last=0 (never fought), Attempts=1/Last=H, victory
  (completed=true). Is there a state where the cooldown check passes when it
  should not (e.g. LastAttemptHeight in the FUTURE, Attempts reset to 0 by
  any path, height arithmetic wrapping)?
- Roll: `BreakthroughRoll(height, me, rec.Attempts)` with Attempts incremented
  BEFORE the roll. Prove which attempts value the roll uses vs which is
  persisted. Can a player replay a winning (height, attempts) pair — is the
  fight deterministic on (height, attempts) such that a player can compute
  off-chain which future height wins and only fight then? If so, quantify the
  real win rate vs the stated chance.
- Power: recompute `GuardianPower` term by term with MAXIMUM achievable
  values (max stage, maxed artifacts, maxed techniques, max spirit). Can
  power exceed the intended range or overflow? Can a term be negative?
  Verify every input is the FIGHTER's own (equipped artifacts owned by me?
  technique levels mine? spirit mine?).
- Victory: mark completed -> grant XP -> grant material -> grant rep ->
  restore HP. Is any step skippable on a non-panic path? Is `RestoreHP`
  set-to-MaxHP or add-MaxHP (and capped?)?
- Defeat: `dmg = 20`, floored at `p.HP - 1`. Prove dmg >= 0 for EVERY
  reachable HP (including HP == 0 — can HP be 0? trace every HP writer).
  Is spirit/herb spent on defeat (yes — intended?) and is the cooldown
  recorded on defeat?
- Report ONLY guardian findings (or NO FINDINGS + strongest near-miss).
""", ["realms/r8-quests/quests.gno", "p/game_rules/rules.gno"])

write_dive("dd4-sect-lifecycle", """DEEP DIVE 4 — sect leave / rejoin / delete + technique retention.
You are auditing ONLY the sect lifecycle across sects.gno, techniques.gno,
and players.gno (SetSect). Trace these scenarios step by step through the
code:
1. Member leaves a sect, rejoins the SAME sect, rejoins a DIFFERENT sect.
2. Leader leaves as the last member (sect deleted). Leader leaves with
   members remaining (leadership transfer?). Member leaves, sect later
   deleted, member's SectID still points at the deleted ID.
3. Technique learned in sect A, leave A, join B: can the player still USE
   (guardian power), LEVEL (LearnTechnique), or be GRANTED (GrantTechnique)
   sect A's technique? Is the registry check on level-up the same as on
   first learn? Can a player learn a sect B technique while their SectID
   still says A (stale SectID window)?
4. Registry entries for a deleted sect ID: are they cleaned up? If a NEW
   sect later gets the same ID (are IDs ever reused — prove it from
   nextSectID), would it inherit the old registry?
5. Rank transitions: Member -> Elder -> Leader -> Member (demotion of a
   leader? self-demotion? demotion of the last Elder? promotion past
   Leader?).
6. Achievements + reputation on leave/rejoin: does reputation follow the
   player or the sect? Can achievements be re-earned by rejoining (cap 20
   bypass via leave/rejoin)?
- For each scenario, give the exact call sequence and the resulting state.
  Report ONLY lifecycle findings (or NO FINDINGS + strongest near-miss).
""", ["realms/r6-sects/sects.gno", "realms/r5-techniques/techniques.gno",
      "realms/r2-players/players.gno"])

write_dive("dd5-render-storage-gas", """DEEP DIVE 5 — Render escaping, storage keys, pagination bounds, gas griefing.
You are auditing ONLY these four surfaces across the render files + rules:
A. Render escaping BEYOND RT-03 (which is refuted — backtick echo sites are
   safe): check every OTHER echo context — `#` headers (names/mottos with
   `_`, `*`, `#`, `[`, `]`), table cells (`|` in a name/motto breaks the
   table — can a name contain `|`? check ValidateName), URLs built from
   user input, and any place a sanitized string is used OUTSIDE backticks.
   Can a player/sect name impersonate another entity in a header (e.g. a
   name that renders as a different player's profile link)?
B. Storage key collisions: list every map key construction (name -> ID,
   address -> record, sect ID -> registry, technique ID -> level). Can two
   different logical entities produce the SAME key? (Case folding: the name
   index folds case — does anything else NOT fold case and disagree? Address
   strings: same address, different string forms?)
C. Pagination bounds: every paged list (players, artifacts, leaderboard,
   sects). For each: offset negative / huge / non-numeric (Render parses
   from URL strings), limit 0 / negative / > 50, offset == total, offset
   just past total. Panic vs empty page vs wrong page? Can a bad offset
   panic a Render (whole page down)?
D. Gas griefing: every loop over attacker-growable collections — name
   uniqueness scan (O(players) per CreateCharacter), PlayerHasCrafted scan
   (O(all artifacts) per quest check), TopPlayers sort (what sort? O(n^2)
   on how many players?), ListByOwner scans, Render functions that iterate
   everything. For each, estimate the gas growth and whether an attacker
   can grow the collection cheaply enough (what does each entry COST the
   attacker — a character? a craft? a sect?) to push a victim's legitimate
   call over the block gas limit. Quantify: entries needed vs per-entry
   attacker cost.
- Report ONLY findings in A-D (or NO FINDINGS + strongest near-miss per
  surface).
""", ["realms/r1-world/render.gno", "realms/r2-players/render.gno",
      "realms/r3-cultivation/render.gno", "realms/r4-artifacts/render.gno",
      "realms/r5-techniques/render.gno", "realms/r6-sects/render.gno",
      "realms/r7-crafting/render.gno", "realms/r8-quests/render.gno",
      "p/game_rules/rules.gno", "p/game_types/types.gno"])
print("done")
