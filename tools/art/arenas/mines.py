# SPDX-License-Identifier: GPL-3.0-or-later
"""Arena 3, goblin mines: hewn rock with riveted plates, a cart track, props of timber, veins of
crystal, lanterns and carts full of ore."""
import functools
import math

import numpy as np

from arenas import props
from rr import geo
from rr.board import COLS, ROWS, mix, noise, rgb, smooth, tile_random

CANVAS = "#241d30"


def plated(i, j):
    """Which cells carry a riveted plate."""
    return (tile_random(i, j, 6) > 0.90) & (j != 11) & (j != 12)


def build(b):
    own, enemy, far = rgb("#a79bab"), rgb("#847b98"), rgb("#4b4160")
    joint, metal, gravel = rgb("#4d4459"), rgb("#8d98ab"), rgb("#6a5d63")

    def height(c, r):
        t, i, j = b.tiles(c, r, 0.05, 0.07, 0.035)
        inn, out = b.inside(c, r, 0.1), props.outside(c, r)
        h = 0.08 * t * inn * (0.75 + 0.5 * tile_random(i, j, 2)) + 0.012 * noise(c, r, 3, 5) + 0.03 * plated(i, j) * t * inn
        # The walls of the cave rise in rough steps.
        rough = out + 0.45 * noise(c, r, 0.55, 6)
        wall = 0.35 * smooth(0.5, 0.75, rough) + 0.55 * smooth(1.5, 1.8, rough) + 0.7 * smooth(2.7, 3.0, rough)
        h += (0.12 * smooth(0, 0.3, out) + wall * np.where(r > ROWS, 0.45, 1) + 0.08 * smooth(0.5, 1, out) * noise(c, r, 1.6, 8)) * smooth(0.5, 0.95, abs(r - 12))
        return h * smooth(0.25, 0.7, abs(r - 12)) - 0.05 * (1 - smooth(0.42, 0.62, abs(r - 12)))

    def color(c, r, h):
        t, i, j = b.tiles(c, r, 0.05, 0.07, 0.035)
        inn = b.inside(c, r, 0.1)
        base = mix(enemy, own, smooth(11.8, 12.2, r))
        tone = 1 + 0.12 * (tile_random(i, j) - 0.5) + 0.05 * ((i + j) % 2 - 0.5) + 0.05 * noise(c, r, 0.8, 7) + 0.05 * noise(c, r, 6, 8)
        slab = base * tone[..., None]
        slab = mix(slab, mix(metal, base, 0.35) * (1 + 0.04 * noise(c, r, 7, 4))[..., None], 0.75 * plated(i, j))
        field = mix(mix(joint, base, 0.15), slab, t)
        edge = far * (1 + 0.16 * noise(c, r, 0.9, 9) + 0.10 * noise(c, r, 4, 10) + 0.42 * np.clip(h, 0, 1.6))[..., None]
        out = mix(edge, field, inn)
        return mix(out, gravel * (1 + 0.22 * noise(c, r, 7, 12))[..., None], 1 - smooth(0.42, 0.60, abs(r - 12)))

    b.ground(height, color, rough=0.85, bump=(14, 0.35))
    rivets(b)
    track(b)
    works(b)


def rivets(b):
    dome = geo.ball(0.05, 0.05, 0.03, seg=10, rings=6)
    jj, ii = np.meshgrid(range(ROWS), range(COLS), indexing="ij")
    for i, j in zip(ii.ravel(), jj.ravel()):
        if plated(i, j):
            for x in (0.2, 0.8):
                for y in (0.2, 0.8):
                    b.put(dome, "#c3cad8:metal", i + x, j + y, 0.12, 0, 1, 0.010)


def track(b):
    """Rails from one side to the other."""
    sleeper = geo.box(0.20, 1.02, 0.07, 0.02)
    for k in range(34):
        b.put(sleeper, ("#7a5636:wood", "#6b4a2f:wood")[k % 2], -4.2 + 20.4 * k / 33, 12 + 0.02 * b.rnd.normal(), -0.02, b.rnd.normal() * 2.5, 1, 0.018)
    rail = geo.join(geo.box(20.6, 0.06, 0.10, 0.02, (0, 0, 0.09)), geo.box(20.6, 0.11, 0.03, 0.01, (0, 0, 0.03)))
    for r in (11.74, 12.26):
        b.put(rail, "#a9b0c4:metal", 6, r, 0.0, 0, 1, 0.018)


@functools.lru_cache(None)
def lantern_parts():
    return [(geo.join(geo.box(0.26, 0.26, 0.06, 0.02, (0, 0, 0)), geo.box(0.26, 0.26, 0.06, 0.02, (0, 0, 0.36)), geo.lathe([(0.12, 0.38), (0.05, 0.47), (0, 0.48)], 10),
                      *[geo.box(0.035, 0.035, 0.36, 0.01, (x, y, 0.18)) for x in (-0.11, 0.11) for y in (-0.11, 0.11)]), "iron"),
            (geo.ball(0.09, 0.09, 0.14, (0, 0, 0.18)), "#ffd36b:glow:2.4")]


def lantern(b, c, r, z, power=90, size=1.0):
    b.group(lantern_parts(), c, r, 20, size, z, 0.02)
    b.light(c, r + 0.12, z + 0.35, "#ffb14a", power, 0.2)
    b.spot("lantern", c, r, z + 0.18 * size, size)


def cart(b, col, row, turn, ore, size=1.0):
    tub = geo.finish(geo._mesh([(-0.42, -0.30, 0.22), (0.42, -0.30, 0.22), (0.42, 0.30, 0.22), (-0.42, 0.30, 0.22), (-0.62, -0.42, 0.80), (0.62, -0.42, 0.80), (0.62, 0.42, 0.80), (-0.62, 0.42, 0.80)],
                               [[0, 3, 2, 1], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]))
    bands = geo.join(*[geo.box(1.30, 0.06, 0.09, 0.02, (0, y, 0.78)) for y in (-0.43, 0.43)], *[geo.box(0.06, 0.92, 0.09, 0.02, (x, 0, 0.78)) for x in (-0.63, 0.63)],
                     *[geo.box(0.07, 0.06, 0.62, 0.02, (x, -0.375, 0.50), (12, 0, 0)) for x in (-0.36, 0, 0.36)])
    wheels = geo.join(*[geo.lathe([(0.0, -0.05), (0.19, -0.05), (0.19, 0.03), (0.23, 0.05), (0, 0.05)], 18, pos=(x, y, 0.19), rot=(90, 0, 0)) for x in (-0.3, 0.3) for y in (-0.36, 0.36)])
    rnd = np.random.RandomState(int(col * 10) % 97)
    load = geo.join(*[geo.rock(0.18, 0.17, 0.16, (rnd.rand() * 0.84 - 0.42, rnd.rand() * 0.5 - 0.25, 0.84 + 0.12 * rnd.rand()), (0, 0, rnd.rand() * 90), 80 + k, 9) for k in range(12)])
    b.group([(tub, "#8a5c38:wood"), (bands, "iron"), (wheels, "steel_dark"), (load, ore)], col, row, turn, size, 0.02)


def gate(b, col, row, w=3.0, h=2.3, size=1.0, depth=True):
    """Timber frame in front of a dark tunnel."""
    post = [geo.box(0.34, 0.34, h, 0.06, (s * w / 2, 0, h / 2), (0, -s * 3, 0)) for s in (-1, 1)]
    beam = geo.box(w + 1.0, 0.40, 0.38, 0.06, (0, 0, h + 0.10), (0, 1.5, 0))
    brace = [geo.box(0.20, 0.22, 1.0, 0.04, (s * (w / 2 - 0.36), 0, h - 0.36), (0, s * 45, 0)) for s in (-1, 1)]
    irons = [geo.box(0.42, 0.44, 0.13, 0.02, (s * w / 2, 0, z)) for s in (-1, 1) for z in (0.4, h - 0.35)]
    parts = [(geo.join(*post, beam, *brace), "#94643a:wood"), (geo.join(*irons), "iron")]
    if depth:
        parts.append((geo.box(w, 0.3, h, 0.02, (0, 0.55, h / 2)), "#0f0b18"))
    b.group(parts, col, row, 0, size, 0.05, 0.034)


def works(b):
    rnd = b.rnd
    gate(b, 6.0, -1.5)
    lantern(b, 4.0, -0.95, 1.35, 110)
    lantern(b, 8.0, -0.95, 1.35, 110)
    b.put(geo.lathe([(0.05, 0), (0.05, 1.35), (0, 1.35)], 8), "iron", 4.0, -0.95, 0.05, 0, 1, 0.02)
    b.put(geo.lathe([(0.05, 0), (0.05, 1.35), (0, 1.35)], 8), "iron", 8.0, -0.95, 0.05, 0, 1, 0.02)
    # Sign with crossed picks over the gate.
    pick = lambda s: geo.join(geo.box(0.09, 0.07, 1.0, 0.02, (0, 0, 0), (0, s * 45, 0)), geo.tube([(s * 0.02, 0, 0.44), (s * 0.36, 0, 0.36), (s * 0.60, 0, 0.12)], [0.075, 0.06, 0.015]))
    b.group([(geo.box(0.95, 0.09, 0.72, 0.05), "#6b4a2f:wood"), (geo.place(geo.join(pick(1), pick(-1)), (0, -0.09, 0), scale=0.62), "#c3cad8:metal")], 6.0, -1.22, 0, 1.0, 2.05, 0.024)
    cart(b, 2.4, -1.1, 14, "#ffc23a:gem:0.25", 1.05)
    cart(b, 9.9, -1.1, -16, "#9a7cf0:gem:0.45", 1.05)
    cart(b, 13.7, 12.0, 0, "#6fd3c8:gem:0.4", 1.0)
    cart(b, -1.7, 12.0, 0, "#ffc23a:gem:0.25", 1.0)
    for c, r in ((-1.1, 3.4), (-1.1, 8.3), (-1.1, 16.0), (-1.1, 21.0), (13.1, 3.4), (13.1, 8.3), (13.1, 16.0), (13.1, 21.0)):
        post = geo.join(geo.box(0.26, 0.26, 2.1, 0.05, (0, 0, 1.05)), geo.box(0.9, 0.24, 0.24, 0.05, (0.3 if c > 6 else -0.3, 0, 2.0)))
        b.group([(post, "#94643a:wood"), (geo.box(0.33, 0.33, 0.12, 0.02, (0, 0, 0.5)), "iron")], c, r, 0, 1, 0.05, 0.03)
        lantern(b, c + (0.34 if c < 6 else -0.34), r + 0.05, 1.25, 80, 0.9)
    # Veins of crystal in the walls.
    cols = ("#9a7cf0:gem:0.55", "#5fd8cc:gem:0.5", "#c98cf0:gem:0.5")
    for k, (c, r) in enumerate(props.border(rnd, 40, 0.95, 3.5)):
        if 3.6 < c < 8.4 and r < 0:
            continue
        b.put(props.crystals(k % 4), cols[k % 3], c, r, 0.02 + b.ground_height(c, r), rnd.rand() * 360, 0.65 + 0.7 * rnd.rand(), 0.026)
        if k % 2 == 0:
            b.spot("twinkle", c, r, b.ground_height(c, r) + 0.7)
        if k % 4 == 0:
            b.light(c, r + 0.1, b.ground_height(c, r) + 1.0, "#a88cff" if k % 3 != 1 else "#6fe0d4", 45, 0.3)
    props.boulders(b, props.border(rnd, 90, 0.55, 3.8), "#6d6186", 0.46, 20, 0.02, 0.8)
    props.boulders(b, [(-4 + 20 * rnd.rand(), 26.4 + 3 * rnd.rand()) for _ in range(60)], "#564b6e", 0.66, 30, 0.02, 0.8)
    for k in range(26):
        c, r = rnd.rand() * COLS, rnd.rand() * ROWS
        if abs(r - 12) > 0.8:
            b.put(props.stones(4, 60, 0.07, 0.6)[k % 4], "#8a8098:stone", round(c) + 0.06 * rnd.normal(), r, 0.03, rnd.rand() * 360, 1.0, 0)
