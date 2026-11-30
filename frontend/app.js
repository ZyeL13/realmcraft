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
//   quests /player/<addr>              per-quest [x]/[ ] completion
//   world  /leaderboard                top 10 by XP (fixed — no paging param exists)
//   world  ""                          home: total characters registered
//
// Phase-2 status (checked 30 Nov 2026 against realms/ + docs/CONTRACTS.md):
//   - No FightGuardian function exists in realms/r8-quests/quests.gno.
//     The guardian encounter is the ashen-guardian quest (CompleteQuest).
//     The Guardian panel says so and shows the real quest command.
//   - No paged leaderboard: renderLeaderboard() always returns
//     TopPlayers(10); "leaderboard/<n>" is an unknown path. Next stays
//     disabled with the reason shown; see frontend/README.md.
//   - No per-sect technique registry: sect-bound techniques are fixed to
//     SectID 1 in the technique table. The Techniques panel shows which
//     sect-bound arts the loaded player's sect unlocks, from live Render.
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
  var WORLD_PKG = "gno.land/r/realmcraft/world";
  var QUESTS_PKG = "gno.land/r/realmcraft/quests";
  var TECHNIQUES_PKG = "gno.land/r/realmcraft/techniques";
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
    create: 'gnokey maketx call --pkgpath gno.land/r/realmcraft/players --func CreateCharacter --args "YourName" --gas-fee 5000ugnot --gas-wanted 5000000 --send --chain-id {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    harvest: 'gnokey maketx call --pkgpath gno.land/r/realmcraft/world --func Harvest --args azure-river --gas-fee 5000ugnot --gas-wanted 5000000 --send --chain-id {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    cultivate: 'gnokey maketx call --pkgpath gno.land/r/realmcraft/cultivation --func Cultivate --gas-fee 5000ugnot --gas-wanted 5000000 --send --chain-id {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    breakthrough: 'gnokey maketx call --pkgpath gno.land/r/realmcraft/cultivation --func Breakthrough --gas-fee 5000ugnot --gas-wanted 5000000 --send --chain-id {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    craft: 'gnokey maketx call --pkgpath gno.land/r/realmcraft/crafting --func Craft --args ember-blade --gas-fee 5000ugnot --gas-wanted 5000000 --send --chain-id {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    quest: 'gnokey maketx call --pkgpath gno.land/r/realmcraft/quests --func CompleteQuest --args first-steps --gas-fee 5000ugnot --gas-wanted 5000000 --send --chain-id {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    sect: 'gnokey maketx call --pkgpath gno.land/r/realmcraft/sects --func CreateSect --args "Azure Sect" --args "The river remembers." --gas-fee 5000ugnot --gas-wanted 5000000 --send --chain-id {CHAIN} --remote {REMOTE} ' + KEY_NAME,
    guardian: 'gnokey maketx call --pkgpath gno.land/r/realmcraft/quests --func CompleteQuest --args ashen-guardian --gas-fee 5000ugnot --gas-wanted 5000000 --send --chain-id {CHAIN} --remote {REMOTE} ' + KEY_NAME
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
        var lm = line.match(/^- \*\*(.+?)\*\* — level (\d+)\/(\d+)$/);
        if (lm) out.learned.push({ name: lm[1], level: parseInt(lm[2], 10), max: parseInt(lm[3], 10) });
      } else if (section === "library") {
        var bm = line.match(/^- \*\*(.+?)\*\* \(`(.+?)`\) — requires (.+?), (\d+) spirit, max level (\d+)(, requires (.+?))?(, sect-bound \(sect #(\d+)\))?$/);
        if (bm) {
          out.library.push({ name: bm[1], id: bm[2], minStage: bm[3],
            cost: parseInt(bm[4], 10), max: parseInt(bm[5], 10),
            prereq: bm[7] || "", sectId: bm[9] ? parseInt(bm[9], 10) : 0 });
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

  function parseLeaderboard(md) {
    var out = { entries: [], empty: false };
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
      parseLeaderboard: parseLeaderboard,
      parseHomeTotals: parseHomeTotals,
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
  function updateBanner() {
    var b = el("deploy-banner");
    var t = el("banner-text");
    var chainKind = state.network ? classifyChain(state.network, state.rpc) : null;
    var chainWord = state.network
      ? ("chain " + state.network + (state.height ? (" · height " + state.height) : ""))
      : ("RPC " + state.rpc);
    if (!state.statusOk) {
      b.className = "banner unknown";
      b.innerHTML = "<strong>RPC UNREACHABLE.</strong> ";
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
      b.innerHTML = "<strong>⚠ NOT YET DEPLOYED — " + esc(kind) + ".</strong> ";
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
      b.innerHTML = "<strong>✓ " + esc(kind2) + "</strong> ";
      t.textContent = "Talking to " + chainWord + " at " + state.rpc + ". Render answered with real realm data.";
      return;
    }
    b.className = "banner unknown";
    b.innerHTML = "<strong>" + esc(chainKind === "onyx" ? "ONYX TESTNET" : chainKind === "local" ? "LOCAL DEV CHAIN — nothing here is testnet" : "CHAIN " + (state.network || "?")) + " — DEPLOYMENT UNKNOWN.</strong> ";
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
  // Success: result.response.Value is base64 markdown.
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
        if (resp.Value) return { ok: true, markdown: b64decode(resp.Value), raw: d, url: url };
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
      " print(base64.b64decode(r['Value']).decode() if r.get('Value') else r)\"";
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
      renderGuardian(dash, quests, inv);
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
    var bound = tech.library.filter(function (t) { return t.sectId > 0; });
    if (bound.length > 0) {
      html += "<p><strong>Sect-bound techniques</strong> (from the live library; today all are bound to sect #1 — no per-sect registry exists yet):</p><ul>";
      bound.forEach(function (t) {
        var unlocked = dash.sectId !== 0 && dash.sectId === t.sectId;
        html += "<li>" + esc(t.name) + " — sect #" + t.sectId + " — " +
          (unlocked ? "<span class='ok'>your sect unlocks this</span>"
            : "<span class='warn'>not available to you (you are in " + (dash.sectId !== 0 ? "sect #" + dash.sectId : "no sect") + ")</span>") +
          " — requires " + esc(t.minStage) + ", " + t.cost + " spirit.</li>";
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

  function renderGuardian(dash, quests, inv) {
    var panel = el("guardian-panel");
    if (!dash) {
      panel.innerHTML = "<p class='muted'>Load a character above to see your guardian status.</p>";
      return;
    }
    var stageIdx = STAGES.indexOf(dash.stage);
    var qiIdx = STAGES.indexOf("Qi Gathering");
    var meetsStage = stageIdx >= qiIdx && qiIdx !== -1;
    var meetsSpirit = (dash.spirit || 0) >= 30;
    var done = quests && quests.perQuest["ashen-guardian"] === true;
    function row(label, value) {
      return "<tr><td>" + label + "</td><td>" + value + "</td></tr>";
    }
    var html = "<table>" +
      row("Guardian quest", "<code>ashen-guardian</code> — “The Ashen Guardian” (quests realm)") +
      row("Completed?", done ? "<span class='ok'>Yes — reward claimed (150 XP, Spirit Stone ×1, rep +10).</span>"
        : "<span class='warn'>Not completed yet.</span>") +
      row("Eligibility", (meetsStage ? "Stage ✓ (" + esc(dash.stage) + " ≥ Qi Gathering)" : "Stage ✗ (" + esc(dash.stage || "?") + " — needs Qi Gathering)") +
        " · " + (meetsSpirit ? "Spirit ✓ (" + dash.spirit + " ≥ 30)" : "Spirit ✗ (" + dash.spirit + " — needs 30)")) +
      row("Attempts", "<em>unknown — no guardian record is exposed by any Render route</em>") +
      row("Victories / defeats", "<em>unknown — same reason</em>") +
      row("Last outcome", "<em>unknown — same reason</em>") +
      row("Cooldown", "<em>unknown — same reason</em>") +
      row("Win chance", "<em>not applicable: the ashen-guardian quest is a deterministic gate (stage + spirit), not a roll. No win chance exists to compute.</em>") +
      "</table>" +
      "<p class='muted'>Why “unknown” instead of numbers: <code>FightGuardian</code> does not exist in the realm code yet, and no Render route returns a guardian record. " +
      "The quest completion above comes from the quests realm Render <code>player/" + esc(state.playerAddr) + "</code> ([x] vs [ ]), and eligibility from the dashboard (stage + spirit). " +
      "When Phase-2 combat lands, this panel will read its record — until then it will not invent one.</p>";
    panel.innerHTML = html;
  }

  // --- leaderboard (fixed top 10; paging is a documented limitation) ---
  function loadLeaderboard() {
    var list = el("lb-list");
    list.innerHTML = "<p class='muted'>Querying Render /leaderboard on " + esc(state.rpc) + " …</p>";
    qrender(WORLD_PKG, "leaderboard").then(function (res) {
      if (!res.ok) {
        if (res.errorType && res.errorType.indexOf("InvalidPkgPathError") !== -1) noteDeployment(res);
        list.innerHTML = "<p class='bad'>The chain answered with an error: " + esc(res.errorType || "request failed") +
          " — most likely not deployed on this chain yet. Raw error is in the Live panel.</p>";
        el("lb-note").textContent = "";
        el("lb-next").disabled = true; el("lb-prev").disabled = true;
        return;
      }
      var lb = parseLeaderboard(res.markdown);
      state.lbEntries = lb.entries;
      if (lb.empty) {
        list.innerHTML = "<p>No cultivators yet. The mountain waits.</p>";
        el("lb-note").textContent = "Source: world Render /leaderboard (0 entries).";
      } else {
        var html = "<ol>";
        lb.entries.forEach(function (e) {
          html += "<li><strong>" + esc(e.name) + "</strong> — " + esc(e.stage) + " — " + e.xp + " XP</li>";
        });
        html += "</ol>";
        list.innerHTML = html;
        el("lb-note").textContent = "Source: world Render /leaderboard — " + lb.entries.length +
          " entries (the realm returns a fixed top 10).";
      }
      // Total players from the home Render gives the honest page count.
      qrender(WORLD_PKG, "").then(function (home) {
        if (home.ok) {
          var totals = parseHomeTotals(home.markdown);
          state.lbTotal = totals.players;
          var pages = totals.players ? Math.max(1, Math.ceil(totals.players / 10)) : 1;
          el("lb-page-label").textContent = "Page 1 of " + pages +
            (totals.players !== null ? (" · " + totals.players + " character(s) registered") : "");
          el("lb-next").disabled = true;
          el("lb-prev").disabled = true;
          if (pages > 1) {
            el("lb-note").textContent += " There are " + pages + " pages’ worth of characters, but Render has no offset/limit route — “Next” stays disabled until the Phase-2 paged query lands.";
          }
        } else {
          el("lb-page-label").textContent = "Page 1";
          el("lb-next").disabled = true; el("lb-prev").disabled = true;
        }
      }).catch(function () { /* totals are best-effort */ });
    }).catch(function (err) {
      list.innerHTML = "<p class='bad'>Request failed in this browser: " + esc(err.message) +
        " — usually CORS. Use the curl command in the Live panel with path <code>leaderboard</code>.</p>";
      el("lb-next").disabled = true; el("lb-prev").disabled = true;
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
    // No earlier page exists (page 1 is the only page Render can return);
    // the button is disabled in that state, this is a guard.
    if (state.lbPage > 1) { state.lbPage--; loadLeaderboard(); }
  });
  el("lb-next").addEventListener("click", function () {
    // Render has no offset/limit route, so there is no page 2 to fetch.
    // The button is disabled with the reason in #lb-note; this is a guard.
    loadLeaderboard();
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
