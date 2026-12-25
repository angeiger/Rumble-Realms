# SPDX-License-Identifier: GPL-3.0-or-later
"""Timing: keyframe curves and waves for the animation clips. `t` runs from 0 to 1."""
import math

TAU = 2 * math.pi


def ease(t, kind="io"):
    t = min(1.0, max(0.0, t))
    if kind == "lin":
        return t
    if kind == "in":
        return t * t
    if kind == "out":
        return 1 - (1 - t) ** 2
    if kind == "out3":
        return 1 - (1 - t) ** 3
    if kind == "in3":
        return t ** 3
    if kind == "back":  # overshoots and settles
        c = 1.70158
        u = t - 1
        return 1 + (c + 1) * u ** 3 + c * u ** 2
    if kind == "hold":
        return 0.0 if t < 1 else 1.0
    return t * t * (3 - 2 * t)


def K(t, *keys):
    """Value at `t` of the keys (time, value[, easing into this key]); values are numbers or tuples."""
    if t <= keys[0][0]:
        return keys[0][1]
    for a, b in zip(keys, keys[1:]):
        if t <= b[0]:
            e = ease((t - a[0]) / max(1e-6, b[0] - a[0]), b[2] if len(b) > 2 else "io")
            if isinstance(a[1], tuple):
                return tuple(x + (y - x) * e for x, y in zip(a[1], b[1]))
            return a[1] + (b[1] - a[1]) * e
    return keys[-1][1]


def wave(t, phase=0.0, n=1):
    return math.sin(TAU * (n * t + phase))


def bump(t, a, b):
    """0 outside a..b, one smooth hump inside."""
    return 0.0 if t <= a or t >= b else math.sin(math.pi * (t - a) / (b - a))
