"""Turns written notes into sound the way an orchestra would play them.

A line of the score is text: `D4:2 G4:1 A4:1 | C5:3 Bb4:1`, note and length in quarters, `r` for a
rest, `~` holds the note before, `[D3 A3]` sounds together, a trailing `!` is an accent. `|` marks the
bars and is checked. Every note is played by several players of the section, each with its own
recording, tuning, place and moment.
"""

import re
import zlib
from dataclasses import dataclass, field

import numpy as np
from scipy.interpolate import PchipInterpolator

from . import samples
from .choir import sing
from .dsp import SR, add_ring, cubic, db, fade, freqs, ring_filter
from .samples import Zone, load, note_to_midi, onset, zones


@dataclass
class Voice:
    """How a section sounds: which samples, how many players and where they sit (-1 left, 1 right)."""

    set: str
    players: int = 2
    pan: float = 0.0
    spread: float = 0.15
    width: float = 0.6
    detune: float = 5.0  # cents between the players
    late: float = 0.008  # seconds between the players
    release: float = 0.2
    gain: float = 0.0  # dB
    ring: float = 0.0  # longest ring of hits in seconds, 0 = all of it
    reach: float = 4.0  # semitones a recording may be moved
    # Where recordings are missing they are moved far, which changes the colour of the sound. The
    # note with this MIDI number then serves as the model for the colour (0 = never needed).
    model: int = 0
    # Above the model: the recordings the players take, one after the other.
    high: tuple[int, ...] = ()


@dataclass
class Note:
    beat: float
    length: float
    midi: list[int]
    accent: bool = False


def parse(text: str, bar: float = 4.0, stretch: float = 1.0) -> list[Note]:
    out: list[Note] = []
    beat = 0.0
    for number, part in enumerate(text.strip().strip("|").split("|"), 1):
        start = beat
        for token in re.findall(r"\[[^\]]*\]:\S+|\S+", part):
            m = re.fullmatch(r"(\[[^\]]*\]|[^:]+):([\d./]+)(!?)", token)
            if m is None:
                raise ValueError(f"bad token {token!r}")
            a, _, b = m[2].partition("/")
            length = float(a) / float(b or 1)
            if m[1] == "~":
                out[-1].length += length
            elif m[1] != "r":
                out.append(Note(beat, length, [note_to_midi(x) for x in m[1].strip("[]").split()], bool(m[3])))
            beat += length
        if abs(beat - start - bar) > 1e-6:
            raise ValueError(f"bar {number} of {text[:40]!r} has {beat - start} beats")
    for n in out:
        n.beat *= stretch
        n.length *= stretch
    return out


@dataclass
class Stage:
    """The ring a piece is recorded on: one stereo track per group."""

    bpm: float
    bars: int
    groups: dict[str, np.ndarray] = field(default_factory=dict)
    log: list[tuple[str, str, float, float, int, float]] = field(default_factory=list)
    only: set[str] | None = None
    # Rubato: (bar, seconds later than the metronome), 0 at both ends of the ring.
    rubato: list[tuple[float, float]] = field(default_factory=list)

    @property
    def beat(self) -> float:
        return 60 / self.bpm

    def at(self, beat: float) -> float:
        """Seconds from the start of the piece to a beat."""
        if not self.rubato:
            return beat * self.beat
        if self._bend is None:
            bars, shift = zip(*self.rubato)
            self._bend = PchipInterpolator((np.array(bars) - 1) * 4, shift)
        total = self.bars * 4
        return beat * self.beat + float(self._bend(beat % total))

    def span(self, beat: float, length: float) -> float:
        return self.at(beat + length) - self.at(beat)

    _bend: PchipInterpolator | None = None

    @property
    def length(self) -> int:
        return round(self.bars * 4 * self.beat * SR)

    def track(self, group: str) -> np.ndarray:
        if group not in self.groups:
            self.groups[group] = np.zeros((self.length, 2), np.float32)
        return self.groups[group]


def curve(dyn, length: float) -> np.ndarray:
    """`dyn` is a number, a pair (from, to) or a function of the place 0..1 in the phrase."""
    if callable(dyn):
        return np.array([dyn(p) for p in np.linspace(0, 1, 33)])
    a, b = dyn if isinstance(dyn, tuple) else (dyn, dyn)
    return np.linspace(a, b, 33)


def level_db(d: np.ndarray) -> np.ndarray:
    """Loudness of a dynamic 0 (ppp) to 1 (fff)."""
    return 30 * (np.clip(d, 0, 1.1) - 1)


def pick(voice: Voice, midi: float, turn: int) -> list[Zone]:
    """All recordings of the nearest note; `turn` > 0 takes the neighbour, if it is near enough."""
    all_zones = zones(voice.set)
    if voice.high and midi > voice.model + 4:
        root = voice.high[turn % len(voice.high)]
        return [z for z in all_zones if abs(z.midi - root) < 0.8]
    reach = voice.reach
    notes = sorted({round(z.midi * 2) / 2 for z in all_zones}, key=lambda m: abs(m - midi))
    near = [m for m in notes if abs(m - midi) <= reach] or notes[:1]
    root = near[turn % min(len(near), 2)] if turn else near[0]
    # The same note was recorded several times, with small differences in pitch.
    return [z for z in all_zones if abs(z.midi - root) < 0.8]


def by_level(found: list[Zone], d: float, turn: int) -> Zone:
    """The recording that was played about as loud as `d`; `turn` changes between equal ones."""
    level = min((z.level for z in found), key=lambda v: abs(v - d))
    choice = [z for z in found if z.level == level]
    return choice[turn % len(choice)]


def place(x: np.ndarray, pan: float, width: float) -> np.ndarray:
    """Puts a stereo recording at its seat: equal power, and a hair later on the far ear."""
    mid = (x[:, 0] + x[:, 1]) * 0.5
    side = (x[:, 0] - x[:, 1]) * 0.5 * width
    angle = (np.clip(pan, -1, 1) + 1) * np.pi / 4
    left, right = np.cos(angle) * 1.414, np.sin(angle) * 1.414
    lag = int(abs(pan) * 0.00045 * SR)
    out = np.zeros((len(x) + lag, 2), np.float32)
    a, b = (lag, 0) if pan > 0 else (0, lag)
    out[a : a + len(x), 0] = left * (mid + side)
    out[b : b + len(x), 1] = right * (mid - side)
    return out


def endless(x: np.ndarray, need: int) -> np.ndarray:
    """A held note longer than its recording: the steady middle is repeated with long crossfades."""
    if len(x) - int(0.5 * SR) >= need:
        return x
    a, b = int(len(x) * 0.28), int(len(x) * 0.72)
    cross = min(int(0.7 * SR), (b - a) // 3)
    ramp = fade(cross)[:, None]
    parts = [x[:b]]
    total = b
    while total < need + SR:
        before = parts[-1]
        # Begin where the waves fit best, so that a single player does not flutter.
        ref = before[-cross:].mean(axis=1)[: 3000]
        shifts = range(0, 900, 6)
        best = max(shifts, key=lambda s: float(np.dot(ref, x[a + s : a + s + len(ref)].mean(axis=1))))
        piece = x[a + best : b].copy()
        piece[:cross] *= ramp
        tail = before[-cross:] * ramp[::-1]
        piece[:cross] += tail
        parts[-1] = before[:-cross]
        parts.append(piece)
        total += len(piece) - cross
    return np.concatenate(parts)


def recolour(out: np.ndarray, voice: Voice, zone: Zone, midi: float, d: float) -> np.ndarray:
    """Gives a recording that was moved far the colour the instrument has at this loudness."""
    if not voice.model or (abs(midi - zone.midi) <= 2.2 and midi <= voice.model + 4):
        return out
    models = [z for z in zones(voice.set) if abs(z.midi - voice.model) < 0.8]
    model = min(models, key=lambda z: abs(z.level - d))
    n = len(out)
    f = np.log2(freqs(n))
    want = np.interp(f, *samples.colour(model.path, model.midi))
    have = np.interp(f - (midi - zone.midi) / 12, *samples.colour(zone.path, zone.midi))
    before = np.sqrt(np.mean(out**2))
    ring_filter(out, 10 ** (np.clip(want - have, -18, 18) / 20).astype(np.float32))
    out *= before / np.sqrt(np.mean(out**2))
    return out


def tone(
    voice: Voice,
    midi: float,
    seconds: float,
    dyn: np.ndarray,
    rng: np.random.Generator,
    player: int,
    slide_from: float | None = None,
    turn: int = 0,
) -> tuple[np.ndarray, int]:
    """One held note of one player; also returns how many samples it has to start earlier."""
    legato = slide_from is not None
    found = pick(voice, midi, player if voice.high else player % 2)
    levels = sorted({z.level for z in found})
    release = int(voice.release * SR)
    n = int(seconds * SR) + release
    cents = rng.normal(0, voice.detune)
    knots = max(4, int(seconds / 0.4) + 3)
    drift = np.interp(np.linspace(0, knots - 1, n), np.arange(knots), rng.standard_normal(knots)) * 2.0
    move = np.zeros(n)
    if legato:
        step = np.clip(slide_from - midi, -4, 4)
        move = 0.45 * step * np.exp(-np.arange(n) / (0.028 * SR))
    along = np.interp(np.arange(n) / (seconds * SR), np.linspace(0, 1, len(dyn)), dyn)
    where = np.clip(along, 0, 1) * (len(levels) - 1)
    out = np.zeros((n, 2), np.float32)
    lead = 0
    for i, lv in enumerate(levels):
        weight = np.clip(1 - np.abs(where - i), 0, 1)
        if weight.max() < 0.02:
            continue
        choice = [z for z in found if z.level == lv]
        zone = choice[(player + turn) % len(choice)]
        rate = 2 ** ((midi - zone.midi + (cents + drift) / 100 + move) / 12)
        x = load(zone.path)
        begin = min(onset(zone.path) + int(0.05 * SR), len(x) // 6) if legato else 0
        if not legato:
            lead = max(lead, int(min(onset(zone.path), 0.09 * SR) / rate[-1]))
        pos = begin + np.cumsum(rate) - rate[0]
        x = endless(x, int(pos[-1]) + 8)
        part = recolour(cubic(x, pos), voice, zone, midi, lv if len(levels) > 1 else float(along.mean()))
        out += part * np.sin(weight * np.pi / 2).astype(np.float32)[:, None]
    attack = int((0.07 if legato else 0.006) * SR)
    out[:attack] *= fade(attack)[:, None]
    out[-release:] *= (fade(release)[::-1] ** 1.5)[:, None]
    out *= (10 ** (level_db(along) / 20)).astype(np.float32)[:, None]
    return out, lead


def hit(voice: Voice, midi: float, d: float, rng: np.random.Generator, turn: int, seconds: float) -> tuple[np.ndarray, int]:
    """One short or ringing note."""
    found = pick(voice, midi, turn // 2 % 2 if voice.players > 1 else 0)
    zone = by_level(found, d + rng.normal(0, 0.05), turn)
    x = load(zone.path)
    rate = 2 ** ((midi - zone.midi + rng.normal(0, voice.detune) / 100) / 12)
    n = int((len(x) - 8) / rate)
    if voice.ring > 0:
        n = min(n, int((min(seconds, voice.ring) + voice.release) * SR))
    out = recolour(cubic(x, np.arange(n) * rate), voice, zone, midi, d)
    tail = min(n, int(voice.release * SR))
    out[-tail:] *= fade(tail)[::-1][:, None]
    out *= db(float(level_db(np.array(d))))
    return out, int(onset(zone.path) / rate)


def drum(name: str, d: float, rng: np.random.Generator, turn: int, tune: float = 0.0, ring: float = 0.0) -> tuple[np.ndarray, int]:
    """An unpitched hit; `tune` moves it by semitones (a bigger drum sounds lower)."""
    levels = samples.UNPITCHED[name]
    at = int(np.clip(round(d * (len(levels) - 1) + rng.normal(0, 0.15)), 0, len(levels) - 1))
    path = levels[at][turn % len(levels[at])] + ".wav"
    x = load(path)
    rate = 2 ** ((tune + rng.normal(0, 0.12)) / 12)
    n = int((len(x) - 8) / rate)
    if ring > 0:
        n = min(n, int(ring * SR))
    out = cubic(x, np.arange(n) * rate)
    tail = min(n, int(0.35 * n) if ring > 0 else 2000)
    out[-tail:] *= fade(tail)[::-1][:, None]
    out *= db(float(level_db(np.array(d))))
    return out, int(onset(path) / rate)


class Player:
    """Plays lines onto a stage. The same seed gives the same recording again."""

    def __init__(self, stage: Stage, seed: int = 1):
        self.stage = stage
        self.seed = seed

    def _rng(self, *key) -> np.random.Generator:
        return np.random.default_rng(zlib.crc32(repr((self.seed, *key)).encode()))

    def _wanted(self, group: str) -> bool:
        return self.stage.only is None or group in self.stage.only

    def line(
        self,
        group: str,
        voice: Voice,
        bar: int,
        text: str,
        dyn=0.6,
        legato: bool = True,
        stretch: float = 1.0,
        shift: int = 0,
        swell: float = 0.06,
        gain: float = 0.0,
        early: float = 0.0,
    ) -> None:
        """Held notes. `bar` counts from 1; `shift` transposes; `swell` lets long notes breathe."""
        notes = parse(text, stretch=stretch)
        total = notes[-1].beat + notes[-1].length
        phrase = curve(dyn, total)
        at0 = (bar - 1) * 4
        track = self.stage.track(group) if self._wanted(group) else None
        ends: dict[int, tuple[float, int]] = {}
        for index, note in enumerate(notes):
            begin = note.beat / total
            end = (note.beat + note.length) / total
            shape = np.interp(np.linspace(begin, end, 9), np.linspace(0, 1, len(phrase)), phrase)
            seconds = self.stage.span(at0 + note.beat, note.length)
            if seconds > 0.8:
                shape = shape + swell * np.sin(np.linspace(0.12, 1, 9) * np.pi) - swell * 0.4
            if note.accent:
                shape = shape + 0.14 * np.exp(-np.linspace(0, 1, 9) * 5)
            for v, base in enumerate(note.midi):
                midi = base + shift
                self.stage.log.append((group, voice.set, at0 + note.beat, note.length, midi, float(shape.mean())))
                if track is None:
                    continue
                before = ends.get(v)
                joined = legato and before is not None and abs(before[0] - note.beat) < 1e-6 and before[1] != midi
                for p in range(voice.players):
                    rng = self._rng(group, voice.set, bar, index, v, p)
                    sound, lead = tone(
                        voice, midi, seconds * (1.0 if legato else 0.96), shape + rng.normal(0, 0.015), rng, p,
                        before[1] if joined else None, index,
                    )
                    self._put(track, sound, lead + int(early * SR), at0 + note.beat, voice, rng, p, gain)
                ends[v] = (note.beat + note.length, midi)

    def _put(self, track, sound, lead, beat, voice: Voice, rng, p: int, gain: float) -> None:
        seat = voice.pan + (voice.spread * (2 * p / (voice.players - 1) - 1) if voice.players > 1 else 0)
        sound = place(sound, seat, voice.width)
        sound *= db(voice.gain + gain + rng.normal(0, 0.5)) / np.sqrt(voice.players)
        when = (self.stage.at(beat) + rng.normal(0, voice.late)) * SR
        add_ring(track, int(when) - lead, sound)

    def hits(
        self,
        group: str,
        voice: Voice,
        bar: int,
        text: str,
        dyn=0.6,
        stretch: float = 1.0,
        shift: int = 0,
        accent: float = 0.16,
        gain: float = 0.0,
    ) -> None:
        """Short or ringing notes, one recording each per player."""
        notes = parse(text, stretch=stretch)
        total = notes[-1].beat + notes[-1].length
        phrase = curve(dyn, total)
        at0 = (bar - 1) * 4
        track = self.stage.track(group) if self._wanted(group) else None
        for index, note in enumerate(notes):
            d = float(np.interp(note.beat / total, np.linspace(0, 1, len(phrase)), phrase)) + (accent if note.accent else 0)
            for v, base in enumerate(note.midi):
                midi = base + shift
                self.stage.log.append((group, voice.set, at0 + note.beat, note.length, midi, d))
                if track is None:
                    continue
                for p in range(voice.players):
                    rng = self._rng(group, voice.set, bar, index, v, p, "hit")
                    sound, lead = hit(voice, midi, d + rng.normal(0, 0.025), rng, index + p, note.length * self.stage.beat)
                    self._put(track, sound, lead, at0 + note.beat, voice, rng, p, gain)

    def drums(
        self,
        group: str,
        name: str,
        bar: int,
        pattern: str,
        dyn=0.7,
        tune: float = 0.0,
        players: int = 1,
        pan: float = 0.0,
        spread: float = 0.3,
        gain: float = 0.0,
        ring: float = 0.0,
        width: float = 0.8,
    ) -> None:
        """A drum pattern: 16 signs a bar, `X` accent, `x` normal, `o` soft, `.` rest; bars split by spaces."""
        bars = pattern.split()
        phrase = curve(dyn, len(bars))
        track = self.stage.track(group) if self._wanted(group) else None
        if track is None:
            return
        for b, signs in enumerate(bars):
            if len(signs) != 16:
                raise ValueError(f"drum bar {signs!r} needs 16 signs")
            for s, sign in enumerate(signs):
                if sign == ".":
                    continue
                place_in = (b + s / 16) / len(bars)
                d = float(np.interp(place_in, np.linspace(0, 1, len(phrase)), phrase))
                d += {"X": 0.12, "x": 0.0, "o": -0.2}[sign]
                beat = (bar - 1 + b) * 4 + s / 4
                for p in range(players):
                    rng = self._rng(group, name, bar, b, s, p, tune)
                    sound, lead = drum(name, d + rng.normal(0, 0.03), rng, s + b * 3 + p, tune + 0.5 * (p % 2), ring)
                    seat = pan + (spread * (2 * p / (players - 1) - 1) if players > 1 else 0)
                    sound = place(sound, seat, width) * (db(gain + rng.normal(0, 0.4)) / np.sqrt(players))
                    when = (self.stage.at(beat) + rng.normal(0, 0.005 if players > 1 else 0.003)) * SR
                    add_ring(track, int(when) - lead, sound)

    def swell(self, group: str, name: str, peak_beat: float, d: float = 0.8, gain: float = 0.0, pan: float = 0.2) -> None:
        """A cymbal roll whose loudest moment falls on `peak_beat` (counted from the start of the piece)."""
        if not self._wanted(group):
            return
        rng = self._rng(group, name, peak_beat)
        x = load(samples.UNPITCHED[name][0][0] + ".wav")
        top = int(np.argmax(np.convolve(samples.envelope(x), np.ones(60), "same"))) * samples.HOP
        sound = place(x.copy(), pan, 0.9) * db(gain + float(level_db(np.array(d))) + rng.normal(0, 0.3))
        add_ring(self.stage.track(group), int(self.stage.at(peak_beat) * SR) - top, sound)

    def choir(
        self,
        group: str,
        part: str,
        bar: int,
        text: str,
        dyn=0.6,
        vowel: str = "ah",
        hard: bool = False,
        stretch: float = 1.0,
        singers: int = 9,
        gain: float = 0.0,
    ) -> None:
        notes = parse(text, stretch=stretch)
        total = notes[-1].beat + notes[-1].length
        phrase = curve(dyn, total)
        at0 = (bar - 1) * 4
        track = self.stage.track(group) if self._wanted(group) else None
        for index, note in enumerate(notes):
            shape = np.interp(
                np.linspace(note.beat / total, (note.beat + note.length) / total, 9), np.linspace(0, 1, len(phrase)), phrase
            )
            if note.accent:
                shape = shape + 0.1
            for midi in note.midi:
                self.stage.log.append((group, "choir", at0 + note.beat, note.length, midi, float(shape.mean())))
                if track is None:
                    continue
                rng = self._rng(group, part, bar, index, midi)
                seconds = self.stage.span(at0 + note.beat, note.length) * (0.9 if hard else 1.0)
                loud = 10 ** (level_db(shape) / 20)
                sound = sing(part, midi, seconds, loud, rng, vowel, hard, singers)
                sound *= db(gain) * CHOIR_LEVEL
                add_ring(track, int(self.stage.at(at0 + note.beat) * SR) - int((0.012 if hard else 0.06) * SR), sound)


CHOIR_LEVEL = 0.03
