# SPDX-License-Identifier: GPL-3.0-or-later
"""Pyromancer: a cheeky fire witch with hair like flames under a bent pointed hat."""
import math

from rr import geo
from rr.body import K, Robed, brows, bump, eyes, wave


class Unit(Robed):
    hip = 0.42
    neck = 0.56
    shoulder = (0.27, -0.02, 0.44)
    hand = (0.50, -0.26, 0.20)
    stance = 0.15
    stride, lift, bob, lean, swing = 0.56, 0.22, 0.06, 6, 0.24
    CELLS = 0.54
    HIT = 4
    TOPZ, LONG, R0, R1, FLARE = 0.52, 0.80, 0.17, 0.20, 0.14
    FOLDS, DEPTH = 7, 0.07
    TOP = ("head", (0, 0, 1.12))
    TIP = ("body", (0.0, -0.80, 0.62))

    def build(self, d):
        self.joints(d)
        d.joint("fire", "body", (0, -0.5, 0.4))
        d.joint("hat", "head", (0, 0.04, 0.665))
        self.feet(d, "leather_dark", (0.12, 0.21, 0.12))
        self.legs(d, "#5a2b4d", 0.085, 0.12)
        d.loft("body", self.robe, 11, 34, "team")
        d.loft("body", self.band(0.87, 0.985), 4, 34, "#ffc23a", 0.014)
        d.part("body", geo.torus(0.315, 0.05, (0, 0, 0.06), scale=(1, 0.92, 1)), "leather_dark")
        d.part("body", geo.box(0.14, 0.06, 0.13, 0.03, (0, -0.30, 0.06)), "gold", 0.014)
        d.part("body", geo.ball(0.07, 0.06, 0.09, (0.23, -0.24, 0.0)), "#ff5a3c:gem:0.4", 0.014)  # flask on the belt
        d.part("body", geo.ball(0.032, pos=(0.23, -0.24, 0.10)), "wood", 0.010)
        d.part("body", geo.torus(0.215, 0.085, (0, -0.02, 0.49), (6, 0, 0)), "#ffe3a6")
        for s, k in (("L", 1), ("R", -1)):
            d.limb("body", f"hand{s}", [0.085, 0.10, 0.14], "team", (k * 0.26, 0, 0.43), (k * 0.01, 0.06, 0.02), bend=(k * 0.09, 0.05, -0.02), space="body")
            d.part(f"hand{s}", geo.torus(0.125, 0.03, (k * 0.01, 0.05, 0.02), (62, 0, k * 24)), "gold", 0.012)
        self.hands(d, "skin", 0.115)
        self.face(d)
        self.hair(d)
        self.make_hat(d)
        # Fireball: a round glowing core with flame tongues that lick upwards.
        d.part("fire", geo.ball(0.155, pos=(0, -0.10, 0.01)), "#ffe68a:glow:1.25", False)
        tongues = [geo.tube([(x, y, 0.05), (x * 1.5, y * 1.3, 0.20), (x * 1.15, y, h)], [0.12, 0.085, 0.01], smooth=3)
                   for x, y, h in ((0, 0, 0.50), (0.13, 0.02, 0.38), (-0.13, 0.02, 0.40), (0.05, 0.12, 0.34), (-0.06, 0.12, 0.36))]
        d.part("fire", geo.merge([geo.ball(0.23)] + tongues, 0.03, 4), "#ff8412:glow:1.5", 0.02)

    def face(self, d):
        d.part("head", geo.merge([geo.ball(0.42, 0.40, 0.39, (0, 0, 0.38)), geo.ball(0.26, 0.24, 0.16, (0, -0.07, 0.16))], 0.035, 6), "skin")
        eyes(d, -0.365, 0.40, 0.155, 0.125, 1.25, look=(0.05, 0.0), iris="#4caf3f:gloss", angle=6)
        brows(d, -0.405, 0.575, 0.16, 0.12, 0.036, 10, "#d8541a:fur", arch=0.05)
        d.part("head", geo.ball(0.05, 0.05, 0.045, (0, -0.42, 0.28)), "skin", 0.012)
        for k in (1, -1):
            d.part("head", geo.ball(0.075, 0.035, 0.05, (k * 0.26, -0.325, 0.25), (0, 0, k * 36)), "blush", False)
            for x, z in ((0.20, 0.29), (0.25, 0.31), (0.29, 0.28)):
                d.part("head", geo.ball(0.012, pos=(k * x, -0.375 + 0.28 * (x - 0.18), z), seg=8, rings=5), "#c56b3c", False)
        # A lopsided grin.
        d.part("head", geo.tube([(-0.07, -0.40, 0.185), (0.02, -0.41, 0.165), (0.10, -0.39, 0.20), (0.135, -0.37, 0.235)], [0.014, 0.024, 0.02, 0.012], smooth=4), "mouth", False)

    def hair(self, d):
        """Locks like flames: they flicker upwards and to the back."""
        hot, mid = "#ff9a1f:fur:0.35", "#ffc93a:fur:0.45"
        d.part("head", geo.merge([geo.ball(0.44, 0.36, 0.42, (0, 0.13, 0.44)), geo.ball(0.13, 0.12, 0.22, (0.38, -0.02, 0.36)), geo.ball(0.13, 0.12, 0.22, (-0.38, -0.02, 0.36))], 0.04, 6), hot)
        locks = [(k * a, r, s, i) for i, (a, r, s) in enumerate(((58, 0.36, 0.62), (88, 0.36, 0.95), (118, 0.36, 1.25), (150, 0.36, 1.45))) for k in (1, -1)] + [(180, 0.36, 1.55, 4)]
        for a, r, size, i in locks:
            for mat, thick, long, off in ((hot, 0.145, 0.52, 0.0), (mid, 0.085, 0.30, 0.085)):
                d.strand("head", lambda u, d, a=a, r=r, size=size, i=i, long=long, off=off: self.lock(u, d, a, r, size * long, i, off),
                         [thick, thick * 1.12, thick * 0.8, thick * 0.4, 0.012], mat, n=9, outline=0.02 if off == 0 else False)

    @staticmethod
    def lock(u, d, a, r, long, i, off):
        s = d.state
        flick, fly = s.get("flick", 0.0), s.get("fly", 0.0)
        a = math.radians(a) + 0.35 * math.sin(math.tau * (flick + 0.23 * i) - 2.6 * u) * u
        back = min(1.0, i / 3)
        out = r + off * (1 - u) + long * (0.42 + 0.36 * back) * u
        z = 0.36 + off * 0.5 - (0.50 - 0.16 * back) * math.sin(math.pi * 0.62 * u) + (0.24 + 0.22 * back) * u ** 3
        return (math.sin(a) * out, -math.cos(a) * out + fly * u, z + 0.03 * math.sin(math.tau * (flick * 2 + i * 0.31)) * u)

    def make_hat(self, d):
        d.part("hat", geo.sheet(self.brim, 6, 40, 0.05), "team_dark")
        d.strand("hat", self.cone, [0.36, 0.30, 0.22, 0.15, 0.09, 0.03], "team_dark", n=12, seg=26)
        d.part("hat", geo.lathe([(0.335, 0.0), (0.385, 0.02), (0.365, 0.10), (0.31, 0.12)], 30), "gold", 0.014)
        d.part("hat", geo.ball(0.085, 0.05, 0.085, (0, -0.375, 0.07)), "#ff5a3c:gem:0.5", 0.014)

    @staticmethod
    def brim(u, v):
        a = math.tau * v
        r = 0.30 + 0.28 * u
        return (math.sin(a) * r, -math.cos(a) * r * 0.95, 0.01 - 0.05 * u + 0.07 * u * u * math.cos(2 * a) + 0.05 * u * math.sin(a))

    @staticmethod
    def cone(u, d):
        lag = d.state.get("hat", 0.0)
        return (0.05 * u + (0.13 + lag * 0.6) * u * u * u, 0.02 + 0.10 * u + (0.24 + lag) * u * u * u, 0.03 + 0.62 * u - 0.26 * u * u * u)

    def pose(self, d, clip, t, view):
        s = d.state
        if not (clip == "attack" and 0.05 < t < 0.49) and clip in ("idle", "walk", "attack", "death"):
            d.fire.size(0.001)
        s.update(flick=t)
        d.head.turn(-3)
        if clip == "idle":
            self.idle(d, t)
            d.head.turn(-3, 4 * wave(t), 6 * wave(t, 0.1))
            d.handR.move(0.02, 0, 0.03 * wave(t))
            s.update(wind=0.5 * wave(t), hat=0.03 * wave(t, 0.3))
        elif clip == "walk":
            self.walk(d, t, (1, 1))
            d.head.turn(-6)
            s.update(wind=math.tau * t, sx=0.05 * wave(t, 0.4), sy=0.07 + 0.03 * wave(2 * t), hat=0.05 + 0.05 * wave(2 * t, 0.3), fly=0.08, flick=2 * t)
        elif clip == "attack":
            if view == "back":
                d.root.turn(0, 0, K(t, (0, 0), (0.22, -52), (0.7, -48), (1, 0)))
            load = K(t, (0, 0), (0.36, 1), (0.5, 0, "in"))
            throw = K(t, (0.38, 0), (0.5, 1, "in"), (0.70, 0.85), (1, 0))
            d.body.turn(-14 * load + 22 * throw, 0, 12 * load - 16 * throw).move(0, 0.08 * load - 0.14 * throw, 0)
            d.head.turn(-3 + 4 * load - 12 * throw)
            d.footL.move(0, -0.18 * throw)
            d.footR.move(0, 0.10 * throw).turn(14 * throw)
            r0, l0 = (-0.50, -0.26, 0.20), (0.50, -0.26, 0.20)
            # Both hands shape the growing ball in front of the chest, then push it away.
            d.handR.put(*K(t, (0, r0), (0.16, (-0.24, -0.46, 0.24)), (0.38, (-0.36, -0.44, 0.24)), (0.5, (-0.16, -0.72, 0.42), "in"), (0.7, (-0.16, -0.68, 0.36)), (1, r0)))
            d.handL.put(*K(t, (0, l0), (0.16, (0.24, -0.46, 0.24)), (0.38, (0.36, -0.44, 0.24)), (0.5, (0.18, -0.70, 0.40), "in"), (0.7, (0.18, -0.66, 0.34)), (1, l0)))
            if 0.05 < t < 0.49:
                d.fire.put(0, -0.56 - 0.06 * load, 0.24).size(K(t, (0.05, 0.3), (0.3, 1.15), (0.4, 1.3))).turn(0, 14 * wave(3 * t), 0)
            s.update(flick=2 * t, fly=0.10 * throw - 0.06 * load, hat=-0.04 * load + 0.16 * throw, sy=0.08 * throw, wind=2 * throw)
        elif clip == "death":
            self.fall(d, t, height=0.34)
            f = K(t, (0, 0), (0.5, 1))
            d.handL.move(0.2 * f, 0, 0.35 * f)
            d.handR.move(-0.2 * f, 0, 0.35 * f)
            u = K(t, (0.1, 0), (0.75, 1))
            d.hat.move(0.10 * u, -0.10 * u, 0.55 * bump(t, 0.1, 0.8)).turn(-24 * u, 26 * u)
            d.eyes.size(1, 1, 1 - 0.86 * f)
            s.update(wind=2 * t, hat=0.1 * f)
        else:
            d.body.turn(0, 0, -6)
            d.head.turn(-6, 5, 10)
            d.handR.put(-0.60, -0.38, 0.36)
            d.handL.put(0.44, -0.18, 0.06)
            d.fire.put(-0.60, -0.40, 0.66).size(0.85)
            s.update(flick=0.15)
