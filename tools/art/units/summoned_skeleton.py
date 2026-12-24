# SPDX-License-Identifier: GPL-3.0-or-later
"""Summoned skeleton: violet bones, green eyes, dagger; moves as if on strings."""
import math

from rr import geo
from rr.body import wave

from .skeleton import Unit as Skeleton


class Unit(Skeleton):
    BONE, BONE_DARK, EYE = "#a98be8:bone", "#6d4fb8:bone", "#7dff5a:glow:2.2"
    leg, arm = 0.045, 0.04
    CELLS = 0.62

    def torso(self, d):
        super().torso(d)
        # The spell runs along the spine: seen from behind it glows.
        for i in range(4):
            d.part("body", geo.ball(0.062, 0.05, 0.05, (0, 0.235 - 0.02 * abs(i - 1.5), 0.13 + 0.115 * i)), "#d68bff:glow:2.4", 0.012)

    def cloths(self, d):
        """Only a hood-like rag and a loincloth, both in team colour."""
        d.cloth("body", lambda u, v, d: self.rag(u, v, d, -1), 7, 9, 0.035, "team")
        d.cloth("body", lambda u, v, d: self.rag(u, v, d, 1), 7, 9, 0.035, "team")
        d.part("body", geo.torus(0.215, 0.04, (0, 0, 0.055), scale=(1, 0.85, 1)), "team_light")
        d.cloth("body", self.shawl, 8, 17, 0.05, "team")
        for k in (1, -1):
            d.part("head", geo.lathe([(0.085, 0), (0.06, 0.12), (0, 0.27)], 12, 2, pos=(k * 0.30, 0.0, 0.76), rot=(0, k * 32, 0)),
                   self.BONE_DARK)
        d.part("head", geo.torus(0.44, 0.05, (0, 0.03, 0.60), (8, 0, 0)), "team")

    def weapon(self, d):
        d.part("club", geo.plate([(-0.065, 0.06), (0.065, 0.06), (0.075, 0.28), (0, 0.50), (-0.075, 0.28)], 0.06, 0.026), "#c9ffb0:metal")
        d.part("club", geo.tube([(-0.13, 0, 0.06), (0.13, 0, 0.06)], [0.04]), "#6d4fb8:bone")
        d.part("club", geo.tube([(0, 0, -0.12), (0, 0, 0.06)], [0.042]), "leather_dark")

    TIP = ("club", (0, 0, 0.5))

    def pose(self, d, clip, t, view):
        if clip in ("idle", "walk"):
            # Jerky: the pose holds and then jumps, like a puppet pulled by its strings.
            n = 4 if clip == "walk" else 3
            f = (t * n) % 1
            t = (math.floor(t * n) + (0 if f < 0.45 else (f - 0.45) / 0.55)) / n
            super().pose(d, clip, t, view)
            pull = abs(wave(t, 0.0))
            d.handL.move(0.04, -0.05, 0.22 * pull)
            d.head.turn(0, 12 * wave(t, 0.2), 0)
            d.body.move(0, 0, 0.05 * pull)
        else:
            super().pose(d, clip, t, view)
