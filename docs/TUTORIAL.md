# RealmCraft — Player Tutorial

*A composable on-chain cultivation RPG on Gno.land. Start as a Mortal, harvest
spirit materials, cultivate, break through eight stages, forge living
artifacts, learn techniques, found sects, complete quests — and face the
Ashen Guardian.*

> **Live status (2 Dec 2026): the game is NOT playable on Onyx yet.**
> All 10 packages were submitted to the Onyx testnet (`onyx-1`) and every
> transaction succeeded, but Onyx parks new packages under its inert
> submission policy until the gpao oracle enables them. Only the `types`
> package is live; the other 9 (rules, players, artifacts, cultivation,
> techniques, sects, crafting, quests, world) are still parked. The hourly
> watch keeps checking. **Do not try the Onyx commands below until the
> status box in `docs/DEPLOYMENT.md` says the game is live** — until then
> the chain answers `InvalidPkgPathError` ("package not found").
>
> **What works today:** the full journey below runs on a local `gnodev`
> chain (chain-id `dev`), where the realms auto-deploy at startup. Every
> command, number, and expected output in this tutorial is traced to the
> frozen contracts (`docs/CONTRACTS.md`), the demo script (`docs/DEMO.md`),
> or the automated smoke run (`scripts/smoke-gnodev.sh`, 96 checks green).
> Anything not yet observed on live Onyx is marked as such.

![RealmCraft home page on a local gnodev chain — the banner names the live chain and deployment state.](images/tutorial/01-home.png)

*Screenshot: the frontend served locally against a local gnodev chain with
the full demo journey played. The banner reads the chain-id and height live
from the RPC. Source: local gnodev.*

## 0 · Setup

### Install gnokey (gno v1.8.0)

RealmCraft is built and tested against **gnolang/gno tag v1.8.0**
(commit `fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`, Go 1.25.9). Install
the toolchain from source:

```sh
git clone --branch v1.8.0 --depth 1 https://github.com/gnolang/gno gno-src
cd gno-src && git rev-parse HEAD   # MUST print fc79041f4cd1a7b3ed4b316dc5ac14162eb78730
make install.gnokey install.gno   # installs to ~/go/bin by default
~/go/bin/gnokey version           # MUST print: gnokey version: v1.8.0
```

> Do not substitute another tag or commit — gno v1.8.0 replaced the old
> `std.*` caller API with the `realm`/`cross()` model, and older tutorials
> are stale.

### Create a key and fund it

```sh
gnokey add wanderer
# Write the mnemonic down OFFLINE (paper, not a chat message, not a
# screenshot). Anyone with it owns the key.
```

Fund the key at the testnet faucet, then check the balance:

```sh
# Faucet: https://faucet.gno.land (Onyx Faucet — Available, verified 30 Nov 2026)
gnokey list
gnokey query auth --remote https://rpc.onyx.testnets.gno.land:443 <your-address>
```

Your key needs testnet GNOT for gas. The demo journey below spends well
under 1 GNOT in gas on Onyx at the starting gas values.

### The two numbers every command shares

- **Chain ID:** `onyx-1`
- **RPC:** `https://rpc.onyx.testnets.gno.land:443`
  (alias: `https://rpc.latest.testnets.gno.land:443`)
- **Realm browser:** `https://latest.testnets.gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world`

Every `maketx call` in this tutorial uses the starting gas values
`--gas-fee 5000ugnot --gas-wanted 5000000`. Confirm flag shapes with
`gnokey maketx call --help` before sending. **A call that aborts (cooldown
not met, requirement unmet) still costs gas** — wait out cooldowns instead
of spamming retries.

Replace `wanderer` with your key name in every command.

## The world at a glance

### Eight stages

| Stage | Max HP | Max spirit |
|---|---|---|
| Mortal | 100 | 50 |
| Body Tempering | 120 | 60 |
| Qi Gathering | 150 | 90 |
| Foundation Establishment | 200 | 160 |
| Golden Core | 260 | 260 |
| Nascent Soul | 330 | 410 |
| Soul Transformation | 410 | 610 |
| Ascendant | 500 | 850 |

A breakthrough renews the body: it raises your maxima and restores HP and
spirit to the new maxima.

### Six locations

| Location | ID | Yields | Requires |
|---|---|---|---|
| Azure River Valley | `azure-river` | Spirit Herb ×2 | Mortal |
| Forgotten Mountain | `forgotten-mountain` | Spirit Stone ×1 | Body Tempering |
| Ashen Ruins | `ashen-ruins` | Iron Ore ×2 | Body Tempering |
| Spirit Beast Forest | `spirit-forest` | Beast Core ×1 | Qi Gathering |
| Ancient Sect Library | `sect-library` | Moon Petal ×1 | Qi Gathering |
| Celestial Trial Grounds | `celestial-trial` | Ancient Shard ×1 | Golden Core |

After you harvest a location, the land needs **10 blocks** to recover
before you can harvest the same location again.

### Breakthrough requirements

| From → to | XP | Spirit | Material | Chance |
|---|---|---|---|---|
| Mortal → Body Tempering | 50 | 20 | — | 100% |
| Body Tempering → Qi Gathering | 150 | 40 | — | 100% |
| Qi Gathering → Foundation | 400 | 80 | Spirit Stone ×1 | 90% |
| Foundation → Golden Core | 1,000 | 150 | Spirit Stone ×2 | 80% |
| Golden Core → Nascent Soul | 2,500 | 250 | Beast Core ×1 | 70% |
| Nascent Soul → Soul Transformation | 6,000 | 400 | Ancient Shard ×1 | 60% |
| Soul Transformation → Ascendant | 15,000 | 600 | Ancient Shard ×2 | 50% |

The breakthrough roll is deterministic — it depends on the block height,
your address, and your attempt count — so timing is part of the game. It
is *not* secure randomness, by design. **On failure only spirit is spent**
(plus +5 XP of "insight"); on success XP, spirit, and materials are
spent. Your stage and materials are kept on failure.

### Techniques

| Technique | ID | Min stage | Spirit cost | Max level | Prerequisite |
|---|---|---|---|---|---|
| Ninefold Body Tempering | `ninefold-temper` | Mortal | 10 | 3 | — |
| Silent Mountain Meditation | `silent-mountain` | Mortal | 5 | 5 | — |
| Void Step | `void-step` | Qi Gathering | 25 | 3 | ninefold-temper |
| Celestial Flame | `celestial-flame` | Foundation | 40 | 3 | void-step |
| Azure Dragon Sword Art | `azure-dragon` | Qi Gathering | 35 | 3 | sect-bound |
| Crimson Oath Guard | `crimson-oath` | Foundation | 45 | 3 | sect-bound |

Learning a technique you already know **levels it up** (the spirit cost
applies again). Sect-bound techniques can only be learned in a sect where
they are registered — see [Step 10](#10--sect-technique-registry). Levels
already learned are kept if you leave the sect.

### Recipes

| Recipe | ID | Costs | Forges |
|---|---|---|---|
| Ember Blade | `ember-blade` | Iron Ore ×3 | Ember Blade — Weapon, Rare, Power 25 |
| Ring of Flowing Qi | `spirit-ring` | Spirit Herb ×2, Spirit Stone ×1 | Ring of Flowing Qi — Ring, Epic, Spirit +30 |
| Mountain Heart Plate | `mountain-plate` | Iron Ore ×2, Beast Core ×1 | Mountain Heart Plate — Armor, Epic, Defense 30 |

Every artifact records its provenance: who forged it, from what materials,
and where they came from.

### Quests

| Quest | ID | Requirement | Reward |
|---|---|---|---|
| First Steps | `first-steps` | Hold ≥ 3 Spirit Herbs | 50 XP, 20 spirit, rep +2 |
| Craftsman's Proof | `craftsmans-proof` | Forge any artifact with your own hands | 200 XP, 50 spirit, rep +15 |
| Sect Oath | `sect-oath` | Be a sect member | 80 XP, 10 spirit, rep +5 |
| The Ashen Guardian | `ashen-guardian` | Defeat the guardian with `FightGuardian` | 150 XP, Spirit Stone ×1, rep +10 |

A quest can be completed only once — a second attempt aborts with
`already completed`. Note the Craftsman's Proof wording: the check is that
you have *ever* forged an artifact, so completing it after giving the
artifact away still works.

## The journey — step by step

The walk below follows the demo script (`docs/DEMO.md`) and the automated
smoke run. The example character is **Wren**; replace the name with your
own. Shared flags for every command (Onyx):

```sh
--gas-fee 5000ugnot --gas-wanted 5000000 --chainid onyx-1 \
--remote https://rpc.onyx.testnets.gno.land:443
```

On a local gnodev chain the flags are `--gas-fee 100000ugnot
--gas-wanted 20000000 --chainid dev --remote http://127.0.0.1:26657`
(the smoke script's values).

### 1 · Create your character

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players --func CreateCharacter \
  --args "Wren" --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

You start as a **Mortal** with 100 HP, 50 spirit, 0 XP, 0 reputation, and
starter materials: **Spirit Herb ×2, Iron Ore ×1**.

**Name rules** (enforced by the chain): 2–24 characters, letters, digits,
space, `_` or `-`; no leading or trailing space, no consecutive spaces.
**Display names are unique** — a second address cannot take a name that
already exists, even with different capitalisation (`Wren` vs `wren`),
or the call panics with `players: name already taken`. One character per
address: a second `CreateCharacter` from the same address aborts with
`character already exists`.

Check your character (read-only, no key needed) via the world dashboard
— see [Reading the chain directly](#reading-the-chain-directly).

### 2 · Harvest

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world --func Harvest \
  --args azure-river --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Expected: `You harvest 2x Spirit Herb at Azure River Valley.` Your
inventory is now Spirit Herb ×4, Iron Ore ×1.

Harvest again immediately and it fails: `world: the land needs time to
recover; harvest again in N blocks`. Wait 10 blocks, then it works again.
Harvesting a location above your stage also fails — `celestial-trial`
aborts with `world: stage too low to harvest here; requires Golden Core`.

### 3 · Cultivate

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation --func Cultivate \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Each session grants **+8 XP and up to +5 spirit**, with a **5-block cooldown**
between sessions. Spirit is capped at your stage maximum (50 as a
Mortal), so the +5 spirit is discarded while you are already full — the
XP is the point. The reply reports the spirit actually gained, so a
session at full spirit answers "+8 XP, +0 spirit". After 7 sessions: **56 XP**, Spirit 50/50.

### 4 · Break through

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation --func Breakthrough \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

The first breakthrough costs 50 XP + 20 spirit and always succeeds
(100%). After it: Stage **Body Tempering**, 6 XP, Spirit **60/60** — the
breakthrough renews the body, raising your maxima and restoring spirit
(and HP) to the new maxima.

Later breakthroughs cost materials and can fail: on failure only spirit
is spent (plus +5 XP of "insight"); on success XP, spirit, and materials
are spent. Check the stage table before you attempt — the world dashboard
shows the next requirement and its chance.

### 5 · Harvest more, then craft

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
`You harvest 2x Iron Ore at Ashen Ruins.` Inventory is now Spirit Herb
×4, Iron Ore ×3, Spirit Stone ×1 — exactly the Ember Blade recipe.

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting --func Craft \
  --args ember-blade --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

The call returns the new artifact's ID (1 if it is the first artifact
ever forged). Your inventory now shows **Ember Blade** — Weapon, Rare,
Power 25 — with provenance `Forged by Wren from 3x iron_ore at Ashen
Ruins`.

Crafting consumes materials atomically: the chain checks all three
material slots before deducting any, so a failed craft never eats half
your materials.

### 6 · Learn a technique and complete your first quests

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques --func LearnTechnique \
  --args ninefold-temper --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Ninefold Body Tempering, level 1 (10 spirit). Learning a technique you
already know levels it up — the spirit cost applies again, up to its max
level.

```sh
# First Steps — you hold 4 Spirit Herbs (need >= 3)
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func CompleteQuest \
  --args first-steps --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Craftsman's Proof — you forged an artifact with your own hands
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func CompleteQuest \
  --args craftsmans-proof --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

First Steps: +50 XP, +20 spirit, rep +2. Craftsman's Proof: +200 XP,
+50 spirit, rep +15. After both: **256 XP**, Spirit 60/60 (quest spirit
grants are capped at your stage maximum), Reputation 17. Completing
either quest a second time aborts with `already completed`.

### 7 · Found a sect

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects --func CreateSect \
  --args "Azure Sect" --args "The river remembers." \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Founding a sect costs **100 XP** and returns the new sect's ID (1 if it
is the first sect). You become its Leader. A sect name follows the same
2–24 character rules as a player name; the motto is at most 80 characters.

Then complete the Sect Oath quest (you are now a member):

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func CompleteQuest \
  --args sect-oath --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Sect Oath: +80 XP, +10 spirit, rep +5 — and the sect records the
`Oathsworn` achievement (sect Reputation +5).

Other sect commands: `JoinSect <id>` to join an existing sect,
`LeaveSect` to leave (a leader must transfer leadership first if other
members remain; if the last member leaves, the sect is deleted and its ID
is never reused), `TransferLeadership <address>`,
`Promote <address>` / `Demote <address>` (leader only), and
`Contribute <xp>` (10–1000 XP; sect reputation rises by a tenth of what
you give).

### 8 · Gear up for the guardian

Break through to Qi Gathering (150 XP, 40 spirit, 100% chance), then
harvest the materials for the remaining recipes and forge them:

```sh
# Spirit Beast Forest — Beast Core x1 (needs Qi Gathering)
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world --func Harvest \
  --args spirit-forest --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Craft the Mountain Heart Plate and the Ring of Flowing Qi, then equip all three:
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

Equipping an artifact unequips any other equipped artifact of the same
category. Transferring an equipped artifact **auto-unequips** it — the
new owner must equip it explicitly.

Level your techniques to raise combat power — Ninefold Body Tempering to
level 3 and Void Step once (25 spirit, needs Qi Gathering + Ninefold
learned):

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques --func LearnTechnique \
  --args ninefold-temper --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# ... repeat for level 3, then LearnTechnique void-step once
```

**Combat power** = stage × 20 + equipped artifact power + equipped
defense ÷ 2 + total technique levels × 10 + equipped spirit bonus ÷ 5.
With the full gear above (Qi Gathering, Ember Blade, Mountain Heart
Plate, Ring of Flowing Qi, Ninefold level 3, Void Step level 1) your
power is **126** and your win chance is **36%** — verified by the smoke
run. Check yours before fighting:

```sh
# qeval GuardianPower / WinChance (read-only; replace YOUR-ADDRESS)
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qeval&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests.GuardianPower(address(\"YOUR-ADDRESS\"))').decode())")"
```

![The Ashen Guardian panel: live record, eligibility, and the exact FightGuardian command.](images/tutorial/03-guardian.png)

*Screenshot: the Guardian panel for the demo character on a local gnodev
chain, after the fight. Source: local gnodev.*

### 9 · Fight the Ashen Guardian

```sh
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func FightGuardian \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Each attempt costs **30 spirit + 1 Spirit Herb**, attempts are **15
blocks** apart, and the roll is deterministic (block height, your address,
attempt count) — choose an auspicious hour. Win chance is
`30 + (your power − 120)`, clamped to 10–90%.

- **On defeat:** `(false, "Defeat. ...")` — the 30 spirit + 1 herb stay
  spent, and you lose **20 HP** (never below 1 HP — you are left barely
  standing, never soft-locked). Trying again inside 15 blocks aborts
  with `the guardian is still recovering`.
- **On victory:** `(true, "Victory! ...")` — the quest completes: **+150
  XP, +1 Spirit Stone, rep +10, HP restored to full**. The reward can
  never be claimed twice: after a victory, `FightGuardian` aborts with
  `already defeated` and `CompleteQuest ashen-guardian` aborts with
  `already completed`.

Do **not** fight with `CompleteQuest ashen-guardian` — it panics unless
the guardian is already defeated. The fight is `FightGuardian`, and the
reward is granted by the fight itself on victory.

You need Qi Gathering stage, ≥ 30 spirit, and ≥ 1 Spirit Herb per
attempt. If a defeat leaves you short on spirit, cultivate to recover
(+5 spirit per session) and wait out the 15-block cooldown.

### 10 · Sect technique registry

Sect-bound techniques (Azure Dragon Sword Art, Crimson Oath Guard) are
**not** learned from the open library. A sect's **leader** must first
register the technique to the sect, and a leader or elder then grants it
to a member:

```sh
# As the sect leader: register azure-dragon to your sect
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects --func RegisterSectTechnique \
  --args azure-dragon --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
# Then grant it to a member (leader or elder only)
gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects --func GrantSectTechnique \
  --args "<member-address>" --args azure-dragon \
  --gas-fee 5000ugnot --gas-wanted 5000000 \
  --chainid onyx-1 --remote https://rpc.onyx.testnets.gno.land:443 wanderer
```

Granting an unregistered technique aborts with `not registered to sect
#N`. A grant **bypasses the stage gate** — a Mortal member can receive
Azure Dragon Sword Art (which needs Qi Gathering) by grant, while their
own direct `LearnTechnique("azure-dragon")` still aborts on the stage
gate. Re-registering is an idempotent no-op; `RevokeSectTechnique`
(leader only) removes the registration, while already-learned levels are
kept. **Any sect can register any sect-bound technique** — there is no
fixed sect #1 binding; the binding lives in the per-sect registry.

### 11 · Leaderboard and pagination

All five paged list functions take `(offset, limit)` and return
`(page, total)`. The limit is clamped to 50; `offset < 0` or
`limit <= 0` aborts; an offset past the end returns an empty page plus
the total. Read them with the same `vm/qeval` curl pattern as step 8, or
use the world Render routes:

- `leaderboard` — top 10 by XP, with the total and a next-offset hint
- `leaderboard/<offset>` — the page of 10 starting at that offset
- `player/<address>` — dashboard; add `/inventory`, `/techniques`, or
  `/cultivation` — per-player pages
- `player/<address>/inventory/<offset>`, `sects/<offset>`,
  `sects/<id>/members/<offset>`, `catalog/<offset>` (artifacts realm),
  `player/<address>/<offset>` (an owner's artifacts, artifacts realm
  and crafting profile) — paged Render routes with Previous/Next links;
  an offset past the end says so instead of the empty-collection text
- `world/quests`, `world/locations`, `artifacts`, `sects` — lists

![Leaderboard with real pagination — Prev / Next page through live Render pages.](images/tutorial/04-leaderboard.png)

*Screenshot: the leaderboard panel on a local gnodev chain. Source: local
gnodev.*

## Playing through the frontend

The static demo page in `frontend/` (`index.html` + `app.js`, no build
step) is the visual way to play. Serve it locally:

```sh
cd frontend && python3 -m http.server 8931
# open http://127.0.0.1:8931/index.html
```

It has no wallet and never signs anything — it only **reads** the chain
and shows you the exact `gnokey` commands to run in your own terminal.

![The character panel: dashboard, first-steps checklist, and the 9-step journey, all parsed from live Render output.](images/tutorial/02-character.png)

*Screenshot: the character panel for the demo character on a local gnodev
chain. Every ✓ / ○ / ? comes from parsed Render output. Source: local
gnodev.*

- **Endpoint switcher.** Default RPC is the local gnodev chain
  (`http://127.0.0.1:26657`, chain-id `dev`). Preset buttons switch to
  Onyx (`https://rpc.onyx.testnets.gno.land:443`, chain-id `onyx-1`); a
  custom URL can be pasted, and `?rpc=<url>` in the link sets the
  endpoint. All play commands rewrite themselves to the selected
  chain-id + RPC.
- **Honest chain banner.** The banner always names the chain the page is
  actually talking to (chain-id + height from live `/status`) and its
  deployment state. Until RealmCraft is deployed on the selected chain,
  it says **NOT YET DEPLOYED** and shows the chain's own
  `InvalidPkgPathError` verbatim.
- **My Character.** Paste your `g1…` address and load it: the page parses
  the world Render dashboard, inventory, and techniques routes plus the
  quests realm's per-quest status, and renders a first-steps checklist
  and the 9-step journey (create → harvest → cultivate → breakthrough →
  learn → craft → equip → quest → sect). Steps the chain does not expose
  show `?` instead of a guess. An address with no character gets the
  exact `CreateCharacter` command, not fake progress. Raw Render markdown
  is shown underneath so any claim can be audited.
- **The Ashen Guardian.** Reads the live guardian record from the quests
  realm Render (attempts, victories, defeats, last outcome, best power,
  win chance) and computes the cooldown from the last-attempt height and
  the live chain height. It shows eligibility (Qi Gathering stage + ≥30
  spirit + ≥1 Spirit Herb) and the exact `FightGuardian` command. It
  says plainly: do not use `CompleteQuest ashen-guardian` to fight.
- **Leaderboard — Top Cultivators.** Reads live from Render
  `/leaderboard` (top 10 by XP) and pages through
  `/leaderboard/<offset>` with Prev / Next buttons. "Next" enables
  exactly when the loaded page does not reach the total.
- **Techniques panel.** Learned list plus the sect-bound arts in the
  live library. Binding is per-sect: the library line reads "sect-bound
  (registered per sect)" with no sect number, so the panel reports
  honestly that Render does not say whether your sect registered a given
  art — ask your sect leader, or try `LearnTechnique(id)` and read the
  chain's answer.
- **Live Chain Data.** Queries the selected RPC directly (`abci_query`,
  `vm/qrender`) and shows exactly what the chain returns — markdown on
  success, the chain's error on failure — plus the equivalent curl
  command. **Fixed 2 Dec 2026:** the panel's in-browser query used to fail
  with `Request failed in this browser: Cannot set properties of null
  (setting 'textContent')` — `updateBanner()` (`frontend/app.js:505`)
  replaced `#deploy-banner`'s `innerHTML`, destroying the `#banner-text`
  span living inside it, so the next banner update found no such element
  and the write threw. The banner heading and body are now separate
  elements updated via `textContent`; verified in a real browser (the old
  code reproduces the error, the fixed code shows the banner and the
  intended CORS/unreachable message). No screenshot of this panel was
  captured in this tutorial run.

![The techniques panel: learned techniques and the sect-bound library, read from live Render.](images/tutorial/05-techniques.png)

*Screenshot: the techniques panel for the demo character on a local
gnodev chain. Source: local gnodev.*

**CORS note:** the Gno RPC does not send cross-origin headers, so a page
served from another origin (including `localhost` via `python3 -m
http.server`) can be blocked by the browser while the same request from
curl succeeds. That is a browser policy, not a chain failure — the panel
says so and shows the curl fallback. This page never proxies through a
third-party service and never substitutes a canned response.

**Honest limitation:** the frontend has never been verified in a real
browser against live Onyx — only against the local gnodev chain. Treat
the Onyx view as untested until the game goes live.

## Reading the chain directly

Every realm exposes a `Render(path)` function that returns markdown.
Query it with curl (no key needed):

```sh
# World home
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qrender&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world:').decode())")"
# Your dashboard (replace <address>)
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qrender&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world:player/<address>').decode())")"
```

Decode the base64 `Value` in the response (on a local gnodev chain the
markdown is in `ResponseBase.Data` instead — the frontend reads both).
Useful Render routes: `player/<address>`, `player/<address>/inventory`,
`player/<address>/techniques`, `player/<address>/cultivation`,
`leaderboard`, `leaderboard/<offset>`, `world/quests`,
`world/locations`, `artifacts`, `sects`. An unknown path renders
`# The mists shift...`.

Read-only function calls use `vm/qeval` with the same base64 pattern, for
example `quests.GuardianPower(address("..."))` and
`quests.WinChance(address("..."))` (see step 8).

## FAQ / troubleshooting

**"Package not found" / `InvalidPkgPathError` when I query or transact.**
The realms are not live on that chain yet. On Onyx this is expected
until gpao enables the parked packages — check `docs/DEPLOYMENT.md` for
the current status. On a local gnodev chain, make sure you started it
from the repo root with all 10 package dirs (see
`scripts/smoke-gnodev.sh`).

**`character already exists`.** One character per address. Use a
different key (new address) for a second character.

**`players: name already taken`.** Display names are unique across the
whole game, case-insensitively. Pick another name — `wren` is taken if
`Wren` exists.

**`the land needs time to recover`.** Harvest cooldown: 10 blocks per
location. Check the height at `<rpc>/status` and wait.

**`still recovering` when cultivating.** Cultivate cooldown: 5 blocks
between sessions.

**`stage too low to harvest here`.** That location needs a higher stage
(see the locations table). Cultivate and break through first.

**`the guardian is still recovering`.** Guardian cooldown: 15 blocks
between attempts. The frontend's Guardian panel shows how many blocks
are left.

**`defeating the guardian` from `CompleteQuest ashen-guardian`.** That
is the wrong call — fight with `FightGuardian`, and the reward is granted
by the fight itself on victory.

**My transaction ran out of gas.** Raise `--gas-wanted` (for example to
`20000000`). Registration cost grows with the number of existing
players, and large leaderboard reads cost more the more characters exist
— on a crowded chain, start higher rather than retrying.

**My breakthrough failed.** That is normal at higher stages: only
spirit is spent, plus +5 XP of insight, and your stage and materials are
kept. The roll depends on height, address, and attempt count, so a later
attempt rolls differently.

**I left my sect — did I lose my sect techniques?** No. Learned levels
are kept; you just cannot learn or level them further (or receive new
grants for them) until you join a sect where the technique is
registered.

**I transferred an equipped artifact — why is it unequipped now?**
By design: a transfer auto-unequips. The new owner must equip it
explicitly.

**The leaderboard shows fewer than 10 per page / "Next" is greyed out.**
That is real paging: 10 per page, and "Next" enables only when the loaded
page does not reach the total. Multi-page leaderboard paging on live Onyx
is untested (it needs 11+ characters) — the local smoke run verifies it
with 2 characters.

**Where do I see which sects registered a technique?** You cannot — yet.
Render does not expose per-sect registration, so neither the frontend
nor any Render route can say it. Ask your sect leader, or try
`LearnTechnique(id)` and read the chain's answer.

## Reference

### Realm paths

All paths live under deployer `g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0`
(a personal-address namespace — the name `realmcraft` is not deployable
under Onyx's `r/sys/names` rules):

| Realm | Path |
|---|---|
| World | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world` |
| Players | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players` |
| Cultivation | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation` |
| Artifacts | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts` |
| Techniques | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques` |
| Sects | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects` |
| Crafting | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting` |
| Quests | `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests` |
| Types (pure) | `gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types` |
| Rules (pure) | `gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/rules` |

### Player-facing functions

| Function | Realm | Cost / note |
|---|---|---|
| `CreateCharacter(name)` | players | One per address; unique name |
| `Harvest(locationID)` | world | 10-block cooldown per location |
| `Cultivate()` | cultivation | +8 XP, up to +5 spirit (reply reports actual gain); 5-block cooldown |
| `Breakthrough()` | cultivation | XP + spirit + material; chance by stage |
| `Craft(recipeID)` | crafting | Returns artifact ID |
| `Equip(id)` / `Unequip(id)` | artifacts | One equipped per category |
| `Transfer(id, to)` | artifacts | Auto-unequips |
| `LearnTechnique(id)` | techniques | Spirit cost; levels up if known |
| `CompleteQuest(id)` | quests | Once per quest; never for the guardian fight |
| `FightGuardian()` | quests | 30 spirit + 1 herb; 15-block cooldown; once |
| `CreateSect(name, motto)` | sects | 100 XP; you become Leader |
| `JoinSect(id)` / `LeaveSect()` | sects | Leader transfers first if members remain |
| `TransferLeadership(addr)` | sects | Leader only |
| `Promote(addr)` / `Demote(addr)` | sects | Leader only |
| `Contribute(xp)` | sects | 10–1000 XP; sect rep += XP/10 |
| `RegisterSectTechnique(id)` | sects | Leader only; idempotent |
| `RevokeSectTechnique(id)` | sects | Leader only |
| `GrantSectTechnique(addr, id)` | sects | Leader or elder; member must be in your sect |

### Costs at a glance

| Action | Cost |
|---|---|
| Cultivate | Free (grants +8 XP, up to +5 spirit) |
| Breakthrough | Stage table (XP + spirit + material) |
| Learn technique | 5–45 spirit by technique |
| Craft | Recipe materials |
| Found a sect | 100 XP |
| Contribute | 10–1000 XP of your choice |
| Fight the guardian | 30 spirit + 1 Spirit Herb per attempt |
| Failed breakthrough | Spirit only (+5 XP insight) |
| Lost guardian fight | 30 spirit + 1 herb + 20 HP |

### Further reading

- `docs/DEMO.md` — the reproducible demo script this tutorial follows
- `docs/CONTRACTS.md` — the frozen binding interface (every function and value above traces here)
- `docs/ARCHITECTURE.md` — design, dependency graph, trust model
- `docs/DEPLOYMENT.md` — live deployment status and re-submission log
- `docs/DEVELOPER_GUIDE.md` — adding realms, techniques, recipes, quests
- `frontend/README.md` — how the demo page works and what it verifies
