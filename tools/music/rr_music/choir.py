"""A choir made of single voices.

There is no free recording of a choir that fits, so every singer is calculated: a pulse-like source
with its own pitch drift and vibrato, sent through the resonances of a throat (formants). What makes
it a choir is the difference between the singers: each has a slightly different tuning, throat size,
start and place on the stage.
"""

import numpy as np
from scipy import fft

from .dsp import SR
from .samples import midi_to_hz

# Resonances per voice and vowel: (Hz, dB, bandwidth Hz).
VOWELS = {
    "ah": {
        "s": [(800, 0, 80), (1150, -6, 90), (2900, -26, 120), (3900, -22, 130), (4950, -44, 140)],
        "a": [(800, 0, 80), (1150, -4, 90), (2800, -20, 120), (3500, -30, 130), (4950, -50, 140)],
        "t": [(650, 0, 80), (1080, -6, 90), (2650, -9, 120), (2900, -10, 130), (3250, -22, 140)],
        "b": [(600, 0, 70), (1040, -7, 80), (2250, -11, 110), (2450, -11, 120), (2750, -20, 130)],
    },
    "oh": {
        "s": [(450, 0, 60), (800, -10, 80), (2830, -26, 110), (3800, -26, 130), (4950, -50, 140)],
        "a": [(450, 0, 60), (800, -9, 80), (2830, -20, 110), (3500, -30, 130), (4950, -50, 140)],
        "t": [(400, 0, 50), (800, -10, 80), (2600, -14, 110), (2800, -14, 120), (3000, -26, 130)],
        "b": [(400, 0, 50), (750, -10, 80), (2400, -20, 110), (2600, -20, 120), (2900, -38, 130)],
    },
    "oo": {
        "s": [(340, 0, 60), (700, -15, 70), (2700, -36, 170), (3800, -40, 180), (4950, -60, 200)],
        "a": [(330, 0, 60), (700, -12, 70), (2530, -32, 170), (3500, -40, 180), (4950, -60, 200)],
        "t": [(350, 0, 50), (600, -14, 70), (2700, -22, 150), (2900, -22, 160), (3300, -30, 180)],
        "b": [(350, 0, 50), (600, -14, 70), (2400, -30, 150), (2675, -30, 160), (2950, -38, 180)],
    },
}
WIDTH = {"s": (-0.75, 0.05), "a": (-0.15, 0.6), "t": (-0.55, 0.25), "b": (0.0, 0.8)}


def _throat(f: np.ndarray, voice: str, vowel: str, size: float, bright: float) -> np.ndarray:
    """Gain per frequency of one singer. `bright` 0..1: loud singing opens the high resonances."""
    g = np.zeros_like(f)
    for i, (at, level, width) in enumerate(VOWELS[vowel][voice]):
        at = at * size
        width = width * 1.6
        lift = (bright - 0.6) * (0 if i == 0 else 5 if i == 1 else 11)
        shape = 1 / np.sqrt(1 + ((f - at) / (width / 2) * (1 + at / np.maximum(f, 40)) / 2) ** 2)
        g += 10 ** ((level + lift) / 20) * shape
    return g + 0.012 / (1 + (f / 900) ** 2)


def _wander(rng: np.random.Generator, n: int, seconds: float) -> np.ndarray:
    """Slow random curve with a deviation of 1."""
    k = max(4, int(n / SR / seconds) + 4)
    knots = rng.standard_normal(k)
    return np.interp(np.arange(n) / n * (k - 1), np.arange(k), knots).astype(np.float32)


def sing(
    voice: str,
    midi: float,
    seconds: float,
    dyn: np.ndarray,
    rng: np.random.Generator,
    vowel: str = "ah",
    hard: bool = False,
    singers: int = 9,
) -> np.ndarray:
    """One note of one part. `dyn` is the loudness 0..1 along the note; `hard` starts like "dah"."""
    release = 0.16 if hard else 0.34
    n = int((seconds + release + 0.1) * SR)
    f = np.maximum(fft.rfftfreq(n, 1 / SR), 1).astype(np.float32)
    t = np.arange(n, dtype=np.float32) / SR
    bright = float(np.mean(dyn))
    hz = float(midi_to_hz(midi))
    out = np.zeros((n, 2), np.float32)
    lo, hi = WIDTH[voice]
    top = max(3, int(7500 / hz))
    k = np.arange(1, top + 1)
    size = 4096
    level = np.interp(np.arange(n) / max(1, seconds * SR), np.linspace(0, 1, len(dyn)), dyn).astype(np.float32)
    for i in range(singers):
        late = abs(rng.normal(0, 0.012 if hard else 0.035))
        cents = rng.normal(0, 13) + 7 * _wander(rng, n, 0.35) + 5 * _wander(rng, n, 0.06)
        depth = rng.uniform(18, 48) * np.clip((t - 0.15) / 0.6, 0, 1)
        cents = cents + depth * np.sin(2 * np.pi * rng.uniform(5.0, 6.3) * t + rng.uniform(0, 6.3))
        # Singers slide into the note from slightly below.
        cents = cents - rng.uniform(20, 70) * np.exp(-t / 0.05)
        phase = np.cumsum(hz * 2 ** (cents / 1200) / SR) + rng.random()
        # Source: falls by about 9 dB per octave, less when loud.
        slope = 1.55 - 0.45 * bright
        amp = k**-slope * (1 + 0.25 * rng.standard_normal(top))
        turn = rng.uniform(0, 0.9, top)
        table = np.sum(amp[:, None] * np.cos(2 * np.pi * (k[:, None] * np.arange(size) / size) + turn[:, None] * k[:, None]), axis=0)
        table = np.append(table, table[0]).astype(np.float32)
        p = (phase % 1) * size
        j = p.astype(np.int32)
        source = table[j] + (p - j).astype(np.float32) * (table[j + 1] - table[j])
        source *= 1 + 0.07 * _wander(rng, n, 0.12)
        breath = rng.standard_normal(n).astype(np.float32) * (0.05 + (0.35 * np.exp(-t / 0.03) if hard else 0))
        spectrum = fft.rfft((source + breath).astype(np.float32))
        throat = rng.normal(1.0, 0.035)
        voiced = fft.irfft(spectrum * _throat(f, voice, vowel, throat, bright), n).astype(np.float32)
        if hard:
            # The mouth opens: from a closed "oo" to the vowel within 70 ms.
            closed = fft.irfft(spectrum * _throat(f, voice, "oo", throat, bright), n).astype(np.float32)
            mix = np.clip((t - late) / 0.07, 0, 1)
            voiced = voiced * mix + closed * (1 - mix)
        attack = 0.028 if hard else rng.uniform(0.09, 0.2)
        rise = np.clip((t - late) / attack, 0, 1)
        fall = np.clip((seconds + release * rng.uniform(0.7, 1.1) - t) / release, 0, 1)
        shape = np.sin(rise * np.pi / 2) ** 2 * np.sin(fall * np.pi / 2) ** 2
        if hard:
            shape = shape * (0.72 + 0.28 * np.exp(-np.maximum(t - late, 0) / 0.12))
        voiced *= shape * level
        pan = lo + (hi - lo) * (i + rng.uniform(0.2, 0.8)) / singers
        angle = (pan + 1) * np.pi / 4
        out[:, 0] += voiced * np.cos(angle)
        out[:, 1] += voiced * np.sin(angle)
    return out
