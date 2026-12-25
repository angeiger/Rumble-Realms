"""Victory and defeat: the motif of the realms as a short scene. Not loops: they end in silence."""

from .orchestra import *  # noqa: F403
from .perform import Player, Stage

BPM, BARS = 112, 4  # 8.6 seconds of room; the files are cut where the hall has died away
WIN_CHORDS = "Bb/C D D D".split()
LOSE_CHORDS = "Gm/A Dm Dm Dm".split()


def play_win(stage: Stage) -> None:
    """D - G - A - c as in the theme, over B flat and C, into a bright D major."""
    p = Player(stage, seed=51)
    full = _bars("D4:1 G4:1/2 A4:1/2 C5:3/2 D5:1/2 | D5:5")
    # The last chord starts strong, steps back and grows once more.
    grow = lambda x: 0.94 - 0.55 * max(0.0, x - 0.44) * (x < 0.6) - 0.09 * (x >= 0.6) + 0.42 * max(0.0, x - 0.6)  # noqa: E731
    p.line("horns", HORNS, 1, full, grow, gain=2)
    p.line("brass", TRUMPETS, 1, _bars("D4:1 G4:1/2 A4:1/2 C5:3/2 E5:1/2 | F#5:5"), grow, gain=-1)
    p.line("strings", VIOLINS1, 1, _bars("D5:1 G5:1/2 A5:1/2 C6:3/2 D6:1/2 | D6:5"), grow, gain=3)
    p.line("strings", VIOLINS2, 1, _bars("Bb4:1 D5:1/2 F5:1/2 G5:3/2 A5:1/2 | A5:5"), grow, gain=1)
    p.line("strings", VIOLAS, 1, _bars("[D4 F4]:2 [E4 G4]:2 | [D4 F#4]:5"), 0.9)
    p.line("strings", CELLOS, 1, _bars("[Bb2 F3]:2 [C3 G3]:2 | [D3 A3]:5"), 0.9)
    p.line("low", BASSES, 1, _bars("Bb1:2 C2:2 | D2:5"), 0.9, gain=1)
    p.line("brass", TUBA, 1, _bars("Bb1:2 C2:2 | D2:5"), 0.86)
    p.line("brass", TROMBONES, 1, _bars("[Bb2 F3 D4]:2 [C3 G3 E4]:2 | [D3 A3 F#4]:5"), grow, gain=-1)
    for voice, text in {"s": "F4:2 G4:2 | A4:5", "a": "D4:2 E4:2 | F#4:5", "t": "Bb3:2 C4:2 | D4:5", "b": "Bb2:2 C3:2 | D3:5"}.items():
        p.choir("choir", voice, 1, _bars(text), grow, "ah", hard=True, gain=1)
    p.hits("drums", TIMPANI, 1, "Bb2:3/2! Bb2:1/2 C3:1 C3:1/2 C3:1/2 | D3:4! | r:4", 0.84)
    p.line("drums", TIMPANI_ROLL, 2, "D3:3 r:1", lambda x: 0.62 + 0.30 * x, swell=0, gain=-3)
    p.drums("drums", "giant", 1, "X.....x.X...x.xx X...............", 0.92, tune=-5, players=3)
    p.drums("drums", "bassdrum.big", 1, "X............... X...............", 0.9, tune=-3, gain=1)
    p.swell("metal", "swell.2", 4, 0.72)
    p.drums("metal", "crash", 2, "x...............", 0.92, gain=-4)
    p.hits("harp", HARP, 1, "r:3 A3:1/8 B3:1/8 C#4:1/8 D4:1/8 E4:1/8 F#4:1/8 G4:1/8 A4:1/8 | [D3 D5]:4", 0.75)
    p.hits("bells", BELLS, 2, "D4:4", 0.75, gain=-5)


def play_lose(stage: Stage) -> None:
    """The sigh of the theme, c - B flat - A, sinks to a low D."""
    p = Player(stage, seed=52)
    p.line("horns", HORNS, 1, _bars("C5:3/2 Bb4:1/2 A4:1 F4:1/2 E4:1/2 | D4:5"), (0.72, 0.40), gain=2)
    p.line("strings", CELLOS, 1, _bars("C4:3/2 Bb3:1/2 A3:1 F3:1/2 E3:1/2 | D3:5"), (0.78, 0.44), gain=2)
    p.line("strings", VIOLINS2, 1, _bars("[D4 G4]:2 [C#4 E4]:2 | [D4 F4]:5"), (0.6, 0.30))
    p.line("strings", VIOLAS, 1, _bars("Bb3:2 A3:2 | A3:5"), (0.62, 0.34))
    p.line("low", BASSES, 1, _bars("G1:2 A1:2 | D2:5"), (0.76, 0.46), gain=1)
    p.line("brass", TROMBONES, 1, _bars("[G2 D3]:2 [A2 E3]:2 | [D3 A2]:5"), (0.6, 0.34), gain=-1)
    p.choir("choir", "t", 1, _bars("D4:2 C#4:2 | D4:5"), (0.6, 0.34), "oh")
    p.choir("choir", "a", 1, _bars("G4:2 E4:2 | F4:5"), (0.56, 0.32), "oh")
    p.choir("choir", "b", 1, _bars("G2:2 A2:2 | D3:5"), (0.62, 0.36), "oh")
    p.hits("drums", TIMPANI, 1, "G2:2! A2:2 | D3:4 | r:4", 0.62)
    p.line("drums", TIMPANI_ROLL, 2, "D3:3 r:1", lambda x: 0.45 - 0.2 * x, swell=0, gain=-3)
    p.drums("drums", "bassdrum.big", 1, "X............... X...............", (0.8, 0.6), tune=-4, gain=1)
    p.drums("metal", "gong", 2, "x...............", 0.45, gain=-6)
    p.hits("harp", HARP, 2, "D2:1/2 A2:1/2 D3:1/2 F3:1/2 A3:2", 0.42)


def _bars(text: str) -> str:
    """Lets the last note of the second bar ring one beat into the third."""
    return text.replace(":5", ":4 | ~:1 r:3")
