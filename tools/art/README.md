# Rumble Realms: Kunst-Pipeline

Die Figuren und Spielfelder werden als 3D-Modelle per Skript in Blender gebaut und als Bilder gerendert (`docs/GRAFIK.md`). Das Spiel
lädt nur die fertigen Bilder. Lizenz dieser Skripte: GPL-3.0-or-later. Stil und Baukasten der Figuren erklärt `GUIDE.md`.

## Einrichtung (außerhalb des Repos)

    uv venv --python 3.13 ~/tools/blender-venv
    uv pip install --python ~/tools/blender-venv/bin/python bpy==5.3.1 pillow==13.0.0

## Figuren

    PY=~/tools/blender-venv/bin/python
    $PY tools/art/look.py knight                     # schneller Blick: Karte, vorn, hinten, Spielgröße
    $PY tools/art/look.py knight --strip attack      # ein ganzer Clip als Streifen
    $PY tools/art/build.py knight                    # alle Clips, beide Teams, Kontaktbogen (10 bis 20 Minuten)
    $PY tools/art/build.py knight --publish          # danach Bögen und Kartenbilder in die App übernehmen
    $PY tools/art/build.py --all --publish           # alle Figuren; unveränderte Clips werden nicht neu gerendert

Rohbilder liegen in `~/.cache/rr-hero` (änderbar mit `RR_ART_CACHE`) und werden nicht committet.

## Spielfelder

    $PY tools/art/arena.py meadow --preview          # klein
    flock /tmp/rr-heavy.lock $PY tools/art/arena.py meadow   # in voller Größe
    $PY tools/art/arena.py meadow --life             # nur die Orte, an denen sich etwas bewegt (Rauch, Laternen)
    $PY tools/art/arena.py --publish                 # in die App übernehmen

Rohbilder liegen in `~/.cache/rr-art` (änderbar mit `RR_ARENA_CACHE`).

## Prüfen

    $PY tools/art/check.py line|colour               # Gesamtbogen, auch mit Rot-Grün-Schwäche
    $PY tools/art/check.py blind lair 12             # Blindtest: Bild und Schlüssel getrennt

## Aufbau

| Datei             | Inhalt                                                                     |
| ----------------- | -------------------------------------------------------------------------- |
| `figures/`        | eine Datei je Figur: Form, Bemalung, Bewegungen                            |
| `hero/sdf.py`     | Formen als Distanzfelder, die weich ineinander übergehen, und ihr Netz     |
| `hero/paint.py`   | Farben und Bemalung wie bei Miniaturen (dunkle Vertiefungen, helle Kanten) |
| `hero/body.py`    | menschlicher Körper mit Muskeln, Händen und Gesicht                        |
| `hero/armor.py`   | Platten, Lamellen, Verzierungen, Schuppen, Fell, Klingen                   |
| `hero/dress.py`   | Umhang, Robe, Kapuze, Haar, Bart                                           |
| `hero/cloth.py`   | Stoffsimulation                                                            |
| `hero/rig.py`     | Knochen, Arme und Beine, die ihr Ziel von selbst erreichen                 |
| `hero/motion.py`  | Zeitkurven, Gehen und Laufen, Atmen                                        |
| `hero/figure.py`  | setzt eine Figur zusammen und berechnet die Bilder ihrer Clips             |
| `hero/stage.py`   | Szene, Licht, Kamera, Rendern                                              |
| `hero/sprites.py` | Farbabgleich, Außenlinie, Verkleinern, Packen, WebP                        |
| `build.py`        | rendert die Clips, jeder in einem eigenen Prozess                          |
| `sheets.py`       | Kontaktbogen, Bildbögen (höchstens 150 KB) und Manifest                    |
| `arenas/`, `rr/`  | eine Datei je Spielfeld und die Werkzeuge dafür                            |

## Bildbogen (`apps/web/src/render/art/units.json`)

Je Figur: `files` (Bögen und Kartenbilder beider Teams), `hit` (Trefferbild im Angriff), `stride` (Felder je Laufschleife),
`px` (Pixel des Bogens je Figurbreite, höchstens 100; aufwendige Figuren haben weniger, die App rechnet es zurück),
`clips.<clip>.<front|back>` mit einem Eintrag je Bild:
`[x, y, breite, höhe, links, oben, kopfX, kopfY, spitzeX, spitzeY]`. Alles ab `links` ist relativ zum Bodenpunkt der Figur,
x nach rechts, y nach unten, in Bogenpixeln (`px` Pixel sind eine Figurenbreite).
