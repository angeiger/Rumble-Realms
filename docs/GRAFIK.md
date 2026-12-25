# Rumble Realms – Grafik-Auftrag für den Coding-Agenten

Version 1.0 · Stand 24.12.2026 · Auftraggeber: Andreas

> **An den Agenten:** Lies dieses Dokument vollständig, bevor du etwas baust, danach `CLAUDE.md`, `docs/PROGRESS.md` und in `docs/SPEC.md` die Abschnitte 4.1, 5, 6.4, 10, 11 und 15. Lege dieses Dokument als `docs/GRAFIK.md` ins Repository. Es ersetzt SPEC 11 (Punkte „MVP-Grafik“ und „Später“) und die Entscheidungen D-037 und D-047. Bei anderen Widersprüchen gilt die SPEC. Annahmen hältst du in `docs/DECISIONS.md` fest. **An jedem STOPP hältst du an und wartest auf Andreas.**

---

## 1. Ziel

Das Spiel funktioniert. Es sieht aber noch nach Platzhaltern aus: flache Vektorfiguren, die als ganzes Bild wippen und umkippen, auf einem einfachen Schachbrett. Neu entstehen:

1. **Alle 20 Figuren**, in beiden Teamfarben, von vorn und von hinten
2. **Alle Animationen** mit echten Körperbewegungen: Stehen, Laufen, Angriff, Spezialfähigkeit, Tod
3. **Alle 5 Spielfelder** mit Boden, Mittellinie, Rand und leichter Umgebungsbewegung
4. **Alle Kampfeffekte**, passend zum neuen Stil

Alles wird neu gestaltet. Die alten Zeichnungen in `figures.ts` und `backdropDecor.ts` sind keine Vorlage, nur ihre Aufgabe im Spiel bleibt.

**Nicht Teil des Auftrags:** Spielregeln, Kartenwerte, Server, Ton, Menü-Layout, Logo, Texte. Im Menü ändern sich nur die Figurenbilder, die Kartenrahmen bleiben.

---

## 2. Feste Grenzen

1. **Nicht ändern:** `packages/engine`, `packages/shared`, `supabase/`. Die Darstellung liest den Kampfzustand und verändert ihn nie (SPEC 6.4). Brauchst du eine Angabe, die die Engine nicht liefert, leite sie in der Darstellung her oder frag Andreas.
2. **Branch:** Prüfe zuerst, ob `m7-abschluss` schon in `main` gemergt ist. Wenn ja, zweige `m8-grafik` von `main` ab, sonst von `origin/m7-abschluss`. Arbeite in einem eigenen Worktree. Den Worktree `m6` nicht anfassen, dort testet Andreas. Nichts selbst mergen.
3. **Eigenständige Gestaltung:** keine Figuren, Felder, Logos oder Namen aus anderen Spielen, auch keine erkennbar angelehnten (z. B. Clash Royale). Keine fremden Modelle, Texturen oder Assetpakete.
4. **Kosten:** nur Andreas' Claude-Abo. Keine kostenpflichtigen Dienste, keine API-Schlüssel, keine Bild-KI.
5. **Öffentliches Repo:** keine Secrets, keine privaten Pfade oder Namen in Dateien.
6. **Barrierefreiheit bleibt:** Teamring mit Symbol je Team, Verhalten bei `prefers-reduced-motion`, automatischer Sparmodus (`quality.ts`).

---

## 3. Verfahren: 3D-Modelle, vorab als Sprites gerendert

Die Figuren werden **als 3D-Modelle per Python-Skript in Blender gebaut, animiert und als Einzelbilder gerendert**. Das Spiel zeigt nur die fertigen 2D-Bilder. Licht, Schatten, Material und Rückansicht stimmen dadurch immer zusammen, und jede Bewegung lässt sich über das Modell steuern.

**Geprüft am 24.12.2026** auf einem Linux-Rechner mit 2 Kernen, ohne Grafikkarte: Das Paket `bpy` 5.3.1 aus PyPI braucht Python 3.13, belegt installiert rund 1 GB und lief ohne Bildschirm. Ein Bild mit 170 × 170 Pixeln dauerte mit Cycles (24 Samples) etwa 1 Sekunde, der Arbeitsspeicher lag in der Spitze bei 350 MB. Alle Figuren zusammen sind damit eine Sache von rund einer bis wenigen Stunden Rechenzeit.

**Einrichtung**

- Eigene Python-Umgebung **außerhalb** des Repos (z. B. `~/tools/blender-venv`), Version festschreiben. Fehlt Python 3.13, über `uv` installieren.
- `bpy` kommt nicht in `package.json` und nicht in die CI. Die CI prüft nur die fertigen Bilder.
- Skripte liegen in `tools/art/`. Kopfzeile dort: `SPDX-License-Identifier: GPL-3.0-or-later`, weil Blender für veröffentlichte Skripte mit `bpy` eine GPL-verträgliche Lizenz verlangt. Die gerenderten Bilder betrifft das nicht.
- Ein Befehl baut alles, einer nur eine Figur, z. B. `python tools/art/build.py --unit knight --preview`.
- Schwere Läufe wie im Projekt üblich über `flock /tmp/rr-heavy.lock`.

**Bekannte Falle bei der Kontur:** Die Kontur entsteht als umgestülpte Hülle (Solidify-Modifier mit umgedrehten Normalen, Rückseiten durchsichtig). Diese Hülle muss für alle Strahlen außer Kamerastrahlen durchsichtig sein (Light Path → Is Camera Ray). Sonst schirmt sie das Licht ab, und die Figur wird fast schwarz. Offene Flächen wie Umhänge brauchen Dicke, sonst fehlt ihnen die Kontur.

**Gemeinsame Bausteine statt 20 Einzellösungen:** Materialien, Kontur, Licht, Kamera, Körper-Rig, Hände, Füße, Augen und Render-Ablauf gibt es genau einmal. Jede Figur ist eine eigene Datei, die diese Bausteine nutzt.

---

## 4. Stil

> **Seit M9 (25.12.2026, Entscheidung D-116) gilt für die Figuren ein neues Leitbild.** Andreas hat Beispielbilder realistischer
> Tabletop-Miniaturen geschickt: düster, detailreich, cool, gern leicht bedrohlich, keine übergroßen Köpfe und Augen. Verbindlich ist jetzt
> `tools/art/GUIDE.md`. Aus diesem Abschnitt gelten für Figuren nur noch Licht, Material, Teamfarbe und die Regel zur Größe; das alte
> Leitbild, die Proportionen, die Augen und die Spalte „Gestaltung“ in Abschnitt 5 gelten nicht mehr. Für Spielfelder und Effekte
> bleibt alles, wie es ist.

**Leitbild:** hochwertige Sammelfiguren aus einer verspielten Fantasywelt. Rund, plastisch, warm beleuchtet, mit Charakter und etwas Humor.

| Merkmal      | Vorgabe                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Proportionen | gedrungen, großer Kopf (40–50 % der Höhe), große Hände, Füße und Waffen                                                   |
| Form         | eine klare Hauptform je Figur; keine dünnen Teile, die in Spielgröße verschwinden                                         |
| Kontur       | dunkles Blauviolett, außen kräftig, innen dünner; in Spielgröße etwa 2 Pixel                                              |
| Licht        | warmes Hauptlicht von links oben, kühles Randlicht von hinten rechts, weiche Schatten; für alle Figuren und Felder gleich |
| Material     | deutlich verschieden: Metall glänzt, Stoff ist matt, Knochen wächsern, Kristall und Magie leuchten                        |
| Details      | Nieten, Nähte, Schnallen, Kratzer, Stickereien – sichtbar auf der Karte, im Kampf nie störend                             |
| Gesicht      | große, ausdrucksstarke Augen; Mimik passt zur Figur                                                                       |
| Teamfarbe    | Blau `#3b78f0` oder Orange-Rot `#ff6a2b` auf 25–40 % der sichtbaren Fläche, **auch von hinten**                           |
| Farben       | je Figur 3 Hauptfarben plus ein Akzent; Werte aus `palette.ts` als Ausgangspunkt                                          |

**Größe ist die wichtigste Bedingung.** Auf einem 412 Pixel breiten Handy ist ein Feld rund 33 CSS-Pixel breit. Eine Figur ist 1,3 Felder breit und wird mit höchstens doppelter Auflösung gezeichnet, also **etwa 85 echte Pixel**. Entwirf zuerst die Silhouette in dieser Größe, dann die Details. In der Stilprobe darfst du für `FIGURE_CELLS` auch 1,4 und 1,5 zeigen.

**Kamera:** Orthogonal, für alle Figuren gleich, Startwert 35° von oben. Das Feld bleibt ein quadratisches Raster von oben.

---

## 5. Figuren

Jede Figur braucht eine Vorderansicht (leicht gedreht) und eine Rückansicht (leicht gedreht). Links und rechts entstehen durch Spiegeln. Die eigenen Einheiten laufen nach oben und zeigen meist den Rücken: **Die Rückansicht muss genauso gut erkennbar sein wie die Vorderansicht.**

| ID                  | Figur                | Gestaltung                                                               | Von hinten erkennbar an               | Bewegung mit Charakter                                                      |
| ------------------- | -------------------- | ------------------------------------------------------------------------ | ------------------------------------- | --------------------------------------------------------------------------- |
| `archer`            | Bogenschütze         | flinker Waldläufer, spitze Kapuze, großer geschwungener Bogen            | Köcher mit bunten Federn              | spannt sichtbar, Sehne schnellt, Kapuze wippt nach                          |
| `knight`            | Ritter               | kugeliger Topfhelm mit Federbusch, Rundschild, Breitschwert              | Umhang und Federbusch                 | schwerer Gang; holt über die Schulter aus, Schlag mit Körpergewicht         |
| `tnt`               | Lauf-TNT             | wütendes Pulverfass mit Eisenringen und kurzen Beinen                    | brennende Lunte, aufgemalte Flamme    | rennt mit rudernden Armen; bei Zündung bläht es sich auf                    |
| `skeleton`          | Skelett              | freches Skelett mit übergroßem Schädel und Knochenkeule                  | Rippen, Wirbelsäule, zerrissenes Tuch | klappert und schlenkert; zerfällt beim Tod in Knochen                       |
| `healer`            | Heiler               | rundlicher Mönch, weite Robe, Stab mit leuchtender Blüte                 | gesticktes Blütenzeichen              | hebt den Stab, Licht steigt auf                                             |
| `musketeer`         | Musketier            | stolzer Schnauzbart, breiter Federhut, überlange Muskete                 | Hut, Feder, Pulverhörner              | zielt ruhig, starker Rückstoß, Rauch, lädt nach                             |
| `bat`               | Fledermaus           | pelzige Kugel, riesige Ohren, Reißzähne                                  | Flügelform und Ohren                  | kräftiger Flügelschlag, beißt im Sturzflug                                  |
| `assassin`          | Assassine            | schlanke Gestalt, tief gezogene Kapuze, glühende Augen, zwei Krummdolche | langer Schal, gekreuzte Scheiden      | geduckter Lauf; vor dem Sprung sammeln sich Schatten                        |
| `berserker`         | Berserker            | bulliger Nordmann, Zottelbart, Hörnerhelm, Doppelaxt                     | Fellumhang, Zopf                      | Axtschwünge aus der Hüfte; wird mit sinkenden Lebenspunkten sichtbar wilder |
| `shroomling`        | Pilzling             | kleiner Pilz mit riesigem Hut, mürrisches Gesicht                        | Hut mit Punkten                       | hüpft und federt, Kopfstoß mit dem Hut                                      |
| `pyromancer`        | Pyromantin           | freche Feuerhexe, Haare wie Flammen, Zauberhut mit Krempe                | Flammenhaar                           | Feuerball wächst zwischen den Händen, dann Wurf                             |
| `necromancer`       | Nekromant            | hagerer Totenbeschwörer, hoher Kragen, Schädelstab, grünes Leuchten      | Kragen, zerfetzter Mantelsaum         | schwebender Gang; Stab in den Boden, Runen leuchten                         |
| `beetle`            | Bombardierkäfer      | gepanzerter Käfer, schillernder Panzer, Mörserrohr auf dem Rücken        | Panzer mit Teamzeichen                | sechs Beine laufen versetzt; stemmt sich ein, Rückstoß, Dampf               |
| `golem`             | Steingolem           | wuchtige Felsbrocken, Moos, leuchtende Risse, riesige Fäuste             | Rückenfels mit Kristallen             | langsam, jeder Schritt staubt; Schlag mit beiden Fäusten                    |
| `frost_shaman`      | Frostschamane        | kleiner Schamane im dicken Pelz, Geweih, Eiskristallstab                 | Pelz mit Eiszapfen, Geweih            | Kristall lädt sich auf, Eisstrahl                                           |
| `whelp`             | Drachenjunges        | tollpatschiger kleiner Drache, zu große Pfoten, kleine Flügel            | Rückenstacheln, Schwanz               | flattert angestrengt, bläst die Backen auf, spuckt Feuer                    |
| `zombie`            | Zombie               | dasselbe Skelett mit moosigem Fleisch, ein Auge hängt                    | Moosflecken, Knochen am Rücken        | richtet sich aus dem Boden auf, schlurft                                    |
| `ghost`             | Geist                | geisterhafte Form des Nekromanten, halb durchsichtig                     | auslaufender Nebelschweif             | gleitet und wabert, Kleidung löst sich auf                                  |
| `mini_golem`        | Mini-Golem           | Bruchstück des Steingolems, niedlich-wütend                              | ein Kristall                          | hoppelt, wirft sich nach vorn                                               |
| `summoned_skeleton` | Beschworenes Skelett | violette Knochen, grüne Augen, kurzer Dolch, schmächtiger als `skeleton` | violettes Leuchten der Wirbelsäule    | ruckartig, wie an Fäden gezogen                                             |

**Sonderzustände, die weiter funktionieren müssen:** Champion (größer, Krone, goldener Ring), Riesenpilz, Tochter-TNT, wachsendes Drachenjunges, alle Statusanzeigen (Brand, Gift, Frost, Betäubung, Schild usw.) aus `unitLook.ts` und `statusOverlay.ts`. Krone, Lebensbalken und Statusanzeigen sitzen an festen Ankerpunkten, die jede Figur mitliefert: Boden, Kopf, Mitte, Waffenspitze.

---

## 6. Animationen

| Clip    | Bilder (Richtwert) | Ansichten       | Regeln                                                                                         |
| ------- | ------------------ | --------------- | ---------------------------------------------------------------------------------------------- |
| Stehen  | 6                  | beide           | nahtlose Schleife: Atmen, Blinzeln, Stoff bewegt sich                                          |
| Laufen  | 8                  | beide           | nahtlose Schleife, an die zurückgelegte Strecke gekoppelt, damit Füße nicht rutschen           |
| Angriff | 8                  | beide           | Ausholen → Treffer → Nachschwingen; das Trefferbild ist markiert                               |
| Spezial | bis 10             | beide, wo nötig | Sprungaufladung (`assassin`), Lunte (`tnt`), Beschwörung (`necromancer`), Aufstehen (`zombie`) |
| Tod     | 8                  | eine reicht     | je Figur eigen, höchstens 600 ms; danach verschwindet die Figur                                |

**Handwerk:** jede Hauptaktion mit Ausholen, Überschwingen und Auspendeln. Haare, Umhänge und Federn kommen verzögert nach. Kräftiges Stauchen und Strecken, aber gleiches Volumen. Klare Posen statt gleichmäßiger Bewegung.

**Zeitlogik**

- Die Engine meldet `attack`, `shot`, `lob` und `heal` erst **im Moment des Treffers bzw. Abschusses**. Das Ausholen muss vorher beginnen. Leite es aus `nextAttackTick`, `targetId` und der Reichweite her. Kommt der Angriff doch nicht, blende weich zurück. Kommt er ohne Vorwarnung (erster Schlag nach dem Anlaufen), starte direkt am Trefferbild.
- Geschosse starten an der Waffenspitze, zur Flugzeit aus dem Kampfzustand.
- Angriffsclips passen in höchstens 80 % des aktuellen Angriffsintervalls. Der Berserker erreicht 0,6 s, Trommel und Verlangsamung ändern das Intervall zusätzlich.
- Angriff, Laufen und Spezial richten sich nach der **Kampfzeit** (Tick plus Zwischenwert). Bei 2× laufen sie also doppelt so schnell. Die heutige Animationsuhr läuft in Echtzeit weiter und eignet sich nur für das Stehen.
- Blickrichtung aus Laufrichtung oder Ziel, in Sicht des lokalen Spielers. Kleine Richtungswechsel lösen kein Hin- und Herflackern aus. Im Draft schauen alle zum Spieler, beim Countdown drehen sie sich zum Gegner.
- Eingefroren oder betäubt: Bild hält an. Reduzierte Bewegung: ruhigere Clips ohne Wackeln und Blitzen.
- Einheiten derselben Art starten versetzt, damit sie nicht im Gleichschritt laufen.

---

## 7. Spielfelder

Das Raster bleibt **12 × 24 quadratische Felder**. Eigene Hälfte immer unten.

| Arena             | Boden                                                         | Mittellinie                            | Rand                                                   | Leichte Bewegung                         |
| ----------------- | ------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------ | ---------------------------------------- |
| 1 Grünwiesen-Dorf | saftiges Gras mit Trampelpfaden, Klee, einzelnen Steinplatten | Bach mit flachen Trittsteinen          | Fachwerkhäuser, Holzzaun, Marktstände, Obstbäume       | Wimpel, Rauch, Schmetterlinge            |
| 2 Knochensumpf    | feuchte Erde, Moos, halb versunkene Platten                   | morscher Bohlenweg über dunklem Wasser | Riesenknochen, knorrige Weiden, Leuchtpilze            | Blasen, Nebel, Glühwürmchen              |
| 3 Goblin-Minen    | behauener Fels mit Metallnieten                               | Lorengleis                             | Stützbalken, Kristalladern, Laternen, Loren voller Erz | flackernde Laternen, funkelnde Kristalle |
| 4 Frostgipfel     | festgetretener Schnee über Runenplatten                       | zugefrorener Fluss mit Rissen          | Eiszacken, verschneite Tannen, Bergtempel              | Schneeflocken, Nordlicht                 |
| 5 Drachenhort     | dunkle Basaltplatten mit Ornamenten                           | Lavaspalte                             | Goldberge, Drachenskelett, Säulenreste                 | Lavaglühen, Funken                       |

- **Der Boden bleibt ruhig.** Figuren sind immer das Auffälligste. Innerhalb des Feldes keine hohen Gegenstände, keine harten Kontraste, kein Blau oder Orange-Rot in Teamstärke.
- Felder erkennt man am Material (Platten, Grasbüschel, Fugen), nicht an einem aufdringlichen Schachbrett.
- Eigene und gegnerische Hälfte unterscheiden sich weiter leicht im Ton.
- Rand mit Tiefe, Licht und Schatten. Schatten von Randobjekten dürfen das Feld leicht streifen, aber keine Einheit verdecken.
- **Umsetzung:** pro Arena eine in Blender gerenderte Platte, deren innere 12 × 24 Felder pixelgenau zum Raster passen. Richtwert 72 Pixel pro Feld und genug Rand für 20 × 34 Felder; die App schneidet mittig zu. Für breitere Fenster ein sauberer Auslauf in die Canvas-Farbe.
- Prüfe 360 × 640, 412 × 915 und 430 × 932 sowie ein breites Desktop-Fenster. Kopfzeile und Kartenleiste liegen über dem Bild (`EdgeInsets` in `layout.ts`).
- Der Startbildschirm nutzt dieselbe Kulisse (`titleBackdrop.ts`).

---

## 8. Kampfeffekte

Neu gestalten, gleiche Ereignisse wie heute (`effects.ts`, `textures.ts`): Pfeil, Kugel, Magiegeschosse, Käfergranate, Heilstrahl, Explosion, Meteor, Säure, Sporen, Feuerkegel, Frost, Beschwörung, Schattensprung, Staub, Treffer, Schadenszahlen, Rauch zu Rundenbeginn.

- Gemalte, comicartige Formen mit wenigen klaren Farbstufen, keine weichen Farbkleckse
- Reihenfolge jedes Effekts: heller Kern, Form, Auslaufen. Schnell rein, langsamer raus.
- Radien zeigen genau den Wirkungsbereich der Engine.
- In einer großen Schlacht müssen Figuren und Teamfarben sichtbar bleiben.

---

## 9. Technische Einbindung

**Heute:** `SpriteAtlas` (`atlas.ts`) zeichnet alle Figuren, Ringe, Effekte und Ziffern in **eine** Textur, dadurch reicht für alles Bewegliche ein Zeichenaufruf (D-106). Jedes Bild liegt doppelt im Atlas, die zweite Kopie dient additivem Leuchten. `UnitViews` bewegt je Einheit ein einzelnes Bild.

**Neu**

- Rendern → zuschneiden → Bogen je Figur und Team (`apps/web/public/assets/units/<id>/`) plus JSON mit Bildausschnitten, Ankerpunkten, Clips und Trefferbild. Format WebP mit Transparenz.
- **Pro Match nur laden, was vorkommt:** die Karten beider Decks plus abgeleitete Figuren (Zombie, Geist, Mini-Golem, beschworenes Skelett). Rechnung: rund 80 Bilder zu etwa 6400 Pixeln je Figur, bis zu 12 Figuren, mit zweiter Kopie rund 12 Mio. Pixel. Das passt knapp in 4096 × 4096. Diese Größe ist die Obergrenze. Reicht sie nicht, spare zuerst Bilder der Rückansicht oder die zweite Kopie der Figuren.
- Weiterhin **ein Atlas, ein Zeichenaufruf** für alles Bewegliche. Umgebungsbewegung läuft über denselben Weg.
- Animationslogik als reine, getestete Funktionen ohne Pixi (wie `motion.ts` und `unitLook.ts`): Zustand rein, Clip und Bild raus. Keine Speicheranforderung pro Einheit und Bild.
- Laden vor Rundenbeginn. Fehlt ein Bild oder scheitert das Laden, zeigt das Spiel eine einfache Ersatzfigur und läuft weiter.
- **Zwischenspeicher:** Dateien unter `/assets` haben keine Prüfsumme im Namen (D-014), also Version oder Prüfsumme in den Dateinamen aufnehmen. `globPatterns` in `vite.config.ts` kennt noch kein `webp`. Workbox lässt beim Vorab-Speichern außerdem große Dateien aus (Standardgrenze 2 MiB). Sinnvoll ist Laden bei Bedarf mit dauerhaftem Zwischenspeicher. Bot-Kämpfe müssen danach auch ohne Netz funktionieren.
- **Kartenbilder:** eigenes großes Porträt je Figur und Team (512 Pixel), ersetzt das Zeichnen in `figureImages.ts`. Schönere Pose als im Kampf, gleiche Figur.
- Bis zur Abnahme schaltet `?art=alt` in der Entwicklung auf die alten Bilder zurück. Alter Zeichencode fliegt erst in Phase 6 raus.

**Grenzwerte**

| Größe                                                                      | Grenze              |
| -------------------------------------------------------------------------- | ------------------- |
| Alle neuen Bilddateien zusammen                                            | 8 MB                |
| Bogen je Figur und Team                                                    | 200 KB              |
| Zusätzlicher Download bis zum Startbildschirm                              | 400 KB              |
| Rechenzeit pro Bild bei 100 Einheiten (`perf-render.mjs`, 4-fach gebremst) | 6 ms (heute 3,8 ms) |
| Zeichenaufrufe                                                             | höchstens 3         |

Rohbilder und Zwischenstände nicht committen. Fertige Bögen erst committen, wenn du mit ihnen zufrieden bist, sonst wächst das Repo unnötig.

---

## 10. Qualitätsschleife (Pflicht)

Ein Skript, das fehlerfrei läuft, sagt nichts über das Aussehen. **Sieh dir jedes Ergebnis als Bild an.**

**Pro Figur**

1. Kontaktbogen rendern: beide Teams, beide Ansichten, alle Clips als Bildreihe, dazu Spielgröße (85 Pixel) auf allen fünf Böden und die Kartengröße.
2. Bild öffnen und schriftlich kritisieren: Silhouette, Lesbarkeit, Teamfarbe, Material, Ausdruck, Posen, Durchdringungen, Lücken in der Kontur, Rauschen.
3. Überarbeiten. **Mindestens zwei Runden**, auch wenn die erste gut wirkt.

**Blindtest:** Ein frischer Subagent ohne Vorwissen bekommt nur die Bilder in Spielgröße auf Arenaboden und nennt Figur und Team. Verwechslungen heißen: überarbeiten. Prüfe auch, ob sich `skeleton`, `zombie` und `summoned_skeleton` sowie `golem` und `mini_golem` klar unterscheiden.

**Farbenblindheit:** Eigene und gegnerische Figuren mit simulierter Rot-Grün-Schwäche prüfen.

**Bewegung:** Clips auch im laufenden Kampf aufnehmen und Bild für Bild durchsehen, bei 1× und 2×. Achte auf rutschende Füße, Sprünge zwischen Clips und Treffer, die nicht zum Schaden passen.

---

## 11. Ablauf

Die Rollen aus `CLAUDE.md` gelten. Entwurf, Stil und Kritik macht die Hauptsitzung selbst, damit alles aus einer Hand kommt. Subagenten übernehmen Einbindung, Tests und ab Phase 3 einzelne Figuren nach fertigem Muster. Höchstens zwei gleichzeitige Render- oder Browserläufe. Nach jeder fertigen Figur committen und `docs/PROGRESS.md` aktualisieren, damit eine neue Sitzung nahtlos weitermachen kann.

**Phase 0 – Vorbereitung:** Branch, Worktree, Blender-Umgebung, Testbild. Bestand prüfen und Abweichungen von diesem Dokument melden.

**Phase 1 – Stilprobe:** `knight`, `archer` und `bat` in beiden Teams und Ansichten mit Laufen, Angriff und Tod, dazu Arena 1 und die Effekte Pfeil und Treffer. Schon im echten Spiel eingebunden, übrige Figuren bleiben alt.
→ **STOPP 1:** Andreas bekommt Kontaktbögen, Screenshots, eine kurze Aufnahme aus dem Kampf und höchstens drei konkrete Fragen (z. B. Figurengröße, Konturstärke). Erst nach seinem Ja geht es weiter.

**Phase 2 – Technik fertigstellen:** Atlas, Laden, Zwischenspeicher, Animationslogik mit Tests, Kartenbilder, Leistungsmessung.

**Phase 3 – Alle Figuren**, in vier Paketen:

1. `skeleton`, `zombie`, `summoned_skeleton`, `tnt`, `healer`
2. `musketeer`, `assassin`, `berserker`, `shroomling`
3. `pyromancer`, `necromancer`, `ghost`, `frost_shaman`
4. `beetle`, `golem`, `mini_golem`, `whelp`

→ **STOPP 2:** Gesamtbogen aller Figuren nebeneinander, gleicher Maßstab.

**Phase 4 – Arenen 2 bis 5.**

**Phase 5 – Effekte.**
→ **STOPP 3:** Screenshots aller Arenen mit kleiner und großer Schlacht, Aufnahmen aus dem Kampf.

**Phase 6 – Abschluss:** alten Zeichencode entfernen, SPEC 11 und `DECISIONS.md` aktualisieren, Leistung messen, alle Prüfungen, Pull Request mit Testliste für das Handy.

---

## 12. Fertig heißt

- [ ] 20 Figuren, beide Teams, beide Ansichten, alle Clips; keine alte Zeichnung mehr im Spiel
- [ ] 5 Arenen, auf allen genannten Bildschirmgrößen geprüft
- [ ] Alle Effekte neu, alle Sonderzustände aus Abschnitt 5 sichtbar richtig
- [ ] Blindtest bestanden, Farbenblindheit geprüft
- [ ] Trefferbild und Schaden fallen zusammen, bei 1× und 2×
- [ ] Grenzwerte aus Abschnitt 9 gemessen und im Pull Request genannt
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e` grün; Engine, Shared und Supabase ohne Änderung (`git diff --stat`)
- [ ] Kampf gegen Bot ohne Netz spielbar, nachdem die App einmal vollständig geladen wurde
- [ ] Offen gesagt, was nur auf einem echten Handy prüfbar ist: Bildrate, Schärfe, Farben, Ladezeit

**Berichte** kurz und auf Deutsch: was fertig ist, Bilder, Messwerte, was offen ist. Schwächen nennst du selbst, bevor Andreas sie findet.
