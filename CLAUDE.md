# F1 Hub

Inoffizielle Formel-1-Web-App: statisches HTML/CSS/JS ohne Build-Schritt, dazu ein kleiner
Heimserver auf dem N100 für Live-Timing und News. Alles kostenlos (I-01). Läuft an drei Orten:
GitHub Pages ([mrvulo.github.io/f1-hub](https://mrvulo.github.io/f1-hub/), ohne Live und News),
im Heimnetz unter `http://192.168.178.72:8790` dorthin zeigt auch die Desktop-Verknüpfung „F1 Hub" (nicht auf die Datei, R-15).

Der Nutzer schreibt Deutsch; antworte auf Deutsch, kurz. App-Oberfläche und Code-Kommentare
Deutsch, Discord-Texte Englisch (I-10), Commit-Messages Englisch.

## Vor jedem Commit

`node tools/check.mjs --stamp` muss grün sein (trägt auch die Versionsmarken ein, I-16). Grün heißt nicht getestet: nichttriviale Änderungen
bekommen eine Durchsicht, dann nimmt der Nutzer sie im Browser ab (`test-im-browser`).
Bei Farben oder Layout zusätzlich `tools/kontrast.js` in der Browser-Konsole, in beiden Themen.
Größere Umbauten zuerst in `~/f1hub/public/_neu/` testen, dann erst die echte App umstellen.

## Projektgedächtnis – vor jeder Änderung lesen

- [docs/pro/invariants.md](docs/pro/invariants.md) — was nicht kaputtgehen darf
- [docs/pro/features.md](docs/pro/features.md) — Features, Status, offene Ideen
- [docs/pro/regressions.md](docs/pro/regressions.md) — behobene Fehler nach Bereich
- [docs/pro/decisions.md](docs/pro/decisions.md) — was der Nutzer wann entschieden hat
- [docs/pro/datenquellen.md](docs/pro/datenquellen.md) — Eigenheiten von Jolpica, OpenF1, F1-Live-Timing und den Feeds

## Aufbau

| Pfad | Zweck |
|---|---|
| `index.html`, `*.js`, `*.css`, Icons | der Client, muss in der Wurzel bleiben (I-04) |
| `app.js` | Router, Datenabruf, Kalender, Ergebnisse, WM, Profile, Strecken, Analyse |
| `features.js` | Duelle, Vergleich, Telemetrie samt `trackMap()` |
| `map.js`, `tracks.js` | Streckenkarte für Live, Wiederholung und Kalender; `tracks.js` ist erzeugt (`tools/build-tracks.mjs`) |
| `replay.js` | Rennwiederholung mit echten Positionen und Boxenfunk (OpenF1) |
| `live.js` | Live-Timing, Live-Karte, Stints, WM live, News – braucht den Server |
| `history.js` | erzeugt (`tools/build-history.mjs`): alle Fahrer, Teams, Kalender und Sieger 1950–2026, Karrierewerte, Fotopfade |
| `server/` | Heimserver: Live-Timing-Proxy, News-Aggregator, Discord – Betrieb in [server/README.md](server/README.md) |
| `tools/check.mjs` | Prüfskript |
| `tools/kontrast.js` | Kontrastprüfung aller Seiten, im Browser |
| `docs/pro/` | Projektgedächtnis, wird nie ausgeliefert |

## Ausliefern

**Client:** pushen (GitHub Pages zieht nach) **und** die geänderten Dateien nach `~/f1hub/public/`
auf dem N100 kopieren. Das ist eine Handkopie, kein Checkout – ohne Kopie bleibt der N100 alt (R-03).
Kein Neustart nötig, der Ordner wird bei jeder Anfrage frisch gelesen.

**Server:** `server/src/*` nach `~/f1hub/src/`, dann dort `docker compose up -d --build`. Das trennt
das Live-Timing für etwa 15 Sekunden; mitten in einer Session gehen dabei die mitgeschriebenen
Boxenstopps verloren. Vorher `cp -p src/*.js backup/src-$(date +%Y%m%d-%H%M)/`.

**Lokal ansehen:** `python -m http.server 8790 --bind 127.0.0.1` in der Wurzel (Vorschau „f1hub" in
`Desktop\Test\.claude\launch.json`). Unter `localhost` holt der Client Live und News vom N100.

## Zugang zum N100

`ssh alex@192.168.178.72`, Schlüssel liegt. Claude darf das über eine Regel in
`.claude/settings.local.json` – sie greift nur, wenn der Befehl **genau so beginnt**:

- keine Optionen vor dem Host (`ssh -o … alex@…` passt nicht zur Regel)
- ein `ssh` je Aufruf; Ketten mit lokalen Befehlen werden blockiert
- Datei kopieren: `ssh alex@192.168.178.72 "cat > /home/alex/f1hub/public/live.js" < live.js`
- danach prüfen: `md5sum` getrennt lokal und auf dem N100

## Die härtesten Regeln

- Alles kostenlos, keine Schlüssel (I-01)
- `server/.env` mit dem Discord-Webhook nie ins Repo – es ist öffentlich (I-02)
- Live-Tabelle ohne Querscrollen (I-03)
- Client bleibt statisch in der Wurzel (I-04)
- Ohne N100 fallen nur Live und News weg (I-05)
- Positionen und Telemetrie gibt es im freien Live-Timing nicht – nicht erneut versuchen (I-06); die Live-Karte rechnet aus Mini-Sektoren (I-14)
- OpenF1: höchstens 28 Abfragen je Minute (I-12); wenig Daten, nichts Großes speichern (I-13)
- Feldbedeutungen im Live-Feed erst messen, dann anzeigen (I-07, I-08, I-09)
- Farben für Text aus Variablen; keine Variablen in SVG-Attributen; Teamfarben durch `ink()` (I-11)
