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
| I-05 | Die App läuft ohne N100; dann fallen nur Live-Timing und News weg | Desktop-Verknüpfung und GitHub Pages müssen allein funktionieren | 2026-10-04 · user bestätigt: „ist die desktop verknüpfung aktuell" | code (`SERVER` in `live.js`) |
| I-06 | Im Live-Timing nur Topics abonnieren, die `/signalrcore` anbietet – `Position` und `CarData` in keiner Schreibweise | Unbekannte Topics werden still ignoriert; der Eintrag sieht wirksam aus und tut nichts | 2026-10-04 · Notiz · 2026-10-11 gemessen · R-07 | check |
| I-07 | Mini-Sektor-Farben nur aus gemessenen Status-Codes; unbekannte Codes bleiben grau | Eine falsche Farbe ist schlimmer als keine | 2026-10-11 · gemessen | check |
| I-08 | Stints: Einträge mit `TyresNotChanged="1"` verwerfen; gefahrene Runden = `TotalLaps − StartLaps` | Sonst zeigt die Reifenhistorie Wechsel, die nie stattfanden | 2026-10-11 · gemessen · R-06 | check |
| I-09 | Boxenstopps schreibt der Server mit; den Rohstrom `PitLaneTimeCollection` nicht durchreichen | F1 löscht jeden Eintrag kurz nach der Meldung | 2026-10-11 · gemessen · R-04 | check |
| I-10 | Texte, die in Discord landen, sind Englisch; App-Oberfläche und Code-Kommentare bleiben Deutsch | Die Discord-Community kommt aus aller Welt | 2026-07-28 · user: „generell immer englisch verwenden weil die leute hier überall herkommen" | manual |
| I-11 | Keine CSS-Variablen in SVG-Attributen (`fill="var(…)"`), nur in `style`; Teamfarben laufen durch `ink()` | Nicht jeder Browser wertet Variablen in SVG-Attributen aus – der Link auf dem Desktop öffnet Firefox. Ohne `ink()` verschwinden helle Teamfarben im hellen Thema | 2026-10-11 · R-10 | check |
