// Prüft mechanisch alles, was in docs/pro/invariants.md den Wächter `check` trägt,
// dazu die Syntax aller Skripte. Aufruf aus beliebigem Ordner: node tools/check.mjs
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(ROOT, p), 'utf8');
let failed = 0;
const ok = (id, msg) => console.log(`  ok      ${id.padEnd(7)} ${msg}`);
const bad = (id, msg) => { failed++; console.log(`  FEHLER  ${id.padEnd(7)} ${msg}`); };
const check = (id, cond, good, wrong) => (cond ? ok(id, good) : bad(id, wrong));

// Inhalt zwischen zwei Markern, Kommentare entfernt – für Listen und Tabellen im Code
function block(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) return null;
  const b = src.indexOf(end, a + start.length);
  return src.slice(a + start.length, b < 0 ? undefined : b).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

console.log('F1 Hub – Prüfung\n');

// ---------------------------------------------------------------- Syntax
let html = read('index.html');
const bare = f => f.replace(/\?.*$/, '');
const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => bare(m[1])).filter(s => !/^https?:/.test(s));
for (const s of scripts) {
  try { new Function(read(s)); ok('syntax', s); }
  catch (e) { bad('syntax', `${s}: ${e.message}`); }
}
for (const f of readdirSync(join(ROOT, 'server/src')).filter(f => f.endsWith('.js'))) {
  try { execFileSync(process.execPath, ['--check', join(ROOT, 'server/src', f)], { stdio: 'pipe' }); ok('syntax', `server/src/${f}`); }
  catch (e) { bad('syntax', `server/src/${f}: ${String(e.stderr || e.message).split('\n').find(Boolean)}`); }
}

// ---------------------------------------------------------------- I-02 kein Webhook im Repo
const tracked = execFileSync('git', ['-C', ROOT, 'ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
const gitignore = existsSync(join(ROOT, '.gitignore')) ? read('.gitignore') : '';
check('I-02', /^server\/\.env$/m.test(gitignore) || /^\.env$/m.test(gitignore),
  '.gitignore schließt server/.env aus', '.gitignore schließt server/.env nicht aus');
const envTracked = tracked.filter(f => /(^|\/)\.env$/.test(f));
check('I-02', !envTracked.length, 'keine .env im Repo', `getrackt: ${envTracked.join(', ')}`);
const leaks = tracked.filter(f => !/\.(png|ico|jpe?g|gif|woff2?)$/i.test(f) && existsSync(join(ROOT, f)))
  .filter(f => /discord(app)?\.com\/api\/webhooks\/\d+\/[\w-]{20,}/i.test(read(f)));
check('I-02', !leaks.length, 'keine Webhook-URL in getrackten Dateien', `Webhook-URL in: ${leaks.join(', ')}`);

// ---------------------------------------------------------------- I-04 statischer Client in der Wurzel
const refs = [...scripts,
  ...[...html.matchAll(/<link[^>]+href="([^"]+)"/g)].map(m => bare(m[1])).filter(s => !/^https?:/.test(s))];
const missing = refs.filter(r => !existsSync(join(ROOT, r)));
check('I-04', !missing.length, `alle ${refs.length} von index.html eingebundenen Dateien liegen in der Wurzel`,
  `fehlen in der Wurzel: ${missing.join(', ')}`);
check('I-04', !existsSync(join(ROOT, 'package.json')), 'kein package.json in der Wurzel – kein Build-Schritt',
  'package.json in der Wurzel – der Client darf keinen Build-Schritt bekommen');

// ---------------------------------------------------------------- I-16 Versionsmarke
// Browser heben alte Skripte und Stylesheets auf. Die Marke hinter dem Dateinamen ist ein Fingerabdruck
// des Inhalts; `node tools/check.mjs --stamp` trägt die aktuellen ein
const stamp = f => createHash('sha1').update(read(f).replace(/\r\n/g, '\n')).digest('hex').slice(0, 8);
const marked = html.replace(/((?:src|href)=")([\w-]+\.(?:js|css|svg))(?:\?v=\w+)?"/g, (m, a, f) => (existsSync(join(ROOT, f)) ? `${a}${f}?v=${stamp(f)}"` : m));
if (process.argv.includes('--stamp') && marked !== html) { writeFileSync(join(ROOT, 'index.html'), marked); html = marked; }
check('I-16', marked === html, 'alle Dateien tragen die passende Versionsmarke', 'Versionsmarken veraltet: node tools/check.mjs --stamp');

// ---------------------------------------------------------------- I-06 nur angebotene Topics
const lt = read('server/src/livetiming.js');
const topics = block(lt, 'const TOPICS = [', '];');
if (topics == null) bad('I-06', 'TOPICS nicht gefunden in server/src/livetiming.js');
else {
  const forbidden = [...topics.matchAll(/'([^']+)'/g)].map(m => m[1]).filter(t => /^(Position|CarData)/.test(t));
  check('I-06', !forbidden.length, 'TOPICS enthält weder Position noch CarData',
    `TOPICS enthält ${forbidden.join(', ')} – wird von /signalrcore still ignoriert`);
}

// ---------------------------------------------------------------- I-07 nur gemessene Segment-Codes
const live = read('live.js');
const MEASURED = new Set(['0', '2048', '2049', '2051', '2064']);
const seg = block(live, 'const SEGMENT = {', '};');
if (seg == null) bad('I-07', 'SEGMENT nicht gefunden in live.js');
else {
  const codes = [...seg.matchAll(/^\s*(\d+)\s*:/gm)].map(m => m[1]);
  const unmeasured = codes.filter(c => !MEASURED.has(c));
  check('I-07', codes.length && !unmeasured.length, `SEGMENT nutzt nur gemessene Codes (${codes.join(', ')})`,
    `SEGMENT enthält ungemessene Codes: ${unmeasured.join(', ')} – erst messen, siehe docs/pro/datenquellen.md`);
}

// ---------------------------------------------------------------- I-08 Stint-Regeln, am Verhalten geprüft
// Ein Textvergleich reicht hier nicht: TotalLaps und StartLaps stehen auch dann
// nebeneinander im Code, wenn die Subtraktion fehlt – so eine Prüfung bliebe immer grün.
// Deshalb läuft stintRows() auf einem kleinen Beispiel, und geprüft wird das Ergebnis.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let stintRows = null;
try {
  const head = live.slice(live.indexOf('const TRACK = {'), live.indexOf('function drawLive'));
  stintRows = new Function('esc', 'recall', 'var views = {};\n' + head + '\nreturn stintRows;')(esc, () => null);
} catch (e) { bad('I-08', `stintRows nicht ladbar: ${e.message}`); }
if (stintRows) {
  const out = stintRows({
    DriverList: { 1: { Tla: 'AAA' }, 2: { Tla: 'BBB' } },
    TimingData: { Lines: { 1: { Position: '1' }, 2: { Position: '2' } } },
    TimingAppData: { Lines: {
      // Stopp ohne Reifenwechsel: der zweite Eintrag ist kein neuer Reifensatz
      1: { Stints: [{ Compound: 'MEDIUM', TotalLaps: 22, StartLaps: 0, New: 'true' },
                    { Compound: 'MEDIUM', TotalLaps: 6, StartLaps: 0, New: 'true', TyresNotChanged: '1' }] },
      // Gebraucht aufgezogen: 10 Runden alt, davon 3 schon vorher -> 7 gefahren
      2: { Stints: [{ Compound: 'SOFT', TotalLaps: 10, StartLaps: 3, New: 'false' }] },
    } },
  });
  const row = tla => out.split('</tr>').find(r => r.includes(`<b>${tla}</b>`)) || '';
  const segs = (row('AAA').match(/class="stint /g) || []).length;
  check('I-08', segs === 1, 'Stopp ohne Reifenwechsel ergibt keinen zweiten Stint',
    `Stopp ohne Reifenwechsel ergibt ${segs} Stints statt 1`);
  check('I-08', />S 7</.test(row('BBB')), 'gebraucht aufgezogen: 10 Runden alt, 3 davon vorher → 7 gefahren',
    'gefahrene Runden falsch – TotalLaps − StartLaps wird nicht gerechnet');
}

// ---------------------------------------------------------------- I-09 Boxenstopps mitschreiben
check('I-09', /function notePitTimes/.test(lt) && /PitStops:\s*pitStops/.test(lt),
  'Server schreibt Boxenstopps mit und liefert die Mitschrift aus', 'Mitschrift der Boxenstopps fehlt im Server');
check('I-09', !/PitLaneTimeCollection:\s*d\.PitLaneTimeCollection/.test(lt),
  'Rohstrom PitLaneTimeCollection wird nicht durchgereicht', 'liveSnapshot reicht den Rohstrom durch – der ist fast immer leer');

// ---------------------------------------------------------------- I-11 keine Variablen in SVG-Attributen
// fill="var(--x)" als Attribut werten nicht alle Browser aus – nur style="fill:var(--x)" ist verlässlich.
// Erfasst auch Farben, die über eine Variable ins Attribut wandern, sofern sie dort als var( stehen.
const svgVar = [];
for (const f of ['app.js', 'features.js', 'live.js', 'map.js', 'replay.js', 'index.html']) {
  read(f).split('\n').forEach((l, i) => { if (/\b(fill|stroke|stop-color)="var\(/.test(l)) svgVar.push(`${f}:${i + 1}`); });
}
check('I-11', !svgVar.length, 'keine CSS-Variablen in SVG-Attributen', `var() im SVG-Attribut: ${svgVar.join(', ')} – in style="…" verschieben`);
const inkSrc = read('app.js');
check('I-11', /function ink\(/.test(inkSrc) && /return ink\(TEAM_COLORS\[id\]\)/.test(inkSrc),
  'Teamfarben laufen durch ink() – im hellen Thema lesbar', 'teamColor() gibt Farben ohne ink() aus – helle Teamfarben verschwinden auf Weiß');

// ---------------------------------------------------------------- I-12 OpenF1-Grenze
const perMin = +(/const of1Q = makeQueue\(\d+, (\d+)/.exec(inkSrc)?.[1] || 0);
check('I-12', perMin > 0 && perMin < 30, `OpenF1 höchstens ${perMin} Abfragen je Minute (Grenze 30)`, 'of1Q ohne Minutengrenze unter 30 – OpenF1 antwortet dann mit 429');

// ---------------------------------------------------------------- I-13 Datensparsam
const kb = tracked.filter(f => existsSync(join(ROOT, f))).reduce((n, f) => n + readFileSync(join(ROOT, f)).length, 0) / 1024;
check('I-13', kb < 800, `Projekt ${Math.round(kb)} KB (Grenze 800)`, `Projekt ${Math.round(kb)} KB – über 800 KB, aufräumen`);
check('I-13', /ttl === MEM \|\| s\.length > 100e3/.test(inkSrc) && /Cache\.tidy\(\)/.test(inkSrc), 'große Antworten bleiben im Arbeitsspeicher, Abgelaufenes wird beim Start gelöscht', 'Browserspeicher wird nicht begrenzt');

// ---------------------------------------------------------------- I-17 Historie
{
  const H = new Function(read('history.js') + ';return HISTORY;')(), years = Object.keys(H.y).map(Number), last = +/HISTORY_LAST = (\d+)/.exec(inkSrc)?.[1];
  check('I-17', Math.max(...years) === last && years.length === last - 1949, `history.js deckt 1950–${last} lückenlos ab`, `history.js endet ${Math.max(...years)}, app.js erwartet ${last} – tools/build-history.mjs laufen lassen`);
  const want = { michael_schumacher: 91, senna: 41, fangio: 24 }, off = Object.keys(want).filter(d => H.d[d]?.[5][1] !== want[d]);
  check('I-17', !off.length, 'Karrierewerte stimmen an Stichproben', `Siege falsch bei ${off.join(', ')}`);
}

// ---------------------------------------------------------------- I-14 Mini-Sektor-Durchfahrten, am Verhalten geprüft
{
  const src = block(lt, 'export function notePassed', '\nfunction apply');
  const passed = {}, seg = n => ({ Segments: Array.from({ length: n }, () => ({ Status: 2048 })) }), merged = { 1: { Sectors: [seg(5), seg(9), seg(10)] } };
  const note = new Function('passed', `let passCount = 0; return function${src}`)(passed);
  const hit = (s, i, t) => { note({ 1: { Sectors: { [s]: { Segments: { [i]: { Status: 2049 } } } } } }, merged, t); return passed[1].i; };
  const got = [hit(1, 2, 0), hit(0, 4, 1e3), hit(2, 3, 9e3), hit(2, 9, 18e3), hit(0, 0, 21e3), hit(2, 5, 60e3)].join(',');
  check('I-14', got === '7,7,17,23,0,19', 'Durchfahrten zählen vorwärts, Umfärben nicht, neue Runde beginnt bei 0, nach einer Lücke geht es weiter', `Durchfahrten falsch gezählt: ${got} statt 7,7,17,23,0,19`);
}

console.log(failed ? `\n${failed} Fehler.` : '\nAlles grün.');
process.exit(failed ? 1 : 0);
