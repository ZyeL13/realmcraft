# RealmCraft — The First Ascendant: Final Engineering Report

**Date:** 30 Nov 2026 (Phases 1–3 same day) · **Bounty:** Gnome Tavern (Gno.land) · **Coordinator:** yè (subagent build lead)
**Toolchain:** gno v1.8.0 (gnolang/gno tag v1.8.0, commit
`fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`, built with Go 1.25.9) —
binaries in `~/workspace/realmcraft/.toolchain/` (now also `gnodev`)
**Work dir:** `~/workspace/realmcraft/` (5,357 lines of `.gno` in Phase 1;
Phase 2 added combat, registry, pagination, audit fixes — see § Phase 2;
Phase 3 froze the tree in git, synced the frontend, reconciled the docs,
and prepared the VPS deploy path — see § Phase 3)
**Git:** repo initialized in Phase 3. Frozen verified HEAD
`6ad363ce0599d73e7fc5c38baf67ab7201ac84ce` (99/99 tests);
Phase 3 code HEAD `f8400bb82da80f6005958fb04f97fbb861b1ef7f` (99/99 tests,
smoke re-run on this HEAD — see TEST_LOG.md).

## Verdict

A small but genuinely playable world is built and fully green locally:
8 realms + 2 pure packages, 99 tests passing, `gno fmt -diff` / `gno lint` /
`gno test ./...` all clean on the recorded commit. Five real interrealm integrations are proven
by tests, including end-to-end journeys that play the whole loop on-chain
logic: harvest → quest → breakthrough → craft → quest, a breakthrough
failure followed by success, and sect founding → sect technique grant →
sect oath with a legacy achievement. Phase 2 adds a real Ashen Guardian
combat encounter, a per-sect technique registry, transfer auto-unequip,
pagination, and a 96-check green `gnodev` local-chain smoke run of the
full journey against real deployed realms (run 7, 30 Nov 2026).
Phase 3 re-ran that smoke test on the frozen verified HEAD (run 8:
96/0/0) and again on the final Phase 3 HEAD (run 9, 08:57:57–09:02:57
WIB: 96/0/0, exit 0 — including the new `leaderboard/<offset>` route),
synced the frontend to the landed realm functions (FightGuardian,
paged leaderboard, registry), reconciled every doc against the code,
and caught a real bug in the process: every live `maketx call` command
used the nonexistent `--chain-id` flag plus a bare `--send`.

**Testnet deployment is SUBMITTED but NOT yet live.** All 10 packages
were broadcast from the VPS on 30 Nov 2026 (key `realmcraft7`,
`g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0`, heights 1521792–1521801,
all `success:true` — see § Deployment). Onyx's inert submission policy
parks every new package until the gpao oracle enables it: **1/10 is
live (`types`); the other 9 are parked** (`vm/qinertpaths` confirms
all 9), awaiting gpao's 10-minute reoffer cascade. Do NOT call the game
deployed until `qrender` on the world realm returns real content.

## What was built

| Piece | Path | Status |
|---|---|---|
| Shared types | `p/game_types/` | Done, tested indirectly |
| Game rules (stages, recipes, locations, techniques, quests, roll) | `p/game_rules/` | Done, 6 tests |
| World (entry, Harvest, Render aggregator, 12 routes) | `realms/r1-world/` | Done, 11 tests incl. 3 integration |
| Players (identity, XP/spirit/materials, harvest ledger) | `realms/r2-players/` | Done, 7 tests |
| Cultivation (Cultivate, Breakthrough) | `realms/r3-cultivation/` | Done, 9 tests |
| Artifacts (mint/transfer/equip, provenance) | `realms/r4-artifacts/` | Done, 10 tests |
| Techniques (learn, level-up, sect grants, registry) | `realms/r5-techniques/` | Done, 13 tests |
| Sects (create/join/ranks/contribute/grants/legacy) | `realms/r6-sects/` | Done, 21 tests |
| Crafting (recipes → artifacts) | `realms/r7-crafting/` | Done, 9 tests |
| Quests (4 quests, rewards, no double-claim, guardian combat) | `realms/r8-quests/` | Done, 13 tests |
| Frontend demo (static, no fake state) | `frontend/` | Done, synced to Phase-2/3 realm functions (see § Frontend) |
| Docs | `docs/` (10 files) | Done, reconciled in Phase 3 |
| Deploy script (refuses to run without a funded key) | `scripts/deploy.sh` | Done, + gnokey-binary check in Phase 3 |
| VPS deploy runbook | `docs/DEPLOYMENT_VPS_RUNBOOK.md` | Done — SSH root cause found (pass `-i /home/hatch/.ssh/id_ed25519`); deploy ran from the VPS 30 Nov, see § Deployment |

## Fully implemented (and tested)

- **Player registration:** one character per address; duplicate rejected;
  name validated (2–24 chars, `[A-Za-z0-9 _-]`, no leading/trailing/double
  spaces); starter materials (2 Spirit Herbs, 1 Iron Ore); HP 100, spirit 50.
- **Cultivation, all 8 stages:** Cultivate (+8 XP / +5 spirit, 5-block
  cooldown); Breakthrough with XP + spirit + material costs, deterministic
  height-based roll (chance 100/100/90/80/70/60/50%), failure persists
  (spirit spent, +5 XP insight, no panic — a panic would revert the cost),
  success spends costs and advances the stage. Stage-based spirit/HP caps
  (see § Integration fixes).
- **Artifacts:** mint (crafting-only), transfer (owner-only), equip/unequip
  (owner-only, one equipped per category), full provenance on every artifact
  (origin realm, crafter, crafting history, material origin).
- **Crafting:** 3 recipes; all materials checked before any are consumed
  (atomic); result minted via a real cross-realm call.
- **Techniques:** 6 techniques (4 open, 2 sect-bound); stage/prereq/sect/
  energy checks; level-ups to MaxLevel; sect grants bypass energy but not
  binding.
- **Sects:** create (100 XP), join/leave, leader transfer, promote/demote,
  contribute (XP → reputation), sect technique grants, achievements
  (max 20, drop-oldest), reputation.
- **Quests:** 4 completable quests (First Steps, Ashen Guardian,
  Craftsman's Proof, Sect Oath); completion marked before rewards; double
  claim rejected; rewards via authorized cross-realm calls.
- **Exploration:** 6 locations, each with a material, stage gate, and a
  10-block per-player harvest cooldown.
- **Render:** every realm exposes `Render(path)`; world aggregates 12
  routes (`/`, `/player`, `/player/<addr>`, `/player/<addr>/inventory`,
  `/techniques`, `/cultivation`, `/world`, `/world/locations`,
  `/world/quests`, `/artifacts`, `/sects`, `/leaderboard`) plus unknown-path
  pages. Names are charset-validated at creation, so Render cannot be
  markdown-injected through them.
- **Security tests:** duplicate character, unauthorized interrealm mutator
  (user calling `GrantXP`/`MintArtifact`/`GrantTechnique`/
  `RecordAchievement` directly), unauthorized transfer/equip, crafting
  without materials (balances unchanged), double quest claim, unauthorized
  sect admin, invalid interrealm caller (gamma-realm probe), invalid
  names/numbers, repeated init (n/a — no realm relies on re-init).

## Interrealm integrations (real, tested)

1. **Crafting → Artifacts + Players:** `Craft` checks materials, calls
   `players.ConsumeMaterials` (atomic) and `artifacts.MintArtifact`; the
   artifact realm verifies the caller is exactly the crafting realm.
2. **Sects → Techniques:** `GrantSectTechnique` verifies leader/elder +
   same-sect membership, then `techniques.GrantTechnique`; the technique
   realm re-verifies caller == sects realm and the technique's sect binding.
3. **Quests → Sects (Sect Legacy):** completing Sect Oath calls
   `sects.RecordAchievement` (quests-caller-only), appending "Oathsworn".
4. **World → Players:** `Harvest` calls `players.AddMaterial` +
   `players.RecordHarvest` (world-caller-only).
5. **Cultivation → Players:** breakthroughs/cultivation mutate player state
   only through players' caller-checked mutators.

Dependency graph is acyclic; see `docs/ARCHITECTURE.md`.

## Integration fixes (found by testing, not hidden)

1. **MaxSpirit cap bug (real design bug, fixed).** The original fixed
   MaxSpirit of 50 made stage-3+ breakthroughs impossible (stage 2→3 costs
   80 spirit) — found by the cultivation builder, confirmed at integration.
   Fix: `rules.MaxSpiritForStage` / `MaxHPForStage` (spirit
   50/60/90/160/260/410/610/850; HP 100/120/150/200/260/330/410/500) with a
   regression test proving `MaxSpirit(stage) >= spirit cost from that stage`
   for every stage; `players.SetStage` now raises the caps and restores
   spirit/HP to the new maxima ("breakthrough renewal"). Three existing
   tests were updated for the new arithmetic (cultivation happy path,
   insufficient-spirit, techniques prereq/sect-restriction). Contract
   updated (`docs/CONTRACTS.md` §3/§4).
2. **Deferred success-path gaps closed at integration** with
   `realms/r1-world/integration_test.gno` (3 tests, no caller simulation):
   `TestHarvestCraftQuestChain`, `TestBreakthroughFailureThenSuccess`
   (failure at a hand-picked height, then success), `TestSectGrantAndOath`.
   The crafting builder had already closed the craft success path in-test
   via `testing.SetRealm` caller simulation (provisioning only; the real
   `Craft` path runs).

## Test results (final, exact)

```
$ export PATH=$PWD/.toolchain:$PATH
$ gno fmt ./...     # clean, exit 0
$ gno lint ./...    # clean, exit 0
$ gno test ./...
?       ./p/game_types     [no test files]
ok      ./p/game_rules     17.73s
ok      ./realms/r2-players   19.41s
ok      ./realms/r4-artifacts  2.78s
ok      ./realms/r6-sects      0.60s
ok      ./realms/r1-world     21.19s
ok      ./realms/r5-techniques 1.90s
ok      ./realms/r3-cultivation 21.31s
ok      ./realms/r8-quests     0.20s
ok      ./realms/r7-crafting   0.32s
```

99 test functions total (rules 6, world 11, players 7, cultivation 9,
artifacts 10, techniques 13, sects 21, crafting 9, quests 13). Verbose run:
99/99 PASS (full suite re-run at Phase-2 integration — see `TEST_LOG.md`
for the exact per-package output; Phase-1 timings above are the original
baseline). Phase-2 suite: all 9 packages `ok`, `gno fmt` / `gno lint`
clean.

**Phase-3 correction to the Phase-2 fmt claim:** `gno fmt -diff` FAILED
on the frozen Phase-2 tree (exit 1) — plain `gno fmt` prints formatted
source to stdout and never rewrites, so the Phase-2 "clean" check never
applied the alignment. Fixed with `gno fmt -w` (3 files, whitespace
only) and re-verified on commit `6ad363c`: `fmt -diff` clean, `lint`
clean, 99/99 PASS. The final Phase-3 HEAD `f8400bb` re-verified the
same way: `fmt -diff` clean, `lint` clean, 99/99 PASS (see TEST_LOG.md).

**UP-01+02+03 fix round (2 Dec 2026, commit `9dda4b1`):** the suite is
now **112/112 PASS** (107 + 5 new regression tests:
`TestListPlayersWindowFirst`, `TestNameIndexRetainsEarlyNames`,
`TestListArtifactsWindowFirst`, `TestEquippedList`,
`TestListSectsPagedWindowFirst`), `fmt -diff` clean, `lint` clean,
gnodev smoke 96/0/0 (`.smoke-runs/run-up-fix2.log`). Gas before/after
on local gnodev: see `docs/DEPLOYMENT.md` § Re-submission #4.

**UP-04+05 fix round (2 Dec 2026, commit `7d9a5d9`):** the suite is
now **115/115 PASS** (112 + 3 new regression tests:
`TestCraftsmansProofUsesCraftCount`,
`TestListByOwnerPagedWindowFirst`, `TestOwnerIndexTransferKeepsOrder`),
`fmt -diff` clean, `lint` clean, gnodev smoke 96/0/0
(`.smoke-runs/run-up05-fix.log`). Gas before/after on local gnodev:
see `docs/DEPLOYMENT.md` § Re-submission #5.

**UP-06–UP-10 fix round (2 Dec 2026, commit `da7d7af`):** the suite
is now **129/129 PASS** (115 + 14 new regression tests:
`TestLeaderboardPaged`, `TestCatalogPaged`, `TestOwnerPaged`,
`TestCountOwnedCraftedBy`, `TestListMembersPaged`,
`TestRenderSectMembersPaged`, `TestRenderCultivateReadiness`,
`TestRenderGuardianInstructions`,
`TestRenderGuardianPowerChanceConsistent`,
`TestRenderGuardianReadiness`,
`TestRenderDashboardLinksAndReadiness`, `TestRenderInventoryPaged`,
`TestRenderSectsPaged`, `TestRenderPlayerPaged`), `fmt -diff` clean,
`lint` clean, gnodev smoke 96/0/0, plus a dedicated qrender
verification on an isolated local chain (85/0 — every fixed page
rendered and checked at page 1 / page 2 / out-of-range, readiness
at known heights, status power/chance against the live getters).
Render-verification evidence and the full fix list: see
`docs/DEPLOYMENT.md` § Re-submission #6.

Key toolchain facts verified by probe (see `docs/VERIFIED_APIS.md`): the
v1.8.0 `realm`/`cross()` model, `cur.Previous()` auth (never
`unsafe.OriginCaller()`), `revive` abort assertions, `ChainHeight` /
`SetHeight` / `SkipHeights`, `gnowork.toml` workspace resolution, and the
fact that realm state persists across test functions in one run (tests assert
relative changes).

## Deployment — SUBMITTED 10/10, LIVE 1/10 (parked under Onyx inert policy)

Deployed 30 Nov 2026 from the VPS (`/root/realmcraft`,
`KEY=realmcraft7 ./scripts/deploy.sh`, commit `97a1913`). Deployer:
`g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0` (fresh empty-password key,
funded 100 GNOT). All 10 `addpkg` txs `success:true`, heights
1521792–1521801 (consecutive), total gas 372,963,815. Balance
100,000,000 → 98,470,100ugnot (spent 1,529,900ugnot ≈ 372,964 fees +
≈ 1,156,936 deposits/charges; per-package deposit figures not printed
by the sims). Full table + tx hashes: `docs/DEPLOYMENT.md` § Deployment
log; raw log `/root/realmcraft/.deploy-real.log`.

- **PA namespace, not `realmcraft`.** Deploying to namespace
  `realmcraft` was REJECTED live ("not authorized to deploy packages to
  namespace `realmcraft`", `r/sys/names`); public namereg only accepts
  `nym-[a-z]{5,13}\d{3}` names. User approved PA deploy 30 Nov 16:52 WIB.
  All paths renamed (commit `76a6e45`).
- **The blocker now: Onyx inert policy.** Under
  `code_submission_policy=inert` (active at genesis, proven from gno
  source), `MsgAddPackage` parks the package under `inert_pkg:<path>`;
  only the gpao oracle key can send `MsgEnablePackage`. Live state
  (height 1,521,931): `types` LIVE (qfile lists files, qrender
  `NoRenderDeclError` as expected for a pure package); rules, players,
  artifacts, cultivation, techniques, sects, crafting, quests, world
  PARKED (all 9 in `vm/qinertpaths`; qrender `InvalidPkgPathError`;
  web realm page HTTP 404). gpao re-offers parked submissions every
  10 minutes (max 3 reoffers), dependency-ordered — expect rules first
  (its only import, types, is live), then the rest level by level,
  ~30–60 min total. Not yet observed (still 9/9 parked at height
  1,522,031).
- **Luna red-team fixes re-submitted (RT-01 + RT-02, commit `5a8996d`).**
  Luna's red team (`docs/REDTEAM_LUNA.md`, 9 calls, $0.013) found 0
  Critical/High/Medium and 2 Low, both gnodev-proven. RT-01: display
  names were not unique — `CreateCharacter` now rejects a name already
  taken by another address (case-insensitive fold; regression test
  `TestDuplicateDisplayNameRejected`). RT-02: the `craftsmans-proof`
  Requirement text ("Own an artifact you crafted yourself") disagreed
  with the check (`PlayerHasCrafted`, ever-crafted) and the quest Desc;
  the text was aligned to the check ("Forge any artifact with your own
  hands") and the frontend table updated to match (regression test
  `TestCraftsmansProofAfterTransferAway` documents the ever-crafted
  semantics). Verified: fmt/lint clean, **101/101 tests** (99 + 2 new),
  gnodev smoke 96/0/0. Only the two changed packages were re-submitted
  (both were parked, neither live): rules tx
  `U7RtDOdUW/ic5E3ipg/rQBKj5zJTPs+BFlJBkgn7klg=` (height 1522528, gas
  26,728,710) and players tx
  `MTXnnbjFYea1LnkZNAcZuELf2qxWzfZ5B77RG3IlML0=` (height 1522534, gas
  41,294,843), both `success:true` (verified via `/tx?hash=`). Balance
  98,470,100 → 98,270,100ugnot (spent 200,000). Still 9/9 parked at
  height 1,522,536 (the re-submissions replaced the parked entries).
- **Re-submission #2 — all 9 parked packages (2 Dec 2026).** After three
  12h stall notices with gpao enabling nothing, the user approved a
  full re-submit ("Coba resubmit"). Pre-check at height 1,558,776:
  still 9/9 parked, nothing live except `types` (not re-submitted).
  All 9 re-submitted from the VPS (`KEY=realmcraft7`, current HEAD
  `dc2bd32` — report/docs only, package code identical to `5a8996d`;
  SOL fixes NOT applied): 9/9 simulations OK, 9/9 broadcasts
  `success:true`, consecutive heights 1558794–1558802, total gas
  372,969,485. Balance 98,270,100 → 97,370,100ugnot (spent 900,000).
  Still 9/9 parked afterwards — the fresh submissions replaced the
  parked entries; gpao enablement still pending. Full tx table:
  `docs/DEPLOYMENT.md` § Re-submission #2.
- **Re-submission #3 — SOL fixes (2 Dec 2026, commits `0d08e85` +
  `1f9b2ee`).** User approved fixing all Sol red-team findings
  (`docs/REDTEAM_SOL.md`: 0 Critical/High, 1 Medium + 3 Low). SOL-01:
  `TopPlayers` O(N²) selection sort → partial selection (only the
  first `offset+limit` positions ordered; early return when
  `offset >= total`) — `TopPlayers(0,1)` gas 130,385,560 → **18,034,582**
  @N=150, 7.2x cheaper, within the 80M budget. SOL-03 + SOL-04:
  `SanitizeRender` extended to neutralize `*`, `_`, `[`, `]` and applied
  at every user-controlled echo site (display names, Owner/CraftedBy,
  sect name/motto + member addresses, world headings; player name
  sanitized at build time in `BuildCraftHistory` so material IDs like
  `iron_ore` survive). SOL-02: `ListSects` now pages a live-sect index
  `liveIDs` instead of scanning `1..nextSectID` — gas flat across
  0 → 2 → 4 deleted IDs (3,861,837 → 3,862,727 → 3,862,727; the +890 is
  a one-time structural shift, then exactly +0; pre-fix +7,702 for 2).
  Verified: fmt/lint clean, **107/107 tests** (101 + 6 new), gnodev
  smoke 96/0/0, gnodev fix verification PASS=5 FAIL=0. Only the 8
  changed packages re-submitted (quests unchanged, types live): 8/8
  simulations OK, 8/8 broadcasts `success:true`, consecutive heights
  1559747–1559754, total gas 337,913,664. Balance 97,370,100 →
  96,570,100ugnot (spent 800,000). Still 9/9 parked afterwards. Full
  tx table: `docs/DEPLOYMENT.md` § Re-submission #3.
- **Re-submission #4 — UP-01+02+03 fixes (2 Dec 2026, commit
  `9dda4b1`).** User approved the top three Sol upgrade-review items
  (`docs/UPGRADE_SOL.md`). UP-01: window-first pagination in
  `ListPlayers` / `ListArtifacts` / `ListSectsPaged` — `ListPlayers(0,10)`
  gas 17,082,898 → **5,105,419** @N=150 (3.35x). UP-02: folded-name
  index for `CreateCharacter` — registration gas 26,552,738 →
  **11,356,406** @N=150 (2.34x; 20M crossover N≈103 → N≈340). UP-03:
  equipped-slot index — `CountEquipped` and `GuardianPower` exactly
  flat across artifact counts (2,457,692 / 7,248,490 at every K);
  `Equip(1)` slope +94k → +9.3k/artifact. Honest residual: state-load
  cost remains, so M1/M2 are not perfectly flat. Verified: fmt/lint
  clean, **112/112 tests** (107 + 5 new), gnodev smoke 96/0/0.
  Only the 4 changed packages re-submitted (players, artifacts, sects,
  quests; rules/cultivation/techniques/crafting/world unchanged, types
  live): 4/4 simulations OK, 4/4 broadcasts `success:true`,
  consecutive heights 1561623–1561626, total gas 233,032,511.
  Balance 96,570,100 → 96,170,100ugnot (spent 400,000). Still 9/9
  parked afterwards. Full tx table: `docs/DEPLOYMENT.md`
  § Re-submission #4.
- **Re-submission #5 — UP-04+05 fixes (2 Dec 2026, commit
  `7d9a5d9`).** User approved the next two Sol upgrade-review items
  (`docs/UPGRADE_SOL.md`). UP-04: Craftsman's Proof now reads
  `crafting.CraftCount(me) > 0` instead of scanning every artifact —
  exactly equivalent, no new state; the quest check is exactly flat
  across artifact counts (6,710,587 at every K). UP-05: ordered
  owner index (`byOwner`) for `ListByOwnerPaged` / `ListByOwner` —
  read slope ~91k → ~5.1k gas/artifact (18x);
  `ListByOwnerPaged(target,0,10)` 4,132,099 → **3,290,863** @K=15.
  Honest trade-off, measured: writes pay a FIXED surcharge per index
  store — `Craft` +~360–385k, `Transfer` +~1.03M (a probe proved the
  slice shifts cost ~227 gas; the surcharge is the stores, not the
  shifts). Verified: fmt/lint clean, **115/115 tests** (112 + 3 new),
  gnodev smoke 96/0/0. Only the 2 changed packages re-submitted
  (artifacts, quests; everything else unchanged, types live): 2/2
  simulations OK, 2/2 broadcasts `success:true`, heights 1562075 and
  1562077 (not consecutive — 1562076 is another submitter's tx),
  total gas 124,004,947. Balance 96,170,100 → 95,970,100ugnot (spent
  200,000). Still 9/9 parked afterwards. Full tx table:
  `docs/DEPLOYMENT.md` § Re-submission #5.
- **Re-submission #6 — UP-06–UP-10 fixes (2 Dec 2026, commit
  `da7d7af`).** User approved the next five Sol upgrade-review items
  (`docs/UPGRADE_SOL.md` §5 step 3): dashboard subpage routes fixed
  to the shared `/player/<addr>/` prefix; the guardian quest now
  directs to `FightGuardian()` (the other three keep
  `CompleteQuest`); guardian power is computed once per render and
  the preliminary record write is dropped; cooldown readiness ("ready
  now" or remaining blocks + ready-at height) is shown on the
  cultivation page, the quest status page, and the world dashboard;
  pagination is reachable through Render (offset routes + Previous/
  Next links, out-of-range offsets distinguished from empty
  collections) for the players leaderboard, artifact catalog + owner
  lists, both sect directories, sect member lists (new join-order
  index), the world inventory and sect directory, and the crafting
  profile. Verified: fmt/lint clean, **129/129 tests** (115 + 14
  new), gnodev smoke 96/0/0, qrender verification 85/0 on an
  isolated local chain. Only the 7 changed packages re-submitted
  (players, artifacts, cultivation, sects, crafting, quests, world;
  rules/techniques unchanged, types live): 7/7 simulations OK, 7/7
  broadcasts `success:true`, heights 1562585–1562606 (not
  consecutive — the gaps are other submitters' txs), total gas
  410,653,921. Balance 95,970,100 → 95,270,100ugnot (spent
  700,000). Still 9/9 parked afterwards. Full tx table:
  `docs/DEPLOYMENT.md` § Re-submission #6. Gas-wanted lesson:
  sects used 80,628,494 gas — past the old 80M `deploy.sh` cap, so
  the default is now 100M.
- **Earlier blockers, all resolved:** SSH auth from this VM to the VPS
  (root cause: ssh looks in `/root/.ssh/`, key at
  `/home/hatch/.ssh/id_ed25519` — pass `-i` + proxy wrapper); the
  password-locked first key `realmcraft`
  (`g1tvaha80dyrg73z3tgx6m0wtsfymh2npfezaqd2`, still holds 100 GNOT —
  do NOT touch); `gnokey` cannot use a proxy, so deploy runs from the
  VPS (direct egress), never this VM. `deploy.sh` balance-parse bug,
  `-insecure-password-stdin` for the empty-password key, and gas
  defaults (GAS_WANTED=80000000, GAS_FEE=100000ugnot) all fixed before
  the deploy; dry run #4 simulated 10/10 OK.
- **Verify URL demoted to unverified (Phase 3).** `deploy.sh` prints
  `https://latest.testnets.gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world` as its verify
  URL, but that web host does NOT appear on the re-checked networks
  page (only the RPC alias does) — and with world parked it currently
  returns HTTP 404. The RPC endpoint itself (`rpc.onyx.testnets.gno.land:443`,
  chain `onyx-1`) is verified live.
- Target (verified from docs.gno.land + `gnokey --help` + live `/status`):
  Onyx testnet, chain-id `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`,
  web `https://latest.testnets.gno.land`. Deploy order + commands are in
  `docs/DEPLOYMENT.md` and `scripts/deploy.sh` (pure packages → players →
  artifacts → cultivation → techniques → sects → crafting → quests →
  world). Storage deposit: `addpkg -max-deposit` must be set from simulation
  output at deploy time (`DRY_RUN=1` / `-simulate only`); no amount was invented.
  Two Phase-1 doc errors were fixed in Phase 2: `--chain-id` does not exist
  (real flag `-chainid`) and bare `--send` breaks `addpkg`.
- **Next step (no user action needed):** re-check activation with
  `gnokey query vm/qinertpaths` + `qrender` on world (commands in
  `docs/DEPLOYMENT.md`); when all 10 are live, run the step-7 live
  verification and remove the frontend's NOT YET DEPLOYED banner.

## Frontend

`frontend/index.html` + `app.js`: dark-fantasy single page, world/stage/
technique/recipe/quest reference, exact `gnokey maketx call` commands for
Onyx. No fake state: live data comes only from real RPC `qrender` queries
(wire format verified against live Onyx RPC with curl; chain `onyx-1` was
live at height 1,517,761 during the check). The realm path correctly returns
`/vm.InvalidPkgPathError` today and the page shows that chain error verbatim
under a NOT YET DEPLOYED banner. CORS caveat documented in
`frontend/README.md`.

**Phase 3 — synced to the landed realm functions.** The Guardian panel
now calls the real `FightGuardian` (no args) and displays the real
guardian record (attempts/victories/defeats, last outcome + height,
best power, current power/win chance, cooldown from live height);
the leaderboard pages for real via the new world Render route
`leaderboard/<offset>` (10/page, `TopPlayers(offset, 10)` + total,
Next/Prev enabled exactly when more pages exist); the Techniques panel
describes the per-sect registry (`RegisterSectTechnique` /
`RevokeSectTechnique`, leader-only, learned levels kept on leaving).
Two real bugs found during the sync: the `parseTechniques` regex
expected `sect-bound (sect #N)` while Render emits
`sect-bound (registered per sect)` (sect-bound arts could never show),
and `qrender` had to read `ResponseBase.Data` (local gnodev) as well
as `Value` (Onyx) — without that the page showed "empty-response"
against its own default endpoint. Verified live against the Phase-3
smoke chain (Wren's real guardian record: 2 attempts, 1 victory,
1 defeat, best power 126, win chance 36%; leaderboard page 1 real;
techniques library live, 6 arts / 2 sect-bound) + Node parser tests
+ `node --check`. NOT verified: no real browser (no Chromium/Playwright
in this VM); real multi-page leaderboard paging was not exercised live
(the smoke chain held exactly 1 character — page 2 needs 11+
characters on a chain running the Phase-3 build); per-sect
registration status is not exposed by Render, so the UI honestly says
it cannot tell whether a sect registered a given art.

## Partially implemented / known limitations

- **No GNOT payments.** All gameplay actions are free apart from gas; no
  banker is minted anywhere. Deliberate scope decision (no tokenomics
  invented); a paid lane (e.g. sect creation fee, marketplace) is a
  follow-up, with the banker API already verified (`docs/VERIFIED_APIS.md` §4).
- **Sect technique grant bypasses stage.** `GrantTechnique` checks binding
  and membership but not the technique's MinStage (per contract §7). The
  sect bestows it; learning it yourself still requires the stage. Design
  decision, documented here — tighten if the game design wants the check.
- **Render is markdown, not styled HTML.** Gnoweb renders the markdown;
  the dark-fantasy theme is expressed through text hierarchy, not CSS
  (inline-style HTML in Render was not verified as supported, so it was not
  used).
- **Frontend: synced, with honest verification limits (Phase 3).** No
  more Phase-1 panels: Guardian → `FightGuardian`, leaderboard →
  paged `leaderboard/<offset>` route, Techniques text → registry model.
  Still unverified: no real browser check (no Chromium/Playwright in
  this VM); live multi-page paging needs 11+ characters on a Phase-3
  chain; per-sect registration status is not exposed by Render.
- **HP has no regeneration path.** Defeat damage (20 HP, floored at 1)
  is only restored by a guardian victory (full restore). Cultivate does
  not restore HP. A repeatedly-defeated player sits at low HP until they
  win; they are never soft-locked (floor is 1), but there is no slow
  recovery. Follow-up: HP regen on Cultivate or a healing consumable.
  Phase-3 verdict: DEFER from release 1; first release-2 candidate as
  "regen on Cultivate" (see § Phase 3).
- **Combat power has no weapon-skill term.** Guardian power counts stage,
  equipped stats and technique levels, but not which techniques (a sword
  art counts the same as meditation at the same level). Fine for v1.
  Phase-3 verdict: DEFER — no technique-type field exists on
  `types.Technique`, so this needs a schema change (see § Phase 3).
- **No `gnodev` local-chain demo** was run; tests run against the mocked
  GnoVM (`gno test`), which is the documented local workflow. A `gnodev`
  smoke run is a recommended pre-deploy step.
  (Superseded in Phase 2/3: the gnodev smoke test now exists and is
  green — runs 7, 8 and 9. The line above is kept as the Phase-1 record.)

## Phase 2 (30 Nov 2026) — what changed

All Phase-1 limitations below were closed in Phase 2; the section above
now lists only the limitations that remain.

- **Combat engine: DONE.** `quests.FightGuardian` is a real encounter
  (see `docs/CONTRACTS.md` §10): 30 spirit + 1 spirit herb per attempt,
  power = stage×20 + equipped power + equipped defense/2 + technique
  levels×10 + equipped spirit bonus/5 vs guardian power 120, win chance
  clamped 10–90% via the deterministic height-based roll, 15-block
  cooldown, defeat −20 HP (floored at 1), victory restores HP to full and
  grants the quest reward once. Persistent `GuardianRecord` per player.
  Proven on the live gnodev chain (defeat then victory in the smoke run)
  and by 5 new unit tests.
- **Per-sect technique registration: DONE.** The hardcoded SectID-1
  binding is replaced by a registry owned by the techniques realm
  (`sectTechniques` map), registered/revoked leader-only via the sects
  realm. Any sect can own its own techniques; the same technique can be
  registered to several sects. Leaving a sect keeps learned levels but
  blocks further learning/grants. 9 new tests.
- **Transfer auto-unequips: DONE.** `Transfer` now clears `Equipped`
  atomically with the ownership change — no player can ever be equipped
  with an artifact they do not own. 5 regression tests, starting from a
  failing reproduction.
- **Pagination: DONE.** `ListPlayers` / `TopPlayers(offset, limit)` /
  `ListArtifacts` / `ListByOwnerPaged` / `ListSectsPaged`, all returning
  `(page, total)`, limit clamped at 50, deterministic order. Render pages
  show "Showing X of Y" with next-offset hints.
- **gnodev smoke test: DONE.** `scripts/smoke-gnodev.sh` deploys all 10
  packages to a local dev chain and drives the full 16-step journey with
  real `maketx` calls: 96 checks passed, 0 failed (run 7, 30 Nov 2026
  07:42:32–08:00:20 WIB, exit 0; Wren ended Golden Core, XP 209,
  Reputation 32). See `docs/SMOKE_TEST.md`. The step-12 failure demo is
  ADAPTIVE since the run-5 fix: a timed "lose" attempt that slips a block
  and lands on a success (observed in runs 5, 6 and 7) re-targets the
  player's CURRENT stage instead of cascading — run 7 proved it live
  (round 1 slipped at height 287, round 2 demonstrated the failure at
  Foundation Establishment). The local chain is the pre-deploy rehearsal;
  the testnet deploy is still blocked (no key — see § Deployment).
- **Security audit: DONE.** `docs/AUDIT_PHASE2.md` (0 P0, 2 P1, 9 P2).
  Both P1s fixed at integration (leaderless-sect deletion on last-member
  leave; stale integration test updated to the registry model). P2 fixes:
  `AddReputation` narrowed to quests-only + positive amounts,
  `ConsumeMaterials` rejects duplicate material IDs, `CompleteQuest`
  gained a `default` guard, `MintArtifact` validates name charset /
  recipient / non-negative stats, all Render path echoes are sanitized
  (`rules.SanitizeRender`), sect leadership/contribution paths are now
  tested, `ListSects` gained a paged variant. One testing gotcha found
  and recorded in `docs/CONTRACTS.md` §13: `SetOriginCaller` called
  directly inside a `revive` closure does not take effect — set the
  caller before `revive`.
- **Deployment verification: DONE (with two P0 doc fixes).**
  `docs/DEPLOYMENT_VERIFICATION.md`: `--chain-id` does not exist in
  v1.8.0 (real flag `-chainid`) and bare `--send` breaks `addpkg` (it is
  a send-amount flag; broadcast defaults true). `scripts/deploy.sh`
  gained a funds check + `DRY_RUN=1` (`-simulate only`). NEW FINDING:
  `gnokey` cannot reach the Onyx RPC from this VM (its RPC client
  ignores proxy env vars; direct egress is blocked here), so deployment
  must run from a host with direct egress (e.g. the VPS) — even with a
  funded key, broadcasting from this VM would fail.
- **Frontend: IMPROVED, wiring pending.** Endpoint switcher (local
  gnodev default + Onyx preset + `?rpc=`), honest chain banners, My
  Character checklist + 9-step journey from live Render output only,
  Guardian + leaderboard panels. Verified against live Onyx (chain
  `onyx-1`, realm still undeployed) and by Node parser tests; local
  gnodev UI verification is pending a running chain. See
  `frontend/README.md`.

Test counts after Phase 2: **99 test functions, all passing**
(75 Phase 1 + 24 new: registry 9, transfer/pagination 5, combat 5,
sanitizer 1, sect leadership/contribution/leave/paged 4).
`gno fmt` / `gno lint` / `gno test ./...` all clean — see `TEST_LOG.md`.

## Phase 3 (30 Nov 2026) — what changed

**Task 1 — Final integration verification: DONE, with a real find.**
The tree is now a git repo (`.gitignore` excludes only `.toolchain/`).
Frozen commit `2307e28` (Phase-2 tree) failed `gno fmt -diff` (exit 1):
plain `gno fmt` prints to stdout and never rewrites, so Phase 2's
"clean" fmt check never applied the alignment. Fixed with
`gno fmt -w` (3 files, whitespace only) → verified HEAD `6ad363c`
(`fmt -diff` clean, `lint` clean, 99/99 PASS). The gnodev smoke test
was re-run on that frozen HEAD (run 8, 08:50:35–08:55:22 WIB:
**96 passed / 0 failed / 0 skipped**, exit 0) and again on the final
Phase-3 HEAD `f8400bb` (run 9, 08:57:57–09:02:57 WIB: **96/0/0**,
exit 0 — including the new `leaderboard/<offset>` route). The final HEAD
re-verified the same way before the re-run: `fmt -diff` clean, `lint`
clean, 99/99 PASS.

**Task 2 — Frontend synchronization: DONE.** Guardian panel →
`FightGuardian` + real guardian record; leaderboard → real paging
via the new world Render route `leaderboard/<offset>` (minimal new
realm code: `renderLeaderboardPage`, 4 new test assertions);
Techniques panel → registry model; `parseTechniques` sect-bound
regex bug fixed; `qrender` reads `ResponseBase.Data` (gnodev) as well
as `Value` (Onyx). Verified live against the Phase-3 smoke chain +
Node parser tests + `node --check`. NOT verified: no real browser;
live multi-page paging needs 11+ characters (see § Frontend).

**Coordinator catch — `--chain-id` / bare `--send` (real bug).**
Every live `maketx call` command in the repo used `--chain-id`
(proven nonexistent: `flag provided but not defined: -chain-id`) plus
a bare `--send` (value-taking flag, would swallow the next token).
42 occurrences fixed to `--chainid` with bare `--send` removed
(frontend 15, DEMO.md 27); the fixed form matches the smoke script's
proven call form and was parse-verified (`Key wanderer not found`,
not a flag error). The frontend worker's "gnokey accepts both" claim
was unverified and wrong — this is why the coordinator re-checks.

**Task 3 — Documentation reconciliation: DONE.** Method: every `.gno`
source read in full, import blocks dumped for the dependency graph,
toolchain claims re-checked against `~/workspace/gno-src/` v1.8.0
sources and `--help` output, networks re-crawled 30 Nov 08:52 UTC.
CONTRACTS.md: 10 corrections (wrong `init(cur realm)` form, stale
locations deliberation draft + wrong MinStages, missing helpers,
`ListPlayers` ordering, `total` vs `totalPlayers`, players unknown-path
text, `ConsumeMaterialFor` IsMaterial check, `GetSectReputation`
panic, craft-history format, cultivation's players calls, four test
addresses off by one zero). ARCHITECTURE.md: quests also reads learned
techniques (`GuardianPower`); quests→techniques edge confirmed present.
VERIFIED_APIS.md: everything re-verified, nothing dropped; banker traps
added; `revive` noted test-only; `latest.testnets.gno.land` web host
demoted to unverified; new §9 (`gnodev local` flags incl. required
`-empty-blocks`) and §10 (`gnokey maketx`/`query` flags). DEMO.md:
spirit values corrected (60/60 after breakthrough renewal, 50/60 on
learn), quest count 3, new steps 8–11 (gear-up + power 126/36%,
FightGuardian, registry flow, pagination). Full method + correction
list was drafted in `docs/PHASE3_SECTION_DRAFT.md` and merged here;
the draft file was deleted after merging.

**Task 4 — Testnet deployment preparation: DONE as preparation;
deployment itself still BLOCKED.** `docs/DEPLOYMENT_VPS_RUNBOOK.md`
(preflight, tree copy excluding `.toolchain/`, Go 1.25.9 + gno v1.8.0
build, user-only `gnokey add`, faucet, balance check, dry-run then
real deploy, per-realm verification). Deploy args re-verified against
v1.8.0 `--help` (`-chainid`, `-send` semantics, `-simulate`,
`-max-deposit`, deploy order with zero topological violations;
cultivation↔techniques cross-import exists only in `*_test.gno` files,
which deployment skips). `DRY_RUN=1` re-run here: still refuses
without KEY (exit 1); `deploy.sh` gained a gnokey-binary-exists check
(verified live with a bogus path). **Blocker update:** VPS SSH auth
fails from this VM (key not authorized) — the VPS half of the runbook
is unverified. User steps still needed: (1) fix VPS access (authorize
this VM's key — printed in the runbook — or run the steps directly),
(2) VPS preflight, (3) copy tree + build toolchain, (4) `gnokey add`
interactively (mnemonic offline, never in chat), (5) faucet, (6) say
the word for the deploy. No key created, nothing broadcast, no
faucet claims, no tx hashes invented.

**Task 5 — Gameplay polish assessment: assessed, none shipped.**
Release-1 recommendation: **ship none of the three.**
- (a) **HP regeneration — DEFER, first release-2 candidate as "regen
  on Cultivate".** HP is not the binding constraint (attempts are
  gated by 30 spirit + 1 herb + 15-block cooldown), so regen cannot
  trivialize the guardian — but it needs a trust-boundary decision on
  `RestoreHP`'s quests-only allow-list, so it is not a
  zero-architecture-change addition. Per-block regen has the worst
  state-consistency cost; rest-at-location and healing consumable are
  larger surfaces.
- (b) **Technique-type combat power — DEFER.** No category field
  exists on `types.Technique`; this needs a schema change plus
  updates to the smoke-asserted 126/36% numbers, CONTRACTS and DEMO.
  Flat `levels*10` is fine for release 1.
- (c) **Minimal GNOT economy — DEFER, design only.** Sinks only:
  CreateSect 100,000 ugnot, RegisterSectTechnique 50,000 ugnot; core
  loop and guardian stay free. Holder: sects realm via
  `BankerTypeRealmSend`; withdraw is the open decision (pure sink vs
  deploy-time treasury address) — no fee may be charged before the
  withdraw path exists. Anti-trap rules: no deposits/escrow/promised
  returns, charge only after validation passes, amounts as `rules.gno`
  constants, never `BankerTypeRealmIssue`, Onyx-first.

## Simulated (not real)

- **Nothing in game logic is simulated.** The only simulations are inside
  test files: the crafting tests simulate the *provisioning* step
  (`testing.SetRealm` → `players.AddMaterial`) while `Craft` itself runs
  the real path; the world worker's interim stub workspace (`/tmp/wc`) was
  discarded once real siblings landed and is not part of the repo.
- The frontend shows the live chain error for the undeployed realm; it does
  not pretend the realm exists.

## Recommended next steps

1. Unblock deployment (user/parent action, in order): (a) fix VPS
   access — add this VM's public key (in
   `docs/DEPLOYMENT_VPS_RUNBOOK.md` §0) to
   `root@43.156.211.27:~/.ssh/authorized_keys`, or run the runbook
   directly on the VPS; (b) create + fund a gnokey key on the VPS
   (`gnokey add realmcraft`, faucet at https://faucet.gno.land —
   mnemonic stays offline, never in chat); (c) say the word for the
   deploy: `DRY_RUN=1 KEY=realmcraft ./scripts/deploy.sh` from the VPS
   to measure real deposit/gas, then the real deploy — `gnokey` cannot
   reach the Onyx RPC from this VM (proxy-ignoring RPC client; see
   `docs/DEPLOYMENT_VERIFICATION.md`). Verify each realm at the
   web host once its URL is live-checked (currently unverified).
2. Playtest the full demo on testnet with two real accounts (sect flow
   needs two players) and record gas/deposit figures in `docs/DEPLOYMENT.md`.
3. Verify the frontend in a real browser against the testnet deployment
   (and exercise live multi-page leaderboard paging with 11+ characters).
4. Decide the open design questions above (paid lane, grant stage check,
   HP regeneration) before growing the world. Release-2 order per
   Phase 3: HP regen on Cultivate, then technique-type power with a
   technique-content pass, then the GNOT economy only after the
   treasury/withdraw decision.
5. Consider a marketplace realm (buy/sell artifacts for GNOT via the
   verified banker API) as the next composability demo.

## File inventory (deliverables)

- Source: `p/game_types/`, `p/game_rules/`, `realms/r1-world/` … `realms/r8-quests/`
  (27 `.gno` files + 10 `_test.gno` files, 5,357 lines in Phase 1 + Phase-2 additions)
- Git repo (initialized Phase 3): frozen HEAD `6ad363c`, Phase-3 code HEAD
  `f8400bb`, docs HEAD recorded below (see `git log`)
- `gnowork.toml`, `README.md`, `Makefile`, `TEST_LOG.md`, `FINAL_REPORT.md`
- `docs/ARCHITECTURE.md`, `docs/CONTRACTS.md`, `docs/DEMO.md`,
  `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT_VERIFICATION.md`,
  `docs/DEPLOYMENT_VPS_RUNBOOK.md` (Phase 3),
  `docs/DEVELOPER_GUIDE.md`, `docs/VERIFIED_APIS.md`,
  `docs/AUDIT_PHASE2.md`, `docs/SMOKE_TEST.md`
- `frontend/index.html`, `frontend/app.js`, `frontend/README.md`
- `scripts/deploy.sh`, `scripts/smoke-gnodev.sh`, `scripts/smoke-driver/gnoq.py`,
  `.smoke-runs/` (runs 7, 8, 9 evidence), `.toolchain/{gno,gnokey,gnodev}` (v1.8.0)
