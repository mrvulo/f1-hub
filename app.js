'use strict';
// F1 Hub – komplett clientseitig, nutzt nur freie APIs (Jolpica-F1 + OpenF1).

const API = 'https://api.jolpi.ca/ergast/f1';
const OF1 = 'https://api.openf1.org/v1';
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NOW_YEAR = new Date().getFullYear();
// Bis Ende Februar gibt es im neuen Jahr nichts zu sehen – dann ist die Vorsaison die Startansicht
// Bis zu dieser Saison steht alles in history.js (tools/build-history.mjs), spätere fragt die App ab
const HISTORY_LAST = 2026;
const HOME_SEASON = String(new Date().getMonth() < 2 ? NOW_YEAR - 1 : NOW_YEAR);

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- Cache
// Kleine Antworten im Browserspeicher, große (Rundendaten, Telemetrie) nur im Arbeitsspeicher –
// dort verschwinden sie mit dem Schließen der Seite
const bigCache = new Map(), MEM = -1;
const Cache = {
  get(k) {
    const m = bigCache.get(k);
    if (m) return m;
    try {
      const v = JSON.parse(localStorage.getItem('f1c:' + k));
      if (v && Date.now() < v.e) return v.d;
    } catch {}
    return null;
  },
  // Letzter bekannter Stand, auch abgelaufen – für den Fall, dass die Quelle gerade nicht antwortet
  stale(k) { try { return JSON.parse(localStorage.getItem('f1c:' + k))?.d || null; } catch { return null; } },
  // ttl 0 = gar nicht merken, MEM = nur im Arbeitsspeicher
  set(k, d, ttl) {
    if (!ttl) return;
    const s = ttl === MEM ? '' : JSON.stringify({ e: Date.now() + ttl, d });
    if (ttl === MEM || s.length > 100e3) {
      bigCache.set(k, d);
      if (bigCache.size > 25) bigCache.delete(bigCache.keys().next().value);
      return;
    }
    try { localStorage.setItem('f1c:' + k, s); }
    catch { this.clear(() => true); try { localStorage.setItem('f1c:' + k, s); } catch {} }
  },
  // Beim Start: seit zwei Wochen Abgelaufenes und Altlasten über 100 KB löschen, damit sich nichts ansammelt
  tidy() {
    this.clear(k => { try { const v = localStorage.getItem('f1c:' + k); return v.length > 100e3 || JSON.parse(v).e < Date.now() - 14 * DAY; } catch { return true; } });
  },
  clear(pred) {
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith('f1c:') && pred(k.slice(4))) keys.push(k);
      }
      keys.forEach(k => localStorage.removeItem(k));
      for (const k of bigCache.keys()) if (pred(k)) bigCache.delete(k);
    } catch {}
  },
};

// Eine Schlange je Quelle: Abfragen starten mit Mindestabstand und laufen dann nebeneinander. Bremst die
// Gegenseite (429), steht die ganze Schlange still, und die gebremste Abfrage kommt vorn wieder hinein –
// früher wiederholte jede für sich, alle gleichzeitig, und löste damit die nächste Sperre aus (R-17).
// perMinute: gleitendes Fenster; die Zeiten stehen im sessionStorage, damit Neuladen es nicht umgeht
function makeQueue(gapMs, perMinute = Infinity, key = '') {
  const jobs = [];
  let free = 0, busy = false, log = [];
  try { log = (JSON.parse(sessionStorage.getItem(key)) || []).filter(t => t <= Date.now()); } catch {}
  async function pump() {
    if (busy) return;
    busy = true;
    while (jobs.length) {
      const now = Date.now();
      log = log.filter(t => t > now - 60e3);
      const at = Math.max(free, log.length >= perMinute ? log[log.length - perMinute] + 60.5e3 : 0);
      q.until = at;
      if (at > now) { await sleep(Math.min(at - now, 1000)); continue; }
      free = now + gapMs;
      if (key) { log.push(now); try { sessionStorage.setItem(key, JSON.stringify(log)); } catch {} }
      jobs.shift()();
    }
    busy = false;
  }
  const q = (fn, first = false) => new Promise((ok, fail) => { jobs[first ? 'unshift' : 'push'](() => fn().then(ok, fail)); pump(); });
  q.pause = ms => { free = Math.max(free, Date.now() + ms); q.until = free; };
  q.until = 0;
  return q;
}
const ergQ = makeQueue(280);
const of1Q = makeQueue(350, 28, 'f1:of1log'); // OpenF1: höchstens 3 je Sekunde und 30 je Minute
const inflight = new Map();

async function getJSON(url, ttl, queue) {
  const cached = Cache.get(url);
  if (cached) return cached;
  if (inflight.has(url)) return inflight.get(url);
  const again = Symbol();
  const attempt = async n => {
    const d = await queue(async () => {
      let r;
      // Nach 20 s abbrechen: eine Antwort, die nie kommt, hieße sonst ewig „Lade …"
      try { r = await fetch(url, { signal: AbortSignal.timeout(20000) }); }
      // Drosselungsantworten kommen teils ohne CORS-Header und erscheinen dann als Netzwerkfehler
      catch (err) { if (n < 2 && !url.startsWith(OF1)) { queue.pause(2000 * (n + 1)); return again; } throw err; }
      if (r.status === 429 && n < 4) { queue.pause((+r.headers.get('Retry-After') + 1 || 4 * (n + 1)) * 1000); return again; }
      if (!r.ok) {
        const err = new Error('HTTP ' + r.status);
        err.status = r.status;
        try { err.detail = (await r.json()).detail; } catch {}
        throw err;
      }
      return r.json();
    }, n > 0);
    if (d === again) return attempt(n + 1);
    Cache.set(url, d, ttl);
    return d;
  };
  const p = attempt(0).catch(err => { const old = Cache.stale(url); if (old) return old; throw err; }).finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

const ttlFor = season => (+season <= HISTORY_LAST || +season < NOW_YEAR ? 30 * DAY : 10 * MIN);

async function erg(path, ttl = ttlFor(state.season)) {
  return fixTeamNames((await getJSON(API + path, ttl, ergQ)).MRData);
}
// Die Datenbank führt „RB F1 Team", das Live-Timing „Racing Bulls": überall die Namen von formula1.com
const TEAM_NAMES = { red_bull: 'Red Bull Racing', rb: 'Racing Bulls', alpine: 'Alpine', haas: 'Haas F1 Team', cadillac: 'Cadillac' };
function fixTeamNames(x) {
  if (x && typeof x === 'object') {
    if (TEAM_NAMES[x.constructorId]) x.name = TEAM_NAMES[x.constructorId];
    for (const k in x) if (k !== 'Laps') fixTeamNames(x[k]);
  }
  return x;
}

// Blättert durch alle Seiten (Jolpica liefert max. 100 Zeilen pro Anfrage) und führt Rennen zusammen
async function ergRaces(path, ttl = ttlFor(state.season)) {
  const sep = path.includes('?') ? '&' : '?';
  const pages = [];
  let offset = 0, total = 1;
  while (offset < total) {
    const md = await erg(`${path}${sep}limit=100&offset=${offset}`, ttl);
    total = +md.total;
    pages.push(md.RaceTable.Races);
    offset += 100;
  }
  const map = new Map();
  for (const races of pages) for (const r of races) {
    const ex = map.get(r.round);
    if (!ex) { map.set(r.round, structuredClone(r)); continue; }
    for (const key of ['Results', 'SprintResults', 'QualifyingResults', 'PitStops']) {
      if (r[key]) ex[key] = (ex[key] || []).concat(r[key]);
    }
    if (r.Laps) {
      ex.Laps = ex.Laps || [];
      for (const l of r.Laps) {
        const el = ex.Laps.find(x => x.number === l.number);
        if (el) el.Timings = el.Timings.concat(l.Timings); else ex.Laps.push(l);
      }
    }
  }
  return [...map.values()].sort((a, b) => a.round - b.round);
}

// Während Live-Sessions antwortet OpenF1 mit 401 ohne CORS-Header – im Browser kommt das als Netzwerkfehler an
async function of1(path, ttl = 6 * HOUR) {
  try { return await getJSON(OF1 + path, ttl, of1Q); }
  catch (err) { if (err instanceof TypeError) err.status = 401; throw err; }
}

// ---------------------------------------------------------------- Stammdaten
const TEAM_COLORS = {
  // 2026er Farben aus dem offiziellen Live-Timing (DriverList.TeamColour)
  mercedes: '#00D7B6', ferrari: '#ED1131', red_bull: '#4781D7', mclaren: '#F47600',
  aston_martin: '#229971', alpine: '#00A1E8', williams: '#1868DB', rb: '#6C98FF',
  haas: '#9C9FA2', audi: '#F50537', cadillac: '#909090', sauber: '#52E252',
  alphatauri: '#5E8FAA', toro_rosso: '#469BFF', racing_point: '#F596C8', force_india: '#F596C8',
  renault: '#FFF500', lotus_f1: '#FFB800', alfa: '#B12039', manor: '#ED1C24', marussia: '#ED1C24',
  caterham: '#005030', virgin: '#C00000', hrt: '#B2945E', brawn: '#C6FF00', toyota: '#CC0000',
  bmw_sauber: '#6CD3FF', honda: '#FFFFFF', super_aguri: '#FF0000', spyker: '#FF6600',
  jordan: '#F9D71C', minardi: '#000000', jaguar: '#00573F', bar: '#BBBBBB', benetton: '#00A651',
  stewart: '#FFFFFF', tyrrell: '#0033A0', ligier: '#0055A5', arrows: '#FF8C00', prost: '#003399',
  lotus: '#FFB800', team_lotus: '#FFB800', brabham: '#00A0E0', march: '#FF0000',
};
// Relative Leuchtdichte einer #rrggbb-Farbe nach WCAG; null für alles andere (hsl(), rgb(), var())
function luminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}
// Teamfarbe für Linien, Balken und Text auf dem aktuellen Hintergrund. Im hellen Thema werden zu helle
// Farben abgedunkelt, bis sie auf Weiß 3:1 erreichen (Leuchtdichte höchstens 0,3) – sonst verschwinden
// Renault-Gelb, das Weiß von Honda und Stewart oder BAR-Hellgrau. Im dunklen Thema bleibt alles, wie es ist.
function ink(hex) {
  if (document.documentElement.dataset.theme !== 'light') return hex;
  const l = luminance(hex);
  if (l == null || l <= 0.3) return hex;
  const n = parseInt(hex.slice(1), 16), base = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  let out = hex;
  for (let f = 0.95; f > 0.1; f -= 0.05) {
    out = '#' + base.map(v => Math.round(v * f).toString(16).padStart(2, '0')).join('');
    if (luminance(out) <= 0.3) break;
  }
  return out;
}

function teamColor(id, fallbackName = '') {
  if (TEAM_COLORS[id]) return ink(TEAM_COLORS[id]);
  let h = 0;
  for (const c of id || fallbackName) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 65% 55%)`;
}

const NAT = {
  British: 'gb', German: 'de', Dutch: 'nl', Spanish: 'es', Mexican: 'mx', Monegasque: 'mc',
  Australian: 'au', French: 'fr', Canadian: 'ca', Finnish: 'fi', Japanese: 'jp', Chinese: 'cn',
  Danish: 'dk', Thai: 'th', American: 'us', Italian: 'it', 'New Zealander': 'nz', Brazilian: 'br',
  Argentine: 'ar', Argentinian: 'ar', Swiss: 'ch', Austrian: 'at', Belgian: 'be', Swedish: 'se',
  Polish: 'pl', Russian: 'ru', Venezuelan: 've', Indian: 'in', Indonesian: 'id', Colombian: 'co',
  Hungarian: 'hu', Portuguese: 'pt', Irish: 'ie', 'South African': 'za', Czech: 'cz', Malaysian: 'my',
  Chilean: 'cl', Uruguayan: 'uy', Liechtensteiner: 'li', Rhodesian: 'zw', 'East German': 'de',
  'American-Italian': 'us', 'Argentine-Italian': 'ar', Estonian: 'ee', Korean: 'kr',
};
const COUNTRY = {
  UK: 'gb', 'United Kingdom': 'gb', Australia: 'au', Bahrain: 'bh', 'Saudi Arabia': 'sa', Japan: 'jp',
  China: 'cn', USA: 'us', 'United States': 'us', Italy: 'it', Monaco: 'mc', Spain: 'es', Canada: 'ca',
  Austria: 'at', Hungary: 'hu', Belgium: 'be', Netherlands: 'nl', Azerbaijan: 'az', Singapore: 'sg',
  Mexico: 'mx', Brazil: 'br', UAE: 'ae', 'United Arab Emirates': 'ae', Qatar: 'qa', France: 'fr',
  Germany: 'de', Portugal: 'pt', Russia: 'ru', Turkey: 'tr', Malaysia: 'my', Korea: 'kr',
  India: 'in', Argentina: 'ar', 'South Africa': 'za', Sweden: 'se', Switzerland: 'ch', Morocco: 'ma',
  Vietnam: 'vn', Thailand: 'th', Rwanda: 'rw',
};
function flag(code) {
  return code ? `<img class="flag" src="https://flagcdn.com/w40/${code}.png" alt="" loading="lazy">` : '';
}
const natFlag = n => flag(NAT[n]);
const countryFlag = c => flag(COUNTRY[c]);

const SESSION_NAMES = {
  FirstPractice: '1. Training', SecondPractice: '2. Training', ThirdPractice: '3. Training',
  SprintQualifying: 'Sprint-Qualifying', SprintShootout: 'Sprint-Shootout', Sprint: 'Sprint',
  Qualifying: 'Qualifying', Race: 'Rennen',
};
const SESSION_LEN = { Race: 2.5 * HOUR, Sprint: HOUR, Qualifying: HOUR + 15 * MIN, SprintQualifying: 45 * MIN, SprintShootout: 45 * MIN };

const fmtDT = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fmtD = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short' });
const fmtDY = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'long', year: 'numeric' });
const toDate = (d, t) => new Date(`${d}T${t || '12:00:00Z'}`);
const raceDate = r => toDate(r.date, r.time);
const age = dob => { const d = new Date(dob), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a; };
const driverName = d => `${esc(d.givenName)} <b>${esc(d.familyName)}</b>`;

function sessionsOf(race) {
  const list = [];
  for (const key of ['FirstPractice', 'SecondPractice', 'ThirdPractice', 'SprintQualifying', 'SprintShootout', 'Sprint', 'Qualifying']) {
    if (race[key]) list.push({ key, name: SESSION_NAMES[key], start: toDate(race[key].date, race[key].time) });
  }
  list.push({ key: 'Race', name: SESSION_NAMES.Race, start: raceDate(race) });
  list.sort((a, b) => a.start - b.start);
  for (const s of list) s.end = new Date(+s.start + (SESSION_LEN[s.key] || HOUR));
  return list;
}

// Porträts und Teamfarben von OpenF1 (dauerhaft lokal gemerkt, weil OpenF1 während Live-Sessions sperrt)
let of1People = {};
try { of1People = JSON.parse(localStorage.getItem('f1:people') || '{}'); } catch {}
function rememberPeople(list) {
  for (const d of list || []) {
    if (!d.name_acronym) continue;
    const prev = of1People[d.name_acronym] || {};
    of1People[d.name_acronym] = {
      headshot: d.headshot_url || prev.headshot || null,
      colour: d.team_colour ? '#' + d.team_colour : prev.colour || null,
    };
  }
  try { localStorage.setItem('f1:people', JSON.stringify(of1People)); } catch {}
}
async function loadPeople() {
  try { rememberPeople(await of1('/drivers?session_key=latest', DAY)); } catch {}
}
// Offizielles Porträt im Rennanzug der Saison. Die Adresse ergibt sich aus Jahr, Team und Name; das von
// OpenF1 verlinkte Bild ist veraltet (Anzüge von 2025) und fehlt bei Neulingen ganz (R-19)
const plain = s => String(s || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
function portrait(d, team, y = +state.season) {
  if (y < 2026 || !team) return null;
  const t = plain(team.name), c = plain(d.givenName).slice(0, 3) + plain(d.familyName).slice(0, 3) + '01';
  return `https://media.formula1.com/image/upload/c_fill,w_640,h_640,g_north/q_auto/v1740000001/common/f1/${y}/${t}/${c}/${y}${t}${c}right.webp`;
}
const seasonTeam = id => (typeof HISTORY === 'undefined' ? null : mainTeam(histDrivers(HISTORY, state.season).find(x => x.Driver.driverId === id)));
// Foto eines Fahrers: ab 2026 das offizielle Porträt, 2025 das von OpenF1, sonst ein freies aus Wikipedia
const wikiPhoto = p => (!p ? null : p[0] === '!' ? 'https://upload.wikimedia.org/wikipedia/commons/' + p.slice(1)
  : p[0] === '?' ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(p.slice(1))}?width=500`
  : `https://upload.wikimedia.org/wikipedia/commons/thumb/${p}/500px-${p.split('/').pop()}`);
function photo(driver, team = seasonTeam(driver.driverId)) {
  const f1 = of1People[driver.code]?.headshot, cut = f1 && !/d_driver_fallback_image\.png$/.test(f1) ? f1.replace('/1col/', '/4col/') : null;
  const old = typeof HISTORY === 'undefined' ? null : wikiPhoto(HISTORY.d[driver.driverId]?.[7]);
  const now = portrait(driver, team);
  if (now) return { src: now, cut: true, alt: old };
  const src = +state.season === 2025 ? cut || old : old || cut;
  return src && { src, cut: src === cut };
}
const HELMET = '<svg class="p-helmet" viewBox="0 0 64 64" aria-hidden="true"><path class="shell" d="M7 37C6 19 18 7 34 7c14 0 23 10 24 23l1 15c0 6-3 9-9 9H33c-4 0-6-2-8-5l-3-5H12c-3 0-5-3-5-7z"/><path class="visor" d="M59 26H36c-5 0-8 3-8 7 0 5 4 8 9 8h22z"/><path class="line" d="M12 22c8-7 20-10 34-8"/></svg>';
// Fehlt das Porträt, kommt das freie Foto, danach der Helm (Plakate) oder nichts (kleine Bilder)
window.photoFail = (el, rest = '') => {
  if (!el.dataset.alt) { el.outerHTML = rest; return; }
  el.className = 'wiki'; el.src = el.dataset.alt; delete el.dataset.alt;
};
const photoImg = (p, more) => `<img class="${p.cut ? '' : 'wiki'}" src="${esc(p.src)}"${p.alt ? ` data-alt="${esc(p.alt)}"` : ''} alt="" loading="lazy" ${more}>`;
const photoTag = p => (p ? photoImg(p, 'onerror="photoFail(this,HELMET)"') : HELMET);
// Fahrerkarte im Plakatformat: Startseite und Fahrerliste
function poster(d, { big = false, sub = '' } = {}) {
  const team = mainTeam(d), col = teamColor(team?.constructorId), img = photoTag(photo(d.Driver, team));
  return `<div class="poster${big ? ' big' : ''}" style="--c:${col}" onclick="showDriver('${esc(d.Driver.driverId)}')">
    <span class="p-num">${esc(d.Driver.permanentNumber || '')}</span>
    ${img}
    ${d.position ? `<div class="p-pos">${esc(d.positionText)}</div>` : ''}
    <div class="p-text"><div class="p-team">${natFlag(d.Driver.nationality)} ${esc(team?.name || '')}</div>
      <div class="p-first">${esc(d.Driver.givenName)}</div><div class="p-last">${esc(d.Driver.familyName)}</div>
      <div class="p-pts"><b>${esc(d.points)}</b> Punkte · <b>${esc(d.wins)}</b> Siege${sub}</div></div></div>`;
}
function avatar(driver, color) {
  const p = photo(driver);
  const ini = (driver.code || driver.familyName.slice(0, 3)).toUpperCase();
  const img = p ? photoImg(p, 'onload="this.previousElementSibling.hidden=true" onerror="photoFail(this)"') : '';
  // Initialen weiß oder dunkel, je nachdem, was auf dem Grund mehr Kontrast hat. Ein neutraler Grund
  // (var(--panel2)) ist im hellen Thema fast weiß – dort braucht es die Textfarbe des Themas
  const l = luminance(color);
  const fg = String(color).startsWith('var(') ? 'var(--text)'
    : l != null && (l + 0.05) / 0.058 > 1.05 / (l + 0.05) ? '#0e1626' : '#fff';
  return `<div class="avatar" style="background:${color};color:${fg}"><span>${esc(ini)}</span>${img}</div>`;
}

// ---------------------------------------------------------------- Gerüst: Thema und Navigation
// Das Thema setzt schon das Skript im <head>, damit beim Laden nichts
// aufblitzt. Hier nur Umschalten und Merken. localStorage kann gesperrt sein (privates Fenster).
const recall = key => { try { return localStorage.getItem(key); } catch { return null; } };
const remember = (key, value) => {
  try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch {}
};
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  // Das Symbol zeigt, wohin der Knopf wechselt
  $('#theme use').setAttribute('href', theme === 'dark' ? '#i-sun' : '#i-moon');
}
setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
$('#theme').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(next);
  remember('f1:theme', next);
  // Teamfarben in Diagrammen wählt ink() beim Zeichnen – deshalb die Seite neu aufbauen
  render();
};
// Am schmalen Bildschirm ist die Navigation eine Schublade; die Grenze steht nur im Stylesheet
const isDrawer = () => getComputedStyle($('#nav')).position === 'fixed';
function syncToggle() { $('#side-toggle').setAttribute('aria-expanded', String(document.body.classList.contains('nav-open'))); }
function closeDrawer() { document.body.classList.remove('nav-open'); syncToggle(); }
$('#side-toggle').onclick = () => { document.body.classList.toggle('nav-open'); syncToggle(); };
$('#scrim').onclick = closeDrawer;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
// Auch ein Klick auf die schon offene Seite schließt – der löst kein hashchange und damit kein render() aus
$('#nav').addEventListener('click', e => { if (e.target.closest('a')) closeDrawer(); });
// Wird das Fenster breit, darf kein nav-open zurückbleiben – sonst öffnete sich die Schublade beim Verkleinern von selbst
addEventListener('resize', () => { if (!isDrawer()) closeDrawer(); });
syncToggle();
// Zweite Zeile unter der Kopfleiste: die Seiten des offenen Bereichs
function syncNav() {
  const group = $(`#nav .nav-group a[data-r="${state.route}"]`)?.closest('.nav-group');
  $$('#nav .nav-group').forEach(g => g.classList.toggle('active', g === group));
  $('#subnav').innerHTML = group ? $$('a[data-r]', group).map(a => `<a href="${a.getAttribute('href')}" class="${a.dataset.r === state.route ? 'active' : ''}">${a.innerHTML}</a>`).join('') : '';
}

// ---------------------------------------------------------------- Zustand & Routing
const state = {
  // Die Wahl gilt nur für diesen Besuch, sonst bliebe die App im neuen Jahr auf der alten Saison stehen
  season: (() => { try { return sessionStorage.getItem('f1:season'); } catch { return null; } })() || HOME_SEASON,
  route: 'overview',
  params: [],
  timers: [],
  cleanup: [],
};

function clearTimers() {
  state.timers.forEach(clearInterval); state.timers = [];
  state.cleanup.forEach(f => f()); state.cleanup = [];
}
function loading(text = 'Lade Daten …') { return `<div class="loading">${esc(text)}</div>`; }
function errorBox(err) {
  const live = err?.status === 401;
  // Direkt als Datei geöffnet weist Jolpica den Browser ab (Herkunft „null")
  if (location.protocol === 'file:') return '<div class="note">Als Datei geöffnet bekommt die App keine Daten. Öffne sie über <a href="http://192.168.178.72:8790/">den N100</a> oder <a href="https://mrvulo.github.io/f1-hub/">die Online-Fassung</a>.</div>';
  const msg = err?.status === 429 ? 'Die freie Datenquelle ist gerade ausgelastet. Bitte in einer Minute noch einmal versuchen.' : live
    ? 'OpenF1 ist gerade nicht frei abrufbar. Meist läuft eine Session live, dann gibt es die Daten nur für zahlende Nutzer. Nach Session-Ende ist alles wieder kostenlos verfügbar.'
    : `Daten konnten nicht geladen werden (${esc(err?.message || err)}). Internetverbindung prüfen oder später erneut versuchen.`;
  return `<div class="${live ? 'note' : 'error'}">${msg}</div>`;
}

const views = {};
async function render() {
  const [route, ...params] = (location.hash.replace(/^#\/?/, '') || 'overview').split('/');
  state.route = Object.hasOwn(views, route) ? route : 'overview';
  document.body.classList.toggle('wide', state.route === 'replay' || state.route === 'live');
  state.params = params;
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.r === state.route));
  syncNav();
  document.title = `${$(`#nav a[data-r="${state.route}"] span`)?.textContent || 'Übersicht'} · F1 Hub`;
  document.body.classList.remove('nav-open');
  document.body.dataset.page = state.route;
  // Neue Seite beginnt oben; ein bloßes Auffrischen (Thema, News) lässt die Stelle stehen
  if (render.page !== location.hash) { render.page = location.hash; scrollTo(0, 0); }
  clearTimers();
  const view = $('#view');
  const token = Symbol();
  render.token = token;
  view.innerHTML = loading();
  try {
    const html = await views[state.route](...params);
    if (render.token !== token) return;
    view.innerHTML = html;
    views[state.route].after?.(view, ...params);
  } catch (err) {
    console.error(err);
    if (render.token === token) view.innerHTML = errorBox(err);
  }
}
const stale = token => render.token !== token;

// ---------------------------------------------------------------- Gemeinsame Datenabfragen
// Haltbarkeit nach der abgefragten Saison, nicht nach der gerade gewählten
const histCircuit = (H, id) => { const c = H.c[id]; return { circuitId: id, circuitName: c[0], url: c[5] ? 'https://en.wikipedia.org/wiki/' + c[5] : '', Location: { locality: c[1], country: c[2], lat: c[3], long: c[4] } }; };
// Rennen einer abgeschlossenen Saison samt Sieger
const histRaces = (H, y) => (H.r[y] || []).map(([d, name, circuit, sprint, drv, team], i) => ({
  season: String(y), round: String(i + 1), raceName: name.replace('~', ' Grand Prix'), date: `${y}-${d}`, Circuit: histCircuit(H, circuit), ...(sprint ? { Sprint: { date: `${y}-${d}` } } : {}),
  Results: [{ position: '1', positionText: '1', points: '', status: 'Finished', Driver: histDriver(H, drv), Constructor: histTeam(H, team) }],
}));
const schedule = async season => +season <= HISTORY_LAST ? histRaces(await loadHistory(), season) : erg(`/${season}.json?limit=100`, ttlFor(season)).then(md => md.RaceTable.Races.length || +season < NOW_YEAR ? md.RaceTable.Races : of1Schedule(season));
// Jolpica trägt die neue Saison erst kurz vor dem Start ein, OpenF1 kennt die Termine schon im Winter
async function of1Schedule(season) {
  try {
    const [meetings, sessions] = await Promise.all([of1(`/meetings?year=${season}`, DAY), of1(`/sessions?year=${season}`, DAY)]);
    const KEYS = { 'Practice 1': 'FirstPractice', 'Practice 2': 'SecondPractice', 'Practice 3': 'ThirdPractice', 'Sprint Qualifying': 'SprintQualifying', Sprint: 'Sprint', Qualifying: 'Qualifying' };
    return meetings.filter(m => !m.is_cancelled && !/testing/i.test(m.meeting_name)).sort((a, b) => a.date_start.localeCompare(b.date_start)).map((m, i) => {
      const at = d => { const s = new Date(d).toISOString(); return { date: s.slice(0, 10), time: s.slice(11, 19) + 'Z' }; };
      const own = sessions.filter(x => x.meeting_key === m.meeting_key), race = own.find(x => x.session_name === 'Race');
      const out = { season: String(season), round: String(i + 1), raceName: m.meeting_name, ...at(race?.date_start || m.date_end),
        Circuit: { circuitId: TRACKS[m.circuit_key]?.id || '', circuitName: m.circuit_short_name, Location: { locality: m.location, country: m.country_name } } };
      for (const x of own) if (KEYS[x.session_name]) out[KEYS[x.session_name]] = at(x.date_start);
      return out;
    });
  } catch { return []; }
}
// history.js erst laden, wenn sie gebraucht wird; die Adresse samt Versionsmarke steht in index.html
let historyReady = null;
const loadHistory = () => (historyReady ||= new Promise((ok, fail) => {
  const el = document.createElement('script');
  el.src = $('#history-src').getAttribute('href');
  el.onload = () => ok(HISTORY);
  el.onerror = () => { historyReady = null; el.remove(); fail(new Error('Karrieredaten fehlen')); };
  document.head.append(el);
}));
// Einträge aus history.js in der Form, die auch Jolpica liefert – so merkt der Rest der App keinen Unterschied
const histDriver = (H, id) => { const d = H.d[id]; return d && { driverId: id, givenName: d[0], familyName: d[1], nationality: d[2], dateOfBirth: d[3], url: d[4] ? 'https://en.wikipedia.org/wiki/' + encodeURIComponent(d[4].replace(/ /g, '_')) : '', permanentNumber: d[6], code: d[8] }; };
const histTeam = (H, id) => { const t = H.t[id]; return { constructorId: id, name: TEAM_NAMES[id] || t?.[0] || id, nationality: t?.[1] || '' }; };
// Teams eines Fahrers stehen in der Reihenfolge ihres letzten Rennens: das letzte ist sein Team, die
// anderen waren Aushilfen (Lawson fuhr 2026 drei Rennen für Red Bull)
const mainTeam = d => d?.Constructors.at(-1);
const teamText = d => esc(mainTeam(d)?.name || '') + (d.Constructors.length > 1 ? ` <span class="muted small">(auch ${d.Constructors.slice(0, -1).map(c => esc(c.name)).join(', ')})</span>` : '');
const histDrivers = (H, y) => (H.y[y]?.[0] || '').split(' ').filter(Boolean).map(x => {
  const [id, teams, pos = '', wins, pts] = x.split(':');
  return { position: pos, positionText: pos || '–', wins: wins || '0', points: pts || '0', Driver: histDriver(H, id), Constructors: teams.split('+').filter(Boolean).map(t => histTeam(H, t)) };
});
// Alle, die in einer Saison angetreten sind – auch ohne WM-Platz
const seasonField = async season => (+season <= HISTORY_LAST ? histDrivers(await loadHistory(), season) : driverStandings(season));
const driverStandings = async season => +season <= HISTORY_LAST ? histDrivers(await loadHistory(), season).filter(d => d.position) : erg(`/${season}/driverstandings.json?limit=100`, ttlFor(season))
  .then(async md => {
    const ds = md.StandingsTable.StandingsLists[0]?.DriverStandings || [];
    if (ds.some(d => d.Constructors.length > 1)) {
      const last = await erg(`/${season}/last/results.json?limit=100`, ttlFor(season)).catch(() => null);
      const now = Object.fromEntries((last?.RaceTable.Races[0]?.Results || []).map(r => [r.Driver.driverId, r.Constructor.constructorId]));
      for (const d of ds) d.Constructors.sort((a, b) => (a.constructorId === now[d.Driver.driverId]) - (b.constructorId === now[d.Driver.driverId]));
    }
    return ds;
  });
const teamStandings = async season => +season <= HISTORY_LAST ? ((await loadHistory()).y[season]?.[1] || '').split(' ').filter(Boolean).map(x => {
  const [id, pos = '', wins, pts] = x.split(':');
  return { position: pos, positionText: pos || '–', wins: wins || '0', points: pts || '0', Constructor: histTeam(HISTORY, id) };
}) : erg(`/${season}/constructorstandings.json?limit=100`, ttlFor(season))
  .then(md => md.StandingsTable.StandingsLists[0]?.ConstructorStandings || []);
const winners = async season => +season <= HISTORY_LAST ? histRaces(await loadHistory(), season) : erg(`/${season}/results/1.json?limit=100`, ttlFor(season)).then(md => md.RaceTable.Races);

function nextRace(races) {
  const now = Date.now();
  return races.find(r => +raceDate(r) + SESSION_LEN.Race > now) || null;
}

// ---------------------------------------------------------------- Vorläufige Ergebnisse
// Jolpica trägt Rennen oft erst Stunden später ein – bis dahin kommt das Ergebnis aus OpenF1
const fmtDuration = sec => {
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, x = (sec % 60).toFixed(3).padStart(6, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
const provCache = {};
function provisionalResults(season) {
  if (+season < 2023) return Promise.resolve([]);
  return (provCache[season] ||= (async () => {
    const now = Date.now();
    const races = (await schedule(season)).filter(r => +raceDate(r) + 3 * HOUR < now && now - raceDate(r) < 14 * DAY);
    if (!races.length) return [];
    const have = new Set((await winners(season).catch(() => [])).map(r => r.round));
    const missing = races.filter(r => !have.has(r.round));
    if (!missing.length) return [];
    const [sessions, ds] = await Promise.all([of1(`/sessions?year=${season}&session_type=Race`, 30 * MIN), driverStandings(season)]);
    const byCode = Object.fromEntries(ds.map(d => [d.Driver.code, d]));
    const out = [];
    for (const race of missing) {
      const sess = sessions.find(x => x.session_name === 'Race' && x.date_start?.slice(0, 10) === race.date);
      if (!sess) continue;
      const [res, drivers] = await Promise.all([of1(`/session_result?session_key=${sess.session_key}`, 15 * MIN), of1(`/drivers?session_key=${sess.session_key}`, DAY)]);
      if (!res.length) continue;
      const byNum = Object.fromEntries(drivers.map(d => [d.driver_number, d]));
      const leaderLaps = Math.max(...res.map(r => r.number_of_laps || 0));
      const sorted = [...res].sort((a, b) => (a.position ?? 99) - (b.position ?? 99) || (b.number_of_laps || 0) - (a.number_of_laps || 0));
      const Results = sorted.map((r, i) => {
        const d = byNum[r.driver_number] || {};
        const st = byCode[d.name_acronym];
        const out = r.dsq ? 'Disqualified' : r.dns ? 'Did not start' : r.dnf ? 'Retired' : null;
        const gap = Array.isArray(r.gap_to_leader) ? r.gap_to_leader.at(-1) : r.gap_to_leader;
        const down = leaderLaps - (r.number_of_laps || 0);
        let status = out || 'Finished', Time;
        if (!out) {
          if (r.position === 1 && r.duration) Time = { time: fmtDuration(r.duration) };
          else if (down > 0) status = `+${down} Lap${down > 1 ? 's' : ''}`;
          else if (typeof gap === 'number') Time = { time: '+' + gap.toFixed(3) };
        }
        const pos = String(r.position ?? i + 1);
        return {
          number: String(r.driver_number), position: pos, positionText: out && r.position == null ? (r.dsq ? 'D' : r.dns ? 'W' : 'R') : pos,
          points: String(r.points ?? 0), grid: null, laps: String(r.number_of_laps ?? ''), status, Time,
          Driver: st?.Driver || { driverId: '', code: d.name_acronym, givenName: d.first_name || '', familyName: d.last_name || '', nationality: '' },
          Constructor: st?.Constructors.at(-1) || { constructorId: '', name: d.team_name || '' },
        };
      });
      out.push({ ...race, provisional: true, Results });
    }
    return out;
  })().catch(() => []));
}
const provNote = '<p class="note small">Vorläufiges Ergebnis aus dem offiziellen Timing (OpenF1). Die Datenbank (Jolpica) hat das Rennen noch nicht eingetragen – WM-Stände und Startplätze folgen, sobald das passiert.</p>';

// ---------------------------------------------------------------- Übersicht
views.overview = async () => {
  const s = state.season;
  const [races, ds, cs, done] = await Promise.all([schedule(s), driverStandings(s), teamStandings(s), winners(s).catch(() => [])]);
  let next = nextRace(races), ahead = null;
  // Winterpause: Countdown zum Auftakt der nächsten Saison
  if (!next && races.length && +s >= NOW_YEAR - 1) {
    const n = nextRace(await schedule(+s + 1).catch(() => []));
    if (n?.round === '1') ahead = next = n;
  }
  let last = null;
  // Das volle Ergebnis braucht eine Abfrage; antwortet die Datenbank nicht zügig, reicht der Sieger
  if (done.length) last = await Promise.race([erg(`/${s}/last/results.json`).then(md => md.RaceTable.Races[0]).catch(() => null), sleep(2500)]) || done.at(-1);
  const prov = (await provisionalResults(s)).at(-1);
  if (prov && (!last || +prov.round > +last.round)) last = prov;
  const run = Math.max(done.length, +last?.round || 0), over = races.length > 0 && !nextRace(races);
  const lead = ds[0];

  const loc = next?.Circuit.Location;
  const hero = next ? `<section class="stage">
      <div class="stage-track">${trackMini(next.Circuit.circuitId, 'track-hero')}</div>
      <div class="stage-in">
        <div class="kicker">${ahead ? `Saisonauftakt ${esc(next.season)}` : `Runde ${next.round} von ${races.length} · ${+raceDate(next) <= Date.now() ? 'Läuft gerade' : 'Nächstes Rennen'}`}</div>
        <h1>${esc(next.raceName.replace(/ Grand Prix$/, ''))}<small>${/ Grand Prix$/.test(next.raceName) ? 'Grand Prix' : ''}</small></h1>
        <div class="stage-loc">${countryFlag(loc.country)} <a href="#/circuits/${esc(next.Circuit.circuitId)}">${esc(next.Circuit.circuitName)} · ${esc(loc.locality)}</a></div>
        <div id="cd-label" class="stage-label"></div>
        <div class="countdown" id="countdown"></div>
      </div>
      <ul class="sessions" id="sessions">${sessionsOf(next).map(x => `<li data-start="${+x.start}" data-end="${+x.end}"><span>${x.name}</span><span>${fmtDT.format(x.start)}</span></li>`).join('')}</ul>
    </section>` : `<section class="stage"><div class="stage-in"><div class="kicker">Formel 1</div><h1>Saison ${esc(s)}</h1>${over ? '' : '<p class="muted">Noch keine Rennen gefahren.</p>'}</div></section>`;

  const w = last?.Results?.[0];
  const head = (title, href, more) => `<div class="sec-head"><h2>${title}</h2>${href ? `<a href="${href}">${more} →</a>` : ''}</div>`;
  const top3 = lead ? `${head(over ? `Die Besten der Saison ${esc(s)}` : 'Die Spitze der WM', '#/drivers', 'Alle Fahrer')}
    <div class="posters trio">${ds.slice(0, 3).map((d, i) => poster(d, { big: true, sub: i ? ` · <span class="p-gap">−${+lead.points - +d.points}</span>` : over ? ' · Weltmeister' : '' })).join('')}</div>` : '';

  const podium = w ? `<div class="card lastrace">
      <div class="lr-head"><div><div class="kicker">${last.provisional ? 'Vorläufiges Ergebnis' : 'Letztes Rennen'}</div><h2>${esc(last.raceName)}</h2></div>
        <div class="lr-btn">${+s >= 2023 ? `<a class="btn primary" href="#/replay/${esc(last.date)}">▶ Ganzes Rennen</a>` : ''}<a class="btn" href="#/results/${last.round}">Ergebnis</a></div></div>
      <div id="home-map" class="home-map">${trackMini(last.Circuit.circuitId, 'track-hero')}</div>
      <div class="lr-pod">${last.Results.slice(0, 3).map((r, i) => `<div onclick="showDriver('${esc(r.Driver.driverId)}')" style="--c:${teamColor(r.Constructor.constructorId)}"><b>${i + 1}</b><span>${esc(r.Driver.familyName)}</span><em>${esc(r.Time?.time || r.status)}</em></div>`).join('')}</div></div>` : '';
  views.overview.last = w && +s >= 2023 ? last : null;

  const line = (pos, name, pts, max, col, click) => `<div class="rank" style="--c:${col};--w:${(+pts / (max || 1)) * 100}%" onclick="${click}"><b>${esc(pos)}</b><span>${name}</span><em>${esc(pts)}</em></div>`;
  const tables = ds.length ? `<div class="ranks">
      <div>${head('Fahrer-WM', '#/standings', 'Alle')}${ds.slice(0, 10).map(d => line(d.positionText, driverName(d.Driver), d.points, +ds[0].points, teamColor(d.Constructors.at(-1)?.constructorId), `showDriver('${esc(d.Driver.driverId)}')`)).join('')}</div>
      ${cs.length ? `<div>${head('Team-WM', '#/teamstandings', 'Alle')}${cs.slice(0, 10).map(c => line(c.positionText, `<b>${esc(c.Constructor.name)}</b>`, c.points, +cs[0].points, teamColor(c.Constructor.constructorId), `showTeam('${esc(c.Constructor.constructorId)}')`)).join('')}</div>` : ''}</div>` : '';
  const progress = races.length ? `<div class="season-bar" title="${run} von ${races.length} Rennen gefahren">${races.map((r, i) => `<i class="${i < run ? 'on' : ''}"></i>`).join('')}<span>${run} / ${races.length} Rennen</span></div>` : '';
  return `${hero}${progress}${top3}<div class="duo">${podium}<div id="home-news"></div></div>${tables}`;
};
views.overview.after = () => {
  if (views.overview.last) homeMap(views.overview.last);
  const list = $('#sessions');
  if (!list) return;
  const tick = () => {
    const now = Date.now();
    const items = $$('li', list);
    let target = null;
    for (const li of items) {
      const st = +li.dataset.start, en = +li.dataset.end;
      li.className = now > en ? 'done' : now >= st ? 'live' : '';
      if (now >= st && now <= en && !li.querySelector('.live-dot')) li.firstElementChild.insertAdjacentHTML('afterbegin', '<span class="live-dot"></span>');
      if (!target && now < st) { target = li; li.className = 'next'; }
    }
    const live = items.find(li => li.className === 'live');
    const cd = $('#countdown'), label = $('#cd-label');
    if (!cd) return;
    if (live) {
      label.innerHTML = `<span class="live-dot"></span>${esc(live.firstElementChild.textContent)} läuft gerade`;
      cd.innerHTML = '';
      if (!target) return;
    }
    if (!target) { cd.innerHTML = ''; label.textContent = 'Wochenende beendet'; return; }
    let diff = Math.max(0, +target.dataset.start - now) / 1000;
    const d = Math.floor(diff / 86400); diff -= d * 86400;
    const h = Math.floor(diff / 3600); diff -= h * 3600;
    const m = Math.floor(diff / 60), s = Math.floor(diff - m * 60);
    if (!live) label.textContent = `Countdown bis ${target.firstElementChild.textContent}`;
    cd.innerHTML = [[d, 'Tage'], [h, 'Std'], [m, 'Min'], [s, 'Sek']].map(([v, u]) => `<div><b>${String(v).padStart(2, '0')}</b><span>${u}</span></div>`).join('');
  };
  tick();
  state.timers.push(setInterval(tick, 1000));
};

// ---------------------------------------------------------------- Kalender
views.calendar = async () => {
  const s = state.season;
  const [races, jw, prov] = await Promise.all([schedule(s), winners(s).catch(() => []), provisionalResults(s)]);
  const wins = [...jw, ...prov];
  const winBy = Object.fromEntries(wins.map(r => [r.round, { ...r.Results[0], provisional: r.provisional }]));
  const next = nextRace(races);
  const cards = races.map(r => {
    const sess = sessionsOf(r);
    const w = winBy[r.round];
    const isNext = next && next.round === r.round;
    const sprint = r.Sprint ? '<span class="badge sprint">Sprint</span> ' : '';
    const status = w
      ? `<div class="winner">🏆 ${natFlag(w.Driver.nationality)} ${driverName(w.Driver)} <span class="muted small">· ${esc(w.Constructor.name)}</span>${w.provisional ? ' <span class="badge">vorläufig</span>' : ''}</div>`
      : isNext ? `<div class="winner"><span class="badge red">Nächstes Rennen</span></div>` : '';
    const href = w ? `#/results/${r.round}` : `#/circuits/${r.Circuit.circuitId}`;
    return `<a class="card click race-card ${isNext ? 'next' : w ? 'past' : ''}" href="${href}" style="text-decoration:none">
      ${trackMini(r.Circuit.circuitId)}<div class="round">${r.round}</div>
      <div class="date">${fmtD.format(sess[0].start) === fmtD.format(raceDate(r)) || +s <= HISTORY_LAST ? fmtD.format(raceDate(r)) : `${fmtD.format(sess[0].start)} – ${fmtD.format(raceDate(r))}`}</div>
      <h3 style="margin-top:4px">${countryFlag(r.Circuit.Location.country)} ${esc(r.raceName)}</h3>
      <div class="small muted">${sprint}${esc(r.Circuit.circuitName)}</div>${status}</a>`;
  }).join('');
  return `<h1>Rennkalender ${esc(s)}</h1><p class="sub">${races.length} Rennen · Zeiten in deiner Ortszeit · Klick öffnet Ergebnis bzw. Strecke</p>
    <div class="grid g3">${cards || '<p class="muted">Für diese Saison gibt es noch keinen Kalender.</p>'}</div>`;
};

// ---------------------------------------------------------------- WM-Stände + Verlauf
async function pointsProgression(season) {
  const [results, sprints] = await Promise.all([
    ergRaces(`/${season}/results.json`),
    ergRaces(`/${season}/sprint.json`).catch(() => []),
  ]);
  const rounds = results.map(r => r.round);
  const sprintBy = Object.fromEntries(sprints.map(r => [r.round, r.SprintResults || []]));
  const drv = {}, team = {};
  results.forEach((race, i) => {
    const add = (map, id, info, pts) => {
      map[id] ||= { info, pts: new Array(rounds.length).fill(0) };
      map[id].pts[i] += pts;
    };
    for (const res of [...race.Results, ...(sprintBy[race.round] || [])]) {
      add(drv, res.Driver.driverId, res, +res.points);
      add(team, res.Constructor.constructorId, res, +res.points);
    }
  });
  const cum = arr => arr.reduce((a, v, i) => (a.push((a[i - 1] || 0) + v), a), []);
  for (const m of [drv, team]) for (const k in m) m[k].cum = cum(m[k].pts);
  return { rounds, races: results, drv, team };
}

function lineChart({ series, xLabels, yMin, yMax, invert = false, height = 340, yTicks = 5, yFmt = v => v, xEvery = 1 }) {
  const W = 1000, H = height, L = 46, R = 90, T = 12, B = 30;
  const xs = Math.max(1, xLabels.length - 1);
  const X = i => L + (i / xs) * (W - L - R);
  const Y = v => {
    const f = (v - yMin) / (yMax - yMin || 1);
    return invert ? T + f * (H - T - B) : H - B - f * (H - T - B);
  };
  let g = '';
  for (let k = 0; k <= yTicks; k++) {
    const v = yMin + (k / yTicks) * (yMax - yMin);
    g += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${yFmt(v)}</text>`;
  }
  xLabels.forEach((l, i) => { if (i % xEvery === 0 || i === xLabels.length - 1) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`; });
  const lines = series.map(s => {
    const pts = s.points.filter(p => p && p[1] != null && isFinite(p[1]));
    if (!pts.length) return '';
    const d = pts.map(([x, y], j) => `${j ? 'L' : 'M'}${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join('');
    const lastP = pts.at(-1);
    const dots = pts.length <= 40 ? pts.map(([x, y]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="3" fill="${s.color}"><title>${esc(s.name)} · ${esc(xLabels[x])}: ${esc(yFmt(y, true))}</title></circle>`).join('') : '';
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2" ${s.dash ? 'stroke-dasharray="6 4"' : ''} stroke-linejoin="round"><title>${esc(s.name)}</title></path>${dots}
      <text x="${X(lastP[0]) + 6}" y="${Y(lastP[1]) + 4}" class="tc" style="--tc:${s.color};font-weight:700">${esc(s.label || s.name)}</text>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${g}${lines}</svg>`;
}

// Teamkollegen bekommen die gleiche Farbe, der zweite Fahrer gestrichelt
function colorize(items, teamOf) {
  const seen = {};
  return items.map(it => {
    const t = teamOf(it);
    seen[t] = (seen[t] || 0) + 1;
    return { ...it, color: teamColor(t), dash: seen[t] > 1 };
  });
}

views.standings = async () => {
  const s = state.season;
  const ds = await driverStandings(s);
  if (!ds.length) return `<h1>Fahrer-WM ${esc(s)}</h1><p class="muted">Noch keine Wertung vorhanden.</p>`;
  const max = +ds[0].points || 1;
  const rows = ds.map((d, i) => {
    const team = d.Constructors.at(-1);
    const col = teamColor(team?.constructorId);
    const gap = i ? `-${+ds[0].points - +d.points}` : '';
    return `<tr class="click" onclick="showDriver('${esc(d.Driver.driverId)}')">
      <td class="pos">${esc(d.positionText)}</td>
      <td><span class="drv"><span class="teambar" style="background:${col}"></span>${natFlag(d.Driver.nationality)} ${driverName(d.Driver)}</span></td>
      <td class="muted">${esc(mainTeam(d)?.name || '')}</td>
      <td class="num">${esc(d.wins)}</td>
      <td style="width:22%"><div class="bar"><i style="width:${(+d.points / max) * 100}%;background:${col}"></i></div></td>
      <td class="num"><b>${esc(d.points)}</b></td><td class="num muted">${gap}</td></tr>`;
  }).join('');
  return `<h1>Fahrer-Weltmeisterschaft ${esc(s)}</h1><p class="sub">Klick auf einen Fahrer zeigt Karriere-Statistiken</p>
    <div class="card table-wrap"><table><thead><tr><th>Pos</th><th>Fahrer</th><th>Team</th><th class="num">Siege</th><th></th><th class="num">Punkte</th><th class="num">Rückstand</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="card section"><h2>WM-Verlauf (Top 10)</h2><div id="prog">${loading('Berechne Punkteverlauf …')}</div></div>`;
};
views.standings.after = async () => {
  const token = render.token;
  try {
    const [p, ds] = await Promise.all([pointsProgression(state.season), driverStandings(state.season)]);
    if (stale(token)) return;
    const top = ds.slice(0, 10).map(d => d.Driver.driverId).filter(id => p.drv[id]);
    const series = colorize(top.map(id => {
      const x = p.drv[id];
      return { name: `${x.info.Driver.givenName} ${x.info.Driver.familyName}`, label: x.info.Driver.code || x.info.Driver.familyName, points: x.cum.map((v, i) => [i, v]), team: x.info.Constructor.constructorId };
    }), s => s.team);
    const yMax = Math.max(10, ...series.map(s => s.points.at(-1)?.[1] || 0));
    $('#prog').innerHTML = lineChart({ series, xLabels: p.races.map(r => 'R' + r.round), yMin: 0, yMax: Math.ceil(yMax / 50) * 50, xEvery: p.races.length > 14 ? 2 : 1 });
  } catch (e) { if (!stale(token)) $('#prog').innerHTML = errorBox(e); }
};

views.teamstandings = async () => {
  const s = state.season;
  const [cs, ds] = await Promise.all([teamStandings(s), driverStandings(s)]);
  if (!cs.length) return `<h1>Team-WM ${esc(s)}</h1><p class="muted">Für diese Saison gibt es keine Konstrukteurswertung (erst ab 1958).</p>`;
  const max = +cs[0].points || 1;
  const rows = cs.map((c, i) => {
    const col = teamColor(c.Constructor.constructorId);
    const drivers = ds.filter(d => mainTeam(d)?.constructorId === c.Constructor.constructorId).map(d => esc(d.Driver.familyName)).join(', ');
    return `<tr class="click" onclick="showTeam('${esc(c.Constructor.constructorId)}')">
      <td class="pos">${esc(c.positionText)}</td>
      <td><span class="teambar" style="background:${col}"></span>${natFlag(c.Constructor.nationality)} <b>${esc(c.Constructor.name)}</b></td>
      <td class="muted">${drivers}</td><td class="num">${esc(c.wins)}</td>
      <td style="width:22%"><div class="bar"><i style="width:${(+c.points / max) * 100}%;background:${col}"></i></div></td>
      <td class="num"><b>${esc(c.points)}</b></td><td class="num muted">${i ? '-' + (+cs[0].points - +c.points) : ''}</td></tr>`;
  }).join('');
  return `<h1>Konstrukteurs-Weltmeisterschaft ${esc(s)}</h1><p class="sub">Klick auf ein Team zeigt die Team-Historie</p>
    <div class="card table-wrap"><table><thead><tr><th>Pos</th><th>Team</th><th>Fahrer</th><th class="num">Siege</th><th></th><th class="num">Punkte</th><th class="num">Rückstand</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="card section"><h2>WM-Verlauf</h2><div id="prog">${loading('Berechne Punkteverlauf …')}</div></div>`;
};
views.teamstandings.after = async () => {
  const token = render.token;
  try {
    const [p, cs] = await Promise.all([pointsProgression(state.season), teamStandings(state.season)]);
    if (stale(token)) return;
    const series = cs.map(c => c.Constructor.constructorId).filter(id => p.team[id]).map(id => {
      const x = p.team[id];
      return { name: x.info.Constructor.name, points: x.cum.map((v, i) => [i, v]), color: teamColor(id) };
    });
    const yMax = Math.max(10, ...series.map(s => s.points.at(-1)?.[1] || 0));
    $('#prog').innerHTML = lineChart({ series, xLabels: p.races.map(r => 'R' + r.round), yMin: 0, yMax: Math.ceil(yMax / 50) * 50, xEvery: p.races.length > 14 ? 2 : 1 });
  } catch (e) { if (!stale(token)) $('#prog').innerHTML = errorBox(e); }
};

// ---------------------------------------------------------------- Ergebnisse
views.results = async (round, tab = 'race') => {
  const s = state.season;
  const [races, jw, prov] = await Promise.all([schedule(s), winners(s).catch(() => []), provisionalResults(s)]);
  const wins = [...jw, ...prov].sort((a, b) => a.round - b.round);
  const done = new Set(wins.map(r => r.round));
  if (!wins.length) return `<h1>Ergebnisse ${esc(s)}</h1><p class="muted">Noch keine Rennergebnisse vorhanden.</p>`;
  round = round && races.some(r => r.round === round) ? round : wins.at(-1).round;
  const race = races.find(r => r.round === round);
  const opts = races.filter(r => done.has(r.round)).map(r => `<option value="${r.round}" ${r.round === round ? 'selected' : ''}>R${r.round} · ${esc(r.raceName)}</option>`).join('');
  const tabs = [['race', 'Rennen'], ['quali', 'Qualifying'], ...(race.Sprint ? [['sprint', 'Sprint']] : []), ['pits', 'Boxenstopps'], ['laps', 'Positionsverlauf']];
  return `<h1>${countryFlag(race.Circuit.Location.country)} ${esc(race.raceName)} ${esc(s)}</h1>
    <p class="sub">${esc(race.Circuit.circuitName)} · ${fmtDY.format(raceDate(race))}</p>
    <div class="toolbar"><select id="round-sel">${opts}</select>
      <div class="tabs" style="margin:0">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div>${+s >= 2023 ? `<a class="btn primary" href="#/replay/${esc(race.date)}">▶ Wiederholung mit Karte</a>` : ''}</div>
    <div class="card" id="res-body">${loading()}</div>`;
};
views.results.after = async (view, round, tab = 'race') => {
  const sel = $('#round-sel');
  if (!sel) return;
  round = sel.value;
  sel.onchange = () => (location.hash = `#/results/${sel.value}/${tab}`);
  $$('.tabs button', view).forEach(b => (b.onclick = () => (location.hash = `#/results/${round}/${b.dataset.tab}`)));
  const token = render.token;
  const body = $('#res-body');
  try {
    const html = await resultTabs[tab]?.(state.season, round) ?? '';
    if (!stale(token)) body.innerHTML = html;
  } catch (e) { if (!stale(token)) body.innerHTML = errorBox(e); }
};

function timeOrStatus(r) {
  if (r.Time?.time) return esc(r.Time.time);
  if (/^\+\d+ Laps?$/.test(r.status) || r.status === 'Lapped') return esc(r.status.replace('Laps', 'Runden').replace('Lap', 'Runde'));
  return `<span class="muted">${esc(r.status)}</span>`;
}
function resultTable(results, sprint = false) {
  const fastest = results.find(r => r.FastestLap?.rank === '1');
  const rows = results.map(r => {
    const grid = +r.grid, pos = +r.position;
    const delta = grid > 0 && r.positionText.match(/^\d+$/) ? grid - pos : 0;
    const dTxt = delta > 0 ? `<span class="gain">▲${delta}</span>` : delta < 0 ? `<span class="loss">▼${-delta}</span>` : '';
    const col = teamColor(r.Constructor.constructorId);
    return `<tr class="click" onclick="showDriver('${esc(r.Driver.driverId)}')">
      <td class="pos">${esc(r.positionText)}</td><td class="muted">${esc(r.number)}</td>
      <td><span class="teambar" style="background:${col}"></span>${natFlag(r.Driver.nationality)} ${driverName(r.Driver)} ${r === fastest ? '<span class="fl" title="Schnellste Runde">⏱ SR</span>' : ''}</td>
      <td class="muted">${esc(r.Constructor.name)}</td>
      <td class="num">${r.grid == null ? '–' : grid || 'Box'} ${dTxt}</td><td class="num">${esc(r.laps)}</td>
      <td>${timeOrStatus(r)}</td>
      <td class="muted small">${r.FastestLap?.Time?.time ? esc(r.FastestLap.Time.time) : ''}</td>
      <td class="num"><b>${+r.points ? esc(r.points) : ''}</b></td></tr>`;
  }).join('');
  return `<div class="table-wrap"><table><thead><tr><th>Pos</th><th>#</th><th>Fahrer</th><th>Team</th><th class="num">Start</th><th class="num">Runden</th><th>Zeit / Status</th><th>Beste Runde</th><th class="num">Punkte</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${fastest ? `<p class="small muted" style="margin:10px 0 0">Schnellste Runde: ${driverName(fastest.Driver)} – ${esc(fastest.FastestLap.Time.time)} (Runde ${esc(fastest.FastestLap.lap)})</p>` : ''}`;
}

const resultTabs = {
  async race(s, round) {
    const race = (await ergRaces(`/${s}/${round}/results.json`))[0] || (await provisionalResults(s)).find(r => r.round === round);
    if (!race) return '<p class="muted">Keine Daten.</p>';
    return (race.provisional ? provNote : '') + resultTable(race.Results);
  },
  async sprint(s, round) {
    const race = (await ergRaces(`/${s}/${round}/sprint.json`))[0];
    return race ? resultTable(race.SprintResults, true) : '<p class="muted">Kein Sprint an diesem Wochenende.</p>';
  },
  async quali(s, round) {
    const race = (await ergRaces(`/${s}/${round}/qualifying.json`))[0];
    if (!race) return '<p class="muted">Keine Qualifying-Daten (vor 1994 nicht in der Datenbank).</p>';
    const rows = race.QualifyingResults.map(q => `<tr class="click" onclick="showDriver('${esc(q.Driver.driverId)}')">
      <td class="pos">${esc(q.position)}</td>
      <td><span class="teambar" style="background:${teamColor(q.Constructor.constructorId)}"></span>${natFlag(q.Driver.nationality)} ${driverName(q.Driver)}</td>
      <td class="muted">${esc(q.Constructor.name)}</td>
      <td>${esc(q.Q1 || '')}</td><td>${esc(q.Q2 || '')}</td><td><b>${esc(q.Q3 || '')}</b></td></tr>`).join('');
    return `<div class="table-wrap"><table><thead><tr><th>Pos</th><th>Fahrer</th><th>Team</th><th>Q1</th><th>Q2</th><th>Q3</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  },
  async pits(s, round) {
    const [stops, res] = await Promise.all([ergRaces(`/${s}/${round}/pitstops.json`), ergRaces(`/${s}/${round}/results.json`)]);
    const list = stops[0]?.PitStops || [];
    if (!list.length) return '<p class="muted">Keine Boxenstopp-Daten (erst ab 2011 erfasst).</p>';
    const who = Object.fromEntries((res[0]?.Results || []).map(r => [r.Driver.driverId, r]));
    const best = [...list].sort((a, b) => parseFloat(a.duration) - parseFloat(b.duration))[0];
    const rows = list.map(p => {
      const r = who[p.driverId];
      return `<tr><td>${r ? `<span class="teambar" style="background:${teamColor(r.Constructor.constructorId)}"></span>${driverName(r.Driver)}` : esc(p.driverId)}</td>
        <td class="muted">${r ? esc(r.Constructor.name) : ''}</td><td class="num">${esc(p.stop)}</td><td class="num">${esc(p.lap)}</td>
        <td class="muted">${esc(p.time)}</td><td class="num ${p === best ? 'fl' : ''}">${esc(p.duration)} s</td></tr>`;
    }).join('');
    return `<p class="small muted" style="margin-top:0">Dauer = Zeit in der Boxengasse (Ein- bis Ausfahrt), nicht nur der Stillstand.</p>
      <div class="table-wrap"><table><thead><tr><th>Fahrer</th><th>Team</th><th class="num">Stopp</th><th class="num">Runde</th><th>Uhrzeit</th><th class="num">Dauer</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  },
  async laps(s, round) {
    const [lapsRaces, res] = await Promise.all([ergRaces(`/${s}/${round}/laps.json`), ergRaces(`/${s}/${round}/results.json`)]);
    const laps = (lapsRaces[0]?.Laps || []).sort((a, b) => a.number - b.number);
    if (!laps.length) return '<p class="muted">Keine Rundendaten (erst ab 1996 erfasst).</p>';
    const results = res[0]?.Results || [];
    const pos = {};
    laps.forEach((l, i) => l.Timings.forEach(t => { (pos[t.driverId] ||= [])[i + 1] = +t.position; }));
    const series = colorize(results.filter(r => pos[r.Driver.driverId]).map(r => {
      const p = pos[r.Driver.driverId];
      p[0] = +r.grid || results.length;
      return { name: `${r.Driver.givenName} ${r.Driver.familyName}`, label: r.Driver.code || r.Driver.familyName, team: r.Constructor.constructorId, points: p.map((v, i) => (v ? [i, v] : null)) };
    }), x => x.team);
    const n = Math.max(...series.map(x => x.points.length - 1));
    const xLabels = Array.from({ length: n + 1 }, (_, i) => (i ? String(i) : 'Start'));
    return `<h3>Platzierung pro Runde</h3>
      ${lineChart({ series, xLabels, yMin: 1, yMax: results.length, invert: true, height: 520, yTicks: results.length - 1, yFmt: v => 'P' + Math.round(v), xEvery: Math.ceil(n / 20) })}
      <p class="small muted">Gestrichelt = zweiter Fahrer eines Teams. Linien enden bei Ausfall.</p>`;
  },
};

// ---------------------------------------------------------------- Fahrer & Teams
views.drivers = async () => {
  const s = state.season;
  const ds = await seasonField(s);
  if (!ds.length) return `<h1>Fahrer ${esc(s)}</h1><p class="muted">Noch keine Daten.</p>`;
  const cards = ds.map(d => poster(d)).join('');
  return `<h1>Fahrer ${esc(s)}</h1><p class="sub">Alle ${ds.length} Fahrer der Saison · Klick für das Profil</p><div class="posters">${cards}</div>`;
};

views.teams = async () => {
  const s = state.season;
  const [cs, ds] = await Promise.all([teamStandings(s), seasonField(s)]);
  if (!cs.length) return `<h1>Teams ${esc(s)}</h1><p class="muted">Keine Daten.</p>`;
  const cards = cs.map(c => {
    const id = c.Constructor.constructorId, col = teamColor(id);
    const drivers = ds.filter(d => mainTeam(d)?.constructorId === id);
    return `<div class="team-card" style="--c:${col}" onclick="showTeam('${esc(id)}')">
      <div class="p-pos">${esc(c.positionText)}</div>
      <div class="t-photos">${drivers.slice(0, 2).map(d => photo(d.Driver, mainTeam(d))).filter(Boolean).map(p => photoImg(p, 'onerror="photoFail(this)"')).join('')}</div>
      <div class="p-text"><div class="p-team">${natFlag(c.Constructor.nationality)} ${esc(c.Constructor.nationality)}</div><div class="p-last">${esc(c.Constructor.name)}</div>
        <div class="p-pts"><b>${esc(c.points)}</b> Punkte · <b>${esc(c.wins)}</b> Siege</div>
        <div class="small muted">${drivers.map(d => `${esc(d.Driver.familyName)} ${esc(d.points)}`).join(' · ')}</div></div></div>`;
  }).join('');
  return `<h1>Teams ${esc(s)}</h1><p class="sub">Klick für Team-Historie</p><div class="teams">${cards}</div>`;
};

const total = md => +md.total;

// Weltmeister: bis HISTORY_LAST aus history.js, spätere abgeschlossene Saisons einmalig nachgeladen
const CHAMPIONS = { d: {}, c: {} };
let champsReady = null;
function ensureChampions() {
  return (champsReady ||= (async () => {
    await loadHistory();
    const add = (y, d, c) => {
      if (d) CHAMPIONS.d[y] = [d.Driver.driverId, `${d.Driver.givenName} ${d.Driver.familyName}`, d.Driver.nationality, d.Constructors.at(-1)?.name || '', d.points, d.wins, d.Constructors.at(-1)?.constructorId];
      if (c) CHAMPIONS.c[y] = [c.Constructor.constructorId, c.Constructor.name, c.points, c.wins];
    };
    for (let y = 1950; y <= HISTORY_LAST; y++) add(y, (await driverStandings(y))[0], (await teamStandings(y))[0]);
    for (let y = HISTORY_LAST + 1; y <= NOW_YEAR; y++) {
      const races = await schedule(y).catch(() => []);
      if (!races.length || +raceDate(races.at(-1)) + DAY > Date.now()) break;
      const [ds, cs] = await Promise.all([driverStandings(y), teamStandings(y)]).catch(() => [[], []]);
      if (!ds.length) break;
      add(y, ds[0], cs[0]);
    }
  })().catch(e => { champsReady = null; throw e; }));
}

// Karrierewerte aus history.js; nur für Saisons danach kommt je eine Abfrage dazu
async function careerStats(kind, id) {
  await ensureChampions();
  const H = HISTORY, known = (kind === 'drivers' ? H.d[id]?.[5] : H.t[id]?.[2]) || [0, 0, 0, 0];
  let [starts, wins, podiums, poles] = known;
  const seasons = histSeasons(kind, id).length;
  let extra = 0;
  for (let y = HISTORY_LAST + 1; y <= NOW_YEAR; y++) {
    const races = await ergRaces(`/${y}/${kind}/${id}/results.json`, HOUR).catch(() => []);
    if (races.length) extra++;
    for (const x of races.flatMap(q => q.Results)) { starts++; const p = +x.position; wins += p === 1; podiums += p <= 3; poles += x.grid === '1'; }
  }
  return { starts, wins, podiums, poles, titles: titleYears(kind, id).length, seasons: seasons + extra };
}
const histSeasons = (kind, id) => Object.keys(HISTORY.y).filter(y => ` ${HISTORY.y[y][kind === 'drivers' ? 0 : 1]}`.includes(` ${id}:`));
const titleYears = (kind, id) => Object.entries(CHAMPIONS[kind === 'drivers' ? 'd' : 'c']).filter(([, v]) => v[0] === id).map(([y]) => y);

// Saison für Saison, neueste zuerst: [{y, row}]
async function seasonHistory(kind, id) {
  await loadHistory();
  const pick = kind === 'drivers' ? x => x.Driver.driverId === id : x => x.Constructor.constructorId === id, out = [];
  for (let y = NOW_YEAR; y > HISTORY_LAST; y--) {
    const row = (await (kind === 'drivers' ? driverStandings(y) : teamStandings(y)).catch(() => [])).find(pick);
    if (row) out.push({ y, row });
  }
  for (const y of histSeasons(kind, id).reverse()) out.push({ y, row: (kind === 'drivers' ? histDrivers(HISTORY, y) : await teamStandings(y)).find(pick) });
  return out;
}
function statsGrid(st, kind) {
  const items = [['Titel', st.titles], ['Siege', st.wins], ['Podien', st.podiums], ['Poles', st.poles], [kind === 'drivers' ? 'Starts' : 'Ergebnisse', st.starts], ['Saisons', st.seasons]];
  return `<div class="stats">${items.map(([l, v]) => `<div class="stat"><b>${v ?? '–'}</b><span>${l}</span></div>`).join('')}</div>`;
}

const modal = $('#modal');
let modalSeq = 0;
function openModal(html) { $('.modal-body', modal).innerHTML = html; modal.classList.remove('hidden'); }
function closeModal() { modal.classList.add('hidden'); }
modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('.modal-close')) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

window.showDriver = async id => {
  const my = ++modalSeq;
  openModal(loading('Lade Fahrerprofil …'));
  try {
    const H = await loadHistory();
    const info = histDriver(H, id) || (await erg(`/drivers/${id}.json`, DAY)).DriverTable.Drivers[0];
    const [st, list] = await Promise.all([careerStats('drivers', id), seasonHistory('drivers', id)]);
    if (my !== modalSeq) return;
    const titles = titleYears('drivers', id), last = list[0]?.row, col = teamColor(last?.Constructors.at(-1)?.constructorId);
    openModal(`<div class="profile" style="--c:${col}">${photoTag(photo(info, mainTeam(list.find(x => +x.y === +state.season)?.row)))}<span class="p-num">${esc(info.permanentNumber || '')}</span>
        <div class="p-text"><div class="p-team">${natFlag(info.nationality)} ${esc(info.nationality)}${last ? ' · ' + esc(mainTeam(last)?.name || '') : ''}</div>
          <div class="p-first">${esc(info.givenName)}</div><div class="p-last">${esc(info.familyName)}</div>
          <div class="p-pts">${info.dateOfBirth ? `Geboren ${fmtDY.format(new Date(info.dateOfBirth))}${list[0] && +list[0].y >= NOW_YEAR - 1 ? ` (${age(info.dateOfBirth)} Jahre)` : ''}` : ''}</div></div></div>
      ${titles.length ? `<p class="p-titles">🏆 Weltmeister ${titles.join(', ')}</p>` : ''}
      ${statsGrid(st, 'drivers')}
      <h3>Saison für Saison</h3><div class="table-wrap"><table><thead><tr><th>Jahr</th><th>Team</th><th class="num">WM</th><th class="num">Siege</th><th class="num">Punkte</th></tr></thead><tbody>${list.map(({ y, row }) =>
        `<tr><td><b>${esc(y)}</b></td><td><span class="teambar" style="background:${teamColor(row.Constructors.at(-1)?.constructorId)}"></span>${teamText(row)}</td><td class="num">${row.position ? 'P' + esc(row.position) : '–'}</td><td class="num">${+row.wins || ''}</td><td class="num">${esc(row.points)}</td></tr>`).join('')}</tbody></table></div>
      ${info.url ? `<p><a href="${esc(info.url)}" target="_blank" rel="noopener">Wikipedia-Artikel und Bildquelle →</a></p>` : ''}`);
  } catch (e) { if (my === modalSeq) openModal(errorBox(e)); }
};

window.showTeam = async id => {
  const my = ++modalSeq;
  openModal(loading('Lade Teamprofil …'));
  try {
    const H = await loadHistory();
    const info = H.t[id] ? histTeam(H, id) : (await erg(`/constructors/${id}.json`, DAY)).ConstructorTable.Constructors[0];
    const [st, list] = await Promise.all([careerStats('constructors', id), seasonHistory('constructors', id)]);
    if (my !== modalSeq) return;
    const titles = titleYears('constructors', id);
    openModal(`<div style="border-left:5px solid ${teamColor(id)};padding-left:12px">
        <div class="small muted">${natFlag(info.nationality)} ${esc(info.nationality)}</div><h1>${esc(info.name)}</h1></div>
      ${titles.length ? `<p class="p-titles">🏆 Konstrukteurs-Weltmeister ${titles.join(', ')}</p>` : ''}
      ${statsGrid(st, 'constructors')}
      <p class="small muted">Podien und Ergebnisse zählen pro Auto, nicht pro Rennen. WM-Plätze gibt es seit 1958.</p>
      ${list.length ? `<h3>Saison für Saison</h3><div class="table-wrap"><table><thead><tr><th>Jahr</th><th class="num">WM</th><th class="num">Siege</th><th class="num">Punkte</th></tr></thead><tbody>${list.map(({ y, row }) =>
        `<tr><td><b>${esc(y)}</b></td><td class="num">P${esc(row.positionText)}</td><td class="num">${+row.wins || ''}</td><td class="num">${esc(row.points)}</td></tr>`).join('')}</tbody></table></div>` : ''}`);
  } catch (e) { if (my === modalSeq) openModal(errorBox(e)); }
};

// ---------------------------------------------------------------- Strecken
views.circuits = async circuitId => {
  const s = state.season;
  const races = await schedule(s);
  const cards = races.map(r => {
    const c = r.Circuit, loc = c.Location;
    return `<div class="card click race-card" onclick="location.hash='#/circuits/${esc(c.circuitId)}'">${trackMini(c.circuitId)}
      <div class="small muted">Runde ${r.round} · ${fmtD.format(raceDate(r))}</div>
      <h3 style="margin-top:4px">${countryFlag(loc.country)} ${esc(c.circuitName)}</h3>
      <div class="small muted">${esc(loc.locality)}, ${esc(loc.country)}</div></div>`;
  }).join('');
  return `<h1>Strecken ${esc(s)}</h1><p class="sub">Klick zeigt Karte und alle bisherigen Sieger</p><div class="grid g3">${cards}</div>`;
};
views.circuits.after = (view, circuitId) => { if (circuitId) showCircuit(circuitId); };

async function showCircuit(id) {
  const my = ++modalSeq;
  openModal(loading('Lade Streckenhistorie …'));
  try {
    const H = await loadHistory();
    const info = H.c[id] ? histCircuit(H, id) : (await erg(`/circuits/${id}.json`, 30 * DAY)).CircuitTable.Circuits[0];
    const wins = Object.keys(H.r).flatMap(y => (H.r[y].some(x => x[2] === id) ? histRaces(H, y).filter(x => x.Circuit.circuitId === id) : []));
    for (let y = HISTORY_LAST + 1; y <= NOW_YEAR; y++) wins.push(...(await winners(y).catch(() => [])).filter(x => x.Circuit.circuitId === id));
    const n = wins.length;
    const count = {};
    wins.forEach(r => { const d = r.Results[0].Driver; const k = `${d.givenName} ${d.familyName}`; count[k] = (count[k] || 0) + 1; });
    const best = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const { lat, long } = info.Location;
    const rows = [...wins].reverse().map(r => {
      const w = r.Results[0];
      return `<tr><td>${esc(r.season)}</td><td>${natFlag(w.Driver.nationality)} ${driverName(w.Driver)}</td><td class="muted">${esc(w.Constructor.name)}</td></tr>`;
    }).join('');
    if (my !== modalSeq) return;
    const bb = `${+long - 0.02},${+lat - 0.012},${+long + 0.02},${+lat + 0.012}`;
    const osm = `<iframe title="Karte" style="width:100%;height:280px;border:0;border-radius:8px" loading="lazy"
        src="https://www.openstreetmap.org/export/embed.html?bbox=${bb}&layer=mapnik&marker=${lat},${long}"></iframe>`;
    const trk = trackById(id);
    openModal(`<h1>${countryFlag(info.Location.country)} ${esc(info.circuitName)}</h1>
      <p class="muted" style="margin-top:0">${esc(info.Location.locality)}, ${esc(info.Location.country)} · ${n} Grand Prix in der Datenbank</p>
      ${trk ? `<div class="stats"><div class="stat"><b>${(trackGeo(trk).len / 1000).toFixed(2).replace('.', ',')} km</b><span>Länge (gemessen)</span></div>${trk.c.length ? `<div class="stat"><b>${trk.c.length / 4}</b><span>Kurven</span></div>` : ''}<div class="stat"><b>${wins[0] ? esc(wins[0].season) : '–'}</b><span>Erstes Rennen</span></div></div>` : ''}
      <div id="circuit-map" class="circuit-map">${trk ? '' : osm}</div>
      ${best.length ? `<h3 style="margin-top:14px">Rekordsieger</h3><p>${best.map(([k, v]) => `${esc(k)} <b>${v}×</b>`).join(' · ')}</p>` : ''}
      ${rows ? `<h3>Alle Sieger</h3><div class="table-wrap"><table><thead><tr><th>Jahr</th><th>Sieger</th><th>Team</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
      ${info.url ? `<p><a href="${esc(info.url)}" target="_blank" rel="noopener">Wikipedia-Artikel →</a></p>` : ''}`);
    if (trk) createMap($('#circuit-map'), trk, { cars: false });
  } catch (e) { if (my === modalSeq) openModal(errorBox(e)); }
}

// ---------------------------------------------------------------- Analyse (OpenF1)
const TYRE = { SOFT: '#ff3b3b', MEDIUM: '#ffd12e', HARD: 'var(--tyre-hard)', INTERMEDIATE: '#39b54a', WET: '#2f8cff', UNKNOWN: '#777' };
const fmtLap = sec => { if (sec == null) return ''; const m = Math.floor(sec / 60); return `${m}:${(sec - m * 60).toFixed(3).padStart(6, '0')}`; };

views.analysis = async sessionKey => {
  const s = state.season;
  if (+s < 2023) return `<h1>Analyse</h1><div class="note">Detaillierte Sessiondaten (Reifen, Rundenzeiten, Rennleitung, Wetter) liefert OpenF1 erst ab der Saison 2023. Wähle oben eine neuere Saison.</div>`;
  let sessions;
  try { sessions = await of1(`/sessions?year=${s}`, +s < NOW_YEAR ? 30 * DAY : 30 * MIN); }
  catch (e) { return `<h1>Analyse ${esc(s)}</h1>${errorBox(e)}`; }
  const now = Date.now();
  sessions = sessions.filter(x => new Date(x.date_end || x.date_start) < now).sort((a, b) => new Date(b.date_start) - new Date(a.date_start));
  if (!sessions.length) return `<h1>Analyse ${esc(s)}</h1><p class="muted">Noch keine abgeschlossenen Sessions.</p>`;
  const key = sessionKey && sessions.some(x => String(x.session_key) === sessionKey) ? sessionKey : String((sessions.find(x => x.session_type === 'Race') || sessions[0]).session_key);
  const cur = sessions.find(x => String(x.session_key) === key);
  const opts = sessions.map(x => `<option value="${x.session_key}" ${String(x.session_key) === key ? 'selected' : ''}>${esc(x.country_name)} · ${esc(x.session_name)} · ${fmtD.format(new Date(x.date_start))}</option>`).join('');
  return `<h1>Analyse: ${esc(cur.country_name)} – ${esc(cur.session_name)}</h1>
    <p class="sub">${esc(cur.circuit_short_name)} · Daten von OpenF1 (verfügbar nach Session-Ende)</p>
    <div class="toolbar"><select id="sess-sel">${opts}</select></div>
    <div id="an-body">${loading('Lade Sessiondaten …')}</div>`;
};
views.analysis.after = async (view) => {
  const sel = $('#sess-sel');
  if (!sel) return;
  sel.onchange = () => (location.hash = `#/analysis/${sel.value}`);
  const key = sel.value, token = render.token, body = $('#an-body');
  const ttl = 7 * DAY;
  try {
    const [drivers, result, stints, laps, rc, weather, pits] = await Promise.all([
      of1(`/drivers?session_key=${key}`, ttl),
      of1(`/session_result?session_key=${key}`, ttl).catch(() => []),
      of1(`/stints?session_key=${key}`, ttl).catch(() => []),
      of1(`/laps?session_key=${key}`, ttl).catch(() => []),
      of1(`/race_control?session_key=${key}`, ttl).catch(() => []),
      of1(`/weather?session_key=${key}`, ttl).catch(() => []),
      of1(`/pit?session_key=${key}`, ttl).catch(() => []),
    ]);
    if (stale(token)) return;
    rememberPeople(drivers);
    const byNum = Object.fromEntries(drivers.map(d => [d.driver_number, d]));
    const order = result.length
      ? [...result].sort((a, b) => (a.position ?? 99) - (b.position ?? 99)).map(r => r.driver_number)
      : drivers.map(d => d.driver_number);
    const dcol = n => ink('#' + (byNum[n]?.team_colour || '888888'));
    const dname = n => byNum[n]?.name_acronym || String(n);

    // Ergebnis
    const resHtml = result.length ? `<div class="card"><h2>Ergebnis</h2><div class="table-wrap"><table><thead><tr><th>Pos</th><th>Fahrer</th><th>Team</th><th class="num">Runden</th><th>Abstand</th></tr></thead><tbody>
      ${[...result].sort((a, b) => (a.position ?? 99) - (b.position ?? 99)).map(r => {
        const d = byNum[r.driver_number] || {};
        const gap = r.dnf ? 'DNF' : r.dns ? 'DNS' : r.dsq ? 'DSQ' : r.position === 1 ? 'Sieger' : Array.isArray(r.gap_to_leader) ? r.gap_to_leader.map(g => (g == null ? '' : '+' + g)).filter(Boolean).at(-1) || '' : r.gap_to_leader == null ? '' : typeof r.gap_to_leader === 'number' ? '+' + r.gap_to_leader.toFixed(3) + ' s' : esc(r.gap_to_leader);
        return `<tr><td class="pos">${r.position ?? '–'}</td><td><span class="teambar" style="background:${dcol(r.driver_number)}"></span>${esc(d.full_name || r.driver_number)}</td><td class="muted">${esc(d.team_name || '')}</td><td class="num">${r.number_of_laps ?? ''}</td><td>${gap}</td></tr>`;
      }).join('')}</tbody></table></div></div>` : '';

    // Reifenstrategie
    let tyreHtml = '';
    if (stints.length) {
      const maxLap = Math.max(...stints.map(x => x.lap_end || 0), 1);
      const rowsOrder = order.filter(n => stints.some(x => x.driver_number === n));
      const rowH = 22, L = 50, W = 1000, H = rowsOrder.length * rowH + 24;
      const X = l => L + ((l - 1) / maxLap) * (W - L - 10);
      let svg = '';
      rowsOrder.forEach((n, i) => {
        const y = i * rowH + 4;
        svg += `<text x="${L - 8}" y="${y + 14}" text-anchor="end" class="tc" style="--tc:${dcol(n)};font-weight:700">${esc(dname(n))}</text>`;
        stints.filter(x => x.driver_number === n).forEach(x => {
          const c = TYRE[x.compound] || TYRE.UNKNOWN;
          const x1 = X(x.lap_start || 1), x2 = X((x.lap_end || x.lap_start || 1) + 1);
          svg += `<rect x="${x1}" y="${y}" width="${Math.max(2, x2 - x1 - 2)}" height="${rowH - 6}" rx="4" style="fill:${c}"><title>${esc(dname(n))}: ${esc(x.compound)} · Runde ${x.lap_start}–${x.lap_end} · Reifenalter beim Start ${x.tyre_age_at_start ?? '?'}</title></rect>`;
        });
      });
      for (let l = 0; l <= maxLap; l += 10) svg += `<text x="${X(l || 1)}" y="${H - 4}" text-anchor="middle">${l || 1}</text>`;
      tyreHtml = `<div class="card"><h2>Reifenstrategie</h2><svg class="chart" viewBox="0 0 ${W} ${H}">${svg}</svg>
        <div class="legend">${Object.entries(TYRE).filter(([k]) => k !== 'UNKNOWN').map(([k, c]) => `<span><i style="background:${c};height:10px"></i>${k}</span>`).join('')}</div></div>`;
    }

    // Wetter
    let wHtml = '';
    if (weather.length) {
      const range = f => { const v = weather.map(w => w[f]).filter(x => x != null); return v.length ? [Math.min(...v), Math.max(...v)] : null; };
      const air = range('air_temperature'), trk = range('track_temperature'), hum = range('humidity'), wind = range('wind_speed');
      const rain = weather.some(w => w.rainfall);
      const fmt = (r, u) => (r ? (r[0] === r[1] ? `${r[0]}${u}` : `${r[0]}–${r[1]}${u}`) : '–');
      wHtml = `<div class="card"><h2>Wetter</h2><div class="stats">
        <div class="stat"><b>${fmt(air, '°')}</b><span>Luft</span></div><div class="stat"><b>${fmt(trk, '°')}</b><span>Strecke</span></div>
        <div class="stat"><b>${fmt(hum, '%')}</b><span>Luftfeuchte</span></div><div class="stat"><b>${fmt(wind, '')}</b><span>Wind m/s</span></div>
        <div class="stat"><b>${rain ? '🌧 Ja' : '☀ Nein'}</b><span>Regen</span></div></div></div>`;
    }

    // Rennleitung
    const rcHtml = rc.length ? `<div class="card"><h2>Rennleitung</h2><div class="rc-list">${rc.map(m => {
      const fc = { GREEN: 'var(--f-green)', YELLOW: 'var(--f-yellow)', 'DOUBLE YELLOW': 'var(--f-yellow)', RED: 'var(--f-red)', BLUE: 'var(--f-blue)', CHEQUERED: 'var(--f-white)', CLEAR: 'var(--f-green)' }[m.flag] || 'var(--muted)';
      return `<div><span class="muted small">${m.lap_number ? 'R' + m.lap_number + ' · ' : ''}${new Date(m.date).toLocaleTimeString('de-DE')}</span><br>
        <span class="rc-flag" style="color:${fc}">${esc(m.flag || m.category || '')}</span> ${esc(m.message)}</div>`;
    }).join('')}</div></div>` : '';

    // Boxenstopps
    const pitHtml = pits.length ? `<div class="card"><h2>Boxenstopps</h2><div class="table-wrap" style="max-height:420px;overflow-y:auto"><table><thead><tr><th>Fahrer</th><th class="num">Runde</th><th class="num">Stillstand</th><th class="num">Boxengasse</th></tr></thead><tbody>
      ${[...pits].sort((a, b) => a.lap_number - b.lap_number).map(p => {
        const lane = p.lane_duration ?? p.pit_duration;
        return `<tr><td><span class="teambar" style="background:${dcol(p.driver_number)}"></span>${esc(dname(p.driver_number))}</td><td class="num">${p.lap_number ?? ''}</td><td class="num">${p.stop_duration != null ? p.stop_duration.toFixed(1) + ' s' : '–'}</td><td class="num">${lane != null ? lane.toFixed(1) + ' s' : '–'}</td></tr>`;
      }).join('')}</tbody></table></div></div>` : '';

    body.innerHTML = `<div class="grid">${wHtml}${laps.length ? `<div class="card"><h2>Rundenzeiten</h2><div class="picker" id="lap-pick"></div><div id="lap-chart"></div><p class="small muted">Boxen-, Safety-Car- und Ausreißerrunden werden ausgeblendet.</p></div>` : ''}${tyreHtml}</div>
      <div class="grid g2 section">${resHtml}${rcHtml}${pitHtml}</div>`;

    if (laps.length) {
      const lapsBy = {};
      laps.forEach(l => { if (l.lap_duration && !l.is_pit_out_lap) (lapsBy[l.driver_number] ||= []).push([l.lap_number, l.lap_duration]); });
      const all = Object.values(lapsBy).flat().map(x => x[1]).sort((a, b) => a - b);
      const median = all[Math.floor(all.length / 2)] || 100;
      const fastest = all[0] || 60;
      const cutoff = median * 1.07;
      const pickable = order.filter(n => lapsBy[n]);
      const picked = new Set(pickable.slice(0, 5));
      const pick = $('#lap-pick');
      pick.innerHTML = pickable.map(n => `<label style="border-color:${dcol(n)}"><input type="checkbox" value="${n}" ${picked.has(n) ? 'checked' : ''}>${esc(dname(n))}</label>`).join('');
      const draw = () => {
        const maxLap = Math.max(...laps.map(l => l.lap_number));
        const xLabels = Array.from({ length: maxLap + 1 }, (_, i) => String(i));
        const series = [...picked].map(n => ({
          name: byNum[n]?.full_name || dname(n), label: dname(n), color: dcol(n),
          points: lapsBy[n].filter(([, t]) => t <= cutoff).sort((a, b) => a[0] - b[0]),
        }));
        series.forEach((s, i) => { s.dash = series.slice(0, i).some(o => o.color === s.color); });
        $('#lap-chart').innerHTML = picked.size
          ? lineChart({ series, xLabels, yMin: Math.floor(fastest), yMax: Math.ceil(cutoff), height: 380, yFmt: (v, exact) => (exact ? fmtLap(v) : fmtLap(Math.round(v)).replace('.000', '')), xEvery: Math.ceil(maxLap / 20) })
          : '<p class="muted">Fahrer auswählen.</p>';
      };
      pick.onchange = e => { const n = +e.target.value; e.target.checked ? picked.add(n) : picked.delete(n); draw(); };
      draw();
    }
  } catch (e) { if (!stale(token)) body.innerHTML = errorBox(e); }
};

// ---------------------------------------------------------------- Weltmeister
views.champions = async () => {
  await ensureChampions();
  // Titel zählen; bei Gleichstand steht vorn, wer sie zuerst beisammen hatte
  const count = map => {
    const t = {};
    for (const y of Object.keys(map).sort()) { const v = map[y], x = t[v[0]] ||= { id: v[0], years: [] }; x.years.push(y); x.v = v; }
    return Object.values(t).sort((a, b) => b.years.length - a.years.length || a.years.at(-1) - b.years.at(-1));
  };
  const drivers = count(CHAMPIONS.d), teams = count(CHAMPIONS.c), years = Object.keys(CHAMPIONS.d).sort((a, b) => b - a);
  const D = id => histDriver(HISTORY, id) || { driverId: id, givenName: '', familyName: Object.values(CHAMPIONS.d).find(v => v[0] === id)[1], nationality: '' };
  const col = v => teamColor(v[6], v[3]);
  const card = (x, big) => {
    const d = D(x.id), n = x.years.length;
    return `<div class="poster champ${big ? ' big' : ''}" style="--c:${col(x.v)}" onclick="showDriver('${esc(x.id)}')">
      ${photoTag(photo(d))}<div class="p-pos">${n}× Weltmeister</div>
      <div class="p-text"><div class="p-team">${natFlag(d.nationality)} ${esc(d.nationality)}</div><div class="p-first">${esc(d.givenName)}</div><div class="p-last">${esc(d.familyName)}</div>
        <div class="p-years">${x.years.map(y => `<span>${y}</span>`).join('')}</div></div></div>`;
  };
  const head = (t, sub) => `<div class="sec-head"><h2>${t}</h2><span class="muted small">${sub}</span></div>`;
  const rows = years.map(y => {
    const v = CHAMPIONS.d[y], c = CHAMPIONS.c[y], d = D(v[0]), nth = drivers.find(x => x.id === v[0]).years.indexOf(y) + 1;
    return `<div class="champ-year" style="--c:${col(v)}">
      <b class="cy-year">${y}</b>
      <div class="cy-drv" onclick="showDriver('${esc(v[0])}')">${avatar(d, col(v))}<div><div class="cy-name">${natFlag(d.nationality)} ${driverName(d)}</div>
        <div class="small muted">${esc(v[3])} · ${esc(v[4])} Punkte · ${esc(v[5])} ${+v[5] === 1 ? 'Sieg' : 'Siege'}</div></div></div>
      <span class="cy-nth">${nth}. Titel</span>
      ${c ? `<div class="cy-team" onclick="showTeam('${esc(c[0])}')"><span class="small muted">Team-Weltmeister</span><div><span class="teambar" style="background:${teamColor(c[0])}"></span><b>${esc(c[1])}</b></div></div>` : '<div class="cy-team muted small">Team-WM erst ab 1958</div>'}</div>`;
  }).join('');
  const max = teams[0]?.years.length || 1;
  return `<h1>Weltmeister</h1><p class="sub">${drivers.length} Fahrer haben seit 1950 den Titel geholt. Klick öffnet das Profil. Eine laufende Saison erscheint nach ihrem letzten Rennen.</p>
    <div class="tabs champ-jump"><button data-to="cp-titles">Meiste Titel</button><button data-to="cp-years">Jahr für Jahr</button><button data-to="cp-teams">Teams</button></div>
    <section id="cp-titles">${head('Wer hat wie viele Titel', `${years.length} Saisons`)}<div class="posters trio">${drivers.slice(0, 3).map(x => card(x, true)).join('')}</div>
      <div class="posters small-posters">${drivers.slice(3).map(x => card(x)).join('')}</div></section>
    <section id="cp-years">${head('Jahr für Jahr', 'neueste zuerst')}${rows}</section>
    <section id="cp-teams">${head('Titel der Teams', 'Konstrukteurs-WM seit 1958')}${teams.map(x => `<div class="rank" style="--c:${teamColor(x.id)};--w:${x.years.length / max * 100}%" onclick="showTeam('${esc(x.id)}')"><b>${x.years.length}×</b><span><b>${esc(x.v[1])}</b></span><small class="muted">${x.years.join(', ')}</small></div>`).join('')}</section>`;
};
views.champions.after = view => {
  $('.champ-jump', view).onclick = e => { const id = e.target.dataset.to; if (id) scrollTo({ top: $('#' + id).getBoundingClientRect().top + scrollY - 70, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
};

// ---------------------------------------------------------------- Start
function initSeasonSelect() {
  const sel = $('#season');
  const years = [];
  for (let y = NOW_YEAR + (new Date().getMonth() > 9); y >= 1950; y--) years.push(y);
  sel.innerHTML = years.map(y => `<option ${String(y) === state.season ? 'selected' : ''}>${y}</option>`).join('');
  if (!years.includes(+state.season)) { state.season = HOME_SEASON; sel.value = state.season; }
  sel.onchange = () => {
    state.season = sel.value;
    try { sessionStorage.setItem('f1:season', state.season); } catch {}
    const keep = ['overview', 'calendar', 'standings', 'teamstandings', 'drivers', 'teams', 'circuits', 'analysis', 'champions', 'duel', 'compare', 'telemetry', 'news', 'live', 'replay', 'stats'];
    const target = '#/' + (keep.includes(state.route) ? state.route : 'overview');
    if (location.hash === target) render(); else location.hash = target;
  };
}
$('#refresh').onclick = () => {
  for (const k in provCache) delete provCache[k];
  bigCache.clear();
  Cache.clear(k => k.includes(`/${NOW_YEAR}`) || k.includes('/current') || k.includes('latest') || k.startsWith(OF1 + '/sessions'));
  render();
};
// Bremst eine Datenquelle, sagt die Ladeanzeige warum und wie lange – statt sich stumm zu drehen
setInterval(() => {
  const left = Math.ceil((Math.max(ergQ.until, of1Q.until) - Date.now()) / 1000);
  $$('.loading').forEach(el => {
    el._text ??= el.textContent;
    const t = left > 2 ? `Die Datenquelle bremst gerade, weiter in ${left} s …` : el._text;
    if (el.textContent !== t) el.textContent = t;
  });
}, 1000);
// Erst starten, wenn alle Skripte geladen sind – live.js und features.js melden eigene Views an
document.addEventListener('DOMContentLoaded', () => {
  window.addEventListener('hashchange', render);
  initSeasonSelect();
  Cache.tidy();
  render();
  loadPeople();
});
