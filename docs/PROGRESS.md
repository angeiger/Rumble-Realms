# Stand der Arbeit

Gedächtnis des Projekts. Nach einem Neustart: `CLAUDE.md`, `docs/SPEC.md` (Coding-Protokoll), diese Datei und die
letzten Einträge in `docs/DECISIONS.md` lesen, dann bei „Nächster Schritt“ weitermachen.

## Auftrag vom 24.12.2026

Durcharbeiten, bis Andreas unterbricht. Gates prüft der Koordinator selbst und macht dann mit dem nächsten
Meilenstein weiter (D-098); Andreas testet abends. Bis zu 5 Subagenten, benannt mit Modell und Aufgabe. Nie mergen.

## Übersicht

| Meilenstein                     | Branch                         | Pull Request | Stand                               |
| ------------------------------- | ------------------------------ | ------------ | ----------------------------------- |
| M5a Freunde, Rangliste, Meister | `m5a-freunde-rangliste`        | 8            | Selbsttest grün, wartet auf Andreas |
| M5b Online-Kämpfe               | `m5b-online-kaempfe` (auf M5a) | –            | in Arbeit                           |
| M6 Feinschliff                  | –                              | –            | offen                               |

**M5a-Gate, Selbsttest vom 24.12.2026** (Commit d0ff933): Lint, Typecheck, 1114 Unit-Tests, SQL-Tests, Deno-Prüfung,
Backend-Tests, 19 Browser-Tests ohne Server und 8 gegen den lokalen Stack grün. „Ganzes Match bis zum Ergebnis“ lief
beim ersten Mal in seine Zeitgrenze, während fünf Agenten die VM auslasteten; einzeln wiederholt ist er grün, in der
CI auf demselben Commit auch.

## M5b: Pakete

| Paket | Inhalt                                                                         | Wer         | Stand           |
| ----- | ------------------------------------------------------------------------------ | ----------- | --------------- |
| V     | Vertrag: Protokoll, Zeiten, Nachspielen, Schnittstellen                        | Koordinator | fertig          |
| S     | Server-Logik: Aktionen, MemoryStore, Tests                                     | Opus high   | fertig, gemergt |
| D     | Datenbank: Migration, SupabaseStore, SQL- und Backend-Tests, Realtime im Stack | Opus high   | läuft           |
| C     | App-Logik: Online-Sitzung, onlineStore, Supabase-Anbindung                     | Opus high   | fertig, gemergt |
| U     | Oberfläche: Suche, Herausfordern, Link, Uhr, Ergebnis                          | Sonnet high | fertig, gemergt |
| Z     | Zusammenführen, Browser-Test mit zwei Spielern, Review, Gate, Pull Request     | Koordinator | offen           |

Die Pakete arbeiten in eigenen Worktrees unter `.claude/worktrees/` auf den Branches `m5b-paket-…` (nur lokal). Der
Worktree `.claude/worktrees/gate` dient den Gate-Läufen.

## Vorgezogen aus M6

| Paket | Inhalt                                                       | Wer         | Stand                                                                                |
| ----- | ------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------ |
| K     | Kulisse je Arena                                             | Sonnet high | fertig, in `m6-feinschliff` gemergt; Arena-Nummer in BattleScreen.tsx noch übergeben |
| E     | Weitere Sonderkarten in der Engine (`m6-paket-sonderkarten`) | Opus high   | läuft                                                                                |
| T     | Ton: Effekte, Musik, Einstellungen (`m6-paket-ton`)          | Sonnet high | läuft                                                                                |

Geplant für M6: Tutorial, Ton, Pack-Animation, Leistung, weitere Sonderkarten (Elite, Kriegstrommel, Nachschub). Push
und Capacitor sind freiwillig und brauchen vorher eine Entscheidung von Andreas.

## Nächster Schritt

Ergebnisse der Pakete S, D, C und U prüfen und in `m5b-online-kaempfe` zusammenführen, danach Paket Z.
