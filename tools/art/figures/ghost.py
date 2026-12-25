# SPDX-License-Identifier: GPL-3.0-or-later
"""Ghost: what is left of the necromancer after his death. A glowing skull in the same hood, arms of bone with long
claws, and no legs: the robe runs out into streaming rags of mist."""
import math

import numpy as np

from figures.magic import frayed, moth, panel, ragged, skull, sleeve
from figures.necromancer import Unit as Necromancer
from hero.body import Body
from hero.cloth import pleats
from hero.dress import Hood, hug, robe
from hero.figure import Clip
from hero.motion import Track, add, wave
from hero.sdf import F, ball, cap, chain, ell, noise, step, union

PALE = "#c9f5d2:bone:0.30"
MIST = "#a8ffc0:glow:0.55"
EYE = "#5dff7a:glow:3"
GLOW = "#5fe88a:glow:0.8"


class Unit(Necromancer):
    HIT = 6
    ALPHA = True
    PORTRAIT = dict(frame=2.25, ground=(0.50, 1.10), yaw=20)

    def build(self):
        b = self.body = self.rig = Body(muscle=0.5, shoulders=1.02, chest=0.92, waist=0.78, arms=0.8, legs=0.6, armlen=1.16, neck=1.0, head=1.0, hands=1.45)
        b.bone("eyes", "head", b.at("head") + np.array([0, -0.08, 0.115]))
        self.trunk(b)
        self.face(b)
        self.mantle(b, alpha=lambda u, v: 0.95 - 0.35 * u, dark="team_light", second="team_dark", lining="#1d3a34:cloth:0.15")
        self.collar(b, alpha=lambda u, v: 0.92 + 0 * u, lining="#1c4a38:cloth:0.35", bone="#bfeec8:bone:0.3")
        self.rags(b)
        self.arms(b)
        self.ribs(b)
        self.TIP = ("chest", (0.0, -0.62, 1.34 + b.up))

    def face(self, b):
        c = b.at("head")
        f, dark, eyes = skull(c + (0, -0.026, -0.006), 0.97, jaw=1.1, fierce=1.6)
        self.add(f, "#d9ffe0:bone:0.45", bone="head", res=0.005, over=[(dark, "#03120d:flat")], ao=f)
        self.add(union([ell(e + (0, 0.004, 0), (0.0125, 0.011, 0.0105)) for e in eyes]), EYE, bone="eyes", res=0.004)
        h = Hood(b, size=1.02, peak=0.13, depth=0.030, width=0.092, mantle=0.30, folds=0.015, over=self.over, seed=3)
        self.add(h.field, "team", res=0.008, over=[(h.rim, "team_light"), (h.inside, "#0f3528:cloth:0.25")], weights=h.weights, alpha=0.97)

    def rags(self, b):
        """Robe without a body: rags that thin out into mist."""
        fold = lambda p: 0.010 * np.sin(9 * np.arctan2(p[:, 0], -p[:, 1]) + 10 * p[:, 2] + 2 * noise(p, 5))
        z = lambda v: v + b.up
        self.add(b.of("chest", "spine", "pelvis", "neck", k=0.07).grow(0.010).disp(fold, 0.012), "#123c33:cloth:0.2", res=0.011, only=("chest", "spine", "pelvis"),
                 alpha=lambda v: 0.55 + 0.35 * step(v[:, 2], z(1.0), z(1.35)))
        g = robe(b, top=1.20, bottom=0.10, r0=0.012, flare=0.05, nu=12, nv=24)[:, ::-1]
        g = np.roll(g, 1, 1)
        fade = lambda lo: lambda u, v: np.clip(0.96 - (0.96 - lo) * step(u, 0.35, 1.0), 0, 1)
        rows = [(0, 0.40, 1.45, "team", 5), (45, 0.30, 1.28, "team", 6), (-45, 0.30, 1.34, "team", 7), (92, 0.26, 1.10, "team", 8), (-92, 0.26, 1.16, "team", 9),
                (140, 0.22, 0.95, "team", 10), (-140, 0.22, 1.02, "team", 11), (180, 0.17, 0.80, "team_dark", 12)]
        for a, w, n, col, sd in rows:
            hem = ragged(0.55, 5, sd, 1.0, 0.16)
            p = panel(g, a, w, min(n, 1.0), off=0.03, nu=12, nv=5, taper=1.25)
            if n > 1.0:  # longer than he is high
                top = p[:1]
                p = top + (p - top) * np.array([1, 1, n])
                p[..., 1] += np.linspace(0, 1, 12)[:, None] ** 2 * 0.5
            self.drape(p, (1, 0.8, 0.35, 0.12) + (0,) * 8, col, inside="team_dark", nu=56, nv=34, thick=0.013, hem=hem, holes=moth(0.55, 8, sd, 0.45), only=("pelvis", "spine"), alpha=fade(0.30),
                       over=[(lambda u, v, s: step(u, 0.45, 0.95), "team_light:cloth:0.25", 0.8), (frayed(hem, 0.13, sd), MIST, 0.85)], pleats=pleats(2, 0.024, 0.1, sd), air=1.9, weight=0.16, seed=sd)
        # Streamers of light between the rags.
        rnd = np.random.RandomState(6)
        st = []
        for i in range(9):
            a = 2 * math.pi * i / 9 + 0.2
            r = 0.09
            st.append([(math.sin(a) * r * (1 + 0.3 * t), 0.02 + math.cos(a) * r + 0.35 * t * t, z(1.12) - t * (0.78 + 0.22 * rnd.uniform(-1, 1))) for t in np.linspace(0, 1, 9)])
        self.locks(np.array(st), [0.036, 0.040, 0.032, 0.020, 0.004], GLOW, hold=(1, 0.7, 0.2, 0.05, 0, 0, 0, 0, 0), n=22, seg=6, flat=0.5, bone="pelvis", alpha=lambda u, v: 0.80 - 0.40 * u, weight=0.16, air=1.7)

    def arms(self, b):
        for s, k in (("L", 1), ("R", -1)):
            sh, el, wr = b.at(f"arm{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            t, d = b.hand_axes(s)
            upper = union([cap(sh, el, 0.021, 0.019), ball(sh, 0.036), ball(el, 0.031)], 0.02)
            self.add(upper, PALE, bone=f"arm{s}", res=0.008)
            fore = union([cap(el - t * 0.014, wr - t * 0.018, 0.0155, 0.013), cap(el + t * 0.016, wr + t * 0.018, 0.013, 0.0165), ball(wr, 0.024)], 0.012)
            self.add(fore, PALE, bone=f"fore{s}", res=0.0075)
            self.add(b.hand(s, "claw", 1.0, 0.62, claws=0.085), PALE, bone=f"hand{s}", res=0.0065)
            hem = ragged(0.45, 11, 31 + k)
            self.drape(sleeve(b, s, 0.060, 0.130, 0.34, -0.25, 0.72)[:, ::-1], (1, 0.9, 0.35, 0.08, 0, 0, 0, 0), "team", inside="#1c4a38:cloth:0.2", nu=34, nv=72, closed=True, thick=0.013, hem=hem,
                       holes=moth(0.40, 9, 3, 0.5), only=(f"fore{s}", f"arm{s}"), over=[(frayed(hem, 0.20, 3), MIST, 0.7)], pleats=pleats(6, 0.012, 0.2, 4), air=1.6, weight=0.3, alpha=lambda u, v: 0.95 - 0.5 * u, seed=40 + k)
            up = b.of(f"arm{s}", grow=0.022).disp(lambda p: 0.008 * np.sin(p[:, 2] * 70 + p[:, 0] * 50 + 3 * noise(p, 8)), 0.01)
            self.add(up, "team", only=(f"arm{s}", f"fore{s}", "chest"), res=0.010, alpha=0.93)

    def ribs(self, b):
        z = lambda v: v + b.up
        out = []
        for h, wide, r in ((1.505, 100, 0.0150), (1.435, 108, 0.0155), (1.365, 100, 0.0150), (1.300, 84, 0.0135), (1.245, 60, 0.0115)):
            pts = []
            for a in np.linspace(6, wide, 8):
                x = math.radians(a)
                pts.append((math.sin(x) * 0.19, -math.cos(x) * 0.17 + 0.01, z(h) - 0.032 * math.cos(x) + 0.035 * math.sin(x)))
            c = chain(hug(np.array(pts), self.over, 0.002), [r * 1.15, r, r, r * 0.9, r * 0.35], n=3)
            out += [c, c.flip()]
        st = hug(np.array([(0, -0.2, z(v)) for v in (1.54, 1.46, 1.38, 1.29)]), self.over, 0.003)
        self.add(union(out + [chain(st, [0.024, 0.021, 0.019, 0.008], n=3)], 0.012), "#d2ffdc:bone:0.4", only=("chest", "spine"), res=0.007)

    # ---- movement -------------------------------------------------------------------------

    #: he hangs in the air with spread claws, bent towards his prey
    BASE = dict(handR=(-0.56, -0.36, 1.26), aimR=(-0.75, 0.10, 0.65), edgeR=(0.10, -1, 0.15), elbowR=(-1, 0.4, 0.1),
                handL=(0.54, -0.40, 1.38), aimL=(0.75, 0.10, 0.65), edgeL=(-0.10, -1, 0.30), elbowL=(1, 0.4, 0.1),
                spine=(10, 0, 0), chest=(14, 0, 4), head=(-20, 0, -10), hips=(-4, 0, -6), pelvis=(0, 0.02, 0.17),
                footL=(-0.03, 0.10, 0.34), footR=(0.03, 0.14, 0.34), pitchL=(50,), pitchR=(50,), gaze=(1.0,), rise=(0.0,))
    #: the legs exist only for the rig
    settle = False

    def matrices(self, pose):
        """`rise` 0..1 (death): he is drawn out into a thin thread and torn upwards."""
        pose = dict(pose, eyes_size=pose["gaze"][0])
        a = super(Necromancer, self).matrices(pose)
        self.sunk = 0.0
        k = pose["rise"][0]
        if k > 0:
            c = np.array([0, 0.02, 1.35])
            m = np.diag([1 - 0.82 * k, 1 - 0.82 * k, 1 + 0.10 * k, 1.0])
            m[:3, 3] = c - m[:3, :3] @ c + np.array([0, 0.05, 0.55]) * k
            a = m @ a
            self.sunk = 0.85 * k
        return a

    def clips(self):
        B = self.BASE
        self.CELL_WAY = 1.6

        def hang(f, n=10):
            t = f / n
            return add(B, pelvis=(0.018 * wave(t), 0, 0.045 * wave(t, 0.1)), chest=(3 * wave(t, 0.3), 0, 3 * wave(t, 0.05)), head=(-2 * wave(t, 0.2), 3 * wave(t), 2 * wave(t, 0.1)),
                       handL=(0.02 * wave(t), -0.02 * wave(t, 0.2), 0.05 * wave(t, 0.4)), handR=(-0.02 * wave(t, 0.3), 0, 0.05 * wave(t, 0.7)), hips=(3 * wave(t, 0.45), 0, 0))

        go = add(B, hips=(26, 0, 0), spine=(6, 0, 0), chest=(0, 0, 0), head=(-22, 0, 0), handL=(0.0, -0.10, -0.04), handR=(0, 0.02, -0.10))

        def fly(f):
            t = f / 12
            return add(go, pelvis=(0.035 * wave(t), 0, 0.05 * wave(t, 0.2)), hips=(4 * wave(t, 0.4), -5 * wave(t, 0.1), 4 * wave(t)), chest=(-3 * wave(t, 0.4), 4 * wave(t), -6 * wave(t)), head=(2 * wave(t, 0.3), -3 * wave(t), 3 * wave(t)),
                       handL=(0.02 * wave(t, 0.5), 0.08 * wave(t, 0.1), 0.06 * wave(t, 0.3)), handR=(0, -0.08 * wave(t, 0.1), 0.06 * wave(t, 0.8)))

        attack = Track(B, [
            (2.4, dict(handR=(-0.50, 0.02, 1.86), aimR=(-0.5, 0.6, 0.6), edgeR=(0.0, -0.5, 0.9), handL=(0.52, -0.02, 1.80), aimL=(0.5, 0.6, 0.6), edgeL=(0.0, -0.5, 0.9), chest=(-16, 0, -8), spine=(-10, 0, 0), hips=(-8, 0, -8),
                       pelvis=(0, 0.14, 0.32), head=(6, 0, 4), gaze=(1.3,))),
            (4.3, dict(handR=(-0.52, 0.08, 1.92), handL=(0.54, 0.04, 1.86), chest=(-22, 0, -10), pelvis=(0, 0.18, 0.36))),
            (6.0, dict(handR=(-0.22, -0.66, 1.36), aimR=(-0.8, 0.2, 0.5), edgeR=(0.05, -1, -0.10), handL=(0.24, -0.68, 1.44), aimL=(0.8, 0.2, 0.5), edgeL=(-0.05, -1, -0.10), chest=(15, 0, 6), spine=(9, 0, 0), hips=(20, 0, 2),
                       pelvis=(0, -0.24, 0.20), head=(-40, 0, -6), gaze=(1.6,))),
            (7.6, dict(handR=(-0.16, -0.60, 1.10), handL=(0.18, -0.62, 1.16), chest=(19, 0, 6), pelvis=(0, -0.26, 0.16))),
            (9.6, dict(handR=(-0.44, -0.44, 1.12), handL=(0.44, -0.46, 1.22), chest=(13, 0, 4), pelvis=(0, -0.12, 0.20), hips=(12, 0, -2))),
        ], 12, lag=dict(head=0.3))
        tear = Track(B, [
            (2.0, dict(chest=(-24, 0, 10), spine=(-14, 0, 0), head=(-34, 10, 0), handR=(-0.66, -0.10, 1.70), aimR=(-0.5, 0.3, 0.8), handL=(0.66, -0.10, 1.76), aimL=(0.5, 0.3, 0.8), pelvis=(0, 0.02, 0.16), gaze=(1.7,), rise=(0.0,))),
            (4.5, dict(handR=(-0.40, 0.0, 2.05), handL=(0.40, 0.0, 2.10), chest=(-10, 0, 40), pelvis=(0, 0.02, 0.30), rise=(0.40,))),
            (9.0, dict(chest=(-6, 0, 110), head=(-40, 0, 20), rise=(1.0,), gaze=(0.02,))),
        ], 10, end=False)
        return dict(
            idle=Clip(10, 1.6, hang, loop=True, wind=(0.40, 0.55, 0.05)),
            walk=Clip(12, 0.95, fly, loop=True, wind=(0.2, 3.2, 0.35)),
            attack=Clip(12, 0.70, attack, wind=lambda f: (0.2, 1.0 + 3.0 * math.exp(-((f - 6.3) / 1.6) ** 2), 0.2)),
            death=Clip(10, 0.9, tear, views=("front",), wind=lambda f: (0.3, 0.3, 0.4 + 5.0 * max(0, min(1, (f - 1) / 5)))),
        )

    def portrait(self):
        """Both claws reach out of the picture's sides, the jaw is open."""
        return dict(self.BASE, handR=(-0.54, -0.44, 1.46), handL=(0.52, -0.42, 1.60), chest=(6, 0, 0), spine=(4, 0, 0), head=(-4, 0, -4), pelvis=(0, 0, 0.12), hips=(0, 0, 0)), (1.6, 1.4, 0.3)
