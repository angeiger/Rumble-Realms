# SPDX-License-Identifier: GPL-3.0-or-later
"""Stone golem: massive boulders, moss, glowing cracks and gigantic fists."""
import math

from rr import geo
from rr.body import K, bump, wave


class Unit:
    HIT = 4
    CELLS = 0.60
    TOP = ("body", (0, 0, 0.92))
    TIP = ("handR", (0, -0.3, -0.1))
    PORTRAIT = dict(frame=2.7, ground=(0.5, 0.86))
    STONE, DARK, LIGHT = "#8b92a6:stone", "#656c84:stone", "#a4abbc:stone"

    def build(self, d):
        d.joint("body", "root", (0, 0, 0.62))
        d.joint("head", "body", (0, -0.22, 0.50))
        d.joint("eyes", "head", (0, 0, 0.02))
        for s, k in (("L", 1), ("R", -1)):
            d.joint(f"arm{s}", "body", (k * 0.56, -0.05, 0.34))
            d.joint(f"hand{s}", "body", (k * 0.72, -0.22, -0.26))
            d.joint(f"foot{s}", "root", (k * 0.27, 0, 0))
        # Torso: one big boulder, wide at the shoulders.
        d.part("body", geo.boulder(0.56, 3, (0, 0, 0.18), (1.10, 0.86, 0.84)), self.STONE)
        d.part("body", geo.boulder(0.36, 5, (0, 0.02, -0.20), (1.05, 0.90, 0.72)), self.DARK)
        # Back boulder with crystals in team colour; a band of cloth would look wrong on stone.
        d.part("body", geo.boulder(0.42, 8, (0, 0.28, 0.36), (1.12, 0.72, 0.80)), self.DARK)
        for x, y, z, r, h, a, b in ((0, 0.40, 0.50, 0.23, 0.74, -26, 0), (0.29, 0.34, 0.44, 0.17, 0.58, -22, 30), (-0.29, 0.34, 0.44, 0.17, 0.60, -22, -30),
                                    (0.18, 0.50, 0.22, 0.15, 0.42, -66, 14), (-0.19, 0.50, 0.24, 0.15, 0.44, -64, -16), (0.0, 0.46, 0.02, 0.15, 0.40, -84, 0),
                                    (0.54, 0.02, 0.48, 0.13, 0.36, 0, 42), (-0.54, 0.02, 0.48, 0.13, 0.36, 0, -42)):
            d.part("body", geo.crystal(r, h, (x, y, z), (a, b, 0)), "team_bright", 0.02)
        # Glowing rune in the chest and cracks running from it.
        d.part("body", geo.crystal(0.12, 0.20, (0, -0.47, 0.16), (90, 0, 0)), "team_glow", 0.02)
        for pts in (((0.10, 0.20), (0.22, 0.28), (0.27, 0.40)), ((-0.10, 0.12), (-0.24, 0.10), (-0.32, -0.02)), ((0.05, 0.04), (0.09, -0.08), (0.20, -0.14))):
            d.part("body", geo.tube([(x, -0.475 + 0.42 * x * x + 0.10 * abs(z - 0.16), z) for x, z in pts], [0.022, 0.028, 0.012]), "team_glow", False)
        # Moss on the shoulders.
        for x, y, z, r in ((0.40, -0.05, 0.56, 0.19), (-0.42, 0.02, 0.55, 0.17), (0.10, 0.05, 0.68, 0.15), (-0.16, -0.18, 0.60, 0.13)):
            d.part("body", geo.merge([geo.ball(r, r, r * 0.42, (x, y, z)), geo.ball(r * 0.6, r * 0.6, r * 0.4, (x + r * 0.7, y - r * 0.4, z - 0.05)),
                                      geo.ball(r * 0.5, r * 0.6, r * 0.4, (x - r * 0.6, y - r * 0.6, z - 0.04))], 0.03, 3), "#6fae3c:fur", 0.016)
        self.make_head(d)
        for s, k in (("L", 1), ("R", -1)):
            d.part(f"arm{s}", geo.boulder(0.25, 11 + k, (0, 0, 0), (1, 1, 0.95)), self.STONE)
            d.limb("body", f"hand{s}", [0.13, 0.15, 0.16], self.DARK, (k * 0.60, -0.05, 0.26), (0, 0.04, 0.12), bend=(k * 0.10, 0.10, 0), space="body")
            d.part(f"hand{s}", geo.boulder(0.31, 21 + k, (0, 0, 0), (0.96, 1.05, 0.92)), self.LIGHT)
            for i in range(3):  # knuckles
                d.part(f"hand{s}", geo.boulder(0.115, 30 + i, ((i - 1) * 0.175, -0.24, -0.02), (0.9, 0.9, 1.1)), self.STONE, 0.018)
            d.part(f"hand{s}", geo.torus(0.30, 0.075, (0, 0.11, 0.09), (62, 0, k * 10)), "team", 0.016)
            d.part(f"foot{s}", geo.boulder(0.24, 41 + k, (0, -0.04, 0.16), (1.0, 1.2, 0.72)), self.LIGHT)
            d.limb("body", f"foot{s}", [0.18, 0.17], self.DARK, (k * 0.24, 0.02, -0.24), (0, 0.02, 0.22), space="body")

    def make_head(self, d):
        d.part("head", geo.boulder(0.33, 51, (0, 0, 0.06), (1.05, 0.95, 0.86)), self.LIGHT)
        d.part("head", geo.box(0.56, 0.22, 0.13, 0.05, (0, -0.22, 0.165), (-8, 0, 0)), self.STONE)  # heavy brow
        d.part("head", geo.box(0.40, 0.18, 0.13, 0.05, (0, -0.225, -0.14), (6, 0, 0)), self.STONE)  # jaw
        d.part("head", geo.box(0.44, 0.10, 0.17, 0.04, (0, -0.225, 0.03)), "black", False)
        for k in (1, -1):
            d.part("eyes", geo.ball(0.075, 0.05, 0.065, (k * 0.125, -0.285, 0.01), (0, -k * 14, 0)), "#ffe45c:glow:2.0", False)
        d.part("head", geo.merge([geo.ball(0.17, 0.16, 0.08, (0.04, 0, 0.33)), geo.ball(0.09, 0.09, 0.06, (-0.12, -0.05, 0.31))], 0.03, 3), "#6fae3c:fur", 0.016)

    def pose(self, d, clip, t, view):
        L, R = (0.72, -0.22, -0.26), (-0.72, -0.22, -0.26)
        if clip == "idle":
            b = wave(t)
            d.body.move(0, 0, 0.018 * b)
            d.head.move(0, 0, 0.012 * wave(t, 0.1)).turn(0, 0, 5 * b)
            d.handL.move(0, 0, 0.025 * wave(t, 0.15))
            d.handR.move(0, 0, 0.025 * wave(t, 0.2))
            if 0.55 < t < 0.72:
                d.eyes.size(1, 1, 0.2)
        elif clip == "walk":
            self.stomp(d, t)
        elif clip == "attack":
            self.smash(d, t, view, L, R)
        elif clip == "death":
            self.crumble(d, t)
        else:
            d.body.turn(4, 0, -6)
            d.head.turn(0, 0, 12)
            d.handR.put(-0.66, -0.50, 0.08)
            d.handL.put(0.74, -0.30, -0.22)
            d.footL.move(0.03, -0.12)

    def stomp(self, d, t):
        """Slow and heavy: the body sinks with every step, the fists swing against the feet."""
        a = math.tau * t
        for f, ph in ((d.footL, 0.0), (d.footR, 0.5)):
            q = (t + ph) % 1
            y = 0.24 * math.cos(math.tau * q)
            up = max(0.0, -math.sin(math.tau * q))
            f.move(0, -y, 0.20 * up).turn(-14 * up)
        land = abs(math.cos(a)) ** 3
        d.body.move(0.07 * math.sin(a), 0, 0.05 - 0.09 * land).turn(6, 6 * math.sin(a), 7 * math.cos(a))
        d.head.turn(-3, -4 * math.sin(a), -5 * math.cos(a)).move(0, 0, -0.02 * land)
        d.handL.move(0, 0.20 * math.cos(a), 0.05 * math.sin(a))
        d.handR.move(0, -0.20 * math.cos(a), -0.05 * math.sin(a))

    def smash(self, d, t, view, L, R):
        """Both fists high over the head, a moment of held breath, then down into the ground."""
        if view == "back":
            d.root.turn(0, 0, -30 * bump(t, 0.02, 0.98))
        up = K(t, (0, 0), (0.3, 0.94, "out"), (0.38, 1), (0.5, 0, "in"))
        hit = K(t, (0.38, 0), (0.5, 1, "in"), (0.72, 1), (1, 0))
        d.body.turn(-16 * up + 26 * hit).move(0, 0.10 * up - 0.10 * hit, 0.07 * up - 0.13 * hit)
        d.head.turn(-4 * up - 8 * hit)
        d.footL.move(0, -0.12 * hit)
        for h, r, k in ((d.handL, L, 1), (d.handR, R, -1)):
            h.put(*K(t, (0, r), (0.3, (k * 0.42, 0.02, 1.04), "out"), (0.38, (k * 0.38, 0.06, 1.08)), (0.5, (k * 0.34, -0.80, -0.06), "in"), (0.72, (k * 0.34, -0.78, -0.06)), (1, r)))
        for a, k in ((d.armL, 1), (d.armR, -1)):
            a.move(-k * 0.05 * up, 0, 0.12 * up - 0.03 * hit)

    def crumble(self, d, t):
        """The magic goes out: every boulder drops for itself and rolls a bit."""
        def drop(j, dx, dy, z0, z1, start, spin):
            k = K(t, (start, 0), (start + 0.38, 1, "in"), (start + 0.5, 0.90, "out"), (start + 0.62, 1, "in"))
            s = K(t, (start, 0), (1, 1, "out"))
            j.move(dx * s, dy * s, (z1 - z0) * k).turn(spin * s, spin * 0.5 * s, 0)

        d.eyes.size(1, 1, max(0.02, 1 - 3 * t))
        drop(d.body, 0, 0.05, 0.62, 0.42, 0.10, -16)
        drop(d.head, 0.10, -0.38, 0.50, -0.20, 0.14, 50)
        drop(d.handL, 0.22, -0.10, -0.26, -0.12, 0.05, 40)
        drop(d.handR, -0.20, -0.16, -0.26, -0.12, 0.0, 60)
        drop(d.armL, 0.18, -0.10, 0.34, -0.12, 0.12, 50)
        drop(d.armR, -0.16, -0.05, 0.34, -0.12, 0.08, -40)
        d.footL.move(0.12 * t, -0.08 * t).turn(0, 12 * t)
        d.footR.move(-0.12 * t, 0.02 * t).turn(0, -14 * t)
