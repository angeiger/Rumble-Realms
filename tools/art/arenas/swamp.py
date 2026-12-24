# SPDX-License-Identifier: GPL-3.0-or-later
"""Arena 2, bone swamp: wet earth with half sunken slabs, a rotten plank walk over dark water,
giant bones, gnarled willows and glowing mushrooms around it."""
import functools
import math

import numpy as np

from arenas import props
from rr import geo
from rr.board import COLS, ROWS, mix, noise, rgb, smooth, tile_random

CANVAS = "#1d2f2a"


def build(b):
    own, enemy, far = rgb("#8b9a5c"), rgb("#6f8462"), rgb("#4c6642")
    mud, moss, dark = rgb("#5d5138"), rgb("#7f9f48"), rgb("#22372f")

    def pools(c, r):
        """Puddles of dark water on the border only."""
        return smooth(0.18, 0.42, noise(c, r, 0.42, 21)) * smooth(0.7, 1.6, props.outside(c, r))

    def height(c, r):
        t, i, j = b.tiles(c, r, 0.05, 0.12, 0.10)
        inn, out = b.inside(c, r), props.outside(c, r)
        sunk = 0.5 + 0.5 * tile_random(i, j, 2)
        h = 0.07 * t * inn * sunk + 0.025 * noise(c, r, 1.8, 5)
        h += (0.14 * smooth(0, 0.6, out) + 0.12 * smooth(0.5, 4, out) * (1 + noise(c, r, 0.5, 6))) * (1 - pools(c, r))
        h -= 0.30 * pools(c, r)
        d = abs(r - 12)
        return h * smooth(0.45, 1.1, d) - 0.55 * (1 - smooth(0.30, 0.62, d + 0.06 * noise(c, r, 1.5, 9)))

    def color(c, r, h):
        t, i, j = b.tiles(c, r, 0.05, 0.12, 0.10)
        d = np.minimum(np.minimum(c, COLS - c), np.minimum(r, ROWS - r))
        inn = smooth(-0.30, 0.10, d + 0.22 * noise(c, r, 1.6, 31))  # the edge of the field frays out
        base = mix(enemy, own, smooth(11.8, 12.2, r))
        tone = 1 + 0.10 * (tile_random(i, j) - 0.5) + 0.05 * ((i + j) % 2 - 0.5) + 0.07 * noise(c, r, 0.9, 7) + 0.06 * noise(c, r, 5, 8)
        slab = base * tone[..., None]
        # Mud in the joints, moss that grows over some corners.
        field = mix(mix(mud, base, 0.5) * (1 + 0.08 * noise(c, r, 4, 3))[..., None], slab, t)
        field = mix(field, moss * tone[..., None], 0.55 * smooth(0.22, 0.5, noise(c, r, 0.75, 13)))
        edge = far * (1 + 0.20 * noise(c, r, 0.8, 9) + 0.10 * noise(c, r, 5, 10))[..., None]
        out = mix(edge, field, inn)
        out = mix(out, dark, 0.8 * pools(c, r))
        return mix(out, mud * 0.6, 0.9 * (1 - smooth(0.42, 0.75, abs(r - 12))))

    b.ground(height, color, rough=0.72, bump=(16, 0.30))
    b.water(-0.16, "#1f4a44", 0.05, row0=-6, row1=30)
    planks(b)
    growth(b)
    giants(b)


def planks(b):
    """The walk: crooked boards side by side on two beams, some broken."""
    rnd = b.rnd
    for z_row in (11.72, 12.28):
        b.put(geo.tube([(-6.6, 0, 0), (6.6, 0, 0)], [0.07]), "#4a3422:wood", 6, z_row, -0.03, 0, 1, 0.02)
    for k in range(36):
        c = -0.25 + 12.5 * k / 35
        w = 0.15 + 0.02 * rnd.rand()
        long = (0.92 if k % 7 else 0.62) + 0.12 * rnd.rand()
        m = geo.box(w * 2 * 0.92, long * 1.236, 0.07, 0.02)
        b.put(m, ("#8d7352:wood", "#7c6446:wood", "#9a8262:wood")[k % 3], c, 12 + 0.06 * rnd.normal(), 0.02 + 0.015 * rnd.rand(), rnd.normal() * 3, 1, 0.018, rnd.normal() * 1.5)
    post = geo.lathe([(0.10, -0.3), (0.10, 0.34), (0.07, 0.40), (0, 0.41)], 12)
    for c in (-0.55, 12.55):
        for r in (11.5, 12.5):
            b.put(post, "#5c4229:wood", c, r, 0, 0, 1.2, 0.024)


@functools.lru_cache(None)
def mushroom_parts(seed, glow):
    rnd = np.random.RandomState(seed)
    stems, caps, dots = [], [], []
    for x, y, s in ((0, 0, 1.0), (0.24, -0.10, 0.62), (-0.20, -0.14, 0.5)):
        lean = 0.10 * (rnd.rand() - 0.5)
        stems.append(geo.tube([(x, y, 0), (x + lean, y, 0.28 * s), (x + lean * 1.4, y, 0.52 * s)], [0.075 * s, 0.055 * s, 0.06 * s]))
        caps.append(geo.lathe([(0, 0.03), (0.22 * s, 0.0), (0.30 * s, -0.02), (0.29 * s, 0.06 * s), (0.20 * s, 0.20 * s), (0.08 * s, 0.27 * s), (0, 0.28 * s)], 22, 2, pos=(x + lean * 1.4, y, 0.50 * s)))
        for a, q in ((0.2, 0.62), (2.4, 0.7), (4.3, 0.66), (1.2, 0.2)):
            dots.append(geo.ball(0.035 * s, 0.035 * s, 0.018 * s, (x + lean * 1.4 + math.sin(a) * 0.27 * s * q, y - math.cos(a) * 0.27 * s * q, 0.50 * s + 0.26 * s * (1 - q * q * 0.75)), seg=8, rings=5))
    return [(geo.join(*stems), "#d9d2b4:skin"), (geo.join(*caps), glow), (geo.join(*dots), "#f0fff0:glow:0.9")]


@functools.lru_cache(None)
def willow_parts(seed):
    rnd = np.random.RandomState(seed)
    trunk = geo.merge([geo.tube([(0, 0, -0.1), (0.12, 0, 0.5), (-0.05, 0, 1.0), (0.10, 0, 1.6)], [0.30, 0.19, 0.17, 0.12])]
                      + [geo.tube([(0, 0, 0.12), (0.35 * math.cos(a), 0.35 * math.sin(a), 0.02), (0.55 * math.cos(a), 0.55 * math.sin(a), -0.06)], [0.13, 0.08, 0.03]) for a in (0.4, 2.2, 3.7, 5.2)]
                      + [geo.tube([(0.0, 0, 1.0), (s * 0.4, 0, 1.45), (s * 0.62, 0, 1.7)], [0.11, 0.08, 0.05]) for s in (1, -1)], 0.045, 4)
    crown = geo.merge([geo.ball(0.52, 0.48, 0.34, (0, 0, 1.92)), geo.ball(0.40, 0.38, 0.28, (0.52, 0, 1.76)), geo.ball(0.40, 0.38, 0.28, (-0.50, 0, 1.78))], 0.06, 3, 0.07, seed)
    hang = []
    for k in range(17):
        a = math.tau * k / 17
        x, y = math.cos(a) * 0.82, math.sin(a) * 0.45
        long = 0.62 + 0.55 * rnd.rand()
        hang.append(geo.tube([(x * 0.8, y * 0.8, 1.80), (x * 1.06, y * 1.08, 1.60), (x * 1.10, y * 1.12, 1.60 - long)], [0.13, 0.115, 0.03]))
    return [(trunk, "#5a4636:wood"), (crown, "#5f7f48:leather"), (geo.join(*hang), "#54734a:leather")]


@functools.lru_cache(None)
def reeds(seed):
    rnd = np.random.RandomState(seed)
    return (geo.join(*[geo.tube([(x, y, 0), (x + 0.06 * q, y, 0.35), (x + 0.2 * q, y, 0.62 + 0.2 * rnd.rand())], [0.03, 0.024, 0.006], seg=6)
                       for x, y, q in [(0.3 * (rnd.rand() - 0.5), 0.2 * (rnd.rand() - 0.5), rnd.rand() * 2 - 1) for _ in range(8)]]),
            geo.join(*[geo.tube([(x, 0, 0.3), (x, 0, 0.62), (x, 0, 0.86)], [0.012, 0.05, 0.045], seg=8) for x in (-0.08, 0.10)]))


def growth(b):
    rnd = b.rnd
    blade = geo.join(*[geo.lathe([(0.035, 0), (0.025, 0.09), (0, 0.21)], 6, pos=(x, 0, 0), rot=(0, e, 0)) for x, e in ((0, 0), (-0.05, -26), (0.05, 26))])
    for _ in range(150):
        c, r = rnd.rand() * COLS, rnd.rand() * ROWS
        if rnd.rand() < 0.5:
            c = round(c) + rnd.normal() * 0.05
        else:
            r = round(r) + rnd.normal() * 0.05
        if abs(r - 12) < 0.8 or not 0.05 < c < COLS - 0.05:
            continue
        b.put(blade, "#7f9a4c", c, r, 0.02, rnd.rand() * 360, 0.5 + 0.35 * rnd.rand(), 0)
    # A few old finger bones and pebbles press out of the mud, flat and pale.
    small = props.bone(0.42, 0.04)
    for _ in range(9):
        c, r = 0.5 + rnd.randint(11) + 0.5, rnd.randint(1, 23) + rnd.rand() * 0.2
        if abs(r - 12) > 1.2:
            b.put(small, "#c9c19c:bone", c, r, 0.02, rnd.rand() * 180, 0.9, 0.014)
    for k, (c, r) in enumerate(props.border(rnd, 70, 0.6, 3.4)):
        a, tip = reeds(k % 3)
        b.put(a, "#6d8a4a", c, r, 0.05, rnd.rand() * 360, 0.9 + 0.5 * rnd.rand(), 0.018)
        if k % 2:
            b.put(tip, "#7a4a2c", c, r, 0.05, 0, 1.0, 0.016)
    for k, (c, r) in enumerate(props.border(rnd, 26, 0.7, 2.6)):
        if 4.0 < c < 8.0 and r < 0:  # nothing in front of the skull
            continue
        g = ("#5fe0c0:glow:0.55", "#b48cf0:glow:0.5", "#5fe0c0:glow:0.55")[k % 3]
        s = 0.75 + 0.6 * rnd.rand()
        b.group(mushroom_parts(k % 3, g), c, r, rnd.rand() * 50 - 25, s, 0.08, 0.024)
        if k % 2 == 0:
            b.light(c, r - 0.05, 0.75 * s + 0.2, "#6fe8cc" if k % 3 != 1 else "#b48cf0", 9, 0.25)
    props.boulders(b, props.border(rnd, 30, 0.6, 3.6), "#5f6b5e", 0.32, 10)


def skull(b, col, row, size, turn):
    head = geo.merge([geo.ball(1.0, 1.05, 0.86, (0, 0.1, 0.95)), geo.ball(0.62, 0.55, 0.42, (0, -0.72, 0.52)), geo.ball(0.30, 0.3, 0.26, (0.62, -0.4, 0.58)), geo.ball(0.30, 0.3, 0.26, (-0.62, -0.4, 0.58))], 0.07, 5)
    holes = geo.join(*[geo.ball(0.30, 0.14, 0.31, (k * 0.42, -0.80, 0.98), (0, 0, k * 24)) for k in (1, -1)],
                     geo.ball(0.10, 0.10, 0.15, (0.09, -1.20, 0.68)), geo.ball(0.10, 0.10, 0.15, (-0.09, -1.20, 0.68)))
    teeth = geo.join(*[geo.box(0.17, 0.14, 0.26, 0.04, (0.20 * (k - 2.5), -1.20 + 0.20 * abs(k - 2.5) ** 1.6 * 0.35, 0.20)) for k in range(6)])
    horns = geo.join(*[geo.tube([(k * 0.72, 0.1, 1.45), (k * 1.35, 0.15, 1.75), (k * 1.75, 0.0, 2.35), (k * 1.62, -0.15, 2.85)], [0.26, 0.22, 0.14, 0.02]) for k in (1, -1)])
    b.group([(head, "#e3dab8:bone"), (holes, "#23302c"), (teeth, "#f0e8cb:bone"), (horns, "#bfb089:bone")], col, row, turn, size, -0.05, 0.035)
    moss = geo.merge([geo.ball(0.42, 0.38, 0.16, (-0.25, 0.25, 1.78)), geo.ball(0.25, 0.25, 0.14, (0.2, 0.0, 1.80))], 0.05, 3, 0.05, 3)
    b.group([(moss, "#6f9440:leather")], col, row, turn, size, -0.05, 0.03)


def giants(b):
    skull(b, 6.0, -1.9, 0.95, 4)
    for k in (0, 1):  # faint light in the eye sockets
        b.light(5.6 + 0.8 * k, -1.35, 1.0, "#7dffcf", 14, 0.2)
    for i, r in enumerate((2.2, 3.5, 4.8, 6.1)):
        for side in (0, 1):
            b.put(props.rib(1.9 - 0.15 * abs(i - 1.5), 0.85), "#d9cfab:bone", -1.0 if side == 0 else 12.95, r + (13.4 if side else 0), 0, 180 if side == 0 else 0, 1, 0.032)
    for c, r, a, s in ((-1.7, 9.4, 20, 1.2), (13.8, 5.0, -30, 1.3), (-1.9, 20.6, -24, 1.35), (2.0, -1.2, 14, 1.0), (10.2, -1.3, -20, 1.05), (9.0, 25.6, 8, 1.2), (2.6, 25.9, -16, 1.1)):
        b.put(props.bone(1.6, 0.13), "#d9cfab:bone", c, r, 0.10, a, s, 0.03)
    for k, (c, r, s) in enumerate(((-2.4, -1.4, 1.15), (14.4, -1.2, 1.1), (1.4, -3.4, 1.05), (10.7, -3.5, 1.1), (-3.0, 7.9, 1.1), (15.0, 9.4, 1.15), (-2.6, 15.6, 1.1),
                                  (15.4, 21.6, 1.15), (-3.2, 23.0, 1.2), (14.2, 1.9, 1.0), (4.3, -4.9, 1.0), (8.0, -5.0, 1.0))):
        b.group(willow_parts(k % 3), c, r, k * 53 % 50 - 25, s)
    for c in (-3.2, -2.1, -1.0, 13.1, 14.2, 15.3):
        b.spot("bubbles", c, 12.0)
    for c, r in ((-1.2, 1.0), (13.4, 7.0), (-1.4, 10.6), (13.2, 13.6), (-1.2, 18.4), (13.4, 22.0), (3.0, 25.4), (9.0, 25.8), (2.6, -1.4), (9.6, -1.6)):
        b.spot("firefly", c, r, 0.8)
    for c, r, s in ((-1.6, 4.6, 1.0), (13.8, 11.6, 1.1), (-1.8, 21.4, 1.1), (13.6, 18.0, 1.0), (6.0, 26.2, 1.6), (6.0, -2.8, 1.5)):
        b.spot("mist", c, r, 0, s)
    rnd = b.rnd
    for k in range(46):  # dark undergrowth closes the lower edge
        c, r = -4 + 20 * rnd.rand(), 26.9 + 2.4 * rnd.rand()
        from arenas.meadow import bush
        bush(b, c, r, 1.0 + 0.8 * rnd.rand(), ("#3b5a3c", "#456a44", "#33503a")[k % 3], 300 + k % 9, None)
