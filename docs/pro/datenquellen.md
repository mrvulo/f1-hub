# Datenquellen

Alle kostenlos (I-01). Was hier steht, hat Zeit gekostet – vor einer Änderung an Datenzugriffen lesen.

## Jolpica (Ergast-Nachfolger) — `api.jolpi.ca/ergast/f1`

Kalender, Ergebnisse, WM-Stände, Fahrer, Teams, Strecken. Der Browser fragt direkt an.

- WM-Stände nur mit Saison: `/drivers/X/driverstandings` ohne Jahr antwortet `400`.
- **500 Abfragen je Stunde für den ganzen Anschluss**, 4 je Sekunde; danach `429` mit `Retry-After`. Die Betreiber wollen die Grenze weiter senken.
- **Gesamtexport** (`/data/dumps/download/`, CSV, 15 MB): alles seit 1950 in einem Abruf, frei für private Nutzung, 14 Tage verzögert. Braucht eine eigene Kennung (User-Agent), sonst leere Antwort. Daraus baut `tools/build-history.mjs` die `history.js`.
- Höchstens 100 Zeilen je Antwort, Seiten über `offset`.
- Rund 500 Anfragen pro Stunde. Gedrosselte Antworten kommen **ohne CORS-Header** und erscheinen im Browser als Netzwerkfehler, nicht als `429`. Der Client stellt Anfragen deshalb in eine Warteschlange (`ergQ`, 320 ms Abstand).
- Antwortet vereinzelt mit `403` (N100 im Dezember 2026) und immer, wenn die Seite als Datei geöffnet ist (R-15). Die App zeigt dann den letzten bekannten Stand (`Cache.stale`).
- Rennergebnisse kommen oft erst Stunden nach dem Rennen; bis dahin springt OpenF1 ein (R-01).
- **WM-Stand und Rennergebnisse laufen an Sprint-Wochenenden auseinander.** Die Stände enthalten die Sprintpunkte schon und melden „nach Runde 17", während `/17/results` noch leer ist (gemessen 2026-10-11, Singapur). Saisonfortschritt und „letzter Sieger" deshalb aus den Rennergebnissen ableiten, nie aus der Runde des WM-Stands.

## OpenF1 — `api.openf1.org/v1`

Analyse, Telemetrie, vorläufige Ergebnisse. Der Browser fragt direkt an.

- Daten erst ab Saison 2023.
- **Während einer laufenden Session gesperrt**: `401`, ohne CORS-Header, auch für vergangene Sessions. Nach Sessionende wieder frei. Live-Zugriff nur mit Bezahlschlüssel (I-01). Die App fängt das ab und sagt es dem Nutzer.
- Zeitstempel haben sechs Nachkommastellen – `ts()` in features.js kürzt sie, sonst liefert `Date.parse` `NaN`.
- `/location` enthält vereinzelt Punkte bei `(0, 0)`; vor dem Zeichnen herausfiltern.
- **Nicht jedes Rennen hat Positionsdaten.** Monaco 2026 fehlt komplett. Leere Abfragen beantwortet OpenF1 mit `404` „No results found." statt mit `[]` – das ist kein Fehler des Aufrufs. Wer `/location` braucht, nimmt das jüngste Rennen *mit* Daten und greift auf ältere zurück (`circuitLayout()`).
- **Höchstens 3 Abfragen je Sekunde und 30 je Minute**, sonst `429` (gemessen 2026-12-28). `of1Q` hält 28 je Minute ein (I-12).
- `/location` für alle Autos: 3,9 Werte je Sekunde und Auto, zwei Minuten sind rund 1,3 MB, gepackt 115 KB. Koordinaten in Zehntelmetern, passen im Mittel auf 0,8 m zur Form aus `tracks.js`.
- `/pit`: `date` ist die Ausfahrt; Einfahrt = `date` − `lane_duration`.
- `/team_radio`: MP3-Dateien bei livetiming.formula1.com, ohne Anmeldung abspielbar.
- Termine der nächsten Saison stehen schon im Winter in `/meetings` und `/sessions`, bei Jolpica erst kurz vor dem Start.
- Wer in Runde 1 ausfällt, kann eine einzige Runde mit einem Beginn nach Rennende haben (Verstappen, Monaco 2026).

## MultiViewer — `api.multiviewer.app/api/v1/circuits/<circuit_key>/<Jahr>`

Streckenform, Drehung, Kurven, Streckenposten-Sektoren und bei der Hälfte der Strecken gemessene Mini-Sektor-Grenzen.
Inoffiziell, nur beim Bauen von `tracks.js` abgefragt (`node tools/build-tracks.mjs`, ergänzt nur Fehlendes; einzelne Strecken mit Nummer erzwingen).
Ohne Messung sind die Grenzen je Sektor gleichmäßig verteilt (`g: 1`), dort ist die Live-Karte ungenauer.

## Offizielles F1-Live-Timing — `livetiming.formula1.com`

Über den eigenen Server auf dem N100 (Betrieb: [server/README.md](../../server/README.md)), weil es keine CORS-Header sendet und eine dauerhafte Verbindung braucht.

- `/signalrcore` funktioniert ohne Anmeldung: `negotiate` per POST, Cookie mitschicken. Der alte `/signalr`-Endpunkt antwortet mit `401`.
- **`Subscribe` meldet immer „ok", auch für ungültige Topic-Namen.** Ob ein Name gültig war, zeigt erst der Snapshot: er enthält nur die gültigen. Neue Topics deshalb immer mit einer Kontrollgruppe bekannter Namen prüfen.
- Gültig (gemessen 2026-10-11): `SessionInfo`, `SessionStatus`, `SessionData`, `Heartbeat`, `LapCount`, `TrackStatus`, `ExtrapolatedClock`, `WeatherData`, `DriverList`, `TimingData`, `TimingDataF1`, `TimingAppData`, `TimingStats`, `TopThree`, `RaceControlMessages`, `TeamRadio`, `TyreStintSeries`, `CurrentTyres`, `LapSeries`, `PitLaneTimeCollection`.
- **Nicht** angeboten: `Position`, `CarData` und ihre `.z`-Varianten (nur mit F1TV), `DriverRaceInfo`, `ChampionshipPrediction` (I-06). Deshalb keine Live-Streckenkarte und keine Live-Telemetrie.
- **Seit 15.10.2026 verlangt F1 für das Archiv (`/static/…/*.jsonStream`) ein F1TV-Abo** (`401`). `/signalrcore` und die Funk-MP3 sind weiter frei (gemessen 2026-12-28; Stand vom 06.12. kam an).
- Der Feed schickt Deltas. Objekte mit Zahlenschlüsseln patchen Arrays, `_deleted` entfernt Einträge – `merge()` in livetiming.js setzt das um.

### Felder, deren Bedeutung gemessen werden musste

**Mini-Sektoren** — `TimingData.Lines[n].Sectors[s].Segments[i].Status`, 8 je Sektor, 24 je Runde (I-07):

| Code | Bedeutung | Beleg |
|---|---|---|
| 0 | noch nicht befahren | vor dem Start und auf der Outlap |
| 2048 | Segment absolviert (gelb) | 22100× vor dem Start |
| 2049 | persönliche Bestzeit (grün) | 2164× unter grüner Flagge |
| 2051 | Bestzeit aller Fahrer (lila) | 82× unter grüner Flagge – rund 26-mal seltener als grün |
| 2064 | Boxengasse / Outlap (blau) | Outlap begann mit `[2064,2064,2064,2048,…]` |

`2068` tauchte in keiner Messung auf und ist deshalb nicht eingetragen.

**Stints** — `TimingAppData.Lines[n].Stints` enthält die ganze Reifenhistorie (I-08):
- `TotalLaps` zählt die Runden auf dem Reifen **einschließlich** der Vorbelastung; `StartLaps` sagt, wie viele beim Aufziehen schon drauf waren. Gefahren wurde die Differenz.
- Ein Boxenstopp ohne Reifenwechsel erzeugt einen Eintrag mit `TyresNotChanged="1"`, während der alte weiterzählt (beobachtet: 20 → 23 über vier Runden, der neue blieb bei 6). Solche Einträge sind kein zweiter Reifensatz. Mit dieser Regel stimmt die Summe bei allen 22 Fahrern auf eine Runde.
- `LapNumber` ist die Runde der gespeicherten `LapTime`, nicht der Stintbeginn.

**Boxenstopps** — `PitLaneTimeCollection.PitTimes[n]` = `{ Duration, Lap }` (I-09):
- Benachrichtigungsstrom: der Eintrag verschwindet kurz nach der Meldung wieder. Der Server schreibt ihn mit.
- `Duration` ist die **Durchfahrtszeit der Boxengasse** (in Singapur rund 24 s), nicht die Standzeit (rund 2,5 s).
- Der erste Snapshot enthält nur den jeweils letzten Stopp. Nach einem Server-Neustart mitten in einer Session fehlen die Stopps davor.

## Offizielle Porträts (media.formula1.com)

`common/f1/<Jahr>/<team>/<kürzel>/<Jahr><team><kürzel>right.webp`, team = Name ohne Leerzeichen (`racingbulls`, `haasf1team`), kürzel = je drei Buchstaben Vor- und Nachname + `01` (`arvlin01`).
Am 2026-12-29 für alle 25 Fahrer der Saison 2026 geprüft. Ob 2027 dasselbe Muster gilt, zeigt sich im Februar; sonst greift das freie Foto.

## Wikipedia, Wikidata, Wikimedia Commons

Freie Fotos der Fahrer (`pageimages` mit `pilicense=free`, sonst Wikidata P18, sonst andere Sprachen). Nur beim Bauen abgefragt,
eine Abfrage je Sekunde. Ab 1996 vollständig, in den 1950ern fehlt etwa ein Drittel – dort gibt es kein freies Foto.

## RSS-Feeds

Formula1.com, Motorsport.com, Autosport, RaceFans (Englisch), Motorsport.com DE, Formel1.de (Deutsch). Ohne CORS-Header, deshalb über den Server.

- Motorsport.com DE und Formel1.de syndizieren wortgleiche Artikel (R-05). Fast gleiche Titel dürfen nur verschmelzen, wenn sie sich nicht in einem unterscheidenden Wort trennen: „Samstag-Zeitplan" und „Sonntag-Zeitplan" sind zu 83 % wortgleich und trotzdem zwei Artikel.
- Formula1.com liefert kein Datum; der Server nimmt den Zeitpunkt des ersten Auftauchens.

## Discord

Webhook-URL nur in `server/.env` (I-02). Texte auf Englisch (I-10).
