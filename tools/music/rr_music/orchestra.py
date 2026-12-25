"""The seating plan: every section with its samples, size and place, and the groups of the mix."""

from .perform import Voice

# Held notes.
VIOLINS1 = Voice("violin.sus", players=4, pan=-0.55, spread=0.22, detune=7, late=0.012, release=0.28)
VIOLINS2 = Voice("violin.sus", players=3, pan=-0.22, spread=0.2, detune=7, late=0.012, release=0.28)
VIOLAS = Voice("viola.sus", players=3, pan=0.2, spread=0.18, detune=6, late=0.012, release=0.28)
CELLOS = Voice("cello.sus", players=3, pan=0.45, spread=0.18, detune=5, late=0.012, release=0.3)
BASSES = Voice("bass.sus", players=3, pan=0.55, spread=0.15, detune=4, late=0.012, release=0.3)
VIOLINS_TREM = Voice("violin.trem", players=3, pan=-0.45, spread=0.3, detune=6, late=0.02, release=0.3)
VIOLAS_TREM = Voice("viola.trem", players=2, pan=0.2, spread=0.2, detune=6, late=0.02, release=0.3)
CELLOS_TREM = Voice("cello.trem", players=2, pan=0.42, spread=0.2, detune=5, late=0.02, release=0.3)
HORN = Voice("horn.sus", players=1, reach=8, model=57, high=(60,), pan=-0.3, width=0.5, detune=2, late=0.01, release=0.22)
HORNS = Voice("horn.sus", players=4, reach=8, model=57, high=(60, 57, 74, 60), pan=-0.34, spread=0.2, width=0.5, detune=5, late=0.011, release=0.2)
TROMBONES = Voice("trombone.sus", players=3, pan=0.34, spread=0.14, width=0.5, detune=4, late=0.009, release=0.16)
TRUMPETS = Voice("trumpet.sus", players=3, pan=0.12, spread=0.14, width=0.5, detune=4, late=0.008, release=0.15)
TUBA = Voice("tuba.sus", players=1, pan=0.42, width=0.5, detune=2, release=0.18)
FLUTE = Voice("flute.sus", players=1, pan=-0.12, width=0.5, detune=2, late=0.01, release=0.22)
TIMPANI_ROLL = Voice("timpani.roll", players=1, pan=0.05, width=0.8, detune=0, release=0.5, reach=7)

# Short notes.
SPIC = {"ring": 0.5, "release": 0.22}
VIOLINS_SPIC = Voice("violin.spic", players=4, pan=-0.45, spread=0.28, detune=6, late=0.006, **SPIC)
VIOLAS_SPIC = Voice("viola.spic", players=3, pan=0.15, spread=0.2, detune=6, late=0.006, **SPIC)
CELLOS_SPIC = Voice("cello.spic", players=3, pan=0.42, spread=0.2, detune=5, late=0.006, **SPIC)
BASSES_SPIC = Voice("bass.spic", players=2, pan=0.55, spread=0.12, detune=4, late=0.006, **SPIC)
HORNS_STAC = Voice("horn.stac", players=4, reach=6, model=57, pan=-0.34, spread=0.2, width=0.5, detune=5, late=0.007, release=0.3)
TROMBONES_STAC = Voice("trombone.stac", players=3, pan=0.34, spread=0.14, width=0.5, detune=4, late=0.007, release=0.3)
TRUMPETS_STAC = Voice("trumpet.stac", players=3, pan=0.12, spread=0.14, width=0.5, detune=4, late=0.006, release=0.3)
TUBA_STAC = Voice("tuba.stac", players=1, pan=0.42, width=0.5, detune=2, release=0.3)
HARP = Voice("harp", players=1, pan=-0.62, width=0.7, detune=0, late=0.008, release=0.6)
# The glockenspiel, struck softly and with its top cut off in the mix, plays the part of a celesta.
CELESTA = Voice("glock", players=1, pan=-0.4, width=0.7, detune=0, late=0.01, release=0.6, reach=6)
BELLS = Voice("bells", players=1, pan=0.5, width=0.8, detune=0, release=1.0, reach=4)
TIMPANI = Voice("timpani", players=1, pan=0.05, width=0.8, detune=0, late=0.004, release=0.6, reach=7)

# Groups: level in dB, reverb send in dB, filter bands (see dsp.eq).
GROUPS: dict[str, tuple[float, float, list[tuple]]] = {
    "low": (0, -11, [("hp", 32, 3), ("bell", 240, -2.0, 1.2), ("bell", 900, 1.5, 2)]),
    "strings": (0, -6.5, [("hp", 60, 2), ("bell", 320, -1.5, 1.4), ("high", 7000, 1.5)]),
    "ostinato": (0, -9.5, [("hp", 70, 2), ("bell", 300, -1.5, 1.2), ("bell", 3200, 1.5, 1.6)]),
    "horns": (0, -4.5, [("hp", 60, 2), ("bell", 380, -1.5, 1.2), ("bell", 1800, 1.5, 1.6)]),
    "brass": (0, -6.5, [("hp", 45, 2), ("bell", 350, -1.5, 1.2), ("bell", 2600, 1.0, 1.6)]),
    "choir": (0, -3.5, [("hp", 110, 2), ("bell", 420, -1.5, 1.2), ("high", 5000, 3)]),
    "harp": (0, -5, [("hp", 60, 2)]),
    "celesta": (0, -4, [("hp", 300, 2), ("lp", 5200, 2)]),
    "wind": (0, -4, [("hp", 180, 2)]),
    "drums": (0, -9, [("hp", 30, 3), ("bell", 300, -2.5, 1.4), ("bell", 3500, 2, 2)]),
    "metal": (0, -7, [("hp", 180, 2), ("lp", 13000, 2)]),
    "bells": (0, -6, [("hp", 150, 2)]),
}
