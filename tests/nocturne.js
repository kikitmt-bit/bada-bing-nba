// Tests de Nocturne (docs/) dans un vrai navigateur, avec un faux ESPN : node tests/nocturne.js  (~20 s, sans internet)
// Vérifie ce qui a déjà cassé : aucun spoil dans les nuits à venir, Noël et les nuits vides, « Grosse absence », la fiche au téléphone.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const DOCS = path.join(__dirname, "..", "docs");
const T = eval("({" + /const TEAMS = \{([\s\S]*?)\n\};/.exec(fs.readFileSync(DOCS + "/app.js", "utf8"))[1] + "})");
const EST = [1, 2, 4, 5, 8, 11, 14, 15, 17, 18, 19, 20, 27, 28, 30];

/* la fausse saison : [id, visiteurs, domicile, coup d'envoi (UTC), score v., score d.]. Avant le 21, toutes les équipes sont à 14-14. */
const M = [
  ["1", 1, 2, "2026-12-21T01:00Z", 100, 101],
  ["21", 11, 13, "2026-12-22T01:00Z", 100, 130], ["22", 24, 15, "2026-12-22T01:00Z", 121, 119], ["23", 22, 16, "2026-12-22T02:00Z", 99, 104],
  ["31", 28, 3, "2026-12-23T01:00Z", 100, 90],
  ["41", 13, 7, "2026-12-24T01:00Z", 90, 99], ["42", 24, 14, "2026-12-24T01:00Z", 90, 99],
  ["61", 24, 18, "2026-12-25T17:00Z", 90, 99], ["62", 13, 9, "2026-12-25T19:30Z", 90, 99], ["63", 2, 25, "2026-12-26T01:00Z", 90, 99],
  ["65", 4, 5, "2026-12-27T00:00Z", 90, 99],
  ["71", 1, 2, "2026-12-27T20:30Z", 90, 99],
];
const nyKey = d => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d).replaceAll("-", "");
function monde(now) {
  const st = m => { const h = (now - new Date(m[3])) / 36e5; return h < 0 ? "pre" : h < 2.5 ? "in" : "post"; };
  const bilan = id => { let w = 14, l = 14; for (const m of M) if (st(m) === "post" && (m[1] === id || m[2] === id)) (m[1] === id) === (m[4] > m[5]) ? w++ : l++; return `${w}-${l}`; };
  const ev = m => ({ id: m[0], date: m[3], competitions: [{ status: { period: st(m) === "pre" ? 0 : 4, displayClock: "5:00", type: { state: st(m) } },
    competitors: [[m[1], "away", m[4]], [m[2], "home", m[5]]].map(([id, homeAway, sc]) => ({ homeAway, team: { id: String(id) }, score: st(m) === "pre" ? "0" : String(sc),
      records: [{ type: "total", summary: bilan(id) }, { type: "home", summary: "9-4" }, { type: "road", summary: "7-6" }], linescores: [], leaders: [] })) }] });
  const serie = id => id === 13 ? "W8" : id === 24 ? "W9" : "W1";
  return {
    scoreboard: k => ({ events: M.filter(m => nyKey(new Date(m[3])) === k).map(ev) }),
    standings: { children: [0, 1].map(o => ({ name: o ? "Western Conference" : "Eastern Conference", standings: { entries: Object.keys(T).map(Number).filter(t => EST.includes(t) === !o)
      .map(t => { const [w, l] = bilan(t).split("-"); return { team: { id: String(t) }, stats: [{ name: "wins", value: +w }, { name: "losses", value: +l }, { name: "streak", displayValue: serie(t) }] }; }) } })) },
    injuries: { injuries: [{ id: "24", injuries: [{ athlete: { shortName: "V. Wembanyama" }, status: "Out", details: { type: "Calf" } }] }] },
  };
}
let ko = 0;
const ok = (c, quoi, vu) => { if (!c) ko++; console.log(`${c ? "✅" : "❌"} ${quoi}${c ? "" : " — vu : " + JSON.stringify(vu)}`); };

(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(DOCS, q.url.split("?")[0].replace(/\/$/, "/index.html"));
    fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }[path.extname(f)] || "application/octet-stream" }); r.end(b); }); }).listen(0);
  const U = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch();
  async function ouvre(quand, url = "", tel) {
    const now = new Date(quand), W = monde(now);
    const c = await b.newContext({ viewport: tel ? { width: tel, height: 800 } : { width: 1440, height: 900 }, locale: "fr-FR", timezoneId: "Europe/Paris" });
    const p = await c.newPage(); p.erreurs = []; p.on("pageerror", e => p.erreurs.push(e.message));
    await p.clock.setFixedTime(now);
    await p.route(/^https:/, r => { const u = new URL(r.request().url()), J = o => r.fulfill({ json: o, headers: { "access-control-allow-origin": "*" } }), f = u.pathname.split("/").pop();
      if (u.host === "site.api.espn.com") return f === "scoreboard" ? J(W.scoreboard(u.searchParams.get("dates"))) : f === "standings" ? J(W.standings) : f === "injuries" ? J(W.injuries) : r.fulfill({ status: 500 });
      if (f === "stars.json") return J({ "V. Wembanyama": { t: "SAS", p: 32 } });
      if (/fonts\.g/.test(u.host) && process.env.POLICES) return r.continue();
      return r.abort(); });
    await p.goto(U + url); await p.waitForFunction(() => document.querySelector("#main") && !document.querySelector("#main > .skel") && document.querySelector("#main").innerText.length > 20);
    await p.waitForTimeout(700);
    p.txt = () => p.evaluate(() => document.querySelector("#main").innerText.replace(/\s+/g, " "));
    return p;
  }
  const lakers = p => p.$$eval(".srow", e => (e.map(x => x.innerText.replace(/\s+/g, " ")).find(x => /lakers/i.test(x)) || ""));

  await Promise.all([
    (async () => { // le matin du 22 : rien de la nuit du 21 ne doit se voir dans la suite
      const p = await ouvre("2026-12-22T09:00Z", "?nuit=2026-12-23"); let t = await p.txt();
      ok(/\(14-14\)/.test(t) && !/15-14|14-15/.test(t), "nuit à venir : bilans sans la nuit cachée", t);
      ok(/Lakers : 7 victoires/.test(t) && !/Lakers : 8|Spurs : 9/.test(t), "nuit à venir : séries sans la nuit cachée", t);
      ok(/V\. Wembanyama \(SAS\) forfait · mollet/.test(t), "« Grosse absence » : la star forfait est nommée", t);
      await p.click("#revall"); await p.waitForTimeout(900); t = await p.txt();
      ok(/15-14/.test(t) && /Lakers : 8 victoires/.test(t), "une fois tout révélé, les bilans sont à jour", t);
      ok(!p.erreurs.length, "aucune erreur JavaScript", p.erreurs);
    })(),
    (async () => {
      const p = await ouvre("2026-12-22T09:00Z", "?vue=programme"), h = (await p.$$eval(".tvg", e => e.map(x => x.title))).join(" | ");
      ok(/Lakers @ Nuggets \(14-14/.test(h) && !/Lakers : 8|Spurs : 9|(Lakers|Spurs)[^|]*15-14/.test(h), "programme (au survol) : sans la nuit cachée", h);
      const q = await ouvre("2026-12-22T09:00Z", "?vue=classement"), l = await lakers(q);
      ok(/14 14/.test(l), "classement : sans la nuit cachée", l);
      await q.click("#revall"); await q.waitForTimeout(700);
      ok(/15 14/.test(await lakers(q)), "classement : à jour une fois révélé", await lakers(q));
    })(),
    (async () => {
      const p = await ouvre("2026-12-22T09:00Z"), t = await p.txt();
      ok(/21 → 22/.test(t) && !/130|121/.test(t), "accueil : la dernière nuit, scores cachés", t);
      ok(!/grand favori/i.test(t), "match joué et caché : pas de « Grand favori »", t);
      await p.$$eval('.led.hid[data-g="21"]', e => e[0].click()); await p.waitForTimeout(900); // un seul match révélé
      await p.click('.chip[data-night="20261222"]'); await p.waitForTimeout(500);
      await p.click('.chip[data-night="20261223"]'); await p.waitForTimeout(900);
      const u = await p.txt();
      ok(/\(15-14\)/.test(u) && !/14-15|9 victoires/.test(u), "un seul match révélé : seules ses équipes sont à jour", u);
    })(),
    (async () => {
      const a = await ouvre("2026-12-25T09:00Z"), t = await a.txt();
      ok(/CETTE NUIT 23 → 24/i.test(t) && /les prochains matchs/i.test(t) && !/pas de match/i.test(t), "matin de Noël : la dernière nuit jouée + les matchs du soir", t);
      const c = await ouvre("2026-12-25T18:00Z"), u = await c.txt();
      ok(/CETTE NUIT 25 → 26/i.test(u) && /1 en direct/i.test(u), "soir de Noël : la nuit en cours, en direct", u);
      const d = await ouvre("2026-12-27T21:00Z"), v = await d.txt();
      ok(/CETTE NUIT 26 → 27/i.test(v) && /en ce moment/i.test(v) && /direct/i.test(v), "matinée du dimanche : le direct est signalé en haut", v);
    })(),
    (async () => {
      for (const w of [360, 393]) {
        const p = await ouvre("2026-12-22T09:00Z", "", w);
        await p.evaluate(() => openFiche(state.games[0].id)); await p.waitForTimeout(500);
        const coupes = await p.evaluate(() => { const b = document.querySelector(".fteam b"), out = [];
          for (const id in TEAMS) { b.textContent = TEAMS[id][2]; if (b.scrollWidth > b.clientWidth + 1) out.push(TEAMS[id][2]); } return out; });
        ok(!coupes.length || !process.env.POLICES, `fiche au téléphone (${w} px) : les 30 noms en entier${process.env.POLICES ? "" : " (seulement avec POLICES=1)"}`, coupes);
        ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `téléphone (${w} px) : pas de défilement de côté`,
          await p.evaluate(() => [...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map(e => e.className + " " + Math.round(e.getBoundingClientRect().right))));
        if (process.env.IMAGES) await p.screenshot({ path: `${process.env.IMAGES}/fiche-${w}.png` });
      }
    })(),
  ]);
  await b.close(); srv.close();
  console.log(ko ? `\n${ko} test(s) en échec` : "\nTout passe."); process.exit(ko ? 1 : 0);
})();
