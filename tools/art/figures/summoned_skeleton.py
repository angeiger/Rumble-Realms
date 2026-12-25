# SPDX-License-Identifier: GPL-3.0-or-later
"""Summoned skeleton: charred bones split by green fire, horns and bone thorns, claws instead of weapons."""
import math

import numpy as np

from figures.bones import BoneBody, Bones, collapse
from hero.cloth import holes, pleats, torn
from hero.dress import hug, robe, robe_hold
from hero.figure import Clip, Figure
from hero.motion import Track, add, walk
from hero.rig import unit
from hero.sdf import cells, chain, ell, field, noise, step, union

CHAR = "#272a35:bone"
FIRE = "#35f070:glow:1.9"
EMBER = "#3fe070:glow:1.5"
EYES = "#6cff8c:glow:1.7"


def cracks(scale=7, width=0.0050, seed=0, lo=-0.10, hi=0.20):
    """Net of glowing cracks that shows only in some places."""

    def f(p):
        q = p + 0.022 * np.stack([noise(p, 13, seed + i) for i in range(3)], 1)
        a, b = cells(q, scale, seed)
        return step(b - a, width, width * 0.35) * step(noise(p, 5.5, seed + 7), lo, hi)

    return f


class Unit(Figure):
    HIT = 6
    PORTRAIT = dict(frame=2.05, ground=(0.5, 1.14))
    TIP = ("chest", (0, -0.1, 1.42))

    def build(self):
        b = self.body = self.rig = BoneBody(shoulders=1.12, armlen=1.16, head=1.02, hands=1.12, leg=0.97)
        k = self.bones = Bones(b, fat=1.12, rough=1.6, seed=3)
        halo = lambda p: 0.6 * cracks(7, 0.0150, 0)(p)
        k.hand = lambda side, shape, claws=0.0, make=k.hand: make(side, shape, 1.38, claws)
        k.add_to(self, CHAR, over=[(lambda p: 0.5 * step(noise(p, 9, 5, 2), 0.0, 0.5), "#5a606d:bone"), (halo, "#12803c:glow:0.6"), (cracks(), FIRE)],
                 hands=("claw", "claw"), claws=0.078, missing=((6, 1), (4, -1)), skip=("head", "jaw"))
        self.skull(b, k)
        self.thorns(b, k)
        # Green fire where the heart was.
        core = union([ell(b._p(0, 0.0, 1.43), (0.036, 0.034, 0.060)), ell(b._p(0.015, 0.0, 1.50), (0.024, 0.024, 0.055)), ell(b._p(-0.022, -0.005, 1.37), (0.022, 0.022, 0.036))], 0.03)
        self.add(core.disp(lambda p: 0.020 * noise(p, 22, 2, 2), 0.02), EMBER, bone="chest", res=0.010, over=[(lambda p: step(noise(p, 16, 8), 0.0, 0.3), FIRE)])
        self.rags(b, k)

    @staticmethod
    def scar(k, w):
        """Cracks of the skull: on the dome and the temples, the face stays clear."""
        net, z0 = cracks(8, w, 4, -0.2, 0.2), k.hq(0, 0, 0)
        return lambda p: net(p) * np.maximum(step(p[:, 2] - z0[2], 0.150, 0.172), step(p[:, 1] - z0[1], -0.045, -0.015))

    def skull(self, b, k):
        s, q = b.head_size, k.hq
        skull = k.skull(brow=1.35, gone=(4,), crack=False)
        for d in (1, -1):  # fangs
            skull = skull.u(chain([q(d * 0.024, -0.090, 0.050), q(d * 0.026, -0.097, 0.026), q(d * 0.024, -0.094, 0.006)], [0.0085 * s, 0.0065 * s, 0.0015 * s], n=3), k=0.003)
        horns = [chain([q(0.052, -0.030, 0.222), q(0.105, -0.010, 0.262), q(0.150, 0.045, 0.300), q(0.150, 0.110, 0.365), q(0.118, 0.130, 0.435)], np.array([0.030, 0.027, 0.021, 0.013, 0.003]) * s, n=5),
                 chain([q(-0.052, -0.030, 0.222), q(-0.105, -0.010, 0.262), q(-0.150, 0.045, 0.300), q(-0.156, 0.085, 0.338)], np.array([0.030, 0.027, 0.022, 0.017]) * s, n=5)]
        ring = lambda p: 0.0024 * np.sin(np.linalg.norm(p - q(0, -0.02, 0.18).astype(np.float32), axis=1) * 190)
        small = [chain([q(d * 0.030, -0.074, 0.212), q(d * 0.036, -0.088, 0.246), q(d * 0.034, -0.078, 0.276)], np.array([0.014, 0.010, 0.002]) * s, n=3) for d in (1, -1)]
        f = skull.u(union(horns).disp(ring, 0.006), k=0.02 * s).u(*small, k=0.012 * s)
        trims = [(lambda p: 0.5 * step(noise(p, 9, 5, 2), 0.0, 0.5), "#5a606d:bone"), (lambda p: 0.6 * self.scar(k, 0.011)(p), "#12803c:glow:0.6"), (self.scar(k, 0.0040), FIRE)]
        horn = field(lambda p: 0.215 * s + q(0, 0, 0)[2] - p[:, 2] + 0.6 * np.maximum(0, 0.085 - np.abs(p[:, 0])))
        self.add(f, CHAR, bone="head", res=0.0052, over=trims + [(horn, "#6a6458:bone"), (k.sockets(0.002), "#0b2414:glow:0.5")])
        self.add(union([ell(c + np.array([0, -0.016, 0]) * s, np.array([0.0150, 0.010, 0.0105]) * s, (0, d * 16, 0)) for c, d in zip(k.eyes_at(), (1, -1))]), EYES, bone="head", res=0.004)
        jaw = k.jaw(gone=(5,))
        for d in (1, -1):
            jaw = jaw.u(chain([q(d * 0.031, -0.082, 0.012), q(d * 0.034, -0.092, 0.040), q(d * 0.033, -0.088, 0.064)], [0.0085 * s, 0.0065 * s, 0.0015 * s], n=3), k=0.003)
            jaw = jaw.u(chain([q(d * 0.055, -0.020, 0.012), q(d * 0.066, -0.010, -0.016), q(d * 0.066, 0.012, -0.036)], [0.012 * s, 0.009 * s, 0.002 * s], n=3), k=0.01)
        jaw = jaw.u(chain([q(0, -0.094, -0.008), q(0, -0.108, -0.034), q(0, -0.100, -0.060)], [0.013 * s, 0.009 * s, 0.002 * s], n=3), k=0.01)
        self.add(jaw, CHAR, bone="jaw", res=0.0052, over=trims)

    def thorns(self, b, k):
        """Jagged growths on the back, shoulders and elbows."""
        rnd = np.random.RandomState(4)
        tip = (lambda p: step(noise(p, 20, 2), -0.2, 0.5) * 0.6, "#6a6458:bone")
        spikes = []
        for i, (z, ln) in enumerate(((1.60, 0.12), (1.53, 0.19), (1.45, 0.22), (1.37, 0.17), (1.29, 0.10))):
            c = k.spine_at(z) + (0, 0.06, 0)
            side = (-1) ** i * 0.10
            spikes.append(chain([b._p(*c), b._p(*(c + np.array([side * 0.4, 0.75, 0.30]) * ln * 0.55)), b._p(*(c + np.array([side, 0.85, 0.85]) * ln))], [0.022, 0.016, 0.002], n=4))
        self.add(union(spikes), CHAR, bone="chest", over=[tip], res=0.009)
        for s, d in (("L", 1), ("R", -1)):
            sh, el = b.at(f"arm{s}"), b.at(f"fore{s}")
            out = []
            for (x, y, z), ln in (((0.45, 0.10, 0.9), 0.20), ((0.95, 0.25, 0.42), 0.15), ((0.05, 0.45, 0.9), 0.13)):
                v = unit((d * x, y, z)) * ln * (1 if d < 0 else 0.8)
                a = sh + unit((d * x, y, z)) * 0.015
                out.append(chain([a, a + v * 0.55 + (0, 0.012, 0), a + v + (0, 0.05, 0.0)], [0.026, 0.017, 0.002], n=3))
            self.add(union(out, 0.012), CHAR, bone=f"clav{s}", over=[tip], res=0.0085)
            u = unit(el - b.at(f"hand{s}"))
            self.add(chain([el, el + u * 0.07 + (0, 0.02, 0), el + u * 0.135 + (0, 0.015, 0.03)], [0.022, 0.016, 0.002], n=3), CHAR, bone=f"fore{s}", over=[tip], res=0.0085)

    def rags(self, b, k):
        hips = k.hips()
        self.solid(hips.grow(0.012), "pelvis", 0.006)
        # Wide torn skirt, open over the right thigh; its cloth is held by a rope.
        g = robe(b, top=1.075, bottom=0.36, r0=0.016, flare=0.17, over=hips.grow(0.022), nu=11, nv=22)
        slit = lambda v: 0.42 * np.exp(-((v - 0.71) / 0.045) ** 2) + 0.36 * np.exp(-((v - 0.27) / 0.035) ** 2)
        rag = torn(0.42, 13, 6)
        self.drape(g, robe_hold(11, 0.25), "team", inside="team_dark", nu=56, nv=120, closed=True, pleats=pleats(9, 0.017, 0.1, 3), hem=lambda v: rag(v) - slit(v),
                   holes=holes(0.40, 10, 5, 0.4), only=("pelvis",), air=0.8)
        rope = hips.grow(0.044).both(field(lambda p: np.abs(p[:, 2] - b._p(0, 0, 1.066)[2] - 0.05 * p[:, 0]) - 0.017), 0.01)
        self.add(rope.disp(lambda p: 0.006 * np.sin(np.arctan2(p[:, 0], p[:, 1]) * 46 + p[:, 2] * 160), 0.01), "#4a4034:leather", bone="pelvis", res=0.0085)
        # Shawl over the left shoulder, knotted in front, its end hangs down the back.
        body = k.shoulders()
        band = field(lambda p: np.abs((p[:, 2] - b._p(0, 0, 1.50)[2]) - 0.52 * p[:, 0]) - 0.075 - 0.022 * noise(p, 13, 3) - 0.03 * (p[:, 1] > 0.0))
        sash = body.grow(0.034).disp(lambda p: 0.012 * np.sin((p[:, 2] - 0.52 * p[:, 0]) * 105 + 2 * noise(p, 6)) + 0.005 * noise(p, 16), 0.02).both(band, 0.02)
        sash = sash.cut(body.grow(0.014), 0.004)
        self.sash = sash
        self.add(sash, "team", bone="chest", res=0.009)
        self.solid(body.grow(0.03), "chest", 0.012)
        g = np.zeros((11, 7, 3))
        for i in range(11):
            for j in range(7):
                u, v = i / 10, j / 6 - 0.5
                g[i, j] = b._p(0.085 - 0.03 * u + v * (0.25 + 0.05 * u), 0.15 + 0.03 * u, 1.555 + 0.13 * v * (1 - u) - 0.86 * u)
        g = hug(g, body.u(sash), 0.012)
        self.drape(g, (1, 0.9, 0.4, 0.1) + (0,) * 7, "team", inside="team_dark", nu=60, nv=46, pleats=pleats(3, 0.022, 0.1, 5), hem=torn(0.45, 5, 9),
                   holes=holes(0.42, 8, 4, 0.35), only=("chest",), air=0.9)

    # ---- movement -------------------------------------------------------------------------

    #: crouches like a beast of prey, claws spread
    BASE = dict(pelvis=(0, 0.10, -0.20), hips=(20, 0, -8), spine=(10, 0, -2), chest=(10, 0, -2), neck=(-2, 0, 2), head=(-52, 0, 4), jaw=(14, 0, 0),
                handR=(-0.52, -0.40, 1.16), aimR=(0.85, -0.10, 0.45), edgeR=(-0.25, -0.90, -0.10), elbowR=(-0.9, 0.5, 0.3),
                handL=(0.50, -0.46, 1.24), aimL=(-0.85, -0.10, 0.45), edgeL=(0.2, -0.90, 0.10), elbowL=(0.9, 0.5, 0.3),
                footL=(0.10, -0.16, 0), footR=(-0.10, 0.16, 0), yawL=(20,), yawR=(-34,), kneeL=(0.55, -1, 0), kneeR=(-0.6, -1, 0))

    RUN = dict(BASE, pelvis=(0, 0.04, -0.10), hips=(16, 0, 0), spine=(14, 0, 0), chest=(14, 0, 0), head=(-46, 0, 0), jaw=(18, 0, 0),
               handR=(-0.44, -0.30, 1.16), handL=(0.44, -0.30, 1.16), footL=(0, 0, 0), footR=(0, 0, 0), yawL=(12,), yawR=(-12,))
    CELL_WAY = 0.90 / 0.42

    def run(self, f):
        """Low hunting run; the arms reach far, head and shoulders jerk."""
        t = f / 12
        w = lambda n, ph=0.0: math.sin(2 * math.pi * (n * t + ph))
        jerk = lambda n, ph: math.copysign(abs(w(n, ph)) ** 0.35, w(n, ph))
        p = walk(self.RUN, t, stride=0.90, lift=0.20, bounce=0, lean=14, crouch=0.05, arms=0.25, duty=0.42, turn=17, head=0.8, width=0.03)
        return add(p, pelvis=(0, 0, -0.04 * math.cos(4 * math.pi * (t - 0.21))), head=(3 * jerk(3, 0.1), 9 * jerk(1, 0.3), 6 * jerk(2, 0.6)), jaw=(9 * jerk(3, 0.4), 0, 0),
                   chest=(0, 5 * w(1, 0.05), 0), clavL=(0, 10 * max(0, w(1, 0.0)), 0), clavR=(0, 10 * max(0, w(1, 0.5)), 0))

    def lurk(self, f):
        """Stands on the spot, but never still: the head snaps round, the claws open and close."""
        t = f / 8
        w = lambda n, ph=0.0: math.sin(2 * math.pi * (n * t + ph))
        snap = lambda n, ph: math.tanh(4.5 * w(n, ph))
        return add(self.BASE, pelvis=(0.018 * w(1), 0, 0.014 * w(2)), chest=(2.5 * w(2, 0.1), 0, 4 * w(1, 0.1)), head=(4 * snap(2, 0.2), 9 * snap(1, 0.05), 11 * snap(1, 0.3)), jaw=(8 * snap(2, 0.0), 0, 0),
                   handR=(0, 0.02 * w(1, 0.3), 0.035 * w(2, 0.1)), handL=(0, 0.02 * w(1, 0.6), 0.035 * w(2, 0.5)), edgeR=(0, 0, 0.2 * w(2)), edgeL=(0, 0, 0.2 * w(2, 0.4)))

    def clips(self):
        B = self.BASE
        fall = Track(B, [(0.7, dict(chest=(-8, 6, -20), spine=(-6, 0, -6), head=(-52, 10, -20), jaw=(40, 0, 0), pelvis=(0, 0.14, -0.12), handR=(-0.66, -0.12, 1.50), handL=(0.66, -0.16, 1.50))),
                         (2.0, dict(chest=(-14, 6, -26)))], 10, end=False)
        return dict(
            idle=Clip(8, 1.6, self.lurk, loop=True, wind=(0.55, 1.3, 0.1)),
            walk=Clip(12, 0.59, self.run, loop=True, wind=(0, 2.0, 0.1)),
            # Leaps up and tears down with the right claw, then with the left one.
            attack=Clip(12, 0.70, Track(B, [
                (2.6, dict(pelvis=(0, 0.16, -0.30), hips=(30, 0, -18), chest=(6, 0, -30), head=(-40, 0, 34), jaw=(4, 0, 0), handR=(-0.58, 0.05, 1.62), aimR=(0.5, -0.1, 0.8), edgeR=(-0.3, 0.1, 0.95),
                           handL=(0.42, -0.50, 1.34), elbowR=(-1, 0.4, -0.1))),
                (4.3, dict(pelvis=(0, 0.02, -0.02), hips=(14, 0, -22), chest=(-8, 0, -36), handR=(-0.54, 0.0, 1.88), edgeR=(-0.1, -0.35, 0.95), footL=(0.10, -0.34, 0.14), pitchL=(-10,), jaw=(30, 0, 0))),
                (6.0, dict(pelvis=(0, -0.26, -0.22), hips=(24, 0, 6), spine=(16, 0, 8), chest=(18, 0, 16), head=(-46, 0, -12), jaw=(42, 0, 0), handR=(-0.26, -0.66, 1.40), aimR=(0.55, -0.35, 0.6), edgeR=(0.1, -0.85, -0.55),
                           elbowR=(-0.9, 0.3, 0.4), handL=(0.60, -0.02, 1.50), edgeL=(0.4, 0.0, 0.9), footL=(0.10, -0.52, 0), pitchL=(0,), pitchR=(34,))),
                (7.2, dict(handR=(0.02, -0.52, 1.06), edgeR=(0.35, -0.5, -0.85), chest=(24, 0, 24), pelvis=(0, -0.28, -0.24))),
                (8.6, dict(handR=(-0.24, -0.20, 1.04), handL=(0.18, -0.66, 1.34), edgeL=(-0.1, -0.85, -0.5), elbowL=(0.9, 0.3, 0.4), chest=(22, 0, -14), spine=(16, 0, -6), head=(-46, 0, 14), jaw=(22, 0, 0))),
                (9.8, dict(handL=(0.10, -0.50, 1.04), chest=(20, 0, -14), pelvis=(0, -0.16, -0.22), footL=(0.10, -0.40, 0), pitchR=(16,))),
            ], 12, lag=dict(head=0.25)), wind=(0, 0.7, -0.2)),
            death=Clip(10, 1.20, collapse(self.rig, fall.at, 10, 1.20, start=1.0, push=(0, 0.3, 0.8), burst=0.26, g=6.6, seed=8, kicks=dict(head=(0.15, -0.75, 1.2), foreR=(-0.15, 0.1, 0.7), handR=(-0.25, -0.2, 0.6))),
                       views=("front",), ground=True, wind=(0, 0.2, 0.3)),
        )

    def portrait(self):
        """Claws spread beside the head, jaw torn open."""
        return dict(self.BASE, pelvis=(0, 0.06, -0.13), hips=(14, 0, -10), spine=(8, 0, 0), chest=(8, -5, -4), head=(-20, 8, -4), jaw=(34, 0, 0), handR=(-0.56, -0.36, 1.80), edgeR=(-0.25, -0.35, 0.9),
                    aimR=(0.9, -0.25, 0.1), elbowR=(-1, 0.4, -0.7), handL=(0.50, -0.50, 1.30), edgeL=(0.3, -0.6, 0.6), aimL=(-0.9, -0.2, 0.3), elbowL=(1, 0.3, -0.5),
                    footL=(0.16, -0.18, 0), footR=(-0.16, 0.14, 0)), (0.9, 0.9, 0.3)
