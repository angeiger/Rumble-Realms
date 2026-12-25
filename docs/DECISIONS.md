# Entscheidungen und Annahmen

Hier stehen Annahmen, die die Spezifikation (`docs/SPEC.md`) offen lässt. Neueste Einträge unten.
Jeder Eintrag: was entschieden wurde und warum. Wer etwas ändert, ergänzt einen neuen Eintrag, statt alte zu löschen.

## M0 – Projektgerüst (14.11.2026)

### D-001 pnpm 10 statt pnpm 12

`packageManager` ist auf `pnpm@10.34.9` festgelegt.
Grund: Das in Ubuntu 26.04 mitgelieferte corepack (0.24) kann pnpm 11/12 nicht starten (anderes Startformat).
pnpm 10 wird weiter gepflegt, und Vercel erkennt es ohne zusätzliche Einstellung am Lockfile (`lockfileVersion: 9.0`).
Ein späterer Wechsel auf pnpm 12 ist möglich, braucht aber ein neueres corepack in der VM.

### D-002 TypeScript 6.0 statt 7.0

TypeScript ist auf `~6.0.3` festgelegt.
Grund: `typescript-eslint` (8.72) unterstützt nur TypeScript `< 6.1`. Ohne es gäbe es kein Lint für TypeScript,
also auch keine Determinismus-Regel (SPEC 2.6). Wechsel auf 7, sobald `typescript-eslint` es unterstützt.

### D-003 Pakete ohne Build-Schritt, Importe mit `.ts`-Endung

- Paketnamen: `@rumble-realms/engine`, `@rumble-realms/shared`, `@rumble-realms/web`, `@rumble-realms/sim-cli`.
- `engine` und `shared` werden direkt als TypeScript-Quelltext benutzt (`exports` zeigt auf `src/index.ts`), es gibt kein `dist`.
- Relative Importe tragen immer die Endung `.ts`. Aktiv sind `erasableSyntaxOnly` und `verbatimModuleSyntax`
  (kein `enum`, kein `namespace`, keine Parameter-Properties).

Grund: Derselbe Quelltext muss in vier Umgebungen laufen: Vite (Client), Vitest, Node (sim-cli) und Deno
(Supabase Edge Functions, SPEC 14.2). Deno verlangt die Endung `.ts`; „löschbare“ Typ-Syntax hält den Weg offen,
den Code ganz ohne Übersetzer auszuführen.

Nachtrag: `sim-cli` startet über `tsx`. Das Node 22 aus den Ubuntu-Paketen ist ohne die eingebaute
TypeScript-Unterstützung gebaut (`process.features.typescript` ist `false`), `node src/main.ts` geht dort also nicht.

### D-004 Engine ohne Abhängigkeiten und ohne DOM-Typen

`packages/engine` hat keine Laufzeit-Abhängigkeiten. Das `tsconfig` der Engine lädt weder DOM- noch Node-Typen
(`lib: ["ES2022"]`, `types: []`). Wer in der Engine `window`, `document` oder `process` benutzt, bekommt einen Typfehler.
Grund: SPEC 3 („reine Spiellogik, kein DOM“) wird so vom Compiler geprüft statt nur per Absprache.

### D-005 Determinismus-Regel als Erlaubnisliste

Im Engine-Paket verbietet ESLint:

- jeden Zugriff auf `Math.*` außer `abs`, `min`, `max`, `sign`, `trunc`, `floor`, `ceil`, `imul`, `clz32`,
- `Date` (auch `new Date()` und `Date.now`), `performance`, `setTimeout`, `setInterval`, `globalThis`.

Grund: SPEC 2.6 und 6.1. Eine Erlaubnisliste ist sicherer als eine Verbotsliste, weil auch `Math.sqrt`, `Math.pow`,
`Math.exp` usw. auf verschiedenen Geräten in der letzten Stelle abweichen können.
Ein Test prüft, dass die Regel wirklich anschlägt.

### D-006 `ENGINE_VERSION` ist eine Ganzzahl

Start bei `1`, passend zur Spalte `matches.engine_version int` (SPEC 14.1).
Sie wird erhöht, sobald sich ein Kampfergebnis bei gleichem Input ändern kann.

### D-007 Tests: Vitest je Paket, Playwright erst ab M2

Testdateien liegen neben dem Quelltext (`*.test.ts`). Playwright kommt mit dem ersten echten Bildschirm in M2.
Grund: In M0 gibt es nichts zu klicken, und die Browser-Downloads (mehrere hundert MB) belasten VM und CI unnötig.

### D-008 i18n ohne Bibliothek

Eine kleine, typisierte Funktion `t()` liest `de.json` (maßgeblich) und `en.json`. Ein Test prüft, dass beide Dateien
dieselben Schlüssel haben. Grund: Für zwei Sprachen und einfache Platzhalter reicht das; spart Paketgröße.

### D-009 Schriften werden mit ausgeliefert

„Lilita One“ und „Nunito“ kommen über `@fontsource` ins Paket statt von Google-Servern.
Grund: Die PWA soll offline laufen, und es gehen keine Daten der Spieler an Google Fonts.

### D-010 Bibliotheken erst bei Bedarf

PixiJS, Zustand, zod und der Supabase-Client werden erst in dem Meilenstein installiert, der sie braucht (M1/M2/M4).
`packages/shared` ist in M0 ein leeres Gerüst.

### D-011 Vercel

Root Directory `apps/web`, Einstellungen in `apps/web/vercel.json` (Vite, Ausgabe `dist`, alle Pfade auf `index.html`
umgeleitet, damit später `/join/<code>` funktioniert). Node 22 über `engines`. Keine Vercel-Tokens im Repo oder in der VM;
das Projekt importiert Andreas selbst über die Vercel-Oberfläche.

### D-012 CI

GitHub Actions bei jedem Push und Pull Request: Installieren (`--frozen-lockfile`), Lint, Typecheck, Tests, Build.
Der Workflow hat nur Leserechte (`permissions: contents: read`) und benutzt keine Secrets.

### D-013 Lizenz offen

Das Repo ist öffentlich, enthält aber keine `LICENSE`-Datei. Damit gilt „alle Rechte vorbehalten“:
Andere dürfen den Code lesen, aber nicht weiterverwenden. Ob das so bleiben soll, entscheidet Andreas.

### D-014 Gebaute Dateien unter `/static`, Sprites unter `/assets`

Vite legt die gebauten Dateien (mit Prüfsumme im Namen) unter `/static/` ab statt unter `/assets/`.
Grund: SPEC 11 sieht `/assets/units/<id>/` für Sprites vor. Diese Dateien haben keine Prüfsumme im Namen und dürfen
deshalb nicht „für immer“ im Browser-Cache landen. So bekommt nur `/static/` den Header `immutable`.

### D-015 Entwicklungsserver räumt alten Service Worker weg

Entwicklungsserver (`pnpm dev`) und Vorschau des fertigen Builds (`pnpm preview`) laufen beide auf `localhost:5173`.
Ein Service Worker aus der Vorschau würde danach dem Entwicklungsserver weiter seinen gespeicherten Stand unterschieben.
Deshalb liefert der Entwicklungsserver unter `/sw.js` einen Service Worker aus, der sich selbst abmeldet,
die Caches leert und die Seite neu lädt. Beim Wechsel von Vorschau zu Entwicklung kann die Seite einmal kurz neu laden.

### D-016 Server nur auf `127.0.0.1`

Entwicklungs- und Vorschauserver lauschen nur auf `127.0.0.1:5173` (`strictPort`), nicht im Netz der VM.
Zugriff von außen ausschließlich über den SSH-Tunnel.

### D-017 `eslint-plugin-react-hooks` im Root

Das Plugin steht in den Root-Abhängigkeiten, weil die gemeinsame ESLint-Konfiguration im Root liegt.

## M1 – Engine ohne Grafik (14.11.2026)

### D-018 Die „10 Ursprungseinheiten“

M1 setzt die ersten zehn Zeilen der Tabelle in SPEC 5.2 um: Bogenschütze, Ritter, Lauf-TNT, Skelette, Heiler,
Musketier, Fledermäuse, Assassine, Berserker, Pilzlinge. Die übrigen sechs folgen in M3.

### D-019 Zustand ist veränderlich und reines JSON

Match- und Kampfzustand sind einfache Datenobjekte (keine Klassen, kein `Map`/`Set`). Die Engine-Funktionen ändern
sie direkt; `applyPick` gibt denselben Zustand zurück. Kopien macht `cloneState`.
Grund: schnelle Simulation (Bots rechnen später tausende Kämpfe), einfaches Speichern, Wiederverbinden und Hashen.

### D-020 Schnittstelle gegenüber dem Vorschlag in SPEC 6.4

- Das Feld (`MatchState.battle`) existiert schon im Draft; gewählte Karten spawnen ihre Einheiten direkt dort.
- Nach dem letzten Pick wechselt die Phase von selbst auf `battle`. `startBattle` gibt nur noch das Feld zurück.
- Neu: `endRound(state)` bucht nach dem Kampf die Leben, leert das Feld und bereitet den nächsten Draft vor.
- `stepTick(battle, events?)` sammelt Ereignisse nur, wenn eine Liste übergeben wird (Bots und Server brauchen keine).

### D-021 Zwei Positionen pro Einheit

Jede Einheit hat ein logisches Feld (`x, y`: zählt für Abstände, Reichweite, Flächenschaden) und ein belegtes Feld
(`tx, ty`). Beim Start eines Schritts belegt sie sofort das Zielfeld (Reservierung, SPEC 6.2) und gibt das alte frei;
logisch steht sie bis zur Ankunft noch auf dem alten Feld. Während des Schritts kann sie nicht angreifen.
Grund: Niemand bekommt Gratis-Treffer auf eine Einheit, die erst unterwegs ist, und Kolonnen stauen sich nicht.

### D-022 Reichweite und Abstände

Abstände werden zwischen Feldmitten als quadrierte Ganzzahlen verglichen. Reichweite 1 heißt „alle 8 Nachbarfelder“
(dx² + dy² ≤ 2), Reichweite r ≥ 2 heißt dx² + dy² ≤ r². Flächenschaden trifft Einheiten, deren Feldmitte im Radius liegt
(r 1 = Kreuz aus 5 Feldern, r 1,5 = 3 × 3 Felder). Flächenschaden trifft nur die Ebenen, die die Einheit auch angreifen kann.

### D-023 Wer Luft angreifen kann, steht in den Kartendaten

Maßgeblich ist die Spalte „Ziele“ der Tabelle 5.2. Fledermäuse sind Nahkämpfer und dürfen trotzdem Luft angreifen.

### D-024 Angriffe ohne Vorlaufzeit, Geschosse mit Flugzeit

Der erste Angriff ist sofort möglich, sobald das Ziel in Reichweite ist. Nahkampf trifft im selben Tick.
Geschosse fliegen mit fester Geschwindigkeit (Annahme: Bogenschütze 12 Felder/s, Musketier 20 Felder/s);
die Flugzeit ergibt sich aus dem Abstand beim Abschuss. Einheiten, die in einem Tick tödlich getroffen werden,
handeln in diesem Tick noch (gleichzeitige Tode, SPEC 6.1), bewegen sich aber nicht mehr.

### D-025 Schaden über Zeit ohne Rundungsverlust

Wirkt ein Effekt mit X Schaden pro Sekunde, wird der Schaden so auf die Ticks verteilt, dass nach jeder vollen
Sekunde genau X Schaden gefallen sind (Schaden im Tick k = ⌊X·k/20⌋ − ⌊X·(k−1)/20⌋).

### D-026 Platzierung

- Gerechnet wird aus Sicht des Spielers (Spalte 0–11, Reihe 0 = Grundlinie). Für Spieler B wird um 180° gedreht
  (Spalte 11 − c, Reihe 23 − r). So sind alle Gleichstandsregeln für beide Seiten spiegelgleich.
- Das Zentrum einer Karte ist die zufällige Spalte in der **vordersten Reihe ihrer Zone** (zur Feldmitte hin).
- Ist die Zone voll, geht es Zone für Zone Richtung Grundlinie weiter, danach Richtung Feldmitte.
  Erst wenn die ganze Hälfte auf dieser Ebene voll ist, verfallen Einheiten.

### D-027 Heiler

- Ohne verletzte Verbündete in Reichweite läuft er zur **nächstgelegenen** verletzten Verbündeten.
- Er heilt sich nicht selbst. Andere Heiler kann er heilen.
- „Keine Verbündeten mehr übrig“ heißt: keine Verbündeten außer Heilern. Dann greifen Heiler im Nahkampf an
  (nur Bodenziele). So stehen sich nie zwei Heilergruppen tatenlos gegenüber.

### D-028 Assassine und Lauf-TNT

- Assassine: Während der 2 s Aufladung tut er nichts. Ziel des Sprungs ist der zu diesem Zeitpunkt am weitesten
  entfernte Bodengegner; er landet auf dem freien Bodenfeld, das diesem Gegner am nächsten ist.
- Lauf-TNT: explodiert, sobald ein Bodengegner auf einem Nachbarfeld steht, auch mitten im Schritt.
  Explosionen können Kettenreaktionen im selben Tick auslösen.

### D-029 Seed

Der Match-Seed ist eine nicht negative ganze Zahl bis 2^53 − 1. Daraus werden getrennte Zufallsströme für
Münzwürfe, Angebote, Platzierung und Kampf abgeleitet (xoshiro128**, SPEC 6.1).

### D-030 Angebote, Münzwurf und Spielende

- Ein Angebot entsteht, indem das Deck gemischt wird und die ersten drei Karten genommen werden. Jedes Angebot
  verbraucht gleich viele Zufallszahlen, die Platzierung genau eine pro Karte. So hängen Angebote nie davon ab,
  was auf dem Feld steht.
- Der erste Münzwurf bestimmt den Startspieler von Runde 1, jeder weitere gilt nach einer unentschiedenen Runde.
- Nach dem letzten Kampf bleibt das Feld stehen (für die Anzeige). Danach nimmt die Engine keine Picks mehr an.
- Die Regel „Gleichstand → kleinere Reihe“ bei der Platzierung (SPEC 4.4) greift praktisch nie, weil das Zentrum
  in der vordersten Reihe der Zone liegt (D-026). Sie ist trotzdem eingebaut.

### D-031 Tödlich getroffen heißt tot

Fällt eine Einheit in einem Tick auf 0 LP oder darunter, stirbt sie am Ende dieses Ticks. Heilung oder Lebensraub
im selben Tick retten sie nicht mehr; sie führt ihre eigene Aktion in diesem Tick aber noch aus (SPEC 6.1).

### D-032 Wegsuche

Die Wegsuche (A*) startet, sobald eine Einheit 20 Ticks lang keinen Schritt machen konnte (im 21. Tick).
Unter gleich langen Wegen gilt dieselbe Richtungsreihenfolge wie beim normalen Schritt („vorwärts zuerst“),
für Spieler B um 180° gedreht. Jede Änderung an der Wegsuche ändert Kampfergebnisse und braucht eine neue `ENGINE_VERSION`.

### D-033 Robustheitstest in zwei Größen

300 Zufallsmatches laufen bei jedem `pnpm test` mit. Die 10 000 Matches aus SPEC 12 laufen als eigener Befehl
`pnpm test:robust` (etwa 25 s) und zusätzlich in der CI.

## M2 – Spielbarer Prototyp (14.11.2026)

### D-034 Aufbau des Clients

Drei Teile mit festem Vertrag (`apps/web/src/game/types.ts`):

- `game/`: Die Spielsitzung führt ein lokales Match gegen einen Bot auf Basis der Engine.
- `render/`: Die Kampfansicht zeichnet das Feld mit PixiJS. Sie liest den Kampfzustand, ändert ihn aber nie (SPEC 6.4).
- `ui/`: React-Bildschirme. Sie bekommen nur einen unveränderlichen Schnappschuss und rufen Aktionen auf.

Grund: Der Engine-Zustand ist veränderlich (D-019), React braucht aber unveränderliche Daten, um Änderungen zu erkennen.

### D-035 Eine einzige Uhr

Bot-Bedenkzeit, Countdown, Kampf-Ticks und die Pause am Rundenende laufen über eine einzige Funktion
(`advance(dt)`), die die Kampfansicht einmal pro Bild aufruft. Ist die App im Hintergrund, pausiert das Spiel.
Grund: kein Durcheinander mehrerer Zeitgeber, und der Ablauf lässt sich ohne Browser testen.

### D-036 Lokales Match in M2

- Der Mensch ist immer Spieler A und sieht seine Hälfte unten. Die Ansicht kann auch für Spieler B drehen (für M5).
- Spieler-Deck: das Startdeck aus SPEC 7.1 (Bogenschütze, Ritter, Skelette, Heiler), alle Karten Level 1.
- Gegner: Bot „Leicht“ (wählt zufällig, Level 1) mit einem von mehreren festen Decks aus dem Kartenpool von Arena 1.
- Der Match-Seed wird im Browser zufällig erzeugt. Es wird noch nichts gespeichert (Konten kommen mit M4).

### D-037 Platzhalter-Figuren

Jede Einheit ist eine mit PixiJS gezeichnete Vektorfigur (SPEC 11). Die Figur selbst ist statisch; Stehen, Laufen,
Angriff und Tod entstehen durch Bewegungen der ganzen Figur (Wippen, Strecken, Ausfallschritt, Umkippen).
Die Teamfarbe steckt in der Kleidung und im Ring unter der Figur, der zusätzlich ein Symbol je Team trägt.

### D-038 Playwright

Ende-zu-Ende-Tests laufen mit Chromium im mobilen Hochformat gegen den gebauten Stand auf Port 4173,
damit sie den Entwicklungsserver auf 5173 nicht stören. WebGL läuft im Test-Browser per Software-Renderer.

### D-039 PixiJS-Renderer nie mit `destroy(true)` abbauen

Es gibt zeitweise zwei PixiJS-Renderer: den Kampf-Renderer und einen kurzlebigen, der die Figurenbilder für die
Karten erzeugt. `app.destroy(true, …)` leert zusätzlich PixiJS-interne Puffer, die sich alle Renderer teilen;
ein noch laufender Renderer stürzt dann im nächsten Bild ab (das Spiel fror ein, wenn man direkt nach dem Laden
auf „Spielen“ drückte). Deshalb wird überall `DESTROY_RENDERER` aus `render/destroy.ts` benutzt.
Ein Ende-zu-Ende-Test („Sofortstart“) sichert das ab.

### D-040 Ende-zu-Ende-Tests laufen in Echtzeit

Der Test spielt ein ganzes Match bei doppelter Geschwindigkeit durch (etwa 2,5 Minuten). Eine künstlich
beschleunigte Uhr wird nicht benutzt, weil der Test-Browser damit keine Bilder mehr liefert.
Der Test-Browser rendert per Software und ist viel langsamer als ein Handy; über die Bildrate auf echten
Geräten sagt er nichts aus.

### D-041 Paketgröße

PixiJS macht den Hauptteil des Programms aus (rund 183 kB komprimiert). Der Service Worker speichert alles
beim ersten Besuch, danach startet die App ohne Netz. Ein Aufteilen in nachladbare Teile ist für später notiert.

## Änderungswünsche von Andreas nach dem M2-Test (14.11.2026)

Diese Punkte hat Andreas nach dem Test des Prototyps festgelegt. Sie gehen der Spezifikation vor, wo sie ihr
widersprechen. Umgesetzt werden sie als erstes Arbeitspaket von M3, weil Sonderkarten, Bots und Balancing darauf aufbauen.
Die Grundmechanik hat er ausdrücklich für gut befunden.

### D-042 Aufstellung so weit hinten wie möglich (ändert SPEC 4.4, ersetzt D-026 teilweise)

Alle Einheiten stehen so nah an der eigenen Grundlinie wie möglich. Die Reihenfolge nach Rolle bleibt
(hinten Fernkampf, davor Mitte, davor vorne). Kommt eine Einheit dazu, die weiter hinten stehen soll,
rücken die anderen nach vorne. Die genaue Regel (Spalten, Gleichstände) wird bei der Umsetzung festgelegt.

### D-043 Karten liegen über dem Spielfeld (ändert SPEC 10)

Das Spielfeld füllt immer den ganzen Bildschirm. Die Angebotskarten werden darüber eingeblendet statt darunter.

### D-044 Ein Tippen spielt die Karte (ändert SPEC 4.3)

Keine zusätzliche Bestätigung und kein Button „Ausspielen“ mehr. Die Detailansicht bleibt über langes Drücken
bzw. den „i“-Knopf erreichbar.

### D-045 Kein Countdown vor dem Kampf (ändert SPEC 4.2)

Statt „3 – 2 – 1 – Kampf!“ ein kurzer Übergang, z. B. eine Rauchanimation.

### D-046 Die Armee wächst von Runde zu Runde (ändert SPEC 4.1 und 4.2)

Alle Karten, die ein Spieler in früheren Runden gewählt hat, erscheinen in jeder neuen Runde wieder.
Neu gewählte Karten kommen dazu. Annahmen bis zur Umsetzung: Die Einheiten erscheinen mit vollen LP und werden
nach D-042 neu aufgestellt; der Verlierer-Bonus bleibt. Ob das Feld dafür größer werden muss, wird per
Simulation geprüft (Armeegröße in späten Runden, Kampfdauer, Rechenzeit) und dann mit Andreas entschieden.
Die Änderung braucht eine neue `ENGINE_VERSION`.

### D-047 Grafik später überarbeiten

Die Platzhalter-Figuren bleiben vorerst. Eine Überarbeitung der Grafik ist für M6 (Feinschliff) vorgesehen.

### D-048 Deck-Tab schon in M3, Fortschritt wie geplant in M4

Andreas möchte einen eigenen Tab, in dem man sein Deck aus vier Karten zusammenstellt und Karten levelt.

- **M3:** Deck-Tab mit freier Wahl von vier der verfügbaren Karten; das Deck wird im Browser gespeichert.
  Das Kartenlevel lässt sich dort vorläufig frei einstellen (Testmodus, ohne Kosten), damit alle Einheiten und
  Level ausprobiert werden können.
- **M4:** Sammlung, Kopien, Gold, Level-Up und Upgrades mit Kosten, serverseitig abgesichert (SPEC 7 und 14).
  Der freie Testmodus entfällt dann.

### D-049 Assassine: langsamere Aufladung, Sprung zum Startfeld des Ziels (ändert SPEC 5.3, ersetzt D-028 teilweise)

- Die Aufladung dauert 2,5 s statt 2 s (20 % langsamer).
- Das Sprungziel steht schon bei Kampfbeginn fest: der Bodengegner, der dann am weitesten vom Assassinen entfernt
  steht. Der Assassine springt zu dem Feld, auf dem dieser Gegner **bei Kampfbeginn stand**, nicht dorthin, wo er
  sich gerade befindet. Ist das Feld belegt, landet er auf dem nächstgelegenen freien Bodenfeld.
- Nach dem Sprung gilt die normale Zielwahl (nächster Gegner).

### D-050 Lauf-TNT: Zündung mit Lunte (ändert SPEC 5.3, ersetzt D-028 teilweise)

- Kommt ein Bodengegner bis auf 2 Felder heran, beginnt die Lunte zu brennen (1,25 s, halb so lang wie die
  Aufladung des Assassinen). Das TNT läuft dabei weiter auf sein Ziel zu.
- Ist beim Ende der Lunte noch ein Gegner im Umkreis, explodiert es. Verlässt der letzte Gegner den Umkreis vorher,
  erlischt die Lunte und beginnt beim nächsten Mal von vorn.
- Stirbt das TNT durch Schaden, explodiert es wie bisher sofort.
- Das Tempo bleibt vorerst bei 1,5 Feldern/s (zweitschnellste Einheit); Feinabstimmung in der Balance-Runde.

### D-051 M3 in zwei Schritten

- **M3a:** die Änderungswünsche D-042 bis D-046, D-049, D-050 und der Deck-Tab (D-048). Eigenes Gate, damit
  Andreas die geänderten Regeln früh testen kann.
- **M3b:** Sonderkarten, alle Upgrades, die übrigen sechs Einheiten, Bots „Mittel“ und „Schwer“, Balance-Tool
  und erste Balance-Runde.

### D-052 Aufstellung im Detail (zu D-042)

- Pro Spieler werden die Karten in drei Gruppen aufgestellt, von der Grundlinie aus: zuerst alle „hinten“-Einheiten,
  davor alle „Mitte“-Einheiten, davor alle „vorne“-Einheiten. Jede Gruppe beginnt in der ersten Reihe, die die
  Gruppe dahinter nicht benutzt.
- Innerhalb der Gruppe sucht jede Einheit das nächste freie Feld ihrer Ebene zur Zufallsspalte ihrer Karte in der
  ersten Reihe der Gruppe. Reihenabstand zählt dabei doppelt, die Formation wird also eher breit als tief.
- Die Aufstellung wird nach jedem Pick für die ganze Armee neu berechnet; Einheiten früherer Picks können dabei
  nach vorne rücken. Was nicht mehr in die eigene Hälfte passt, verfällt.

### D-053 Wachsende Armee im Detail (zu D-046)

- Die Engine merkt sich jede gespielte Karte des Matches samt ihrer Zufallsspalte. Zu Beginn jeder Runde stehen
  alle früheren Karten beider Spieler wieder mit vollen LP auf dem Feld, schon während des Drafts sichtbar.
- Jede Einheit behält ihre Nummer über alle Runden. Die Verarbeitungsreihenfolge im Kampf folgt damit der
  Reihenfolge, in der die Karten gespielt wurden.

### D-054 Feldgröße bleibt 12 × 24

Simulation mit wachsender Armee (1000 Zufallsmatches, die zehn Grundeinheiten): Keine einzige Einheit verfiel,
höchstens 100 Einheiten pro Seite (Runde 7) bei 144 Bodenfeldern pro Hälfte; die vorderste eigene Reihe lag
höchstens bei Reihe 9 von 0–11. Das Feld bleibt deshalb unverändert. Mit Doppelpack, Rasselbande, Schwarm und
Beschwörungen (M3b) wird neu gemessen.

### D-055 Auslegungen zur wachsenden Armee und zur Aufstellung

- Reicht eine Gruppe bis in die vorderste Reihe, verfallen alle Gruppen davor komplett.
- Die Engine steht jetzt auf `ENGINE_VERSION = 2`; das Referenz-Match liegt in `golden/replay.json`.
- Assassine: Das Sprungziel bleibt das gemerkte Feld, auch wenn der Gegner inzwischen tot ist.
- Lauf-TNT: Die Lunte wird über die logischen Felder geprüft, auch mitten im Schritt.

### D-056 Robustheitstest verkleinert (ändert D-033)

Kämpfe dauern mit den größeren Armeen etwa siebenmal so lange zu simulieren (rund 40 ms pro Match).
Deshalb: 100 Zufallsmatches in `pnpm test`, 2000 in der CI, 10 000 weiterhin mit `pnpm test:robust` von Hand
(etwa 7 Minuten).

### D-057 Offener Balance-Punkt: früher Vorsprung

Weil alle Karten jede Runde wiederkommen, kann ein früher Vorsprung durch das ganze Match tragen; der
Verlierer-Bonus (eine Karte mehr) gleicht das in der Simulation nicht immer aus. Das wird in der Balance-Runde
von M3b gemessen (Siegquote des Siegers von Runde 1) und bei Bedarf über den Verlierer-Bonus nachgestellt.

## Rückmeldung von Andreas zum M3a-Test (14.11.2026)

### D-058 Angebotskarten in der Bildschirmmitte und größer (präzisiert D-043)

Die drei Angebotskarten liegen im Draft mittig über dem Feld und sind größer, damit sie besser lesbar sind
und beide Armeen sichtbar bleiben.

### D-059 Deck-Tab links, Wechsel auch per Wischen

Der Deck-Tab steht links vom Kampf-Tab. Zwischen den Tabs wechselt man durch Antippen oder durch Wischen.

### D-060 Feldgröße später noch einmal prüfen (ergänzt D-054)

Die Feldgröße wird zu einem fortgeschrittenen Zeitpunkt erneut geprüft, spätestens in der Balance-Runde von
M3b, wenn Doppelpack, Upgrades und Beschwörungen die Armeen vergrößern.

### D-061 Wieder Arbeit nach Protokoll

Die einmalige Freigabe zum Vorarbeiten ohne Gate ist beendet. Es gilt wieder: ein Meilenstein nach dem anderen,
jeder endet mit einem Gate, das Andreas testet und freigibt. Stand der Vorarbeit:

- M3a: Pull Request 4, wartet nach dem Nachschliff auf das Gate.
- M3b: Die erste Etappe (Sonderkarten, Upgrade-Gerüst, Statuseffekte, sechs Einheiten) wird noch zu Ende geführt
  und als Zwischenstand auf dem Branch `m3b-kampfmechanik` abgelegt. Weiter geht es dort erst nach der Freigabe von M3a.
- M4: Das Datenbank-Schema liegt als Entwurf in Pull Request 5 und wird erst zu M4 gemergt.

### D-062 Nachschliff von M3a im Detail (zu D-043, D-050, D-058, D-059)

- **Angebot nur im eigenen Zug:** Die drei Karten liegen mittig über der Mittellinie. Wählt der Gegner, sind sie
  ausgeblendet; unten links steht dann nur ein kurzer Hinweis. So bleibt das Feld frei, während der Gegner aufstellt.
- **Zweite Wertezeile:** Die Angebotskarten zeigen oben LP und Schaden bzw. Heilung, darunter Reichweite, Intervall
  und Tempo. Lange Kartennamen bekommen automatisch eine kleinere Schrift.
- **Ränder:** Das Feld hält Kopfzeile und Statuszeile frei (gemessen, samt Safe Areas) und ist im Draft und im Kampf
  gleich groß. Der Kopfabstand im Layout beträgt jetzt 1,0 statt 0,6 Felder, damit Flieger in der hintersten Reihe
  nicht unter die Kopfzeile ragen; die Felder sind dadurch rund 1,6 % kleiner. Außerhalb des Feldes liegt eine Wiese
  mit Buschrand statt einer dunklen Fläche.
- **Aufstellung im Draft:** Rückt die Formation nach, gleiten die Einheiten in 250 ms auf ihr neues Feld. Zu
  Rundenbeginn erscheinen viele Einheiten gestaffelt über rund 0,4 s statt alle im selben Bild.
- **Lunte und Sprungziel:** Das Lauf-TNT blinkt bei brennender Lunte rot-weiß, schwillt an und sprüht Funken. Beim
  Assassinen markiert ein roter Schein das Feld, zu dem er springen wird. Beides ist reine Anzeige; die Regeln aus
  D-049 und D-050 sind unverändert.
- **Wischen:** Die Menüseiten liegen nebeneinander und rasten per CSS ein (`scroll-snap`). Im Kampf wird nicht
  gewischt, offene Dialoge sperren das Wischen. Nach jedem Tab-Wechsel gleicht der Pager den aktiven Tab mit der
  tatsächlich sichtbaren Seite ab, auch auf Browsern ohne `scrollend`-Ereignis (ältere iPhones).

## M3b – Volle Kampfmechanik, Zwischenstand (15.11.2026)

### D-063 Einmalige Ausnahme vom Gate-Protokoll am 15.11.2026

Andreas hat am 15.11. erlaubt, an M3b weiterzuarbeiten, bis sich sein Nutzungslimit zurücksetzt (etwa 13:50 UTC),
obwohl M3a noch nicht freigegeben war. Danach gilt wieder D-061: Weiter an M3b erst nach der Freigabe von M3a.

### D-064 Auslegungen zu den Upgrades (SPEC 5.4)

Die SPEC lässt bei vielen Upgrades Einzelheiten offen. So sind sie umgesetzt:

- **Skalierung:** Brand und Gift aus Upgrades, der Rückschaden des Chitinpanzers, der Schild des Ritters und der
  Knochenhagel skalieren mit dem Kartenlevel wie Schaden bzw. LP. Für Schaden gilt auch der Sudden Death.
- **Inferno:** Alle Einheiten, die der Flächentreffer der Pyromantin trifft, brennen, nicht nur das Hauptziel.
- **Eisblock:** Gezählt werden die Treffer des Schützen. Ist er beim Einschlag nicht mehr auf dem Feld, zählt der
  Treffer nicht.
- **Eisrüstung, Chitinpanzer, Gift, Ultraschall:** wirken bei jedem Nahkampftreffer, auch wenn ein Schild den
  Schaden ganz aufnimmt.
- **Hitzeschild:** Als Treffer zählen Angriffe, Schüsse, Granaten, Flächentreffer und Explosionen. Brand, Gift,
  Wolken, Pfützen und Rückschaden zählen nicht. Während einer Unverwundbarkeit wird keine Ladung verbraucht.
- **Unbändig:** löst nur aus, wenn der Berserker den Treffer überlebt. Ein Treffer, der allein tödlich ist, tötet
  ihn (D-031).
- **Wirbelwind:** trifft alle angrenzenden Gegner, auch nicht anvisierbare (wie Flächenschaden).
- **Heilkreis:** Verbündete im Radius 2 um das geheilte Ziel bekommen je 60 %; das Ziel selbst und der Heiler
  bekommen nichts zusätzlich. **Segen** gilt für jeden Geheilten.
- **Wiederbelebung:** Jeder Heiler hat eine eigene Ladung pro Runde; stehen mehrere in Reichweite, ist der mit der
  kleinsten Nummer dran. Die Wiederbelebte ist eine neue Einheit nur für diese Runde und bringt selbst keine Ladung mit.
- **Bajonett:** Der Musketier sticht nur sein aktuelles Ziel, wenn es angrenzt. Ein Stich ist kein Schuss, der
  **Kopfschuss** bleibt also für den ersten echten Schuss der Runde.
- **Durchschlag:** „Dahinter“ ist das Feld einen Schritt hinter dem Ziel, in Schussrichtung vom Feld des Schützen
  aus, auf beiden Ebenen. Beim Kopfschuss bekommt der Gegner dahinter die Hälfte des dreifachen Schadens.
- **Salve:** Die zusätzlichen Pfeile gehen an die nächstgelegenen anderen Gegner in Reichweite.
- **Ansturm:** Als Bewegung zählt jeder begonnene Schritt seit dem letzten Treffer.
- **Spott:** wird jeden Tick geprüft und bindet nur Gegner, die den Ritter überhaupt angreifen können (Ebene,
  anvisierbar, Mindestabstand der Artillerie).
- **Untot:** Der Zombie liegt sofort auf dem Feld des Skeletts, ist aber 2 s lang betäubt, nicht anvisierbar und
  unverwundbar. Er steht nur einmal auf und behält den Knochenhagel.
- **Tochter-TNT, Geröll:** Beschwörungen nur für die laufende Runde (D-053 bleibt unberührt). Mini-Golems haben
  20 % der LP und des Schadens, Tempo und Reichweite bleiben; sie zerfallen selbst nicht weiter.
- **Seelenernte:** beachtet die Obergrenze lebender Skelette und verändert den Beschwörungstakt nicht.
- **Meteor:** zielt auf den Gegner, um den herum (r 1,5) die meisten Gegner stehen; bei Gleichstand die kleinere Nummer.
- **Zeitfähigkeiten** (Meteor, Erdstoß, Frostnova, Wachstum): pausieren, solange die Einheit betäubt oder
  eingefroren ist. Die Frostnova löst zum ersten Mal bei Kampfbeginn aus.
- **Wachstum:** +15 % Schaden pro Stufe, die Stufen addieren sich (höchstens +45 %). Die Größe ist nur Anzeige.
- **Doppelladung:** Gibt es kein zweites gültiges Ziel, gehen beide Geschosse auf dasselbe Ziel.
- **Schattenschritt:** Der Assassine springt nur aus dem Stand; mitten in einem Schritt wartet er dessen Ende ab.
- **Eisrüstung:** Die Stärke steht nicht in der SPEC; Annahme 30 % für 2 s wie der Grundangriff des Frostschamanen.
- **Riesenpilz:** Pro gespielter Karte wird der erste Pilzling (kleinste Nummer) zum Riesen, beim Doppelpack der
  erste jeder Vierergruppe, also zwei.
- **Ansteckend:** „Vergiftet“ ist, wer in der letzten Sekunde Schaden durch eine Sporenwolke des Pilzling-Spielers
  bekommen hat. Stirbt er so, hinterlässt er selbst eine Sporenwolke, die wieder ansteckt (Kettenreaktion gewollt).
  Die Stärke der Folgewolken richtet sich nach dem Level des Pilzlings, dessen Wolke die Kette begonnen hat.
- **Lich-Form:** Der Nekromant kehrt beim ersten Tod der Runde auf seinem Feld als fliegender Geist mit 50 % LP
  zurück (ist das Luftfeld belegt, auf dem nächsten freien). Er greift weiter an, behält seine lebenden Skelette
  und beschwört weiter. Ein Nekromant mit Lich-Form und sein Geist werden nicht zusätzlich vom Heiler wiederbelebt.
  In der nächsten Runde steht er wieder normal am Boden.
- **Feueratem:** Kegel mit 45° halbem Öffnungswinkel in Richtung des Hauptziels, Länge gleich der Reichweite (+1),
  wirkt sofort ohne Geschoss. Jeder Getroffene bekommt den vollen Schaden, auch nicht anvisierbare Gegner.

### D-065 Bots „Mittel“ und „Schwer“ (SPEC 8.1)

- **Mittel** bewertet jeden Platz des Angebots aus den Kartendaten (LP, Schaden pro Sekunde, Fläche, Reichweite,
  Ziele, Anzahl), nicht aus einer Namenstabelle, und gewichtet das mit einem Konter-Faktor gegen die Armee, die der
  Gegner in diesem Match schon gespielt hat. Das Deck des Gegners kennt er nicht. Aufrüstungen bewertet er pauschal
  mit 30 % des Werts der betroffenen Einheiten (schon gespielte plus noch zu erwartende).
- **Schwer** spielt für jeden Platz sechsmal den Rest der Runde auf einer Kopie des Spielstands durch: eigene und
  gegnerische Folge-Picks zufällig, dann der Kampf. Die Kopie bekommt eigene Zufallsströme für Angebote, Aufstellung
  und Kampf. Mit den echten Strömen würde der Bot künftige Angebote und den Kampfzufall vorab kennen.
- Der echte Spielstand und seine Zufallsströme bleiben bei jeder Bot-Entscheidung unverändert (Test über den
  Zustands-Hash).
- Rechenzeit „Schwer“ in der VM: rund 70 ms pro Entscheidung, etwa 90 ms in späten Runden.
- Bot-Decks: Mittel nutzt Karten bis Arena 2, Schwer bis Arena 3; je drei Profile.
- Der Stärketest (40 Matches je Paarung) dauert rund 70 s und läuft nur mit `BOT_STRENGTH=1`.

### D-066 Balance-Tool (SPEC 12)

- Neuer Befehl `pnpm sim balance`, schreibt `docs/BALANCE.md`. Gleicher Seed ergibt dieselbe Datei.
- **Karte gegen Karte:** ein einzelner Kampf, beide Seiten mit gleich vielen Picks derselben Karte, ohne
  Sonderkarten und Upgrades, jeder Seed mit getauschten Seiten. Der Draft bietet dafür keinen Weg, das Tool trägt die
  Armee deshalb direkt in den Spielstand ein.
- **Ganze Matches:** Siegquote des Siegers von Runde 1 (D-057), Rundenzahl, Kampfdauer, Zeitlimit, Einheitenzahl pro
  Seite und Runde, verfallene Einheiten, vorderste Reihe (D-060), Anteil der Sonderkarten, aktive Upgrades.
- **Deck gegen Deck:** acht thematische Decks, jedes gegen jedes, Level 1 mit allen Upgrades freigeschaltet.
- Reine Support-Karten (Heiler) verlieren im Vergleich Karte gegen Karte zwangsläufig. Für sie braucht die
  Balance-Runde einen anderen Maßstab, z. B. die Karte zusammen mit einer festen Begleitkarte.

### D-067 Stand von M3b am 15.11.2026 und offene Punkte

Fertig und geprüft (Lint, Typecheck, 485 Engine-Tests, 104 Client-Tests, 1500 Zufallsmatches ohne Absturz):
alle 48 Upgrades mit je einem gezielten Test und einem Kombinationstest pro Karte, Sonderkarten, alle 16 Einheiten,
Bots „Mittel“ und „Schwer“, Balance-Tool. `ENGINE_VERSION` bleibt 3, bis M3b freigegeben wird; das Referenz-Match
ist neu erzeugt.

Noch offen für M3b:

- **Oberfläche:** Auswahl der Bot-Stufe, Aufrüstungs- und Doppelpack-Karten im Angebot, Symbole der aktiven Upgrades
  neben den Leben (SPEC 4.5), die sechs neuen Einheiten im Deck-Tab.
- **Darstellung:** Effekte für die neuen Ereignisse und Zustände (Feueratem, Meteor, Erdstoß, Frostnova, Schild,
  Brand, Gift, Einfrieren, Riesenpilz, Geist, Zombie, Wolken und Pfützen).
- **Bot „Mittel“:** Bei zwei Testdecks gewinnt er nur 53 % bzw. 55 % gegen „Leicht“, weil er zu einseitig spielt.
- **Balance-Runde:** großer Lauf des Balance-Tools und Anpassung der Werte. Erste Hinweise aus kleinen Stichproben:
  Der Sieger von Runde 1 gewinnt etwa zwei Drittel der Matches (D-057); im Mittel sind am Matchende 2,0 Upgrades pro
  Spieler aktiv (Ziel 1 bis 3, SPEC 4.3).
- **Feldgröße und Leistung (D-060):** In 1500 Matches verfiel keine Einheit; höchstens 111 Einheiten pro Seite bei
  Kampfbeginn. Im Kampf kamen aber bis zu 296 Beschwörungen in einer Runde dazu (Skelette, Zombies, Mini-Golems).
  Zu prüfen ist, wie viele davon gleichzeitig leben und ob das Handy das flüssig darstellt.
- **Zusammenführen:** Der Branch enthält den Nachschliff von M3a noch nicht. Nach der Freigabe von M3a wird `main`
  hineingemergt.

## Rückmeldung von Andreas zum zweiten M3a-Test (15.11.2026)

Andreas ist mit M3a zufrieden (Tab-Wechsel, Lesbarkeit,
Sicht auf beide Armeen, Animationen des Lauf-TNT). Seine Punkte:

### D-068 Tab-Markierung folgt dem Wischen sofort (noch in M3a)

Die Markierung in der Tab-Leiste wechselt, sobald die Seite beim Wischen zur Hälfte überschritten ist, und wartet
nicht mehr auf das Ende der Wischbewegung. Beim Antippen bleibt alles wie bisher.

### D-069 Schadens- und Heilzahlen halb so groß (noch in M3a)

Die hüpfenden Zahlen im Kampf werden um 50 % verkleinert.

### D-070 Aufstellung in zentrierten Reihen nach fester Rangfolge (ersetzt D-052, Umsetzung in M3b)

- Die Einheiten stehen in Reihen, jede Reihe **mittig**. Kommen Einheiten dazu, wird die ganze Reihe neu zentriert:
  drei Assassinen stehen in der Mitte der letzten Linie, mit der nächsten Karte stehen dort sechs, wieder mittig.
  Die zufällige Spalte pro Karte entfällt.
- Rangfolge von der Mitte des Feldes zur eigenen Grundlinie (von Andreas für die Grundkarten vorgegeben, für die
  übrigen Karten sinngemäß ergänzt):
  1. Skelette
  2. Lauf-TNT, Pilzlinge
  3. Ritter, Berserker, Steingolem
  4. Heiler, dazu die Flieger (Fledermäuse, Drachenjunges) auf der Luftebene
  5. alle Fernkämpfer: Bogenschütze, Musketier, Pyromantin, Nekromant, Frostschamane, Bombardierkäfer
  6. ganz hinten immer die Assassinen
- Annahmen für die Umsetzung: Jeder Rang belegt eigene Reihen, beginnend an der Grundlinie mit Rang 6. Ränge ohne
  Einheiten belegen keine Reihe. Karten desselben Rangs teilen sich die Reihen, nach Karte gruppiert. Passen mehr
  als 12 Einheiten nicht in eine Reihe, folgt eine weitere Reihe desselben Rangs davor; die unvollständige Reihe
  steht vorne und ist ebenfalls zentriert. Bei ungerader Lücke steht die Reihe aus Sicht des Spielers eine halbe
  Spalte links der Mitte. Was nicht mehr in die eigene Hälfte passt, verfällt wie bisher (D-055).
- Das ist eine Regeländerung in der Engine und kommt deshalb mit M3b (dort gilt ohnehin `ENGINE_VERSION` 3).

### D-071 Lauf-TNT: Ziel halten und schneller laufen (ändert D-050, Umsetzung in M3b)

- Das Lauf-TNT wechselt sein Ziel zu oft. Künftig behält es sein Ziel, bis dieses stirbt, statt alle 0,5 s neu zu
  wählen. Die Lunte hängt weiter nur davon ab, ob irgendein Gegner im Umkreis ist (D-050).
- Tempo 2,0 statt 1,5 Felder/s (Annahme; damit die schnellste Einheit, Skelette haben 1,8). Feinabstimmung in der
  Balance-Runde. Die Animationen bleiben, wie sie sind.

### D-072 Gestaltung insgesamt später (bestätigt D-047)

Am Design insgesamt soll noch einmal gearbeitet werden; das hat aus Andreas' Sicht Zeit (vorgesehen für M6).

## M3b – Fortsetzung nach der Freigabe von M3a (15.11.2026)

Andreas hat M3a am 15.11. freigegeben (Pull Request 4). `main` ist in den Branch `m3b-kampfmechanik` gemergt.

### D-073 Upgrades im Testmodus (zu D-048, SPEC 7.3)

- Bis es in M4 die echte Sammlung gibt, sind beim Spieler alle drei Upgrades jeder Karte freigeschaltet. In der
  Detailansicht im Deck-Tab lässt sich jedes Upgrade einzeln aus- und wieder einschalten (ohne Kosten), damit man
  Upgrades gezielt testen kann. Die Auswahl wird wie Deck und Level im Browser gespeichert.
- Bots haben die Upgrades, die zu ihrem Kartenlevel passen (SPEC 7.3): „Leicht“ (Level 1) keine, „Mittel“ (Level 2)
  Upgrade 1, „Schwer“ (Level 3) Upgrades 1 und 2.
- Die Bot-Stufe wählt man auf dem Kampf-Tab; die Wahl wird im Browser gespeichert. Der Gegner ist ein zufälliges
  Profil dieser Stufe.

### D-074 Was die Engine der Darstellung zusätzlich mitteilt

Die Darstellung liest den Kampfzustand und die Ereignisse, verändert aber nichts (SPEC 6.4). Damit sie die neuen
Fähigkeiten unterscheiden kann, liefert die Engine reine Anzeige-Angaben mit, die keine Regel auswertet:

- Flächentreffer (`impact`) tragen ihre Art: Käfergeschoss, Flächenschuss, Erdstoß, Frostnova, Meteor.
- Wolken und Pfützen (`zone`) tragen ihre Art: Sporen oder Säure.
- Jede Einheit trägt ihre Herkunft (`variant`): normal, Zombie, Tochter-TNT, Mini-Golem, wiederbelebt.
  Riesenpilz und Geist hatten schon eigene Merker.
- `frozenUntil` unterscheidet „in Eis eingefroren“ (Eisblock, Frostnova) von „betäubt“ (Ansturm, liegender Zombie).

### D-075 Aufstellung in zentrierten Reihen: Umsetzung (zu D-070)

- Die Rangfolge steht als Liste in den Kartendaten (`FORMATION_RANKS`). Innerhalb eines Rangs stehen die Karten in
  der Reihenfolge dieser Liste nebeneinander (z. B. Bogenschützen, dann Musketiere, Pyromantinnen, Nekromanten,
  Frostschamanen, Bombardierkäfer), aus Sicht des Spielers von links nach rechts; Einheiten derselben Karte in der
  Reihenfolge, in der sie gespielt wurden.
- Volle Reihen (12 Einheiten) stehen hinten, der Rest steht mittig in der Reihe davor.
- Flieger stehen auf der Luftebene über dem Rang der Heiler und werden für sich zentriert. Der Rang ist so tief wie
  die vollere der beiden Ebenen.
- Die Aufstellung braucht keinen Zufall mehr. Die Zufallsspalte pro Karte und der eigene Zufallsstrom für die
  Platzierung sind entfernt; Angebote und Kampf sind davon unberührt.
- Die Angabe „Zone“ (vorne, Mitte, hinten) aus SPEC 5.2 bleibt in den Kartendaten stehen, bestimmt aber nicht mehr
  die Aufstellung.

### D-076 Lauf-TNT hält sein Ziel: Umsetzung (zu D-071)

Das Lauf-TNT wählt nur dann ein neues Ziel, wenn sein Ziel tot oder nicht mehr anvisierbar ist (Rauchbombe).
Ein Ritter mit Spott zieht es weiterhin auf sich. Tempo 2,0 Felder/s, mit „Kurze Lunte“ 3,2 Felder/s.

## M3b – Erste Balance-Runde (15.11.2026)

### D-077 Beschworene Skelette sind schwächer als Skelette aus der Karte (ergänzt SPEC 5.3)

- Der Nekromant beschwört laut SPEC „ein Skelett“. Bisher hatte es genau die Werte der Karte „Skelette“. Damit
  hingen beide Karten aneinander: Jede Stärkung der Skelette (in der Balance-Runde nötig, D-078) machte den
  Nekromanten deutlich zu stark (bis 64 % Siegquote im Deck).
- Neu: Ein beschworenes Skelett hat **30 % der LP und 75 % des Schadens** eines Karten-Skeletts, auf Level 1 also
  63 LP und 20 Schaden. Das entspricht den ursprünglichen Skelett-Werten der SPEC (60 LP, 20 Schaden), für die der
  Nekromant ausgelegt war. Die beiden Faktoren stehen in den Kartendaten (`summon.hpBps`, `summon.damageBps`).
- Der Nekromant selbst behält alle Werte der SPEC (300 LP, alle 4 s, höchstens 4 Skelette). Das gilt auch für die
  Skelette aus „Knochenarmee“ und „Seelenernte“.
- **Untot:** Der Zombie hat 40 % der LP des Skeletts, aus dem er entsteht, und dessen Schaden. Der Zombie eines
  beschworenen Skeletts ist also entsprechend schwächer; für Karten-Skelette ändert sich nichts.

### D-078 Erste Balance-Runde: neue Kartenwerte (ändert SPEC 5.2 und 5.3)

**Maßstab.** Die SPEC nennt als Ziel „keine Einzelkarte über 60 % über alle Paarungen“ im Vergleich Karte gegen
Karte. Dieser Vergleich taugt für dieses Spiel nur als Zusatzinformation: Dort kämpft eine Armee aus einer einzigen
Karte gegen eine andere, das kommt im Spiel mit Decks aus vier Karten nie vor. Flieger gewinnen dabei zwangsläufig
gegen alle neun Karten ohne Fernkampf, Heiler können allein nie gewinnen, und Schwärme überrennen einzelne
Fernkämpfer, denen die Frontlinie fehlt. Maßgeblich ist deshalb die **Siegquote je Karte im Deck**: viele ganze
Matches mit zufälligen Decks aus vier Karten und Zufallspicks; jede Karte bekommt das Ergebnis des Spielers, in
dessen Deck sie steckt. Ziel 45 bis 55 %, auffällig unter 42 % oder über 58 %.

**Ergebnis** (`docs/BALANCE.md`, 4000 Matches, Level 1, alle Upgrades freigeschaltet): Alle 16 Karten liegen
zwischen 45,4 % (Skelette) und 54,8 % (Bogenschütze). Ohne Upgrades (eigene Messung, 4000 Matches) liegen sie
zwischen 42,3 % (Skelette) und 56,4 % (Bogenschütze). Vor der Runde reichte die Spanne von 38 % (Skelette,
Frostschamane) bis 69 % (Bombardierkäfer).

**Neue Werte auf Level 1** (nicht genannte Werte bleiben wie in der SPEC):

| Karte           | Wert der SPEC                               | Neu                                            |
| --------------- | ------------------------------------------- | ---------------------------------------------- |
| Bogenschütze    | Schaden 30                                  | Schaden 24                                     |
| Ritter          | 600 LP                                      | 560 LP                                         |
| Lauf-TNT        | 2 Stück, 150 LP, Tempo 1,5                  | 3 Stück, 180 LP, Tempo 2,0 (D-071)             |
| Skelette        | 60 LP, Schaden 20                           | 210 LP, Schaden 27                             |
| Heiler          | 200 LP, heilt 40                            | 230 LP, heilt 50                               |
| Musketier       | 400 LP, Schaden 140                         | 360 LP, Schaden 105                            |
| Fledermäuse     | 70 LP, Schaden 22                           | 90 LP, Schaden 26                              |
| Assassine       | 200 LP, Schaden 40                          | 250 LP, Schaden 46                             |
| Pilzlinge       | 90 LP, Schaden 18, Sporenwolke 15 Schaden/s | 200 LP, Schaden 28, Sporenwolke 25 Schaden/s   |
| Pyromantin      | 280 LP, Schaden 70                          | 250 LP, Schaden 58                             |
| Nekromant       | beschwört Skelette mit den Werten der Karte | beschworene Skelette 63 LP, Schaden 20 (D-077) |
| Bombardierkäfer | Schaden 160, Fläche r 1,5, Intervall 5,0 s  | Schaden 110, Fläche r 1, Intervall 6,0 s       |
| Frostschamane   | 260 LP, Schaden 35, Intervall 1,5 s         | 360 LP, Schaden 54, Intervall 1,2 s            |
| Drachenjunges   | 550 LP, Schaden 55, Intervall 1,6 s         | 400 LP, Schaden 44, Intervall 1,8 s            |

Berserker und Steingolem sind unverändert, ebenso alle Zahlen der Upgrades (SPEC 5.4).

**Anmerkungen.**

- Die Schwarmkarten (Skelette, Pilzlinge) brauchten die größten Änderungen. Mit den Werten der SPEC sterben sie an
  Flächenschaden und im Beschuss, bevor sie etwas ausrichten; ihre Siegquote reagiert nur schwach auf LP und
  Schaden. Getestet und verworfen: langsamere Skelette, mehr Skelette pro Karte bei weniger LP (7 Stück mit 120 LP
  bzw. 6 Stück mit 150 LP bringen dasselbe wie 5 Stück mit 180 LP; die Anzahl 5 bleibt, damit Feld und Leistung
  nicht zusätzlich belastet werden).
- Der Musketier bleibt wie in der SPEC beschrieben schwächer pro Sekunde als drei Bogenschützen (42 gegen 72),
  bei viel größerer Reichweite.
- Im Vergleich Karte gegen Karte (Bericht, Abschnitt 1) liegen weiterhin mehrere Karten über 60 %, jetzt auch die
  Skelette. Das Ziel der SPEC 12 ist dort nicht erfüllt und nach der Begründung oben auch nicht sinnvoll erfüllbar.
  **Bitte um Andreas' Zustimmung**, das Ziel durch die Siegquote im Deck zu ersetzen.
- **Decks ohne Luftabwehr:** Im Vergleich der acht festen Decks (Abschnitt 4) gewinnt ein Deck ohne Fernkämpfer nie
  gegen ein Deck mit Fliegern („Sprengtrupp“ gegen „Luftwaffe“ 0 %, „Bollwerk“ gegen „Luftwaffe“ 3 %). Das folgt
  aus der Regel der SPEC, dass nur Fernkämpfer Flieger treffen, und ist kein Wertproblem. Die Deck-Paarungen sind
  insgesamt sehr einseitig (Stein-Schere-Papier). Offen für eine spätere Runde: ob das so gewollt ist oder ob z. B.
  jeder Spieler im Deck-Tab gewarnt wird, wenn sein Deck keine Flieger treffen kann.
- **Früher Vorsprung (D-057):** In 1000 Spiegel-Matches (beide dasselbe Deck) gewinnt der Sieger von Runde 1 das
  Match in 54 % der Fälle. Bei voneinander unabhängigen Runden wären es 66 %. Der Verlierer-Bonus gleicht den
  Vorsprung also mehr als aus; ein Eingriff ist nicht nötig.
- **Upgrades pro Spiel:** im Mittel 2,1 aktive Upgrades pro Spieler am Matchende (Ziel der SPEC 4.3: 1 bis 3). Die
  Wahrscheinlichkeiten für Sonderkarten bleiben, wie sie sind.
- **Feldgröße und Leistung (D-060):** In 1000 Zufallsmatches verfiel keine Einheit. Zu Kampfbeginn stehen
  höchstens 116 Einheiten pro Seite; gleichzeitig leben im Kampf höchstens 180 Einheiten (beide Seiten zusammen,
  Runde 7), im Mittel der Runde 7 rund 107, in Runde 4 rund 58. Das Leistungsziel der SPEC 15 nennt etwa 100
  Einheiten. Lange Matches liegen darüber; ob das Handy das flüssig darstellt, muss der Test am Gerät zeigen.
- Das Balance-Tool hat einen neuen Befehl `pnpm sim tune`, der Faktoren für LP und Schaden vorschlägt. Er hat bei
  der Suche geholfen, die endgültigen Werte sind von Hand gesetzt und nachgemessen.

## M3b – Bots nach der Balance-Runde (15.11.2026)

### D-079 Bot „Mittel“ schätzt den Kampf, „Schwer“ rechnet die Schätzung mit ein (ersetzt die Heuristik aus D-065)

**Anlass.** Mit der alten Heuristik (Kartenwert mal Konter-Faktor) spielte „Mittel“ zu einseitig. Gegen „Leicht“
gewann er mit dem Startdeck nur 12 % der Matches, im Mittel über sechs Decks 62 % (D-067).

**Mittel.** Der Bot simuliert weiterhin nichts. Er schätzt für jeden Platz des Angebots einen Kampf der eigenen
Armee (mit dieser Karte) gegen die Armee des Gegners und nimmt den Platz mit dem größten erwarteten LP-Vorsprung am
Kampfende. Beide Seiten verlieren LP im Tempo des gegnerischen Schadens, bis eine Seite vernichtet ist oder das
Zeitlimit erreicht ist. Alle Gewichte stehen in `packages/engine/src/data/bots.ts` (`MEDIUM_HEURISTIC`). Die Regeln:

- **Frontbreite:** Am Boden kämpfen höchstens 8 Nahkämpfer gleichzeitig, weitere bringen nur LP. Für Flieger im
  Nahkampf gilt 24. Dadurch mischt der Bot von selbst, statt nur die stärkste Karte zu stapeln.
- **Boden und Luft getrennt:** Wer eine Ebene nicht treffen kann, zählt gegen sie nicht.
- **Schaden:** Es kommen 50 % des Nennschadens an (Laufwege, Zielwechsel, überzähliger Schaden). Fernkämpfer bekommen
  10 % mehr je Feld Reichweite und schießen zusätzlich, solange der Gegner noch anläuft (höchstens 10 s).
  Flächenschaden trifft mehr Ziele, je mehr Gegner es gibt (gedeckelt).
- **Explosionen** (Lauf-TNT, Sporenwolke) zählen einmalig und treffen höchstens 25 % der gegnerischen LP einer Ebene.
- **Heilung** hebt höchstens 50 % des eingehenden Schadens auf und nur, wenn es außer Heilern jemanden zu heilen
  gibt.
- **Beschwörungen** zählen mit ihren verringerten Werten (D-077) und im Mittel 75 % der Höchstzahl.
- **Unbekanntes Gegnerdeck:** Zu den gespielten Karten des Gegners nimmt der Bot anfangs zwei Picks an, gleichmäßig
  über alle 16 Karten verteilt. Mit jeder Karte, die der Gegner spielt, schrumpft diese Annahme, nach zwei Karten ist
  sie weg. Das Deck des Gegners kennt der Bot weiterhin nicht.
- **Ungleiche Armeen:** Vor dem Vergleich wird die Gegnerarmee zur Hälfte an die LP der eigenen Armee angeglichen
  (LP, Schaden und Heilung je Einheit; die Zahl der Einheiten bleibt). Sonst wären in einer klar verlorenen oder
  klar gewonnenen Runde alle Plätze fast gleich viel wert, obwohl die Mischung für die späteren Runden zählt.
- **Doppelpack:** doppelte Zahl an Einheiten; durch die Frontbreite oft weniger als doppelt so viel wert.
- **Aufrüstung:** Gewinn für die schon gespielten Einheiten der Karte plus für die noch erwarteten Kopien
  (verbleibende Picks mal bisheriger Anteil der Karte, zur Hälfte gezählt). Früh im Match lohnt eine Aufrüstung
  also mehr als spät, und nur bei Karten, die der Bot auch spielt. Mehr Einheiten, mehr LP, Reichweite, Rüstung,
  Schild und Flächenheilung rechnet die Schätzung genau, alle anderen Upgrades pauschal mit 60 % mehr Schaden.

**Schwer.** Der Bot spielt wie bisher für jeden Platz sechsmal den Rest der Runde durch (D-065). Das allein reicht
gegen den neuen „Mittel“ nicht mehr: Die Simulation sieht nur die laufende Runde, die Armee wächst aber über das
ganze Match (gemessen 47,5 % mit dem Testdeck, 37,5 % mit dem Startdeck). Deshalb zählt „Schwer“ zum Ergebnis der
Simulationen die Schätzung von „Mittel“ dazu: je Simulation 15 000 Punkte für einen geschätzten Vorsprung in Höhe
aller LP auf dem Feld (eine Simulation bringt zwischen −1000 und 3000 Punkte). Das Gewicht steht in `BOT_LEVELS`
(`estimateWeight`). Getestet und verworfen: mehr Simulationen (12 statt 6: 55 % bei doppelter Rechenzeit),
Folge-Picks in der Simulation nach der Schätzung statt zufällig (37,5 %), Simulation nur zwischen den zwei besten
Plätzen von „Mittel“ (51 %).

**Messwerte „Mittel“ gegen „Leicht“** (gleiches Deck, Level 2, Seiten abwechselnd, je 200 Matches):

| Deck                                                | ohne Upgrades vorher | nachher | alle Upgrades vorher | nachher |
| --------------------------------------------------- | -------------------- | ------- | -------------------- | ------- |
| Nekromant, Skelette, Fledermäuse, Berserker         | 52,5 %               | 92,0 %  | 73,0 %               | 95,0 %  |
| Bogenschützen, Ritter, Skelette, Heiler             | 12,0 %               | 87,5 %  | 44,0 %               | 90,5 %  |
| Bogenschützen, Musketier, Pyromantin, Frostschamane | 81,0 %               | 99,5 %  | 82,5 %               | 90,5 %  |
| Ritter, Steingolem, Bombardierkäfer, Heiler         | 40,0 %               | 82,5 %  | 46,0 %               | 75,5 %  |
| Lauf-TNT, Berserker, Assassine, Skelette            | 99,0 %               | 96,0 %  | 93,5 %               | 93,5 %  |
| Fledermäuse, Drachenjunges, Bogenschützen, Heiler   | 89,5 %               | 97,5 %  | 82,5 %               | 85,0 %  |
| **Mittel**                                          | 62,3 %               | 92,5 %  | 70,3 %               | 88,3 %  |

Abgestimmt wurde auf einem Satz von Seeds, geprüft auf einem anderen und auf vier weiteren Decks (67 bis 100 %).

**Messwerte „Schwer“ gegen „Mittel“** (gleiches Deck, Level 2, Seiten abwechselnd):

| Deck                                        | nur Simulation (40 Matches) | mit Schätzung (50 Matches) |
| ------------------------------------------- | --------------------------- | -------------------------- |
| Nekromant, Skelette, Fledermäuse, Berserker | 47,5 %                      | 70,0 %                     |
| Bogenschützen, Ritter, Skelette, Heiler     | 37,5 %                      | 74,0 %                     |
| Ritter, Steingolem, Bombardierkäfer, Heiler | 70,0 %                      | 72,0 %                     |

Andere Gewichte lagen in den ersten beiden Decks etwas darunter (3000 Punkte: 66 % und 64 %; 60 000 Punkte: 68 % und
66 %); der Unterschied liegt bei 50 Matches aber im Bereich des Zufalls.

**Rechenzeit in der VM:** „Mittel“ rund 0,2 ms pro Entscheidung, „Schwer“ rund 160 ms (Spitzen bis 0,8 s in späten
Runden mit großen Armeen). Auf dem Handy ist mit dem Drei- bis Fünffachen zu rechnen; das zeigt der Test am Gerät.

**Offen:** Die Gewichte sind gegen „Leicht“ bzw. „Mittel“ abgestimmt, nicht gegen Menschen. Wie stark sich die
Stufen für einen Spieler anfühlen, muss der Test zeigen. Nach jeder größeren Balance-Änderung sollte der Stärketest
(`BOT_STRENGTH=1`, siehe `bots.test.ts`) neu laufen.

### D-080 Stand von M3b zum Gate (ersetzt die Liste offener Punkte in D-067)

Fertig und geprüft (Lint, Typecheck, 514 Engine-Tests, 160 Client-Tests, 17 Tests des Balance-Tools, 12 Browser-Tests,
Bot-Stärketest, 2000 Zufallsmatches ohne Absturz): Oberfläche und Effekte für alle Sonderkarten, Upgrades und
neuen Einheiten, Aufstellung in zentrierten Reihen (D-070, D-075), Lauf-TNT (D-071, D-076), erste Balance-Runde
(D-077, D-078), Bots „Mittel“ und „Schwer“ (D-079). `ENGINE_VERSION` bleibt 3, bis M3b freigegeben ist; das
Referenz-Match ist mit den neuen Kartenwerten neu erzeugt.

Entscheidungen, die Andreas' Zustimmung brauchen:

- **Balance-Ziel (D-078):** Siegquote je Karte im Deck (45 bis 55 %) statt „keine Karte über 60 %“ im Vergleich
  Karte gegen Karte (SPEC 12).
- **Neue Kartenwerte (D-078)** und **schwächere beschworene Skelette (D-077):** Beides weicht von den Tabellen der
  SPEC 5.2 und 5.3 ab. Nach der Freigabe werden die Tabellen der SPEC angepasst.
- **Upgrades im Testmodus (D-073)** und **Reihenfolge innerhalb eines Rangs (D-075).**

Offen für spätere Meilensteine:

- **Decks ohne Luftabwehr** verlieren fast immer gegen Flieger; die Deck-Paarungen sind sehr einseitig (D-078).
- **Leistung am Gerät:** In langen Matches leben bis zu 180 Einheiten gleichzeitig (Ziel der SPEC 15: etwa 100).
  „Schwer“ rechnet in der VM im Mittel 160 ms pro Entscheidung, in späten Runden bis 0,8 s (D-079).
- **Feldgröße (D-060)** und **Gestaltung insgesamt (D-072)** wie vereinbart später.

## Rückmeldung von Andreas zum Gate-Bericht von M3b (16.11.2026)

### D-081 Zustimmung zu den offenen Entscheidungen, SPEC auf Version 1.3

- **Balance-Ziel:** bestätigt. Gemessen wird in Decks, nicht Karte gegen Karte (D-078). SPEC 12 nennt jetzt die
  Siegquote je Karte im Deck als Maßstab (Ziel 45 bis 55 %).
- **Neue Kartenwerte und schwächere beschworene Skelette:** bestätigt (D-077, D-078). Die Tabelle in SPEC 5.2 und
  die Texte in 5.3 zeigen jetzt die neuen Werte. Bei der Gelegenheit sind dort auch die schon in M3a freigegebenen
  Regeln nachgetragen: Assassine (D-049), Lunte und Zielwahl des Lauf-TNT (D-050, D-071, D-076).
- **Beschworene Skelette sehen anders aus** als Karten-Skelette (Wunsch von Andreas): eigene Figur mit violetten
  Knochen, grün leuchtenden Augen, zwei kleinen Hörnern und einem Dolch statt der Keule, dazu auf 78 % der Größe
  gezeichnet. Tunika und Ring behalten die Teamfarbe. Die Darstellung erkennt sie daran, dass sie einen Beschwörer
  haben; die Engine ist dafür nicht geändert. Der Zombie eines beschworenen Skeletts (Upgrade „Untot“) sieht aus
  wie jeder andere Zombie: Die Engine merkt sich nicht, aus welcher Art Skelett er entstand.
- **Upgrades im Testmodus (D-073):** bestätigt.
- **Aufstellung (D-070, D-075):** bestätigt. SPEC 4.4 beschreibt jetzt die Aufstellung in zentrierten Reihen nach
  Rang, so wie sie umgesetzt ist; die alte Zonen-Tabelle mit Zufallsspalte ist entfernt.

## M4 – Konten und Fortschritt (16.11.2026)

Andreas hat M3b am 16.11. freigegeben (Pull Request 6). M4 läuft auf dem Branch `m4-konten-fortschritt`; der
Schema-Entwurf aus Pull Request 5 ist dort eingeflossen.

### D-082 Aufbau des Servers: lesen direkt, schreiben nur über eine Serverfunktion (zu SPEC 14.2)

- **Lesen:** Die App liest die eigenen Daten direkt aus der Datenbank. Die Zugriffsregeln (RLS) lassen nur die
  eigenen Zeilen durch, dazu die öffentlichen Profilfelder (Name, Elo, Arena) aller Spieler.
- **Schreiben:** Die App schreibt nie direkt. Jede Änderung ist ein Aufruf der Edge Function `api` mit einer
  Aktion: `set_username`, `set_deck`, `level_up_card`, `unlock_upgrade`, `spend_jokers`, `create_match`,
  `report_match`, `open_pack`. Das sind die acht Funktionen aus SPEC 14.2, zusammengefasst in **einer** Edge
  Function statt acht. Grund: Jede Edge Function startet einzeln kalt und trägt die ganze Engine mit; eine
  Function ist schneller wach, wird in einem Schritt ausgeliefert und teilt sich Anmeldung und Fehlerbehandlung.
- **Buchen:** Die Function rechnet mit den Spieldaten (Kosten, Elo, Pack-Würfel, Match-Prüfung) und ruft dann pro
  Aktion genau eine Datenbankfunktion `rr_…` auf. Diese bucht in einem Schritt und prüft selbst, was nur die
  Datenbank wissen kann (Besitz, genug Gold, Kopien, Joker, Zustand von Match und Pack). Ein Doppelklick oder zwei
  gleichzeitige Aufrufe können deshalb nichts doppelt buchen oder halb buchen. Die Datenbankfunktionen enthalten
  keine Balancewerte (SPEC 2.5) und sind nur für den Server ausführbar, nicht für die App.
- **Anmeldung prüfen:** Die Function prüft das Zugangstoken selbst (`auth.getUser`). Die Vorprüfung der Plattform
  (`verify_jwt`) ist aus, weil sie nicht mit jeder Schlüsselart von Supabase funktioniert.
- Der Vertrag zwischen App und Server steht in `packages/shared/src/protocol.ts`.

### D-083 Gemeinsamer Code ohne Abhängigkeiten, als Kopie im Function-Ordner (zu SPEC 3 und 14.2)

- `packages/shared` hat wie die Engine keine Laufzeit-Abhängigkeiten. Die Prüfung der Anfragen ist von Hand
  geschrieben statt mit zod (SPEC 3 nennt zod). Grund: Derselbe Quelltext läuft in Browser, Node und Deno (Edge
  Functions), ohne dass dort Pakete aufgelöst werden müssen.
- `packages/shared` importiert die Engine über relative Pfade (`../../engine/src/index.ts`), nicht über den
  Paketnamen. Deno braucht so keine Import Map.
- Die Edge Function bekommt Engine und gemeinsamen Code als **Kopie** unter `supabase/functions/_shared/packages/`.
  Die Kopie ist eingecheckt; `pnpm sync:functions` erzeugt sie, ein Test in `pnpm test` und die CI schlagen an,
  wenn sie vom Original abweicht. Grund: Die GitHub-Integration von Supabase liefert Functions beim Merge nach
  `main` selbst aus. Ob sie dabei Dateien außerhalb von `supabase/functions` mitnimmt, ist nicht dokumentiert und
  vor dem Merge nicht prüfbar (lokal mit der CLI 3.1 funktioniert es). Eine in sich geschlossene Function
  funktioniert auf jedem Weg gleich. Geändert wird immer das Original in `packages/`, nie die Kopie.

### D-084 Bot-Matches werden auf dem Server nachgeprüft (zu SPEC 14.2, ergänzt D-006)

- **Ticket:** `create_match` erzeugt auf dem Server den Seed, wählt das Bot-Profil und hält Deck, Level und Upgrades
  des Spielers fest (Schnappschuss im Match). Die App spielt das Match lokal und meldet am Ende alle Picks beider
  Seiten in Reihenfolge. Der Mensch ist immer Spieler A.
- **Nachspielen:** `report_match` spielt das Match mit der Engine nach und nimmt den Sieger aus dieser Simulation,
  nie aus der Meldung. Gemessen in der VM: höchstens rund 0,1 s je Match.
- **Bot-Picks:** Der Server rechnet nach, ob die gemeldeten Picks des Bots wirklich die des Bots sind. Dafür hat
  jede Bot-Entscheidung jetzt einen eigenen Zufallsstrom, abgeleitet aus Seed und Nummer des Picks
  (`botPickRng`), statt eines durchlaufenden Stroms; so lässt sich jede Entscheidung einzeln nachrechnen.
  „Leicht“ und „Mittel“ werden vollständig geprüft (unter 0,1 s). „Schwer“ rechnet pro Entscheidung bis zu 0,4 s;
  Edge Functions dürfen aber nur 2 s Rechenzeit je Aufruf verbrauchen. Deshalb prüft der Server dort eine
  zufällige Stichprobe: höchstens 6 Entscheidungen und nur, solange 250 ms nicht überschritten sind, mindestens
  aber eine (`packages/shared/src/data/server.ts`). Im Mittel sind das 3,4 von rund 16 Entscheidungen; eine
  einzelne gefälschte Entscheidung fällt also etwa jedes fünfte Mal auf, mehrere entsprechend öfter.
- **Folgen einer Ablehnung:** Passt die Meldung nicht (falsche Bot-Picks, ungültige oder überzählige Picks), zählt
  das Match wie Aufgeben (D-086): Niederlage mit dem Elo-Abzug einer Niederlage, ohne Trost-Gold und ohne Pack; die
  gemeldeten Picks werden gespeichert. Die App zeigt „Es zählt als Niederlage“. Ohne diese Regel kostete Schummeln
  nichts: Ein gefälschter Pick gegen „Schwer“, den die Stichprobe entdeckt, ließe sich folgenlos wiederholen, und
  eine drohende Niederlage ließe sich durch eine absichtlich ungültige Meldung abwenden. (Bis zum Review vor dem
  Gate wurde ein solches Match ohne Wertung verworfen.) Eine unvollständige Meldung lässt das Match offen, damit
  ein ehrlicher Client weiterspielen und erneut melden kann. Ohne Wertung verworfen (`abandoned`) wird ein Match
  nur, wenn es selbst nicht auswertbar ist (andere Engine-Version, kaputtes Ticket).
- **Folge für die Entwicklung:** Rechnen App und Server bei gleicher `ENGINE_VERSION` verschieden, verlieren auch
  ehrliche Spieler. Jede Änderung an Engine, Bot-Strategie oder Bot-Decks braucht deshalb eine neue Version.
- **Bekannte Ungenauigkeit:** Wird ein aufgegebenes oder abgelehntes Match erneut gemeldet, antwortet der Server
  „Niederlage mit 10 Gold“, obwohl kein Gold gebucht wurde; gebucht wird nichts doppelt. Sauber lösen ließe sich
  das mit einer Spalte für das gebuchte Gold in `matches`.
- **`ENGINE_VERSION` ist jetzt 4** und deckt ab sofort auch die Entscheidungen der Bots ab: App und Server müssen
  gleich entscheiden. Die App schickt ihre Version mit; weicht sie ab, verlangt der Server ein Update der App.
  Ein Test hält Bot-Entscheidungen fest und schlägt an, wenn sich eine Strategie ohne neue Version ändert.
- **Restrisiko:** Die App kennt den Seed und könnte mit verändertem Programmcode die Zukunft vorausberechnen und
  die eigenen Picks danach wählen. Das liegt in der Bauart (der Kampf läuft auf dem Gerät, SPEC 6.1 und 14.3) und
  ist für ein Spiel unter Freunden hingenommen.

### D-085 Server-Logik unabhängig von der Datenbank, lokaler Modus der App

- Die Regeln jeder Aktion stehen einmal in `packages/shared/src/server/handlers.ts` und sprechen nur mit einer
  schmalen Schnittstelle zur Datenhaltung (`Store`). Dahinter gibt es zwei Umsetzungen: die echte Datenbank
  (Edge Function, ruft die Funktionen `rr_…` auf) und einen Speicher im Arbeitsspeicher (`MemoryStore`) mit
  denselben Schutzbedingungen. So lassen sich alle Regeln ohne Datenbank testen; Integrationstests prüfen
  zusätzlich die echte Datenbank.
- **Lokaler Modus:** Ist in der App kein Supabase eingetragen (`VITE_SUPABASE_URL` fehlt), läuft dieselbe
  Server-Logik im Browser mit dem `MemoryStore`, gespeichert im Browser. Das ist für Entwicklung, Tests und
  Vorschau-Deployments ohne Server gedacht. Der Profil-Tab zeigt dann „Lokaler Modus“. Im echten Betrieb ist
  Supabase eingetragen und der lokale Modus nicht erreichbar.
- Der freie Testmodus aus M3 (Level und Upgrades frei einstellbar, D-048, D-073) entfällt.

### D-086 Offene Matches: fortsetzen oder aufgeben

- Jeder Spieler hat höchstens ein offenes Match. Die App speichert nach jedem Pick das Ticket und alle bisherigen
  Picks im Browser. Wird die App geschlossen (auf dem Handy passiert das im Hintergrund oft von selbst), bietet
  der Kampf-Tab beim nächsten Start „Weiterspielen“ an: Die bisherigen Picks werden ohne Anzeige nachgespielt, das
  Match geht an derselben Stelle weiter. Fehlen die gespeicherten Picks (anderes Gerät, Browserdaten gelöscht),
  beginnt dasselbe Match von vorn.
- „Aufgeben und neu starten“ bucht das offene Match als Niederlage (Elo-Abzug, kein Trost-Gold) und startet ein
  neues. Ohne diese Regel könnte man eine drohende Niederlage durch Schließen der App folgenlos abbrechen.
- Schlägt die Meldung am Ende fehl (kein Netz), bleibt das Match gespeichert und wird erneut gemeldet. Eine
  doppelte Meldung bucht nichts doppelt; der Server antwortet mit dem schon gebuchten Ergebnis.
- Ein offenes Match einer älteren Engine-Version wird ohne Wertung verworfen.
- Restrisiko: Wer die Browserdaten löscht, kann ein offenes Match mit Vorwissen von vorn beginnen. Für Gäste
  geht dabei das Konto verloren; für ein Spiel unter Freunden hingenommen (siehe auch D-084).

### D-087 Auslegungen zum Fortschritt (SPEC 7 und 9)

- **Erstes Pack:** Das garantierte Musketier-Pack (SPEC 9.5) gibt es direkt nach der Wahl des Benutzernamens; es
  enthält 2 Kopien (Untergrenze der Seltenheit „Selten“).
- **Pack-Würfel:** Erst wird die Art gewürfelt (Karten, Gold, Joker), bei Karten dann die Seltenheit und danach
  gleichverteilt eine Karte dieser Seltenheit aus den freigeschalteten Arenen. Arena 1 enthält keine epische
  Karte; fällt dort „Episch“, gibt es eine seltene Karte. Die Zahl der Kopien richtet sich nach der Seltenheit
  der gezogenen Karte.
- **Gold aus Packs:** 50 bis 150, mal Multiplikator der höchsten je erreichten Arena.
- **Unentschieden** zählt für die Belohnung wie eine Niederlage: 10 Gold, kein Pack.
- **Kopien auf Level 5** sammeln sich weiter an und haben vorerst keinen Nutzen. Offen für später (z. B. Umtausch
  in Gold).
- **Benutzername:** Eine Änderung ist kostenlos, danach ist der Name fest (SPEC 9 lässt offen, was weitere
  Änderungen kosten). Der Wortfilter ist eine kurze Liste grober deutscher und englischer Schimpfwörter plus
  `admin`, `moderator`, `support`; er erkennt einfache Ziffern-Tricks, ist aber bewusst nicht vollständig, damit
  harmlose Namen wie „Assassine“ nicht abgelehnt werden.
- **Bot-Decks** bleiben wie in D-065 (Leicht Arena 1, Mittel bis Arena 2, Schwer bis Arena 3), unabhängig von der
  Arena des Spielers. Alle drei Stufen sind von Anfang an wählbar; die Elo-Formel sorgt dafür, dass Siege gegen
  schwächere Bots wenig und Niederlagen viel kosten.
- **Deck und Sammlung** bleiben ein gemeinsamer Tab (Wunsch aus D-048), statt zwei Bildschirmen wie in SPEC 10.
  Tabs: Deck | Kampf | Profil. Rangliste und Freunde folgen mit M5.

### D-088 Anmeldung (SPEC 9)

- **Gast** funktioniert ohne weitere Einrichtung (anonymes Konto bei Supabase). Ist keine andere Anmeldeart
  eingeschaltet, meldet „Spielen“ direkt als Gast an.
- **Google und E-Mail** sind eingebaut, aber über zwei Schalter der App abgeschaltet (`VITE_AUTH_GOOGLE`,
  `VITE_AUTH_EMAIL`), bis Andreas sie einrichtet: Google braucht einen OAuth-Client, den er selbst anlegt. Für
  E-Mail-Links verschickt Supabase ohne eigenen Mailversand nur 2 Mails pro Stunde und nur an Mitglieder des
  Projekt-Teams; für echte Spieler braucht es einen eigenen Mailversand (SMTP). Beides entscheidet Andreas
  (SPEC 2.3: kein Versand von E-Mails ohne sein Ja).
- Ein Gastkonto lässt sich später im Profil mit Google oder E-Mail verknüpfen; der Fortschritt bleibt.
- Die App benutzt den neuen öffentlichen Schlüssel von Supabase (`VITE_SUPABASE_PUBLISHABLE_KEY`); der alte
  „anon key“ wird ersatzweise noch gelesen. Supabase stellt die alten Schlüssel Ende 2026 ein.

### D-089 Lokale Testumgebung für den Server

In der VM sind Docker, die Supabase CLI und Deno installiert. `supabase/tests/stack.sh up` startet einen
abgespeckten lokalen Supabase-Stack (Datenbank, Anmeldung, API, Edge Functions, seit M5b auch Realtime; rund
620 MB Arbeitsspeicher, davon Realtime 215 MB).
Dagegen laufen die Integrationstests des Servers und die Ende-zu-Ende-Tests der App, in der VM und in der CI.
Die echte Datenbank wird dabei nie berührt.

### D-090 Bot „Professor Pulverdampf“ (Leicht) bekommt ein schwächeres Deck (ändert D-065)

- Gemessen mit dem Startdeck (Bogenschütze, Ritter, Skelette, Heiler) gegen die drei leichten Bots, je 200 Matches,
  alle Karten auf Level 1, der Bot wählt zufällig (wie „Leicht“): Gegen Goblin-Gustav gewinnt man mit zufälligen
  eigenen Picks 87 %, gegen Lady Knochenkralle 51 %, gegen Professor Pulverdampf (Musketier, Bogenschütze, Ritter,
  Heiler) nur 1 %. Mit der Strategie „Mittel“ für die eigenen Picks: 100 %, 97 % und 11 %. Ein neuer Spieler hätte
  also gegen einen von drei „leichten“ Bots fast nie gewonnen.
- Neues Deck: **Musketier, Bogenschütze, Lauf-TNT, Skelette** (passt zum Namen: Pulver und Fernkampf). Das
  Startdeck gewinnt dagegen 55 % (zufällige Picks) bzw. 90 % („Mittel“), also im Bereich der beiden anderen leichten
  Bots. Verglichen wurden alle 20 Decks aus Musketier plus drei Karten der Arena 1.
- `ENGINE_VERSION` bleibt 4: Version 4 ist noch nirgends ausgeliefert, es gibt also keine gespeicherten Matches mit
  dem alten Deck. Ab dem Merge gilt: Jede Änderung an einem Bot-Deck braucht eine neue Version (D-084).

### D-091 Migrationen und Edge Function spielt Andreas von Hand ein (ändert D-083 und M4-BACKEND)

- Beim Merge von M4 hat die GitHub-Integration von Supabase weder die Migration eingespielt noch die Function
  ausgeliefert. Beides wurde am 17.11.2026 von Hand mit der Supabase CLI nachgeholt.
- Ab jetzt gehört das Einspielen fest zum Ablauf nach jedem Merge, der etwas unter `supabase/` ändert. Die
  Schritte stehen in `docs/DEPLOY.md`. Wichtig: Die CLI 3 spielt ohne `--remote` in den **lokalen** Test-Stack
  ein, nicht ins echte Projekt.
- Das Anmelden an der CLI (`supabase login`) und das Einspielen in die echte Datenbank macht Andreas selbst; der
  Agent zeigt vorher mit einem Probelauf (`--dry-run`), was eingespielt wird.
- Die Kopie von Engine und gemeinsamem Code im Function-Ordner (D-083) bleibt: Mit der CLI funktioniert sie
  nachweislich.

### D-092 M5 in zwei Schritten (wie M3, D-051)

M5 ist groß und braucht für das Spiel gegen Menschen einen neuen Teil (Echtzeit). Deshalb zwei Gates:

- **M5a Freunde, Rangliste, Meister:** Freundesliste (per Benutzername hinzufügen, Anfragen annehmen oder
  ablehnen, entfernen), Rangliste (Freunde und global), Bot „Meister“, robustere Server-Adresse in der App (D-096).
  Läuft ohne Echtzeit.
- **M5b Online-Kämpfe:** Freundschaftskampf (Freund herausfordern, Einladungslink `/join/<code>`), Matchmaking nach
  Elo mit Bot nach 20 s, Wiederverbinden, Zug-Zeitlimit und Gnadenfrist. Plan in D-093.

### D-093 Plan für die Online-Kämpfe in M5b (zu SPEC 14.3; wird zu Beginn von M5b bestätigt)

- **Der Server führt die Picks**, nicht die Clients untereinander: Jeder Pick geht als Aktion `submit_pick` an die
  Function. Sie spielt das Match bis zu diesem Pick nach (unter 0,1 s), prüft, dass der Spieler am Zug ist und der
  Platz im Angebot liegt, hängt ihn an `matches.picks` an und meldet ihn in derselben Buchung über Realtime
  Broadcast auf dem privaten Kanal `match:<id>` (`{ pickIndex, slot }`, wie SPEC 14.3). Nur die beiden Teilnehmer
  dürfen den Kanal lesen, senden darf nur der Server. Grund: Bei reinem Austausch zwischen den Clients könnte ein
  Client dem Gegner andere Picks schicken als dem Server, und Zeitlimits ließen sich nicht durchsetzen.
- **Ergebnis:** Mit dem letzten Pick kennt der Server das Ergebnis aus der eigenen Simulation und bucht sofort.
  Die Meldung von Ergebnis-Hashes durch die Clients (SPEC 14.3) entfällt; die Clients vergleichen ihren Hash nur
  noch zur Fehlersuche.
- **Wiederverbinden:** Der Stand liegt vollständig in `matches.picks`. Die App liest die Zeile, spielt die Picks
  nach und abonniert den Kanal wieder. Fällt Realtime aus, fragt sie alle paar Sekunden die Zeile ab.
- **Zeitlimit und Gnadenfrist:** Jeder Zug hat 15 s; nach einem Kampf beginnt die Uhr erst, wenn der Kampf bei
  normaler Geschwindigkeit zu Ende gezeigt ist. Läuft die Zeit ab, kann der Gegner das beim Server melden; der
  Server prüft die Zeit selbst und wählt für den Säumigen automatisch. Zwei Zeitüberschreitungen in Folge
  (etwa 30 s ohne Lebenszeichen) zählen als Aufgabe. Der Server braucht so keinen eigenen Zeitgeber.
- **Matchmaking:** Warteschlange in der Datenbank; die App fragt alle 2–3 s nach (`queue_poll`), dabei wird mit
  dem gewachsenen Elo-Fenster neu gesucht (≤ 100, alle 5 s +50). Nach 20 s gibt der Server einen Bot mit
  passender Elo, deutlich als Bot gekennzeichnet.
- **Freundschaftskampf:** Einladung mit Code (Link `/join/<code>`) oder gezielt an einen Freund; ohne Elo, ohne
  Pack, ohne Trost-Gold.
- **Ranglisten-Kampf gegen Menschen:** Elo für beide Seiten nach SPEC 7.5 (volles K), Sieger bekommt ein Pack,
  Verlierer 10 Gold wie gegen Bots.
- **Engine-Seiten:** Spieler A ist Engine-Spieler 0, Spieler B Engine-Spieler 1. Die App von Spieler B zeigt das
  Feld gespiegelt, damit jeder seine Einheiten unten in Blau sieht.

### D-094 Freunde und Rangliste (SPEC 10, M5a)

- **Hinzufügen** per Benutzername (Groß-/Kleinschreibung egal). Hat der andere schon eine Anfrage an mich
  geschickt, macht meine Anfrage uns sofort zu Freunden. Abgelehnte Anfragen und entfernte Freunde verschwinden
  ohne Nachricht an den anderen; danach ist eine neue Anfrage möglich.
- Höchstens 100 Einträge pro Spieler (Freunde plus offene Anfragen), nur als Schutz gegen Spam.
- Geschrieben wird wie bisher nur über die Function (`friend_request`, `friend_respond`, `friend_remove`); gelesen
  wird direkt (`friendships`, `public_profiles`).
- **Rangliste:** „Freunde“ (ich und meine Freunde) und „Global“ (die besten 100 nach Elo). Mein Platz wird auch
  angezeigt, wenn ich nicht unter den besten 100 bin: Platz = 1 + Zahl der Spieler mit mehr Elo. Bei gleicher Elo
  teilen sich Spieler den Platz. Spieler ohne Benutzernamen erscheinen nicht, Bots auch nicht.
- **Tabs:** Deck | Kampf | Freunde | Profil. Der Freunde-Tab enthält Freundesliste, Anfragen und die Rangliste.
  „Herausfordern“ kommt mit M5b.
- Im lokalen Modus (ohne Server) zeigt der Freunde-Tab nur einen Hinweis, dass es Freunde und Rangliste nur online
  gibt.
- Kontolöschung gibt es in der App weiterhin nicht; die offene Frage aus M4 (gemeinsame Matches verschwinden beim
  Gegner) bleibt bis dahin liegen.

### D-095 Bot „Meister“ (SPEC 8.1)

- Elo 1500, alle Karten auf Level 4 mit allen drei Upgrades („gute Upgrades“), Decks aus den Karten bis Arena 5.
- Entscheidet wie „Schwer“, mit mehr Simulationen. Obergrenze: Eine Entscheidung darf in der VM höchstens rund
  0,8 s dauern, damit sie auf dem Handy erträglich bleibt und der Server sie in seinen 2 s Rechenzeit sicher
  nachprüfen kann. Der Server prüft wie bei „Schwer“ eine Stichprobe (D-084).
- Wählbar von Anfang an wie die anderen Stufen (D-087).
- `ENGINE_VERSION` wird 5 (neue Bot-Decks und -Stufe, D-084). Offene Matches der Version 4 werden beim nächsten
  Start ohne Wertung verworfen.

### D-096 Server-Adresse in der App bereinigen

Am 17.11.2026 stand in Vercel als `VITE_SUPABASE_URL` die Adresse der REST-Schnittstelle (`…supabase.co/rest/v1/`).
Die App meldete deshalb „Keine Verbindung“. Die App entfernt jetzt Schrägstriche am Ende und einen angehängten
Pfad wie `/rest/v1` selbst und benutzt nur `https://<projekt>.supabase.co`.

### D-097 Stand von M5a zum Gate (05.12.2026)

Fertig und geprüft (Lint, Typecheck, 540 Engine-Tests, 195 Tests der Server-Logik, 347 Client-Tests, 32 Tests der
Werkzeuge, 736 SQL-Prüfungen, 36 Backend-Tests gegen den lokalen Stack, 19 Browser-Tests ohne Server, 8 Browser-Tests
gegen den lokalen Stack):

- **Freunde (D-094):** hinzufügen per Benutzername, Anfragen annehmen oder ablehnen, entfernen bzw. zurückziehen.
  Neue Migration `20261117120000_friends.sql` (drei Schreibfunktionen, nur für die Function aufrufbar) und drei
  neue Aktionen der Function.
- **Rangliste (D-094):** „Freunde“ und „Global“ (beste 100) im Freunde-Tab, eigener Platz auch außerhalb der 100.
- **Bot „Meister“ (D-095):** drei Profile (Drachenmutter Glutschuppe, Väterchen Frostbeule, Fürst Finsterzahn),
  Karten auf Level 4 mit allen drei Upgrades, 8 Simulationen pro Platz (Schwer: 6). Gegen „Schwer“ gewinnt er
  80 % von 100 Matches. Rechenzeit in der VM: im Mittel 0,12 s, höchstens 0,42 s pro Entscheidung; der Server
  braucht für Nachspielen plus die langsamste Entscheidung unter 0,5 s (Grenze 2 s). Werte in `docs/BALANCE.md`.
- **`ENGINE_VERSION` 5**, das Referenz-Match ist neu erzeugt. Offene Matches der Version 4 verwirft der Server beim
  nächsten Start ohne Wertung (D-095).
- **Server-Adresse (D-096):** Die App kürzt eine falsch eingetragene Adresse selbst auf `https://<projekt>.supabase.co`.
- Die Bot-Auswahl zeigt beim Meister „alle 3 Upgrades“ statt der Upgrades, die Level 4 allein freischalten würde.

Beim Gate am Gerät bitte besonders prüfen:

- Im Browser-Test hat ein emulierter Mausklick auf „Hinzufügen“ den Tab seitlich weitergeschoben (der Test drückt
  deshalb Enter). Mit echtem Tippen tritt das vermutlich nicht auf. Bitte am Handy prüfen, ob Tippen auf
  „Hinzufügen“ bei offener Tastatur auf dem Freunde-Tab bleibt.

Nach dem Merge nötig (docs/DEPLOY.md): Migration einspielen **und** Function ausliefern. Ohne die neue Function
meldet die App wegen `ENGINE_VERSION` 5 beim Start eines Bot-Matches „neue Version“.

## M5b – Online-Kämpfe (24.12.2026)

### D-098 Einmalige Ausnahme vom Gate-Protokoll am 24.12.2026

Andreas testet erst am Abend und hat erlaubt, bis dahin ohne sein Gate weiterzuarbeiten: Der Koordinator prüft jedes
Gate selbst (Lint, Typecheck, alle Tests, Browser-Tests, Review) und beginnt dann den nächsten Meilenstein. Gemergt
wird nichts. Jeder Meilenstein bleibt ein eigener Branch und Pull Request, der auf dem vorigen aufbaut:
M5a (PR 8) → `m5b-online-kaempfe` → M6. Andreas testet und mergt sie später in dieser Reihenfolge. Der laufende Stand
steht in `docs/PROGRESS.md`.

### D-099 Online-Kämpfe im Detail (bestätigt und ändert D-093)

Der Plan aus D-093 gilt. Genauer bzw. anders umgesetzt:

- **Vertrag:** Aktionen und Zeilen in `packages/shared/src/protocol.ts`, Zeiten in `packages/shared/src/data/online.ts`,
  Nachspielen in `packages/shared/src/online.ts`, Datenhaltung in `packages/shared/src/server/onlineStore.ts`.
- **Meldung über Realtime:** Statt `{ pickIndex, slot }` (SPEC 14.3) schickt die Datenbank nach jeder Änderung den
  ganzen Stand (alle Picks, Ergebnis, Restzeit). Eine verlorene Nachricht repariert sich so mit der nächsten.
  Realtime macht das Spiel nur schneller; die App fragt zusätzlich regelmäßig selbst nach.
- **Uhr:** Es zählt nur die Uhr der Datenbank. Zeiten gehen als Restzeit in Millisekunden zur App, nie als Uhrzeit;
  eine falsch gestellte Uhr am Handy stört deshalb nicht.
- **Zeit pro Zug:** 15 s in der Anzeige, 2 s Zuschlag für das Netz, beim ersten Zug zusätzlich 8 s zum Laden. Nach
  einem Kampf beginnt die Zeit, wenn er bei einfacher Geschwindigkeit zu Ende gezeigt ist. Wer schneller schaut, darf
  früher wählen.
- **Verpasste Züge:** Der erste wird zufällig gespielt, der zweite in Folge zählt als Aufgabe. Ist ein Zug mehr als
  60 s überfällig (beide waren weg), gibt der Spieler auf, der dran war.
- **Ein offenes Match pro Spieler**, egal welcher Art. Wer noch ein Bot-Match offen hat, muss es erst beenden.
- **Freundschaftskampf:** Einladung 3 min gültig (Freund) bzw. 30 min (Link), höchstens eine offene pro Spieler.
  Bucht nichts, auch keine Spielezahl.
- **Rangliste:** Elo beider Seiten mit vollem K, Sieger ein Pack, sonst 10 Gold; Aufgeben gibt kein Gold.
- **Bot nach 20 s:** die Stufe, deren Elo am nächsten an der des Spielers liegt.
- `ENGINE_VERSION` bleibt 5: Regeln und Bots ändern sich nicht.

## M6 – Feinschliff (24.12.2026)

Andreas hat am 24.12.2026 erlaubt, ohne einzelne Gates weiterzuarbeiten, bis er stoppt; er testet M5a, M5b und M6 am
Abend zusammen. Gemergt wird weiterhin nichts (D-098 gilt entsprechend).

### D-100 Ton wird im Browser erzeugt (weicht von SPEC 11 ab)

Statt der Kenney-Dateien erzeugt die App alle Klänge selbst über Web Audio: Effekte, Jingles und zwei Musikschleifen
(Menü und Kampf). Vorteile: keine Dateien zum Laden, keine Lizenzfragen, sofort offline verfügbar. Höchstens 12
Kampfklänge gleichzeitig, gleiche Klänge kurz hintereinander werden zusammengefasst. Einstellungen unter Profil → Ton,
gespeichert im Browser. Gefällt der Klang nicht, lassen sich einzelne Effekte später durch Dateien ersetzen
(`apps/web/src/audio/cues.ts`).

### D-101 Sonderkarten Elite, Kriegstrommel, Nachschub (SPEC 4.5, Engine-Version 6)

- **Elite:** normale Anzahl, die erste Einheit ist ein Champion mit doppelten LP, doppeltem Schaden und doppelter
  Heilung, für den Rest des Spiels. Er bleibt Champion, wenn er zurückkehrt (Untot, Wiederbelebung, Lich-Form). Brand,
  Gift, Schild und Sporenwolke bleiben normal, wie beim Riesenpilz.
- **Kriegstrommel:** alle eigenen Einheiten +20 % Angriffstempo (auch Heilen), nur in dieser Runde. Mehrere addieren sich.
- **Nachschub:** +1 Einheit für jede eigene Kartenart, die schon im Spiel ist, für den Rest des Spiels. Die Zusatzeinheit ist
  nie ein Champion oder Riesenpilz.
- **Häufigkeit pro Platz:** Elite 6 %, Trommel 4 %, Nachschub 4 %; Verdoppeln 12 % und Upgrade 20 % bleiben. Weiterhin
  höchstens eine Sonderkarte pro Angebot. Trommel und Nachschub gibt es erst, wenn der Spieler schon eine Armee hat.
- **Lich-Form** hielt nur 3 statt 4 Skelette, weil der Geist sich selbst mitzählte. In Version 6 behoben.

### D-102 Tutorial (SPEC 9.4 bis 9.6)

- **Reines Übungsspiel in der App:** eigene Sitzung mit festem Seed und festen Decks, ohne Server. Es bucht nichts (keine Elo,
  kein Gold, kein Pack, keine Spielezahl) und legt kein Match an.
- **Kurz:** Der Gegner startet mit 2 Leben, der Spieler mit 4. Der Gegner spielt nach festem Drehbuch schwache Karten,
  sodass man auch mit beliebigen eigenen Karten fast sicher gewinnt.
- **Ablauf für neue Spieler:** Benutzername → Tutorial (jederzeit überspringbar) → Willkommens-Pack (Musketier) → kurze
  Hinweise in Deck und Sammlung → Startbildschirm. Das Pack selbst vergibt der Server weiterhin bei der Namenswahl.
- **Wer sieht es:** nur Spieler mit 0 gespielten Spielen, die es in diesem Browser noch nicht beendet oder übersprungen
  haben. Der Stand liegt je Konto im Browser, nicht in der Datenbank; das spart eine Migration.
- Unter **Profil** lässt es sich jederzeit wiederholen, dann ohne Pack und ohne Deck-Hinweise.
- **Umgesetzt mit:** Maskottchen „Grummel“ (eine kleine Gewitterwolke mit Eimer auf dem Kopf), Gegner „Graf Tapsig“, zwei
  Runden. Die Sprechblasen halten den Kampf nie an; nur die erste bleibt stehen, bis eine Karte gespielt ist.
- **Vorrang:** Ein Einladungslink oder ein offenes Match geht vor. Wer ein echtes Match beginnt, sieht das Tutorial danach
  nicht mehr.
- Seed und Drehbuch hängen an der Engine: Nach einer Änderung an Regeln oder Kartenwerten kann `tutorialSession.test.ts`
  einen neuen Seed verlangen.

### D-103 Zwei Lücken aus M5b geschlossen

- **Von beiden verlassenes Match:** Es bleibt nicht mehr offen liegen. Beginnt einer der beiden etwas Neues (Bot-Match,
  Suche, Einladung), beendet der Server es vorher nach der Regel aus D-099 (Zug mehr als 60 s überfällig: Wer dran war,
  gibt auf). Braucht keine neue Migration, nur die neue Function.
- **Einladungscode und Magic Link:** Der Code aus `/join/<code>` liegt jetzt im `localStorage` statt im `sessionStorage`
  und übersteht so auch eine Anmeldung, die in einem neuen Tab endet. Nach 30 Minuten verfällt er wie der Link selbst.
  Öffnet der Link einen anderen Browser oder die installierte App auf dem iPhone, geht er weiterhin verloren.

### D-104 Sonderkarten und Matchende in der Oberfläche

- **Champion:** 1,3-mal so groß, goldener Ring und Krone, auch als Untoter oder wiederbelebt.
- **Trommel und Nachschub** haben ein eigenes Kartenbild, weil die ersetzte Karte dort keine Wirkung hat. Gespielte Trommeln
  der laufenden Runde stehen als kleines Zeichen neben den Leben.
- **Kulisse:** Die Arena wird beim Öffnen des Matches aus dem eigenen Elo bestimmt und bleibt bis zum Ende gleich.
- **Grund am Ende eines Online-Matches:** Der Server schickt keinen Grund. Die App nennt deshalb nur, was sie sicher weiß
  (selbst aufgegeben, zu viele Züge verpasst), sonst steht dort „vorzeitig beendet“ oder „vorzeitig verlassen“.

### D-105 Installation und neue Versionen (SPEC 15)

- **Installationshinweis** auf dem Startbildschirm erst nach dem ersten Spiel, nach dem Wegtippen 14 Tage lang nicht mehr;
  dauerhaft im Profil. Android und Desktop: Knopf für den Dialog des Browsers. iPhone: Anleitung für Safari, bei Gästen mit
  der Warnung, dass die installierte App einen eigenen Speicher hat und das Gastkonto dort fehlt.
- **Neue Versionen laden sich nicht mehr von selbst.** Bisher konnte das mitten im Match die Seite neu laden. Jetzt erscheint
  im Menü „Neue Version bereit“ mit einem Knopf. Meldet der Server eine veraltete App, holt derselbe Weg die neue Version.

### D-106 Leistung in großen Schlachten (SPEC 15)

- **Ein Bild, ein Zeichenaufruf:** Figuren, Ringe, Effekte und Zahlen liegen in einer gemeinsamen Textur, der Hintergrund wird
  einmal vorab gezeichnet. Das Aussehen bleibt gleich (Bildvergleich in allen fünf Arenen).
- **Messung in der VM**, Rechenzeit pro Bild im Mittel, 4-fach gebremste CPU: bei 100 Einheiten 12,2 → 3,8 ms, bei 180
  Einheiten 19,5 → 5,2 ms (Ziel: unter 16,7 ms). Zeichenaufrufe bei 180 Einheiten: 73 → 2. Die VM hat keine Grafikkarte;
  die Zeit der Grafikeinheit eines Handys fehlt in den Zahlen.
- **Automatischer Sparmodus ohne Einstellung:** Bleibt ein Gerät etwa 2,5 s lang unter 48 Bildern pro Sekunde, fallen
  schrittweise Partikel, Zahlen, Schatten, Wackeln und Auflösung weg. Später versucht die App wieder die volle Qualität.
  Die Schwellen sind geschätzt, nicht an einem Handy gemessen.
- Die Bots rechneten hier noch im selben Prozess wie die Darstellung; geändert mit D-109.

## Abschluss (24.12.2026)

### D-107 Keine Push-Nachrichten, keine Verpackung mit Capacitor

Die SPEC nennt beides nur als freiwillig (Abschnitt 13, M6). Andreas hat am 24.12.2026 entschieden, beides wegzulassen. Die
App bleibt eine installierbare Web-App.

### D-108 Engine-Version 7: Korrekturen aus der Schlussprüfung (ergänzt D-064)

Ein Abgleich aller Einheiten und Upgrades mit der SPEC hat wenige Abweichungen gefunden. Sie sind gemeinsam behoben:

- **Wiederbelebung (Fehler):** Wer zurückkehrt, ist wieder das, was er war, mit 50 % LP. Bisher kam ein Mini-Golem als voller
  Golem zurück, ein beschworenes Skelett als normales, eine Tochter-TNT als volles TNT und ein Riesenpilz als kleiner Pilzling.
  Wachstum und Abklingzeiten beginnen neu. Ein Skelett mit **Untot** steht nur als Zombie auf und wird nicht zusätzlich
  wiederbelebt (wie bei der Lich-Form); sein Zombie kann wiederbelebt werden.
- **Myzel** heilt auf höherem Kartenlevel mehr (5 LP/s auf Level 1, 7 auf Level 5), wie SPEC 6.3 es für jede Heilung verlangt.
- **Ansteckend:** Die Folgewolke ist so stark wie die Wolke des Pilzlings (25 statt 15 Schaden/s). Der alte Wert war beim
  Umstellen der Kartenwerte (D-078) stehen geblieben.
- **Spott** bindet auch einen Heiler, der angreift, weil er keine Verbündeten mehr hat.
- **Sicherheitsnetz:** 24 festgehaltene Kämpfe mit allen 16 Karten und allen Upgrades (`golden/battles.json`) zusätzlich zum
  Golden Replay, das nur 8 Karten enthält. Ein Versuch mit 217 einzeln veränderten Werten zeigt: Fast jede Änderung fällt auf.
- **Prüfregel für die Engine** strenger: auch `**`, `crypto`, `Intl`, Sprachfunktionen und Node-Module sind gesperrt.

App und Server müssen dieselbe Version haben, also beides zusammen ausliefern (`docs/DEPLOY.md`).

### D-109 Bots „Schwer“ und „Meister“ rechnen in einem eigenen Prozess (ändert D-106)

- Ihre Simulationen laufen in einem Web Worker statt im Prozess der Darstellung, damit das Bild nicht stockt. „Leicht“ und
  „Mittel“ brauchen kaum Rechenzeit und bleiben, wo sie waren.
- **Gleiche Entscheidung:** Der Worker spielt das Match aus Ticket und Picks nach und benutzt dieselbe Funktion wie der Server
  (D-084). Der Bot wählt nach der gewohnten Denkzeit, frühestens aber, wenn das Ergebnis da ist.
- **Rückfall:** Fehlt der Worker, scheitert er oder antwortet er 8 s lang nicht (geschätzt), rechnet die App für den Rest des
  Matches wie früher. Das nächste Match versucht es neu.
- Die Datei (58,5 kB, gepackt 20 kB) wird mit der App gespeichert, Bot-Matches laufen auch offline.
- **Messung** (VM ohne andere Läufe, 4-fach gebremste CPU, je drei Runden mit demselben Startwert und denselben Karten): Der
  längste blockierte Abschnitt je Bot-Zug sank ab Runde 2 im Mittel von 283 auf 55 ms („Schwer“) und von 525 auf 117 ms
  („Meister“), der Höchstwert von 433 auf 59 und von 769 auf 265 ms.
- In Runde 1 ist er mit und ohne Worker gleich (0,2 bis 0,7 s). Das liegt also nicht am Bot, sondern vermutlich am Start des
  Kampfbildschirms.
- Der Bot traf mit und ohne Worker dieselben Entscheidungen.

### D-110 Konto, Start und Sprache (ergänzt D-088)

- **Kein Netz beim Start:** Die App zeigt „Keine Verbindung“ mit nur einem Knopf „Erneut versuchen“ und lädt von selbst, sobald
  das Netz zurück ist. Bisher erschien „Spielen“, und ein Tipp ersetzte das alte Gastkonto durch ein neues.
- **Doppelt gesichert:** Solange auf dem Gerät eine Anmeldung gespeichert ist, legt die App kein neues Gastkonto an.
- **Wann eine Anmeldung endet:** nur wenn der Anmeldeserver sie ausdrücklich ablehnt (z. B. Konto gelöscht). Störungen,
  Überlastung oder ein falscher App-Schlüssel zählen nicht.
- **Abmelden braucht Netz.** Klappt es nicht, bleibt man angemeldet und sieht den Grund.
- **Sprache:** Beim ersten Start gilt die Sprache des Browsers (Deutsch, sonst Englisch). Umschalten geht auf dem
  Willkommensbildschirm und im Profil; die eigene Wahl geht vor.
- **Namenswahl:** „Zurück zur Anmeldung“ verwirft das noch namenlose Konto ohne Nachfrage.
- **Vor dem Einschalten von Google oder E-Mail (D-088) nachholen:** eigener Text, wenn die E-Mail schon vergeben ist, und eine
  Meldung, wenn Google die Verknüpfung nach der Weiterleitung ablehnt.

### D-111 Schutzgrenzen des Servers und wiederholbares Pack-Öffnen (ergänzt D-083, D-094, D-099)

Eine Sicherheitsprüfung hat keine kritische Lücke gefunden: Niemand kann fremde Daten lesen oder Gold, Karten, Elo und Packs
direkt ändern. Gegen Skripte und Zweitkonten gelten jetzt einfache Grenzen:

- **Kein Pack ohne Kampf:** Ein gewerteter Online-Sieg gibt erst nach einer ganzen Runde ein Pack; Elo zählt immer.
- **Dieselben zwei Spieler** bekommen für höchstens 10 gewertete Matches am Tag (UTC) Elo und Packs. Danach zählen nur
  Spielezahl und Trost-Gold. In beiden Fällen nennt der Ergebnisbildschirm den Grund.
- **Zu schnelle Bot-Siege:** Ein Bot-Match wird erst angenommen, wenn mindestens die Hälfte der Zeit vergangen ist, die die App
  zum Zeigen braucht. Eine zu frühe Meldung schließt das Match nicht; die App versucht es selbst noch einmal.
- **Aufrufe:** höchstens 240 pro Minute und Konto; die App braucht höchstens etwa 40.
- **Freundschaftsanfragen** an einen Spieler zählen getrennt (höchstens 100) und verbrauchen sein eigenes Limit nicht.
- **Pack öffnen ist wiederholbar:** Geht die Antwort verloren, zeigt ein neuer Versuch denselben Inhalt; gutgeschrieben wird nur
  einmal.
- **Bewusst nicht geändert:** Verspätete Züge bleiben erlaubt, solange niemand die abgelaufene Zeit gemeldet hat; eine Schonfrist
  träfe vor allem Spieler, die nach einer Unterbrechung zurückkommen. Keine Lock-Datei für Deno, weil nicht sicher ist, dass die
  Supabase-CLI ihr Format liest. Wer laufend neue Gastkonten anlegt und je Match eine Runde spielt, bekommt weiter Packs; das
  ist unter Freunden hinnehmbar.
- Braucht die Migration `20261224180000_limits.sql`. Reihenfolge: erst Migration, dann Function (`docs/DEPLOY.md`).

### D-112 Nachschliff an Anzeige und Texten

- **Kartentexte** beschreiben nur die Grundfähigkeit (SPEC 5.3); was ein Upgrade kann, steht nur beim Upgrade. Zwölf Upgrades
  tragen den Hinweis „wächst mit dem Kartenlevel“.
- **Kampfgeschwindigkeit** steht jetzt auch im Profil (1× oder 2×), wird im Browser gespeichert und gilt als Startwert für jedes
  Match. Der Knopf im Kampf ändert dieselbe Einstellung.
- **Startbildschirm:** Statt des Farbverlaufs liegt dort die gezeichnete Kulisse der eigenen Arena, einmal nach dem ersten Bild
  gezeichnet. Der Farbverlauf bleibt als Rückfall.
- **Kartenwerte:** Lauf-TNT zeigt die Zündreichweite 2 (D-050), der Berserker die Spanne 1,4 → 0,6 s.
- **Joker:** Ein zweiter Knopf füllt auf einmal alle fehlenden Kopien, die die Joker bezahlen.
- **Freunde-Tab:** Umschalter zwischen Freunden und Rangliste, damit die Rangliste auch bei vielen Freunden sofort da ist.
- **Kleine Handys (360 × 640):** Der Ergebnisbildschirm passt ganz auf den Schirm, Tippflächen sind mindestens 44 px hoch, und
  bei reduzierter Bewegung fehlt kein Hinweis mehr.

### D-113 Neue Grafik (ersetzt D-037, D-047 und D-072 für Figuren, Spielfelder und Effekte)

- **Herstellung:** Figuren und Spielfelder entstehen als Python-Skripte für Blender (`tools/art`), also ohne fremde Modelle und
  ohne Bild-KI. Alles lässt sich mit einem Befehl neu erzeugen (`tools/art/README.md`).
- **Größe:** Eine Figur ist im Kampf 1,45 Felder breit statt wie bisher etwa ein Feld. Erst damit erkennt man auf dem Handy das
  Gesicht. Für die Regeln zählt weiter nur die Position im Raster.
- **Ansichten:** Eigene Figuren sieht man im Kampf von schräg hinten, gegnerische von schräg vorn. Der Tod hat nur eine Ansicht.
- **Beschworenes Skelett:** aschfahle Knochen, große Hörner in Teamfarbe, grün brennende Augen. Violett war mit Rot-Grün-Schwäche
  nicht von Teamblau zu unterscheiden, und dunkle Knochen hielt die Testperson im Blindtest für den Assassinen.
- **Hauptmotiv jeder Arena** (Dorf, Schädel, Stollentor, Tempel, Drache) steht oben in der Mitte, weil dort auch auf schmalen
  Handys etwas vom Rand zu sehen ist.

### D-114 Technik der gerenderten Bilder

- **Leuchten ohne zweite Kopie:** Ein eigener Shader zeichnet dasselbe Bild normal oder additiv. Der Atlas (D-106) braucht damit
  nur noch halb so viel Platz, und es bleibt bei einem Zeichenaufruf.
- **Kampfzeit:** Laufen, Angriff und Tod folgen den Ticks des Kampfes, nur das Stehen folgt der echten Zeit. Der Tod dauert mit dem
  Ausblenden 600 ms Kampfzeit.
- **Ausholen:** Es beginnt vor dem Treffer und wird aus dem nächsten Angriffszeitpunkt und dem Ziel vorhergesagt. Kommt kein
  Angriff, geht die Figur weich zurück.
- **Lebensbalken** sitzen höchstens 16 Bogenpixel über dem Kopf; Federbusch und Flügel zählen nicht mit.
- **Speicher:** Die Bilder liegen in einem eigenen Zwischenspeicher und nicht im Vorab-Download der App. Etwa sechs Sekunden nach
  dem Menü lädt die App den Rest nach, außer im Datensparmodus. Danach geht ein Bot-Match auch ohne Netz.
- **Fehlt ein Bild,** zeigt der Kampf eine einfache Ersatzfigur und läuft weiter.
- **Leben am Rand:** Die Blender-Skripte schreiben mit, wo Schornsteine, Laternen oder Lava im Bild liegen; die App lässt genau dort
  etwas geschehen. Bei reduzierter Bewegung stehen Lichter und Wimpel still, alles andere entfällt. Im Sparmodus werden es weniger.

### D-115 Kampfeffekte

- **Treffer und Bild gehören zusammen:** Geschosse kommen genau im Bild des Trefferereignisses an, vorher 50 ms zu früh. Sie starten
  an der Waffenspitze des gezeigten Bildes.
- **Flächen** sind echte Kreise mit genau dem Radius der Engine. Eine Explosion deckt die Figuren höchstens 80 ms zu.
- **Tempo:** Teilchen, Zonen und Meteor laufen bei 2× doppelt so schnell, Schadenszahlen in Echtzeit, damit man sie lesen kann.
- **Meteor:** Der Warnkreis erscheint erst mit dem Ereignis, weil die Engine das Ziel erst dann wählt. Der Fall (240 ms) ist reine
  Anzeige.
- **Reduzierte Bewegung** halbiert die Teilchen und lässt den weißen Blitz weg.

### D-116 Neue Figuren im Stil von Tabletop-Miniaturen (ersetzt D-113 für das Aussehen der Figuren)

- **Anlass:** Andreas hat am 25.12.2026 fünf Beispielbilder realistischer Miniaturen geschickt. Die Figuren sollen cool und leicht
  bedrohlich aussehen, ohne übergroße Köpfe und Augen. Die Bilder sind fremd und liegen nicht im Repo; sie sind Vorbild für den Stil,
  keine Figur ist nachgebaut.
- **Baukasten `tools/art/hero`:** Körper mit echter Anatomie und menschlichen Proportionen (Kopf etwa ein Siebtel der Höhe) werden als
  verschmolzene Formen modelliert und wie Miniaturen bemalt (dunkle Vertiefungen, helle Kanten). Umhänge, Röcke und Haare werden
  simuliert und schwingen deshalb von selbst nach.
- **Kein Umriss mehr im Inneren der Figur,** nur noch eine dünne dunkle Linie außen. Schatten sind aufgehellt, damit dunkle Rüstung auf
  hellem Boden lesbar bleibt.
- **Bilder je Clip:** Stehen 8 bis 10, Laufen 12, Angriff 12 (Treffer in Bild 6), Tod 10. Das Stehen dauert 1,6 s statt 1,15 s, weil
  sich große Figuren ruhiger bewegen.
- **Auflösung je Figur:** Feine Stoffe, Flügel und lange Waffen brauchen mehr Speicher als die alten glatten Figuren. Bögen, die in
  ordentlicher Qualität nicht unter 150 KB passen, bekommen weniger Pixel (mindestens 76 von 100 je Figurbreite, Feld `px` in
  `units.json`), statt sie stärker zu komprimieren. Größe und Lage im Spiel ändern sich dadurch nicht. So bleiben alle Bilder zusammen
  unter 8 MB.
- **Kartenbild:** Menschen sind ab dem Oberschenkel zu sehen und laufen unten weich aus. Bei echten Proportionen wäre das Gesicht auf
  einer Karte sonst nur zehn Pixel hoch.
- **Namen:** „Bogenschützin“ und „Heilerin“ statt „Bogenschütze“ und „Heiler“ (nur die deutsche Anzeige), weil die Beispielbilder Frauen
  zeigen und Andreas sie so nennt. Die SPEC und die Kennungen bleiben.

### D-117 Orchestrale Musik aus Dateien (ändert D-100, weicht von SPEC 11 ab)

Andreas: Die Effekte gefallen, die Musik klingt zu sehr nach Arcade-Spiel; Vorbild soll epische Filmmusik sein.

- **Musik kommt jetzt aus Dateien,** die Effekte entstehen weiter im Browser und sind unverändert. Eigene Kompositionen, vorab von
  `tools/music` gespielt und gemischt: Menü (105 s), Kampf (93 s), Sieg und Niederlage (je 6 s). Alle vier tragen dasselbe Leitmotiv.
- **Klangquellen** nur gemeinfrei (CC0): VSCO 2 Community Edition und VCSL. Der Chor und der Hall sind berechnet. Keine Musik-KI. Die
  Rohsamples liegen nicht im Repo.
- **Letztes Leben:** Hat ein Spieler nur noch ein Leben, kommt eine zweite Tonspur mit Chor-Rufen, schnellen Geigen und Amboss dazu. Sie
  läuft im Takt der Kampfmusik mit. Der Zustand kommt aus der Anzeige, die Engine ist nicht beteiligt.
- **MP3 statt AAC:** Jeder Browser kann es dekodieren, auch das Chromium der Tests, das kein AAC kann.
- **Ohne Lücke:** Die Datei enthält vor und nach der Schleife je 0,25 s Überhang. Die Schleifenpunkte liegen darin, damit ist die Stille
  egal, die MP3 am Anfang einfügt.
- **Laden:** erst nach der ersten Berührung und nur das Stück, das gerade gebraucht wird. Etwa zehn Sekunden nach dem Menü holt die App den
  Rest (zusammen unter 4 MB) in einen eigenen Zwischenspeicher, außer im Datensparmodus oder bei ausgeschalteter Musik. Danach klingt
  sie auch ohne Netz. Fehlt eine Datei, bleibt es still.
- **Arbeitsspeicher:** Eine dekodierte Schleife braucht etwa 35 MB. Im Speicher bleibt nur, was gerade gespielt wird.
- **Sieg und Niederlage** folgen dem Regler für Effekte, wie bisher. Sind die Dateien nicht da, erklingt der alte kurze Jingle.
