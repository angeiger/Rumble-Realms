# SPDX-License-Identifier: GPL-3.0-or-later
"""Arena 1, meadow village: mown grass with trodden paths, a brook with stepping stones, and a
village of timbered houses, fences, stalls and fruit trees around it."""
import functools
import math

import numpy as np

from rr import geo
from rr.board import COLS, ROWS, mix, noise, rgb, smooth, tile_random

CANVAS = "#2f6a35"


def brook(c):
    """Row of the middle of the brook."""
    return 12 + 0.10 * np.sin(c * 0.9) + 0.05 * np.sin(c * 2.3 + 1)


def build(b):
    own, enemy, far = rgb("#8ccb55"), rgb("#78b557"), rgb("#4c9a45")
    path, earth, stone = rgb("#c9b071"), rgb("#8d7443"), rgb("#aab39a")
    slabs = {(2, 3), (3, 3), (8, 6), (9, 17), (9, 18), (3, 20), (1, 15), (10, 9), (5, 7), (6, 19)}

    def trail(c, r):
        """Trodden paths: from both villages to the crossing in the middle."""
        x = 6 + 1.5 * np.sin(r * 0.33 + 0.6)
        d = abs(c - x + 0.35 * noise(c, r, 0.7, 3)) + 0.42 * noise(c, r, 2.6, 4)
        return 1 - smooth(0.52, 0.72, d)

    def height(c, r):
        t, i, j = b.tiles(c, r, 0.03, 0.13, 0.07)
        inn = b.inside(c, r)
        slab = np.vectorize(lambda x, y: (x, y) in slabs)(i, j) * inn
        h = 0.055 * t * inn + 0.02 * noise(c, r, 2.2, 5) + 0.02 * slab
        out = np.maximum(0, np.maximum(np.maximum(-c, c - COLS), np.maximum(-r, r - ROWS)))
        h += 0.22 * smooth(0.0, 0.5, out) + 0.16 * smooth(0.4, 4, out) * (1 + noise(c, r, 0.5, 6))
        d = abs(r - brook(c))
        return h * smooth(0.3, 1.1, d) - 0.42 * (1 - smooth(0.16, 0.47, d))

    def color(c, r, h):
        t, i, j = b.tiles(c, r, 0.03, 0.13, 0.07)
        inn = b.inside(c, r)
        base = mix(enemy, own, smooth(11.8, 12.2, r))
        tone = 1 + 0.05 * ((i + j) % 2 - 0.5) + 0.05 * (tile_random(i, j) - 0.5) + 0.09 * noise(c, r, 0.8, 7) \
            + 0.07 * noise(c, r, 5, 8)
        grass = base * tone[..., None] * mix(0.80, 1.0, t)[..., None]
        border = far * (1 + 0.16 * noise(c, r, 0.9, 9) + 0.08 * noise(c, r, 6, 10))[..., None]
        out = mix(border, grass, inn)
        k = np.clip(trail(c, r), 0, 1) * inn * 0.55
        out = mix(out, path * (1 + 0.07 * noise(c, r, 4, 11))[..., None] * mix(0.86, 1.0, t)[..., None], k)
        slab = np.vectorize(lambda x, y: (x, y) in slabs)(i, j) * inn * smooth(0.25, 0.7, t)
        out = mix(out, stone * (0.96 + 0.1 * tile_random(i, j, 3) + 0.05 * noise(c, r, 3, 12))[..., None], slab * 0.8)
        bank = 1 - smooth(0.30, 0.62, abs(r - brook(c)))
        return mix(out, earth, bank * 0.8)

    b.ground(height, color, bump=(26, 0.35))
    b.water(-0.13, "#4fb7c9", 0.06, row0=11, row1=13)
    decorate(b)
    village(b)


def decorate(b):
    rnd = b.rnd
    blade = geo.join(*[geo.lathe([(0.035, 0), (0.025, 0.08), (0, 0.19)], 6, pos=(x, y, 0), rot=(a, e, 0))
                       for x, y, a, e in ((0, 0, 0, 0), (-0.05, 0, 0, -24), (0.05, 0.01, 0, 24), (0, -0.04, 20, 8))])
    tuft_lo, tuft_hi = blade, blade.copy()
    for _ in range(210):
        c, r = rnd.rand() * COLS, rnd.rand() * ROWS
        # Mostly along the joints of the tiles, so the cells can be read from them.
        if rnd.rand() < 0.75:
            if rnd.rand() < 0.5:
                c = round(c) + rnd.normal() * 0.05
            else:
                r = round(r) + rnd.normal() * 0.05
        if abs(r - 12) < 0.55 or not (0.05 < c < COLS - 0.05):
            continue
        b.put(tuft_lo if r < 12 else tuft_hi, "#66a548" if r < 12 else "#74b74c", c, r, 0.03, rnd.rand() * 360,
              0.55 + 0.35 * rnd.rand(), 0)
    clover = geo.join(*[geo.ball(0.05, 0.05, 0.02, (0.045 * math.cos(a), 0.045 * math.sin(a), 0.05), seg=10, rings=6)
                        for a in (0.5, 2.6, 4.7)])
    petal = geo.join(*[geo.ball(0.034, 0.034, 0.018, (0.04 * math.cos(a), 0.04 * math.sin(a), 0.07), seg=8, rings=5)
                       for a in np.linspace(0, 5.03, 5)])
    heart = geo.ball(0.028, 0.028, 0.02, (0, 0, 0.08), seg=8, rings=5)
    petals = [petal, petal.copy(), petal.copy()]
    for _ in range(26):
        c0, r0 = rnd.rand() * COLS, rnd.rand() * ROWS
        for _ in range(4):
            c, r = c0 + rnd.normal() * 0.25, r0 + rnd.normal() * 0.25
            if 0.1 < c < COLS - 0.1 and 0.1 < r < ROWS - 0.1 and abs(r - 12) > 0.7:
                b.put(clover, "#5da24a", c, r, 0.04, rnd.rand() * 360, 1.1, 0)
    for _ in range(34):
        c, r = rnd.rand() * COLS, rnd.rand() * ROWS
        if abs(r - 12) < 0.7:
            continue
        k = rnd.randint(3)
        b.put(petals[k], ("cream", "#ffe27a", "#f3c6e0")[k], c, r, 0.03, 0, 0.85, 0)
        b.put(heart, "#f0a92e", c, r, 0.03, 0, 0.85, 0)
    # Brook: flat stepping stones, pebbles and reeds.
    for k in range(3):
        s = geo.rock(0.36, 0.36, 0.13, seed=30 + k, cuts=12, bevel=0.06)
        for c in (1.5 + k, 4.5 + k, 7.5 + k, 10.5 + k):
            if c < 12:
                b.put(s, "#b9b7a6:stone", c, brook(c) + 0.02, -0.05, 90 * k + 40 * c, (1.0, 1.0 * 1.1, 1), 0.022)
    pebble = [geo.rock(0.12, 0.10, 0.07, seed=50 + k, cuts=8, bevel=0.03) for k in range(3)]
    for _ in range(60):
        c = -4 + rnd.rand() * 20
        b.put(pebble[rnd.randint(3)], "#9ba191:stone", c, brook(c) + rnd.choice([-1, 1]) * (0.42 + 0.1 * rnd.rand()),
              -0.03, rnd.rand() * 360, 0.6 + 0.6 * rnd.rand(), 0.014)


def roof(w, d, h, over=0.22):
    """Gable roof with the ridge along X."""
    x, y = w / 2 + over, d / 2 + over
    t = 0.14
    return geo.finish(geo._mesh([(-x, -y, -0.12), (x, -y, -0.12), (x, 0, h), (-x, 0, h), (-x, y, -0.12), (x, y, -0.12),
                                 (-x, -y, t - 0.12), (x, -y, t - 0.12), (x, 0, h + t), (-x, 0, h + t), (-x, y, t - 0.12),
                                 (x, y, t - 0.12)],
                                [[0, 3, 2, 1], [3, 4, 5, 2], [6, 7, 8, 9], [9, 8, 11, 10], [0, 1, 7, 6], [4, 10, 11, 5],
                                 [0, 6, 9, 3], [3, 9, 10, 4], [1, 2, 8, 7], [2, 5, 11, 8]]))


def house(b, col, row, turn=0, w=2.2, d=1.7, h=1.15, tiles="#c8553d", size=1.0, chimney=True):
    y = -d / 2
    beams = []
    for x in (-w / 2, 0, w / 2):
        beams.append(geo.box(0.13, 0.08, h, 0.02, (x, y - 0.02, h / 2)))
    for z in (0.07, h * 0.52, h - 0.05):
        beams.append(geo.box(w + 0.1, 0.08, 0.12, 0.02, (0, y - 0.02, z)))
    for x, a in ((-w * 0.25, 32), (w * 0.25, -32)):
        beams.append(geo.box(0.10, 0.07, h * 0.62, 0.02, (x, y - 0.015, h * 0.75), (0, a, 0)))
    for s in (-1, 1):
        beams += [geo.box(0.08, d + 0.1, 0.12, 0.02, (s * w / 2, 0, z)) for z in (0.07, h * 0.52, h - 0.05)]
        beams += [geo.box(0.08, 0.12, h, 0.02, (s * w / 2, yy, h / 2)) for yy in (0, d / 2)]
    gable = geo.finish(geo._mesh([(s * w / 2, yy, z) for s in (-1, 1) for yy, z in ((-d / 2, h), (d / 2, h), (0, h + 0.86))],
                                 [[0, 2, 1], [3, 4, 5], [0, 1, 4, 3], [0, 3, 5, 2], [1, 2, 5, 4]]))
    rows = [geo.tube([(-w / 2 - 0.2, y - 0.2 + (d / 2 + 0.22) * k, 0.12 + 0.97 * k), (w / 2 + 0.2, y - 0.2 + (d / 2 + 0.22) * k, 0.12 + 0.97 * k)],
                     [0.045]) for k in (0.02, 0.27, 0.52, 0.77)]
    parts = [
        (geo.box(w + 0.16, d + 0.16, 0.2, 0.05, (0, 0, 0.05)), "#8f8d86:stone"),
        (geo.box(w, d, h, 0.03, (0, 0, h / 2)), "#f1dfb8"),
        (gable, "#e6cf9f"),
        (geo.join(*beams), "#6b4326:wood"),
        (geo.place(roof(w, d, 0.95), (0, 0, h)), f"{tiles}:leather"),
        (geo.place(geo.join(*rows), (0, 0, h)), f"{tiles}:leather"),
        (geo.box(0.42, 0.08, 0.72, 0.03, (-w * 0.25, y - 0.04, 0.38)), "#8a5a2e:wood"),
        (geo.box(0.42, 0.07, 0.36, 0.03, (w * 0.25, y - 0.03, h * 0.62)), "#ffd982:glow:0.8"),
        (geo.box(0.50, 0.14, 0.12, 0.03, (w * 0.25, y - 0.08, h * 0.38)), "#a8642c:wood"),
        (geo.join(*[geo.ball(0.07, pos=(w * 0.25 + x, y - 0.1, h * 0.46), seg=10, rings=6) for x in (-0.16, 0, 0.16)]), "#f06a8a"),
    ]
    if chimney:
        parts += [(geo.box(0.3, 0.3, 0.9, 0.04, (w * 0.28, 0.25, h + 0.85)), "#9a8f86:stone"),
                  (geo.box(0.38, 0.38, 0.12, 0.03, (w * 0.28, 0.25, h + 1.3)), "#7d736c:stone")]
        b.spot("smoke", col, row, (h + 1.36) * size, size, w * 0.28 * size, 0.25 * size, turn)
    b.group(parts, col, row, turn, size)


@functools.lru_cache(None)
def tree_parts(fruit, seed):
    rnd = np.random.RandomState(seed)
    crown = geo.merge([geo.ball(0.62, pos=(0, 0, 1.25)), geo.ball(0.45, pos=(-0.42, -0.1, 1.05)),
                       geo.ball(0.45, pos=(0.42, -0.05, 1.08)), geo.ball(0.42, pos=(0.05, -0.35, 1.0)),
                       geo.ball(0.42, pos=(0.0, 0.1, 1.65))], 0.07, 3, 0.10, seed)
    apples = [geo.ball(0.085, pos=(math.sin(a) * 0.62, -abs(math.cos(a)) * 0.62, 1.1 + 0.55 * math.sin(k)), seg=10, rings=7)
              for a, k in zip(rnd.rand(8) * 4 - 2, rnd.rand(8) * 2 - 0.7)]
    return [(geo.tube([(0, 0, 0), (0.03, 0, 0.4), (0, 0, 0.95)], [0.17, 0.11, 0.13]), "wood"), (crown, "#4fa345:leather"),
            (geo.join(*apples), fruit)]


def tree(b, col, row, size=1.0, fruit="#e8483a", seed=0):
    b.group(tree_parts(fruit, seed % 4), col, row, (seed * 37) % 40 - 20, size)


@functools.lru_cache(None)
def bush_parts(color, seed, flowers):
    rnd = np.random.RandomState(seed)
    m = geo.merge([geo.ball(0.34, pos=(0, 0, 0.2)), geo.ball(0.26, pos=(-0.28, -0.05, 0.14)),
                   geo.ball(0.27, pos=(0.27, 0.02, 0.15))], 0.05, 3, 0.07, seed)
    parts = [(m, f"{color}:leather")]
    if flowers:
        parts.append((geo.join(*[geo.ball(0.055, pos=(x, -0.18 - 0.1 * rnd.rand(), 0.25 + 0.22 * rnd.rand()), seg=8, rings=6)
                                 for x in np.linspace(-0.35, 0.35, 6)]), flowers))
    return parts


def bush(b, col, row, size=1.0, color="#4b9a42", seed=0, flowers=None):
    b.group(bush_parts(color, seed % 3, flowers), col, row, (seed * 53) % 60 - 30, size, outline=0.028)


def fence(b, col0, row0, col1, row1):
    """Posts and two rails between two places."""
    n = max(1, round(math.hypot(col1 - col0, row1 - row0) / 0.72))
    post = geo.join(geo.box(0.13, 0.13, 0.55, 0.04, (0, 0, 0.27)), geo.lathe([(0.085, 0.53), (0.05, 0.6), (0, 0.64)], 8))
    p0, p1 = np.array(b.at(col0, row0)), np.array(b.at(col1, row1))
    for k in range(n + 1):
        t = k / n
        b.put(post, "#b77a42:wood", col0 + (col1 - col0) * t, row0 + (row1 - row0) * t, 0.12, b.rnd.rand() * 12 - 6, 1, 0.026)
    rails = [geo.tube([tuple(p0 + (0, 0, z)), tuple(p1 + (0, 0, z))], [0.048]) for z in (0.30, 0.50)]
    b.put(geo.join(*rails), "#c98d52:wood", 6, 12, 0, 0, 1, 0.026)


def stall(b, col, row, turn, stripe):
    strips, white = [], []
    for k in range(6):
        x = -0.75 + 0.3 * k + 0.0
        s = geo.sheet(lambda u, v, x=x: (x + 0.3 * v - 0.15 + 0.0, -0.62 + 0.95 * u, 1.05 + 0.42 * u - 0.05 * math.sin(math.pi * v)), 6, 4, 0.05)
        (strips if k % 2 else white).append(s)
    goods = [geo.ball(0.085, pos=(x, -0.42 + y, 0.56), seg=10, rings=7) for x in np.linspace(-0.62, -0.1, 4) for y in (0, 0.16)]
    more = [geo.ball(0.085, pos=(x, -0.42 + y, 0.56), seg=10, rings=7) for x in np.linspace(0.12, 0.62, 4) for y in (0, 0.16)]
    b.group([(geo.box(1.6, 0.6, 0.48, 0.04, (0, -0.3, 0.25)), "#a8703a:wood"),
             (geo.join(*[geo.box(0.09, 0.09, 1.3, 0.02, (x, y, 0.65)) for x in (-0.78, 0.78) for y in (-0.55, 0.3)]), "wood_dark"),
             (geo.join(*strips), stripe), (geo.join(*white), "cream"), (geo.join(*goods), "#e8483a"), (geo.join(*more), "#ffb52e")],
            col, row, turn)


def village(b):
    house(b, 2.2, -2.5, 6, tiles="#c9563c")
    house(b, 9.6, -2.6, -7, w=2.5, tiles="#b8483f")
    house(b, 6.0, -4.2, 0, w=2.4, tiles="#d07a3c", size=0.95)
    house(b, -2.3, 4.2, 34, tiles="#b8483f")
    house(b, 14.3, 7.6, -34, tiles="#c9563c")
    house(b, -2.6, 17.0, 36, tiles="#d07a3c")
    house(b, 14.5, 19.0, -36, tiles="#b8483f")
    stall(b, -1.9, 9.0, 40, "#e0564a")
    stall(b, 13.9, 14.6, -40, "#4aa36a")
    stall(b, 6.0, -1.55, 0, "#e0a23a")
    for k, (c, r, s) in enumerate(((-0.6, -1.2, 0.9), (12.7, -1.1, 0.95), (-1.6, 1.0, 1.0), (13.7, 2.6, 1.05), (-3.3, 7.4, 1.1), (15.2, 11.4, 1.1),
                                   (-1.8, 13.6, 1.0), (-3.6, 20.8, 1.1), (15.4, 22.8, 1.1), (4.1, -3.2, 1.0), (13.3, 4.9, 0.8), (-1.3, 20.6, 0.95),
                                   (13.4, 16.9, 0.85), (-3.4, 11.4, 1.0), (15.5, 4.4, 1.1), (0.0, -4.4, 1.1), (12.4, -4.2, 1.1))):
        tree(b, c, r, s, ("#e8483a", "#ffb52e", "#e8483a")[k % 3], k)
    fence(b, -0.45, 0.0, -0.45, 11.0)
    fence(b, -0.45, 13.0, -0.45, 24.4)
    fence(b, 12.45, 0.0, 12.45, 11.0)
    fence(b, 12.45, 13.0, 12.45, 24.4)
    fence(b, -0.45, -0.45, 4.6, -0.45)
    fence(b, 7.4, -0.45, 12.45, -0.45)
    fence(b, -0.45, 24.75, 4.6, 24.75)
    fence(b, 7.4, 24.75, 12.45, 24.75)
    for c, r in ((-0.45, -0.45), (4.6, -0.45), (7.4, -0.45), (12.45, -0.45), (-0.45, 11.0), (12.45, 13.0), (-0.45, 24.75), (4.6, 24.75), (7.4, 24.75), (12.45, 24.75)):
        b.spot("pennant", c, r, 0.6)
    for c, r in ((-1.2, 6.0), (13.0, 9.6), (-1.0, 18.6), (13.1, 21.6), (3.0, 25.6), (9.4, 25.5), (2.0, -1.0), (10.6, -0.9)):
        b.spot("butterfly", c, r, 0.7)
    rnd = b.rnd
    colors = (None, "#ffd64a", None, "#f48ab0", "cream", None)
    for k in range(46):
        side = k % 2
        r = -1 + 26.5 * (k + rnd.rand()) / 46
        if abs(r - 12) < 0.9:
            continue
        c = -0.95 - rnd.rand() * 0.5 if side == 0 else 12.95 + rnd.rand() * 0.5
        bush(b, c, r, 0.75 + 0.35 * rnd.rand(), ("#4b9a42", "#5aa84a", "#3f8c3f")[k % 3], k, colors[k % 6])
    for k in range(20):
        c = -1 + 14 * (k + rnd.rand()) / 20
        bush(b, c, 25.5 + 0.8 * rnd.rand(), 0.9 + 0.4 * rnd.rand(), ("#4b9a42", "#3f8c3f")[k % 2], 90 + k, colors[(k * 5) % 6])
    for k in range(70):
        c, r = -4 + 20 * rnd.rand(), 26.4 + 2.8 * rnd.rand()
        bush(b, c, r, 1.1 + 0.8 * rnd.rand(), ("#3f8c3f", "#4b9a42", "#38803b")[k % 3], 200 + k % 9, None)
    barrel = [(geo.lathe([(0.17, 0), (0.215, 0.2), (0.17, 0.42), (0.13, 0.42), (0.13, 0.38), (0, 0.38)], 18, 0), "wood"),
              (geo.join(geo.torus(0.2, 0.02, (0, 0, 0.1)), geo.torus(0.2, 0.02, (0, 0, 0.32))), "iron")]
    for c, r in ((-1.0, 9.9), (4.9, -0.95), (7.3, -0.95), (13.0, 13.4), (12.95, 13.9)):
        b.group(barrel, c, r, 0, 1.1, 0.12)
