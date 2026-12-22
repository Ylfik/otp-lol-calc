const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.dirname(__dirname);
const PORT = 8761;

const srv = http.createServer((req, res) => {
  const rel = (req.url || "/").split("?")[0];
  const file = path.join(ROOT, rel === "/" ? "index.html" : decodeURIComponent(rel));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end("non"); return;
  }
  res.writeHead(200, { "content-type":
    file.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" });
  res.end(fs.readFileSync(file));
});

(async () => {
  await new Promise(r => srv.listen(PORT, "127.0.0.1", r));
  const dom = await JSDOM.fromURL(`http://127.0.0.1:${PORT}/#/udyr`, {
    runScripts: "dangerously", pretendToBeVisual: true, resources: "usable"
  });
  const w = dom.window;
  await new Promise(r => w.addEventListener("load", r, { once: true }));
  for (let i = 0; i < 40; i++) {
    if (w.eval(`typeof CHAMP !== 'undefined' && CHAMP && CHAMP.key === 'udyr'`)) break;
    await new Promise(r => setTimeout(r, 200));
  }

  const out = w.eval(`(() => {
    const rap = [];
    const essai = (nom, steps, rangs, items) => {
      myCombos = [{name: "t", steps}];
      const b = mk("e"); b.level = 18;
      Object.assign(b, rangs);
      items.forEach((n, i) => b.items[i] = {name: n, cond: true});
      const r = computeBuild(b, {hp: 3300, ar: 165, mr: 110});
      const c = r.D.combo["my:t"];
      rap.push({
        nom,
        points: b.q + b.w + b.e + b.r,
        dmg: Math.round(c.dmg),
        time: Math.round(c.time * 100) / 100,
        dps: Math.round(c.dps),
        steps: c.steps.map(s => ({
          id: s.id, passes: s.passes, total: Math.round(s.total),
          onHit: (s.parts || []).filter(p => /OnHit$|Pct$/.test(p.n)).map(p => p.n + "=" + Math.round(p.v)).join("+") || "-"
        }))
      });
    };
    const AP = ["VOID STAFF", "RABADON'S DEATHCAP", "LICH BANE", "STORMSURGE", "SHADOWFLAME", "SORCERER'S SHOES"];
    essai("combo Ylfik R aa aa RR aa aa", ["cr","aa","aa","crAwk","aa","aa"], {q:1,w:5,e:6,r:6}, AP);
    essai("double R colle", ["cr","crAwk"], {q:1,w:5,e:6,r:6}, AP);
    essai("R seul, jamais interrompu", ["cr"], {q:1,w:5,e:6,r:6}, AP);
    essai("R puis 4 autos : on-hit sur 2 seulement", ["cr","aa","aa","aa","aa"], {q:1,w:5,e:6,r:6}, AP);
    essai("Q puis 4 autos : on-hit sur 2 seulement", ["cq","aa","aa","aa","aa"], {q:6,w:5,e:6,r:1},
          ["LORD DOMINIK'S REGARDS", "INFINITY EDGE", "GUARDIAN ANGEL", "RAVENOUS HYDRA", "JAK'SHO, THE PROTEAN", "PLATED STEELCAPS"]);
    const AH = ["COSMIC DRIVE", "LUCIDITY BOOTS", "RIFTMAKER", "SHADOWFLAME", "RABADON'S DEATHCAP", "VOID STAFF"];
    essai("3 stances sans haste", ["cq","cw","ce"], {q:6,w:5,e:6,r:1},
          ["LORD DOMINIK'S REGARDS", "INFINITY EDGE", "GUARDIAN ANGEL", "RAVENOUS HYDRA", "JAK'SHO, THE PROTEAN", "PLATED STEELCAPS"]);
    essai("3 stances avec haste", ["cq","cw","ce"], {q:1,w:5,e:6,r:6}, AH);
    essai("R, 6 autos : la fenetre de 4 s", ["cr","aa","aa","aa","aa","aa","aa"], {q:1,w:5,e:6,r:6}, AP);
    essai("Q puis 8 autos", ["cq","aa","aa","aa","aa","aa","aa","aa","aa"], {q:6,w:5,e:6,r:1}, []);
    essai("R RR W R", ["cr","crAwk","cw","cr"], {q:1,w:5,e:6,r:6}, AP);
    return JSON.stringify(rap, null, 1);
  })()`);
  console.log(out);
  w.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
