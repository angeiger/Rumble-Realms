"""Signal processing. A piece is a ring: what rings on past its end comes back at the beginning.

Everything linear is therefore done with an FFT over the whole length of the loop, which is exactly
the circular convolution a seamless loop needs. Signals are float32 arrays of shape (n, 2).
"""

import numpy as np
from scipy import fft
from scipy.ndimage import minimum_filter1d

SR = 44100


def db(x: float) -> float:
    return 10 ** (x / 20)


def add_ring(ring: np.ndarray, start: int, sig: np.ndarray) -> None:
    """Adds `sig` to the ring; parts beyond its end or before its start wrap around."""
    n = len(ring)
    at = 0
    pos = start % n
    while at < len(sig):
        k = min(n - pos, len(sig) - at)
        ring[pos : pos + k] += sig[at : at + k]
        at += k
        pos = 0


def cubic(src: np.ndarray, pos: np.ndarray) -> np.ndarray:
    """Reads `src` (n, channels) at fractional positions (Catmull-Rom)."""
    i = np.clip(pos.astype(np.int64), 1, len(src) - 3)
    f = (pos - i).astype(np.float32)[:, None]
    a, b, c, d = src[i - 1], src[i], src[i + 1], src[i + 2]
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))


def fade(n: int) -> np.ndarray:
    """Rises from 0 to 1 like a quarter of a sine (equal power)."""
    return np.sin(np.linspace(0, np.pi / 2, max(1, n), dtype=np.float32))


def freqs(n: int) -> np.ndarray:
    return np.maximum(fft.rfftfreq(n, 1 / SR), 1e-3).astype(np.float32)


def ring_filter(x: np.ndarray, gain: np.ndarray) -> np.ndarray:
    """Circular filter with the given gain per frequency (zero phase)."""
    for ch in range(x.shape[1]):
        x[:, ch] = fft.irfft(fft.rfft(x[:, ch]) * gain, len(x))
    return x


def eq(n: int, bands: list[tuple]) -> np.ndarray:
    """Gain curve: ('hp', f, order), ('lp', f, order), ('bell', f, dB, octaves), ('low'|'high', f, dB)."""
    f = freqs(n)
    g = np.ones_like(f)
    for kind, at, *rest in bands:
        r = f / at
        if kind == "hp":
            g *= r ** rest[0] / np.sqrt(1 + r ** (2.0 * rest[0]))
        elif kind == "lp":
            g *= 1 / np.sqrt(1 + r ** (2.0 * rest[0]))
        elif kind == "bell":
            g *= 10 ** (rest[0] / 20 * np.exp(-0.5 * (np.log2(r) / (rest[1] / 2)) ** 2))
        elif kind == "low":
            g *= 10 ** (rest[0] / 20 / (1 + r**2))
        elif kind == "high":
            g *= 10 ** (rest[0] / 20 / (1 + r**-2))
    return g


def hall(seconds: float = 2.7, seed: int = 5) -> list[np.ndarray]:
    """Four impulse responses (left/right to left/right) of a large, warm hall.

    Early reflections come from the walls of a box (image sources), the late part is noise whose
    bands die away at their own speed: lows ring longest, highs are swallowed by the air.
    """
    rng = np.random.default_rng(seed)
    n = int(SR * (seconds * 1.25))
    t = np.arange(n, dtype=np.float32) / SR
    f = freqs(n)
    out = []
    room = np.array([27.0, 46.0, 17.0])
    ears = {0: np.array([12.6, 30.0, 4.0]), 1: np.array([14.4, 30.0, 4.0])}
    source = {0: np.array([8.5, 11.0, 1.8]), 1: np.array([18.5, 11.0, 1.8])}
    centres = [60, 125, 250, 500, 1000, 2000, 4000, 8000, 14000]
    decay = [1.1, 1.12, 1.05, 1.0, 0.95, 0.82, 0.58, 0.34, 0.2]
    for s in (0, 1):
        for e in (0, 1):
            late = np.zeros(n, np.float32)
            spectrum = fft.rfft(rng.standard_normal(n).astype(np.float32))
            logs = np.log2(f)
            for k, c in enumerate(centres):
                lo = -np.inf if k == 0 else np.log2(centres[k - 1])
                hi = np.inf if k == len(centres) - 1 else np.log2(centres[k + 1])
                mid = np.log2(c)
                w = np.interp(logs, [lo if lo > -99 else -20, mid, hi if hi < 99 else 20],
                              [1.0 if k == 0 else 0.0, 1.0, 1.0 if k == len(centres) - 1 else 0.0])
                band = fft.irfft(spectrum * np.sqrt(w), n).astype(np.float32)
                late += band * 10 ** (-3 * t / (seconds * decay[k]))
            build = np.clip((t - 0.022) / 0.075, 0, 1) ** 1.5
            late *= build
            late /= np.sqrt(np.sum(late**2))
            early = np.zeros(n, np.float32)
            for ix in range(-2, 3):
                for iy in range(-2, 3):
                    for iz in range(-1, 2):
                        order = abs(ix) + abs(iy) + abs(iz)
                        if order == 0:
                            continue
                        img = np.array([ix, iy, iz]) * room + np.where(
                            np.array([ix, iy, iz]) % 2 == 0, source[s], room - source[s]
                        )
                        d = np.linalg.norm(img - ears[e])
                        delay = int((d - 19) / 343 * SR + rng.uniform(0, 40))
                        if 0 < delay < n - 40:
                            blur = np.hanning(9 + 6 * order)
                            blur /= blur.sum()
                            early[delay : delay + len(blur)] += blur * 0.72**order * 19 / d * rng.choice([-1, 1])
            early /= np.sqrt(np.sum(early**2))
            same = 1.0 if s == e else 0.75
            out.append((same * (0.50 * early + 0.87 * late)).astype(np.float32))
    return out


def reverb(x: np.ndarray, irs: list[np.ndarray]) -> np.ndarray:
    """Circular convolution of the ring with the hall."""
    n = len(x)
    wet = np.zeros_like(x)
    for s in (0, 1):
        source = fft.rfft(x[:, s])
        for e in (0, 1):
            ir = np.zeros(n, np.float32)
            part = irs[2 * s + e]
            for at in range(0, len(part), n):
                piece = part[at : at + n]
                ir[: len(piece)] += piece
            wet[:, e] += fft.irfft(source * fft.rfft(ir), n)
    return wet


def smooth_ring(x: np.ndarray, seconds: float) -> np.ndarray:
    """Circular moving average with a bell-shaped window."""
    n = len(x)
    k = min(n // 2 * 2 - 1, int(seconds * SR) | 1)
    w = np.zeros(n, np.float32)
    bell = np.hanning(k + 2)[1:-1]
    w[:k] = bell / bell.sum()
    w = np.roll(w, -(k // 2))
    return fft.irfft(fft.rfft(x.astype(np.float32)) * fft.rfft(w), n).astype(np.float32)


def glue(x: np.ndarray, threshold: float, ratio: float, seconds: float = 0.12) -> np.ndarray:
    """Gentle bus compression by the smoothed level. Threshold in dBFS (RMS)."""
    level = smooth_ring(np.mean(x**2, axis=1), seconds)
    over = 10 * np.log10(np.maximum(level, 1e-9)) - threshold
    knee = 6.0
    soft = np.where(over > knee / 2, over, np.where(over > -knee / 2, (over + knee / 2) ** 2 / (2 * knee), 0))
    x *= (10 ** (-soft * (1 - 1 / ratio) / 20)).astype(np.float32)[:, None]
    return x


def ride(x: np.ndarray, target: float, amount: float, seconds: float = 5.0) -> np.ndarray:
    """A hand on the fader: slowly moves the level towards `target` dBFS by the share `amount`."""
    level = 10 * np.log10(np.maximum(smooth_ring(np.mean(x**2, axis=1), seconds), 1e-7))
    x *= (10 ** ((target - level) * amount / 20)).astype(np.float32)[:, None]
    return x


def narrow(x: np.ndarray, side_db: float, mono_below: float) -> np.ndarray:
    """Less difference between left and right, and none in the bass (phones, small speakers)."""
    mid = x.mean(axis=1)
    side = ((x[:, 0] - x[:, 1]) / 2)[:, None]
    ring_filter(side, eq(len(x), [("hp", mono_below, 2)]) * db(side_db))
    x[:, 0] = mid + side[:, 0]
    x[:, 1] = mid - side[:, 0]
    return x


def upsample(x: np.ndarray, factor: int) -> np.ndarray:
    n = len(x)
    return fft.irfft(fft.rfft(x) * factor, n * factor).astype(np.float32)


def saturate(x: np.ndarray, drive: float) -> np.ndarray:
    """Soft tape-like curve at double rate; `drive` 0.5 is barely audible, 2 is warm."""
    for ch in (0, 1):
        up = upsample(x[:, ch], 2)
        up = np.tanh(up * drive + 0.06) / drive
        s = fft.rfft(up)[: len(x) // 2 + 1] / 2
        s[0] = 0
        x[:, ch] = fft.irfft(s, len(x))
    return x


def limit(x: np.ndarray, ceiling_db: float, look: float = 0.004) -> tuple[np.ndarray, float]:
    """True peak limiter without overshoot; returns the signal and the deepest reduction in dB."""
    n = len(x)
    peak = np.zeros(n, np.float32)
    for ch in range(x.shape[1]):
        up = np.abs(upsample(x[:, ch], 4)).reshape(n, 4).max(axis=1)
        np.maximum(peak, up, out=peak)
    ceiling = db(ceiling_db)
    need = np.minimum(1, ceiling / np.maximum(peak, 1e-9)).astype(np.float32)
    k = int(look * SR) | 1
    held = minimum_filter1d(need, 2 * k + 1, mode="wrap")
    # A short window catches the peak, a long one lets the level come back slowly.
    slow = minimum_filter1d(need, int(0.06 * SR) | 1, mode="wrap")
    gain = np.minimum(smooth_ring(held, look), smooth_ring(slow, 0.055))
    x *= gain[:, None]
    return x, 20 * float(np.log10(gain.min()))
