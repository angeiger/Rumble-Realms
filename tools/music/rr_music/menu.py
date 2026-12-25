"""Menu: "The realms at dawn". D minor, 64 bpm, 28 bars, 105 seconds, a ring.

    1- 4  mist: low fifth, celesta and flute hint at the theme
    5-12  theme A: a lone horn, then the horns with cellos
   13-20  theme B: violins, choir and timpani join, it grows
   21-24  height: theme A with everybody
   25-28  it calms down and hangs on the dominant, which leads back to bar 1
"""

from .orchestra import *  # noqa: F403
from .perform import Player, Stage

BPM, BARS = 64, 28

# The conductor: broadens before every new part, most of all before the height.
RUBATO = [(1, 0), (4, 0.02), (5, 0.10), (7, 0.02), (9, 0.05), (11, -0.04), (13, 0.14), (16, 0.0), (17, 0.06)]
RUBATO += [(19, -0.05), (20, 0.02), (21, 0.36), (22, 0.33), (25, 0.10), (27, 0.0), (28, -0.05), (29, 0)]

# The motif that ties menu, battle and victory together: a fourth up, a step, a third - and a sigh.
THEME_1 = "D4:2 G4:1 A4:1 | C5:3 Bb4:1 | A4:2 F4:1 G4:1 | E4:4"
THEME_2 = "D4:2 G4:1 A4:1 | D5:3 C5:1 | Bb4:2 A4:1 G4:1 | A4:4"
THEME_B1 = "D5:2 C5:1 Bb4:1 | A4:3 C5:1 | Bb4:2 A4:1 G4:1 | A4:3 A4:1"
THEME_B2 = "D5:2 E5:1 F5:1 | G5:3 E5:1 | F5:2 E5:1 D5:1 | E5:4"

CHORDS = (
    "Dm Bb/D Gm/D A | Dm F Bb C | Gm Bb Eb A | Bb F Gm Dm | Bb C F A | Dm F Bb C | Gm Bb Eb A".replace("|", "").split()
)


def play(stage: Stage) -> None:
    p = Player(stage, seed=11)

    # -- 1-4: mist -----------------------------------------------------------------------------
    p.line("low", BASSES, 1, "D2:4 | ~:4 | ~:4 | A1:4", (0.30, 0.42))
    p.line("strings", CELLOS, 1, "[D3 A3]:4 | [D3 Bb3]:4 | [D3 Bb3]:4 | [E3 A3]:4", (0.24, 0.40))
    p.line("strings", VIOLAS, 1, "D4:4 | D4:4 | D4:4 | D4:2 C#4:2", (0.18, 0.36))
    p.line("strings", VIOLINS_TREM, 1, "A5:4 | F5:4 | G5:4 | E5:4", (0.10, 0.26), gain=-4)
    p.hits("celesta", CELESTA, 1, "D5:1 G5:1/2 A5:5/2 | C6:1 Bb5:1/2 A5:5/2 | r:1 G5:1/2 A5:1/2 D6:2 | r:1 E6:1 C#6:2", 0.42)
    p.hits("harp", HARP, 1, "D2:1/2 A2:1/2 D3:1/2 A3:5/2 | D2:1/2 Bb2:1/2 F3:1/2 D4:5/2 | D2:1/2 Bb2:1/2 G3:1/2 D4:5/2 | A1:1/2 E2:1/2 A2:1/2 E3:1/2 A3:1/2 D4:1/2 E4:1/2 A4:1/2", (0.42, 0.52))
    p.line("wind", FLUTE, 3, "r:1 D5:3/2 E5:1/2 F5:1 | E5:4", (0.38, 0.46), gain=-1)
    p.choir("choir", "t", 1, "A3:4 | Bb3:4 | Bb3:4 | A3:4", (0.30, 0.42), "oo")
    p.choir("choir", "b", 1, "D3:4 | D3:4 | D3:4 | E3:4", (0.32, 0.42), "oo")

    # -- 5-12: theme A -------------------------------------------------------------------------
    p.line("low", BASSES, 5, "D2:4 | F2:4 | Bb1:4 | C2:4 | G1:4 | Bb1:4 | Eb2:4 | A1:4", (0.36, 0.55))
    p.line("strings", CELLOS, 5, "D3:4 | C3:4 | D3:4 | E3:4", (0.34, 0.42))
    p.line("strings", VIOLAS, 5, "[A3 D4]:4 | [A3 C4]:3 [G3 C4]:1 | [Bb3 D4]:4 | [G3 C4]:4 | [D4 G4]:4 | [D4 F4]:4 | [Eb4 G4]:4 | [D4 E4]:2 [C#4 E4]:2", (0.32, 0.50))
    p.line("strings", VIOLINS2, 5, "F4:4 | F4:4 | F4:4 | G4:4 | G4:4 | F4:4 | G4:4 | E4:4", (0.26, 0.48))
    p.line("horns", HORN, 5, THEME_1, lambda x: 0.50 + 0.12 * _arch(x), gain=1.5)
    p.line("horns", HORNS, 9, THEME_2, lambda x: 0.52 + 0.14 * _arch(x), gain=0)
    p.line("strings", CELLOS, 9, THEME_2, lambda x: 0.50 + 0.14 * _arch(x), shift=-12, gain=1)
    p.line("strings", VIOLINS1, 9, "r:2 D5:2 | F5:4 | G5:3 F5:1 | E5:4", (0.28, 0.46))
    p.hits("harp", HARP, 5, _harp("Dm F Bb C Gm Bb Eb A"), (0.40, 0.52))
    p.hits("celesta", CELESTA, 6, "r:2 C6:1/2 A5:1/2 F5:1 | r:4 | r:2 E6:1/2 C6:1/2 G5:1", 0.36)
    p.line("wind", FLUTE, 8, "r:2 G5:1 A5:1 | Bb5:3 A5:1 | F5:4", (0.36, 0.44), gain=-2)
    p.choir("choir", "s", 9, "D4:4 | D4:4 | Eb4:4 | E4:4", (0.28, 0.44), "oo")
    p.choir("choir", "a", 9, "G3:4 | Bb3:4 | G3:4 | A3:4", (0.28, 0.44), "oo")
    p.hits("drums", TIMPANI, 12, "A2:1 r:1 A2:1/2 A2:1/2 A2:1", (0.30, 0.48))
    p.swell("metal", "swell.4", 12 * 4, 0.42)

    # -- 13-20: theme B, growing ---------------------------------------------------------------
    p.line("low", BASSES, 13, "Bb1:4 | F2:4 | G1:4 | D2:3 C2:1 | Bb1:4 | C2:4 | F2:2 A1:2 | A1:4", (0.50, 0.80))
    p.line("strings", CELLOS, 13, "[Bb2 F3]:4 | [F2 C3]:4 | [G2 D3]:4 | [D3 A3]:4 | [Bb2 F3]:4 | [C3 G3]:4 | [F3 C4]:2 [A2 F3]:2 | [A2 E3]:4", (0.48, 0.76))
    p.line("strings", VIOLAS, 13, "[D4 F4]:4 | C4:2 A3:1 C4:1 | D4:4 | [D4 F4]:4 | [D4 F4]:4 | [E4 G4]:4 | [C4 A4]:4 | [D4 A4]:2 [C#4 A4]:2", (0.42, 0.74))
    p.line("strings", VIOLINS2, 13, "Bb4:2 A4:1 G4:1 | F4:3 A4:1 | G4:2 F4:1 D4:1 | F4:4 | Bb4:2 C5:1 D5:1 | E5:3 C5:1 | C5:4 | A4:4", (0.46, 0.80))
    p.line("strings", VIOLINS1, 13, THEME_B1 + " | " + THEME_B2, (0.50, 0.88), gain=1.5)
    p.line("horns", HORNS, 13, "F4:4 | r:1 C4:1 F4:1 A4:1 | G4:3 F4:1 | D4:4", (0.42, 0.56), gain=-2)
    p.line("horns", HORNS, 17, "[D4 F4]:4 | [E4 G4]:4 | [F4 A4]:4 | [E4 A4]:4", (0.52, 0.82), gain=-1)
    p.line("brass", TROMBONES, 17, "[Bb2 F3]:4 | [C3 G3]:4 | [F3 A3]:2 [A2 F3]:2 | [A2 E3]:4", (0.42, 0.78), gain=-2)
    p.line("brass", TUBA, 17, "Bb1:4 | C2:4 | F2:2 A1:2 | A1:4", (0.45, 0.78), gain=-2)
    p.hits("harp", HARP, 13, _harp("Bb F Gm Dm Bb C F A"), (0.50, 0.66))
    p.choir("choir", "s", 13, "F4:4 | F4:4 | G4:4 | F4:4", (0.36, 0.48), "oh")
    p.choir("choir", "a", 13, "D4:4 | C4:4 | D4:4 | D4:4", (0.36, 0.48), "oh")
    p.choir("choir", "t", 13, "Bb3:4 | A3:4 | Bb3:4 | A3:4", (0.36, 0.48), "oh")
    p.choir("choir", "s", 17, "F4:2 G4:1 A4:1 | C5:4 | C5:4 | A4:4", (0.52, 0.86), "ah")
    p.choir("choir", "a", 17, "D4:4 | G4:4 | F4:4 | E4:4", (0.52, 0.84), "ah")
    p.choir("choir", "t", 17, "Bb3:4 | E4:4 | A3:4 | D4:2 C#4:2", (0.52, 0.84), "ah")
    p.choir("choir", "b", 17, "Bb2:4 | C3:4 | F3:2 A2:2 | A2:4", (0.52, 0.84), "ah")
    p.hits("drums", TIMPANI, 13, "Bb2:4 | F2:4 | G2:4 | D3:2 D3:1 D3:1 | Bb2:2 Bb2:2 | C3:2 C3:1 C3:1 | F2:2 A2:2", (0.40, 0.66))
    p.line("drums", TIMPANI_ROLL, 20, "A2:4", lambda x: 0.35 + 0.55 * x**1.5, swell=0)
    p.drums("drums", "bassdrum.big", 17, "o............... o............... o.......o....... x.......x...x.x.", (0.5, 0.78), tune=-2)
    p.swell("metal", "swell.7", 20 * 4, 0.80)
    p.swell("metal", "swell.2", 16 * 4, 0.40)

    # -- 21-24: height -------------------------------------------------------------------------
    p.line("low", BASSES, 21, "D2:4 | F2:4 | Bb1:4 | C2:4", 0.92, gain=1)
    p.line("low", BASSES, 21, "D2:4 | F1:4 | Bb1:4 | C2:4", 0.8, shift=0, gain=-4)
    p.line("brass", TUBA, 21, "D2:4 | F2:4 | Bb1:4 | C2:4", 0.85)
    p.line("brass", TROMBONES, 21, "[D3 A3 F3]:4 | [F3 A3 C4]:3 [F3 G3 C4]:1 | [Bb2 F3 D4]:4 | [C3 G3 E4]:4", 0.84)
    p.line("strings", CELLOS, 21, THEME_1, 0.92, shift=-12, gain=1)
    p.line("strings", VIOLAS, 21, "[A4 F4]:4 | [A4 F4]:3 [G4 F4]:1 | [F4 D4]:4 | [G4 C4]:4", 0.88)
    p.line("strings", VIOLINS2, 21, THEME_1, 0.95, gain=1)
    p.line("strings", VIOLINS1, 21, THEME_1, 0.98, shift=12, gain=2)
    p.line("horns", HORNS, 21, THEME_1, lambda x: 0.86 + 0.08 * _arch(x), gain=2.5)
    p.line("brass", TRUMPETS, 21, "D4:2 G4:1 A4:1 | C5:3 Bb4:1 | A4:2 F4:1 G4:1 | [G4 C5]:4", 0.74, gain=-1.5)
    p.choir("choir", "s", 21, "F4:2 G4:1 A4:1 | C5:3 Bb4:1 | A4:2 A4:1 Bb4:1 | C5:4", 0.90, "ah", gain=1)
    p.choir("choir", "a", 21, "D4:4 | F4:4 | F4:4 | G4:4", 0.88, "ah", gain=1)
    p.choir("choir", "t", 21, "A3:4 | C4:4 | D4:4 | E4:4", 0.88, "ah", gain=1)
    p.choir("choir", "b", 21, "D3:4 | F3:4 | Bb2:4 | C3:4", 0.88, "ah", gain=1)
    p.hits("harp", HARP, 20, "r:3 A3:1/8 B3:1/8 C#4:1/8 D4:1/8 E4:1/8 F4:1/8 G4:1/8 A4:1/8 | [D3 D5]:4", (0.55, 0.75))
    p.hits("harp", HARP, 22, _harp("F Bb C"), 0.66)
    p.hits("drums", TIMPANI, 21, "D3:3 D3:1/2 D3:1/2 | F2:3 F2:1 | Bb2:3 Bb2:1/2 Bb2:1/2 | C3:2 C3:1 C3:1/2 C3:1/2", 0.80)
    p.drums("drums", "bassdrum.big", 21, "X.............o. X...........o... X.............o. X.......x...o.o.", 0.84, tune=-2)
    p.drums("drums", "giant", 21, "X.......x....... X.......x...x... X.......x....... X.......x...x.x.", 0.78, tune=-4, players=3, gain=-2)
    p.drums("metal", "crash", 21, "x............... ................ o............... ................", 0.80, gain=-4)
    p.hits("bells", BELLS, 21, "D4:4 | r:4 | r:4 | C4:4", 0.6, gain=-6)

    # -- 25-28: it calms down ------------------------------------------------------------------
    p.line("low", BASSES, 25, "G1:4 | Bb1:4 | Eb2:4 | A1:4", (0.84, 0.36))
    p.line("strings", CELLOS, 25, "[G2 D3]:4 | [Bb2 F3]:4 | [Eb3 Bb3]:4 | [A2 E3]:4", (0.84, 0.34))
    p.line("strings", VIOLAS, 25, "[Bb3 D4]:4 | [Bb3 D4]:4 | [Bb3 Eb4]:4 | [A3 D4]:2 [A3 C#4]:2", (0.82, 0.30))
    p.line("strings", VIOLINS2, 25, "D4:2 G4:1 A4:1 | F4:4 | G4:4 | E4:4", (0.86, 0.26))
    p.line("strings", VIOLINS1, 25, "D5:2 G5:1 A5:1 | D6:3 C6:1 | G5:4 | A5:4", (0.90, 0.20), gain=0.5)
    p.line("horns", HORNS, 25, "D4:2 G4:1 A4:1 | D5:3 C5:1", (0.86, 0.56), gain=1)
    p.line("horns", HORN, 27, "Bb4:2 A4:1 G4:1 | A4:4", (0.48, 0.34), gain=1)
    p.line("brass", TROMBONES, 25, "[G2 D3 Bb3]:4 | [Bb2 F3 D4]:4", (0.78, 0.42), gain=-2)
    p.choir("choir", "s", 25, "D4:2 G4:2 | F4:4 | G4:4 | E4:4", (0.82, 0.26), "oh")
    p.choir("choir", "a", 25, "Bb3:4 | D4:4 | Eb4:4 | D4:2 C#4:2", (0.80, 0.26), "oh")
    p.choir("choir", "t", 25, "G3:4 | Bb3:4 | Bb3:4 | A3:4", (0.80, 0.28), "oh")
    p.choir("choir", "b", 25, "G2:4 | Bb2:4 | Eb3:4 | A2:4", (0.80, 0.28), "oh")
    p.hits("harp", HARP, 25, _harp("Gm Bb Eb A"), (0.62, 0.40))
    p.hits("celesta", CELESTA, 27, "r:1 Bb5:1/2 A5:1/2 G5:1/2 D6:3/2 | r:1 A5:1/2 D6:1/2 E6:2", (0.46, 0.38))
    p.line("wind", FLUTE, 27, "r:2 D6:1 C6:1 | A5:4", (0.42, 0.30), gain=-2)
    p.hits("drums", TIMPANI, 25, "G2:4 | Bb2:4 | r:4 | A2:2 A2:2", (0.62, 0.28))
    p.drums("drums", "bassdrum.big", 25, "x............... o...............", (0.7, 0.5), tune=-2)


def _arch(x: float) -> float:
    return 1 - (2 * x - 1) ** 2


# Broken chords of the harp over two octaves, in eighths.
HARP_CHORDS = {
    "Dm": "D2 A2 D3 F3 A3 D4 A3 F3",
    "F": "F2 C3 F3 A3 C4 F4 C4 A3",
    "Bb": "Bb1 F2 Bb2 D3 F3 Bb3 F3 D3",
    "C": "C2 G2 C3 E3 G3 C4 G3 E3",
    "Gm": "G1 D2 G2 Bb2 D3 G3 D3 Bb2",
    "Eb": "Eb2 Bb2 Eb3 G3 Bb3 Eb4 Bb3 G3",
    "A": "A1 E2 A2 E3 A3 C#4 E4 A4",
}


def _harp(chords: str) -> str:
    return " | ".join(" ".join(f"{n}:1/2" for n in HARP_CHORDS[c].split()) for c in chords.split())
