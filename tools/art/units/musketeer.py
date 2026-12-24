# SPDX-License-Identifier: GPL-3.0-or-later
"""Musketeer: proud moustache, broad feathered hat, very long musket."""
import math

from rr import geo
from rr.body import Biped, K, brows, bump, eyes, wave


class Unit(Biped):
    hip = 0.48
    stride, lift, bob, lean, swing = 0.60, 0.22, 0.05, 2, 0.2
    CELLS = 0.52
    HIT = 4
    TIP = ("gun", (0, -1.12, 0.0))
    TOP = ("head", (0, 0, 0.95))

    def build(self, d):
        self.joints(d)
        d.joint("gun", "body", (0, 0, 0))
        d.joint("hat", "head", (0, 0.02, 0.62))
        self.feet(d, "leather_dark", (0.145, 0.24, 0.16))
        for s in "LR":
            d.part(f"foot{s}", geo.lathe([(0.13, 0.16), (0.175, 0.30), (0.185, 0.34), (0.14, 0.33)], 20, pos=(0, 0.04, 0)), "leather")
        self.legs(d, "cream", 0.10)
        d.part("body", geo.egg(0.36, 0.72, 0.85, (0, 0, -0.12), flat=0.88), "team")
        # Coat tails, white cross straps, gold buttons, lace collar.
        d.cloth("body", self.tails, 8, 19, 0.05, "team")
        for k in (1, -1):
            d.part("body", geo.tube([(k * 0.27, -0.12, 0.50), (k * 0.12, -0.33, 0.32), (-k * 0.13, -0.33, 0.10), (-k * 0.24, -0.20, 0.0)], [0.045]), "cream", 0.012)
        d.part("body", geo.torus(0.345, 0.05, (0, 0, 0.05), scale=(1, 0.88, 1)), "leather_dark")
        d.part("body", geo.box(0.15, 0.06, 0.14, 0.03, (0, -0.315, 0.05)), "gold")
        d.part("body", geo.lathe([(0.17, 0.62), (0.33, 0.52), (0.40, 0.44), (0.36, 0.45), (0.2, 0.56)], 28, scale=(1, 0.88, 1)), "white")
        self.arms(d, "team", 0.095)
        for s, k in (("L", 1), ("R", -1)):
            d.part(f"hand{s}", geo.torus(0.12, 0.055, (0, 0.06, 0.03), (60, 0, k * 20)), "cream")
        self.hands(d, "leather", 0.13)
        self.back(d)
        self.face(d)
        self.make_hat(d)
        self.musket(d)

    def back(self, d):
        """Two powder horns on a strap: seen when he walks away."""
        d.part("body", geo.tube([(0.30, 0.08, 0.50), (0.05, 0.345, 0.32), (-0.22, 0.26, 0.10)], [0.042]), "cream", 0.012)
        for x, z, m in ((0.02, 0.24, "#f2dca6:bone"), (-0.17, 0.10, "#d9a860:bone")):
            d.part("body", geo.tube([(x + 0.17, 0.36, z + 0.10), (x + 0.05, 0.42, z - 0.02), (x - 0.10, 0.40, z + 0.0), (x - 0.18, 0.36, z + 0.10)],
                                    [0.09, 0.085, 0.06, 0.025]), m)
            d.part("body", geo.ball(0.075, pos=(x + 0.19, 0.355, z + 0.125)), "gold", 0.014)

    def face(self, d):
        d.part("head", geo.merge([geo.ball(0.42, 0.41, 0.40, (0, 0, 0.40)), geo.ball(0.32, 0.30, 0.2, (0, -0.06, 0.2))], 0.04, 6), "skin")
        d.part("head", geo.merge([geo.ball(0.42, 0.32, 0.36, (0, 0.14, 0.40)), geo.ball(0.30, 0.16, 0.2, (0, 0.30, 0.12)),
                                  geo.ball(0.10, 0.12, 0.24, (0.38, 0.05, 0.28)), geo.ball(0.10, 0.12, 0.24, (-0.38, 0.05, 0.28))], 0.04, 6), "#5b2f1c:fur")
        eyes(d, -0.375, 0.42, 0.155, 0.105, 1.2, look=(0, -0.05), iris="#2f7fb8:gloss", angle=2)
        brows(d, -0.42, 0.585, 0.16, 0.12, 0.045, 6, "#5b2f1c:fur", arch=0.03)
        d.part("head", geo.ball(0.085, 0.10, 0.08, (0, -0.44, 0.31)), "skin", 0.014)
        for k in (1, -1):
            d.part("head", geo.tube([(k * 0.02, -0.455, 0.225), (k * 0.13, -0.45, 0.205), (k * 0.25, -0.40, 0.235), (k * 0.31, -0.355, 0.33)],
                                    [0.062, 0.07, 0.05, 0.018]), "#6e3a20:fur")
        d.part("head", geo.lathe([(0.055, 0), (0.05, 0.05), (0, 0.13)], 12, 2, pos=(0, -0.375, 0.10), rot=(180, 0, 0)), "#6e3a20:fur", 0.014)

    def make_hat(self, d):
        d.part("hat", geo.sheet(self.brim, 7, 40, 0.055), "team_dark")
        d.part("hat", geo.lathe([(0.36, -0.02), (0.355, 0.10), (0.33, 0.24), (0.22, 0.31), (0, 0.32)], 32, 3), "team_dark")
        d.part("hat", geo.lathe([(0.365, 0.02), (0.385, 0.05), (0.38, 0.11), (0.355, 0.13)], 32), "gold", 0.014)
        d.strand("hat", self.feather, [0.04, 0.10, 0.135, 0.13, 0.10, 0.03], "cream", n=12, flat=0.55)
        d.strand("hat", lambda u, d: self.feather(u, d, 0.05), [0.03, 0.06, 0.08, 0.075, 0.05, 0.015], "team_light", n=12, flat=0.6)

    @staticmethod
    def brim(u, v):
        a = math.tau * v
        r = 0.33 + 0.36 * u
        side = abs(math.sin(a)) ** 3
        return (math.sin(a) * r * (1 - 0.10 * side * u), -math.cos(a) * r * 0.95, 0.02 - 0.03 * u + 0.24 * side * u * u + 0.05 * max(0, math.cos(a)) * u)

    @staticmethod
    def feather(u, d, up=0.0):
        lag = d.state.get("feather", 0.0)
        a = math.radians(18 + (118 + lag) * u)
        r = 0.42
        return (0.30 - 0.06 * u, 0.02 + r * (1 - math.cos(a)) * 1.2 - 0.03, 0.06 + r * math.sin(a) * 1.05 + up * math.sin(math.pi * u))

    def musket(self, d):
        """Muzzle towards -Y; the origin is where the left hand holds it."""
        d.part("gun", geo.tube([(0, -1.10, 0.02), (0, 0.10, 0.02)], [0.048]), "steel_dark")
        d.part("gun", geo.lathe([(0.052, 0), (0.095, 0.10), (0.085, 0.10), (0.045, 0.04)], 18, pos=(0, -1.08, 0.02), rot=(90, 0, 0)), "gold")
        d.part("gun", geo.tube([(0, -0.62, -0.035), (0, 0.10, -0.045), (0, 0.32, -0.08), (0, 0.62, -0.17)], [0.048, 0.055, 0.065, 0.095]), "wood")
        d.part("gun", geo.box(0.12, 0.05, 0.23, 0.02, (0, 0.67, -0.19), (14, 0, 0)), "gold", 0.014)
        for y in (-0.55, -0.22):
            d.part("gun", geo.torus(0.066, 0.02, (0, y, -0.005), (90, 0, 0)), "gold", 0.012)
        d.part("gun", geo.box(0.05, 0.14, 0.07, 0.02, (-0.055, 0.17, 0.05)), "steel")
        d.part("gun", geo.tube([(-0.05, 0.20, 0.08), (-0.05, 0.25, 0.16), (-0.05, 0.19, 0.19)], [0.026]), "steel", 0.012)
        d.part("gun", geo.tube([(0, 0.20, -0.09), (0, 0.24, -0.17), (0, 0.32, -0.15)], [0.02]), "gold", 0.010)

    @staticmethod
    def tails(u, v, d):
        a = math.pi + (v - 0.5) * 3.9
        s = d.state.get("tails", 0.0)
        split = 0.05 * u * (abs(v - 0.5) < 0.03)
        r = 0.34 + 0.13 * u + 0.018 * math.cos(v * 34) * u
        back = -math.cos(a) * r * 0.9
        return (math.sin(a) * r, back + s * u * u * (back > 0), 0.05 - 0.36 * u + split * 3)

    # ---- clips ------------------------------------------------------------------------

    def hold(self, d, at, turn, left, right):
        """The musket at a place of the body; both hands grip it."""
        d.gun.put(*at).turn(*turn)
        m = d.gun.world
        inv = d.body.world.inverted()
        from mathutils import Vector
        for h, y, z in ((d.handL, left, -0.07), (d.handR, right, -0.11)):
            h.put(*(inv @ (m @ Vector((0, y, z)))))

    CARRY = ((-0.56, -0.12, 0.34), (-100, 0, -16))   #: upright beside the right shoulder, clear of the face

    def pose(self, d, clip, t, view):
        s = d.state
        carry = self.CARRY
        if clip == "idle":
            self.idle(d, t)
            self.hold(d, carry[0], carry[1], -0.02, 0.30)
            d.handL.put(0.48, -0.10, 0.10).move(0, 0, 0.02 * wave(t))
            d.head.turn(-2, 0, 9 * wave(t))
            s.update(feather=8 * wave(t, 0.4), tails=0.02 * wave(t))
        elif clip == "walk":
            self.walk(d, t, (0, 0))
            d.head.turn(-4)
            self.hold(d, carry[0], (carry[1][0] + 4 * wave(2 * t), *carry[1][1:]), -0.02, 0.30)
            d.handL.put(0.48, -0.10 + 0.24 * math.cos(math.tau * t), 0.12)
            s.update(feather=18 * wave(2 * t, 0.3) + 6, tails=0.10 + 0.05 * wave(2 * t, 0.2))
        elif clip == "attack":
            self.shoot(d, t, view)
        elif clip == "death":
            self.fall(d, t, height=0.32)
            f = K(t, (0, 0), (0.5, 1))
            d.gun.put(-0.56 - 0.10 * f, -0.12, 0.34 - 0.12 * f).turn(-100 + 130 * f, 0, -16 - 40 * f)
            d.handL.move(0.15 * f, 0.05, 0.4 * f)
            d.handR.move(-0.12 * f, 0.05, 0.35 * f)
            u = K(t, (0.12, 0), (0.7, 1))
            d.hat.move(0.04 * u, -0.22 * u, 0.50 * math.sin(math.pi * u * 0.8)).turn(-60 * u, 30 * u)
            d.eyes.size(1, 1, 1 - 0.86 * f)
            s.update(feather=30 * f)
        else:
            d.body.turn(0, 0, -6)
            d.head.turn(-3, 4, 12)
            self.hold(d, (-0.58, -0.14, 0.36), (-98, 0, -20), -0.02, 0.30)
            d.handL.put(0.44, -0.06, 0.10)
            d.footL.move(0.05, -0.12)
            s.update(feather=0)

    def shoot(self, d, t, view):
        """Levels the musket calmly, kicks back hard, lets it sink and rights himself."""
        if view == "back":
            d.root.turn(0, 0, K(t, (0, 0), (0.25, -36), (0.78, -36), (1, 0)))
        aim = K(t, (0, 0.15), (0.32, 1), (0.72, 1), (1, 0.0))
        kick = K(t, (0.49, 0), (0.52, 1, "lin"), (0.75, 0.15, "out"), (1, 0))
        d.body.turn(4 * aim - 20 * kick, 0, -28 * aim).move(0, 0.16 * kick, -0.05 * aim)
        d.head.turn(4 * aim + 6 * kick, 12 * aim, 28 * aim)
        d.footL.move(0, -0.20 * aim)
        d.footR.move(0, 0.16 * aim).turn(0, 0, -30 * aim)
        a, b = self.CARRY, ((-0.16, -0.52, 0.52), (0, 0, 28))
        mix = lambda p, q, k: tuple(x + (y - x) * k for x, y in zip(p, q))
        at, turn = mix(a[0], b[0], aim), mix(a[1], b[1], aim)
        self.hold(d, (at[0], at[1] + 0.20 * kick, at[2] + 0.05 * kick), (turn[0] - 26 * kick, turn[1], turn[2]), -0.18, 0.30)
        if 0.2 < t < 0.5:
            d.eyes.size(1, 1, 0.62)
        elif 0.5 <= t < 0.7:
            d.eyes.size(1, 1, 0.14)
        d.state.update(feather=-6 * aim + 46 * K(t, (0.5, 0), (0.62, 1), (0.85, -0.2), (1, 0)), tails=0.12 * kick)
