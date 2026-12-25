# Rumble Realms: Musik-Pipeline

Die Musik des Spiels ist selbst komponiert und wird vorab von diesen Skripten gespielt, gemischt und als Datei
ausgeliefert (D-117). Die Partitur steht lesbar im Code; dieselbe Partitur ergibt immer dieselbe Aufnahme.
Die Soundeffekte haben damit nichts zu tun, sie entstehen weiter im Browser (D-100).

## Die Stücke

| Stück    | Datei                 | Inhalt                                                                                    |
| -------- | --------------------- | ----------------------------------------------------------------------------------------- |
| `menu`   | `rr_music/menu.py`    | d-Moll, 64 bpm, 28 Takte, 105 s, Schleife: Nebel, Solohorn, Aufbau, Höhepunkt, Ausklang   |
| `battle` | `rr_music/battle.py`  | d-Moll, 144 bpm, 56 Takte, 93,3 s, Schleife: Ostinato, Thema, Abgrund, Höhepunkt, Unisono |
| `final`  | `rr_music/battle.py`  | Zusatzspur zu `battle` für das letzte Leben: Chor-Rufe, schnelle Geigen, Amboss, Fanfaren |
| `win`    | `rr_music/jingles.py` | Sieg, 6 s: das Leitmotiv über B und C in strahlendes D-Dur                                |
| `lose`   | `rr_music/jingles.py` | Niederlage, 6 s: der fallende Schluss des Leitmotivs sinkt auf ein tiefes D               |

**Leitmotiv:** `D – G – A | C – B – A`, also Quarte aufwärts, Schritt, Terz und ein Seufzer zurück (`THEME_1` in `menu.py`).

## Klangquellen und Lizenz

Beide Sammlungen stehen unter **CC0 1.0** (gemeinfrei), jeweils laut `LICENSE` im Repo und Projektseite geprüft:

- **VSCO 2 Community Edition** (Versilian Studios, Sam Gossner und Simon Dalzell), <https://github.com/sgossner/VSCO-2-CE>:
  Streicher, Blech, Harfe, Flöte, Pauken, große Trommeln. Die Readme bittet um Nennung; CC0 verlangt sie nicht, wir nennen
  sie hier trotzdem gern.
- **Versilian Community Sample Library**, <https://github.com/sgossner/VCSL>: Becken, Gong, Amboss, Glocken, Glockenspiel,
  große Trommel, Toms.

Der Chor ist berechnet (`rr_music/choir.py`), ebenso der Hall des Saals (`dsp.hall`). Es ist keine Musik-KI beteiligt.
Die Samples werden nie committet.

## Einrichtung (außerhalb des Repos)

    uv venv --python 3.13 ~/tools/music-venv
    uv pip install --python ~/tools/music-venv/bin/python numpy scipy soundfile matplotlib
    ~/tools/music-venv/bin/python tools/music/fetch.py        # etwa 1 GB nach ~/.cache/rr-music (änderbar mit RR_MUSIC_CACHE)

Zum Kodieren wird `ffmpeg` mit `libmp3lame` gebraucht.

## Benutzung

    PY=~/tools/music-venv/bin/python
    flock /tmp/rr-heavy.lock $PY tools/music/build.py menu                  # aufnehmen, mischen, mastern (einige Minuten)
    flock /tmp/rr-heavy.lock $PY tools/music/build.py battle --groups horns # nur eine Gruppe neu aufnehmen
    flock /tmp/rr-heavy.lock $PY tools/music/build.py battle --mix          # nur neu mischen
    $PY tools/music/build.py --mix --publish                                # alles mischen, kodieren, in die App übernehmen
    $PY tools/music/check.py harmony                                        # Reibungen in der Partitur
    $PY tools/music/check.py sound|groups|picture                           # Lautheit, Balance, Spektrogramm
    $PY tools/music/check.py seam                                           # fertige Dateien: Pegel und Naht

## Aufbau

| Datei                   | Inhalt                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| `rr_music/samples.py`   | Welche Datei welcher Ton ist; gemessene Stimmung jeder Datei                                     |
| `rr_music/perform.py`   | Notentext lesen und spielen: mehrere Spieler je Gruppe, Lautstärkestufen, Legato, kleine Zufälle |
| `rr_music/choir.py`     | Chor aus einzelnen berechneten Stimmen                                                           |
| `rr_music/orchestra.py` | Sitzordnung, Größe der Gruppen, Hallanteil                                                       |
| `rr_music/dsp.py`       | Hall, Filter, Kompression, Limiter; alles ringförmig, deshalb ohne Naht                          |
| `rr_music/produce.py`   | Aufnehmen, Mischen, Mastern, Kodieren, `music.json` schreiben                                    |

**Notentext:** `D4:2 G4:1 A4:1 | C5:3 Bb4:1` ist Note und Länge in Vierteln; `r` Pause, `~` hält weiter, `[D3 A3]` klingt
zusammen, `!` ist ein Akzent. Trommeln: 16 Zeichen je Takt, `X` laut, `x` normal, `o` leise.

**Naht:** Ein Stück ist ein Ring. Was am Ende nachklingt, klingt am Anfang weiter. In der Datei stehen vor und nach der
Schleife je 0,25 s Überhang; damit ist es egal, wie viel Stille ein MP3-Decoder am Anfang stehen lässt.
