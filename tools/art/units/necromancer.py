# SPDX-License-Identifier: GPL-3.0-or-later
"""Necromancer: a gaunt conjurer who hovers over the ground, high collar, skull staff, green glow."""
import math

from rr import geo
from rr.body import K, Robed, brows, bump, wave


class Unit(Robed):
    hip = 0.60
    neck = 0.66
    shoulder = (0.29, 0.0, 0.50)
    hand = (0.52, -0.28, 0.30)
    CELLS = 0.60
    HIT = 4
    CLIPS = {"special": 8}
    TOPZ, LONG, R0, R1, FLARE = 0.62, 1.12, 0.18, 0.16, 0.16
    FOLDS, DEPTH, JAG = 7, 0.09, 0.17
    TOP = ("head", (0, 0, 0.90))
    TIP = ("skull", (0, -0.1, 0.16))

    #: colours, replaced by the ghost
    ROBE, TRIM, SKIN, HAIR = "#43305e", "#2b1e42", "#cfd8b0:skin", "#1f1730:fur"
    CAPE, LINING = "team", "team_light"
    SKULL, WOOD = "bone", "#4d3348:wood"
    GLOW, FLAME = "#6dff4a:glow:2.2", "#7dff56:glow:1.5"
    BELT = True

    def build(self, d):
        self.joints(d)
        d.joint("staff", "handR", (0, -0.02, 0))
        d.joint("skull", "staff", (0, -0.02, 0.92))
        d.joint("runes", "root", (0, 0, 0.02))
        self.cloak(d)
        for s, k in (("L", 1), ("R", -1)):
            d.limb("body", f"hand{s}", [0.10, 0.115, 0.165], self.ROBE, (k * 0.27, 0, 0.49), (k * 0.01, 0.07, 0.02), bend=(k * 0.08, 0.06, -0.05), space="body")
            d.part(f"hand{s}", geo.torus(0.145, 0.034, (k * 0.01, 0.06, 0.02), (62, 0, k * 24)), self.CAPE, 0.014)
        self.hands(d, self.SKIN, 0.105)
        self.face(d)
        self.make_staff(d)

    def cloak(self, d):
        d.loft("body", self.robe, 12, 42, self.ROBE)
        d.cloth("body", self.panel(-1, 0.75, 0.10, 0.80), 9, 6, 0.045, self.CAPE)
        # Shoulder cape down the back, torn along its edge.
        d.cloth("body", self.cape, 11, 23, 0.05, self.CAPE)
        if self.BELT:
            d.part("body", geo.torus(0.28, 0.042, (0, 0, 0.04), scale=(1, 0.92, 1)), "gold", 0.014)
            d.part("body", geo.ball(0.075, 0.05, 0.075, (0, -0.285, 0.04)), self.GLOW, 0.014)
        d.part("body", geo.sheet(self.collar, 8, 25, 0.05), self.CAPE)
        d.part("body", geo.sheet(lambda u, v: self.collar(u * 0.9, v, 0.035), 8, 25, 0.02), self.LINING, False)
        for k in (1, -1):
            d.part("body", geo.ball(0.055, pos=(k * 0.13, -0.24, 0.55)), "gold", 0.012)

    @staticmethod
    def collar(u, v, inside=0.0):
        """High fan behind the head, open at the front."""
        a = math.pi + (v - 0.5) * 4.3
        side = abs(v - 0.5) * 2
        r = 0.23 + 0.30 * u - inside
        up = 0.62 - 0.30 * side ** 2.4
        return (math.sin(a) * r * 1.06, -math.cos(a) * r * 0.92 + 0.02, 0.52 + up * u + 0.05 * math.cos(v * math.tau * 3) * u * u)

    @staticmethod
    def cape(u, v, d):
        s = d.state
        a = math.pi + (v - 0.5) * 3.5
        r = 0.27 + 0.20 * u + 0.022 * math.cos(v * 40) * u
        jag = 0.12 * max(0.0, u - 0.75) / 0.25 * (0.5 + 0.5 * math.cos(v * 44 + 1))
        return (math.sin(a) * r + s.get("sx", 0.0) * u * u, -math.cos(a) * r + 0.03 + (0.03 + s.get("sy", 0.0) * 1.3) * u * u, 0.55 - 0.72 * u + jag)

    def face(self, d):
        d.part("head", geo.merge([geo.ball(0.375, 0.375, 0.37, (0, 0, 0.42)), geo.ball(0.23, 0.22, 0.22, (0, -0.08, 0.15))], 0.035, 6), self.SKIN)
        # Slicked-back hair with a widow's peak and grey temples.
        d.part("head", geo.merge([geo.ball(0.39, 0.34, 0.35, (0, 0.08, 0.50)), geo.egg(0.10, 0.20, 0.5, (0, -0.255, 0.56), (-22, 0, 0)), geo.ball(0.25, 0.14, 0.22, (0, 0.19, 0.32))], 0.035, 5), self.HAIR)
        for k in (1, -1):
            d.part("head", geo.ball(0.115, 0.06, 0.095, (k * 0.145, -0.325, 0.41), (0, -k * 14, k * 18)), "black", 0.012)
            d.part("eyes", geo.ball(0.062, 0.035, 0.066, (k * 0.145, -0.385, 0.0), (0, 0, k * 18)), self.GLOW, False)
            d.part("head", geo.ball(0.05, 0.04, 0.10, (k * 0.355, -0.02, 0.36)), self.SKIN, 0.012)
        d.eyes.rest.z = 0.405
        brows(d, -0.39, 0.545, 0.145, 0.14, 0.045, 26, self.HAIR)
        d.part("head", geo.tube([(0, -0.36, 0.40), (0, -0.46, 0.30), (0, -0.44, 0.24), (0, -0.36, 0.24)], [0.035, 0.055, 0.045, 0.02], smooth=4), self.SKIN, 0.014)
        d.part("head", geo.tube([(-0.09, -0.305, 0.15), (0, -0.325, 0.165), (0.09, -0.305, 0.15)], [0.016, 0.022, 0.016], smooth=4), "mouth", False)
        d.part("head", geo.lathe([(0.085, 0), (0.06, 0.12), (0, 0.27)], 12, 2, pos=(0, -0.235, 0.05), rot=(168, 0, 0)), self.HAIR, 0.016)

    def make_staff(self, d):
        d.part("staff", geo.tube([(0, 0, -0.78), (0.02, 0, -0.3), (-0.02, 0, 0.3), (0, 0, 0.78)], [0.036, 0.042, 0.042, 0.052]), self.WOOD)
        for k in (1, -1):  # two claws hold the skull
            d.part("staff", geo.tube([(0, 0, 0.70), (k * 0.17, 0, 0.78), (k * 0.235, 0, 0.94), (k * 0.20, -0.02, 1.08)], [0.05, 0.045, 0.036, 0.012]), self.WOOD)
        d.part("skull", geo.merge([geo.ball(0.185, 0.18, 0.165, (0, 0, 0.13)), geo.ball(0.11, 0.11, 0.09, (0, -0.06, -0.01))], 0.025, 4), self.SKULL)
        for k in (1, -1):
            d.part("skull", geo.ball(0.052, 0.035, 0.056, (k * 0.075, -0.158, 0.11)), self.GLOW, 0.012)
        d.part("skull", geo.ball(0.02, 0.02, 0.03, (0, -0.18, 0.045)), "black", False)
        for i in range(3):
            d.part("skull", geo.box(0.04, 0.03, 0.05, 0.01, ((i - 1) * 0.045, -0.155, -0.035)), "tooth", 0.006)
        d.joint("flame", "skull", (0, 0.02, 0.22))
        d.part("flame", geo.merge([geo.ball(0.13, 0.12, 0.12), geo.lathe([(0.10, 0.02), (0.07, 0.16), (0, 0.36)], 12, 2),
                                   geo.lathe([(0.07, 0), (0.05, 0.12), (0, 0.24)], 10, 2, pos=(0.09, 0, 0), rot=(0, 22, 0)),
                                   geo.lathe([(0.07, 0), (0.05, 0.12), (0, 0.24)], 10, 2, pos=(-0.09, 0, 0), rot=(0, -22, 0))], 0.025, 4), self.FLAME, 0.016)
        # Circle of runes on the ground, only seen while he conjures.
        d.part("runes", geo.torus(0.80, 0.022, (0, 0, 0)), self.GLOW, False)
        d.part("runes", geo.torus(0.60, 0.014, (0, 0, 0)), self.GLOW, False)
        for i in range(8):
            a = math.tau * i / 8
            c = (math.sin(a) * 0.70, -math.cos(a) * 0.70, 0)
            d.part("runes", geo.box(0.05, 0.13, 0.02, 0.006, c, (0, 0, math.degrees(a) + 30 * (i % 3))), self.GLOW, False)
            d.part("runes", geo.box(0.10, 0.03, 0.02, 0.006, c, (0, 0, math.degrees(a) - 20 * (i % 2))), self.GLOW, False)

    # ---- clips ------------------------------------------------------------------------

    def pose(self, d, clip, t, view):
        s = d.state
        if clip != "special" or t <= 0.2:
            d.runes.size(0.001)
        d.staff.turn(0, -5, 0)
        d.flame.size(1 + 0.10 * wave(2 * t), None, 1 + 0.18 * wave(2 * t, 0.2))
        if clip == "idle":
            d.body.move(0, 0, 0.045 * wave(t))
            d.head.turn(2 * wave(t, 0.1), 0, 5 * wave(t))
            d.handL.move(0, 0, 0.04 * wave(t, 0.2))
            s.update(wind=0.9 * wave(t), sx=0.03 * wave(t, 0.3), sy=0.03)
        elif clip == "walk":
            # Glides: leans in, the torn hem trails behind.
            d.body.move(0, 0, 0.05 * wave(2 * t, 0.1)).turn(9, 3 * wave(t))
            d.head.turn(-8)
            d.handL.move(0.03, 0.06, 0.05 * wave(t))
            d.handR.move(0, 0.03, 0.03 * wave(2 * t))
            s.update(wind=math.tau * t, sx=0.05 * wave(t, 0.4), sy=0.24 + 0.05 * wave(2 * t, 0.3))
        elif clip == "attack":
            if view == "back":
                d.root.turn(0, 0, -24 * bump(t, 0.02, 0.98))
            load = K(t, (0, 0), (0.36, 1), (0.5, 0, "in"))
            hit = K(t, (0.38, 0), (0.5, 1, "in"), (0.68, 0.9), (1, 0))
            d.body.turn(-8 * load + 14 * hit, 0, -14 * load + 12 * hit).move(0, 0.06 * load - 0.12 * hit, 0.05 * load)
            d.head.turn(-10 * hit)
            r0 = (-0.52, -0.28, 0.30)
            d.handR.put(*K(t, (0, r0), (0.36, (-0.52, -0.10, 0.52)), (0.5, (-0.30, -0.58, 0.40), "in"), (0.68, (-0.30, -0.56, 0.38)), (1, r0)))
            d.staff.turn(-16 * load + 42 * hit, -5, 0)
            d.handL.move(0.06 * load, -0.10 * hit, 0.24 * load + 0.10 * hit)
            d.flame.size(1 + 0.6 * load + 0.2 * hit)
            s.update(wind=2.5 * hit, sy=0.03 + 0.12 * hit)
        elif clip == "special":
            # Lifts the staff, rams it into the ground; the runes flare up and fade.
            up = K(t, (0, 0.2), (0.25, 1, "out"), (0.4, 0, "in"))
            down = K(t, (0.25, 0), (0.4, 1, "in"), (0.85, 1), (1, 0.3))
            glow = K(t, (0.3, 0.25), (0.45, 1, "out"), (0.8, 0.95), (1, 0.55))
            d.body.move(0, 0, 0.12 * up - 0.05 * down).turn(-5 * up + 5 * down)
            d.head.turn(-10 * up - 4 * down)
            d.handR.move(0.06 * down, -0.08, 0.36 * up - 0.12 * down)
            d.staff.turn(-3 * up, -5, 0)
            d.handL.put(*K(t, (0, (0.52, -0.28, 0.40)), (0.4, (0.58, -0.30, 0.86)), (0.85, (0.58, -0.30, 0.90)), (1, (0.54, -0.28, 0.6))))
            if t > 0.2:
                d.runes.size(1.0 * glow, 1.0 * glow, 1).turn(0, 0, 60 * t)
            d.flame.size(1 + 0.9 * down)
            s.update(wind=6 * t, sy=0.04 * wave(2 * t), sx=0.05 * wave(2 * t, 0.25))
        elif clip == "death":
            # The robe collapses; staff and skull drop last.
            k = K(t, (0, 0), (0.55, 1, "in"), (0.7, 0.93, "out"), (0.85, 1))
            d.body.move(0, 0.05 * k, -0.40 * k).turn(-10 * bump(t, 0, 0.4) + 34 * k, 8 * k).squash(1 - 0.32 * k)
            d.head.turn(26 * k, 14 * k).move(0, -0.05 * k, -0.10 * k)
            d.handR.move(-0.12 * k, 0, 0.30 * k)
            d.staff.turn(0, -5 - 78 * K(t, (0.35, 0), (0.85, 1, "in")))
            d.handL.move(0.1 * k, -0.1 * k, 0.1 * bump(t, 0, 0.5))
            d.eyes.size(1, 1, 1 - 0.95 * k)
            d.flame.size(max(0.001, 1 - 1.3 * k))
            s.update(wind=3 * t, sx=0.05 * k)
        else:
            d.body.turn(0, 0, -4)
            d.head.turn(-4, 5, 12)
            d.handL.put(0.50, -0.42, 0.52)
            d.handR.move(-0.04, 0, -0.04)
            s.update(sy=0.03, wind=0.4)
