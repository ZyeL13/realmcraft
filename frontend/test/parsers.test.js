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
  parseLocations,
  parseQuests,
  parseRecipes,
  parseCultivation,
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

// World Render "world/locations" (realms/r1-world/render.gno,
// renderLocations). Sections in rules.locationIDs order; Desc/Danger
// verbatim from rules.GetLocation.
const LOCATIONS_MD = [
  "# The World — Locations",
  "",
  "Harvest with `Harvest(\"<location-id>\")`. Each location grants one material and then needs 10 blocks to recover before you can harvest it again.",
  "",
  "## Forgotten Mountain (`forgotten-mountain`)",
  "",
  "A cold, silent peak where spirit stones surface after storms.",
  "",
  "- Yields: Spirit Stone x1",
  "- Requires: Body Tempering",
  "- Danger: Thin air; falling rocks.",
  "",
  "## Azure River Valley (`azure-river`)",
  "",
  "Mist curls over blue water. Spirit herbs grow thick on the banks.",
  "",
  "- Yields: Spirit Herb x2",
  "- Requires: Mortal",
  "- Danger: Slippery stones; harmless.",
  "",
  "## Ashen Ruins (`ashen-ruins`)",
  "",
  "The burnt husk of an old sect. Iron ore glints in the rubble.",
  "",
  "- Yields: Iron Ore x2",
  "- Requires: Body Tempering",
  "- Danger: A regional guardian stalks the halls.",
  "",
  "## Spirit Beast Forest (`spirit-forest`)",
  "",
  "Ancient trees hum with qi. Beast cores can be taken from fallen beasts.",
  "",
  "- Yields: Beast Core x1",
  "- Requires: Qi Gathering",
  "- Danger: Spirit beasts defend their territory.",
  "",
  "## Ancient Sect Library (`sect-library`)",
  "",
  "Dusty shelves of forgotten manuals. Moon petals bloom between the pages.",
  "",
  "- Yields: Moon Petal x1",
  "- Requires: Qi Gathering",
  "- Danger: Cursed tomes whisper at night.",
  "",
  "## Celestial Trial Grounds (`celestial-trial`)",
  "",
  "Floating stones above a sea of clouds. Ancient shards rain from the sky.",
  "",
  "- Yields: Ancient Shard x1",
  "- Requires: Golden Core",
  "- Danger: Lightning trials. Only the strong ascend.",
  "",
].join("\n");

// World Render "world/quests" (realms/r1-world/render.gno,
// renderQuests). Desc/Requirement/Rewards verbatim from
// rules.GetQuest; the trailing "## The Ashen Guardian — combat"
// section is not a quest and must be skipped.
const QUESTS_MD = [
  "# Quests",
  "",
  "## First Steps (`first-steps`)",
  "",
  "Gather spirit herbs until you hold at least 3. The valley provides.",
  "",
  "- Requirement: Hold at least 3 Spirit Herbs.",
  "- Rewards: 50 XP, 20 spirit, reputation +2",
  "",
  "## The Ashen Guardian (`ashen-guardian`)",
  "",
  "Face the guardian of the Ashen Ruins in combat. Only Qi Gathering cultivators may try; victory completes the quest and grants its rewards.",
  "",
  "- Requirement: Defeat the Ashen Guardian with FightGuardian (Qi Gathering+, 30 spirit + 1 Spirit Herb per attempt, 15-block cooldown; power = stage*20 + equipped power + equipped defense/2 + technique levels*10 + equipped spirit bonus/5; win chance 10-90% vs guardian power 120).",
  "- Rewards: 150 XP, 0 spirit, Spirit Stone x1, reputation +10",
  "",
  "## Craftsman's Proof (`craftsmans-proof`)",
  "",
  "Forge any artifact with your own hands and show it to the world.",
  "",
  "- Requirement: Forge any artifact with your own hands.",
  "- Rewards: 200 XP, 50 spirit, reputation +15",
  "",
  "## Sect Oath (`sect-oath`)",
  "",
  "Swear yourself to a sect. The sect remembers its oathsworn.",
  "",
  "- Requirement: Be a member of any sect.",
  "- Rewards: 80 XP, 10 spirit, reputation +5",
  "",
  "## The Ashen Guardian — combat",
  "",
  "Challenge the guardian with `FightGuardian()` on `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests`. Each attempt costs 30 spirit + 1 Spirit Herb and attempts are 15 blocks apart.",
  "",
  "Combat power = stage x20 + equipped artifact power + equipped defense / 2 + total technique levels x10 + equipped spirit bonus / 5. The guardian's power is 120; win chance is 30% at even power, +/-1% per power above/below, clamped to 10-90%. The roll is deterministic (block height, your address, attempt count) — choose an auspicious hour. Defeat costs 20 HP (never below 1); victory completes the quest, grants its rewards, and restores HP to full.",
  "",
].join("\n");

// Crafting realm Render "" (realms/r7-crafting/render.gno). Recipes in
// recipeIDs order; stats/materials/origin verbatim from rules.GetRecipe.
const RECIPES_MD = [
  "# RealmCraft — Crafting",
  "",
  "The forge turns gathered materials into living artifacts. Crafting consumes the recipe's materials and mints one artifact, recording you as its crafter.",
  "",
  "- Artifacts crafted (all cultivators): 3",
  "",
  "## Recipes",
  "",
  "### Ember Blade (`ember-blade`)",
  "",
  "- Result: **Ember Blade** — Rare Weapon (Power 25, Defense 0, Spirit Bonus 0)",
  "- Materials: 3x iron_ore",
  "- Material origin: Ashen Ruins",
  "",
  "### Ring of Flowing Qi (`spirit-ring`)",
  "",
  "- Result: **Ring of Flowing Qi** — Epic Ring (Power 0, Defense 0, Spirit Bonus 30)",
  "- Materials: 2x spirit_herb + 1x spirit_stone",
  "- Material origin: Azure River Valley",
  "",
  "### Mountain Heart Plate (`mountain-plate`)",
  "",
  "- Result: **Mountain Heart Plate** — Epic Armor (Power 0, Defense 30, Spirit Bonus 0)",
  "- Materials: 2x iron_ore + 1x beast_core",
  "- Material origin: Spirit Beast Forest",
  "",
].join("\n");

// World Render "player/<addr>/cultivation" (realms/r1-world/render.gno,
// renderCultivation). Wren at Foundation Establishment; stage rows are
// rules.StageReq transitions, current stage marked "> ", Ascendant has
// no "— next:" tail.
const CULTIVATION_WREN = [
  "# Wren — Cultivation",
  "",
  "- Stage: **Foundation Establishment**",
  "- XP: 121",
  "- Spirit: 160/160",
  "- Breakthroughs: 2 (failed: 0)",
  "",
  "## Path of stages",
  "",
  "  Mortal — next: 50 XP, 20 spirit, 100% chance",
  "  Body Tempering — next: 150 XP, 40 spirit, 100% chance",
  "  Qi Gathering — next: 400 XP, 80 spirit, Spirit Stone x1, 90% chance",
  "> Foundation Establishment — next: 1000 XP, 150 spirit, Spirit Stone x2, 80% chance",
  "  Golden Core — next: 2500 XP, 250 spirit, Beast Core x1, 70% chance",
  "  Nascent Soul — next: 6000 XP, 400 spirit, Ancient Shard x1, 60% chance",
  "  Soul Transformation — next: 15000 XP, 600 spirit, Ancient Shard x2, 50% chance",
  "  Ascendant",
  "",
  "The breakthrough roll is deterministic: it depends on the block height, your address, and your attempt count. Success iff the roll is below the chance — choose an auspicious hour. It is timing-manipulable by design, not secure randomness.",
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
    // Extended fields (L-02): next-breakthrough costs + cultivate readiness.
    assert.equal(d.nextXp, 1000);
    assert.equal(d.nextSpirit, 150);
    assert.equal(d.nextMaterial, "Spirit Stone");
    assert.equal(d.nextMaterialAmt, 2);
    assert.equal(d.nextChance, 80);
    assert.equal(d.cultivateReady, true);
    assert.equal(d.cultivateReadyIn, 0);
    assert.equal(d.cultivateReadyHeight, null);
  });

  it("parses a cultivate cooldown (ready in N blocks, height H)", () => {
    const md = DASHBOARD_WREN.replace(
      "- Cultivate: ready now",
      "- Cultivate: ready in 3 blocks (height 200)");
    const d = parseDashboard(md);
    assert.equal(d.cultivateReady, false);
    assert.equal(d.cultivateReadyIn, 3);
    assert.equal(d.cultivateReadyHeight, 200);
    assert.equal(d.nextXp, 1000);
  });

  it("parses an Ascendant dashboard (no next breakthrough, no costs)", () => {
    const md = DASHBOARD_WREN.replace(
      "- Next breakthrough: 1000 XP, 150 spirit, Spirit Stone x2 — 80% chance",
      "- Next stage: none — Ascendant, the peak of the path.");
    const d = parseDashboard(md);
    assert.equal(d.ascendant, true);
    assert.equal(d.nextXp, null);
    assert.equal(d.nextSpirit, null);
    assert.equal(d.nextMaterial, null);
    assert.equal(d.nextMaterialAmt, null);
    assert.equal(d.nextChance, null);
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

describe("parseLocations (world world/locations)", () => {
  it("parses all 6 locations in display order with every field", () => {
    const { locations } = parseLocations(LOCATIONS_MD);
    assert.equal(locations.length, 6);
    assert.deepEqual(locations.map((l) => l.id), [
      "forgotten-mountain", "azure-river", "ashen-ruins",
      "spirit-forest", "sect-library", "celestial-trial",
    ]);
    assert.deepEqual(locations[0], {
      name: "Forgotten Mountain", id: "forgotten-mountain",
      desc: "A cold, silent peak where spirit stones surface after storms.",
      yieldName: "Spirit Stone", yieldAmt: 1, minStage: "Body Tempering",
      danger: "Thin air; falling rocks.",
    });
    assert.deepEqual(locations[1], {
      name: "Azure River Valley", id: "azure-river",
      desc: "Mist curls over blue water. Spirit herbs grow thick on the banks.",
      yieldName: "Spirit Herb", yieldAmt: 2, minStage: "Mortal",
      danger: "Slippery stones; harmless.",
    });
    assert.deepEqual(locations[5], {
      name: "Celestial Trial Grounds", id: "celestial-trial",
      desc: "Floating stones above a sea of clouds. Ancient shards rain from the sky.",
      yieldName: "Ancient Shard", yieldAmt: 1, minStage: "Golden Core",
      danger: "Lightning trials. Only the strong ascend.",
    });
  });

  it("yields null for a missing field instead of guessing", () => {
    const md = LOCATIONS_MD.replace(
      "- Danger: Slippery stones; harmless.\n", "");
    const { locations } = parseLocations(md);
    assert.equal(locations.length, 6);
    assert.equal(locations[1].danger, null);
    assert.equal(locations[1].yieldName, "Spirit Herb");
  });

  it("returns an empty list for a page with no location sections", () => {
    assert.deepEqual(parseLocations("# The World — Locations\n\nNo locations here.\n"), { locations: [] });
    assert.deepEqual(parseLocations(""), { locations: [] });
  });
});

describe("parseQuests (world world/quests)", () => {
  it("parses all 4 quests with requirements and rewards", () => {
    const { quests } = parseQuests(QUESTS_MD);
    assert.equal(quests.length, 4);
    assert.deepEqual(quests[0], {
      name: "First Steps", id: "first-steps",
      desc: "Gather spirit herbs until you hold at least 3. The valley provides.",
      requirement: "Hold at least 3 Spirit Herbs.",
      rewardXp: 50, rewardSpirit: 20, rewardMaterial: null,
      rewardMaterialAmt: null, rewardReputation: 2,
    });
    assert.deepEqual(quests[1], {
      name: "The Ashen Guardian", id: "ashen-guardian",
      desc: "Face the guardian of the Ashen Ruins in combat. Only Qi Gathering cultivators may try; victory completes the quest and grants its rewards.",
      requirement: "Defeat the Ashen Guardian with FightGuardian (Qi Gathering+, 30 spirit + 1 Spirit Herb per attempt, 15-block cooldown; power = stage*20 + equipped power + equipped defense/2 + technique levels*10 + equipped spirit bonus/5; win chance 10-90% vs guardian power 120).",
      rewardXp: 150, rewardSpirit: 0, rewardMaterial: "Spirit Stone",
      rewardMaterialAmt: 1, rewardReputation: 10,
    });
    assert.equal(quests[2].rewardXp, 200);
    assert.equal(quests[2].rewardSpirit, 50);
    assert.equal(quests[3].rewardReputation, 5);
  });

  it("skips the trailing guardian-combat section (not a quest)", () => {
    const { quests } = parseQuests(QUESTS_MD);
    assert.equal(quests.some((q) => q.id === "combat"), false);
    assert.equal(quests.length, 4);
  });

  it("returns an empty list for a page with no quest sections", () => {
    assert.deepEqual(parseQuests("# Quests\n\n"), { quests: [] });
  });
});

describe("parseRecipes (crafting realm home)", () => {
  it("parses the total and all 3 recipes with stats, materials, origin", () => {
    const out = parseRecipes(RECIPES_MD);
    assert.equal(out.totalCrafted, 3);
    assert.equal(out.recipes.length, 3);
    assert.deepEqual(out.recipes[0], {
      name: "Ember Blade", id: "ember-blade", resultName: "Ember Blade",
      rarity: "Rare", category: "Weapon", power: 25, defense: 0,
      spiritBonus: 0, materials: [{ id: "iron_ore", amt: 3 }],
      materialsRaw: "3x iron_ore", origin: "Ashen Ruins",
    });
    assert.deepEqual(out.recipes[1].materials, [
      { id: "spirit_herb", amt: 2 }, { id: "spirit_stone", amt: 1 },
    ]);
    assert.equal(out.recipes[1].resultName, "Ring of Flowing Qi");
    assert.equal(out.recipes[1].rarity, "Epic");
    assert.equal(out.recipes[1].spiritBonus, 30);
    assert.equal(out.recipes[1].origin, "Azure River Valley");
    assert.deepEqual(out.recipes[2].materials, [
      { id: "iron_ore", amt: 2 }, { id: "beast_core", amt: 1 },
    ]);
    assert.equal(out.recipes[2].defense, 30);
  });

  it("returns an empty list for a page with no recipe sections", () => {
    const out = parseRecipes("# RealmCraft — Crafting\n\n- Artifacts crafted (all cultivators): 0\n");
    assert.equal(out.totalCrafted, 0);
    assert.deepEqual(out.recipes, []);
  });
});

describe("parseCultivation (world player/<addr>/cultivation)", () => {
  it("parses the header fields and the full 8-stage path", () => {
    const c = parseCultivation(CULTIVATION_WREN);
    assert.equal(c.exists, true);
    assert.equal(c.name, "Wren");
    assert.equal(c.stage, "Foundation Establishment");
    assert.equal(c.xp, 121);
    assert.equal(c.spirit, 160);
    assert.equal(c.maxSpirit, 160);
    assert.equal(c.breakthroughs, 2);
    assert.equal(c.failedBreakthroughs, 0);
    assert.equal(c.stages.length, 8);
    assert.deepEqual(c.stages.map((s) => s.stage), [
      "Mortal", "Body Tempering", "Qi Gathering", "Foundation Establishment",
      "Golden Core", "Nascent Soul", "Soul Transformation", "Ascendant",
    ]);
    // Only the current stage is marked.
    assert.deepEqual(c.stages.map((s) => s.current),
      [false, false, false, true, false, false, false, false]);
    // Costs are rules.StageReq transitions.
    assert.deepEqual(c.stages[0], {
      stage: "Mortal", current: false, xpCost: 50, spiritCost: 20,
      matName: null, matAmt: null, chance: 100,
    });
    assert.deepEqual(c.stages[2], {
      stage: "Qi Gathering", current: false, xpCost: 400, spiritCost: 80,
      matName: "Spirit Stone", matAmt: 1, chance: 90,
    });
    assert.deepEqual(c.stages[3], {
      stage: "Foundation Establishment", current: true, xpCost: 1000,
      spiritCost: 150, matName: "Spirit Stone", matAmt: 2, chance: 80,
    });
    assert.deepEqual(c.stages[6], {
      stage: "Soul Transformation", current: false, xpCost: 15000,
      spiritCost: 600, matName: "Ancient Shard", matAmt: 2, chance: 50,
    });
    // Ascendant has no next breakthrough: all costs null.
    assert.deepEqual(c.stages[7], {
      stage: "Ascendant", current: false, xpCost: null, spiritCost: null,
      matName: null, matAmt: null, chance: null,
    });
  });

  it("returns exists:false for an unknown cultivator", () => {
    const c = parseCultivation("# Unknown cultivator\n\nNo character exists for `g1nobody`.\n");
    assert.equal(c.exists, false);
    assert.deepEqual(c.stages, []);
  });
});
