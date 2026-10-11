// Kontrastprüfung im Browser: misst für jeden sichtbaren Text den Kontrast zu seinem tatsächlichen
// Hintergrund, über alle Seiten, im angegebenen Thema. Für Änderungen an Farben oder Layout (I-03, F033).
//
// Benutzen: App öffnen, Entwicklerwerkzeuge → Konsole, diese Datei einfügen, dann
//   await kontrast(['overview', 'standings', 'live'], 'light')
// oder ohne Seitenliste für alle Menüpunkte. Ergebnis je Seite: Anzahl Texte und alles unter 3:1.
//
// Was er nicht kann: Texte auf Farbverläufen oder Bildern werden übersprungen (der Hintergrund ist
// dort nicht eindeutig) – die selbst ansehen. Text mit unter 20 % Deckkraft gilt als Dekoration.
//
// Zweimal hat er sich geirrt, beide Male durch zu frühes Messen: Telemetrie lädt ihren Inhalt in
// einem zweiten Schritt nach, deshalb wartet er auf jede Ladeanzeige in der Seite, nicht nur die äußere.
// Und ein „null Befunde" ist erst glaubwürdig, wenn er einen absichtlich unlesbaren Text findet:
//   const p = document.createElement('div'); p.textContent = 'TEST'; p.style.cssText = 'color:#fff;background:#fff';
//   document.querySelector('#sidebar').append(p);   // bleibt beim Seitenwechsel stehen
async function kontrast(routes, theme = document.documentElement.dataset.theme) {
  routes = routes || [...document.querySelectorAll('#nav a[data-r]')].map(a => a.dataset.r);
  const parse = s => {
    let m = s && s.match(/rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, /]+([\d.]+))?\)/);
    if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
    m = s && s.match(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)/);
    return m ? [m[1] * 255, m[2] * 255, m[3] * 255, m[4] == null ? 1 : +m[4]] : null;
  };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (t, b) => [0, 1, 2].map(i => t[i] * t[3] + b[i] * (1 - t[3])).concat(1);
  const bgOf = el => {
    const layers = []; let grad = false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage !== 'none') grad = true;
      const c = parse(cs.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    let bg = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
    return { bg, grad };
  };
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const before = document.documentElement.dataset.theme;
  document.documentElement.dataset.theme = theme;
  const out = {};
  for (const r of routes) {
    location.hash = '#/' + r;
    await pause(400);
    for (let t = 0; (document.querySelector('#view .loading') || !document.querySelector('#view').children.length) && t < 15000; t += 250) await pause(250);
    await pause(1000);
    const bad = []; let n = 0, skipped = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('.sprite, script, style')) continue;
      const own = [...el.childNodes].filter(x => x.nodeType === 3).map(x => x.textContent).join('').trim();
      if (!own || !el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const svg = el instanceof SVGElement;
      const fg = parse(svg ? cs.fill : cs.color);
      if (!fg || fg[3] < 0.2) continue;
      const { bg, grad } = bgOf(svg ? el.closest('svg').parentElement : el);
      if (grad) { skipped++; continue; }
      n++;
      const cr = ratio(over(fg, bg), bg);
      if (cr < 3) bad.push(`${cr.toFixed(2)}  ${el.tagName.toLowerCase()}.${typeof el.className === 'string' ? el.className.trim().replace(/\s+/g, '.') : ''}  "${own.slice(0, 24)}"`);
    }
    out[r] = { texte: n, aufVerlauf: skipped, unter3: bad };
  }
  document.documentElement.dataset.theme = before;
  return out;
}
