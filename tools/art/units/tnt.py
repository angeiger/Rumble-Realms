# SPDX-License-Identifier: GPL-3.0-or-later
"""Running TNT: a furious powder keg on short legs with a burning fuse."""
import math

from rr import geo
from rr.body import Biped, K, brows, bump, eyes, wave


class Unit(Biped):
    hip = 0.40
    neck = 0.0
    shoulder = (0.44, 0.0, 0.50)
    hand = (0.64, -0.14, 0.34)
    stance = 0.20
    stride, lift, bob, lean, swing = 0.78, 0.30, 0.09, 13, 0.42
    CELLS = 0.72
    #: it never strikes; `special` is the run with the burning fuse
    CLIPS = {"attack": 0, "special": 8, "death": 6}
    LOOPS = ("special",)
    TOP = ("body", (0, 0, 1.12))
    TIP = ("fuse", (0, 0, 0.3))
    PORTRAIT = dict(frame=2.45, ground=(0.5, 0.88))

    def build(self, d):
        self.joints(d)
        d.joint("fuse", "body", (0.0, 0.05, 1.0))
        d.joint("spark", "body", (0, 0, 1.3))
        d.joint("mouth", "body", (0, -0.45, 0.26))
        self.feet(d, "leather_dark", (0.16, 0.24, 0.14))
        self.legs(d, "#7a3a22", 0.10, 0.18)
        self.arms(d, "#7a3a22", 0.085)
        self.hands(d, "cream", 0.155)
        bulge = lambda z: 0.40 + 0.115 * math.sin(math.pi * (z + 0.05) / 1.1)
        self.bulge = bulge
        prof = [(0.36, -0.03), (0.40, 0.0)] + [(bulge(z), z) for z in (0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9)] + [(0.40, 1.0), (0.36, 1.0), (0.35, 0.955), (0, 0.955)]
        d.part("body", geo.lathe(prof, 40), "#8a5536:wood")
        # Staves: dark joints; a broad band painted in team colour with a flame at the back.
        for i in range(14):
            a = math.tau * (i + 0.5) / 14
            pts = [(math.sin(a) * (bulge(z) + 0.001), -math.cos(a) * (bulge(z) + 0.001), z) for z in (0.02, 0.25, 0.5, 0.75, 0.97)]
            d.part("body", geo.tube(pts, [0.012], seg=6), "#4a2a1c:wood", False)
        band = [(bulge(z) + 0.012, z) for z in (0.24, 0.32, 0.42, 0.52, 0.62, 0.70)]
        d.part("body", geo.lathe([(0.3, 0.24)] + band + [(0.3, 0.70)], 40), "team", 0.014)
        for z in (0.12, 0.80):
            d.part("body", geo.lathe([(bulge(z) - 0.05, z - 0.05), (bulge(z) + 0.035, z - 0.05), (bulge(z) + 0.035, z + 0.05), (bulge(z) - 0.05, z + 0.05)], 40), "iron")
            for i in range(10):
                a = math.tau * (i + 0.5) / 10
                d.part("body", geo.ball(0.026, pos=(math.sin(a) * (bulge(z) + 0.04), -math.cos(a) * (bulge(z) + 0.04), z), seg=10, rings=6), "steel", False)
        flame = [(0, -0.20), (0.15, -0.13), (0.175, 0.02), (0.10, 0.12), (0.085, 0.24), (0.0, 0.13), (-0.04, 0.33), (-0.13, 0.13), (-0.18, 0.0), (-0.14, -0.14)]
        self.paint(d, flame, 180, 0.46, "#ffd23f", 1.05, 0.0)
        self.paint(d, flame, 180, 0.40, "#ff7a2a" if d.team == "own" else "#fff3c9", 0.55, 0.012)
        d.part("body", geo.lathe([(0.12, 0.955), (0.12, 1.02), (0.08, 1.05), (0, 1.05)], 20, pos=(0, 0.05, 0)), "iron")
        d.strand("fuse", self.cord, [0.045, 0.042, 0.04], "cream", n=10, seg=9)
        star = lambda r, k: geo.join(*[geo.lathe([(r * 0.34, 0), (0, r)], 6, rot=(a, b, 0)) for a, b in
                                       ((0, 0), (90, 0), (-90, 0), (0, 90), (0, -90), (45, 40), (-45, -40), (40, -45), (150, 20))])
        d.part("spark", star(0.20, 9), "#ff9a1f:glow:1.5", 0.016)
        d.part("spark", geo.ball(0.085), "#fff4b0:glow:2.0", False)
        # Face on the band: angry eyes, heavy brows, clenched teeth.
        eyes(d, -0.475, 0.565, 0.175, 0.15, 1.12, look=(0, -0.05), iris="#5b2a12:gloss", angle=8)
        brows(d, -0.545, 0.735, 0.17, 0.155, 0.06, 27, "#4c2412", joint="body")
        d.part("mouth", geo.ball(0.20, 0.07, 0.095), "mouth", 0.014)
        for i in range(5):
            x = -0.13 + 0.065 * i
            for z in (0.034, -0.034):
                d.part("mouth", geo.box(0.06, 0.05, 0.062, 0.016, (x, -0.048 + 0.9 * x * x, z)), "tooth", 0.008)

    def paint(self, d, outline, angle, z0, mat, size, out):
        """A flat shape wrapped onto the keg."""
        me = geo.plate([(x * size, z * size) for x, z in outline], 0.03, 0.006, smooth=5)
        for v in me.vertices:
            z = z0 + v.co.z
            a = math.radians(angle) + v.co.x / 0.5
            r = self.bulge(z) + 0.024 + out - v.co.y
            v.co = (math.sin(a) * r, -math.cos(a) * r, z)
        d.part("body", geo.finish(me), mat, 0.012)

    @staticmethod
    def cord(u, d):
        s = d.state
        bend, long = s.get("bend", 0.0), s.get("long", 1.0)
        a = math.radians(30 + 100 * u) + bend * u
        return (0.17 * math.sin(a * 1.2) * u * long, 0.05 + 0.24 * u * u * long, 0.05 + 0.36 * math.sin(min(1.3, u * 1.5)) * long)

    def spark(self, d, k, turn=0.0):
        x, y, z = self.cord(1.0, d)
        d.spark.put(x + 0.0, y + 0.05, z + 1.0).size(k).turn(turn, turn * 0.7, turn * 1.3)

    def pose(self, d, clip, t, view):
        s = d.state
        if clip == "idle":
            self.idle(d, t, 1.6)
            d.body.turn(0, 4 * wave(t), 0)
            d.handL.move(0, 0, -0.10)
            d.handR.move(0, 0, -0.10)
            s.update(bend=0.12 * wave(t, 0.2))
            self.spark(d, 0.72 + 0.12 * wave(2 * t), 360 * t)
            d.mouth.size(1, 1, 1 + 0.08 * wave(2 * t))
        elif clip == "walk":
            self.walk(d, t, (1, 1))
            for h, ph in ((d.handL, 0.0), (d.handR, 0.5)):
                h.move(0, 0, 0.12 * abs(wave(t, ph)))
            if view == "front":  # leaning less keeps the face in sight
                d.body.turn(-10)
            s.update(bend=0.5 + 0.2 * wave(2 * t))
            self.spark(d, 0.85 + 0.15 * wave(2 * t, 0.3), 360 * t)
        elif clip == "special":
            # Panic: arms up in the air, eyes wide open, mouth screaming, the fuse almost gone.
            self.walk(d, t, (0, 0))
            for h, k, ph in ((d.handL, 1, 0.0), (d.handR, -1, 0.5)):
                h.put(k * (0.66 + 0.08 * wave(t, ph)), 0.12 * wave(t, ph), 1.02 + 0.16 * wave(2 * t, ph))
            d.eyes.size(1.18, 1.1, 1.22)
            d.mouth.size(0.85, 1.0, 1.7 + 0.2 * wave(2 * t))
            d.body.size(1.06).turn(-12 if view == "front" else -4)
            s.update(bend=0.4 * wave(2 * t), long=0.62)
            self.spark(d, 1.35 + 0.25 * wave(3 * t), 720 * t)
        elif clip == "death":
            self.burst(d, t)
        else:
            d.body.turn(0, 5, -4)
            d.handL.put(0.70, -0.20, 0.72)
            d.handR.put(-0.68, -0.26, 0.40)
            d.footL.move(0.04, -0.12)
            s.update(bend=0.1)
            self.spark(d, 1.0, 25)

    def burst(self, d, t):
        """Swells and tears; the game adds the explosion itself."""
        k = K(t, (0, 1), (0.4, 1.28), (0.6, 0.72, "in"), (1, 0.55))
        d.body.size(k * K(t, (0, 1), (1, 1.15)), None, k)
        d.eyes.size(1.2, 1, 1.3)
        d.mouth.size(1, 1, 1.8)
        for h, s in ((d.handL, 1), (d.handR, -1)):
            h.move(s * 0.45 * t, -0.1 * t, 0.7 * math.sin(math.pi * t * 0.8))
        d.footL.move(0.3 * t, 0, 0.2 * bump(t, 0, 1)).turn(0, 60 * t)
        d.footR.move(-0.3 * t, 0, 0.2 * bump(t, 0, 1)).turn(0, -60 * t)
        d.state.update(long=1 - 0.7 * t)
        self.spark(d, 1.4 * (1 - t) + 0.2, 300 * t)
