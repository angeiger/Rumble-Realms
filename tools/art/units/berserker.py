# SPDX-License-Identifier: GPL-3.0-or-later
"""Berserker: wild red beard, horned helmet, bare chest with war paint, an axe in each fist."""
import math

from rr import geo
from rr.body import Biped, K, brows, bump, eyes, wave


class Unit(Biped):
    hip = 0.44
    neck = 0.58
    shoulder = (0.39, 0.0, 0.42)
    hand = (0.64, -0.22, 0.06)
    stance = 0.20
    stride, lift, bob, lean, swing = 0.72, 0.28, 0.08, 12, 0.36
    CELLS = 0.62
    HIT = 4
    TIP = ("axeR", (0, -0.2, 0.55))

    def build(self, d):
        self.joints(d)
        d.joint("axeL", "handL", (0, 0, 0))
        d.joint("axeR", "handR", (0, 0, 0))
        self.feet(d, "#7a5232:fur", (0.15, 0.23, 0.13))
        for s in "LR":
            d.part(f"foot{s}", geo.torus(0.12, 0.055, (0, 0.05, 0.20)), "cream", 0.014)
        self.legs(d, "leather_dark", 0.11, 0.16)
        # Barrel chest, belly, kilt of fur and cloth.
        d.part("body", geo.merge([geo.ball(0.38, 0.29, 0.30, (0, 0, 0.32)), geo.ball(0.33, 0.28, 0.24, (0, -0.02, 0.10)),
                                  geo.ball(0.15, 0.15, 0.15, (0.34, 0, 0.42)), geo.ball(0.15, 0.15, 0.15, (-0.34, 0, 0.42))], 0.035, 6), "skin")
        for k in (1, -1):  # two strokes of war paint across the chest
            d.part("body", geo.tube([(k * 0.30, -0.225, 0.40), (k * 0.17, -0.292, 0.30), (k * 0.05, -0.30, 0.17)], [0.026, 0.036, 0.02], smooth=4), "team", False)
        d.cloth("body", self.kilt, 8, 25, 0.055, "team")
        d.part("body", geo.torus(0.335, 0.06, (0, 0, 0.0), scale=(1, 0.88, 1)), "leather")
        d.part("body", geo.ball(0.10, 0.05, 0.10, (0, -0.325, 0.0)), "gold", 0.014)
        # Fur over the shoulders and a round target of leather on the back.
        tufts = [geo.ball(0.13, 0.12, 0.10, (math.sin(a) * 0.34, 0.03 - math.cos(a) * 0.25, 0.53 + 0.02 * math.sin(5 * a)))
                 for a in [math.radians(x) for x in range(50, 320, 24)]]
        d.part("body", geo.merge(tufts, 0.035, 4), "#6b4528:fur")
        d.part("body", geo.lathe([(0, 0.06), (0.17, 0.045), (0.21, 0.0), (0, -0.01)], 26, pos=(0, 0.285, 0.24), rot=(-90, 0, 0)), "team")
        d.part("body", geo.torus(0.205, 0.03, (0, 0.295, 0.24), (90, 0, 0)), "iron", 0.014)
        d.part("body", geo.ball(0.055, pos=(0, 0.345, 0.24)), "gold", 0.012)
        self.arms(d, "skin", 0.105)
        for s, k in (("L", 1), ("R", -1)):
            d.part(f"hand{s}", geo.torus(0.115, 0.06, (0, 0.085, 0.03), (60, 0, k * 20)), "leather", 0.016)
        self.hands(d, "skin", 0.14)
        self.face(d)
        self.helmet(d)
        self.axe(d, "axeL", 1)
        self.axe(d, "axeR", -1)

    def face(self, d):
        d.part("head", geo.ball(0.41, 0.40, 0.40, (0, 0, 0.38)), "skin")
        beard = "#a63f18:fur"
        locks = [geo.ball(0.30, 0.22, 0.22, (0, -0.18, 0.15))]
        for x, z, r in ((-0.27, 0.06, 0.12), (-0.14, -0.08, 0.135), (0.0, -0.17, 0.14), (0.14, -0.08, 0.135), (0.27, 0.06, 0.12), (-0.34, 0.22, 0.10), (0.34, 0.22, 0.10)):
            locks.append(geo.egg(r, 0.34, 0.55, (x, -0.24 + 0.35 * abs(x), z - 0.10), (0, 0, 0)))
        d.part("head", geo.merge(locks, 0.032, 3), beard)
        for k in (1, -1):  # braids hanging from the beard, each with a ring
            d.strand("head", lambda u, d, k=k: (k * (0.19 + 0.05 * u), -0.36 + d.state.get("braid", 0.0) * u * u, 0.02 - 0.27 * u), [0.07, 0.065, 0.05, 0.02], beard, n=7)
            d.part("head", geo.torus(0.062, 0.024, (k * 0.215, -0.355, -0.12)), "gold", 0.012)
            d.part("head", geo.tube([(k * 0.02, -0.43, 0.26), (k * 0.14, -0.42, 0.235), (k * 0.27, -0.35, 0.18)], [0.055, 0.07, 0.03]), beard)
        d.part("head", geo.ball(0.17, 0.06, 0.075, (0, -0.375, 0.145)), "mouth", 0.012)
        d.part("head", geo.box(0.21, 0.05, 0.05, 0.016, (0, -0.41, 0.175)), "tooth", 0.010)
        d.part("head", geo.ball(0.095, 0.09, 0.08, (0, -0.425, 0.31)), "skin", 0.014)
        eyes(d, -0.365, 0.405, 0.155, 0.118, 1.1, look=(0, -0.05), iris="#3a2412:gloss", angle=8)
        brows(d, -0.42, 0.555, 0.155, 0.14, 0.055, 24, beard)

    def helmet(self, d):
        d.part("head", geo.lathe([(0.435, 0.52), (0.44, 0.58), (0.40, 0.72), (0.27, 0.84), (0, 0.89)], 34, 4, pos=(0, 0.01, 0)), "team_metal")
        d.part("head", geo.lathe([(0.40, 0.49), (0.465, 0.49), (0.468, 0.585), (0.40, 0.60)], 34, pos=(0, 0.01, 0)), "gold")
        for a in range(0, 360, 45):
            x = math.radians(a + 22)
            d.part("head", geo.ball(0.026, pos=(math.sin(x) * 0.468, 0.01 - math.cos(x) * 0.468, 0.538), seg=10, rings=6), "iron", False)
        d.part("head", geo.tube([(0, -0.43, 0.56), (0, -0.36, 0.76), (0, 0.0, 0.90), (0, 0.36, 0.76), (0, 0.44, 0.56)], [0.04], smooth=6), "gold", 0.014)
        d.part("head", geo.box(0.085, 0.05, 0.17, 0.025, (0, -0.455, 0.45)), "gold", 0.014)
        for k in (1, -1):
            d.part("head", geo.tube([(k * 0.37, 0.02, 0.66), (k * 0.56, 0.01, 0.70), (k * 0.68, -0.02, 0.86), (k * 0.64, -0.05, 1.06)],
                                    [0.115, 0.105, 0.075, 0.015]), "#f6e6bd:bone")
            d.part("head", geo.torus(0.105, 0.035, (k * 0.42, 0.02, 0.665), (0, 80, 0)), "gold", 0.014)

    def axe(self, d, j, k):
        """One-handed axe; the blade looks to -Y when the shaft stands upright."""
        d.part(j, geo.tube([(0, 0, -0.24), (0, 0, 0.62)], [0.042]), "wood")
        d.part(j, geo.ball(0.06, pos=(0, 0, -0.25)), "iron", 0.014)
        blade = [(0.02, 0.36), (0.02, 0.60), (-0.15, 0.68), (-0.37, 0.88), (-0.47, 0.68), (-0.48, 0.44), (-0.41, 0.18), (-0.15, 0.30)]
        d.part(j, geo.plate(blade, 0.085, 0.034, smooth=2, rot=(0, 0, 90)), "steel")
        d.part(j, geo.plate([(0.02, 0.42), (0.02, 0.56), (0.13, 0.545), (0.13, 0.435)], 0.095, 0.03, rot=(0, 0, 90)), "iron", 0.014)
        d.part(j, geo.torus(0.05, 0.022, (0, 0, 0.35)), "team", 0.012)

    @staticmethod
    def kilt(u, v, d):
        a = math.tau * v
        s = d.state
        r = 0.32 + 0.12 * u + 0.02 * math.cos(9 * a) * u
        jag = 0.05 * u * (0.5 + 0.5 * math.cos(9 * a))
        return (math.sin(a) * r + s.get("kx", 0.0) * u, -math.cos(a) * r * 0.9 + s.get("ky", 0.0) * u, 0.0 - 0.25 * u - jag)

    def guard(self, d):
        d.axeR.turn(38, 0, 12)
        d.axeL.turn(38, 0, -12)

    def pose(self, d, clip, t, view):
        s = d.state
        if clip == "idle":
            self.guard(d)
            self.idle(d, t, 1.7)
            d.body.turn(5)
            d.head.turn(-4, 0, 7 * wave(t))
            s.update(braid=0.03 * wave(t))
        elif clip == "walk":
            self.guard(d)
            self.walk(d, t, (0.8, 0.8))
            d.head.turn(-9)
            d.axeR.turn(24 + 10 * wave(t), 0, 14)
            d.axeL.turn(24 - 10 * wave(t), 0, -14)
            s.update(braid=0.09 + 0.05 * wave(2 * t), ky=0.05 + 0.03 * wave(2 * t))
        elif clip == "attack":
            self.chop(d, t, view)
        elif clip == "death":
            self.guard(d)
            self.fall(d, t, height=0.34)
            f = K(t, (0, 0), (0.55, 1))
            d.handL.move(0.25 * f, 0.05, 0.32 * f)
            d.handR.move(-0.25 * f, 0.05, 0.32 * f)
            d.axeR.turn(38 + 60 * f, 0, 12 - 60 * f)
            d.axeL.turn(38 + 60 * f, 0, -12 + 60 * f)
            d.eyes.size(1, 1, 1 - 0.86 * f)
        else:
            d.body.turn(4, 0, -6)
            d.head.turn(-5, 4, 12)
            d.handR.put(-0.62, -0.30, 0.46)
            d.handL.put(0.62, -0.30, 0.06)
            d.axeR.turn(6, -14, 20)
            d.axeL.turn(46, 0, -30)
            d.footL.move(0.06, -0.12)

    def chop(self, d, t, view):
        """Both axes up behind the head, then one brutal blow; readable even at triple speed."""
        if view == "back":
            d.root.turn(0, 0, -30 * bump(t, 0.02, 0.98))
        up = K(t, (0, 0), (0.34, 1, "out"), (0.5, 0, "in"))
        hit = K(t, (0.36, 0), (0.5, 1, "in"), (0.68, 1), (1, 0))
        d.body.turn(5 - 18 * up + 30 * hit).move(0, 0.10 * up - 0.18 * hit, 0.08 * up - 0.10 * hit).squash(1 + 0.05 * up - 0.06 * hit)
        d.head.turn(-4 + 8 * up - 24 * hit)
        d.footL.move(0, -0.24 * hit, 0.14 * bump(t, 0.2, 0.5))
        d.footR.move(0, 0.12 * hit).turn(16 * hit)
        for h, a, k in ((d.handL, d.axeL, 1), (d.handR, d.axeR, -1)):
            rest, top, low = (k * 0.64, -0.22, 0.06), (k * 0.50, 0.04, 0.86), (k * 0.32, -0.50, 0.16)
            h.put(*K(t, (0, rest), (0.34, top, "out"), (0.5, low, "in"), (0.68, low), (1, rest)))
            a.turn(*K(t, (0, (38, 0, -k * 12)), (0.34, (-40, 0, k * 8), "out"), (0.5, (98, 0, k * 10), "in"), (0.68, (102, 0, k * 12)), (1, (38, 0, -k * 12))))
        d.state.update(braid=-0.06 * up + 0.14 * hit, ky=0.10 * hit)
