# Entscheidungen

Nur anhängen, Neuestes unten. `assumed` = Claude hat einen Standard gewählt, du kannst ihn kippen.

Format: Datum · Entscheidung · Quelle (Zitat / Commit / assumed) · Feature

## 2026-10-04 — Aufbau

- 2026-10-04 · Eine F1-App, die alles zeigt und nur auf kostenlosen Quellen aufbaut · user: „können wir eine programm bauen das mir alle infos über die f1 und die rennen anzeigt alles free ohne zu bezahlen" · I-01
- 2026-10-04 · Desktop-Verknüpfung „F1 Hub" · user: „mach eine verknüpfung auf den desktop" · F008
- 2026-10-04 · Eigenes F1-Icon · user: „ja mach ein f1 icon" → „danke, sieht gut aus" · F008
- 2026-10-04 · Alle acht Verbesserungen umsetzen: Live-Timing und News über einen Dienst auf dem N100, Discord-Erinnerungen, Teamkollegen-Duell, Fahrervergleich, Streckenkarte und Telemetrie aus OpenF1, GitHub Pages, Teamfarben und Weltmeister nachpflegen · user: „mach alle" · F009–F016
- 2026-10-04 · Erinnerungen über einen Discord-Webhook; die URL steht nur in `server/.env` · user hat den Webhook geschickt, „ist angekommen" · F011 · I-02
- 2026-10-04 · Rennergebnis vorläufig aus OpenF1, bis Jolpica nachzieht · user: „das ergebniss vom heutigen rennen steht da noch nicht" → „ist im discord angekommen" · F017

## 2026-10-11 — Live-Timing ausgebaut

- 2026-10-11 · Doppelte News-Artikel ausblenden, committen und pushen · user: „commit und push" · F018
- 2026-10-11 · Arbeitsordner ist `Desktop\Test\F1Hub` · user: „können wir den ordner auf C:\Users\aobiw\Desktop\Test\F1Hub ändern"
- 2026-10-11 · Den N100-Dienst behalten – ohne ihn gibt es weder Live-Timing noch News · user fragte „brauchen wir es wenn nein dann weg damit", nach der Erklärung behalten
- 2026-10-11 · Mini-Sektoren, volle Wetterleiste, Beste-Spalte · user: „ja geh das an" · F019
- 2026-10-11 · Live-Streckenkarte mit Fahrerpunkten und Live-Telemetrie gewünscht – über den freien Zugang nicht zu bekommen · user: „ich will aber das so mit track map telemetire usw" · F025, F026 · I-06
- 2026-10-11 · assumed · Keine Mapbox-Satellitenkarte, eine selbst gezeichnete Linie passt zum dunklen Design und braucht keinen Schlüssel · F025 · I-01
- 2026-10-11 · Keine Querscrollbar in der Zeitentabelle · user: „will keine bar zum scrollen von links nach rechts" · F020 · I-03
- 2026-10-11 · Alle Spalten behalten, stattdessen Platz schaffen (Rennleitung unter die Tabelle) · user: „passt, committe die layout änderung" · F020
- 2026-10-11 · Client-Änderungen sofort auf den N100 kopieren, Serverarbeit danach · user: „ja mach so, erst die client änderungen rüberkopieren"
- 2026-10-11 · Serverarbeiten auch während des laufenden Rennens · user: „kannst jetzt schon die serverarbeiten machen?"
- 2026-10-11 · Live-Streams nutzen: Stints und Reifenhistorie · user: „mach die live streams, stints und reifenhistorie" · F021
- 2026-10-11 · Boxengassenzeiten · user: „mach die boxenstoppzeiten auch noch" · F022
- 2026-10-11 · assumed · Nur `PitLaneTimeCollection` abonniert; `TyreStintSeries`, `CurrentTyres`, `LapSeries`, `SessionData` nicht – zusammen 10 KB je Abfrage, doppeln vorhandene Daten oder wurden nicht angefragt · F022
- 2026-10-11 · Server-Quellcode ins Repo, ohne `.env` · user: „ja mach das, aber ohne die .env" · F023 · I-02
- 2026-10-11 · Nach GitHub pushen · user: „ja push"
- 2026-10-11 · Nicht gewählt: OpenF1-Bezahlschlüssel für Live-Karte und Live-Telemetrie · user wählte stattdessen „mach die karte und telemetrie für beendete sessions" · F027 · I-01
- 2026-10-11 · Karte und Telemetrie für beendete Sessions gab es schon (Telemetrie-Bereich, F014); stattdessen der Streckenverlauf im Strecken-Dialog, nach dem Rennen · user: „ja mach das nach dem rennen" · F024
- 2026-10-11 · Projekt-Doku unter `docs/pro/` aufsetzen · user: `/pro`
- 2026-10-11 · Gestaltung und Funktionsumfang an app.formula1dashboard.com orientieren · user: „du kannst ddir hier viel abschauen von der gestaltung wie was er da alles hat will ich auch so" · F033–F043
- 2026-10-11 · assumed · Fotos und Logos von dort nicht übernehmen – sie liegen auf deren Server; Fahrerfotos weiter aus OpenF1, Teams über Farben · F034
- 2026-10-11 · Alle elf Vorschläge umsetzen, Reihenfolge: Design zuerst, dann Fahrerkarten und Startseite, dann die Statistikseiten, die handgepflegten zuletzt · user: „alle" · F033–F043
- 2026-10-11 · Entwurf abgenommen, App so umbauen · user: „passt, bau das design so um" · F033
- 2026-10-11 · assumed · Unter 1100 px wird die Leiste zur Schublade – darunter passt die Live-Tabelle neben der offenen Leiste nicht (gemessen) · F033 · I-03
- 2026-10-11 · assumed · „Live" bleibt wie bisher nur während einer Session in der Leiste · F033
- 2026-10-11 · assumed · Im hellen Thema werden zu helle Teamfarben abgedunkelt statt durch andere ersetzt; sie bleiben erkennbar · F033

## 2026-12-28 — Ausbau zum Rennzentrum

- 2026-12-28 · Den F1 Hub ausbauen: besser als vergleichbare Seiten, Karte mit Positionen, Boxenfunk, schnellste Daten, neues Icon; alles andere zu F1 löschen, wenig Daten · user (Sprache): „Ich will nur noch dieses F1 Hub … dass man genau sieht, wo die Positionen sind, die Funkdinger" · F028, F029, F034, F035, F037, F038, F045–F048 · I-13
- 2026-12-28 · assumed · Live-Karte über Mini-Sektor-Durchfahrten statt F1TV-Abo oder OpenF1-Bezahlzugang – I-01 bleibt, F025 lebt damit in anderer Form wieder auf · F045 · I-14
- 2026-12-28 · assumed · Streckenformen fest in `tracks.js` (47 KB) statt sie je Aufruf aus OpenF1 zu zeichnen: sofort da, auch während einer Session · ersetzt den Weg aus F024
- 2026-12-28 · assumed · Server schickt Änderungen per Server-Sent Events alle 250 ms statt Abfrage alle 2 s · F046
- 2026-12-28 · assumed · Januar und Februar startet die App mit der Vorsaison und zeigt den Countdown zum Auftakt; die Saisonwahl gilt nur je Besuch · F035
- 2026-12-28 · assumed · Icon: rotes Feld, „F1" als eigene Flächen, Streckenlinie von Spa im Hintergrund – kein offizielles Logo · F008
- 2026-12-28 · assumed · Desktop-Verknüpfung öffnet den N100 statt der Datei, weil Jolpica Dateiaufrufe abweist · F008 · R-15
- 2026-12-28 · Der Hub sah nach dem Ausbau „fast genauso aus wie vorher" · user (Sprache): „Du hast kaum was gemacht" → neues Gesicht: Navigation oben statt Seitenleiste, Anthrazit und Rot statt Navy, Barlow Condensed, Fahrerplakate, fahrende Karte auf der Startseite · F049, ersetzt F033
- 2026-12-28 · Verknüpfung soll das echte F1-Zeichen zeigen · user (Sprache): „Sieht nicht aus wie echte Formel 1 Logo" → nur lokal aus der eigenen Bilddatei (`privat/`, nicht im Repo); die öffentliche Seite behält ihr eigenes Icon · F008
- 2026-12-28 · Alle Fahrer jedes Jahres mit Bild, auch die 1950er · user (Sprache): „Für jedes Jahr will ich alle Fahrer haben. Als Bilder da." → Fotos aus Wikipedia/Wikimedia (frei), eingefärbt in Teamfarbe; ohne freies Foto ein Helm · F050
- 2026-12-28 · assumed · Karrieredaten, Kalender und Sieger 1950–2026 fest in `history.js` (267 KB, wird nur bei Bedarf geladen), dafür `champions.js` entfernt; Grenze in I-13 von 600 auf 800 KB · F050
- 2026-12-28 · Weltmeister als letzter Punkt oben im Menü, mit Titelzahl je Fahrer und Meister jedes Jahres · user: „da oben ganz rechts noch Weltmeister machen und dann hinschreiben, wer welches Jahr Weltmeister wurde und wer wie viele Weltmeistertitel hat" · F007
- 2026-12-29 · Lindblad mit offiziellem Bild im Rennanzug · user (Sprache): „Da muss gibt ja von offizielle Bilder von dem im Anzug und allem" → ab Saison 2026 für alle Fahrer das offizielle Porträt der Saison, wie bisher nur verlinkt, nicht kopiert; Ersatz: freies Foto, dann Helm · F034 · R-19
- 2026-12-29 · Teamnamen richtigstellen, Lawson gehört zu Racing Bulls · user (Sprache): „Kann man die Teamnamen auch noch mal korrigieren, alle richtig machen?" → Namen wie auf formula1.com (`TEAM_NAMES`); Team eines Fahrers ist das seines letzten Rennens, Aushilfen stehen nur im Profil in Klammern · R-20
