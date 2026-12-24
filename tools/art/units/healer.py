# SPDX-License-Identifier: GPL-3.0-or-later
"""Healer: a plump monk in a wide robe with a staff that carries a glowing blossom."""
import math

from rr import geo
from rr.body import Biped, K, brows, bump, wave


def blossom(r, petals=6, thick=0.05):
    """Flower in the XZ plane, looking at -Y."""
    return geo.join(*[geo.ball(r * 0.42, thick, r * 0.56, (math.sin(a) * r * 0.62, 0, math.cos(a) * r * 0.62), (0, math.degrees(a), 0))
                      for a in [math.tau * i / petals for i in range(petals)]])


class Unit(Biped):
    hip = 0.36
    neck = 0.66
    shoulder = (0.33, -0.02, 0.48)
    hand = (0.52, -0.30, 0.34)
    stance = 0.17
    stride, lift, bob, lean, swing = 0.50, 0.16, 0.05, 4, 0.12
    CELLS = 0.50
    HIT = 4
    TIP = ("staff", (0, 0, 1.0))

    def build(self, d):
        self.joints(d)
        d.joint("staff", "handR", (0, -0.03, 0))
        d.joint("flower", "staff", (0, 0, 1.02))
        self.feet(d, "leather", (0.14, 0.22, 0.10))
        d.loft("body", self.robe, 12, 36, "#fbeccb")
        d.loft("body", self.trim, 4, 36, "gold", 0.014)
        # Scapular in team colour, front and back, with the blossom sign.
        d.cloth("body", lambda u, v, d: self.panel(u, v, d, -1), 11, 7, 0.05, "team")
        d.cloth("body", lambda u, v, d: self.panel(u, v, d, 1), 11, 9, 0.05, "team")
        d.part("body", geo.tube([(math.sin(a) * 0.435, -math.cos(a) * 0.40, 0.17) for a in [math.tau * i / 24 for i in range(25)]], [0.045], smooth=1), "leather")
        d.part("body", geo.ball(0.06, pos=(0.10, -0.43, 0.16)), "leather", 0.014)
        for x, z in ((0.07, 0.05), (0.15, 0.04)):
            d.part("body", geo.tube([(0.10, -0.44, 0.16), (x, -0.47, z + 0.04), (x, -0.475, z - 0.08)], [0.024]), "leather", 0.012)
        d.part("body", geo.place(blossom(0.20, 6, 0.03), (0, 0.475, 0.30), (-9, 0, 180)), "cream", 0.014)
        d.part("body", geo.ball(0.062, 0.05, 0.062, (0, 0.495, 0.30)), "gold", 0.012)
        # Hood lying on the shoulders.
        d.part("body", geo.merge([geo.torus(0.27, 0.115, (0, 0.01, 0.62), (6, 0, 0), (1.12, 1, 1)), geo.ball(0.22, 0.14, 0.14, (0, 0.27, 0.55))], 0.035, 6), "team")
        for s, k in (("L", 1), ("R", -1)):
            d.limb("body", f"hand{s}", [0.12, 0.14, 0.175], "#fbeccb", (k * 0.32, 0, 0.47), (k * 0.01, 0.06, 0.0), bend=(k * 0.09, 0.05, -0.03), space="body")
            d.part(f"hand{s}", geo.torus(0.155, 0.035, (k * 0.01, 0.045, 0.01), (62, 0, k * 24)), "team", 0.014)
        self.hands(d, "skin", 0.125)
        self.face(d)
        d.part("staff", geo.tube([(0, 0, -0.62), (0.02, 0, -0.1), (-0.015, 0, 0.4), (0, 0, 0.80)], [0.045, 0.042, 0.05]), "wood")
        d.part("staff", geo.tube([(0, 0, 0.72), (-0.17, 0, 0.82), (-0.24, 0, 0.94), (-0.25, 0, 1.06)], [0.05, 0.04, 0.022]), "wood")
        d.part("staff", geo.tube([(0, 0, 0.72), (0.17, 0, 0.82), (0.24, 0, 0.94), (0.25, 0, 1.06)], [0.05, 0.04, 0.022]), "wood")
        for x, z, a in ((-0.21, 0.92, -60), (0.21, 0.88, 60)):
            d.part("staff", geo.ball(0.055, 0.025, 0.10, (x * 1.25, 0, z), (0, a, 0)), "#6cc24a", 0.012)
        for turn in (0, 60, 120):
            d.part("flower", geo.place(blossom(0.215, 5, 0.05), rot=(0, 0, turn)), "#ff9ed2:glow:0.75", 0.016)
        d.part("flower", geo.ball(0.10), "#fff6b8:glow:2.2", 0.012)

    def face(self, d):
        d.part("head", geo.merge([geo.ball(0.44, 0.42, 0.40, (0, 0, 0.40)), geo.ball(0.38, 0.34, 0.24, (0, -0.05, 0.24))], 0.04, 6), "skin")
        # Tonsure: a wreath of hair around the bald crown.
        ring = [geo.ball(0.135, 0.12, 0.13, (math.sin(a) * 0.40, 0.02 - math.cos(a) * 0.385, 0.47 + 0.02 * math.sin(3 * a)))
                for a in [math.radians(x) for x in range(62, 300, 21)]]
        d.part("head", geo.merge(ring, 0.035, 4), "#8a5630:fur")
        for k in (1, -1):
            d.part("head", geo.ball(0.075, 0.06, 0.10, (k * 0.435, -0.02, 0.36)), "skin", 0.014)
            d.part("head", geo.ball(0.085, 0.04, 0.06, (k * 0.25, -0.345, 0.27), (0, 0, k * 32)), "blush", False)
            # Eyes closed in a smile; open ones only in the pictures of `blink`.
            arc = [(k * 0.155 + x, -0.405 + 0.6 * (k * 0.155 + x) ** 2 - 0.01, 0.41 + 0.05 * math.cos(x / 0.085 * 1.45)) for x in (-0.085, -0.05, 0, 0.05, 0.085)]
            d.part("eyes", geo.tube(arc, [0.022, 0.032, 0.022], smooth=4), "pupil", False)
        d.part("head", geo.ball(0.085, 0.08, 0.075, (0, -0.42, 0.32)), "skin", 0.014)
        brows(d, -0.42, 0.55, 0.16, 0.085, 0.034, -10, "#8a5630:fur")
        d.part("head", geo.tube([(-0.12, -0.375, 0.215), (0, -0.40, 0.165), (0.12, -0.375, 0.215)], [0.02, 0.03, 0.02], smooth=5), "mouth", False)

    @staticmethod
    def robe(u, a, d):
        """Wide bell from the collar to the ground; the hem swings after the body."""
        s = d.state
        z = 0.64 - 0.95 * u
        r = 0.20 + 0.27 * math.sin(min(1, u * 1.45) * math.pi / 2) + 0.07 * u * u
        fold = 1 + 0.045 * u * math.cos(9 * a + 1.5 * s.get("wind", 0.0))
        sx, sy = s.get("sx", 0.0) * u * u, s.get("sy", 0.0) * u * u
        return (math.sin(a) * r * fold + sx, -math.cos(a) * r * 0.94 * fold + sy, z)

    @classmethod
    def trim(cls, u, a, d):
        x, y, z = cls.robe(0.90 + 0.07 * u, a, d)
        k = 1.0 if u in (0.0, 1.0) else 1.045
        return (x * k, y * k, z)

    @classmethod
    def panel(cls, u, v, d, side):
        a = (0.0 if side < 0 else math.pi) + (v - 0.5) * (0.95 if side < 0 else 1.35)
        x, y, z = cls.robe(0.06 + 0.74 * u, a, d)
        return (x * 1.05, y * 1.05 + 0.012 * side, z)

    def pose(self, d, clip, t, view):
        s = d.state
        d.staff.turn(0, -8, 0)
        d.flower.turn(0, 0, 30 * t)
        glow = 1.0
        if clip == "idle":
            self.idle(d, t)
            d.head.turn(2 * wave(t), 4 * wave(t, 0.1), 0)
            glow = 1 + 0.07 * wave(t)
            s.update(wind=0.5 * wave(t), sx=0.01 * wave(t))
        elif clip == "walk":
            self.walk(d, t, (0.6, 0.3))
            # A waddle: the whole monk rocks from one foot to the other.
            d.body.turn(0, 5 * wave(t, 0.1), 0)
            s.update(wind=math.tau * t, sx=0.07 * wave(t, 0.4), sy=0.06 + 0.03 * wave(2 * t))
            glow = 1 + 0.06 * wave(2 * t)
        elif clip == "attack":
            up = K(t, (0, 0), (0.36, 0.35), (0.5, 1, "back"), (0.72, 0.92), (1, 0))
            dip = bump(t, 0.05, 0.45)
            d.body.squash(1 - 0.09 * dip + 0.07 * up).move(0, 0, 0.02 * up)
            d.head.turn(8 * dip - 14 * up)
            d.handR.move(-0.12 * up, 0.04 * up, 0.42 * up - 0.14 * dip)
            d.handL.move(0.06 * up, -0.06 * up, 0.52 * up - 0.08 * dip)
            d.staff.turn(0, 8 * up + 6 * dip)
            glow = 1 + 0.65 * K(t, (0.3, 0), (0.5, 1), (1, 0)) - 0.2 * dip
            d.flower.turn(0, 0, 200 * K(t, (0.3, 0), (0.8, 1)))
            s.update(wind=2 * up, sx=0.03 * up)
        elif clip == "death":
            # Sinks to the knees, folds up and tips over sideways.
            k = K(t, (0, 0), (0.35, 1))
            f = K(t, (0.3, 0), (0.72, 1, "in"), (0.84, 0.94, "out"), (1, 1))
            d.body.move(0, 0, -0.16 * k + 0.22 * f)
            d.root.turn(0, -78 * f, 0).move(-0.1 * f, 0, 0.12 * f)
            d.head.turn(18 * k - 8 * f, -10 * f)
            d.handR.move(-0.1 * f, -0.1 * k, 0.1 * k)
            d.staff.turn(-10 * k, -60 * f)
            glow = 1 - 0.6 * k
            s.update(wind=2 * t, sy=0.05 * k)
        else:
            d.head.turn(-2, 7, 10)
            d.handR.move(0.0, -0.05, 0.14)
            d.handL.move(0.05, -0.12, 0.16).turn(-30)
            s.update(wind=0.4)
        d.flower.size(glow)
