# Features

Status: idea · planned · building · review · test-im-browser · done · dropped
`test-im-browser` = Code fertig, aber noch nicht von dir im Browser abgenommen.

| ID | Feature | Status | Spec | Hauptdateien |
|---|---|---|---|---|
| F001 | Kalender mit Sessionzeiten | done | — | app.js |
| F002 | Ergebnisse: Rennen, Qualifying, Sprint | done | — | app.js |
| F003 | Fahrer-WM und Team-WM mit Verlauf | done | — | app.js |
| F004 | Fahrer- und Teamprofile | done | — | app.js |
| F005 | Strecken mit Siegerhistorie und Karte | done | — | app.js (`showCircuit`) |
| F006 | Analyse: Reifenstrategien und Rundenzeiten | done | — | app.js |
| F007 | Weltmeister: eigener Menüpunkt, Titelzahl je Fahrer mit Foto und Jahren, Jahr für Jahr, Teamtitel | test-im-browser | — | app.js (`views.champions`), history.js |
| F008 | Desktop-Verknüpfung „F1 Hub" mit eigenem Icon | done | — | f1hub.ico, icon*.png |
| F009 | Live-Timing: Zeitentabelle, Rennleitung, Boxenfunk | done | — | live.js, server/src/livetiming.js |
| F010 | News aus sechs RSS-Feeds | done | — | live.js, server/src/news.js |
| F011 | Discord: Erinnerung vor Qualifying, Sprint und Rennen, Podium danach | done | — | server/src/reminders.js |
| F012 | Teamkollegen-Duelle | done | — | features.js |
| F013 | Fahrervergleich | done | — | features.js |
| F014 | Telemetrie: schnellste Runde zweier Fahrer, Streckenkarte nach Sektor-Sieger | done | — | features.js |
| F015 | GitHub Pages: mrvulo.github.io/f1-hub | done | — | — |
| F016 | Teamfarben 2026, Weltmeister ab 2026 zur Laufzeit ergänzt | done | — | app.js (`ensureChampions`) |
| F017 | Vorläufiges Rennergebnis aus OpenF1, bis Jolpica nachzieht | done | — | app.js, server/src/reminders.js |
| F018 | News-Entdopplung | test-im-browser | — | server/src/news.js |
| F019 | Live: Mini-Sektoren, volle Wetterleiste, Beste-Spalte | done | — | live.js, live.css |
| F020 | Live: Zeitentabelle über die volle Breite | done | — | live.js, live.css |
| F021 | Live: Stints-Tab mit Reifenhistorie | test-im-browser | — | live.js, live.css |
| F022 | Live: Boxengassenzeiten | test-im-browser | — | server/src/livetiming.js, live.js |
| F023 | Server-Quellcode im Repo | done | — | server/ |
| F024 | Streckenverlauf im Strecken-Dialog, jetzt aus `tracks.js` mit Kurvennummern | test-im-browser | [F024](features/F024-streckenverlauf.md) | map.js, app.js |
| F025 | Live-Streckenkarte mit echten GPS-Punkten | dropped | — | ersetzt durch F045 |
| F026 | Live-Telemetrie-Panel | dropped | — | — |
| F027 | OpenF1-Bezahlschlüssel für Live-Daten | dropped | — | — |
| F028 | Wiederholung: Karte mit echten Positionen, Zeitenturm, Reifen, Rennleitung, Boxenfunk, Telemetrie je Fahrer, 1× bis 20× | test-im-browser | — | replay.js, map.js |
| F029 | Live-WM-Stand während Rennen und Sprint | test-im-browser | — | live.js (`wmRows`) |
| F030 | Positionsverlauf je Runde (`LapSeries`) | idea | — | — |
| F031 | Weitere deutsche News-Quelle – nach der Entdopplung bleiben 35 statt 58 deutsche Artikel | idea | — | server/src/news.js |
| F032 | Deploy-Skript für `~/f1hub/public` statt Handkopie | idea | — | — |
| F033 | Design mit Seitenleiste und Navy-Farben | dropped | [F033](features/F033-design.md) | ersetzt durch F049 |
| F034 | Fahrerkarten in Teamfarben mit Foto | test-im-browser | — | app.js |
| F035 | Startseite als Dashboard: Countdown mit Strecke, Kennzahlen, Podium, WM-Tabellen, News | test-im-browser | — | app.js |
| F036 | Eigene Fahrerbewertung mit Noten: Saisonleistung und Teamkollegen-Vergleich | planned | — | — |
| F037 | Statistik je Fahrer: Ø Start und Ziel, Plätze ±, Punktequote, Ausfälle, sortierbar | test-im-browser | — | features.js (`views.stats`) |
| F038 | Konstanz: Streuung und Verteilung der Zielplätze, in F037 enthalten | test-im-browser | — | features.js |
| F039 | Boxenstopp-Statistik über die Saison | planned | — | — |
| F040 | Strecken-DNA aus eigenen Telemetriemessungen | planned | — | — |
| F041 | Verbrauchte Antriebselemente je Fahrer – handgepflegt aus FIA-Dokumenten | planned | — | — |
| F042 | Technik-Updates je Team – handgepflegt aus FIA-Dokumenten | planned | — | — |
| F043 | Crash-Schadenskosten – handgepflegte Schätzungen | planned | — | — |
| F044 | Router: `#/constructor` zeigt „[object Object]" | done | — | app.js |
| F045 | Live-Streckenkarte aus Mini-Sektor-Durchfahrten, gelbe Sektoren | test-im-browser | — | live.js, map.js, server/src/livetiming.js |
| F046 | Live-Daten sofort (Server-Sent Events) mit einstellbarer TV-Verzögerung | test-im-browser | — | server/src/livetiming.js, live.js |
| F047 | Kalender der neuen Saison aus OpenF1, bis Jolpica ihn hat | test-im-browser | — | app.js (`of1Schedule`) |
| F048 | Streckenformen in Kalender, Streckenliste und Startseite | test-im-browser | — | tracks.js, map.js |
| F049 | Neues Gesicht: Kopfnavigation mit Unterzeile, Anthrazit/Rot, Plakate mit großen Fahrerfotos, echte Autos auf der Startseite (`homeMap`) | test-im-browser | — | index.html, style.css, app.js, replay.js |
| F050 | Alle Fahrer seit 1950 mit Foto, Profile und alte Saisons ohne Wartezeit | test-im-browser | — | history.js, tools/build-history.mjs, app.js |

F026: Live-Telemetrie bietet `/signalrcore` nicht an, `/signalr` antwortet mit `401` (I-06). F027 widerspricht I-01. F025 ist durch F045 ersetzt.

F033–F043 orientieren sich an app.formula1dashboard.com. Deren Fotos und Logos liegen auf deren eigenem Server und werden nicht übernommen; Fahrerfotos kommen weiter aus OpenF1, Teams werden über ihre Farben gezeigt. F041–F043 gibt es bei keiner freien Schnittstelle, sie müssten nach jedem Rennen von Hand nachgetragen werden.

## Wartet auf deinen Browsertest

- **F018** News: steht unter der Überschrift „· N Doppelte ausgeblendet"? Taucht ein Artikel von Motorsport.com DE und Formel1.de noch zweimal auf?
- **F021** Live → Stints: stimmen die Reifenwechsel mit dem, was du im Rennen gesehen hast? Ist ein früh ausgefallener Fahrer als kurzer Balken zu sehen?
- **F049** Neues Gesicht: gefällt es? Jeden Menüpunkt in Dunkel und Hell ansehen, am Handy das Menü öffnen.
- **F028** Wiederholung: Rennen starten, Tempo ändern, Fahrer anklicken, Boxenfunk anhören. Läuft alles flüssig?
- **F045, F046, F029** beim ersten Live-Termin (Testfahrten ab 24.02.2027, Rennen 14.03.2027): Fahren die Punkte ruhig mit dem Fernsehbild? TV-Verzögerung einstellen; Reiter „WM-Stand live" nur im Rennen und Sprint.
- **F024** Strecken: Monza und Monaco anklicken – erscheint die Streckenform mit Kurvennummern?
- **F022** Live → Stints → Boxengasse: erscheint ein Stopp nach dem Wechsel und bleibt er stehen? Nach einem Server-Neustart mitten im Rennen fehlen die Stopps davor – das ist erwartet.
