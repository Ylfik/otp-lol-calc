const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { MOTEUR, ADV } = require("./udyr-opti.cjs");
const ROOT = path.dirname(__dirname);
const ID = process.argv[2];
const QQ = ["cq", "aa", "aa", "cqAwk", "aaAwk", "aaAwk"];
const RR = ["cr", "aa", "aa", "crAwk", "aa", "aa"];
const CAHIER = {
  "bruiser-ad": { voie: "ad", seq: [...QQ, "cw", "aa", "aa"], score: "r => r.score",
    filtre: "r => r.hp >= 3200 && r.ah >= 15", garantir: "r => r.hp" },
  "one-shot-ad": { voie: "ad", seq: QQ, score: "r => r.direct" },
  "omnivamp": { voie: "ad", seq: [...QQ, "cw", "aa", "aa"], score: "r => r.score",
    filtre: "r => (r.ls + r.ov) >= 15", garantir: "r => r.ls + r.ov" },
  "ap-double-r": { voie: "ap", seq: ["cr", "crAwk"], score: "r => r.dmg" },
  "bruiser-ap": { voie: "ap", seq: [...RR, "cw", "aa", "aa"], score: "r => r.score",
    filtre: "r => r.ap >= 250 && r.hp >= 3000 && r.ah >= 15", garantir: "r => r.hp + r.ap * 3" }
};
const LIRE = `
const DUREE = 8;
const INACTIFS = new Set(["FIENDHUNTER BOLTS","ENDLESS HUNGER","HUBRIS","MEJAI'S SOULSTEALER","DARK SEAL"]);
globalThis.lire = (noms, cle, voie) => {
  const b = neuf(voie);
  for (let i = 0; i < 6; i++) b.items[i] = {name: noms[i] || null, cond: !INACTIFS.has(noms[i])};
  const r = computeBuild(b, state.target), c = r.D.combo[cle], t = r.tot;
  const dps = c.dps, soin = c.hps;
  const entrant = ADV.dps * (ADV.partPhys*100/(100+t.ar) + (1-ADV.partPhys)*100/(100+t.mr));
  const reserve = t.hp + c.shield + (r.shieldPool || 0);
  const tuer = dps > 0 ? ADV.hp / dps : 1e9, derive = soin - entrant;
  const tenir = derive >= 0 ? 1e9 : reserve / -derive;
  const gagne = tenir > tuer;
  const marge = derive >= 0 ? 1 : gagne ? (reserve + derive*tuer)/reserve : -(1 - tenir/tuer);
  const ehp = 1 / (ADV.partPhys*(100/(100+t.ar)) + (1-ADV.partPhys)*(100/(100+t.mr)));
  const solide = (reserve + soin * DUREE) * ehp;
  const R = Math.round;
  return {noms: noms.filter(Boolean), or: R(r.gold), dmg: R(c.dmg), direct: R(dps*c.time), temps: +c.time.toFixed(2),
    dps: R(dps), soinSec: R(soin), hp: R(t.hp), ad: R(t.ad), ap: R(t.ap), ar: R(t.ar), mr: R(t.mr), ah: R(t.ah),
    as: +t.as.toFixed(2), ls: R(t.ls), ov: R(t.ov), entrant: R(entrant), tuer: +tuer.toFixed(2),
    gagne, marge: +marge.toFixed(4), solide: R(solide), score: Math.sqrt(dps * solide)};
};`;
const srv = http.createServer((q, res) => {
  const p = q.url.split("?")[0], f = path.join(ROOT, p === "/" ? "index.html" : decodeURIComponent(p));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": f.endsWith(".js") ? "text/javascript" : f.endsWith(".json") ? "application/json" : "text/html; charset=utf-8" });
  res.end(fs.readFileSync(f));
});
(async () => {
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const dom = await JSDOM.fromURL(`http://127.0.0.1:${srv.address().port}/#/udyr`, { runScripts: "dangerously", pretendToBeVisual: true, resources: "usable" });
  const w = dom.window;
  for (let i = 0; i < 60 && !w.eval("typeof CHAMP!=='undefined' && CHAMP && CHAMP.key==='udyr'"); i++) await new Promise(r => setTimeout(r, 250));
  const b = CAHIER[ID];
  w.eval(`excluded.clear(); state.target = {hp:${ADV.hp}, ar:${ADV.ar}, mr:${ADV.mr}}; myCombos = [{name:"s", steps:${JSON.stringify(b.seq)}}];`);
  w.eval(MOTEUR); w.eval(LIRE);
  if (process.argv[3]) {
    for (const l of process.argv.slice(3)) console.log(JSON.stringify(JSON.parse(w.eval(`JSON.stringify({ok:legal(${JSON.stringify(l.split("|"))}), ...lire(${JSON.stringify(l.split("|"))}, "my:s", "${b.voie}")})`))));
  } else {
    const r = JSON.parse(w.eval(`JSON.stringify((() => {
      const o = {seq:"my:s", voie:"${b.voie}", score:${b.score}, filtre:${b.filtre || "null"}, garantir:${b.garantir || "null"}};
      const r = chercher(o, 26);
      if (r.erreur) return r;
      r.rempl = r.noms.map((n, i) => { const l = ITEMS.map(x => x.n).filter(x => !r.noms.includes(x)).map(x => { const e = r.noms.slice(); e[i] = x; return [x, evalue(e, o, true)]; }).filter(x => Number.isFinite(x[1])).sort((a, z) => z[1] - a[1]).slice(0, 3).map(x => x[0] + " " + Math.round(x[1]*10)/10); return n + " -> " + l.join(", "); });
      r.sens = [700,1200,1800,2500].map(d => { ADV.dps = d; const a = lire(r.noms, o.seq, o.voie); return d + ":" + a.gagne + " " + a.marge; });
      ADV.dps = 1200;
      return r; })())`));
    console.log("## " + ID + " " + JSON.stringify(r, null, 1));
  }
  process.exit(0);
})();
