# SPDX-License-Identifier: GPL-3.0-or-later
"""Shroomling: a chubby mushroom child with a huge spotted cap."""
import math

from rr import geo
from rr.body import Biped, K, bump, eyes, wave


class Unit(Biped):
    hip = 0.26
    neck = 0.68
    shoulder = (0.33, -0.02, 0.30)
    hand = (0.50, -0.18, 0.16)
    stance = 0.17
    stride, lift, bob, lean, swing = 0.46, 0.20, 0.07, 6, 0.20
    CELLS = 0.48
    HIT = 4
    TOP = ("head", (0, 0, 0.72))
    TIP = ("head", (0, -0.65, 0.30))

    def build(self, d):
        self.joints(d)
        d.joint("eyes", "body", (0, 0, 0))  # the face is on the stem, not under the head joint
        d.joint("mouth", "body", (0, -0.36, 0.33))
        self.feet(d, "#e8c48e:skin", (0.145, 0.20, 0.13))
        d.part("body", geo.merge([geo.ball(0.37, 0.345, 0.32, (0, 0, 0.14)), geo.ball(0.33, 0.32, 0.34, (0, 0, 0.42))], 0.035, 7), "#fbe7bf:skin")
        # A leaf scarf in team colour, tied at the back.
        d.part("body", geo.torus(0.335, 0.075, (0, 0, -0.03), scale=(1.04, 1, 1)), "team")
        for k in (1, -1):
            d.cloth("body", lambda u, v, d, k=k: (k * (0.05 + 0.20 * u) + (v - 0.5) * 0.17 * math.sin(math.pi * min(1, 0.25 + u * 0.8)), 0.36 + 0.10 * u + d.state.get("leaf", 0.0) * u, -0.02 - 0.17 * u), 7, 5, 0.04, "team")
        self.arms(d, "#fbe7bf:skin", 0.075)
        self.hands(d, "#fbe7bf:skin", 0.115)
        eyes(d, -0.33, 0.50, 0.145, 0.125, 1.25, look=(0, 0.0), iris="#3b2a55:gloss")
        for k in (1, -1):
            d.part("body", geo.ball(0.07, 0.035, 0.05, (k * 0.255, -0.265, 0.35), (0, 0, k * 38)), "blush", False)
        d.part("mouth", geo.ball(0.085, 0.05, 0.055), "mouth", 0.012)
        d.part("mouth", geo.box(0.05, 0.03, 0.035, 0.01, (0, -0.045, 0.03)), "tooth", False)
        self.cap(d)

    def cap(self, d):
        R = 0.64
        self.surface = lambda th, a: (math.sin(a) * R * math.sin(th), -math.cos(a) * R * math.sin(th) * 0.97, 0.04 + 0.60 * math.cos(th) ** 0.85)
        prof = [(0, 0.03), (0.36, 0.05), (0.54, 0.0), (0.62, -0.015), (0.665, 0.045)] + [(R * math.sin(th), 0.04 + 0.60 * math.cos(th) ** 0.85) for th in [math.radians(x) for x in (80, 70, 58, 45, 32, 20, 10)]] + [(0, 0.64)]
        d.part("head", geo.lathe(prof, 48, scale=(1, 0.97, 1)), "team")
        # Gills under the rim.
        for i in range(22):
            a = math.tau * i / 22
            p = lambda r, z: (math.sin(a) * r, -math.cos(a) * r * 0.97, z)
            d.part("head", geo.tube([p(0.34, 0.045), p(0.52, 0.015), p(0.58, -0.015)], [0.018, 0.024, 0.012], seg=6), "cream", False)
        for th, a, r in ((16, 30, 0.17), (52, -28, 0.15), (56, 42, 0.125), (50, 118, 0.16), (54, 190, 0.17), (50, 262, 0.14), (76, 4, 0.085), (78, 80, 0.095), (77, 152, 0.08), (78, 226, 0.095), (76, 306, 0.09)):
            th, a = math.radians(th), math.radians(a)
            x, y, z = self.surface(th, a)
            tilt = math.degrees(th) * 0.92
            d.part("head", geo.ball(r, r, 0.045, (x, y, z), (tilt * math.cos(a), tilt * math.sin(a), 0)), "cream", 0.013)

    def pose(self, d, clip, t, view):
        s = d.state
        d.head.turn(-11)  # the cap sits on the back of the head, so that the face stays in sight
        if clip == "idle":
            self.idle(d, t, 1.5)
            d.head.move(0, 0, 0.02 * wave(t, -0.18)).turn(-11, 3 * wave(t), 0)
            s.update(leaf=0.01 * wave(t))
        elif clip == "walk":
            # Hops along; the cap follows a moment later.
            self.walk(d, t, (1, 1))
            d.body.squash(1 + 0.07 * wave(2 * t, 0.05))
            d.head.move(0, 0, 0.055 * wave(2 * t, -0.28)).turn(-11 + 3 * wave(2 * t, 0.1), 4 * wave(t, 0.1))
            d.handL.move(0.08, 0, 0.12)
            d.handR.move(-0.08, 0, 0.12)
            s.update(leaf=0.06 + 0.04 * wave(2 * t))
        elif clip == "attack":
            # Pulls back and butts with the cap.
            if view == "back":
                d.root.turn(0, 0, -18 * bump(t, 0.02, 0.98))
            back = K(t, (0, 0), (0.36, 1, "out"), (0.5, 0, "in"))
            hit = K(t, (0.36, 0), (0.5, 1, "in"), (0.66, 0.9), (1, 0))
            d.body.turn(-20 * back + 38 * hit).move(0, 0.12 * back - 0.30 * hit, -0.05 * back + 0.10 * hit).squash(1 - 0.12 * back + 0.05 * hit)
            d.head.turn(-11 - 6 * back + 30 * hit).move(0, 0, 0.05 * back)
            d.footL.move(0, -0.10 * hit)
            d.footR.move(0, 0.12 * hit).turn(26 * hit)
            d.handL.move(0.06, 0.26 * hit - 0.10 * back, 0.16 * back + 0.10 * hit)
            d.handR.move(-0.06, 0.26 * hit - 0.10 * back, 0.16 * back + 0.10 * hit)
            d.eyes.size(1, 1, 1 - 0.55 * back)
            d.mouth.size(1 + 0.3 * hit, 1, 1 + 0.8 * hit)
            s.update(leaf=0.12 * hit)
        elif clip == "death":
            # The cap flops down over the body and the whole thing deflates.
            k = K(t, (0, 0), (0.2, -0.12, "out"), (0.62, 1, "in"), (0.76, 0.9, "out"), (1, 1))
            d.body.squash(1 - 0.50 * max(0, k)).move(0, 0, -0.16 * max(0, k))
            d.head.move(0, -0.04 * k, -0.20 * k).turn(-11 + 27 * k, 12 * k)
            d.footL.move(0.14 * k, -0.10 * k)
            d.footR.move(-0.14 * k, -0.10 * k)
            d.handL.move(0.16 * k, 0, -0.10 * k)
            d.handR.move(-0.16 * k, 0, -0.10 * k)
            d.eyes.size(1, 1, 1 - 0.85 * max(0, k))
        else:
            d.head.turn(-16, 6, 4)
            d.body.turn(0, 0, 4)
            d.handL.put(0.52, -0.22, 0.40)
            d.handR.put(-0.46, -0.24, 0.10)
            d.mouth.size(1.35, 1, 1.5)
            d.footL.move(0.03, -0.10)
