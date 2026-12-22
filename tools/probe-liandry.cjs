const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.dirname(__dirname);
const PORT = 8771;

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
    const essai = (nom, items, steps, cible) => {
      myCombos = [{name: "L", steps}];
      const b = mk("e"); b.level = 18; b.q = 6; b.w = 5; b.e = 6; b.r = 1;
      items.forEach((n, i) => b.items[i] = {name: n, cond: true});
      const r = computeBuild(b, cible), c = r.D.combo["my:L"];
      const f = x => (x.item ? x.item.n + ":" : "") + x.n + "=" + x.v.toFixed(1) + (x.ticks ? " x" + x.ticks : "");
      return nom + " | dmg " + c.dmg.toFixed(1) + " | " + c.time.toFixed(2) + "s | dps " + c.dps.toFixed(1) + " | mMul " + r.mMul.toFixed(4) +
        "\\n" + c.steps.map(s => "   " + s.id + " amp " + s.amp.toFixed(3) + "  " + s.parts.filter(p => p.item || p.n === "basicAttack").map(f).join(" ; ") + "  somme-parts " + (s.total - s.parts.reduce((t, p) => t + p.v, 0)).toFixed(3)).join("\\n") +
        "\\n   fin: " + c.finals.map(f).join(" ; ") +
        "\\n   bilan total-(etapes+fin): " + (c.dmg - c.steps.reduce((t, s) => t + s.total, 0) - c.finals.reduce((t, x) => t + x.v, 0)).toFixed(3);
    };
    const c2 = {hp:2000, ar:100, mr:100}, Q = ["cq","aa","aa","cqAwk","aaAwk","aaAwk"];
    const L = "LIANDRY'S TORMENT", B = "BLACKFIRE TORCH";
    return [
      essai("Q+QQ sans", [], Q, c2), essai("Q+QQ Liandry", [L], Q, c2), essai("Q+QQ Blackfire", [B], Q, c2),
      essai("autos seules", [L], ["aa","aa","aa"], c2),
      essai("R seul", [L], ["cr"], c2),
      essai("R aa aa RR aa aa", [L], ["cr","aa","aa","crAwk","aa","aa"], c2),
      essai("trou > 3 s", [L], ["cq","aa","aa","aa","aa","aa","aa","aa","aa","cq","aa"], c2),
      essai("long", [L], ["cq","aa","aa","cqAwk","aa","ce","aa","ceAwk","aa","cr","aa","crAwk","aa"], c2)
    ].join("\\n");
  })()`);
  console.log(out);
  w.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
