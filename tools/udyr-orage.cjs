const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.dirname(__dirname);
const PORT = 8742;
const SORTIE = "/tmp/udyr-orage.json";

const ADV = { hp: 3300, ar: 165, mr: 110, dps: 1200, partPhys: 0.7 };
const RANGS = { ad: { q: 6, w: 5, e: 6, r: 1 }, ap: { q: 1, w: 5, e: 6, r: 6 } };

const SEQ = {
  duelAD:  ["ce", "cq", "aa", "cqAwk", "aaAwk", "aaAwk", "aa", "cq", "aa", "aaAwk"],
  burstAD: ["ce", "cq", "cqAwk", "aaAwk", "aaAwk"],
  ylfik:   ["cr", "aa", "aa", "crAwk", "aa", "aa"],
  duelAP:  ["cr", "aa", "aa", "crAwk", "aa", "aa", "ce", "ceAwk", "aa"],
  doubleR: ["cr", "crAwk"]
};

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

const MOTEUR = `
globalThis.ADV = ${JSON.stringify(ADV)};
globalThis.RANGS = ${JSON.stringify(RANGS)};
globalThis.GCD = 1.5;
globalThis.AWAKEN_MIN = 0.25;
globalThis.ORAGE_DUREE = 4;
globalThis.ORAGE_TICK = 0.5;
globalThis.MONK_AS = 0.30;
globalThis.MONK_N = 2;

globalThis.neuf = voie => {
  const b = mk("x"); b.level = 18;
  const g = RANGS[voie];
  b.q = g.q; b.w = g.w; b.e = g.e; b.r = g.r;
  return b;
};

globalThis.frise = (steps, as) => {
  let t = 0, dernierNouveau = -99, empower = 0;
  const out = [];
  for (const s of steps) {
    if (s.kind === "cast") {
      const awk = /Awk$/.test(s.id);
      if (awk) t = Math.max(t, (out.filter(x => x.id === s.id.replace(/Awk$/, "")).pop() || {t: 0}).t + AWAKEN_MIN);
      else { t = Math.max(t, dernierNouveau + GCD); dernierNouveau = t; }
      out.push({ ...s, t });
      empower = MONK_N;
    } else {
      const vit = as * (empower > 0 ? 1 + MONK_AS : 1);
      out.push({ ...s, t });
      t += 1 / vit;
      if (empower > 0) empower--;
    }
  }
  return out;
};

globalThis.orages = fr => {
  const casts = fr.filter(s => s.id === "cr" || s.id === "crAwk");
  return casts.map((c, i) => {
    const suivant = casts[i + 1];
    const fin = suivant ? Math.min(c.t + ORAGE_DUREE, suivant.t) : c.t + ORAGE_DUREE;
    let ticks = 0;
    for (let k = 1; k <= ORAGE_DUREE / ORAGE_TICK; k++)
      if (c.t + k * ORAGE_TICK <= fin + 1e-9) ticks++;
    return { id: c.id, t: c.t, fin, ticks, coupe: !!suivant && suivant.t < c.t + ORAGE_DUREE };
  });
};

globalThis.lire = (noms, cleSeq, voie) => {
  const b = neuf(voie);
  for (let i = 0; i < 6; i++) b.items[i] = {name: noms[i] || null, cond: true};
  const r = computeBuild(b, state.target);
  const c = (r.D.combo[cleSeq]) || {};
  const t = r.tot;
  const pas = c.steps || [];

  const fr = frise(pas, Math.max(0.1, t.as));
  const org = orages(fr);
  const parOrage = new Map();
  let i = 0;
  for (const s of fr) if (s.id === "cr" || s.id === "crAwk") parOrage.set(s.n, org[i++]);

  let dmg = 0, perdu = 0, perduOnHit = 0, charges = 0;
  const STANCE_ONHIT = /^[qwer]OnHit$/;
  for (const s of fr) {
    const o = parOrage.get(s.n);
    if (s.kind === "cast") charges = MONK_N;
    if (o && s.passes) {
      const part = o.ticks / s.passes;
      dmg += (s.total || 0) * part;
      perdu += (s.total || 0) * (1 - part);
    } else if (s.kind === "attack") {
      let tot = s.total || 0;
      if (charges > 0) charges--;
      else for (const p of s.parts || []) if (STANCE_ONHIT.test(p.n)) {
        tot -= p.v; perduOnHit += p.v;
      }
      dmg += tot;
    } else dmg += (s.total || 0);
  }

  const dernier = fr.length ? fr[fr.length - 1] : {t: 0};
  const finOrage = org.length ? org[org.length - 1].fin : 0;
  const duree = Math.max(dernier.t + (dernier.kind === "attack" ? 1 / Math.max(0.1, t.as) : 0),
                         finOrage, 0.5);

  const dps = dmg / duree;
  const soin = (c.heal || 0) / duree;
  const entrant = ADV.dps * (ADV.partPhys * 100/(100 + t.ar) + (1 - ADV.partPhys) * 100/(100 + t.mr));
  const reserve = t.hp + (c.shield || 0) + (r.shieldPool || 0);
  const tuer = dps > 0 ? ADV.hp / dps : 1e9;
  const derive = soin - entrant;
  let gagne, marge, tenir;
  if (derive >= 0) { gagne = true; tenir = 1e9; marge = 1; }
  else {
    tenir = reserve / (-derive);
    gagne = tenir > tuer;
    marge = gagne ? Math.max(0, (reserve + derive * tuer) / reserve) : -(1 - tenir / tuer);
  }

  return {
    noms: noms.filter(Boolean), or: Math.round(r.gold),
    dmg: Math.round(dmg), dmgBrut: Math.round(c.dmg || 0), perdu: Math.round(perdu),
    perduOnHit: Math.round(perduOnHit),
    duree: Math.round(duree * 100) / 100, dps: Math.round(dps),
    orages: org.map(o => ({ id: o.id, t: Math.round(o.t * 100) / 100, ticks: o.ticks, coupe: o.coupe })),
    hp: Math.round(t.hp), ad: Math.round(t.ad), ap: Math.round(t.ap),
    ar: Math.round(t.ar), mr: Math.round(t.mr), ah: Math.round(t.ah),
    as: Math.round(t.as * 100) / 100, crit: Math.round(t.crit),
    ls: Math.round(t.ls), ov: Math.round(t.ov),
    soin: Math.round(c.heal || 0), entrant: Math.round(entrant),
    tuer: Math.round(tuer * 100) / 100,
    tenir: tenir > 1e8 ? "jamais" : Math.round(tenir * 100) / 100,
    gagne, marge: Math.round(marge * 1000) / 1000,
    score: Math.round((marge * 1000 - Math.min(tuer, 60)) * 100) / 100
  };
};

globalThis.REFUS = -Infinity;
globalThis.legal = noms => {
  const v = noms.filter(Boolean);
  if (v.length !== 6) return false;
  if (v.filter(n => BOOTS.has(n)).length !== 1) return false;
  return v.every(n => itemAllowed(n, v.filter(x => x !== n)));
};
globalThis.legalPartiel = noms => {
  const v = noms.filter(Boolean);
  if (v.filter(n => BOOTS.has(n)).length > 1) return false;
  return v.every(n => itemAllowed(n, v.filter(x => x !== n)));
};
globalThis.evalue = (noms, o, dur) => {
  if (!(dur ? legal(noms) : legalPartiel(noms))) return REFUS;
  const r = lire(noms, o.seq, o.voie);
  if (dur && o.filtre && !o.filtre(r)) return REFUS;
  return o.score(r);
};

globalThis.vivier = (o, taille) => {
  const tous = ITEMS.map(i => i.n);
  const seul = tous.map(n => ({n, s: evalue([n], o, false)})).filter(x => Number.isFinite(x.s));
  seul.sort((a, b) => b.s - a.s);
  const tetes = seul.slice(0, 20).map(x => x.n);
  const duo = new Map(seul.map(x => [x.n, x.s]));
  for (const x of seul.slice(0, 70)) for (const tt of tetes) {
    if (tt === x.n) continue;
    const s = evalue([x.n, tt], o, false);
    if (s > duo.get(x.n)) duo.set(x.n, s);
  }
  const classe = [...duo.entries()].map(([n, s]) => ({n, s})).sort((a, b) => b.s - a.s);
  const bottes = classe.filter(x => BOOTS.has(x.n)).slice(0, 5).map(x => x.n);
  let reste = classe.filter(x => !BOOTS.has(x.n)).slice(0, taille).map(x => x.n);
  if (o.garantir) {
    const forts = tous.filter(n => !BOOTS.has(n))
      .map(n => ({n, v: o.garantir(lire([n], o.seq, o.voie))}))
      .sort((a, b) => b.v - a.v).slice(0, 14).map(x => x.n);
    for (const n of forts) if (!reste.includes(n)) reste.push(n);
  }
  return {bottes, reste};
};

globalThis.exhaustif = (o, taille) => {
  const {bottes, reste} = vivier(o, taille);
  let best = null, bestS = -Infinity, essais = 0;
  const k = 5, idx = [];
  for (const bt of bottes) {
    idx.length = 0;
    for (let i = 0; i < k; i++) idx.push(i);
    for (;;) {
      const noms = idx.map(i => reste[i]).concat([bt]);
      const s = evalue(noms, o, true); essais++;
      if (Number.isFinite(s) && s > bestS) { bestS = s; best = noms.slice(); }
      let i = k - 1;
      while (i >= 0 && idx[i] === reste.length - k + i) i--;
      if (i < 0) break;
      idx[i]++;
      for (let j = i + 1; j < k; j++) idx[j] = idx[j - 1] + 1;
    }
  }
  return {best, bestS, essais, pool: {bottes, reste}};
};

globalThis.polir = (depart, o, cand) => {
  let cur = depart.slice(), curS = evalue(cur, o, true), essais = 0;
  const tous = ITEMS.map(i => i.n);
  for (let t = 0; t < 12; t++) {
    let mieux = false;
    for (let sl = 0; sl < 6; sl++) for (const n of tous) {
      if (cur.includes(n)) continue;
      const e = cur.slice(); e[sl] = n;
      const s = evalue(e, o, true); essais++;
      if (s > curS + 1e-9) { curS = s; cur = e; mieux = true; }
    }
    if (!mieux) break;
  }
  for (let t = 0; t < 6; t++) {
    let mieux = false;
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++)
      for (const n1 of cand) { if (cur.includes(n1)) continue;
        for (const n2 of cand) {
          if (n2 === n1 || cur.includes(n2)) continue;
          const e = cur.slice(); e[a] = n1; e[b] = n2;
          const s = evalue(e, o, true); essais++;
          if (s > curS + 1e-9) { curS = s; cur = e; mieux = true; }
        }
      }
    if (!mieux) break;
  }
  return {noms: cur, s: curS, essais};
};

globalThis.chercher = (o, taille) => {
  const t0 = Date.now();
  const ex = exhaustif(o, taille);
  if (!ex.best) return {erreur: "aucune combinaison ne passe la contrainte"};
  const po = polir(ex.best, o, ex.pool.reste.concat(ex.pool.bottes));
  return {noms: po.noms, score: po.s, essais: ex.essais + po.essais,
          secondes: Math.round((Date.now() - t0) / 100) / 10,
          detail: lire(po.noms, o.seq, o.voie)};
};
`;

module.exports = { MOTEUR, ADV, RANGS, SEQ };
if (require.main !== module) return;

(async () => {
  await new Promise(r => srv.listen(PORT, "127.0.0.1", r));
  const dom = await JSDOM.fromURL(`http://127.0.0.1:${PORT}/#/udyr`, {
    runScripts: "dangerously", pretendToBeVisual: true, resources: "usable"
  });
  const w = dom.window;
  await new Promise(r => w.addEventListener("load", r, { once: true }));
  for (let i = 0; i < 60 && !w.eval("typeof CHAMP!=='undefined' && CHAMP && CHAMP.key==='udyr'"); i++)
    await new Promise(r => setTimeout(r, 250));

  w.eval(`excluded.clear();
    state.target = {hp:${ADV.hp}, ar:${ADV.ar}, mr:${ADV.mr}};
    myCombos = ${JSON.stringify(Object.entries(SEQ).map(([k, s]) => ({ name: k, steps: s })))};`);
  w.eval(MOTEUR);

  console.log("VOTRE COMBO  R · auto · auto · RR · auto · auto");
  const ref = JSON.parse(w.eval(`JSON.stringify(lire(
    ["VOID STAFF","RABADON'S DEATHCAP","ACTUALIZER","SHADOWFLAME","STORMSURGE","SPELLSLINGER'S SHOES"],
    "my:ylfik","ap"))`));
  console.log(`  ancien compte (8 + 8 ticks) : ${ref.dmgBrut}`);
  console.log(`  compte corrigé              : ${ref.dmg}   (${ref.perdu} perdus)`);
  for (const o of ref.orages)
    console.log(`     ${o.id === "cr" ? "blizzard " : "tempête  "} lancé à ${o.t}s → ${o.ticks}/8 ticks`
      + (o.coupe ? "  (coupé par le recast)" : "  (va au bout)"));
  console.log(`  durée ${ref.duree}s · ${ref.dps} dps`);

  const CAHIER = [
    { id: "ap-votre-combo", titre: "AP — votre combo R·aa·aa·RR·aa·aa", voie: "ap", seq: "my:ylfik",
      taille: 32, score: `r => r.dmg`, filtre: `r => r.ap >= 250`, garantir: `r => r.ap` },
    { id: "ap-double-r", titre: "AP — double R seul", voie: "ap", seq: "my:doubleR",
      taille: 32, score: `r => r.dmg`, filtre: `r => r.ap >= 250`, garantir: `r => r.ap` },
    { id: "bruiser-ap", titre: "Bruiser AP", voie: "ap", seq: "my:duelAP",
      taille: 32, score: `r => r.score`, filtre: `r => r.ap >= 250`, garantir: `r => r.ap` },
    { id: "bruiser-ad", titre: "Bruiser AD", voie: "ad", seq: "my:duelAD",
      taille: 32, score: `r => r.score`, filtre: null, garantir: null },
    { id: "one-shot-ad", titre: "One-shot AD", voie: "ad", seq: "my:burstAD",
      taille: 32, score: `r => r.dmg`, filtre: null, garantir: null }
  ];

  const sorties = [];
  for (const b of CAHIER) {
    process.stdout.write(`\n>>> ${b.id} … `);
    const r = JSON.parse(w.eval(`JSON.stringify(chercher({
      seq: ${JSON.stringify(b.seq)}, voie: ${JSON.stringify(b.voie)},
      score: ${b.score}, filtre: ${b.filtre || "null"}, garantir: ${b.garantir || "null"}
    }, ${b.taille}))`));
    sorties.push({ ...b, ...r });
    console.log(`${r.essais.toLocaleString("fr-FR")} builds en ${r.secondes}s`);
    console.log("    " + r.noms.join(" · "));
    const d = r.detail;
    console.log(`    ${d.dmg} dégâts en ${d.duree}s (${d.dps} dps)`
      + (d.perdu ? ` — ${d.perdu} perdus par recast` : "")
      + (d.perduOnHit ? `, ${d.perduOnHit} perdus hors des 2 attaques renforcées` : "")
      + ` · AD ${d.ad} AP ${d.ap} PV ${d.hp} AH ${d.ah} AS ${d.as}`);
  }

  fs.writeFileSync(SORTIE, JSON.stringify({ ADV, RANGS, SEQ, ref, sorties }, null, 1));
  srv.close(); w.close(); process.exit(0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
