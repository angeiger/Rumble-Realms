# SPDX-License-Identifier: GPL-3.0-or-later
"""Fragment of a golem: a wild, jagged lump that gallops on two long arms of rock like an ape. A splinter of crystal as
large as itself sticks in its back, and a single slit of light is its eye."""
import math

import numpy as np

from figures import stone as K
from figures.stone import CARVED, CORE, GLOW, IRON, STONE, STONE_DARK, Cracks, Rocky, Rune, Stones, layers, melt, ring
from hero.figure import Clip, idle
from hero.motion import TAU, Track, add, smooth
from hero.sdf import box, chain, field, noise, prism, step

SIDES = (("L", 1), ("R", -1))


def boulder(c, r, seed=0, n=13, turn=None, flat=0.3):
    """Freshly broken: fewer faces and sharper corners than the weathered stones of the great golem."""
    return K.boulder(c, r, seed, max(9, n - 2), turn, flat, 1.24)


def fresh(seed):
    return layers(seed, 0.21, 0.016, (14, -10), 0.004, 0.022)


class Unit(Rocky):
    HIT = 6
    PORTRAIT = dict(frame=2.7, ground=(0.5, 0.80), elevation=10, yaw=30)

    def build(self):
        self.detail = 0.88
        r = self.rig = self.body = Stones()
        b = r.bone
        b("root")
        b("pelvis", "root", (0, 0.40, 0.60))
        b("spine", "pelvis", (0, 0.28, 0.70))
        b("chest", "spine", (0, 0.06, 0.82))
        b("neck", "chest", (0, -0.24, 0.94))
        b("head", "neck", (0, -0.30, 0.95))
        b("jaw", "head", (0, -0.30, 0.86))
        for s, k in SIDES:
            b(f"clav{s}", "chest", (k * 0.12, -0.06, 0.98))
            b(f"arm{s}", f"clav{s}", (k * 0.38, -0.10, 0.98))
            b(f"fore{s}", f"arm{s}", (k * 0.60, 0.04, 0.66))
            b(f"hand{s}", f"fore{s}", (k * 0.62, -0.10, 0.30))
            b(f"thigh{s}", "pelvis", (k * 0.17, 0.42, 0.56))
            b(f"shin{s}", f"thigh{s}", (k * 0.27, 0.24, 0.34))
            b(f"foot{s}", f"shin{s}", (k * 0.28, 0.42, 0.11))
            b(f"toe{s}", f"foot{s}", (k * 0.29, 0.28, 0.04))
            b(f"slab{s}", "chest", (k * 0.2, 0.1, 1.1))
        b("shard", "chest", (0.03, 0.12, 1.10))
        b("chip", "spine", (0, 0.36, 0.86))
        r.hand_scale = 0.72
        r.burst = 0.42
        self.trunk()
        self.face()
        self.limbs(r)
        self.TOP = ("shard", (0, 0.20, 1.62))
        self.TIP = ("handR", tuple(r.grip_point("R")))
        r.fall = {
            "head": (0.9, 4.4, (-0.10, -1.02), (24, 30, -20), 0.0), "jaw": (0.7, 4.0, (0.34, -1.10), (170, 0, 40), 0.0), "shard": (0.7, 5.0, (0.42, -0.34), (66, 34, 60), 0.05),
            "slabL": (0.4, 4.6, (0.78, 0.24), (30, 90, 20), 0.0), "slabR": (0.4, 4.4, (-0.92, 0.10), (-20, -100, 0), 0.0), "chest": (1.2, 3.0, (-0.10, -0.02), (20, 24, 30), 0.0),
            "spine": (1.0, 3.2, (0.12, 0.46), (60, 20, 0), 0.0), "chip": (0.5, 4.8, (-0.42, 0.72), (80, 40, 10), 0.0), "pelvis": (1.1, 2.8, (-0.36, 0.44), (-40, 30, 10), 0.0),
            "armL": (0.5, 4.0, (0.92, -0.42), (60, 40, 0), 0.0), "armR": (0.4, 4.0, (-0.62, -0.62), (70, -30, 20), 0.0), "foreL": (0.4, 3.6, (0.62, -0.86), (90, 10, 50), 0.0),
            "foreR": (0.3, 3.8, (-1.08, -0.50), (84, 0, -40), 0.0), "handL": (0.3, 3.4, (1.12, -0.06), (40, 60, 0), 0.0), "handR": (0.2, 3.6, (-0.42, -1.12), (-50, 20, 30), 0.0),
            "thighL": (0.9, 2.6, (0.52, 0.52), (50, 20, 30), 0.0), "thighR": (0.8, 2.6, (-0.76, 0.52), (60, -20, -30), 0.0), "shinL": (0.8, 2.8, (0.72, 0.62), (70, 0, 40), 0.0), "shinR": (0.7, 3.0, (-0.98, 0.42), (80, 0, -60), 0.0),
            "footL": (0.8, 2.0, (0.36, 0.86), (0, 0, 40), 0.0), "footR": (0.7, 2.2, (-0.50, 0.90), (0, 0, -50), 0.0),
        }

    def stone(self, bone, base, seed=0, **kw):
        kw.setdefault("relief", fresh(seed))
        super().stone(bone, base, seed, **kw)

    def trunk(self):
        # A wedge: heavy and high in front, narrow behind. The plates of its back stand apart like broken roof tiles.
        core = melt([boulder((0, -0.02, 0.84), (0.33, 0.30, 0.26), 201, 13, (-14, 0, 0), 0.30), boulder((0, 0.17, 0.78), (0.25, 0.24, 0.20), 202, 12, flat=0.3)])
        self.stone("chest", core, 201, paint=STONE_DARK, glow=[Cracks([((-0.1, -0.22, 0.72), 0.30), ((-0.28, 0.1, 0.80), 0.26), ((0.28, 0.1, 0.8), 0.26)], 3.6, 0.030, 4)])
        for s, k in SIDES:
            pl = melt([boulder((k * 0.21, 0.06, 1.03), (0.25, 0.33, 0.115), 210 + k, 13, (-16, k * 27, k * 10), 0.3), boulder((k * 0.25, -0.17, 1.06), (0.16, 0.19, 0.09), 214 + k, 11, (12, k * 24, k * -8), 0.3)])
            pl = pl.u(chain([(k * 0.30, 0.22, 1.02), (k * 0.40, 0.40, 1.14)], [0.085, 0.012], n=1), k=0.0)
            self.stone(f"slab{s}", pl, 211 + k, glow=[Cracks([((k * 0.24, 0.02, 1.12), 0.30)], 3.4, 0.028, 7 + k)], moss=0.30)
        self.stone("spine", boulder((0, 0.32, 0.72), (0.22, 0.21, 0.17), 220, 12, flat=0.3), 220, glow=[Cracks([((0, 0.42, 0.75), 0.26)], 4.2, 0.026, 3)])
        self.stone("chip", melt([boulder((0.02, 0.33, 0.88), (0.19, 0.19, 0.085), 222, 11, (-28, 0, 10), 0.3), chain([(0, 0.38, 0.90), (0.0, 0.56, 1.02)], [0.08, 0.010], n=1)]), 222, moss=0.25)
        self.stone("pelvis", boulder((0, 0.42, 0.58), (0.20, 0.17, 0.14), 224, 12, flat=0.3), 224, paint=STONE_DARK)
        self.crystals("shard", [((0.02, 0.10, 0.98), (-0.05, 0.42, 1.80), 0.150), ((0.12, 0.14, 1.00), (0.34, 0.42, 1.44), 0.080), ((-0.10, 0.16, 0.98), (-0.34, 0.46, 1.34), 0.074), ((0.02, 0.26, 0.94), (0.06, 0.66, 1.26), 0.070)], power_=0.55)

    def face(self):
        """No face to speak of: a beak of rock, one slanting slit, a jaw of splinters."""
        sk = melt([boulder((0, -0.36, 0.95), (0.205, 0.22, 0.155), 230, 14, (10, 0, 0), 0.28), box((-0.02, -0.475, 1.035), (0.36, 0.22, 0.075), 0.012, (-20, -9, 6)), box((0.03, -0.50, 0.885), (0.30, 0.16, 0.080), 0.012, (8, -6, -5)),
                   chain([(0.0, -0.40, 1.05), (0.02, -0.30, 1.20), (0.05, -0.14, 1.30)], [0.075, 0.055, 0.004], n=2), chain([(-0.12, -0.38, 1.04), (-0.17, -0.26, 1.16)], [0.055, 0.004], n=1)])
        slit = lambda deep: prism([(-0.158, 0.036), (-0.045, 0.034), (0.030, 0.012), (0.155, 0.022), (0.045, -0.032), (-0.050, -0.018)], deep, 0.004, (-0.005, -0.525, 0.962), (0, -7, 2))
        eye, core = slit(0.10), slit(0.40).grow(-0.006)
        chip = layers(231, 0.09, 0.008, (4, 3), 0.004, 0.016)
        teeth = melt([chain([(x, -0.545 + abs(x) * 0.3, 0.855), (x * 1.02, -0.560 + abs(x) * 0.3, 0.855 - l)], [0.034, 0.004], n=1) for x, l in ((-0.13, 0.07), (-0.065, 0.095), (0.005, 0.06), (0.075, 0.10), (0.135, 0.065))])
        self.stone("head", melt([sk, teeth]).cut(eye.grow(0.014)), 230, relief=chip, r=0.03, res=0.0085, paint="#a59c88:stone", edge=1.4, deep=0.018,
                   over=[(eye.grow(0.026), "#0d0b10:stone", 0.95)], glow=[Cracks([((0.12, -0.46, 1.06), 0.12)], 5.0, 0.018, 3)])
        self.add(eye, GLOW, bone="head_g", res=0.006, over=[(core, "team_light:glow:2.2")])
        jaw = melt([boulder((0, -0.37, 0.775), (0.165, 0.19, 0.070), 235, 12, (8, 0, 0), 0.28)] + [chain([(x, -0.500 + abs(x) * 0.35, 0.80), (x, -0.530 + abs(x) * 0.35, 0.80 + l)], [0.032, 0.004], n=1) for x, l in ((-0.10, 0.085), (-0.03, 0.06), (0.04, 0.09), (0.105, 0.07))])
        self.stone("jaw", jaw, 235, relief=chip, r=0.03, res=0.0085, edge=1.4)
        self.add(box((0, -0.40, 0.835), (0.20, 0.16, 0.03), 0.01), GLOW, bone="head_g", res=0.010)

    def limbs(self, r):
        for s, k in SIDES:
            q = lambda x, y, z, k=k: (k * x, y, z)
            n = 240 if k > 0 else 260
            up = melt([boulder(q(0.45, -0.06, 0.95), (0.185, 0.20, 0.175), n, 13, (0, k * 20, 0), 0.3), boulder(q(0.54, 0.00, 0.78), (0.115, 0.125, 0.17), n + 1, 12, (0, k * -30, 0), 0.3)])
            up = up.u(chain([q(0.52, 0.0, 1.02), q(0.68, 0.06, 1.16)], [0.085, 0.006], n=1))
            self.stone(f"arm{s}", up, n, moss=0.24, glow=[Rune(1 if k < 0 else 4, q(0.50, -0.24, 0.95), q(0.55, -1, 0.05), 0.085, 0.017), Cracks([(q(0.58, 0.10, 0.80), 0.16)], 4.4, 0.022, n)])
            fo = melt([boulder(q(0.62, -0.01, 0.52), (0.150, 0.165, 0.225), n + 3, 13, (12, 0, 0), 0.3), boulder(q(0.66, 0.05, 0.62), (0.115, 0.125, 0.12), n + 4, 11, flat=0.3)])
            fo = fo.u(chain([q(0.62, 0.08, 0.62), q(0.67, 0.25, 0.72)], [0.080, 0.006], n=1))
            self.stone(f"fore{s}", fo, n + 3, paint=STONE if k > 0 else CARVED, glow=[Cracks([(q(0.62, -0.12, 0.50), 0.24)], 4.0, 0.026, n + 2)])
            if k < 0:
                self.on("foreR", ring(fo, r.at("foreR"), r.at("handR"), 0.24, 0.038, 0.160, 0.024), IRON, res=0.010, edge=1.3, over=[(lambda p: step(noise(p, 7, 9, 3), 0.15, 0.45), "rust", 0.7)])
            self.fist(r, s, k, n)
            th = boulder(q(0.24, 0.36, 0.45), (0.130, 0.165, 0.145), n + 7, 12, (30, 0, 0), 0.3)
            self.stone(f"thigh{s}", th, n + 7)
            sh = boulder(q(0.28, 0.33, 0.22), (0.095, 0.135, 0.115), n + 8, 12, (-40, 0, 0), 0.3)
            self.stone(f"shin{s}", sh, n + 8, paint=STONE_DARK)
            ft = melt([boulder(q(0.285, 0.40, 0.075), (0.125, 0.135, 0.085), n + 9, 12, flat=0.3)] + [chain([q(0.285 + x, 0.33, 0.055), q(0.285 + x * 1.5, 0.18 + abs(x) * 0.3, 0.022)], [0.052, 0.010], n=1) for x in (-0.075, 0.0, 0.075)])
            self.stone(f"foot{s}", ft.both(field(lambda p: 0.002 - p[:, 2])), n + 9, relief=layers(n, 0.09, 0.006, (5, 5), 0.005, 0.014), r=0.03)
        self.chains([((-0.70, -0.12, 0.42), "foreR")], n=4, link=0.095, thick=0.016)

    def fist(self, r, s, k, n):
        t, f = r.hand_axes(s)
        w = r.at(f"hand{s}")
        p = np.cross(f, t) * k
        ax = np.stack([t, p, f], 1).astype(np.float32)
        q = lambda a, b, c: w + t * a + p * b + f * c
        parts = [boulder(q(0, -0.02, 0.10), (0.170, 0.135, 0.135), n + 11, 13, ax, 0.28), boulder(q(0, 0, -0.03), (0.115, 0.115, 0.13), n + 12, 12, ax)]
        for a, l in ((0.118, 0.95), (0.040, 1.1), (-0.040, 1.05), (-0.115, 0.9)):
            parts.append(box(q(a, -0.015, 0.205), (0.074, 0.115 * l, 0.095 * l), 0.012, ax))
            parts.append(box(q(a, 0.075, 0.150), (0.070, 0.085, 0.110 * l), 0.012, ax))
        parts.append(box(q(0.150, 0.05, 0.10), (0.070, 0.085, 0.15), 0.012, ax))
        self.stone(f"hand{s}", melt(parts), n + 11, relief=layers(n + 13, 0.09, 0.010, (20, 10), 0.005, 0.020), glow=[Cracks([(q(0, -0.13, 0.08), 0.17)], 4.6, 0.020, n)])

    # ---- movement -------------------------------------------------------------------------

    #: at rest: on its knuckles, low in front, ready to leap
    BASE = dict(handL=(0.60, -0.60, 0.225), handR=(-0.58, -0.50, 0.225), handLspace=(1,), handRspace=(1,), aimL=(-0.55, -1, 0), aimR=(0.55, -1, 0), edgeL=(0.05, -0.15, -1), edgeR=(-0.05, -0.15, -1),
                elbowL=(1.0, 0.9, 0.2), elbowR=(-1.0, 0.9, 0.2), pelvis=(0, 0.02, -0.02), hips=(4, 0, 0), chest=(2, 0, 0), head=(-14, 0, -18), footL=(0.03, -0.05, 0), footR=(-0.03, 0.07, 0), yawL=(14,), yawR=(-16,),
                kneeL=(0.5, -1, 0), kneeR=(-0.5, -1, 0), glow=(1.0,))

    WAY = 1.05

    def bound(self, f):
        """Gallop on the knuckles: both arms reach and pull, the hind legs jump through behind them."""
        t = f / 12
        p = dict(self.BASE)
        for s, k in SIDES:
            u = (t + (0.05 if k > 0 else 0.0)) % 1            # arms: on the ground 0..0.42
            d = 0.42
            far = self.WAY * d
            if u < d:
                y, z, back = -0.92 + far * u / d, 0.0, 0.0
            else:
                q = (u - d) / (1 - d)
                y, z, back = -0.92 + far * (1 - smooth(q)), 0.30 * math.sin(math.pi * q) ** 0.9, math.sin(math.pi * min(1, q * 1.25))
            p[f"hand{s}"] = (k * (0.52 + 0.06 * back), y, 0.225 + z * 1.35)
            p[f"edge{s}"] = (0, -0.15 + 1.0 * back, -1)
            u = (t + 0.47 + (0.0 if k > 0 else 0.06)) % 1     # legs: on the ground 0.5..0.9
            d = 0.40
            far = self.WAY * d
            if u < d:
                y, z, a = -0.40 + far * u / d, 0.0, 30 * smooth(u / d, 0.55, 1)
            else:
                q = (u - d) / (1 - d)
                y, z, a = -0.40 + far * (1 - smooth(q)), 0.20 * math.sin(math.pi * q), 30 * (1 - smooth(q, 0, 0.6))
            p[f"foot{s}"] = (k * 0.05, y, z)
            p[f"pitch{s}"] = (a,)
        c = math.cos(TAU * (t - 0.20))                        # 1 = the arms carry, the back is arched, the hips are up
        hop = math.cos(2 * TAU * (t - 0.47))
        return add(p, pelvis=(0, -0.03 - 0.05 * math.sin(TAU * (t - 0.2)), 0.07 + 0.11 * c + 0.060 * hop), hips=(19 * c - 2, 0, 3), spine=(11 * c, 0, 0), chest=(5 * c - 3, 0, -2),
                   head=(-28 * math.cos(TAU * (t - 0.27)), 0, 6), jaw=(10 + 8 * math.cos(TAU * (t - 0.6)), 0, 0), glow=(0.0,))

    def clips(self):
        B = self.BASE
        self.CELL_WAY = self.WAY

        def alive(p, t):
            w = lambda n, ph=0.0: math.sin(TAU * (n * t + ph))
            return add(p, chest=(0.8 * w(1), 0, 1.5 * w(1, 0.2)), head=(2 * w(1, 0.3), 3 * w(1, 0.1), 5 * w(1, 0.15)), jaw=(7 + 6 * w(2, 0.1), 0, 0), pelvis=(0.012 * w(1), 0, 0.010 * w(1, 0.4)), glow=(0.012 * w(1),),
                       handL=(0, 0, -0.008 * w(1, -0.36)), handR=(0, 0, -0.008 * w(1, -0.36)))

        up = dict(elbowL=(1, 0.2, 0.2), elbowR=(-1, 0.2, 0.2))
        attack = Track(B, [
            (1.8, dict(pelvis=(0, 0.10, -0.16), hips=(-2, 0, 0), chest=(4, 0, 0), head=(-20, 0, -10), root=(0, 0.06, 0), handL=(0.60, -0.42, 0.225), handR=(-0.58, -0.36, 0.225), jaw=(4, 0, 0), footL=(0.05, -0.08, 0), footR=(-0.05, 0.02, 0))),
            (3.0, dict(edgeL=(0, -1, 0.3), edgeR=(0, -1, 0.3))),
            (4.3, dict(root=(0, -0.16, 0.34), pelvis=(0, 0.02, 0.0), hips=(-34, 0, 0), spine=(-14, 0, 0), chest=(-14, 0, 0), head=(26, 0, -10), handL=(0.34, -0.10, 1.66), handR=(-0.34, -0.06, 1.64), edgeL=(0, 0.4, 1), edgeR=(0, 0.4, 1), jaw=(30, 0, 0),
                       aimL=(-0.2, 1, 0.2), aimR=(0.2, 1, 0.2), footL=(0.04, 0.10, 0.04), footR=(-0.04, 0.16, 0.04), pitchL=(50,), pitchR=(56,), glow=(1.015,), **up)),
            (6.0, dict(root=(0, -0.30, 0), pelvis=(0, -0.04, -0.10), hips=(22, 0, 0), spine=(12, 0, 0), chest=(10, 0, 0), head=(-34, 0, -12), handL=(0.27, -1.12, 0.215), handR=(-0.25, -1.14, 0.215), edgeL=(0, -0.45, -1), edgeR=(0, -0.45, -1), jaw=(26, 0, 0),
                       aimL=(-0.3, -1, 0.4), aimR=(0.3, -1, 0.4), footL=(0.05, -0.12, 0), footR=(-0.05, 0.04, 0), pitchL=(0,), pitchR=(20,))),
            (7.4, dict(root=(0, -0.30, 0), pelvis=(0, -0.05, -0.13), handL=(0.28, -1.12, 0.215), handR=(-0.26, -1.14, 0.215), head=(-28, 0, -12))),
            (9.6, dict(root=(0, -0.12, 0.06), handL=(0.50, -0.80, 0.28), handR=(-0.50, -0.72, 0.30), hips=(6, 0, 0), chest=(4, 0, 0), spine=(2, 0, 0), jaw=(8, 0, 0))),
        ], 12, lag=dict(head=0.25))

        def dying(f):
            t = Track(B, [(0.6, dict(chest=(-14, 8, 0), head=(-20, 0, 10), pelvis=(0, 0.05, 0.03), jaw=(34, 0, 0), glow=(1.03,))), (2.2, dict(glow=(0.80,)))], 10, end=False).at(f)
            return {**t, "dead": (f,)}

        return dict(
            idle=idle(B, seconds=1.6, amount=0.0, extra=alive),
            walk=Clip(12, 0.62, self.bound, loop=True),
            attack=Clip(12, 0.70, attack),
            death=Clip(10, 1.0, dying, views=("front",)),
        )

    def portrait(self):
        return dict(self.BASE, head=(-16, 4, -10), jaw=(16, 0, 0), handL=(0.70, -0.62, 0.225), handR=(-0.66, -0.56, 0.225), chest=(-4, 0, 0)), (0.5, 0.8, 0)
