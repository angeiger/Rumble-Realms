# SPDX-License-Identifier: GPL-3.0-or-later
"""Vampire bat: gaunt little body with a shaggy collar, all fangs and hooks, between wide torn wings in team colour."""
import math

import numpy as np

from figures.whelp import SIDES, Wing, carve, dress_wing, melt, more_of, skin_of, stroke, strongest
from hero.armor import fur
from hero.cloth import torn
from hero.figure import Clip, Figure
from hero.motion import TAU, Track, wave
from hero.rig import Rig, about, mat
from hero.sdf import F, ball, cap, chain, ell, field, length, noise, prism, rot, step, union

HEAD = np.array([0, -0.345, 0.925])
BIG = 1.30  # size of the head


class BatWing(Wing):
    """Deeper bays between the fingers than a dragon has."""

    def membrane(self):
        return super().membrane(scallop=0.27, droop=0.045)


class Unit(Figure):
    HIT = 6
    PORTRAIT = dict(frame=3.6, ground=(0.5, 0.86), elevation=6, yaw=12)
    FUR, SKIN, NAIL, TIPS = "#150b1e:fur", "#432a3f:leather", "#c4b48c:bone", "#665070:fur"

    def build(self):
        r = self.rig = self.body = Bat()
        r.make()
        wings = []
        for s, k in SIDES:
            w = BatWing(r, s, (k * 0.075, -0.07, 0.89), (k * 0.36, 0.07, 0.93), (k * 0.57, -0.27, 0.95),
                        [(k * 1.20, -0.24, 0.90), (k * 1.20, 0.24, 0.88), (k * 0.90, 0.60, 0.88), (k * 0.45, 0.66, 0.86)],
                        [(k * 0.075, -0.07, 0.89), (k * 0.075, 0.08, 0.85), (k * 0.055, 0.22, 0.82), (k * 0.10, 0.36, 0.79)], bow=0.10, body=("chest", f"leg{s}"))
            w.bones("chest")
            wings.append(w)
        self.trunk(r)
        self.mane(r)
        self.head(r)
        for s, k in SIDES:
            self.leg(r, s, k)
        self.tail(r)
        nicks = dict(L=[(0.12, 0.030, 0.36), (0.31, 0.022, 0.26), (0.40, 0.020, 0.20), (0.62, 0.030, 0.42), (0.84, 0.026, 0.30)],
                     R=[(0.09, 0.022, 0.22), (0.17, 0.026, 0.36), (0.38, 0.030, 0.42), (0.57, 0.022, 0.22), (0.66, 0.024, 0.34), (0.90, 0.028, 0.28)])
        rip = [(0.56, 0.36, 0.09, 0.018), (0.66, 0.14, 0.07, 0.014), (0.62, 0.70, 0.08, 0.016)]
        arm = lambda p: 0.012 * fur(p, 38, (0.6, 0.7, -0.2)) * step(np.abs(p[:, 0]), 0.34, 0.20) + 0.0035 * np.sin(np.abs(p[:, 0]) * 210 + 2 * noise(p, 30)) * step(np.abs(p[:, 0]), 0.30, 0.36)
        for w in wings:
            gone = lambda u, v, k=w.side: any(((u - a) / l) ** 2 + ((v - (b if k == "L" else 0.96 - b)) / q) ** 2 < 1 for a, b, l, q in rip)
            dress_wing(self, w, "#2a1e26:leather", self.NAIL, thick=0.92, nicks=nicks[w.side], ragged=0.17, thumb=0.092, elbow=0, veins=1.4, relief=arm, holes=gone, light=0.55, dark=0.8, seed=8, teeth=29,
                       bone="#38282f:leather")
        self.TOP = ("head", (0, -0.33, 1.10))
        self.TIP = ("head", (0, -0.50, 0.88))

    def trunk(self, r):
        """Lean: deep ribcage with flight muscles, hollow waist, narrow hips."""
        parts = [ell((0, -0.03, 0.860), (0.098, 0.165, 0.092)), ell((0, 0.13, 0.838), (0.052, 0.13, 0.046)), ell((0, 0.235, 0.815), (0.058, 0.070, 0.043)),
                 chain([(0, -0.14, 0.885), (0, -0.24, 0.905), tuple(HEAD + (0, 0.03, 0))], [0.075, 0.060, 0.062]), cap((0, -0.12, 0.945), (0, 0.24, 0.850), 0.020)]
        for k in (1, -1):
            parts += [ell((k * 0.050, -0.085, 0.795), (0.052, 0.115, 0.050), (10, 0, k * 8)), ell((k * 0.078, -0.075, 0.905), (0.062, 0.085, 0.040), (0, 0, k * 20))]
        f = melt(parts, 0.030)
        lean = (0, 1.0, -0.25)

        def skin(p):
            flank = step(np.abs(p[:, 0]), 0.030, 0.060) * step(np.abs(p[:, 1] - 0.045), 0.120, 0.080) * step(p[:, 2], 0.945, 0.915)
            ribs = np.abs(np.sin(p[:, 1] * 62 + (p[:, 2] - 0.85) * 26)) ** 0.8
            return 0.013 * ribs * flank + (1 - 0.75 * flank) * (0.009 * fur(p, 36, lean) + 0.005 * fur(p, 70, lean, 3))

        self.weigh = skin_of(r, [("hips", (0, 0.16, 0.83), (0, 0.26, 0.815), 0.05, 0.05), ("chest", (0, -0.10, 0.86), (0, 0.07, 0.85), 0.10, 0.09), ("neck", (0, -0.17, 0.89), (0, -0.27, 0.91), 0.07, 0.06),
                                 ("head", tuple(HEAD), tuple(HEAD - (0, 0.05, 0)), 0.07, 0.07)], 0.035)
        bare = lambda p: 0.8 * step(np.abs(p[:, 0]), 0.025, 0.060) * step(np.abs(p[:, 1] - 0.03), 0.17, 0.10) * step(p[:, 2] + 0.02 * noise(p, 20), 0.935, 0.895)
        self.add(carve(f, skin, 0.035), self.FUR, res=0.0068, weights=self.weigh, ao=f, over=[(bare, "#3e2b36:leather")], edge=1.5)

    def mane(self, r):
        """Shaggy collar around neck and shoulders, a thin crest down the spine."""
        rnd = np.random.RandomState(4)
        strands, radii = [], []
        rows = [(-0.285, 0.915, 0.060, 0.060, 22, 0.115), (-0.250, 0.908, 0.064, 0.064, 26, 0.135), (-0.210, 0.900, 0.070, 0.070, 28, 0.150), (-0.165, 0.890, 0.082, 0.080, 30, 0.165), (-0.115, 0.880, 0.094, 0.088, 28, 0.165)]
        for y, z0, rx, rz, n, long in rows:
            for i in range(n):
                a = TAU * (i + 0.8 * rnd.rand()) / n
                o = np.array([math.sin(a) * rx, 0, math.cos(a) * rz])
                if abs(math.sin(a)) > 0.82 and y > -0.14:
                    continue
                u = o / np.linalg.norm(o)
                d = u * (0.45 + 0.35 * rnd.rand()) + np.array([0, 0.85, -0.12])
                d /= np.linalg.norm(d)
                q, l = np.array([0, y, z0]) + o * 0.88, long * (0.7 + 0.6 * rnd.rand())
                strands.append([q, q + d * l * 0.33 + u * 0.012, q + d * l * 0.66 + u * 0.008, q + d * l - u * 0.012])
                radii.append([0.0125, 0.0140, 0.0092, 0.0015])
        for i in range(26):
            x = 0.075 * (2 * rnd.rand() - 1)
            q = HEAD + np.array([x, -0.035 + 0.075 * rnd.rand(), 0.052 - 2.2 * x * x]) * BIG
            l = 0.10 + 0.05 * rnd.rand()
            strands.append([q, q + np.array([x, 0.33, 0.24]) * l, q + np.array([2 * x, 0.68, 0.22]) * l, q + np.array([3 * x, 1.0, 0.02]) * l])
            radii.append([0.0120, 0.0130, 0.0085, 0.0015])
        for i in range(22):
            t = i / 21
            q = np.array([0.012 * (-1) ** i, -0.08 + 0.30 * t, 0.945 - 0.095 * t])
            l = 0.095 * (1 - 0.45 * t)
            strands.append([q, q + np.array([0, 0.30, 0.20]) * l, q + np.array([0, 0.68, 0.30]) * l, q + np.array([0, 1.0, 0.22]) * l])
            radii.append([0.012, 0.012, 0.008, 0.0015])
        self.locks(strands, radii, self.FUR, hold=(1, 0.8, 0.3, 0.1), n=8, seg=6, flat=0.6, weights=self.weigh, over=[(lambda u, v, s: 0.9 * step(u, 0.45, 1.0), self.TIPS)], shape=0.4, collide=False, air=0.6, weight=0.4)

    def head(self, r):
        tilt = (6, 0, 0)
        M = rot(*tilt).astype(F)
        at = lambda f: f.at(HEAD, tilt, BIG)
        loc = lambda p: (p - HEAD.astype(F)) @ M / BIG
        k2 = (1, -1)
        # Flat, broad skull; brows like a V, sharp cheekbones over hollow cheeks, squashed snout.
        parts = [ell((0, 0.0, 0.012), (0.080, 0.085, 0.052)), ell((0, -0.082, -0.006), (0.054, 0.046, 0.032))]
        for k in k2:
            parts += [chain([(k * 0.008, -0.108, 0.024), (k * 0.046, -0.094, 0.046), (k * 0.086, -0.036, 0.058)], [0.015, 0.0185, 0.010], n=4), cap((k * 0.040, -0.100, -0.006), (k * 0.090, -0.010, 0.006), 0.014, 0.019),
                      ell((k * 0.030, -0.110, -0.014), (0.027, 0.026, 0.021)), cap((k * 0.068, 0.01, -0.01), (k * 0.060, -0.03, -0.035), 0.022, 0.016)]
        sk = melt(parts, 0.018)
        for k in k2:
            sk = sk.cut(ell((k * 0.050, -0.104, 0.021), (0.026, 0.026, 0.0125), (0, -k * 26, k * 34)), 0.007)
            sk = sk.cut(ell((k * 0.086, -0.052, -0.020), (0.020, 0.032, 0.014)), 0.010)
        sk = sk.cut(field(lambda p: p[:, 2] + 0.030 - 0.12 * step(p[:, 1], -0.02, 0.04), (-0.2, -0.3, -0.2), (0.2, 0.2, 0.02)), 0.006)

        for k in k2:  # slits instead of round nostrils
            sk = sk.cut(ell((k * 0.017, -0.137, -0.006), (0.0045, 0.014, 0.0120), (0, k * 38, 0)), 0.004)

        def wrinkle(p):
            d = length((p - np.array([0, -0.130, 0.004], F)) * np.array([1, 1, 1.2], F))
            face = step(p[:, 1], -0.010, -0.040)
            return 0.0055 * np.sin(d * 330 + 1.8 * noise(p, 40)) * face * step(d, 0.120, 0.06) * step(d, 0.018, 0.030) + (1 - face) * 0.008 * fur(p, 46, (0, 0.9, 0.3))

        hair = lambda p: step(loc(p)[:, 1] + 0.30 * np.clip(loc(p)[:, 2], 0, 0.1) + 0.012 * noise(p, 45), -0.040, -0.018)
        dark = melt([ell((k * 0.051, -0.106, 0.021), (0.031, 0.030, 0.017), (0, -k * 26, k * 34)) for k in k2])
        self.add(at(carve(sk, wrinkle, 0.02)), self.SKIN, bone="head", res=0.0052, ao=at(sk), edge=1.6,
                 over=[(hair, self.FUR), (at(dark), "#0a0608:skin"), (lambda p: step(loc(p)[:, 2], -0.022, -0.029), "#74161e:skin")])
        self.add(at(union([ell((k * 0.049, -0.101, 0.018), (0.0185, 0.012, 0.0058), (0, -k * 26, k * 34)) for k in k2])), "#ffcf2a:glow:2.8", bone="head", res=0.0032)
        # Leaf on the nose, laid back.
        leaf = prism([(-0.020, 0.004), (-0.036, 0.022), (-0.024, 0.036), (-0.013, 0.050), (0, 0.108), (0.013, 0.050), (0.024, 0.036), (0.036, 0.022), (0.020, 0.004), (0, -0.004)], 0.015, 0.004, (0, -0.128, 0.004), (-26, 0, 0))
        leaf = leaf.u(cap((0, -0.134, 0.006), (0, -0.108, 0.088), 0.0065, 0.003), k=0.006)
        self.add(at(leaf), "#633a42:skin", bone="head", res=0.0045, edge=1.7)
        # Ears: short, broad, torn, standing off to the sides.
        for s, k in SIDES:
            pts = [(-0.045, 0.0), (-0.098, 0.040), (-0.080, 0.062), (-0.116, 0.086), (-0.084, 0.108), (-0.094, 0.142), (-0.054, 0.152), (-0.036, 0.208), (-0.004, 0.222), (0.012, 0.170), (0.024, 0.176), (0.032, 0.118), (0.058, 0.092), (0.056, 0.042), (0.036, 0.0)]
            e = prism([(-k * x, z) for x, z in pts][::k], 0.030, 0.0, wedge=0.028)
            bend = lambda p: np.stack([p[:, 0], p[:, 1] + 6.0 * p[:, 0] ** 2 - 1.2 * p[:, 2] ** 2, p[:, 2]], 1)
            e = e.warp(bend, 0.05).cut(ell((-0.012 * -k, -0.022, 0.085), (0.066, 0.023, 0.095)).warp(bend, 0.05), 0.009)
            e = e.disp(lambda p: 0.0018 * np.sin(p[:, 2] * 190 + 14 * p[:, 0]) * step(p[:, 1], 0.0, -0.01), 0.01)
            m = mat((rot(18, k * 29, k * 14) * 1.22).astype(float), r.at(f"ear{s}"))
            inner = lambda p: 0.9 * step(p[:, 1] + 6.0 * p[:, 0] ** 2 - 1.2 * p[:, 2] ** 2, 0.0, -0.006) * step(np.abs(p[:, 0] - 0.012 * k), 0.074, 0.052)
            self.add(e, "#221821:leather", bone=f"ear{s}", res=0.0055, frame=m, over=[(inner, "#8a5a5c:skin"), (lambda p: 0.75 * inner(p) * step(np.abs(p[:, 0]), 0.03, 0.006) * step(p[:, 2], 0.16, 0.02), "#35181e:skin")], edge=1.6)
        # Two daggers in front, a saw of small teeth across the wide mouth.
        up, lo = [], []
        for k in k2:
            up += [chain([(k * 0.034, -0.120, -0.020), (k * 0.039, -0.134, -0.066), (k * 0.034, -0.122, -0.124)], [0.0140, 0.0108, 0.0015], n=3)]
            up += [chain([(k * x, y, -0.024), (k * x, y - 0.004, -0.030 - h)], [0.0085, 0.0015], n=2) for x, y, h in ((0.011, -0.132, 0.022), (0.053, -0.100, 0.034), (0.062, -0.078, 0.028), (0.068, -0.055, 0.022))]
            lo += [chain([(k * 0.024, -0.112, -0.064), (k * 0.027, -0.124, -0.038), (k * 0.025, -0.116, -0.004)], [0.0110, 0.0085, 0.0015], n=3)]
            lo += [chain([(k * x, y, -0.060), (k * x, y, -0.052 + h)], [0.0080, 0.0015], n=2) for x, y, h in ((0.040, -0.098, 0.030), (0.052, -0.076, 0.026), (0.060, -0.052, 0.020))]
        self.add(at(melt(up)), "tooth", bone="head", res=0.0045)
        self.add(at(melt(lo)), "tooth", bone="jaw", res=0.0045)
        jaw = melt([chain([(k * 0.072, 0.010, -0.034), (k * 0.060, -0.068, -0.068), (k * 0.018, -0.114, -0.074)], [0.021, 0.015, 0.015], n=4) for k in k2] + [ell((0, -0.055, -0.076), (0.052, 0.062, 0.012))], 0.014)
        self.add(at(carve(jaw, lambda p: 0.004 * fur(p, 50, (0, 0.9, 0.2)), 0.012)), self.SKIN, bone="jaw", res=0.0052, ao=at(jaw), edge=1.5, over=[(lambda p: step(loc(p)[:, 2], -0.073, -0.064) * step(np.abs(loc(p)[:, 0]), 0.056, 0.044), "#9a1a24:skin")])
        self.add(at(chain([(0, -0.02, -0.062), (0, -0.075, -0.050), (0.004, -0.125, -0.056), (0.008, -0.155, -0.080)], [0.016, 0.016, 0.012, 0.004], n=4)), "#b8323c:skin", bone="jaw", res=0.0055)

    def leg(self, r, s, k):
        """Sinewy leg stretched to the back, spread toes with long hooks."""
        a, b, c = r.at(f"leg{s}"), r.at(f"shank{s}"), r.at(f"paw{s}")
        self.add(carve(cap(a, b, 0.040, 0.021), lambda p: 0.008 * fur(p, 40, b - a), 0.02), self.FUR, bone=f"leg{s}", res=0.0070, edge=1.4)
        self.add(melt([cap(b, c, 0.019, 0.013), ball(b, 0.023), ell(b * 0.7 + c * 0.3, (0.018, 0.045, 0.019))], 0.012), self.SKIN, bone=f"shank{s}", res=0.0062, edge=1.4)
        toes, nails = [ball(c, 0.021)], []
        for i in (-1, 0, 1):
            d = np.array([i * 0.62, 0.80, -0.22])
            d /= np.linalg.norm(d)
            e = c + d * 0.056
            toes.append(chain([c, (c + e) / 2 + (0, 0, 0.012), e], [0.0145, 0.0130, 0.0125], n=3))
            nails.append(chain([e - d * 0.01, e + d * 0.034 + (0, 0, 0.004), e + d * 0.058 + (0, 0, -0.030), e + d * 0.040 + (0, 0, -0.082)], [0.0130, 0.0135, 0.0098, 0.0015], n=4))
        e = c + (0, -0.030, -0.022)
        toes.append(cap(c, e, 0.0145, 0.0120))
        nails.append(chain([e, e + (0, -0.030, -0.022), e + (0, -0.026, -0.066)], [0.0120, 0.0115, 0.0015], n=4))
        self.add(union(toes, 0.010), self.SKIN, bone=f"paw{s}", res=0.006)
        self.add(melt(nails), self.NAIL, bone=f"paw{s}", res=0.006)

    def tail(self, r):
        """Torn skin between the legs."""
        nu, nv = 8, 9
        g, w, hold = np.zeros((nu, nv, 3)), np.zeros((nu, nv, len(r.order)), F), np.zeros((nu, nv))
        at = {s: [r.at(f"leg{s}"), r.at(f"shank{s}"), r.at(f"paw{s}")] for s in "LR"}
        for i in range(nu):
            for j in range(nv):
                t, v = i / (nu - 1), j / (nv - 1)
                x = t * (1 - 0.30 * 4 * v * (1 - v)) * 1.9
                for s, f in (("L", 1 - v), ("R", v)):
                    h, n, p = at[s]
                    q = h + (n - h) * min(x, 1) + (p - n) * max(x - 1, 0)
                    g[i, j] += q * f
                    w[i, j, r.order.index(f"leg{s}" if x <= 1 else f"shank{s}")] += f
                hold[i, j] = 1.0 if i == 0 or j in (0, nv - 1) else 0.0
        flat = strongest(w.reshape(-1, len(r.order)))
        self.drape(g, hold, "team:skin", nu=26, nv=40, thick=0.007, hem=torn(0.22, 13, 5), weights=lambda v: flat, over=[(lambda u, v, s: 0.8 * step(np.minimum(v, 1 - v), 0.22, 0.02), "team_dark:skin"), (lambda u, v, s: 0.7 * step(u, 0.5, 0.1), "team_dark:skin")],
                   collide=False, air=0.5, weight=0.35)


class Bat(Rig):
    def make(self):
        b = self.bone
        b("root")
        b("chest", "root", (0, 0.0, 0.86))
        b("hips", "chest", (0, 0.13, 0.84))
        b("neck", "chest", (0, -0.15, 0.89))
        b("head", "neck", (0, -0.29, 0.92))
        b("jaw", "head", tuple(HEAD + np.array([0, 0.012, -0.036]) * BIG))
        for s, k in SIDES:
            b(f"ear{s}", "head", tuple(HEAD + np.array([k * 0.058, 0.018, 0.038]) * BIG))
            b(f"leg{s}", "hips", (k * 0.042, 0.255, 0.812))
            b(f"shank{s}", f"leg{s}", (k * 0.105, 0.365, 0.795))
            b(f"paw{s}", f"shank{s}", (k * 0.135, 0.505, 0.775))

    def plain(self):
        return self

    # ---- movement -------------------------------------------------------------------------

    REST = dict(root=(0, 0, 0), tumble=(0, 0, 0), body=(0, 0, 0), chest=(0, 0, 0), hips=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0), jaw=(0,), ears=(0,), wing=(0, 0, 0), fold=(0,), wrist=(0,), curl=(0,),
                wingL=(0, 0, 0), wingR=(0, 0, 0), foldL=(0,), foldR=(0,), legs=(0, 0), legL=(0, 0), legR=(0, 0), splay=(0,), paws=(0,))
    SHUT = (96, 72, 54, 38)

    def solve(self, pose):
        p = {k: np.asarray(v, float) for k, v in {**self.REST, **pose}.items()}
        m = {"root": mat(None, p["root"]) @ about((0, 0, 0.85), rot(*p["tumble"]).astype(float))}
        fk = self.fk
        fk(m, "chest", p["chest"], p["body"])
        for n in ("hips", "neck", "head"):
            fk(m, n, p[n])
        fk(m, "jaw", (p["jaw"][0], 0, 0))
        for s, k in SIDES:
            fk(m, f"ear{s}", (p["ears"][0], 0, k * p["ears"][0] * 0.4))
            a, b = p["legs"] + p["leg" + s]
            fk(m, f"leg{s}", (a, 0, k * p["splay"][0]))
            fk(m, f"shank{s}", (b, 0, 0))
            fk(m, f"paw{s}", (p["paws"][0], 0, 0))
            up, sweep, twist = p["wing"] + p["wing" + s]
            f, w, c = p["fold"][0] + p["fold" + s][0], p["wrist"][0], p["curl"][0]
            fk(m, f"wa{s}", (twist, -k * up, k * (sweep + 40 * f)))
            fk(m, f"wf{s}", (0, -k * w * 0.6, -k * 88 * f))
            for i in range(4):
                fk(m, f"f{i}{s}", (0, -k * (w * 0.4 - c * 0.45), k * self.SHUT[i] * f))
                fk(m, f"g{i}{s}", (0, k * c * (0.6 + 0.12 * i), 0))
        return m


#: gliding on wide wings: body level, head stretched forward and up, legs and claws trailing
BASE = dict(body=(0, 0.02, 0.0), chest=(-6, 0, 0), hips=(6, 0, 0), neck=(-6, 0, 0), head=(-8, 0, 4), jaw=(30,), legs=(6, 8), paws=(14,), wing=(8, 0, 0))
N = 10

more = more_of(Bat.REST)


def beat(base, t, high=37, low=-19, lift=0.050, fold=0.20, hang=1.0):
    """One beat of the wings, wide open all the time: the body is lifted by the stroke, a little late; head, ears and legs follow."""
    t = t + 0.3  # the first picture shows the wings at their widest
    c, bell, down, rise = stroke(t % 1, high - 8, low - 8, fold)
    return more(more(base, **c), body=(0, 0.012 * rise, lift * rise), chest=(4 * wave(t, -0.05) * hang, 0, 0), hips=(-6 * wave(t, -0.15), 0, 0), neck=(-5 * wave(t, -0.10), 0, 0), head=(3 * wave(t, -0.2), 0, 0),
                legs=(8 * wave(t, -0.25), 10 * wave(t, -0.35)), ears=(6 * wave(t, 0.1),), jaw=(5 * wave(t),))


def _clips(self):
    self.CELL_WAY = 1.41
    rush = more(BASE, chest=(16, 0, 0), neck=(-6, 0, 0), head=(-6, 0, -4), legs=(4, 4), body=(0, -0.04, 0.01), jaw=(-8,), ears=(-14,), wing=(0, 6, 0))
    B = {**Bat.REST, **beat(BASE, 0.0)}
    # Rears up in the air, then falls on the prey with claws and fangs first.
    attack = Track(B, [
        (1.3, dict(wing=(-26, 0, 8), fold=(0.04,), curl=(-14,), body=(0, 0.05, 0.07), chest=(-14, 0, 0), legs=(-10, 10))),
        (4.0, dict(wing=(48, 2, 34), fold=(0.10,), curl=(14,), wrist=(0,), body=(0, 0.16, 0.20), chest=(-52, 0, 0), hips=(-10, 0, 0), neck=(16, 0, 0), head=(26, 0, 0), jaw=(40,), ears=(-20,), legs=(-50, -20), splay=(16,), paws=(-10,))),
        (6.0, dict(wing=(30, 0, 40), fold=(0.02,), curl=(-16,), body=(0, -0.36, -0.03), chest=(-40, 0, 0), hips=(-40, 0, 0), neck=(12, 0, 0), head=(4, 0, 0), jaw=(56,), ears=(-34,), legs=(-92, -6), splay=(24,), paws=(-10,))),
        (7.3, dict(wing=(-8, 0, 14), fold=(0.04,), curl=(-20,), body=(0, -0.38, -0.08), chest=(-14, 0, 0), hips=(-38, 0, 0), neck=(10, 0, 0), head=(4, 0, 0), jaw=(2,), legs=(-92, -18), splay=(12,), paws=(-30,))),
        (9.4, dict(wing=(-26, 0, 6), fold=(0.06,), curl=(-8,), body=(0, -0.12, 0.03), chest=(-8, 0, 0), hips=(0, 0, 0), neck=(-6, 0, 0), jaw=(18,), legs=(-20, 0), splay=(0,), ears=(-8,), paws=(10,))),
    ], 12, lag=dict(ears=0.4))
    # Tumbles once around itself with buckling wings and lies sprawled on its belly.
    death = Track(B, [
        (1.3, dict(tumble=(-34, 34, 10), wing=(60, -10, 0), fold=(0.1,), curl=(30,), jaw=(50,), head=(-10, 0, 24), legs=(-40, 40), root=(0, 0.04, 0.04))),
        (3.8, dict(tumble=(24, 150, 40), root=(0, 0.02, -0.16), chest=(-12, 0, 0), fold=(0.55,), wing=(48, 10, 0), curl=(40,), wingL=(20, 0, 0), wingR=(-20, 0, 0), jaw=(34,), head=(16, 0, -10), legs=(-80, 60))),
        (6.0, dict(tumble=(14, 300, 38), root=(0, 0, -0.38), chest=(0, 0, 0), fold=(0.45,), wing=(34, 10, 0), curl=(20,), legs=(-20, 20))),
        (7.2, dict(tumble=(0, 356, 24), root=(0, 0, -0.69), chest=(0, 0, 0), hips=(2, 0, 0), neck=(6, 0, 10), head=(-2, 0, 24), fold=(0.12,), wing=(-3, 6, 0), wingL=(0, 0, 0), wingR=(0, 0, 0), curl=(5,), wrist=(0,), legs=(4, 4), paws=(0,), jaw=(30,))),
        (8.0, dict(root=(0, 0, -0.665), wing=(3, 6, 0))),
        (8.9, dict(tumble=(0, 360, 22), root=(0, 0, -0.70), fold=(0.20,), foldL=(0.16,), foldR=(-0.06,), wing=(-4, 8, 0), head=(2, 0, 30), jaw=(20,), ears=(-16,))),
    ], N, end=False)
    return dict(idle=Clip(N, 0.56, lambda f: beat(BASE, f / N), loop=True, wind=(0, 0.3, 0)), walk=Clip(N, 0.56, lambda f: beat(rush, f / N, 40, -25, 0.045, 0.20, 0.7), loop=True, wind=(0, 1.8, 0)),
                attack=Clip(12, 0.70, attack), death=Clip(N, 1.3, death, views=("front",)))


def _portrait(self):
    """Stoops at the viewer: wings thrown up and wide, the claws come along with the fangs."""
    return more(BASE, chest=(16, 0, -4), hips=(-34, 0, 0), neck=(0, 0, 0), head=(-2, 0, 0), jaw=(26,), legs=(-64, 0), splay=(26,), paws=(-20,), ears=(8,), wing=(4, -6, 20), fold=(0.42,), curl=(-12,), body=(0, 0, 0.10)), (0.1, 0.5, 0.1)


Unit.clips = _clips
Unit.portrait = _portrait
