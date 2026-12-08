// RealmCraft demo frontend — live data only.
//
// Every number on this page that claims to be chain state comes from a real
// query to the selected RPC (default: local gnodev http://127.0.0.1:26657;
// switchable to Onyx https://rpc.onyx.testnets.gno.land:443, or any URL via
// ?rpc=). Nothing is simulated, hardcoded, or invented: if the realm is not
// deployed on the selected chain, the chain answers InvalidPkgPathError and
// that error is shown verbatim. If the browser blocks the request (CORS),
// that is shown too, with the equivalent curl command.
//
// Data sources (all Render, parsed — never guessed):
//   world  /player/<addr>              dashboard (stage/XP/spirit/sect/quests count)
//   world  /player/<addr>/inventory    materials + artifacts + provenance
//   world  /player/<addr>/techniques   learned techniques + library (sect-bound flags)
//   quests /player/<addr>              per-quest [x]/[ ] completion + Ashen Guardian
//                                        record (attempts/victories/defeats/last
//                                        outcome/best power/win chance)
//   world  /leaderboard                top 10 by XP (page 1)
//   world  /leaderboard/<offset>       leaderboard page at that offset (10 per
//                                        page), with the total — Next/Prev page
//                                        through real pages (Phase-3 route)
//   world  ""                          home: total characters registered
//
// Phase-3 status (checked 30 Nov 2026 against realms/ + docs/CONTRACTS.md):
//   - FightGuardian EXISTS in realms/r8-quests/quests.gno:
//     FightGuardian() (bool, string) on the quests realm — no args besides
//     the implicit caller. Per attempt: 30 spirit + 1 spirit_herb, 15-block
//     cooldown, defeat -20 HP (floor 1), victory restores HP to full and
//     grants the ashen-guardian quest reward once. CompleteQuest
//     ashen-guardian is NOT a second claim path: it panics unless the
//     guardian is already defeated. The Guardian panel reads the live
//     record from quests Render player/<addr> and shows the real
//     FightGuardian command.
//   - Paged leaderboard EXISTS: world Render "leaderboard/<offset>" returns
//     TopPlayers(offset, 10) plus the total. loadLeaderboard() pages
//     through it; Next/Prev enable exactly when more pages exist.
//   - Per-sect technique registry EXISTS: techniques.sectTechniques is
//     sect ID -> set of technique IDs, written only by
//     RegisterSectTechnique / RevokeSectTechnique (sects realm, leader
//     only). Technique.SectID is legacy/unused (always 0); a sect-bound
//     art (OriginRealm == RealmSects) is learnable only in a sect where
//     it is registered, and learned levels are kept on leaving a sect.
//     Render does NOT say which sects registered a given art — the
//     library line reads "sect-bound (registered per sect)" with no sect
//     number — so the Techniques panel reports that honestly instead of
//     claiming an unlock.
//   - Wire-format note (verified live 30 Nov 2026 against local gnodev):
//     local gnodev puts Render markdown in ResponseBase.Data, not in
//     Value (Onyx puts it in Value). qrender() reads Value first, then
//     Data, so the page works against both.
//
// Pure parsers are exported under module.exports when loaded in Node so
// they can be unit-tested against real Render markdown fixtures
// (see frontend/README.md "Verification"). In the browser the DOM wiring
// runs instead.

(function () {
  "use strict";

  // ---------------------------------------------------------------- presets
  var PRESETS = {
    local: { rpc: "http://127.0.0.1:26657", chainId: "dev", label: "Local gnodev" },
    onyx: { rpc: "https://rpc.onyx.testnets.gno.land:443", chainId: "onyx-1", label: "Onyx testnet" }
  };
  var WORLD_PKG = "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world";
  var QUESTS_PKG = "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests";
  var KEY_NAME = "wanderer";

  var STAGES = ["Mortal", "Body Tempering", "Qi Gathering",
    "Foundation Establishment", "Golden Core", "Nascent Soul",
    "Soul Transformation", "Ascendant"];
  var QUEST_NAME_TO_ID = {
    "First Steps": "first-steps",
    "The Ashen Guardian": "ashen-guardian",
    "Craftsman's Proof": "craftsmans-proof",
    "Sect Oath": "sect-oath"
  };
  var MATERIAL_NAME_TO_ID = {
    "Spirit Herb": "spirit_herb", "Iron Ore": "iron_ore",
    "Spirit Stone": "spirit_stone", "Beast Core": "beast_core",
    "Moon Petal": "moon_petal", "Ancient Shard": "ancient_shard"
  };
  // Starter grant from rules.StarterMaterials(): spirit_herb x2, iron_ore x1.
  var STARTER = { spirit_herb: 2, iron_ore: 1 };

  // gnokey command templates; {CHAIN} and {REMOTE} are replaced from the
  // live endpoint selection (see refreshCommands).
  var CMD_TEMPLATES = {
    create: 'gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players --func CreateCharacter --args "YourName" --gas-fee 5000ugnot --gas-wanted 5000000 --chainid {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    harvest: 'gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world --func Harvest --args azure-river --gas-fee 5000ugnot --gas-wanted 5000000 --chainid {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    cultivate: 'gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation --func Cultivate --gas-fee 5000ugnot --gas-wanted 5000000 --chainid {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    breakthrough: 'gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation --func Breakthrough --gas-fee 5000ugnot --gas-wanted 5000000 --chainid {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    craft: 'gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting --func Craft --args ember-blade --gas-fee 5000ugnot --gas-wanted 5000000 --chainid {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    quest: 'gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func CompleteQuest --args first-steps --gas-fee 5000ugnot --gas-wanted 5000000 --chainid {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    sect: 'gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects --func CreateSect --args "Azure Sect" --args "The river remembers." --gas-fee 5000ugnot --gas-wanted 5000000 --chainid {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    guardian: 'gnokey maketx call --pkgpath gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests --func FightGuardian --gas-fee 5000ugnot --gas-wanted 5000000 --chainid {CHAIN} --remote {REMOTE} ' + KEY_NAME
  };

  var state = {
    rpc: PRESETS.local.rpc,
    chainId: PRESETS.local.chainId, // replaced by /status network when known
    network: null,
    height: null,
    statusOk: false,
    deployed: null, // null = unknown, true = Render answered, false = InvalidPkgPathError
    deployError: null,
    lbPage: 1,
    lbEntries: [],
    lbTotal: null,
    playerAddr: null,
    player: null
  };

  // ------------------------------------------------------------------ base64
  function b64encode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function b64decode(b64) {
    var bin = atob(b64.replace(/\s/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // ------------------------------------------------------------ pure parsers
  // All parsers take the exact markdown Render returns (see render.gno in
  // each realm) and return plain objects. They never invent fields Render
  // does not emit; missing lines yield null/0, and callers render those as
  // "unknown — query the chain".

  function parseDashboard(md) {
    if (/^# Unknown cultivator/m.test(md)) return { exists: false };
    var out = { exists: true };
    var m;
    m = md.match(/^# (.+)$/m); out.name = m ? m[1].trim() : null;
    m = md.match(/^- Stage: \*\*(.+?)\*\*/m); out.stage = m ? m[1] : null;
    m = md.match(/^- XP: (\d+)/m); out.xp = m ? parseInt(m[1], 10) : null;
    m = md.match(/^- HP: (\d+)\/(\d+)/m);
    out.hp = m ? parseInt(m[1], 10) : null; out.maxHp = m ? parseInt(m[2], 10) : null;
    m = md.match(/^- Spirit: (\d+)\/(\d+)/m);
    out.spirit = m ? parseInt(m[1], 10) : null; out.maxSpirit = m ? parseInt(m[2], 10) : null;
    m = md.match(/^- Reputation: (\d+)/m); out.reputation = m ? parseInt(m[1], 10) : null;
    m = md.match(/^- Sect: \*\*(.+?)\*\* \(#(\d+)\)/m);
    if (m) { out.sectName = m[1]; out.sectId = parseInt(m[2], 10); }
    else {
      m = md.match(/^- Sect: #(\d+)/m);
      if (m) { out.sectName = null; out.sectId = parseInt(m[1], 10); }
      else { out.sectName = null; out.sectId = 0; }
    }
    m = md.match(/^- Breakthroughs: (\d+) \(failed: (\d+)\)/m);
    out.breakthroughs = m ? parseInt(m[1], 10) : null;
    out.failedBreakthroughs = m ? parseInt(m[2], 10) : null;
    out.ascendant = /Next stage: none/.test(md);
    m = md.match(/— (\d+)% chance/m); out.nextChance = m ? parseInt(m[1], 10) : null;
    // Next-breakthrough costs (audit L-02: the old parser extracted only
    // the chance). Line: "- Next breakthrough: 1000 XP, 150 spirit,
    // Spirit Stone x2 — 80% chance" (material segment absent when the
    // stage needs none); Ascendant emits "- Next stage: none — ...".
    m = md.match(/^- Next breakthrough: (\d+) XP, (\d+) spirit(?:, (.+?) x(\d+))? — (\d+)% chance/m);
    if (m) {
      out.nextXp = parseInt(m[1], 10);
      out.nextSpirit = parseInt(m[2], 10);
      out.nextMaterial = m[3] || null;
      out.nextMaterialAmt = m[4] ? parseInt(m[4], 10) : null;
      out.nextChance = parseInt(m[5], 10);
    } else {
      out.nextXp = null; out.nextSpirit = null;
      out.nextMaterial = null; out.nextMaterialAmt = null;
    }
    // Cultivate readiness (UP-09): "- Cultivate: ready now" or
    // "- Cultivate: ready in N blocks (height H)".
    if (/^- Cultivate: ready now/m.test(md)) {
      out.cultivateReady = true; out.cultivateReadyIn = 0; out.cultivateReadyHeight = null;
    } else {
      m = md.match(/^- Cultivate: ready in (\d+) blocks \(height (\d+)\)/m);
      if (m) {
        out.cultivateReady = false;
        out.cultivateReadyIn = parseInt(m[1], 10);
        out.cultivateReadyHeight = parseInt(m[2], 10);
      } else {
        out.cultivateReady = null; out.cultivateReadyIn = null; out.cultivateReadyHeight = null;
      }
    }
    m = md.match(/^- Artifacts: (\d+) owned \((\d+) equipped\)/m);
    out.artifactsOwned = m ? parseInt(m[1], 10) : null;
    out.equipped = m ? parseInt(m[2], 10) : null;
    m = md.match(/^- Techniques learned: (\d+)/m);
    out.techniquesLearned = m ? parseInt(m[1], 10) : null;
    m = md.match(/^- Quests completed: (\d+) of (\d+)/m);
    out.questsDone = m ? parseInt(m[1], 10) : null;
    out.questsTotal = m ? parseInt(m[2], 10) : null;
    return out;
  }

  function parseInventory(md) {
    var out = { materials: {}, artifacts: [] };
    if (/^# Unknown cultivator/m.test(md)) return { exists: false, materials: {}, artifacts: [] };
    out.exists = true;
    var lines = md.split("\n");
    var inMats = false, inArts = false;
    var cur = null;
    lines.forEach(function (line) {
      if (/^## Materials/.test(line)) { inMats = true; inArts = false; return; }
      if (/^## Artifacts/.test(line)) { inMats = false; inArts = true; return; }
      if (inMats) {
        var mm = line.match(/^- (.+?) x(\d+)$/);
        if (mm && MATERIAL_NAME_TO_ID[mm[1]]) {
          out.materials[MATERIAL_NAME_TO_ID[mm[1]]] = parseInt(mm[2], 10);
        }
      } else if (inArts) {
        var am = line.match(/^- \*\*(.+?)\*\* \(#(\d+)\) — (.+?) (.+?) — Power (-?\d+), Defense (-?\d+), Spirit \+(-?\d+)( \[equipped\])?$/);
        if (am) {
          cur = { name: am[1], id: parseInt(am[2], 10), rarity: am[3], category: am[4],
            power: parseInt(am[5], 10), defense: parseInt(am[6], 10),
            spiritBonus: parseInt(am[7], 10), equipped: !!am[8], provenance: "" };
          out.artifacts.push(cur);
        } else {
          var pm = line.match(/^\s+Provenance: (.+)$/);
          if (pm && cur) cur.provenance = pm[1];
        }
      }
    });
    return out;
  }

  function parseTechniques(md) {
    var out = { learned: [], library: [] };
    if (/^# Unknown cultivator/m.test(md)) return { exists: false, learned: [], library: [] };
    out.exists = true;
    var lines = md.split("\n");
    var section = "";
    lines.forEach(function (line) {
      if (/^## Learned/.test(line)) { section = "learned"; return; }
      if (/^## Library/.test(line)) { section = "library"; return; }
      if (section === "learned") {
        // UP-21 emitter format (world renderTechniques, same as the
        // techniques realm player page): "- **Name** (`id`) — level N/M
        // — K spirit per level — level up with `LearnTechnique("id")`"
        // while below max, "— max level" at max. The LearnTechnique id
        // must match the backticked id (\2): a line whose ids disagree
        // is not a learned technique, it is a corrupt/drifted line.
        var lm = line.match(/^- \*\*(.+?)\*\* \(`(.+?)`\) — level (\d+)\/(\d+) — \d+ spirit per level — (?:level up with `LearnTechnique\("\2"\)`|max level)$/);
        if (lm) out.learned.push({ id: lm[2], name: lm[1], level: parseInt(lm[3], 10), max: parseInt(lm[4], 10) });
      } else if (section === "library") {
        // Render emits sect-bound arts as ", sect-bound (registered per
        // sect)" with NO sect number: binding lives in the per-sect
        // registry (techniques.sectTechniques), not in the technique
        // table, so sectId is always 0 here and sectBound is the honest
        // flag. Technique.SectID is legacy/unused (always 0).
        var bm = line.match(/^- \*\*(.+?)\*\* \(`(.+?)`\) — requires (.+?), (\d+) spirit, max level (\d+)(, requires (.+?))?(, sect-bound \(registered per sect\))?$/);
        if (bm) {
          out.library.push({ name: bm[1], id: bm[2], minStage: bm[3],
            cost: parseInt(bm[4], 10), max: parseInt(bm[5], 10),
            prereq: bm[7] || "", sectId: 0, sectBound: !!bm[8] });
        }
      }
    });
    return out;
  }

  function parseQuestStatus(md) {
    // quests realm Render "player/<addr>": "- [x] **Name** — <requirement>".
    var out = { done: [], perQuest: {}, total: 0 };
    md.split("\n").forEach(function (line) {
      var m = line.match(/^- \[([ x])\] \*\*(.+?)\*\* — /);
      if (m) {
        var id = QUEST_NAME_TO_ID[m[2]];
        if (id) {
          out.total++;
          out.perQuest[id] = (m[1] === "x");
          if (m[1] === "x") out.done.push(id);
        }
      }
    });
    return out;
  }

  function parseGuardian(md) {
    // Quests realm Render "player/<addr>", "## The Ashen Guardian" section.
    // Never fought: "Never fought. Combat power N — win chance M% against
    // guardian power P." Fought: "Attempts: A — Victories: V — Defeats: D",
    // "Last outcome: <victory|defeat> (height H)", "Best power: B —
    // current power C — win chance M%". Footer: "attempts are N blocks
    // apart." Missing lines yield null, never invented numbers.
    var out = { fought: false, attempts: 0, victories: 0, defeats: 0,
      lastOutcome: null, lastHeight: null, bestPower: null,
      power: null, winChance: null, guardianPower: null,
      cooldownBlocks: null };
    if (!md) return out;
    var m;
    m = md.match(/Never fought\. Combat power (\d+) — win chance (\d+)% against guardian power (\d+)\./);
    if (m) {
      out.power = parseInt(m[1], 10);
      out.winChance = parseInt(m[2], 10);
      out.guardianPower = parseInt(m[3], 10);
    }
    m = md.match(/^Attempts: (\d+) — Victories: (\d+) — Defeats: (\d+)$/m);
    if (m) {
      out.fought = true;
      out.attempts = parseInt(m[1], 10);
      out.victories = parseInt(m[2], 10);
      out.defeats = parseInt(m[3], 10);
    }
    m = md.match(/^Last outcome: (\S+) \(height (\d+)\)$/m);
    if (m) { out.lastOutcome = m[1]; out.lastHeight = parseInt(m[2], 10); }
    m = md.match(/^Best power: (\d+) — current power (\d+) — win chance (\d+)%$/m);
    if (m) {
      out.bestPower = parseInt(m[1], 10);
      out.power = parseInt(m[2], 10);
      out.winChance = parseInt(m[3], 10);
    }
    m = md.match(/attempts are (\d+) blocks apart/);
    if (m) out.cooldownBlocks = parseInt(m[1], 10);
    // The fought branch does not repeat the guardian's power, but the
    // ashen-guardian requirement line in the same markdown does
    // ("win chance 10-90% vs guardian power 120").
    if (out.guardianPower === null) {
      m = md.match(/vs guardian power (\d+)/);
      if (m) out.guardianPower = parseInt(m[1], 10);
    }
    return out;
  }

  function parseLeaderboard(md) {
    // World Render "leaderboard" or "leaderboard/<offset>":
    // "Showing X of Y cultivators." then "N. **Name** — Stage — XP" lines
    // (ranks are absolute: offset + position). An offset past the end
    // renders "Showing 0 of Y" + "No cultivators yet."; a route the
    // deployed realm does not know renders the "mists shift" page.
    var out = { entries: [], empty: false, total: null, unknownPath: false };
    if (/The mists shift/.test(md)) { out.unknownPath = true; return out; }
    var t = md.match(/Showing (\d+) of (\d+) cultivators/);
    if (t) out.total = parseInt(t[2], 10);
    if (/No cultivators yet/.test(md)) { out.empty = true; return out; }
    md.split("\n").forEach(function (line) {
      var m = line.match(/^(\d+)\. \*\*(.+?)\*\* — (.+?) — (\d+) XP$/);
      if (m) out.entries.push({ rank: parseInt(m[1], 10), name: m[2],
        stage: m[3], xp: parseInt(m[4], 10) });
    });
    return out;
  }

  function parseHomeTotals(md) {
    var m = md.match(/^- Characters registered: (\d+)/m);
    var a = md.match(/^- Artifacts forged: (\d+)/m);
    return { players: m ? parseInt(m[1], 10) : null,
      artifacts: a ? parseInt(a[1], 10) : null };
  }

  function parseLocations(md) {
    // World Render "world/locations" (realms/r1-world/render.gno,
    // renderLocations): "# The World — Locations", intro line, then per
    // location "## <Name> (`<id>`)", desc, "- Yields: <Material> x<N>",
    // "- Requires: <Stage>", "- Danger: <text>". Sections arrive in
    // rules.locationIDs order. A missing field is null (unknown), never
    // guessed; a section with no heading id is not a location.
    var out = { locations: [] };
    if (!md) return out;
    md.split(/^## /m).slice(1).forEach(function (sec) {
      var lines = sec.split("\n");
      var hm = lines[0].match(/^(.+?) \(`(.+?)`\)\s*$/);
      if (!hm) return;
      var loc = { name: hm[1].trim(), id: hm[2], desc: null,
        yieldName: null, yieldAmt: null, minStage: null, danger: null };
      lines.slice(1).forEach(function (line) {
        var ym = line.match(/^- Yields: (.+?) x(\d+)$/);
        if (ym) { loc.yieldName = ym[1]; loc.yieldAmt = parseInt(ym[2], 10); return; }
        var rm = line.match(/^- Requires: (.+)$/);
        if (rm) { loc.minStage = rm[1].trim(); return; }
        var dm = line.match(/^- Danger: (.+)$/);
        if (dm) { loc.danger = dm[1].trim(); return; }
        if (line.trim() !== "" && loc.desc === null) loc.desc = line.trim();
      });
      out.locations.push(loc);
    });
    return out;
  }

  function parseQuests(md) {
    // World Render "world/quests" (realms/r1-world/render.gno,
    // renderQuests): "# Quests", then per quest "## <Name> (`<id>`)",
    // desc, "- Requirement: <text>", "- Rewards: <XP> XP, <Spirit>
    // spirit[, <Material> x<N>], reputation +<N>". The trailing
    // "## The Ashen Guardian — combat" section is not a quest: it has
    // no backticked id and no Requirement line, so it is skipped.
    var out = { quests: [] };
    if (!md) return out;
    md.split(/^## /m).slice(1).forEach(function (sec) {
      var lines = sec.split("\n");
      var hm = lines[0].match(/^(.+?) \(`(.+?)`\)\s*$/);
      if (!hm) return;
      var q = { name: hm[1].trim(), id: hm[2], desc: null, requirement: null,
        rewardXp: null, rewardSpirit: null, rewardMaterial: null,
        rewardMaterialAmt: null, rewardReputation: null };
      lines.slice(1).forEach(function (line) {
        var rm = line.match(/^- Requirement: (.+)$/);
        if (rm) { q.requirement = rm[1].trim(); return; }
        var wm = line.match(/^- Rewards: (\d+) XP, (\d+) spirit(?:, (.+?) x(\d+))?, reputation \+(\d+)$/);
        if (wm) {
          q.rewardXp = parseInt(wm[1], 10);
          q.rewardSpirit = parseInt(wm[2], 10);
          q.rewardMaterial = wm[3] || null;
          q.rewardMaterialAmt = wm[4] ? parseInt(wm[4], 10) : null;
          q.rewardReputation = parseInt(wm[5], 10);
          return;
        }
        if (line.trim() !== "" && q.desc === null) q.desc = line.trim();
      });
      if (q.requirement === null) return; // not a quest section
      out.quests.push(q);
    });
    return out;
  }

  function parseRecipes(md) {
    // Crafting realm Render "" (realms/r7-crafting/render.gno):
    // "# RealmCraft — Crafting", "- Artifacts crafted (all
    // cultivators): N", "## Recipes", then per recipe
    // "### <Name> (`<id>`)", "- Result: **<Name>** — <Rarity>
    // <Category> (Power N, Defense N, Spirit Bonus N)",
    // "- Materials: 3x iron_ore" / "2x spirit_herb + 1x spirit_stone",
    // "- Material origin: <text>". Materials are recipe IDs
    // (snake_case) as the emitter prints them.
    var out = { totalCrafted: null, recipes: [] };
    if (!md) return out;
    var tm = md.match(/^- Artifacts crafted \(all cultivators\): (\d+)/m);
    if (tm) out.totalCrafted = parseInt(tm[1], 10);
    md.split(/^### /m).slice(1).forEach(function (sec) {
      var lines = sec.split("\n");
      var hm = lines[0].match(/^(.+?) \(`(.+?)`\)\s*$/);
      if (!hm) return;
      var r = { name: hm[1].trim(), id: hm[2], resultName: null, rarity: null,
        category: null, power: null, defense: null, spiritBonus: null,
        materials: [], materialsRaw: null, origin: null };
      lines.slice(1).forEach(function (line) {
        var rm = line.match(/^- Result: \*\*(.+?)\*\* — (.+?) (.+?) \(Power (-?\d+), Defense (-?\d+), Spirit Bonus (-?\d+)\)$/);
        if (rm) {
          r.resultName = rm[1]; r.rarity = rm[2]; r.category = rm[3];
          r.power = parseInt(rm[4], 10); r.defense = parseInt(rm[5], 10);
          r.spiritBonus = parseInt(rm[6], 10);
          return;
        }
        var mm = line.match(/^- Materials: (.+)$/);
        if (mm) {
          r.materialsRaw = mm[1].trim();
          mm[1].split(" + ").forEach(function (part) {
            var pm = part.match(/^(\d+)x (\S+)$/);
            if (pm) r.materials.push({ id: pm[2], amt: parseInt(pm[1], 10) });
          });
          return;
        }
        var om = line.match(/^- Material origin: (.+)$/);
        if (om) { r.origin = om[1].trim(); return; }
      });
      out.recipes.push(r);
    });
    return out;
  }

  function parseCultivation(md) {
    // World Render "player/<addr>/cultivation" (realms/r1-world/
    // render.gno, renderCultivation): "# <Name> — Cultivation",
    // "- Stage: **<Stage>**", "- XP: N", "- Spirit: N/M",
    // "- Breakthroughs: N (failed: N)", "## Path of stages", then one
    // line per stage: "> <Name> — next: <XP> XP, <Spirit> spirit[,
    // <Material> x<N>], <chance>% chance" for the current stage (marked
    // "> "), "  <Name> — next: ..." for the others; Ascendant has no
    // "— next:" tail. The footer text about the deterministic roll is
    // not data and is ignored.
    var out = { exists: true, name: null, stage: null, xp: null,
      spirit: null, maxSpirit: null, breakthroughs: null,
      failedBreakthroughs: null, stages: [] };
    if (!md) return out;
    if (/^# Unknown cultivator/m.test(md)) { out.exists = false; return out; }
    var m;
    m = md.match(/^# (.+?) — Cultivation$/m); if (m) out.name = m[1].trim();
    m = md.match(/^- Stage: \*\*(.+?)\*\*/m); if (m) out.stage = m[1];
    m = md.match(/^- XP: (\d+)/m); if (m) out.xp = parseInt(m[1], 10);
    m = md.match(/^- Spirit: (\d+)\/(\d+)/m);
    if (m) { out.spirit = parseInt(m[1], 10); out.maxSpirit = parseInt(m[2], 10); }
    m = md.match(/^- Breakthroughs: (\d+) \(failed: (\d+)\)/m);
    if (m) { out.breakthroughs = parseInt(m[1], 10); out.failedBreakthroughs = parseInt(m[2], 10); }
    md.split("\n").forEach(function (line) {
      // The emitter's mark is "> " for the current stage and "  " (two
      // spaces) for the others — the mark already includes its trailing
      // space, so the regex takes the 2-char mark whole, with no extra
      // space after it.
      var sm = line.match(/^(> |  )(.+?)(?: — next: (\d+) XP, (\d+) spirit(?:, (.+?) x(\d+))?, (\d+)% chance)?$/);
      if (!sm) return;
      // Only stage rows count: the name must be one of the eight stages.
      if (STAGES.indexOf(sm[2]) === -1) return;
      out.stages.push({ stage: sm[2], current: sm[1] === "> ",
        xpCost: sm[3] ? parseInt(sm[3], 10) : null,
        spiritCost: sm[4] ? parseInt(sm[4], 10) : null,
        matName: sm[5] || null,
        matAmt: sm[6] ? parseInt(sm[6], 10) : null,
        chance: sm[7] ? parseInt(sm[7], 10) : null });
    });
    return out;
  }

  // Error type from a raw abci_query JSON body, e.g. "/vm.InvalidPkgPathError".
  function detectRenderError(d) {
    var resp = d && d.result && d.result.response;
    if (!resp) return null;
    var err = resp.ResponseBase && resp.ResponseBase.Error;
    if (err && err["@type"]) return err["@type"];
    return null;
  }

  function classifyChain(network, rpc) {
    if (network === "onyx-1") return "onyx";
    if (rpc && rpc.indexOf("127.0.0.1") !== -1) return "local";
    if (network === "dev" || network === "test") return "local";
    return "other";
  }

  function buildCommand(template, chainId, remote) {
    return template.split("{CHAIN}").join(chainId).split("{REMOTE}").join(remote);
  }

  // Checklist + journey derivation. Every state comes from the parsed Render
  // objects; nothing is assumed. States: "done" | "todo" | "unknown".
  function deriveProgress(dash, inv, tech, quests) {
    var items = {};
    items.created = { label: "Create a character",
      state: "done", note: dash.name + " — Stage " + dash.stage + ", " + dash.xp + " XP." };
    // Harvest: starter is herb x2 + iron x1. Evidence of a harvest is any
    // material above its starter amount, or any non-starter material.
    // Caveat: Render exposes no harvest ledger, so a harvest followed by
    // spending the yield back to exactly the starter amounts is invisible.
    var harvested = false;
    Object.keys(inv.materials).forEach(function (id) {
      if ((STARTER[id] || 0) < inv.materials[id]) harvested = true;
      if (!(id in STARTER) && inv.materials[id] > 0) harvested = true;
    });
    var totalMats = 0;
    Object.keys(inv.materials).forEach(function (id) { totalMats += inv.materials[id]; });
    items.harvested = harvested
      ? { label: "Harvest a location", state: "done",
          note: "Inventory holds more than the starter grant (e.g. " +
            Object.keys(inv.materials).map(function (id) { return id + " x" + inv.materials[id]; }).join(", ") + ")." }
      : { label: "Harvest a location", state: "todo",
          note: "Inventory matches the starter grant (Spirit Herb x2, Iron Ore x1) — no harvest visible. Note: Render exposes no harvest ledger, so a harvest whose yield was spent back to starter amounts would also look like this." };
    // Cultivate: Render has no cultivate counter and quest XP is
    // indistinguishable from cultivate XP, so XP > 0 is "unknown", not proof.
    items.cultivated = (dash.xp === 0)
      ? { label: "Cultivate (+8 XP per session)", state: "todo",
          note: "0 XP earned so far." }
      : { label: "Cultivate (+8 XP per session)", state: "unknown",
          note: dash.xp + " XP earned, but Render does not say whether it came from Cultivate or from quests — query the chain, do not assume." };
    items.breakthrough = (dash.stage && dash.stage !== "Mortal")
      ? { label: "Break through to the next stage", state: "done",
          note: "Now " + dash.stage + " — " + dash.breakthroughs + " successful breakthrough(s), " + dash.failedBreakthroughs + " failed." }
      : { label: "Break through to the next stage", state: "todo",
          note: "Still Mortal. First breakthrough needs 50 XP + 20 spirit (100% chance)." };
    items.technique = (tech.learned.length > 0)
      ? { label: "Learn a technique", state: "done",
          note: tech.learned.map(function (t) { return t.name + " Lv" + t.level; }).join(", ") + "." }
      : { label: "Learn a technique", state: "todo",
          note: "No techniques learned yet (Render: “No techniques learned yet.”)." };
    var crafted = inv.artifacts.filter(function (a) {
      return a.provenance && dash.name && a.provenance.indexOf("Forged by " + dash.name) !== -1;
    });
    if (crafted.length > 0) {
      items.crafted = { label: "Craft an artifact", state: "done",
        note: crafted.map(function (a) { return a.name + " (#" + a.id + ")"; }).join(", ") + " — provenance names you as the forger." };
    } else if (inv.artifacts.length > 0) {
      items.crafted = { label: "Craft an artifact", state: "unknown",
        note: "You own " + inv.artifacts.length + " artifact(s) but none carries provenance “Forged by " + dash.name + "” — they may have been transferred to you. Render cannot tell who originally forged a transferred artifact beyond its provenance line." };
    } else {
      items.crafted = { label: "Craft an artifact", state: "todo",
        note: "No artifacts owned yet. Ember Blade needs Iron Ore x3." };
    }
    items.equipped = (dash.equipped > 0)
      ? { label: "Equip an artifact", state: "done",
          note: dash.equipped + " equipped of " + dash.artifactsOwned + " owned." }
      : (dash.artifactsOwned > 0
        ? { label: "Equip an artifact", state: "todo",
            note: "You own " + dash.artifactsOwned + " artifact(s), none equipped — Equip(id) on the artifacts realm." }
        : { label: "Equip an artifact", state: "todo",
            note: "No artifact to equip yet — craft one first." });
    items.quest = (quests.done.length > 0)
      ? { label: "Complete a quest", state: "done",
          note: quests.done.length + " completed: " + quests.done.join(", ") + "." }
      : { label: "Complete a quest", state: "todo",
          note: "0 of " + (quests.total || 4) + " quests completed." };
    items.sect = (dash.sectId !== 0)
      ? { label: "Join (or found) a sect", state: "done",
          note: dash.sectName ? ("Member of " + dash.sectName + " (#" + dash.sectId + ").") : ("Member of sect #" + dash.sectId + ".") }
      : { label: "Join (or found) a sect", state: "todo",
          note: "No sect yet. Founding one costs 100 XP." };
    return items;
  }

  var JOURNEY = [
    ["created", "1 · Create your character"],
    ["harvested", "2 · Harvest a location"],
    ["cultivated", "3 · Cultivate"],
    ["breakthrough", "4 · Break through"],
    ["technique", "5 · Learn a technique"],
    ["crafted", "6 · Craft an artifact"],
    ["equipped", "7 · Equip an artifact"],
    ["quest", "8 · Complete a quest"],
    ["sect", "9 · Join (or found) a sect"]
  ];

  // ------------------------------------------------------------- node export
  // Browser-only below this line.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      parseDashboard: parseDashboard,
      parseInventory: parseInventory,
      parseTechniques: parseTechniques,
      parseQuestStatus: parseQuestStatus,
      parseGuardian: parseGuardian,
      parseLeaderboard: parseLeaderboard,
      parseHomeTotals: parseHomeTotals,
      parseLocations: parseLocations,
      parseQuests: parseQuests,
      parseRecipes: parseRecipes,
      parseCultivation: parseCultivation,
      detectRenderError: detectRenderError,
      classifyChain: classifyChain,
      buildCommand: buildCommand,
      deriveProgress: deriveProgress,
      CMD_TEMPLATES: CMD_TEMPLATES,
      STAGES: STAGES
    };
  }
  if (typeof document === "undefined") return;


  // ------------------------------------------------------------------- dom
  // Slice screens (docs/design/01-screens.md). The DOM half is a rewrite:
  // the old dashboard page is gone. Transport (qrender / curlFor /
  // detectRenderError / buildCommand / CMD_TEMPLATES), the parsers, and
  // deriveProgress keep their exact behavior; only the screens change.
  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var ADDR_KEY = "realmcraft:addr";
  var CRAFTING_PKG = "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting";

  // Fixed node positions on the 16x10 tile field (01 §1.1): [col, row].
  var NODE_COORDS = {
    "forgotten-mountain": [3, 1], "azure-river": [8, 2],
    "ashen-ruins": [12, 4], "spirit-forest": [4, 6],
    "sect-library": [10, 7], "celestial-trial": [7, 8]
  };
  var NODE_ICON = {
    "forgotten-mountain": "assets/rc-node-forgotten-mountain.png",
    "azure-river": "assets/rc-node-azure-river.png",
    "ashen-ruins": "assets/rc-node-ashen-ruins.png",
    "spirit-forest": "assets/rc-node-spirit-forest.png",
    "sect-library": "assets/rc-node-sect-library.png",
    "celestial-trial": "assets/rc-node-celestial-trial.png"
  };
  var MAT_ICON = {
    spirit_herb: "assets/rc-mat-spirit-herb.png",
    spirit_stone: "assets/rc-mat-spirit-stone.png",
    iron_ore: "assets/rc-mat-iron-ore.png",
    beast_core: "assets/rc-mat-beast-core.png",
    moon_petal: "assets/rc-mat-moon-petal.png",
    ancient_shard: "assets/rc-mat-ancient-shard.png"
  };
  var PORTRAIT = {
    "Mortal": "assets/rc-portrait-mortal.png",
    "Body Tempering": "assets/rc-portrait-body-tempering.png",
    "Qi Gathering": "assets/rc-portrait-qi-gathering.png",
    "Foundation Establishment": "assets/rc-portrait-foundation.png",
    "Golden Core": "assets/rc-portrait-golden-core.png",
    "Nascent Soul": "assets/rc-portrait-nascent-soul.png",
    "Soul Transformation": "assets/rc-portrait-soul-transformation.png",
    "Ascendant": "assets/rc-portrait-ascendant.png"
  };
  var BANNER_ICON = {
    unreachable: "assets/rc-icon-banner-unreachable.png",
    parked: "assets/rc-icon-banner-parked.png",
    live: "assets/rc-icon-banner-live.png",
    unknown: "assets/rc-icon-banner-unknown.png"
  };

  // Slice state, extending the `state` object from the head.
  state.demo = false;
  state.keyName = "wanderer";
  state.locations = [];
  state.quests = [];
  state.recipes = [];
  state.totals = null;
  state.selectedLoc = null;
  state.playerRaw = "";
  state.prevSnapshot = null;
  state.consulting = false;
  state.highlightTimer = null;

  // --- DEMO fixture (01 §7, verbatim). Entry only via ?demo=1. No fetches
  // happen in DEMO mode; every number here is sample data, rendered ember.
  var DEMO = {
    dash: {
      exists: true, name: "Wren", stage: "Qi Gathering", xp: 86,
      hp: 150, maxHp: 150, spirit: 55, maxSpirit: 90, reputation: 22,
      sectName: "Azure Sect", sectId: 1, breakthroughs: 1,
      failedBreakthroughs: 0, artifactsOwned: 3, equipped: 3,
      techniquesLearned: 2, questsDone: 3, questsTotal: 4,
      nextXp: 400, nextSpirit: 80, nextMaterial: "Spirit Stone",
      nextMaterialAmt: 1, nextChance: 90,
      cultivateReady: true, cultivateReadyIn: 0, cultivateReadyHeight: null
    },
    inv: {
      exists: true,
      materials: { spirit_herb: 4, iron_ore: 1 },
      artifacts: [
        { id: "ember-blade", name: "Ember Blade", equipped: true, craftedBy: "Wren" },
        { id: "spirit-ring", name: "Ring of Flowing Qi", equipped: true, craftedBy: "Wren" },
        { id: "mountain-plate", name: "Mountain Heart Plate", equipped: true, craftedBy: "Wren" }
      ]
    },
    tech: {
      exists: true,
      learned: [
        { id: "ninefold-temper", name: "Ninefold Body Tempering", level: 2, max: 3 },
        { id: "silent-mountain", name: "Silent Mountain Meditation", level: 5, max: 5 }
      ],
      library: [
        { id: "ninefold-temper", name: "Ninefold Body Tempering", minStage: "Mortal", cost: 10, max: 3, sectBound: false, req: "" },
        { id: "silent-mountain", name: "Silent Mountain Meditation", minStage: "Mortal", cost: 5, max: 5, sectBound: false, req: "" },
        { id: "void-step", name: "Void Step", minStage: "Qi Gathering", cost: 25, max: 3, sectBound: false, req: "ninefold-temper" },
        { id: "celestial-flame", name: "Celestial Flame", minStage: "Foundation Establishment", cost: 40, max: 3, sectBound: false, req: "void-step" },
        { id: "azure-dragon", name: "Azure Dragon Sword Art", minStage: "Qi Gathering", cost: 35, max: 3, sectBound: true, req: "" },
        { id: "crimson-oath", name: "Crimson Oath Guard", minStage: "Foundation Establishment", cost: 45, max: 3, sectBound: true, req: "" }
      ]
    },
    quests: {
      done: ["first-steps", "craftsmans-proof", "sect-oath"],
      perQuest: {
        "first-steps": true, "ashen-guardian": false,
        "craftsmans-proof": true, "sect-oath": true
      },
      total: 4
    },
    // Location catalog as audited (VISUAL_AUDIT L-06: values match
    // rules.gno). DEMO-only: labelled sample data, never presented live.
    locations: [
      { name: "Forgotten Mountain", id: "forgotten-mountain",
        desc: "A cold, silent peak where spirit stones surface after storms.",
        yieldName: "Spirit Stone", yieldAmt: 1, minStage: "Body Tempering",
        danger: "Thin air; falling rocks." },
      { name: "Azure River Valley", id: "azure-river",
        desc: "Mist curls over blue water. Spirit herbs grow thick on the banks.",
        yieldName: "Spirit Herb", yieldAmt: 2, minStage: "Mortal",
        danger: "Slippery stones; harmless." },
      { name: "Ashen Ruins", id: "ashen-ruins",
        desc: "The burnt husk of an old sect. Iron ore glints in the rubble.",
        yieldName: "Iron Ore", yieldAmt: 2, minStage: "Body Tempering",
        danger: "A regional guardian stalks the halls." },
      { name: "Spirit Beast Forest", id: "spirit-forest",
        desc: "Ancient trees hum with qi. Beast cores can be taken from fallen beasts.",
        yieldName: "Beast Core", yieldAmt: 1, minStage: "Qi Gathering",
        danger: "Spirit beasts defend their territory." },
      { name: "Ancient Sect Library", id: "sect-library",
        desc: "Dusty shelves of forgotten manuals. Moon petals bloom between the pages.",
        yieldName: "Moon Petal", yieldAmt: 1, minStage: "Qi Gathering",
        danger: "Cursed tomes whisper at night." },
      { name: "Celestial Trial Grounds", id: "celestial-trial",
        desc: "Floating stones above a sea of clouds. Ancient shards rain from the sky.",
        yieldName: "Ancient Shard", yieldAmt: 1, minStage: "Golden Core",
        danger: "Lightning trials. Only the strong ascend." }
    ],
    questCatalog: [
      { id: "first-steps", name: "First Steps" },
      { id: "ashen-guardian", name: "The Ashen Guardian" },
      { id: "craftsmans-proof", name: "Craftsman's Proof" },
      { id: "sect-oath", name: "Sect Oath" }
    ],
    recipeCatalog: [
      { id: "ember-blade", name: "Ember Blade",
        materials: [{ id: "iron_ore", amt: 3 }] },
      { id: "spirit-ring", name: "Ring of Flowing Qi",
        materials: [{ id: "spirit_herb", amt: 2 }, { id: "spirit_stone", amt: 1 }] },
      { id: "mountain-plate", name: "Mountain Heart Plate",
        materials: [{ id: "iron_ore", amt: 2 }, { id: "beast_core", amt: 1 }] }
    ]
  };

  // --- transport (behavior verbatim from the old page) ---
  // Wire format (gno v1.8.0, verified against the Onyx RPC with curl):
  //   GET /abci_query?path=vm/qrender&data=<base64("<pkgpath>:<renderpath>")>
  // Success: result.response.Value is base64 markdown (Onyx). Local
  // gnodev instead puts the base64 markdown in
  // result.response.ResponseBase.Data and leaves Value empty (verified
  // live 30 Nov 2026) — read Value first, then Data.
  // Failure: result.response.ResponseBase.Error["@type"] names the error.
  function qrender(pkg, renderPath) {
    var data = b64encode(pkg + ":" + renderPath);
    var url = state.rpc + "/abci_query?path=vm/qrender&data=" + encodeURIComponent(data);
    return fetch(url)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var resp = d && d.result && d.result.response;
        if (!resp) return { ok: false, markdown: null, errorType: "unexpected-response", raw: d, url: url };
        var errType = detectRenderError(d);
        if (errType) return { ok: false, markdown: null, errorType: errType, raw: d, url: url };
        var b64 = resp.Value ||
          (resp.ResponseBase && resp.ResponseBase.Data) || null;
        if (b64) return { ok: true, markdown: b64decode(b64), raw: d, url: url };
        return { ok: false, markdown: null, errorType: "empty-response", raw: d, url: url };
      });
  }

  function curlFor(pkg, renderPath) {
    var data = b64encode(pkg + ":" + renderPath);
    var url = state.rpc + "/abci_query?path=vm/qrender&data=" + encodeURIComponent(data);
    return "curl -s '" + url + "' | python3 -c \"import json,sys,base64;" +
      " d=json.load(sys.stdin); r=d['result']['response'];" +
      " v=r.get('Value') or (r.get('ResponseBase') or {}).get('Data');" +
      " print(base64.b64decode(v).decode() if v else r)\"";
  }

  function noteDeployment(res) {
    if (res.ok) { state.deployed = true; state.deployError = null; }
    else if (res.errorType && res.errorType.indexOf("InvalidPkgPathError") !== -1) {
      state.deployed = false; state.deployError = res.errorType;
    }
    updateBanner();
  }

  // --- banner: always names the chain + deployment state, from live data.
  // The heading, sigil, and body are separate elements. Do NOT rewrite
  // #deploy-banner's innerHTML here — doing so destroys #banner-text, so
  // the next updateBanner() call finds null and throws (bug found 2 Dec
  // 2026). DEMO mode forces DEPLOYMENT UNKNOWN.
  function setBanner(kind, head, text) {
    var b = el("deploy-banner");
    var s = el("banner-sigil");
    var h = el("banner-head");
    var t = el("banner-text");
    if (!b || !s || !h || !t) return;
    b.className = "banner banner--" + kind;
    s.src = BANNER_ICON[kind] || BANNER_ICON.unknown;
    h.textContent = head;
    t.textContent = text;
  }

  function updateBanner() {
    if (state.demo) {
      setBanner("unknown", "DEPLOYMENT UNKNOWN — DEMO FIXTURES, NOT LIVE",
        "The deployment state could not be determined. This screen shows sample data for recording only.");
      return;
    }
    var chainKind = state.network ? classifyChain(state.network, state.rpc) : null;
    var chainWord = state.network
      ? ("chain " + state.network + (state.height ? (" · height " + state.height) : ""))
      : ("RPC " + state.rpc);
    if (!state.statusOk) {
      setBanner("unreachable", "RPC UNREACHABLE",
        "Could not reach " + state.rpc + " from this browser (CORS or offline). " +
        "The curl command in the Advanced panel queries the same endpoint — use that to check the chain. " +
        "Nothing on this page is live data until the RPC answers.");
      return;
    }
    if (state.deployed === false) {
      var kind = chainKind === "onyx" ? "ONYX TESTNET"
        : chainKind === "local" ? "LOCAL DEV CHAIN — nothing here is testnet"
        : "CHAIN " + state.network;
      setBanner("parked", "NOT YET DEPLOYED — " + kind,
        "Talking to " + chainWord + " at " + state.rpc + ". The realm path " +
        "returns the chain's own InvalidPkgPathError (" + (state.deployError || "package not found") +
        ") — shown verbatim in the Advanced panel. The play commands are ready to run after deployment.");
      return;
    }
    if (state.deployed === true) {
      var kind2 = chainKind === "onyx" ? "ONYX TESTNET — RealmCraft is LIVE."
        : chainKind === "local" ? "LOCAL DEV CHAIN — RealmCraft is LIVE here (dev chain, not testnet)."
        : "RealmCraft is LIVE on chain " + state.network + ".";
      setBanner("live", kind2,
        "Talking to " + chainWord + " at " + state.rpc + ". Render answered with real realm data.");
      return;
    }
    setBanner("unknown",
      (chainKind === "onyx" ? "ONYX TESTNET" : chainKind === "local" ? "LOCAL DEV CHAIN — nothing here is testnet" : "CHAIN " + (state.network || "?")) + " — DEPLOYMENT UNKNOWN",
      "Talking to " + chainWord + " at " + state.rpc + ". The home Render query has not answered yet — deployment status will show here once it does.");
  }

  // --- chain status (real /status query) ---
  function loadStatus() {
    var node = el("ep-status");
    if (state.demo) {
      node.textContent = "DEMO mode — no live chain. Sample data only.";
      return;
    }
    node.textContent = "Asking " + state.rpc + " …";
    fetch(state.rpc + "/status")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var info = d.result && d.result.sync_info;
        var net = d.result && d.result.node_info && d.result.node_info.network;
        if (info && net) {
          state.statusOk = true;
          state.network = net;
          state.height = info.latest_block_height;
          state.chainId = net;
          node.textContent = "chain " + net + " · height " + info.latest_block_height +
            " · " + state.rpc + " · live";
          node.className = "ep-status";
          refreshCommands();
        } else {
          state.statusOk = false;
          node.textContent = "Unexpected /status response (see console).";
        }
        updateBanner();
      })
      .catch(function (err) {
        state.statusOk = false;
        node.textContent = "Unreachable from this browser: " + err.message + " — try the curl command in the Advanced panel.";
        updateBanner();
      });
  }

  function rpcFromUrl() {
    try {
      var q = new URLSearchParams(window.location.search).get("rpc");
      if (q && /^https?:\/\//.test(q)) return q;
    } catch (e) { /* ignore */ }
    return null;
  }

  function demoFromUrl() {
    try {
      return new URLSearchParams(window.location.search).get("demo") === "1";
    } catch (e) { return false; }
  }

  function chainIdForCommands() {
    return state.network || state.chainId;
  }

  // A command from a template, with the editable key name substituted for
  // the trailing positional arg (templates bake in "wanderer").
  function cmdFor(template) {
    var cmd = buildCommand(template, chainIdForCommands(), state.rpc);
    var key = (state.keyName || "").trim() || "wanderer";
    return cmd.replace(/wanderer$/, key);
  }

  function harvestCommand(locId) {
    return cmdFor(CMD_TEMPLATES.harvest.replace("azure-river", locId));
  }

  // Re-render every visible command card after an endpoint or key-name
  // change. Command cards live inside the rendered views, so this re-runs
  // the current view's render (cheap, data already loaded).
  function refreshCommands() {
    if (state.view === "location") renderLocation();
    else if (state.view === "character") renderCharacter();
  }

  function setEndpoint(rpc, pushUrl) {
    state.rpc = rpc.replace(/\/$/, "");
    var custom = el("ep-custom");
    if (custom) custom.value = state.rpc;
    el("ep-local").classList.toggle("active", state.rpc === PRESETS.local.rpc);
    el("ep-onyx").classList.toggle("active", state.rpc === PRESETS.onyx.rpc);
    if (pushUrl !== false) {
      try {
        var u = new URL(window.location.href);
        u.searchParams.set("rpc", state.rpc);
        window.history.replaceState(null, "", u.toString());
      } catch (e) { /* ignore */ }
    }
    if (state.demo) { refreshCommands(); return; }
    loadStatus();
    loadWorld();
    if (state.playerAddr) loadCharacter(state.playerAddr, true);
  }

  // --- views ---
  function showView(name) {
    state.view = name;
    el("view-map").hidden = name !== "map";
    el("view-location").hidden = name !== "location";
    el("view-character").hidden = name !== "character";
    window.scrollTo(0, 0);
  }

  function findLoc(id) {
    for (var i = 0; i < state.locations.length; i++) {
      if (state.locations[i].id === id) return state.locations[i];
    }
    return null;
  }

  // --- world data: locations + quests + recipes + totals (live Render) ---
  function loadWorld() {
    if (state.demo) return;
    Promise.all([
      qrender(WORLD_PKG, "world/locations"),
      qrender(WORLD_PKG, "world/quests"),
      qrender(CRAFTING_PKG, ""),
      qrender(WORLD_PKG, "")
    ]).then(function (results) {
      var locRes = results[0], questRes = results[1], recRes = results[2], homeRes = results[3];
      if (homeRes.ok || homeRes.errorType) noteDeployment(homeRes);
      var rawParts = [];
      if (locRes.ok) {
        state.locations = parseLocations(locRes.markdown).locations;
        rawParts.push("== world /world/locations ==\n" + locRes.markdown);
      } else {
        state.locations = [];
        rawParts.push("== world /world/locations ==\nERROR: " + (locRes.errorType || "request failed") + "\n" + curlFor(WORLD_PKG, "world/locations"));
      }
      if (questRes.ok) {
        state.quests = parseQuests(questRes.markdown).quests;
        rawParts.push("== world /world/quests ==\n" + questRes.markdown);
      } else {
        state.quests = [];
        rawParts.push("== world /world/quests ==\nERROR: " + (questRes.errorType || "request failed") + "\n" + curlFor(WORLD_PKG, "world/quests"));
      }
      if (recRes.ok) {
        state.recipes = parseRecipes(recRes.markdown).recipes;
        rawParts.push("== crafting / ==\n" + recRes.markdown);
      } else {
        state.recipes = [];
        rawParts.push("== crafting / ==\nERROR: " + (recRes.errorType || "request failed") + "\n" + curlFor(CRAFTING_PKG, ""));
      }
      if (homeRes.ok) {
        state.totals = parseHomeTotals(homeRes.markdown);
        rawParts.push("== world / ==\n" + homeRes.markdown);
      } else {
        state.totals = null;
        rawParts.push("== world / ==\nERROR: " + (homeRes.errorType || "request failed") + "\n" + curlFor(WORLD_PKG, ""));
      }
      el("map-advanced-pre").textContent = rawParts.join("\n\n");
      renderMap();
    }).catch(function (err) {
      state.locations = [];
      el("map-totals").textContent = "Request failed in this browser: " + err.message +
        " — usually CORS. Use the curl commands in the Advanced panel.";
      el("map-advanced-pre").textContent = "Request failed: " + err.message + "\n\n" +
        curlFor(WORLD_PKG, "world/locations");
      renderMap();
    });
  }

  // --- world map ---
  // Terrain: each cell takes the ground of its nearest location (ties go to
  // the first location in catalog order). The node's own cell shows the
  // feature tile; the outer edge shows the border tile; a fixed scatter
  // of cells shows the accent tile. Deterministic — the map never shifts
  // between loads. Frame: the outer ring uses rc-tileset-frame (corner /
  // edge-h / edge-v). The 4th frame tile (dotted path) has no assigned use
  // in the slice spec, so it is not drawn.
  function tilePos(col, row, cols, rows) {
    var x = cols <= 1 ? 0 : (col / (cols - 1)) * 100;
    var y = rows <= 1 ? 0 : (row / (rows - 1)) * 100;
    return x + "% " + y + "%";
  }

  function nearestLocIndex(col, row) {
    var best = 0, bestD = Infinity;
    state.locations.forEach(function (loc, i) {
      var c = NODE_COORDS[loc.id];
      if (!c) return;
      var d = (c[0] - col) * (c[0] - col) + (c[1] - row) * (c[1] - row);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  function renderMap() {
    var frame = el("map-frame");
    frame.innerHTML = "";
    // 18x12 grid: outer ring = frame tileset, inner 16x10 = world tileset.
    for (var r = 0; r < 12; r++) {
      for (var c = 0; c < 18; c++) {
        var cell = document.createElement("div");
        var isEdge = r === 0 || r === 11 || c === 0 || c === 17;
        if (isEdge) {
          var isCorner = (r === 0 || r === 11) && (c === 0 || c === 17);
          var isTopBottom = r === 0 || r === 11;
          cell.className = "tile frame";
          // frame tileset: 0 corner, 1 edge-h, 2 edge-v.
          cell.style.backgroundPosition = tilePos(isCorner ? 0 : (isTopBottom ? 1 : 2), 0, 4, 1);
        } else {
          var col = c - 1, row = r - 1;
          var li = nearestLocIndex(col, row);
          var loc = state.locations[li];
          var kind = 0; // ground
          var coord = loc && NODE_COORDS[loc.id];
          if (coord && coord[0] === col && coord[1] === row) kind = 3; // feature
          else if (col === 0 || col === 15 || row === 0 || row === 9) kind = 2; // border
          else if ((col * 7 + row * 11) % 13 === 0) kind = 1; // accent
          cell.className = "tile";
          cell.style.backgroundPosition = tilePos(kind, li, 4, 6);
        }
        frame.appendChild(cell);
      }
    }
    // Nodes: 48px tap areas, centred on their tile.
    state.locations.forEach(function (loc) {
      var coord = NODE_COORDS[loc.id];
      if (!coord) return;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "node" + (state.selectedLoc === loc.id ? " selected" : "");
      btn.style.left = "calc(" + (coord[0] + 1.5) + " * var(--tile))";
      btn.style.top = "calc(" + (coord[1] + 1.5) + " * var(--tile))";
      btn.setAttribute("aria-label", loc.name);
      btn.setAttribute("data-action", "select-location");
      btn.setAttribute("data-id", loc.id);
      var img = document.createElement("img");
      img.src = NODE_ICON[loc.id];
      img.alt = "";
      img.width = 32; img.height = 32;
      btn.appendChild(img);
      var lab = document.createElement("span");
      lab.className = "node-label";
      lab.textContent = loc.name;
      btn.appendChild(lab);
      frame.appendChild(btn);
    });
    // Totals line.
    var totals = el("map-totals");
    if (state.demo) {
      totals.textContent = "DEMO sample — totals unknown. Sample data only, not the chain.";
    } else if (state.totals && (state.totals.players != null || state.totals.artifacts != null)) {
      // The home route reports exactly two totals (renderHome): characters
      // registered and artifacts forged. There is no quests-completed or
      // sects total on this route, so none is claimed.
      var parts = [];
      if (state.totals.players != null) parts.push(state.totals.players + " cultivators");
      if (state.totals.artifacts != null) parts.push(state.totals.artifacts + " artifacts forged");
      totals.textContent = parts.join(" · ");
    } else {
      totals.textContent = "Totals unknown — the chain has not answered yet.";
    }
    renderSelected();
    renderChip();
  }

  function renderSelected() {
    var box = el("map-selected");
    var enter = el("map-enter");
    var loc = state.selectedLoc ? findLoc(state.selectedLoc) : null;
    if (!loc) {
      box.hidden = true;
      enter.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML =
      "<h3>" + esc(loc.name) + "</h3>" +
      "<p>" + esc(loc.desc || "") + "</p>" +
      "<p class='fact'>Yields: <span class='num'>" + esc(loc.yieldName || "?") +
      " ×" + (loc.yieldAmt == null ? "?" : loc.yieldAmt) + "</span> · " +
      "Requires: " + esc(loc.minStage || "?") + "</p>" +
      "<p class='fact'>Danger: " + esc(loc.danger || "?") + "</p>";
    enter.hidden = false;
    el("map-enter-name").textContent = loc.name;
  }

  function renderChip() {
    var p = state.player;
    var name = el("char-chip-name");
    var stage = el("char-chip-stage");
    var img = el("char-chip-portrait");
    if (p && p.dash && p.dash.exists) {
      name.textContent = p.dash.name;
      stage.textContent = p.dash.stage + " · " + p.dash.xp + " XP · HP " +
        p.dash.hp + "/" + p.dash.maxHp + " · Spirit " + p.dash.spirit + "/" + p.dash.maxSpirit;
      img.src = PORTRAIT[p.dash.stage] || PORTRAIT.Mortal;
    } else if (state.demo) {
      name.textContent = DEMO.dash.name;
      stage.textContent = DEMO.dash.stage + " · " + DEMO.dash.xp + " XP · HP " +
        DEMO.dash.hp + "/" + DEMO.dash.maxHp + " · Spirit " + DEMO.dash.spirit + "/" + DEMO.dash.maxSpirit;
      img.src = PORTRAIT[DEMO.dash.stage];
    } else {
      name.textContent = "No character loaded";
      stage.textContent = "Enter an address to load your cultivator.";
      img.src = PORTRAIT.Mortal;
    }
  }

  // --- location select + harvest (the terminal-loop ritual, 01 §4) ---
  function matIdForName(name) {
    return MATERIAL_NAME_TO_ID[name] || null;
  }

  function renderLocation() {
    var loc = state.selectedLoc ? findLoc(state.selectedLoc) : null;
    var body = el("loc-body");
    if (!loc) {
      body.innerHTML = "<h2>Location</h2><p>No location selected. <a href='#' data-action='back-map'>Back to the map</a> and tap a node.</p>";
      return;
    }
    var matId = matIdForName(loc.yieldName);
    var matImg = matId && MAT_ICON[matId]
      ? "<img src='" + MAT_ICON[matId] + "' alt='' width='16' height='16'> " : "";
    var gate = "";
    var dash = state.player && state.player.dash;
    if (state.demo) dash = DEMO.dash;
    if (dash && dash.exists) {
      var need = STAGES.indexOf(loc.minStage);
      var have = STAGES.indexOf(dash.stage);
      if (need === -1 || have >= need) {
        gate = "<div class='gate ok'><p class='gate-head'>You may harvest here</p>" +
          "<p>" + esc(dash.name) + " is " + esc(dash.stage) + " — the gate is " +
          esc(loc.minStage || "?") + ".</p></div>";
      } else {
        gate = "<div class='gate locked'><p class='gate-head'>Locked until " + esc(loc.minStage || "?") + "</p>" +
          "<p>" + esc(dash.name) + " is " + esc(dash.stage) + ". Harvesting here needs " +
          esc(loc.minStage || "?") + " — the command below will be refused by the chain until then.</p></div>";
      }
    } else {
      gate = "<div class='gate'><p class='gate-head'>Gate unknown</p>" +
        "<p>No character loaded, so the stage gate cannot be checked. Load your character from the Character screen first.</p></div>";
    }
    var held = "";
    if (dash && dash.exists && matId) {
      var inv = state.player && state.player.inv;
      var n = inv && inv.materials ? (inv.materials[matId] || 0) : 0;
      if (state.demo) n = (DEMO.inv.materials[matId] || 0);
      held = "<p class='fact'>You hold <span class='num' data-field='mat-" + matId + "'>" + n + " × " + esc(loc.yieldName) + "</span>.</p>";
    }
    var inert = state.demo;
    var cmd = harvestCommand(loc.id);
    body.innerHTML =
      "<h2>" + esc(loc.name) + "</h2>" +
      "<p>" + esc(loc.desc || "") + "</p>" +
      "<dl class='loc-facts'>" +
      "<dt>Yields</dt><dd><span class='mat-line'>" + matImg + "<span>" + esc(loc.yieldName || "?") +
      " ×<span class='num'>" + (loc.yieldAmt == null ? "?" : loc.yieldAmt) + "</span></span></span></dd>" +
      "<dt>Requires</dt><dd>" + esc(loc.minStage || "?") + "</dd>" +
      "<dt>Danger</dt><dd>" + esc(loc.danger || "?") + "</dd>" +
      "</dl>" +
      held + gate +
      "<div class='unknown-box'><span class='q'>?</span><p><strong>Harvest readiness is unknown</strong><br>" +
      "<span class='why'>No Render route reports last-harvest heights, so this page cannot say whether the 10-block cooldown has passed. Run the command and read the chain's answer.</span></p></div>" +
      "<div class='cmd' id='harvest-card'>" +
      "<h3><img src='assets/rc-icon-scroll.png' alt='' width='16' height='16'> Harvest — " + esc(loc.name) + "</h3>" +
      "<pre id='harvest-cmd'>" + esc(cmd) + "</pre>" +
      "<div class='key-row'><label for='harvest-key'>Key name</label>" +
      "<input type='text' id='harvest-key' value='" + esc(state.keyName) + "' aria-label='Key name for the command'>" +
      "<button type='button' class='btn small' data-action='copy' data-target='harvest-cmd'" + (inert ? " disabled" : "") + ">Copy command</button></div>" +
      (inert
        ? "<p class='cmd-note inert'>Commands are inert in DEMO mode — run them against a live chain.</p>"
        : "<p class='cmd-note'>Copy it, run it in your terminal, then come back here and Consult the chain.</p>") +
      "<p><button type='button' class='btn' data-action='consult'" + (inert || state.consulting ? " disabled" : "") + ">" +
      (state.consulting ? "Consulting the chain…" : "Consult the chain") + "</button></p>" +
      "<p class='consult-status' id='loc-consult-status'>" + (state.consulting ? "the chain has not answered yet" : "") + "</p>" +
      "</div>";
    el("loc-advanced-pre").textContent = state.demo
      ? "DEMO fixture, not live Render output.\n# The World — Locations\n## " + loc.name + " (`" + loc.id + "`)\n" + (loc.desc || "") +
        "\n- Yields: " + loc.yieldName + " x" + loc.yieldAmt +
        "\n- Requires: " + loc.minStage + "\n- Danger: " + loc.danger
      : el("map-advanced-pre").textContent;
  }

  // --- copy (clipboard API with a manual fallback) ---
  function copyCommand(targetId, card) {
    var pre = el(targetId);
    if (!pre) return;
    var text = pre.textContent;
    var done = function () {
      var note = card.querySelector(".cmd-note");
      if (note) {
        note.textContent = "Copied — run it in your terminal, then come back and Consult the chain.";
        note.classList.add("copied-ok");
        setTimeout(function () { note.classList.remove("copied-ok"); }, 3000);
      }
      card.classList.add("copied-flash");
      setTimeout(function () { card.classList.remove("copied-flash"); }, 1000);
    };
    var failed = function () {
      var note = card.querySelector(".cmd-note");
      if (note) note.textContent = "Copy failed — select the command manually.";
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, failed);
    } else {
      try {
        var range = document.createRange();
        range.selectNodeContents(pre);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.execCommand("copy");
        sel.removeAllRanges();
        done();
      } catch (e) { failed(); }
    }
  }

  // --- consult the chain: re-query, diff, highlight once ---
  function snapshotOf(player) {
    if (!player || !player.dash) return null;
    var snap = {
      xp: player.dash.xp, hp: player.dash.hp, spirit: player.dash.spirit,
      rep: player.dash.reputation, breakthroughs: player.dash.breakthroughs,
      materials: {}
    };
    var mats = (player.inv && player.inv.materials) || {};
    Object.keys(mats).forEach(function (k) { snap.materials[k] = mats[k]; });
    return snap;
  }

  function diffSnapshots(oldSnap, newSnap) {
    var changed = [];
    if (!oldSnap || !newSnap) return changed;
    ["xp", "hp", "spirit", "rep", "breakthroughs"].forEach(function (k) {
      if (oldSnap[k] !== newSnap[k]) changed.push({ field: k, from: oldSnap[k], to: newSnap[k] });
    });
    var keys = {};
    Object.keys(oldSnap.materials).forEach(function (k) { keys[k] = true; });
    Object.keys(newSnap.materials).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      var a = oldSnap.materials[k] || 0, b = newSnap.materials[k] || 0;
      if (a !== b) changed.push({ field: "mat-" + k, from: a, to: b });
    });
    return changed;
  }

  function applyChanged(changed) {
    if (state.highlightTimer) { clearTimeout(state.highlightTimer); state.highlightTimer = null; }
    document.querySelectorAll(".changed").forEach(function (n) {
      n.classList.remove("changed");
      n.removeAttribute("data-dir");
    });
    changed.forEach(function (c) {
      document.querySelectorAll("[data-field='" + c.field + "']").forEach(function (n) {
        n.classList.add("changed");
        // Direction arrow on the value itself (bars show it through
        // their gold-bright segments instead).
        if (!n.classList.contains("bar")) {
          n.setAttribute("data-dir", c.to > c.from ? "▲" : "▼");
        }
      });
    });
    if (changed.length > 0) {
      state.highlightTimer = setTimeout(function () {
        document.querySelectorAll(".changed").forEach(function (n) { n.classList.remove("changed"); });
        state.highlightTimer = null;
      }, 10000);
    }
  }

  // The two views each render their own consult-status element; the
  // helper returns the one in the current view.
  function consultStatusEl() {
    return el(state.view === "character" ? "char-consult-status" : "loc-consult-status");
  }

  function consultChain() {
    if (state.demo || state.consulting) return;
    state.consulting = true;
    var status = consultStatusEl();
    if (status) status.textContent = "the chain has not answered yet";
    // Re-render so the button reads "Consulting the chain…" and disables.
    if (state.view === "location") renderLocation();
    else if (state.view === "character") renderCharacter();
    var before = snapshotOf(state.player);
    var jobs = [qrender(WORLD_PKG, "world/locations")];
    if (state.playerAddr) {
      jobs.push(
        qrender(WORLD_PKG, "player/" + state.playerAddr),
        qrender(WORLD_PKG, "player/" + state.playerAddr + "/inventory"),
        qrender(WORLD_PKG, "player/" + state.playerAddr + "/techniques"),
        qrender(QUESTS_PKG, "player/" + state.playerAddr)
      );
    }
    Promise.all(jobs).then(function (results) {
      var locRes = results[0];
      if (locRes.ok) state.locations = parseLocations(locRes.markdown).locations;
      if (state.playerAddr && results.length > 1) {
        var dashRes = results[1], invRes = results[2], techRes = results[3], questRes = results[4];
        if (dashRes.ok) {
          state.player = {
            dash: parseDashboard(dashRes.markdown),
            inv: invRes.ok ? parseInventory(invRes.markdown) : state.player.inv,
            tech: techRes.ok ? parseTechniques(techRes.markdown) : state.player.tech,
            quests: questRes.ok ? parseQuestStatus(questRes.markdown) : state.player.quests
          };
        }
      }
      state.consulting = false;
      if (state.view === "location") { renderLocation(); renderMap(); }
      else if (state.view === "character") { renderCharacter(); renderChip(); }
      else { renderMap(); }
      var changed = diffSnapshots(before, snapshotOf(state.player));
      applyChanged(changed);
      var st = consultStatusEl();
      if (st) {
        if (changed.length === 0) {
          st.innerHTML = "<span class='nothing-line'>Nothing changed — the chain reports the same state.</span>";
        } else {
          st.innerHTML = "<span class='changed-line'>Changed: " + changed.map(function (c) {
            var name = c.field.indexOf("mat-") === 0
              ? (MAT_ID_TO_NAME[c.field.slice(4)] || c.field.slice(4))
              : c.field;
            var arrow = c.to > c.from ? " ▲" : (c.to < c.from ? " ▼" : "");
            return esc(name) + " " + c.from + " → " + c.to + arrow;
          }).join(", ") + ".</span>";
        }
      }
    }).catch(function (err) {
      state.consulting = false;
      if (state.view === "location") renderLocation();
      else if (state.view === "character") renderCharacter();
      var st2 = consultStatusEl();
      if (st2) st2.textContent = "Request failed in this browser: " + err.message + " — usually CORS. Use the curl command in the Advanced panel.";
    });
  }

  // --- character status (01 §3) ---
  var MAT_ORDER = [
    ["spirit_herb", "Spirit Herb"], ["iron_ore", "Iron Ore"],
    ["spirit_stone", "Spirit Stone"], ["beast_core", "Beast Core"],
    ["moon_petal", "Moon Petal"], ["ancient_shard", "Ancient Shard"]
  ];
  var MAT_ID_TO_NAME = {};
  Object.keys(MATERIAL_NAME_TO_ID).forEach(function (n) {
    MAT_ID_TO_NAME[MATERIAL_NAME_TO_ID[n]] = n;
  });

  function barHTML(segments, filled, kind, field) {
    var h = "<div class='bar " + kind + "'" + (field ? " data-field='" + field + "'" : "") + ">";
    for (var i = 0; i < segments; i++) h += "<i class='" + (i < filled ? "on" : "") + "'></i>";
    return h + "</div>";
  }

  function questName(id) {
    var cat = state.demo ? DEMO.questCatalog : state.quests;
    for (var i = 0; i < cat.length; i++) {
      if (cat[i].id === id) return cat[i].name;
    }
    return id;
  }

  // Spec 01 §3 verbatim one-liner for the Cultivate unknown state
  // (deriveProgress carries no `why` for this item, only a note).
  var CULTIVATE_WHY = "Render cannot split cultivate XP from quest XP, so this cannot be confirmed from the chain.";

  function checkListHTML(items, keys) {
    var h = "<ul class='check'>";
    keys.forEach(function (key) {
      var it = items[key];
      if (!it) return;
      var mark = it.state === "done" ? "✓" : it.state === "todo" ? "○" : "?";
      var cls = it.state === "done" ? "st-done" : it.state === "todo" ? "st-todo" : "st-unk";
      var note = it.note || "";
      var why = it.why || "";
      if (key === "cultivated" && it.state === "unknown") why = CULTIVATE_WHY;
      // Live names for the quest note (deriveProgress only knows ids:
      // "<n> completed: first-steps, craftsmans-proof.").
      if (key === "quest") {
        var qm = note.match(/^(\d+) completed: (.*)\.$/);
        if (qm) {
          note = qm[1] + " completed: " + qm[2].split(", ").map(questName).join(", ") + ".";
        }
      }
      // Live recipe for the craft note (deriveProgress hardcodes Ember Blade).
      if (key === "crafted" && note.indexOf("No artifacts owned yet.") === 0) {
        var recs = state.demo ? DEMO.recipeCatalog : state.recipes;
        if (recs && recs.length > 0) {
          var r0 = recs[0];
          note = "No artifacts owned yet. " + r0.name + " needs " +
            r0.materials.map(function (m) {
              return (MAT_ID_TO_NAME[m.id] || m.id) + " ×" + m.amt;
            }).join(" + ") + ".";
        }
      }
      h += "<li><span class='" + cls + "'>" + mark + "</span> " + esc(it.label);
      if (it.state === "unknown" && why) {
        h += "<span class='why'>" + esc(why) + "</span>";
      } else if (note) {
        h += "<span class='note'>" + esc(note) + "</span>";
      }
      h += "</li>";
    });
    return h + "</ul>";
  }

  function renderCharacter() {
    var body = el("char-body");
    var saved = null;
    try { saved = window.localStorage.getItem(ADDR_KEY); } catch (e) { /* ignore */ }
    var addrVal = state.playerAddr || saved || "";
    var form =
      "<div class='addr-form'>" +
      "<input type='text' id='char-addr-input' placeholder='g1…' value='" + esc(addrVal) + "' aria-label='Cultivator address'" + (state.demo ? " disabled" : "") + ">" +
      "<button type='button' class='btn' data-action='load-character'" + (state.demo ? " disabled" : "") + ">Load character</button>" +
      (saved ? "<button type='button' class='btn small secondary' data-action='forget-address'" + (state.demo ? " disabled" : "") + ">Forget this address</button>" : "") +
      "</div>" +
      (state.demo
        ? "<p class='addr-note'>Address loading is inert in DEMO mode — the fixture character is shown.</p>"
        : "<p class='addr-note' id='char-addr-note'>Your address is remembered in this browser only, so the page can load your cultivator next time. It is never sent anywhere except the chain's own Render queries.</p>");
    var p = state.player;
    if (!p || !p.dash || !p.dash.exists) {
      var noChar = "";
      if (state.demo) {
        // DEMO always has a character; this branch is live-only.
      } else if (state.playerAddr) {
        noChar = "<p>No character exists for <span class='num'>" + esc(state.playerAddr) + "</span> on this chain.</p>";
      } else {
        noChar = "<p>Enter your g1… address above to load your cultivator, or create one below.</p>";
      }
      var createCard = "<div class='cmd'><h3><img src='assets/rc-icon-scroll.png' alt='' width='16' height='16'> Create a character</h3>" +
        "<pre id='create-cmd'>" + esc(cmdFor(CMD_TEMPLATES.create)) + "</pre>" +
        (state.demo
          ? "<p class='cmd-note inert'>Commands are inert in DEMO mode — run them against a live chain.</p>"
          : "<p class='cmd-note'>Copy it, run it in your terminal, then load your address above.</p>") +
        "<p><button type='button' class='btn small' data-action='copy' data-target='create-cmd'" + (state.demo ? " disabled" : "") + ">Copy command</button></p></div>";
      body.innerHTML = "<h2>Character</h2>" + form + noChar + createCard;
      el("char-advanced-pre").textContent = state.playerRaw || "Nothing loaded yet.";
      return;
    }
    var dash = p.dash, inv = p.inv, tech = p.tech, quests = p.quests;
    var stageIdx = STAGES.indexOf(dash.stage);
    var maxHp = dash.maxHp || 1, maxSp = dash.maxSpirit || 1;
    var hpFilled = Math.round((dash.hp / maxHp) * 20);
    var spFilled = Math.round((dash.spirit / maxSp) * 20);
    var xpBar = "";
    if (dash.nextXp) {
      var xpFilled = Math.min(10, Math.round((dash.xp / dash.nextXp) * 10));
      xpBar = "<div class='vital'><div class='lab'><span><img src='assets/rc-icon-star.png' alt='' width='16' height='16'> XP — progress to next breakthrough (<span class='num'>" + dash.nextXp + "</span>)</span><span class='num' data-field='xp'>" + dash.xp + "</span></div>" +
        barHTML(10, xpFilled, "xp", "xp") + "</div>";
    } else {
      xpBar = "<div class='vital'><div class='lab'><span><img src='assets/rc-icon-star.png' alt='' width='16' height='16'> XP</span><span class='num' data-field='xp'>" + dash.xp + "</span></div>" +
        "<p class='fact'>Ascendant — the peak of the path.</p></div>";
    }
    // Next breakthrough: costs, what is missing, readiness, commands.
    var nextHtml = "";
    if (dash.nextXp) {
      var costLine = "<span class='num'>" + dash.nextXp + " XP</span> · <span class='num'>" + dash.nextSpirit + " spirit</span>" +
        (dash.nextMaterial ? " · " + esc(dash.nextMaterial) + " ×<span class='num'>" + dash.nextMaterialAmt + "</span>" : "") +
        " · <span class='num'>" + dash.nextChance + "%</span> chance";
      var lack = [];
      if (dash.xp < dash.nextXp) lack.push(dash.xp + " XP (need " + (dash.nextXp - dash.xp) + " more)");
      if (dash.spirit < dash.nextSpirit) lack.push(dash.spirit + " spirit (need " + (dash.nextSpirit - dash.spirit) + " more)");
      var held = 0;
      if (dash.nextMaterial) {
        var mid = MATERIAL_NAME_TO_ID[dash.nextMaterial];
        held = (inv.materials && inv.materials[mid]) || 0;
        if (held < dash.nextMaterialAmt) lack.push(esc(dash.nextMaterial) + " ×" + held + " (need " + dash.nextMaterialAmt + ")");
      }
      var lackLine = lack.length > 0
        ? "<p class='fact'><span class='lack'>You have " + lack.join(" · ") + "</span></p>"
        : "<p class='fact'>You meet the costs — break through when you are ready.</p>";
      var readyLine;
      if (dash.cultivateReady) {
        readyLine = "<p class='fact'>Cultivate: ready now — +8 XP, +5 spirit, 5-block cooldown</p>";
      } else if (dash.cultivateReadyHeight != null) {
        readyLine = "<p class='fact'>Cultivate: ready in <span class='num'>" + dash.cultivateReadyIn + "</span> blocks (height <span class='num'>" + dash.cultivateReadyHeight + "</span>)</p>";
      } else {
        readyLine = "<div class='unknown-box'><span class='q'>?</span><p><strong>Cultivate readiness is unknown</strong><br><span class='why'>The chain has not answered yet.</span></p></div>";
      }
      var meets = dash.xp >= dash.nextXp && dash.spirit >= dash.nextSpirit &&
        (!dash.nextMaterial || held >= dash.nextMaterialAmt);
      var lockReason = meets ? "" : "locked until " + dash.nextXp + " XP, " + dash.nextSpirit + " spirit" +
        (dash.nextMaterial ? ", " + dash.nextMaterial + " ×" + dash.nextMaterialAmt : "");
      nextHtml =
        "<section class='panel' aria-label='Next breakthrough'><h2>Next breakthrough</h2>" +
        "<p class='fact'>" + costLine + "</p>" + lackLine + readyLine +
        "<div class='cmd'><h3><img src='assets/rc-icon-scroll.png' alt='' width='16' height='16'> Cultivate</h3>" +
        "<pre id='cultivate-cmd'>" + esc(cmdFor(CMD_TEMPLATES.cultivate)) + "</pre>" +
        "<p><button type='button' class='btn small' data-action='copy' data-target='cultivate-cmd'" + (state.demo ? " disabled" : "") + ">Copy command</button></p>" +
        (state.demo ? "<p class='cmd-note inert'>Commands are inert in DEMO mode.</p>" : "") + "</div>" +
        "<div class='cmd'><h3><img src='assets/rc-icon-scroll.png' alt='' width='16' height='16'> Breakthrough" + (meets ? "" : " — locked") + "</h3>" +
        "<pre id='breakthrough-cmd'>" + esc(cmdFor(CMD_TEMPLATES.breakthrough)) + "</pre>" +
        "<p><button type='button' class='btn small' data-action='copy' data-target='breakthrough-cmd'" + ((state.demo || !meets) ? " disabled" : "") + ">" + (meets ? "Copy command" : "Copy command — " + esc(lockReason)) + "</button></p></div>" +
        "<p><button type='button' class='btn' data-action='consult'" + ((state.demo || state.consulting) ? " disabled" : "") + ">" +
        (state.consulting ? "Consulting the chain…" : "Consult the chain") + "</button></p>" +
        "<p class='consult-status' id='char-consult-status'>" + (state.consulting ? "the chain has not answered yet" : "") + "</p>" +
        "</section>";
    } else {
      nextHtml = "<section class='panel' aria-label='Next breakthrough'><h2>Next breakthrough</h2>" +
        "<p class='fact'>Ascendant — the peak of the path.</p></section>";
    }
    // Materials strip.
    var matsHtml = "<section class='panel' aria-label='Materials'><h2>Materials</h2><div class='mats'>";
    MAT_ORDER.forEach(function (pair) {
      var n = (inv.materials && inv.materials[pair[0]]) || 0;
      matsHtml += "<span class='mat" + (n === 0 ? " zero" : "") + "' data-field='mat-" + pair[0] + "'>" +
        "<img src='" + MAT_ICON[pair[0]] + "' alt='' width='16' height='16'> " + esc(pair[1]) +
        " ×<span class='num'>" + n + "</span></span>";
    });
    matsHtml += "</div></section>";
    // Checklist + journey.
    var items = deriveProgress(dash, inv, tech, quests);
    var checkHtml = "<section class='panel' aria-label='Checklist'><h2>First steps</h2>" +
      checkListHTML(items, ["created", "harvested", "cultivated", "breakthrough", "technique", "crafted", "quest", "sect"]) + "</section>";
    var journeyHtml = "<section class='panel' aria-label='Journey'><h2>The path so far</h2><ul class='check'>";
    JOURNEY.forEach(function (j) {
      var it = items[j[0]];
      if (!it) return;
      var mark = it.state === "done" ? "✓" : it.state === "todo" ? "○" : "?";
      var cls = it.state === "done" ? "st-done" : it.state === "todo" ? "st-todo" : "st-unk";
      // JOURNEY labels already carry their step number ("1 · Create your
      // character") — do not prefix another one.
      journeyHtml += "<li><span class='" + cls + "'>" + mark + "</span> " + esc(j[1]);
      var jwhy = it.why || "";
      if (j[0] === "cultivated" && it.state === "unknown") jwhy = CULTIVATE_WHY;
      if (it.state === "unknown" && jwhy) journeyHtml += "<span class='why'>" + esc(jwhy) + "</span>";
      journeyHtml += "</li>";
    });
    journeyHtml += "</ul></section>";
    // Techniques: learned + open library + sect-bound (01 §3, 02 wireframe).
    var techHtml = "<section class='panel' aria-label='Techniques'><h2>Techniques</h2>";
    if (tech.learned.length > 0) {
      techHtml += "<h3>Learned</h3>";
      tech.learned.forEach(function (t) {
        var lib = null;
        tech.library.forEach(function (l) { if (l.id === t.id) lib = l; });
        techHtml += "<div class='tech'><div class='tname'>" + esc(t.name) + " · level " + t.level + "/" + t.max +
          (t.level >= t.max ? "<span class='tag jade'>MAX LEVEL</span>" : "") + "</div>" +
          barHTML(t.max, t.level, "xp") +
          "<div class='tmeta'>" + (lib ? lib.cost + " spirit per level" : "") +
          (t.level < t.max ? " · level up with LearnTechnique(\"" + esc(t.id) + "\")" : "") + "</div></div>";
      });
    } else {
      techHtml += "<p>No techniques learned yet.</p>";
    }
    var open = tech.library.filter(function (t) { return !t.sectBound; });
    var learnedIds = {};
    tech.learned.forEach(function (t) { learnedIds[t.id] = true; });
    var openNew = open.filter(function (t) { return !learnedIds[t.id]; });
    if (openNew.length > 0) {
      techHtml += "<h3>Open library</h3>";
      openNew.forEach(function (t) {
        var stageOk = STAGES.indexOf(dash.stage) >= STAGES.indexOf(t.minStage);
        var prereqMet = !t.req || !!learnedIds[t.req];
        var prereqName = "";
        if (t.req) {
          tech.library.forEach(function (l) { if (l.id === t.req) prereqName = l.name; });
        }
        techHtml += "<div class='tech'><div class='tname'>" + esc(t.name) + " · " + esc(t.minStage) + " · " +
          t.cost + " spirit/level · max " + t.max + "</div>" +
          "<div class='tmeta'>" +
          (stageOk ? "" : "Locked until " + esc(t.minStage) + ". ") +
          (t.req ? "Prerequisite: " + esc(prereqName || t.req) + " — " + (prereqMet ? "met." : "not met.") + " " : "") +
          (stageOk && prereqMet ? "Learn with LearnTechnique(\"" + esc(t.id) + "\")." : "") +
          "</div></div>";
      });
    }
    var bound = tech.library.filter(function (t) { return t.sectBound; });
    if (bound.length > 0) {
      techHtml += "<h3>Sect-bound</h3>";
      bound.forEach(function (t) {
        techHtml += "<div class='tech'><div class='tname'>" + esc(t.name) +
          "<span class='tag crimson'>SECT-BOUND</span></div>" +
          "<div class='tmeta'>" + esc(t.minStage) + " · " + t.cost + " spirit/level · max " + t.max + ".</div>" +
          "<div class='unknown-box'><span class='q'>?</span><p>Render cannot say which sects registered this art.</p></div></div>";
      });
    }
    techHtml += "</section>";

    body.innerHTML =
      "<h2>" + esc(dash.name) + "</h2>" +
      "<p class='note'>Address <span class='num'>" + esc(state.playerAddr || "demo") + "</span> · " +
      (state.demo ? "DEMO sample data" : "loaded from the chain at height " + (state.height || "?")) + "</p>" +
      form +
      "<div class='char-layout'><div>" +
      "<section class='panel' aria-label='Character'><div class='portrait-row'>" +
      "<img class='portrait' src='" + (PORTRAIT[dash.stage] || PORTRAIT.Mortal) + "' alt='Portrait — " + esc(dash.stage) + "' width='96' height='96'>" +
      "<div class='sprite' aria-hidden='true'></div>" +
      "<div class='who'><div class='name'>" + esc(dash.name) + "</div>" +
      "<div class='stage'>" + esc(dash.stage) + "</div>" +
      "<div class='sect'>" + (dash.sectId ? esc(dash.sectName || ("Sect #" + dash.sectId)) + " #" + dash.sectId : "No sect") + "</div>" +
      "</div></div>" +
      "<div class='vital'><div class='lab'><span><img src='assets/rc-icon-heart.png' alt='' width='16' height='16'> HP</span><span class='num' data-field='hp'>" + dash.hp + "/" + dash.maxHp + "</span></div>" +
      barHTML(20, hpFilled, "hp", "hp") + "</div>" +
      "<div class='vital'><div class='lab'><span><img src='assets/rc-icon-spirit.png' alt='' width='16' height='16'> Spirit</span><span class='num' data-field='spirit'>" + dash.spirit + "/" + dash.maxSpirit + "</span></div>" +
      barHTML(20, spFilled, "sp", "spirit") + "</div>" +
      xpBar +
      "<p class='numrow'>Reputation <span class='num' data-field='rep'>" + dash.reputation + "</span> · Breakthroughs <span class='num' data-field='breakthroughs'>" + dash.breakthroughs + "</span> (failed: <span class='num'>" + dash.failedBreakthroughs + "</span>)</p>" +
      "</section>" +
      nextHtml + matsHtml +
      "</div><div>" +
      checkHtml + journeyHtml + techHtml +
      "</div></div>";
    el("char-advanced-pre").textContent = state.playerRaw || "Nothing loaded yet.";
  }

  // --- character loading: four parallel Render calls (as before) ---
  function loadCharacter(addr, silent) {
    addr = (addr || "").trim();
    if (!addr) return;
    if (addr.slice(0, 2) !== "g1") {
      var note = el("char-addr-note");
      if (note) {
        note.textContent = "That does not look like a g1… address.";
        note.classList.add("error");
      }
      return;
    }
    state.playerAddr = addr;
    try { window.localStorage.setItem(ADDR_KEY, addr); } catch (e) { /* ignore */ }
    if (state.demo) return;
    Promise.all([
      qrender(WORLD_PKG, "player/" + addr),
      qrender(WORLD_PKG, "player/" + addr + "/inventory"),
      qrender(WORLD_PKG, "player/" + addr + "/techniques"),
      qrender(QUESTS_PKG, "player/" + addr)
    ]).then(function (results) {
      var dashRes = results[0], invRes = results[1], techRes = results[2], questRes = results[3];
      [dashRes, invRes, techRes, questRes].forEach(function (r) {
        if (r.errorType && r.errorType.indexOf("InvalidPkgPathError") !== -1) noteDeployment(r);
      });
      var rawParts = [];
      if (dashRes.ok) rawParts.push("== world /player/" + addr + " ==\n" + dashRes.markdown);
      else rawParts.push("== world /player/" + addr + " ==\nERROR: " + (dashRes.errorType || "request failed") + "\n" + curlFor(WORLD_PKG, "player/" + addr));
      if (invRes.ok) rawParts.push("== world /player/" + addr + "/inventory ==\n" + invRes.markdown);
      if (techRes.ok) rawParts.push("== world /player/" + addr + "/techniques ==\n" + techRes.markdown);
      if (questRes.ok) rawParts.push("== quests /player/" + addr + " ==\n" + questRes.markdown);
      state.playerRaw = rawParts.join("\n\n");
      if (!dashRes.ok) {
        state.player = null;
        renderCharacter();
        renderChip();
        var n = el("char-addr-note");
        if (n) {
          n.textContent = "The chain answered with an error for this address (" + (dashRes.errorType || "request failed") + ") — most likely: not deployed on this chain yet. Switch the endpoint above or use the curl command in the Advanced panel.";
          n.classList.add("error");
        }
        return;
      }
      var dash = parseDashboard(dashRes.markdown);
      if (!dash.exists) {
        state.player = { dash: dash, inv: null, tech: null, quests: null };
        renderCharacter();
        renderChip();
        return;
      }
      state.player = {
        dash: dash,
        inv: invRes.ok ? parseInventory(invRes.markdown) : { exists: true, materials: {}, artifacts: [] },
        tech: techRes.ok ? parseTechniques(techRes.markdown) : { exists: true, learned: [], library: [] },
        quests: questRes.ok ? parseQuestStatus(questRes.markdown) : { done: [], perQuest: {}, total: 4 }
      };
      renderCharacter();
      renderChip();
    }).catch(function (err) {
      state.player = null;
      renderCharacter();
      renderChip();
      var n2 = el("char-addr-note");
      if (n2) {
        n2.textContent = "Request failed in this browser: " + err.message + " — usually CORS. Use the curl command in the Advanced panel with path player/" + addr + ".";
        n2.classList.add("error");
      }
    });
  }

  // --- wiring ---
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-action]");
    if (t) {
      var action = t.getAttribute("data-action");
      if (action === "select-location") {
        state.selectedLoc = t.getAttribute("data-id");
        renderMap();
        var box = el("map-selected");
        if (box) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else if (action === "copy") {
        var card = t.closest(".cmd");
        if (card) copyCommand(t.getAttribute("data-target"), card);
      } else if (action === "consult") {
        consultChain();
      } else if (action === "back-map") {
        e.preventDefault();
        showView("map");
      } else if (action === "load-character") {
        var input = el("char-addr-input");
        if (input) loadCharacter(input.value);
      } else if (action === "forget-address") {
        try { window.localStorage.removeItem(ADDR_KEY); } catch (err) { /* ignore */ }
        state.playerAddr = null;
        state.player = null;
        renderCharacter();
        renderChip();
      }
      return;
    }
    // Id-based buttons: use closest() — clicks land on the inner img/span,
    // whose own id is different (or empty).
    var btn = e.target.closest("#map-enter, #map-character-btn, #loc-back, #char-back, #ep-local, #ep-onyx, #ep-apply");
    if (btn) {
      var id = btn.id;
      if (id === "map-enter") {
        if (state.selectedLoc) { renderLocation(); showView("location"); }
      } else if (id === "map-character-btn") {
        renderCharacter();
        showView("character");
      } else if (id === "loc-back" || id === "char-back") {
        showView("map");
      } else if (id === "ep-local") {
        setEndpoint(PRESETS.local.rpc);
      } else if (id === "ep-onyx") {
        setEndpoint(PRESETS.onyx.rpc);
      } else if (id === "ep-apply") {
        var custom = el("ep-custom");
        if (custom && custom.value) setEndpoint(custom.value);
      }
    }
  });

  document.addEventListener("input", function (e) {
    if (e.target && e.target.id === "harvest-key") {
      state.keyName = e.target.value;
      var pre = el("harvest-cmd");
      var loc = state.selectedLoc ? findLoc(state.selectedLoc) : null;
      if (pre && loc) pre.textContent = harvestCommand(loc.id);
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target && e.target.id === "char-addr-input") {
      e.preventDefault();
      loadCharacter(e.target.value);
    }
  });

  // --- boot ---
  (function boot() {
    state.demo = demoFromUrl();
    if (state.demo) {
      document.body.classList.add("demo");
      el("demo-ribbon").hidden = false;
      el("demo-watermark").hidden = false;
      state.locations = DEMO.locations;
      state.quests = DEMO.questCatalog;
      state.recipes = DEMO.recipeCatalog;
      state.player = { dash: DEMO.dash, inv: DEMO.inv, tech: DEMO.tech, quests: DEMO.quests };
      state.playerAddr = null;
      state.playerRaw = "DEMO fixture, not live Render output.\n# Wren\n- Stage: **Qi Gathering**\n- XP: 86\n- HP: 150/150\n- Spirit: 55/90\n- Reputation: 22\n- Sect: **Azure Sect** (#1)\n- Breakthroughs: 1 (failed: 0)\n- Next breakthrough: 400 XP, 80 spirit, Spirit Stone x1 — 90% chance\n- Cultivate: ready now\n- Artifacts: 3 owned (3 equipped)\n- Techniques learned: 2\n- Quests completed: 3 of 4";
      el("map-advanced-pre").textContent = "DEMO fixture, not live Render output.\n# The World — Locations\n" +
        DEMO.locations.map(function (l) {
          return "## " + l.name + " (`" + l.id + "`)\n" + l.desc +
            "\n- Yields: " + l.yieldName + " x" + l.yieldAmt +
            "\n- Requires: " + l.minStage + "\n- Danger: " + l.danger;
        }).join("\n\n");
      updateBanner();
      renderMap();
      renderCharacter();
      showView("map");
      // Endpoint switcher + status line also reflect the URL in DEMO mode
      // (setEndpoint's demo path only syncs the switcher, never fetches).
      setEndpoint(rpcFromUrl() || PRESETS.local.rpc, false);
      loadStatus();
      return;
    }
    var rpc = rpcFromUrl() || PRESETS.local.rpc;
    var saved = null;
    try { saved = window.localStorage.getItem(ADDR_KEY); } catch (err) { /* ignore */ }
    if (saved) state.playerAddr = saved;
    el("ep-custom").value = rpc.replace(/\/$/, "");
    setEndpoint(rpc, false);
    renderCharacter();
    showView("map");
  })();
})();
