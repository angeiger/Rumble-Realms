# SPDX-License-Identifier: GPL-3.0-or-later
"""Frost shaman: a small figure wrapped in thick fur, antlers, a staff with a big ice crystal."""
import math

from rr import geo
from rr.body import K, Robed, brows, bump, eyes, wave


class Unit(Robed):
    hip = 0.36
    neck = 0.56
    shoulder = (0.33, 0.0, 0.42)
    hand = (0.56, -0.28, 0.24)
    stance = 0.18
    stride, lift, bob, lean, swing = 0.46, 0.18, 0.06, 5, 0.14
    CELLS = 0.48
    HIT = 4
    TOPZ, LONG, R0, R1, FLARE = 0.56, 0.74, 0.24, 0.23, 0.05
    FOLDS, DEPTH = 6, 0.03
    TOP = ("head", (0, 0, 1.0))
    TIP = ("ice", (0, -0.05, 0.1))
    PELT, ICE = "#7a5a4a:fur", "#8fe4ff:gem:0.55"

    def build(self, d):
        self.joints(d)
        d.joint("staff", "handR", (0, -0.02, 0))
        d.joint("ice", "staff", (0, 0, 0.98))
        self.feet(d, "#7b5a44:fur", (0.15, 0.22, 0.13))
        d.loft("body", self.robe, 10, 34, "team")
        self.fringe(d, 0.44, -0.16, 15, 0.115)
        # Sash of hide, and a necklace of icicles where a belt buckle would be too jolly.
        d.part("body", geo.torus(0.475, 0.042, (0, 0, 0.0), scale=(1, 0.95, 1)), "#4c3a38:leather", 0.016)
        for deg, z in ((-52, 0.36), (-26, 0.31), (0, 0.29), (26, 0.31), (52, 0.36)):
            x = math.radians(deg)
            d.part("body", geo.lathe([(0.055, 0), (0.045, 0.06), (0, 0.23 - 0.0012 * abs(deg))], 7, 1, pos=(math.sin(x) * 0.445, -math.cos(x) * 0.43, z + 0.06), rot=(180, 0, 0)), self.ICE, 0.014)
        # A stripe of embroidery and bones on the back: seen from behind.
        for z in (0.24, -0.02):
            pts = [(math.sin(a) * 0.455, -math.cos(a) * 0.43, z + (0.045 if i % 2 else -0.03)) for i, a in enumerate([math.pi + (j - 6) * 0.2 for j in range(13)])]
            d.part("body", geo.tube(pts, [0.024], smooth=1), "team_light", False)
        ruff = [geo.ball(0.15, 0.14, 0.13, (math.sin(a) * 0.33, 0.01 - math.cos(a) * 0.30, 0.50 + 0.02 * math.sin(4 * a))) for a in [math.tau * i / 13 for i in range(13)]]
        d.part("body", geo.merge(ruff, 0.035, 4), self.PELT)
        for i, a in enumerate((150, 180, 210, 120, 240)):  # icicles hang from the ruff at the back
            x = math.radians(a)
            d.part("body", geo.lathe([(0.055, 0), (0.045, 0.06), (0, 0.24 - 0.02 * (i % 3))], 7, 1, pos=(math.sin(x) * 0.44, -math.cos(x) * 0.42, 0.44), rot=(180, 0, 0)), self.ICE, 0.014)
        for s, k in (("L", 1), ("R", -1)):
            d.limb("body", f"hand{s}", [0.12, 0.135, 0.15], "team", (k * 0.32, 0, 0.40), (k * 0.01, 0.07, 0.02), bend=(k * 0.08, 0.04, -0.03), space="body")
            d.part(f"hand{s}", geo.merge([geo.ball(0.075, pos=(math.sin(a) * 0.12, 0.08 + 0.03 * math.cos(a), 0.03 + math.cos(a) * 0.11)) for a in [math.tau * i / 8 for i in range(8)]], 0.03, 3), self.PELT, 0.016)
        self.hands(d, "#7b5a44:leather", 0.12)
        self.face(d)
        d.part("staff", geo.tube([(0, 0, -0.52), (0.02, 0, 0.0), (-0.02, 0, 0.45), (0, 0, 0.78)], [0.042, 0.046, 0.046, 0.055]), "#6b4a3a:wood")
        for turn in (0, 120, 240):
            d.part("staff", geo.place(geo.tube([(0, 0, 0.68), (0.13, 0, 0.76), (0.15, 0, 0.90), (0.09, 0, 1.0)], [0.045, 0.038, 0.03, 0.012]), rot=(0, 0, turn)), "#6b4a3a:wood", 0.016)
        d.part("staff", geo.torus(0.062, 0.03, (0, 0, 0.58)), "team_light", 0.012)
        big = geo.lathe([(0, -0.20), (0.15, 0.02), (0.13, 0.18), (0, 0.42)], 6, 1)
        d.part("ice", big, "#9beaff:gem:1.0", 0.02)
        for a, b, k in ((0, 38, 0.6), (120, 42, 0.55), (240, 36, 0.6)):
            d.part("ice", geo.place(geo.lathe([(0, -0.1), (0.095, 0.05), (0, 0.36)], 6, 1, scale=(k * 1.2, k * 1.2, k * 1.2)), rot=(0, b, a)), "#5fcdfa:gem:0.8", 0.016)

    def fringe(self, d, r, z, n, size):
        """Thick fur along the hem."""
        tufts = [geo.ball(size, size, size * 1.05, (math.sin(a) * r, -math.cos(a) * r * 0.94, z + 0.02 * math.sin(5 * a))) for a in [math.tau * i / n for i in range(n)]]
        d.part("body", geo.merge(tufts, 0.035, 4), self.PELT)

    def face(self, d):
        d.part("head", geo.ball(0.37, 0.34, 0.35, (0, -0.02, 0.36)), "#a8d0ee:skin")
        # Hood of fur: a thick ruff around the face.
        d.part("head", geo.merge([geo.ball(0.46, 0.40, 0.44, (0, 0.12, 0.42)), geo.ball(0.30, 0.25, 0.22, (0, 0.10, 0.74))], 0.04, 6), "team_dark")
        rim = [geo.ball(0.115, 0.13, 0.115, (math.sin(a) * 0.39, -0.20 + 0.06 * abs(math.sin(a)), 0.385 + math.cos(a) * 0.37)) for a in [math.tau * i / 17 for i in range(17)]]
        d.part("head", geo.merge(rim, 0.035, 4), self.PELT)
        eyes(d, -0.335, 0.40, 0.14, 0.105, 1.15, look=(0, 0), iris="#1f8fd6:gloss", angle=5)
        brows(d, -0.36, 0.545, 0.14, 0.13, 0.05, 14, "#eef6ff:fur", arch=0.03)
        d.part("head", geo.ball(0.075, 0.075, 0.065, (0, -0.385, 0.30)), "#7ba0d0:skin", 0.012)
        for k in (1, -1):
            d.part("head", geo.ball(0.05, 0.02, 0.022, (k * 0.24, -0.315, 0.29), (0, k * 20, k * 34)), "team_light", False)
        d.part("head", geo.tube([(-0.085, -0.335, 0.18), (0, -0.35, 0.165), (0.085, -0.335, 0.18)], [0.016, 0.022, 0.016], smooth=4), "mouth", False)
        for k in (1, -1):
            d.part("head", geo.lathe([(0.03, 0), (0.022, 0.05), (0, 0.10)], 8, 1, pos=(k * 0.075, -0.35, 0.16)), "tooth", 0.010)
        d.part("head", geo.ball(0.04, 0.02, 0.085, (0, -0.345, 0.58)), "team_light", False)
        # Antlers with frost on the tips.
        for k in (1, -1):
            d.part("head", geo.tube([(k * 0.24, 0.06, 0.76), (k * 0.42, 0.06, 0.92), (k * 0.52, 0.04, 1.14), (k * 0.46, 0.0, 1.32)], [0.072, 0.066, 0.055, 0.03]), "#c79a63:bone")
            for a, b, r in (((k * 0.44, 0.06, 0.95), (k * 0.70, 0.02, 1.04), 0.05), ((k * 0.51, 0.04, 1.12), (k * 0.72, 0.0, 1.27), 0.045)):
                m = tuple((p + q) / 2 + o for p, q, o in zip(a, b, (0, 0, -0.03)))
                d.part("head", geo.tube([a, m, b], [r, r * 0.95, r * 0.55]), "#c79a63:bone")
                d.part("head", geo.ball(r * 0.85, pos=b, seg=12, rings=8), self.ICE, 0.012)
            d.part("head", geo.ball(0.045, pos=(k * 0.46, 0, 1.32), seg=12, rings=8), self.ICE, 0.012)

    def pose(self, d, clip, t, view):
        s = d.state
        d.staff.turn(0, -7, 0)
        if clip == "idle":
            self.idle(d, t)
            d.head.turn(2 * wave(t), 0, 6 * wave(t, 0.1))
            d.ice.size(1 + 0.05 * wave(t)).turn(0, 0, 60 * t)
            s.update(wind=0.3 * wave(t))
        elif clip == "walk":
            self.walk(d, t, (0.7, 0.3))
            d.body.turn(0, 6 * wave(t, 0.1), 0)
            d.head.turn(-3, -4 * wave(t, 0.05))
            s.update(sx=0.05 * wave(t, 0.4), sy=0.04, wind=math.tau * t)
        elif clip == "attack":
            if view == "back":
                d.root.turn(0, 0, -26 * bump(t, 0.02, 0.98))
            load = K(t, (0, 0), (0.38, 1), (0.5, 0, "in"))
            hit = K(t, (0.4, 0), (0.5, 1, "in"), (0.72, 0.9), (1, 0))
            d.body.turn(-9 * load + 12 * hit, 0, -10 * load + 16 * hit).squash(1 - 0.05 * load).move(0, -0.08 * hit, 0)
            d.head.turn(4 * load - 8 * hit)
            r0, l0 = (-0.56, -0.28, 0.24), (0.56, -0.28, 0.24)
            d.handR.put(*K(t, (0, r0), (0.38, (-0.54, -0.06, 0.46)), (0.5, (-0.26, -0.62, 0.34), "in"), (0.72, (-0.26, -0.60, 0.34)), (1, r0)))
            d.staff.turn(-18 * load + 58 * hit, -7 * (1 - hit), 0)
            d.handL.put(*K(t, (0, l0), (0.38, (0.10, -0.40, 0.66)), (0.5, (0.46, -0.44, 0.52), "in"), (0.72, (0.48, -0.42, 0.50)), (1, l0)))
            d.ice.size(1 + 0.55 * load + 0.30 * hit).turn(0, 0, 160 * t)
            s.update(sy=0.05 * hit)
        elif clip == "death":
            # Freezes for a moment, then topples stiffly to the side.
            f = K(t, (0.22, 0), (0.62, 1, "in"), (0.76, 0.93, "out"), (0.9, 1, "in"))
            d.root.turn(0, 82 * f, 0).move(-0.25 * f, 0, 0.20 * f)
            d.body.move(0.02 * wave(6 * t) * (t < 0.25), 0, 0)
            d.head.turn(0, 8 * f)
            d.handL.move(0.04, -0.02, 0.20 * K(t, (0, 0), (0.2, 1)))
            d.staff.turn(0, -7 + 40 * f)
            d.eyes.size(1, 1, 1 - 0.86 * f)
            d.ice.size(1 - 0.35 * f)
        else:
            d.body.turn(0, 0, -4)
            d.head.turn(-4, 4, 12)
            d.handR.move(-0.02, -0.04, 0.08)
            d.handL.put(0.52, -0.38, 0.38)
