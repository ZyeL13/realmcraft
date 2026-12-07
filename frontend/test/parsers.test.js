// Parser tests for frontend/app.js.
//
// Fixtures are copied VERBATIM from the current render.gno emitters
// (world renderDashboard / renderInventory / renderTechniques,
// quests Render "player/<addr>", techniques Render ""), with concrete
// values taken from the rule catalog in p/game_rules/rules.gno
// (techniqueIDs order, StageReq, GetQuest, GetRecipe, guardian
// constants). If an emitter changes its line format, these tests fail
// first — that is the point: the L-01 regression (UP-21 changed the
// learned-techniques line and no in-repo test caught it) must not
// recur. See docs/VISUAL_AUDIT.md §(e) L-01 / L-08.
//
// Run:  node --test frontend/test/parsers.test.js
// No dependencies beyond Node's built-ins.
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
  parseDashboard,
  parseInventory,
  parseTechniques,
  parseQuestStatus,
  parseGuardian,
  deriveProgress,
} = require("../app.js");

// ---------------------------------------------------------------- fixtures
// World Render "player/<addr>/techniques" (realms/r1-world/render.gno,
// renderTechniques, UP-19/UP-21): learned lines carry the id in
// backticks, the spirit cost, and either the level-up command (below
// max) or "max level". The Library lists all six catalog techniques in
// techniqueIDs order, each followed by its Desc on the next line.
const TECH_LIBRARY_LINES = [
  "- **Ninefold Body Tempering** (`ninefold-temper`) — requires Mortal, 10 spirit, max level 3",
  "  Temper the flesh nine times; the body becomes iron.",
  "- **Silent Mountain Meditation** (`silent-mountain`) — requires Mortal, 5 spirit, max level 5",
  "  Sit still as a mountain; qi gathers on its own.",
  "- **Void Step** (`void-step`) — requires Qi Gathering, 25 spirit, max level 3, requires ninefold-temper",
  "  Step between breaths; cross a courtyard in an instant.",
  "- **Celestial Flame** (`celestial-flame`) — requires Foundation Establishment, 40 spirit, max level 3, requires void-step",
  "  Call down a flame that burns only what you name.",
  "- **Azure Dragon Sword Art** (`azure-dragon`) — requires Qi Gathering, 35 spirit, max level 3, sect-bound (registered per sect)",
  "  Sect-bound sword art; the dragon answers only its own sect.",
  "- **Crimson Oath Guard** (`crimson-oath`) — requires Foundation Establishment, 45 spirit, max level 3, sect-bound (registered per sect)",
  "  Sect-bound guard stance; sworn blood shields sworn kin.",
].join("\n");

const TECH_TWO_LEARNED = [
  "# Wren — Techniques",
  "",
  "## Learned",
  "",
  "- **Ninefold Body Tempering** (`ninefold-temper`) — level 2/3 — 10 spirit per level — level up with `LearnTechnique(\"ninefold-temper\")`",
  "- **Silent Mountain Meditation** (`silent-mountain`) — level 5/5 — 5 spirit per level — max level",
  "",
  "## Library",
  "",
  TECH_LIBRARY_LINES,
  "",
].join("\n");

const TECH_NONE_LEARNED = [
  "# Wren — Techniques",
  "",
  "## Learned",
  "",
  "No techniques learned yet. See the Library below.",
  "",
  "## Library",
  "",
  TECH_LIBRARY_LINES,
  "",
].join("\n");

// Techniques realm Render "" (realms/r5-techniques/render.gno): the
// library as a markdown TABLE — a library-only page with no Learned or
// Library sections. parseTechniques reads the world route's list
// format, not this table (see L-08): it returns empty lists here.
const TECH_REALM_HOME = [
  "# RealmCraft — Techniques",
  "",
  "The library of the mountain. `LearnTechnique(id)` spends spirit to learn a technique or raise it a level; sect-bound arts are bestowed by a sect elder.",
  "",
  "| Technique | Stage | Energy | Prereq | Max | Sect |",
  "|---|---:|---:|---|---:|---|",
  "| Ninefold Body Tempering (`ninefold-temper`) | Mortal | 10 | — | 3 | open |",
  "| Silent Mountain Meditation (`silent-mountain`) | Mortal | 5 | — | 5 | open |",
  "| Void Step (`void-step`) | Qi Gathering | 25 | Ninefold Body Tempering | 3 | open |",
  "| Celestial Flame (`celestial-flame`) | Foundation Establishment | 40 | Void Step | 3 | open |",
  "| Azure Dragon Sword Art (`azure-dragon`) | Qi Gathering | 35 | — | 3 | sect-bound |",
  "| Crimson Oath Guard (`crimson-oath`) | Foundation Establishment | 45 | — | 3 | sect-bound |",
  "",
].join("\n");

// World Render "player/<addr>" (realms/r1-world/render.gno,
// renderDashboard). Values mirror the 7 Dec demo state (Wren,
// Foundation Establishment, XP 121, Azure Sect #1); the Next
// breakthrough line is StageReq(Foundation Establishment): 1000 XP,
// 150 spirit, Spirit Stone x2, 80% chance.
const DASHBOARD_WREN = [
  "# Wren",
  "",
  "- Stage: **Foundation Establishment**",
  "- XP: 121",
  "- HP: 200/200",
  "- Spirit: 160/160",
  "- Reputation: 32",
  "- Sect: **Azure Sect** (#1)",
  "- Breakthroughs: 2 (failed: 0)",
  "- Next breakthrough: 1000 XP, 150 spirit, Spirit Stone x2 — 80% chance",
  "- Cultivate: ready now",
  "- Artifacts: 3 owned (3 equipped)",
  "- Techniques learned: 2",
  "- Quests completed: 1 of 4",
  "- Ashen Guardian: never fought — combat power 126, win chance 36%",
  "",
  "More: `/player/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/inventory`, `/player/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques`, `/player/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation`.",
  "",
].join("\n");

// World Render "player/<addr>/inventory" (realms/r1-world/render.gno,
// renderInventory): materials in materialIDs order, one page of
// artifacts. Ember Blade is the ember-blade recipe (Rare Weapon,
// Power 25, Defense 0, Spirit +0, origin Ashen Ruins); its
// CraftHistory is "Forged by <name> from 3x iron_ore at Ashen Ruins".
const INVENTORY_WREN = [
  "# Wren — Inventory",
  "",
  "## Materials",
  "",
  "- Spirit Herb x3",
  "- Iron Ore x1",
  "- Spirit Stone x1",
  "",
  "## Artifacts",
  "",
  "Showing 1 of 1 artifacts.",
  "",
  "- **Ember Blade** (#7) — Rare Weapon — Power 25, Defense 0, Spirit +0 [equipped]",
  "  Provenance: Forged by Wren from 3x iron_ore at Ashen Ruins — origin: Ashen Ruins",
  "",
].join("\n");

// Quests realm Render "player/<addr>" (realms/r8-quests/render.gno).
// The Ashen Guardian requirement text is built by guardianRequirement()
// from the tuning constants (30 spirit + 1 Spirit Herb, 15-block
// cooldown, guardian power 120). GuardianChance(126) = 36%.
const QUEST_LINES = {
  first: "- [x] **First Steps** — Hold at least 3 Spirit Herbs.",
  guardian: "- [ ] **The Ashen Guardian** — Defeat the Ashen Guardian with FightGuardian (Qi Gathering+, 30 spirit + 1 Spirit Herb per attempt, 15-block cooldown; power = stage*20 + equipped power + equipped defense/2 + technique levels*10 + equipped spirit bonus/5; win chance 10-90% vs guardian power 120).",
  craft: "- [ ] **Craftsman's Proof** — Forge any artifact with your own hands.",
  sect: "- [ ] **Sect Oath** — Be a member of any sect.",
};
const QUESTS_WREN = [
  "# Quest Status — `g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0`",
  "",
  "Completed: 1 of 4",
  "",
  QUEST_LINES.first,
  QUEST_LINES.guardian,
  QUEST_LINES.craft,
  QUEST_LINES.sect,
  "",
  "## The Ashen Guardian",
  "",
  "Never fought. Combat power 126 — win chance 36% against guardian power 120.",
  "Each attempt costs 30 spirit + 1 Spirit Herb; attempts are 15 blocks apart. Defeat costs 20 HP (never below 1); victory restores HP to full.",
  "",
].join("\n");

// Same page after one lost fight (fought branch of the emitter).
const QUESTS_FOUGHT = [
  "# Quest Status — `g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0`",
  "",
  "Completed: 2 of 4",
  "",
  QUEST_LINES.first,
  QUEST_LINES.guardian.replace("[ ]", "[x]"),
  QUEST_LINES.craft,
  QUEST_LINES.sect,
  "",
  "## The Ashen Guardian",
  "",
  "Attempts: 1 — Victories: 0 — Defeats: 1",
  "Last outcome: defeat (height 169)",
  "Best power: 126 — current power 126 — win chance 36%",
  "Ready to fight again now.",
  "Each attempt costs 30 spirit + 1 Spirit Herb; attempts are 15 blocks apart. Defeat costs 20 HP (never below 1); victory restores HP to full.",
  "",
].join("\n");

// ------------------------------------------------------------------- tests
describe("parseTechniques (world player/<addr>/techniques)", () => {
  it("parses 2 learned techniques, level-up and max-level variants (L-01)", () => {
    const tech = parseTechniques(TECH_TWO_LEARNED);
    assert.equal(tech.exists, true);
    assert.deepEqual(tech.learned, [
      { id: "ninefold-temper", name: "Ninefold Body Tempering", level: 2, max: 3 },
      { id: "silent-mountain", name: "Silent Mountain Meditation", level: 5, max: 5 },
    ]);
  });

  it("parses the full 6-entry library, prereqs and sect-bound flags", () => {
    const tech = parseTechniques(TECH_TWO_LEARNED);
    assert.equal(tech.library.length, 6);
    assert.deepEqual(tech.library[2], {
      name: "Void Step", id: "void-step", minStage: "Qi Gathering",
      cost: 25, max: 3, prereq: "ninefold-temper", sectId: 0, sectBound: false,
    });
    assert.equal(tech.library[4].sectBound, true); // azure-dragon
    assert.equal(tech.library[5].sectBound, true); // crimson-oath
    assert.equal(tech.library[0].sectBound, false);
  });

  it("parses 0 learned techniques without inventing any", () => {
    const tech = parseTechniques(TECH_NONE_LEARNED);
    assert.equal(tech.exists, true);
    assert.deepEqual(tech.learned, []);
    assert.equal(tech.library.length, 6);
  });

  it("rejects a learned line whose LearnTechnique id disagrees with its backticked id", () => {
    const md = [
      "# Wren — Techniques", "", "## Learned", "",
      "- **Void Step** (`void-step`) — level 1/3 — 25 spirit per level — level up with `LearnTechnique(\"ninefold-temper\")`",
      "", "## Library", "", TECH_LIBRARY_LINES, "",
    ].join("\n");
    assert.deepEqual(parseTechniques(md).learned, []);
  });

  it("returns exists:false for an unknown cultivator", () => {
    const tech = parseTechniques("# Unknown cultivator\n\nNo character exists for `g1nobody`.\n");
    assert.deepEqual(tech, { exists: false, learned: [], library: [] });
  });

  it("does not parse the techniques-realm home table (library-only page, L-08)", () => {
    // The realm home lists the library as a markdown table, which this
    // parser does not read. Documented here so a future change to the
    // table format is a deliberate decision, not silent drift.
    const tech = parseTechniques(TECH_REALM_HOME);
    assert.equal(tech.exists, true);
    assert.deepEqual(tech.learned, []);
    assert.deepEqual(tech.library, []);
  });
});

describe("parseDashboard (world player/<addr>)", () => {
  it("parses every field of the Wren dashboard", () => {
    const d = parseDashboard(DASHBOARD_WREN);
    assert.equal(d.exists, true);
    assert.equal(d.name, "Wren");
    assert.equal(d.stage, "Foundation Establishment");
    assert.equal(d.xp, 121);
    assert.equal(d.hp, 200);
    assert.equal(d.maxHp, 200);
    assert.equal(d.spirit, 160);
    assert.equal(d.maxSpirit, 160);
    assert.equal(d.reputation, 32);
    assert.equal(d.sectName, "Azure Sect");
    assert.equal(d.sectId, 1);
    assert.equal(d.breakthroughs, 2);
    assert.equal(d.failedBreakthroughs, 0);
    assert.equal(d.ascendant, false);
    assert.equal(d.nextChance, 80);
    assert.equal(d.artifactsOwned, 3);
    assert.equal(d.equipped, 3);
    assert.equal(d.techniquesLearned, 2);
    assert.equal(d.questsDone, 1);
    assert.equal(d.questsTotal, 4);
  });
});

describe("parseInventory (world player/<addr>/inventory)", () => {
  it("parses materials and the equipped artifact with provenance", () => {
    const inv = parseInventory(INVENTORY_WREN);
    assert.equal(inv.exists, true);
    assert.deepEqual(inv.materials, { spirit_herb: 3, iron_ore: 1, spirit_stone: 1 });
    assert.deepEqual(inv.artifacts, [{
      name: "Ember Blade", id: 7, rarity: "Rare", category: "Weapon",
      power: 25, defense: 0, spiritBonus: 0, equipped: true,
      provenance: "Forged by Wren from 3x iron_ore at Ashen Ruins — origin: Ashen Ruins",
    }]);
  });
});

describe("parseQuestStatus + parseGuardian (quests player/<addr>)", () => {
  it("parses quest checkboxes and the never-fought guardian", () => {
    const q = parseQuestStatus(QUESTS_WREN);
    assert.deepEqual(q.done, ["first-steps"]);
    assert.equal(q.total, 4);
    assert.equal(q.perQuest["ashen-guardian"], false);

    const g = parseGuardian(QUESTS_WREN);
    assert.equal(g.fought, false);
    assert.equal(g.power, 126);
    assert.equal(g.winChance, 36);
    assert.equal(g.guardianPower, 120);
    assert.equal(g.cooldownBlocks, 15);
  });

  it("parses the fought guardian (attempts, outcome, heights, power)", () => {
    const q = parseQuestStatus(QUESTS_FOUGHT);
    assert.deepEqual(q.done, ["first-steps", "ashen-guardian"]);

    const g = parseGuardian(QUESTS_FOUGHT);
    assert.equal(g.fought, true);
    assert.equal(g.attempts, 1);
    assert.equal(g.victories, 0);
    assert.equal(g.defeats, 1);
    assert.equal(g.lastOutcome, "defeat");
    assert.equal(g.lastHeight, 169);
    assert.equal(g.bestPower, 126);
    assert.equal(g.power, 126);
    assert.equal(g.winChance, 36);
    assert.equal(g.guardianPower, 120);
    assert.equal(g.cooldownBlocks, 15);
  });
});

describe("deriveProgress (checklist + journey)", () => {
  // The browser renders journey step 5 ("5 · Learn a technique",
  // JOURNEY[4] in app.js) from the same items.technique object as the
  // checklist, so flipping items.technique flips both.
  it("flips 'Learn a technique' (and journey step 5) to done when learned.length > 0", () => {
    const items = deriveProgress(
      parseDashboard(DASHBOARD_WREN),
      parseInventory(INVENTORY_WREN),
      parseTechniques(TECH_TWO_LEARNED),
      parseQuestStatus(QUESTS_WREN),
    );
    assert.equal(items.technique.state, "done");
    assert.match(items.technique.note, /Ninefold Body Tempering Lv2/);
    assert.match(items.technique.note, /Silent Mountain Meditation Lv5/);
  });

  it("leaves 'Learn a technique' as todo when nothing is learned", () => {
    const items = deriveProgress(
      parseDashboard(DASHBOARD_WREN),
      parseInventory(INVENTORY_WREN),
      parseTechniques(TECH_NONE_LEARNED),
      parseQuestStatus(QUESTS_WREN),
    );
    assert.equal(items.technique.state, "todo");
  });
});
