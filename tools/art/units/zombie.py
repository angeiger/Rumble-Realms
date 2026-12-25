# SPDX-License-Identifier: GPL-3.0-or-later
"""Zombie: the skeleton again, now with mossy flesh; one eye hangs. It rises from the ground."""
import math

from rr import geo
from rr.body import K, bump, wave

from .skeleton import Unit as Skeleton

FLESH, FLESH_DARK, MOSS = "#93c25a:skin", "#5f9440:skin", "#3f7d35:fur"


class Unit(Skeleton):
    BONE, BONE_DARK, EYE = "bone", "bone_dark", "#fff27a:glow:1.2"
    CLIPS = {"idle": 6, "walk": 8, "attack": 8, "special": 8, "death": 8}
    VIEWS = {"special": ("front", "back")}
    stride, lift, bob, lean, swing = 0.44, 0.10, 0.04, 16, 0.10
    hand = (0.40, -0.44, 0.24)
    CELLS = 0.42
    leg, arm = 0.10, 0.085

    def skull(self, d):
        head = geo.merge([geo.ball(0.46, 0.45, 0.42, (0, 0.02, 0.46)), geo.ball(0.36, 0.30, 0.22, (0, -0.13, 0.20))], 0.04, 7)
        d.part("head", head, FLESH)
        # Bare skull shows where the flesh is gone.
        d.part("head", geo.ball(0.21, 0.20, 0.16, (-0.18, 0.06, 0.755), (12, -24, 0)), self.BONE_DARK)
        for x, y, z, r in ((0.26, 0.10, 0.76, 0.17), (0.05, 0.36, 0.62, 0.20), (0.36, 0.20, 0.42, 0.13), (-0.28, 0.33, 0.36, 0.14)):
            d.part("head", geo.merge([geo.ball(r, r, r * 0.6, (x, y, z)), geo.ball(r * 0.6, r * 0.6, r * 0.5, (x + r * 0.7, y - r * 0.3, z - 0.03))],
                                     0.03, 3, 0.03, 3), MOSS, 0.014)
        d.part("eyes", geo.ball(0.125, 0.08, 0.135, (0.17, -0.40, 0)), "white", 0.014)
        d.part("eyes", geo.ball(0.05, 0.03, 0.05, (0.16, -0.475, -0.01)), "pupil", False)
        d.part("head", geo.ball(0.13, 0.07, 0.12, (-0.17, -0.385, 0.42), (0, 0, -20)), "black", 0.012)
        d.joint("dangle", "head", (-0.17, -0.44, 0.40))
        d.part("dangle", geo.tube([(0, 0.02, 0.02), (-0.02, -0.07, -0.03), (-0.02, -0.09, -0.16)], [0.022]), "#e0646e", 0.010)
        d.part("dangle", geo.ball(0.092, 0.09, 0.092, (-0.02, -0.09, -0.24)), "white", 0.014)
        d.part("dangle", geo.ball(0.042, 0.03, 0.042, (-0.01, -0.165, -0.25)), "pupil", False)
        d.part("head", geo.ball(0.17, 0.06, 0.055, (0.02, -0.40, 0.155), (0, 8, 0)), "mouth", 0.012)
        for x, z in ((-0.07, 0.175), (0.08, 0.165), (0.0, 0.13)):
            d.part("head", geo.box(0.055, 0.04, 0.06, 0.016, (x, -0.45, z)), "tooth", 0.010)
        d.part("jaw", geo.ball(0.24, 0.17, 0.08, (0, -0.12, -0.05)), FLESH_DARK)
        d.eyes.rest.z = 0.43

    def torso(self, d):
        d.part("body", geo.egg(0.30, 0.62, 0.92, (0, 0, -0.10), flat=0.8), FLESH)
        # Ribs on the right side of the chest, bare spine on the back.
        for z in (0.17, 0.28, 0.39):
            d.part("body", geo.tube([(-0.06, -0.24, z), (-0.20, -0.17, z + 0.01), (-0.28, -0.02, z + 0.02)], [0.036]), self.BONE, 0.014)
        for i in range(5):
            d.part("body", geo.ball(0.07, 0.07, 0.055, (0, 0.235, 0.02 + 0.10 * i)), self.BONE)
        d.part("body", geo.merge([geo.ball(0.13, 0.08, 0.12, (0.16, 0.18, 0.12)), geo.ball(0.10, 0.08, 0.08, (0.22, 0.12, 0.05))], 0.03, 3, 0.03, 1), MOSS, 0.014)

    def limbs(self, d):
        r, a = self.leg, self.arm
        for s, k in (("L", 1), ("R", -1)):
            d.limb("body", f"foot{s}", [r * 1.2, r, r * 0.9], FLESH, (k * 0.13, 0, 0), (0, 0.03, 0.12), bend=(0, -0.05, 0))
            d.part(f"foot{s}", geo.merge([geo.ball(0.13, 0.20, 0.10, (0, -0.05, 0.085))]
                                         + [geo.ball(0.045, 0.05, 0.045, (x, -0.22, 0.05)) for x in (-0.07, 0, 0.07)], 0.025, 3), FLESH_DARK)
            d.limb("body", f"hand{s}", [a * 1.2, a, a * 0.8], FLESH, (k * 0.29, 0.0, 0.36), bend=(k * 0.05, 0.02, -0.10), space="body")
            d.part(f"hand{s}", geo.merge([geo.ball(0.12, 0.11, 0.09)] + [geo.ball(0.042, 0.10, 0.042, (x, -0.11, -0.03)) for x in (-0.075, 0, 0.075)],
                                         0.025, 3), FLESH_DARK)

    def cloths(self, d):
        """What is left of a shirt and trousers."""
        d.cloth("body", self.shirt, 9, 25, 0.05, "team")
        d.part("body", geo.lathe([(0.27, -0.12), (0.315, -0.04), (0.31, 0.05), (0.27, 0.08)], 24, 2, scale=(1, 0.84, 1)), "#6b4a36:leather")
        d.cloth("body", lambda u, v, d: self.rag(u, v, d, 1), 7, 9, 0.035, "team_dark")
        band = [(math.sin(a) * 0.475, 0.02 - math.cos(a) * 0.468, 0.62 + 0.05 * math.cos(a)) for a in [math.tau * i / 28 for i in range(29)]]
        d.part("head", geo.tube(band, [0.05], smooth=1), "team")
        d.part("head", geo.ball(0.09, 0.08, 0.08, (0.0, 0.50, 0.58)), "team")
        d.cloth("head", lambda u, v, d: self.ribbon(u, v, d, 1, 0.0), 9, 5, 0.035, "team")

    @staticmethod
    def shirt(u, v, d):
        a = math.tau * v
        gap = max(0.0, math.cos(a + 0.75)) ** 2  # torn open over the ribs
        torn = 0.07 * abs(math.sin(v * 30)) * (u > 0.85)
        r = 0.22 + 0.13 * math.sin(math.pi * min(1, u * 0.8 + 0.12))
        return (math.sin(a) * r, -math.cos(a) * r * 0.86, 0.52 - (0.40 - 0.30 * gap - 0.16 * max(0.0, -math.cos(a))) * u + torn)

    def weapon(self, d):
        d.part("club", geo.ball(0.02), "black", False)

    TIP = ("handR", (0, -0.2, 0))

    def pose(self, d, clip, t, view):
        s = d.state
        d.hide(*self.loose)
        d.dangle.turn(10 * wave(t, 0.3), 12 * wave(t, 0.1))
        if clip == "idle":
            self.idle(d, t, 1.4)
            d.body.turn(12, 5 * wave(t))
            d.head.turn(-8, 10 + 5 * wave(t, 0.1), 0)
            d.handL.move(0, 0, -0.05 + 0.05 * wave(t, 0.3))
            s.update(wind=t, fly=0.1)
        elif clip == "walk":
            self.walk(d, t, (0.4, 0.4))
            # Drags the right leg.
            d.footR.move(0, 0, -d.footR.d.z * 0.8).turn(0, 0, -28)
            d.body.turn(0, 9 * wave(t, 0.2))
            d.head.turn(4, 12 + 8 * wave(t, 0.45), 0)
            d.handL.move(0, 0, 0.07 * wave(t))
            d.handR.move(0, 0, 0.07 * wave(t, 0.5))
            s.update(wind=t, fly=0.25, rag=0.04 * wave(t))
        elif clip == "attack":
            wind = K(t, (0, 0), (0.36, 1), (0.5, 0, "in"))
            hit = K(t, (0.36, 0), (0.5, 1, "in"), (0.68, 1, "out"), (1, 0))
            if view == "back":
                d.root.turn(0, 0, -24 * bump(t, 0.02, 0.98))
            d.body.turn(12 - 26 * wind + 22 * hit, 0, 0).move(0, 0.06 * wind - 0.2 * hit, 0.03 * wind - 0.03 * hit)
            d.head.turn(-8 + 16 * wind - 14 * hit, 10, 0)
            d.jaw.turn(26 * wind)
            for h, k in ((d.handL, 1), (d.handR, -1)):
                h.move(k * 0.12 * wind - k * 0.16 * hit, 0.16 * wind - 0.18 * hit, 0.46 * wind - 0.22 * hit).turn(-50 * wind + 40 * hit)
            d.footL.move(0, -0.2 * hit, 0.08 * bump(t, 0.25, 0.5))
            s.update(wind=t, fly=0.4 * hit)
        elif clip == "special":
            # Digs itself out: one hand, the head, then the rest.
            up = K(t, (0, 0), (0.25, 0.10), (0.85, 1, "back"))
            d.root.move(0, 0, -1.75 * (1 - up))
            shake = math.sin(t * 40) * (1 - up)
            d.body.turn(14, 8 * shake, 14 * shake)
            d.head.turn(-20 * (1 - up), 10, 0)
            reach = K(t, (0, 1), (0.55, 0.9), (0.9, 0))
            d.handR.move(-0.02, 0.18 * reach, 1.35 * reach).turn(-80 * reach)
            d.handL.move(0, 0.1 * reach, 0.75 * reach * K(t, (0.15, 0), (0.4, 1))).turn(-60 * reach)
            s.update(wind=t, fly=0.1)
        elif clip == "death":
            self.fall(d, t, back=False, height=0.26)
            f = K(t, (0, 0), (0.5, 1))
            d.handL.move(0.1 * f, 0.1, 0.3 * f)
            d.handR.move(-0.1 * f, 0.1, 0.25 * f)
            d.head.turn(-24 * f, 20 * f, 0)
            d.eyes.size(1, 1, 1 - 0.8 * f)
            s.update(wind=t, fly=0.4 * bump(t, 0.1, 0.8))
        else:
            d.body.turn(10, 4, -6)
            d.head.turn(-4, 14, 14)
            d.jaw.turn(10)
            d.handR.move(0, -0.02, 0.16)
            s.update(wind=0.1, fly=0.3)

    def cut_at_ground(self, clip):
        """Pictures of this clip show nothing below the ground."""
        return clip == "special"
