# SPDX-License-Identifier: GPL-3.0-or-later
"""Vampire bat: shaggy, wrinkled, all fangs and hooks, on wide torn wings in team colour."""
import math

import numpy as np

from figures.whelp import SIDES, Wing, carve, dress_wing, melt, more_of, skin_of, stroke
from hero.armor import fur
from hero.figure import Clip, Figure
from hero.motion import TAU, Track, wave
from hero.rig import Rig, about, mat
from hero.sdf import F, ball, cap, chain, ell, field, length, noise, prism, rot, step, union

HEAD = np.array([0, -0.235, 0.955])
BIG = 1.28  # size of the head


class Unit(Figure):
    HIT = 6
    PORTRAIT = dict(frame=3.0, ground=(0.5, 0.93), elevation=4, yaw=22)
    FUR, SKIN, NAIL = "#332c31:fur", "#83706a:leather", "#c9bb95:bone"

    def build(self):
        r = self.rig = self.body = Bat()
        r.make()
        wings = []
        for s, k in SIDES:
            w = Wing(r, s, (k * 0.075, -0.05, 0.90), (k * 0.31, 0.11, 0.93), (k * 0.50, -0.17, 0.95),
                     [(k * 1.04, -0.13, 0.90), (k * 1.06, 0.26, 0.88), (k * 0.78, 0.50, 0.88), (k * 0.42, 0.50, 0.86)],
                     [(k * 0.075, -0.05, 0.90), (k * 0.10, 0.10, 0.84), (k * 0.09, 0.24, 0.78), (k * 0.12, 0.36, 0.67)], bow=0.09, body=("chest", f"leg{s}"))
            w.bones("chest")
            wings.append(w)
        self.trunk(r)
        self.head(r)
        for s, k in SIDES:
            self.leg(r, s, k)
        nicks = dict(L=[(0.12, 0.030, 0.34), (0.31, 0.022, 0.26), (0.40, 0.020, 0.20), (0.62, 0.030, 0.40), (0.84, 0.026, 0.30)],
                     R=[(0.09, 0.022, 0.22), (0.17, 0.026, 0.36), (0.38, 0.030, 0.42), (0.57, 0.022, 0.22), (0.66, 0.024, 0.32), (0.90, 0.028, 0.28)])
        rip = [(0.52, 0.36, 0.09, 0.020), (0.63, 0.14, 0.07, 0.016), (0.60, 0.70, 0.08, 0.018)]
        for w in wings:
            gone = lambda u, v, k=w.side: any(((u - a) / l) ** 2 + ((v - (b if k == "L" else 0.96 - b)) / q) ** 2 < 1 for a, b, l, q in rip)
            dress_wing(self, w, "#241c20:leather", self.NAIL, thick=0.80, nicks=nicks[w.side], ragged=0.13, thumb=0.105, elbow=0, veins=1.25, holes=gone, light=0.6, dark=0.85, seed=8)
        self.TOP = ("head", (0, -0.18, 1.20))
        self.TIP = ("head", (0, -0.36, 0.90))

    def trunk(self, r):
        f = melt([ell((0, -0.03, 0.862), (0.150, 0.150, 0.135)), ell((0, -0.06, 0.80), (0.095, 0.12, 0.10)), ell((0, 0.12, 0.818), (0.066, 0.140, 0.068)), ell((0, 0.23, 0.782), (0.042, 0.075, 0.042)),
                  ell((0, -0.12, 0.915), (0.100, 0.085, 0.085)), ell((0.085, -0.03, 0.895), (0.075, 0.09, 0.060)), ell((-0.085, -0.03, 0.895), (0.075, 0.09, 0.060))], 0.05)
        lean = (0, 0.9, -0.55)
        shag = lambda p: 0.013 * fur(p, 34, lean) + 0.008 * fur(p, 64, lean, 3)
        self.fur_field = f
        table = [("hips", (0, 0.14, 0.81), (0, 0.28, 0.77), 0.09, 0.06), ("chest", (0, -0.08, 0.86), (0, 0.04, 0.85), 0.12, 0.12), ("neck", (0, -0.14, 0.92), (0, -0.19, 0.94), 0.09, 0.08)]
        self.weigh = skin_of(r, table, 0.04)
        pale = lambda p: 0.75 * step(p[:, 2] + 0.35 * p[:, 1] + 0.03 * noise(p, 14), 0.83, 0.75)
        back = lambda p: 0.5 * step(p[:, 2] + 0.03 * noise(p, 12), 0.90, 0.95)
        self.add(carve(f, shag, 0.035), self.FUR, res=0.0075, weights=self.weigh, ao=f, over=[(pale, "#6d5a50:fur"), (back, "#171216:fur")], edge=1.3)
        # Shaggy mane around neck and shoulders, long tufts on breast and back.
        rnd = np.random.RandomState(4)
        strands, radii = [], []
        rows = [(-0.205, 0.905, 0.060, 0.062, 16, 0.105, 0.55), (-0.198, 0.885, 0.082, 0.078, 20, 0.115, 0.5), (-0.185, 0.935, 0.088, 0.082, 22, 0.115, 0.30), (-0.150, 0.925, 0.098, 0.088, 26, 0.125, 0.35), (-0.115, 0.905, 0.112, 0.102, 28, 0.125, 0.40), (-0.075, 0.885, 0.124, 0.115, 28, 0.130, 0.45), (-0.030, 0.865, 0.128, 0.125, 28, 0.130, 0.45),
                (0.015, 0.850, 0.126, 0.124, 28, 0.125, 0.5), (0.060, 0.835, 0.098, 0.100, 24, 0.105, 0.35), (0.105, 0.820, 0.074, 0.078, 20, 0.085, 0.3), (0.150, 0.810, 0.058, 0.060, 16, 0.070, 0.3), (0.200, 0.795, 0.046, 0.046, 12, 0.060, 0.3)]
        for y, z0, rx, rz, n, long, down in rows:
            rad = (rx, rz)
            for i in range(n):
                a = TAU * (i + 0.8 * rnd.rand()) / n
                o = np.array([math.sin(a) * rad[0], 0, math.cos(a) * rad[1]])
                if abs(math.sin(a)) > 0.80 and -0.11 < y < 0.05:
                    continue
                c = np.array([0, y, z0])
                u = o / np.linalg.norm(o)
                d = u * (0.30 + 0.25 * rnd.rand()) + np.array([0, 0.85, -down * 0.7])
                d /= np.linalg.norm(d)
                q = c + o * 0.90
                l = long * (0.75 + 0.5 * rnd.rand())
                strands.append([q, q + d * l * 0.33 + u * 0.010, q + d * l * 0.66 + u * 0.006, q + d * l - u * 0.012])
                radii.append([0.0125, 0.0145, 0.0095, 0.0015])
        self.locks(strands, radii, self.FUR, hold=(1, 0.7, 0.25, 0.1), n=8, seg=6, flat=0.6, weights=self.weigh, over=[(lambda u, v, s: 0.95 * step(u, 0.30, 0.95) * (0.15 + 0.85 * step(v, 0.72, 0.42)), "#85786f:fur")], shape=0.35, collide=False, air=0.7, weight=0.5)

    def head(self, r):
        tilt = (6, 0, 0)
        M = rot(*tilt).astype(F)
        at = lambda f: f.at(HEAD, tilt, BIG)
        loc = lambda p: (p - HEAD.astype(F)) @ M / BIG
        k2 = (1, -1)
        # Skull with short, broad snout, bulging cheeks and heavy brows.
        parts = [ell((0, 0.0, 0.020), (0.080, 0.090, 0.072)), ell((0, -0.080, -0.010), (0.050, 0.055, 0.040))]
        for k in k2:
            parts += [ell((k * 0.052, -0.030, -0.016), (0.040, 0.062, 0.042)), cap((k * 0.018, -0.088, 0.036), (k * 0.070, -0.042, 0.062), 0.013, 0.022), ell((k * 0.026, -0.108, -0.012), (0.024, 0.030, 0.024))]
        sk = melt(parts, 0.022)
        for k in k2:
            sk = sk.cut(ell((k * 0.044, -0.090, 0.020), (0.021, 0.030, 0.014), (0, 0, k * 30)), 0.010)
        sk = sk.cut(field(lambda p: p[:, 2] + 0.034 - 0.12 * step(p[:, 1], -0.04, 0.02), (-0.2, -0.3, -0.2), (0.2, 0.2, 0.02)), 0.008)

        def wrinkle(p):
            d = length((p - np.array([0, -0.125, 0.0], F)) * np.array([1, 1, 1.3], F))
            face = step(p[:, 1], -0.020, -0.050)
            return 0.0032 * np.sin(d * 420 + 1.5 * noise(p, 40)) * face * step(d, 0.075, 0.05) + (1 - face) * (0.010 * fur(p, 44, (0, 0.9, 0.35)) + 0.003)

        hair = lambda p: step(loc(p)[:, 1] + 0.25 * np.clip(loc(p)[:, 2], 0, 0.1) + 0.012 * noise(p, 45), -0.062, -0.040)
        dark = melt([ell((k * 0.046, -0.094, 0.020), (0.028, 0.034, 0.020)) for k in k2])
        self.add(at(carve(sk, wrinkle, 0.02)), self.SKIN, bone="head", res=0.0055, ao=at(sk), edge=1.4,
                 over=[(hair, self.FUR), (at(dark), "#0b0709:skin"), (lambda p: step(loc(p)[:, 2], -0.026, -0.033), "#641c22:skin")])
        self.add(at(union([ell((k * 0.0405, -0.096, 0.015), (0.0105, 0.011, 0.0058), (0, k * 20, k * 30)) for k in k2])), "#ffd02e:glow:2.6", bone="head", res=0.0035)
        # Shaggy crown and cheeks.
        rnd = np.random.RandomState(9)
        hs, rs = [], []
        for i in range(60):
            a, y = math.radians(-125 + 250 * rnd.rand()), -0.035 + 0.075 * rnd.rand()
            o = np.array([math.sin(a), 0, math.cos(a)])
            q = np.array([0, y, 0.018]) + o * np.array([0.078, 0, 0.070])
            d = o * 0.45 + np.array([0, 0.9, -0.15])
            l = 0.075 * (0.7 + 0.6 * rnd.rand())
            hs.append([HEAD + M.astype(float) @ (x * BIG) for x in (q - o * 0.010, q + d * l * 0.4 + o * 0.006, q + d * l * 0.75, q + d * l - o * 0.008)])
            rs.append([0.013, 0.013, 0.008, 0.0015])
        self.locks(hs, rs, self.FUR, hold=(1, 1, 0.6, 0.3), n=7, seg=6, flat=0.6, bone="head", over=[(lambda u, v, s: 0.7 * step(u, 0.4, 1.0), "#85786f:fur")], shape=0.5, collide=False, air=0.5, weight=0.4)
        # Leaf on the nose.
        leaf = prism([(-0.030, 0.0), (-0.034, 0.020), (-0.020, 0.040), (-0.010, 0.056), (0, 0.098), (0.010, 0.056), (0.020, 0.040), (0.034, 0.020), (0.030, 0.0), (0, -0.012)], 0.016, 0.004, (0, -0.128, 0.004), (18, 0, 0))
        leaf = leaf.cut(ell((0.011, -0.140, 0.012), (0.006, 0.014, 0.009)), 0.004).cut(ell((-0.011, -0.140, 0.012), (0.006, 0.014, 0.009)), 0.004).u(cap((0, -0.134, 0.010), (0, -0.112, 0.080), 0.007, 0.002), k=0.008)
        self.add(at(leaf), "#7a5450:skin", bone="head", res=0.0045, edge=1.5)
        # Ears: tall ragged leaves, hollow in front, with ribs.
        for s, k in SIDES:
            pts = [(-0.045, 0.0), (-0.092, 0.060), (-0.080, 0.092), (-0.106, 0.120), (-0.082, 0.165), (-0.088, 0.205), (-0.050, 0.240), (-0.022, 0.310), (0.004, 0.335), (0.016, 0.280), (0.046, 0.205), (0.066, 0.125), (0.062, 0.050), (0.035, 0.0)]
            e = prism([(-k * x, z) for x, z in pts][::k], 0.030, 0.0, wedge=0.030)
            bend = lambda p: np.stack([p[:, 0], p[:, 1] + 3.2 * p[:, 0] ** 2 * 2.2 - 0.9 * p[:, 2] ** 2, p[:, 2]], 1)
            e = e.warp(bend, 0.05)
            cup = ell((-0.006, -0.024, 0.125), (0.062, 0.024, 0.130)).warp(bend, 0.05)
            ribs = lambda p: 0.0016 * np.sin(p[:, 2] * 170 + 14 * p[:, 0]) * step(p[:, 1] + 7 * p[:, 0] ** 2 - 0.9 * p[:, 2] ** 2, 0.004, -0.004)
            e = e.cut(cup, 0.010).disp(ribs, 0.01)
            m = mat(rot(-8, k * 24, k * 26).astype(float), HEAD + np.array([k * 0.060, 0.020, 0.068]))
            inner = lambda p: 0.9 * step(p[:, 1] + 7 * p[:, 0] ** 2 - 0.9 * p[:, 2] ** 2, 0.0, -0.006) * step(np.abs(p[:, 0] + 0.006 * k), 0.072, 0.050)
            self.add(e, "#352a2e:leather", bone=f"ear{s}", res=0.0055, frame=m, over=[(inner, "#a07468:skin"), (lambda p: 0.8 * inner(p) * step(np.abs(p[:, 0]), 0.03, 0.005) * step(p[:, 2], 0.2, 0.03), "#3a1c20:skin")], edge=1.5)
        # Fangs like daggers.
        up, lo = [], []
        for k in k2:
            up += [chain([(k * 0.027, -0.122, -0.022), (k * 0.031, -0.134, -0.064), (k * 0.027, -0.122, -0.118)], [0.0135, 0.0105, 0.0015], n=3)]
            up += [chain([(k * x, y, -0.026), (k * x, y, -0.030 - h)], [0.008, 0.0015], n=2) for x, y, h in ((0.010, -0.134, 0.022), (0.043, -0.100, 0.034), (0.050, -0.076, 0.026))]
            lo += [chain([(k * 0.019, -0.112, -0.068), (k * 0.021, -0.122, -0.044), (k * 0.019, -0.114, -0.012)], [0.010, 0.0075, 0.0015], n=3)]
            lo += [chain([(k * x, y, -0.064), (k * x, y, -0.056 + h)], [0.0075, 0.0015], n=2) for x, y, h in ((0.032, -0.092, 0.030), (0.040, -0.068, 0.024))]
        self.add(at(melt(up)), "tooth", bone="head", res=0.0045)
        self.add(at(melt(lo)), "tooth", bone="jaw", res=0.0045)
        jaw = melt([chain([(k * 0.050, 0.005, -0.040), (k * 0.040, -0.070, -0.074), (k * 0.012, -0.112, -0.078)], [0.022, 0.016, 0.015], n=4) for k in k2] + [ell((0, -0.055, -0.080), (0.036, 0.060, 0.014))], 0.018)
        self.add(at(carve(jaw, lambda p: 0.003 * np.sin(p[:, 1] * 260), 0.01)), self.SKIN, bone="jaw", res=0.0055, ao=at(jaw), over=[(lambda p: step(loc(p)[:, 2], -0.076, -0.068) * step(np.abs(loc(p)[:, 0]), 0.036, 0.026), "#8a2028:skin")])
        self.add(at(chain([(0, -0.02, -0.066), (0, -0.075, -0.056), (0.004, -0.125, -0.064), (0.008, -0.150, -0.088)], [0.014, 0.014, 0.011, 0.004], n=4)), "#a8303a:skin", bone="jaw", res=0.0055)

    def leg(self, r, s, k):
        """Thin shaggy thigh, bony shank, foot with five hooks."""
        a, b, c = r.at(f"leg{s}"), r.at(f"shank{s}"), r.at(f"paw{s}")
        self.add(carve(cap(a, b, 0.050, 0.026), lambda p: 0.013 * fur(p, 34, b - a), 0.02), self.FUR, bone=f"leg{s}", res=0.0075, edge=1.3)
        self.add(melt([cap(b, c, 0.022, 0.013), ball(b, 0.024), ell(b * 0.7 + c * 0.3 + (0, 0.008, 0), (0.021, 0.024, 0.045), (20, 0, 0))], 0.012), self.SKIN, bone=f"shank{s}", res=0.0065)
        toes, nails = [ball(c, 0.021)], []
        for i in (-1.5, -0.5, 0.5, 1.5):
            d = np.array([i * 0.30, -0.80, -0.35])
            d /= np.linalg.norm(d)
            e = c + d * 0.062 + (i * 0.008, 0, 0)
            toes.append(chain([c, (c + e) / 2 + (0, -0.004, 0.012), e], [0.014, 0.013, 0.012], n=3))
            nails.append(chain([e - d * 0.01, e + d * 0.030 + (0, -0.012, 0.004), e + d * 0.045 + (0, -0.010, -0.040), e + (0, 0.014, -0.078)], [0.012, 0.0125, 0.009, 0.0015], n=4))
        self.add(union(toes, 0.010), self.SKIN, bone=f"paw{s}", res=0.006)
        self.add(melt(nails), self.NAIL, bone=f"paw{s}", res=0.006)


class Bat(Rig):
    def make(self):
        b = self.bone
        b("root")
        b("chest", "root", (0, 0.0, 0.85))
        b("hips", "chest", (0, 0.12, 0.82))
        b("neck", "chest", (0, -0.13, 0.91))
        b("head", "neck", tuple(HEAD))
        b("jaw", "head", (0, -0.225, 0.908))
        for s, k in SIDES:
            b(f"ear{s}", "head", tuple(HEAD + (k * 0.060, 0.020, 0.068)))
            b(f"leg{s}", "hips", (k * 0.050, 0.22, 0.775))
            b(f"shank{s}", f"leg{s}", (k * 0.110, 0.32, 0.690))
            b(f"paw{s}", f"shank{s}", (k * 0.105, 0.345, 0.560))

    def plain(self):
        return self

    # ---- movement -------------------------------------------------------------------------

    REST = dict(root=(0, 0, 0), tumble=(0, 0, 0), body=(0, 0, 0), chest=(0, 0, 0), hips=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0), jaw=(0,), ears=(0,), wing=(0, 0, 0), fold=(0,), wrist=(0,), curl=(0,),
                wingL=(0, 0, 0), wingR=(0, 0, 0), foldL=(0,), foldR=(0,), legs=(0, 0), legL=(0, 0), legR=(0, 0), paws=(0,))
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
            fk(m, f"leg{s}", (a, 0, 0))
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


#: hovering: body hangs half upright below the wings, claws ready
BASE = dict(body=(0, 0, 0.03), chest=(-48, 0, 0), hips=(-2, 0, 0), neck=(20, 0, 0), head=(32, 0, 0), jaw=(26,), legs=(-92, 104), paws=(-30,), wing=(18, 6, 26))
N = 10

more = more_of(Bat.REST)


def beat(base, t, high=58, low=-34, lift=0.055, fold=0.50, hang=1.0):
    """One beat of the wings: the body is lifted by the stroke, a little late; ears and legs follow."""
    c, bell, down, rise = stroke(t % 1, high - 18, low - 18, fold)
    return more(more(base, **c), body=(0, 0.012 * rise, lift * rise), chest=(4 * wave(t, -0.05) * hang, 0, 0), hips=(-6 * wave(t, -0.15), 0, 0), neck=(-3 * wave(t, -0.05), 0, 0),
                legs=(9 * wave(t, -0.25), 10 * wave(t, -0.35)), ears=(6 * wave(t, 0.1),), jaw=(4 * wave(t),))


def _clips(self):
    self.CELL_WAY = 1.41
    dive = more(BASE, chest=(36, 0, 0), neck=(-10, 0, 0), head=(-20, 0, 0), legs=(130, -84), paws=(60,), hips=(4, 0, 0), jaw=(8,), wing=(0, 10, 4), body=(0, -0.04, 0.02))
    B = {**Bat.REST, **beat(BASE, 0.0)}
    attack = Track(B, [
        (1.4, dict(wing=(-20, 0, 30), fold=(0.05,), curl=(-16,), body=(0, 0.05, 0.07), chest=(-44, 0, 0), legs=(-30, 20))),
        (4.0, dict(wing=(66, 0, 6), fold=(0.06,), curl=(14,), wrist=(0,), body=(0, 0.16, 0.20), chest=(-62, 0, 0), hips=(-18, 0, 0), neck=(26, 0, 0), head=(34, 0, 0), jaw=(34,), ears=(-26,), legs=(-84, 60), paws=(-20,))),
        (6.0, dict(wing=(34, -4, 6), fold=(0.05,), curl=(-26,), body=(0, -0.24, -0.05), chest=(-42, 0, 0), hips=(-26, 0, 0), neck=(14, 0, 0), head=(12, 0, 0), jaw=(50,), ears=(-40,), legs=(-84, 10), paws=(-40,))),
        (7.3, dict(wing=(-6, 4, 4), fold=(0.08,), curl=(-22,), body=(0, -0.28, -0.10), chest=(0, 0, 0), hips=(-30, 0, 0), neck=(16, 0, 0), head=(10, 0, 0), jaw=(4,), legs=(-88, 54), paws=(20,))),
        (9.4, dict(wing=(-22, 0, 14), fold=(0.10,), curl=(-10,), body=(0, -0.12, 0.02), chest=(-26, 0, 0), jaw=(10,), legs=(-40, 34), ears=(-10,), paws=(10,))),
    ], 12, lag=dict(ears=0.4))
    # Tumbles once around itself with buckling wings and lies sprawled on its belly.
    death = Track(B, [
        (1.3, dict(tumble=(-34, 34, 10), wing=(60, -10, 0), fold=(0.1,), curl=(30,), jaw=(46,), head=(-10, 0, 24), legs=(-60, 60), root=(0, 0.04, 0.04))),
        (3.8, dict(tumble=(24, 150, 50), root=(0, 0.02, -0.16), chest=(-12, 0, 0), fold=(0.62,), wing=(48, 10, 0), curl=(40,), wingL=(20, 0, 0), wingR=(-20, 0, 0), jaw=(30,), head=(20, 0, -10), legs=(-90, 70))),
        (6.0, dict(tumble=(14, 300, 48), root=(0, 0, -0.50), chest=(0, 0, 0), fold=(0.50,), wing=(34, 10, 0), curl=(20,), legs=(-20, 20))),
        (7.2, dict(tumble=(0, 356, 38), root=(0, 0, -0.70), chest=(2, 0, 0), hips=(4, 0, 0), neck=(6, 0, 10), head=(-4, 0, 26), fold=(0.16,), foldL=(0,), foldR=(0,), wing=(-3, 6, 0), wingL=(0, 0, 0), wingR=(0, 0, 0), curl=(5,), wrist=(0,), legs=(38, 34), paws=(20,), jaw=(30,))),
        (8.0, dict(root=(0, 0, -0.67), wing=(3, 6, 0))),
        (8.9, dict(tumble=(0, 360, 36), root=(0, 0, -0.695), fold=(0.24,), foldL=(0.16,), foldR=(-0.06,), wing=(-4, 8, 0), head=(4, 0, 32), jaw=(20,), ears=(-16,))),
    ], N, end=False)
    return dict(idle=Clip(N, 0.56, lambda f: beat(BASE, f / N), loop=True, wind=(0, 0.3, 0)), walk=Clip(N, 0.56, lambda f: beat(dive, f / N, 62, -42, 0.045, 0.44, 0.7), loop=True, wind=(0, 1.8, 0)),
                attack=Clip(12, 0.70, attack), death=Clip(N, 1.3, death, views=("front",)))


def _portrait(self):
    return more(BASE, wing=(20, -10, -24), curl=(-12,), jaw=(24,), chest=(-14, 0, 0), neck=(22, 0, 0), head=(-26, 0, 4), legs=(-26, 30), paws=(-10,), body=(0, 0, 0.10)), (0.1, 0.4, 0.2)


Unit.clips = _clips
Unit.portrait = _portrait
