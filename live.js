'use strict';
// Live-Timing und News – beides kommt vom F1-Hub-Server auf dem N100

const SERVER = (() => {
  try { const o = localStorage.getItem('f1:server'); if (o) return o.replace(/\/$/, ''); } catch {}
  // Eine https-Seite (GitHub Pages) darf keinen http-Server im Heimnetz abfragen
  if (location.protocol === 'https:') return null;
  if (location.protocol.startsWith('http') && !['localhost', '127.0.0.1'].includes(location.hostname)) return location.origin;
  return 'http://192.168.178.72:8790';
})();

const noServerNote = what => `<div class="note">${what} läuft über deinen F1-Hub-Server auf dem N100 und funktioniert nur im Heimnetz.
  Öffne dafür <a href="http://192.168.178.72:8790/#/${state.route}">http://192.168.178.72:8790</a>.</div>`;
const serverDown = () => `<div class="error">Der F1-Hub-Server (${esc(SERVER)}) ist gerade nicht erreichbar. Ist der N100 an und bist du im Heimnetz?</div>`;

async function api(path) {
  const r = await fetch(SERVER + path, { cache: 'no-store' });
  if (r.status === 204) return null;
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

function ago(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std.`;
  return `vor ${Math.floor(s / 86400)} Tg.`;
}

// ---------------------------------------------------------------- Live-Status im Menü
let lastStatus = null;
async function statusLoop() {
  try { lastStatus = await api('/api/live/status'); } catch { lastStatus = null; }
  const on = Boolean(lastStatus?.active && lastStatus.connected);
  const nav = $('#nav-live');
  nav.classList.toggle('hidden', !on);
  nav.title = on ? `${lastStatus.meeting} – ${lastStatus.session}` : '';
  banner();
}
function banner() {
  $('#live-banner')?.remove();
  const s = lastStatus;
  if (!s?.active || !s.connected || state.route !== 'overview') return;
  $('#view').insertAdjacentHTML('afterbegin', `<a id="live-banner" class="live-banner" href="#/live">
    <span class="live-dot"></span><b>LIVE:</b> ${esc(s.meeting)} – ${esc(SESSION_DE[s.session] || s.session)} <span class="muted">· Live-Timing öffnen →</span></a>`);
}
// Banner nach jedem Aufbau der Übersicht wieder einsetzen
const overviewAfter = views.overview.after;
views.overview.after = async (...a) => {
  overviewAfter?.(...a);
  banner();
  const box = $('#home-news');
  if (!SERVER || !box) return;
  const n = await api('/api/news').catch(() => null);
  if (!n?.items?.length || !box.isConnected) return;
  const de = n.items.filter(x => x.lang === 'de');
  const items = (de.length > 4 ? de : n.items).slice(0, 6);
  box.innerHTML = `<div class="sec-head"><h2>News</h2><a href="#/news">Alle →</a></div>${items.map((x, i) => `<a class="news-line${i ? '' : ' first'}" href="${esc(x.link)}" target="_blank" rel="noopener">${!i && x.image ? `<img src="${esc(x.image)}" alt="" onerror="this.remove()">` : ''}<b>${esc(x.title)}</b><span class="small muted">${esc(x.source)} · ${ago(x.date)}</span></a>`).join('')}`;
};

// ---------------------------------------------------------------- Live-Timing
const TRACK = {
  1: ['Grün', 'var(--f-green)'], 2: ['Gelb', 'var(--f-yellow)'], 4: ['Safety Car', 'var(--f-amber)'], 5: ['Rote Flagge', 'var(--f-red)'],
  6: ['Virtual Safety Car', 'var(--f-amber)'], 7: ['VSC endet', 'var(--f-yellow)'],
};
const SESSION_STATUS = { Inactive: 'Noch nicht gestartet', Started: 'Läuft', Aborted: 'Unterbrochen', Finished: 'Beendet', Finalised: 'Abgeschlossen', Ends: 'Beendet' };
const SESSION_DE = { Race: 'Rennen', Qualifying: 'Qualifying', 'Sprint Qualifying': 'Sprint-Qualifying', Sprint: 'Sprint', 'Practice 1': '1. Training', 'Practice 2': '2. Training', 'Practice 3': '3. Training' };
const TYRE_LETTER = { SOFT: 'S', MEDIUM: 'M', HARD: 'H', INTERMEDIATE: 'I', WET: 'W' };

// Mini-Sektoren: 24 Segmente pro Runde, 8 je Sektor. Die Status-Codes sind
// undokumentiert und wurden gegen den Live-Feed gemessen. Vor dem Start traten
// nur 2048 und 2064 auf (Outlap: [2064,2064,2064,2048,2048,...]), unter grüner
// Flagge kamen 2049 und 2051 dazu. Das Verhältnis bestätigt die Zuordnung:
// 2049 x2164 gegen 2051 x82, Lila ist also rund 26-mal seltener als Grün,
// genau wie es für "schnellste Zeit aller Fahrer" sein muss.
// Unbekannte Codes bleiben absichtlich grau statt falsch eingefärbt.
const SEGMENT = {
  0: '',             // noch nicht befahren
  2048: 'm-yellow',  // Segment absolviert
  2049: 'm-green',   // persönliche Bestzeit
  2051: 'm-purple',  // Bestzeit aller Fahrer
  2064: 'm-blue',    // Boxengasse / Outlap
};

const vals = x => (Array.isArray(x) ? x : x ? Object.values(x) : []);
const timeCls = o => (o?.OverallFastest ? 'purple' : o?.PersonalFastest ? 'green' : '');

let liveData = null;
let liveDelay = Math.max(0, Math.min(120, +recall('f1:delay') || 0));

views.live = async () => {
  if (!SERVER) return `<h1>Live-Timing</h1>${noServerNote('Das Live-Timing')}`;
  return `<div id="live-root">${loading('Verbinde mit dem Live-Timing …')}</div>`;
};
views.live.after = () => {
  if (!SERVER) return;
  const token = render.token;
  liveData = null; liveMap = null; liveCars = {};
  // Der Server schickt Änderungen von selbst. Die TV-Verzögerung hält jede Nachricht so lange zurück,
  // wie das Fernsehbild hinterherhinkt; der erste volle Stand erscheint sofort.
  let queue = [], tries = 0;
  const src = new EventSource(`${SERVER}/api/live/stream`);
  const take = m => {
    liveData = m.full || !liveData ? m : { ...liveData, ...m, data: { ...liveData.data, ...m.data } };
    if (m.data.TimingData) trackLiveCars(liveData.data);
    liveDirty = true;
  };
  src.onmessage = e => {
    tries = 0;
    const m = JSON.parse(e.data);
    if (!liveData) return take(m);
    queue.push({ at: Date.now(), m });
  };
  // Der Browser verbindet von selbst neu; erst nach dem dritten Fehlschlag Bescheid geben
  // readyState 2: der Server hat die Verbindung abgelehnt, dann versucht es der Browser nicht noch einmal
  src.onerror = () => {
    if ((++tries < 3 && src.readyState !== 2) || stale(token)) return;
    const root = $('#live-root');
    liveData = null; liveMap = null; queue = []; root._key = null;
    root.innerHTML = serverDown();
  };
  state.cleanup.push(() => src.close());
  $('#live-root').onclick = e => {
    const b = e.target.closest('.live-tabs button');
    if (b) { liveTab = b.dataset.tab; remember('f1:livetab', liveTab); liveDirty = true; return; }
    const d = e.target.closest('[data-delay]');
    if (d) { liveDelay = Math.max(0, Math.min(120, liveDelay + +d.dataset.delay)); remember('f1:delay', liveDelay || null); $('#live-delay').textContent = `${liveDelay} s`; }
  };
  state.timers.push(setInterval(() => {
    while (queue.length && Date.now() - queue[0].at >= liveDelay * 1000) take(queue.shift().m);
    if (liveDirty && liveData) { liveDirty = false; drawLive(); }
  }, 200));
  state.timers.push(setInterval(tickClock, 1000));
  const loop = () => { if (stale(token)) return; moveLiveCars(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
};
let liveDirty = false, liveMap = null, liveCars = {};
// Farben kommen aus dem Feed und landen in style – nur echte Farbwerte durchlassen
const hexCol = c => (/^[0-9a-f]{6}$/i.test(c || '') ? '#' + c : '#888888');
const setHtml = (el, html) => { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } };

// ---------------------------------------------------------------- Autos auf der Karte
// Freie Positionsdaten gibt es live nicht (I-06). Aber jede Mini-Sektor-Meldung sagt, dass ein Auto
// gerade eine bekannte Stelle der Strecke passiert hat. Dazwischen fährt der Punkt mit der letzten
// Rundenzeit weiter und wartet spätestens an der nächsten Grenze auf die nächste Meldung.
function trackLiveCars(d) {
  const now = performance.now();
  for (const [num, t] of Object.entries(d.TimingData?.Lines || {})) {
    const c = liveCars[num] ||= { n: 0, k: null, at: now, idx: null, shown: null };
    c.off = Boolean(t.Retired || t.KnockedOut);
    c.pit = Boolean(t.InPit);
    c.stop = Boolean(t.Stopped);
    c.lap = lapMs(t.LastLapTime?.Value) || lapMs(t.BestLapTime?.Value) || 90e3;
    c.n = vals(t.Sectors).reduce((a, s) => a + vals(s.Segments).length, 0);
    const p = d.Passed?.[num];
    // Aus der Box kommt ein Auto ohne Ort zurück, bis es den ersten Mini-Sektor meldet
    if (!p) c.idx = null;
    else if (p.k !== c.k) { c.k = p.k; c.idx = p.i; c.at = now; }
  }
}
const lapMs = s => { const m = /^(?:(\d+):)?(\d+)\.(\d+)$/.exec(s || ''); return m ? ((+m[1] || 0) * 60 + +m[2]) * 1000 + +m[3].padEnd(3, '0') : 0; };
// Ende des Mini-Sektors i als Rundenanteil; passt die Zahl nicht zur Strecke, gleichmäßig verteilen
const segEnd = (trk, i, n) => (i < 0 ? 0 : i >= n - 1 ? 1 : trk.m.length === n - 1 ? trk.m[i] / 1000 : (i + 1) / n);
function carFraction(c, trk, geo, now) {
  const n = c.n, i = c.idx, a = i >= n - 1 ? 0 : segEnd(trk, i, n), b = segEnd(trk, i >= n - 1 ? 0 : i + 1, n);
  const f = c.stop ? a : geo.fracAt(Math.min(geo.timeAt(b), geo.timeAt(a) + (now - c.at) / c.lap));
  if (c.shown == null) return (c.shown = f);
  // Sanft aufholen, nie rückwärts fahren
  // War die Seite im Hintergrund, stand die Animation still: dann gleich an die richtige Stelle
  if (now - (c.seen || now) > 2000) { c.seen = now; return (c.shown = f); }
  const gap = ((f - c.shown) % 1 + 1) % 1, dt = (now - (c.seen || now)) / 1000;
  c.seen = now;
  if (gap < 0.5) c.shown = (c.shown + gap * Math.min(1, dt * 4)) % 1;
  return c.shown;
}
function moveLiveCars() {
  if (!liveMap || !liveData?.active) return;
  const now = performance.now(), drv = liveData.data.DriverList || {}, lines = liveData.data.TimingData?.Lines || {}, list = [];
  for (const [num, c] of Object.entries(liveCars)) {
    if (c.off || c.pit || !c.n || c.idx == null) { c.shown = null; continue; }
    const [x, y] = liveMap.geo.at(carFraction(c, liveMap.track, liveMap.geo, now));
    list.push({ id: num, x, y, tla: drv[num]?.Tla || num, col: hexCol(drv[num]?.TeamColour), dim: c.stop });
  }
  liveMap.cars(list);
  if (now - (liveMap.tidy || 0) > 300) { liveMap.tidy = now; liveMap.declutter(list.map(c => c.id).sort((a, b) => (+lines[a]?.Position || 99) - (+lines[b]?.Position || 99))); }
}

function remaining() {
  const c = liveData?.data.ExtrapolatedClock;
  if (!c?.Remaining) return '';
  const [h, m, s] = c.Remaining.split(':').map(Number);
  let sec = h * 3600 + m * 60 + s;
  if (c.Extrapolating) sec -= (Date.now() - Date.parse(c.Utc)) / 1000 - liveDelay;
  sec = Math.max(0, Math.round(sec));
  return `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}
function tickClock() { const el = $('#live-clock'); if (el) el.textContent = remaining(); }

// WeatherData liefert sieben Felder – bisher wurden drei davon angezeigt
const COMPASS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
function weatherStrip(w) {
  if (!w || w.AirTemp == null) return '';
  const cell = (label, value, unit, cls = '') =>
    `<div class="${cls}"><span>${label}</span><b>${esc(value)}</b>${unit ? `<u>${unit}</u>` : ''}</div>`;
  const wet = w.Rainfall && w.Rainfall !== '0';
  return `<div class="wx">
    ${cell('Luft', w.AirTemp, '°C')}
    ${cell('Strecke', w.TrackTemp, '°C')}
    ${cell('Luftfeuchte', w.Humidity, '%')}
    ${cell('Wind', w.WindSpeed, `m/s ${COMPASS[Math.round(((+w.WindDirection || 0) % 360) / 45) % 8]}`)}
    ${cell('Druck', w.Pressure, 'hPa')}
    ${cell('Regen', wet ? 'Ja' : 'Nein', '', wet ? 'wet' : '')}
  </div>`;
}

// Eine Tabellenzeile je Fahrer. Aus drawLive ausgelagert, damit der Zeilenbau
// ohne DOM getestet werden kann und drawLive wieder lesbar bleibt.
function timingRows(d, isRace, isQuali) {
  const drivers = d.DriverList || {};
  const timing = d.TimingData?.Lines || {};
  const app = d.TimingAppData?.Lines || {};
  const part = d.TimingData?.SessionPart;
  return Object.entries(timing)
    .map(([num, t]) => ({ num, t, drv: drivers[num] || {}, app: app[num] || {} }))
    .sort((a, b) => (+a.t.Position || +a.t.Line || 99) - (+b.t.Position || +b.t.Line || 99))
    .map(({ num, t, drv, app: ta }) => {
      const col = hexCol(drv.TeamColour);
      const stints = vals(ta.Stints);
      const cur = stints.at(-1) || {};
      const tyre = cur.Compound ? `<span class="tyre t-${esc(cur.Compound)}" title="${esc(cur.Compound)}${cur.New === 'false' ? ' (gebraucht)' : ''}">${TYRE_LETTER[cur.Compound] || '?'}</span><span class="muted small">${cur.TotalLaps ?? ''}</span>` : '';
      const flags = t.Retired ? '<span class="badge">AUS</span>' : t.Stopped ? '<span class="badge">STOPP</span>' : t.InPit ? '<span class="badge sprint">BOX</span>' : t.PitOut ? '<span class="badge">OUT</span>' : t.KnockedOut ? '<span class="badge">RAUS</span>' : '';
      let gap, interval;
      if (isQuali) {
        const best = vals(t.BestLapTimes)[(part || 1) - 1]?.Value || t.BestLapTime?.Value || '';
        gap = esc(best);
        interval = esc(vals(t.Stats)[(part || 1) - 1]?.TimeDiffToFastest || t.TimeDiffToFastest || '');
      } else if (isRace) {
        gap = esc(t.GapToLeader || '');
        interval = esc(t.IntervalToPositionAhead?.Value || '');
      } else {
        gap = esc(t.BestLapTime?.Value || '');
        interval = esc(t.TimeDiffToFastest || '');
      }
      const secList = vals(t.Sectors);
      const sectors = secList.map(s => `<td class="sec hide-md ${timeCls(s)}">${esc(s.Value || '')}</td>`).join('');
      const mini = secList.map((s, i) => {
        const segs = vals(s.Segments).map(g => `<i class="${SEGMENT[g.Status] || ''}"></i>`).join('');
        return `<div class="g" title="Sektor ${i + 1}${s.Value ? ` – ${esc(s.Value)}` : ''}">${segs}</div>`;
      }).join('');
      return `<tr class="${t.Retired || t.KnockedOut ? 'out' : ''}">
        <td class="pos">${esc(t.Position || '')}</td>
        <td><span class="teambar" style="background:${col}"></span><b>${esc(drv.Tla || num)}</b> <span class="muted small hide-sm">${esc(drv.LastName || '')}</span> ${flags}</td>
        <td class="num">${gap}</td><td class="num">${interval}</td>
        <td class="num ${timeCls(t.LastLapTime)}">${esc(t.LastLapTime?.Value || '')}</td>
        ${isRace ? `<td class="num ${timeCls(t.BestLapTime)}">${esc(t.BestLapTime?.Value || '')}</td>` : ''}
        <td><div class="ms">${mini}</div></td>
        ${sectors}
        <td class="nowrap">${tyre}</td>
        ${isRace ? `<td class="num">${t.NumberOfPitStops ?? ''}</td>` : `<td class="num">${t.NumberOfLaps ?? ''}</td>`}
      </tr>`;
    }).join('');
}

// ---------------------------------------------------------------- Stints
let liveTab = (() => { try { return localStorage.getItem('f1:livetab') || 'timing'; } catch { return 'timing'; } })();
const COMPOUND_DE = { SOFT: 'Soft', MEDIUM: 'Medium', HARD: 'Hard', INTERMEDIATE: 'Intermediate', WET: 'Wet' };

// TimingAppData.Stints enthält die komplette Reifenhistorie; die Zeitentabelle zeigt
// davon nur den letzten Eintrag.
//
// Zwei Eigenheiten der Daten, beide am Live-Feed nachgemessen:
// TotalLaps zählt die Runden auf dem Reifen einschließlich seiner Vorbelastung, und
// StartLaps sagt, wie viele davon beim Aufziehen schon drauf waren – gefahren wurde in
// diesem Stint also die Differenz. Und ein Boxenstopp ohne Reifenwechsel erzeugt einen
// zusätzlichen Eintrag mit TyresNotChanged="1", während der alte Eintrag weiterzählt:
// bei einem Fahrer stieg dessen TotalLaps über vier Runden von 20 auf 23, während der
// neue Eintrag bei 6 stehenblieb. Solche Einträge sind kein zweiter Reifensatz und
// fliegen raus – sonst zeigt der Verlauf Wechsel an, die nie stattgefunden haben.
// Mit dieser Regel stimmt die Summe bei allen 22 Fahrern auf höchstens eine Runde.
function stintRows(d) {
  const drivers = d.DriverList || {};
  const pits = d.PitStops || {};
  const app = d.TimingAppData?.Lines || {};
  const timing = d.TimingData?.Lines || {};
  const rows = Object.entries(app)
    .map(([num, ta]) => ({
      num, drv: drivers[num] || {}, t: timing[num] || {},
      stints: vals(ta.Stints).filter(s => s.Compound && s.TyresNotChanged !== '1'),
    }))
    .sort((a, b) => (+a.t.Position || +a.t.Line || 99) - (+b.t.Position || +b.t.Line || 99));
  // Alle Zeilen auf denselben Maßstab: sonst bekäme ein nach fünf Runden
  // ausgefallener Fahrer denselben Balken wie der Führende.
  const driven = r => r.stints.reduce((n, s) => n + Math.max(0, (+s.TotalLaps || 0) - (+s.StartLaps || 0)), 0);
  const longest = Math.max(1, ...rows.map(driven));
  return rows
    .map(({ num, drv, t, stints }) => {
      const bar = stints.map((s, i) => {
        const age = +s.TotalLaps || 0;
        const before = +s.StartLaps || 0;
        const laps = Math.max(0, age - before);
        const used = before > 0 || s.New === 'false';
        const current = i === stints.length - 1;
        const title = [COMPOUND_DE[s.Compound] || s.Compound, `${laps} Runden gefahren`,
          used ? `gebraucht aufgezogen, Reifenalter ${age}` : 'neu',
          s.LapTime ? `beste Runde ${s.LapTime}` : '']
          .filter(Boolean).join(' · ');
        return `<div class="stint st-${esc(s.Compound)}${used ? ' used' : ''}${current ? ' now' : ''}"
          style="flex:${laps || 1}" title="${esc(title)}">${TYRE_LETTER[s.Compound] || '?'} ${laps}</div>`;
      }).join('');
      return `<tr class="${t.Retired || t.KnockedOut ? 'out' : ''}">
        <td class="pos">${esc(t.Position || '')}</td>
        <td class="nowrap"><span class="teambar" style="background:#${esc(drv.TeamColour || '888888')}"></span><b>${esc(drv.Tla || num)}</b> <span class="muted small hide-sm">${esc(drv.LastName || '')}</span></td>
        <td class="num">${stints.length || ''}</td>
        <td class="num">${t.NumberOfPitStops ?? ''}</td>
        <td class="nowrap">${(pits[num] || []).map(x =>
          `<span class="pit"><span class="muted">R${esc(x.lap)}</span> ${esc(x.duration)}&thinsp;s</span>`).join(' ') || ''}</td>
        <td><div class="stint-bar" style="width:${(driven({ stints }) / longest * 100).toFixed(1)}%">${bar || '<span class="muted small">keine Reifendaten</span>'}</div></td>
      </tr>`;
    }).join('');
}

// ---------------------------------------------------------------- WM-Stand, wenn das Rennen jetzt endete
const POINTS = { Race: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], Sprint: [8, 7, 6, 5, 4, 3, 2, 1] };
let wmBase = null, wmAt = 0;
function wmRows(d, kind) {
  // Alle zehn Minuten auffrischen: zwischen Sprint und Rennen ändert sich der Ausgangsstand
  if (Date.now() - wmAt > 10 * MIN) {
    wmAt = Date.now();
    driverStandings(NOW_YEAR).then(x => { wmBase = x; liveDirty = true; }).catch(() => { wmAt = Date.now() - 9.5 * MIN; });
  }
  if (!wmBase) return '<tr><td colspan="6" class="muted">Lade WM-Stand …</td></tr>';
  const now = Object.values(d.TimingData?.Lines || {}).filter(t => !t.Retired), byTla = {};
  for (const t of now) byTla[d.DriverList?.[t.RacingNumber]?.Tla] = POINTS[kind][+t.Position - 1] || 0;
  const base = new Map(wmBase.map((x, i) => [x.Driver.code, { name: driverName(x.Driver), col: teamColor(x.Constructors.at(-1)?.constructorId), pts: +x.points, was: i + 1 }]));
  // Wer noch keine Punkte hat, fehlt vor dem ersten Rennen im WM-Stand
  for (const x of Object.values(d.DriverList || {})) if (x.Tla && !base.has(x.Tla)) base.set(x.Tla, { name: esc(x.BroadcastName || x.Tla), col: hexCol(x.TeamColour), pts: 0, was: null });
  return [...base].map(([tla, x]) => ({ ...x, add: byTla[tla] || 0, sum: x.pts + (byTla[tla] || 0) })).sort((a, b) => b.sum - a.sum || (a.was || 99) - (b.was || 99))
    .map((x, i) => {
      const up = x.was ? x.was - i - 1 : 0;
      return `<tr><td class="pos">${i + 1}</td><td>${up > 0 ? `<span class="gain">▲${up}</span>` : up < 0 ? `<span class="loss">▼${-up}</span>` : ''}</td><td><span class="teambar" style="background:${x.col}"></span>${x.name}</td><td class="num muted">${x.pts}</td><td class="num gain">${x.add ? '+' + x.add : ''}</td><td class="num"><b>${x.sum}</b></td></tr>`;
    }).join('');
}

// Gerüst einmal aufbauen, danach nur geänderte Teile ersetzen – sonst bräche jede Aktualisierung den
// laufenden Boxenfunk ab und die Listen sprängen nach oben
function liveFrame(root, trk) {
  root.innerHTML = `<div class="live-head"><div id="lv-title"></div><div class="live-chips" id="lv-chips"></div></div>
    <div id="lv-wx"></div><div id="lv-note"></div>
    <div class="live-top"><section class="card" id="lv-mapcard"><div id="lv-map"></div>
        <p class="small muted">Orte aus den Mini-Sektor-Meldungen berechnet, nicht per GPS. Echte Positionen zeigt nach der Session die <a href="#/replay">Wiederholung</a>.</p></section>
      <section class="card"><h2>Rennleitung</h2><div class="rc-list" id="lv-rc"></div></section>
      <section class="card" id="lv-radiocard"><h2>Boxenfunk</h2><div class="radio-list" id="lv-radio"></div></section></div>
    <div class="live-tabs" id="lv-tabs"></div><div class="card" id="lv-body"></div>`;
  liveMap = null;
  if (trk) { liveMap = createMap($('#lv-map'), trk); liveMap.track = trk; }
  $('#lv-mapcard').classList.toggle('hidden', !trk);
}

function drawLive() {
  const root = $('#live-root');
  if (!root || !liveData) return;
  const { data: d, active, connected, staticBase } = liveData;
  const info = d.SessionInfo || {};
  if (!info.Key) { root._key = null; root.innerHTML = '<h1>Live-Timing</h1><p class="muted">Noch keine Daten vom Live-Timing.</p>'; return; }
  const type = info.Type, isRace = type === 'Race', isQuali = type === 'Qualifying';
  const key = `${info.Key}|${active}`;
  if (root._key !== key) { root._key = key; liveCars = {}; trackLiveCars(d); liveFrame(root, active ? TRACKS[info.Meeting?.Circuit?.Key] : null); }
  const ts = TRACK[d.TrackStatus?.Status] || [d.TrackStatus?.Message || '–', 'var(--muted)'];
  const st = d.SessionStatus?.Status, drivers = d.DriverList || {}, name = SESSION_DE[info.Name] || info.Name || '';
  const utc = s => +new Date(s + (/Z$/.test(s) ? '' : 'Z'));

  setHtml($('#lv-title'), `<div class="kicker">${active ? '<span class="live-dot"></span>Live' : 'Letzte Session'} · ${esc(info.Meeting?.Name || '')}</div><h1>${esc(name)}</h1>
    <div class="muted small">${esc(info.Meeting?.Circuit?.ShortName || '')} · ${esc(SESSION_STATUS[st] || st || '')}${connected ? '' : ' · <span style="color:var(--bad)">Verbindung zum F1-Server getrennt</span>'}</div>`);
  setHtml($('#lv-chips'), `<div class="chip" style="border-color:${ts[1]};color:${ts[1]}">⚑ ${esc(ts[0])}</div>
    ${d.LapCount ? `<div class="chip">Runde <b>${esc(d.LapCount.CurrentLap)}</b> / ${esc(d.LapCount.TotalLaps)}</div>` : ''}
    ${d.ExtrapolatedClock ? '<div class="chip">⏱ <b id="live-clock"></b></div>' : ''}
    ${active ? `<div class="chip" title="Hält die Daten zurück, bis dein Fernsehbild so weit ist">TV-Verzögerung <button data-delay="-5" aria-label="5 Sekunden weniger">−</button><b id="live-delay">${liveDelay} s</b><button data-delay="5" aria-label="5 Sekunden mehr">+</button></div>` : ''}`);
  tickClock();
  setHtml($('#lv-wx'), weatherStrip(d.WeatherData || {}));
  setHtml($('#lv-note'), active ? '' : `<p class="note">Gerade läuft keine Session. Angezeigt wird der letzte Stand von ${esc(info.Meeting?.Name || '')} – ${esc(name)}. <a href="#/replay/${esc(info.Key)}">Als Wiederholung mit Karte ansehen →</a></p>`);
  if (liveMap) {
    const msgs = (d.RaceControlMessages || []).map(m => ({ t: utc(m.Utc), flag: m.Flag, scope: m.Scope, sector: m.Sector, message: m.Message }));
    const code = { 2: 'yellow', 4: 'sc', 5: 'red', 6: 'vsc', 7: 'vsc' }[d.TrackStatus?.Status] || 'green', sectors = trackStates(msgs).at(-1).sectors;
    // Gelb gilt meist nur in einzelnen Sektoren – dann nur diese färben
    liveMap.flags(code === 'yellow' && sectors.length && liveMap.track.s.length ? 'green' : code, code === 'green' ? [] : sectors);
  }
  setHtml($('#lv-rc'), [...(d.RaceControlMessages || [])].reverse().map(m => `<div><span class="muted small">${m.Lap ? 'R' + esc(m.Lap) + ' · ' : ''}${new Date(utc(m.Utc)).toLocaleTimeString('de-DE')}</span><br>
      <span class="rc-flag" style="color:${FLAG_COL[m.Flag] || 'var(--muted)'}">${esc(m.Flag || m.Category || '')}</span> ${esc(m.Message)}</div>`).join('') || '<span class="muted">Keine Meldungen.</span>');
  // Neue Funksprüche oben einfügen, vorhandene nicht anfassen – so läuft ein Clip weiter
  const box = $('#lv-radio'), radio = staticBase ? (d.TeamRadio || []).slice(-20) : [];
  $('#lv-radiocard').classList.toggle('hidden', !radio.length);
  for (const r of radio) {
    if ([...box.children].some(x => x.dataset.p === r.Path)) continue;
    const drv = drivers[r.RacingNumber] || {};
    box.insertAdjacentHTML('afterbegin', `<div class="radio" data-p="${esc(r.Path)}"><span class="teambar" style="background:#${esc(drv.TeamColour || '888')}"></span><b>${esc(drv.Tla || r.RacingNumber)}</b>
      <span class="muted small">${new Date(r.Utc).toLocaleTimeString('de-DE')}</span><audio controls preload="none" src="${esc(staticBase + r.Path)}"></audio></div>`);
    while (box.children.length > 20) box.lastElementChild.remove();
  }

  const kind = active && POINTS[info.Name] ? info.Name : null;
  if (liveTab === 'wm' && !kind) liveTab = 'timing';
  setHtml($('#lv-tabs'), [['timing', 'Zeiten'], ['stints', 'Reifen & Stopps'], ...(kind ? [['wm', 'WM-Stand live']] : [])]
    .map(([k, l]) => `<button data-tab="${k}" class="${liveTab === k ? 'active' : ''}">${l}</button>`).join(''));
  const body = $('#lv-body');
  if (body._tab !== liveTab + isRace) {
    body._tab = liveTab + isRace;
    body.innerHTML = liveTab === 'wm' ? `<div class="table-wrap"><table><thead><tr><th>Pos</th><th></th><th>Fahrer</th><th class="num">Vorher</th><th class="num">Jetzt</th><th class="num">Punkte</th></tr></thead><tbody></tbody></table></div>
      <p class="small muted">So stünde die WM, wenn das Rennen in diesem Moment endete.</p>`
    : liveTab === 'stints' ? `<div class="table-wrap"><table class="tower"><thead><tr>
        <th>Pos</th><th>Fahrer</th><th class="num">Stints</th><th class="num">Stopps</th>
        <th class="nowrap">Boxengasse <span class="muted small">(Durchfahrt)</span></th>
        <th>Reifenverlauf <span class="muted small">(gefahrene Runden)</span></th>
      </tr></thead><tbody></tbody></table></div>
      <div class="stint-legend small muted">
        ${Object.entries(COMPOUND_DE).map(([k, l]) => `<span><span class="tyre t-${k}">${TYRE_LETTER[k]}</span>${l}</span>`).join('')}
        <span>Schraffiert = gebraucht aufgezogen · Umrandet = aktueller Reifen</span></div>`
    : `<div class="table-wrap"><table class="tower"><thead><tr>
        <th>Pos</th><th>Fahrer</th>
        <th class="num">${isRace ? 'Abstand' : 'Beste'}</th><th class="num">${isRace ? 'Intervall' : 'Rückstand'}</th>
        <th class="num">Letzte</th>${isRace ? '<th class="num">Beste</th>' : ''}
        <th class="ms-h">Mini-Sektoren</th>
        <th class="hide-md">S1</th><th class="hide-md">S2</th><th class="hide-md">S3</th>
        <th>Reifen</th><th class="num">${isRace ? 'Stopps' : 'Runden'}</th>
      </tr></thead><tbody></tbody></table></div>
      <p class="small muted" style="margin:8px 0 0"><span class="purple">Lila</span> = schnellste Zeit aller Fahrer, <span class="green">Grün</span> = persönliche Bestzeit. Daten: offizielles F1-Live-Timing.</p>`;
  }
  setHtml($('tbody', body), liveTab === 'wm' ? wmRows(d, kind) : liveTab === 'stints' ? stintRows(d) : timingRows(d, isRace, isQuali));
}

// ---------------------------------------------------------------- News
let newsFilter = (() => { try { return localStorage.getItem('f1:newslang') || 'all'; } catch { return 'all'; } })();
views.news = async () => {
  if (!SERVER) return `<h1>News</h1>${noServerNote('Der News-Bereich')}`;
  let n;
  try { n = await api('/api/news'); } catch { return `<h1>News</h1>${serverDown()}`; }
  if (!n || !Array.isArray(n.items)) return `<h1>News</h1>${serverDown()}`;
  const items = n.items.filter(x => newsFilter === 'all' || x.lang === newsFilter);
  const cards = items.map(x => `<a class="card news-card click" href="${esc(x.link)}" target="_blank" rel="noopener">
      ${x.image ? `<div class="news-img" style="background-image:url('${esc(x.image).replace(/'/g, '%27')}')"></div>` : ''}
      <div class="small muted">${esc(x.source)} · ${ago(x.date)}</div>
      <h3>${esc(x.title)}</h3>
      ${x.summary ? `<p class="small muted">${esc(x.summary)}</p>` : ''}</a>`).join('');
  const btn = (k, l) => `<button data-lang="${k}" class="${newsFilter === k ? 'active' : ''}">${l}</button>`;
  return `<h1>News</h1><p class="sub">${(n.sources || []).map(s => esc(s.name)).join(' · ')} · aktualisiert ${ago(n.updated)}${n.removed ? ` · ${n.removed} Doppelte ausgeblendet` : ''}</p>
    <div class="tabs">${btn('all', 'Alle')}${btn('de', 'Deutsch')}${btn('en', 'Englisch')}</div>
    <div class="grid g3">${cards || '<p class="muted">Keine Artikel.</p>'}</div>`;
};
views.news.after = view => {
  $$('.tabs button', view).forEach(b => (b.onclick = () => {
    newsFilter = b.dataset.lang;
    try { localStorage.setItem('f1:newslang', newsFilter); } catch {}
    render();
  }));
  state.timers.push(setInterval(() => render(), 10 * 60 * 1000));
};

document.addEventListener('DOMContentLoaded', () => {
  if (!SERVER) { $('#nav-news').classList.add('hidden'); return; }
  statusLoop();
  setInterval(statusLoop, 60 * 1000);
});
