# F024 — Streckenverlauf im Strecken-Dialog

Status: building · Gewünscht 2026-10-11 · Hängt ab von: F014 (`trackMap()`), OpenF1 frei

## Ziel

Beim Öffnen einer Strecke die Streckenform sehen statt eines Luftbild-Ausschnitts der Gegend.
Ersetzt die OpenStreetMap-Karte, wo es Daten gibt.

## Abnahmekriterien

1. Wenn OpenF1 frei ist und die Strecke ein Rennen ab 2023 hatte, zeigt der Dialog den Verlauf als Linie mit Start/Ziel-Markierung und darunter „Verlauf aus dem Rennen ‹Jahr›".
2. Während einer laufenden Session (OpenF1 `401`) erscheint nach kurzem Laden die bisherige OpenStreetMap-Karte, ohne Fehlermeldung.
3. Las Vegas findet seine Session, obwohl das Rennen in UTC am Folgetag beginnt.
4. Wer den Dialog schließt oder eine andere Strecke öffnet, bevor der Verlauf geladen ist, bekommt den alten Verlauf nicht in den neuen Dialog.
5. Beim zweiten Öffnen kommt der Verlauf aus dem Zwischenspeicher, ohne neue OpenF1-Abfragen.
6. Die Kontur ist unverzerrt: keine Boxengasse, kein Anlauf aus der Startaufstellung.

## Randfälle

- Strecke ohne Rennen ab 2023 → Umgebungskarte. Betrifft im Kalender 2026 keine der 24 Strecken.
- Nur ein Rennen in OpenF1 (Madring, Sepang) → dieses eine wird genommen.
- Runde 6 unter Safety Car → die Form bleibt dieselbe, nur langsamer gefahren.
- Punkte bei `(0, 0)` in `/location` → herausgefiltert.
- Zuordnung Jolpica ↔ OpenF1 → über das Renndatum mit 1,5 Tagen Spielraum, weil beide keinen gemeinsamen Schlüssel haben.

## Nicht enthalten

- Drei Sektorfarben: die offiziellen Grenzen stehen nicht in den Positionsdaten, gleich lange Drittel würden falsche Grenzen zeigen.
- Kurvennamen, Live-Positionen (I-06).

## Dateien

- `features.js`: `circuitLayout()` neben `trackMap()`
- `app.js`: `showCircuit()` lädt den Verlauf nach
- `style.css`: `.circuit-map`, Höhe im Dialog

## Bisher geprüft

- Rückfallweg gegen echtes OpenF1 während des Rennens: `401` nach dem ersten Aufruf, keine weiteren Abfragen, Umgebungskarte.
- Offen: Kriterien 1, 3, 5, 6 – brauchen freies OpenF1. Prüfplan: `circuitLayout()` über alle 24 Kalenderstrecken laufen lassen, dann im Browser.

## Browsertest

1. Strecken öffnen, Monza anklicken: Linie mit Start/Ziel, darunter „Verlauf aus dem Rennen 2026".
2. Las Vegas anklicken: Streckenverlauf erscheint.
3. Schnell nacheinander zwei Strecken anklicken: der zweite Dialog zeigt die zweite Strecke.
4. Während einer Live-Session eine Strecke öffnen: OpenStreetMap-Karte, keine Fehlermeldung.
