"""From the score to the file: record, mix, master, encode."""

import hashlib
import json
import resource
import subprocess
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from types import ModuleType

import numpy as np

from . import battle, jingles, menu, samples
from .dsp import SR, db, eq, fade, glue, hall, limit, narrow, reverb, ride, ring_filter, saturate
from .orchestra import GROUPS
from .paths import CACHE, WEB
from .perform import Stage

RENDER = CACHE / "render"
FILES = WEB / "public" / "assets" / "music"
MANIFEST = WEB / "src" / "audio" / "music.json"
# A bit of the ring before and after the loop: MP3 encoders add silence at the start, and decoders
# disagree about removing it. As the music repeats exactly, any window of the length of the loop is
# seamless, wherever it begins.
MARGIN = 0.25


@dataclass
class Piece:
    score: ModuleType
    play: Callable[[Stage], None]
    # Loudness of the groups against each other (LU, 0 = the leading ones).
    balance: dict[str, float]
    lufs: float
    # Average bit rate in kbit/s.
    rate: int
    # How much of the difference between loud and soft passages is evened out (0..1).
    ride: float
    # For pieces that end: seconds until silence.
    ends: float = 0.0
    bars: int = 0


PIECES = {
    "menu": Piece(
        menu,
        menu.play,
        {"strings": 0, "horns": -1.5, "brass": -5, "choir": -2.5, "low": -5, "harp": -7, "celesta": -13, "wind": -10, "drums": -6, "metal": -9, "bells": -18},
        -17.5,
        112,
        0.38,
    ),
    "battle": Piece(
        battle,
        battle.play,
        {"ostinato": -2.5, "strings": -2.5, "horns": -0.5, "brass": -3, "choir": -3, "low": -7, "drums": -1, "metal": -7.5},
        -16.5,
        118,
        0.3,
    ),
    "final": Piece(
        battle,
        battle.play_final,
        {"ostinato": -4, "choir": 0, "brass": -7, "drums": -2.5, "metal": -12, "bells": -12},
        -19.5,
        88,
        0.2,
    ),
    "win": Piece(
        jingles,
        jingles.play_win,
        {"strings": -2.5, "horns": -1, "brass": 0, "choir": -4, "low": -6, "drums": -3, "metal": -11, "harp": -14, "bells": -14},
        -15.5,
        112,
        0.0,
        ends=6.0,
        bars=8,
    ),
    "lose": Piece(
        jingles,
        jingles.play_lose,
        {"strings": -1, "horns": 0, "brass": -7, "choir": -5, "low": -5, "drums": -8, "metal": -16, "harp": -12},
        -17.5,
        112,
        0.0,
        ends=6.0,
        bars=8,
    ),
}


def say(text: str) -> None:
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024
    print(f"[{time.strftime('%H:%M:%S')} {peak} MB] {text}", file=sys.stderr, flush=True)


def stage_of(piece: str, only: set[str] | None = None) -> Stage:
    p = PIECES[piece]
    return Stage(p.score.BPM, p.bars or p.score.BARS, only=only, rubato=getattr(p.score, "RUBATO", []))


def record(piece: str, only: set[str] | None = None) -> None:
    """Plays the score group by group, so that only one track is in memory."""
    names = sorted(only or PIECES[piece].balance)
    folder = RENDER / piece
    folder.mkdir(parents=True, exist_ok=True)
    for name in names:
        stage = stage_of(piece, {name})
        PIECES[piece].play(stage)
        np.save(folder / f"{name}.npy", stage.track(name))
        say(f"{piece}: {name} recorded")
    samples.forget()


def k_weight(x: np.ndarray) -> np.ndarray:
    """The ear's weighting of ITU-R BS.1770 as a gain curve."""
    return ring_filter(x.copy(), eq(len(x), [("hp", 38, 2), ("high", 1500, 4.0)]))


def lufs(x: np.ndarray) -> float:
    """Gated loudness, brought into line with `ebur128` of ffmpeg."""
    hop = SR // 10
    y = k_weight(x)
    n = len(y) // hop
    power = np.sum(np.mean(y[: n * hop].reshape(n, hop, 2) ** 2, axis=1), axis=1)
    block = np.convolve(np.concatenate([power, power[:3]]), np.ones(4) / 4, "valid")
    level = -1.4 + 10 * np.log10(np.maximum(block, 1e-12))
    level = level[level > -70]
    if len(level) == 0:
        return -99.0
    gate = 10 * np.log10(np.mean(10 ** (level / 10))) - 10
    return float(10 * np.log10(np.mean(10 ** (level[level > gate] / 10))))


def tracks(piece: str):
    """The groups at their level in the mix, one after the other."""
    for name, wanted in PIECES[piece].balance.items():
        path = RENDER / piece / f"{name}.npy"
        if not path.exists():
            continue
        x = np.load(path)
        level, send, bands = GROUPS[name]
        ring_filter(x, eq(len(x), bands))
        x *= db(-24 + wanted + level - lufs(x))
        yield name, x, send


def master(piece: str) -> np.ndarray:
    p = PIECES[piece]
    dry = wet = None
    for _, x, send in tracks(piece):
        if dry is None or wet is None:
            dry, wet = np.zeros_like(x), np.zeros_like(x)
        dry += x
        wet += x * db(send)
    assert dry is not None and wet is not None
    n = len(dry)
    # The hall: no rumble, no hiss, and a little less of the muddy middle.
    ring_filter(wet, eq(n, [("hp", 90, 2), ("bell", 350, -2, 1.4), ("lp", 9000, 1)]))
    # One at a time in memory: this is the biggest moment of the whole production.
    store = RENDER / piece / "dry.npy"
    np.save(store, dry)
    del dry
    mix = reverb(wet, hall())
    del wet
    mix += np.load(store, mmap_mode="r")
    store.unlink()
    ring_filter(mix, eq(n, [("hp", 30, 3), ("bell", 280, -1.2, 1.2), ("bell", 3200, 1.5, 2.2), ("high", 6000, 6.0)]))
    narrow(mix, -3.5, 140)
    mix *= db(-18 - lufs(mix))
    ride(mix, -18, p.ride)
    glue(mix, -19, 1.8, 0.25)
    saturate(mix, 1.1)
    if p.ends:
        # Not a ring: starts from silence and fades away with the hall.
        # The bows and lips start a little before the first beat.
        mix = np.roll(mix, int(0.07 * SR), axis=0)[: int(p.ends * SR)]
        mix[: int(0.01 * SR)] *= fade(int(0.01 * SR))[:, None]
        out = int(1.6 * SR)
        mix[-out:] *= fade(out)[::-1][:, None] ** 2
    deepest = 0.0
    for _ in range(3):
        mix *= db(p.lufs - lufs(mix))
        mix, reduced = limit(mix, -2.0)
        deepest = min(deepest, reduced)
    say(f"{piece}: mastered, {lufs(mix):.1f} LUFS, limiter at most {deepest:.1f} dB")
    np.save(RENDER / f"{piece}.npy", mix)
    return mix


def encode(piece: str, target) -> None:
    """Writes the piece as MP3, which every browser of the last ten years can decode."""
    x = np.load(RENDER / f"{piece}.npy")
    if not PIECES[piece].ends:
        k = int(MARGIN * SR)
        x = np.concatenate([x[-k:], x, x[:k]])
    command = ["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-"]
    command += ["-map_metadata", "-1", "-c:a", "libmp3lame", "-abr", "1", "-b:a", f"{PIECES[piece].rate}k"]
    command += ["-compression_level", "0", "-id3v2_version", "0", "-write_id3v1", "0", str(target)]
    subprocess.run(command, input=x.astype("<f4").tobytes(), check=True)


def publish() -> None:
    FILES.mkdir(parents=True, exist_ok=True)
    for old in FILES.glob("*.mp3"):
        old.unlink()
    table = {}
    total = 0
    for piece, p in PIECES.items():
        temporary = RENDER / f"{piece}.mp3"
        encode(piece, temporary)
        data = temporary.read_bytes()
        name = f"{piece}.{hashlib.sha256(data).hexdigest()[:8]}.mp3"
        (FILES / name).write_bytes(data)
        total += len(data)
        seconds = len(np.load(RENDER / f"{piece}.npy", mmap_mode="r")) / SR
        table[piece] = {"file": name, "bytes": len(data), "seconds": round(seconds, 6)}
        if not p.ends:
            table[piece]["start"] = MARGIN
    MANIFEST.write_text(json.dumps(table, indent=2) + "\n")
    say(f"{total / 1e6:.2f} MB published")
