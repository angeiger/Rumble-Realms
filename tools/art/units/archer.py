# SPDX-License-Identifier: GPL-3.0-or-later
"""Archer: nimble ranger with a pointed hood and a big curved bow."""
import math

from mathutils import Vector

from rr import geo
from rr.body import Biped, K, brows, bump, eyes, hood, wave


class Unit(Biped):
    hip = 0.47
    stride, lift, bob, lean, swing = 0.66, 0.24, 0.07, 8, 0.2
    hand = (0.46, -0.22, 0.16)
    stance = 0.16
    shoulder = (0.27, 0.0, 0.34)
    HIT = 4
    TIP = ("bow", (0, -0.35, 0.02))

    def build(self, d):
        self.joints(d)
        d.joint("bow", "handL", (0, -0.03, 0))
        d.joint("top", "bow", (0, 0.21, 0.84))
        d.joint("low", "bow", (0, 0.21, -0.84))
        d.joint("nock", "body", (0, 0, 0))
        d.joint("arrow", "body", (0, 0, 0))
        d.joint("quiver", "body", (-0.10, 0.34, 0.26))
        self.feet(d, "leather", (0.135, 0.21, 0.13))
        self.legs(d, "#5b4a3a", 0.085)
        self.arms(d, "#f0dcb0", 0.082)
        self.hands(d, "leather", 0.13)
        d.part("body", geo.egg(0.34, 0.70, 0.78, (0, 0, -0.14), flat=0.85), "#7c9a3c")
        # Tunic hem in points, belt with a pouch, strap of the quiver.
        for i in range(9):
            a = math.tau * (i + 0.5) / 9
            d.part("body", geo.plate([(-0.12, 0.1), (0.12, 0.1), (0.0, -0.14)], 0.05, 0.02,
                                     pos=(math.sin(a) * 0.32, -math.cos(a) * 0.27, -0.02),
                                     rot=(-12, 0, math.degrees(a))), "#8fae48", 0.014)
        d.part("body", geo.torus(0.325, 0.045, (0, 0, 0.09), scale=(1, 0.86, 1)), "leather_dark")
        d.part("body", geo.ball(0.06, 0.04, 0.06, (0, -0.31, 0.09)), "gold", 0.012)
        d.part("body", geo.box(0.15, 0.1, 0.14, 0.04, (0.23, -0.24, 0.02), (0, 0, 35)), "leather")
        d.part("body", geo.tube([(0.27, -0.16, 0.12), (0.05, -0.32, 0.28), (-0.2, -0.22, 0.47), (-0.27, 0.05, 0.5),
                                 (-0.1, 0.27, 0.40)], [0.035]), "leather_dark", 0.012)
        # Short shoulder cape under the hood.
        d.part("body", geo.lathe([(0.46, 0.33), (0.43, 0.42), (0.30, 0.56), (0.2, 0.62)], 32, 3, scale=(1, 0.86, 1)),
               "team")
        self.make_quiver(d)
        hood(d, "team", "team_light", r=0.45, open_=0.32)
        d.strand("head", self.tip, [0.30, 0.22, 0.14, 0.085, 0.03], "team", n=10)
        eyes(d, -0.475, 0.40, 0.135, 0.105, 1.3, look=(0.0, 0.0), iris="#3f8a3c:gloss", angle=4)
        brows(d, -0.515, 0.575, 0.14, 0.095, 0.030, 10, "#8a4a1e")
        d.part("head", geo.ball(0.045, 0.045, 0.04, (0, -0.54, 0.31)), "blush", False)
        d.part("head", geo.tube([(-0.07, -0.525, 0.235), (0.0, -0.53, 0.215), (0.09, -0.515, 0.25)], [0.013]), "mouth", False)
        for x, z, a in ((-0.12, 0.66, 38), (0.0, 0.69, 8), (0.11, 0.665, -26)):
            d.part("head", geo.ball(0.10, 0.06, 0.055, (x, -0.385, z), (0, a, 0)), "#b8642a:fur", 0.012)
        self.make_bow(d)

    def make_quiver(self, d):
        q = dict(rot=(0, 0, 0))
        d.part("quiver", geo.lathe([(0.10, -0.34), (0.125, -0.3), (0.14, 0.2), (0.15, 0.26)], 20, **q), "leather")
        for z in (0.22, -0.26):
            d.part("quiver", geo.torus(0.145 if z > 0 else 0.125, 0.026, (0, 0, z)), "gold", 0.012)
        for i, (x, y, m) in enumerate(((-0.06, -0.03, "#ffd23f"), (0.06, -0.03, "cream"), (0.0, 0.06, "#ff5d73"))):
            d.part("quiver", geo.tube([(x, y, 0.2), (x * 1.5, y * 1.5, 0.45)], [0.018]), "wood", 0.012)
            for a in (0, 90):
                d.part("quiver", geo.plate([(-0.075, 0.0), (0, -0.05), (0.075, 0.0), (0.075, 0.17), (0, 0.22), (-0.075, 0.17)],
                                           0.035, 0.012, pos=(x * 1.5, y * 1.5, 0.40), rot=(0, 0, a + 20 * i)), m, 0.014)

    def make_bow(self, d):
        curve = [(0, 0.24, 0.90), (0, 0.17, 0.78), (0, 0.12, 0.60), (0, -0.07, 0.36), (0, -0.02, 0.12), (0, 0, 0)]
        pts = curve + [(x, y, -z) for x, y, z in reversed(curve[:-1])]
        d.part("bow", geo.tube(pts, [0.035, 0.055, 0.075, 0.08, 0.07, 0.08, 0.075, 0.055, 0.035]), "#d98a3a:wood")
        for z in (1, -1):
            d.part("bow", geo.tube([(0, -0.052, 0.26 * z), (0, -0.045, 0.40 * z)], [0.092]), "gold", 0.012)
        d.part("bow", geo.tube([(0, 0, -0.1), (0, 0, 0.1)], [0.07]), "leather_dark", 0.012)
        for s in ("top", "low"):
            d.limb(s, "nock", [0.014], "cream", outline=0.012, space="body")
        d.part("arrow", geo.tube([(0, 0, 0), (0, -0.78, 0)], [0.022]), "wood", 0.012)
        d.part("arrow", geo.lathe([(0.07, 0), (0.04, 0.05), (0, 0.17)], 8, pos=(0, -0.76, 0), rot=(90, 0, 0)), "steel", 0.014)
        for a in (0, 90):
            d.part("arrow", geo.plate([(-0.055, 0.0), (0, 0.03), (0.055, 0), (0.055, 0.13), (0, 0.17), (-0.055, 0.13)],
                                      0.02, 0.006, pos=(0, 0.02, 0), rot=(90, 0, 0)) if a == 0 else
                   geo.plate([(-0.055, 0.0), (0, 0.03), (0.055, 0), (0.055, 0.13), (0, 0.17), (-0.055, 0.13)],
                             0.02, 0.006, pos=(0, 0.02, 0), rot=(90, 90, 0)), "team_light", 0.012)

    @staticmethod
    def tip(u, d):
        lag, side = d.state.get("tip", 0.0), d.state.get("side", 0.0)
        a = math.radians(24 + (74 + lag) * u)
        s = 0.62 * u
        return (side * u * u, 0.10 + s * math.sin(a), 0.66 + s * math.cos(a) * 0.95 - 0.10 * u * u)

    # ---- clips ------------------------------------------------------------------------

    def string(self, d, pull=0.0, arrow=False):
        """Puts the string to its rest or to the drawing hand; `pull` 0..1."""
        rest = d.bow.world @ Vector((0, 0.24, 0))
        hand = d.handR.world @ Vector((0.05, -0.04, 0.02))
        inv = d.body.world.inverted()
        at = inv @ (rest.lerp(hand, pull))
        d.nock.put(*at)
        d.nock._m = None
        if arrow:
            d.arrow.put(*at)
            f = inv.to_3x3() @ ((d.bow.world @ Vector((0, 0, 0.03))) - (d.body.world @ at))
            d.arrow.turn(math.degrees(math.atan2(-f.z, math.hypot(f.x, f.y))) * -1, 0,
                         math.degrees(math.atan2(f.x, -f.y)))
        for ob, j, _ in d.parts:
            if j is d.arrow:
                ob.hide_render = not arrow

    def carry(self, d):
        d.quiver.turn(-10, -28, 0)
        d.bow.turn(10, 20, -40)

    def pose(self, d, clip, t, view):
        s = d.state
        if clip == "idle":
            self.carry(d)
            self.idle(d, t)
            d.head.turn(0, 0, 10 * K(t, (0, 0), (0.3, 1), (0.6, 0.6), (1, 0)))
            s.update(tip=8 * wave(t, 0.4), side=0.03 * wave(t, 0.2))
        elif clip == "walk":
            self.carry(d)
            self.walk(d, t, (0.45, 1))
            d.bow.turn(5 * wave(t, 0.2), 0, 0)
            d.quiver.turn(5 * wave(2 * t, 0.2))
            s.update(tip=22 * wave(2 * t, 0.3) - 14, side=0.07 * wave(t, 0.35))
        elif clip == "attack":
            self.shoot(d, t, view)
        elif clip == "death":
            self.carry(d)
            self.fall(d, t, height=0.3)
            f = K(t, (0, 0), (0.5, 1))
            d.handR.move(-0.22 * f, 0.05, 0.35 * f)
            d.handL.move(0.2 * f, 0.1 * f, 0.34 * f)
            d.bow.turn(-20 * f, 60 * f).move(0.15 * f, 0, 0.3 * bump(t, 0.2, 0.8))
            d.footL.turn(-30 * f).move(0.05 * f, 0, 0.12 * f)
            d.footR.turn(-15 * f)
            s.update(tip=-60 * f)
            d.eyes.size(1, 1, 1 - 0.86 * f)
        else:
            self.aim(d, 0.75, 0.0, "front")
            d.head.turn(0, 6, 12)
            s.update(tip=-6, side=-0.05)
            self.string(d, 0.9, True)
            return
        if clip != "attack":
            self.string(d)

    def aim(self, d, k, kick, view):
        """`k`: how far the bow is drawn, `kick`: recoil after the shot."""
        d.quiver.turn(-10, -28, 0)
        d.body.turn(-5 * k + 5 * kick, 0, -30 * k).move(0, 0.05 * k + 0.05 * kick, -0.03 * k)
        d.head.turn(2 * k, 5 * k, 26 * k)
        d.footL.move(0, -0.16 * k)
        d.footR.move(0, 0.14 * k).turn(0, 0, -25 * k)
        rest_l, rest_r = (0.46, -0.22, 0.16), (-0.46, -0.22, 0.16)
        mix = lambda a, b: tuple(p + (q - p) * min(1, k * 1.25) for p, q in zip(a, b))
        out = 0.16 if view == "back" else 0.0
        d.handL.put(*mix(rest_l, (0.46 + 0.4 * out, -0.56 - 0.9 * out, 0.44 + 0.04 * kick)))
        d.handR.put(*K(k, (0, rest_r), (0.45, (0.16, -0.44, 0.42)), (1, (-0.26, -0.12, 0.52))))
        d.bow.turn(*mix((10, 20, -40), (0 + 14 * kick, 8, 32)))

    def shoot(self, d, t, view):
        k = K(t, (0, 0.2), (0.40, 1.0), (0.5, 1.0), (0.7, 0.9), (1, 0.2))
        if view == "back":
            d.root.turn(0, 0, K(t, (0, 0), (0.3, -34), (0.75, -34), (1, 0)))
        kick = K(t, (0.5, 0), (0.58, 1, "out"), (0.8, -0.2), (1, 0))
        self.aim(d, k, kick, view)
        d.body.squash(1 + 0.05 * k - 0.07 * max(0, kick))
        loose = t >= 0.5
        if loose:
            d.handR.move(-0.20 * kick, 0.02 * kick, 0.05 * kick)
            d.eyes.size(1, 1, 1)
        elif t > 0.25:
            d.eyes.size(1, 1, 0.8)
        d.state.update(tip=-12 * k + 40 * K(t, (0.5, 0), (0.62, 1), (0.8, -0.3), (1, 0)))
        self.string(d, 0.0 if loose else K(t, (0, 0.5), (0.15, 1)), not loose)
        if loose:
            d.nock.move(0, -0.06 * kick, 0)
