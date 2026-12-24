# SPDX-License-Identifier: GPL-3.0-or-later
"""Arena 4, frost peak: trodden snow over slabs with runes, a frozen river with cracks, ice spikes,
snowy firs and a mountain temple."""
import functools
import math

import numpy as np

from arenas import props
from rr import geo
from rr.board import COLS, ROWS, mix, noise, rgb, smooth, tile_random

CANVAS = "#2b4a68"


def build(b):
    own, enemy, far = rgb("#c3d3e2"), rgb("#9fb4cb"), rgb("#d3e2f0")
    joint, snow, shade = rgb("#7f98b4"), rgb("#dfeaf4"), rgb("#8fabca")

    def bank(c):
        return 0.10 * np.sin(c * 1.1) + 0.06 * np.sin(c * 2.7 + 2)

    def height(c, r):
        t, i, j = b.tiles(c, r, 0.04, 0.10, 0.05)
        inn, out = b.inside(c, r), props.outside(c, r)
        drift = smooth(0.15, 0.55, noise(c, r, 0.55, 13))
        h = 0.05 * t * inn * (1 - 0.6 * drift) + 0.05 * drift * inn + 0.012 * noise(c, r, 2.5, 5)
        h += 0.28 * smooth(0.0, 0.6, out) + 0.30 * smooth(0.4, 4, out) * (1 + noise(c, r, 0.45, 6)) + 0.05 * out.clip(0, 1) * noise(c, r, 1.6, 7)
        d = abs(r - 12 - bank(c))
        return h * smooth(0.45, 1.0, d) - 0.35 * (1 - smooth(0.36, 0.56, d))

    def color(c, r, h):
        t, i, j = b.tiles(c, r, 0.04, 0.10, 0.05)
        inn = b.inside(c, r)
        base = mix(enemy, own, smooth(11.8, 12.2, r))
        tone = 1 + 0.07 * (tile_random(i, j) - 0.5) + 0.04 * ((i + j) % 2 - 0.5) + 0.04 * noise(c, r, 0.9, 7) + 0.03 * noise(c, r, 6, 8)
        slab = base * tone[..., None]
        field = mix(mix(joint, base, 0.30), slab, t)
        # Fresh snow lies in soft patches over the slabs and hides some of the joints.
        field = mix(field, mix(base, snow, 0.55) * tone[..., None], 0.55 * smooth(0.18, 0.5, noise(c, r, 0.55, 13)))
        edge = far * (1 + 0.06 * noise(c, r, 0.9, 9))[..., None]
        edge = mix(edge, shade, 0.35 * smooth(0.0, 0.6, noise(c, r, 0.6, 19)))
        return mix(edge, field, inn)

    b.ground(height, color, rough=0.8, bump=(20, 0.18))
    river(b, bank)
    runes(b)
    peak(b)


def river(b, bank):
    b.water(-0.12, "#7fb6cf", 0.22, row0=11, row1=13)
    rnd = b.rnd
    lines = []
    for k in range(17):  # cracks: jagged white lines just above the ice
        x = -9.5 + 19 * (k + rnd.rand()) / 17
        p = [(x, -0.42 + 0.84 * rnd.rand(), 0)]
        a = rnd.rand() * math.tau
        for _ in range(rnd.randint(3, 6)):
            a += rnd.normal() * 0.7
            q = p[-1]
            p.append((q[0] + 0.26 * math.cos(a), float(np.clip(q[1] + 0.2 * math.sin(a), -0.55, 0.55)), 0))
        lines.append(geo.tube(p, [0.012, 0.02, 0.006], seg=5))
    b.put(geo.join(*lines), "#e8f6ff:glow:0.25", 6, 12, -0.105, 0, 1, 0)
    floes = [geo.rock(0.34, 0.30, 0.08, seed=70 + k, cuts=9, bevel=0.03) for k in range(3)]
    for k in range(18):
        c = -3.6 + 19.2 * (k + rnd.rand()) / 18
        b.put(floes[k % 3], "#b7d9ea:gloss", c, 12 + bank(np.array(c)) + 0.16 * rnd.normal(), -0.10, rnd.rand() * 360, 0.6 + 0.5 * rnd.rand(), 0.014)


def runes(b):
    """Shallow signs in some slabs."""
    rnd = b.rnd
    for i, j in ((2, 3), (9, 5), (5, 8), (3, 16), (8, 19), (10, 15), (1, 21), (6, 2)):
        strokes = []
        for _ in range(4):
            x, y = (rnd.randint(3) - 1) * 0.16, (rnd.randint(3) - 1) * 0.18
            a = rnd.choice([0, 45, 90, -45])
            strokes.append(geo.box(0.24, 0.045, 0.02, 0.008, (x * 0.6, y * 0.6, 0), (0, 0, a)))
        ring = geo.tube([(math.sin(a) * 0.31, math.cos(a) * 0.36, 0) for a in np.linspace(0, math.tau, 25)], [0.018], seg=5)
        b.put(geo.join(ring, *strokes), "#7ea3c0", i + 0.5, j + 0.5, 0.075, 0, 1, 0)


@functools.lru_cache(None)
def spikes(seed):
    rnd = np.random.RandomState(seed)
    return geo.join(geo.crystal(0.30, 1.9, (0, 0, -0.1), (3, 5, 0), 5),
                    *[geo.crystal(0.13 + 0.10 * rnd.rand(), 0.7 + 0.7 * rnd.rand(), (math.cos(a) * 0.32, math.sin(a) * 0.22, -0.1), (-math.sin(a) * 18, math.cos(a) * 24, rnd.rand() * 90), 5)
                      for a in np.linspace(0, 5.2, 5)])


def temple(b, col, row, size=1.0):
    """Small temple in the snow: steps, four columns, gable with a glowing rune."""
    steps = geo.join(geo.box(4.6, 2.4, 0.22, 0.05, (0, 0, 0.11)), geo.box(4.1, 2.0, 0.22, 0.05, (0, 0, 0.32)))
    cella = geo.box(2.9, 1.3, 1.6, 0.04, (0, 0.15, 1.2))
    door = geo.box(0.8, 0.1, 1.15, 0.04, (0, -0.52, 0.95))
    prof = [(0.25, 0.42), (0.25, 0.52), (0.18, 0.58), (0.16, 1.85), (0.24, 1.93), (0.24, 2.02), (0, 2.02)]
    cols = geo.join(*[geo.lathe(prof, 16, pos=(x, -0.72, 0)) for x in (-1.6, -0.58, 0.58, 1.6)])
    lintel = geo.box(4.0, 1.9, 0.26, 0.04, (0, 0, 2.14))
    gable = geo.finish(geo._mesh([(s * x, y, z) for y in (-0.92, 0.92) for s, x, z in ((-1, 2.1, 2.26), (1, 2.1, 2.26), (1, 0.0, 3.15))],
                                 [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]]))
    snow = geo.finish(geo._mesh([(s * x, y, z) for y in (-1.08, 1.05) for s, x, z in ((-1, 2.3, 2.24), (0, 0, 3.24), (1, 2.3, 2.24), (1, 2.3, 2.44), (0, 0, 3.50), (-1, 2.3, 2.44))],
                                [[0, 1, 4, 5], [1, 2, 3, 4], [6, 11, 10, 7], [7, 10, 9, 8], [5, 4, 10, 11], [4, 3, 9, 10], [0, 5, 11, 6], [2, 8, 9, 3], [0, 6, 7, 1], [1, 7, 8, 2]]))
    rune = geo.join(geo.crystal(0.16, 0.34, (0, -0.96, 2.42)), geo.box(0.5, 0.04, 0.05, 0.01, (0, -0.94, 2.52)))
    cicles = geo.join(*[geo.lathe([(0.05, 0), (0, 0.16 + 0.16 * abs(math.sin(k * 2.3)))], 7, pos=(-1.9 + 0.27 * k, -0.98, 2.22), rot=(180, 0, 0)) for k in range(15)])
    b.group([(steps, "#8aa0ba:stone"), (cella, "#73899f:stone"), (door, "#22344c"), (cols, "#a9bdd2:stone"), (lintel, "#98adc4:stone"), (gable, "#8aa0ba:stone"),
             (snow, "#f0f7ff"), (rune, "#7de6ff:glow:1.4"), (cicles, "#bfe9ff:gloss")], col, row, 0, size, 0.22)
    b.light(col, row + 0.9, 1.6, "#7de6ff", 40, 0.3)


def peak(b):
    rnd = b.rnd
    temple(b, 6.0, -1.9, 0.92)
    b.spot("snow", 6, 12)
    b.spot("rune", 6.0, -1.0, 2.2, 1.0)
    for k in range(3):
        b.spot("aurora", 1.5 + 4.5 * k, -3.6 + 0.5 * (k % 2), 0, 1.0 + 0.1 * k)
    for c, r, s in ((2.9, -0.95, 0.75), (9.1, -0.95, 0.75), (-1.2, 1.5, 0.9), (13.3, 3.4, 1.0), (-1.5, 8.8, 1.05), (13.6, 9.6, 0.9), (-1.2, 14.8, 0.95), (13.2, 16.6, 1.0),
                    (-1.6, 21.6, 1.05), (13.5, 22.6, 0.95), (0.4, 25.7, 0.8), (11.4, 25.8, 0.85), (5.2, 26.6, 0.7)):
        b.put(spikes(rnd.randint(3)), "#8fd3f2:gem:0.35", c, r, b.ground_height(c, r) - 0.05, rnd.rand() * 360, s, 0.032)
    for k, (c, r, s) in enumerate(((-2.9, -0.6, 1.15), (14.6, -0.8, 1.2), (0.9, -2.7, 1.1), (11.2, -2.8, 1.1), (-3.2, 4.2, 1.15), (15.4, 6.2, 1.2), (-2.4, 5.9, 0.95), (14.2, 1.3, 0.95),
                                  (-3.3, 10.4, 1.1), (15.3, 13.9, 1.15), (-2.6, 17.6, 1.15), (14.6, 19.6, 1.1), (-3.4, 19.4, 1.05), (15.6, 24.0, 1.2), (-2.6, 24.4, 1.1), (2.9, -4.3, 1.0), (9.4, -4.4, 1.0),
                                  (-0.6, -4.4, 1.05), (12.9, -4.5, 1.05), (1.6, 27.6, 1.1), (4.0, 28.2, 1.15), (7.6, 27.9, 1.1), (10.0, 28.1, 1.15), (12.8, 27.7, 1.1), (-0.9, 27.9, 1.15), (15.2, 28.0, 1.2), (-3.3, 28.2, 1.2))):
        props.fir(b, c, r, s, k)
    props.boulders(b, props.border(rnd, 40, 0.55, 3.8), "#7f95ae", 0.36, 40, -0.04)
    drift = geo.merge([geo.ball(0.55, 0.42, 0.20), geo.ball(0.36, 0.30, 0.15, (0.45, 0.05, -0.02)), geo.ball(0.34, 0.30, 0.14, (-0.45, -0.03, -0.02))], 0.05, 4)
    for k, (c, r) in enumerate(props.border(rnd, 40, 0.45, 3.8)):
        b.put(drift, "#e4eef8", c, r, b.ground_height(c, r), rnd.rand() * 40 - 20, 0.7 + 0.7 * rnd.rand(), 0.02)
