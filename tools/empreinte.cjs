const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.dirname(__dirname);
const PORT = Number(process.env.PORT || 8750);
const OUT = process.argv[2] || "/tmp/empreinte.json";

const JEUX = {
  temoin: ["LORD DOMINIK'S REGARDS", "RABADON'S DEATHCAP", "GUARDIAN ANGEL", "INFINITY EDGE", "VOID STAFF", "PLATED STEELCAPS"],
  brulure: ["LIANDRY'S TORMENT", "BLACKFIRE TORCH", "RABADON'S DEATHCAP", "GUARDIAN ANGEL", "VOID STAFF", "PLATED STEELCAPS"],
  riftmaker: ["LORD DOMINIK'S REGARDS", "RABADON'S DEATHCAP", "GUARDIAN ANGEL", "INFINITY EDGE", "RIFTMAKER", "PLATED STEELCAPS"]
};
const ITEMS_TEST = JEUX[process.env.JEU || "temoin"];

const srv = http.createServer((req, res) => {
  const rel = (req.url || "/").split("?")[0];
  const file = path.join(ROOT, rel === "/" ? "index.html" : decodeURIComponent(rel));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end("non"); return;
  }
  res.writeHead(200, { "content-type":
    file.endsWith(".js") ? "text/javascript" :
    file.endsWith(".json") ? "application/json" : "text/html; charset=utf-8" });
  res.end(fs.readFileSync(file));
});

const cles = () => {
  const s = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const re = /\{key:"([a-z0-9]+)",[^}]*ready:true[^}]*\}/g;
  const out = []; let m;
  while ((m = re.exec(s))) out.push(m[1]);
  return out;
};

(async () => {
  await new Promise(r => srv.listen(PORT, "127.0.0.1", r));
  const liste = cles();
  const resultats = {};

  for (const k of liste) {
    const dom = await JSDOM.fromURL(`http://127.0.0.1:${PORT}/#/${k}`, {
      runScripts: "dangerously", pretendToBeVisual: true, resources: "usable"
    });
    const w = dom.window;
    await new Promise(r => w.addEventListener("load", r, { once: true }));
    let pret = false;
    for (let i = 0; i < 40; i++) {
      if (w.eval(`typeof CHAMP !== 'undefined' && CHAMP && CHAMP.key === ${JSON.stringify(k)}`)) { pret = true; break; }
      await new Promise(r => setTimeout(r, 200));
    }
    if (!pret) { resultats[k] = { erreur: "module non chargé" }; w.close(); continue; }

    const out = w.eval(`(() => {
      const menu = (CHAMP.stepMenu || []).map(s => s.id);
      if (!menu.length) return JSON.stringify({vide: true});
      const steps = menu.concat(menu.filter(id => /^aa/.test(id)));
      myCombos = [{name: "emp", steps}];
      const b = mk("e"); b.level = 18;
      b.q = 5; b.w = 5; b.e = 5; b.r = 3;
      const caps = CHAMP.ranks || {};
      ${JSON.stringify(ITEMS_TEST)}.forEach((n, i) => b.items[i] = {name: n, cond: true});
      const r = computeBuild(b, {hp: 3300, ar: 165, mr: 110});
      const c = r.D.combo["my:emp"] || {};
      return JSON.stringify({
        steps: steps.length,
        dmg: Math.round((c.dmg || 0) * 100) / 100,
        time: Math.round((c.time || 0) * 1000) / 1000,
        dps: Math.round((c.dps || 0) * 100) / 100,
        heal: Math.round((c.heal || 0) * 100) / 100,
        shield: Math.round((c.shield || 0) * 100) / 100,
        passes: (c.steps || []).map(s => s.passes).join(","),
        parStep: (c.steps || []).map(s => Math.round((s.total || 0) * 100) / 100).join(",")
      });
    })()`);
    resultats[k] = JSON.parse(out);
    process.stdout.write(".");
    w.close();
  }

  fs.writeFileSync(OUT, JSON.stringify(resultats, null, 1));
  console.log(`\n${Object.keys(resultats).length} champions dans ${OUT}`);
  srv.close();
  process.exit(0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
