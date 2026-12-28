// Client für das offizielle F1-Live-Timing (SignalR Core, ohne Login nutzbar).
// Hält den zusammengeführten Zustand aller abonnierten Topics im Speicher.
import WebSocket from 'ws';

const BASE = 'https://livetiming.formula1.com';
const RS = '\x1e';
const TOPICS = [
  'Heartbeat', 'SessionInfo', 'SessionStatus', 'LapCount', 'TrackStatus', 'ExtrapolatedClock',
  'WeatherData', 'DriverList', 'TimingData', 'TimingAppData', 'TimingStats', 'TopThree',
  'RaceControlMessages', 'TeamRadio',
  // Boxengassenzeiten: 81 Byte, haelt je Fahrer den letzten Stopp. TyreStintSeries
  // und CurrentTyres waeren zusammen 4 KB und doppeln nur, was TimingAppData.Stints
  // ohnehin liefert, deshalb bleiben sie draussen.
  'PitLaneTimeCollection',
];

export const live = {
  data: {},
  version: 0,
  connected: false,
  lastMessage: 0,
};

let ws = null;
let pingTimer = null;
let watchdog = null;
let retry = 0;

// Geänderte Topics seit der letzten Auslieferung an die offenen Browser (stream())
const dirty = new Set();
let fullNext = false;

const log = (...a) => console.log(new Date().toISOString(), '[livetiming]', ...a);

// F1 schickt Deltas: Objekte werden rekursiv gemischt, Objekte mit Zahlen-Schlüsseln patchen Arrays
function merge(target, patch) {
  if (patch === null || typeof patch !== 'object') return patch;
  if (Array.isArray(patch)) return patch;
  if (Array.isArray(target)) {
    const out = target.slice();
    for (const [k, v] of Object.entries(patch)) {
      if (k === '_deleted') continue;
      const i = Number(k);
      if (Number.isInteger(i)) out[i] = merge(out[i], v);
    }
    return out;
  }
  const out = target && typeof target === 'object' ? { ...target } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (k === '_deleted') { for (const d of [].concat(v)) delete out[d]; continue; }
    out[k] = merge(out[k], v);
  }
  return out;
}

// PitLaneTimeCollection ist ein Benachrichtigungsstrom, kein Archiv: F1 meldet einen
// Stopp und loescht den Eintrag kurz darauf wieder per _deleted. Wer nur den aktuellen
// Stand durchreicht, zeigt deshalb fast immer eine leere Liste. Hier werden die Stopps
// mitgeschrieben, solange die Session laeuft.
export const pitStops = {};

function notePitTimes(payload) {
  for (const [num, p] of Object.entries(payload?.PitTimes || {})) {
    if (!p || p.Duration == null) continue;
    const list = pitStops[num] || (pitStops[num] = []);
    if (!list.some(x => x.lap === p.Lap && x.duration === p.Duration)) {
      list.push({ lap: p.Lap, duration: p.Duration });
    }
  }
}

// Welchen Mini-Sektor hat ein Auto zuletzt durchfahren? Nur aus den Rohmeldungen sicher ablesbar: im
// zusammengeführten Stand sieht ein Segment aus der Vorrunde genauso aus wie ein eben befahrenes.
// Daraus rechnet der Client die Orte auf der Karte. i = Nummer in der Runde, k = laufende Nummer
export const passed = {};
let passCount = 0;
export function notePassed(lines, merged, now = Date.now()) {
  const seq = x => (Array.isArray(x) ? x : Object.values(x || {}));
  for (const [num, line] of Object.entries(lines || {})) {
    for (const [s, sector] of Object.entries(line?.Sectors || {})) for (const [i, g] of Object.entries(sector?.Segments || {})) {
      if (!g?.Status) continue;
      const all = seq(merged?.[num]?.Sectors), n = all.reduce((a, x) => a + seq(x.Segments).length, 0);
      const flat = all.slice(0, +s).reduce((a, x) => a + seq(x.Segments).length, 0) + +i, last = passed[num];
      // F1 färbt schon gemeldete Segmente nachträglich um – das ist kein Vorankommen. Nach 20 s ohne
      // Fortschritt (Box, Verbindungslücke) zählt aber jede Meldung, sonst hinge das Auto eine halbe Runde
      if (last && n && now - last.t < 20000) { const step = (flat - last.i + n) % n; if (step === 0 || step > n / 2) continue; }
      passed[num] = { i: flat, k: ++passCount, t: now };
    }
  }
}

function apply(topic, payload) {
  if (topic === 'PitLaneTimeCollection') notePitTimes(payload);
  const before = live.data.SessionInfo?.Key;
  live.data[topic] = merge(live.data[topic], payload);
  live.version++;
  if (topic === 'TimingData') {
    notePassed(payload?.Lines, live.data.TimingData?.Lines);
    // In der Box endet die Fahrt; danach zählt der erste gemeldete Mini-Sektor neu
    for (const [num, l] of Object.entries(payload?.Lines || {})) if (l?.InPit === true) delete passed[num];
    dirty.add('Passed');
  }
  dirty.add(topic === 'PitLaneTimeCollection' ? 'PitStops' : topic);
  // Neue Session: frisch verbinden, damit keine Zeilen der alten Session übrig bleiben
  if (topic === 'SessionInfo' && before && payload?.Key && payload.Key !== before) {
    for (const k of Object.keys(pitStops)) delete pitStops[k];
    for (const k of Object.keys(passed)) delete passed[k];
    log('new session', payload.Key, '- reconnecting for a fresh snapshot');
    reconnect(1000);
  }
}

async function negotiate() {
  const r = await fetch(`${BASE}/signalrcore/negotiate?negotiateVersion=1`, { method: 'POST' });
  if (!r.ok) throw new Error(`negotiate HTTP ${r.status}`);
  const body = await r.json();
  const cookies = (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
  return { token: body.connectionToken, cookies };
}

async function connect() {
  clearTimers();
  try {
    const { token, cookies } = await negotiate();
    ws = new WebSocket(`wss://livetiming.formula1.com/signalrcore?id=${encodeURIComponent(token)}`, {
      headers: { Cookie: cookies, 'User-Agent': 'BestHTTP' },
    });
  } catch (err) {
    log('negotiate failed:', err.message);
    return reconnect();
  }
  ws.on('open', () => {
    ws.send(JSON.stringify({ protocol: 'json', version: 1 }) + RS);
    ws.send(JSON.stringify({ type: 1, invocationId: '0', target: 'Subscribe', arguments: [TOPICS] }) + RS);
    live.connected = true;
    retry = 0;
    log('connected');
    pingTimer = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: 6 }) + RS), 15000);
    // Ohne jede Nachricht (auch kein Heartbeat) ist die Verbindung tot
    watchdog = setInterval(() => { if (Date.now() - live.lastMessage > 90000) { log('no data for 90s'); reconnect(1000); } }, 30000);
  });
  ws.on('message', raw => {
    live.lastMessage = Date.now();
    for (const part of raw.toString().split(RS)) {
      if (!part) continue;
      let msg;
      try { msg = JSON.parse(part); } catch { continue; }
      if (msg.type === 3 && msg.result) {
        // Sessionwechsel während einer Verbindungslücke: dann fehlt die Meldung in apply()
        const was = live.data.SessionInfo?.Key;
        if (was && was !== msg.result.SessionInfo?.Key) for (const o of [pitStops, passed]) for (const k of Object.keys(o)) delete o[k];
        live.data = {};
        for (const [topic, val] of Object.entries(msg.result)) {
          if (topic === 'PitLaneTimeCollection') notePitTimes(val);
          live.data[topic] = val;
        }
        live.version++;
        fullNext = true; // Alles ersetzen, auch Topics, die es in der neuen Session nicht mehr gibt
        log('snapshot for', live.data.SessionInfo?.Meeting?.Name, live.data.SessionInfo?.Name);
      } else if (msg.type === 1 && msg.target === 'feed') {
        const [topic, payload] = msg.arguments || [];
        if (topic) apply(topic, payload);
      } else if (msg.type === 7) {
        log('server closed connection', msg.error || '');
      }
    }
  });
  ws.on('close', () => { live.connected = false; reconnect(); });
  ws.on('error', err => log('socket error:', err.message));
}

function clearTimers() {
  clearInterval(pingTimer);
  clearInterval(watchdog);
}

let reconnectTimer = null;
function reconnect(delay) {
  clearTimers();
  live.connected = false;
  if (ws) { ws.removeAllListeners('close'); try { ws.terminate(); } catch {} ws = null; }
  clearTimeout(reconnectTimer);
  const wait = delay ?? Math.min(60000, 2000 * 2 ** retry++);
  reconnectTimer = setTimeout(connect, wait);
}

export function startLiveTiming() {
  live.lastMessage = Date.now();
  connect();
}

// Kompakter Zustand für die App. Mit `only` nur die genannten Topics
export function liveSnapshot(only) {
  const d = live.data;
  const info = d.SessionInfo || {};
  const archive = info.ArchiveStatus?.Status;
  const rcm = d.RaceControlMessages?.Messages;
  const radio = d.TeamRadio?.Captures;
  const list = x => (Array.isArray(x) ? x : x ? Object.values(x) : []);
  const snap = {
    connected: live.connected,
    // Eine Session gilt als aktiv, solange F1 ihr Archiv noch nicht abgeschlossen hat
    active: Boolean(info.Key) && archive !== 'Complete',
    version: live.version,
    updated: live.lastMessage,
    staticBase: info.Path ? `${BASE}/static/${info.Path}` : null,
    data: {
      SessionInfo: d.SessionInfo, SessionStatus: d.SessionStatus, LapCount: d.LapCount,
      TrackStatus: d.TrackStatus, ExtrapolatedClock: d.ExtrapolatedClock, WeatherData: d.WeatherData,
      DriverList: d.DriverList, TimingData: d.TimingData, TimingAppData: d.TimingAppData,
      TimingStats: d.TimingStats, PitStops: pitStops, Passed: passed,
      RaceControlMessages: list(rcm).slice(-60),
      TeamRadio: list(radio).slice(-30),
    },
  };
  if (only) for (const k of Object.keys(snap.data)) if (!only.has(k)) delete snap.data[k];
  return snap;
}

// Server-Sent Events: jeder Browser bekommt erst den vollen Stand, danach alle 250 ms nur die
// Topics, die sich geändert haben. Schneller als Abfragen und bei Stillstand ohne Last.
const clients = new Set();
let wasConnected = false;
export function stream(res) {
  res.write(`data: ${JSON.stringify({ full: true, ...liveSnapshot() })}\n\n`);
  clients.add(res);
  res.on('close', () => clients.delete(res));
}
setInterval(() => {
  const news = [...dirty].filter(k => k !== 'Heartbeat' && k !== 'TopThree');
  const turned = wasConnected !== live.connected;
  if (!news.length && !turned && !fullNext) return dirty.clear();
  wasConnected = live.connected;
  if (clients.size) {
    const msg = `data: ${JSON.stringify(fullNext ? { full: true, ...liveSnapshot() } : liveSnapshot(new Set(news)))}\n\n`;
    // Hängt ein Browser hinterher, trennen: er verbindet sich neu und bekommt den vollen Stand
    for (const c of clients) if (c.writableLength > 4e6) c.destroy(); else c.write(msg);
  }
  fullNext = false;
  dirty.clear();
}, 250);
// Leerzeile hält die Verbindung auch dann offen, wenn nichts passiert
setInterval(() => { for (const c of clients) c.write(': ok\n\n'); }, 20000);
