# RealmCraft — Playable Demo Script

A full walk of the game: character → harvest → cultivate → breakthrough →
craft → quest → sect. Run it on the Onyx testnet (chain-id `onyx-1`,
RPC `https://rpc.onyx.testnets.gno.land:443`).

## Status: NOT RUNNABLE YET (on Onyx)

**Every step below needs a funded key, and the realms are not deployed.**
See `docs/DEPLOYMENT.md`: no gnokey key exists on this machine
(`gnokey list` is empty, no `~/.gnokey`) and no faucet funds have been
obtained. Do not run this script until deployment is done. Steps are marked
`🔑 needs funded key` — that is all of them.

**Local equivalent (runnable today):** the same journey is automated by
`scripts/smoke-gnodev.sh` against a local `gnodev local` chain
(chain-id `dev`, pre-funded scratch keys, `-empty-blocks` so cooldowns
advance — no faucet needed). The smoke run is the reference for the
expected values below: steps 1–7 here track smoke steps 1–6 + 13–14,
steps 8–9 track smoke steps 7–11, step 10 tracks smoke step 13 (registry),
step 11 tracks smoke steps 15–16. Where the manual Onyx flow and the
smoke flow differ (mainly: the smoke script times its FightGuardian and
breakthrough attempts to chosen block heights to force a win/loss), the
step says so — on Onyx you attempt and observe, you cannot pick the roll.

Expected outputs below are stated from the contract and the realm code
(`docs/CONTRACTS.md`, `realms/r1-world`, `realms/r2-players`). Anything
marked *(per CONTRACTS.md)* is the contract's wording, not an observed
live output — confirm it against the chain on the first live run and
correct this file if the sibling realms' exact messages differ.

Shared flags for every `maketx call` (starting values):
`--gas-fee 5000ugnot --gas-wanted 5000000 --chainid onyx-1
--remote https://rpc.onyx.testnets.gno.land:443`.
Replace `wanderer` with your key name. Confirm flag shapes with
`gnokey maketx call --help` before sending. Note: a call that aborts
(cooldown not met, requirement unmet) still costs gas — wait out cooldowns
instead of spamming retries.

## 0 · Setup 🔑 needs funded key

```sh
gnokey add wanderer
# Fund it at https://faucet.gno.land, then check:
gnokey list
gnokey query auth --remote https://rpc.onyx.testnets.gno.land:443 <your-address>
```

Expected: your key listed; the auth query shows a funded testnet balance.

## 1 · Create your character 🔑 needs funded key

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players --func CreateCharacter \
  --args "Wren" --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: transaction succeeds; one character per address (a second call
aborts with `character already exists`).

Verify (read-only, no key needed after deployment):

```sh
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qrender&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world:player/<your-address>').decode())")"
```

Expected Render output: `# Wren` — Stage **Mortal**, XP 0, HP 100/100,
Spirit 50/50, Reputation 0, Sect none. (The world dashboard does NOT list
materials — check the inventory route `player/<your-address>/inventory`
for `Spirit Herb x2, Iron Ore x1`, or the players realm's own
`player/<address>` profile, which does list held materials.)
(Decode the base64 `Value` in the response; the frontend's live panel does
this for you.)

## 2 · Harvest 🔑 needs funded key

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world --func Harvest \
  --args azure-river --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: `You harvest 2x Spirit Herb at Azure River Valley.`
Inventory is now Spirit Herb x4, Iron Ore x1.

Try it again immediately and watch it fail:

```sh
# Same command within 10 blocks:
```

Expected abort: `world: the land needs time to recover; harvest again in N blocks`.
Wait 10 blocks, then it succeeds again. Try a location above your stage:

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world --func Harvest \
  --args celestial-trial --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected abort: `world: stage too low to harvest here; requires Golden Core`.

## 3 · Cultivate 🔑 needs funded key

Cultivate 7 times, waiting at least 5 blocks between calls (check the
height at `https://rpc.onyx.testnets.gno.land:443/status`, or retry on the
`still recovering` abort):

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation --func Cultivate \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected per call *(per CONTRACTS.md)*: a success message; +8 XP and
up to +5 spirit each time (the reply reports the spirit actually gained —
"+8 XP, +0 spirit" at full spirit). Spirit is capped at MaxSpirit 50, so the +5 spirit is
discarded while you are already full — the XP is the point. After 7
cultivates: **56 XP**, Spirit 50/50.

## 4 · Break through 🔑 needs funded key

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation --func Breakthrough \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: success — `(true, "ascended to Body Tempering")`
or equivalent; the first breakthrough costs 50 XP + 20 spirit and has a
100% chance. After: Stage **Body Tempering**, 6 XP, Spirit **60/60** —
the breakthrough renews the body: `SetStage` raises MaxSpirit to 60 and
restores Spirit (and HP) to the new maxima. (An earlier draft of this file
said Spirit 30/50; that was wrong — it ignored the renewal.)
Later breakthroughs cost materials and can fail: on failure only spirit is
spent (plus +5 XP "insight"); on success XP, spirit, and materials are spent.

Verify: Render `player/<address>/cultivation` shows the stage table with
Body Tempering marked, and the next requirement (150 XP, 40 spirit, 100%).

## 5 · Harvest more, then craft 🔑 needs funded key

Now that you are Body Tempering, two new locations are open:

```sh
# Forgotten Mountain — Spirit Stone x1
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world --func Harvest \
  --args forgotten-mountain --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Ashen Ruins — Iron Ore x2
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world --func Harvest \
  --args ashen-ruins --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: `You harvest 1x Spirit Stone at Forgotten Mountain.` and
`You harvest 2x Iron Ore at Ashen Ruins.` Inventory is now Spirit Herb x4,
Iron Ore x3, Spirit Stone x1 — exactly the Ember Blade recipe.

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting --func Craft \
  --args ember-blade --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: returns the new artifact's ID (1 if it is the
first artifact ever forged). Inventory: Iron Ore x0, and
`player/<address>/inventory` shows **Ember Blade** — Weapon, Rare, Power 25 —
with provenance `Forged by Wren from 3x iron_ore at Ashen Ruins`.

## 6 · Quests 🔑 needs funded key

```sh
# First Steps — you hold 4 Spirit Herbs (need >= 3)
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func CompleteQuest \
  --args first-steps --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Craftsman's Proof — you own an artifact you crafted
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func CompleteQuest \
  --args craftsmans-proof --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: a reward summary string per quest.
First Steps: +50 XP, +20 spirit, rep +2. Craftsman's Proof: +200 XP,
+50 spirit, rep +15. After both: **256 XP**, Spirit **60/60** (quest
spirit grants are capped at the Body Tempering MaxSpirit of 60),
Reputation 17.
Completing either quest a second time aborts with `already completed`.

Optional — learn a technique (costs spirit, no key beyond the one you have):

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques --func LearnTechnique \
  --args ninefold-temper --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: Ninefold Body Tempering learned at level 1 (10 spirit; Spirit
**50/60** after the learn — an earlier draft of this file said 40/50,
which was wrong on both the cost arithmetic and the Body Tempering cap).
`player/<address>/techniques` lists it.

## 7 · Found a sect, swear the oath 🔑 needs funded key

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects --func CreateSect \
  --args "Azure Sect" --args "The river remembers." \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: returns the new sect's ID (1 if it is the
first sect); costs 100 XP. After: **156 XP**, Sect #1, rank Leader.
`sects` Render lists Azure Sect with 1 member.

```sh
# Sect Oath — you are now a sect member
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func CompleteQuest \
  --args sect-oath --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: +80 XP, +10 spirit, rep +5, and the sect
records the `Oathsworn` achievement (sect Reputation +5). Final state
after step 7: **236 XP**, Reputation 22, Body Tempering, 1 artifact,
1 technique, **3 quests complete**, leader of sect #1.

## 8 · Break through to Qi Gathering and gear up 🔑 needs funded key

You need 150 XP for the second breakthrough (100% chance, 40 spirit, no
material) and you have 236 XP. Cultivate if you want more headroom, then:

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation --func Breakthrough \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: `(true, "ascended to Qi Gathering")`; after: Stage **Qi
Gathering**, **86 XP**, Spirit **90/90** (renewal again — MaxSpirit is
now 90). Now harvest the two materials you still need and forge the
remaining recipes (remember the 10-block harvest cooldown per location):

```sh
# Spirit Beast Forest — Beast Core x1 (needs Qi Gathering, which you now have)
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world --func Harvest \
  --args spirit-forest --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Ashen Ruins — Iron Ore x2
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world --func Harvest \
  --args ashen-ruins --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Craft the Mountain Heart Plate (2x iron_ore + 1x beast_core) and the
# Ring of Flowing Qi (2x spirit_herb + 1x spirit_stone — you hold 4 herbs
# and 1 stone), then equip all three artifacts:
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting --func Craft \
  --args mountain-plate --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting --func Craft \
  --args spirit-ring --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
for id in 1 2 3; do
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts --func Equip \
  --args $id --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
done
```

Expected: artifact IDs 2 (Mountain Heart Plate, Armor, Epic, Defense 30)
and 3 (Ring of Flowing Qi, Ring, Epic, Spirit +30); `CountEquipped` is 3.
Level your techniques to raise combat power — Ninefold Body Tempering
to level 3 (10 spirit per learn; two more learns if you did the optional
step-6 learn, three if you skipped it) and Void Step once (25 spirit,
needs Qi Gathering + Ninefold learned):

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques --func LearnTechnique \
  --args ninefold-temper --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# ... repeat once more for level 3, then LearnTechnique void-step once
```

Check your combat power before fighting (read-only qeval, same
`abci_query` pattern as step 1, `vm/qeval` with the base64 expression):

```sh
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qeval&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests.GuardianPower(address(\"YOUR-ADDRESS\"))').decode())")"
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qeval&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests.WinChance(address(\"YOUR-ADDRESS\"))').decode())")"
```

Expected with the full gear above: combat power **126** (40 stage + 25
Ember Blade + 15 Mountain Heart Plate defense/2 + 6 spirit-ring bonus/5
+ 40 technique levels x10) and win chance **36%** (30 + (126 − 120)).
These are the smoke run's verified numbers (`scripts/smoke-gnodev.sh`
step 9); confirm the live values with the qeval calls before fighting.

## 9 · Fight the Ashen Guardian 🔑 needs funded key

This is the ashen-guardian quest — but you do NOT claim it with
`CompleteQuest`. The reward is granted by `FightGuardian` itself on
victory; `CompleteQuest("ashen-guardian")` without a victory aborts with
`defeating the guardian`, and after a victory it aborts with `already
completed`. Each attempt costs 30 spirit + 1 Spirit Herb, attempts are
15 blocks apart, and the roll is deterministic (block height, your
address, attempt count) — "choose an auspicious hour". The smoke script
times its attempts to chosen heights to force a defeat and then a
victory; on Onyx you attempt and observe instead.

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func FightGuardian \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected on a defeat: `(false, "Defeat. ...")` — the 30 spirit + 1 herb
stay spent, and you lose 20 HP (HP 150 → **130/150**), floored so HP
never drops below 1. The dashboard records `last: defeat`. Trying again
inside 15 blocks aborts with `the guardian is still recovering`. To
attempt again you also need 30 spirit back: after the level-ups in
step 8 you hold 45 spirit, the defeat leaves 15, so cultivate 3 times
(+15 spirit, +24 XP) and wait out the 15-block cooldown before the
second attempt.
Expected on a victory: `(true, "Victory! ...")` — the quest completes,
+150 XP, +1 Spirit Stone, rep +10, and HP is restored to full
(**150/150**). In this demo's flow: XP **260**, HP 150/150, Reputation
**32** after the victory (the smoke run's flow differs slightly and
lands at XP 280, Reputation 27 — same rewards, different starting
point). After a victory, `FightGuardian` again
aborts with `already defeated`, and `CompleteQuest("ashen-guardian")`
aborts with `already completed` — the reward can never be claimed twice.

## 10 · Sect technique registry 🔑 needs funded key (second key optional)

Sect-bound techniques (Azure Dragon Sword Art, Crimson Oath Guard) are
NOT learned from the open library: a sect's **leader** must first
register the technique to the sect, and a leader/elder then grants it to
a member. Use a second key (`rowan`) for the member side — this step is
optional if you only have one key, but the registry checks are the point
of it:

```sh
gnokey add rowan
# Fund it at https://faucet.gno.land, then:
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players --func CreateCharacter \
  --args "Rowan" --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 rowan
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects --func JoinSect \
  --args 1 --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 rowan
# As Wren (leader): granting an UNREGISTERED technique must fail:
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects --func GrantSectTechnique \
  --args "<rowan-address>" --args crimson-oath \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Expected abort: `not registered to sect #1`
# Register azure-dragon to sect #1 (leader only), then grant it to Rowan:
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects --func RegisterSectTechnique \
  --args azure-dragon --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects --func GrantSectTechnique \
  --args "<rowan-address>" --args azure-dragon \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: `IsRegistered(1, "azure-dragon")` is true, and Rowan holds
Azure Dragon Sword Art at level 1 — the grant bypasses the stage gate
(Rowan is Mortal; azure-dragon needs Qi Gathering). Rowan's own direct
`LearnTechnique("azure-dragon")` still aborts, now on the stage gate
(`requires stage Qi Gathering`) instead of the registry gate — proving
the registration is what changed. Re-registering is an idempotent
no-op; `RevokeSectTechnique` (leader only) removes the registration
while already-learned levels are kept.

## 11 · Pagination, leaderboard, Render checks 🔑 no key needed (reads only)

All five paged list functions take `(offset, limit)` and return
`(page, total)`; limit is clamped to 50, `offset < 0` or `limit <= 0`
aborts, and an offset past the end returns an empty page + the total.
Check them with the same `vm/qeval` curl pattern as step 8 (decode the
base64 `Value` in the response):

```sh
# ListPlayers(0, 1) -> [Wren], total 2; ListPlayers(1, 1) -> [Rowan], total 2
# ListPlayers(5, 10) -> empty page, total 2 (offset past end)
# TopPlayers(0, 1) -> [Wren] first (highest XP)
# ListArtifacts(0, 2) -> [Ember Blade, Mountain Heart Plate], total 3
# ListArtifacts(2, 2) -> [Ring of Flowing Qi], total 3
# ListPlayers(0, 0) -> aborts (limit must be > 0)
# sects.ListSectsPaged(0, 50) -> [Azure Sect], total 1
```

Render checks (world realm): `leaderboard` lists Wren and Rowan;
`player/<address>/techniques` lists Ninefold Body Tempering and Void
Step; `player/<address>/cultivation` shows the current stage;
`artifacts` shows `Artifacts forged: 3`; `world/quests` lists First
Steps, Ashen Guardian, Sect Oath; an unknown path renders the
`# The mists shift...` page. These are smoke steps 15–16.

## End of demo

You have touched every realm: players (character), world (harvest),
cultivation (cultivate + breakthrough), crafting (Ember Blade, Mountain
Heart Plate, Ring of Flowing Qi), techniques (Ninefold Body Tempering,
Void Step, plus the sect registry flow), quests (First Steps,
Craftsman's Proof, Sect Oath, and the Ashen Guardian fight), sects
(Azure Sect), artifacts (provenance, equip, transfer). From here: keep
cultivating toward Foundation Establishment (400 XP, 80 spirit, 1
Spirit Stone, 90%), harvest the Ancient Sect Library for Moon Petals,
and take on the next breakthrough — a failed breakthrough spends only
spirit and grants +5 XP of insight, while the stage and materials are
kept.
