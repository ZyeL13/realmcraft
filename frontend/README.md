# RealmCraft frontend demo

Minimal static demo page: `index.html` + `app.js`. Serve it (no build step)
or open `index.html` directly:

```sh
cd frontend && python3 -m http.server 8931
# open http://127.0.0.1:8931/index.html
```

## What it is

A dark-fantasy single page that explains the world (locations, stages,
techniques, recipes, quests), lists every realm and its Render routes, and
shows the exact `gnokey` commands to play. New in this revision (Phase 3
frontend sync, 30 Nov 2026):

- **Endpoint switcher.** Default RPC is the local gnodev chain
  `http://127.0.0.1:26657` (the Phase-3 smoke-test target). Preset buttons
  switch to the Onyx testnet `https://rpc.onyx.testnets.gno.land:443`, a
  custom URL can be pasted, and `?rpc=<url>` in the link sets the endpoint.
  All play commands rewrite themselves to the selected chain-id + RPC.
- **Honest chain banner.** The banner always names the chain the page is
  actually talking to (chain-id + height from live `/status`) and its
  deployment state: `LOCAL DEV CHAIN — nothing here is testnet` vs
  `ONYX TESTNET` vs `NOT YET DEPLOYED — the realm path returns
  InvalidPkgPathError` (detected from the real qrender error, shown
  verbatim). A green banner appears only when a Render query actually
  returns realm data.
- **My Character.** Address input + "Load my character": parses the world
  Render dashboard, inventory, and techniques routes plus the quests
  realm's per-quest status, and renders a first-steps checklist and the
  9-step journey (create → harvest → cultivate → breakthrough → learn →
  craft → equip → quest → sect). Every ✓ / ○ / ? comes from parsed Render
  output; steps the chain does not expose show `? unknown — query the
  chain`, never a checkmark. Raw Render markdown is shown under
  "Raw Render output" so any claim can be audited. An address with no
  character gets the exact `CreateCharacter` command, not fake progress.
- **Guardian panel.** Shows the live Ashen Guardian record from the
  quests realm Render (`attempts / victories / defeats / last outcome /
  best power / current power / win chance`, plus a cooldown computed
  from the last-attempt height and the live chain height), eligibility
  (Qi Gathering stage + ≥30 spirit + ≥1 Spirit Herb), and the exact
  `FightGuardian` command (no arguments). `CompleteQuest ashen-guardian`
  is NOT a fight command — it panics unless the guardian is already
  defeated — and the panel says so.
- **Leaderboard with real pagination.** Prev / Next / Refresh buttons
  page through world Render `leaderboard/<offset>` (10 per page, total
  from the page itself). “Next” enables exactly when the loaded page
  does not reach the total; “Prev” when a previous page exists. A chain
  whose world realm predates the Phase-3 route answers
  `leaderboard/<offset>` with the “mists shift” unknown-path page, and
  the panel reports that instead of paging.
- **Techniques panel.** Learned list + the sect-bound arts in the live
  library. Binding is per-sect now (see Limitations): the library line
  reads “sect-bound (registered per sect)” with no sect number, so the
  panel no longer claims an unlock — it says Render cannot say whether
  your sect registered a given art.
- Kept from before: chain status, Render query box, copy buttons, curl
  fallback, CORS explanation, dark-fantasy styling. This page has no
  wallet: it never signs or sends a transaction.

## Data sources (panel → Render route → fields parsed)

| Panel | Render route(s) | What is parsed |
|---|---|---|
| Banner / chain label | `GET /status` on the selected RPC | `node_info.network`, `sync_info.latest_block_height` |
| Banner deployment state | world `""` (home) via `vm/qrender` | success → deployed; `/vm.InvalidPkgPathError` → not deployed |
| Checklist / journey | world `player/<addr>` | name, stage, XP, HP, spirit, reputation, sect id/name, breakthroughs/failed, artifacts owned/equipped, techniques count, quests done/total |
| Checklist harvest/craft | world `player/<addr>/inventory` | materials (vs the starter grant herb x2 + iron x1), artifact provenance lines (`Forged by <name>`) |
| Checklist technique | world `player/<addr>/techniques` | learned list (name + level), library incl. `sect-bound (registered per sect)` (no sect number — see Limitations) |
| Checklist quest | quests `player/<addr>` | per-quest `[x]` / `[ ]` |
| Guardian | world `player/<addr>` + world `player/<addr>/inventory` + quests `player/<addr>` | stage + spirit + Spirit Herb count (eligibility: Qi Gathering + ≥30 spirit + ≥1 herb), `ashen-guardian` `[x]` (completed?), guardian record (attempts/victories/defeats/last outcome + height/best power/current power/win chance/cooldown blocks) |
| Leaderboard | world `leaderboard` (page 1) or `leaderboard/<offset>` | `Showing X of Y cultivators.` (total) + `N. **Name** — Stage — XP` lines (ranks absolute) |
| Live query box | world `<any path>` | raw markdown or the chain's error, verbatim |

### Inference rules (the only judgement calls — all documented in `app.js`)

- **Harvested** = any material above its starter amount, or any
  non-starter material present. Caveat shown in the UI: Render exposes no
  harvest ledger, so a harvest whose yield was spent back to exactly the
  starter amounts is invisible and looks "not yet".
- **Cultivated** = `? unknown` whenever XP > 0 (Render does not split
  cultivate XP from quest XP); `○` only at 0 XP.
- **Crafted** = an owned artifact whose provenance line reads
  `Forged by <your name>`; owned-but-not-by-you = `? unknown`;
  none owned = `○`.
- **Win chance (guardian)** = the live value from the quests Render
  record (`rules.GuardianChance(power)`, 10–90% vs guardian power 120).
  The cooldown is computed from the record's last-attempt height, the
  15-block spacing in the same Render text, and the live chain height
  from `/status`; if the height has not loaded yet, the cooldown reads
  unknown instead of guessing.

## Honesty rules (do not break these)

- **No fake on-chain state.** The JS never invents balances, characters,
  XP, or progress. The only live data comes from real RPC queries:
  - `GET /status` for chain-id + latest height.
  - `GET /abci_query?path=vm/qrender&data=<base64("<pkgpath>:<renderpath>")>`
    for Render output. A deployed package returns base64 markdown in
    `result.response.Value`; an undeployed package returns
    `ResponseBase.Error` with `@type: /vm.InvalidPkgPathError`.
  - Until deployment, the live panel therefore shows the chain's own
    `InvalidPkgPathError` — that is the correct, honest output.
- **CORS caveat.** The Gno RPC does not send cross-origin headers, so the
  in-browser fetch can fail where curl succeeds. `app.js` reports that
  plainly and shows the equivalent curl command. Do not "fix" this by
  proxying through a third-party service or by hardcoding a response.
- **No wallet.** The page never signs or sends transactions. Every
  mutating step is a copyable `gnokey maketx call` command for the user's
  own terminal.

## Known limitations (Phase-3 status — checked 30 Nov 2026)

Items 1–3 below were the Phase-2 follow-ups; all three LANDED in this
revision (see the Verification section for what was run live):

1. **`FightGuardian` is wired.** The Guardian panel reads the live
   guardian record from the quests Render and shows the real
   `gnokey maketx call ... FightGuardian` command (no arguments).
2. **Paged leaderboard is wired.** World Render `leaderboard/<offset>`
   (added in `realms/r1-world/render.gno`, `renderLeaderboardPage`) is
   what the UI pages through. Caveat: the route only exists on a chain
   running the Phase-3 realm build — a pre-Phase-3 deployment answers
   `leaderboard/<offset>` with the “mists shift” page, and the UI
   reports that instead of paging. Real multi-page paging has NOT been
   exercised live yet: the running smoke chain holds 1 character, so
   there is no page 2 to fetch there (see Verification §3).
3. **Per-sect technique registry is described correctly.** The panel no
   longer claims a sect #1 binding. New genuine limitation: **Render
   does not expose which sects registered a given art** — the library
   line is just “sect-bound (registered per sect)”. Whether your sect
   registered an art is queryable only via
   `techniques.IsRegistered(sectID, techID)` (qeval, no Render route),
   so the panel reports it as unknown rather than claiming an unlock.
4. **No harvest ledger / cultivate counter in Render.** See "Inference
   rules" above — harvest-then-spend and cultivate-vs-quest XP are
   genuinely ambiguous from Render alone and are labelled as such.
5. **Local chain-id assumption.** The local preset uses chain-id `dev`
   (gnodev default) until `/status` answers with the real network; the
   banner and commands then switch to the live value. If the smoke-test
   chain runs with a different chain-id, `/status` corrects it
   automatically once reachable.
6. **Local gnodev vs Onyx wire format.** Local gnodev puts Render
   markdown in `ResponseBase.Data`, not `Value` (Onyx puts it in
   `Value`). `qrender()` reads `Value` first, then `Data`, and the curl
   helper in the Live panel does the same — verified live against both
   shapes (Onyx in Phase 2, local gnodev in Phase 3).

## Verification (30 Nov 2026, Phase-3 sync, ~16:00 WIB)

What was actually run, and what the chain answered:

### 1. Served locally

```sh
cd frontend && python3 -m http.server 8931
curl -s -o /dev/null -w "%{http_code} %{size_download}\n" http://127.0.0.1:8931/index.html
# 200 24736 bytes
curl -s -o /dev/null -w "%{http_code} %{size_download}\n" http://127.0.0.1:8931/app.js
# 200 50743 bytes
```

### 2. Local gnodev — LIVE (read-only, smoke run in progress)

The Phase-3 smoke chain was running on `127.0.0.1:26657` / `8888`
(chain `dev`, height 313 at last probe). Read-only `vm/qrender`
queries in the exact wire format the page uses (`Value`, falling back
to `ResponseBase.Data` — this chain puts Render markdown in `Data`,
not `Value`):

- `world leaderboard` → “Showing 1 of 1 cultivators. 1. **Wren** — Qi
  Gathering — 509 XP”. `parseLeaderboard` returns total 1, one entry.
- `world leaderboard/10` → the “mists shift” unknown-path page (this
  chain runs frozen HEAD, which has no paged route).
  `parseLeaderboard` returns `unknownPath: true` — the exact branch the
  UI shows on a pre-Phase-3 chain.
- `quests player/g1c2fmnslw879c3l82t64v7888pw8lgpdulq8me0` (Wren) →
  `parseGuardian` returns the REAL record: fought, attempts 2,
  victories 1, defeats 1, last outcome victory (height 152), best power
  126, current power 126, win chance 36%, guardian power 120, cooldown
  15 blocks. At height 313 the cooldown is spent (0 blocks left).
- `world player/<Wren>/techniques` → learned 2, library 6,
  sect-bound: `azure-dragon`, `crimson-oath` — the library lines read
  “sect-bound (registered per sect)” with no sect number, confirming
  the parser fix (the old `sect #N` regex matched nothing).

NOT verified live: real multi-page leaderboard paging — the smoke
chain holds 1 character, so no page 2 exists there. The paged route
itself is verified by `gno test` (below); live paging needs a chain
running the Phase-3 realm build with 11+ characters.

### 3. Render route — `gno fmt` + `gno test` (world package)

```sh
gno fmt -diff ./realms/r1-world/   # clean, no output
gno test ./realms/r1-world/        # ok ./realms/r1-world 5.13s
```

New assertions in `TestRenderRoutes`: `leaderboard/0` matches page 1,
`leaderboard/1000000` is an empty page with a total, and
`leaderboard/not-a-number` / `leaderboard/-10` are unknown paths.

### 4. Parser unit tests (Node, no network)

`/tmp/realmcraft-frontend-test.js` requires `app.js` (the pure parsers
are exported under `module.exports` when loaded in Node; the DOM wiring
is skipped when `document` is undefined) and asserts against fixtures
built from the exact markdown shapes `render.gno` emits — including the
live Wren guardian record and leaderboard/techniques output captured
in §2 above:

```sh
$ node /tmp/realmcraft-frontend-test.js
ALL PARSER TESTS PASSED
$ node --check frontend/app.js
app.js syntax OK
```

Covered: guardian parse (fought + never-fought, incl. guardian power
from the requirement line), guardian command template (calls
`FightGuardian`, no `--args`, no `CompleteQuest`, gas flags match the
other templates), leaderboard parse (page 1, page 2 with absolute
ranks, empty page past the end with total, pre-Phase-3 unknown path),
techniques parse (learned + library, sect-bound flag, `sectId` always
0), quest status parse from the same live markdown.

### 5. NOT verified in a real browser

No headless browser is available in this environment (no Chromium /
Playwright; `python3 -c "import playwright"` fails). The DOM wiring
(endpoint switching, banner updates, button handlers, guardian /
leaderboard panel rendering) was verified by code inspection + the
served-file checks + the Node parser tests above + the live
query→parse path in §2, not by clicking through the page. Before
calling the UI "verified end-to-end", open it in a real browser
against a chain running the Phase-3 realm build and click: preset
switch → banner/chain label change; Load my character → checklist +
journey + guardian populate with the real record; leaderboard Next/Prev
with 11+ characters; a Render query with an arbitrary path.

## TODO (deploy step)

Once the realms are deployed, verify the live panel against the real
Render output end-to-end (home, `leaderboard`, `player/<address>`) and
confirm the banner flips to the green LIVE state. The deploy-step owner
should also confirm the `gnokey maketx call --send` flag shape with
`gnokey maketx call --help` on the deploying machine before telling
players the commands are final.
