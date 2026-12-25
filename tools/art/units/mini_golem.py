# SPDX-License-Identifier: GPL-3.0-or-later
"""Mini golem: a splinter of the stone golem, cute and furious, with one crystal on its head."""
import math

from rr import geo
from rr.body import K, bump, wave


class Unit:
    HIT = 4
    CELLS = 0.50
    TOP = ("body", (0, 0, 0.62))
    TIP = ("body", (0, -0.45, 0.05))
    PORTRAIT = dict(frame=2.0, ground=(0.5, 0.84))
    STONE, DARK, LIGHT = "#a08f7c:stone", "#77695c:stone", "#b8a892:stone"

    def build(self, d):
        d.joint("body", "root", (0, 0, 0.50))
        d.joint("eyes", "body", (0, 0, 0.08))
        for s, k in (("L", 1), ("R", -1)):
            d.joint(f"hand{s}", "body", (k * 0.50, -0.14, -0.10))
            d.joint(f"foot{s}", "root", (k * 0.19, 0, 0))
            d.part(f"foot{s}", geo.boulder(0.16, 61 + k, (0, -0.03, 0.10), (1, 1.2, 0.72)), self.DARK)
            d.part(f"hand{s}", geo.boulder(0.19, 65 + k, (0, 0, 0), (1, 1.05, 0.95)), self.LIGHT)
            d.part(f"hand{s}", geo.torus(0.185, 0.045, (0, 0.06, 0.05), (60, 0, k * 14)), "team", 0.014)
        # A single round boulder with a face; the crystal grows out of the top.
        d.part("body", geo.boulder(0.43, 71, (0, 0, 0.05), (1.02, 0.92, 0.95)), self.STONE)
        d.part("body", geo.lathe([(0.36, -0.07), (0.46, -0.05), (0.475, 0.045), (0.40, 0.06)], 28, pos=(0, 0, -0.215), scale=(1.0, 0.95, 1)), "team")
        d.part("body", geo.crystal(0.20, 0.58, (0.02, 0.06, 0.36), (-14, 6, 0)), "team_bright", 0.022)
        d.part("body", geo.crystal(0.11, 0.30, (0.20, 0.08, 0.36), (-12, 38, 0)), "team_bright", 0.018)
        d.part("body", geo.crystal(0.10, 0.26, (-0.16, 0.10, 0.36), (-16, -36, 0)), "team_bright", 0.018)
        d.part("body", geo.merge([geo.ball(0.14, 0.13, 0.07, (-0.20, -0.10, 0.42)), geo.ball(0.09, 0.09, 0.06, (-0.30, -0.16, 0.34))], 0.03, 3), "#6fae3c:fur", 0.014)
        d.part("body", geo.box(0.50, 0.14, 0.13, 0.045, (0, -0.375, 0.235), (-12, 0, 0)), self.DARK, 0.018)
        for k in (1, -1):
            d.part("eyes", geo.ball(0.115, 0.07, 0.125, (k * 0.145, -0.385, 0.0), (0, 0, k * 14)), "black", 0.012)
            d.part("eyes", geo.ball(0.082, 0.05, 0.092, (k * 0.145, -0.435, -0.005), (0, 0, k * 14)), "#ffe45c:glow:1.8", False)
        # Pouting mouth with two teeth of stone.
        d.part("body", geo.ball(0.10, 0.04, 0.045, (0, -0.415, -0.105)), "black", 0.012)
        for k in (1, -1):
            d.part("body", geo.box(0.045, 0.04, 0.05, 0.012, (k * 0.05, -0.45, -0.125)), self.LIGHT, False)

    def pose(self, d, clip, t, view):
        if clip == "idle":
            d.body.squash(1 + 0.03 * wave(t)).turn(0, 3 * wave(t, 0.1), 0)
            d.handL.move(0, 0, 0.03 * wave(t, 0.2))
            d.handR.move(0, 0, 0.03 * wave(t, 0.3))
            if 0.5 < t < 0.67:
                d.eyes.size(1, 1, 0.2)
        elif clip == "walk":
            # Hops: two jumps per loop, landing a little squashed.
            q = (2 * t) % 1
            h = 4 * q * (1 - q)
            side = 1 if t < 0.5 else -1
            d.body.move(0, 0, 0.20 * h - 0.03).turn(10, 7 * side * h, 6 * side * (1 - h)).squash(0.90 + 0.16 * h)
            for f, k in ((d.footL, 1), (d.footR, -1)):
                f.move(0, -0.10 * k * side * (1 - h) + 0.03, 0.17 * h).turn(18 * h)
            d.handL.move(0.05 * h, 0, 0.16 * h)
            d.handR.move(-0.05 * h, 0, 0.16 * h)
        elif clip == "attack":
            if view == "back":
                d.root.turn(0, 0, -20 * bump(t, 0.02, 0.98))
            load = K(t, (0, 0), (0.34, 1, "out"), (0.5, 0, "in"))
            hit = K(t, (0.36, 0), (0.5, 1, "in"), (0.68, 0.9), (1, 0))
            air = bump(t, 0.36, 0.60)
            d.body.turn(-22 * load + 40 * hit).move(0, 0.12 * load - 0.42 * hit, -0.07 * load + 0.24 * air - 0.04 * hit).squash(1 - 0.14 * load + 0.08 * air)
            d.footL.move(0, -0.34 * hit, 0.14 * air)
            d.footR.move(0, -0.22 * hit, 0.18 * air).turn(26 * hit)
            d.handL.move(0.04 * load, 0.10 * load - 0.30 * hit, 0.42 * load + 0.06 * hit)
            d.handR.move(-0.04 * load, 0.10 * load - 0.30 * hit, 0.42 * load + 0.06 * hit)
            d.eyes.size(1, 1, 1 - 0.4 * load)
        elif clip == "death":
            f = K(t, (0, 0), (0.5, 1, "in"), (0.66, 0.9, "out"), (0.8, 1, "in"))
            d.body.move(0.05 * f, 0, 0.22 * bump(t, 0, 0.42) - 0.12 * f).turn(-74 * f, 14 * f)
            d.eyes.size(1, 1, max(0.02, 1 - 2.4 * t))
            d.handL.move(0.20 * f, -0.05, -0.10 * f + 0.2 * bump(t, 0, 0.5)).turn(60 * f)
            d.handR.move(-0.20 * f, 0.05, -0.10 * f + 0.2 * bump(t, 0.05, 0.55)).turn(-50 * f)
            d.footL.move(0.12 * f, -0.20 * f).turn(40 * f)
            d.footR.move(-0.10 * f, -0.14 * f).turn(-30 * f)
        else:
            d.body.turn(4, 0, -4)
            d.handR.move(0.02, -0.12, 0.34)
            d.handL.move(0, -0.04, 0.02)
