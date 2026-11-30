# RealmCraft — Playable Demo Script

A full walk of the game: character → harvest → cultivate → breakthrough →
craft → quest → sect. Run it on the Onyx testnet (chain-id `onyx-1`,
RPC `https://rpc.onyx.testnets.gno.land:443`).

## Status: NOT RUNNABLE YET

**Every step below needs a funded key, and the realms are not deployed.**
See `docs/DEPLOYMENT.md`: no gnokey key exists on this machine
(`gnokey list` is empty, no `~/.gnokey`) and no faucet funds have been
obtained. Do not run this script until deployment is done. Steps are marked
`🔑 needs funded key` — that is all of them.

Expected outputs below are stated from the contract and the realm code
(`docs/CONTRACTS.md`, `realms/r1-world`, `realms/r2-players`). Anything
marked *(per CONTRACTS.md)* is the contract's wording, not an observed
live output — confirm it against the chain on the first live run and
correct this file if the sibling realms' exact messages differ.

Shared flags for every `maketx call` (starting values):
`--gas-fee 5000ugnot --gas-wanted 5000000 --send --chain-id onyx-1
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
gnokey maketx call --pkgpath gno.land/r/realmcraft/players --func CreateCharacter \
  --args "Wren" --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: transaction succeeds; one character per address (a second call
aborts with `character already exists`).

Verify (read-only, no key needed after deployment):

```sh
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qrender&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/realmcraft/world:player/<your-address>').decode())")"
```

Expected Render output: `# Wren` — Stage **Mortal**, XP 0, HP 100/100,
Spirit 50/50, Reputation 0, Sect none, Materials: Spirit Herb x2, Iron Ore x1.
(Decode the base64 `Value` in the response; the frontend's live panel does
this for you.)

## 2 · Harvest 🔑 needs funded key

```sh
gnokey maketx call --pkgpath gno.land/r/realmcraft/world --func Harvest \
  --args azure-river --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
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
gnokey maketx call --pkgpath gno.land/r/realmcraft/world --func Harvest \
  --args celestial-trial --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected abort: `world: stage too low to harvest here; requires Golden Core`.

## 3 · Cultivate 🔑 needs funded key

Cultivate 7 times, waiting at least 5 blocks between calls (check the
height at `https://rpc.onyx.testnets.gno.land:443/status`, or retry on the
`still recovering` abort):

```sh
gnokey maketx call --pkgpath gno.land/r/realmcraft/cultivation --func Cultivate \
  --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected per call *(per CONTRACTS.md)*: a success message; +8 XP and
+5 spirit each time. Spirit is capped at MaxSpirit 50, so the +5 spirit is
discarded while you are already full — the XP is the point. After 7
cultivates: **56 XP**, Spirit 50/50.

## 4 · Break through 🔑 needs funded key

```sh
gnokey maketx call --pkgpath gno.land/r/realmcraft/cultivation --func Breakthrough \
  --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: success — `(true, "ascended to Body Tempering")`
or equivalent; the first breakthrough costs 50 XP + 20 spirit and has a
100% chance. After: Stage **Body Tempering**, 6 XP, Spirit 30/50.
Later breakthroughs cost materials and can fail: on failure only spirit is
spent (plus +5 XP "insight"); on success XP, spirit, and materials are spent.

Verify: Render `player/<address>/cultivation` shows the stage table with
Body Tempering marked, and the next requirement (150 XP, 40 spirit, 100%).

## 5 · Harvest more, then craft 🔑 needs funded key

Now that you are Body Tempering, two new locations are open:

```sh
# Forgotten Mountain — Spirit Stone x1
gnokey maketx call --pkgpath gno.land/r/realmcraft/world --func Harvest \
  --args forgotten-mountain --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Ashen Ruins — Iron Ore x2
gnokey maketx call --pkgpath gno.land/r/realmcraft/world --func Harvest \
  --args ashen-ruins --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: `You harvest 1x Spirit Stone at Forgotten Mountain.` and
`You harvest 2x Iron Ore at Ashen Ruins.` Inventory is now Spirit Herb x4,
Iron Ore x3, Spirit Stone x1 — exactly the Ember Blade recipe.

```sh
gnokey maketx call --pkgpath gno.land/r/realmcraft/crafting --func Craft \
  --args ember-blade --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: returns the new artifact's ID (1 if it is the
first artifact ever forged). Inventory: Iron Ore x0, and
`player/<address>/inventory` shows **Ember Blade** — Weapon, Rare, Power 25 —
with provenance `Forged by Wren from 3x iron_ore at Ashen Ruins`.

## 6 · Quests 🔑 needs funded key

```sh
# First Steps — you hold 4 Spirit Herbs (need >= 3)
gnokey maketx call --pkgpath gno.land/r/realmcraft/quests --func CompleteQuest \
  --args first-steps --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Craftsman's Proof — you own an artifact you crafted
gnokey maketx call --pkgpath gno.land/r/realmcraft/quests --func CompleteQuest \
  --args craftsmans-proof --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: a reward summary string per quest.
First Steps: +50 XP, +20 spirit, rep +2. Craftsman's Proof: +200 XP,
+50 spirit, rep +15. After both: **256 XP**, Spirit 50/50, Reputation 17.
Completing either quest a second time aborts with `already completed`.

Optional — learn a technique (costs spirit, no key beyond the one you have):

```sh
gnokey maketx call --pkgpath gno.land/r/realmcraft/techniques --func LearnTechnique \
  --args ninefold-temper --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: Ninefold Body Tempering learned at level 1 (10 spirit; Spirit 40/50).
`player/<address>/techniques` lists it.

## 7 · Found a sect, swear the oath 🔑 needs funded key

```sh
gnokey maketx call --pkgpath gno.land/r/realmcraft/sects --func CreateSect \
  --args "Azure Sect" --args "The river remembers." \
  --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: returns the new sect's ID (1 if it is the
first sect); costs 100 XP. After: **156 XP**, Sect #1, rank Leader.
`sects` Render lists Azure Sect with 1 member.

```sh
# Sect Oath — you are now a sect member
gnokey maketx call --pkgpath gno.land/r/realmcraft/quests --func CompleteQuest \
  --args sect-oath --gas-fee 5000ugnot --gas-wanted 5000000 --send \
  --chain-id onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected *(per CONTRACTS.md)*: +80 XP, +10 spirit, rep +5, and the sect
records the `Oathsworn` achievement (sect Reputation +5). Final state:
**236 XP**, Reputation 22, Body Tempering, 1 artifact, 1 technique,
2–3 quests complete, leader of sect #1.

## End of demo

You have touched every realm: players (character), world (harvest),
cultivation (cultivate + breakthrough), crafting (Ember Blade), techniques
(Ninefold Body Tempering), quests (First Steps, Craftsman's Proof, Sect Oath),
sects (Azure Sect), artifacts (provenance). From here: keep cultivating
toward Qi Gathering (150 XP, 40 spirit, 100%), harvest the Spirit Beast
Forest for a Beast Core, forge the Mountain Heart Plate, and take on the
Ashen Guardian quest.
