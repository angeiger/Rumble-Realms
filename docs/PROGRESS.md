# Stand der Arbeit

**Das ist die Zwischenstandsdatei.** In einem neuen Chat genügt: „Lies `docs/PROGRESS.md` und mach dort weiter.“
Danach noch lesen: `CLAUDE.md` (Arbeitsweise), `docs/SPEC.md` (Coding-Protokoll, verbindlich) und die letzten Einträge
in `docs/DECISIONS.md` (D-098, D-099).

Stand: 24.12.2026, 11:20 UTC. Branch im Hauptordner: `m5b-online-kaempfe`.

## Was Andreas zuletzt festgelegt hat (24.12.2026)

- **Nach M5b ist erst einmal Schluss.** Laufende Agenten dürfen zu Ende arbeiten, Neues wird nicht angefangen. Mit M6
  geht es in einem neuen Chat weiter.
- Die Gates M5a und M5b testet der Koordinator selbst (D-098). Die echten Tests und das Mergen macht Andreas später.
- Bis zu 5 Subagenten, benannt mit Modell und Aufgabe („Opus high · M6 Ton“).

## Übersicht

| Meilenstein                     | Branch                         | Pull Request   | Stand                               |
| ------------------------------- | ------------------------------ | -------------- | ----------------------------------- |
| M5a Freunde, Rangliste, Meister | `m5a-freunde-rangliste`        | 8 → `main`     | Selbsttest grün, wartet auf Andreas |
| M5b Online-Kämpfe               | `m5b-online-kaempfe` (auf M5a) | 9 → M5a-Branch | Selbsttest grün, wartet auf Andreas |
| M6 Feinschliff                  | `m6-feinschliff` (auf M5b)     | noch keiner    | angefangen, pausiert (siehe unten)  |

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

Bekannte Lücken:

- Verlassen beide Spieler ein Match, bleibt es offen, bis einer zurückkommt. So lange können beide kein neues beginnen.
- Öffnet der Magic Link einen neuen Tab, geht ein Einladungscode aus `/join/<code>` verloren.

## M6: was schon da ist

| Paket | Inhalt                                                          | Branch                      | Stand                                                                              |
| ----- | --------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------- |
| K     | Kulisse je Arena                                                | in `m6-feinschliff` gemergt | fertig, aber noch nicht eingeschaltet                                              |
| E     | Sonderkarten Elite, Kriegstrommel, Nachschub (Engine-Version 6) | `m6-paket-sonderkarten`     | Agent fertig (577 Engine-Tests grün), vom Koordinator nicht geprüft, nicht gemergt |
| T     | Ton: Effekte, Musik, Einstellungen                              | `m6-paket-ton`              | Agent fertig (59 neue Tests grün), vom Koordinator nicht geprüft, nicht gemergt    |

Beide Agenten haben alles committet; die Paket-Branches sind nur in dieser VM, nicht auf GitHub.

Offen für M6, in dieser Reihenfolge sinnvoll:

1. Endstand von M5b in `m6-feinschliff` mergen, dann E und T prüfen und mergen, danach `pnpm sync:functions`.
2. Kulisse einschalten: in `BattleScreen.tsx` `arena={arenaForElo(<Elo zu Kampfbeginn>)}` an `BattleCanvas` geben und
   das Elo zu Kampfbeginn festhalten, sonst wechselt die Kulisse hinter dem Ergebnis.
3. Oberfläche und Effekte für die drei neuen Sonderkarten, `BALANCE.md` neu erzeugen.
4. Tutorial (SPEC 9.4 und 9.6), Pack-Animation, Leistung bei 100 bis 180 Einheiten.
5. Kleinigkeit: Wer wegen verpasster Züge oder durch Aufgeben verliert, sieht „Niederlage“ ohne Begründung.
6. Gate und Pull Request.

Zu den Sonderkarten (Paket E) noch wichtig:

- **Die App zeigt die neuen Karten noch falsch:** Trommel und Nachschub sehen im Angebot und im Hinweis wie die normale
  Karte aus. Deshalb Paket E nie ohne die Darstellung (Punkt 3) ausliefern.
- Für die Darstellung: `OfferSlot` hat `elite`, `drum` und `reinforce`, jeweils mit `card` (bei Trommel und Nachschub ist
  das nur die ersetzte Karte, ohne Wirkung). `Unit.champion` markiert den Champion. `BattleState.drums[spieler]` zählt
  die Trommeln der Runde. In `PickInfo.spawned` ist bei Elite die kleinste ID der Champion, bei Nachschub steht je Art
  eine neue ID, bei der Trommel nichts. Neue Kampfereignisse gibt es nicht. `ArmyEntry.kind` ersetzt `double`.
- Balance (`pnpm sim specials`), Siegquote mit Karte gegenüber der besten anderen Wahl: Elite +5,0 ± 4,8 Punkte, Nachschub
  +4,0 ± 4,8, Trommel −7,1 ± 3,1. Die Trommel ist früh schwach und spät brauchbar; ihre Werte sind unverändert.
- **Alter Fehler in der Engine, noch nicht behoben:** `lichForm` in `packages/engine/src/battle/sim.ts` trägt den Lich-Geist als
  seinen eigenen Beschwörer ein (im Code nachgesehen). Er zählt sich mit und hält nur 3 statt 4 Skelette. Abhilfe laut Agent: in der Schleife
  `o !== g` prüfen. Das ändert Kampfergebnisse, gehört also in Engine-Version 6, bevor sie ausgeliefert wird.

Zum Ton (Paket T) noch wichtig:

- Alle Klänge werden im Browser erzeugt, es gibt keine Audiodateien. Das weicht von SPEC 11 (Kenney-Dateien) ab und
  braucht noch einen Eintrag in `docs/DECISIONS.md` (vorgesehen als D-100).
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
2. **Neuer Chat:** mit M6 weitermachen, Liste „Offen für M6“ oben, Punkt 1. Es läuft kein Agent mehr.
