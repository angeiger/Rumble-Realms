# SPDX-License-Identifier: GPL-3.0-or-later
"""Berserker: scarred giant with war paint in team colour, horned beast skull, fur mantle, braided beard and a huge jagged double axe."""
import math

import numpy as np

from figures.assassin import leaf
from hero.armor import along, between, fur, lines, piece
from hero.body import Body
from hero.cloth import pleats, torn
from hero.dress import beard, hair, scalp, strip
from hero.figure import Clip, Figure, idle
from hero.motion import Track, walk
from hero.rig import unit
from hero.sdf import F, S, ball, box, cap, chain, cyl, ell, field, noise, prism, smax, step, torus, union

HIDE = "#c08a66:skin"
PELT = "#6b665f:fur"
MANE = "#1c1412:hair"
WAR = "team:skin"


def stroke(points, w, axes=(0, 2), side=(1, -1), rough=0.010, seed=0):
    """Region of a brush stroke along 2D points in the plane `axes`, on the face `side` = (axis, sign); w = half width."""
    from hero.sdf import curve

    c = curve(points, 6)[:, :2]

    def f(p):
        q = p[:, list(axes)]
        d = np.full(len(p), 9.0, F)
        for i in range(len(c) - 1):
            a, e = c[i], c[i + 1] - c[i]
            r = q - a
            t = np.clip(r @ e / (float(e @ e) + 1e-12), 0, 1)
            g = r - t[:, None] * e
            d = np.minimum(d, np.sqrt(g[:, 0] ** 2 + g[:, 1] ** 2))
        d = d - w + rough * noise(p, 26, seed, 2)
        return np.where(p[:, side[0]] * side[1] > 0, d, 1.0).astype(F)

    return field(f)


class Unit(Figure):
    HIT = 6
    COLLIDE_GROW = 0.042

    def build(self):
        b = self.body = self.rig = Body(height=2.10, muscle=1.55, shoulders=1.20, chest=1.20, waist=1.26, hips=1.08, arms=1.30, legs=1.20, neck=0.7, head=0.98, hands=1.22, leg=0.97)
        self.flesh(b)
        self.face(b)
        self.pelts(b)
        self.axe()
        self.cloth(b)

    # ---- form -----------------------------------------------------------------------------

    def flesh(self, b):
        k, up = b.k, b.up
        z = lambda v: (v + up) * k
        P = lambda pts: [(x * k, z(h)) for x, h in pts]
        # Scars: grooves with a pale rim.
        cuts = [P([(0.03, 1.50), (0.10, 1.40), (0.15, 1.36)]), P([(-0.15, 1.33), (-0.07, 1.27), (-0.02, 1.26)]), P([(0.02, 1.18), (0.09, 1.13)]), P([(-0.12, 1.52), (-0.04, 1.44)])]
        groove, scar = lines(cuts, 0.008, 0.007, mirror=False)
        bcuts = [P([(-0.14, 1.50), (0.02, 1.36), (0.12, 1.20)]), P([(-0.06, 1.52), (0.08, 1.40)])]
        groove2, scar2 = lines(bcuts, 0.009, 0.008, side=(1, 1), mirror=False)
        veins = lambda p: 0.003 * noise(p * np.array([1, 1, 0.45], F), 26, 8)
        body = b.of("chest", "spine", "pelvis", "neck", "arm", "fore", "thigh", "shin", k=0.022).disp(lambda p: veins(p) - groove(p) - groove2(p), 0.01)
        self.skin = body
        # War paint: claw marks across chest and belly, broad beams on the back, rings and flames on the arms.
        paint = [stroke(P([(-0.24, 1.60), (-0.07, 1.47), (0.10, 1.30), (0.17, 1.16)]), 0.030 * k, seed=1), stroke(P([(-0.12, 1.66), (0.04, 1.50), (0.18, 1.36), (0.22, 1.28)]), 0.024 * k, seed=2),
                 stroke(P([(-0.24, 1.46), (-0.10, 1.32), (0.03, 1.16), (0.07, 1.06)]), 0.022 * k, seed=3)]
        back = [stroke(P([(0.0, 1.62), (0.0, 1.10)]), 0.028 * k, side=(1, 1), seed=4)]
        for s in (1, -1):
            for i, h in enumerate((1.56, 1.43, 1.30)):
                back.append(stroke(P([(s * 0.02, h - 0.05), (s * 0.12, h + 0.01), (s * 0.24, h + 0.09)]), (0.026 - 0.003 * i) * k, side=(1, 1), seed=5 + i))
        over = [(r, WAR) for r in paint + back]
        for s in "LR":
            sh, el, wr = b.at(f"arm{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            d, f = unit(el - sh).astype(F), unit(wr - el).astype(F)
            t = lambda p, a=sh.astype(F), d=d: (p - a) @ d
            side = -1.0 if s == "R" else 1.0
            on = lambda p, side=side: np.where(p[:, 0] * side > 0.20 * k, 0, 1.0)
            for c, w in ((0.135, 0.024), (0.205, 0.016), (0.255, 0.012)):
                over.append((field(lambda p, t=t, c=c, w=w, on=on: np.abs(t(p) - c * k + 0.25 * np.abs(p[:, 1] - 0.03)) - w * k + 0.006 * noise(p, 24, 3) + on(p)), WAR))
            u = lambda p, a=el.astype(F), f=f: (p - a) @ f
            over.append((field(lambda p, u=u, on=on: np.abs(u(p) - 0.10 * k) - 0.020 * k + 0.006 * noise(p, 24, 5) + on(p)), WAR))
        over += [(scar, "#e8b99a:skin", 0.7), (scar2, "#e8b99a:skin", 0.7)]
        self.add(body, HIDE, only=("chest", "spine", "pelvis", "neck", "arm", "fore", "thigh", "shin"), over=over, res=0.0085, wash=1.15, edge=1.2)
        for s in "LR":
            self.add(b.hand(s, "grip", 1.05, 1.15), HIDE, bone=f"hand{s}", res=0.008, wash=1.2)

    def face(self, b):
        c, s = b.at("head"), b.head_size
        q = lambda x, y, z: c + np.array([x, y, z]) * s
        h = b.head(brow=1.6, jaw=1.22, cheek=1.2, nose=1.25, ears=0, gaunt=0.5, mouth=0.35)
        bar = field(lambda p: np.where(p[:, 1] < c[1] - 0.02, np.abs(p[:, 2] - c[2] - 0.112 * s) - 0.021 * s + 0.006 * noise(p, 30, 2), 1.0))
        claw = field(lambda p: np.where(p[:, 1] < c[1], np.abs(np.abs(p[:, 0]) - 0.034 * s) - 0.008 * s + np.maximum(0, p[:, 2] - c[2] - 0.11 * s), 1.0))
        sock = union([ball(b.eye(t)[0], 0.022) for t in "LR"])
        self.add(h, HIDE, bone="head", res=0.0055, over=[(bar, WAR), (claw, WAR), (sock, "#2a1a18:skin", 0.7)], wash=1.0)
        self.add(b.eyes(), "#f2ead8:gem", bone="head", over=[(union([ball(b.eye(t)[0] + (0, -0.016, 0), 0.0085) for t in "LR"]), "#fff0d0:glow:1.3")], res=0.005)
        # Beast skull as a helmet: snout with teeth over the brow, long horns.
        skull = union([ell(q(0, 0.028, 0.222), np.array([0.116, 0.138, 0.086]) * s), ell(q(0, -0.066, 0.246), np.array([0.090, 0.082, 0.054]) * s),
                       cap(q(0, -0.08, 0.246), q(0, -0.180, 0.226), 0.052 * s, 0.034 * s)], 0.05 * s)
        for d in (1, -1):
            skull = skull.u(chain([q(d * 0.050, -0.066, 0.292), q(d * 0.092, -0.036, 0.276), q(d * 0.112, 0.018, 0.246)], [0.013 * s, 0.018 * s, 0.014 * s], n=4), k=0.03 * s)
            skull = skull.cut(ell(q(d * 0.066, -0.090, 0.254), np.array([0.026, 0.030, 0.021]) * s, (0, d * 25, 0)), 0.012 * s)
            skull = skull.cut(ell(q(d * 0.014, -0.198, 0.242), np.array([0.009, 0.022, 0.012]) * s), 0.006 * s)
        inner = ell(q(0, 0.005, 0.120), np.array([0.096, 0.125, 0.120]) * s)
        skull = skull.cut(inner, 0.012 * s).disp(lambda p: 0.004 * noise(p, 26, 3, 2), 0.01)
        crack, cracks = lines([[(c[0] + x * s, c[1] + y * s) for x, y in l] for l in ([(0.02, -0.10), (0.035, -0.03), (0.02, 0.04), (0.05, 0.09)], [(-0.03, -0.02), (-0.06, 0.05)])], 0.005, 0.006, axes=(0, 1), side=(2, 1), mirror=False)
        self.add(skull.disp(lambda p: -crack(p), 0.01), "bone", bone="head", res=0.0065, over=[(cracks, "bone_dark")], wash=1.4, edge=1.2)
        teeth = []
        for d in (1, -1):
            for i, (y, ln) in enumerate(((-0.192, 0.020), (-0.168, 0.052), (-0.138, 0.022), (-0.110, 0.022), (-0.085, 0.018))):
                x = d * (0.016 + 0.030 * min(1, (y + 0.192) / 0.06) + 0.006 * i)
                teeth.append(cap(q(x, y, 0.212 + 0.004 * i), q(x * 1.05, y - 0.006, 0.212 + 0.004 * i - ln), 0.010 * s, 0.003 * s))
        self.add(union(teeth), "tooth", bone="head", res=0.006)
        horns, rings = [], lambda p: 0.006 * np.sin(np.linalg.norm(p - c.astype(F), axis=1) * 170)
        for d in (1, -1):
            horns.append(chain([q(d * 0.085, 0.030, 0.250), q(d * 0.200, 0.045, 0.275), q(d * 0.300, 0.010, 0.330), q(d * 0.325, -0.050, 0.440), q(d * 0.270, -0.095, 0.545)],
                               np.array([0.047, 0.046, 0.037, 0.024, 0.003]) * s, n=6))
        tip = field(lambda p: np.abs(p[:, 0]) * 0.35 - (p[:, 2] - c[2] - 0.31 * s))
        self.add(union(horns).disp(rings, 0.01), "#3a322c:bone", bone="head", res=0.0085, over=[(tip, "bone")], edge=1.3)
        # Mane and braided beard.
        st = hair(b, 110, 0.44, points=6, volume=0.05, back=0.8, wave=0.05, front=0.30, seed=3, low=-0.25)
        r = [[0.012 * k, 0.026 * k, 0.026 * k, 0.017 * k, 0.003] for k in np.random.RandomState(1).uniform(0.8, 1.25, len(st))]
        self.locks(st, r, MANE, hold=(1, 1, 0.5, 0.15, 0.03, 0), n=16, seg=6, flat=0.6, bone="head", shape=0.06, weight=0.8)
        full = beard(b, 64, 0.20, points=5, width=1.15, seed=5)
        self.locks(full, [0.010, 0.017, 0.014, 0.003], MANE, hold=(1, 0.8, 0.4, 0.2, 0.1), n=12, seg=6, flat=0.7, bone="head", shape=0.1)
        br, rr = [], []
        for x, ln in ((-0.030, 0.30), (0.0, 0.37), (0.030, 0.30)):
            p = q(x, -0.088, -0.020)
            br.append([p + (x * 1.0 * t, -0.055 * math.sin(math.pi * min(1, t * 1.2)), -ln * t) for t in np.linspace(0, 1, 6)])
            rr.append([0.018 + 0.007 * (i % 2) if i < 13 else (0.026 if i < 15 else 0.016 if i < 17 else 0.004) for i in range(18)])
        self.locks(np.array(br), rr, MANE, hold=(1, 0.7, 0.3, 0.15, 0.08, 0.05), n=36, seg=8, flat=0.9, bone="head", weight=1.3, edge=1.1,
                   over=[(lambda u, v, sd: step(np.abs(u - 0.80), 0.055, 0.045), "bronze")])

    def pelts(self, b):
        k, up = b.k, b.up
        z = lambda v: (v + up) * k
        # Mantle: a ring of fur over neck and shoulders, longer behind, held by a chain.
        throat = b.at("head") + np.array([0, -0.085, -0.050])
        base = b.of("chest", "clav", "arm", "neck", k=0.10).grow(0.066).cut(ell(throat, (0.150, 0.170, 0.190)), 0.04)
        low = lambda p: z(1.535) - 0.085 * k * step(p[:, 1], -0.02, 0.10) + 0.13 * np.maximum(0, np.abs(p[:, 0]) - 0.16 * k) * -1.2
        region = field(lambda p: smax(smax(low(p) + 0.020 * noise(p, 14, 2) - p[:, 2], np.abs(p[:, 0]) - 0.375 * k, 0.03), np.where(p[:, 1] < -0.02, 0.085 * k - np.abs(p[:, 0]) - 0.45 * np.maximum(0, p[:, 2] - z(1.60)), -0.2), 0.02))
        tuft = lambda p: 0.022 * fur(p, 24, (0, 0.25, -1), 3)
        self.add(base.both(region, 0.04).disp(tuft, 0.03), PELT, only=("chest", "clav", "arm"), res=0.0095, edge=1.2, wash=1.2)
        self.mantle = base.both(region, 0.04)
        rnd = np.random.RandomState(7)
        st = []
        g = b.of("chest", "arm", "neck", k=0.10).grow(0.066)
        for i in range(150):
            a = rnd.uniform(-math.pi, math.pi)  # 0 = back
            if abs(a) > 2.55:
                continue
            row = rnd.uniform(0, 1)
            p = np.array([math.sin(a) * (0.17 + 0.20 * row), 0.03 + math.cos(a) * (0.10 + 0.075 * row), 1.66 - 0.10 * row - 0.05 * max(0, math.cos(a)) * row + up]) * k
            for _ in range(8):
                e = 0.01
                dist = float(g(p[None])[0])
                n = np.array([float(g((p + d)[None])[0]) - float(g((p - d)[None])[0]) for d in np.eye(3) * e])
                n /= np.linalg.norm(n) + 1e-9
                p = p - n * dist * 0.9
            d = unit(n * 0.55 + np.array([math.sin(a) * 0.35, math.cos(a) * 0.35, -0.95]) + rnd.normal(size=3) * 0.16)
            ln = rnd.uniform(0.10, 0.19) * k
            st.append([p - n * 0.02, p + d * ln * 0.35 + n * 0.012, p + d * ln * 0.7 + n * 0.010, p + d * ln + (0, 0, -0.02)])
        self.locks(np.array(st), [0.014, 0.022, 0.015, 0.002], PELT, hold=(1, 0.95, 0.75, 0.55), n=8, seg=5, flat=0.6, shape=0.2, edge=1.5, weights=lambda v: b.weights(v, 0.05, ("chest", "clav", "arm")),
                   over=[(lambda u, v, s: step(u, 0.5, 1.0), "#8c8072:fur", 0.8)], collide=False)
        ch = [ell(np.array([x, -0.150 - 0.030 * math.cos(x * 9), 1.52 - 0.035 * math.cos(x * 14) + up]) * k, np.array([0.019, 0.010, 0.013]) * k, (0, i % 2 * 40, 0)) for i, x in enumerate(np.linspace(-0.105, 0.105, 9))]
        self.add(union(ch), "iron", bone="chest", res=0.007, edge=1.5)
        self.add(union([ell(np.array([d * 0.115, -0.145, 1.535 + up]) * k, np.array([0.036, 0.022, 0.036]) * k) for d in (1, -1)]), "bronze", bone="chest", res=0.008)
        # Broad belt with a beast's face, sash below it.
        hips = b.of("pelvis", "spine", "thigh", k=0.08)
        self.hips = hips
        belt = piece(hips, 0.036, between(z(1.035), z(1.135)), rim=0.012, height=0.006)
        self.add(belt.field, "leather_dark", only=("pelvis", "spine"), over=[(belt.rim, "iron")], res=0.010, edge=1.4)
        sash = piece(hips, 0.040, field(lambda p: np.abs(p[:, 2] - z(0.985) + 0.16 * p[:, 0]) - 0.050), rim=0.01, height=0.0, relief=lambda p: 0.010 * np.sin((p[:, 2] + 0.16 * p[:, 0]) * 160 + 3 * noise(p, 7)))
        self.add(sash.field, "team", only=("pelvis",), res=0.010)
        y = -0.168 * k
        head = union([ell((0, y, z(1.085)), (0.058, 0.030, 0.062)), ell((0, y - 0.018, z(1.055)), (0.034, 0.030, 0.034))], 0.03)
        for d in (1, -1):
            head = head.cut(ell((d * 0.026, y - 0.034, z(1.096)), (0.014, 0.014, 0.010), (0, d * 25, 0)), 0.006)
            head = head.u(chain([(d * 0.045, y, z(1.12)), (d * 0.09, y - 0.01, z(1.135)), (d * 0.105, y - 0.01, z(1.175))], [0.018, 0.013, 0.003], n=4), k=0.01)
        self.add(head, "iron", bone="pelvis", res=0.0075, edge=1.6)
        # Short hide trousers, fur boots with straps, wrapped forearms.
        shorts = piece(b.of("pelvis", "thigh", k=0.02), 0.009, field(lambda p: smax(p[:, 2] - z(1.05), z(0.73) + 0.025 * np.sin(np.arctan2(p[:, 1], np.abs(p[:, 0]) - 0.11) * 7) - p[:, 2], 0.01)), rim=0.01, height=0.0)
        self.add(shorts.field, "leather_dark", only=("pelvis", "thigh"), res=0.011, edge=1.3)
        for s, d in (("L", 1), ("R", -1)):
            kn, an, el, wr = b.at(f"shin{s}"), b.at(f"foot{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            leg = b.of(f"shin{s}", f"foot{s}", k=0.05)
            bands = lambda p, kn=kn, an=an: np.min([np.abs((kn[2] - p[:, 2]) / (kn[2] - an[2]) - t - 0.5 * (p[:, 0] - kn[0]) * w) - 0.045 for t, w in ((0.42, 1), (0.66, -1), (0.90, 1))], 0)
            boot = leg.grow(0.034).both(field(lambda p, kn=kn: p[:, 2] - kn[2] + 0.055 + 0.018 * noise(p, 16, 4)), 0.03)
            fz = lambda p, bands=bands: np.where(bands(p) > 0, 0.018 * fur(p, 26, (0, 0, -1), 5) + 0.010, 0.004)
            self.add(boot.disp(fz, 0.03).both(field(lambda p: 0.004 - p[:, 2]), 0.01), PELT, only=(f"shin{s}", f"foot{s}"), res=0.010, edge=1.4, wash=1.2, over=[(field(bands), "leather_dark")])
            foot = b.of(f"foot{s}", f"toe{s}", k=0.03).grow(0.018).both(field(lambda p: 0.002 - p[:, 2]), 0.008)
            self.add(foot, "leather_dark", only=(f"foot{s}", f"toe{s}"), res=0.011, edge=1.3)
            arm = b.arm_of(s)
            br = piece(arm, 0.022, along(el, wr, 0.46, 1.02), rim=0.016, height=0.008)
            studs = []
            f = unit(wr - el)
            o1 = unit(np.array([d * 0.7, 0.2, 0.6]) - f * (np.array([d * 0.7, 0.2, 0.6]) @ f))
            for t in (0.60, 0.80):
                for a in (-0.8, 0.0, 0.8):
                    o = o1 * math.cos(a) + np.cross(f, o1) * math.sin(a)
                    p = el + (wr - el) * t + o * 0.055 * k * 1.1
                    studs.append(cap(p, p + o * 0.045, 0.014, 0.003))
            self.add(br.field, "leather_dark", bone=f"fore{s}", over=[(br.rim, "iron")], res=0.009, edge=1.4)
            self.add(union(studs), "iron", bone=f"fore{s}", res=0.008, edge=1.6)

    def axe(self):
        h = 0.86
        right = [(0.03, 0.10), (0.09, 0.085), (0.17, 0.15), (0.25, 0.27), (0.295, 0.245), (0.335, 0.14), (0.325, 0.085), (0.352, 0.05), (0.350, -0.03), (0.318, -0.06), (0.328, -0.12), (0.285, -0.235), (0.235, -0.285), (0.225, -0.20), (0.15, -0.115), (0.09, -0.075), (0.03, -0.09)]
        pts = [(x, z + h) for x, z in right] + [(-x, z + h) for x, z in right[::-1]]
        head = prism(pts, 0.075, 0.0, wedge=0.085)
        holes_ = union([ell((d * 0.125, 0, h + 0.005), (0.030, 0.1, 0.045)) for d in (1, -1)])
        rel, mark = lines([[(0.09, h + 0.04), (0.17, h + 0.10), (0.245, h + 0.16)], [(0.09, h - 0.04), (0.17, h - 0.09), (0.235, h - 0.17)]], 0.009, 0.008)
        both = lambda p: np.maximum(rel(p), rel(p * np.array([1, -1, 1], F)))
        edge = field(lambda p: 0.225 - np.hypot(np.abs(p[:, 0]), (p[:, 2] - h) * 0.45))
        self.weapon(head.cut(holes_, 0.01).disp(both, 0.01), "steel_dark", res=0.0095, over=[(edge, "silver"), (field(lambda p: 0.004 - both(p)), "team")], tip=(0.3, 0, h), edge=1.5)
        self.weapon(union([box((0, 0, h), (0.105, 0.095, 0.21), 0.02), torus((0, 0, h + 0.115), 0.036, 0.016), torus((0, 0, h - 0.115), 0.036, 0.016), cap((0, 0, h + 0.10), (0, 0, h + 0.27), 0.030, 0.004)], 0.01), "black_steel", res=0.009, edge=1.7)
        haft = chain([(0, 0, -0.66), (0.012, 0, -0.3), (-0.006, 0, 0.1), (0.008, 0, 0.5), (0, 0, 0.80)], [0.029, 0.026, 0.027, 0.025, 0.029], n=5)
        wrap = lambda p: 0.005 * np.sin(p[:, 2] * 150 + 4 * np.arctan2(p[:, 1], p[:, 0]))
        grip = field(lambda p: np.minimum(np.abs(p[:, 2]) - 0.13, np.abs(p[:, 2] + 0.42) - 0.13))
        self.weapon(haft.disp(lambda p: np.where(grip(p) < 0, wrap(p), 0.004 * noise(p, 30)), 0.01), "wood_dark", res=0.0085, over=[(grip, "leather")], edge=1.4)
        self.weapon(ball((0, 0, -0.68), 0.042).u(cap((0, 0, -0.68), (0, 0, -0.80), 0.030, 0.003), k=0.02), "iron", res=0.009, edge=1.5)
        rags = [[(0.0, d * 0.03, 0.66), (0.01, d * 0.06, 0.60), (0.01, d * 0.07, 0.48), (0.0, d * 0.07, 0.34)] for d in (1, -1)]
        m = self.rig.socket("R")
        self.locks(np.array(rags) @ m[:3, :3].T + m[:3, 3], [0.020, 0.030, 0.026, 0.006], "team", hold=(1, 0.7, 0, 0), n=14, seg=6, flat=0.3, bone="handR", air=1.2)

    def cloth(self, b):
        over = self.hips.grow(0.044)
        kw = dict(over=over, gap=0.022)
        hold = (1, 0.8, 0.3) + (0,) * 6
        stripe = lambda u, v, s: step(np.abs(u - 0.80), 0.040, 0.030)
        self.drape(strip(b, 0.0, 0.27, 0.985, 0.60, nv=6, taper=0.85, **kw), hold, "team", inside="team_dark", nu=44, nv=30, pleats=pleats(2.2, 0.022, 0.1), hem=torn(0.26, 5, seed=2),
                   only=("pelvis",), over=[(stripe, "team_light", 0.8)])
        self.drape(strip(b, 0.0, 0.36, 0.985, 0.62, side=1, nv=7, taper=0.9, **kw), hold, "team", inside="team_dark", nu=44, nv=36, pleats=pleats(3, 0.024, 0.1, seed=4), hem=torn(0.28, 6, seed=5),
                   only=("pelvis",), over=[(stripe, "team_light", 0.8)])
        for i, a in enumerate((72, -72, 118, -118, 40, -40)):  # hides at the sides
            self.drape(strip(b, 0.0, 0.19, 0.985, 0.36 + 0.05 * (i % 3), angle=a, over=self.hips.grow(0.034), gap=0.010, taper=0.7), hold, "fur", inside="leather_dark", nu=30, nv=18,
                       pleats=pleats(1.5, 0.018, 0.1, seed=i), hem=torn(0.35, 4, seed=30 + i), only=("pelvis",), edge=1.4, thick=0.022)

    # ---- movement -------------------------------------------------------------------------

    #: broad stance, the axe across the body, its head beside the right shoulder
    BASE = dict(pelvis=(0, 0.02, -0.10), hips=(3, 0, -14), spine=(3, 0, 2), chest=(3, 0, 2), head=(-10, 0, 14),
                handR=(-0.27, -0.44, 1.38), aimR=(-0.66, 0.06, 0.75), edgeR=(0.70, -0.25, 0.60), elbowR=(-1, 0.3, -0.5), handL=(0, 0, -0.36), aimL=(0, 0, 1), handLspace=(2,), elbowL=(1, 0.2, -0.1),
                footL=(0.13, -0.20, 0), footR=(-0.13, 0.13, 0), yawL=(20,), yawR=(-40,))

    def clips(self):
        B = self.BASE
        carry = {**B, "hips": (0, 0, -4), "spine": (1, 0, 0), "chest": (1, 0, 0), "handR": (-0.27, -0.42, 1.40), "aimR": (-0.60, 0.34, 0.74), "footL": (0.05, 0, 0), "footR": (-0.05, 0, 0), "yawL": (14,), "yawR": (-14,)}
        self.CELL_WAY = 0.70 / 0.58
        return dict(
            idle=idle(B, amount=1.7, extra=self.rage, wind=(0.2, 1.7, 0.1)),
            walk=Clip(12, 0.85, lambda f: walk(carry, f / 12, stride=0.70, lift=0.14, bounce=0.036, sway=0.040, lean=10, crouch=0.06, arms=0.05, duty=0.58, turn=14), loop=True, wind=(0, 1.0, 0)),
            attack=Clip(12, 0.70, self.reap()),
            death=Clip(10, 1.25, self.topple(), views=("front",), wind=(0, 0.1, 0)),
        )

    @staticmethod
    def rage(p, t):
        """Heavy breath: head and axe sway a little."""
        w = math.sin(2 * math.pi * (t - 0.3))
        p["head"] = tuple(np.asarray(p["head"], float) + (2.0 * w, 0, 0))
        p["aimR"] = tuple(np.asarray(p["aimR"], float) + (0.02 * w, 0.03 * w, 0))
        return p

    def reap(self):
        """Wide round cut out of the hips; the whole body goes with it."""
        return Track(self.BASE, [
            (2.6, dict(pelvis=(-0.05, 0.10, -0.16), hips=(4, 0, -44), spine=(2, 0, -18), chest=(-2, -4, -26), head=(-8, 0, 62), handR=(-0.52, -0.10, 1.30), aimR=(-0.90, 0.35, 0.22), edgeR=(0.35, 0.90, 0),
                       elbowR=(-0.7, 0.8, 0.2), elbowL=(0.6, -0.6, -0.4), footL=(0.12, -0.16, 0.06), pitchL=(-6,), yawL=(-4,))),
            (4.2, dict(pelvis=(-0.06, 0.10, -0.19), hips=(4, 0, -52), spine=(2, 0, -22), chest=(-3, -5, -32), footL=(0.12, -0.36, 0.09), aimR=(-0.84, 0.48, 0.18))),
            (6.0, dict(pelvis=(0.02, -0.18, -0.24), hips=(14, 0, 8), spine=(10, 0, 8), chest=(12, 4, 14), head=(-22, 0, -14), handR=(-0.06, -0.60, 1.18), aimR=(0.04, -0.99, -0.06), edgeR=(0.94, 0.05, 0.30),
                       elbowR=(-0.9, 0.3, 0.1), elbowL=(0.8, 0.5, -0.2), footL=(0.13, -0.48, 0), pitchL=(0,), pitchR=(30,), yawL=(16,))),
            (7.6, dict(pelvis=(0.07, -0.20, -0.26), hips=(12, 0, 32), spine=(10, 0, 13), chest=(10, 6, 24), head=(-18, 0, -44), handR=(0.26, -0.48, 1.14), aimR=(0.88, -0.46, 0.05), edgeR=(0.4, 0.86, 0.3))),
            (9.0, dict(hips=(10, 0, 26), chest=(8, 4, 18), spine=(8, 0, 9), pelvis=(0.05, -0.15, -0.20), aimR=(0.80, -0.35, 0.45), pitchR=(22,), footL=(0.13, -0.42, 0), handR=(0.16, -0.46, 1.22))),
        ], 12, lag=dict(head=0.35))

    def topple(self):
        """Sinks onto the axe, that stands before him, and falls over it on his face."""
        return Track(self.BASE, [
            (1.4, dict(chest=(-14, 6, 8), spine=(-8, 0, 0), head=(-26, 6, 0), pelvis=(0, 0.08, -0.08), handR=(-0.24, -0.46, 1.34), aimR=(-0.30, -0.15, 0.94))),
            (4.0, dict(chest=(26, 0, 4), spine=(12, 0, 0), hips=(12, 0, -4), head=(16, 0, 6), pelvis=(0, -0.02, -0.42), handR=(-0.12, -0.52, 1.16), aimR=(-0.30, -0.80, 0.30), edgeR=(1, -0.3, 0.2), handL=(0.0, 0, -0.18),
                       pitchR=(50,), pitchL=(34,), turn=(0, 0, 0), root=(0, 0, 0))),
            (5.4, dict(turn=(8, 0, 0), chest=(30, 0, 4))),
            (8.0, dict(turn=(74, 0, 12), root=(-0.36, 0.56, 0.24), chest=(6, 0, 4), spine=(4, 0, 0), hips=(4, 0, 0), head=(-10, 0, 34), pelvis=(0, 0.04, -0.16), handR=(-0.36, -0.12, 1.50), aimR=(0.55, 0.0, 0.83), edgeR=(0.8, 0.2, -0.5), handL=(0, 0, -0.24),
                       pitchR=(60,), pitchL=(60,))),
            (8.8, dict(turn=(80, 0, 12), root=(-0.38, 0.58, 0.21))),
        ], 10, end=False)

    PORTRAIT = dict(yaw=22, frame=2.36, ground=(0.5, 1.10))

    def portrait(self):
        return dict(self.BASE, head=(-6, 0, 6)), (0.6, 1.3, 0.2)
