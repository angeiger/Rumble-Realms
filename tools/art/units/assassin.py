# SPDX-License-Identifier: GPL-3.0-or-later
"""Assassin: slim figure under a deep hood, glowing eyes, long scarf, two curved daggers."""
import math

from rr import geo
from rr.body import Biped, K, bump, wave


class Unit(Biped):
    hip = 0.50
    neck = 0.48
    shoulder = (0.25, 0.0, 0.36)
    hand = (0.48, -0.22, 0.02)
    stance = 0.18
    stride, lift, bob, lean, swing = 0.84, 0.24, 0.05, 20, 0.30
    CELLS = 0.68
    HIT = 4
    CLIPS = {"special": 8}
    LOOPS = ("special",)
    TIP = ("bladeR", (0, -0.4, 0.3))

    def build(self, d):
        self.joints(d)
        d.joint("bladeL", "handL", (0, 0, 0))
        d.joint("bladeR", "handR", (0, 0, 0))
        dark, mid = "#38305c", "#524585"
        self.feet(d, "#2a2347:leather", (0.115, 0.21, 0.11))
        self.legs(d, dark, 0.088, 0.11)
        self.arms(d, mid, 0.075)
        self.hands(d, "#2a2347:leather", 0.115)
        for s, k in (("L", 1), ("R", -1)):
            d.part(f"hand{s}", geo.torus(0.095, 0.042, (0, 0.07, 0.03), (62, 0, k * 20)), "team", 0.014)
            d.part(f"foot{s}", geo.torus(0.105, 0.036, (0, 0.05, 0.20)), "team", 0.014)
        d.part("body", geo.egg(0.27, 0.64, 0.95, (0, 0, -0.12), flat=0.8), dark)
        # Wrapped tunic: collar flaps crossing on the chest, a broad sash and hanging ends.
        for k in (1, -1):
            d.part("body", geo.tube([(k * 0.24, -0.06, 0.47), (k * 0.05, -0.235, 0.30), (-k * 0.16, -0.20, 0.12)], [0.05]), mid, 0.014)
        d.part("body", geo.lathe([(0.262, -0.02), (0.292, 0.02), (0.29, 0.12), (0.262, 0.16)], 28, scale=(1, 0.82, 1)), "team")
        for side in (-1, 1):
            d.cloth("body", lambda u, v, d, side=side: self.apron(u, v, d, side), 8, 7, 0.04, "team")
        # Crossed scabbards on the back.
        for k in (1, -1):
            d.part("body", geo.tube([(k * 0.26, 0.25, 0.50), (0, 0.32, 0.24), (-k * 0.24, 0.27, 0.0)], [0.055, 0.052, 0.035]), "leather")
            d.part("body", geo.ball(0.06, pos=(k * 0.265, 0.25, 0.51)), "gold", 0.012)
        self.head_(d, mid)
        for i, k in enumerate((1, -1)):
            d.strand("body", lambda u, d, k=k, i=i: self.scarf(u, d, k, i), [0.085, 0.12, 0.13, 0.12, 0.07], "team" if i == 0 else "team_dark", n=13, flat=1.0)
        d.part("body", geo.torus(0.205, 0.095, (0, 0, 0.47), (6, 0, 0), (1.05, 0.95, 1)), "team")
        for s, k in (("L", 1), ("R", -1)):
            self.dagger(d, f"blade{s}", k)

    def head_(self, d, mat):
        d.part("head", geo.merge([geo.ball(0.43, 0.42, 0.42, (0, 0.04, 0.40)), geo.ball(0.28, 0.24, 0.24, (0, 0.10, 0.70)),
                                  geo.ball(0.15, 0.15, 0.15, (0, 0.26, 0.86))], 0.04, 7), mat)
        d.part("head", geo.ball(0.33, 0.30, 0.31, (0, -0.145, 0.37)), "black", 0.012)
        pts = [(math.sin(a) * 0.335, -0.345 + 0.15 * abs(math.sin(a)) ** 2.2 - 0.09 * max(0, math.cos(a)), 0.375 + math.cos(a) * 0.345)
               for a in [math.tau * i / 24 for i in range(25)]]
        d.part("head", geo.tube(pts, [0.058], smooth=1), "team")
        for k in (1, -1):
            eye = geo.plate([(-0.105, -0.028), (0.0, -0.055), (0.10, 0.028), (0.085, 0.07), (-0.02, 0.035)], 0.05, 0.02, smooth=3,
                            pos=(k * 0.135, -0.435, 0.0), rot=(0, 0, k * 16), scale=(k * 1.1, 1, 1.15))
            d.part("eyes", eye, "#fff04a:glow:2.2", False)
        d.eyes.rest.z = 0.39

    def dagger(self, d, j, k):
        """Curved blade, held point forwards; edge outwards."""
        out, inn = [], []
        for i in range(9):
            u = i / 8
            a = math.radians(78 * u)
            w = 0.075 * (1 - u) ** 0.6 + 0.004
            cx, cz = 0.44 * (1 - math.cos(a)), 0.10 + 0.52 * math.sin(a)
            nx, nz = math.cos(a), -math.sin(a) * 0.9
            out.append((-(cx - nx * w), cz - nz * w))
            inn.append((-(cx + nx * w * 0.55), cz + nz * w * 0.55))
        d.part(j, geo.plate([(k * x, z) for x, z in out + inn[::-1]], 0.055, 0.024), "#dfe8ff:metal")
        d.part(j, geo.tube([(0, 0, -0.10), (0, 0, 0.08)], [0.045]), "leather_dark")
        d.part(j, geo.tube([(-0.09, 0, 0.09), (0.09, 0, 0.09)], [0.036]), "gold", 0.014)
        d.part(j, geo.ball(0.05, pos=(0, 0, -0.13)), "team_light", 0.014)

    @staticmethod
    def apron(u, v, d, side):
        x = (v - 0.5) * 2
        s = d.state.get("rag", 0.0)
        w = 0.13 * (1 - 0.25 * u)
        point = 0.10 * (1 - abs(x)) * u
        return (x * w, side * (0.22 + 0.05 * u) + s * side * u, 0.03 - 0.26 * u - point)

    @staticmethod
    def scarf(u, d, k, i):
        s = d.state
        fly, ph = s.get("fly", 0.0), s.get("wind", 0.0)
        long = 0.86 - 0.16 * i
        y = 0.20 + long * u * (0.30 + 0.70 * fly)
        z = 0.48 - long * u * (0.92 - 0.86 * fly) + 0.075 * math.sin(math.tau * (1.1 * u - ph + 0.2 * i)) * u ** 0.6
        return (0.05 * k + 0.20 * k * u + 0.05 * math.sin(math.tau * (0.9 * u - ph)) * u, y, max(z, 0.06 - 0.42))

    def guard(self, d):
        d.bladeR.turn(62, 0, 12)
        d.bladeL.turn(62, 0, -12)

    def pose(self, d, clip, t, view):
        s = d.state
        front = view == "front"
        if clip == "idle":
            self.guard(d)
            self.idle(d, t)
            d.body.turn(9).move(0, 0, -0.05)
            d.head.turn(-7, 0, 9 * wave(t))
            s.update(fly=0.14 + 0.06 * wave(t), wind=t, rag=0.01 * wave(t))
        elif clip == "walk":
            self.guard(d)
            self.walk(d, t, (0.5, 0.5))
            d.body.move(0, 0, -0.08).turn(-7 if front else 0)
            d.head.turn(-6)
            # Ninja run: the arms trail behind.
            d.handL.move(0.06, 0.34, 0.06).turn(-40)
            d.handR.move(-0.06, 0.34, 0.06).turn(-40)
            s.update(fly=0.92 + 0.06 * wave(2 * t), wind=2 * t, rag=0.10)
        elif clip == "attack":
            self.slash(d, t, view)
        elif clip == "special":
            # Gathers the shadows: crouches, arms crossed, trembling; the scarf rises.
            self.guard(d)
            tr = 0.018 * wave(4 * t)
            d.body.turn(20 if not front else 10).move(tr, 0, -0.17 + 0.02 * wave(t))
            d.head.turn(-8, 0, 0)
            d.handL.put(-0.10, -0.42, 0.22).turn(-20, -40, 30)
            d.handR.put(0.10, -0.44, 0.16).turn(-20, 40, -30)
            d.footL.move(0.07, -0.06)
            d.footR.move(-0.07, 0.10)
            d.eyes.size(1.15 + 0.12 * wave(2 * t), 1, 1.25 + 0.15 * wave(2 * t))
            s.update(fly=0.62 + 0.10 * wave(t), wind=3 * t, rag=0.05 * wave(2 * t))
        elif clip == "death":
            self.guard(d)
            # Spins once and drops on the side.
            f = K(t, (0, 0), (0.62, 1, "in"), (0.76, 0.92, "out"), (0.9, 1, "in"))
            d.root.turn(0, 86 * f, 200 * K(t, (0, 0), (0.6, 1, "out"))).move(0, 0, 0.30 * bump(t, 0, 0.6) + 0.20 * f)
            d.handL.move(0.1 * f, 0.1 * f, 0.35 * f)
            d.handR.move(-0.1 * f, 0.05 * f, 0.3 * f)
            d.bladeR.move(-0.3 * f, 0, 0.3 * bump(t, 0.1, 0.8))
            d.eyes.size(1, 1, 1 - 0.9 * f)
            s.update(fly=0.7 * (1 - f) + 0.1, wind=t)
        else:
            d.body.turn(6, 0, -8)
            d.head.turn(-4, 5, 14)
            d.handR.put(-0.44, -0.36, 0.34)
            d.handL.put(0.48, -0.26, 0.10)
            d.bladeR.turn(18, -18, 0)
            d.bladeL.turn(48, 0, -30)
            d.footL.move(0.06, -0.14)
            s.update(fly=0.6, wind=0.2)

    def slash(self, d, t, view):
        """Two quick cuts out of a turn; the first one is the hit."""
        if view == "back":
            d.root.turn(0, 0, -26 * bump(t, 0.02, 0.98))
        wind = K(t, (0, 0), (0.34, 1), (0.5, 0, "in"))
        hit = K(t, (0.36, 0), (0.5, 1, "in"), (0.66, 1), (1, 0))
        two = K(t, (0.5, 0), (0.68, 1, "out"), (1, 0))
        d.body.turn(9 - 8 * wind + 14 * hit, 0, -42 * wind + 34 * hit - 50 * two).move(0, 0.08 * wind - 0.26 * hit, -0.05 - 0.04 * hit)
        d.head.turn(-4 - 8 * hit, 0, 34 * wind - 26 * hit + 36 * two)
        d.footL.move(0, -0.30 * hit, 0.10 * bump(t, 0.25, 0.5))
        d.footR.move(0, 0.16 * hit).turn(18 * hit)
        rest = (-0.48, -0.22, 0.02)
        d.handR.put(*K(t, (0, rest), (0.34, (-0.60, 0.10, 0.52)), (0.5, (-0.34, -0.60, 0.26), "in"), (0.66, (0.05, -0.52, 0.06), "out"), (1, rest)))
        d.bladeR.turn(*K(t, (0, (62, 0, 12)), (0.34, (10, -30, -30)), (0.5, (84, 0, -20), "in"), (0.66, (92, 0, 60), "out"), (1, (62, 0, 12))))
        rl = (0.48, -0.22, 0.02)
        d.handL.put(*K(t, (0, rl), (0.5, (0.56, 0.12, 0.40)), (0.68, (0.26, -0.58, 0.24), "in"), (1, rl)))
        d.bladeL.turn(*K(t, (0, (62, 0, -12)), (0.5, (14, 24, 20)), (0.68, (86, 0, 10), "in"), (1, (62, 0, -12))))
        d.state.update(fly=0.2 + 0.65 * hit, wind=2.5 * t, rag=0.08 * hit)
