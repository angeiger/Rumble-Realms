# SPDX-License-Identifier: GPL-3.0-or-later
"""Dragon whelp: a clumsy little dragon with paws too big, wings too small and a round belly."""
import math

from rr import geo
from rr.body import K, bump, eyes, wave


class Unit:
    HIT = 4
    stride = 0.9
    CELLS = 0.8
    TOP = ("head", (0, 0, 0.60))
    TIP = ("head", (0, -0.62, 0.10))
    PORTRAIT = dict(frame=2.5, ground=(0.5, 0.86))
    SKIN, BELLY, HORN = "#4fae7e:skin", "#ffe2a4:skin", "#fff0c8:bone"

    def build(self, d):
        d.joint("body", "root", (0, 0, 0.62))
        d.joint("head", "body", (0, -0.14, 0.36))
        d.joint("eyes", "head", (0, 0, 0))
        d.joint("jaw", "head", (0, -0.20, 0.04))
        d.joint("cheeks", "head", (0, -0.20, 0.10))
        for s, k in (("L", 1), ("R", -1)):
            d.joint(f"hand{s}", "body", (k * 0.34, -0.32, 0.02))
            d.joint(f"foot{s}", "body", (k * 0.25, -0.10, -0.40))
        d.part("body", geo.merge([geo.ball(0.38, 0.36, 0.40, (0, 0, 0)), geo.ball(0.26, 0.26, 0.26, (0, -0.05, 0.28))], 0.035, 6), self.SKIN)
        d.part("body", geo.ball(0.29, 0.17, 0.33, (0, -0.235, -0.02), (-6, 0, 0)), self.BELLY, 0.014)
        for z in (-0.18, -0.06, 0.06):
            w = 0.21 - 0.5 * abs(z + 0.04)
            d.part("body", geo.tube([(-w, -0.355, z), (0, -0.415, z - 0.015), (w, -0.355, z)], [0.012], smooth=4), "#d9a864:skin", False)
        # Tail and the row of spikes along the back carry the team colour.
        d.strand("body", self.tail, [0.23, 0.19, 0.14, 0.09, 0.055], self.SKIN, n=13)
        for i in range(6):
            d.joint(f"spike{i}", "body", (0, 0, 0))
            size = (0.10, 0.12, 0.12, 0.105, 0.09, 0.075)[i]
            d.part(f"spike{i}", geo.plate([(-size, 0), (size, 0), (size * 0.75, size * 1.4), (size * 0.1, size * 2.4), (-size * 0.7, size * 1.1)], 0.075, 0.03, smooth=2, rot=(0, 0, 90)), "team")
        d.joint("dart", "body", (0, 0, 0))
        d.part("dart", geo.plate([(0, -0.05), (0.17, 0.06), (0.13, 0.17), (0, 0.33), (-0.13, 0.17), (-0.17, 0.06)], 0.07, 0.03, smooth=2), "team")
        # A bandana around the neck: seen from the front.
        d.part("body", geo.torus(0.27, 0.07, (0, -0.07, 0.31), (12, 0, 0)), "team")
        d.cloth("body", lambda u, v, d: ((v - 0.5) * 0.40 * (1 - u), -0.37 - 0.035 * math.sin(math.pi * v) - 0.02 * u, 0.29 - 0.23 * u), 6, 7, 0.04, "team")
        for s, k in (("L", 1), ("R", -1)):
            d.limb("body", f"hand{s}", [0.09, 0.085, 0.09], self.SKIN, (k * 0.25, -0.16, 0.15), (0, 0.03, 0.03), bend=(k * 0.07, 0, -0.04), space="body")
            d.part(f"hand{s}", geo.ball(0.115, 0.125, 0.10), self.SKIN)
            d.limb("body", f"foot{s}", [0.15, 0.13], self.SKIN, (k * 0.20, -0.04, -0.20), (0, 0.04, 0.04), space="body")
            d.part(f"foot{s}", geo.ball(0.165, 0.23, 0.12, (0, -0.07, 0)), self.SKIN)
            for i in (-1, 0, 1):
                d.part(f"foot{s}", geo.lathe([(0.042, 0), (0.03, 0.05), (0, 0.105)], 8, 1, pos=(i * 0.085, -0.255 + 0.02 * abs(i), -0.02), rot=(96, 0, 0)), self.HORN, 0.012)
                d.part(f"hand{s}", geo.lathe([(0.028, 0), (0.02, 0.035), (0, 0.07)], 8, 1, pos=(i * 0.055, -0.105, -0.02), rot=(96, 0, 0)), self.HORN, 0.010)
        self.make_head(d)
        for k in (1, -1):
            d.cloth("body", lambda u, v, d, k=k: self.wing(u, v, d, k), 11, 8, 0.035, "team_bright")
            for v0 in (0.0, 0.5):
                d.strand("body", lambda u, d, k=k, v0=v0: self.wing(u, v0, d, k, 0.012), [0.055, 0.045, 0.024], self.SKIN, n=8, seg=9)

    def make_head(self, d):
        d.part("head", geo.merge([geo.ball(0.40, 0.36, 0.34, (0, 0, 0.24)), geo.ball(0.27, 0.27, 0.18, (0, -0.28, 0.155))], 0.035, 7), self.SKIN)
        d.part("jaw", geo.merge([geo.ball(0.235, 0.24, 0.085, (0, -0.09, -0.015))], 0.03, 3), self.BELLY)
        d.part("jaw", geo.ball(0.195, 0.20, 0.05, (0, -0.09, 0.05)), "mouth", False)
        eyes(d, -0.285, 0.33, 0.165, 0.125, 1.25, look=(0, 0), iris="#e0622a:gloss", angle=4)
        for k in (1, -1):
            d.part("cheeks", geo.ball(0.13, 0.12, 0.11, (k * 0.19, -0.02, 0.0)), self.SKIN)
            d.part("head", geo.ball(0.03, 0.02, 0.022, (k * 0.085, -0.535, 0.215)), "dark", False)
            d.part("head", geo.tube([(k * 0.20, 0.10, 0.48), (k * 0.29, 0.20, 0.62), (k * 0.28, 0.30, 0.76)], [0.075, 0.058, 0.012]), self.HORN)
            d.part("head", geo.plate([(0, -0.10), (k * 0.26, 0.02), (k * 0.34, 0.16), (k * 0.17, 0.12), (0, 0.10)], 0.05, 0.02, smooth=3, pos=(k * 0.35, 0.10, 0.22), rot=(0, 0, k * 26)), "team", 0.018)
            d.part("head", geo.lathe([(0.032, 0), (0.024, 0.04), (0, 0.09)], 8, 1, pos=(k * 0.13, -0.475, 0.07), rot=(180, 0, 0)), "tooth", 0.010)
        d.joint("puff", "head", (0, -0.62, 0.07))
        d.part("puff", geo.ball(0.10), "#fff0a0:glow:2.0", False)
        d.part("puff", geo.merge([geo.ball(0.13), geo.lathe([(0.12, 0), (0.09, 0.14), (0, 0.32)], 12, 2, rot=(90, 0, 0)), geo.lathe([(0.08, 0), (0.05, 0.12), (0, 0.24)], 10, 2, rot=(60, 20, 0)),
                                  geo.lathe([(0.08, 0), (0.05, 0.12), (0, 0.24)], 10, 2, rot=(60, -20, 0))], 0.025, 3), "#ff8a1c:glow:1.4", 0.016)

    @staticmethod
    def tail(u, d):
        s = d.state
        sway, up = s.get("sway", 0.0), s.get("tail", 0.0)
        return ((0.16 * u + sway * u) * math.sin(1.2 + 1.6 * u), 0.22 + 0.62 * u, -0.22 - 0.20 * math.sin(math.pi * 0.72 * u) + (0.30 + up) * u * u)

    def spikes(self, d):
        """Spikes sit on the spine and follow the tail."""
        spine = [((0, 0.33, 0.24), 10), ((0, 0.385, 0.04), 40)]
        for i in range(2):
            (x, y, z), a = spine[i]
            d.joints[f"spike{i}"].put(x, y, z).turn(-70 + a * 0.3, 0, 0)
        for i in range(2, 6):
            u = 0.14 + 0.17 * (i - 1)
            p, q = self.tail(u, d), self.tail(u + 0.04, d)
            r = 0.21 - 0.15 * u
            tilt = math.degrees(math.atan2(q[2] - p[2], q[1] - p[1]))
            d.joints[f"spike{i}"].put(p[0], p[1] - r * 0.3 * math.sin(math.radians(tilt)), p[2] + r * 0.72).turn(tilt - 14, 0, 0)
        p, q = self.tail(1.0, d), self.tail(0.94, d)
        tilt = math.degrees(math.atan2(p[2] - q[2], p[1] - q[1]))
        d.dart.put(*p).turn(tilt - 90, 0, 0)

    @staticmethod
    def wing(u, v, d, k, out=0.0):
        s = d.state
        a = math.radians(s.get("flap", 0.0)) * (0.6 + 0.6 * u)
        span = 0.72
        lift = 0.34 * math.sin(math.pi * 0.62 * u)
        x = 0.20 + span * u * math.cos(a)
        z = 0.20 + span * u * math.sin(a) + lift * (1 - v)
        scallop = 0.09 * abs(math.sin(u * math.pi * 2)) * v
        y = 0.26 + 0.10 * u + v * (0.10 + 0.05 * u)
        return (k * x, y - out, z - v * (0.40 * (1 - 0.55 * u)) + scallop)

    def pose(self, d, clip, t, view):
        s = d.state
        if clip != "attack" and not (clip == "portrait"):
            d.puff.size(0.001)
        if clip in ("idle", "walk"):
            # Flutters hard to stay up; the heavy belly sags after every beat.
            n = 1 if clip == "idle" else 2
            flap = wave(n * t)
            s.update(flap=8 + 40 * flap, sway=0.10 * wave(t), tail=0.05 * wave(t, 0.2))
            d.body.move(0, 0, -0.075 * wave(n * t, 0.12))
            d.head.move(0, 0, 0.015 * wave(n * t, 0.3))
            d.footL.move(0, 0.03 * wave(t), 0.03 * wave(n * t, 0.3)).turn(16)
            d.footR.move(0, -0.03 * wave(t), 0.03 * wave(n * t, 0.35)).turn(16)
            if clip == "walk":
                d.body.turn(14, 4 * wave(t), 0)
                d.head.turn(-12, 0, 0)
                d.footL.move(0, 0.12, 0)
                d.footR.move(0, 0.12, 0)
                d.handL.move(0.03, 0.05 * wave(t), 0.03)
                d.handR.move(-0.03, -0.05 * wave(t), 0.03)
            elif 0.55 < t < 0.72:
                d.eyes.size(1, 1, 0.14)
        elif clip == "attack":
            if view == "back":
                d.root.turn(0, 0, -36 * bump(t, 0.02, 0.98))
            load = K(t, (0, 0), (0.36, 1), (0.5, 0, "in"))
            hit = K(t, (0.4, 0), (0.5, 1, "in"), (0.78, 1), (1, 0))
            d.body.turn(-12 * load + 12 * hit).move(0, 0.10 * load - 0.10 * hit, 0.04 * load)
            d.head.turn(-16 * load + 8 * hit).move(0, 0.06 * load - 0.10 * hit, 0.02 * load)
            d.cheeks.size(1 + 0.75 * load, None, 1 + 0.55 * load).move(0, -0.03 * load, 0)
            d.jaw.turn(-26 * hit)
            d.eyes.size(1 + 0.08 * load, 1, 1 - 0.55 * load - 0.35 * hit)
            d.puff.size(max(0.001, hit)) if t >= 0.45 else d.puff.size(0.001)
            d.handL.move(0.04, 0.05 * load - 0.03 * hit, 0.10 * load)
            d.handR.move(-0.04, 0.05 * load - 0.03 * hit, 0.10 * load)
            d.footL.move(0, 0.05, 0).turn(20)
            d.footR.move(0, 0.05, 0).turn(20)
            s.update(flap=10 + 34 * wave(2 * t) * (1 - 0.6 * hit), sway=0.08 * wave(t), tail=0.12 * load - 0.05 * hit)
        elif clip == "death":
            f = K(t, (0.05, 0), (0.5, 1, "in"), (0.64, 0.88, "out"), (0.78, 1, "in"))
            d.body.put(0, 0, 0.62 + 0.10 * bump(t, 0, 0.3) - 0.30 * f).turn(-70 * f, 12 * f, 40 * f)
            d.head.turn(-10 * f, 12 * f)
            d.handL.move(0.12 * f, 0, 0.10 * f)
            d.handR.move(-0.12 * f, 0, 0.10 * f)
            d.eyes.size(1, 1, 1 - 0.88 * f)
            d.jaw.turn(-14 * f)
            s.update(flap=30 * (1 - f) * wave(3 * t) - 16 * f, tail=-0.10 * f, sway=0.1 * f)
        else:
            d.puff.size(0.6)
            d.jaw.turn(-22)
            d.head.turn(-5, 5, 10)
            d.handR.move(-0.06, -0.04, 0.22)
            s.update(flap=26, sway=0.1)
        self.spikes(d)
