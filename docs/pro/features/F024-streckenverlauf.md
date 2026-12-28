# F024 — Streckenverlauf im Strecken-Dialog

Status: test-im-browser · Gewünscht 2026-10-11 · Hängt ab von: F014 (`trackMap()`), OpenF1 frei

> Seit 2026-12-28 kommt die Form aus `tracks.js` statt aus einer OpenF1-Runde: sofort da und auch während
> einer Session. Kriterien 1, 2, 3 und 5 sind damit überholt; ohne Eintrag in `tracks.js` erscheint die Umgebungskarte.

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
- Jüngstes Rennen ohne Positionsdaten (Monaco 2026) → Rückgriff auf das Rennen davor, höchstens drei Versuche.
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

## Geprüft (2026-10-11)

| Kriterium | Beleg |
|---|---|
| 1 Verlauf mit Beschriftung | Browser, Monza: Linie mit Start/Ziel, „Verlauf aus dem Rennen 2026 · Positionsdaten von OpenF1" |
| 2 Rückfall bei gesperrtem OpenF1 | Browser, Silverstone mit simuliertem `401`: Umgebungskarte, keine Fehlermeldung, Siegerliste vollständig. Dazu echtes `401` während des Rennens im Testgerüst |
| 3 Las Vegas | `circuitLayout()` findet das Rennen 2025 trotz UTC-Datumssprung |
| 4 Kein fremder Verlauf | Browser: Spa geöffnet, gewechselt, während Spas Verlauf lud (2 Abfragen unterwegs) – am Ende Monza mit Monzas Kontur. Ein erster Versuch war zu schwach: er wechselte so früh, dass schon die ältere Prüfung vor dem Dialog griff und die neue nie erreicht wurde |
| 5 Zwischenspeicher | Browser: zweites Öffnen von Monza, 0 OpenF1-Abfragen |
| 6 Unverzerrt | Alle 24 Konturen auf einem Übersichtsblatt angesehen, keine Boxengasse, kein Startanlauf |

`circuitLayout()` lief gegen echtes OpenF1 über **alle 24 Kalenderstrecken: 24 mit Verlauf**. Monaco hatte zunächst keinen: OpenF1 führt für das Rennen 2026 keine Positionsdaten (`404`). Seitdem nimmt die Funktion das jüngste Rennen *mit* Daten, höchstens drei Versuche – Monaco zeigt jetzt 2025.

## Browsertest

1. Strecken öffnen, Monza anklicken: Linie mit Start/Ziel, darunter „Verlauf aus dem Rennen 2026".
2. Las Vegas anklicken: Streckenverlauf erscheint.
3. Schnell nacheinander zwei Strecken anklicken: der zweite Dialog zeigt die zweite Strecke.
4. Während einer Live-Session eine Strecke öffnen: OpenStreetMap-Karte, keine Fehlermeldung.
