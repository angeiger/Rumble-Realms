# SPDX-License-Identifier: GPL-3.0-or-later
"""Arena 5, dragon lair: dark basalt slabs with ornaments, a fissure of lava, heaps of gold, the
skeleton of a dragon and the stumps of columns."""
import functools
import math

import numpy as np

from arenas import props
from rr import geo
from rr.board import COLS, ROWS, mix, noise, rgb, smooth, tile_random

CANVAS = "#1c141f"


def crack(c):
    """Middle of the fissure."""
    return 12 + 0.12 * np.sin(c * 1.3) + 0.07 * np.sin(c * 3.1 + 1)


def build(b):
    own, enemy, far = rgb("#736b84"), rgb("#7a5a5a"), rgb("#3a2f40")
    joint, hot, ash = rgb("#2c2434"), rgb("#ff7a22"), rgb("#4a3c48")

    def vein(c, r):
        """Glowing veins in the rock of the border."""
        n = abs(noise(c, r, 0.55, 23, 2))
        return (1 - smooth(0.012, 0.05, n)) * smooth(0.8, 1.6, props.outside(c, r))

    def height(c, r):
        t, i, j = b.tiles(c, r, 0.05, 0.06, 0.02)
        inn, out = b.inside(c, r, 0.08), props.outside(c, r)
        # Every slab has a sunken frame.
        u, v = abs(c - i - 0.5), abs(r - j - 0.5)
        ring = np.maximum(u, v)
        frame = smooth(0.30, 0.325, ring) * (1 - smooth(0.355, 0.38, ring))
        h = (0.09 * t - 0.022 * frame) * inn + 0.03 * inn * tile_random(i, j, 2) * t
        h += 0.12 * smooth(0, 0.3, out) + 0.30 * smooth(0.6, 3.5, out) * (1 + noise(c, r, 0.6, 6)) + 0.08 * out.clip(0, 1) * noise(c, r, 1.8, 8)
        d = abs(r - crack(c)) + 0.07 * noise(c, r, 2.0, 15)
        return h * smooth(0.30, 0.7, d) - 0.6 * (1 - smooth(0.16, 0.34, d)) - 0.10 * vein(c, r)

    def color(c, r, h):
        t, i, j = b.tiles(c, r, 0.05, 0.06, 0.02)
        inn = b.inside(c, r, 0.08)
        base = mix(enemy, own, smooth(11.8, 12.2, r))
        tone = 1 + 0.12 * (tile_random(i, j) - 0.5) + 0.05 * ((i + j) % 2 - 0.5) + 0.06 * noise(c, r, 0.9, 7) + 0.05 * noise(c, r, 6, 8)
        u, v = abs(c - i - 0.5), abs(r - j - 0.5)
        ring = np.maximum(u, v)
        frame = smooth(0.29, 0.32, ring) * (1 - smooth(0.36, 0.39, ring))
        slab = base * tone[..., None]
        slab = mix(slab, joint, 0.20 * frame)
        field = mix(mix(joint, base, 0.15), slab, t)
        edge = far * (1 + 0.20 * noise(c, r, 0.9, 9) + 0.12 * noise(c, r, 4, 10))[..., None]
        out = mix(edge, field, inn)
        d = abs(r - crack(c)) + 0.07 * noise(c, r, 2.0, 15)
        out = mix(out, ash, 0.75 * (1 - smooth(0.30, 0.62, d)))
        return mix(out, hot, 0.9 * vein(c, r))

    b.ground(height, color, rough=0.75, bump=(15, 0.35))
    lava(b)
    ornaments(b)
    hoard(b)


def lava(b):
    b.water(-0.20, "#ff6a1a", 0.5, row0=11, row1=13, kind="glow", glow=1.5)
    rnd = b.rnd
    crust = [geo.rock(0.24, 0.17, 0.08, seed=90 + k, cuts=9, bevel=0.03) for k in range(4)]
    for k in range(58):
        c = -4 + 20 * (k + rnd.rand()) / 58
        b.put(crust[k % 4], "#3a2a33:stone", c, crack(np.array(c)) + 0.10 * rnd.normal(), -0.17, rnd.rand() * 360, 0.7 + 0.5 * rnd.rand(), 0)
    for k in range(9):
        b.light(-3 + 2.25 * k, 12, 0.35, "#ff8a3a", 14, 0.5)
        b.spot("lava", -3 + 2.25 * k, 12)
    for c in (-3.0, -1.9, -0.8, 12.8, 13.9, 15.0):
        b.spot("embers", c, 12)


def ornaments(b):
    """Inlays of dull bronze in a few slabs: claw, eye, flame."""
    claw = geo.join(*[geo.tube([(x, 0.2, 0), (x * 1.3 + 0.05, 0, 0), (x * 0.9, -0.22, 0)], [0.012, 0.028, 0.006], seg=6) for x in (-0.13, 0, 0.13)])
    eye = geo.join(geo.tube([(0.24 * math.sin(a), 0.12 * math.cos(a), 0) for a in np.linspace(0, math.tau, 21)], [0.018], seg=6), geo.box(0.05, 0.20, 0.02, 0.008))
    for k, (i, j) in enumerate(((2, 2), (9, 3), (5, 6), (1, 9), (10, 8), (3, 14), (8, 16), (5, 20), (10, 21), (1, 18), (6, 2))):
        b.put((claw, eye)[k % 2], "#8a7a62:metal", i + 0.5, j + 0.5, 0.115, 0, 1, 0)


@functools.lru_cache(None)
def coins(seed, n=70, r=1.0):
    rnd = np.random.RandomState(seed)
    out = []
    for _ in range(n):
        q = rnd.rand() ** 0.6
        a = rnd.rand() * math.tau
        z = 0.62 * r * (1 - q) ** 0.9
        out.append(geo.lathe([(0.085, 0), (0.085, 0.03), (0, 0.032)], 12, pos=(math.cos(a) * q * r, math.sin(a) * q * r * 0.8, z), rot=(rnd.rand() * 50 - 25, rnd.rand() * 50 - 25, 0)))
    return geo.join(*out)


@functools.lru_cache(None)
def heap(seed):
    return geo.merge([geo.lathe([(1.0, 0), (0.86, 0.13), (0.52, 0.42), (0.2, 0.62), (0, 0.66)], 30, 2, scale=(1, 0.8, 1)),
                      geo.ball(0.45, 0.4, 0.26, (0.55, -0.2, 0.05)), geo.ball(0.45, 0.4, 0.24, (-0.5, 0.12, 0.05))], 0.06, 3, 0.07, seed)


@functools.lru_cache(None)
def goblet():
    return geo.lathe([(0.12, 0), (0.12, 0.03), (0.03, 0.07), (0.03, 0.2), (0.13, 0.27), (0.15, 0.42), (0.12, 0.42), (0.08, 0.28), (0, 0.27)], 16)


def gold(b, c, r, size=1.0, seed=0, extra=True):
    z = b.ground_height(c, r) - 0.03
    parts = [(heap(seed % 3), "#f0a92a:metal"), (coins(seed % 3), "#ffd152:metal")]
    b.group(parts, c, r, seed * 71 % 360, size, z, 0.024)
    if extra:
        gem = ("#e2466c:gem:0.3", "#5fd8a8:gem:0.3", "#b58cf0:gem:0.3")
        rnd = np.random.RandomState(seed + 3)
        for k in range(3):
            a = rnd.rand() * math.tau
            x, y = math.cos(a) * 0.55 * size, -abs(math.sin(a)) * 0.4 * size
            b.put(geo.crystal(0.10, 0.18), gem[(k + seed) % 3], c + x, r - y, z + 0.27 * size, rnd.rand() * 90, 1.2, 0.018, 20)
        b.put(goblet(), "#ffd152:metal", c + 0.35 * size, r + 0.25 * size, z + 0.22 * size, 0, 1.1, 0.018, 24)


def chest(b, c, r, turn, size=1.0):
    z = b.ground_height(c, r) - 0.02
    box = geo.box(1.0, 0.62, 0.46, 0.04, (0, 0, 0.23))
    lid = geo.place(geo.lathe([(0.31, -0.5), (0.31, 0.5), (0, 0.5)], 20, rot=(0, 90, 0)), (0, 0.42, 0.62), (0, 0, 0), (1, 1, 0.8))
    bands = geo.join(*[geo.box(0.10, 0.68, 0.50, 0.02, (x, 0, 0.23)) for x in (-0.38, 0.38)], geo.box(0.18, 0.08, 0.2, 0.03, (0, -0.33, 0.36)))
    inside = geo.place(coins(1, 70, 1.0), (0, 0, 0.42), scale=(0.44, 0.33, 0.4))
    b.group([(box, "#7a4a2c:wood"), (lid, "#7a4a2c:wood"), (bands, "gold"), (geo.ball(0.42, 0.26, 0.14, (0, 0, 0.44)), "#f0a92a:metal"), (inside, "#ffd152:metal")], c, r, turn, size, z, 0.026)


def dragon(b, col, row, size):
    """Skull that rests on its jaw, horns, and the ribs behind it."""
    skull = geo.merge([geo.ball(0.72, 0.70, 0.56, (0, 0.1, 0.78)), geo.ball(0.46, 0.80, 0.32, (0, -0.72, 0.56)), geo.ball(0.26, 0.26, 0.2, (0.20, -1.36, 0.60)), geo.ball(0.26, 0.26, 0.2, (-0.20, -1.36, 0.60)),
                       geo.ball(0.24, 0.32, 0.18, (0.46, -0.28, 1.02)), geo.ball(0.24, 0.32, 0.18, (-0.46, -0.28, 1.02))], 0.06, 5)
    jaw = geo.merge([geo.ball(0.42, 0.85, 0.13, (0, -0.65, 0.12)), geo.ball(0.55, 0.4, 0.16, (0, 0.1, 0.16))], 0.06, 4)
    holes = geo.join(*[geo.ball(0.20, 0.17, 0.17, (k * 0.50, -0.42, 0.82), (0, 0, k * 40)) for k in (1, -1)], *[geo.ball(0.06, 0.08, 0.08, (k * 0.17, -1.58, 0.66)) for k in (1, -1)])
    glow = geo.join(*[geo.ball(0.075, pos=(k * 0.53, -0.53, 0.82)) for k in (1, -1)])
    teeth = geo.join(*[geo.lathe([(0.07, 0), (0.05, 0.12), (0, 0.27)], 8, pos=(k * (0.40 - 0.05 * i), -0.62 - 0.24 * i, 0.42), rot=(180, 0, 0)) for k in (1, -1) for i in range(4)])
    horns = geo.join(*[geo.tube([(k * 0.42, 0.45, 1.05), (k * 0.78, 0.85, 1.42), (k * 1.02, 0.95, 1.95), (k * 0.95, 0.70, 2.45)], [0.21, 0.18, 0.12, 0.02]) for k in (1, -1)],
                     *[geo.tube([(k * 0.62, 0.2, 0.75), (k * 1.0, 0.45, 0.85), (k * 1.25, 0.5, 1.15)], [0.13, 0.10, 0.02]) for k in (1, -1)])
    z = b.ground_height(col, row) - 0.03
    b.group([(skull, "#d8cdb0:bone"), (jaw, "#c9bc9c:bone"), (holes, "#1b1220"), (glow, "#ff9a3a:glow:2.0"), (teeth, "#f2ead2:bone"), (horns, "#9a8a78:bone")], col, row, 4, size, z, 0.034)
    b.light(col, row + 0.9, 0.9, "#ff9a4a", 40, 0.3)
    b.spot("lantern", col, row, z + 0.8 * size, 1.5)
    for i in range(4):
        for k in (0, 1):
            b.put(props.rib(2.1 - 0.25 * i, 1.05, 0.13), "#c9bc9c:bone", col + (-1.35 - 0.05 * i if k == 0 else 1.35 + 0.05 * i), row - 1.35 - 0.75 * i, z, 0 if k == 0 else 180, size, 0.032)
    spine = [geo.merge([geo.ball(0.24, 0.20, 0.18), geo.lathe([(0.12, 0), (0, 0.42)], 10, pos=(0, 0, 0.08))], 0.05, 3)]
    for i in range(6):
        b.put(spine[0], "#d8cdb0:bone", col, row - 1.1 - 0.52 * i, z + 0.18, 0, size * (1.1 - 0.05 * i), 0.03)


def hoard(b):
    rnd = b.rnd
    dragon(b, 6.0, -1.35, 0.98)
    for k, (c, r, s) in enumerate(((2.7, -1.35, 1.15), (9.4, -1.4, 1.2), (-1.7, 2.6, 1.2), (13.8, 5.2, 1.25), (-2.2, 9.0, 1.3), (14.2, 9.8, 1.1), (-1.8, 16.2, 1.15), (13.9, 17.4, 1.3),
                                  (-2.0, 22.4, 1.3), (14.0, 23.4, 1.2), (1.6, 26.0, 1.25), (6.2, 26.6, 1.4), (10.6, 26.1, 1.25), (-0.6, -3.0, 1.4), (12.6, -3.2, 1.4))):
        gold(b, c, r, s, k)
    chest(b, 4.0, -0.95, 16)
    chest(b, 8.25, -0.9, -18, 0.95)
    chest(b, 13.0, 7.2, -24)
    chest(b, -1.0, 19.6, 24)
    chest(b, 4.0, 25.8, 8, 1.05)
    for k, (c, r, h) in enumerate(((0.3, -1.1, 2.3), (11.7, -1.1, 1.7), (-1.0, 5.4, 1.5), (13.0, 2.4, 2.2), (-1.0, 14.0, 2.1), (13.0, 14.4, 1.4), (13.0, 20.6, 2.0), (-1.1, 24.6, 1.2), (12.9, 25.2, 1.5))):
        props.column(b, c, r, h, "#6d6480", 1.0, True, k)
    drum = geo.lathe([(0.29, 0), (0.29, 1.3), (0, 1.3)], 14, rot=(0, 90, 0))
    for c, r, a in ((-2.7, 6.6, 20), (14.3, 12.9, -12), (8.2, 25.7, 6)):
        b.put(drum, "#6d6480:stone", c, r, b.ground_height(c, r) + 0.24, a, 1, 0.03)
    props.boulders(b, props.border(rnd, 70, 0.55, 3.8), "#4a3d50", 0.42, 50, 0.0, 0.85)
    props.boulders(b, [(-4 + 20 * rnd.rand(), 27.2 + 2.2 * rnd.rand()) for _ in range(40)], "#3d3244", 0.62, 60, 0.0, 0.85)
    flat = geo.lathe([(0.085, 0), (0.085, 0.03), (0, 0.032)], 12)
    for _ in range(70):  # scattered coins, a few of them also on the field's edge
        c, r = -2 + 16 * rnd.rand(), -2 + 28 * rnd.rand()
        if 0.15 < c < COLS - 0.15 and 0.15 < r < ROWS - 0.15 or abs(r - 12) < 0.8:
            continue
        b.put(flat, "#ffd152:metal", c, r, b.ground_height(c, r) + 0.02, 0, 1, 0.012, 14 * rnd.normal())
