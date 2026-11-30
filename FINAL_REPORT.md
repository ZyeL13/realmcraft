# RealmCraft — The First Ascendant: Final Engineering Report

**Date:** 30 Nov 2026 (Phase 2 same day) · **Bounty:** Gnome Tavern (Gno.land) · **Coordinator:** yè (subagent build lead)
**Toolchain:** gno v1.8.0 (gnolang/gno tag v1.8.0, commit
`fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`, built with Go 1.25.9) —
binaries in `~/workspace/realmcraft/.toolchain/` (now also `gnodev`)
**Work dir:** `~/workspace/realmcraft/` (5,357 lines of `.gno` in Phase 1;
Phase 2 added combat, registry, pagination, audit fixes — see § Phase 2)

## Verdict

A small but genuinely playable world is built and fully green locally:
8 realms + 2 pure packages, 99 tests passing, `gno fmt` / `gno lint` /
`gno test ./...` all clean. Five real interrealm integrations are proven
by tests, including end-to-end journeys that play the whole loop on-chain
logic: harvest → quest → breakthrough → craft → quest, a breakthrough
failure followed by success, and sect founding → sect technique grant →
sect oath with a legacy achievement. Phase 2 adds a real Ashen Guardian
combat encounter, a per-sect technique registry, transfer auto-unequip,
pagination, and a 96-check green `gnodev` local-chain smoke run of the
full journey against real deployed realms (run 7, 30 Nov 2026).

**Testnet deployment is NOT done and is NOT claimed.** It is BLOCKED on a
missing gnokey key + faucet funds (see § Deployment). Everything below
distinguishes implemented / tested / deployed honestly.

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
| Frontend demo (static, no fake state) | `frontend/` | Done (see § Frontend) |
| Docs | `docs/` (6 files) | Done |
| Deploy script (refuses to run without a funded key) | `scripts/deploy.sh` | Done |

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

Key toolchain facts verified by probe (see `docs/VERIFIED_APIS.md`): the
v1.8.0 `realm`/`cross()` model, `cur.Previous()` auth (never
`unsafe.OriginCaller()`), `revive` abort assertions, `ChainHeight` /
`SetHeight` / `SkipHeights`, `gnowork.toml` workspace resolution, and the
fact that realm state persists across test functions in one run (tests assert
relative changes).

## Deployment — BLOCKED (exact blocker, nothing fabricated)

- `gnokey list` returns empty; no `~/.gnokey` keybase exists on this machine.
- No testnet funds exist for any key.
- No key was created (creating one produces a mnemonic that must be shown
  to / funded by the user; the faucet at https://faucet.gno.land is a web
  form, and this subagent has no live-browser access).
- `scripts/deploy.sh` refuses to run without `KEY=<funded key>` and prints
  the blocker (verified: exit 1).
- **Deployment cannot run from this VM even with a key** (Phase-2 finding,
  `docs/DEPLOYMENT_VERIFICATION.md`): `gnokey`'s RPC client ignores proxy
  env vars and this VM has no direct egress — `gnokey query` fails with a
  TLS handshake error while curl works. Deploy from a host with direct
  egress (e.g. the VPS).
- Target (verified from docs.gno.land + `gnokey --help` + live `/status`):
  Onyx testnet, chain-id `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`,
  web `https://latest.testnets.gno.land` (live height 1,518,096 at the
  Phase-2 check; node `v1.8.0-rc.1`). Deploy order + commands are in
  `docs/DEPLOYMENT.md` and `scripts/deploy.sh` (pure packages → players →
  artifacts → cultivation → techniques → sects → crafting → quests →
  world). Storage deposit: `addpkg -max-deposit` must be set from simulation
  output at deploy time (`DRY_RUN=1` / `-simulate only`); no amount was invented.
  Two Phase-1 doc errors were fixed in Phase 2: `--chain-id` does not exist
  (real flag `-chainid`) and bare `--send` breaks `addpkg`.
- **To unblock (parent/user action):** run `gnokey add <name>` on a machine
  with browser access, fund the address at the faucet, verify with
  `gnokey query bank/balances/<addr> -remote https://rpc.onyx.testnets.gno.land:443`,
  then `KEY=<name> ./scripts/deploy.sh`.

## Frontend

`frontend/index.html` + `app.js`: dark-fantasy single page, world/stage/
technique/recipe/quest reference, exact `gnokey maketx call` commands for
Onyx. No fake state: live data comes only from real RPC `qrender` queries
(wire format verified against live Onyx RPC with curl; chain `onyx-1` was
live at height 1,517,761 during the check). The realm path correctly returns
`/vm.InvalidPkgPathError` today and the page shows that chain error verbatim
under a NOT YET DEPLOYED banner. CORS caveat documented in
`frontend/README.md`.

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
- **Frontend panels lag the realm code.** The Phase-2 frontend was built
  before combat, pagination and the registry landed: the Guardian panel
  still shows the `CompleteQuest` command instead of `FightGuardian`, the
  leaderboard Next button stays disabled (no paged Render route yet), and
  the Techniques panel text still describes a fixed SectID-1 binding.
  The realm functions all exist; only the UI wiring is pending. Details in
  `frontend/README.md` ("Known limitations", updated at integration).
- **HP has no regeneration path.** Defeat damage (20 HP, floored at 1)
  is only restored by a guardian victory (full restore). Cultivate does
  not restore HP. A repeatedly-defeated player sits at low HP until they
  win; they are never soft-locked (floor is 1), but there is no slow
  recovery. Follow-up: HP regen on Cultivate or a healing consumable.
- **Combat power has no weapon-skill term.** Guardian power counts stage,
  equipped stats and technique levels, but not which techniques (a sword
  art counts the same as meditation at the same level). Fine for v1.
- **No `gnodev` local-chain demo** was run; tests run against the mocked
  GnoVM (`gno test`), which is the documented local workflow. A `gnodev`
  smoke run is a recommended pre-deploy step.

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

## Simulated (not real)

- **Nothing in game logic is simulated.** The only simulations are inside
  test files: the crafting tests simulate the *provisioning* step
  (`testing.SetRealm` → `players.AddMaterial`) while `Craft` itself runs
  the real path; the world worker's interim stub workspace (`/tmp/wc`) was
  discarded once real siblings landed and is not part of the repo.
- The frontend shows the live chain error for the undeployed realm; it does
  not pretend the realm exists.

## Recommended next steps

1. Create + fund a gnokey key (user/parent action above) and run
   `scripts/deploy.sh` **from a host with direct egress (e.g. the VPS)** —
   `gnokey` cannot reach the Onyx RPC from this VM (proxy-ignoring RPC
   client; see `docs/DEPLOYMENT_VERIFICATION.md`); verify each realm at
   `https://latest.testnets.gno.land/r/realmcraft/world`. Use
   `DRY_RUN=1` (`-simulate only`) first to measure real deposit/gas.
2. Playtest the full demo on testnet with two real accounts (sect flow
   needs two players) and record gas/deposit figures in `docs/DEPLOYMENT.md`.
3. Wire the frontend panels to the landed realm functions (Guardian →
   `FightGuardian`, leaderboard → paged Render route, Techniques panel
   text → registry model) and verify the page against the running gnodev
   chain.
4. Decide the open design questions above (paid lane, grant stage check,
   HP regeneration) before growing the world.
5. Consider a marketplace realm (buy/sell artifacts for GNOT via the
   verified banker API) as the next composability demo.

## File inventory (deliverables)

- Source: `p/game_types/`, `p/game_rules/`, `realms/r1-world/` … `realms/r8-quests/`
  (27 `.gno` files + 10 `_test.gno` files, 5,357 lines in Phase 1 + Phase-2 additions)
- `gnowork.toml`, `README.md`, `Makefile`, `TEST_LOG.md`, `FINAL_REPORT.md`
- `docs/ARCHITECTURE.md`, `docs/CONTRACTS.md`, `docs/DEMO.md`,
  `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT_VERIFICATION.md`,
  `docs/DEVELOPER_GUIDE.md`, `docs/VERIFIED_APIS.md`,
  `docs/AUDIT_PHASE2.md`, `docs/SMOKE_TEST.md`
- `frontend/index.html`, `frontend/app.js`, `frontend/README.md`
- `scripts/deploy.sh`, `scripts/smoke-gnodev.sh`, `scripts/smoke-driver/gnoq.py`,
  `.toolchain/{gno,gnokey,gnodev}` (v1.8.0)
