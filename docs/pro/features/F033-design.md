# F033 — Neues Design: Seitenleiste, Navy, Hell/Dunkel

Status: test-im-browser · Gewünscht 2026-10-11 · Vorlage: app.formula1dashboard.com · Entwurf abgenommen: „passt, bau das design so um"

## Ziel

Das Gerüst der App erneuern: Navigation als Seitenleiste mit Symbolen statt 15 Menüpunkten in
einer Zeile, Navy-Farben, ein heller Modus. Inhalt der Seiten bleibt unverändert – Fahrerkarten
(F034) und Startseite (F035) sind eigene Features.

## Abnahmekriterien

1. Links eine Seitenleiste mit Gruppen und Symbolen; der aktive Bereich ist markiert.
2. Die Leiste lässt sich auf Symbole einklappen, das bleibt über Neuladen erhalten.
3. Unter 900 px Breite ist die Leiste eine Schublade hinter einem Knopf; ein Klick auf einen Bereich oder daneben schließt sie.
4. Hell/Dunkel-Umschalter oben rechts; ohne eigene Wahl folgt die App dem System; die Wahl bleibt erhalten.
5. Jede bestehende Seite funktioniert wie vorher und ist in **beiden** Themen lesbar – kein Text, der auf seinem Hintergrund verschwindet.
6. Live und News werden weiterhin ausgeblendet, wenn kein Server erreichbar ist (I-05); „● Live" erscheint während einer Session.
7. Die Live-Tabelle passt weiter ohne Querscrollen (I-03).
8. Kein neuer externer Dienst: die Symbole sind eingebettet, nicht nachgeladen.

## Randfälle

- Hart verdrahtete dunkle Farben in CSS und JavaScript (`#fff`, `#000b`, `#3a0d0d` …) brechen den hellen Modus → in Farbvariablen überführen.
- Rennleitungsflagge „CHEQUERED" ist weiß → im hellen Modus unsichtbar.
- Kennungen, an denen der Code hängt: `#nav a[data-r]`, `#season`, `#refresh`, `#nav-live`, `#nav-news` – bleiben.
- Bereiche, die es noch nicht gibt (Statistik, F036–F043), erscheinen erst mit ihrer Seite – ein Menüpunkt ohne Seite würde still auf die Übersicht umleiten.
- `localStorage` gesperrt (privates Fenster) → Thema und Leiste fallen auf Standard zurück, kein Fehler.

## Nicht enthalten

- Fahrerkarten (F034), Startseiten-Kacheln (F035), neue Statistikseiten (F036–F043).

## Dateien

- `index.html`: Gerüst, Symbol-Sprite
- `style.css`: Farbvariablen für beide Themen, Seitenleiste, Kopfleiste
- `live.css`: hart verdrahtete Farben
- `app.js`: Thema, Einklappen, Schublade, Seitentitel
- `live.js`: Flaggenfarben

## Geprüft (2026-10-11)

Gebaut und geprüft im Testordner `/_neu/` auf dem N100, bevor die echte App umgestellt wurde.

| Kriterium | Beleg |
|---|---|
| 1 Seitenleiste | Gruppen, Symbole, aktiver Bereich markiert, Seitentitel oben |
| 2 Einklappen bleibt | Klick → Klasse und Speicher gesetzt, nach Neuladen weiter eingeklappt; Ausklappen löscht den Eintrag |
| 3 Schublade | unter 1100 px: Knopf öffnet, Menüpunkt, Abdunkelung, Escape und ein Klick auf die schon offene Seite schließen; geschlossen nicht per Tab erreichbar; offen gelassen und breit gezogen bleibt nichts hängen |
| 4 Hell/Dunkel | Wahl bleibt über Neuladen; ohne Wahl folgt die App dem System (mit hell vorgegebenem System geprüft) |
| 5 Beide Themen lesbar | Kontrastprüfung über alle 15 Seiten: je 4186 Texte, in beiden Themen kein Text unter 3:1. Prüfer vorher mit absichtlich weißem Text auf Weiß getestet – gefunden, Kontrast 1,0 |
| 6 Live und News | Live außerhalb einer Session versteckt; freigegeben an Position 2 mit Funk-Symbol und Punkt |
| 7 Live-Tabelle ohne Querscrollen | gemessen bei 1920, 1366, 1280, 1180, 1101 (offen), 1100 und 920 (Schublade), 1280 (eingeklappt): passt überall |
| 8 Kein neuer Dienst | geladen werden nur Schriften, N100, Jolpica, Flaggen |

**Drei Messungen waren zunächst falsch** und wären als grün durchgegangen: die Live-Tabelle wurde am gemerkten Stints-Tab statt an der Zeitentabelle vermessen; Analyse und Telemetrie wurden geprüft, bevor ihre Diagramme geladen waren; und Übergänge frieren ein, wenn der Browser-Bereich verborgen ist – `getComputedStyle` lieferte dann den Startwert.

**Unabhängige Durchsicht** (gegnerischer Prüfer mit Angriffsliste) fand sieben bestätigte Fehler, alle behoben und einzeln nachgewiesen: Diagrammbeschriftungen im dunklen Thema grau statt in Teamfarbe (R-09), Initialen weiß auf fast weißem Grund, elf historische Teamfarben auf Weiß unsichtbar (R-10), geschlossene Schublade in der Tab-Reihenfolge, Knopftext oben statt mittig, Schublade öffnet sich nach Größenänderung von selbst, veralteter Hinweis „● Live oben im Menü". Dazu: der Speicherzugriff für die Saison war ungeschützt und hätte in einem privaten Fenster die ganze App abbrechen lassen.

## Grenzen

- Unter etwa 830 px Breite scrollt die Live-Tabelle innerhalb ihrer Karte – zwölf Spalten passen auf ein Handy nicht. Das war vor dem Umbau genauso; die Seite selbst scrollt nirgends quer.
- Firefox ESR 115 und älter kennt `:has()` nicht: dort bleiben in der Live-Tabelle alle Spalten stehen und sie scrollt quer.
- Stewart und BAR werden im hellen Thema beide zum selben Grau (1999 waren beide am Start).

## Browsertest

1. Jeden Menüpunkt anklicken, in Dunkel und Hell.
2. Leiste einklappen, neu laden – bleibt eingeklappt.
3. Handygröße: Menüknopf, Bereich wählen, Schublade schließt.
4. Während einer Session: „Live" mit pulsierendem Punkt erscheint in der Leiste.
