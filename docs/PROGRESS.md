# Stand der Arbeit

**Das ist die Zwischenstandsdatei.** In einem neuen Chat genügt: „Lies `docs/PROGRESS.md` und mach dort weiter.“
Danach noch lesen: `CLAUDE.md` (Arbeitsweise), `docs/SPEC.md` (Coding-Protokoll, verbindlich) und die letzten Einträge
in `docs/DECISIONS.md` (D-098, D-099).

Stand: 24.12.2026, 12:40 UTC. Gearbeitet wird in `.claude/worktrees/m6` (Branch `m6-feinschliff`).

## Was Andreas zuletzt festgelegt hat (24.12.2026)

- **Nach dem M6-Gate ist erst einmal Schluss** (neueste Vorgabe): laufende Pakete, Selbsttest und Pull Request von M6 noch
  fertigstellen, danach nichts Neues anfangen.
- Er testet am Abend **mehrere Gates auf einmal** (M5a, M5b, M6). Der Koordinator prüft jedes Gate vorher selbst (D-098).
  Gemergt wird nichts.
- Bis zu 5 Subagenten, benannt mit Modell und Aufgabe („Opus high · M6 Ton“).

## Übersicht

| Meilenstein                     | Branch                         | Pull Request   | Stand                               |
| ------------------------------- | ------------------------------ | -------------- | ----------------------------------- |
| M5a Freunde, Rangliste, Meister | `m5a-freunde-rangliste`        | 8 → `main`     | Selbsttest grün, wartet auf Andreas |
| M5b Online-Kämpfe               | `m5b-online-kaempfe` (auf M5a) | 9 → M5a-Branch | Selbsttest grün, wartet auf Andreas |
| M6 Feinschliff                  | `m6-feinschliff` (auf M5b)     | noch keiner    | in Arbeit (siehe unten)             |

Die Branches bauen aufeinander auf: erst M5a mergen, dann M5b, dann M6. Nach dem Mergen sind Migration und Function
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

In `m6-feinschliff` zusammengeführt und geprüft: Endstand M5b, Kulissen, Sonderkarten in der Engine (Version 6, samt
Korrektur der Lich-Form), Ton. Entscheidungen: D-100 bis D-102.

Laufende Pakete, je ein eigener Arbeitsordner `.claude/worktrees/m6-<name>` und Branch `m6-paket-<name>`:

| Paket       | Inhalt                                                                       | Stand     |
| ----------- | ---------------------------------------------------------------------------- | --------- |
| `karten-ui` | Sonderkarten in der Oberfläche, Champion, Kulisse einschalten, Grund am Ende | in Arbeit |
| `tutorial`  | Übungskampf mit Sprechblasen, Hinweise in Deck und Sammlung (D-102)          | in Arbeit |
| `packs`     | Pack-Animation                                                               | gemergt   |
| `leistung`  | Messung und Beschleunigung bei 100 bis 180 Einheiten                         | in Arbeit |
| `pwa`       | Installationshinweis (SPEC 15) und sicheres Laden neuer Versionen            | in Arbeit |

Danach: Pakete prüfen und mergen, Selbsttest, Pull Request auf `m5b-online-kaempfe`.

`BALANCE.md` ist für Engine-Version 6 neu erzeugt: alle Karten zwischen 44 und 55 %, im Mittel 1,8 Upgrades pro Spieler.
**Vor dem Gate noch offen:** Die Rechenzeiten der Bots darin (bis 4,3 s) stammen aus einem Lauf mit niedrigster Priorität
auf der ausgelasteten VM und sagen nichts aus. Auf der ruhigen VM neu messen:
`pnpm sim bots --first master --second hard --matches 100 --seed 9500 --out docs/BALANCE.md`. Grenzen aus D-095: rund 0,8 s pro
Entscheidung, Server 2 s für Nachspielen plus eine Entscheidung. Werden sie gerissen, weniger Simulationen für „Meister“.

Zu den Sonderkarten (Paket E) noch wichtig:

- **Die App zeigt die neuen Karten noch falsch:** Trommel und Nachschub sehen im Angebot und im Hinweis wie die normale
  Karte aus. Deshalb Paket E nie ohne die Darstellung (Punkt 3) ausliefern.
- Für die Darstellung: `OfferSlot` hat `elite`, `drum` und `reinforce`, jeweils mit `card` (bei Trommel und Nachschub ist
  das nur die ersetzte Karte, ohne Wirkung). `Unit.champion` markiert den Champion. `BattleState.drums[spieler]` zählt
  die Trommeln der Runde. In `PickInfo.spawned` ist bei Elite die kleinste ID der Champion, bei Nachschub steht je Art
  eine neue ID, bei der Trommel nichts. Neue Kampfereignisse gibt es nicht. `ArmyEntry.kind` ersetzt `double`.
- Balance (`pnpm sim specials`), Siegquote mit Karte gegenüber der besten anderen Wahl: Elite +5,0 ± 4,8 Punkte, Nachschub
  +4,0 ± 4,8, Trommel −7,1 ± 3,1. Die Trommel ist früh schwach und spät brauchbar; ihre Werte sind unverändert.

Zum Ton (Paket T) noch wichtig:

- Alle Klänge werden im Browser erzeugt, es gibt keine Audiodateien (D-100).
- Gehört hat den Ton noch niemand. Andreas soll am Gerät prüfen: Menü- und Kampfmusik samt Übergang, große Schlacht ohne
  Knattern, Regler unter **Profil → Ton**, Jingles, Ticken der letzten 5 Sekunden, Pack öffnen, iPhone (Ton erst nach
  dem ersten Tippen, stumm bei aktivem Stummschalter).
- Die Pack-Klänge hängen am Öffnen, nicht an der Animation. Kommt die Pack-Animation, müssen sie angepasst werden.

Push-Nachrichten und Capacitor sind freiwillig und brauchen vorher eine Entscheidung von Andreas.

## Arbeitsordner

Alle unter `.claude/worktrees/`, nur in dieser VM: `gate` (Gate-Läufe), `m5b-…` (fertig und gemergt), `m6`
(`m6-feinschliff`), `m6-kulissen` (gemergt), `m6-sonderkarten`, `m6-ton`.

## Nächster Schritt

1. **Andreas:** M5a (Pull Request 8) testen und mergen. **Dann in Pull Request 9 das Ziel umstellen:** oben neben dem Titel
   **Edit**, bei **base** `main` wählen. Ohne das landet M5b nur im M5a-Branch und nicht in `main`. Danach 9 testen und
   mergen, zum Schluss einmal die Schritte in `docs/DEPLOY.md`.
2. **Neuer Chat:** mit M6 weitermachen, siehe „M6: Stand“. Die Agenten laufen nur in der Sitzung, die sie gestartet hat; in
   einer neuen Sitzung den Stand der Paket-Branches ansehen und dort weitermachen.
