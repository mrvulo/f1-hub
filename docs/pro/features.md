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
| F007 | Weltmeister | done | — | champions.js |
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
| F024 | Streckenverlauf im Strecken-Dialog | test-im-browser | [F024](features/F024-streckenverlauf.md) | features.js, app.js, style.css |
| F025 | Live-Streckenkarte mit Fahrerpunkten | dropped | — | — |
| F026 | Live-Telemetrie-Panel | dropped | — | — |
| F027 | OpenF1-Bezahlschlüssel für Live-Daten | dropped | — | — |
| F028 | Replay mit Broadcast-Sync | idea | — | — |
| F029 | Live-WM-Stand während des Rennens | idea | — | — |
| F030 | Positionsverlauf je Runde (`LapSeries`) | idea | — | — |
| F031 | Weitere deutsche News-Quelle – nach der Entdopplung bleiben 35 statt 58 deutsche Artikel | idea | — | server/src/news.js |
| F032 | Deploy-Skript für `~/f1hub/public` statt Handkopie | idea | — | — |
| F033 | Neues Design: Seitenleiste mit Symbolen, Navy-Farben, Kacheln, Hell/Dunkel-Umschalter | test-im-browser | [F033](features/F033-design.md) | index.html, style.css, app.js |
| F034 | Fahrerkarten in Teamfarben mit Foto | planned | — | app.js |
| F035 | Startseite als Dashboard: Countdown, Saisonfortschritt, WM-Tabellen, Kennzahlen | planned | — | app.js |
| F036 | Eigene Fahrerbewertung mit Noten: Saisonleistung und Teamkollegen-Vergleich | planned | — | — |
| F037 | Fahrerstatistik: Kennzahlen, Punkteverlauf gegen Vorsaison, Platzierungsverteilung, Führungsrunden | planned | — | — |
| F038 | Konstanz: Verteilung der Ziel- und Startplätze | planned | — | — |
| F039 | Boxenstopp-Statistik über die Saison | planned | — | — |
| F040 | Strecken-DNA aus eigenen Telemetriemessungen | planned | — | — |
| F041 | Verbrauchte Antriebselemente je Fahrer – handgepflegt aus FIA-Dokumenten | planned | — | — |
| F042 | Technik-Updates je Team – handgepflegt aus FIA-Dokumenten | planned | — | — |
| F043 | Crash-Schadenskosten – handgepflegte Schätzungen | planned | — | — |
| F044 | Router: `#/constructor` und andere Objekt-Eigenschaften zeigen „[object Object]" statt der Übersicht | idea | — | app.js |

F025 und F026: `/signalrcore` bietet Positionen und Telemetrie nicht an, `/signalr` antwortet mit `401` (I-06). F027 widerspricht I-01.

F033–F043 orientieren sich an app.formula1dashboard.com. Deren Fotos und Logos liegen auf deren eigenem Server und werden nicht übernommen; Fahrerfotos kommen weiter aus OpenF1, Teams werden über ihre Farben gezeigt. F041–F043 gibt es bei keiner freien Schnittstelle, sie müssten nach jedem Rennen von Hand nachgetragen werden.

## Wartet auf deinen Browsertest

- **F018** News: steht unter der Überschrift „· N Doppelte ausgeblendet"? Taucht ein Artikel von Motorsport.com DE und Formel1.de noch zweimal auf?
- **F021** Live → Stints: stimmen die Reifenwechsel mit dem, was du im Rennen gesehen hast? Ist ein früh ausgefallener Fahrer als kurzer Balken zu sehen?
- **F033** Neues Design: jeden Menüpunkt in Dunkel und Hell ansehen; Leiste einklappen und neu laden; am Handy Menüknopf, Bereich wählen, Schublade schließt.
- **F024** Strecken: Monza und Monaco anklicken – erscheint die Streckenform? Monaco sollte „Verlauf aus dem Rennen 2025" zeigen.
- **F022** Live → Stints → Boxengasse: erscheint ein Stopp nach dem Wechsel und bleibt er stehen? Nach einem Server-Neustart mitten im Rennen fehlen die Stopps davor – das ist erwartet.
