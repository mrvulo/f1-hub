'use strict';
// Streckenkarte für Wiederholung, Live-Timing und Kalender. Formen kommen aus tracks.js.

const trackById = id => Object.values(TRACKS).find(t => t.id === id) || null;

// Rechenhilfen je Strecke, einmal berechnet: Länge, Ort zu einem Rundenanteil, Drehung wie im Fernsehen
const geoCache = new WeakMap();
function trackGeo(t) {
  if (geoCache.has(t)) return geoCache.get(t);
  const rad = (t.r || 0) * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  // Meter der Positionsdaten → Bild: drehen, y zeigt im SVG nach unten
  const view = (x, y) => [x * cos - y * sin, -(x * sin + y * cos)];
  const pts = [];
  for (let i = 0; i < t.p.length; i += 2) pts.push(view(t.p[i], t.p[i + 1]));
  pts.push(pts[0]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = cum.at(-1);
  const seek = d => { let a = 0, b = cum.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (cum[m] <= d) a = m; else b = m; } return a; };
  const at = f => {
    const d = ((f % 1) + 1) % 1 * len, i = seek(d), u = (d - cum[i]) / (cum[i + 1] - cum[i] || 1);
    return [pts[i][0] + u * (pts[i + 1][0] - pts[i][0]), pts[i][1] + u * (pts[i + 1][1] - pts[i][1])];
  };
  const P = p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  // Teilstück zwischen zwei Rundenanteilen, auch über Start/Ziel hinweg
  const slice = (a, b) => {
    if (b <= a) b += 1;
    const out = [at(a)];
    for (let k = 0; k < 2; k++) cum.forEach((c, i) => { const f = c / len + k; if (i < cum.length - 1 && f > a && f < b) out.push(pts[i]); });
    out.push(at(b));
    return 'M' + out.map(P).join('L');
  };
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const prof = t.t || Array.from({ length: 41 }, (_, i) => i * 25);
  const geo = {
    len, view, at, slice, box, span: Math.max(box[2] - box[0], box[3] - box[1]),
    path: 'M' + pts.slice(0, -1).map(P).join('L') + 'Z',
    // Rundenanteil nach Strecke ↔ nach Zeit (in Kurven dauert ein Meter länger als auf der Geraden)
    timeAt: f => { const k = Math.min(39, Math.floor(f * 40)); return (prof[k] + (prof[k + 1] - prof[k]) * (f * 40 - k)) / 1000; },
    fracAt: u => { const v = Math.max(0, Math.min(1, u)) * 1000; let k = 0; while (k < 39 && prof[k + 1] <= v) k++; return (k + (v - prof[k]) / (prof[k + 1] - prof[k] || 1)) / 40; },
  };
  geoCache.set(t, geo);
  return geo;
}

// Kleine Streckenform als Schmuck: Kalender, Startseite, Streckenliste
function trackMini(id, cls = 'track-mini') {
  const t = trackById(id);
  if (!t) return '';
  const g = trackGeo(t), pad = g.span * 0.06, [a, b, c, d] = g.box;
  return `<svg class="${cls}" viewBox="${a - pad} ${b - pad} ${c - a + 2 * pad} ${d - b + 2 * pad}" aria-hidden="true"><path d="${g.path}" vector-effect="non-scaling-stroke"/></svg>`;
}

const SVGNS = 'http://www.w3.org/2000/svg';
// Interaktive Karte. cars([{id, x, y, tla, col, dim}]) setzt die Punkte in Bildkoordinaten,
// flags(status, sektoren) färbt die Strecke, select(id) hebt einen Fahrer hervor.
function createMap(el, t, { onPick, cars: withCars = true } = {}) {
  const g = trackGeo(t), [x0, y0, x1, y1] = g.box, u = g.span / 100;
  const pad = u * 9, [sx, sy] = g.at(0), [nx, ny] = g.at(0.003);
  const a = Math.atan2(ny - sy, nx - sx) + Math.PI / 2, dx = Math.cos(a) * u * 2.1, dy = Math.sin(a) * u * 2.1;
  let corners = '';
  for (let i = 0; i < t.c.length; i += 4) {
    const [cx, cy] = g.view(t.c[i + 1], t.c[i + 2]), w = t.c[i + 3] * Math.PI / 180;
    // Der Winkel zeigt von der Strecke weg; durch dieselbe Drehung wie die Form schicken
    const [ox, oy] = g.view(Math.cos(w), Math.sin(w));
    corners += `<text x="${cx + ox * u * 4.6}" y="${cy + oy * u * 4.6}">${t.c[i]}</text>`;
  }
  const marshal = t.s.map((f, i) => `<path class="ms-sec" data-s="${i + 1}" d="${g.slice(f, t.s[(i + 1) % t.s.length])}"/>`).join('');
  el.innerHTML = `<svg class="tmap" viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}" style="--u:${u}px" role="img" aria-label="Streckenkarte ${esc(t.n)}">
    <path class="t-edge" d="${g.path}"/><path class="t-road" d="${g.path}"/>${marshal}
    <line class="t-sf" x1="${sx - dx}" y1="${sy - dy}" x2="${sx + dx}" y2="${sy + dy}"/>
    <g class="t-corner">${corners}</g><g class="t-cars"></g></svg>`;
  const svg = el.firstElementChild, layer = $('.t-cars', svg), nodes = new Map();
  let chosen = null;
  if (withCars) svg.addEventListener('click', e => { const c = e.target.closest('.car'); if (c) onPick?.(c.dataset.id); });
  return {
    geo: g,
    cars(list) {
      const seen = new Set();
      for (const c of list) {
        const id = String(c.id);
        seen.add(id);
        let n = nodes.get(id);
        if (!n) {
          n = document.createElementNS(SVGNS, 'g');
          n.setAttribute('class', 'car');
          n.dataset.id = id;
          n.innerHTML = `<circle r="${u * 1.7}" style="fill:${c.col}"/><text x="${u * 2.4}" y="${u * 1}">${esc(c.tla)}</text>`;
          layer.append(n);
          nodes.set(id, n);
          n.classList.toggle('on', id === chosen);
        }
        n.setAttribute('transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)})`);
        if (n._dim !== !!c.dim) { n._dim = !!c.dim; n.classList.toggle('dim', n._dim); }
      }
      for (const [id, n] of nodes) if (!seen.has(id)) { n.remove(); nodes.delete(id); }
    },
    // Im Pulk behält nur der jeweils vordere Fahrer sein Kürzel; order = Kennungen nach Platzierung
    declutter(order) {
      const shown = [];
      for (const id of [...(chosen ? [chosen] : []), ...order]) {
        const n = nodes.get(String(id));
        if (!n || shown.some(s => s.n === n)) continue;
        const { e: x, f: y } = n.transform.baseVal.getItem(0).matrix;
        const hide = shown.some(s => Math.abs(s.x - x) < u * 7 && Math.abs(s.y - y) < u * 2.8);
        if (n._hide !== hide) { n._hide = hide; n.classList.toggle('nolab', hide); }
        if (!hide) shown.push({ n, x, y });
      }
    },
    flags(status, sectors = []) {
      if (svg.dataset.st !== status) svg.dataset.st = status;
      const on = new Map(sectors);
      $$('.ms-sec', svg).forEach(p => { const f = on.get(+p.dataset.s) || ''; if (p.dataset.f !== f) p.dataset.f = f; });
    },
    select(id) {
      chosen = id == null ? null : String(id);
      svg.classList.toggle('has-on', chosen != null);
      nodes.forEach((n, k) => { n.classList.toggle('on', k === chosen); if (k === chosen) layer.append(n); });
    },
  };
}

// ---------------------------------------------------------------- Rennleitung → Streckenstatus
const STATUS_DE = { green: ['Grün', 'var(--f-green)'], yellow: ['Gelb', 'var(--f-yellow)'], sc: ['Safety Car', 'var(--f-amber)'], vsc: ['Virtual Safety Car', 'var(--f-amber)'], red: ['Rote Flagge', 'var(--f-red)'], end: ['Zielflagge', 'var(--f-white)'] };
const FLAG_COL = { GREEN: 'var(--f-green)', CLEAR: 'var(--f-green)', YELLOW: 'var(--f-yellow)', 'DOUBLE YELLOW': 'var(--f-yellow)', RED: 'var(--f-red)', BLUE: 'var(--f-blue)', CHEQUERED: 'var(--f-white)' };
// Meldungen {t, flag, scope, sector, message} → Liste der Zustände {t, st, sectors: [[Sektor, Farbe]]}
function trackStates(messages) {
  const out = [{ t: -Infinity, st: 'green', sectors: [] }];
  let st = 'green', sec = new Map();
  for (const m of messages) {
    const msg = (m.message || '').toUpperCase(), flag = (m.flag || '').toUpperCase(), scope = (m.scope || '').toUpperCase();
    const before = st + [...sec];
    if (flag === 'RED') { st = 'red'; sec.clear(); }
    else if (flag === 'CHEQUERED') st = 'end';
    else if (/(VSC|VIRTUAL SAFETY CAR) DEPLOYED/.test(msg)) st = 'vsc';
    else if (/SAFETY CAR DEPLOYED/.test(msg)) st = 'sc';
    else if (/YELLOW/.test(flag) && scope === 'SECTOR') sec.set(+m.sector, flag === 'YELLOW' ? 'y' : 'yy');
    else if (/YELLOW/.test(flag)) st = 'yellow';
    else if (flag === 'CLEAR' && scope === 'SECTOR') sec.delete(+m.sector);
    // Grün nach der Zielflagge heißt: der nächste Qualifying-Abschnitt läuft
    else if (flag === 'GREEN' || (flag === 'CLEAR' && st !== 'end')) { st = 'green'; sec.clear(); }
    if (before !== st + [...sec]) out.push({ t: m.t, st, sectors: [...sec] });
  }
  return out;
}
