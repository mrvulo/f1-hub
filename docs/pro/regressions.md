# Regressionen

Jeder behobene Fehler. Vor Änderungen in einem Bereich dessen Einträge lesen.
Zweiter Eintrag mit demselben Symptom → Wächter einbauen (Prüfskript oder eine einzige Code-Stelle) und Invariante verlinken.

| ID | Datum | Bereich | Symptom | Ursache | Wächter |
|---|---|---|---|---|---|
| R-01 | 2026-10-04 | Ergebnisse | Rennergebnis Stunden nach dem Rennen noch nicht da | Jolpica trägt Ergebnisse oft erst Stunden später ein | code: Rückgriff auf OpenF1 (86408c6) |
| R-02 | 2026-10-11 | Live-Timing | Querscrollbar, rechte Spalten abgeschnitten | Die Rennleitung stand neben der Tabelle und nahm ein Drittel der Breite | I-03 (manual) |
| R-03 | 2026-10-11 | Deploy | Gepushte Änderung erscheint nicht auf dem N100 | `~/f1hub/public` ist eine Handkopie, kein Git-Checkout | manual: Deploy-Schritt in [CLAUDE.md](../../CLAUDE.md) |
| R-04 | 2026-10-11 | Live · Boxenstopps | Spalte „Boxengasse" fast immer leer | `PitLaneTimeCollection` ist ein Benachrichtigungsstrom: F1 löscht jeden Eintrag kurz nach der Meldung | I-09 (check) |
| R-05 | 2026-10-11 | News | Gleiche Artikel doppelt – 24 von 58 deutschen | Motorsport.com DE und Formel1.de syndizieren denselben Text, entdoppelt wurde nur über den Link | code: `dedupe()` in server/src/news.js |
| R-06 | 2026-10-11 | Live · Stints | Reifenwechsel angezeigt, die nie stattfanden (vor Auslieferung gefunden) | Ein Stopp ohne Reifenwechsel erzeugt einen Eintrag mit `TyresNotChanged="1"`, der alte zählt weiter | I-08 (check) |
| R-07 | 2026-10-11 | Server · Live | `Position.z` und `CarData.z` abonniert, es kam nie etwas an (vor Auslieferung gefunden) | `/signalrcore` ignoriert unbekannte Topics still. Das war seit 2026-10-04 bekannt, stand aber in einer Gedächtnisnotiz außerhalb des Repos | I-06 (check) · Wissen jetzt in [datenquellen.md](datenquellen.md) |
| R-08 | 2026-10-11 | Live · Layout | Querscrollbar bei 1280 und 920 px zurück (vor Auslieferung gefunden) | Spalten wurden über die Fensterbreite ausgeblendet; seit der Seitenleiste sagt die Fensterbreite nichts mehr über den Platz der Tabelle | I-03 · Container-Abfrage in live.css |
| R-09 | 2026-10-11 | Design · Diagramme | Beschriftungen in Teamfarbe im dunklen Thema grau (vor Auslieferung gefunden) | `.chart text` war spezifischer als `.tc`; vorher stand die Farbe inline und gewann immer | `.chart text.tc` in style.css |
| R-10 | 2026-10-11 | Design · heller Modus | Renault-Gelb, Honda- und Stewart-Weiß, BAR-Grau auf Weiß unsichtbar (vor Auslieferung gefunden) | Teamfarben sind für dunklen Grund gewählt | I-11 (check) · `ink()` |
| R-11 | 2026-12-28 | OpenF1 | `429` nach schnellem Wechsel zwischen Sessions (vor Auslieferung gefunden) | Grenze ist 30 Abfragen je Minute, die Warteschlange kannte nur den Abstand | I-12 (check) |
| R-12 | 2026-12-28 | Live · Boxenfunk | Funkspruch brach nach höchstens zwei Sekunden ab, Listen sprangen nach oben | Die ganze Ansicht wurde bei jeder Aktualisierung neu gebaut | I-15 · `setHtml()` |
| R-14 | 2026-12-28 | Live · Verbindung | Nach Serverausfall blieb „nicht erreichbar“ stehen; nach Sessionwechsel in einer Lücke alte Boxenstopps (vor Auslieferung gefunden) | Gerüst-Kennung blieb stehen; Aufräumen nur bei Delta, nicht beim Snapshot | code: `root._key`, `fullNext` |
| R-13 | 2026-12-28 | Saisonwahl | Einmal gewählte Saison blieb für immer eingestellt, auch im neuen Jahr | Wahl lag im localStorage | code: sessionStorage, `HOME_SEASON` |
| R-15 | 2026-12-28 | Desktop-Verknüpfung | „Failed to fetch" auf der Startseite, wenn `index.html` direkt als Datei geöffnet wird | Jolpica antwortet Browsern mit Herkunft „null" mit `403`; über http aus demselben Browser `200` (gemessen) | Verknüpfung öffnet `http://192.168.178.72:8790/`; Hinweis in `errorBox()` |
| R-16 | 2026-12-28 | Auslieferung | Neues HTML mit altem Stylesheet, Seite zerfallen (vor Auslieferung gefunden) | Zwischenspeicher des Browsers | I-16 (check) |
| R-17 | 2026-12-28 | Fahrerprofil | „Lade Saisons …" hörte nicht auf | 19 Abfragen je Profil rissen die Stundengrenze; jede gebremste Abfrage wiederholte für sich, alle zugleich, ohne Zeitlimit | I-17 (check) · `makeQueue`: Sperre hält die ganze Schlange an · 20 s Zeitlimit |
| R-18 | 2026-12-28 | Fahrerprofil | Poles falsch (Norris 36 statt 20) | Qualifying-Zählung der Datenbank; jetzt Startplatz 1 im Rennen | `history.js` |
| R-19 | 2026-12-29 | Fahrerfotos | Lindblad nur als grauer Umriss, andere im Anzug von 2025 oder vom falschen Team | OpenF1 verlinkt veraltete Bilder; der Platzhalter kommt mit Status 200 und fällt deshalb nicht auf | code: `portrait()` bildet die Adresse aus Jahr, Team und Name, ohne Platzhalter (404 → `photoFail`) |
| R-20 | 2026-12-29 | Teams | Lawson stand bei Red Bull | Bei mehreren Teams galt das letzte der Liste, sie war nach erstem Einsatz sortiert; er half in Rennen 12–14 aus | code: Reihenfolge nach letztem Rennen (`build-history.mjs`, `driverStandings`), `mainTeam()` |
