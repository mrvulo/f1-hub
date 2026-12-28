# Invarianten

Was nicht kaputtgehen darf: Regel, warum, wann entschieden, wer sie bewacht.
Wächter: `check` = `node tools/check.mjs` schlägt fehl · `code` = eine einzige Stelle im Code · `manual` = Durchsicht oder Browsertest.

Quelle: `user` (Zitat) · `code` · Commit · `gemessen` (am Live-Feed nachgewiesen) · `R-xx` (aus einer Regression gelernt).

| ID | Regel | Warum | Entschieden · Quelle | Wächter |
|---|---|---|---|---|
| I-01 | Alles kostenlos: keine Bezahl-APIs, keine API-Schlüssel, keine kostenpflichtigen Dienste | Grundauftrag der App | 2026-10-04 · user: „alles free ohne zu bezahlen" | manual |
| I-02 | `server/.env` kommt nie ins Repo, und keine getrackte Datei enthält eine Discord-Webhook-URL | Das Repo ist öffentlich; wer den Webhook hat, schreibt in den Kanal | 2026-10-11 · user: „ja mach das, aber ohne die .env" | check |
| I-03 | Die Live-Timing-Tabelle passt ohne Querscrollen | Ausdrücklicher Wunsch; Spalten waren abgeschnitten | 2026-10-11 · user: „will keine bar zum scrollen von links nach rechts" · R-02 | manual |
| I-04 | Der Client bleibt statisch im Repo-Wurzelverzeichnis, ohne Build-Schritt | GitHub Pages liefert die Wurzel aus, `~/f1hub/public` ist eine Kopie davon – Verschieben bricht beides | 2026-10-04 · code | check |
| I-05 | Die App läuft ohne N100; dann fallen nur Live-Timing und News weg | GitHub Pages muss allein funktionieren. Die Desktop-Verknüpfung öffnet seit 2026-12-28 den N100 (R-15) | 2026-10-04 · user bestätigt: „ist die desktop verknüpfung aktuell" | code (`SERVER` in `live.js`) |
| I-06 | Im Live-Timing nur Topics abonnieren, die `/signalrcore` anbietet – `Position` und `CarData` in keiner Schreibweise | Unbekannte Topics werden still ignoriert; der Eintrag sieht wirksam aus und tut nichts | 2026-10-04 · Notiz · 2026-10-11 gemessen · R-07 | check |
| I-07 | Mini-Sektor-Farben nur aus gemessenen Status-Codes; unbekannte Codes bleiben grau | Eine falsche Farbe ist schlimmer als keine | 2026-10-11 · gemessen | check |
| I-08 | Stints: Einträge mit `TyresNotChanged="1"` verwerfen; gefahrene Runden = `TotalLaps − StartLaps` | Sonst zeigt die Reifenhistorie Wechsel, die nie stattfanden | 2026-10-11 · gemessen · R-06 | check |
| I-09 | Boxenstopps schreibt der Server mit; den Rohstrom `PitLaneTimeCollection` nicht durchreichen | F1 löscht jeden Eintrag kurz nach der Meldung | 2026-10-11 · gemessen · R-04 | check |
| I-10 | Texte, die in Discord landen, sind Englisch; App-Oberfläche und Code-Kommentare bleiben Deutsch | Die Discord-Community kommt aus aller Welt | 2026-07-28 · user: „generell immer englisch verwenden weil die leute hier überall herkommen" | manual |
| I-11 | Keine CSS-Variablen in SVG-Attributen (`fill="var(…)"`), nur in `style`; Teamfarben laufen durch `ink()` | Nicht jeder Browser wertet Variablen in SVG-Attributen aus – der Link auf dem Desktop öffnet Firefox. Ohne `ink()` verschwinden helle Teamfarben im hellen Thema | 2026-10-11 · R-10 | check |
| I-12 | OpenF1 höchstens 28 Abfragen je Minute, alle über `of1()`; nach einem Fehler Pause statt Dauerfeuer | Grenze 30 je Minute und 3 je Sekunde; darüber `429`, und jede Seite zeigt Fehler | 2026-12-28 · gemessen · R-11 | check |
| I-13 | Datensparsam: Projekt unter 800 KB, Antworten über 100 KB nur im Arbeitsspeicher, Positionen höchstens 10 Stücke, seit zwei Wochen Abgelaufenes beim Start löschen | Ausdrücklicher Wunsch | 2026-12-28 · user: „nicht zu riesig bauen. Generell alle Daten. Ich will nicht, dass überall so viele Daten rumliegen" | check |
| I-14 | Orte auf der Live-Karte nur aus Mini-Sektor-Durchfahrten, die der Server mitschreibt, und immer als berechnet beschriften | Im zusammengeführten Stand sieht ein Segment der Vorrunde aus wie ein eben befahrenes; echte Positionen gibt es live nicht frei (I-06) | 2026-12-28 · code | check |
| I-15 | Live-Ansicht ersetzt nur geänderte Teile (`setHtml`), Boxenfunk-Einträge werden nie neu gebaut | Vorher brach jede Aktualisierung den laufenden Funkspruch ab | 2026-12-28 · R-12 | manual |
| I-16 | Alle eingebundenen Dateien tragen eine Versionsmarke `?v=` aus ihrem Inhalt; vor dem Commit `node tools/check.mjs --stamp` | Browser zeigten sonst das alte Stylesheet zum neuen HTML | 2026-12-28 · R-16 | check |
| I-17 | Abgeschlossene Saisons kommen aus `history.js`, nie aus Einzelabfragen; nach dem Saisonende `node tools/build-history.mjs` und `HISTORY_LAST` in app.js erhöhen | Jolpica erlaubt 500 Abfragen je Stunde für den ganzen Anschluss; ein Fahrerprofil kostete 19 | 2026-12-28 · R-17 | check |
