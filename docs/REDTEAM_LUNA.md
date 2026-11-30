# RealmCraft — Luna Red-Team Report

**Date:** 30 Nov 2026, ~17:25–17:35 WIB (10:25–10:35 UTC)
**Reviewer:** gpt-6-luna via Coarena (free tier, `custom.coarena-redteam` account)
**Code under review:** `~/workspace/realmcraft/` at commit `2b9ae6e`
(PA namespace `g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0`; 8 realms + 2 pure
packages, 7,444 lines of `.gno`, gno v1.8.0)
**Scope:** the user's own code only. Report only — no fixes applied.
**Live chain state is out of scope:** 10/10 packages submitted to Onyx,
1/10 live, 9/10 parked under gpao — nothing here touches the chain, keys,
or wallets. All dynamic confirmation ran on a LOCAL gnodev chain only.

## Verdict

**0 Critical · 0 High · 0 Medium · 2 Low · 1 refuted.**
No authentication bypass, no economy inflation, no state corruption was
found by Luna or by the coordinator's own pass. The two Low findings are
both **gnodev-proven** (see §2). Seven of the nine reviewed units returned
NO FINDINGS with a correct near-miss analysis.

## Method

1. **Chunked Luna review — 9 calls, one per unit** (8 realms + pure
   packages), each with the unit's full source (implementation +
   `render.gno`) and a targeted adversarial brief (authorization bypass,
   state manipulation, economy inflation, cooldown/fee bypass, cross-realm
   trust assumptions, Render leaks, pagination/registry edges). Each call
   was required to give file:line + a concrete exploit sketch, not generic
   advice. Luna was also given the Phase 2 audit's fixed findings (F-01…
   F-12) and the documented design decisions (deterministic rolls,
   breakthrough renewal) as do-not-re-report.
2. **Triage** — every Luna finding checked against the current source and
   the test suite; duplicates of Phase 2 fixes dropped (none recurred).
3. **Dynamic confirmation on local gnodev** — attack script
   `.redteam/attack-gnodev.sh` (transcript
   `/tmp/realmcraft-redteam/run-20261130-103233/transcript.txt`).
   Both live findings were reproduced; the one link-injection claim was
   refuted (see RT-03).

**Luna cost:** 9 calls, 45,868 input + 17,472 output tokens (incl.
reasoning), **$0.013330 total** (Coarena `GET /api/v1/requests`,
`custom.coarena-redteam` account, all 9 request IDs matched). No 429/402;
no call truncated (`finish_reason=length` never hit); 9/9 calls used,
of a 12-call bound. Raw outputs: `.redteam/luna/<unit>.md`;
prompts: `.redteam/prompts/<unit>.txt`.

## 1. Severity summary

| ID | Severity | Source | Status | Title |
|----|----------|--------|--------|-------|
| RT-01 | Low | Luna (players) | **PROVEN via gnodev** | Duplicate display names render identically on the leaderboard (impersonation) |
| RT-02 | Low | Coordinator (quests) | **PROVEN via gnodev** | `craftsmans-proof` requirement says "Own", check is ever-crafted |
| RT-03 | Low | Luna (pure) | **REFUTED via gnodev** | `SanitizeRender` link/image injection — neutralized by code-span context |

Units with NO FINDINGS: cultivation, artifacts, techniques, sects,
crafting, quests, world (see §3 for each unit's strongest checked
near-miss).

## 2. Findings

### RT-01 — Duplicate display names impersonate on the leaderboard (Low, PROVEN)

- **Location:** `realms/r2-players/players.gno:74` (`CreateCharacter`)
- **Exploit sketch (reproduced on gnodev):** address A calls
  `CreateCharacter("Alice")`; address B calls `CreateCharacter("Alice")`.
  Both succeed — there is no name-uniqueness check anywhere
  (`CreateCharacter` only rejects a second character for the SAME
  address). The world leaderboard then lists `**Alice**` twice, with
  each line's XP/stage attributed to the wrong person in the reader's
  eye. Attack script output: `PASS: leaderboard shows **Alice** 2 times
  (two addresses, one name)`.
- **Impact:** public identity / leaderboard attribution spoofing.
  Profiles are address-based, so this grants NO access to the other
  player's character or assets, and no state is corrupted. Bounded to
  confusion / social engineering (e.g. "I am the top Alice, send me
  your artifacts").
- **Why it is new:** the Phase 2 audit noted sect names are not unique
  (INFO-05) but never checked player display names.
- **Fix suggestion:** require display names to be unique at
  `CreateCharacter` time (case-insensitive), or disambiguate Render
  listings with the address (`**Alice** (g1…)`).

### RT-02 — `craftsmans-proof` completable without owning the artifact (Low, PROVEN)

- **Location:** `p/game_rules/rules.gno:437` (requirement text) vs
  `realms/r8-quests/quests.gno:87-89` (check) via
  `realms/r4-artifacts/artifacts.gno:249` (`PlayerHasCrafted`)
- **Exploit sketch (reproduced on gnodev):** player A crafts an
  Ember Blade, transfers it to player B, then calls
  `CompleteQuest("craftsmans-proof")`. It succeeds (+200 XP, +50 spirit,
  +15 rep) even though A owns zero self-crafted artifacts. The artifacts
  page proves the state: `Artifacts owned: 0` but `Has crafted: yes`.
  The requirement text says *"Own an artifact you crafted yourself"*,
  but the check is `PlayerHasCrafted` — a permanent historical record
  (`CraftedBy == addr`), not current ownership.
- **Impact:** one-time +200 XP / +50 spirit / +15 rep for a quest whose
  stated requirement is no longer met. Bounded (one-time, requires
  having actually crafted once), no repeat, no state corruption.
  Strictly a requirement-vs-implementation mismatch: either the text or
  the check is wrong, they disagree today.
- **Fix suggestion (pick one):** (a) change the check to require
  currently owning a self-crafted artifact (scan `ListByOwner(addr)`
  for `CraftedBy == addr`); or (b) change the requirement text to
  "Forge any artifact with your own hands" (matching the quest `Desc`,
  which already says that).

### RT-03 — `SanitizeRender` markdown link/image injection (Low, REFUTED)

- **Location (as claimed):** `p/game_rules/rules.gno:57` (`SanitizeRender`)
- **Claim:** a path segment such as
  `[Get free GNOT](https://evil.example)` contains no backtick or
  newline, so `SanitizeRender` returns it unchanged, and the Render echo
  turns it into a clickable phishing link / tracking image.
- **Why it fails:** all 18 `SanitizeRender` echo sites (verified by grep
  across the 8 `render.gno` files) interpolate the sanitized string
  **inside backticks** — e.g. `` Unknown path `…` ``. Markdown link/image
  syntax inside a code span renders as literal text, not a link. The
  F-09 fix (backtick → `'`, newline → space, truncate 80 runes) already
  prevents breaking OUT of the code span, which is the only way the
  payload could become active. Reproduced on gnodev: rendering the path
  `zzz/[Get free GNOT](https://evil.example)` returns
  `` `zzz/[Get free GNOT](https://evil.example)` `` verbatim, and the
  `![tracker](…)` image variant behaves identically.
- **Residual (cosmetic, not a finding):** validated names may contain
  `_`, so a name like `_x_` renders italic in `# Name` headers
  (already noted in the Phase 2 audit, §3.6). No fix proposed beyond
  noting it.
- **Status:** REFUTED as sketched. No change needed to `SanitizeRender`
  for this claim.

## 3. Units with NO FINDINGS (strongest near-miss checked per unit)

- **cultivation** — near-miss: breakthrough success restores spirit/HP
  to the new stage maxima (a "free heal/refill"), but it is the
  documented renewal, bounded by finite stage progression, and XP +
  material are still spent. Correctly not a finding.
- **artifacts** — near-miss: transferring an equipped artifact to
  someone who already has an equipped artifact of the same category.
  `Transfer` clears `Equipped`, and the recipient's `Equip` unequips
  every other owned artifact of that category first. No double-equip.
- **techniques** — near-miss: `GrantTechnique` does not check the
  recipient's stage or prerequisites. Correctly not exploitable: only
  the sects realm may call it, and the grant path (leader/elder +
  same-sect membership + registry) is the authorization point; grants
  bypassing stage is the documented design.
- **sects** — near-miss: a Member using `GrantSectTechnique`. Blocked
  twice: `mySect` verifies membership in the caller's own sect and the
  rank check rejects below Elder; the target must be a member of the
  same sect.
- **crafting** — near-miss: `Craft` consumes materials before
  `MintArtifact`, so a mint panic might appear to destroy materials.
  In Gno a panic reverts the whole transaction, including the
  deductions; there is no non-panic failure branch.
- **quests** — near-miss: claiming Ashen Guardian rewards via both
  `FightGuardian` and `CompleteQuest`. Victory marks the quest
  completed before granting; a later `CompleteQuest` panics on
  already-completed. Also checked: quest herbs cannot be borrowed —
  materials have no transfer function.
- **world** — near-miss: `Harvest` grants materials before recording
  the cooldown. Same panic-revert reasoning as crafting: a
  `RecordHarvest` failure reverts the grant too.

## 4. Coordinator's own pass (beyond Luna)

While reading the code to triage Luna's output, the coordinator checked
the following and cleared them (no finding):

- `first-steps` herb check cannot be borrowed (no material transfer
  exists); `sect-oath` requires current membership at claim time.
- Breakthrough failure farming (+5 XP insight) is strictly worse than
  cultivating (+8 XP per session at the same spirit income) — not an
  economy hole.
- `FightGuardian` defeat at HP 1 deals 0 damage ("lose 0 HP") — cosmetic
  (audit INFO-08), and the `dmg = p.HP - 1` arithmetic cannot go
  negative on any reachable HP (HP ≥ 1 invariant holds: only
  `DamageHP` lowers HP and only via this floored path; `SetStage`
  restores to full).
- `Contribute` integer division (10–19 XP → +1 rep) matches the stated
  1-per-10 rate; no cheaper reputation path.
- `GuardianPower` counts technique levels kept after leaving a sect —
  the documented leave rule ("knowledge cannot be unlearned").
- Sect registry entries for a deleted sect ID are unreachable: sect IDs
  are never reused (`nextSectID` only increases).
- `RecordAchievement` on a sect deleted mid-flow fails closed (panic
  reverts the whole quest transaction, including the completion mark).
- `CreateSect` charges the 100 XP before creating the sect; a failed
  spend creates nothing.
- Pagination `offset + limit` cannot overflow (limit ≤ 50, `end` computed
  only when `offset < total`).

## 5. Reproduction

```bash
# Luna prompts + raw outputs
ls ~/workspace/realmcraft/.redteam/prompts/   # 9 prompt files
ls ~/workspace/realmcraft/.redteam/luna/      # 9 Luna replies + stderr logs
# Dynamic confirmation (local gnodev only, chain-id dev)
~/workspace/realmcraft/.redteam/attack-gnodev.sh --force
# transcript: /tmp/realmcraft-redteam/run-20261130-103233/transcript.txt
# result: PASS=5 FAIL=0 — A1 proven, A2 proven, A3 refuted (+ image variant)
```

## 6. Suggested fix order (report only, no fixes applied)

1. RT-02 — one-line change either side (check vs text); smallest, most
   clearly a bug (text and code disagree).
2. RT-01 — uniqueness check in `CreateCharacter` (needs a name index;
   slightly larger) or address disambiguation in Render listings.
3. RT-03 — no action.

## 7. Fixed (30 Nov 2026, commit `5a8996d`)

- **RT-01 — FIXED.** `CreateCharacter`
  (`realms/r2-players/players.gno`) now rejects a display name already
  taken by another address (case-insensitive ASCII fold over creation
  order). Regression test `TestDuplicateDisplayNameRejected` (same name,
  case variant, distinct name). Frontend: the user runs the `gnokey`
  command themselves, so a rejection surfaces in their own terminal
  output, and Render pages already show chain errors verbatim — no
  frontend change needed.
- **RT-02 — FIXED (text side).** The `craftsmans-proof` Requirement
  (`p/game_rules/rules.gno:437`) now reads "Forge any artifact with
  your own hands.", matching the check (`PlayerHasCrafted`,
  ever-crafted) and the quest Desc. The "Own" wording was not
  load-bearing anywhere: `docs/CONTRACTS.md` already documents the
  check as `PlayerHasCrafted`, and the frontend table + the world
  integration-test comment were updated to match. Regression test
  `TestCraftsmansProofAfterTransferAway` documents the ever-crafted
  semantics (craft, transfer away, `CompleteQuest` still succeeds).
- **RT-03 — no action** (refuted).
- Verified: `gno fmt -diff` clean, lint clean, **101/101 tests**
  (99 + 2 new), gnodev smoke 96/0/0. Re-submitted to Onyx (both
  packages were parked): rules tx
  `U7RtDOdUW/ic5E3ipg/rQBKj5zJTPs+BFlJBkgn7klg=` (height 1522528) and
  players tx `MTXnnbjFYea1LnkZNAcZuELf2qxWzfZ5B77RG3IlML0=` (height
  1522534), both `success:true`. Still 9/9 parked awaiting gpao.
