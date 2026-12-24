# SPDX-License-Identifier: GPL-3.0-or-later
"""Bombardier beetle: an armoured beetle with a gleaming shell and a mortar on its back."""
import math

from rr import geo
from rr.body import K, bump, eyes, wave


class Unit:
    HIT = 4
    CELLS = 0.55
    TOP = ("body", (0, 0, 0.86))
    TIP = ("gun", (0, 0, 0.62))
    PORTRAIT = dict(frame=2.5, ground=(0.5, 0.82))
    SHELL, LIMB = "#2f7a63:chitin", "#33264a:chitin"

    def build(self, d):
        d.joint("body", "root", (0, 0, 0.42))
        d.joint("head", "body", (0, -0.52, 0.02))
        d.joint("eyes", "head", (0, 0, 0))
        d.joint("gun", "body", (0, 0.10, 0.40))
        d.part("body", geo.ball(0.50, 0.62, 0.27, (0, 0.04, -0.02)), self.LIMB)
        # Two wing cases, each a quarter of an egg, with a broad painted badge in team colour.
        for k in (1, -1):
            d.part("body", geo.sheet(lambda u, v, k=k: self.case(u, v, k), 15, 13, 0.06), "team_metal")
            d.part("body", geo.sheet(lambda u, v, k=k: self.case(0.30 + 0.22 * u, 0.04 + 0.9 * v, k, 0.03), 5, 11, 0.025), "gold", 0.012)
            for u, v, r in ((0.68, 0.45, 0.085), (0.82, 0.75, 0.05), (0.62, 0.86, 0.05), (0.16, 0.6, 0.06)):
                x, y, z = self.case(u, v, k, 0.025)
                d.part("body", geo.ball(r, r, 0.03, (x, y, z), (-50 * (u - 0.5), k * 60 * v, 0)), "team_light", 0.010)
        d.part("body", geo.merge([geo.ball(0.40, 0.22, 0.27, (0, -0.42, 0.08)), geo.ball(0.30, 0.12, 0.16, (0, -0.28, 0.20))], 0.035, 4), self.SHELL)
        self.make_head(d)
        self.mortar(d)
        for i, (y, out) in enumerate(((-0.34, 0.62), (0.02, 0.74), (0.38, 0.66))):
            for s, k in (("L", 1), ("R", -1)):
                d.joint(f"leg{s}{i}", "root", (k * out, y * 1.45, 0.0))
                d.limb("body", f"leg{s}{i}", [0.085, 0.075, 0.05], self.LIMB, (k * 0.36, y, -0.04), (0, 0, 0.06), bend=(k * 0.10, 0, 0.24), space="body")
                d.part(f"leg{s}{i}", geo.ball(0.085, 0.10, 0.06, (0, -0.02, 0.05)), self.LIMB)

    @staticmethod
    def case(u, v, k, out=0.0):
        """u from the neck to the tail, v from the middle seam to the side."""
        th = 0.10 + (math.pi - 0.22) * u
        phi = 0.05 + 1.50 * v
        r = math.sin(th) ** 0.75
        rx, ry, rz = 0.57 + out, 0.70 + out, 0.45 + out
        return (k * (rx * r * math.sin(phi) + 0.012), 0.10 - ry * math.cos(th), 0.02 + rz * r * math.cos(phi))

    def make_head(self, d):
        d.part("head", geo.merge([geo.ball(0.31, 0.26, 0.25, (0, -0.05, 0.02)), geo.ball(0.22, 0.14, 0.13, (0, -0.22, -0.06))], 0.03, 6), self.LIMB)
        eyes(d, -0.245, 0.09, 0.165, 0.125, 1.15, look=(0, 0), iris="#ffb300:gloss", angle=12)
        for k in (1, -1):
            d.part("head", geo.tube([(k * 0.13, -0.28, -0.10), (k * 0.24, -0.40, -0.12), (k * 0.17, -0.55, -0.11), (k * 0.05, -0.58, -0.10)], [0.06, 0.062, 0.045, 0.012]), "#ffd9a0:bone")
            d.strand("head", lambda u, d, k=k: (k * (0.12 + 0.30 * u), -0.12 - 0.22 * u + 0.04 * d.state.get("feel", 0.0) * u, 0.24 + 0.34 * math.sin(1.9 * u) + 0.05 * k * d.state.get("feel", 0.0) * u),
                     [0.034, 0.03, 0.028], self.LIMB, n=9, seg=8)
            d.joint(f"tip{k}", "head", (k * 0.42, -0.34, 0.56))
            d.part(f"tip{k}", geo.ball(0.06), "team_light", 0.014)
        d.part("head", geo.tube([(-0.09, -0.34, -0.03), (0, -0.36, -0.045), (0.09, -0.34, -0.03)], [0.016], smooth=4), "mouth", False)

    def mortar(self, d):
        """Short fat barrel; it leans forward and points over the head."""
        d.part("body", geo.lathe([(0.27, 0.36), (0.28, 0.44), (0.20, 0.50), (0, 0.50)], 26, pos=(0, 0.12, 0)), "leather_dark")
        d.part("gun", geo.lathe([(0.19, -0.02), (0.235, 0.10), (0.20, 0.34), (0.19, 0.50), (0.25, 0.54), (0.25, 0.64), (0.175, 0.65), (0.15, 0.42), (0, 0.40)], 30), "bronze")
        d.part("gun", geo.lathe([(0.205, 0.22), (0.245, 0.225), (0.24, 0.30), (0.20, 0.305)], 28), "team")
        d.part("gun", geo.ball(0.15, 0.15, 0.06, (0, 0, 0.45)), "#ff8a1c:glow:0.9", False)
        for k in (1, -1):
            d.part("gun", geo.tube([(k * 0.21, 0, 0.10), (k * 0.33, 0, 0.04), (k * 0.36, 0, -0.10)], [0.045]), "iron", 0.014)

    def legs(self, d, t, step=0.17, lift=0.13):
        """Tripod gait: front and rear leg of one side with the middle leg of the other."""
        for i in range(3):
            for s, k in (("L", 0), ("R", 1)):
                q = (t + 0.5 * ((i + k) % 2)) % 1
                j = d.joints[f"leg{s}{i}"]
                if q < 0.5:
                    j.move(0, step * (q / 0.5 - 0.5) * 2 - 0.0, 0)
                else:
                    u = (q - 0.5) / 0.5
                    j.move(0, step * (0.5 - u) * 2, lift * math.sin(math.pi * u))

    def feel(self, d, x):
        d.state.update(feel=x)
        for k in (1, -1):
            d.joints[f"tip{k}"].move(0, 0.04 * x, 0.05 * k * x)

    def pose(self, d, clip, t, view):
        aim = 30
        d.gun.turn(aim)
        if clip == "idle":
            d.body.move(0, 0, 0.018 * wave(t))
            d.head.turn(3 * wave(t, 0.1), 0, 6 * wave(t))
            self.feel(d, wave(2 * t))
            if 0.5 < t < 0.67:
                d.eyes.size(1, 1, 0.14)
        elif clip == "walk":
            self.legs(d, t)
            d.body.move(0, 0, 0.025 * wave(2 * t)).turn(2 * wave(2 * t), 3 * wave(t), 3 * wave(t, 0.25))
            d.head.turn(0, 0, -4 * wave(t, 0.25))
            self.feel(d, wave(2 * t, 0.2))
        elif clip == "attack":
            if view == "back":
                d.root.turn(0, 0, -24 * bump(t, 0.02, 0.98))
            brace = K(t, (0, 0), (0.36, 1), (0.8, 0.8), (1, 0))
            kick = K(t, (0.47, 0), (0.52, 1, "lin"), (0.74, 0.12, "out"), (1, 0))
            d.body.move(0, 0.04 * brace + 0.30 * kick, -0.15 * brace + 0.10 * kick).turn(9 * brace - 27 * kick)
            d.head.move(0, 0.04 * brace, 0.03 * brace).turn(-9 * brace + 20 * kick)
            d.gun.turn(-12 * brace).move(0, 0.10 * kick, -0.13 * kick)
            d.gun.size(1 + 0.10 * bump(t, 0.25, 0.5) + 0.16 * kick, None, 1 - 0.14 * bump(t, 0.25, 0.5) - 0.26 * kick)
            d.eyes.size(1, 1, 0.55 if 0.2 < t < 0.7 else 1)
            for i in range(3):
                for s, k in (("L", 1), ("R", -1)):
                    d.joints[f"leg{s}{i}"].move(k * 0.07 * brace, 0.03 * (i - 1) * brace)
            self.feel(d, -1.5 * kick)
        elif clip == "death":
            # Rolls onto its back, the legs twitch once and fold.
            f = K(t, (0.05, 0), (0.55, 1, "in"), (0.7, 0.92, "out"), (0.84, 1))
            d.root.turn(0, 168 * f, 0).move(0, 0, 0.35 * bump(t, 0.0, 0.6) + 0.80 * f)
            fold = K(t, (0.5, 0), (0.95, 1))
            for i in range(3):
                for s, k in (("L", 1), ("R", -1)):
                    d.joints[f"leg{s}{i}"].move(-k * 0.34 * fold, 0, 0.12 * fold + 0.05 * wave(4 * t, 0.2 * i) * (t < 0.8))
            d.gun.size(max(0.05, 1 - 0.55 * f))
            d.eyes.size(1, 1, 1 - 0.86 * f)
            self.feel(d, 2 * f)
        else:
            d.body.turn(-3, 0, -6)
            d.head.turn(-4, 4, 12)
            self.feel(d, 0.6)
            d.legR0.move(0.02, -0.16, 0.14)
