# SPDX-License-Identifier: GPL-3.0-or-later
"""Stone golem: ancient colossus of broken, layered rock, stooped like a gorilla. Light in team colour burns in its cracks
and runes, crystals grow out of its back, and it wears what is left of the temple it guarded: a column, irons, a banner."""
import math

import numpy as np

from figures.stone import CARVED, CORE, GLOW, IRON, STONE, STONE_DARK, Cracks, Rocky, Rune, Stones, boulder, carve, layers, melt, one_bone, ragged, ring, sheet
from hero.cloth import pleats
from hero.dress import hug
from hero.figure import Clip, idle
from hero.motion import Track, add, walk
from hero.sdf import F, S, box, ell, field, lathe, noise, step

SIDES = (("L", 1), ("R", -1))


class Unit(Rocky):
    HIT = 6
    PORTRAIT = dict(frame=3.3, ground=(0.5, 0.86), elevation=8, yaw=26)

    def build(self):
        self.detail = 0.80
        r = self.rig = self.body = Stones()
        b = r.bone
        b("root")
        b("pelvis", "root", (0, 0.12, 0.70))
        b("spine", "pelvis", (0, 0.12, 0.84))
        b("chest", "spine", (0, 0.10, 1.02))
        b("neck", "chest", (0, -0.12, 1.40))
        b("head", "neck", (0, -0.30, 1.40))
        b("jaw", "head", (0, -0.42, 1.34))
        for s, k in SIDES:
            b(f"clav{s}", "chest", (k * 0.16, 0.05, 1.42))
            b(f"arm{s}", f"clav{s}", (k * 0.54, 0.02, 1.42))
            b(f"fore{s}", f"arm{s}", (k * 0.79, 0.09, 1.01))
            b(f"hand{s}", f"fore{s}", (k * 0.85, -0.05, 0.64))
            b(f"thigh{s}", "pelvis", (k * 0.24, 0.12, 0.66))
            b(f"shin{s}", f"thigh{s}", (k * 0.31, -0.04, 0.40))
            b(f"foot{s}", f"shin{s}", (k * 0.33, 0.06, 0.15))
            b(f"toe{s}", f"foot{s}", (k * 0.35, -0.14, 0.04))
            b(f"pec{s}", "chest", (k * 0.22, -0.2, 1.2))
            b(f"up{s}", f"arm{s}", (k * 0.66, 0.05, 1.2))
        b("hump", "chest", (0, 0.2, 1.5))
        b("block", "armR", (-0.6, 0, 1.6))
        r.hand_scale = 1.0
        self.trunk(r)
        self.head(r)
        self.arms(r)
        self.legs(r)
        self.relics(r)
        self.cloth(r)
        self.TOP = ("hump", (0, 0.05, 1.98))
        self.TIP = ("handR", tuple(r.grip_point("R")))
        self.rubble(r)

    # ---- rock -----------------------------------------------------------------------------

    def trunk(self, r):
        core = melt([boulder((0, 0.08, 1.20), (0.48, 0.36, 0.36), 1, 17), boulder((0.24, 0.22, 1.10), (0.24, 0.22, 0.30), 2, 13), boulder((-0.25, 0.20, 1.10), (0.24, 0.24, 0.28), 5, 13)])
        self.core = core
        self.stone("chest", core, 1, glow=[Cracks([((0, -0.30, 1.05), 0.34), ((0, 0.42, 1.08), 0.34)], 3.0, 0.030, 2)])
        for s, k in SIDES:
            p = melt([boulder((k * 0.215, -0.215, 1.20), (0.25, 0.19, 0.24), 11 + k, 14, (18, 0, -k * 14)), boulder((k * 0.33, -0.10, 1.05), (0.17, 0.18, 0.19), 16 + k, 12)])
            self.stone(f"pec{s}", p, 7 + k, glow=[Rune(0, (k * 0.215, -0.38, 1.18), (k * 0.10, -1, 0.10), 0.115, 0.018)] if k < 0 else
                       [Cracks([((k * 0.2, -0.38, 1.2), 0.24)], 3.6, 0.022, 9)], moss=0.1)
        h = melt([boulder((0, 0.17, 1.52), (0.44, 0.34, 0.29), 21, 17, (-14, 0, 0)), boulder((0.26, 0.30, 1.42), (0.22, 0.20, 0.24), 23, 13), boulder((-0.22, 0.34, 1.40), (0.24, 0.18, 0.25), 25, 13)])
        self.hump = h
        self.stone("hump", h, 21, glow=[Cracks([((-0.10, 0.46, 1.42), 0.36), ((0.05, 0.02, 1.78), 0.22)], 2.9, 0.030, 5)], moss=0.34)
        self.crystals("hump", [((0.00, 0.28, 1.58), (-0.10, 0.66, 2.24), 0.125), ((0.17, 0.24, 1.60), (0.36, 0.42, 2.02), 0.078), ((-0.20, 0.28, 1.56), (-0.46, 0.62, 1.86), 0.084),
                               ((0.10, 0.42, 1.46), (0.20, 0.90, 1.86), 0.084), ((-0.12, 0.44, 1.40), (-0.22, 0.88, 1.52), 0.066), ((0.26, 0.40, 1.42), (0.52, 0.74, 1.62), 0.058),
                               ((-0.11, 0.14, 1.70), (-0.21, 0.13, 1.96), 0.048), ((0.09, 0.12, 1.72), (0.13, 0.06, 1.90), 0.036)])
        belly = melt([boulder((0, 0.06, 0.90), (0.33, 0.27, 0.19), 31, 15), boulder((0.12, -0.10, 0.92), (0.19, 0.16, 0.13), 32, 12), boulder((-0.14, -0.09, 0.86), (0.18, 0.16, 0.12), 33, 12)])
        self.stone("spine", belly, 31, paint=STONE_DARK, glow=[Cracks([((0, -0.2, 0.93), 0.30), ((0, 0.32, 0.92), 0.24)], 3.6, 0.026, 3)])
        pel = melt([boulder((0, 0.12, 0.69), (0.37, 0.29, 0.17), 41, 15), boulder((0, -0.10, 0.66), (0.20, 0.13, 0.13), 42, 12)])
        self.pel = pel
        self.stone("pelvis", pel, 41)

    def head(self, r):
        """Mask of an idol: heavy brow, slits of light, cheek plates, a jaw of its own."""
        q = lambda x, y, z: (x * 1.08, (y + 0.4) * 1.08 - 0.49, (z - 1.4) * 1.08 + 1.43)
        skull = melt([boulder(q(0, -0.40, 1.47), (0.170, 0.21, 0.165), 51, 15), box(q(0, -0.545, 1.435), (0.235, 0.10, 0.17), 0.02)])
        brow = melt([box(q(k * 0.082, -0.590, 1.520), (0.205, 0.155, 0.085), 0.016, (-14, k * -24, k * -14)) for k in (1, -1)] + [box(q(0, -0.50, 1.605), (0.085, 0.26, 0.10), 0.018, (-18, 0, 0))])
        cheek = melt([box(q(k * 0.128, -0.565, 1.375), (0.095, 0.135, 0.165), 0.016, (6, k * 10, k * -20)) for k in (1, -1)] + [box(q(0, -0.625, 1.415), (0.060, 0.085, 0.165), 0.014, (-10, 0, 0))])
        eye = melt([box(q(k * 0.077, -0.585, 1.455), (0.112, 0.060, 0.032), 0.006, (0, k * -25, k * -10)) for k in (1, -1)])
        mask = melt([skull, brow, cheek]).cut(eye.grow(0.012))
        chip = layers(52, 0.07, 0.006, (4, 3), 0.004, 0.012)
        self.stone("head", mask, 51, relief=chip, res=0.0070, r=0.03, paint="#a59c88:stone", glow=[Rune(3, q(0, -0.60, 1.60), (0, -0.55, 0.85), 0.040, 0.009)], deep=0.016,
                   over=[(eye.grow(0.024), "#0d0b10:stone", 0.95)], edge=1.4)
        self.add(eye, CORE, bone="head_g", res=0.0065)
        jaw = melt([boulder(q(0, -0.50, 1.275), (0.150, 0.150, 0.072), 55, 12, (10, 0, 0))] + [box(q(x, -0.612 + abs(x) * 0.35, 1.325), (0.042, 0.042, 0.050), 0.008, (0, 0, x * 200)) for x in (-0.085, -0.03, 0.03, 0.085)])
        self.stone("jaw", jaw, 55, relief=chip, res=0.0085, r=0.03, edge=1.4)
        self.add(ell(q(0, -0.47, 1.335), (0.10, 0.10, 0.03)), GLOW, bone="head_g", res=0.010)

    def arms(self, r):
        for s, k in SIDES:
            q = lambda x, y, z, k=k: (k * x, y, z)
            n = 60 if k > 0 else 80
            # Shoulder: the greatest boulders of all, roof slabs lie on them.
            sh = melt([boulder(q(0.63, 0.02, 1.47), (0.33, 0.34, 0.29), n + 1, 17, (0, k * 24, 0)), boulder(q(0.60, -0.02, 1.66), (0.27, 0.29, 0.10), n + 2, 13, (0, k * 20, 12)), boulder(q(0.78, 0.00, 1.40), (0.17, 0.25, 0.21), n + 3, 12)])
            g = [Rune(2, q(0.66, -0.30, 1.42), q(0.35, -1, 0.05), 0.125, 0.019)] if k < 0 else [Cracks([(q(0.72, -0.25, 1.45), 0.26), (q(0.72, 0.30, 1.4), 0.26)], 3.0, 0.028, 8)]
            if k < 0:
                g += [Rune(5, q(0.955, 0.02, 1.42), q(1, 0.0, 0.10), 0.115, 0.019), Rune(1, q(0.66, 0.34, 1.44), q(0.3, 1, 0.05), 0.125, 0.019)]
            self.stone(f"arm{s}", sh, n + 1, glow=g, moss=0.36)
            up = melt([boulder(q(0.72, 0.06, 1.12), (0.165, 0.185, 0.20), n + 5, 14), boulder(q(0.70, 0.02, 1.22), (0.17, 0.17, 0.14), n + 6, 12)])
            self.stone(f"up{s}", up, n + 5, paint=STONE_DARK, glow=[Cracks([(q(0.72, 0.0, 1.14), 0.4)], 4.0, 0.020, n)])
            if k > 0:
                fo = melt([boulder(q(0.82, 0.03, 0.85), (0.205, 0.215, 0.235), n + 7, 16), boulder(q(0.90, 0.02, 0.92), (0.15, 0.19, 0.17), n + 8, 12), boulder(q(0.80, 0.13, 0.98), (0.14, 0.12, 0.13), n + 9, 11)])
                self.fore = fo
                self.stone("foreL", fo, n + 7, glow=[Cracks([(q(0.9, -0.12, 0.86), 0.28), (q(0.95, 0.2, 0.86), 0.2)], 3.6, 0.022, 4)], moss=0.1)
            else:
                self.column(r)
            self.fist(r, s, k, n)

    def column(self, r):
        """The right forearm is the stump of a temple column."""
        a, b = np.array([-0.775, 0.115, 1.06]), np.array([-0.862, -0.075, 0.60])
        d = (b - a) / np.linalg.norm(b - a)
        n = float(np.linalg.norm(b - a))
        from hero.rig import frame, mat
        m = mat(frame(d, (1, 0, 0)), a)
        ang = lambda p: np.arctan2(p[:, 1], p[:, 0])
        drum = lathe([(0, -0.05), (0.165, -0.05), (0.160, 0.10), (0.172, n - 0.13), (0.205, n - 0.115), (0.212, n - 0.075), (0.190, n - 0.06), (0.225, n - 0.03), (0.228, n + 0.02), (0, n + 0.02)], r=0.004)
        flute = lambda p: -0.017 * step(np.cos(ang(p) * 11), -0.25, 0.55) * step(p[:, 2], n - 0.135, n - 0.155) - 0.05 * step(noise(p, 5, 6, 2) + 0.9 * step(p[:, 2], 0.10, -0.05), 0.35, 0.42) + 0.004 * noise(p, 16, 2, 2)
        f = carve(drum, flute, 0.06)
        cut = boulder((0, 0, 0.18), (0.26, 0.26, 0.34), 90, 15, flat=0.12)
        f = f.both(cut, 0.0)
        self.outline("foreR", self.add(f, CARVED, bone="foreR", frame=m, res=0.0105, ao=drum, edge=1.3, wash=1.2, over=[(lambda p: step(noise(p, 5, 7, 3) + 0.4 * step(p[:, 2], 0.2, 0.0), 0.35, 0.6), "#5d6b2c:fur", 0.7)]))
        net = Cracks([((0, 0, 0.02), 0.30)], 3.0, 0.022, 12)
        self.rig.bone("foreR_g", "foreR", self.rig.at("foreR"))
        self.rig.light["foreR"] = tuple((a + b) / 2)

        def glow(p):
            e = np.abs(f(p) + 0.010) - 0.012
            near = np.where(e < 0.02)[0]
            if len(near):
                e[near] = np.maximum(e[near], net(p[near]))
            return e
        self.add(S(glow, f.lo, f.hi), GLOW, bone="foreR_g", frame=m, res=0.0105)
        self.solid(self.moved(drum, m), "foreR", 0.01)

    @staticmethod
    def moved(f, m):
        return f.at(m[:3, 3], m[:3, :3].astype(F))

    def fist(self, r, s, k, n):
        t, f = r.hand_axes(s)
        w = r.at(f"hand{s}")
        p = np.cross(f, t) * k  # out of the palm
        ax = np.stack([t, p, f], 1).astype(F)
        q = lambda a, b, c: w + t * a + p * b + f * c
        back = boulder(q(0, -0.045, 0.165), (0.235, 0.165, 0.185), n + 11, 15, ax)
        parts = [back, boulder(q(0, 0.0, 0.04), (0.17, 0.16, 0.10), n + 12, 12, ax)]
        for i, (a, l) in enumerate(((0.155, 0.95), (0.052, 1.08), (-0.052, 1.05), (-0.152, 0.90))):
            parts.append(box(q(a, -0.02, 0.305), (0.098, 0.150 * l, 0.125 * l), 0.022, ax))
            parts.append(box(q(a, 0.105, 0.235), (0.094, 0.115, 0.150 * l), 0.020, ax))
        parts.append(box(q(0.200, 0.075, 0.160), (0.095, 0.110, 0.20), 0.022, ax))
        rel = layers(n + 13, 0.10, 0.012, (20, 10), 0.006, 0.024)
        self.stone(f"hand{s}", melt(parts), n + 11, relief=rel, res=0.0105, glow=[Rune(4 if k > 0 else 3, q(0, -0.19, 0.15), -p, 0.095, 0.017, up=-f), Cracks([(q(0.12, 0, 0.05), 0.17)], 4.5, 0.018, n)])

    def legs(self, r):
        for s, k in SIDES:
            q = lambda x, y, z, k=k: (k * x, y, z)
            n = 100 if k > 0 else 120
            th = melt([boulder(q(0.29, 0.03, 0.55), (0.205, 0.235, 0.205), n + 1, 15), boulder(q(0.36, 0.05, 0.58), (0.14, 0.18, 0.16), n + 2, 12)])
            th = th.both(field(lambda p: p[:, 2] - 0.70), 0.03)
            self.stone(f"thigh{s}", th, n + 1, glow=[Cracks([(q(0.33, -0.2, 0.52), 0.2)], 4.0, 0.020, n)])
            sh = melt([boulder(q(0.325, 0.02, 0.29), (0.175, 0.19, 0.175), n + 3, 14), boulder(q(0.32, -0.12, 0.37), (0.125, 0.09, 0.11), n + 4, 11)])
            self.stone(f"shin{s}", sh, n + 3, paint=STONE_DARK if k > 0 else STONE)
            flat = field(lambda p: 0.002 - p[:, 2])
            ft = melt([boulder(q(0.34, 0.03, 0.09), (0.205, 0.22, 0.125), n + 5, 14)] + [box(q(0.34 + x, -0.185 + abs(x) * 0.25, 0.062), (0.118, 0.150, 0.118), 0.020, (0, 0, k * x * 60)) for x in (-0.125, 0.0, 0.125)])
            self.stone(f"foot{s}", ft.both(flat), n + 5, relief=layers(n + 6, 0.09, 0.010, (5, 5), 0.006, 0.02), moss=0.12)
            self.caps = getattr(self, "caps", []) + [(f"thigh{s}", r.at(f"thigh{s}"), r.at(f"shin{s}"), 0.20, 0.17), (f"shin{s}", r.at(f"shin{s}"), r.at(f"foot{s}"), 0.17, 0.17), (f"foot{s}", q(0.34, 0.03, 0.09), q(0.34, -0.18, 0.06), 0.14, 0.10)]

    # ---- what is left of the temple ---------------------------------------------------------

    def relics(self, r):
        # Belt of iron around the hips with an old seal.
        belt = self.pel.u(boulder((0, 0.06, 0.78), (0.30, 0.26, 0.10), 140), k=0.04)
        band = ring(belt, (0, 0.09, 0), (0, 0.02, 1), 0.745, 0.055, 0.345, 0.024, squash=0.88)
        self.belt = belt
        self.on("pelvis", band.disp(lambda p: 0.004 * noise(p, 18, 3, 2), 0.01), IRON, res=0.0105, edge=1.3, over=[(lambda p: step(noise(p, 7, 4, 3), 0.15, 0.45), "rust", 0.7)])
        # Irons on the left forearm.
        a, b = r.at("foreL"), r.at("handL")
        d = (b - a) / np.linalg.norm(b - a)
        t = lambda p: (p - a.astype(F)) @ d.astype(F)
        for z in (0.135, 0.285):
            g = ring(self.fore, (a[0] + 0.03, a[1] - 0.02, a[2]), (b[0] + 0.03, b[1] - 0.02, b[2]), z, 0.042, 0.222)
            self.on("foreL", g, IRON, res=0.0105, edge=1.3, over=[(lambda p: step(noise(p, 7, 9, 3), 0.15, 0.45), "rust", 0.7), (lambda p, z=z: step(np.abs(np.abs(t(p) - z) - 0.032), 0.010, 0.006), "bronze")])
        # Keystone of an arch on the right shoulder: carved, broken, with a rune.
        c = np.array([-0.62, 0.00, 1.755])
        key = box(c, (0.40, 0.46, 0.20), 0.014, (4, -16, 8)).u(box(c + (0.015, 0, 0.115), (0.47, 0.52, 0.060), 0.012, (4, -16, 8)))
        key = key.both(boulder(c + (0.02, 0.02, 0.02), (0.33, 0.36, 0.24), 143, 13, flat=0.20), 0.0)
        self.stone("block", key, 143, relief=layers(144, 0.30, 0.0, (4, -16), 0.004, 0.028), paint=CARVED, moss=0.22, res=0.0105, glow=[Rune(3, (-0.66, -0.23, 1.73), (0, -1, 0), 0.070, 0.015), Rune(0, (-0.80, 0.0, 1.71), (-1, 0, 0), 0.075, 0.015)])
        self.crystals("armL", [((0.60, 0.06, 1.64), (0.72, 0.20, 2.04), 0.092), ((0.74, 0.10, 1.56), (1.06, 0.26, 1.80), 0.070), ((0.56, -0.12, 1.66), (0.66, -0.30, 1.84), 0.052), ((0.78, -0.10, 1.52), (1.00, -0.24, 1.60), 0.044)])
        self.chains([((0.93, -0.16, 0.76), "foreL"), ((0.22, -0.20, 0.72), "pelvis"), ((-0.30, 0.36, 0.72), "pelvis")], n=5, link=0.125, thick=0.020)

    def cloth(self, r):
        self.solid(self.belt, "pelvis", 0.030)
        self.solid(self.core.u(self.hump), "chest", 0.03)
        edge = lambda u, v, s: np.maximum(np.maximum(step(v, 0.07, 0.045), step(v, 0.93, 0.955)), step(u, 0.95, 0.97))
        sign = lambda u, v, s: step(np.abs(np.abs(u - 0.52) * 1.5 + np.abs(v - 0.5) - 0.27), 0.055, 0.035) + step(np.abs(u - 0.52) * 1.5 + np.abs(v - 0.5), 0.10, 0.08)
        g = hug(sheet((0, -0.27, 0.76), (0, -0.08, -0.62), (0.46, 0, 0), taper=1.1), self.belt, 0.05)
        self.drape(g, (1, 0.9, 0.4) + (0,) * 8, "team", inside="team_dark", nu=50, nv=34, thick=0.016, pleats=pleats(3, 0.018, 0.1), hem=ragged(0.26, 8, 3), weights=one_bone(r, "pelvis"), over=[(sign, "team_light"), (edge, "#c9b27a:cloth")], air=0.6)
        g = hug(sheet((0, 0.44, 0.78), (0, 0.10, -0.64), (-0.56, 0, 0), taper=1.15), self.belt, 0.05)
        self.drape(g, (1, 0.9, 0.4) + (0,) * 8, "team", inside="team_dark", nu=50, nv=44, thick=0.016, pleats=pleats(4, 0.020, 0.1), hem=ragged(0.30, 10, 7), weights=one_bone(r, "pelvis"), over=[(sign, "team_light"), (edge, "#c9b27a:cloth")], air=0.6)

    def rubble(self, r):
        """Where the stones come to rest."""
        r.fall = {
            "head": (3.0, 3.6, (0.02, -0.98), (68, 12, 22), 0.0), "jaw": (2.8, 3.2, (0.30, -1.08), (20, 160, 40), 0.0),
            "armL": (1.6, 3.6, (0.86, -0.20), (20, 70, 30), 0.0), "armR": (1.2, 3.6, (-0.86, -0.12), (-10, -64, -20), 0.0), "block": (0.6, 4.2, (-1.02, -0.72), (12, -28, 40), 0.0),
            "upL": (1.4, 3.0, (0.98, 0.42), (80, 20, 0), 0.0), "upR": (1.0, 3.0, (-1.16, 0.40), (70, 40, 10), 0.0),
            "foreL": (0.8, 2.6, (1.10, -0.66), (84, 30, 40), 0.0), "foreR": (0.4, 2.6, (-0.62, -0.92), (80, 0, 64), 0.0),
            "handL": (0.6, 2.2, (0.66, -0.86), (-60, 20, 20), 0.0), "handR": (0.2, 2.2, (-1.22, -0.32), (70, 30, -40), 0.0),
            "pecL": (2.4, 3.0, (0.34, -0.62), (60, 20, 30), 0.0), "pecR": (2.0, 3.0, (-0.32, -0.56), (74, -20, -24), 0.0),
            "hump": (2.2, 3.6, (0.06, 0.16), (-64, 14, 20), 0.06), "chest": (2.0, 3.0, (-0.22, 0.34), (70, -8, -30), 0.0), "spine": (2.4, 2.2, (0.32, 0.46), (40, 30, 0), 0.0),
            "pelvis": (2.6, 2.0, (-0.10, 0.52), (-16, 10, 0), 0.0),
            "thighL": (2.6, 1.6, (0.50, 0.12), (50, 20, 30), 0.0), "thighR": (2.4, 1.6, (-0.52, 0.16), (60, -20, -30), 0.0),
        }

    # ---- movement -------------------------------------------------------------------------

    #: at rest: stooped, fists hanging like hammers before the knees
    BASE = dict(pelvis=(0, 0.04, -0.03), hips=(8, 0, -4), spine=(4, 0, 0), chest=(6, 0, 4), head=(-30, 0, -16), handL=(0.90, -0.40, 0.56), handR=(-0.90, -0.34, 0.54), aimL=(-0.35, -1, 0.1), aimR=(0.35, -1, 0.1),
                edgeL=(-0.05, -0.12, -1), edgeR=(0.05, -0.12, -1), elbowL=(0.9, 0.7, 0.1), elbowR=(-0.9, 0.7, 0.1), footL=(0.05, -0.08, 0), footR=(-0.05, 0.10, 0), yawL=(18,), yawR=(-22,), glow=(1.0,))

    def clips(self):
        B = self.BASE
        stride, duty = 0.50, 0.63
        self.CELL_WAY = stride / duty

        def going(f):
            t = f / 12
            p = walk(B, t, stride=stride, lift=0.15, bounce=0.034, sway=0.055, lean=7, crouch=0.045, arms=0.20, duty=duty, turn=12, roll=0.25, width=0.0)
            sag = math.cos(4 * math.pi * (t - 0.09))
            return add(p, chest=(3.0 * sag, 0, 0), head=(-3.5 * math.cos(4 * math.pi * (t - 0.16)), 0, 0), jaw=(2 + 2 * sag, 0, 0), handL=(0, 0, -0.02 * sag), handR=(0, 0, -0.02 * sag))

        def breath(p, t):
            return add(p, glow=(0.012 * math.sin(2 * math.pi * t),), jaw=(2 * math.sin(2 * math.pi * t), 0, 0), hump=(-0.8 * math.sin(2 * math.pi * (t - 0.1)), 0, 0))

        attack = Track(B, [
            (2.2, dict(pelvis=(0, 0.02, -0.12), hips=(-2, 0, 0), spine=(-6, 0, 0), chest=(-8, 0, 0), head=(-12, 0, -8), handL=(0.86, -0.62, 1.22), handR=(-0.86, -0.60, 1.20), edgeL=(-0.1, -0.7, 0.5), edgeR=(0.1, -0.7, 0.5),
                       aimL=(-0.8, 0.1, 0.7), aimR=(0.8, 0.1, 0.7))),
            (4.7, dict(clavL=(0, 14, 0), clavR=(0, 14, 0), pelvis=(0, 0.08, 0.03), hips=(-4, 0, 0), spine=(-7, 0, 0), chest=(-10, 0, 0), head=(-4, 0, -14), handL=(0.42, -0.14, 2.60), handR=(-0.42, -0.12, 2.60), edgeL=(-0.1, 0.35, 0.9), edgeR=(0.1, 0.35, 0.9),
                       aimL=(-0.1, 1, -0.2), aimR=(0.1, 1, -0.2), elbowL=(1, -0.2, 0.2), elbowR=(-1, -0.2, 0.2), jaw=(16, 0, 0), footL=(0.08, -0.16, 0), glow=(1.012,))),
            (6.0, dict(pelvis=(0, -0.14, -0.17), hips=(24, 0, 0), spine=(18, 0, 0), chest=(22, 0, 0), head=(-44, 0, -12), handL=(0.34, -1.02, 0.26), handR=(-0.30, -1.04, 0.26), handLspace=(1,), handRspace=(1,), edgeL=(0, -0.45, -0.9), edgeR=(0, -0.45, -0.9),
                       aimL=(-0.2, -0.9, 0.5), aimR=(0.2, -0.9, 0.5), elbowL=(1, 0.3, 0.3), elbowR=(-1, 0.3, 0.3), jaw=(22, 0, 0), pitchR=(16,), pitchL=(0,))),
            (7.6, dict(pelvis=(0, -0.15, -0.20), chest=(25, 0, 0), handL=(0.34, -1.02, 0.25), handR=(-0.30, -1.04, 0.25), handLspace=(1,), handRspace=(1,), head=(-36, 0, -12))),
            (9.6, dict(pelvis=(0, -0.05, -0.10), hips=(14, 0, 0), spine=(9, 0, 0), chest=(12, 0, 2), head=(-26, 0, -14), handL=(0.62, -0.92, 0.46), handR=(-0.62, -0.90, 0.46), handLspace=(1,), handRspace=(1,), jaw=(4, 0, 0))),
        ], 12, lag=dict(head=0.3))

        def dying(f):
            t = Track(B, [
                (1.2, dict(chest=(-12, 5, 8), spine=(-6, 0, 0), head=(-14, 10, -10), jaw=(20, 0, 0), pelvis=(0, 0.08, -0.05), glow=(1.02,))),
                (3.4, dict(chest=(18, -4, 0), spine=(12, 0, 0), head=(24, 0, 0), pelvis=(0, 0.04, -0.20), glow=(0.80,), kneeL=(0.6, -1, 0), kneeR=(-0.6, -1, 0))),
            ], 10, end=False).at(f)
            return {**t, "dead": (f,)}

        return dict(
            idle=idle(B, seconds=1.6, amount=1.5, wind=(0.5, 1.0, 0.1), extra=breath),
            walk=Clip(12, 1.0, going, loop=True, wind=(0.15, 0.8, 0)),
            attack=Clip(12, 0.70, attack, wind=(0.4, 0.8, 0)),
            death=Clip(10, 1.2, dying, views=("front",)),
        )

    def portrait(self):
        return dict(self.BASE, head=(-14, 0, -4), chest=(2, 0, 0), handL=(0.98, -0.34, 0.60), handR=(-0.98, -0.34, 0.60)), (0.8, 1.2, 0.2)
