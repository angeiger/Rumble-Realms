"""The sample library: which file is which note, how it is really tuned, where it starts.

Names give the note only roughly (and VSCO counts octaves one lower than usual), so the pitch of
every file is measured once and kept in `tuning.json` in the cache; playing corrects the difference.
"""

import json
import re
from collections import OrderedDict
from dataclasses import dataclass
from functools import cache

import numpy as np
import soundfile as sf
from scipy import fft

from .dsp import SR
from .paths import CACHE

ROOT = CACHE / "samples"
STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
V, C = "VSCO-2-CE", "VCSL"
STRUCK = f"{C}/Idiophones/Struck Idiophones"
DRUMS = f"{C}/Membranophones/Struck Membranophones"

# Folder and kind: 'sus' sounds as long as it is held, 'hit' rings out by itself.
PITCHED = {
    "horn.sus": (f"{V}/Brass/F Horn/sus", "sus"),
    "horn.stac": (f"{V}/Brass/F Horn/stac", "hit"),
    "trombone.sus": (f"{V}/Brass/Tenor Trombone/sus", "sus"),
    "trombone.stac": (f"{V}/Brass/Tenor Trombone/stac", "hit"),
    "trumpet.sus": (f"{V}/Brass/Trumpet/sus", "sus"),
    "trumpet.stac": (f"{V}/Brass/Trumpet/stac", "hit"),
    "tuba.sus": (f"{V}/Brass/Tuba/sus", "sus"),
    "tuba.stac": (f"{V}/Brass/Tuba/stac", "hit"),
    "cello.sus": (f"{V}/Strings/Cello Section/susvib", "sus"),
    "cello.spic": (f"{V}/Strings/Cello Section/spic", "hit"),
    "cello.trem": (f"{V}/Strings/Cello Section/trem", "sus"),
    "bass.sus": (f"{V}/Strings/Solo Contrabass/SusVib", "sus"),
    "bass.spic": (f"{V}/Strings/Solo Contrabass/Spic", "hit"),
    "viola.sus": (f"{V}/Strings/Viola Section/susvib", "sus"),
    "viola.spic": (f"{V}/Strings/Viola Section/spic", "hit"),
    "viola.trem": (f"{V}/Strings/Viola Section/trem", "sus"),
    "violin.sus": (f"{V}/Strings/Violin Section/susVib", "sus"),
    "violin.spic": (f"{V}/Strings/Violin Section/Spic", "hit"),
    "violin.trem": (f"{V}/Strings/Violin Section/Trem", "sus"),
    "flute.sus": (f"{V}/Woodwinds/Flute/susvib", "sus"),
    "harp": (f"{V}/Strings/Harp", "hit"),
    "glock": (f"{STRUCK}/Glockenspiel", "hit"),
    "bells": (f"{STRUCK}/Tubular Bells 1", "hit"),
    "timpani": (f"{V}/Percussion/Timpani", "hit"),
    "timpani.roll": (f"{V}/Percussion/Timpani/Rolls", "sus"),
}

# Unpitched: files from soft to loud, each a list of alternatives.
_G = f"{V}/VSCO 1 Percussion/drums/other/ethnic/giant"
_T = f"{V}/VSCO 1 Percussion/drums/tenor/tenor_lower/tenor"
_B1 = f"{DRUMS}/Bass Drum 1/BDrumNew_hit"
_B2 = f"{DRUMS}/Bass Drum 2/bassdrum"
_S = f"{STRUCK}/Suspended Cymbal 1/susCymb1"
_K = f"{STRUCK}/Clash Cymbals 1/cymbal_crash1"
UNPITCHED = {
    "giant": [
        [f"{_G}/sticks/EthnicLargeSticks_hit_pp_1"],
        [f"{_G}/sticks/EthnicLargeSticks_hit_mp_1", f"{_G}/mallet/EthnicLargeMallet_hit_mf_1"],
        [f"{_G}/sticks/EthnicLargeSticks_hit_mf_{i}" for i in (1, 2)],
        [f"{_G}/sticks/EthnicLargeSticks_hit_f_{i}" for i in (1, 2)]
        + [f"{_G}/mallet/EthnicLargeMallet_hit_ff_{i}" for i in (1, 2)],
    ],
    "tenor": [
        [f"{_T}_pp_{i}" for i in (1, 2, 3, 4)],
        [f"{_T}_mf_{i}" for i in (1, 2, 3, 4)],
        [f"{_T}_ff_{i}" for i in (1, 2, 3)],
        [f"{_T}_fff_{i}" for i in (1, 2, 3, 4)],
    ],
    "bassdrum": [[f"{_B1}_v{v}_rr{r}_Sum" for r in (1, 2)] for v in (2, 3, 5, 7)],
    "bassdrum.big": [[f"{_B2}_hit_mp1", f"{_B2}_hit_mp2"], [f"{_B2}_hit_mf1", f"{_B2}_hit_mf2"], [f"{_B2}_hit_ff"]],
    "tom": [[f"{DRUMS}/Tom 1/Mallet/TomH_HitM_v{v}_rr{r}_Mid" for r in (1, 2)] for v in (2, 3, 4)],
    "swell.2": [[f"{_S}_cresc_2s"]],
    "swell.4": [[f"{_S}_cresc_4s"]],
    "swell.7": [[f"{_S}_cresc_7.5s"]],
    "cymbal": [[f"{_S}_hit_mp1"], [f"{_S}_hit_f1"], [f"{_S}_hit_fff1"]],
    "crash": [[f"{_K}_mp1", f"{_K}_mp2"], [f"{_K}_mf1", f"{_K}_mf2"], [f"{_K}_ff2", f"{_K}_ff3"]],
    "gong": [[f"{STRUCK}/Gong 1/gong_p"], [f"{STRUCK}/Gong 1/gong_mf"], [f"{STRUCK}/Gong 1/gong_f"]],
    "anvil": [[f"{STRUCK}/Anvil/Anvil_Hit{h}_v{v}_rr1_Mid" for h in (1, 2)] for v in (1, 2, 3)],
}


def note_to_midi(name: str) -> int:
    m = re.fullmatch(r"([A-G])([#b]?)(-?\d)", name)
    if m is None:
        raise ValueError(f"bad note {name!r}")
    return 12 * (int(m[3]) + 1) + STEPS[m[1]] + {"#": 1, "b": -1, "": 0}[m[2]]


def midi_to_hz(m):
    return 440.0 * 2 ** ((np.asarray(m, float) - 69) / 12)


@dataclass
class Zone:
    """One recording. `midi` is the measured pitch, `level` 0 (soft) to 1 (loud)."""

    path: str
    midi: float
    level: float


_audio: OrderedDict[str, np.ndarray] = OrderedDict()


def load(path: str) -> np.ndarray:
    """The recording as stereo at 44.1 kHz, cut to its start and brought to an even loudness."""
    if path in _audio:
        _audio.move_to_end(path)
        return _audio[path]
    x, sr = sf.read(ROOT / path, dtype="float32", always_2d=True)
    x = x[:, :2] if x.shape[1] > 1 else np.repeat(x, 2, axis=1)
    if sr != SR:
        n = int(round(len(x) * SR / sr))
        spectrum = fft.rfft(x, axis=0)
        keep = n // 2 + 1
        cut = np.zeros((keep, 2), np.complex64)
        k = min(keep, len(spectrum))
        cut[:k] = spectrum[:k]
        x = (fft.irfft(cut, n, axis=0) * n / len(x)).astype(np.float32)
    x = x - x.mean(axis=0)
    env = envelope(x)
    first = int(np.argmax(env > env.max() * 0.01)) * HOP
    x = x[max(0, first - 200) :]
    x[:100] *= np.linspace(0, 1, 100, dtype=np.float32)[:, None]
    tail = min(len(x), 2000)
    x[-tail:] *= np.linspace(1, 0, tail, dtype=np.float32)[:, None]
    x /= loudness(x)
    _audio[path] = x
    while sum(a.nbytes for a in _audio.values()) > 220e6:
        _audio.popitem(last=False)
    return x


def forget() -> None:
    """Frees the memory of the recordings."""
    _audio.clear()


HOP = 128


def envelope(x: np.ndarray, hop: int = HOP) -> np.ndarray:
    k = len(x) // hop
    return np.sqrt(np.mean(x[: k * hop].reshape(k, -1) ** 2, axis=1))


def loudness(x: np.ndarray) -> float:
    """RMS of the loudest quarter second (or of the hit), times ten: 1 means -20 dBFS."""
    env = envelope(x) ** 2
    k = min(len(env), 86)
    return 10 * float(np.sqrt(np.max(np.convolve(env, np.ones(k) / k, "valid"))))


@cache
def onset(path: str) -> int:
    """Samples until the note is heard as begun (half of the first peak)."""
    env = envelope(load(path))[:260]
    return int(np.argmax(env > 0.5 * env.max())) * HOP


def measure(path: str, expected: float) -> tuple[float, float]:
    """Measured pitch (MIDI) within a semitone of the expected one, and how sure that is (0..1)."""
    x, sr = sf.read(ROOT / path, dtype="float32", always_2d=True)
    x = x.mean(axis=1)
    peak = int(np.argmax(np.abs(x)))
    x = x[peak + int(0.08 * sr) :][: int(1.6 * sr)]
    if len(x) < 0.15 * sr:
        x = np.pad(x, (0, int(0.15 * sr) - len(x)))
    n = 1 << 19
    x = x * np.hanning(len(x))
    power = np.abs(fft.rfft(x, n)) ** 2
    f = fft.rfftfreq(n, 1 / sr)
    acf = fft.irfft(np.where((f > 25) & (f < 5000), power, 0), n)
    acf /= acf[0]
    best = (-1.0, expected)
    for m in np.arange(expected - 1.0, expected + 1.0, 0.01):
        k = np.arange(1, 5) * sr / midi_to_hz(m)
        i = k.astype(int)
        score = float(np.mean(acf[i] + (k - i) * (acf[i + 1] - acf[i])))
        if score > best[0]:
            best = (score, float(m))
    return best[1], best[0]


# Kettledrums have no harmonic tone; their note is the lowest of the strong partials (the next ones
# lie a fifth and an octave above it). Read from the spectrum, by the number in the file name.
TIMPANI = {"1": 41.5, "2": 46.8, "3": 49.5, "4": 52.4, "5": 54.6}
ROLLS = {"1": 41.5, "2": 47.5, "3": 49.45, "4": 52.1}


def strongest(path: str, lo: float, hi: float) -> float:
    """Pitch of the strongest partial between two frequencies (bells, glockenspiel)."""
    x, sr = sf.read(ROOT / path, dtype="float32", always_2d=True)
    x = x.mean(axis=1)
    peak = int(np.argmax(np.abs(x)))
    x = x[peak + int(0.12 * sr) :][: int(1.5 * sr)]
    n = 1 << 19
    s = np.abs(fft.rfft(x * np.hanning(len(x)), n))
    f = fft.rfftfreq(n, 1 / sr)
    s[(f < lo) | (f > hi)] = 0
    return float(69 + 12 * np.log2(f[int(np.argmax(s))] / 440))


def _files(folder: str) -> list[str]:
    return sorted(str(p.relative_to(ROOT)) for p in (ROOT / folder).glob("*.wav"))


@cache
def colour(path: str, midi: float) -> tuple[np.ndarray, np.ndarray]:
    """Strength in dB of the harmonics of a held note: (log2 of Hz, dB), smoothed a little."""
    x = load(path).mean(axis=1)
    x = x[int(0.3 * SR) :][: int(1.5 * SR)]
    s = np.abs(fft.rfft(x * np.hanning(len(x)), 1 << 17))
    base = float(midi_to_hz(midi))
    k = np.arange(1, max(4, int(9000 / base)))
    width = max(3, int(base * 0.12 * (1 << 17) / SR))
    peaks = np.array([s[max(0, c - width) : c + width].max() for c in (k * base * (1 << 17) / SR).astype(int)])
    level = 20 * np.log10(peaks / peaks.max() + 1e-5)
    level = np.convolve(np.pad(level, 1, "edge"), [0.2, 0.6, 0.2], "valid")
    return np.log2(k * base), level


@cache
def tuning() -> dict[str, dict]:
    store = CACHE / "tuning.json"
    if store.exists():
        return json.loads(store.read_text())
    table: dict[str, dict] = {}
    for name, (folder, _) in PITCHED.items():
        for path in _files(folder):
            stem = path.rsplit("/", 1)[1]
            v = re.search(r"_v(\d)", stem)
            words = re.search(r"_(pp|p|mp|mf|f|ff|fff)(?=[_\d.])", stem)
            level = int(v[1]) if v else ["pp", "p", "mp", "mf", "f", "ff", "fff"].index(words[1]) if words else 1
            if name.startswith("timpani"):
                drum = stem[len("Timpani")]
                nominal = midi = TIMPANI[drum] if name == "timpani" else ROLLS.get(drum, 0)
                sure = 1.0
                if midi == 0 or (name == "timpani.roll" and level != 3):
                    continue
            elif name == "glock":
                nominal = midi = strongest(path, 700, 5000)
                sure = 1.0
            else:
                nominal = note_to_midi(re.search(r"_([A-G]#?\d)(?=[_.])", stem)[1])
                nominal += 0 if name == "harp" else 12
                midi, sure = measure(path, nominal)
                # Dry, noisy hits cannot be measured; the long notes show that the names are right.
                # The partials of bells are not harmonic, so the measurement means nothing there.
                if sure < 0.75 or name == "bells":
                    midi = nominal
            table[path] = {"set": name, "midi": round(midi, 3), "nominal": nominal, "sure": round(sure, 3), "v": level}
    store.write_text(json.dumps(table, indent=1))
    return table


@cache
def zones(name: str) -> list[Zone]:
    entries = [(p, e) for p, e in tuning().items() if e["set"] == name]
    levels = sorted({e["v"] for _, e in entries})
    span = max(1, len(levels) - 1)
    return [Zone(p, e["midi"], levels.index(e["v"]) / span if len(levels) > 1 else 0.5) for p, e in entries]
