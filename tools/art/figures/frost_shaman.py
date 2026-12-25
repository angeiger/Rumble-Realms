# SPDX-License-Identifier: GPL-3.0-or-later
"""Frost shaman: a broad, stooping wild man of the north under the skull of an elk, with a staff that grew into ice."""
import math

import numpy as np

from figures.magic import Cape, edging, let_go, panel, ragged
from hero.armor import along, between, fur, piece
from hero.body import Body
from hero.cloth import pleats
from hero.dress import beard, hug, robe
from hero.figure import Clip, Figure, idle
from hero.motion import Track, add, walk, wave
from hero.rig import frame, put, unit
from hero.sdf import F, S, ball, cap, chain, ell, field, length, noise, smax, step, torus, union

SKIN = "#a98c7c:skin"
ICE = "#c4fff4:gem:0.35"
DEEP = "#58c4b8:gem:0.30"
GLOW = "#d6fff6:glow:2.2"
PELT = "#887d74:fur"
RIME = "#eef7f2:fur"
BONE = "#d8cba6:bone"
#: heart of the crystal, in weapon coordinates
TOP = np.array([0.0, 0.0, 0.98])


def crystal(a, b, r, turn=0.0, sides=6, shoulder=0.62):
    """Six-sided crystal from `a` to its point `b`."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    n = float(np.linalg.norm(b - a))
    m = frame(b - a, (0.31, 0.9, 0.17)).astype(F)

    def f(p):
        q = (p - a.astype(F)) @ m
        t = q[:, 2] / n
        side = np.full(len(p), -9.0, F)
        for i in range(sides):
            x = turn + 2 * math.pi * i / sides
            side = np.maximum(side, (q[:, 0] * math.cos(x) + q[:, 1] * math.sin(x)) * (1 + 0.16 * math.sin(i * 2.4)))
        w = np.where(t < shoulder, 0.72 + 0.28 * t / shoulder, np.maximum(0, (1 - t) / (1 - shoulder)))
        return np.maximum(np.maximum(side - r * w, -q[:, 2]), q[:, 2] - n) * 0.85

    return S(f, np.minimum(a, b) - r * 1.2, np.maximum(a, b) + r * 1.2)


def elk(c, s=1.0):
    """(field, dark regions, eyes) of the skull of an elk, worn as a mask; `c` = base of the wearer's skull."""
    q = lambda x, y, z: np.asarray(c, float) + np.array([x, y, z]) * s
    e = lambda x, y, z, a, b, d, turn=None: ell(q(x, y, z), np.array([a, b, d]) * s, turn)
    f = union([e(0, 0.010, 0.185, 0.086, 0.115, 0.078, (12, 0, 0)), e(0, -0.075, 0.160, 0.070, 0.080, 0.055, (24, 0, 0))], 0.04 * s)
    f = f.u(chain([q(0, -0.100, 0.150), q(0, -0.190, 0.085), q(0, -0.285, 0.005)], np.array([0.060, 0.045, 0.033]) * s, n=4), k=0.045 * s)
    dark = []
    for d in (1, -1):
        f = f.u(chain([q(d * 0.020, -0.100, 0.205), q(d * 0.066, -0.092, 0.200), q(d * 0.092, -0.035, 0.178)], np.array([0.016, 0.018, 0.013]) * s, n=4), k=0.018 * s)
        f = f.u(chain([q(d * 0.050, -0.165, 0.092), q(d * 0.074, -0.090, 0.112), q(d * 0.090, -0.010, 0.125)], np.array([0.014, 0.017, 0.011]) * s, n=4), k=0.014 * s)
        hole = e(d * 0.068, -0.105, 0.152, 0.030, 0.034, 0.025, (0, 0, d * 40))
        f = f.cut(hole, 0.007 * s)
        dark.append(hole.grow(0.003 * s))
        slot = chain([q(d * 0.017, -0.290, 0.022), q(d * 0.021, -0.235, 0.070)], np.array([0.012, 0.007]) * s, n=2)
        f = f.cut(slot, 0.004 * s)
        dark.append(slot.grow(0.002 * s))
        # Teeth along the upper jaw.
        for i in range(5):
            y = -0.150 - i * 0.026
            f = f.u(cap(q(d * (0.040 - i * 0.003), y, 0.075 - i * 0.021), q(d * (0.042 - i * 0.003), y - 0.004, 0.045 - i * 0.021), 0.011 * s, 0.007 * s), k=0.003)
    seam = cap(q(0, -0.03, 0.262), q(0, -0.12, 0.214), 0.003 * s)
    f = f.cut(seam, 0.004).disp(lambda p: 0.0024 * noise(p, 40, 3, 2), 0.004)
    return f, union(dark), [q(0.056, -0.098, 0.150), q(-0.056, -0.098, 0.150)]


class Unit(Figure):
    HIT = 6
    PORTRAIT = dict(frame=2.15, ground=(0.50, 1.20), yaw=20)

    def build(self):
        b = self.body = self.rig = Body(muscle=1.35, shoulders=1.18, chest=1.14, waist=1.12, belly=0.55, hips=1.08, arms=1.22, legs=1.10, armlen=1.08, leg=0.96, neck=0.7, head=0.93, hands=1.32)
        b.bone("staff", "handR", b.at("handR"))
        b.bone("charge", "staff", put(b.socket("R"), TOP))
        self.fields(b)
        self.flesh(b)
        self.mask(b)
        self.pelt(b)
        self.cloth(b)
        self.legs(b)
        self.staff(b)

    def fields(self, b):  # always
        self.hips = b.of("pelvis", "spine", "thigh", k=0.08)
        shell = b.of("chest", "neck", "arm", "clav", k=0.09).grow(0.055 * b.k)
        c = b.at("chest")
        z0 = c[2] + 0.165
        self.fell = shell.both(field(lambda p: smax(z0 - 0.06 * np.abs(p[:, 0]) + 0.10 * step(-p[:, 1], 0.05, 0.15) * step(np.abs(p[:, 0]), 0.14, 0.02) - p[:, 2],
                                                    np.abs(p[:, 0]) - 0.335, 0.03)), 0.02)

    # ---- body -----------------------------------------------------------------------------

    def flesh(self, b):
        z = lambda v: v + b.up
        paints = []
        # Painted signs: bars on the arms, a hand-drawn rune on the chest.
        for s, k in (("L", 1), ("R", -1)):
            sh, el, wr = b.at(f"arm{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            for lo, hi in ((0.60, 0.70), (0.78, 0.84)):
                paints.append(along(sh, el, lo, hi))
            paints.append(along(el, wr, 0.10, 0.20))
        chest = [chain([(d * 0.02, -0.25, z(1.33)), (d * 0.09, -0.25, z(1.42)), (d * 0.16, -0.22, z(1.36))], [0.014], n=3) for d in (1, -1)] + \
                [chain([(d * 0.02, -0.27, z(1.24)), (d * 0.10, -0.26, z(1.31)), (d * 0.18, -0.20, z(1.25))], [0.014], n=3) for d in (1, -1)] + [cap((0, -0.30, z(1.08)), (0, -0.25, z(1.40)), 0.014)]
        flat = union(chest)
        marks = union(paints)
        rag = lambda p: step(marks(p) + 0.006 * noise(p, 35), 0.003, -0.003)
        draw = lambda p: step(flat(np.stack([p[:, 0], np.full(len(p), -0.25, F), p[:, 2]], 1)) + 0.004 * noise(p, 40), 0.034, 0.028) * (p[:, 1] < -0.02)
        self.add(b.skin, SKIN, res=0.0095, over=[(rag, "team:cloth", 0.95), (draw, "team:cloth", 0.95)])
        for s, k in (("L", 1), ("R", -1)):
            sh, el, wr = b.at(f"arm{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            self.add(b.hand(s, "grip" if s == "R" else "claw", 1.0, 1.12, claws=0.030), SKIN, bone=f"hand{s}", res=0.0075)
            arm = b.arm_of(s)
            br = piece(arm, 0.020, along(el, wr, 0.40, 0.98), rim=0.012, height=0.008)
            d = unit(wr - el)
            wrap = lambda p, el=el, d=d: 0.006 * np.abs(np.sin(((p - el.astype(F)) @ d.astype(F)) * 62 + 3 * p[:, 2]))
            self.add(br.field.disp(wrap, 0.01), "#4c3527:leather", bone=f"fore{s}", res=0.009, over=[(br.rim, BONE)])
            # Tufts of fur at the upper end of the bracer.
            e1 = np.cross(d, (0, 0, 1.0))
            e1 = unit(e1)
            e2 = np.cross(d, e1)
            c = el + (wr - el) * 0.42
            st = []
            for i in range(26):
                a = 2 * math.pi * i / 26
                o = e1 * math.cos(a) + e2 * math.sin(a)
                st.append([c + o * (0.045 + 0.030 * t) - d * (0.02 + 0.10 * t) * (1 if i % 2 else 0.75) for t in np.linspace(0, 1, 4)])
            self.locks(np.array(st), [0.014, 0.019, 0.012, 0.002], PELT, bone=f"fore{s}", hold=(1, 0.9, 0.6, 0.3), n=8, seg=5, flat=0.5, over=[(lambda u, v, s: step(u, 0.5, 1.0), RIME, 0.85)], shape=0.3, collide=False)

    def mask(self, b):
        c, s = b.at("head"), b.head_size
        h = b.head(brow=1.4, jaw=1.25, ears=0)
        self.add(h, "#5b463e:skin", bone="head", res=0.008)
        at = c + np.array([0, -0.020, 0.012])
        f, dark, eyes = elk(at, 1.12)
        rime = lambda p: step(noise(p, 13, 6, 2) + 2.2 * (p[:, 2] - at[2] - 0.22), 0.15, 0.6)
        war = lambda p: np.maximum(step(np.abs((p[:, 1] - at[1]) + 0.195 + 0.25 * np.abs(p[:, 0]) + 0.006 * noise(p, 40)), 0.023, 0.017),
                                   step(np.abs(p[:, 0]) + 0.003 * noise(p, 50), 0.021, 0.015) * (p[:, 1] < at[1] - 0.01) * step(p[:, 1], at[1] - 0.20, at[1] - 0.19))
        self.add(f, BONE, bone="head", res=0.0058, ao=f, over=[(dark, "#07090d:flat"), (rime, "#f2fbf6:bone", 0.8), (war, "team:cloth", 0.95)])
        self.add(union([ball(e, 0.0165) for e in eyes]), "#c6fff4:glow:3", bone="head", res=0.005)
        # Antlers.
        q = lambda x, y, z: at + np.array([x, y, z]) * 1.12
        horn = []
        for d in (1, -1):
            beam = [q(d * 0.052, 0.025, 0.235), q(d * 0.150, 0.075, 0.300), q(d * 0.285, 0.070, 0.385), q(d * 0.350, 0.000, 0.510), q(d * 0.325, -0.060, 0.640)]
            horn.append(chain(beam, [0.029, 0.027, 0.025, 0.020, 0.005], n=5))
            for p0, p1, p2, r in ((q(d * 0.095, 0.050, 0.262), q(d * 0.125, -0.050, 0.290), q(d * 0.120, -0.120, 0.365), 0.019), (q(d * 0.215, 0.078, 0.335), q(d * 0.215, 0.020, 0.430), q(d * 0.190, -0.010, 0.545), 0.020),
                                  (q(d * 0.310, 0.050, 0.420), q(d * 0.400, 0.040, 0.465), q(d * 0.455, -0.005, 0.550), 0.018), (q(d * 0.345, 0.010, 0.500), q(d * 0.280, -0.050, 0.555), q(d * 0.235, -0.075, 0.630), 0.015)):
                horn.append(chain([p0, p1, p2], [r, r * 0.8, 0.004], n=4))
        a = union(horn, 0.016).disp(lambda p: 0.0030 * noise(p * np.array([1, 1, 0.4], F), 55, 4, 2), 0.005)
        self.add(a, "#7d6a50:bone", bone="head", res=0.0075, over=[(lambda p: step(p[:, 2], at[2] + 0.42, at[2] + 0.72), "#e9e2c8:bone", 0.9)])
        # Icicles on the antlers and the muzzle.
        ice = []
        for x, y, z, n in ((0.18, 0.082, 0.312, 0.075), (0.245, 0.080, 0.352, 0.105), (-0.215, 0.082, 0.330, 0.095), (-0.285, 0.070, 0.380, 0.070), (0.335, 0.045, 0.445, 0.07), (-0.390, 0.040, 0.460, 0.085),
                           (0.028, -0.250, 0.020, 0.06), (-0.030, -0.215, 0.045, 0.08), (0.036, -0.180, 0.070, 0.05)):
            p = q(x, y, z)
            ice.append(cap(p, p - (0, 0, n), 0.0125, 0.002))
        self.add(union(ice), ICE, bone="head", res=0.0065)
        # Ribbons in team colour, tied to the antlers.
        st = []
        for x, y, z, n in ((0.150, 0.075, 0.300, 0.34), (0.265, 0.072, 0.372, 0.42), (-0.150, 0.075, 0.300, 0.42), (-0.265, 0.072, 0.372, 0.34)):
            p = q(x, y, z)
            st.append([p + (0, 0.02 * t, -n * t) for t in np.linspace(0, 1, 7)])
        self.locks(np.array(st), [0.024, 0.026, 0.027, 0.026], "team", bone="head", hold=(1, 0.1, 0, 0, 0, 0, 0), n=20, seg=6, flat=0.2, air=1.3, weight=0.8)
        self.add(union([torus(q(d * x, y, z), 0.026, 0.011, (0, d * 58, 0)) for d in (1, -1) for x, y, z in ((0.150, 0.075, 0.300), (0.265, 0.072, 0.372))]), "team:cloth", bone="head", res=0.007)
        # Beard, frozen into spikes.
        self.locks(beard(b, 34, 0.27, 5, 3, 1.35, mustache=False), [0.016, 0.024, 0.020, 0.012, 0.002], "#8d8a86:hair", bone="head", hold=(1, 0.8, 0.45, 0.2, 0.1), n=12, seg=6, flat=0.7, shape=0.12,
                   over=[(lambda u, v, s: step(u, 0.35, 0.95), "#e8fbf6:hair", 0.9)])

    # ---- fur ------------------------------------------------------------------------------

    def pelt(self, b):
        f = self.fell
        rough = lambda p: 0.016 * fur(p, 24, (0, 0, -1), 2)
        self.add(f.disp(rough, 0.02), PELT, only=("chest", "clav", "arm", "neck"), res=0.010, over=[(lambda p: step(noise(p, 9, 3, 2), 0.1, 0.5), "#9b9187:fur", 0.8)])
        self.solid(f.grow(0.01), "chest", 0.012)
        rnd = np.random.RandomState(9)
        c = b.at("chest") + np.array([0, 0.0, 0.10])
        neck = b.at("neck")
        st, row = [], []
        for ring, (r, z, m, n) in enumerate(((0.10, 0.10, 26, 0.13), (0.17, 0.085, 38, 0.17), (0.24, 0.05, 50, 0.20), (0.30, 0.0, 58, 0.23), (0.31, -0.07, 54, 0.22))):
            for i in range(m):
                a = 2 * math.pi * (i + rnd.uniform(-0.3, 0.3)) / m
                front = max(0, -math.cos(a))
                wide = 1.0 + 0.10 * abs(math.sin(a))
                p = neck + np.array([math.sin(a) * r * wide * 1.12, math.cos(a) * r * (0.80 - 0.10 * front), z])
                if ring >= 3 and front > 0.82:
                    continue
                o = np.array([math.sin(a), math.cos(a) * 0.9, 0.0])
                g = n * rnd.uniform(0.75, 1.2)
                line = hug(np.array([p + o * g * (0.55 * t) + np.array([0, 0, -1.0]) * g * (0.15 * t + 0.85 * t * t) for t in np.linspace(0, 1, 5)]), f, 0.004)
                w = rnd.normal(size=3) * 0.012
                st.append([q + o * 0.028 * t + w * t for q, t in zip(line, np.linspace(0, 1, 5))])
                row.append(ring)
        st, row = np.array(st), np.array(row)
        rad = [np.array([0.016, 0.027, 0.024, 0.014, 0.002]) * rnd.uniform(0.75, 1.3) for _ in st]
        # The lowest row is dyed in team colour, the ones round the head are dark so that the skull stands out.
        hang = dict(hold=(1, 0.95, 0.6, 0.25, 0.10), n=11, seg=6, flat=0.45, weights=lambda v: b.weights(v, 0.05, ("chest", "clav", "arm")), shape=0.30, air=0.6, collide=False)
        self.locks(st[row == 4], [x * 1.15 for x, d in zip(rad, row) if d == 4], "team:fur", **hang, over=[(lambda u, v, s: step(np.sin(v * 1733), 0.5, 0.9), "team_dark:fur", 0.8), (lambda u, v, s: step(u, 0.80, 1.0), RIME, 0.8)])
        self.locks(st[row < 2], [x for x, d in zip(rad, row) if d < 2], "#4a413b:fur", **hang, over=[(lambda u, v, s: step(np.sin(v * 911), 0.2, 0.7), "#5f554d:fur", 0.8), (lambda u, v, s: step(u, 0.80, 1.0), "#a59c93:fur", 0.7)])
        mid = (row == 2) | (row == 3)
        self.locks(st[mid], [x for x, d in zip(rad, mid) if d], PELT, **hang,
                   over=[(lambda u, v, s: step(np.sin(v * 911), 0.2, 0.7), "#b3a99f:fur", 0.8), (lambda u, v, s: step(np.sin(v * 1733), 0.6, 0.9), "#544b45:fur", 0.8), (lambda u, v, s: step(u, 0.50, 0.98), RIME, 0.9)])
        # Icicles in the hem of the fur, a string of claws on the chest.
        ice = []
        for i, a in enumerate((52, 78, 100, 128, 158, 190, 215, 246, 270, 300)):
            x = math.radians(a)
            p = hug(np.array([neck + np.array([math.sin(x) * 0.40, math.cos(x) * 0.30, -0.13 - 0.02 * (i % 3)])]), f, 0.022)[0]
            n = 0.10 + 0.05 * ((i * 7) % 4) / 3
            ice.append(cap(p, p + np.array([math.sin(x) * 0.02, math.cos(x) * 0.02, -n]), 0.019, 0.003))
        self.add(union(ice), ICE, only=("chest", "clav", "arm"), res=0.008)
        base = b.of("chest", "spine", k=0.05)
        z = lambda v: v + b.up
        cord = hug(np.array([(math.sin(x) * 0.15, -0.26, z(1.50) - 0.17 * math.cos(x) ** 1.0) for x in np.linspace(-1.25, 1.25, 11)]), base, 0.014)
        claws = []
        for i, p in enumerate(cord[1:-1]):
            n = 0.105 - 0.010 * abs(i - 4)
            claws.append(chain([p, p + (0, -0.020, -n * 0.5), p + (0, 0.004, -n)], [0.017, 0.014, 0.002], n=3))
        self.add(chain(cord, [0.009], n=3), "leather_black", bone="chest", res=0.007)
        self.add(union(claws), BONE, bone="chest", res=0.0065)

    # ---- cloth ----------------------------------------------------------------------------

    def cloth(self, b):
        z = lambda v: v + b.up
        belt = piece(self.hips, 0.034, between(z(1.055), z(1.140)), rim=0.010, height=0.006)
        self.add(belt.field, "#3b2a20:leather", over=[(belt.rim, "#80684a:leather")], only=("pelvis", "spine"), res=0.009)
        self.solid(self.hips.grow(0.050), "pelvis", 0.014)
        # Skull of a wolf as a buckle.
        f, dark, _ = elk((0, 0, 0), 0.62)
        pos = hug(np.array([[0, -0.34, z(1.075)]]), self.hips, 0.050)[0] + (0, 0.0, -0.05)
        self.add(f.at(pos, (38, 0, 0)), BONE, bone="pelvis", res=0.0065, over=[(dark.at(pos, (38, 0, 0)), "#0b0a0c:flat")])
        g = robe(b, top=1.10, bottom=0.16, r0=0.020, flare=0.17, nu=12, nv=26)[:, ::-1]
        g = np.roll(g, 1, 1)
        # Skirt of pelts, over it a broad apron and a back cloth in team colour.
        st, rnd = [], np.random.RandomState(4)
        for ring, (lo, n) in enumerate(((0.0, 0.36), (0.02, 0.50))):
            for i in range(46):
                a = 360 * (i + rnd.uniform(-0.3, 0.3)) / 46
                if abs(a - 180) < 54 or a < 66 or a > 294:
                    continue
                p = panel(g, a, 0.02, n * rnd.uniform(0.85, 1.12), off=0.036 - 0.016 * ring, start=lo, nu=6, nv=3)
                st.append(p[:, 1])
        self.locks(np.array(st), [np.array([0.030, 0.036, 0.034, 0.022, 0.003]) * rnd.uniform(0.8, 1.2) for _ in st], "#54493f:fur", weights=lambda v: b.weights(v, 0.05, ("pelvis", "spine")), hold=(1, 0.8, 0.3, 0.1, 0.03, 0), n=12, seg=6, flat=0.45,
                   over=[(lambda u, v, s: step(np.sin(v * 517), 0.1, 0.6), "#7d7167:fur", 0.8), (lambda u, v, s: step(u, 0.65, 1.0), "#d9dcd4:fur", 0.8)], shape=0.05, weight=0.9)

        def rune(w, at_, size):
            """Sign of the north: a staff with three pairs of branches in a ring."""

            def fn(u, v, s):
                x, y = (v - 0.5) * w * 1.2, (u - at_) * size
                line = np.abs(x)
                for d in (-0.045, 0.0, 0.045):
                    line = np.minimum(line, np.where(np.abs(x) < 0.050, np.abs(y - d + np.abs(x) * 0.8), 9))
                line = np.where(np.abs(y) < 0.085, line, 9)
                line = np.minimum(line, np.abs(np.hypot(x, y) - 0.105))
                return step(line, 0.011, 0.007)

            return fn

        for a, w, n, sd in ((180, 0.46, 0.82, 2),):
            hem = ragged(0.18, 6, sd)
            self.drape(panel(g, a, w, n, off=0.075, nu=9, nv=7, taper=1.2), (1, 0.85, 0.3) + (0,) * 6, "team", inside="team_dark", nu=100, nv=70, thick=0.018, hem=hem, only=("pelvis", "spine"),
                       over=[(edging(hem, 0.055, 0.055), "#cfc09a:cloth"), (rune(w, 0.50, 0.80), "#e6dcc0:cloth", 0.95)], pleats=pleats(2, 0.012, 0.2, sd), air=0.7, seed=sd)
        # Cloth down the back, under the fur.
        z0 = b.at("neck")[2] - 0.02
        nu, nv = 12, 13
        c = np.zeros((nu, nv, 3))
        for i in range(nu):
            s = i / (nu - 1) * 1.16
            t = min(1, s / 0.2)
            low = max(0, s - 0.15)
            for j in range(nv):
                a = math.radians(66) * (1 - j / (nv - 1) * 2)
                c[i, j] = (math.sin(a) * (0.12 + 0.17 * t + 0.10 * low), 0.04 + math.cos(a) * (0.09 + 0.09 * t + 0.16 * low), z0 - 0.06 * t - low)
        c = hug(c, b.of("chest", "clav", "arm", "neck", k=0.06).grow(0.012), 0.02)
        hem = ragged(0.26, 11, 12)
        d = self.drape(c, (1, 1, 0.8, 0.3) + (0,) * 8, "team", inside="team_dark", nu=100, nv=110, hem=hem, pleats=pleats(5, 0.022, 0.2, 3), only=("chest", "clav"), air=0.75, bend=0.8, shape=0.03,
                   over=[(edging(hem, 0.05, 0.03), "#cfc09a:cloth"), (rune(0.62, 0.62, 1.15), "#e6dcc0:cloth", 0.95)])
        d.cloth.__class__ = Cape

    def legs(self, b):
        for s, k in (("L", 1), ("R", -1)):
            kn, an = b.at(f"shin{s}"), b.at(f"foot{s}")
            self.add(b.of(f"thigh{s}", grow=0.014).disp(lambda p: 0.006 * noise(p, 22, 1, 2), 0.01), "#3d332d:leather", only=(f"thigh{s}", "pelvis"), res=0.013)
            boot = b.of(f"foot{s}", f"toe{s}", k=0.04).grow(0.026).disp(lambda p: 0.007 * fur(p, 26, (0, 0.6, -1), 3), 0.012).both(field(lambda p: 0.002 - p[:, 2]), 0.008)
            self.add(boot, "#4d423a:fur", only=(f"foot{s}", f"toe{s}"), res=0.011)
            d = an - kn
            st = []
            for ring, t0 in enumerate((0.16, 0.42, 0.66)):
                c = kn + d * t0
                for i in range(20):
                    a = 2 * math.pi * (i + 0.5 * ring) / 20
                    o = np.array([math.cos(a), math.sin(a), 0])
                    st.append([c + o * (0.062 + 0.030 * math.sin(math.pi * min(1, t * 1.1)) + 0.012 * t) + (0, 0.008, -0.17 * t) for t in np.linspace(0, 1, 4)])
            self.add(b.of(f"shin{s}", grow=0.018), "#4d423a:fur", bone=f"shin{s}", res=0.013)
            self.locks(np.array(st), [0.022, 0.030, 0.022, 0.003], "#6a5d52:fur", bone=f"shin{s}", hold=(1, 0.95, 0.8, 0.5), n=8, seg=5, flat=0.45, shape=0.4, collide=False,
                       over=[(lambda u, v, s: step(np.sin(v * 717), 0.1, 0.6), "#8d8176:fur", 0.8), (lambda u, v, s: step(u, 0.55, 1.0), "#dfe4dc:fur", 0.8)])
            strap = piece(b.leg_of(s), 0.052, along(kn, an, 0.30, 0.37), rim=0.004, height=0.002)
            self.add(strap.field, "team_dark:leather", bone=f"shin{s}", res=0.010)

    # ---- staff ----------------------------------------------------------------------------

    def staff(self, b):
        z = np.linspace(-1.10, 0.80, 12)
        rnd = np.random.RandomState(12)
        w = np.stack([rnd.normal(size=12) * 0.016, rnd.normal(size=12) * 0.016, z], 1)
        w[5:8, :2] *= 0.25
        shaft = chain(w, [0.018, 0.029, 0.031, 0.029, 0.033, 0.040], n=2)
        roots = [chain([(0, 0, 0.66), (math.cos(a) * 0.060, math.sin(a) * 0.060, 0.80), (math.cos(a + 0.4) * 0.105, math.sin(a + 0.4) * 0.105, 0.92), (math.cos(a + 0.7) * 0.085, math.sin(a + 0.7) * 0.085, 1.05 + 0.04 * (i % 2))], [0.026, 0.026, 0.020, 0.004], n=4)
                 for i, a in enumerate(np.arange(5) * 2 * math.pi / 5)]
        self.weapon(union([shaft] + roots, 0.018).disp(lambda p: 0.004 * noise(p * np.array([1, 1, 0.22], F), 50, 2, 2), 0.006), "#6d5a47:wood", bone="staff", res=0.009,
                    over=[(lambda p: step(p[:, 2], 0.62, 1.0), "#cfe9e2:wood", 0.8)])
        for h in (0.14, 0.20, 0.58):
            self.weapon(torus((0, 0, h), 0.034, 0.012), "team:cloth", bone="staff", res=0.008)
        # The crystal, a cluster of six-sided spikes.
        rocks = [crystal((0, 0, 0.76), (0.015, 0, 1.40), 0.078, 0.2)]
        for i, (a, tilt, n, r) in enumerate(((10, 34, 0.33, 0.046), (75, 48, 0.27, 0.040), (140, 30, 0.38, 0.050), (205, 52, 0.25, 0.038), (262, 36, 0.34, 0.047), (322, 46, 0.28, 0.041))):
            x, y = math.radians(a), math.radians(tilt)
            d = np.array([math.cos(x) * math.sin(y), math.sin(x) * math.sin(y), math.cos(y)])
            rocks.append(crystal(np.array([0, 0, 0.82]) + d * 0.02, np.array([0, 0, 0.82]) + d * n, r, i))
        self.weapon(union(rocks), ICE, bone="staff", res=0.0075, tip=(0.015, 0, 1.36), over=[(lambda p: step(p[:, 2], 1.02, 0.84) * step(length(p[:, :2]), 0.16, 0.05), DEEP, 0.85), (lambda p: step(p[:, 2], 1.22, 1.42), "#f2fffb:gem:0.7", 0.9)])
        # Feathers and ribbons.
        m = b.socket("R")
        st = []
        for i in range(7):
            a = 2 * math.pi * i / 7
            st.append([put(m, (math.cos(a) * (0.040 + 0.035 * t), math.sin(a) * (0.040 + 0.035 * t), 0.64 - 0.30 * t)) for t in np.linspace(0, 1, 5)])
        self.locks(np.array(st), [0.006, 0.025, 0.030, 0.023, 0.003], "#3a3434:hair", bone="staff", hold=(1, 0.35, 0.03, 0, 0), n=14, seg=6, flat=0.18, air=1.2, over=[(lambda u, v, s: step(u, 0.62, 0.70), "#efe8d6:hair", 0.95)], collide=False)
        st = []
        for i in range(3):
            a = 2 * math.pi * i / 3 + 0.5
            st.append([put(m, (math.cos(a) * (0.040 + 0.04 * t), math.sin(a) * (0.040 + 0.04 * t), 0.58 - 0.46 * t)) for t in np.linspace(0, 1, 7)])
        self.locks(np.array(st), [0.022, 0.026, 0.026, 0.024], "team", bone="staff", hold=(1, 0.3, 0.02, 0, 0, 0, 0), n=18, seg=6, flat=0.18, air=1.3, collide=False)
        # Shards that gather round the crystal before the ray.
        ring = []
        for i in range(9):
            a = 2 * math.pi * i / 9
            d = np.array([math.cos(a), math.sin(a), 0.25 * (-1) ** i])
            c = TOP + (0, 0, 0.12) + d * 0.20
            ring.append(crystal(c - (0, 0, 0.055) - d * 0.02, c + np.array([0, 0, 0.10]) + d * 0.05, 0.020, i, 4))
        self.weapon(union(ring), GLOW, bone="charge", res=0.007)

    # ---- movement -------------------------------------------------------------------------

    #: at rest: legs apart, bent low under the antlers, the staff planted, the other claw hanging ready
    BASE = dict(handR=(-0.60, -0.26, 1.20), aimR=(-0.16, 0.34, 1), edgeR=(0.2, -1, 0.3), elbowR=(-0.9, 0.5, 0.0), handL=(0.60, -0.30, 1.02), aimL=(0.35, -0.75, 0.55), edgeL=(0.10, -0.75, -0.65), elbowL=(0.9, 0.6, 0.1),
                spine=(12, 0, 2), chest=(12, 0, 4), neck=(4, 0, 0), head=(-14, 0, 2), hips=(5, 0, -12), pelvis=(0, 0.03, -0.075), footL=(0.12, -0.12, 0), footR=(-0.12, 0.13, 0), yawL=(20,), yawR=(-34,), kneeL=(0.45, -1, 0), kneeR=(-0.5, -1, 0),
                swell=(0.01,), slip=(0.0,))

    def matrices(self, pose):
        a = super().matrices(dict(pose, charge_size=max(0.01, pose["swell"][0]), charge=(0, 0, 0)))
        k = pose["slip"][0]
        if k > 0:
            i, h, l = (self.rig.order.index(n) for n in ("staff", "handR", "charge"))
            m = let_go(self.rig, a[h], "R", (-0.78, -0.05, 0.06), (0.10, 1.0, 0.05), (1, 0, 0), k)
            a[l] = m @ np.linalg.inv(a[i]) @ a[l]
            a[i] = m
        return a

    def clips(self):
        B = self.BASE
        self.CELL_WAY = 0.66 / 0.62
        go = add(B, hips=(0, 0, 10), spine=(0, 0, -2), chest=(0, 0, -4), handR=(-0.03, 0.0, 0.08), aimR=(-0.10, 0.18, 0), footL=(-0.05, 0.12, 0), footR=(0.05, -0.13, 0), yawR=(16,), pelvis=(0, 0, 0.03))

        def stomp(f):
            return walk(go, f / 12, stride=0.66, lift=0.12, bounce=0.030, sway=0.045, lean=5, crouch=0.04, arms=0.10, duty=0.62, turn=11, roll=0.8)

        def stand(p, t):
            return add(p, chest=(1.5 * wave(t, 0.1), 0, 0), head=(1.5 * wave(t, 0.3), 2 * wave(t), 3 * wave(t, 0.1)), handL=(0.015 * wave(t, 0.2), 0, 0.025 * wave(t, 0.4)))

        attack = Track(B, [
            (2.4, dict(handR=(-0.52, 0.02, 1.62), aimR=(-0.20, 0.75, 1), chest=(-8, -4, -24), spine=(-4, 0, -10), hips=(-4, 0, -22), pelvis=(0, 0.10, -0.12), head=(2, 0, 26), handL=(0.44, -0.48, 1.36), aimL=(0.6, 0.0, 0.9), edgeL=(-0.1, -0.7, 0.8),
                       footL=(0.12, -0.18, 0.06), swell=(0.6,))),
            (4.3, dict(handR=(-0.50, 0.06, 1.72), aimR=(-0.15, 0.90, 1), chest=(-13, -4, -30), pelvis=(0, 0.13, -0.10), footL=(0.12, -0.34, 0.12), pitchL=(-8,), handL=(0.42, -0.52, 1.44), swell=(1.15,))),
            (6.0, dict(handR=(-0.32, -0.54, 1.56), aimR=(0.03, -0.42, 1), chest=(4, 3, 20), spine=(4, 0, 8), hips=(8, 0, 4), pelvis=(0, -0.18, -0.18), head=(-10, 0, -22), handL=(0.70, -0.02, 1.20), aimL=(0.5, -0.6, 0.6), edgeL=(0.7, 0.2, 0.3),
                       footL=(0.12, -0.46, 0), pitchL=(0,), pitchR=(22,), swell=(1.6,))),
            (7.1, dict(swell=(0.5,))),
            (7.8, dict(handR=(-0.32, -0.57, 1.50), aimR=(0.06, -0.52, 1), chest=(7, 3, 23), pelvis=(0, -0.21, -0.22), swell=(0.01,))),
            (9.8, dict(handR=(-0.46, -0.44, 1.34), aimR=(-0.08, 0.05, 1), chest=(10, 0, 12), pelvis=(0, -0.10, -0.13), footL=(0.12, -0.30, 0), pitchR=(10,))),
        ], 12, lag=dict(head=0.3))
        die = Track(B, [
            (1.6, dict(chest=(4, 0, 0), spine=(18, 0, 0), head=(-4, 0, 0), pelvis=(0, 0.06, -0.20), handL=(0.16, -0.36, 1.26), aimL=(0.2, 0.1, 1), edgeL=(-1, -0.2, 0.1), slip=(0.0,), turn=(0, 0, 0), root=(0, 0, 0))),
            (3.6, dict(chest=(-22, 0, 6), spine=(-12, 0, 0), head=(-34, 0, 0), pelvis=(0, 0.16, -0.14), hips=(-10, 0, -6), handL=(0.66, -0.20, 1.52), aimL=(0.5, 0.2, 0.9), edgeL=(0.4, -0.2, 1), handR=(-0.66, -0.20, 1.46), slip=(0.25,), footL=(0.12, -0.30, 0.05), pitchL=(-24,))),
            (5.8, dict(turn=(-62, 0, 6), root=(0, -0.20, 0.10), chest=(-6, 0, 4), spine=(0, 0, 0), head=(10, 0, 8), slip=(0.85,), handL=(0.72, -0.02, 1.50), handR=(-0.72, -0.04, 1.36), pelvis=(0, 0.05, -0.10), hips=(-6, 0, -4))),
            (7.0, dict(turn=(-83, 0, 8), root=(0, -0.28, 0.17), chest=(-2, 0, 4), head=(24, 0, 18), slip=(1.0,), handL=(0.74, 0.06, 1.36), handR=(-0.74, 0.06, 1.20), footL=(0.16, -0.05, 0.05), footR=(-0.14, 0.10, 0.02), pitchL=(0,))),
        ], 10, end=False)
        return dict(
            idle=idle(B, extra=stand, wind=(0.6, 1.3, 0.05)),
            walk=Clip(12, 0.80, stomp, loop=True, wind=(0.25, 1.4, 0)),
            attack=Clip(12, 0.70, attack, wind=lambda f: (0.4, 0.8 + 1.0 * math.exp(-((f - 6.5) / 1.6) ** 2), 0.1)),
            death=Clip(10, 1.3, die, views=("front",), wind=(0.1, 0.2, 0)),
        )

    def portrait(self):
        """Skull towards the viewer, the crystal beside the antlers, the claw below."""
        return dict(self.BASE, handR=(-0.56, -0.30, 1.10), aimR=(-0.22, 0.18, 1), handL=(0.54, -0.44, 1.18), aimL=(0.6, 0.0, 0.8), edgeL=(-0.15, -0.8, 0.5), spine=(6, 0, 0), chest=(8, 0, 2), head=(-6, 0, 4), hips=(2, 0, -6)), (1.8, 1.0, 0.2)
