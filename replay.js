'use strict';
// Rennwiederholung: echte Autopositionen, Abstände, Reifen, Rennleitung und Boxenfunk aus OpenF1.
// Positionen werden in Zwei-Minuten-Stücken geladen und nur im Arbeitsspeicher gehalten.

const CHUNK = 120e3, KEEP_CHUNKS = 10, SPEEDS = [1, 2, 5, 10, 20];
const SESSION_NAME_DE = { Race: 'Rennen', Qualifying: 'Qualifying', Sprint: 'Sprint', 'Sprint Qualifying': 'Sprint-Qualifying', 'Sprint Shootout': 'Sprint-Shootout', 'Practice 1': '1. Training', 'Practice 2': '2. Training', 'Practice 3': '3. Training' };

// Beendete Sessions der gewählten Saison; vor dem ersten Rennen die der Vorsaison
async function pastSessions() {
  for (const y of [+state.season, +state.season - 1]) {
    if (y < 2023) break;
    const list = (await of1(`/sessions?year=${y}`, y < NOW_YEAR ? 30 * DAY : 30 * MIN).catch(e => { if (e.status === 404) return []; throw e; }))
      .filter(x => !x.is_cancelled && +new Date(x.date_end) + 10 * MIN < Date.now()).sort((a, b) => new Date(b.date_start) - new Date(a.date_start));
    if (list.length) return list;
  }
  return [];
}
const sessionOpts = (list, key) => list.map(x => `<option value="${x.session_key}" ${String(x.session_key) === key ? 'selected' : ''}>${esc(x.location)} · ${esc(SESSION_NAME_DE[x.session_name] || x.session_name)} · ${fmtD.format(new Date(x.date_start))}</option>`).join('');

views.replay = async param => {
  // Der Verweis kann in eine andere Saison zeigen als die gerade gewählte
  let year = /^(\d{4})-\d\d-\d\d$/.exec(param || '')?.[1];
  if (/^\d+$/.test(param || '') && !(await pastSessions()).some(x => String(x.session_key) === param)) year = (await of1(`/sessions?session_key=${param}`, DAY).catch(() => []))[0]?.year;
  if (year && String(year) !== state.season) { state.season = String(year); $('#season').value = state.season; }
  if (+state.season < 2023) return `<h1>Wiederholung</h1><div class="note">Autopositionen gibt es erst ab der Saison 2023. Wähle oben eine neuere Saison.</div>`;
  const list = await pastSessions();
  if (!list.length) return `<h1>Wiederholung</h1><p class="muted">Noch keine beendeten Sessions.</p>`;
  // Aufruf über Session-Nummer oder Renndatum (von der Ergebnisseite); das Datum in UTC kann einen Tag abweichen
  const byDate = /^\d{4}-\d\d-\d\d$/.test(param || '') && list.find(x => x.session_name === 'Race' && Math.abs(Date.parse(param) - new Date(x.date_start)) < 1.5 * DAY);
  const cur = byDate || list.find(x => String(x.session_key) === param) || list.find(x => x.session_name === 'Race') || list[0];
  views.replay.session = cur;
  return `<div class="rp-top"><div><div class="kicker">${esc(cur.location)} ${esc(cur.year)}</div><h1>${esc(SESSION_NAME_DE[cur.session_name] || cur.session_name)} – Wiederholung</h1></div>
      <select id="rp-sess" aria-label="Session">${sessionOpts(list, String(cur.session_key))}</select></div>
    <div id="rp">${loading('Lade Runden und Positionen …')}</div>`;
};

views.replay.after = async () => {
  const sel = $('#rp-sess');
  if (!sel) return;
  sel.onchange = () => (location.hash = `#/replay/${sel.value}`);
  const token = render.token, root = $('#rp'), ses = views.replay.session, key = ses.session_key;
  const isRace = ses.session_type === 'Race';
  // Nichts davon landet im Browserspeicher: Positionsstücke werden gar nicht gemerkt, der Rest nur,
  // solange die Seite offen ist (zweites Öffnen desselben Rennens ohne neue Abfragen)
  const load = (ep, q = '') => of1(`/${ep}?session_key=${key}${q}`, q ? 0 : MEM).catch(e => { if (e.status === 404) return []; throw e; });
  const soft = p => p.catch(() => []);
  const hint = setInterval(() => {
    const s = Math.ceil((of1Q.until - Date.now()) / 1000), el = $('#rp > .loading');
    if (el && s > 3) el.textContent = `OpenF1 erlaubt 30 Abfragen je Minute – weiter in ${s} s …`;
  }, 1000);
  state.timers.push(hint);
  try {
    const [drivers, laps, position, control] = await Promise.all([load('drivers'), load('laps'), load('position'), soft(load('race_control'))]);
    if (stale(token)) return;
    if (!laps.length) { root.innerHTML = '<div class="note">Für diese Session gibt es keine Rundendaten.</div>'; return; }
    rememberPeople(drivers);
    const D = buildReplay({ ses, isRace, drivers, laps, position, control });
    // Neue Strecke ohne Eintrag in tracks.js: Form aus einer gefahrenen Runde zeichnen
    const track = TRACKS[ses.circuit_key] || await trackFromLap(D, load).catch(() => null);
    if (stale(token)) return;
    if (!track) { root.innerHTML = '<div class="note">Für diese Strecke gibt es keine Form und keine Positionsdaten.</div>'; return; }
    const player = startPlayer(root, D, track, load, token);
    // Der Rest darf nachkommen, das Bild läuft schon
    for (const ep of ['stints', ...(isRace ? ['intervals'] : []), 'session_result', 'pit', 'team_radio', 'weather']) {
      soft(load(ep)).then(rows => { if (!stale(token)) player.add(ep, rows); });
    }
  } catch (e) { if (!stale(token)) root.innerHTML = errorBox(e); }
};

// ---------------------------------------------------------------- Daten aufbereiten
const lastBefore = (arr, t, k = 't') => { let a = -1, b = arr.length; while (b - a > 1) { const m = (a + b) >> 1; if (arr[m][k] <= t) a = m; else b = m; } return a; };

function buildReplay({ ses, isRace, drivers, laps, position, control }) {
  const D = { ses, isRace, drv: {}, laps: {}, pos: {}, rc: [], radio: [], stints: {}, pits: {}, gaps: {}, weather: [], out: {} };
  for (const d of drivers) D.drv[d.driver_number] = { num: d.driver_number, tla: d.name_acronym || String(d.driver_number), name: d.full_name || '', team: d.team_name || '', col: hexCol(d.team_colour), img: d.headshot_url };
  for (const l of [...laps].sort((a, b) => a.lap_number - b.lap_number)) {
    const list = D.laps[l.driver_number] ||= [], prev = list.at(-1);
    const t = l.date_start ? ts(l.date_start) : prev?.dur ? prev.t + prev.dur : null;
    if (t == null || !D.drv[l.driver_number]) continue;
    list.push({ n: l.lap_number, t, dur: l.lap_duration ? l.lap_duration * 1000 : null, s: [l.duration_sector_1, l.duration_sector_2, l.duration_sector_3], out: l.is_pit_out_lap });
  }
  for (const p of position) (D.pos[p.driver_number] ||= []).push({ t: ts(p.date), p: p.position });
  Object.values(D.pos).forEach(a => a.sort((x, y) => x.t - y.t));
  D.rc = control.map(m => ({ t: ts(m.date), flag: m.flag, scope: m.scope, sector: m.sector, message: m.message, lap: m.lap_number, cat: m.category })).sort((a, b) => a.t - b.t);
  D.states = trackStates(D.rc);
  const all = Object.values(D.laps).flat(), first = Math.min(...all.map(l => l.t));
  const end = Math.max(...all.map(l => l.t + (l.dur || 90e3)));
  D.lights = first;
  D.t0 = isRace ? first - 20e3 : Math.min(first, ts(ses.date_start));
  D.t1 = end + 45e3;
  // Spitzenreiter-Runden für Rundenzähler, Sprungliste und Zeitleiste
  D.total = Math.max(...all.map(l => l.n));
  D.lapStart = [];
  for (const l of all) D.lapStart[l.n] = Math.min(D.lapStart[l.n] ?? Infinity, l.t);
  // Feste Liste ohne Lücken: Runde 0 gibt es nicht, und eine Rundenzeit kann fehlen
  D.lapMarks = Array.from({ length: D.total + 1 }, (_, n) => ({ t: D.lapStart[n] ?? -Infinity }));
  for (let n = 1; n <= D.total; n++) D.lapMarks[n].t = Math.max(D.lapMarks[n].t, D.lapMarks[n - 1].t);
  const durs = all.map(l => l.dur).filter(Boolean).sort((a, b) => a - b);
  D.median = durs[durs.length >> 1] || 90e3;
  D.grid = {};
  for (const n in D.pos) D.grid[n] = D.pos[n][Math.max(0, lastBefore(D.pos[n], first))]?.p;
  return D;
}

async function trackFromLap(D, load) {
  const l = Object.entries(D.laps).flatMap(([n, a]) => a.map(x => ({ n, ...x }))).filter(x => x.dur && !x.out && x.n > 2).sort((a, b) => a.dur - b.dur)[0];
  if (!l) return null;
  const loc = (await load('location', `&driver_number=${l.n}&date>=${new Date(l.t).toISOString()}&date<${new Date(l.t + l.dur).toISOString()}`)).filter(p => p.x || p.y);
  return loc.length < 50 ? null : { n: D.ses.circuit_short_name, r: 0, p: loc.flatMap(p => [p.x / 10, p.y / 10]), m: [], c: [], s: [], t: null };
}

// ---------------------------------------------------------------- Abspielen
const fmtClock = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const wall = t => new Date(t).toLocaleTimeString('de-DE');

function startPlayer(root, D, track, load, token) {
  let t = D.t0, playing = false, speed = 1, chosen = null, last = performance.now(), slow = 0, noLoc = false, feed = 'rc';
  let auto = recall('f1:radioauto') !== '0', spoken = t;
  const nums = Object.keys(D.drv).filter(n => D.laps[n]?.length), rowH = 27;
  root.innerHTML = `<div class="rp">
    <section class="card rp-tower"><div class="rp-th"><span>Pos</span><span>Fahrer</span><span>Reifen</span><span id="rp-gaph">${D.isRace ? 'Abstand' : 'Beste'}</span><span>Letzte</span></div>
      <div id="rp-rows" style="height:${nums.length * rowH}px"></div></section>
    <section class="card rp-stage">
      <div class="rp-bar"><span class="chip" id="rp-st"></span><span class="chip" id="rp-lap"></span><span class="chip" id="rp-wx"></span><span class="rp-hint muted small" id="rp-load"></span></div>
      <div class="rp-map"><div id="rp-svg"></div><div class="rp-toast" id="rp-toast" aria-live="polite"></div></div>
      <div class="rp-time"><canvas id="rp-line" height="34"></canvas><input type="range" id="rp-seek" min="${D.t0}" max="${D.t1}" step="500" value="${t}" aria-label="Zeitpunkt"></div>
      <div class="rp-ctl">
        <button class="icon-btn" data-j="-10000" title="10 s zurück (←)" aria-label="10 Sekunden zurück">−10</button>
        <button class="rp-play" id="rp-play" title="Abspielen (Leertaste)" aria-label="Abspielen oder anhalten">▶</button>
        <button class="icon-btn" data-j="10000" title="10 s vor (→)" aria-label="10 Sekunden vor">+10</button>
        <div class="seg" id="rp-speed">${SPEEDS.map(s => `<button data-s="${s}" class="${s === 1 ? 'active' : ''}">${s}×</button>`).join('')}</div>
        <select id="rp-jump" aria-label="Zur Runde springen">${D.isRace ? D.lapStart.map((x, n) => (x ? `<option value="${n}">Runde ${n}</option>` : '')).join('') : ''}</select>
        <span class="rp-clock" id="rp-clock"></span></div></section>
    <section class="card rp-side">
      <div id="rp-drv"></div>
      <div class="seg rp-tabs"><button data-f="rc" class="active">Rennleitung</button><button data-f="radio">Boxenfunk</button></div>
      <label class="small muted rp-auto hidden"><input type="checkbox" id="rp-auto" ${auto ? 'checked' : ''}> bei 1× und 2× automatisch abspielen</label>
      <div class="rp-feed" id="rp-feed"></div></section></div>
    <p class="small muted">Klick auf einen Fahrer zeigt seine Telemetrie. Tasten: Leertaste, ← → 10 s, mit Umschalt 1 min, ↑ ↓ Tempo.${D.isRace ? '' : ' Reihenfolge nach bester Rundenzeit bis zu diesem Moment.'} Daten: OpenF1.</p>`;
  if (!D.isRace) $('#rp-jump').classList.add('hidden');
  const map = createMap($('#rp-svg'), track, { onPick: pick });
  const G = map.geo, radio = new Audio();
  radio.preload = 'none';

  // Zeilen einmal anlegen, danach nur noch verschieben – so gleiten Überholungen sichtbar
  const rows = {};
  for (const n of nums) {
    const b = document.createElement('button');
    b.className = 'rp-row';
    b.onclick = () => pick(n);
    b.innerHTML = `<b class="p"></b><span class="d"><i style="background:${ink(D.drv[n].col)}"></i><b>${esc(D.drv[n].tla)}</b><em></em></span><span class="ty"></span><span class="g"></span><span class="l"></span>`;
    b.title = `${D.drv[n].name} · ${D.drv[n].team}`;
    $('#rp-rows').append(b);
    rows[n] = { el: b, p: $('.p', b), em: $('em', b), ty: $('.ty', b), g: $('.g', b), l: $('.l', b) };
  }
  const put = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };

  // ---- Positionen nachladen
  // Nach einem Fehler (meist: zu viele Abfragen je Minute) fünf Sekunden Ruhe statt Dauerfeuer
  let pause = 0, settle = 0;
  const chunks = new Map(), tele = new Map();
  const cid = x => Math.floor((x - D.t0) / CHUNK);
  const range = i => `&date>=${new Date(D.t0 + i * CHUNK - 1500).toISOString()}&date<${new Date(D.t0 + (i + 1) * CHUNK + 1500).toISOString()}`;
  function want(i) {
    if (i < 0 || D.t0 + i * CHUNK > D.t1 || chunks.has(i) || Date.now() < pause) return;
    const c = { by: null };
    chunks.set(i, c);
    load('location', range(i)).then(list => {
      const by = {};
      for (const p of list) {
        if (!p.x && !p.y) continue;
        const [x, y] = G.view(p.x / 10, p.y / 10);
        (by[p.driver_number] ||= []).push({ t: ts(p.date), x, y });
      }
      Object.values(by).forEach(a => a.sort((m, n) => m.t - n.t));
      c.by = by; c.empty = !list.length;
    }).catch(() => { chunks.delete(i); pause = Date.now() + 5000; setTimeout(() => stale(token) || need(), 5200); });
    // Am weitesten entfernte Stücke wieder freigeben
    if (chunks.size > KEEP_CHUNKS) chunks.delete([...chunks.keys()].sort((a, b) => Math.abs(b - i) - Math.abs(a - i))[0]);
  }
  function wantTele(i) {
    const k = `${chosen}:${i}`;
    if (chosen == null || tele.has(k) || Date.now() < pause) return;
    if (tele.size > 12) tele.delete(tele.keys().next().value);
    tele.set(k, []);
    load('car_data', `&driver_number=${chosen}${range(i)}`).then(r => tele.set(k, r.map(c => ({ t: ts(c.date), ...c })).sort((a, b) => a.t - b.t))).catch(() => { tele.delete(k); pause = Date.now() + 5000; });
  }

  const lapOf = n => { const a = D.laps[n], i = lastBefore(a, t); return i < 0 ? null : a[i]; };
  // Ausgeschieden: letzte Runde nie beendet und längst überfällig. Wer gleich zu Beginn ausfällt, hat bei
  // OpenF1 manchmal nur eine Runde mit einem Beginn weit nach dem Rennen (Verstappen, Monaco 2026)
  function isOut(n) {
    if (!D.isRace || !D.out[n]) return false;
    const l = D.laps[n].at(-1);
    return lapOf(n) ? t > l.t + (l.dur || Math.min(D.median, 60e3)) : t > D.lights + 60e3;
  }
  function spot(n) {
    const a = chunks.get(cid(t))?.by?.[n];
    if (a?.length) {
      const i = lastBefore(a, t);
      if (i < 0 || i >= a.length - 1) { const p = a[Math.max(0, i)]; return Math.abs(p.t - t) < 4000 ? p : null; }
      const p = a[i], q = a[i + 1], f = (t - p.t) / (q.t - p.t || 1);
      return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
    }
    // Keine Positionsdaten (z. B. Monaco 2026): Ort aus Rundenbeginn und Rundenzeit rechnen
    if (!noLoc) return null;
    const l = lapOf(n);
    if (!l) return null;
    const [x, y] = G.at(G.fracAt((t - l.t) / (l.dur || D.median)));
    return { x, y };
  }
  const inPit = n => (D.pits[n] || []).some(p => t >= p.in && t <= p.out);

  // ---- Zeichnen
  function frame() {
    const list = [];
    for (const n of nums) {
      if (isOut(n)) continue;
      const p = spot(n);
      if (p) list.push({ id: n, x: p.x, y: p.y, tla: D.drv[n].tla, col: D.drv[n].col, dim: inPit(n) });
    }
    map.cars(list);
  }
  const bestUntil = n => { let b = null; for (const l of D.laps[n]) if (l.dur && l.t + l.dur <= t && (!b || l.dur < b)) b = l.dur; return b; };
  function panel() {
    const lead = D.isRace ? Math.max(1, lastBefore(D.lapMarks, t)) : null;
    const s = D.states[Math.max(0, lastBefore(D.states, t))], [sn, sc] = STATUS_DE[s.st];
    map.flags(s.st, s.sectors);
    put($('#rp-st'), `<span style="color:${sc}">⚑ ${s.st === 'green' && s.sectors.length ? 'Gelb in Sektor ' + s.sectors.map(x => x[0]).join(', ') : sn}</span>`);
    put($('#rp-lap'), D.isRace ? `Runde <b>${lead}</b> / ${D.total}` : `<b>${wall(t)}</b>`);
    const w = D.weather[lastBefore(D.weather, t)];
    put($('#rp-wx'), w ? `${w.rainfall ? '🌧 ' : ''}Luft ${Math.round(w.air_temperature)}° · Strecke ${Math.round(w.track_temperature)}°` : '–');
    const best = D.isRace ? {} : Object.fromEntries(nums.map(n => [n, bestUntil(n)]));
    const posOf = n => { const a = D.pos[n]; return a ? a[Math.max(0, lastBefore(a, t))].p : 99; };
    const order = [...nums].sort((a, b) => D.isRace ? isOut(a) - isOut(b) || posOf(a) - posOf(b) : (best[a] ?? 1e9) - (best[b] ?? 1e9));
    const top = Math.min(...Object.values(best).filter(Boolean));
    order.forEach((n, i) => {
      const r = rows[n], l = lapOf(n), out = isOut(n), pit = !out && inPit(n);
      r.el.style.transform = `translateY(${i * rowH}px)`;
      r.el.classList.toggle('out', out);
      put(r.p, out ? '–' : String(i + 1));
      const gain = D.isRace && !out && D.grid[n] ? D.grid[n] - (i + 1) : 0;
      put(r.em, out ? 'AUS' : pit ? 'BOX' : gain > 0 ? `<u class="gain">▲${gain}</u>` : gain < 0 ? `<u class="loss">▼${-gain}</u>` : '');
      const st = l && (D.stints[n] || []).find(x => l.n >= x.lap_start && l.n <= x.lap_end) || (D.stints[n] || [])[0];
      put(r.ty, st ? `<span class="tyre t-${esc(st.compound)}">${TYRE_LETTER[st.compound] || '?'}</span>${l ? Math.max(0, l.n - st.lap_start + (st.tyre_age_at_start || 0)) : ''}` : '');
      let g = '';
      if (D.isRace) {
        const a = D.gaps[n], k = a ? lastBefore(a, t) : -1, v = k >= 0 ? a[k].g : null;
        g = out ? '' : i === 0 ? 'Führt' : v == null ? '' : typeof v === 'number' ? '+' + v.toFixed(1) : esc(String(v).replace(/ LAPS?/, ' Rd.'));
        // Unter einer Sekunde zum Vordermann: in Schlagdistanz
        r.g.classList.toggle('near', !out && i > 0 && k >= 0 && typeof a[k].i === 'number' && a[k].i < 1);
      } else g = best[n] ? (best[n] === top ? fmtLap(top / 1000) : '+' + ((best[n] - top) / 1000).toFixed(3)) : '';
      put(r.g, g);
      const done = l && D.laps[n][D.laps[n].indexOf(l) - 1];
      put(r.l, done?.dur && !out ? fmtLap(done.dur / 1000) : '');
    });
    map.declutter(order);
    driverCard();
    drawFeed();
    const now = chunks.get(cid(t));
    noLoc = !!now?.empty;
    put($('#rp-load'), !now?.by ? (of1Q.until - Date.now() > 3000 ? `OpenF1 erlaubt 30 Abfragen je Minute – weiter in ${Math.ceil((of1Q.until - Date.now()) / 1000)} s` : 'Positionen werden geladen …') : noLoc ? 'Keine Positionsdaten – Orte aus Rundenzeiten berechnet' : '');
    $('#rp-seek').value = t;
    put($('#rp-clock'), `<b>${fmtClock(t - D.lights)}</b> <span class="muted small">${wall(t)}</span>`);
    if (D.isRace && document.activeElement !== $('#rp-jump')) $('#rp-jump').value = lead;
  }
  function driverCard() {
    const box = $('#rp-drv');
    if (chosen == null) return put(box, '');
    const d = D.drv[chosen], a = tele.get(`${chosen}:${cid(t)}`) || [], c = a[lastBefore(a, t)], l = lapOf(chosen), done = l && D.laps[chosen][D.laps[chosen].indexOf(l) - 1];
    const bar = (v, col, lab) => `<div class="tl"><span>${lab}</span><div><i style="width:${Math.max(0, Math.min(100, v || 0))}%;background:${col}"></i></div></div>`;
    put(box, `<div class="rp-card" style="--c:${ink(d.col)}"><button class="modal-close" data-x aria-label="Auswahl aufheben">✕</button><div class="muted small">${esc(d.team)}</div><h3>${esc(d.name)}</h3>
      <div class="rp-speed"><b>${c ? Math.round(c.speed) : '–'}</b><span>km/h</span><b>${c ? c.n_gear || 'N' : '–'}</b><span>Gang</span></div>
      ${bar(c?.throttle, 'var(--good)', 'Gas')}${bar(c && (c.brake > 1 ? c.brake : c.brake * 100), 'var(--bad)', 'Bremse')}
      ${done ? `<div class="small muted">Runde ${done.n}: ${done.s.map((x, i) => `S${i + 1} ${x ? x.toFixed(3) : '–'}`).join(' · ')}</div>` : ''}</div>`);
  }
  function drawFeed() {
    const src = feed === 'rc' ? D.rc : D.radio, upto = lastBefore(src, t);
    const html = src.slice(Math.max(0, upto - 39), upto + 1).reverse().map(m => feed === 'rc'
      ? `<div><span class="muted small">${m.lap ? 'R' + m.lap + ' · ' : ''}${wall(m.t)}</span> <span class="rc-flag" style="color:${FLAG_COL[m.flag] || 'var(--muted)'}">${esc(m.flag || '')}</span><br>${esc(m.message)}</div>`
      : `<button class="rp-radio" data-u="${esc(m.url)}"><i style="background:${ink(D.drv[m.n]?.col || '#888888')}"></i><b>${esc(D.drv[m.n]?.tla || m.n)}</b><span class="muted small">${wall(m.t)}</span><span class="pl">▶ Anhören</span></button>`).join('');
    put($('#rp-feed'), html || `<p class="muted small">${feed === 'rc' ? 'Noch keine Meldungen.' : 'Bis hierhin kein Funk.'}</p>`);
  }
  // Einblendung über der Karte: neueste Meldung oder neuester Funkspruch
  function toast() {
    const m = D.rc[lastBefore(D.rc, t)], r = D.radio[lastBefore(D.radio, t)], hold = 9000 * Math.min(speed, 5);
    const useR = r && t - r.t < hold && (!m || r.t >= m.t), useM = !useR && m && t - m.t < hold;
    put($('#rp-toast'), useR ? `<b style="color:${ink(D.drv[r.n]?.col || '#888888')}">🎙 ${esc(D.drv[r.n]?.tla || r.n)}</b> Boxenfunk`
      : useM ? `<b style="color:${FLAG_COL[m.flag] || 'var(--muted)'}">${esc(m.flag || 'Rennleitung')}</b> ${esc(m.message)}` : '');
    if (r && r.t > spoken && playing && auto && speed <= 2 && t - r.t < 3000) say(r.url);
    spoken = Math.max(spoken, t);
  }
  function say(url) { radio.src = url; radio.play().catch(() => {}); }

  function drawLine() {
    const c = $('#rp-line'), w = c.clientWidth, dpr = devicePixelRatio || 1;
    if (!w) return;
    c.width = w * dpr; c.height = 34 * dpr;
    const x = c.getContext('2d'), css = getComputedStyle(document.documentElement), v = k => css.getPropertyValue(k).trim(), X = q => (q - D.t0) / (D.t1 - D.t0) * w;
    x.scale(dpr, dpr);
    x.fillStyle = v('--panel2'); x.fillRect(0, 12, w, 10);
    const col = { yellow: '--f-yellow', sc: '--f-amber', vsc: '--f-amber', red: '--f-red' };
    D.states.forEach((s, i) => { if (col[s.st]) { x.fillStyle = v(col[s.st]); x.fillRect(X(Math.max(s.t, D.t0)), 12, Math.max(2, X(D.states[i + 1]?.t ?? D.t1) - X(Math.max(s.t, D.t0))), 10); } });
    x.fillStyle = v('--muted'); x.font = '10px sans-serif'; x.textAlign = 'center';
    if (D.isRace) D.lapStart.forEach((q, n) => { if (n % 10 === 0 || n === 1) { x.fillRect(X(q), 10, 1, 14); x.fillText(String(n), X(q), 33); } });
    x.fillStyle = v('--blue');
    D.radio.forEach(r => { x.beginPath(); x.arc(X(r.t), 5, 2.2, 0, 7); x.fill(); });
  }

  // ---- Bedienung
  function pick(n) { chosen = String(n) === chosen ? null : String(n); map.select(chosen); for (const k in rows) rows[k].el.classList.toggle('on', k === chosen); wantTele(cid(t)); panel(); }
  function play(on = !playing) { playing = on; $('#rp-play').textContent = on ? '❚❚' : '▶'; $('#rp-play').classList.toggle('on', on); if (!on) radio.pause(); }
  function seek(to) { t = Math.max(D.t0, Math.min(D.t1, to)); spoken = t; radio.pause(); clearTimeout(settle); settle = setTimeout(() => stale(token) || need(), 300); frame(); panel(); toast(); }
  function setSpeed(s) { speed = s; $$('#rp-speed button').forEach(b => b.classList.toggle('active', +b.dataset.s === s)); }
  function need() { const i = cid(t); want(i); want(i + 1); if (speed >= 10) want(i + 2); wantTele(i); if (t - D.t0 - i * CHUNK > CHUNK * 0.7) wantTele(i + 1); }
  $('#rp-play').onclick = () => play();
  $$('.rp-ctl [data-j]').forEach(b => (b.onclick = () => seek(t + +b.dataset.j)));
  $('#rp-speed').onclick = e => { const s = +e.target.dataset.s; if (s) setSpeed(s); };
  $('#rp-seek').oninput = e => seek(+e.target.value);
  $('#rp-jump').onchange = e => { seek(D.lapStart[+e.target.value]); e.target.blur(); };
  $('#rp-auto').onchange = e => { auto = e.target.checked; remember('f1:radioauto', auto ? null : '0'); if (!auto) radio.pause(); };
  $('.rp-tabs').onclick = e => { const f = e.target.dataset.f; if (!f) return; feed = f; $$('.rp-tabs button').forEach(b => b.classList.toggle('active', b.dataset.f === f)); $('.rp-auto').classList.toggle('hidden', f !== 'radio'); drawFeed(); };
  $('#rp-feed').onclick = e => { const b = e.target.closest('[data-u]'); if (b) say(b.dataset.u); };
  $('#rp-drv').onclick = e => { if (e.target.closest('[data-x]')) pick(chosen); };
  const keys = e => {
    if (e.target.matches('select, input:not([type=range]), textarea') || e.ctrlKey || e.metaKey || e.altKey || !$('#modal').classList.contains('hidden')) return;
    const step = e.shiftKey ? 60e3 : 10e3, i = SPEEDS.indexOf(speed);
    const act = { ' ': () => play(), ArrowLeft: () => seek(t - step), ArrowRight: () => seek(t + step), ArrowUp: () => setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, i + 1)]), ArrowDown: () => setSpeed(SPEEDS[Math.max(0, i - 1)]) }[e.key];
    if (act) { e.preventDefault(); act(); }
  };
  // Firefox löst einen Knopf mit der Leertaste erst beim Loslassen aus – sonst schaltete sie doppelt
  const keyup = e => { if (e.key === ' ' && e.target.matches('button')) e.preventDefault(); };
  document.addEventListener('keydown', keys, true);
  document.addEventListener('keyup', keyup, true);
  addEventListener('resize', drawLine);
  state.cleanup.push(() => { document.removeEventListener('keydown', keys, true); document.removeEventListener('keyup', keyup, true); clearTimeout(settle); removeEventListener('resize', drawLine); radio.pause(); radio.src = ''; chunks.clear(); tele.clear(); });

  function loop(now) {
    if (stale(token)) return;
    const dt = Math.min(250, now - last);
    last = now;
    // Wartet auf fehlende Positionen, statt mit leeren Punkten weiterzulaufen
    if (playing && chunks.get(cid(t))?.by) { t += dt * speed; if (t >= D.t1) { t = D.t1; play(false); } }
    frame();
    // Beim Ziehen am Regler nicht jede Zwischenstelle laden, erst die, an der er liegen bleibt
    if (now - slow > 250) { slow = now; if (playing) need(); panel(); toast(); }
    requestAnimationFrame(loop);
  }
  if (D.isRace) t = D.lights - 5e3; else t = D.t0;
  spoken = t;
  need(); drawLine(); panel();
  requestAnimationFrame(loop);

  return {
    add(ep, list) {
      if (ep === 'stints') for (const s of list) (D.stints[s.driver_number] ||= []).push(s);
      // OpenF1 nennt den Zeitpunkt der Ausfahrt; die Einfahrt liegt um die Gassenzeit davor
      if (ep === 'pit') for (const p of list) { const out = ts(p.date), d = (p.lane_duration ?? p.pit_duration ?? 0) * 1000; if (d < 600e3) (D.pits[p.driver_number] ||= []).push({ in: out - d, out }); }
      if (ep === 'team_radio') D.radio = list.map(r => ({ t: ts(r.date), n: r.driver_number, url: r.recording_url })).sort((a, b) => a.t - b.t);
      if (ep === 'weather') D.weather = list.map(w => ({ ...w, t: ts(w.date) })).sort((a, b) => a.t - b.t);
      if (ep === 'session_result') for (const r of list) if (r.dnf || r.dns || r.dsq) D.out[r.driver_number] = !r.dsq;
      if (ep === 'intervals') { for (const g of list) (D.gaps[g.driver_number] ||= []).push({ t: ts(g.date), g: g.gap_to_leader, i: g.interval }); Object.values(D.gaps).forEach(a => a.sort((x, y) => x.t - y.t)); }
      drawLine(); panel();
    },
  };
}

// ---------------------------------------------------------------- Startseite: zwei Minuten echtes Rennen in Schleife
const homeClip = {};
async function homeMap(race) {
  const token = render.token, box = $('#home-map');
  try {
    const clip = await (homeClip[race.date] ||= (async () => {
      const list = await of1(`/sessions?year=${race.season}`, 30 * MIN);
      const ses = list.find(x => x.session_name === 'Race' && Math.abs(Date.parse(race.date) - new Date(x.date_start)) < 1.5 * DAY);
      if (!ses || !TRACKS[ses.circuit_key]) return null;
      const from = ts(ses.date_start) + 40 * MIN, iso = x => new Date(x).toISOString();
      const [drivers, loc] = await Promise.all([of1(`/drivers?session_key=${ses.session_key}`, DAY), of1(`/location?session_key=${ses.session_key}&date>=${iso(from)}&date<${iso(from + CHUNK)}`, 0)]);
      const geo = trackGeo(TRACKS[ses.circuit_key]), cars = {};
      for (const q of loc) if (q.x || q.y) { const [x, y] = geo.view(q.x / 10, q.y / 10); (cars[q.driver_number] ||= []).push({ t: ts(q.date) - from, x, y }); }
      for (const d of drivers) if (cars[d.driver_number]) { cars[d.driver_number].sort((a, b) => a.t - b.t); cars[d.driver_number].d = d; }
      return Object.keys(cars).length ? { track: TRACKS[ses.circuit_key], cars, from } : null;
    })());
    if (!clip || stale(token) || !box?.isConnected) return;
    const map = createMap(box, clip.track), t0 = performance.now();
    box.insertAdjacentHTML('beforeend', `<span class="hm-note">Echte Positionen aus dem Rennen, ab ${new Date(clip.from).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</span>`);
    let tidy = 0;
    const loop = now => {
      if (stale(token)) return;
      const t = (now - t0) % (CHUNK - 2000), list = [];
      for (const [n, a] of Object.entries(clip.cars)) {
        if (!a.d) continue;
        const i = Math.max(0, lastBefore(a, t)), p = a[i], q = a[i + 1] || p, f = q.t > p.t ? Math.min(1, Math.max(0, (t - p.t) / (q.t - p.t))) : 0;
        list.push({ id: n, x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, tla: a.d.name_acronym, col: hexCol(a.d.team_colour) });
      }
      map.cars(list);
      if (now - tidy > 400) { tidy = now; map.declutter(list.map(c => c.id)); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } catch { delete homeClip[race.date]; } // Bei gesperrtem OpenF1 bleibt die Streckenform stehen
}
