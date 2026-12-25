"""Battle: "The realms at war". D minor, 144 bpm, 56 bars, 93.3 seconds, a ring.

    1- 8  ostinato and drums, the low brass threatens
    9-24  theme A in half time: horns, from 17 with trumpets and violins
   25-32  the abyss: tremolo, a heartbeat, the half step D - E flat, a long rise
   33-48  theme B: height with trumpets, violins, choir
   49-56  theme A at full speed in unison, blow for blow, and back to the beginning

`play_final` is the extra layer for the last life: same length, same harmony, heard on top.
"""

import re

from .menu import THEME_1, THEME_2, THEME_B1, THEME_B2
from .orchestra import *  # noqa: F403
from .perform import Player, Stage

BPM, BARS = 144, 56

# One chord per bar.
CHORDS = (
    "Dm Dm Dm Dm Bb Bb Gm A "
    "Dm Dm F F Bb Bb C C Gm Gm Bb Bb Eb Eb A A "
    "Dm Dm Eb/D Eb/D Gm/D Gm/D A A "
    "Bb Bb F F Gm Gm Dm Dm Bb Bb C C F F A A "
    "Dm F Bb C Gm Bb Eb A"
).split()

# Root, third, fifth and octave of the running figures.
LOW = {
    "Dm": "D3 F3 A3 D4",
    "Bb": "Bb2 D3 F3 Bb3",
    "F": "C3 F3 A3 C4",
    "C": "C3 E3 G3 C4",
    "Gm": "Bb2 D3 G3 Bb3",
    "Eb": "Bb2 Eb3 G3 Bb3",
    "A": "A2 C#3 E3 A3",
    "Eb/D": "D3 Eb3 G3 Bb3",
    "Gm/D": "D3 G3 Bb3 D4",
}
MID = {
    "Dm": "A3 D4 F4 A4",
    "Bb": "Bb3 D4 F4 Bb4",
    "F": "A3 C4 F4 A4",
    "C": "G3 C4 E4 G4",
    "Gm": "Bb3 D4 G4 Bb4",
    "Eb": "Bb3 Eb4 G4 Bb4",
    "A": "A3 C#4 E4 A4",
    "Eb/D": "Bb3 Eb4 G4 Bb4",
    "Gm/D": "Bb3 D4 G4 Bb4",
}
HIGH = {
    "Dm": "D5 F5 A5 D6",
    "Bb": "D5 F5 Bb5 D6",
    "F": "C5 F5 A5 C6",
    "C": "C5 E5 G5 C6",
    "Gm": "D5 G5 Bb5 D6",
    "Eb": "Eb5 G5 Bb5 Eb6",
    "A": "C#5 E5 A5 C#6",
    "Eb/D": "Eb5 G5 Bb5 Eb6",
    "Gm/D": "D5 G5 Bb5 D6",
}
BASS = {"Dm": "D2", "Bb": "Bb1", "F": "F2", "C": "C2", "Gm": "G1", "Eb": "Eb2", "A": "A1", "Eb/D": "D2", "Gm/D": "D2"}

# Sixteen signs a bar: which note of the chord, `!` below marks the accents (3+3+3+3+2+2).
RUN_A = "0002003002001020"
RUN_B = "0002003003002010"
RUN_C = "0003002003002030"
ACCENTS = "!..!..!..!..!.!."
SKIP = "2.1.2.3.2.1.2.1."
FLY = "0121012301210321"
PULSE = "0..0..0..0..0.0."


def figure(chords: list[str], table: dict[str, str], patterns: str | list[str], accents: str = ACCENTS) -> str:
    patterns = [patterns] if isinstance(patterns, str) else patterns
    bars = []
    for i, chord in enumerate(chords):
        notes = table[chord].split()
        signs = patterns[i % len(patterns)]
        bars.append(
            " ".join(
                "r:1/4" if s == "." else f"{notes[int(s)]}:1/4{'!' if a == '!' else ''}" for s, a in zip(signs, accents)
            )
        )
    return " | ".join(bars)


def held(notes: str) -> str:
    """`D2 ~ F2 ~`: one sign per bar."""
    return " | ".join(f"{n}:4" for n in re.findall(r"\[[^\]]*\]|\S+", notes))


def play(stage: Stage) -> None:
    p = Player(stage, seed=23)
    part = lambda a, b: CHORDS[a - 1 : b]  # noqa: E731

    # -- running figures -----------------------------------------------------------------------
    p.hits("ostinato", CELLOS_SPIC, 1, figure(part(1, 8), LOW, [RUN_A, RUN_B]), (0.66, 0.78))
    p.hits("ostinato", BASSES_SPIC, 1, figure(part(1, 8), BASS, PULSE), (0.62, 0.74))
    p.hits("ostinato", VIOLAS_SPIC, 3, figure(part(3, 8), MID, SKIP), (0.42, 0.66))
    p.hits("ostinato", CELLOS_SPIC, 9, figure(part(9, 24), LOW, [RUN_A, RUN_B]), (0.68, 0.80))
    p.hits("ostinato", BASSES_SPIC, 9, figure(part(9, 24), BASS, PULSE), 0.72)
    p.hits("ostinato", VIOLAS_SPIC, 9, figure(part(9, 24), MID, [SKIP, RUN_A]), (0.58, 0.74))
    p.hits("ostinato", VIOLINS_SPIC, 13, figure(part(13, 16), HIGH, SKIP), (0.46, 0.58))
    p.hits("ostinato", CELLOS_SPIC, 29, figure(part(29, 32), LOW, RUN_A), (0.34, 0.72))
    p.hits("ostinato", VIOLAS_SPIC, 31, figure(part(31, 32), MID, RUN_A), (0.48, 0.74))
    p.hits("ostinato", CELLOS_SPIC, 33, figure(part(33, 48), LOW, [RUN_C, RUN_B]), (0.70, 0.82))
    p.hits("ostinato", BASSES_SPIC, 33, figure(part(33, 48), BASS, PULSE), 0.80)
    p.hits("ostinato", VIOLAS_SPIC, 33, figure(part(33, 48), MID, [RUN_A, RUN_C]), (0.62, 0.76))
    p.hits("ostinato", CELLOS_SPIC, 53, figure(part(53, 56), LOW, [RUN_A, RUN_B]), (0.70, 0.84))
    p.hits("ostinato", VIOLAS_SPIC, 53, figure(part(53, 56), MID, RUN_A), (0.62, 0.80))

    # -- 1-8: threat ---------------------------------------------------------------------------
    p.line("low", BASSES, 1, held("D2 ~ ~ ~ Bb1 ~ G1 A1"), (0.52, 0.72))
    p.line("brass", TROMBONES, 2, "r:2 D3:1 Eb3:1 | D3:4 | r:2 [A2 D3]:1 [Bb2 Eb3]:1 | [Bb2 D3]:4 | ~:3 [Bb2 F3]:1 | [G2 D3]:4 | [A2 E3]:4", (0.55, 0.80))
    p.line("brass", TUBA, 5, held("Bb1 ~ G1 A1"), (0.50, 0.74), gain=-2)
    p.line("horns", HORNS, 5, "D4:3 Eb4:1 | F4:4 | G4:3 F4:1 | E4:4", (0.46, 0.80))
    p.line("strings", VIOLINS_TREM, 5, held("[D5 F5] ~ [D5 G5] [C#5 E5]"), (0.30, 0.68))
    p.hits("brass", TROMBONES_STAC, 1, "[D2 A2 D3]:1! r:3 | r:4", 0.74)

    # -- 9-24: theme A in half time ------------------------------------------------------------
    p.line("horns", HORNS, 9, THEME_1, lambda x: 0.74 + 0.10 * (1 - (2 * x - 1) ** 2), stretch=2, gain=2)
    p.line("horns", HORNS, 17, THEME_2, (0.80, 0.90), stretch=2, gain=2)
    p.line("low", BASSES, 9, held("D2 ~ F2 ~ Bb1 ~ C2 ~ G1 ~ Bb1 ~ Eb2 ~ A1 ~"), (0.62, 0.78))
    p.line("brass", TROMBONES, 9, "[D3 A3]:4 | [F3 A3]:3 [F3 G3]:1 | [Bb2 F3]:4 | [C3 G3]:4 | [G2 D3 Bb3]:4 | [Bb2 F3 D4]:4 | [Eb3 Bb3]:4 | [A2 E3]:4", (0.56, 0.78), stretch=2)
    p.line("brass", TUBA, 9, held("D2 F2 Bb1 C2 G1 Bb1 Eb2 A1"), (0.56, 0.76), stretch=2, gain=-1)
    p.line("strings", VIOLINS2, 9, "F4:4 | A4:3 G4:1 | F4:4 | G4:4", (0.50, 0.62), stretch=2)
    p.line("strings", VIOLINS1, 9, "A4:4 | C5:4 | D5:4 | C5:2 E5:2", (0.50, 0.66), stretch=2)
    p.line("strings", VIOLINS1, 17, THEME_2, (0.80, 0.94), stretch=2, shift=12, gain=2)
    p.line("strings", VIOLINS2, 17, THEME_2, (0.78, 0.92), stretch=2, gain=1)
    p.line("brass", TRUMPETS, 17, THEME_2, (0.62, 0.80), stretch=2, gain=-1.5)
    p.choir("choir", "t", 17, "Bb3:4 | D4:4 | Eb4:4 | D4:2 C#4:2", (0.62, 0.80), "ah", stretch=2)
    p.choir("choir", "b", 17, "G3:4 | Bb3:4 | Bb2:4 | A2:4", (0.62, 0.80), "ah", stretch=2)
    p.choir("choir", "a", 17, "G4:4 | F4:4 | G4:4 | E4:4", (0.60, 0.80), "ah", stretch=2)

    # -- 25-32: the abyss ----------------------------------------------------------------------
    p.line("low", BASSES, 25, held("D2 ~ ~ ~ ~ ~ A1 ~"), (0.54, 0.80))
    p.line("strings", CELLOS_TREM, 25, held("[D3 A3] ~ [Eb3 Bb3] ~ [D3 Bb3] ~ [E3 A3] ~"), (0.50, 0.86))
    p.line("strings", VIOLAS_TREM, 25, held("[D4 F4] ~ [Eb4 G4] ~ [D4 G4] ~ [C#4 G4] ~"), (0.44, 0.86))
    p.line("strings", VIOLINS_TREM, 27, held("[G4 Bb4] ~ [Bb4 D5] ~ [E5 A5] ~"), (0.40, 0.92))
    p.line("brass", TROMBONES, 25, "r:4 | D3:3 Eb3:1 | ~:4 | r:2 Eb3:1 F3:1 | G3:4 | r:2 G3:1 Bb3:1 | A3:4 | [A2 E3 A3]:4", (0.60, 0.90))
    p.line("horns", HORNS, 25, "A3:4 | ~:4 | Bb3:4 | ~:4 | D4:4 | ~:2 D4:1 E4:1 | [E4 G4]:4 | [E4 A4]:4", (0.48, 0.92))
    p.line("brass", TUBA, 31, held("A1 ~"), (0.5, 0.85))
    p.choir("choir", "t", 25, held("A3 ~ Bb3 ~ Bb3 ~ C#4 ~"), (0.54, 0.82), "oo")
    p.choir("choir", "b", 25, held("D3 ~ Eb3 ~ D3 ~ E3 ~"), (0.56, 0.82), "oo")
    p.choir("choir", "s", 29, held("D4 ~ E4 A4"), (0.36, 0.84), "ah")
    p.line("drums", TIMPANI_ROLL, 31, held("A2 ~"), lambda x: 0.35 + 0.55 * x, swell=0)

    # -- 33-48: theme B ------------------------------------------------------------------------
    p.line("strings", VIOLINS1, 33, THEME_B1 + " | " + THEME_B2, lambda x: 0.82 + 0.18 * (x > 0.5) * (0.4 + 0.6 * x) + 0.04 * x, stretch=2, gain=5)
    p.line("strings", VIOLAS, 33, THEME_B1 + " | " + THEME_B2, (0.84, 0.94), stretch=2, shift=-12, gain=2)
    p.line("strings", VIOLINS2, 33, "Bb4:2 A4:1 G4:1 | F4:3 A4:1 | G4:2 F4:1 D4:1 | F4:4 | Bb4:2 C5:1 D5:1 | E5:3 C5:1 | C5:4 | A4:4", (0.86, 0.96), stretch=2, gain=1)
    p.line("brass", TRUMPETS, 41, THEME_B2, (0.84, 0.96), stretch=2, gain=3)
    p.line("horns", HORNS, 33, "F4:3 G4:1 | F4:4 | D4:2 F4:2 | D4:4 | F4:3 F4:1 | G4:4 | A4:3 F4:1 | E4:4", (0.74, 0.90), stretch=2, gain=0)
    p.line("brass", TROMBONES, 33, "[Bb2 F3 D4]:4 | [F3 C4]:4 | [G2 D3 Bb3]:4 | [D3 A3]:4 | [Bb2 F3 D4]:4 | [C3 G3 E4]:4 | [F3 C4]:4 | [A2 E3 C#4]:4", (0.68, 0.92), stretch=2)
    p.line("brass", TUBA, 33, held("Bb1 F2 G1 D2 Bb1 C2 F2 A1"), (0.76, 0.88), stretch=2)
    p.line("low", BASSES, 33, held("Bb1 F2 G1 D2 Bb1 C2 F2 A1"), (0.82, 0.92), stretch=2, gain=1)
    p.choir("choir", "s", 33, "F4:2 A4:1 Bb4:1 | C5:4 | Bb4:2 A4:1 G4:1 | F4:4 | F4:2 G4:1 A4:1 | C5:4 | C5:4 | A4:4", (0.68, 1.0), "ah", stretch=2, gain=1)
    p.choir("choir", "a", 33, "D4:4 | F4:4 | D4:4 | D4:4 | D4:4 | G4:4 | F4:4 | E4:4", (0.68, 0.98), "ah", stretch=2, gain=1)
    p.choir("choir", "t", 33, "Bb3:4 | A3:4 | Bb3:4 | A3:4 | Bb3:4 | E4:4 | A3:4 | C#4:4", (0.68, 0.98), "ah", stretch=2, gain=1)
    p.choir("choir", "b", 33, "Bb2:4 | F3:4 | G2:4 | D3:4 | Bb2:4 | C3:4 | F3:4 | A2:4", (0.68, 0.98), "ah", stretch=2, gain=1)

    # -- 49-56: unison, blow for blow ----------------------------------------------------------
    p.line("horns", HORNS, 49, THEME_1 + " | " + THEME_2, (0.88, 0.94), legato=False, gain=2)
    p.line("brass", TROMBONES, 49, THEME_1 + " | " + THEME_2, (0.80, 0.90), legato=False, shift=-12, gain=1)
    p.line("strings", CELLOS, 49, THEME_1 + " | " + THEME_2, (0.86, 0.90), legato=False, shift=-12, gain=1)
    p.line("strings", VIOLAS, 49, THEME_1 + " | " + THEME_2, (0.86, 0.90), legato=False)
    p.line("strings", VIOLINS2, 49, THEME_1 + " | " + THEME_2, (0.86, 0.92), legato=False)
    p.line("strings", VIOLINS1, 53, THEME_2, (0.88, 0.96), shift=12, legato=False, gain=1)
    p.line("low", BASSES, 49, held("D2 F2 Bb1 C2 G1 Bb1 Eb2 A1"), (0.82, 0.88), gain=1)
    p.line("brass", TUBA, 49, held("D2 F2 Bb1 C2 G1 Bb1 Eb2 A1"), (0.76, 0.86))
    p.hits("brass", TRUMPETS_STAC, 49, "[D4 A4]:1/2! r:3/2 [D4 G4]:1/2 r:1/2 [D4 A4]:1/2 r:1/2 | [F4 C5]:1/2! r:5/2 [F4 Bb4]:1/2 r:1/2 | [F4 A4]:1/2! r:3/2 F4:1/2 r:1/2 [D4 G4]:1/2 r:1/2 | [E4 C5]:1/2! r:3/2 [E4 G4]:1/2 [E4 G4]:1/2 [G4 C5]:1", 0.80)

    _percussion(p)


def _percussion(p: Player) -> None:
    beat = 4
    # The big drums: a row of large, low drums with mallets.
    big = {"players": 3, "tune": -5, "spread": 0.45, "group": "drums", "name": "giant", "gain": 1}
    small = {"players": 2, "tune": -2, "spread": 0.6, "group": "drums", "name": "tenor", "gain": -5}
    boom = {"players": 1, "tune": -3, "group": "drums", "name": "bassdrum.big", "gain": 1}
    a, a2, fill = "X.....x.....X.x.", "X..x..x.....X.x.", "X..x..X..x..XxXx"
    b, b2 = "X..x..X.x...X.x.", "X..x..X.x.x.X.xx"
    ghost, ghost2 = "o.xo.ox.o.xo.oxo", "o.xo.ox.oxxoxoxx"
    p.drums(bar=1, pattern=f"{a} {a} {a} {a2} {a} {a2} {b} {fill}", dyn=(0.66, 0.84), **big)
    p.drums(bar=3, pattern=f"{ghost} {ghost} {ghost} {ghost} {ghost2} xxxxxxxxXxxxXxXx", dyn=(0.42, 0.70), **small)
    p.drums(bar=1, pattern="X............... ................ X............... ................ X............... ................ X............... X.......X.......", dyn=0.78, **boom)
    p.drums(bar=9, pattern=" ".join([a, a2, a, b] * 3 + [a, b2, b, fill]), dyn=(0.80, 0.90), **big)
    p.drums(bar=9, pattern=" ".join([ghost, ghost, ghost, ghost2] * 3 + [ghost2, ghost2, ghost2, "xxxxxxxxXxxxXxXx"]), dyn=(0.55, 0.74), **small)
    p.drums(bar=9, pattern=" ".join(["X...............", "........X......."] * 8), dyn=(0.80, 0.88), **boom)
    # The heartbeat of the abyss.
    p.drums(bar=25, pattern="X..x............ X..x............ X..x............ X..x............ X..x....X..x.... X..x....X..x....", dyn=(0.66, 0.74), **boom)
    p.drums(bar=29, pattern="................ ............x.x. x...x...x...x... x.x.x.x.xxxxxxxx", dyn=(0.5, 0.90), **big)
    p.drums(bar=31, pattern="oooooooooooooooo xxxxxxxxxxxxxxxx", dyn=(0.45, 0.86), **small)
    p.drums(bar=33, pattern=" ".join([b, a2, b, b2] * 3 + [b, b2, b2, fill]), dyn=(0.80, 0.98), **big)
    p.drums(bar=33, pattern=" ".join([ghost2, ghost, ghost2, ghost2] * 4), dyn=(0.60, 0.82), **small)
    p.drums(bar=33, pattern=" ".join(["X...........x...", "........X......."] * 8), dyn=(0.82, 0.94), **boom)
    # Blow for blow with the theme, then the way back.
    p.drums(bar=49, pattern="X.......X...X... X...........X... X.......X...X... X.......X.X.X.X.", dyn=0.94, **big)
    p.drums(bar=49, pattern="X............... X............... X............... X............... X............... X............... X............... X.......X.......", dyn=0.90, **boom)
    p.drums(bar=53, pattern=f"{b} {b2} {b2} {fill}", dyn=(0.88, 0.96), **big)
    p.drums(bar=53, pattern=f"{ghost} {ghost2} {ghost2} xxxxxxxxXxXxXxXx", dyn=(0.60, 0.84), **small)
    # Timpani on the root.
    p.hits("drums", TIMPANI, 9, " | ".join(f"{n}:3! {n}:1 | {n}:4" for n in "D3 F2 Bb2 C3 G2 Bb2 Eb3".split()) + " | A2:2 A2:2 | A2:1 A2:1 A2:1/2 A2:1/2 A2:1/2 A2:1/2", 0.74)
    p.hits("drums", TIMPANI, 33, " | ".join(f"{n}:3! {n}:1 | {n}:2 {n}:2" for n in "Bb2 F2 G2 D3 Bb2 C3 F2 A2".split()), 0.80)
    p.hits("drums", TIMPANI, 49, "D3:2! G2:1 A2:1 | C3:3! Bb2:1 | Bb2:2! F2:1 G2:1 | C3:4! | G2:4! | Bb2:4! | Eb3:4! | A2:1! A2:1 A2:1/2 A2:1/2 A2:1/2 A2:1/2", 0.82)
    # Metal.
    for bar, name, d in ((9, "swell.2", 0.62), (17, "swell.2", 0.62), (33, "swell.4", 0.86), (41, "swell.2", 0.66), (49, "swell.2", 0.7), (57, "swell.2", 0.62)):
        p.swell("metal", name, (bar - 1) * beat, d)
    crash = {"group": "metal", "name": "crash", "gain": -5}
    for bar, d in ((1, 0.55), (9, 0.75), (17, 0.7), (33, 0.92), (41, 0.8), (49, 0.85), (53, 0.7)):
        p.drums(bar=bar, pattern="x...............", dyn=d, pan=0.25 if bar % 16 == 1 else -0.2, **crash)
    p.drums("metal", "gong", 33, "x...............", 0.78, gain=-5)
    p.drums("metal", "gong", 25, "x...............", 0.55, gain=-6)


def play_final(stage: Stage) -> None:
    """Last life: a chanting choir, anvil, more drums, fast violins, fanfares."""
    p = Player(stage, seed=37)
    part = lambda a, b: CHORDS[a - 1 : b]  # noqa: E731

    p.hits("ostinato", VIOLINS_SPIC, 1, figure(part(1, 8), HIGH, FLY, "!...!...!...!..."), (0.62, 0.78))
    p.hits("ostinato", VIOLINS_SPIC, 9, figure(part(9, 24), HIGH, FLY, "!...!...!...!..."), (0.70, 0.82))
    p.hits("ostinato", VIOLINS_SPIC, 27, figure(part(27, 32), HIGH, FLY, "!...!...!...!..."), (0.42, 0.86))
    p.hits("ostinato", VIOLINS_SPIC, 33, figure(part(33, 48), HIGH, FLY, "!...!...!...!..."), 0.84)
    p.hits("ostinato", VIOLINS_SPIC, 53, figure(part(53, 56), HIGH, FLY, "!...!...!...!..."), (0.76, 0.90))
    p.hits("ostinato", BASSES_SPIC, 25, figure(part(25, 32), BASS, PULSE), (0.5, 0.8))
    p.hits("ostinato", CELLOS_SPIC, 25, figure(part(25, 28), LOW, RUN_A), (0.46, 0.6))

    # The chant: short blows on 3+3+2, four voices.
    for first, last, loud in ((1, 8, (0.66, 0.84)), (9, 16, (0.74, 0.84)), (25, 32, (0.55, 0.92)), (49, 56, (0.88, 0.96))):
        chords = part(first, last)
        for voice in "satb":
            text = " | ".join(_chant(CHANT[c][voice], i) for i, c in enumerate(chords))
            p.choir("choir", voice, first, text, loud, "ah", hard=True, singers=8)
    for first, last in ((17, 24), (33, 48)):
        chords = part(first, last)
        for voice in "satb":
            text = " | ".join(f"{CHANT[c][voice]}:3/2! {CHANT[c][voice]}:3/2 {CHANT[c][voice]}:1" for c in chords)
            p.choir("choir", voice, first, text, 0.88, "ah", hard=True, singers=8)

    # Fanfares between the phrases of the theme.
    call = "r:2 {0}:1/2! {0}:1/4 {0}:1/4 {1}:1/2! {1}:1/2 | {2}:1! r:3"
    for bar, notes in ((11, ("[F4 A4]", "[A4 C5]", "[F4 C5]")), (15, ("[E4 G4]", "[G4 C5]", "[G4 E5]")), (19, ("[D4 F4]", "[F4 Bb4]", "[F4 D5]")), (23, ("[E4 A4]", "[C#4 A4]", "[E4 A4]")), (35, ("[F4 A4]", "[A4 C5]", "[A4 F5]")), (39, ("[D4 F4]", "[F4 A4]", "[A4 D5]")), (43, ("[E4 G4]", "[G4 C5]", "[G4 E5]")), (47, ("[E4 A4]", "[A4 C#5]", "[A4 E5]"))):
        p.hits("brass", TRUMPETS_STAC, bar, call.format(*notes), 0.86)
        p.hits("brass", HORNS_STAC, bar, call.format(*notes), 0.80, shift=-12)
    p.hits("brass", TROMBONES_STAC, 1, " | ".join(f"{CHANT[c]['b']}:3/2! {CHANT[c]['b']}:3/2 {CHANT[c]['b']}:1" for c in part(1, 8)), (0.7, 0.85))
    p.hits("brass", TROMBONES_STAC, 25, " | ".join(f"{CHANT[c]['b']}:3/2! {CHANT[c]['b']}:3/2 {CHANT[c]['b']}:1" for c in part(25, 32)), (0.6, 0.9))

    big = {"players": 3, "tune": -7, "spread": 0.6, "group": "drums", "name": "giant"}
    row = {"players": 3, "tune": -1, "spread": 0.8, "group": "drums", "name": "tom", "gain": -3}
    drive, drive2 = "X.xxX.xxX.xxX.xx", "XxxxX.xxXxxxXxXx"
    p.drums(bar=1, pattern=" ".join([drive, drive, drive, drive2] * 6), dyn=(0.62, 0.78), **row)
    p.drums(bar=25, pattern=" ".join([drive, drive, drive, drive2] * 2), dyn=(0.42, 0.88), **row)
    p.drums(bar=33, pattern=" ".join([drive, drive2] * 8), dyn=0.80, **row)
    p.drums(bar=49, pattern=" ".join(["X.......X...X...", "X...........X.xx", "X.......X...X...", "X...X.X.X.X.XXXX", drive, drive2, drive2, drive2]), dyn=0.86, **row)
    p.drums(bar=1, pattern=" ".join(["....x.......x..."] * 24), dyn=(0.72, 0.84), **big)
    p.drums(bar=33, pattern=" ".join(["....x.......x.x."] * 16), dyn=0.86, **big)
    p.drums("metal", "anvil", 1, " ".join(["....x.......x..."] * 24), 0.62, gain=-9, pan=-0.3)
    p.drums("metal", "anvil", 33, " ".join(["....x.......x..."] * 16), 0.72, gain=-9, pan=-0.3)
    p.hits("bells", BELLS, 1, "D4:4 | r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | A3:4 | D4:4", 0.7, gain=-4)
    p.hits("bells", BELLS, 25, "D4:4 | r:4 | r:4 | r:4 | D4:4 | r:4 | r:4 | A3:4", 0.7, gain=-4)
    p.hits("bells", BELLS, 49, "D4:4 | r:4 | r:4 | r:4 | D4:4 | r:4 | r:4 | A3:4", 0.7, gain=-4)


CHANT = {
    "Dm": {"s": "A4", "a": "F4", "t": "D4", "b": "D3"},
    "Bb": {"s": "Bb4", "a": "F4", "t": "D4", "b": "Bb2"},
    "F": {"s": "A4", "a": "F4", "t": "C4", "b": "F3"},
    "C": {"s": "G4", "a": "E4", "t": "C4", "b": "C3"},
    "Gm": {"s": "Bb4", "a": "G4", "t": "D4", "b": "G2"},
    "Eb": {"s": "Bb4", "a": "G4", "t": "Eb4", "b": "Eb3"},
    "A": {"s": "A4", "a": "E4", "t": "C#4", "b": "A2"},
    "Eb/D": {"s": "Bb4", "a": "G4", "t": "Eb4", "b": "Eb3"},
    "Gm/D": {"s": "Bb4", "a": "G4", "t": "D4", "b": "D3"},
}


def _chant(note: str, i: int) -> str:
    if i % 4 == 3:
        return f"{note}:3/2! {note}:3/2 {note}:1/2 {note}:1/2"
    return f"{note}:3/2! {note}:3/2 {note}:1" if i % 2 == 0 else f"{note}:3/2! {note}:5/2"
