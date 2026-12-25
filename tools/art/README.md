# Rumble Realms: Kunst-Pipeline

Die Figuren und Spielfelder werden als 3D-Modelle per Skript in Blender gebaut und als Bilder gerendert
(`docs/GRAFIK.md`). Das Spiel lädt nur die fertigen Bilder. Lizenz dieser Skripte: GPL-3.0-or-later.

## Einrichtung (außerhalb des Repos)

    uv venv --python 3.13 ~/tools/blender-venv
    uv pip install --python ~/tools/blender-venv/bin/python bpy==5.3.1 pillow==13.0.0

## Benutzung

    PY=~/tools/blender-venv/bin/python
    $PY tools/art/build.py --unit knight --preview                    # schneller Blick, einzelne Posen mit --poses clip:t:ansicht
    flock /tmp/rr-heavy.lock $PY tools/art/build.py --unit knight     # alle Clips, beide Teams, Kontaktbogen
    $PY tools/art/build.py --unit knight --no-render --publish        # Bögen in die App übernehmen
    $PY tools/art/arena.py meadow --preview                           # Spielfeld klein
    flock /tmp/rr-heavy.lock $PY tools/art/arena.py meadow            # Spielfeld in voller Größe
    $PY tools/art/arena.py meadow --life                              # nur die Orte, an denen sich etwas bewegt (Rauch, Laternen)
    $PY tools/art/arena.py --publish                                  # Spielfelder in die App übernehmen
    $PY tools/art/check.py line|colour                                # Gesamtbogen, auch mit Rot-Grün-Schwäche
    $PY tools/art/check.py blind lair 12                              # Blindtest: Bild und Schlüssel getrennt

Rohbilder liegen in `~/.cache/rr-art` (änderbar mit `RR_ART_CACHE`) und werden nicht committet.

## Aufbau

| Datei           | Inhalt                                                             |
| --------------- | ------------------------------------------------------------------ |
| `rr/geo.py`     | Formen (Kugel, Drehkörper, Schlauch, Platte, Tuch, Fels, Kristall) |
| `rr/look.py`    | Farben, Materialien, Kontur, Licht                                 |
| `rr/rig.py`     | Gelenkpuppe: feste Teile, weiche Arme, Tücher und Stränge          |
| `rr/body.py`    | gemeinsamer Zweibeiner, Augen, Kapuze, Grundclips                  |
| `rr/curves.py`  | Zeitkurven                                                         |
| `rr/stage.py`   | Szene, Kamera, Rendern                                             |
| `rr/sprites.py` | Außenkontur, Verkleinern, Packen, WebP                             |
| `rr/board.py`   | Spielfelder: Boden, Raster, Kamera                                 |
| `units/`        | eine Datei je Figur                                                |
| `arenas/`       | eine Datei je Spielfeld                                            |

## Bildbogen (`apps/web/src/render/art/units.json`)

Je Figur: `files` (Bögen und Kartenbilder beider Teams), `hit` (Trefferbild im Angriff), `stride` (Felder je Laufschleife),
`clips.<clip>.<front|back>` mit einem Eintrag je Bild:
`[x, y, breite, höhe, links, oben, kopfX, kopfY, spitzeX, spitzeY]`. Alles ab `links` ist relativ zum Bodenpunkt der Figur,
x nach rechts, y nach unten, in Bogenpixeln (100 Pixel sind eine Figurenbreite).
