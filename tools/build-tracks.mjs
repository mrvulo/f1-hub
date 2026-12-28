// Baut tracks.js: Streckenform, Mini-Sektor-Grenzen, Kurven und Streckenposten-Sektoren aller
// Strecken seit 2023, dazu ein Zeitprofil je Runde. Nur nötig, wenn eine Strecke neu ist oder
// umgebaut wurde. Ergänzt nur, was in tracks.js fehlt; einzelne Strecken neu: node tools/build-tracks.mjs 70 39
// Quellen: api.multiviewer.app (Form, Grenzen, Kurven), OpenF1 (Zeitprofil), Jolpica (Zuordnung).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tracks.js');
const old = existsSync(OUT) ? new Function(readFileSync(OUT, 'utf8') + ';return TRACKS;')() : {};
const force = new Set(process.argv.slice(2).map(Number));
// Neue Kurse, die Jolpica noch keinem Rennen zuordnet
const IDS = { 147: 'portimao', 59: 'istanbul', 153: 'madring', 12: 'sepang' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// OpenF1: höchstens 3 Abfragen je Sekunde und 30 je Minute. Eine gemeinsame Uhr statt fester Pausen,
// damit kurze Läufe sofort durchgehen
const stamps = []; let turn = Promise.resolve();
const gap = url => (turn = turn.then(async () => {
  if (!url.includes('openf1')) return sleep(120);
  await sleep(350);
  while (stamps.filter(t => Date.now() - t < 60000).length >= 28) await sleep(500);
  stamps.push(Date.now());
}));
async function get(url) {
  for (let a = 0; ; a++) {
    await gap(url);
    const r = await fetch(url, { headers: { 'User-Agent': 'f1-hub-build' } });
    if (r.ok) return r.json();
    if (r.status === 404) return null;
    if (a > 4) throw new Error(`${r.status} ${url}`);
    await sleep(4000 * (a + 1));
  }
}
const O = 'https://api.openf1.org/v1', J = 'https://api.jolpi.ca/ergast/f1';
const day = d => Date.parse(d.slice(0, 10));
const YEARS = [2023, 2024, 2025, 2026, 2027];

// Jüngstes Jahr je Strecke gewinnt; Jolpica-Kennung über das Renndatum zuordnen
const circuits = new Map();
const plans = await Promise.all(YEARS.map(async y => [y, await get(`${O}/meetings?year=${y}`),
  await get(`${O}/sessions?year=${y}&session_name=Race`), await get(`${J}/${y}.json?limit=100`)]));
const raceSessions = [];
for (const [y, ms, ss, jo] of plans) {
  const meetings = ms || [], races = jo?.MRData.RaceTable.Races || [];
  raceSessions.push(...(ss || []).filter(x => new Date(x.date_end) < new Date()));
  for (const m of meetings) {
    const c = circuits.get(m.circuit_key) || { key: m.circuit_key, years: [] };
    c.name = m.circuit_short_name;
    if (!c.years.includes(y)) c.years.push(y);
    const race = races.find(r => Math.abs(day(r.date) - day(m.date_end)) <= 1.5 * 864e5);
    if (race && !/testing/i.test(m.meeting_name)) c.id = race.Circuit.circuitId;
    circuits.set(m.circuit_key, c);
  }
}

// Douglas-Peucker: gerade Stücke brauchen keine Zwischenpunkte
function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b], L = Math.hypot(bx - ax, by - ay) || 1;
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.hypot(bx - ax, by - ay) < 1 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay)
        : Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
      if (d > far) { far = d; at = i; }
    }
    if (far > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const cumOf = pts => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; };
// Anteil der Runde (0–1), der einem Ort am nächsten liegt
function fracAt(pts, cum, x, y) {
  let best = Infinity, f = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, L2 = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
    const d = Math.hypot(x - ax - u * dx, y - ay - u * dy);
    if (d < best) { best = d; f = (cum[i - 1] + u * (cum[i] - cum[i - 1])) / cum.at(-1); }
  }
  return f;
}

const f3 = v => Math.round(v * 1000);
const T = d => Date.parse(String(d).replace(/(\.\d{3})\d+/, '$1'));
const lapsOf = async s => ((await get(`${O}/laps?session_key=${s.session_key}`)) || [])
  .filter(l => l.lap_duration && l.duration_sector_1 && l.duration_sector_2 && !l.is_pit_out_lap && l.date_start && l.lap_number > 3)
  .sort((x, y) => x.lap_duration - y.lap_duration);
async function lapPoints(s, l) {
  const from = T(l.date_start), to = from + l.lap_duration * 1000;
  const loc = (await get(`${O}/location?session_key=${s.session_key}&driver_number=${l.driver_number}&date>=${new Date(from).toISOString()}&date<${new Date(to).toISOString()}`)) || [];
  return loc.filter(p => p.x || p.y).map(p => ({ x: p.x / 10, y: p.y / 10, t: (T(p.date) - from) / (to - from) }));
}
// Zeitprofil: welcher Anteil der Rundenzeit ist nach 0, 1/40, 2/40 … der Strecke vergangen
function profile(loc, pts, cum) {
  const mono = [[0, 0]];
  for (const p of loc) { const f = fracAt(pts, cum, p.x, p.y); if (f > mono.at(-1)[0] && f - mono.at(-1)[0] < 0.12 && p.t > mono.at(-1)[1]) mono.push([f, p.t]); }
  if (mono.at(-1)[0] < 0.93) return null;
  mono.push([1, 1]);
  return Array.from({ length: 41 }, (_, k) => {
    const f = k / 40, i = Math.max(1, mono.findIndex(m => m[0] >= f)), a = mono[i - 1], b = mono[i];
    return f3(a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0] || 1));
  });
}
const placeAt = (prof, t) => { const i = Math.max(1, prof.findIndex(v => v >= t * 1000)); return (i - 1 + (t * 1000 - prof[i - 1]) / (prof[i] - prof[i - 1] || 1)) / 40; };

const out = { ...old };
async function build(c) {
  const races = raceSessions.filter(s => s.circuit_key === c.key).sort((x, y) => T(y.date_start) - T(x.date_start));
  let t = force.has(c.key) ? null : old[c.key], raw = null, laps = null, loc = null, race = null;
  // Runden und Positionen nur laden, wenn etwas davon gebraucht wird
  const needLap = async () => { for (const s of races) { laps = await lapsOf(s); if (laps.length > 50) { race = s; return true; } } return false; };
  if (!t) {
    let mv = null;
    for (const y of [...c.years].reverse()) { mv = await get(`https://api.multiviewer.app/api/v1/circuits/${c.key}/${y}`).catch(() => null); if (mv?.x?.length) break; mv = null; }
    if (races.length && await needLap()) for (const l of laps.slice(0, 3)) { loc = await lapPoints(race, l); if (loc.length >= 150) break; }
    if (mv) raw = mv.x.map((x, i) => [x / 10, mv.y[i] / 10]);
    else if (loc?.length >= 150) raw = loc.map(p => [p.x, p.y]);
    else { console.log('ohne Form:', c.key, c.name); return; }
    const cum = cumOf(raw), len = cum.at(-1);
    t = { n: c.name, id: c.id, r: Math.round(mv?.rotation || 0),
      p: simplify(raw, 1.2).flatMap(([x, y]) => [Math.round(x), Math.round(y)]),
      m: (mv?.miniSectorsIndexes || []).map(i => f3(cum[Math.min(i, cum.length - 1)] / len)),
      c: (mv?.corners || []).flatMap(k => [k.number, Math.round(k.trackPosition.x / 10), Math.round(k.trackPosition.y / 10), Math.round(k.angle)]),
      s: (mv?.marshalSectors || []).map(k => f3(fracAt(raw, cum, k.trackPosition.x / 10, k.trackPosition.y / 10))),
      t: loc?.length >= 150 ? profile(loc, raw, cum) : null };
  }
  t.id ||= IDS[c.key];
  // Keine gemessenen Mini-Sektor-Grenzen: Sektorgrenzen aus den Sektorzeiten, dazwischen gleichmäßig (g = 1)
  if (!t.m.length && t.t && (laps?.length || await needLap())) {
    const l = laps[0], a = placeAt(t.t, l.duration_sector_1 / l.lap_duration), b = placeAt(t.t, (l.duration_sector_1 + l.duration_sector_2) / l.lap_duration);
    const n = [1, 2, 3].map(i => l[`segments_sector_${i}`]?.length || 8), edge = [0, a, b, 1], m = [];
    n.forEach((k, i) => { for (let j = 1; j <= k; j++) m.push(f3(edge[i] + (edge[i + 1] - edge[i]) * j / k)); });
    t.m = m.slice(0, -1); t.g = 1;
  }
  out[c.key] = t;
  console.log(String(c.key).padStart(3), (t.id || '–').padEnd(14), `Punkte ${t.p.length / 2}`, `Mini ${t.m.length}${t.g ? ' (gleichmäßig)' : ''}`, `Kurven ${t.c.length / 4}`, t.t ? 'Profil' : 'ohne Profil');
}
await Promise.all([...circuits.values()].filter(c => force.has(c.key) || !old[c.key] || !old[c.key].m.length || !old[c.key].id).map(build));
const body = Object.entries(out).map(([k, v]) => `${k}:${JSON.stringify(v)}`).join(',\n');
writeFileSync(OUT, `'use strict';
// Erzeugt von tools/build-tracks.mjs – nicht von Hand ändern. Schlüssel = OpenF1 circuit_key.
// n Name · id Jolpica-Kennung · r Drehung (Grad) · p Form (x,y in m) · m Mini-Sektor-Grenzen
// g 1 = Grenzen gleichmäßig je Sektor verteilt statt gemessen · c Kurven (Nr, x, y, Winkel) · s Streckenposten-Sektoren · t Zeitprofil (je ‰)
const TRACKS = {\n${body}\n};\n`);
console.log('fertig', Object.keys(out).length, 'Strecken');
