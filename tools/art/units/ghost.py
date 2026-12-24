# SPDX-License-Identifier: GPL-3.0-or-later
"""Ghost of the necromancer: the same silhouette in pale light; the robe dissolves into a wisp of fog.
The game itself draws it see-through."""
import math

from rr import geo
from rr.body import wave
from units.necromancer import Unit as Necromancer


class Unit(Necromancer):
    ROBE, TRIM, SKIN, HAIR = "#e6f2e6:cloth:0.2", "#a8c4b8", "#f2fff2:skin:0.3", "#b4d2c4:fur:0.15"
    CAPE, LINING = "team_bright", "white"
    SKULL, WOOD = "#e4fff0:bone:0.3", "#9ab8ac:wood"
    GLOW, FLAME = "#19c98a:glow:1.6", "#5cf0c0:glow:1.2"
    BELT = False
    CLIPS = {"special": 0}
    CELLS = 0.9

    def robe(self, u, a, d):
        """Wide at the chest, then a tail that swings like smoke."""
        s = d.state
        ph = s.get("fog", 0.0)
        if u < 0.5:
            r = 0.18 + 0.20 * math.sin(u / 0.5 * math.pi / 2)
        else:
            q = (u - 0.5) / 0.5
            r = 0.38 * (1 - q) ** 0.65 + 0.028 + 0.05 * math.sin(math.tau * (q * 1.4 - ph)) * (1 - q)
        k = u ** 2.2
        cx = 0.26 * math.sin(math.tau * (0.9 * u - ph)) * k + s.get("sx", 0.0) * k
        cy = -0.10 * k + s.get("sy", 0.0) * 0.45 * k + 0.06 * math.cos(math.tau * (0.8 * u - ph)) * k
        fold = 1 + 0.06 * math.sin(math.pi * min(1, u * 1.6)) * math.cos(6 * a + 2 * ph)
        return (math.sin(a) * r * fold + cx, -math.cos(a) * r * 0.93 * fold + cy, 0.62 - 1.24 * u + 0.12 * u ** 6)

    def cloak(self, d):
        super().cloak(d)
        # Shreds of fog that come off the tail.
        for i, (x, y, z, r) in enumerate(((0.36, -0.20, -0.34, 0.10), (-0.34, -0.12, -0.46, 0.085), (0.16, -0.34, -0.52, 0.07))):
            d.joint(f"wisp{i}", "body", (x, y, z))
            d.part(f"wisp{i}", geo.ball(r, r, r * 1.25), self.ROBE, 0.014)

    def pose(self, d, clip, t, view):
        super().pose(d, clip, t, view)
        d.state.update(fog=t)
        for i in range(3):
            w = d.joints[f"wisp{i}"]
            w.move(0.05 * wave(t, 0.3 * i), 0.04 * wave(t, 0.2 + 0.3 * i), 0.08 * wave(t, 0.4 * i)).size(0.85 + 0.3 * wave(t, 0.25 * i))
        if clip == "death":
            # Dissolves upwards instead of falling.
            k = t * t
            d.body.put(0, 0, 0.60 + 0.35 * t).turn(-14 * t, 10 * wave(t * 0.5)).size(1 - 0.72 * k, None, 1 - 0.45 * k)
            d.handR.move(-0.1 * t, 0, 0.2 * t)
            d.handL.move(0.1 * t, 0, 0.3 * t)
