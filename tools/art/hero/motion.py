# SPDX-License-Identifier: GPL-3.0-or-later
"""Animation: poses at pictures, smooth curves between them, and a walk with adjustable character."""
import math

import numpy as np

from .rig import REST

TAU = 2 * math.pi


def wave(t, phase=0.0):
    return math.sin(TAU * (t + phase))


def smooth(x, a=0.0, b=1.0):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def add(pose, **more):
    """The pose with some channels raised by the given amounts."""
    out = dict(pose)
    for k, v in more.items():
        base = out.get(k, REST.get(k, (0, 0, 0)))
        out[k] = tuple(np.asarray(base, float) + np.asarray(v, float))
    return out


def mix(a, b, k):
    """Pose between `a` (k = 0) and `b` (k = 1)."""
    out = dict(a)
    for c in {**a, **b}:
        x, y = (np.asarray(p.get(c, REST.get(c, (0, 0, 0))), float) for p in (a, b))
        out[c] = tuple(x + (y - x) * k)
    return out


def _tangents(x, y, loop):
    """Slopes that never overshoot (Fritsch-Carlson); at turning points the curve rests for a moment."""
    h, d = np.diff(x), np.diff(y, axis=0) / np.diff(x)[:, None]
    n = len(x)
    m = np.zeros_like(y)
    for i in range(n):
        if 0 < i < n - 1:
            a, b, ha, hb = d[i - 1], d[i], h[i - 1], h[i]
        elif loop:
            a, b, ha, hb = d[-1], d[0], h[-1], h[0]
        else:
            continue
        w1, w2 = 2 * hb + ha, hb + 2 * ha
        ok = a * b > 0
        with np.errstate(divide="ignore", invalid="ignore"):
            m[i] = np.where(ok, (w1 + w2) / (w1 / np.where(ok, a, 1) + w2 / np.where(ok, b, 1)), 0)
    return m


class Track:
    """Key poses. `keys`: list of (picture, {channel: value}). A channel is only bound at the pictures that mention it;
    in between it runs smoothly. Unless `end` is False the figure starts from `base` at picture -1 and is back in it
    at picture `n`. `lag`: {channel: pictures} lets channels come later (head, weapon hand)."""

    def __init__(self, base, keys, n, loop=False, end=True, lag=None):
        self.base, self.n, self.loop, self.lag = base, n, loop, lag or {}
        channels = {c for _, k in keys for c in k}
        self.curves = {}
        for c in channels:
            ks = [(float(t), np.asarray(k[c], float)) for t, k in keys if c in k]
            rest = np.asarray(base.get(c, REST.get(c, (0, 0, 0))), float)
            if loop:
                if ks[0][0] > 0:
                    ks.insert(0, (0.0, rest))
                ks.append((float(n), ks[0][1]))
            else:
                if ks[0][0] > -1:
                    ks.insert(0, (-1.0, rest))
                if end and ks[-1][0] < n:
                    ks.append((float(n), rest))
            x, y = np.array([k[0] for k in ks]), np.stack([k[1] for k in ks])
            self.curves[c] = (x, y, _tangents(x, y, loop) if len(x) > 1 else None)

    def at(self, f):
        """Pose at picture `f` (may lie between two)."""
        out = dict(self.base)
        for c, (x, y, m) in self.curves.items():
            t = f - self.lag.get(c, 0.0)
            if self.loop:
                t = t % self.n
            if m is None or t <= x[0]:
                out[c] = tuple(y[0])
                continue
            if t >= x[-1]:
                out[c] = tuple(y[-1])
                continue
            i = int(np.searchsorted(x, t, "right")) - 1
            h = x[i + 1] - x[i]
            s = (t - x[i]) / h
            a = (1 + 2 * s) * (1 - s) ** 2
            b = s * (1 - s) ** 2
            out[c] = tuple(a * y[i] + b * h * m[i] + (1 - a) * y[i + 1] + s * s * (s - 1) * h * m[i + 1])
        return out


def walk(base, t, stride=0.62, lift=0.10, bounce=0.022, sway=0.018, lean=6, crouch=0.03, turn=9, arms=0.16, width=0.0,
         roll=1.0, drag=0.0, head=0.7, duty=0.6, counter=1.0):
    """One pose of walking on the spot at `t` (0..1); the ground moves by `stride / duty` per round.
    `stride` way of a foot on the ground, `duty` share of the time it stands (0.6 walk, 0.4 run), `lift` height of the
    foot, `crouch` lowers the hips, `lean` degrees forward, `turn` degrees the hips turn (shoulders go against them),
    `arms` swing of the hands, `drag` 0..1 a dragged right leg (zombie), `width` wider or narrower stance."""
    p = dict(base)
    get = lambda c: np.asarray(p.get(c, REST[c]), float)
    for s, ph in (("L", 0.0), ("R", 0.5)):
        k = 1 if s == "L" else -1
        u = (t + ph) % 1
        lame = drag if s == "R" else 0.0
        if u < duty:  # on the ground, moving backwards
            f = u / duty
            y = -stride / 2 + stride * f
            z = 0.0
            pitch = -20 * (1 - smooth(f, 0, 0.16)) + 32 * smooth(f, 0.62, 1.0)
        else:
            f = (u - duty) / (1 - duty)
            y = stride / 2 - stride * (f - math.sin(TAU * f) / TAU * 0.75)
            z = lift * math.sin(math.pi * f ** 0.8) * (1 - lame * 0.85)
            pitch = 32 * (1 - smooth(f, 0, 0.5)) + 14 * math.sin(math.pi * f) - 20 * smooth(f, 0.55, 1.0)
        pitch *= roll * (1 - lame) if pitch < 0 else roll
        p[f"foot{s}"] = tuple(get(f"foot{s}") + (k * width, y, z))
        p[f"pitch{s}"] = (pitch,)
    # Hips: highest when the legs pass each other, over the standing leg.
    c, up = math.cos(TAU * t), -math.cos(2 * TAU * (t - 0.02))
    side = math.sin(TAU * t + 0.35)
    p["pelvis"] = tuple(get("pelvis") + (sway * side, 0, -crouch + bounce * up))
    p["hips"] = tuple(get("hips") + (lean * 0.45, -3.0 * side, -turn * c))
    p["spine"] = tuple(get("spine") + (lean * 0.3, 1.8 * side, turn * 0.9 * c * counter))
    p["chest"] = tuple(get("chest") + (lean * 0.25 + 1.5 * up, 1.2 * side, turn * 1.1 * c * counter))
    p["head"] = tuple(get("head") + (-lean * head + 1.5 * math.cos(2 * TAU * (t - 0.1)), -1.0 * side, -turn * 1.0 * c * counter))
    for s, k in (("L", 1), ("R", -1)):
        a = -c * k * arms
        p[f"hand{s}"] = tuple(get(f"hand{s}") + (0, -a, abs(a) * 0.35))
    return p


def breathe(base, t, amount=1.0, weight=0.006):
    """One pose of standing at `t` (0..1): breath in chest and shoulders, a slow shift of the weight."""
    b, l = wave(t, -0.25), wave(t, -0.36)
    return add(base, pelvis=(weight * wave(t), 0, -0.004 - 0.004 * b * amount), spine=(-0.8 * b * amount, 0, 0),
               chest=(-1.6 * b * amount, 0, 0), head=(1.4 * l * amount, 0, 1.2 * wave(t, 0.1) * amount),
               clavL=(0, 2.0 * b * amount, 0), clavR=(0, 2.0 * b * amount, 0),
               handL=(0, 0, 0.008 * l * amount), handR=(0, 0, 0.008 * l * amount))
