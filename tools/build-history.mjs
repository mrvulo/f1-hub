// Baut history.js: alle Fahrer und Teams jeder abgeschlossenen Saison seit 1950 mit WM-Platz, Siegen und
// Punkten, dazu Karrierewerte und der Pfad eines freien Fotos. Einmal im Jahr nach dem letzten Rennen:
//   node tools/build-history.mjs            (behält gefundene Fotos, sucht nur fehlende)
//   node tools/build-history.mjs --fotos    (sucht alle Fotos neu)
// Quellen: Datenbank-Export von Jolpica (frei für private Nutzung, 14 Tage verzögert) – ein Abruf statt
// tausender Einzelabfragen – und Wikipedia/Wikidata für die Fotos. Der Export wird nur im
// Arbeitsspeicher gelesen, nichts davon bleibt auf der Platte.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'history.js');
const UA = { headers: { 'User-Agent': 'f1-hub-build' } };
const old = existsSync(OUT) && !process.argv.includes('--fotos') ? new Function(readFileSync(OUT, 'utf8') + ';return HISTORY;')() : null;
const wait = ms => new Promise(x => setTimeout(x, ms));
const json = async u => {
  for (let a = 0; ; a++) {
    if (/wiki/.test(u)) await wait(900); // Wikipedia bittet um eine Abfrage nach der anderen, mit Abstand
    const r = await fetch(u, UA);
    if (r.ok) return r.json();
    if (a > 2) throw new Error(`${r.status} ${u.slice(0, 90)}`);
    await wait((+r.headers.get('retry-after') || 4 * (a + 1)) * 1000);
  }
};

// ---------------------------------------------------------------- Export lesen
const info = (await json('https://api.jolpi.ca/data/dumps/download/')).delayed_dumps.csv;
const zip = Buffer.from(await (await fetch(info.download_url, UA)).arrayBuffer());
const tables = {};
{
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let o = zip.readUInt32LE(end + 16);
  for (let k = zip.readUInt16LE(end + 10); k--;) {
    const method = zip.readUInt16LE(o + 10), size = zip.readUInt32LE(o + 20), nl = zip.readUInt16LE(o + 28), lo = zip.readUInt32LE(o + 42);
    const name = zip.toString('utf8', o + 46, o + 46 + nl).replace(/^formula_one_|\.csv$/g, '');
    if (['circuit', 'driver', 'driverchampionship', 'teamchampionship', 'round', 'roundentry', 'season', 'session', 'sessionentry', 'team', 'teamdriver'].includes(name)) {
      const s = lo + 30 + zip.readUInt16LE(lo + 26) + zip.readUInt16LE(lo + 28), raw = zip.subarray(s, s + size);
      tables[name] = csv((method ? inflateRawSync(raw) : raw).toString('utf8'));
    }
    o += 46 + nl + zip.readUInt16LE(o + 30) + zip.readUInt16LE(o + 32);
  }
}
function csv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += c; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  const head = rows.shift();
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
const by = (t, k = 'id') => new Map(tables[t].map(x => [x[k], x]));
const drivers = by('driver'), teams = by('team'), seasons = by('season'), rounds = by('round'), sessions = by('session'), entries = by('roundentry'), td = by('teamdriver');

// ---------------------------------------------------------------- Karriere und Saisons
const NOT_STARTED = new Set(['30', '40', '41']); // nicht gestartet, nicht qualifiziert
const D = {}, T = {}, Y = {};
const dr = id => (D[id] ||= { starts: 0, wins: 0, pod: 0, poles: 0 }), tm = id => (T[id] ||= { starts: 0, wins: 0, pod: 0, poles: 0 });
const yr = y => (Y[y] ||= { d: {}, t: {} });
const statuses = {}, winner = {}, sprint = new Set();
for (const s of tables.session) if (s.type === 'SR' && s.is_cancelled !== 't') sprint.add(s.round_id);
for (const e of tables.sessionentry) {
  const s = sessions.get(e.session_id);
  if (!s || s.type !== 'R') continue;
  statuses[e.status] = (statuses[e.status] || 0) + 1;
  const re = entries.get(e.round_entry_id), t = td.get(re.team_driver_id), year = seasons.get(rounds.get(re.round_id).season_id).year;
  const own = yr(year).d[t.driver_id] ||= { teams: [] };
  const nr = +rounds.get(re.round_id).number; own.last ||= {}; own.last[t.team_id] = Math.max(own.last[t.team_id] || 0, nr);
  if (!own.teams.includes(t.team_id)) own.teams.push(t.team_id);
  yr(year).t[t.team_id] ||= {};
  if (e.position === '1') winner[re.round_id] ||= [t.driver_id, t.team_id];
  if (NOT_STARTED.has(e.status)) continue;
  for (const x of [dr(t.driver_id), tm(t.team_id)]) { x.starts++; const p = +e.position; if (p === 1) x.wins++; if (p >= 1 && p <= 3) x.pod++; if (e.grid === '1') x.poles++; }
}
// Endstand = Zeile mit der höchsten Session je Saison
const final = (table, key, side) => {
  const last = {};
  for (const c of tables[table]) { const k = +c.round_number * 100 + +c.session_number; if (!(last[c.year] >= k)) last[c.year] = k; }
  for (const c of tables[table]) if (+c.round_number * 100 + +c.session_number === last[c.year]) Object.assign(yr(c.year)[side][c[key]] ||= { teams: [] }, { pos: c.is_eligible === 'f' ? '' : c.position, wins: +c.win_count, pts: +c.points });
};
final('driverchampionship', 'driver_id', 'd');
final('teamchampionship', 'team_id', 't');
console.log('Statuswerte in Rennen:', JSON.stringify(statuses));

// ---------------------------------------------------------------- Fotos
const used = [...new Set(Object.values(Y).flatMap(y => Object.keys(y.d)))];
const title = d => { const m = /\/wiki\/([^#?]+)/.exec(d.wikipedia || ''); return m ? decodeURIComponent(m[1]).replace(/_/g, ' ') : ''; };
// Von Hand aussortiert: Unfallbilder und Treffer, die nicht den Fahrer oder sein Auto zeigen
const SKIP = /brancard|car_fire|AJS_7R|Speedway_Museum_(\(|%28)51010747627|Kuzma-Offy/;
const photos = {};
if (old) for (const [ref, x] of Object.entries(old.d)) if (x[7] && !SKIP.test(x[7])) photos[ref] = x[7];
// Nur der wechselnde Teil der Adresse; ein ! davor heißt: Original, weil das Bild kleiner als 500 px ist
const short = src => { const u = src.replace(/\?.*$/, ''), m = /\/commons\/thumb\/(.+?)\/\d+px-[^/]+$/.exec(u), o = /\/commons\/((?!thumb).+)$/.exec(u); return m ? m[1] : o ? '!' + o[1] : null; };
async function pageimages(lang, list) { // list: [[ref, Titel]]
  for (let i = 0; i < list.length; i += 50) {
    const part = list.slice(i, i + 50), q = (await json(`https://${lang}.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=thumbnail&pilicense=free&pithumbsize=500&pilimit=50&redirects=1&format=json&titles=${encodeURIComponent(part.map(x => x[1]).join('|'))}`)).query || {};
    const map = new Map([...(q.normalized || []), ...(q.redirects || [])].map(x => [x.from, x.to])), page = new Map(Object.values(q.pages || {}).map(p => [p.title, p]));
    for (const [ref, t] of part) { let k = t; for (let n = 0; n < 4 && map.has(k); n++) k = map.get(k); const s = page.get(k)?.thumbnail?.source, p = s && short(s); if (p && !SKIP.test(p) && !/\.svg|flag|logo|helmet|grave|tomb/i.test(p)) photos[ref] ||= p; }
  }
}
const need = () => used.map(id => drivers.get(id)).filter(d => !photos[d.reference] && title(d)).map(d => [d.reference, title(d)]);
// ---------------------------------------------------------------- Schreiben
function save() {
const ref = id => drivers.get(id).reference, tref = id => teams.get(id).reference;
const d = {}, t = {}, y = {};
for (const id of used) { const x = drivers.get(id), c = D[id] || dr(id); d[ref(id)] = [x.forename, x.surname, x.nationality, x.date_of_birth, title(x), [c.starts, c.wins, c.pod, c.poles], x.permanent_car_number || '', photos[x.reference] || '', x.abbreviation || '']; }
for (const id of new Set(Object.values(Y).flatMap(v => [...Object.keys(v.t), ...Object.values(v.d).flatMap(z => z.teams)]))) { const x = teams.get(id), c = T[id] || tm(id); t[tref(id)] = [x.name, x.nationality, [c.starts, c.wins, c.pod, c.poles]]; }
const rank = v => (v.pos === '' || v.pos == null ? 999 : +v.pos);
for (const [year, v] of Object.entries(Y)) y[year] = [
  Object.entries(v.d).sort((a, b) => rank(a[1]) - rank(b[1]) || (b[1].pts || 0) - (a[1].pts || 0)).map(([id, x]) => [ref(id), [...x.teams].sort((p, q) => x.last[p] - x.last[q]).map(tref).join('+'), x.pos || '', x.wins || '', x.pts || ''].join(':').replace(/:+$/, '')).join(' '),
  Object.entries(v.t).filter(([, x]) => x.pos != null).sort((a, b) => rank(a[1]) - rank(b[1])).map(([id, x]) => [tref(id), x.pos || '', x.wins || '', x.pts || ''].join(':').replace(/:+$/, '')).join(' ')];
// Kalender mit Siegern: Datum (MM-TT), Rennname, Strecke, Sprint, Fahrer, Team
const circuits = by('circuit'), c = {}, r = {};
for (const x of tables.round.filter(x => winner[x.id]).sort((a, b) => a.date.localeCompare(b.date))) {
  const k = circuits.get(x.circuit_id), [wd, wt] = winner[x.id];
  c[k.reference] = [k.name, k.locality, k.country, +(+k.latitude).toFixed(4), +(+k.longitude).toFixed(4), k.wikipedia.split('/wiki/')[1] || ''];
  (r[seasons.get(x.season_id).year] ||= []).push([x.date.slice(5), x.name.replace(/ Grand Prix$/, '~'), k.reference, sprint.has(x.id) ? 1 : 0, ref(wd), tref(wt)]);
}
const line = o => Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n');
writeFileSync(OUT, `'use strict';
// Erzeugt von tools/build-history.mjs – nicht von Hand ändern. Stand des Exports: ${info.uploaded_at.slice(0, 10)}
// d Fahrer: Vorname, Nachname, Nationalität, geboren, Wikipedia-Titel, [Starts, Siege, Podien, Poles], Nummer, Foto, Kürzel
// c Strecken: Name, Ort, Land, Breite, Länge, Wikipedia · r Kalender je Jahr: [MM-TT, Name (~ = Grand Prix), Strecke, Sprint, Sieger, Team]
// t Teams: Name, Nationalität, [Ergebnisse, Siege, Podien, Poles] · y Jahr: [Fahrer, Teams] als kennung:teams:platz:siege:punkte
const HISTORY = { d: {\n${line(d)}\n}, t: {\n${line(t)}\n}, y: {\n${line(y)}\n}, c: {\n${line(c)}\n}, r: {\n${line(r)}\n} };\n`);
return d;
}
const d = save(); // Zwischenstand: Karrieredaten stehen auch dann, wenn die Fotosuche abbricht
const n = r => { const x = d[r]; return `${x[0]} ${x[1]} ${x[5].join('/')}`; };
console.log(['norris', 'hamilton', 'michael_schumacher', 'senna', 'fangio', 'alonso'].map(n).join('\n'));
console.log('Saisons', Object.keys(Y).length, '| Größe', Math.round(readFileSync(OUT).length / 1024), 'KB');

try {
await pageimages('en', need());
console.log('Fotos nach englischer Wikipedia:', Object.keys(photos).length, 'von', used.length);
// Rest: Wikidata nennt ein Bild und die Seiten in anderen Sprachen. Der Weg über die Wikidata-Nummer
// findet auch Artikel, die umbenannt wurden
const other = { de: [], it: [], fr: [], es: [], nl: [], pt: [] };
const rest = need(), qid = new Map();
for (let i = 0; i < rest.length; i += 50) {
  const part = rest.slice(i, i + 50), q = (await json(`https://en.wikipedia.org/w/api.php?action=query&prop=pageprops&ppprop=wikibase_item&redirects=1&format=json&titles=${encodeURIComponent(part.map(x => x[1]).join('|'))}`)).query || {};
  const map = new Map([...(q.normalized || []), ...(q.redirects || [])].map(x => [x.from, x.to])), page = new Map(Object.values(q.pages || {}).map(p => [p.title, p.pageprops?.wikibase_item]));
  for (const [ref, t] of part) { let k = t; for (let n = 0; n < 4 && map.has(k); n++) k = map.get(k); if (page.get(k)) qid.set(page.get(k), ref); }
}
const ids = [...qid.keys()];
for (let i = 0; i < ids.length; i += 50) {
  const r = await json(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.slice(i, i + 50).join('|')}&props=claims|sitelinks&format=json`);
  for (const [id, e] of Object.entries(r.entities || {})) {
    const ref = qid.get(id), file = e.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (!ref) continue;
    if (file && !SKIP.test(file.replace(/ /g, '_'))) photos[ref] = '?' + file.replace(/ /g, '_');
    else for (const l in other) if (e.sitelinks?.[l + 'wiki']) other[l].push([ref, e.sitelinks[l + 'wiki'].title]);
  }
}
save();
for (const l in other) { await pageimages(l, other[l].filter(x => !photos[x[0]])); save(); console.log('nach', l, Object.keys(photos).length); }
console.log('Fotos insgesamt:', Object.keys(photos).length, 'von', used.length);
} catch (e) { console.log('Fotosuche unterbrochen:', e.message, '– später noch einmal starten, Gefundenes bleibt'); }
save();
const none = used.map(id => drivers.get(id)).filter(x => !photos[x.reference]);
console.log('ohne Foto:', none.length, none.slice(0, 40).map(x => x.surname).join(', '));
