# SPDX-License-Identifier: GPL-3.0-or-later
"""Knight: ball-shaped pot helmet with a plume, round shield, broadsword, cape."""
import math

from rr import geo
from rr.body import Biped, K, bump, wave


class Unit(Biped):
    PORTRAIT = dict(frame=3.3, ground=(0.5, 0.92))
    hip = 0.50
    stride, lift, bob, lean = 0.66, 0.24, 0.065, 6
    hand = (0.53, -0.20, 0.10)
    stance = 0.21
    HIT = 4

    def build(self, d):
        self.joints(d)
        d.joint("sword", "handR", (0, 0, 0))
        d.joint("shield", "handL", (0.02, -0.10, 0.04))
        d.joint("plume", "head", (0, 0.05, 0.86))
        self.feet(d, "steel_dark", (0.17, 0.25, 0.15))
        self.legs(d, "dark", 0.12)
        self.arms(d, "dark", 0.10)
        self.hands(d, "steel_dark", 0.155)
        # Tabard in team colour with a gold belt, steel collar and shoulders.
        d.part("body", geo.egg(0.42, 0.74, 0.82, (0, 0, -0.14), flat=0.86), "team")
        d.part("body", geo.lathe([(0.405, -0.05), (0.43, 0), (0.43, 0.07), (0.40, 0.12)], pos=(0, 0, 0.02),
                                 scale=(1.0, 0.88, 1)), "leather_dark")
        d.part("body", geo.box(0.17, 0.08, 0.16, 0.03, (0, -0.375, 0.075)), "gold")
        d.part("body", geo.lathe([(0.0, 0.62), (0.22, 0.6), (0.34, 0.52), (0.35, 0.47)], smooth=3), "steel")
        for k in (1, -1):
            d.part("body", geo.ball(0.19, 0.2, 0.16, (k * 0.36, 0, 0.45), (0, k * 24, 0)), "steel")
            d.part("body", geo.torus(0.175, 0.026, (k * 0.385, 0, 0.40), (0, k * 24, 0), (1, 1.05, 1)), "gold", 0.012)
        # Helmet: a ball with a brow band, visor slot, breathing holes and rivets.
        prof = [(0.36, 0.0), (0.455, 0.06), (0.50, 0.24), (0.50, 0.44), (0.43, 0.66), (0.26, 0.82), (0, 0.87)]
        d.part("head", geo.lathe(prof, 40, 5, scale=(1, 1, 1)), "steel")
        d.part("head", geo.torus(0.445, 0.045, (0, 0, 0.045)), "steel_dark")
        slot = geo.sheet(lambda u, v: self.on_helmet(-46 + 92 * u, 0.36 + 0.135 * v, 0.004), 20, 4, 0.035)
        d.part("head", slot, "black", False)
        for a, b in ((0.325, 0.03), (0.53, 0.036)):
            d.part("head", geo.tube([self.on_helmet(x, a, 0.012) for x in range(-54, 55, 9)], [b], smooth=2),
                   "gold", 0.012)
        d.part("head", geo.tube([self.on_helmet(0, z, 0.012) for z in (0.06, 0.12, 0.2, 0.27, 0.32)], [0.034],
                                smooth=2), "gold", 0.012)
        for k in (1, -1):
            d.part("eyes", geo.ball(0.07, 0.035, 0.052, self.eye_at(k)), "#ffe9a0:glow:2.0", False)
            for i, (x, z) in enumerate(((22, 0.2), (34, 0.2), (28, 0.12), (40, 0.12))):
                d.part("head", geo.ball(0.022, pos=self.on_helmet(k * x, z, 0.0), seg=10, rings=6), "black", False)
            for x in (72, 100, 128, 156):
                d.part("head", geo.ball(0.026, pos=self.on_helmet(k * x, 0.53, 0.02), seg=10, rings=6), "gold", False)
        d.eyes.rest.z = 0.428
        band = geo.tube([self.on_helmet(x, 0.53, 0.004) for x in range(54, 307, 11)], [0.03], smooth=2)
        d.part("head", band, "steel_dark", 0.012)
        d.part("head", geo.lathe([(0.10, 0.82), (0.11, 0.87), (0.07, 0.92), (0, 0.93)], pos=(0, 0.04, 0)), "gold")
        # Plume: feathers in a soft arc, shaped anew in every picture.
        for i, (mat, rad, size) in enumerate((
                ("team", [0.05, 0.13, 0.17, 0.16, 0.13, 0.05], 1.0),
                ("team_light", [0.03, 0.08, 0.10, 0.09, 0.06, 0.02], 1.14))):
            d.strand("plume", lambda u, d, k=size: self.feather(u, d, k), rad, mat, flat=0.8 if i == 0 else 0.5)
        d.cloth("body", self.cape, 11, 9, 0.045, "team_dark")
        d.cloth("body", self.hem, 4, 9, 0.065, "gold", 0.012)
        self.sword(d)
        self.shield(d)

    @staticmethod
    def on_helmet(angle, z, out):
        """Point on the helmet: `angle` from the front, height above the neck."""
        prof = ((0, 0.36), (0.06, 0.455), (0.24, 0.50), (0.44, 0.50), (0.66, 0.43), (0.82, 0.26), (0.87, 0))
        r = K(z, *[(a, b, "lin") for a, b in prof]) + out + 0.006
        a = math.radians(angle)
        return (math.sin(a) * r, -math.cos(a) * r, z)

    def eye_at(self, k):
        x, y, _ = self.on_helmet(k * 20, 0.43, 0.03)
        return (x, y, 0)

    def sword(self, d):
        blade = geo.plate([(-0.105, 0), (0.105, 0), (0.13, 0.6), (0.105, 0.82), (0, 1.0), (-0.105, 0.82),
                           (-0.13, 0.6)], 0.085, 0.04, pos=(0, 0, 0.2))
        d.part("sword", blade, "steel")
        d.part("sword", geo.box(0.04, 0.096, 0.6, 0.012, (0, 0, 0.52)), "steel_dark", False)
        d.part("sword", geo.tube([(-0.21, 0, 0.17), (-0.1, 0, 0.19), (0.1, 0, 0.19), (0.21, 0, 0.17)],
                                 [0.05, 0.045, 0.05]), "gold")
        d.part("sword", geo.tube([(0, 0, -0.16), (0, 0, 0.18)], [0.045]), "leather")
        d.part("sword", geo.ball(0.075, pos=(0, 0, -0.2)), "gold")

    def shield(self, d):
        face = dict(rot=(90, 0, 0), pos=(0, 0, 0))
        d.part("shield", geo.lathe([(0, 0.13), (0.2, 0.115), (0.36, 0.05), (0.385, 0), (0.36, -0.02), (0, 0.03)],
                                   36, **face), "team")
        d.part("shield", geo.torus(0.375, 0.05, seg=36, **face), "steel")
        d.part("shield", geo.lathe([(0.12, 0.10), (0.125, 0.14), (0.08, 0.2), (0, 0.22)], 24, 3, **face), "gold")
        star = []
        for i in range(8):
            r = 0.27 if i % 2 == 0 else 0.10
            star.append((math.sin(i * math.pi / 4) * r, math.cos(i * math.pi / 4) * r))
        d.part("shield", geo.plate(star, 0.03, 0.01, pos=(0, -0.115, 0)), "cream", 0.012)
        for i in range(8):
            a = math.pi * (i + 0.5) / 4
            d.part("shield", geo.ball(0.024, pos=(math.sin(a) * 0.378, -0.05, math.cos(a) * 0.378), seg=10, rings=6),
                   "gold", False)

    @staticmethod
    def feather(u, d, k):
        """Arc from the top of the helmet up and back; it bends when the head moves."""
        a = math.radians(-20 + (150 + d.state.get("plume", 0.0)) * u)
        r = 0.27 * k
        return (0, r * (0.94 - math.cos(a)) * 1.25, 0.06 + r * 1.25 * (math.sin(a) + 0.34))

    @staticmethod
    def cape(u, v, d):
        """u: from the collar to the hem, v: from the figure's left to its right."""
        s = d.state
        lift, sway, ph = s.get("lift", 0.0), s.get("sway", 0.0), s.get("wind", 0.0)
        x = (v - 0.5) * 2
        w = 0.33 + 0.24 * u
        fold = 0.035 * u * math.cos(x * 9 + ph)
        y = 0.24 + 0.13 * (1 - x * x) + 0.12 * u + lift * u ** 1.5 + fold - 0.10 * abs(x) ** 3
        y += 0.03 * u * math.sin(ph + u * 4)
        return (x * w + sway * u * u, y, 0.52 - (0.80 - 0.35 * max(0, lift)) * u + 0.02 * math.cos(x * 9 + ph) * u)

    @classmethod
    def hem(cls, u, v, d):
        return cls.cape(0.93 + 0.08 * u, v, d)

    # ---- clips ------------------------------------------------------------------------

    def guard(self, d):
        d.sword.turn(-28, -16, 35)
        d.shield.turn(0, 0, 22)

    def pose(self, d, clip, t, view):
        s = d.state
        if clip == "idle":
            self.guard(d)
            self.idle(d, t)
            d.sword.turn(3 * wave(t, -0.4))
            s.update(plume=5 * wave(t, 0.4), wind=math.tau * t, lift=0.03 + 0.02 * wave(t))
        elif clip == "walk":
            self.guard(d)
            self.walk(d, t, (0.35, 0.8))
            d.sword.turn(6 * math.cos(math.tau * t + 0.6), 0, 0)
            s.update(plume=16 * wave(2 * t, 0.35) + 8, wind=math.tau * t * 2, sway=0.06 * wave(t, 0.3),
                     lift=0.16 + 0.05 * wave(2 * t, 0.2))
        elif clip == "attack":
            self.strike(d, t, view)
        elif clip == "death":
            self.guard(d)
            self.fall(d, t)
            f = K(t, (0, 0), (0.5, 1))
            d.root.move(0.22 * f, -0.12 * f, 0)
            d.handR.move(-0.25 * f, 0, 0.35 * f)
            d.handL.move(0.25 * f, 0.1 * f, 0.3 * f)
            d.sword.turn(-50 * f, -50 * f).move(-0.1 * f, 0, 0.25 * bump(t, 0.2, 0.7))
            d.footL.turn(-30 * f).move(0.06 * f, 0, 0.05 * f)
            d.footR.turn(-20 * f).move(-0.06 * f, 0, 0.10 * f)
            d.head.turn(-14 * f)
            s.update(plume=30 * bump(t, 0.05, 0.8), lift=-0.15 * f, wind=2)
        else:  # portrait
            d.body.turn(0, 0, -10)
            d.head.turn(-2, 4, 14)
            d.handR.move(-0.1, -0.12, 0.3)
            d.sword.turn(12, -24, 10)
            d.handL.move(-0.05, -0.12, 0.02)
            d.shield.turn(0, 0, 14)
            d.footL.move(0.04, -0.1)
            s.update(plume=-8, wind=0.8, lift=0.12, sway=0.08)

    def strike(self, d, t, view):
        """Over the shoulder, then down with the whole weight; the hit is picture 4 of 8."""
        d.shield.turn(0, 0, 22)
        if view == "back":
            d.root.turn(0, 0, -20 * bump(t, 0.05, 0.95))
        wind = K(t, (0, 0), (0.36, 1), (0.5, 0, "in"))
        hit = K(t, (0.36, 0), (0.5, 1, "in"), (0.68, 1.1, "out"), (1, 0))
        d.body.turn(-16 * wind + 24 * hit, 0, -34 * wind + 34 * hit).move(0, 0.06 * wind - 0.20 * hit,
                                                                         0.04 * wind - 0.07 * hit)
        d.body.squash(1 + 0.08 * wind - 0.09 * hit)
        d.head.turn(8 * wind - 12 * hit, 0, 26 * wind - 22 * hit)
        d.footL.move(0, -0.10 * wind - 0.26 * hit, 0.12 * bump(t, 0.2, 0.5))
        d.footR.move(0, 0.10 * hit, 0).turn(14 * hit)
        x, y, z = -0.53, -0.20, 0.10
        # Seen from behind the blade swings wide on the outside, or the body would hide it.
        out = 1.0 if view == "back" else 0.0
        p = K(t, (0, (x, y, z)), (0.36, (-0.62, 0.06, 0.86)), (0.44, (-0.50, -0.34, 0.84), "in"),
              (0.5, (-0.20 - 0.42 * out, -0.60 + 0.12 * out, 0.24), "lin"),
              (0.66, (-0.08 - 0.40 * out, -0.55 + 0.2 * out, 0.03), "out"), (1, (x, y, z)))
        d.handR.put(*p)
        a = K(t, (0, (-28, -16, 35)), (0.36, (-62 + 50 * out, -34, 20 - 75 * out)), (0.44, (-5, -8, 10), "in"), (0.5, (78 - 8 * out, 10 + 34 * out, 24 - 50 * out), "lin"),
              (0.66, (108 - 26 * out, 10 + 34 * out, 30 - 44 * out), "out"), (1, (-28, -16, 35)))
        d.sword.turn(*a)
        d.handL.move(0.05 * hit, 0.12 * hit, 0.06 * wind)
        d.state.update(plume=-26 * wind + 44 * K(t, (0.4, 0), (0.62, 1), (1, 0)), wind=5 * t,
                       lift=0.05 + 0.34 * K(t, (0.38, 0), (0.6, 1), (1, 0)), sway=0.12 * wind)

    TIP = ("sword", (0, 0, 1.1))
