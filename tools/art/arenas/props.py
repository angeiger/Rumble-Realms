# SPDX-License-Identifier: GPL-3.0-or-later
"""Things that stand on the border of several arenas. All meshes are cached and reused."""
import functools
import math

import numpy as np

from rr import geo
from rr.board import COLS, ROWS, noise, smooth


def outside(c, r):
    """Distance from the field in cells, 0 on the field."""
    return np.maximum(0, np.maximum(np.maximum(-c, c - COLS), np.maximum(-r, r - ROWS)))


def border(rnd, n, near=0.6, far=3.6, top=4.6, bottom=4.6):
    """`n` places around the field, evenly along its edge; keeps the ends of the centre line free."""
    out = []
    for k in range(n):
        q = (k + 0.8 * rnd.rand()) / n * 4
        d = near + (far - near) * rnd.rand() ** 1.4
        u = q % 1
        if q < 1:
            p = (-d, -2 + (ROWS + 4) * u)
        elif q < 2:
            p = (COLS + d, -2 + (ROWS + 4) * u)
        elif q < 3:
            p = (-3 + (COLS + 6) * u, -near - (top - near) * rnd.rand())
        else:
            p = (-3 + (COLS + 6) * u, ROWS + near + 0.4 + (bottom - near) * rnd.rand())
        if abs(p[1] - 12) > 0.9:
            out.append(p)
    return out


@functools.lru_cache(None)
def stones(n=4, seed=0, size=0.4, flat=0.7):
    return [geo.rock(size, size * 0.9, size * flat, seed=seed + k, cuts=11, bevel=0.05) for k in range(n)]


def boulders(b, places, color, size=0.4, seed=0, z=0.05, flat=0.7, outline=0.03):
    ms = stones(4, seed, size, flat)
    for k, (c, r) in enumerate(places):
        b.put(ms[k % 4], f"{color}:stone", c, r, z + max(0.0, b.ground_height(c, r)), b.rnd.rand() * 360, 0.7 + 0.7 * b.rnd.rand(), outline)


@functools.lru_cache(None)
def crystals(seed, sides=6):
    rnd = np.random.RandomState(seed)
    return geo.join(*[geo.crystal(0.10 + 0.09 * rnd.rand(), 0.45 + 0.75 * rnd.rand(), (0.26 * (rnd.rand() - 0.5) * 2, 0.2 * (rnd.rand() - 0.5) * 2, 0),
                                  (rnd.rand() * 44 - 22, rnd.rand() * 60 - 30, rnd.rand() * 90), sides) for _ in range(5)],
                    geo.crystal(0.20, 1.25, (0, 0, 0), (4, -5, 0), sides))


@functools.lru_cache(None)
def bone(length=1.6, r=0.11):
    """Long bone lying along X."""
    x = length / 2
    return geo.merge([geo.tube([(-x, 0, 0), (0, 0, 0.03), (x, 0, 0)], [r, r * 0.8, r])]
                     + [geo.ball(r * 1.5, pos=(s * (x + 0.04), k * r * 1.1, 0)) for s in (-1, 1) for k in (-1, 1)], 0.04, 4)


@functools.lru_cache(None)
def rib(h=2.2, reach=1.0, r=0.13):
    """Curved rib that stands in the ground and bends towards +X."""
    pts = [(0, 0, -0.2), (-0.18 * reach, 0, h * 0.4), (0.10 * reach, 0, h * 0.8), (0.62 * reach, 0, h), (reach, 0, h * 0.93)]
    return geo.tube(pts, [r * 1.1, r, r * 0.9, r * 0.6, r * 0.12])


def column(b, col, row, h=2.2, color="#8d93a8", size=1.0, broken=True, seed=0, cap=None):
    prof = [(0.42, 0), (0.42, 0.18), (0.33, 0.24), (0.30, 0.3), (0.28, h)]
    prof += [(0.0, h)] if broken else [(0.36, h + 0.08), (0.42, h + 0.12), (0.42, h + 0.30), (0, h + 0.30)]
    parts = [(geo.lathe(prof, 14), f"{color}:stone")]
    parts.append((geo.join(*[geo.tube([(math.sin(a) * 0.292, -math.cos(a) * 0.292, 0.34), (math.sin(a) * 0.28, -math.cos(a) * 0.28, h - 0.06)], [0.022], seg=6)
                             for a in [math.tau * i / 10 for i in range(10)]]), f"{color}:stone"))
    if broken:
        parts.append((geo.rock(0.29, 0.28, 0.20, (0.02, 0, h), seed=seed + 7, cuts=10), f"{color}:stone"))
    elif cap:
        parts.append((geo.ball(0.42, 0.42, 0.14, (0, 0, h + 0.32)), cap))
    b.group(parts, col, row, seed * 23 % 60, size)


@functools.lru_cache(None)
def fir_parts(seed, snow):
    rnd = np.random.RandomState(seed)
    green, white = [], []
    for k in range(4):
        r, z = 0.72 - 0.15 * k, 0.45 + 0.46 * k
        lobes = 9 - k
        cone = geo.lathe([(r, 0), (r * 0.92, 0.06), (r * 0.5, 0.36), (0.05, 0.62)], 28, pos=(0, 0, z))
        for v in cone.vertices:
            a = math.atan2(v.co.y, v.co.x)
            q = 1 + 0.10 * math.cos(lobes * a + k)
            v.co.x *= q
            v.co.y *= q
            v.co.z -= 0.05 * math.cos(lobes * a + k) * (z + 0.2 > v.co.z)
        green.append(cone)
        if snow:
            cap = geo.lathe([(r * 0.86, 0.09), (r * 0.80, 0.17), (r * 0.46, 0.42), (0.03, 0.70)], 24, pos=(0.0, -0.02, z + 0.02), rot=(4 * rnd.rand(), 0, 0))
            white.append(cap)
    return green, white


def fir(b, col, row, size=1.0, seed=0, color="#3f7a6b", snow="#eef6ff"):
    green, white = fir_parts(seed % 3, bool(snow))
    parts = [(geo_cached_trunk(), "wood_dark")] + [(m, f"{color}:leather") for m in green] + [(m, f"{snow}:cloth") for m in white]
    b.group(parts, col, row, seed * 47 % 360, size)


@functools.lru_cache(None)
def geo_cached_trunk():
    return geo.lathe([(0.16, 0), (0.13, 0.55), (0, 0.56)], 12)
