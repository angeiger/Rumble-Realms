# SPDX-License-Identifier: GPL-3.0-or-later
"""Skeleton: cheeky, with an oversized skull and a bone club. Base of zombie and summoned skeleton."""
import math

from rr import geo
from rr.body import Biped, K, bump, wave


def bone(length, r, knob=1.7):
    """A long bone along Z with two knobs at each end."""
    k = r * knob
    return geo.join(
        geo.tube([(0, 0, 0), (0, 0, length)], [r * 1.1, r * 0.85, r * 1.1]),
        *[geo.ball(k, k * 0.9, k, (s * k * 0.62, 0, z)) for s in (-1, 1) for z in (0, length)])


class Unit(Biped):
    hip = 0.50
    neck = 0.50
    shoulder = (0.27, 0.02, 0.36)
    hand = (0.48, -0.18, 0.06)
    stance = 0.17
    stride, lift, bob, lean, swing = 0.74, 0.26, 0.09, 10, 0.34
    leg = 0.055
    arm = 0.05
    CELLS = 0.72
    HIT = 4
    BONE, BONE_DARK, EYE = "bone", "bone_dark", "#ffcf4a:glow:1.6"

    def build(self, d):
        self.joints(d)
        d.joint("jaw", "head", (0, -0.10, 0.10))
        d.joint("club", "handR", (0, 0, 0))
        for i in range(5):
            d.joint(f"loose{i}", "root", ((-0.3, 0.32, -0.12, 0.2, 0.0)[i], (0.1, 0, -0.2, 0.2, -0.1)[i], 0.5))
        self.skull(d)
        self.torso(d)
        self.limbs(d)
        self.cloths(d)
        self.weapon(d)
        self.loose = [d.part(f"loose{i}", bone(0.26, 0.04), self.BONE) for i in range(5)]

    def skull(self, d):
        skull = geo.merge([geo.ball(0.47, 0.46, 0.42, (0, 0.02, 0.46)), geo.ball(0.33, 0.28, 0.20, (0, -0.16, 0.20)),
                           geo.ball(0.14, 0.12, 0.10, (0.24, -0.27, 0.27)), geo.ball(0.14, 0.12, 0.10, (-0.24, -0.27, 0.27))],
                          0.035, 7)
        d.part("head", skull, self.BONE)
        for k in (1, -1):
            d.part("head", geo.ball(0.135, 0.08, 0.15, (k * 0.17, -0.375, 0.42), (0, k * 10, k * 20)), "black", 0.012)
        d.part("head", geo.plate([(-0.05, 0.0), (0.05, 0.0), (0, 0.09)], 0.05, 0.015, pos=(0, -0.455, 0.235)), "black", False)
        for i in range(5):
            x = -0.16 + 0.08 * i
            d.part("head", geo.box(0.066, 0.05, 0.085, 0.022, (x, -0.405 + 0.5 * x * x, 0.10)), "tooth", 0.010)
        d.part("jaw", geo.merge([geo.ball(0.25, 0.20, 0.09, (0, -0.10, -0.06)), geo.ball(0.10, 0.08, 0.08, (0, -0.26, -0.07))], 0.03, 5),
               self.BONE)
        for i in range(4):
            x = -0.115 + 0.077 * i
            d.part("jaw", geo.box(0.06, 0.045, 0.06, 0.018, (x, -0.275 + 0.6 * x * x, 0.02)), "tooth", 0.010)
        d.part("head", geo.tube([(0.18, -0.30, 0.74), (0.22, -0.26, 0.80), (0.17, -0.17, 0.84), (0.24, -0.08, 0.86)], [0.013]), "black", False)
        for k in (1, -1):
            d.part("eyes", geo.ball(0.058, 0.03, 0.058, (k * 0.165, -0.45, 0)), self.EYE, False)
        d.eyes.rest.z = 0.42

    def torso(self, d):
        d.part("body", geo.merge([geo.ball(0.20, 0.15, 0.12), geo.ball(0.11, 0.1, 0.1, (0.14, 0, 0.03)),
                                  geo.ball(0.11, 0.1, 0.1, (-0.14, 0, 0.03))], 0.03, 4), self.BONE)
        for i in range(4):
            d.part("body", geo.ball(0.075, 0.08, 0.062, (0, 0.15 - 0.02 * abs(i - 1.5), 0.10 + 0.115 * i)), self.BONE)
            d.part("body", geo.lathe([(0.045, 0), (0.03, 0.05), (0, 0.085)], 10, pos=(0, 0.21 - 0.02 * abs(i - 1.5), 0.10 + 0.115 * i), rot=(-72, 0, 0)),
                   self.BONE_DARK, 0.012)
        for i, (w, z) in enumerate(((0.22, 0.17), (0.285, 0.29), (0.27, 0.41))):
            for k in (1, -1):
                pts = [(k * math.sin(a) * w, 0.13 - 0.02 - (1 - math.cos(a)) * 0.155, z - 0.05 * math.sin(a / 2))
                       for a in [math.pi * 0.92 * j / 8 for j in range(9)]]
                d.part("body", geo.tube(pts, [0.05, 0.052, 0.04], smooth=1), self.BONE)
        d.part("body", geo.box(0.09, 0.06, 0.30, 0.03, (0, -0.19, 0.29)), self.BONE)
        d.part("body", geo.tube([(-0.29, 0.02, 0.45), (0, -0.10, 0.44), (0.29, 0.02, 0.45)], [0.045]), self.BONE)

    def limbs(self, d):
        r = self.leg
        for s, k in (("L", 1), ("R", -1)):
            d.limb("body", f"foot{s}", [r * 1.35, r * 0.85, r * 1.5, r * 0.85, r * 1.3], self.BONE, (k * 0.12, 0, 0),
                   (0, 0.04, 0.14), bend=(k * 0.02, -0.09, 0))
            foot = geo.merge([geo.ball(0.10, 0.10, 0.09, (0, 0.05, 0.08))]
                             + [geo.ball(0.052, 0.13, 0.055, (x, -0.10 - 0.02 * (x == 0), 0.055)) for x in (-0.075, 0, 0.075)], 0.022, 3)
            d.part(f"foot{s}", foot, self.BONE)
            a = self.arm
            d.limb("body", f"hand{s}", [a * 1.4, a * 0.85, a * 1.5, a * 0.85, a * 1.2], self.BONE, (k * self.shoulder[0], *self.shoulder[1:]),
                   bend=(k * 0.13, 0.08, -0.08), space="body")
            hand = geo.merge([geo.ball(0.095, 0.085, 0.09)] + [geo.ball(0.042, 0.075, 0.042, (x, -0.085, 0.0)) for x in (-0.06, 0, 0.06)]
                             + [geo.ball(0.04, 0.06, 0.05, (-k * 0.09, -0.02, 0.06))], 0.02, 3)
            d.part(f"hand{s}", hand, self.BONE)

    def cloths(self, d):
        """Torn cloth in team colour: head scarf with a knot, collar, loincloth."""
        band = [(math.sin(a) * 0.462, 0.02 - math.cos(a) * 0.45, 0.60 + 0.05 * math.cos(a)) for a in [math.tau * i / 28 for i in range(29)]]
        d.part("head", geo.tube(band, [0.066], smooth=1), "team")
        d.part("head", geo.ball(0.10, 0.09, 0.09, (0.0, 0.50, 0.58)), "team")
        for k, ph in ((1, 0.0), (-1, 0.5)):
            d.cloth("head", lambda u, v, d, k=k, ph=ph: self.ribbon(u, v, d, k, ph), 9, 5, 0.035, "team")
        d.cloth("body", lambda u, v, d: self.rag(u, v, d, -1), 7, 9, 0.035, "team_dark")
        d.cloth("body", lambda u, v, d: self.rag(u, v, d, 1), 7, 9, 0.035, "team_dark")
        d.part("body", geo.torus(0.215, 0.035, (0, 0, 0.055), scale=(1, 0.85, 1)), "leather_dark")
        d.cloth("body", self.shawl, 8, 17, 0.045, "team")

    @staticmethod
    def ribbon(u, v, d, k, ph):
        s = d.state
        fly = s.get("fly", 0.0)
        y = 0.52 + (0.10 + 0.30 * fly) * u
        z = 0.58 - (0.50 - 0.30 * fly) * u + 0.05 * math.sin(math.tau * (u * 0.8 - s.get("wind", 0.0) - ph)) * u
        w = 0.075 + 0.05 * u
        cut = 0.10 * abs(v - 0.5) * 2 * (u > 0.95)
        return (k * (0.03 + 0.13 * u) + (v - 0.5) * 2 * w, y, z + cut)

    @staticmethod
    def rag(u, v, d, side):
        s = d.state
        x = (v - 0.5) * 2
        torn = 0.08 * abs(math.sin(v * 11 + side)) * u
        sway = s.get("rag", 0.0) * u * side
        return (x * (0.17 + 0.05 * u), side * (0.17 - 0.05 * x * x + 0.05 * u) + sway, 0.06 - (0.30 * u - torn))

    @staticmethod
    def shawl(u, v, d):
        """Collar over the shoulders, longer and torn at the back."""
        a = math.tau * v
        back = 0.5 - 0.5 * math.cos(a)
        long = 0.10 + 0.07 * back ** 2
        torn = 0.055 * abs(math.sin(v * 24)) * (u > 0.8)
        r = 0.20 + 0.18 * u ** 0.8
        lift = d.state.get("fly", 0.0) * 0.12 * back * u
        return (math.sin(a) * r * 1.02, 0.02 - math.cos(a) * r * 0.86 + lift, 0.53 - long * u + torn - 0.03 * u * (1 - back))

    def weapon(self, d):
        club = geo.join(geo.tube([(0, 0, -0.2), (0, 0, 0.25), (0, 0, 0.62)], [0.05, 0.05, 0.075, 0.10]),
                        geo.ball(0.135, 0.12, 0.13, (0.09, 0, 0.72)), geo.ball(0.135, 0.12, 0.13, (-0.09, 0, 0.72)),
                        geo.ball(0.065, pos=(0.045, 0, -0.22)), geo.ball(0.065, pos=(-0.045, 0, -0.22)))
        d.part("club", geo.merge([club], 0.025, 4), "#fff3d2:bone")
        d.part("club", geo.tube([(0, 0, -0.1), (0, 0, 0.09)], [0.062]), "team", 0.012)

    TIP = ("club", (0, 0, 0.8))

    # ---- clips ------------------------------------------------------------------------

    def guard(self, d):
        d.club.turn(-22, -26, 0)

    def rattle(self, d, t, k):
        """Loose joints: skull and jaw shake after the steps."""
        d.head.turn(0, 5 * k * wave(2 * t, 0.15), 4 * k * wave(t, 0.4)).move(0, 0, 0.02 * k * wave(2 * t, 0.6))
        d.jaw.turn(9 * k * max(0, wave(2 * t, 0.45)))

    def pose(self, d, clip, t, view):
        s = d.state
        d.hide(*self.loose)
        if clip == "idle":
            self.guard(d)
            self.idle(d, t, 1.2)
            d.head.turn(0, 6 * wave(t, 0.1), 6 * wave(t))
            d.jaw.turn(7 * max(0, wave(2 * t, 0.2)))
            d.club.turn(5 * wave(t, -0.3))
            s.update(wind=t, fly=0.12 + 0.06 * wave(t, 0.3), rag=0.03 * wave(t))
        elif clip == "walk":
            self.guard(d)
            self.walk(d, t, (1.0, 0.7))
            self.rattle(d, t, 1.0)
            d.club.turn(12 * wave(t, 0.4))
            s.update(wind=2 * t, fly=0.75 + 0.15 * wave(2 * t), rag=0.08 * wave(t, 0.25))
        elif clip == "attack":
            self.strike(d, t, view)
        elif clip == "death":
            self.collapse(d, t)
        else:
            d.body.turn(0, 0, -8)
            d.head.turn(0, 9, 14)
            d.jaw.turn(12)
            d.handR.move(-0.02, -0.06, 0.24)
            d.club.turn(6, -30, 0)
            d.handL.move(0.02, -0.06, 0.04)
            s.update(wind=0.1, fly=0.45)

    def strike(self, d, t, view):
        back = view == "back"
        if back:
            d.root.turn(0, 0, -24 * bump(t, 0.02, 0.98))
        wind = K(t, (0, 0), (0.36, 1), (0.5, 0, "in"))
        hit = K(t, (0.36, 0), (0.5, 1, "in"), (0.68, 1.05, "out"), (1, 0))
        d.body.turn(-14 * wind + 26 * hit, 0, -38 * wind + 30 * hit).move(0, 0.05 * wind - 0.16 * hit, 0.05 * wind - 0.05 * hit)
        d.head.turn(6 * wind - 14 * hit, 8 * wind, 30 * wind - 20 * hit)
        d.jaw.turn(26 * wind)
        d.footL.move(0, -0.08 * wind - 0.22 * hit, 0.12 * bump(t, 0.2, 0.5))
        d.footR.move(0, 0.10 * hit).turn(16 * hit)
        rest = (-0.48, -0.18, 0.06)
        out = 0.3 if back else 0.0
        d.handR.put(*K(t, (0, rest), (0.36, (-0.52, 0.05, 0.80)), (0.44, (-0.44, -0.30, 0.80), "in"),
                       (0.5, (-0.22 - out, -0.56, 0.20), "lin"), (0.66, (-0.08 - out, -0.50, 0.0), "out"), (1, rest)))
        d.club.turn(*K(t, (0, (-22, -26, 0)), (0.36, (-50, -30, 0)), (0.44, (0, -10, 0), "in"),
                       (0.5, (76, 0, 10 - 40 * (out > 0)), "lin"), (0.66, (104, 0, 14 - 40 * (out > 0)), "out"), (1, (-22, -26, 0))))
        d.handL.move(0.08 * wind, 0.18 * hit, 0.14 * wind)
        d.state.update(wind=2 * t, fly=0.15 + 0.7 * K(t, (0.38, 0), (0.58, 1), (1, 0)), rag=0.08 * hit)

    def collapse(self, d, t):
        """Falls apart: every bone flies on its own path, bounces and stays lying."""
        for s in d.soft:
            if s["kind"] == "limb":
                s["ob"].hide_render = t > 0.1
        if t > 0.1:
            for ob in self.loose:
                ob.hide_render = False

        def drop(j, h, dx, dy, t0, spin):
            """From height `h` to the ground with one bounce."""
            u = min(1, max(0, (t - t0) / (1 - t0)))
            fall = K(u, (0, 0), (0.12, 0.10, "out"), (0.48, -h, "in"), (0.68, -h + 0.13, "out"), (0.86, -h, "in"))
            j.move(dx * K(u, (0, 0), (0.85, 1, "out")), dy * K(u, (0, 0), (0.85, 1, "out")), fall)
            e = K(u, (0, 0), (0.86, 1, "out"))
            j.turn(spin[0] * e, spin[1] * e, spin[2] * e)

        self.guard(d)
        d.body.squash(1 - 0.1 * bump(t, 0, 0.14))
        drop(d.body, 0.34, 0.0, 0.10, 0.10, (-70, 10, 0))
        w = d.body.world  # the skull leaves the body and falls by itself
        d.body._m = None
        inv = w.inverted()
        u = K(t, (0.08, 0), (1, 1, "lin"))
        z = K(u, (0, 1.0), (0.15, 1.18, "out"), (0.5, 0.0, "in"), (0.66, 0.2, "out"), (0.85, 0.0, "in"))
        from mathutils import Euler, Vector
        at = inv @ Vector((0.30 * u, -0.42 * u, z + 0.02))
        d.head.put(*at)
        r = (inv.to_3x3() @ Euler((math.radians(50 * u), math.radians(50 * u), math.radians(34 * u))).to_matrix()).to_euler()
        d.head.turn(*[math.degrees(a) for a in r])
        d.jaw.turn(28 * bump(t, 0.05, 0.9) + 10)
        drop(d.footL, 0.0, 0.18, -0.12, 0.2, (0, 0, 50))
        drop(d.footR, 0.0, -0.16, 0.05, 0.2, (0, 0, -40))
        for j, x, y, spin in ((d.handL, 0.22, -0.30, (60, 0, 80)), (d.handR, -0.34, -0.25, (40, 30, -60))):
            zz = K(u, (0, 0.56), (0.2, 0.72, "out"), (0.55, 0.08, "in"), (0.7, 0.16, "out"), (0.85, 0.08, "in"))
            x0 = 0.48 if x > 0 else -0.48
            j.put(*(inv @ Vector((x0 + x * u, -0.18 + y * u, zz))))
            j.turn(*[a * u for a in spin])
        for i in range(5):
            drop(getattr(d, f"loose{i}"), 0.44, (-0.42, 0.42, -0.28, 0.30, 0.05)[i], (0.12, 0.16, -0.30, -0.22, 0.34)[i], 0.06 + 0.03 * i,
                 (88, 40 * (i - 2), 70 * i))
        d.state.update(wind=t, fly=0.5 * bump(t, 0, 0.7))
        d.eyes.size(1 - K(t, (0.5, 0), (0.8, 0.9)))
