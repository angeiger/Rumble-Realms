# SPDX-License-Identifier: GPL-3.0-or-later
"""Healer: high priestess of the elves in layered panels of cloth, with an open book and a living staff."""
import math

import numpy as np

from figures.magic import Stiff, edging, euler, lay, leaf, let_go, panel
from hero.armor import along, lines, piece
from hero.body import Body
from hero.cloth import pleats
from hero.dress import hair, hug, robe, robe_hold, scalp
from hero.figure import Clip, Figure, idle
from hero.motion import Track, add, walk, wave
from hero.rig import put
from hero.sdf import F, cap, chain, ell, field, noise, prism, smax, step, torus, union

IVORY = "#e4d9c0:cloth"
LIGHT = "#d8ffa6:glow:1.35"
SKIN = "#eab491:skin"
HAIR = "#c98f35:hair"


class Unit(Figure):
    HIT = 6
    PAGES = 4
    PORTRAIT = dict(frame=1.80, ground=(0.53, 1.335), yaw=20)

    def build(self):
        b = self.body = self.rig = Body(fem=1, muscle=0.85, shoulders=1.0, chest=0.98, waist=0.9, hips=1.02, leg=1.05, neck=1.25, head=0.94, hands=1.12)
        # A slender neck.
        nk, hd = b.at("neck"), b.at("head")
        b.parts = [x for x in b.parts if x[0] != "neck"]
        b.add("neck", cap(nk + (0, 0, -0.03), hd + (0, 0.004, 0.03), 0.050, 0.041))
        for d in (1, -1):
            b.add("neck", cap(nk + (d * 0.016, -0.030, -0.02), hd + (d * 0.040, 0.012, 0.04), 0.011, 0.013))
        b.finish()
        s = b.socket("L")
        self.book_axis = tuple(float(x) for x in s[:3, 0])
        for i in range(self.PAGES):
            b.bone(f"page{i}", "handL", put(s, BOOK + (0, -0.030, 0)))
        b.bone("staff", "handR", b.at("handR"))
        b.bone("light", "staff", put(b.socket("R"), TOP))
        self.fields(b)
        self.face(b)
        self.dress(b)
        self.bodice(b)
        self.collar(b)
        self.staff(b)
        self.book(b)

    def fields(self, b):  # always
        """Corset with vines; cloak and collar lie on it."""
        z = lambda v: v + b.up
        curl = [[(0.0, z(1.17)), (0.035, z(1.24)), (0.03, z(1.31)), (0.0, z(1.36))], [(0.012, z(1.22)), (0.07, z(1.29)), (0.115, z(1.40)), (0.10, z(1.47))],
                [(0.0, z(1.38)), (0.03, z(1.45)), (0.075, z(1.50))]]
        rel, mark = lines(curl, 0.0085, 0.009)
        core = b.of("chest", "spine", k=0.05)
        region = field(lambda p: smax(p[:, 2] - z(1.50) - 0.55 * np.abs(np.abs(p[:, 0]) - 0.0) * (p[:, 1] < 0) + 0.10 * (p[:, 1] < 0), z(1.10) + 0.35 * np.abs(p[:, 0]) * (p[:, 1] < 0.02) - p[:, 2], 0.02))
        c = piece(core, 0.022, region, rim=0.018, height=0.009, relief=rel)
        self.over, self.corset = c.field, (c, mark)

    # ---- head -----------------------------------------------------------------------------

    def face(self, b):
        c, s = b.at("head"), b.head_size
        q = lambda x, y, z: c + np.array([x, y, z]) * s
        h = b.head(brow=0.9, jaw=0.92, cheek=1.15, ears=0, nose=0.85)
        h = h.u(*[prism([(0.0, -0.030), (0.050, 0.004), (0.138, 0.112), (0.042, 0.064), (-0.012, 0.030)], 0.026, 0.0, q(d * 0.074, 0.000, 0.108), (0, 0, 32 if d > 0 else 148), wedge=0.03)
                  .at((0, 0, 0)) for d in (1, -1)], k=0.012)
        brow = union([chain([q(d * 0.014, -0.100, 0.143), q(d * 0.036, -0.096, 0.154), q(d * 0.062, -0.072, 0.156)], [0.006, 0.006, 0.003], n=4) for d in (1, -1)])
        lips = ell(q(0, -0.098, 0.048), np.array([0.026, 0.02, 0.012]) * s)
        shade = union([ell(b.eye(e)[0], (0.030, 0.03, 0.017)) for e in "LR"])
        self.add(h, SKIN, bone="head", res=0.0052, over=[(shade, "#7c4238:skin", 0.65), (brow, "#6b4518:hair"), (lips, "#a04a4c:skin", 0.8)])
        self.add(b.eyes(), "#e9ffd2:glow:1.0", bone="head", res=0.005)
        # Hair: golden, long, blown back from the face.
        self.add(scalp(b, 0.014, front=0.9), "#94621f:hair", bone="head", res=0.007)
        st = hair(b, 84, length=0.86, points=8, volume=0.024, back=1.0, front=0.60, wave=0.035, seed=4, low=0.0)
        rnd = np.random.RandomState(1)
        rad = [np.array([0.014, 0.021, 0.020, 0.017, 0.012, 0.003]) * rnd.uniform(0.85, 1.3) for _ in range(84)]
        self.locks(st, rad, HAIR, hold=(1, 0.97, 0.35, 0.05, 0, 0, 0, 0), n=18, seg=6, flat=0.5, bone="head", air=1.3, weight=0.6, shape=0.025,
                   over=[(lambda u, v, s: step(u, 0.55, 1.0), "#e8bf66:hair", 0.8), (lambda u, v, s: step(np.sin(v * 517), 0.3, 0.8), "#6f4615:hair", 0.8)])
        # Two strands in front of the shoulders.
        side = []
        for i in range(8):
            d = 1 if i % 2 else -1
            a = 0.45 + i // 2 / 4.5
            side.append([q(d * (0.082 + 0.012 * a), -0.020 + 0.045 * a, 0.185 - 0.02 * a), q(d * (0.108 + 0.01 * a), -0.028 + 0.05 * a, 0.10), q(d * (0.118 + 0.02 * a), -0.055 + 0.04 * a, 0.0),
                         q(d * (0.125 + 0.03 * a), -0.130 + 0.03 * a, -0.10), q(d * (0.130 + 0.04 * a), -0.165 + 0.03 * a, -0.22), q(d * (0.115 + 0.05 * a), -0.175 + 0.03 * a, -0.34 - 0.10 * a)])
        self.locks(np.array(side), [0.007, 0.012, 0.013, 0.012, 0.009, 0.003], HAIR, hold=(1, 0.95, 0.6, 0.3, 0.1, 0), n=16, seg=6, flat=0.6, bone="head", weight=0.6, shape=0.12,
                   over=[(lambda u, v, s: step(u, 0.55, 1.0), "#e8bf66:hair", 0.8)])
        # Circlet with a point over the brow and two wings along the temples.
        ring = torus(q(0, 0.012, 0.176), 0.098 * s, 0.0085, (10, 0, 0), squash=1.17)
        crown = union([ring, chain([q(0, -0.108, 0.160), q(0, -0.120, 0.195), q(0, -0.112, 0.262)], [0.014, 0.017, 0.003], n=4)]
                      + [chain([q(d * 0.012, -0.108, 0.165), q(d * 0.045, -0.106, 0.200), q(d * 0.066, -0.088, 0.248)], [0.010, 0.012, 0.003], n=4) for d in (1, -1)]
                      + [chain([q(d * 0.060, -0.080, 0.172), q(d * 0.100, -0.030, 0.205), q(d * 0.118, 0.045, 0.262)], [0.009, 0.014, 0.002], n=5) for d in (1, -1)], 0.008)
        self.add(crown, "gold", bone="head", res=0.006)
        self.add(ell(q(0, -0.128, 0.180), (0.013, 0.011, 0.022)), LIGHT, bone="head", res=0.005)
        self.add(b.of("neck", "chest", k=0.05).both(field(lambda p: 1.44 - p[:, 2])), SKIN, only=("neck", "chest"), res=0.010)

    # ---- cloth ----------------------------------------------------------------------------

    def dress(self, b):
        self.add(b.of("foot", "toe", grow=0.012), "gold", res=0.014)
        self.add(b.of("shin", "thigh", grow=0.006), IVORY, res=0.016)
        g = robe(b, top=1.17, bottom=0.03, r0=0.012, flare=0.25, nu=14, nv=28, train=0.26)[:, ::-1]
        g = np.roll(g, 1, 1)  # the outside is the side of the paint; column 0 stays at the back
        gown = self.drape(g, robe_hold(14, 0.22), IVORY, inside="#8d8068:cloth", nu=54, nv=168, closed=True, only=("pelvis", "spine"), pleats=pleats(13, 0.024, 0.05, 2),
                          over=[(lambda u, v, s: step(u, 0.945, 0.955), "gold"), (lambda u, v, s: step(np.abs(u - 0.915), 0.008, 0.005), "gold")], air=0.35)
        self.gown = [gown]
        # Long panels in team colour, a second, shorter row over them.
        long_ = []
        for i, (a, w, n) in enumerate(((38, 0.25, 0.92), (-38, 0.25, 0.92), (84, 0.25, 0.88), (-84, 0.25, 0.88), (128, 0.20, 0.84), (-128, 0.20, 0.84))):
            hem = leaf(0.30, 1.1)
            p = panel(g, a, w, n, off=0.040, nu=10, nv=5, taper=1.25)
            long_.append(lay(self.drape(p, (1, 0.8, 0.25) + (0,) * 7, "team", inside="team_dark", nu=40, nv=26, thick=0.016, hem=hem, only=("pelvis", "spine"), seed=i,
                                        over=[(edging(hem, 0.055, 0.07), "gold")], pleats=pleats(1.5, 0.018, 0.45, i), air=1.0, iterations=5), [gown], 0.045))
        for i, (a, w, n) in enumerate(((62, 0.20, 0.50), (-62, 0.20, 0.50), (108, 0.19, 0.46), (-108, 0.19, 0.46), (16, 0.20, 0.52), (-16, 0.20, 0.52))):
            hem = leaf(0.30)
            p = panel(g, a, w, n, off=0.062, nu=7, nv=5, taper=1.4, flare=0.03)
            lay(self.drape(p, (1, 0.8, 0.2) + (0,) * 4, "team_dark", inside="#1a1c2a:cloth", nu=26, nv=22, thick=0.018, hem=hem, only=("pelvis", "spine"), seed=i + 9,
                           over=[(edging(hem, 0.08, 0.08), "gold")], air=0.9, iterations=5), [gown], 0.10)
        # Tabard with the sign of the order.
        hem = leaf(0.10)
        p = panel(g, 180, 0.13, 0.90, off=0.05, nu=9, nv=5, taper=1.3)
        sign = lambda u, v, s: np.maximum(step(np.abs(np.hypot((v - 0.5) * 0.15, (u - 0.62) * 0.9) - 0.045), 0.012, 0.007), step(np.abs(v - 0.5), 0.05, 0.03) * step(np.abs(u - 0.62), 0.16, 0.15))
        lay(self.drape(p, (1, 0.8, 0.3) + (0,) * 6, "team", inside="team_dark", nu=60, nv=30, thick=0.018, hem=hem, only=("pelvis", "spine"),
                       over=[(edging(hem, 0.04, 0.09), "gold"), (sign, "gold")], air=0.6), [gown], 0.045)

    def bodice(self, b):
        z = lambda v: v + b.up
        self.add(b.of("chest", "spine", "pelvis", "arm", grow=0.010), "team_dark", res=0.014)
        c, mark = self.corset
        self.add(c.field, "#7d746c:metal", over=[(c.rim, "gold"), (mark, "gold")], only=("chest", "spine"), res=0.007)
        # Girdle of pointed plates.
        hips = b.of("pelvis", "spine", "thigh", k=0.08)
        for dz, grow, n, ph in ((0.0, 0.050, 9, 0.5), (0.055, 0.036, 9, 0.0)):
            tooth = lambda p, n=n, ph=ph: np.abs(((np.arctan2(p[:, 0], -p[:, 1]) / (2 * math.pi) * n + ph) % 1) * 2 - 1)
            r = field(lambda p, dz=dz, t=tooth: smax(p[:, 2] - z(1.155) - dz * 0.6, z(1.02) + dz + 0.085 * t(p) - p[:, 2], 0.004))
            g = piece(hips, grow, r, rim=0.012, height=0.007)
            self.add(g.field, "silver", over=[(g.rim, "gold")], only=("pelvis", "spine"), soft=0.06, res=0.008)
        self.add(prism([(0, z(1.24)), (0.042, z(1.175)), (0, z(1.05)), (-0.042, z(1.175))], 0.05, 0.008, (0, -0.135, 0)), "gold", bone="pelvis", res=0.006,
                 over=[(ell((0, -0.162, z(1.165)), (0.017, 0.02, 0.032)), LIGHT)])
        for s, k in (("L", 1), ("R", -1)):
            sh, el, wr = b.at(f"arm{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            d = (el - sh) / np.linalg.norm(el - sh)
            t = lambda p, sh=sh, d=d: (p - sh.astype(F)) @ d.astype(F)
            puff = chain([sh + d * 0.02, sh + d * 0.12, sh + d * 0.235], [0.080, 0.100, 0.052], n=5, k=0.02)
            ang = lambda p, sh=sh, t=t, d=d: np.arctan2((p - sh)[:, 1], ((p - sh) - t(p)[:, None] * d).dot(np.array([k * 0.7, 0, 0.7])))
            puff = puff.disp(lambda p, t=t, a=ang: 0.011 * np.sin(9 * a(p) + 9 * t(p)) * step(t(p), 0.0, 0.08), 0.02)
            self.add(puff, "team", res=0.008, only=(f"arm{s}", f"fore{s}", "chest"), soft=0.02)
            arm = b.arm_of(s)
            self.add(b.of(f"fore{s}", f"arm{s}", grow=0.012).disp(lambda p, t=t: 0.004 * np.sin(t(p) * 110), 0.01), IVORY, only=(f"arm{s}", f"fore{s}"), res=0.009)
            cuff = piece(arm, 0.022, along(sh, el, 0.70, 0.90), rim=0.010, height=0.006)
            self.add(cuff.field, "gold", bone=f"arm{s}", res=0.008)
            br = piece(arm, 0.022, along(el, wr, 0.22, 0.98, slant=0.35, toward=(k * 0.6, 0.6, 0.5)), rim=0.013, height=0.008)
            self.add(br.field, "silver", over=[(br.rim, "gold")], bone=f"fore{s}", res=0.008)
            self.add(b.hand(s, "grip" if s == "R" else "cup", 1.0, 0.95), SKIN, bone=f"hand{s}", res=0.0065)

    def sheet(self, g, paint, inside, hem, rim=0.05, side=0.03, **kw):
        """Stiff leather or starched cloth: follows the bones, does not swing."""
        d = self.drape(g[:, ::-1], np.ones(g.shape[0]), paint, inside=inside, over=[(edging(hem, rim, side), "gold")], hem=hem, **kw)
        d.cloth.__class__ = Stiff
        return d

    def collar(self, b):
        z0 = 1.625 + b.up + 0.01
        over = self.over.u(b.of("chest", "clav", "arm", "neck", k=0.05).grow(0.012), k=0.03)
        self.solid(over.grow(0.012), "chest", 0.02)

        def ring(wide, drop, nv, front, up=0.0):
            nu = 7
            g = np.zeros((nu, nv, 3))
            for i in range(nu):
                u = i / (nu - 1)
                for j in range(nv):
                    a = math.radians(front) * (j / (nv - 1) * 2 - 1)
                    side = abs(math.sin(a)) ** 1.5
                    r = 0.098 + (0.115 + (wide - 0.13) * side) * u
                    g[i, j] = (math.sin(a) * r, 0.02 + math.cos(a) * r * 0.85, z0 - drop * u ** 1.2 * (1 - 0.35 * side) + up * side * u ** 3)
            return g

        # Two rows of leaves on the shoulders; the lower one stands off beyond them.
        for wide, drop, off, up, col, teeth, dep in ((0.27, 0.26, 0.040, 0.06, "team", 4, 0.26), (0.20, 0.15, 0.062, 0.07, "team_dark", 4, 0.30)):
            g = hug(ring(wide, drop, 25, 146, up), over.u(b.of("arm").grow(0.03), k=0.05), off)
            hem = lambda v, t=teeth, dep=dep: 1 - dep * np.abs(((v * t + (0.0 if t % 2 else 0.5)) % 1) * 2 - 1) ** 1.2
            hem = lambda v, dep=dep: 1 - dep * (1 - np.abs(np.sin(v * math.pi * 4)) ** 0.7)
            self.sheet(g, col, "team_dark", hem, 0.09, 0.02, nu=26, nv=110, thick=0.018, only=("chest", "clav", "arm"))
        # High collar behind the head, two horns of cloth beside the face.
        nu, nv = 6, 21
        g = np.zeros((nu, nv, 3))
        for i in range(nu):
            u = i / (nu - 1)
            for j in range(nv):
                a = math.radians(128) * (j / (nv - 1) * 2 - 1)
                h = 0.13 + 0.10 * math.exp(-((abs(math.degrees(a)) - 72) / 26) ** 2)
                r = 0.080 + 0.085 * u ** 1.4
                g[i, j] = (math.sin(a) * r * 1.12, 0.022 + math.cos(a) * r, z0 - 0.02 + h * u)
        self.sheet(g, "team", "team_dark", None, 0.10, 0.03, nu=20, nv=70, thick=0.016, only=("chest",))
        # Cloak from the shoulders, split into two tails.
        nu, nv = 14, 13
        c = np.zeros((nu, nv, 3))
        for i in range(nu):
            s = i / (nu - 1) * 1.42
            t = min(1, s / 0.2)
            for j in range(nv):
                a = math.radians(62) * (j / (nv - 1) * 2 - 1)
                low = max(0, s - 0.15)
                c[i, j] = (math.sin(a) * (0.09 + 0.16 * t + 0.13 * low), 0.03 + math.cos(a) * (0.07 + 0.09 * t + 0.20 * low), z0 - 0.07 * t - low)
        c = hug(c, over, 0.03)[:, ::-1]
        hem = lambda v: 1 - 0.20 * np.abs(np.cos(v * 2 * math.pi)) ** 1.4
        lay(self.drape(c, (1, 1, 0.8, 0.3) + (0,) * 10, "team", inside="team_dark", nu=60, nv=70, hem=hem, pleats=pleats(5, 0.026, 0.15, 3), over=[(edging(hem, 0.035, 0.03), "gold")],
                       only=("chest", "clav"), air=1.1, weight=0.85), self.gown, 0.075)

    # ---- things in her hands -----------------------------------------------------------------

    def staff(self, b):
        z = np.linspace(-1.16, 0.78, 15)
        rnd = np.random.RandomState(5)
        w = np.stack([rnd.normal(size=15) * 0.008 + 0.012 * np.sin(z * 3), rnd.normal(size=15) * 0.008, z], 1)
        w[5:9, :2] *= 0.3
        core = chain(w, [0.013, 0.024, 0.026, 0.025, 0.027, 0.032], n=2)
        vine = [chain([(math.cos(t * 5.2 + ph) * 0.030, math.sin(t * 5.2 + ph) * 0.030, t) for t in np.linspace(lo, 0.81, m)], [0.008, 0.015, 0.017], n=2)
                for ph, lo, m in ((0, -0.85, 24), (2.6, 0.12, 13))]
        horn = [chain([(0.0, 0, 0.740), (0.07, 0, 0.840), (0.155, 0.01, 0.940), (0.165, 0.0, 1.080), (0.085, -0.01, 1.185), (-0.02, 0, 1.190), (-0.075, 0, 1.130)], [0.032, 0.032, 0.030, 0.025, 0.020, 0.014, 0.006], n=5),
                chain([(0.0, 0, 0.740), (-0.055, 0.02, 0.830), (-0.115, 0.02, 0.910), (-0.120, 0.0, 1.000), (-0.075, -0.01, 1.045)], [0.030, 0.026, 0.021, 0.014, 0.005], n=5),
                chain([(0.155, 0, 0.960), (0.215, 0, 1.030), (0.225, 0, 1.130)], [0.018, 0.012, 0.003], n=4),
                chain([(0.0, 0, 0.760), (0.01, 0.075, 0.840), (0.02, 0.085, 0.930)], [0.022, 0.016, 0.004], n=4),
                chain([(0.0, 0, 0.760), (0.01, -0.075, 0.840), (0.02, -0.085, 0.930)], [0.022, 0.016, 0.004], n=4)]
        wood = union([core] + vine + horn, 0.018).disp(lambda p: 0.0035 * np.sin(p[:, 0] * 160 + p[:, 2] * 25 + 5 * noise(p, 14)), 0.01)
        self.weapon(wood, "#8a6f4c:wood", res=0.0085, tip=TOP, bone="staff")
        for h in (-0.30, 0.20, 0.66):
            self.weapon(torus((0, 0, h), 0.034, 0.012).u(torus((0, 0, h + 0.03), 0.033, 0.008), k=0.006), "gold", res=0.007, bone="staff")
        gem = prism([(0, -0.105), (0.055, -0.01), (0, 0.125), (-0.055, -0.01)], 0.10, 0.0, TOP, wedge=0.05)
        self.weapon(gem, LIGHT, res=0.007, bone="light")
        halo = union([ell(TOP + np.array([math.cos(a) * 0.105, 0.0, math.sin(a) * 0.105 + 0.01]), (0.007, 0.007, 0.020), (0, 90 - math.degrees(a), 0)) for a in np.arange(8) * math.pi / 4])
        self.weapon(halo, LIGHT, res=0.006, bone="light")

    def book(self, b):
        # Palm up: the book lies on the hand, spine along the knuckles (x), pages to both sides (z), up = -y.
        c = BOOK
        L, W = 0.36, 0.235
        slope = 0.30

        def half_(sign, y0, y1, l, w, grow=0.0):
            """One half of the open book between the heights y0 and y1 (measured upwards)."""

            def f(p):
                q = p - c.astype(F)
                s = q[:, 2] * sign
                h = -q[:, 1] - np.maximum(s, 0) * slope
                arch = 0.045 * np.sin(np.clip(s / w, 0, 1) ** 0.7 * math.pi) * (y1 > 0.03)
                return np.maximum(np.maximum(np.abs(q[:, 0]) - l / 2, np.maximum(s - w, -s - 0.002)), np.maximum(h - arch - y1, y0 - h)) * 0.8

            return field(f, c - (l / 2 + 0.02, 0.22, w + 0.02), c + (l / 2 + 0.02, 0.06, w + 0.02))

        cover = half_(1, -0.022, 0.0, L, W).u(half_(-1, -0.022, 0.0, L, W), cap(c + (-L / 2, 0.012, 0), c + (L / 2, 0.012, 0), 0.026), k=0.012)
        corner = field(lambda p: np.minimum(0.055 - (np.abs(p[:, 0] - c[0]) - L / 2 + 0.06) - (np.abs(p[:, 2] - c[2]) - W + 0.06), 9))
        self.weapon(cover, "#4a2a20:leather", side="L", res=0.007, over=[(corner, "gold"), (field(lambda p: np.abs(np.abs(p[:, 0] - c[0]) - 0.10) - 0.012), "gold")])
        block = half_(1, 0.0, 0.040, L - 0.035, W - 0.02).u(half_(-1, 0.0, 0.040, L - 0.035, W - 0.02), k=0.004)
        ink = field(lambda p: np.maximum(np.maximum(np.abs(((p[:, 0] - c[0]) * 26 % 1) - 0.5) - 0.17, np.abs(np.abs(p[:, 2] - c[2]) - 0.115) - 0.075), p[:, 1] - c[1] + 0.030) * 0.03)
        self.weapon(block, "#efe3c4:flat", side="L", res=0.007, over=[(ink, "#8c6a3c:flat", 0.75)])
        m = b.socket("L")
        for i in range(self.PAGES):
            nu, nv = 10, 8
            v = np.array([(c[0] + (y / (nv - 1) - 0.5) * (L - 0.05), c[1] - 0.030 - 0.055 * math.sin(math.pi * (x / (nu - 1)) ** 0.8) - 0.045 * (x / (nu - 1)), c[2] + x / (nu - 1) * (W - 0.03))
                          for x in range(nu) for y in range(nv)], F)
            f = [[x * nv + y, x * nv + y + 1, (x + 1) * nv + y + 1, (x + 1) * nv + y] for x in range(nu - 1) for y in range(nv - 1)]
            n = np.tile(np.array([0, -1, 0], F), (len(v), 1))
            v2 = np.concatenate([v, v + np.array([0, 0.006, 0], F)])
            f = np.array(f + [[a + len(v) for a in reversed(q)] for q in f])
            from hero.paint import paint
            sk = paint(v2, f, np.concatenate([n, -n]), "#f6ecd0:flat")
            self.add_mesh((v2 @ m[:3, :3].T + m[:3, 3]).astype(F), f, np.concatenate([n, -n]), sk, bone=f"page{i}")

    # ---- movement -------------------------------------------------------------------------

    #: at rest: the staff planted like a sceptre, the open book held out, weight on the right leg
    BASE = dict(handR=(-0.50, -0.16, 1.27), aimR=(-0.14, -0.10, 1), edgeR=(0.2, -1, 0), elbowR=(-0.9, 0.5, -0.4),
                handL=(0.30, -0.33, 1.17), aimL=(0.90, 0.10, 0.18), edgeL=(0.25, -1, 0.02), elbowL=(0.6, 0.6, -0.6),
                hips=(0, 3, -10), chest=(-4, -2, 2), head=(-7, 0, -6), footL=(0.02, -0.10, 0), footR=(0, 0.06, 0), glow=(1.0,), flip=(0.0,), flutter=(0.0,), slip=(0.0,))

    def finish(self, p, f=0.0):
        """Turns the channels `glow`, `flip` (0..1 = pages from right to left) and `flutter` into bones."""
        p = dict(p)
        p["light_size"] = p["glow"][0]
        fl, amp = p["flip"][0], p["flutter"][0]
        for i in range(self.PAGES):
            k = min(1.0, max(0.0, fl * 1.9 - i * 0.28))
            a = 6 + 118 * k + amp * 9 * math.sin(f * 2.3 + i * 1.7)
            p[f"page{i}"] = euler(self.book_axis, max(0, min(150, a)))
        return p

    def matrices(self, pose):
        a = super().matrices(pose)
        k = pose.get("slip", (0,))[0]
        if k > 0:
            i, h, l = (self.rig.order.index(n) for n in ("staff", "handR", "light"))
            m = let_go(self.rig, a[h], "R", (-0.62, -0.42, 0.05), (0.72, -0.60, 0.035), (0.6, 0.72, 0), k)
            a[l] = m @ np.linalg.inv(a[i]) @ a[l]
            a[i] = m
        return a

    def clips(self):
        B = self.BASE
        self.CELL_WAY = 1.15  # she glides; the gown hides her steps
        go = add(B, handR=(0.02, 0.02, 0.03), chest=(3, 0, 0))

        def stand(p, t):
            p = dict(p, glow=(1.0 + 0.10 * wave(t, 0.1),), flip=(0.17 + 0.16 * wave(t, 0.4),), flutter=(0.6,))
            return self.finish(p, t * 2 * math.pi / 2.3 * 2)

        def step_(f):
            p = walk(go, f / 12, stride=0.20, lift=0.03, bounce=0.020, sway=0.014, lean=4, crouch=0.02, arms=0.02, duty=0.62, turn=7)
            return self.finish(dict(p, flip=(0.10 + 0.08 * wave(f / 12),)), f)

        hit = Track(B, [
            (2.4, dict(handR=(-0.44, 0.06, 1.52), aimR=(-0.20, 0.35, 1), chest=(-10, -4, -20), spine=(-5, 0, -8), hips=(-3, 3, -14), pelvis=(0, 0.06, -0.02), head=(4, 0, 18),
                       handL=(0.34, -0.38, 1.26), aimL=(0.75, 0.55, 0.12), edgeL=(0.6, -1, 0.05), footL=(0.02, -0.16, 0.03), glow=(0.7,), flip=(0.1,), flutter=(1.0,))),
            (4.2, dict(handR=(-0.42, 0.08, 1.62), aimR=(-0.18, 0.42, 1), chest=(-13, -4, -24), pelvis=(0, 0.07, 0.0), footL=(0.02, -0.26, 0.05), glow=(1.5,), flip=(0.45,), flutter=(1.6,))),
            (6.0, dict(handR=(-0.24, -0.50, 1.58), aimR=(0.02, -0.52, 1), chest=(0, 3, 14), spine=(2, 0, 6), hips=(5, 2, 0), pelvis=(0, -0.13, -0.06), head=(0, 0, -10),
                       handL=(0.46, -0.10, 1.30), aimL=(0.95, -0.25, 0.10), edgeL=(-0.1, -1, 0.10), footL=(0.02, -0.34, 0), pitchR=(24,), glow=(2.0,), flip=(0.75,), flutter=(1.6,))),
            (7.6, dict(handR=(-0.24, -0.52, 1.56), aimR=(0.04, -0.58, 1), chest=(2, 3, 16), pelvis=(0, -0.14, -0.07), glow=(1.7,), flip=(1.0,))),
            (9.6, dict(handR=(-0.36, -0.36, 1.40), aimR=(-0.05, -0.30, 1), chest=(0, 0, 8), pelvis=(0, -0.08, -0.03), footL=(0.02, -0.24, 0), pitchR=(10,), glow=(1.2,), flip=(1.0,))),
        ], 12, lag=dict(head=0.3))
        return dict(
            idle=idle(B, extra=stand, wind=(0.55, 1.4, 0.1)),
            walk=Clip(12, 0.80, step_, loop=True, wind=(0.25, 1.5, 0.1)),
            attack=Clip(12, 0.70, lambda f: self.finish(hit.at(f), f * 1.6), wind=lambda f: (0.1, 0.5 + 2.2 * math.exp(-((f - 6.5) / 1.6) ** 2), 0.2)),
            death=Clip(10, 1.3, lambda f, tr=Track(B, [
                (1.5, dict(chest=(-16, 4, 10), head=(-22, 6, 0), pelvis=(0, 0.05, -0.06), handR=(-0.54, -0.16, 1.32), aimR=(-0.40, -0.1, 0.9), handL=(0.42, -0.22, 1.20), glow=(1.5,))),
                (3.8, dict(pelvis=(0, 0.06, -0.50), hips=(6, 0, -6), chest=(16, 6, 6), head=(24, 8, 0), handR=(-0.56, -0.18, 1.22), aimR=(-0.9, -0.4, 0.35), handL=(0.44, -0.24, 1.0), aimL=(0.8, 0.1, -0.5),
                           footL=(0.02, 0.10, 0), footR=(0, 0.34, 0), pitchR=(50,), pitchL=(46,), kneeL=(0.2, -1, 0), glow=(0.7,), turn=(0, 0, 0), root=(0, 0, 0), slip=(0.0,))),
                (5.8, dict(turn=(24, 60, 0), root=(-0.42, 0.12, 0.10), chest=(10, 8, 0), head=(8, 22, 0), handR=(-0.36, -0.34, 1.30), slip=(0.75,), glow=(0.35,))),
                (7.0, dict(turn=(26, 80, 0), root=(-0.55, 0.16, 0.08), pelvis=(0, 0.06, -0.40), handL=(0.30, -0.42, 1.34), aimL=(0.5, 0.8, 0.3), slip=(1.0,), glow=(0.12,))),
            ], 10, end=False): self.finish(tr.at(f), f), views=("front",), wind=(0, 0.1, 0)),
        )

    def portrait(self):
        """Staff raised, the book open, the wind of her own power in cloth and hair."""
        p = dict(self.BASE, handR=(-0.50, -0.22, 1.12), aimR=(-0.20, -0.10, 1), handL=(0.32, -0.30, 1.27), aimL=(0.93, 0.0, 0.20), edgeL=(0.1, -0.85, -0.55), chest=(-6, 0, -4), head=(4, 0, 0), hips=(0, 3, -6),
                 glow=(1.35,), flip=(0.45,), flutter=(1.0,))
        return self.finish(p, 2.0), (1.9, 1.3, 0.3)


#: places in weapon coordinates: middle of the book's spine (left hand), crystal of the staff (right hand)
BOOK = np.array([0.03, -0.035, 0.0])
TOP = np.array([0.02, 0.0, 1.02])
