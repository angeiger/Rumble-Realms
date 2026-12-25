"""Looks at what cannot be heard here: `check.py harmony|sound|picture|seam [piece ...]`.

harmony  notes of the score that rub against each other or against the chord
sound    loudness, peaks, balance of bands and groups, clicks, width, loudness over time
groups   how loud the sections are against each other, every four bars
picture  spectrogram and loudness as PNG in the cache
seam     the encoded files, decoded again: length, true peak, step at the loop point
"""

import argparse
import json
import subprocess

import numpy as np
from scipy.signal import stft

from rr_music import produce
from rr_music.dsp import SR, eq, ring_filter

NAMES = "C C# D Eb E F F# G Ab A Bb B".split()
TONES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def name(m: int) -> str:
    return f"{NAMES[m % 12]}{m // 12 - 1}"


def chord_tones(chord: str) -> set[int]:
    top, _, bass = chord.partition("/")
    root = (TONES[top[0]] + (-1 if top[1:2] == "b" else 0)) % 12
    out = {root, (root + (3 if top.endswith("m") else 4)) % 12, (root + 7) % 12}
    return out | ({TONES[bass[0]] % 12} if bass in ("D", "C") else set())


def harmony(piece: str) -> None:
    p = produce.PIECES[piece]
    stage = produce.stage_of(piece, set())
    p.play(stage)
    chords = getattr(p.score, {"win": "WIN_CHORDS", "lose": "LOSE_CHORDS"}.get(piece, "CHORDS"))
    notes = sorted(stage.log, key=lambda e: e[2])
    seen = set()
    print(f"## {piece}: {len(notes)} notes")
    for _, which, beat, length, midi, _ in notes:
        chord = chords[min(int(beat // 4), len(chords) - 1)]
        if p.ends and "/" in chord:
            chord = chord.split("/")[int(beat % 4 >= 2)]
        if length >= 1 and midi % 12 not in chord_tones(chord):
            print(f"  bar {beat / 4 + 1:6.2f} {chord:5} {which:14} {name(midi):4} for {length:g} beats is not in the chord")
    for i, a in enumerate(notes):
        for b in notes[i + 1 :]:
            if b[2] >= a[2] + a[3]:
                break
            both = min(a[2] + a[3], b[2] + b[3]) - b[2]
            if both >= 1 and abs(a[4] - b[4]) in (1, 13):
                key = (round(b[2]), a[4], b[4])
                if key not in seen:
                    seen.add(key)
                    print(f"  bar {b[2] / 4 + 1:6.2f} {a[1]} {name(a[4])} against {b[1]} {name(b[4])} for {both:g} beats")


BANDS = [(20, 60), (60, 120), (120, 250), (250, 500), (500, 1000), (1000, 2000), (2000, 4000), (4000, 8000), (8000, 16000)]


def sound(piece: str) -> None:
    x = np.load(produce.RENDER / f"{piece}.npy")
    print(f"## {piece}: {len(x) / SR:.2f} s, {produce.lufs(x):.1f} LUFS, peak {20 * np.log10(np.abs(x).max()):.1f} dBFS")
    power = np.mean(np.abs(np.fft.rfft(x, axis=0)) ** 2, axis=1)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    total = power.sum()
    print("  bands dB:", " ".join(f"{a}-{b}:{10 * np.log10(power[(f >= a) & (f < b)].sum() / total):.1f}" for a, b in BANDS))
    mid, side = x.mean(axis=1), (x[:, 0] - x[:, 1]) / 2
    print(f"  side/mid {20 * np.log10(np.std(side) / np.std(mid)):.1f} dB, correlation {np.corrcoef(x.T)[0, 1]:.2f}")
    p = produce.PIECES[piece]
    bar = len(x) / (produce.stage_of(piece).bars if not p.ends else 12)
    y = produce.k_weight(x)
    levels = [10 * np.log10(np.mean(np.sum(y[int(i * bar) : int((i + 1) * bar)] ** 2, axis=1)) + 1e-9) - 0.7 for i in range(int(len(x) / bar + 0.5))]
    print("  bars LUFS:", " ".join(f"{v:.0f}" for v in levels))
    high = ring_filter(x.copy(), eq(len(x), [("hp", 12000, 4)])) if len(x) % 2 == 0 else x
    step = np.abs(high).max(axis=1)
    local = np.sqrt(np.convolve(step**2, np.ones(2001) / 2001, "same")) + 1e-5
    worst = np.argsort(step / local)[-3:]
    print("  sharpest clicks (x local level):", " ".join(f"{i / SR:.2f}s:{step[i] / local[i]:.0f}" for i in worst))


def groups(piece: str) -> None:
    """Loudness of every group per four bars, in LU against the whole mix at that place."""
    p = produce.PIECES[piece]
    bars = produce.stage_of(piece).bars
    step = 1 if p.ends else 4
    table = {}
    for name, x, _ in produce.tracks(piece):
        y = np.sum(produce.k_weight(x) ** 2, axis=1)
        table[name] = [y[int(len(y) * i / bars) : int(len(y) * (i + step) / bars)].mean() for i in range(0, bars, step)]
    whole = np.sum(list(table.values()), axis=0)
    print(f"## {piece}: groups, bars " + " ".join(f"{i + 1:4}" for i in range(0, bars, step)))
    for name, row in table.items():
        print(f"  {name:10}         " + " ".join(f"{10 * np.log10(v / w + 1e-9):4.0f}" for v, w in zip(row, whole)))


def picture(piece: str) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    x = np.load(produce.RENDER / f"{piece}.npy")
    fig, (top, low) = plt.subplots(2, 1, figsize=(16, 9), height_ratios=[4, 1], sharex=True)
    f, t, z = stft(x.mean(axis=1), SR, nperseg=4096, noverlap=2048)
    level = 20 * np.log10(np.abs(z) + 1e-7)
    top.pcolormesh(t, f[1:], level[1:], vmin=-100, vmax=-25, cmap="magma", rasterized=True)
    top.set_yscale("log")
    top.set_ylim(30, 16000)
    hop = SR // 10
    n = len(x) // hop
    low.fill_between(np.arange(n) / 10, 20 * np.log10(np.sqrt(np.mean(x[: n * hop].reshape(n, -1) ** 2, axis=1)) + 1e-5))
    low.plot(np.arange(n) / 10, 20 * np.log10(np.abs(x[: n * hop]).reshape(n, -1).max(axis=1) + 1e-5), "r", lw=0.5)
    low.set_ylim(-50, 0)
    if not produce.PIECES[piece].ends:
        bar = 240 / produce.PIECES[piece].score.BPM
        ticks = np.arange(0, len(x) / SR, bar * 4)
        low.set_xticks(ticks, [f"{int(v / bar) + 1}" for v in ticks])
    fig.tight_layout()
    target = produce.RENDER / f"{piece}.png"
    fig.savefig(target, dpi=70)
    print(target)


def seam(piece: str) -> None:
    entry = json.loads(produce.MANIFEST.read_text())[piece]
    path = produce.FILES / entry["file"]
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-"], capture_output=True, check=True)
    x = np.frombuffer(raw.stdout, "<f4").reshape(-1, 2)
    report = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True, check=True
    ).stderr.split("Summary:")[1]
    values = [line.strip() for line in report.splitlines() if any(k in line for k in ("I:", "LRA:", "Peak:"))]
    print(f"## {piece}: {len(data := path.read_bytes()) / 1000:.0f} kB, {8 * len(data) / len(x) * SR / 1000:.0f} kbit/s, {' '.join(values)}")
    if "start" not in entry:
        print(f"  first and last 10 ms: {np.abs(x[:441]).max():.4f} {np.abs(x[-441:]).max():.4f}")
        return
    a = round(entry["start"] * SR)
    b = a + round(entry["seconds"] * SR)
    # What sounds after the jump has to be what would have come without it.
    for shift in (-1105, 0, 1105):
        want, got = x[b + shift : b + shift + 4410], x[a + shift : a + shift + 4410]
        error = 20 * np.log10(np.sqrt(np.mean((want - got) ** 2)) / np.sqrt(np.mean(want**2)))
        jump = np.abs(x[b + shift - 1] - x[a + shift]).max()
        usual = np.abs(np.diff(x[b + shift - 4410 : b + shift], axis=0)).max()
        print(f"  decoder offset {shift:6}: difference after the jump {error:.1f} dB, step {jump:.4f} (largest nearby {usual:.4f})")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=["harmony", "sound", "groups", "picture", "seam"])
    parser.add_argument("pieces", nargs="*")
    args = parser.parse_args()
    for piece in args.pieces or produce.PIECES:
        globals()[args.what](piece)


if __name__ == "__main__":
    main()
