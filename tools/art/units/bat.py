# SPDX-License-Identifier: GPL-3.0-or-later
"""Bat: a furry ball with huge ears, fangs and broad wings. Always in the air."""
import math

from rr import geo
from rr.body import K, brows, bump, eyes, wave


class Unit:
    HIT = 4
    CLIPS = {"idle": 6, "walk": 8, "attack": 8, "death": 8}
    TOP = ("body", (0, 0, 0.55))
    TIP = ("body", (0, -0.5, -0.05))
    stride = 0.9
    PORTRAIT = dict(frame=2.7, ground=(0.5, 0.80), elevation=10)

    def build(self, d):
        d.joint("body", "root", (0, 0, 0.62))
        d.joint("eyes", "body", (0, 0, 0))
        d.joint("wings", "body", (0, 0.10, 0.08))
        for s, k in (("L", 1), ("R", -1)):
            d.joint(f"ear{s}", "body", (k * 0.25, 0.0, 0.33))
            d.joint(f"foot{s}", "body", (k * 0.16, -0.04, -0.40))
        fur = "#5f4a86:fur"
        d.part("body", geo.merge([geo.ball(0.46, 0.44, 0.45), geo.ball(0.3, 0.28, 0.2, (0, 0.02, 0.32))], 0.04, 6), fur)
        # Tufts of fur all around make the ball look shaggy.
        for i in range(13):
            a = math.tau * i / 13
            if abs(math.sin(a / 2)) < 0.42:
                continue
            for z, r, w in ((-0.18, 0.43, 0.10), (0.10, 0.45, 0.10)):
                b = a + (0.24 if z > 0 else 0)
                d.part("body", geo.lathe([(w, 0), (w * 0.8, 0.07), (0, 0.2)], 10, 2,
                                         pos=(math.sin(b) * r * 0.93, -math.cos(b) * r * 0.93, z),
                                         rot=(118, 0, math.degrees(b))), fur, 0.012)
        d.part("body", geo.ball(0.33, 0.14, 0.27, (0, -0.35, -0.10)), "#e9d3c4:fur", 0.012)
        # Collar with a medal shows the team from the front, a saddle cloth from behind.
        d.part("body", geo.torus(0.39, 0.085, (0, 0, -0.27), (6, 0, 0)), "team_bright")
        d.part("body", geo.lathe([(0, 0.05), (0.06, 0.04), (0.075, 0), (0, -0.02)], 20, 2, pos=(0, -0.47, -0.31), rot=(80, 0, 0)), "gold", 0.014)
        for s, k in (("L", 1), ("R", -1)):
            out = [(-0.17, 0), (0.17, 0), (0.21, 0.24), (0.10, 0.47), (0.02, 0.60), (-0.12, 0.42), (-0.20, 0.2)]
            d.part(f"ear{s}", geo.plate([(k * x, z) for x, z in out], 0.10, 0.045, smooth=4), fur)
            inn = [(-0.10, 0.06), (0.10, 0.06), (0.125, 0.24), (0.05, 0.40), (0.01, 0.48), (-0.07, 0.36), (-0.12, 0.2)]
            d.part(f"ear{s}", geo.plate([(k * x, z) for x, z in inn], 0.04, 0.018, smooth=4, pos=(0, -0.048, 0)), "#ff9fb0", False)
            d.part(f"foot{s}", geo.merge([geo.ball(0.075, 0.09, 0.07), geo.ball(0.035, 0.07, 0.035, (0.05, -0.08, -0.02)),
                                          geo.ball(0.035, 0.07, 0.035, (-0.05, -0.08, -0.02))], 0.02, 3), "#3c2c5c")
        eyes(d, -0.41, 0.09, 0.16, 0.14, 1.12, look=(-0.0, -0.04), iris="#ffb300:gloss", angle=10, pupil=0.74)
        brows(d, -0.515, 0.25, 0.16, 0.13, 0.05, 24, "#3c2c5c", joint="body")
        d.part("body", geo.ball(0.055, 0.05, 0.045, (0, -0.505, -0.035)), "#ff8ea0", 0.012)
        d.joint("jaw", "body", (0, -0.42, -0.12))
        d.part("jaw", geo.ball(0.15, 0.08, 0.075, (0, -0.045, -0.01)), "mouth", 0.012)
        for k in (1, -1):
            d.part("body", geo.lathe([(0.042, 0), (0.03, 0.07), (0, 0.15)], 10, pos=(k * 0.085, -0.52, -0.09), rot=(180, 0, 0)), "tooth", 0.012)
        # Wings: skin in team colour between dark finger bones.
        for k in (1, -1):
            d.cloth("wings", lambda u, v, d, k=k: self.wing(u, v, d, k), 13, 8, 0.035, "team_bright")
            for v0 in (0.0, 0.36, 0.7):
                d.strand("wings", lambda u, d, k=k, v0=v0: self.bone(u, d, k, v0), [0.05, 0.036, 0.022], "#3c2c5c", n=9, seg=8, outline=0.012)
            d.strand("wings", lambda u, d, k=k: self.wing(u, 0, d, k), [0.06, 0.055, 0.045, 0.028], "#3c2c5c", n=11, seg=8)

    @staticmethod
    def wing(u, v, d, k):
        """u: from the shoulder to the tip, v: from the front edge to the scalloped rear edge."""
        s = d.state
        flap, fold = s.get("flap", 0.0), s.get("fold", 0.0)
        span = 1.14 * (1 - 0.45 * fold)
        bend = math.radians(flap) * (0.55 + 0.75 * u)
        x = 0.30 + span * u * math.cos(bend)
        z = 0.10 + span * u * math.sin(bend) + 0.24 * math.sin(math.pi * min(1, u * 1.15)) * (1 - v)
        scallop = 0.10 * abs(math.sin(u * math.pi * 2.6))
        depth = (0.60 * (1 - 0.62 * u ** 1.6) - scallop * 0.9) * v
        y = 0.02 + 0.10 * u * u - 0.05 * math.sin(math.pi * u) + depth * 0.55 + 0.3 * fold * u
        return (k * x, y, z - depth * 0.80)

    @classmethod
    def bone(cls, u, d, k, v0):
        a = cls.wing(0.42 if v0 else 0.42, 0.0, d, k)
        b = cls.wing(0.60 + 0.40 * (1 - v0) if v0 else 1.0, 0.0 if not v0 else 1.0, d, k)
        lift = 0.03 * math.sin(math.pi * u)
        return (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - lift, a[2] + (b[2] - a[2]) * u + lift)

    def fly(self, d, t, power=1.0, beats=1):
        c = math.cos(math.tau * t * beats)
        flap = 8 + 40 * power * c
        d.state.update(flap=flap)
        d.body.move(0, 0, -0.075 * power * math.sin(math.tau * t * beats))
        d.body.squash(1 + 0.05 * power * math.sin(math.tau * t * beats + 0.6))
        for k, e in ((1, d.earL), (-1, d.earR)):
            e.turn(-8 * power * math.sin(math.tau * t * beats + 0.9), k * 16, -k * 14)
        for f in (d.footL, d.footR):
            f.turn(14 * math.sin(math.tau * t * beats))

    def pose(self, d, clip, t, view):
        if clip == "idle":
            self.fly(d, t, 0.8)
            if 0.62 < t < 0.72:
                d.eyes.size(1, 1, 0.14)
        elif clip == "walk":
            self.fly(d, t, 1.05)
            d.body.turn(5 if view == "front" else 17)
        elif clip == "attack":
            wind = K(t, (0, 0), (0.36, 1), (0.5, 0, "in"))
            hit = K(t, (0.36, 0), (0.5, 1, "in"), (0.7, 0.6), (1, 0))
            self.fly(d, 0, 0)
            d.state.update(flap=K(t, (0, 25), (0.36, 74), (0.5, -34, "in"), (0.72, 20), (1, 56)))
            d.body.move(0, 0.20 * wind - 0.55 * hit, 0.26 * wind - 0.20 * hit)
            d.body.turn(-22 * wind + (18 if view == "front" else 34) * hit).squash(1 + 0.10 * wind - 0.10 * hit)
            d.jaw.size(1, 1, 1 + 1.4 * K(t, (0.2, 0), (0.5, 1), (0.6, 0.0), (1, 0))).move(0, 0, -0.05 * bump(t, 0.2, 0.52))
            for e in (d.earL, d.earR):
                e.turn(-30 * hit + 14 * wind)
        elif clip == "death":
            self.fly(d, 0, 0)
            f = K(t, (0, 0), (0.6, 1))
            d.state.update(flap=K(t, (0, 40), (0.2, 80), (0.55, 64), (0.72, -4), (1, 4)), fold=0.12 * f)
            z = K(t, (0, 0), (0.18, 0.12, "out"), (0.62, -0.32, "in"), (0.76, -0.22, "out"), (0.9, -0.32, "in"))
            # It drops on its nose with spread wings: from below only the collar would show.
            r = K(t, (0, 0), (0.62, 1, "in"))
            d.body.move(0, 0, z).turn(58 * r, -14 * r, 10 * r)
            d.eyes.size(1, 1, 1 - 0.86 * K(t, (0, 0), (0.1, 1)))
            for e in (d.earL, d.earR):
                e.turn(-20 * f)
        else:
            self.fly(d, 0, 0)
            d.state.update(flap=38)
            d.body.turn(0, 5, 4)
            d.jaw.size(1, 1, 1.5).move(0, 0, -0.02)
