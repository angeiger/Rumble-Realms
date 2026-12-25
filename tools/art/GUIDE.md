# Figuren bauen: Anleitung und Stil

Die Figuren sind 3D-Miniaturen aus Python-Skripten (`figures/<id>.py`), gebaut mit dem Baukasten `hero/`. Das Spiel lädt nur die
fertigen Bilder. Maßstab für Qualität und Machart ist `figures/knight.py`.

## Stil (Vorgabe von Andreas, 25.12.2026)

- **Wie hochwertige Tabletop-Miniaturen**, düstere Fantasy: echte Körperproportionen (rund sieben Kopflängen), sichtbare Anatomie,
  Rüstung mit Zierrändern, Leder, Stoffbahnen, zerfetzte Säume, Waffen mit Form. **Cool und gern leicht bedrohlich.**
- **Verboten:** übergroße Köpfe, Kulleraugen, niedliche oder kugelige Formen, Comic-Kontur.
- Gesichter liegen gern im Schatten von Kapuze, Helm oder Hut. Leuchtende Augen, Runen und Magie als Akzent, sparsam.
- **Erkennbar in Spielgröße** (ein Mensch ist etwa 110 Pixel hoch): klare Silhouette, große Formen vor Details, starke Hell-Dunkel-
  Gruppen. Waffen, Hände und Zierränder 1,3- bis 1,5-mal so kräftig wie in echt. Dünnes verschwindet.
- **Teamfarbe** (`team`, `team_dark`, `team_light`) auf 25 bis 40 % der sichtbaren Fläche, **von vorn und von hinten** (Umhang, Kapuze,
  Waffenrock, Schärpe, Zeichnung). Der Rest bleibt entsättigt: Stahl, Leder, Knochen, dunkler Stoff. Nichts anderes darf blau oder
  orange-rot wirken. Gold und Bronze nur als schmale Ränder.
- Jede Figur braucht eine eigene Silhouette und Haltung; keine zwei dürfen verwechselbar sein.
- Eigene Gestaltung, keine Figuren aus anderen Spielen oder Filmen.

## Der Baukasten

Einheiten: Mensch 2,0 hoch, Blick nach -Y, rechte Hand bei -X, oben +Z. Alles wird in der Ruhepose (Arme seitlich abgespreizt)
modelliert und folgt dann den Knochen.

| Datei            | Inhalt                                                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hero/sdf.py`    | Formen als Distanzfelder: `ell`, `cap`, `chain`, `box`, `prism`, `lathe`, `torus` …; `.u(b, k=)` verschmilzt weich, `.cut`, `.both`, `.grow`, `.disp(fn)`, `noise`, `cells`, `step`         |
| `hero/body.py`   | `Body(muscle, shoulders, fem, belly, height, …)`: Mensch mit Muskeln, `head(...)`, `hand(side, shape)`, `eyes()`; Felder für Kleidung: `b.of("chest", "spine")`, `b.trunk`, `b.leg_of("L")` |
| `hero/armor.py`  | `piece` (Platte aus dem Körper geschnitten, mit Rand), `along`, `lames`, `lines` + `spiral` (Ornamente), `pauldron`, `blade`, `scales`, `fur`                                               |
| `hero/dress.py`  | `Hood`, `cape`, `robe`, `strip` (Waffenrock), `hug` (Stoff auf Rüstung legen), `hair`, `scalp`, `beard`                                                                                     |
| `hero/cloth.py`  | Stoff- und Strähnensimulation; `pleats`, `torn` (Fetzensaum), `holes`                                                                                                                       |
| `hero/paint.py`  | Bemalung: Farbe je Punkt, Kantenlichter, dunkle Vertiefungen, Zierflächen über `over=[(Region, Farbe)]`; Farbnamen in `PAINTS`, sonst `"#rrggbb:kind[:glow]"`                               |
| `hero/rig.py`    | Knochen und Posen. Hände und Füße werden gesetzt, Ellenbogen und Knie folgen. Kanäle und Ruhewerte: `REST`                                                                                  |
| `hero/motion.py` | `Track` (Schlüsselposen auf Bildnummern), `walk` (Gang mit Charakter), `breathe`, `add`, `mix`                                                                                              |
| `hero/figure.py` | `Figure`: `add`, `weapon`, `drape`, `locks`, `solid` (Stoff prallt ab), `Clip`, `idle`                                                                                                      |

Wissenswertes:

- **Waffen** haben den Griff im Ursprung, Spitze +Z, Schneide +X. `aimR` ist die Richtung der Waffe (Daumen), `edgeR` die der Schneide.
  Beide Kameras stehen auf der rechten Seite der Figur: Eine Klinge, deren Schneide nach vorn (-Y) zeigt, ist breit zu sehen.
  Zweihändig: `handLspace=(2,)`, dann ist `handL` ein Punkt in Waffenkoordinaten.
- `handL`/`handR` sind Orte im Raum des Brustkorbs (Ruhekoordinaten), `handRspace=(1,)` = im Raum der ganzen Figur.
- Kreaturen ohne menschlichen Körper: eigenes `Rig` mit `bone(...)` und `solve(pose)` (dort `fk` und `two_bone`), Gewichte mit
  `ring_weights`, Kollision über `self.caps` und `self.solid`.
- Stoff: Ränder festhalten über `hold`, Rüstung als `self.solid(feld, knochen)` anmelden, sonst schneidet der Stoff hindurch.
- `res` ist die Kantenlänge des Netzes: 0,012 grob, 0,007 bis 0,008 für Rüstung mit Zierrand, 0,005 fürs Gesicht. Eine Figur soll
  höchstens rund 250 000 Punkte haben.
- Zeile `    # ---- movement` in der Figurendatei: Alles darüber ist Form (wird zwischengespeichert), alles darunter Bewegung. Attribute,
  die `clips()` braucht, müssen einfache Werte sein.

## Clips

| Clip      | Bilder | Sekunden    | Ansichten    | Hinweise                                                                                     |
| --------- | ------ | ----------- | ------------ | -------------------------------------------------------------------------------------------- |
| `idle`    | 8      | 1,6         | vorn, hinten | Schleife. Flieger: 10 Bilder, Flügelschlag 0,56 s                                            |
| `walk`    | 12     | 0,7 bis 1,1 | vorn, hinten | Schleife. `self.CELL_WAY` = `stride / duty` (Weg am Boden je Runde), sonst rutschen die Füße |
| `attack`  | 12     | 0,7         | vorn, hinten | `HIT` = Bild des Treffers (6). Bild -1 und Bild 12 sind die Ruhepose                         |
| `special` | 10–12  | je nach     | vorn, hinten | nur wo unten verlangt                                                                        |
| `death`   | 10     | 0,55        | nur vorn     | eigener Charakter; am Ende liegt alles still am Boden                                        |

**Tempo des Laufs:** Im Spiel dauert eine Runde `CELL_WAY * SCALE * 0,63 / Tempo` Sekunden (Tempo in Feldern je Sekunde). Ziel sind 0,6 bis
0,9 s bei Gehern und mindestens 0,45 s bei Läufern. Schnelle Figuren brauchen also große Schritte mit Flugphase (z. B. `stride=0.8,
duty=0.4`: `CELL_WAY` 2,0). Nimm diese Dauer auch als `seconds` des Clips, dann schwingt der Stoff richtig.

Gute Bewegung: Ausholen (Bild 2 bis 4) mit Gegenbewegung, schneller Schlag, Trefferbild mit klarer Pose, Nachschwung, Rückkehr. Kraft
kommt aus Hüfte und Beinen, Kopf und Waffe kommen etwas später (`lag`). Der ganze Körper bewegt sich, nie nur der Arm. Gewicht:
schwere Figuren langsam ausholen und tief landen, leichte federn. `TIP` ist der Punkt, an dem Geschosse und Strahlen starten.

Rahmen: Ein Bild ist 4 × 4 Einheiten groß, der Boden liegt 1,12 Einheiten über dem unteren Rand. Nichts darf abgeschnitten sein.

## Ansehen

    PY=~/tools/blender-venv/bin/python
    $PY tools/art/look.py knight                                  # Karte, vorn, hinten, Spielgröße
    $PY tools/art/look.py knight --zoom head|chest|feet            # Details der Karte
    $PY tools/art/look.py knight --strip attack walk --samples 6   # ganze Clips
    $PY tools/art/look.py knight --poses attack:6 attack:6:back --out datei.png

Der Befehl druckt den Pfad des Bildes. Ohne Blick auf das Bild ist nichts fertig.

## Lehren aus der Endabnahme des Ritters

- **Kopf klein halten:** Kapuze, Haar und Helm zusammen höchstens ein Fünftel der Höhe der Figur. Kapuzen offen genug, dass man im Bild
  von 100 Pixeln noch ein Gesicht (oder glühende Augen) sieht: `Hood(size=0.95, width=0.088, depth=0.022, mantle=0.55)`.
- **Klingen zeigen ihre Fläche:** `edgeR` quer zur Kamera, für eine aufrechte Klinge `(0.64, 0, 0.38)`. Diese Richtung passt vorn und
  hinten. Nach dem Treffer schwingt die Waffe zur Seite aus, nicht auf die Kamera zu, sonst verschwindet sie.
- **Haltung aufrecht und breit**, außer die Figur soll kauern. Umhänge auch im Stand seitlich anwehen (`idle(B, wind=(0.55, 1.5, 0.1))`),
  sonst sind sie von vorn kaum zu sehen.
- **Tod:** `seconds` des Clips etwa 1,15, dann hat der Stoff Zeit zu fallen (das Spiel spielt ihn ohnehin in fester Zeit ab).
- **Schultern:** `armor.spaulder` fällt vom Hals über die Schulter ab; `pauldron` nur für hoch stehende Platten.
- **Kartenbild:** Menschen vom Oberschenkel aufwärts (Voreinstellung `stage.PORTRAIT`, unten läuft das Bild weich aus), damit man das
  Gesicht auf 84 Pixeln erkennt. Oben und an den Seiten darf nichts abgeschnitten sein. Kreaturen ganz zeigen (eigenes `PORTRAIT`).

## Arbeitsweise je Figur

1. Vorlagenbild ansehen (falls genannt), `figures/knight.py` lesen, dann in Spielgröße denken: Welche Silhouette, welche drei großen
   Farbflächen, welche Haltung?
2. Form bauen und bemalen, `look.py <id>` ansehen, schriftlich kritisieren (Proportionen, Silhouette, Teamfarbe vorn **und** hinten,
   Material, Bedrohlichkeit, Durchdringungen, Löcher, Ausfransungen), verbessern. **Mindestens drei echte Runden**, auch `--zoom`.
3. Clips bauen, jeden als `--strip` ansehen: Lesbarkeit der Posen, Gewicht, Durchdringungen, Stoff, Schleifennaht, nichts abgeschnitten.
   **Mindestens zwei Runden.**
4. Pose der Karte (`portrait()`, `PORTRAIT`): Das Bild ist quadratisch und die Figur wird auf Karten 50 bis 140 Pixel groß gezeigt. Breite,
   heroische Pose mit Waffe und Stoff, die das Quadrat füllt; Gesicht zur Kamera.
5. Gegnerfarbe prüfen: `--team enemy`.
6. Frage dich: Würde Andreas, der diese Miniaturen als Vorbild geschickt hat, das Bild cool finden? Wenn nicht, weiter.

Rechner: 4 Kerne, 3,4 GB. `look.py` wartet von selbst auf einen freien Platz. Nie mehr als zwei Vorschauen gleichzeitig starten, zum
Ausprobieren `--samples 6`. Keine vollständigen Läufe von `build.py`, die macht der Koordinator.

Ändere nur deine Figurendateien. Eigene Helfer gehören in die Figurendatei. Fehler im Baukasten `hero/` nur beheben, wenn er dich
aufhält, klein und verträglich (alle anderen benutzen ihn gleichzeitig), und im Abschlussbericht nennen.
