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
  function el(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // --- endpoint selection ---
  function rpcFromUrl() {
    try {
      var q = new URLSearchParams(window.location.search).get("rpc");
      if (q && /^https?:\/\//.test(q)) return q;
    } catch (e) { /* ignore */ }
    return null;
  }

  function setEndpoint(rpc, pushUrl) {
    state.rpc = rpc.replace(/\/$/, "");
    el("rpc-input").value = state.rpc;
    el("preset-local").classList.toggle("active-preset", state.rpc === PRESETS.local.rpc);
    el("preset-onyx").classList.toggle("active-preset", state.rpc === PRESETS.onyx.rpc);
    if (pushUrl !== false) {
      try {
        var u = new URL(window.location.href);
        u.searchParams.set("rpc", state.rpc);
        window.history.replaceState(null, "", u.toString());
      } catch (e) { /* ignore */ }
    }
    refreshCommands();
    loadStatus();
    queryRender("", true);
    loadLeaderboard();
    if (state.playerAddr) loadCharacter(state.playerAddr, true);
  }

  function chainIdForCommands() {
    return state.network || state.chainId;
  }

  function refreshCommands() {
    var chain = chainIdForCommands();
    document.querySelectorAll("[data-cmd]").forEach(function (pre) {
      var key = pre.getAttribute("data-cmd");
      if (CMD_TEMPLATES[key]) pre.textContent = buildCommand(CMD_TEMPLATES[key], chain, state.rpc);
    });
    var g = el("guardian-cmd");
    if (g) g.textContent = buildCommand(CMD_TEMPLATES.guardian, chain, state.rpc);
    var n = el("nochar-cmd");
    if (n) n.textContent = buildCommand(CMD_TEMPLATES.create, chain, state.rpc);
    var note = el("guardian-cmd-note");
    if (note) {
      note.textContent = state.playerAddr
        ? "Run it with the key whose address is " + state.playerAddr + "."
        : "Load your character above first, then run it with that address's key.";
    }
  }

  // --- banner: always names the chain + deployment state, from live data ---
  // NOTE: the heading and the body are separate elements. Do NOT rewrite
  // #deploy-banner's innerHTML here — doing so destroys the #banner-text
  // span, so the next updateBanner() call finds null and throws
  // ("Cannot set properties of null (setting 'textContent')"), which used
  // to reject the Live Chain Data query promise (bug found 2 Dec 2026).
  function updateBanner() {
    var b = el("deploy-banner");
    var h = el("banner-head");
    var t = el("banner-text");
    if (!b || !h || !t) return;
    var chainKind = state.network ? classifyChain(state.network, state.rpc) : null;
    var chainWord = state.network
      ? ("chain " + state.network + (state.height ? (" · height " + state.height) : ""))
      : ("RPC " + state.rpc);
    if (!state.statusOk) {
      b.className = "banner unknown";
      h.textContent = "RPC UNREACHABLE.";
      t.textContent = "Could not reach " + state.rpc + " from this browser (CORS or offline). " +
        "The curl command in the Live Chain Data panel queries the same endpoint — use that to check the chain. " +
        "Nothing on this page is live data until the RPC answers.";
      return;
    }
    if (state.deployed === false) {
      b.className = "banner";
      var kind = chainKind === "onyx" ? "ONYX TESTNET"
        : chainKind === "local" ? "LOCAL DEV CHAIN — nothing here is testnet"
        : "CHAIN " + state.network;
      h.textContent = "⚠ NOT YET DEPLOYED — " + kind + ".";
      t.textContent = "Talking to " + chainWord + " at " + state.rpc + ". The realm path " +
        "returns the chain's own InvalidPkgPathError (" + (state.deployError || "package not found") +
        ") — shown verbatim in the Live panel. The play commands are ready to run after deployment.";
      return;
    }
    if (state.deployed === true) {
      b.className = "banner live";
      var kind2 = chainKind === "onyx" ? "ONYX TESTNET — RealmCraft is LIVE."
        : chainKind === "local" ? "LOCAL DEV CHAIN — RealmCraft is LIVE here (dev chain, not testnet)."
        : "RealmCraft is LIVE on chain " + state.network + ".";
      h.textContent = "✓ " + kind2;
      t.textContent = "Talking to " + chainWord + " at " + state.rpc + ". Render answered with real realm data.";
      return;
    }
    b.className = "banner unknown";
    h.textContent = (chainKind === "onyx" ? "ONYX TESTNET" : chainKind === "local" ? "LOCAL DEV CHAIN — nothing here is testnet" : "CHAIN " + (state.network || "?")) + " — DEPLOYMENT UNKNOWN.";
    t.textContent = "Talking to " + chainWord + " at " + state.rpc + ". The home Render query has not answered yet — deployment status will show here once it does.";
  }

  // --- chain status (real /status query) ---
  function loadStatus() {
    var node = el("chain-status");
    var node2 = el("chain-status-2");
    node.textContent = "asking " + state.rpc + " …";
    node2.textContent = "asking " + state.rpc + " …";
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
          var txt = "chain " + net + " · height " + info.latest_block_height +
            " · " + state.rpc + " · live";
          node.textContent = txt; node.className = "ok";
          node2.textContent = txt; node2.className = "ok";
          refreshCommands();
        } else {
          state.statusOk = false;
          node.textContent = "unexpected /status response (see console)";
          node.className = "bad";
          node2.textContent = node.textContent; node2.className = "bad";
        }
        updateBanner();
      })
      .catch(function (err) {
        state.statusOk = false;
        var txt = "unreachable from this browser: " + err.message + " — try the curl command below.";
        node.textContent = txt; node.className = "bad";
        node2.textContent = txt; node2.className = "bad";
        updateBanner();
      });
  }

  // --- Render query (real abci_query vm/qrender) ---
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

  function noteDeployment(res) {
    if (res.ok) { state.deployed = true; state.deployError = null; }
    else if (res.errorType && res.errorType.indexOf("InvalidPkgPathError") !== -1) {
      state.deployed = false; state.deployError = res.errorType;
    }
    updateBanner();
  }

  function curlFor(pkg, renderPath) {
    var data = b64encode(pkg + ":" + renderPath);
    var url = state.rpc + "/abci_query?path=vm/qrender&data=" + encodeURIComponent(data);
    return "curl -s '" + url + "' | python3 -c \"import json,sys,base64;" +
      " d=json.load(sys.stdin); r=d['result']['response'];" +
      " v=r.get('Value') or (r.get('ResponseBase') or {}).get('Data');" +
      " print(base64.b64decode(v).decode() if v else r)\"";
  }

  function queryRender(renderPath, silent) {
    var out = el("render-output");
    el("curl-cmd").textContent = curlFor(WORLD_PKG, renderPath);
    if (!silent) out.textContent = "Querying " + WORLD_PKG + " path \"" + renderPath + "\" on " + state.rpc + " …";
    qrender(WORLD_PKG, renderPath)
      .then(function (res) {
        if (renderPath === "") noteDeployment(res);
        if (!res.ok) {
          out.textContent = res.errorType === "unexpected-response"
            ? "Unexpected RPC response:\n" + JSON.stringify(res.raw, null, 2)
            : "The chain answered with an error (nothing deployed yet means this is expected):\n" +
              (res.errorType || "") + "\n" + JSON.stringify((res.raw && res.raw.result && res.raw.result.response && res.raw.result.response.ResponseBase && res.raw.result.response.ResponseBase.Error) || res.raw, null, 2);
          return;
        }
        out.textContent = res.markdown;
      })
      .catch(function (err) {
        out.textContent = "Request failed in this browser: " + err.message +
          "\nThis is usually CORS (the RPC does not send cross-origin headers) " +
          "or the RPC being unreachable. Use the curl command above — it queries " +
          "the same endpoint and works.";
      });
  }

  // --- character: checklist + journey + techniques, all from Render ---
  function renderItemList(ul, items, keys) {
    ul.innerHTML = "";
    keys.forEach(function (key) {
      var it = items[key];
      var li = document.createElement("li");
      li.className = it.state;
      var mark = it.state === "done" ? "✓" : it.state === "todo" ? "○" : "?";
      li.innerHTML = "<span class='mark'>" + mark + "</span><strong>" + esc(it.label) + "</strong>" +
        "<span class='item-note'>" + esc(it.note) + "</span>";
      ul.appendChild(li);
    });
  }

  function loadCharacter(addr, silent) {
    addr = (addr || "").trim();
    if (!addr) { el("char-status").textContent = "Paste a g1… address first."; return; }
    state.playerAddr = addr;
    el("char-status").textContent = "Asking the chain about " + addr + " …";
    el("char-box").hidden = true;
    el("nochar-box").hidden = true;
    Promise.all([
      qrender(WORLD_PKG, "player/" + addr),
      qrender(WORLD_PKG, "player/" + addr + "/inventory"),
      qrender(WORLD_PKG, "player/" + addr + "/techniques"),
      qrender(QUESTS_PKG, "player/" + addr)
    ]).then(function (results) {
      var dashRes = results[0], invRes = results[1], techRes = results[2], questRes = results[3];
      [dashRes, invRes, techRes, questRes].forEach(function (r) { if (r.errorType && r.errorType.indexOf("InvalidPkgPathError") !== -1) noteDeployment(r); });
      var rawParts = [];
      if (dashRes.ok) rawParts.push("== world /player/" + addr + " ==\n" + dashRes.markdown);
      else rawParts.push("== world /player/" + addr + " ==\nERROR: " + (dashRes.errorType || "request failed") + "\n" + JSON.stringify(dashRes.raw, null, 2));
      if (invRes.ok) rawParts.push("== world /player/" + addr + "/inventory ==\n" + invRes.markdown);
      if (techRes.ok) rawParts.push("== world /player/" + addr + "/techniques ==\n" + techRes.markdown);
      if (questRes.ok) rawParts.push("== quests /player/" + addr + " ==\n" + questRes.markdown);
      el("player-raw").textContent = rawParts.join("\n\n");

      if (!dashRes.ok) {
        el("char-status").innerHTML = "The chain answered with an error for this address — see the raw output below. " +
          "Most likely: <strong>not deployed on this chain yet</strong> (" + esc(dashRes.errorType || "request failed") + "). " +
          "Switch the endpoint above or use the curl command to check.";
        el("char-box").hidden = false;
        el("player-raw").textContent = rawParts.join("\n\n");
        return;
      }
      var dash = parseDashboard(dashRes.markdown);
      if (!dash.exists) {
        el("char-status").textContent = "No character exists for " + addr + " on this chain.";
        el("nochar-box").hidden = false;
        el("char-box").hidden = true;
        refreshCommands();
        renderGuardian(null, null, null);
        return;
      }
      var inv = invRes.ok ? parseInventory(invRes.markdown) : { exists: true, materials: {}, artifacts: [] };
      var tech = techRes.ok ? parseTechniques(techRes.markdown) : { exists: true, learned: [], library: [] };
      var quests = questRes.ok ? parseQuestStatus(questRes.markdown)
        : { done: [], perQuest: {}, total: 4 };
      state.player = { dash: dash, inv: inv, tech: tech, quests: quests };

      el("char-status").textContent = "Loaded from the chain at height " + (state.height || "?") + ".";
      el("char-box").hidden = false;
      el("char-name").textContent = dash.name + " — " + dash.stage;
      el("char-summary").textContent = "XP " + dash.xp + " · HP " + dash.hp + "/" + dash.maxHp +
        " · Spirit " + dash.spirit + "/" + dash.maxSpirit + " · Reputation " + dash.reputation +
        " · Sect " + (dash.sectId !== 0 ? (dash.sectName || ("#" + dash.sectId)) : "none") +
        " · Breakthroughs " + dash.breakthroughs + " (failed " + dash.failedBreakthroughs + ")" +
        " · Artifacts " + dash.artifactsOwned + " (" + dash.equipped + " equipped)" +
        " · Techniques " + dash.techniquesLearned +
        " · Quests " + dash.questsDone + " of " + dash.questsTotal + ".";

      var items = deriveProgress(dash, inv, tech, quests);
      renderItemList(el("checklist"), items,
        ["created", "harvested", "cultivated", "breakthrough", "technique", "crafted", "quest", "sect"]);
      renderItemList(el("journey"), items, JOURNEY.map(function (j) { return j[0]; }));
      // Journey labels carry the step number; rewrite the label text.
      Array.prototype.forEach.call(el("journey").children, function (li, i) {
        var strong = li.querySelector("strong");
        if (strong) strong.textContent = JOURNEY[i][1];
      });
      renderTechPanel(dash, tech);
      renderGuardian(dash, quests, inv, questRes.ok ? questRes.markdown : null);
      refreshCommands();
    }).catch(function (err) {
      el("char-status").textContent = "Request failed in this browser: " + err.message +
        " — usually CORS. Use the curl command in the Live panel with path player/" + addr + ".";
    });
  }

  function renderTechPanel(dash, tech) {
    var panel = el("tech-panel");
    var html = "";
    if (tech.learned.length > 0) {
      html += "<p><strong>Learned:</strong> " +
        tech.learned.map(function (t) { return esc(t.name) + " — level " + t.level + "/" + t.max; }).join("; ") + ".</p>";
    } else {
      html += "<p>No techniques learned yet (Render: “No techniques learned yet.”).</p>";
    }
    var bound = tech.library.filter(function (t) { return t.sectBound; });
    if (bound.length > 0) {
      // Render names no sect here: the library line reads "sect-bound
      // (registered per sect)" and binding lives in the per-sect registry
      // (techniques.sectTechniques), not in the technique table. Whether
      // YOUR sect registered a given art is therefore not something this
      // Render route can say — it is not claimed either way below.
      html += "<p><strong>Sect-bound techniques</strong> (from the live library; binding is per-sect — a sect leader registers an art with <code>RegisterSectTechnique(techID)</code> on the sects realm, and can revoke it with <code>RevokeSectTechnique(techID)</code>; learned levels are kept if you leave the sect):</p><ul>";
      bound.forEach(function (t) {
        html += "<li>" + esc(t.name) + " — sect-bound (registered per sect) — " +
          "requires " + esc(t.minStage) + ", " + t.cost + " spirit. " +
          "<span class='warn'>Render does not say whether your sect has registered this art — ask your sect leader, or try <code>LearnTechnique(" + esc(t.id) + ")</code> and read the chain's answer.</span></li>";
      });
      html += "</ul>";
    } else if (tech.library.length > 0) {
      html += "<p class='muted'>The live library lists no sect-bound techniques.</p>";
    } else {
      html += "<p class='muted'>Library not returned by Render for this address — see the raw output.</p>";
    }
    html += "<p class='muted'>Source: world Render <code>/player/" + esc(state.playerAddr) + "/techniques</code> (learned list + library). " +
      "Learning costs spirit via <code>LearnTechnique(id)</code>; sect-bound arts are bestowed by a sect elder via <code>GrantSectTechnique</code>.</p>";
    panel.innerHTML = html;
  }

  // Guardian panel — every number comes from the quests realm Render
  // "player/<addr>" ("## The Ashen Guardian" section), parsed by
  // parseGuardian(). The fight itself is FightGuardian() on the quests
  // realm (see CMD_TEMPLATES.guardian): a deterministic roll, not a
  // quest-form gate. CompleteQuest ashen-guardian is NOT a second claim
  // path — it panics unless the guardian is already defeated.
  function renderGuardian(dash, quests, inv, guardianMd) {
    var panel = el("guardian-panel");
    if (!dash) {
      panel.innerHTML = "<p class='muted'>Load a character above to see your guardian status.</p>";
      return;
    }
    var g = parseGuardian(guardianMd);
    var stageIdx = STAGES.indexOf(dash.stage);
    var qiIdx = STAGES.indexOf("Qi Gathering");
    var meetsStage = stageIdx >= qiIdx && qiIdx !== -1;
    var meetsSpirit = (dash.spirit || 0) >= 30;
    var herbs = (inv && inv.materials && inv.materials.spirit_herb) || 0;
    var meetsHerb = herbs >= 1;
    var done = quests && quests.perQuest["ashen-guardian"] === true;
    // Cooldown: attempts are cooldownBlocks apart; the record carries the
    // last attempt height, and state.height is the live chain height.
    var cooldown;
    if (!g.fought) {
      cooldown = "No cooldown — never fought.";
    } else if (g.lastHeight === null || g.cooldownBlocks === null) {
      cooldown = "<em>unknown — Render did not return a last-attempt height or cooldown.</em>";
    } else if (state.height === null || state.height === undefined) {
      cooldown = "<em>unknown — chain height not loaded yet (last attempt at height " + g.lastHeight + ", attempts are " + g.cooldownBlocks + " blocks apart).</em>";
    } else {
      var since = parseInt(state.height, 10) - g.lastHeight;
      var left = g.cooldownBlocks - since;
      cooldown = left > 0
        ? "<span class='warn'>Recovering — " + left + " more block(s) (last attempt height " + g.lastHeight + ", now " + state.height + ").</span>"
        : "<span class='ok'>Ready — last attempt was height " + g.lastHeight + " (" + since + " blocks ago).</span>";
    }
    function row(label, value) {
      return "<tr><td>" + label + "</td><td>" + value + "</td></tr>";
    }
    function num(v) {
      return (v === null || v === undefined)
        ? "<em>unknown — Render did not return this field</em>" : v;
    }
    var html = "<table>" +
      row("Guardian quest", "<code>ashen-guardian</code> — “The Ashen Guardian” (quests realm, fought with <code>FightGuardian()</code>)") +
      row("Completed?", done ? "<span class='ok'>Yes — guardian defeated, reward claimed (150 XP, Spirit Stone ×1, rep +10). Further FightGuardian calls panic: the quest is complete.</span>"
        : "<span class='warn'>Not completed yet.</span>") +
      row("Eligibility", (meetsStage ? "Stage ✓ (" + esc(dash.stage) + " ≥ Qi Gathering)" : "Stage ✗ (" + esc(dash.stage || "?") + " — needs Qi Gathering)") +
        " · " + (meetsSpirit ? "Spirit ✓ (" + dash.spirit + " ≥ 30)" : "Spirit ✗ (" + dash.spirit + " — needs 30)") +
        " · " + (meetsHerb ? "Spirit Herb ✓ (" + herbs + " ≥ 1)" : "Spirit Herb ✗ (" + herbs + " — needs 1)")) +
      row("Attempts", g.fought ? g.attempts : "0 — never fought.") +
      row("Victories / defeats", g.fought ? (g.victories + " / " + g.defeats) : "0 / 0 — never fought.") +
      row("Last outcome", g.fought
        ? esc(g.lastOutcome || "unknown") + (g.lastHeight !== null ? " (height " + g.lastHeight + ")" : "")
        : "Never fought.") +
      row("Best power", g.fought ? num(g.bestPower) : "— (never fought)") +
      row("Current power / win chance", num(g.power) + " power — win chance " + num(g.winChance) + "% against guardian power " + num(g.guardianPower) + " (chance 10–90%, deterministic roll).") +
      row("Cooldown", cooldown) +
      row("Cost per attempt", "30 spirit + 1 Spirit Herb (charged before the roll, kept even on defeat). Defeat costs 20 HP, never below 1; victory restores HP to full.") +
      "</table>" +
      "<p class='muted'>Source: quests realm Render <code>player/" + esc(state.playerAddr) + "</code> (guardian record) + dashboard (stage/spirit) + inventory (herbs). " +
      "The fight is <code>FightGuardian()</code> on <code>gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests</code> — no arguments; the copyable command below is the real call. " +
      "Do not call <code>CompleteQuest ashen-guardian</code> to fight: it panics unless the guardian is already defeated.</p>";
    panel.innerHTML = html;
  }

  // --- leaderboard (real paging via world Render "leaderboard/<offset>") ---
  // One page is TopPlayers(offset, 10); the page itself carries the total
  // ("Showing X of Y cultivators."), so Next/Prev enable exactly when
  // more pages exist. Page counts are never invented: if the total is
  // missing, Next stays disabled. A chain whose world realm predates the
  // Phase-3 route answers "leaderboard/<offset>" with the "mists shift"
  // unknown-path page — that is reported, not papered over.
  function loadLeaderboard() {
    var list = el("lb-list");
    var offset = (state.lbPage - 1) * 10;
    var path = offset > 0 ? "leaderboard/" + offset : "leaderboard";
    list.innerHTML = "<p class='muted'>Querying Render /" + esc(path) + " on " + esc(state.rpc) + " …</p>";
    qrender(WORLD_PKG, path).then(function (res) {
      if (!res.ok) {
        if (res.errorType && res.errorType.indexOf("InvalidPkgPathError") !== -1) noteDeployment(res);
        list.innerHTML = "<p class='bad'>The chain answered with an error: " + esc(res.errorType || "request failed") +
          " — most likely not deployed on this chain yet. Raw error is in the Live panel.</p>";
        el("lb-note").textContent = "";
        el("lb-page-label").textContent = "Page " + state.lbPage;
        el("lb-next").disabled = true; el("lb-prev").disabled = state.lbPage <= 1;
        return;
      }
      var lb = parseLeaderboard(res.markdown);
      state.lbEntries = lb.entries;
      state.lbTotal = lb.total;
      if (lb.unknownPath) {
        // The deployed realm has no "leaderboard/<offset>" route (pre-Phase-3
        // build): page 1 is the only page it can serve. Step back to it.
        list.innerHTML = "<p class='bad'>This chain's world realm has no paged leaderboard route — <code>leaderboard/" + offset + "</code> is an unknown path there. The deployed realm predates the Phase-3 route; only page 1 exists on this chain.</p>";
        el("lb-note").textContent = "Source: world Render /leaderboard (unpaged build).";
        el("lb-page-label").textContent = "Page " + state.lbPage + " (unpaged chain)";
        el("lb-next").disabled = true; el("lb-prev").disabled = state.lbPage <= 1;
        return;
      }
      var pages = lb.total !== null ? Math.max(1, Math.ceil(lb.total / 10)) : null;
      el("lb-page-label").textContent = pages !== null
        ? ("Page " + state.lbPage + " of " + pages + (lb.total !== null ? (" · " + lb.total + " character(s) registered") : ""))
        : ("Page " + state.lbPage);
      // Next exists exactly when this page does not reach the total.
      el("lb-next").disabled = !(lb.total !== null && offset + lb.entries.length < lb.total);
      el("lb-prev").disabled = state.lbPage <= 1;
      if (lb.empty) {
        list.innerHTML = "<p>No cultivators yet. The mountain waits.</p>";
        el("lb-note").textContent = "Source: world Render /" + path + " (0 entries" +
          (lb.total !== null ? (" of " + lb.total) : "") + ").";
      } else {
        var html = "<ol start='" + (offset + 1) + "'>";
        lb.entries.forEach(function (e) {
          html += "<li><strong>" + esc(e.name) + "</strong> — " + esc(e.stage) + " — " + e.xp + " XP</li>";
        });
        html += "</ol>";
        list.innerHTML = html;
        el("lb-note").textContent = "Source: world Render /" + path + " — " + lb.entries.length +
          " entries" + (lb.total !== null ? (" of " + lb.total + " (TopPlayers(" + offset + ", 10))") : "") + ".";
      }
    }).catch(function (err) {
      list.innerHTML = "<p class='bad'>Request failed in this browser: " + esc(err.message) +
        " — usually CORS. Use the curl command in the Live panel with path <code>" + esc(path) + "</code>.</p>";
      el("lb-next").disabled = true; el("lb-prev").disabled = state.lbPage <= 1;
    });
  }

  // --- copy buttons (copy the command in the sibling <pre>, nothing added) ---
  document.querySelectorAll(".copy-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var pre = btn.parentElement.querySelector("pre");
      var text = pre ? pre.textContent : "";
      function done() { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy"; }, 1500); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { btn.textContent = "Select manually"; });
      } else {
        btn.textContent = "Select manually";
      }
    });
  });

  // --- wiring ---
  el("preset-local").addEventListener("click", function () { setEndpoint(PRESETS.local.rpc); });
  el("preset-onyx").addEventListener("click", function () { setEndpoint(PRESETS.onyx.rpc); });
  el("rpc-apply").addEventListener("click", function () {
    var v = el("rpc-input").value.trim();
    if (!/^https?:\/\/.+/.test(v)) {
      el("chain-status").textContent = "That does not look like an http(s) RPC URL: " + v;
      el("chain-status").className = "bad";
      return;
    }
    setEndpoint(v);
  });
  el("rpc-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") el("rpc-apply").click();
  });

  el("load-char").addEventListener("click", function () {
    loadCharacter(el("addr-input").value);
  });
  el("refresh-char").addEventListener("click", function () {
    if (state.playerAddr) loadCharacter(state.playerAddr);
  });
  el("addr-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") loadCharacter(el("addr-input").value);
  });

  el("query-render").addEventListener("click", function () {
    queryRender(el("render-path").value.trim());
  });
  el("query-leaderboard").addEventListener("click", function () {
    el("render-path").value = "leaderboard";
    queryRender("leaderboard");
  });
  el("render-path").addEventListener("keydown", function (e) {
    if (e.key === "Enter") queryRender(el("render-path").value.trim());
  });

  el("lb-prev").addEventListener("click", function () {
    if (state.lbPage > 1) { state.lbPage--; loadLeaderboard(); }
  });
  el("lb-next").addEventListener("click", function () {
    // Guard mirrors the disabled state: advance only when the loaded
    // page proves a next page exists (offset + entries < total).
    var offset = (state.lbPage - 1) * 10;
    if (state.lbTotal !== null && offset + state.lbEntries.length < state.lbTotal) {
      state.lbPage++; loadLeaderboard();
    }
  });
  el("lb-refresh").addEventListener("click", function () { loadLeaderboard(); });

  // --- boot ---
  var initialRpc = rpcFromUrl() || PRESETS.local.rpc;
  state.rpc = initialRpc;
  el("rpc-input").value = initialRpc;
  refreshCommands();
  loadStatus();
  queryRender("", true);
  loadLeaderboard();
})();
