# RealmCraft — The First Ascendant

A composable, persistent on-chain cultivation RPG for **Gno.land testnet
(Onyx, `onyx-1`)**, built for the Gnome Tavern bounty.

RealmCraft is not a frontend with a wallet attached. It is a **world engine**:
eight small realms plus two pure packages, where the chain owns player
identity, progression, artifacts, techniques, sects, crafting and quests —
and where realms call each other through authorized cross-realm calls.

> **Status (7 Dec 2026):** deployed to Onyx testnet (`onyx-1`) on 30 Nov 2026 —
> 10/10 submission txs `success:true` (heights 1521792–1521801). Onyx's inert
> submission policy parks new packages until the gpao oracle enables them:
> 1/10 live (`types`), 9/9 parked, re-submitted 8 times with the same verified
> code (latest heights 1588363–1588371). See `docs/DEPLOYMENT.md` for the full
> tx table and `docs/FINAL_REPORT.md` for the current state. Nothing here is
> claimed as live/playable until gpao enables the parked packages.

## The world

You begin as a **Mortal** in a dark-fantasy cultivation universe and ascend
through eight stages — Mortal → Body Tempering → Qi Gathering → Foundation
Establishment → Golden Core → Nascent Soul → Soul Transformation → Ascendant —
by exploring six locations, gathering materials, cultivating, learning
techniques, crafting artifacts, completing quests and joining sects.

- **Forgotten Mountain** — spirit stones · **Azure River Valley** — spirit herbs
- **Ashen Ruins** — iron ore, and a guardian · **Spirit Beast Forest** — beast cores
- **Ancient Sect Library** — moon petals · **Celestial Trial Grounds** — ancient shards

## Original mechanics

1. **Living Artifacts** — every artifact records its origin realm, its
   crafter, its crafting history and the origin of its materials. Any realm
   can inspect that provenance (the Craftsman's Proof quest does).
2. **Realm-Bound Techniques** — techniques carry an origin realm and a sect
   binding. Sect techniques (Azure Dragon Sword Art, Crimson Oath Guard) can
   only be granted by the sect realm, to members of the bound sect.
3. **Sect Legacy** — sects keep persistent achievements and reputation that
   other realms read and extend (quests record oathsworn achievements).
4. **Auspicious-hour breakthroughs** — breakthrough success is a deterministic
   roll from block height + address + attempt count. No hidden RNG; a player
   can time an attempt, and a failed attempt still costs spirit (but not XP).

## Layout

```
gnowork.toml                  # workspace root (empty file; links the packages)
p/game_types/                 # shared value types (pure)
p/game_rules/                 # stage tables, recipes, locations, techniques, quests (pure)
realms/r1-world/              # entry point, exploration harvest, Render aggregator
realms/r2-players/            # identity, XP/spirit/materials, harvest ledger
realms/r3-cultivation/        # cultivate + breakthroughs
realms/r4-artifacts/          # living artifacts, ownership, equip
realms/r5-techniques/         # technique library + learning + sect grants
realms/r6-sects/              # sects, ranks, reputation, legacy
realms/r7-crafting/           # recipes -> artifacts (cross-realm mint)
realms/r8-quests/             # quests, rewards, no double-claim
frontend/                     # static demo page (realm is source of truth)
docs/                         # architecture, developer guide, verified APIs, deployment, demo
scripts/                      # deploy.sh
```

Realm paths are `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/<name>` and
`gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/<name>`. The dependency graph is acyclic; see
`docs/ARCHITECTURE.md` and the binding contracts in `docs/CONTRACTS.md`.

## Quickstart (local)

```bash
# Toolchain (already built here; see docs/VERIFIED_APIS.md for the exact commit)
export PATH=$PWD/.toolchain:$PATH
gno version            # gno version: v1.8.0

gno fmt ./...
gno lint ./...
gno test ./...         # full suite; see TEST_LOG.md for the latest run
```

## Play (testnet, once deployed)

```bash
# 1. Create a character (one per address)
gnokey maketx call -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players -func CreateCharacter \
  -args "Li Bai" -gas-fee 2000ugnot -gas-wanted 2000000 \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <key>

# 2. Harvest spirit herbs at Azure River Valley, then cultivate
gnokey maketx call -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world -func Harvest \
  -args azure-river ... <key>
gnokey maketx call -pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation -func Cultivate ... <key>

# 3. Read the world (no key needed)
# https://latest.testnets.gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world
```

Full demo script: `docs/DEMO.md`. Deployment: `docs/DEPLOYMENT.md`
(or `./scripts/deploy.sh`, which refuses to run without a funded key).

## Security model

- Every state-changing function authenticates its caller with
  `cur.Previous()`: user functions require a direct user call; interrealm
  mutators require an exact caller realm path. `unsafe.OriginCaller()` is
  never used for authorization.
- Crafting consumes materials atomically (check all, then deduct); quest
  completion is marked before rewards are granted; breakthrough failure is a
  persisted outcome, not a panic (a panic would revert the cost).
- See `docs/ARCHITECTURE.md` for the trust model and the adversarial tests.

## Docs

- `docs/ARCHITECTURE.md` — design, dependency graph, trust model
- `docs/CONTRACTS.md` — binding interrealm interface contracts
- `docs/DEVELOPER_GUIDE.md` — adding realms, techniques, recipes, quests
- `docs/VERIFIED_APIS.md` — every API verified against toolchain v1.8.0
- `docs/DEPLOYMENT.md` — testnet deployment (status: blocked, with cause)
- `docs/TUTORIAL.md` — player tutorial: setup, the full journey, the frontend, FAQ (with in-game screenshots)
- `docs/DEMO.md` — reproducible playable demo
- `TEST_LOG.md` — exact test commands and outputs
- `FINAL_REPORT.md` — what is done, partial, simulated, deployed
