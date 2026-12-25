# Stand der Arbeit

**Das ist die Zwischenstandsdatei.** In einem neuen Chat genügt: „Lies `docs/PROGRESS.md` und mach dort weiter.“
Danach noch lesen: `CLAUDE.md` (Arbeitsweise), `docs/SPEC.md` (Coding-Protokoll, verbindlich) und die letzten Einträge
in `docs/DECISIONS.md` (D-098 bis D-115).

Stand: 25.12.2026. M5a bis M8 sind gebaut und selbst getestet und warten auf Andreas (testen, mergen). In Arbeit ist M9.

## In Arbeit: M9 Neue Figuren und Filmmusik (Branch `m9-figuren`, zweigt von `m8-grafik` ab)

**Auftrag von Andreas (25.12.2026):** alle Spielfiguren von Grund auf neu mit Blender, cool und leicht bedrohlich, keine übergroßen Köpfe
und Augen; Vorbild sind fünf Beispielbilder (nur lokal, `screenshots/`, nie committen). Animationen danach ebenfalls neu. Mit den
Arenen ist er zufrieden, sie bleiben. Außerdem: Musik wie epische Filmmusik, die Effekte bleiben. **Weiterarbeiten, bis er ausdrücklich
stoppt, auch über das 5-Stunden-Limit hinweg.** Bis zu 5 Subagenten (Opus, high). Gemergt wird nichts.

Arbeitsordner: `.claude/worktrees/m8-grafik` (Branch `m9-figuren`), Musik: `.claude/worktrees/m9-musik` (Branch `m9-paket-musik`).
Anleitung und Stil: `tools/art/GUIDE.md`. Vorschau: `tools/art/look.py`, Endfassung: `tools/art/build.py`. Rohbilder: `~/.cache/rr-hero`.

| Paket                                                                                     | Stand                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baukasten `tools/art/hero` (Anatomie, Rüstung, Stoffsimulation, Posen)                    | fertig                                                                                                                                                                                                                                                                                                                                      |
| `knight` (Maßstab)                                                                        | überarbeitet und abgenommen, Endfassung wird am Schluss mit allen gerendert                                                                                                                                                                                                                                                                 |
| Krieger: `assassin`, `archer`, `berserker`, `musketeer`                                   | abgenommen, Endfassung läuft (`final2.log`)                                                                                                                                                                                                                                                                                                 |
| Magier: `healer`, `necromancer`, `ghost`, `pyromancer`, `frost_shaman`                    | abgenommen, Endfassung folgt (`final3.log`)                                                                                                                                                                                                                                                                                                 |
| Untote: `skeleton`, `summoned_skeleton`, `zombie`, `tnt`                                  | abgenommen                                                                                                                                                                                                                                                                                                                                  |
| Kreaturen: `whelp`, `bat`, `beetle`                                                       | abgenommen                                                                                                                                                                                                                                                                                                                                  |
| Stein und Pilz: `golem`, `mini_golem`, `shroomling`                                       | `golem`, `mini_golem` abgenommen, `shroomling` fast fertig (Subagent arbeitet)                                                                                                                                                                                                                                                              |
| Filmmusik (Entscheidung D-117)                                                            | fertig und eingebaut; Andreas muss sie anhören                                                                                                                                                                                                                                                                                              |
| Endfassung rendern, ins Spiel übernehmen, Größen und Zeiten in der App                    | im Arbeitsordner veröffentlicht, noch nicht committet (Bögen erst am Schluss, sonst wächst das Repo): `knight`, `skeleton`, `summoned_skeleton`, `zombie`, `tnt`, `whelp`, `beetle`. Es folgen die Krieger (`final2.log`), dann `healer` bis `mini_golem` (`final3.log`), dann `shroomling`; jeweils mit `build.py … --no-render --publish` |
| Prüfung: Gesamtbogen, Blindtest, Farbenblindheit, Aufnahmen aus dem Kampf                 | erste Kampfbilder (Arena 1 und 3) gut; Rest offen                                                                                                                                                                                                                                                                                           |
| Nebenbei: zwei schnelle Reiter-Taps landeten auf der falschen Seite (Fehler älter als M9) | behoben (0ddd717); Browser-Test scheitert mit altem Code 2 von 2, mit neuem 5 von 5 grün                                                                                                                                                                                                                                                    |
| Alte Figurenskripte entfernt, README, D-116, Namen „Bogenschützin“ und „Heilerin“         | fertig                                                                                                                                                                                                                                                                                                                                      |
| Pull Request `m9-figuren` auf `m8-grafik`, Gate-Bericht                                   | offen                                                                                                                                                                                                                                                                                                                                       |

## Fertig, wartet auf Andreas: M8 Grafik (Branch `m8-grafik`, zweigt von `m7-abschluss` ab)

Auftrag: `docs/GRAFIK.md`. Arbeitsordner `.claude/worktrees/m8-grafik`. **Andreas hat am 24.12.2026 ausdrücklich verlangt, an den
STOPPs nicht zu warten, sondern bis zu seinem Stopp durchzuarbeiten**, auch über einen Reset des 5-Stunden-Limits hinweg. Gemergt
wird nichts. Bedienung der Pipeline: `tools/art/README.md`; Blender liegt in `~/tools/blender-venv`, Rohbilder in
`~/.cache/rr-art`.

| Schritt                                                    | Stand                                                                                                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Phase 0: Branch, Worktree, Blender, Pipeline (`tools/art`) | fertig                                                                                                                         |
| Phase 1: `knight`, `archer`, `bat`, Arena 1                | fertig, im Repo                                                                                                                |
| Phase 2: Einbindung (Atlas, Laden, Animationslogik)        | fertig; ganze Testsuite grün                                                                                                   |
| Phase 3: übrige 17 Figuren                                 | fertig, alle 20 im Repo; Blindtest Runde 2: Figur und Team 80 von 80                                                           |
| Phase 4: Arenen 2 bis 5                                    | fertig, im Repo, im Spielbild geprüft (360 × 640, 412 × 915, 430 × 932, breites Fenster); Leben am Rand (`ambient*.ts`) fertig |
| Phase 5: Effekte                                           | fertig, zusammengeführt, in den Arenen 1, 3 und 5 nachgesehen (D-115)                                                          |
| Phase 6: Abschluss                                         | fertig, alle Prüfungen grün, Grenzwerte eingehalten, Pull Request 12 offen                                                     |

## Was Andreas zuletzt festgelegt hat (24.12.2026)

- **Weiterarbeiten bis zum 5-Stunden-Limit, danach automatisch dort weitermachen, wo es aufgehört hat, und das Projekt
  vollständig zu Ende bringen** (neueste Vorgabe, ersetzt „nach dem M6-Gate ist Schluss“).
- Er testet **mehrere Gates auf einmal** (M5a, M5b, M6). Der Koordinator prüft jedes Gate vorher selbst (D-098). Gemergt wird
  nichts.
- Bis zu 5 Subagenten, benannt mit Modell und Aufgabe („Opus high · M6 Ton“).

## Übersicht

| Meilenstein                     | Branch                         | Pull Request    | Stand                               |
| ------------------------------- | ------------------------------ | --------------- | ----------------------------------- |
| M5a Freunde, Rangliste, Meister | `m5a-freunde-rangliste`        | 8 → `main`      | Selbsttest grün, wartet auf Andreas |
| M5b Online-Kämpfe               | `m5b-online-kaempfe` (auf M5a) | 9 → M5a-Branch  | Selbsttest grün, wartet auf Andreas |
| M6 Feinschliff                  | `m6-feinschliff` (auf M5b)     | 10 → M5b-Branch | Selbsttest grün, wartet auf Andreas |
| Abschluss (M7)                  | `m7-abschluss` (auf M6)        | 11 → M6-Branch  | Selbsttest grün, wartet auf Andreas |
| Neue Grafik (M8)                | `m8-grafik` (auf M7)           | 12 → M7-Branch  | Selbsttest grün, wartet auf Andreas |

Die Branches bauen aufeinander auf: erst M5a mergen, dann M5b, dann M6, dann den Abschluss, zuletzt M8. Nach dem Mergen sind Migration und Function
von Hand einzuspielen: `docs/DEPLOY.md`.

## M5a: Selbsttest

Commit d0ff933: Lint, Typecheck, 1114 Unit-Tests, SQL-Tests, Deno-Prüfung, Backend-Tests, 19 Browser-Tests ohne Server
und 8 gegen den lokalen Stack grün. „Ganzes Match bis zum Ergebnis“ lief beim ersten Mal in seine Zeitgrenze, während
fünf Agenten die VM auslasteten; einzeln wiederholt ist er grün, in der CI auf demselben Commit auch.

## M5b: Stand

Alle Pakete sind auf `m5b-online-kaempfe` zusammengeführt: Vertrag, Server-Logik, Datenbank mit Realtime, App-Logik,
Oberfläche. Regeln und Zeiten stehen in D-099.

**Selbsttest vom 24.12.2026, alles grün:** Lint, Typecheck, 1336 Unit-Tests (Engine 540, Server-Logik 285, App 479,
Werkzeuge 32), 1239 SQL-Prüfungen, Deno-Prüfung (36), Robustheitslauf, Build, 58 Backend-Tests mit echtem Realtime und vier
neue Browser-Tests mit zwei Spielern (`apps/web/e2e/online.server.e2e.ts`). Die älteren Browser-Tests (mit und ohne
Server) liefen für M5b nur in der CI, dort grün. Ob die CI auf dem letzten Commit grün ist, steht im Pull Request 9.

Vier Tests waren unterwegs rot, jedes Mal wegen zu knapper Zeitgrenzen, nie wegen eines falschen Ergebnisses: Klicks im
Zwei-Spieler-Test, zwei Server-Tests ganzer Matches, ein Test der Spielsitzung. Sie haben jetzt eigene Grenzen.

Nicht geprüft: echte Handys und das echte Supabase-Projekt. Am Gerät ansehen: Herausforderung, verschickter Link und
Suche mit zwei Handys, Handy mitten im Match sperren, WLAN kurz ausschalten.

Die zwei bekannten Lücken (von beiden verlassenes Match, Einladungscode nach dem Magic Link) sind in M6 behoben (D-103).

## M6: Stand

Alle Pakete sind in `m6-feinschliff` zusammengeführt. Entscheidungen: D-100 bis D-106.

| Paket          | Inhalt                                                                              |
| -------------- | ----------------------------------------------------------------------------------- |
| Sonderkarten   | Elite, Kriegstrommel, Nachschub in Engine (Version 6) und Oberfläche (D-101, D-104) |
| Tutorial       | Übungskampf mit Sprechblasen, danach Pack und drei Hinweise (D-102)                 |
| Ton            | Effekte, Jingles und Musik, im Browser erzeugt (D-100)                              |
| Kulissen       | eigene Kulisse je Arena                                                             |
| Pack-Animation | Öffnen mit Wackeln, Platzen und Aufdecken                                           |
| Leistung       | neuer Zeichenweg für große Schlachten, automatischer Sparmodus (D-106)              |
| Installation   | Installationshinweis, neue Versionen nur noch auf Knopfdruck (D-105)                |
| Lücken aus M5b | verlassene Matches, Einladungscode nach dem Magic Link (D-103)                      |

**Selbsttest vom 24.12.2026, alles grün:** Lint, Typecheck, 1606 Unit-Tests (App 703, Engine 578, Server-Logik 289,
Werkzeuge 36), 1239 SQL-Prüfungen, Deno-Prüfung (36), Robustheitslauf, Build, 58 Backend-Tests, 22 Browser-Tests ohne Server
und 12 mit Server, darunter vier mit zwei Spielern. SQL-, Deno- und Backend-Tests liefen vor den letzten zwei Paketen
(Installation, Leistung); beide ändern nur die App.

Zwei Browser-Tests waren unterwegs rot. „Draft: ein Tippen spielt“ fand einen echten Fehler (Hinweis zu weit oben), er ist
behoben. Der Tutorial-Durchlauf maß mitten im Hereinfliegen der Karten; der Test wartet das jetzt ab und lief danach
viermal unter Last durch.

Rechenzeit der Bots auf der ruhigen VM (`BALANCE.md`): „Meister“ im Mittel 0,15 s, höchstens 0,85 s; am Server Nachspielen plus
langsamste Entscheidung 0,94 s. Die Grenzen aus D-095 sind eingehalten.

Am Gerät noch ungeprüft:

- **Ton:** Gehört hat ihn noch niemand. Menü- und Kampfmusik samt Übergang, große Schlacht ohne Knattern, Regler unter
  **Profil → Ton**, Ticken der letzten 5 Sekunden, Pack öffnen, iPhone (Ton erst nach dem ersten Tippen).
- **Leistung:** Die VM hat keine Grafikkarte. Ob große Schlachten auf einem echten Handy flüssig laufen, zeigt nur das Gerät.
- **Installation** auf Android und iPhone, danach das Laden einer neuen Version.

Balance der Sonderkarten (`pnpm sim specials`), Siegquote mit Karte gegenüber der besten anderen Wahl: Elite +5,0 ± 4,8
Punkte, Nachschub +4,0 ± 4,8, Trommel −7,1 ± 3,1. Die Trommel ist früh schwach und spät brauchbar.

Nach Änderungen an Regeln oder Kartenwerten kann `tutorialSession.test.ts` einen neuen Seed für den Übungskampf verlangen.

Push-Nachrichten und Capacitor lässt Andreas weg (D-107).

## Arbeitsordner

Alle unter `.claude/worktrees/`, nur in dieser VM: `m6` (`m6-feinschliff`), `m6-…` und `m5b-…` (fertig und gemergt), `gate`
(frühere Gate-Läufe).

## Abschluss: Stand

Arbeitsordner `.claude/worktrees/abschluss`, Branch `m7-abschluss` (auf M6). **Den Ordner `m6` nicht anfassen**, dort testet
Andreas mit `pnpm dev:stack`. Vor eigenen Läufen mit dem lokalen Stack prüfen, ob Port 5173 belegt ist.

| Schritt                                                                 | Stand                                                            |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------- |
| SPEC gegen den Code prüfen: Engine (4, 5, 6, 12)                        | fertig, Befunde behoben (D-108, Engine-Version 7)                |
| Balance mit Engine-Version 7 neu messen (`docs/BALANCE.md`)             | fertig, keine Karte auffällig                                    |
| SPEC gegen den Code prüfen: App und Server (7 bis 11, 14, 15)           | fertig, Befunde in den nächsten zwei Paketen                     |
| Konto, Start ohne Netz, Sprache                                         | fertig und zusammengeführt (D-110)                               |
| Anzeige, Texte, Kampfgeschwindigkeit, Kulisse                           | fertig und zusammengeführt (D-112)                               |
| Sicherheitsprüfung von Datenbank und Function                           | fertig, keine kritische Lücke                                    |
| Server-Härtung nach der Sicherheitsprüfung                              | fertig und zusammengeführt (D-111), Tests mit lokalem Stack grün |
| Bots im Web Worker                                                      | fertig, zusammengeführt und nachgemessen (D-109)                 |
| Pakete zusammenführen, danach `pnpm sync:functions`                     | fertig                                                           |
| Selbsttest (auch mit lokalem Stack), Robustheitslauf mit 10 000 Matches | fertig, Zahlen unten                                             |
| Pull Request auf `m6-feinschliff`, Gate-Bericht                         | offen als #11, der Stand der GitHub-Prüfungen steht dort         |

Push-Nachrichten und Capacitor (App-Verpackung) lässt Andreas weg (D-107). Gehen Agenten durch eine neue Sitzung verloren:
die genannten Branches ansehen und die Aufgabe mit deren Stand neu vergeben. Schwere Läufe immer über
`flock /tmp/rr-heavy.lock`.

**Selbsttest vom 24.12.2026:** Lint, Typecheck, 1740 Unit-Tests (App 804, Engine 597, Server-Logik 303, Werkzeuge 36), Build,
10 000 Matches im Robustheitslauf, 1305 SQL-Prüfungen, Deno-Prüfung (39), 61 Backend-Tests, 30 Browser-Tests ohne Server und 12
mit Server. Die Functions von `main` und M6 bestehen ihre Backend-Tests auch mit der neuen Datenbank.

Vier Browser-Tests waren unterwegs rot, jedes Mal wegen des Tests: Sonderkarten im Angebot, neuer Umschalter im
Freunde-Tab, zweizeiliger Hinweis, und ein Match, das der Test nur mit Glück gewann. Sie sind berichtigt.

## Nächster Schritt

1. **Andreas:** testen und mergen. Reihenfolge: M5a (8), M5b (9), M6 (10), Abschluss (11). Testlisten stehen in den Pull
   Requests 10 und 11. Vor dem Mergen von 9, 10 und 11 jeweils **das Ziel umstellen:** oben neben dem Titel **Edit**, bei
   **base** `main` wählen. Zum Schluss einmal die Schritte in `docs/DEPLOY.md` (drei neue Migrationen, dann die Function).
2. **Agent:** nur noch Rückmeldungen aus Andreas' Test beheben.
