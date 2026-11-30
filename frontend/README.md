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
shows the exact `gnokey` commands to play. New in this revision (Phase 2
frontend review, 30 Nov 2026):

- **Endpoint switcher.** Default RPC is the local gnodev chain
  `http://127.0.0.1:26657` (the Phase-2 smoke-test target). Preset buttons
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
- **Guardian panel.** Shows Ashen Guardian eligibility (stage + spirit
  from the dashboard) and completion (from the quests realm Render), plus
  the exact `CompleteQuest ashen-guardian` command with the loaded
  address's key noted. Attempts / victories / defeats / last outcome /
  cooldown / win chance are reported as **unknown** — no Render route
  exposes them (see Limitations).
- **Leaderboard with pagination controls.** Prev / Next / Refresh buttons
  that re-query Render `/leaderboard`; the page label also reads total
  characters from the home Render. "Next" stays disabled with the reason
  shown (see Limitations).
- **Techniques panel.** Learned list + which sect-bound techniques the
  loaded player's sect unlocks, from the live library.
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
| Checklist technique | world `player/<addr>/techniques` | learned list (name + level), library incl. `sect-bound (sect #N)` |
| Checklist quest | quests `player/<addr>` | per-quest `[x]` / `[ ]` |
| Guardian | world `player/<addr>` + quests `player/<addr>` | stage + spirit (eligibility: Qi Gathering + ≥30 spirit), `ashen-guardian` `[x]` (completed?) |
| Leaderboard | world `leaderboard` + world `""` | `N. **Name** — Stage — XP` lines; `- Characters registered: N` for the page count |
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
- **Win chance (guardian)** = not applicable: `ashen-guardian` is a
  deterministic stage + spirit gate, not a roll.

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

## Known limitations (Phase-2 additions — status updated at integration)

Checked 30 Nov 2026 against `realms/*/`, `p/game_rules/rules.gno`, and
`docs/CONTRACTS.md`. Items 1–3 below LANDED in the realm code after the
frontend was built; the UI panels have NOT yet been re-wired to them
(remaining frontend follow-up — the panels still show the honest
pre-landing behavior, which is why this section now says what the UI
does vs what the chain offers):

1. **`FightGuardian` EXISTS in the realm code** (`quests.FightGuardian`,
   see `docs/CONTRACTS.md` §10) but the Guardian panel is NOT yet wired
   to it: it still shows the real `CompleteQuest ashen-guardian` command
   and reports attempts / victories / defeats / last outcome / cooldown
   as unknown. Wire it by reading the guardian record from Render
   (`/world/quests` + player dashboard show it) and showing the exact
   `gnokey maketx call ... FightGuardian` command. Do NOT invent the
   signature — read it from `realms/r8-quests/quests.gno`.
2. **Paginated getters EXIST** (`players.TopPlayers(offset, limit)`,
   `ListPlayers`, `ListArtifacts`, `ListByOwnerPaged` — see
   `docs/CONTRACTS.md` §4/§6) but the Render leaderboard route is still
   a fixed first page: `renderLeaderboard()` returns
   `players.TopPlayers(0, 10)` with a "Showing X of Y" line, and the
   Render switch matches only the exact path `"leaderboard"`, so
   `leaderboard/2`, `leaderboard?offset=10`, etc. fall through to the
   "mists shift" unknown-path page. The UI re-queries on Prev/Next, shows
   page 1 of N (N from total characters on the home Render), and keeps
   Next disabled with this reason. Wire real paging only once a paged
   Render route exists.
3. **Per-sect technique registry EXISTS** (`techniques.RegisterSectTechnique`
   via the sects realm, see `docs/CONTRACTS.md` §7). The Techniques panel
   shows sect-bound availability against the player's actual sect id from
   live Render; the panel text describing a fixed SectID-1 binding is
   stale — binding is now per-sect and queryable via
   `techniques.IsRegistered(sectID, techID)` (qeval).
4. **No harvest ledger / cultivate counter in Render.** See "Inference
   rules" above — harvest-then-spend and cultivate-vs-quest XP are
   genuinely ambiguous from Render alone and are labelled as such.
5. **Local chain-id assumption.** The local preset uses chain-id `dev`
   (gnodev default) until `/status` answers with the real network; the
   banner and commands then switch to the live value. If the smoke-test
   chain runs with a different chain-id, `/status` corrects it
   automatically once reachable.

## Verification (30 Nov 2026, ~13:45 WIB)

What was actually run, and what the chain answered:

### 1. Served locally

```sh
cd frontend && python3 -m http.server 8931
curl -s -o /dev/null -w "%{http_code} %{size_download}\n" http://127.0.0.1:8931/index.html
# 200 24143 bytes
curl -s -o /dev/null -w "%{http_code} %{size_download}\n" http://127.0.0.1:8931/app.js
# 200 42398 bytes
```

`?rpc=` handling is present in the served `app.js` (`rpcFromUrl`).

### 2. Onyx testnet (live RPC, curl — same wire format the page uses)

```sh
curl -s https://rpc.onyx.testnets.gno.land:443/status
# network: onyx-1, height: 1518146 (earlier probe in the same session: 1518085)
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qrender&data=<base64('gno.land/r/realmcraft/world:')>"
# result.response.ResponseBase.Error["@type"] = /vm.InvalidPkgPathError
# Log: "package not found: gno.land/r/realmcraft/world"
# Same error for paths "leaderboard" and
# "player/g1testuser0000000000000000000000000000000000".
```

So on Onyx the page must (and does, by construction) show the
`ONYX TESTNET — NOT YET DEPLOYED` banner and the verbatim
`InvalidPkgPathError` in the Live panel. The banner logic keys off
exactly this error type.

### 3. Local gnodev — NOT VERIFIED (no chain running)

Port 26657: nothing listening; no `gnodev` process running at check time
(a `make install.gnodev` build was running in another agent's session —
that is a build, not a chain). Per the task instructions no long-lived
chain was started here. **Local verification is pending the smoke-test
agent's chain**: once it is up, open the page (default endpoint), confirm
the banner reads `LOCAL DEV CHAIN` + live height, load a dev character,
and confirm the checklist/journey/guardian/leaderboard panels populate
from real Render output.

### 4. Parser unit tests (Node, no network)

`/tmp/realmcraft-frontend-test.js` requires `app.js` (the pure parsers
are exported under `module.exports` when loaded in Node; the DOM wiring
is skipped when `document` is undefined) and asserts against fixtures
built from the exact markdown shapes `render.gno` emits and the expected
outputs in `docs/DEMO.md` (Wren end-of-demo state: Body Tempering,
236 XP, 1 artifact, 1 technique, 3/4 quests, sect #1; fresh Mortal with
starter inventory; transferred artifact with another forger's
provenance). Result:

```
$ node /tmp/realmcraft-frontend-test.js
ALL PARSER TESTS PASSED
$ node --check frontend/app.js
app.js syntax OK
```

Covered: dashboard parse (incl. unknown cultivator, Ascendant, sect
none), inventory parse (materials, equipped flag, provenance),
techniques parse (learned + sect-bound library), quest status parse
(`[x]`/`[ ]` → ids), leaderboard parse (incl. empty), home totals,
`InvalidPkgPathError` detection, chain classification, command building
(local `dev` + Onyx `onyx-1`), and `deriveProgress` for the three
states above — including `cultivated = unknown` at XP > 0 and
`crafted = unknown` for a transferred artifact.

### 5. NOT verified in a real browser

No headless browser is available in this environment (no Chromium /
Playwright; `python3 -c "import playwright"` fails). The DOM wiring
(endpoint switching, banner updates, button handlers) was verified by
code inspection + the served-file checks + the Node parser tests above,
not by clicking through the page. Before calling the UI "verified
end-to-end", open it in a real browser against the smoke-test chain and
click: preset switch → banner/chain label change; Load my character →
checklist + journey + guardian populate; leaderboard Refresh; a Render
query with an arbitrary path.

## TODO (deploy step)

Once the realms are deployed, verify the live panel against the real
Render output end-to-end (home, `leaderboard`, `player/<address>`) and
confirm the banner flips to the green LIVE state. The deploy-step owner
should also confirm the `gnokey maketx call --send` flag shape with
`gnokey maketx call --help` on the deploying machine before telling
players the commands are final.
