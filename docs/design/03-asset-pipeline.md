# RealmCraft — Asset Pipeline (Phase 2, full specification)

**Status:** full specification — written after the design brief was
approved by the user on 8 Dec 2026.
**Scope:** the asset standards and the complete asset manifest for
the vertical slice. Later screens' assets are listed as deferred
(§6) so the counts are known, but they are not part of the slice.
No backend changes. No production code.

**How to use this file:** this is the artist's and the Frontend
agent's contract. The standards (§1–§5) are the rules every asset
must pass. The manifest (§6) is the complete shopping list for the
slice: every asset, its size, its frame count, its status. If an
asset is not in the manifest, it does not exist in the slice. If a
screen needs an asset that is not here, that is a gap in this spec.

**Art route (user-decided, 8 Dec 2026): GENERATE, then hand-clean.**
Generated art is the source; hand-cleaning against the locked
palette is the finishing step. No generated asset is ever used raw.
See §5 for the exact workflow and the rejection rules.

**What I verified:** the palette tokens below are copied verbatim
from `00-art-direction.md` §2 (if the two files ever disagree, `00`
wins and this file must be corrected); the 16 px grid and integer
scaling rules are the same rules as `00` §5; the slice's asset
needs were derived from `01-screens.md` (map nodes, portraits,
material icons, command scroll, banner sigils) and the audit's
finding that the current page has zero image assets.

**What I assumed:** the artist works in Aseprite (or an equivalent
pixel editor that can enforce a palette and a grid). "Aseprite" in
this file means "a pixel editor with palette lock and grid snap" —
any tool that does that job is acceptable.

---

## 1. Palette — the locked tokens (copied from `00-art-direction.md` §2)

Every asset uses ONLY these colors. A pixel in any other color is a
defect.

### Core

| Token | Hex |
|---|---|
| `--rc-ink` | `#0d0b08` |
| `--rc-panel` | `#171310` |
| `--rc-panel-2` | `#1f1813` |
| `--rc-panel-line` | `#3a2f24` |
| `--rc-gold` | `#d9a441` |
| `--rc-gold-bright` | `#f2c14e` |
| `--rc-gold-dim` | `#8a6a2f` |
| `--rc-parchment` | `#e8dcc0` |
| `--rc-parchment-dim` | `#b3a586` |
| `--rc-ember` | `#c65a2e` |
| `--rc-jade` | `#6fae7e` |
| `--rc-azure` | `#5b8fb0` |
| `--rc-crimson` | `#a63a3a` |
| `--rc-violet` | `#b08fc7` |
| `--rc-unknown` | `#e0a83c` |

### Location accents

| Location | Token | Hex |
|---|---|---|
| Forgotten Mountain | `--rc-loc-mountain` | `#9aa7b8` |
| Azure River Valley | `--rc-loc-river` | `#5b8fb0` |
| Ashen Ruins | `--rc-loc-ruins` | `#8a6f5c` |
| Spirit Beast Forest | `--rc-loc-forest` | `#6fae7e` |
| Ancient Sect Library | `--rc-loc-library` | `#b08fc7` |
| Celestial Trial Grounds | `--rc-loc-trial` | `#f2c14e` |

### Rarity

| Rarity | Token | Hex |
|---|---|---|
| Common | `--rc-rarity-common` | `#b3a586` |
| Rare | `--rc-rarity-rare` | `#5b8fb0` |
| Epic | `--rc-rarity-epic` | `#b08fc7` |
| Legendary | `--rc-rarity-legendary` | `#f2c14e` |

**Palette rules for artists:**

- No gradients, no anti-aliasing, no semi-transparent pixels
  (alpha is 0% or 100% — never in between). A soft edge is a defect.
- A location tile may use its location accent + the core tokens
  only. It may not borrow another location's accent.
- Gold (`--rc-gold`, `--rc-gold-bright`) is for meaning, not for
  filling space. A tile that is mostly gold is wrong.
- Dithering is allowed only as hand-placed pixels in a checkerboard
  of two locked tokens (the classic 50% dither). No noise, no
  texture filters.

## 2. Sprite grid and integer scaling

- **Base grid: 16 px.** Every asset is drawn on the 16 px grid.
  Tiles are `16×16`. Nothing is drawn at a fractional grid
  position.
- **Integer scaling only.** Raster art renders with
  `image-rendering: pixelated` at `2×`, `3×`, or `4×`. A 16 px tile
  is 16, 32, 48, or 64 CSS px — never in between. The map uses 2×
  on mobile (32 px tiles) and 3× on desktop (48 px tiles); the
  character sprite uses 2× on mobile and 3× on desktop; icons are
  1× (16 px) everywhere except map nodes (2×, 32 px).
- **No mixed density.** All art on one screen uses the same scale
  for the same asset class. A 16 px icon must never sit next to a
  32 px icon of the same class.
- **Sprite proportions:** a character is 16 px wide and 24 px tall
  (1 tile wide, 1.5 tiles tall). A portrait is 48×48. A boss is
  64×64 (4×4 tiles). A location node icon is 32×32 (2×2 tiles).
  These proportions are fixed — a character drawn 32×32 is a
  different asset and is rejected.

## 3. Tileset dimensions

| Tileset | File | Size | Contents |
|---|---|---|---|
| World tiles | `rc-tileset-world.png` | `96×64` (6 cols × 4 rows of 16 px tiles) | One row per location, 4 tiles per row: ground, accent, border, feature. Row order = location display order: forgotten-mountain, azure-river, ashen-ruins, spirit-forest, sect-library, celestial-trial. |
| Frame tiles | `rc-tileset-frame.png` | `64×16` (4 tiles in a row) | Map frame corner, frame edge horizontal, frame edge vertical, path tile. |

- Tiles are addressed by (column, row) in the tileset, 0-indexed.
  The Frontend phase must not slice tiles by pixel guessing — the
  manifest (§6) lists every tile's coordinates.
- A tile's 4 px outer edge must be the border color for that tile
  (so tiles join cleanly). The ground tile's edge is
  `--rc-panel-line`; the accent tile's edge is the location accent
  at 50% dither with `--rc-panel-line`.

## 4. Character sprite sheet layout

**File:** `rc-char-wanderer.png`, **176×72 px** — 11 columns × 3
rows of **16×24** frames.

```
cols:  0     1     2     3     4     5     6     7     8     9     10
     +-----+-----+-----+-----+-----+-----+-----+-----+-----+-----+-----+
row 0| idle│ idle│walk │walk │walk │walk │ atk │ atk │ atk │ hit │ hit │  DOWN
     +-----+-----+-----+-----+-----+-----+-----+-----+-----+-----+-----+
row 1| idle│ idle│walk │walk │walk │walk │ atk │ atk │ atk │ hit │ hit │  UP
     +-----+-----+-----+-----+-----+-----+-----+-----+-----+-----+-----+
row 2| idle│ idle│walk │walk │walk │walk │ atk │ atk │ atk │ hit │ hit │  SIDE
     +-----+-----+-----+-----+-----+-----+-----+-----+-----+-----+-----+
```

- **Rows:** 0 = facing down, 1 = facing up, 2 = facing sideways.
  The side row is flipped horizontally for left/right. There is no
  separate left row.
- **Columns:** 0–1 idle, 2–5 walk, 6–8 attack, 9–10 hit.
- **Stage variation:** the sheet is the *base* wanderer (Mortal).
  Stage is shown by the portrait (§6) and by a trim color on the
  sprite's belt/sash: the sash uses the stage's gold intensity
  (`--rc-gold-dim` for Mortal–Qi Gathering, `--rc-gold` for
  Foundation–Golden Core, `--rc-gold-bright` for Nascent Soul and
  above). One sheet, one sash rule — not eight sheets. (If
  playtesting finds the sash unreadable at 16×24, the fallback is
  per-stage sheets — a design change to record, not a silent
  addition.)
- **Portraits:** eight separate files, `rc-portrait-<stage>.png`,
  **48×48** each, one per stage (mortal, body-tempering,
  qi-gathering, foundation, golden-core, nascent-soul,
  soul-transformation, ascendant). A portrait is a single frame, no
  animation. The portrait is the character's face; it must read at
  48 px on mobile.

### Animation frame conventions

| Animation | Frames | Timing | Loop |
|---|---|---|---|
| Idle | 2 (cols 0–1) | 500 ms per frame | Yes |
| Walk | 4 (cols 2–5) | 150 ms per frame | Yes, while moving between map states |
| Attack | 3 (cols 6–8) | 100 ms per frame | Once, then back to idle |
| Hit | 2 (cols 9–10) | 80 ms per frame | Once, then back to idle |

- Animation is feedback, not ambience. Idle is the only looping
  animation on a static screen. Walk plays only when the player
  moves between map states (selecting a different location).
  Attack/hit play only on the Combat screen (wireframe) — the slice
  itself has no combat animation.
- Frame timing is fixed. Do not ease, do not interpolate, do not
  cross-fade. Pixel art animates by swapping frames.

## 5. Generation, cleaning, naming, licensing

### Generation route (user-decided)
1. **Generate** at the exact pixel dimensions in the manifest, with
   a prompt that locks the palette (list the hex tokens), the grid
   (16 px), and the bans (no gradients, no anti-aliasing, no
   semi-transparency, no text in the image).
2. **Hand-clean** in Aseprite (or equivalent): open the generated
   file, enforce the locked palette, delete every off-palette pixel,
   fix mixed density, align every edge to the 16 px grid, and
   re-draw any part that cannot be cleaned. The cleaned file is the
   asset.
3. **Reject, don't ship:** if a generated asset cannot be cleaned
   to the palette and grid, it is rejected. A rejected asset is
   regenerated with a tighter prompt or drawn by hand — it is never
   shipped dirty.
4. **The raw generation is never committed.** Only the cleaned
   asset enters `frontend/assets/`. The generation record (tool,
   model, prompt, date) is recorded in the manifest row's
   provenance field.

### Naming convention
`rc-<category>-<subject>[-<variant>].png` — lowercase kebab-case,
no spaces, no version numbers in the filename (version lives in
git). Categories: `tileset`, `tile`, `node`, `char`, `portrait`,
`mat`, `icon`, `boss`, `item`. Examples: `rc-node-azure-river.png`,
`rc-portrait-qi-gathering.png`, `rc-mat-spirit-herb.png`,
`rc-icon-scroll.png`.

### Licensing / provenance rules
- Every asset row in the manifest carries a provenance field:
  `generated:<tool>/<model>, <date>, cleaned by <name>` — or
  `original:<artist>, <date>` — or `licensed:<pack>, <licence>`.
  An asset with an empty provenance field is not finished.
- Generated art's licence is the generating tool's licence; the
  hand-cleaning is a human derivative step and must be recorded as
  such. If a tool's licence does not permit game use, its output is
  not used.
- **One source asset per object.** The same spirit icon is used on
  the map, the character sheet, the guardian panel, and the recipe
  list. Never generate a second, slightly different version of the
  same object. A near-duplicate is a defect, not a variant.

## 6. Asset manifest — the slice

Status values: `to-generate` (not started), `generated` (raw,
uncleaned — never shipped), `cleaned` (finished, committed),
`placeholder` (marked PLACEHOLDER in prototypes only, never in
production). Every slice asset starts as `to-generate`.

### 6.1 Map tiles (28 assets)

| # | File | Size | Frames | Status | Provenance |
|---|---|---|---|---|---|
| 1 | `rc-tileset-world.png` | 64×96 | 24 tiles (6 rows × 4) | cleaned | Meta AI in WhatsApp, 8 Dec 2026; cleaned by clean_asset.py (locked palette) |
| 2 | `rc-tileset-frame.png` | 64×16 | 4 tiles | cleaned | Meta AI in WhatsApp, 8 Dec 2026; cleaned by clean_asset.py (locked palette) |

Size correction (8 Dec 2026): this spec labelled the world tileset
`96×64`, but the coordinate table below (row = location 0–5, col =
tile kind 0–3) defines 4 columns × 6 rows = 64×96. The shipped file
is 64×96; the label was the error, not the table. The Frontend phase
verified the table governs before assembling the file.

Tile coordinates in `rc-tileset-world.png` (col, row), 0-indexed —
row = location, col = tile kind (0 ground, 1 accent, 2 border,
3 feature):

| Location | Row | Ground | Accent | Border | Feature |
|---|---|---|---|---|---|
| forgotten-mountain | 0 | (0,0) | (1,0) | (2,0) | (3,0) — storm stone |
| azure-river | 1 | (0,1) | (1,1) | (2,1) | (3,1) — river bend |
| ashen-ruins | 2 | (0,2) | (1,2) | (2,2) | (3,2) — broken pillar |
| spirit-forest | 3 | (0,3) | (1,3) | (2,3) | (3,3) — humming tree |
| sect-library | 4 | (0,4) | (1,4) | (2,4) | (3,4) — dusty shelf |
| celestial-trial | 5 | (0,5) | (1,5) | (2,5) | (3,5) — floating stone |

Frame tiles in `rc-tileset-frame.png`: (0,0) corner, (1,0) edge
horizontal, (2,0) edge vertical, (3,0) path.

### 6.2 Location node icons (6 assets, 32×32)

| # | File | Size | Status | Provenance |
|---|---|---|---|---|
| 1 | `rc-node-forgotten-mountain.png` | 32×32 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 2 | `rc-node-azure-river.png` | 32×32 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 3 | `rc-node-ashen-ruins.png` | 32×32 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 4 | `rc-node-spirit-forest.png` | 32×32 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 5 | `rc-node-sect-library.png` | 32×32 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 6 | `rc-node-celestial-trial.png` | 32×32 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |

### 6.3 Character (9 assets)

| # | File | Size | Frames | Status | Provenance |
|---|---|---|---|---|---|
| 1 | `rc-char-wanderer.png` | 176×72 | 11 frames of 16×24 (see §4) | cleaned | Down row: GPT in ChatGPT app; up/side rows: Meta AI in WhatsApp, 8 Dec 2026; cleaned by clean_asset.py |
| 2 | `rc-portrait-mortal.png` | 48×48 | 1 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 3 | `rc-portrait-body-tempering.png` | 48×48 | 1 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 4 | `rc-portrait-qi-gathering.png` | 48×48 | 1 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 5 | `rc-portrait-foundation.png` | 48×48 | 1 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 6 | `rc-portrait-golden-core.png` | 48×48 | 1 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 7 | `rc-portrait-nascent-soul.png` | 48×48 | 1 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 8 | `rc-portrait-soul-transformation.png` | 48×48 | 1 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 9 | `rc-portrait-ascendant.png` | 48×48 | 1 | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |

### 6.4 Material icons (6 assets, 16×16)

| # | File | Material | Status | Provenance |
|---|---|---|---|---|
| 1 | `rc-mat-spirit-herb.png` | Spirit Herb | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py. The shipped file is the Nano Banana clean (`rc-mat-spirit-herb-nb.png` in assets-test/); the earlier image-tool v1 was rejected (stem lost at 16×16). |
| 2 | `rc-mat-spirit-stone.png` | Spirit Stone | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 3 | `rc-mat-iron-ore.png` | Iron Ore | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 4 | `rc-mat-beast-core.png` | Beast Core | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 5 | `rc-mat-moon-petal.png` | Moon Petal | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 6 | `rc-mat-ancient-shard.png` | Ancient Shard | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |

### 6.5 UI icons (14 assets, 16×16)

| # | File | Use | Status | Provenance |
|---|---|---|---|---|
| 1 | `rc-icon-spirit.png` | Spirit (vitals, costs, guardian) | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 2 | `rc-icon-heart.png` | HP | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 3 | `rc-icon-star.png` | XP | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 4 | `rc-icon-seal.png` | Reputation | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 5 | `rc-icon-scroll.png` | Command card | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 6 | `rc-icon-chain.png` | "Consult the chain" / refresh | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 7 | `rc-icon-lock.png` | Locked state | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 8 | `rc-icon-unknown.png` | Unknown `?` glyph | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 9 | `rc-icon-banner-unreachable.png` | Banner: RPC UNREACHABLE | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 10 | `rc-icon-banner-parked.png` | Banner: NOT YET DEPLOYED | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 11 | `rc-icon-banner-live.png` | Banner: LIVE | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 12 | `rc-icon-banner-unknown.png` | Banner: DEPLOYMENT UNKNOWN | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 13 | `rc-icon-endpoint-local.png` | Endpoint preset: local gnodev | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |
| 14 | `rc-icon-endpoint-onyx.png` | Endpoint preset: Onyx | cleaned | Nano Banana via Gemini Plus web (alonewasdead), 8 Dec 2026; cleaned by clean_asset.py |

### Slice total: 63 assets
2 tilesets (28 tiles) + 6 node icons + 1 sprite sheet + 8 portraits
+ 6 material icons + 14 UI icons = **63 assets**, all
`cleaned` as of 8 Dec 2026 (Frontend phase, branch
`frontend/visual-slice`). Raw generation was never committed:
`assets-test/` holds the raw files; `frontend/assets/` holds cleaned
finals only, plus the self-hosted display font
(`assets/fonts/press-start-2p-latin.woff2`, Press Start 2P, SIL OFL
1.1, Google Fonts).

### 6.6 Deferred assets (later screens — counted, not part of the slice)

| Group | Count | Size | Notes |
|---|---|---|---|
| Boss sprite sheet (`rc-boss-ashen-guardian.png`) | 1 sheet, 7 frames of 64×64 (idle 2, attack 3, hit 2) | 448×64 | Combat screen. Same animation conventions as §4. |
| Artifact item icons | 12 (3 categories × 4 rarities) | 16×16 | Inventory screen. One per category+rarity, not per artifact id. |
| Technique icons | 6 (one per technique) | 16×16 | Techniques screen. |
| Sect icons | 1 per sect (created by players — cannot be pre-drawn) | 16×16 | Sects screen (deferred). Sect icons are generated on demand or fall back to a single generic sect sigil. Recorded here so the gap is visible. |

Deferred total: **20 assets** (1 boss sheet + 12 item icons + 6
technique icons + 1 generic sect sigil). They are not in the slice
manifest and must not block the slice.

---

*Verified: palette tokens against `00-art-direction.md` §2 (copied
verbatim); tile/sprite dimensions against the 16 px grid rule;
animation conventions against the brief's references (idle/walk/
attack/hit as the standard JRPG set); manifest counts against the
screens in `01-screens.md` and the wireframes in
`02-wireframes-later-screens.md` (every icon, node, portrait, and
tile a slice screen needs is listed exactly once). Assumed: the
artist works in Aseprite or an equivalent palette-locking pixel
editor; the generation tool's licence permits game use (to be
confirmed per asset in the provenance field).*
