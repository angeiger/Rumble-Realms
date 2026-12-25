# SPDX-License-Identifier: GPL-3.0-or-later
"""A sculpted skeleton to be shared by several figures.

    b = self.body = self.rig = BoneBody(shoulders=0.95)
    k = Bones(b, fat=1.0)
    k.add_to(self, "bone")                       # everything
    k.add_to(self, "bone", only=("chest", "armR")) # some of it, for half rotten bodies
    self.add(k.skull(), "bone", bone="head", over=[(k.sockets(), "#0c0a0e:flat")], res=0.005)

Every bone of the `Body` rig carries one stiff piece. Bones are about 1.4 times as thick as real ones (`fat` = 1), so
that they stay visible in the game. `collapse` lets the pieces fall apart (clip `death`).
"""
import math

import numpy as np

from hero.body import Body
from hero.rig import Human, mat, put, unit
from hero.sdf import F, S, ball, cap, chain, curve, ell, field, noise, prism, smax, step, union


class Loose:
    """Rig whose bones can be placed freely: the channel `_set` = {bone: matrix} beats everything else."""

    def solve(self, pose):
        m = super().solve(pose)
        m.update(pose.get("_set") or {})
        return m


class LooseHuman(Loose, Human):
    pass


class BoneBody(Loose, Body):
    """`Body` for skeletons: thin capsules for the cloth, pieces that can fly apart."""

    def plain(self):
        r = LooseHuman()
        r.bones, r.order = self.bones, self.order
        for k in ("hand_scale", "head_size", "settle", "k", "up"):
            setattr(r, k, getattr(self, k))
        return r

    def capsules(self, grow=0.0):
        k, p, at = self.k, self._p, self.at
        out = []
        for s in (1, -1):
            out.append(("chest", p(s * 0.05, -0.005, 1.33), p(s * 0.055, 0.015, 1.52), 0.105 * k, 0.082 * k))
            out.append(("pelvis", p(s * 0.06, 0.015, 0.99), p(s * 0.07, 0.01, 1.07), 0.075 * k, 0.075 * k))
        out.append(("spine", p(0, 0.03, 1.10), p(0, 0.04, 1.28), 0.04 * k, 0.04 * k))
        for s in "LR":
            out.append((f"thigh{s}", at(f"thigh{s}"), at(f"shin{s}"), 0.055 * k, 0.05 * k))
            out.append((f"shin{s}", at(f"shin{s}"), at(f"foot{s}"), 0.05 * k, 0.035 * k))
            out.append((f"arm{s}", at(f"arm{s}"), at(f"fore{s}"), 0.05 * k, 0.035 * k))
            out.append((f"fore{s}", at(f"fore{s}"), at(f"hand{s}"), 0.035 * k, 0.03 * k))
        return [(b, x, y, a + grow, c + grow) for b, x, y, a, c in out]


class Bones:
    def __init__(self, b, fat=1.0, ribs=8, rough=1.0, seed=0):
        self.b, self.fat, self.ribs, self.rough, self.seed = b, fat, ribs, rough, seed
        self.k = b.k

    def p(self, x, y, z):
        return self.b._p(x, y, z)

    def worn(self, f):
        """Pits and flat spots of old bone."""
        a = 0.0022 * self.rough * self.k
        return f.disp(lambda p: a * (noise(p, 34, self.seed, 2) + 0.8 * np.minimum(0, noise(p, 70, self.seed + 4) + 0.35)), 0.004) if self.rough else f

    def long(self, a, b, r, ra, rb, bow=(0, 0, 0)):
        """Shaft with thicker ends."""
        a, b, bow = np.asarray(a, float), np.asarray(b, float), np.asarray(bow, float)
        r, ra, rb = (v * self.fat * self.k for v in (r, ra, rb))
        s = chain([a, a * 0.75 + b * 0.25 + bow * 0.8, a * 0.5 + b * 0.5 + bow, a * 0.25 + b * 0.75 + bow * 0.8, b], [r * 1.35, r * 1.05, r * 0.95, r * 1.05, r * 1.4], n=3)
        return s.u(ball(a, ra), ball(b, rb), k=0.035 * self.k)

    # ---- trunk ----------------------------------------------------------------------------

    SPINE = [(0, 0.050, 1.02), (0, 0.034, 1.10), (0, 0.030, 1.18), (0, 0.046, 1.28), (0, 0.078, 1.39), (0, 0.086, 1.49), (0, 0.064, 1.59),
             (0, 0.036, 1.67), (0, 0.016, 1.755)]

    def spine_at(self, z):
        """Middle of the vertebrae at a height (measures of the standard man)."""
        q = np.array(self.SPINE)
        c = curve(q, 8)
        return np.array([0, np.interp(z, c[:, 2], c[:, 1]), z])

    def vertebrae(self, lo, hi, n, r, spike=0.05, wing=0.035):
        f, out = self.fat, []
        for i in range(n):
            z = lo + (hi - lo) * (i + 0.5) / n
            c, up = self.spine_at(z), unit(self.spine_at(z + 0.01) - self.spine_at(z - 0.01))
            h = (hi - lo) / n
            back = np.array([0, 1.0, 0])
            P = lambda q: self.p(*q)
            v = cap(P(c - up * h * 0.16), P(c + up * h * 0.16), r * f * self.k)
            v = v.u(cap(P(c + back * 0.02), P(c + back * (0.02 + spike) - up * spike * 0.45), 0.0105 * f * self.k, 0.0085 * f * self.k),
                    cap(P(c + (-wing, 0.022, 0.004)), P(c + (wing, 0.022, 0.004)), 0.0090 * f * self.k), k=0.012)
            out.append(v)
        core = cap(self.p(*self.spine_at(lo + 0.01)), self.p(*self.spine_at(hi - 0.01)), r * 0.62 * self.k)
        return self.worn(union(out + [core], 0.004))

    def cage(self):
        """Smooth body of the rib cage, for cloth, armour and dark recesses."""
        p, k = self.p, self.k
        return union([ell(p(0, -0.008, 1.40), np.array([0.150, 0.108, 0.155]) * k), ell(p(0, 0.01, 1.52), np.array([0.108, 0.080, 0.085]) * k)], 0.06 * k)

    def hips(self):
        """Smooth body of the hips, for belts and loincloths."""
        p, k = self.p, self.k
        return union([ell(p(0, 0.012, 1.045), np.array([0.158, 0.104, 0.085]) * k), cap(p(-0.115, 0.005, 0.965), p(0.115, 0.005, 0.965), 0.062 * k)], 0.06 * k)

    def shoulders(self):
        """Smooth body of cage and shoulder bones, for capes and collars."""
        p, k = self.p, self.k
        a = self.b.at("armL")
        side = cap(p(0.03, 0.01, 1.60), a + np.array([0, 0.004, 0.012]) * k, 0.055 * k, 0.058 * k).u(ell(p(0.115, 0.115, 1.50), np.array([0.070, 0.035, 0.12]) * k, (8, 0, 24)), k=0.05 * k)
        return self.cage().u(side.mirror(), cap(p(0, 0.05, 1.60), p(0, 0.03, 1.67), 0.040 * k), k=0.05 * k)

    def stains(self, amount=1.0, color="#4a3726:bone"):
        """Trim for `over`: earth and rot in patches."""
        return (lambda p: amount * step(noise(p, 7.5, self.seed + 11, 3), 0.02, 0.42), color)

    def rib(self, i, cut=1.0, side=1):
        """One rib; `cut` < 1 breaks it off."""
        t = i / max(1, self.ribs - 1)
        g = lambda *v: float(np.interp(t, np.linspace(0, 1, len(v)), v))
        z = 1.590 - 0.275 * t
        rx, ry = g(0.080, 0.122, 0.142, 0.150, 0.146, 0.130), g(0.056, 0.082, 0.098, 0.108, 0.108, 0.098)
        cy = g(0.012, 0.004, -0.002, -0.006, -0.008, -0.002)
        drop = g(0.030, 0.052, 0.070, 0.082, 0.088, 0.080)
        at = lambda a, dz: np.array([math.sin(math.radians(a)) * rx, cy + math.cos(math.radians(a)) * ry, z - drop * dz])
        s = self.spine_at(z)
        pts = [s + (0.012, 0.012, 0.004), at(32, 0.02), at(62, 0.28), at(95, 0.68), at(125, 0.98)]
        free = i >= self.ribs - 1
        if not free:
            end = np.array([0.016, g(-0.066, -0.092, -0.108, -0.116, -0.116, -0.110), max(1.372, z - drop * 0.92 - 0.004)])
            pts += [at(148, 1.12 if t < 0.55 else 1.02), end]
        n = max(3, round(len(pts) * cut))
        r = 0.0128 * self.fat * self.k
        c = chain([self.p(side * x, y, zz) for x, y, zz in pts[:n]], [r * 1.05, r * 1.1, r, r * 0.95, r * (1.05 if not free else 0.7)], n=4)
        return c

    def sternum(self):
        p, k, f = self.p, self.k, self.fat
        s = union([ell(p(0, -0.070, 1.560), np.array([0.034 * f, 0.014 * f, 0.026]) * k, (-14, 0, 0)), cap(p(0, -0.078, 1.545), p(0, -0.113, 1.40), 0.018 * f * k, 0.017 * f * k),
                   cap(p(0, -0.113, 1.39), p(0, -0.108, 1.345), 0.012 * f * k, 0.006 * k)], 0.012)
        return self.worn(s)

    def pelvis(self):
        p, k, f = self.p, self.k, self.fat
        bowl = ell(p(0.030, 0.012, 1.075), np.array([0.118, 0.098, 0.105]) * k).shell(0.021 * f * k)
        keep = field(lambda q: smax(smax((1.0 + self.b.up) * k - q[:, 2], q[:, 2] - (1.105 + self.b.up) * k - 0.22 * (q[:, 1] - 0.0), 0.02),
                                    smax(0.044 * k - q[:, 0], -q[:, 1] - 0.062 * k + 0.9 * np.maximum(0, 0.085 * k - q[:, 0]), 0.01), 0.012),
                     p(0.0, -0.12, 0.96), p(0.17, 0.13, 1.15))
        wing = bowl.both(keep, 0.014)
        crest = chain([p(0.128, -0.062, 1.072), p(0.146, -0.012, 1.098), p(0.132, 0.055, 1.112), p(0.070, 0.092, 1.100), p(0.035, 0.080, 1.065)],
                      np.array([0.016, 0.014, 0.015, 0.015, 0.014]) * f * k, n=4)
        hip = self.b.at("thighL")
        sock = ball(hip + np.array([-0.006, 0, 0.010]) * k, 0.043 * f * k)
        loop = chain([p(0.082, -0.012, 0.985), p(0.045, -0.062, 0.975), p(0.012, -0.072, 0.955)], np.array([0.020, 0.015, 0.017]) * f * k, n=4)
        seat = chain([p(0.085, 0.030, 0.975), p(0.078, 0.045, 0.915), p(0.055, 0.010, 0.892), p(0.016, -0.060, 0.935)], np.array([0.021, 0.022, 0.016, 0.014]) * f * k, n=4)
        side = union([wing, crest, sock, loop, seat], 0.026 * k)
        sac = union([ell(p(0, 0.062, 1.045), np.array([0.052, 0.024, 0.055]) * k, (-14, 0, 0)), cap(p(0, 0.075, 1.01), p(0, 0.058, 0.935), 0.021 * k, 0.010 * k)], 0.03 * k)
        return self.worn(side.mirror(0.012 * k).u(sac, k=0.018 * k))

    # ---- limbs (left; the other side is `.flip()`) ------------------------------------------

    def clavicle(self):
        p, k, f = self.p, self.k, self.fat
        sh = self.b.at("armL")
        c = chain([p(0.024, -0.070, 1.580), p(0.075, -0.082, 1.598), p(0.140, -0.040, 1.622), sh + np.array([-0.012, -0.006, 0.050]) * k], np.array([0.020, 0.0135, 0.0135, 0.018]) * f * k, n=4)
        blade_ = prism([(-0.052, 0.080), (0.050, 0.060), (0.034, 0.020), (-0.012, -0.120), (-0.034, -0.110)], 0.020 * f, 0.008).at((0, 0, 0), None, k)
        blade_ = blade_.at(p(0.122, 0.118, 1.505), (8, 6, 24))
        ridge = chain([p(0.070, 0.125, 1.540), p(0.130, 0.125, 1.575), p(0.195, 0.078, 1.622), sh + np.array([0.008, 0.012, 0.050]) * k], np.array([0.010, 0.013, 0.015, 0.019]) * f * k, n=4)
        neck = cap(p(0.150, 0.092, 1.560), sh + np.array([-0.028, 0.012, 0.0]) * k, 0.018 * f * k, 0.022 * f * k)
        return self.worn(union([c, blade_.u(ridge, neck, k=0.018 * k)], 0.012 * k))

    def humerus(self):
        k, f = self.k, self.fat
        sh, el = self.b.at("armL"), self.b.at("foreL")
        d, side = unit(el - sh), np.array([0, 1.0, 0])
        out = np.cross(side, d)
        h = self.long(sh + d * 0.012 * k, el - d * 0.022 * k, 0.0205, 0.034, 0.024, side * 0.006)
        h = h.u(ball(sh + (d * 0.030 - out * 0.020) * k, 0.021 * f * k), k=0.02 * k)
        ax = unit(np.cross(d, np.array([0.3, 1.0, 0.0])))
        h = h.u(cap(el - (d * 0.010 + ax * 0.026) * k, el - (d * 0.010 - ax * 0.026) * k, 0.0205 * f * k), k=0.022 * k)
        return self.worn(h)

    def forearm(self):
        k, f = self.k, self.fat
        el, wr = self.b.at("foreL"), self.b.at("handL")
        t, d = self.b.hand_axes("L")
        back = np.array([0.15, 1.0, 0.25])
        ulna = self.long(el + (d * 0.020 - t * 0.016) * k, wr - (t * 0.021 + d * 0.012) * k, 0.0140, 0.025, 0.0165, -t * 0.012 * k)
        ulna = ulna.u(cap(el + (unit(back) * 0.014 + d * 0.02) * k, el + (unit(back) * 0.026 - d * 0.012) * k, 0.019 * f * k, 0.017 * f * k), k=0.02 * k)
        rad = self.long(el + (d * 0.026 + t * 0.020) * k, wr + (t * 0.019 - d * 0.012) * k, 0.0150, 0.0200, 0.0225, t * 0.014 * k)
        return self.worn(ulna | rad)

    def hand(self, side="L", shape="grip", scale=1.15, claws=0.0, bend=None):
        """Hand of bones; shapes as in `Body.hand` ('grip', 'open', 'claw', 'relaxed')."""
        t, d = self.b.hand_axes(side)
        k = 1 if side == "L" else -1
        n = np.cross(d, t) * k
        w, s = self.b.at(f"hand{side}"), self.b.hand_scale * scale
        f = self.fat ** 0.5
        q = lambda a, b, c: w + (d * a + t * b + n * c) * s
        out = [ell(q(0.012, 0.015, 0), np.array([0.020, 0.020, 0.017]) * s * f), ell(q(0.012, -0.016, 0), np.array([0.019, 0.019, 0.016]) * s * f),
               ell(q(0.030, 0.0, 0.0), np.array([0.018, 0.026, 0.016]) * s * f, np.stack([d, t, n], 1).astype(F))]
        out = [union(out, 0.01 * s)]
        curl = bend or dict(grip=(80, 95, 60), relaxed=(24, 38, 26), open=(4, 10, 8), claw=(-14, 52, 40))[shape]
        r = 0.0108 * f * s
        rows = [(0.036, 1.0), (0.0125, 1.08), (-0.0125, 1.0), (-0.036, 0.86)]
        fan = {"open": (10, 3, -4, -12), "claw": (13, 4, -5, -15), "relaxed": (5, 1, -2, -6)}.get(shape, (0, 0, 0, 0))
        for i, (b, ln) in enumerate(rows):
            x, y, z, a = 0.092, b, 0.004, 0.0
            pts = [q(0.040, b * 0.66, 0.0), q(x, y, z)]
            for seg, c in zip((0.044, 0.029, 0.024), curl):
                a += math.radians(c)
                x += seg * ln * math.cos(a)
                y += seg * ln * math.sin(math.radians(fan[i])) * 1.6
                z += seg * ln * math.sin(a)
                pts.append(q(x, y, z))
            out.append(self.ray(pts, r))
            if claws:
                e = unit(pts[-1] - pts[-2])
                out.append(chain([pts[-1], pts[-1] + (e * 0.5 + n * 0.10) * claws * s, pts[-1] + (e * 0.95 + n * 0.45) * claws * s], [r * 1.0, r * 0.75, r * 0.12], n=3))
        th = {"grip": [(0.022, 0.030, 0.010), (0.048, 0.054, 0.036), (0.082, 0.042, 0.066), (0.106, 0.022, 0.074)],
              "claw": [(0.022, 0.030, 0.008), (0.042, 0.066, 0.026), (0.068, 0.082, 0.050), (0.090, 0.074, 0.074)]}.get(
            shape, [(0.022, 0.030, 0.008), (0.044, 0.064, 0.016), (0.074, 0.082, 0.022), (0.098, 0.090, 0.026)])
        pts = [q(*c) for c in th]
        out.append(self.ray(pts, r * 1.1))
        if claws:
            e = unit(pts[-1] - pts[-2])
            out.append(chain([pts[-1], pts[-1] + e * 0.5 * claws * s, pts[-1] + (e * 0.9 + d * 0.25) * claws * s], [r * 1.1, r * 0.8, r * 0.12], n=3))
        return union(out, 0.006 * s)

    @staticmethod
    def ray(pts, r):
        """Finger or toe: small bones with knobs at the joints."""
        parts = []
        for a, b in zip(pts, pts[1:]):
            parts.append(cap(a + (b - a) * 0.1, a + (b - a) * 0.9, r * 0.76))
        parts += [ball(p, r * (1.22 - 0.10 * i)) for i, p in enumerate(pts)]
        return union(parts, r * 0.7)

    def femur(self):
        k, f = self.k, self.fat
        hip, kn = self.b.at("thighL"), self.b.at("shinL")
        tro = hip + np.array([0.046, 0.004, -0.020]) * k
        out = self.long(tro + np.array([-0.006, 0, -0.03]) * k, kn + np.array([0, 0, 0.040]) * k, 0.0225, 0.027, 0.028, (0, -0.014 * k, 0))
        out = out.u(ball(hip, 0.0335 * f * k), cap(hip, tro, 0.0215 * f * k), ball(tro + np.array([0.004, 0.004, 0.008]) * k, 0.025 * f * k), k=0.022 * k)
        for x in (-1, 1):
            out = out.u(ell(kn + np.array([x * 0.0235, 0.006, 0.026]) * k, np.array([0.023, 0.032, 0.029]) * f * k), k=0.018 * k)
        return self.worn(out)

    def shin(self):
        k, f = self.k, self.fat
        kn, an = self.b.at("shinL"), self.b.at("footL")
        tib = self.long(kn + np.array([-0.004, 0.002, -0.040]) * k, an + np.array([-0.006, 0, 0.026]) * k, 0.0205, 0.029, 0.0245, (-0.004 * k, -0.008 * k, 0))
        tib = tib.u(cap(kn + np.array([-0.022, 0.004, -0.022]) * k, kn + np.array([0.020, 0.004, -0.022]) * k, 0.0235 * f * k),
                    cap(kn + np.array([-0.002, -0.018, -0.055]) * k, kn * 0.4 + an * 0.6 + np.array([-0.004, -0.016, 0]) * k, 0.012 * f * k, 0.008 * k), k=0.022 * k)
        tib = tib.u(ball(an + np.array([-0.030, 0.0, 0.006]) * k, 0.017 * f * k), k=0.02 * k)
        fib = self.long(kn + np.array([0.036, 0.018, -0.055]) * k, an + np.array([0.031, 0.006, 0.0]) * k, 0.0105, 0.0165, 0.0185, (0.004 * k, 0.004 * k, 0))
        cap_ = ell(kn + np.array([0, -0.040, 0.010]) * k, np.array([0.026, 0.016, 0.029]) * f * k)
        return self.worn(tib | fib | cap_)

    def foot(self):
        a, t, k, f = self.b.at("footL"), self.b.at("toeL"), self.k, self.fat
        q = lambda x, y, z: a + np.array([x, y, z]) * k
        tal = union([ell(q(0, -0.004, -0.012), np.array([0.027, 0.034, 0.021]) * f * k), cap(q(0.002, 0.012, -0.038), q(0.004, 0.052, -0.062), 0.024 * f * k, 0.025 * f * k),
                     ell(q(0.002, -0.036, -0.030), np.array([0.034, 0.026, 0.021]) * f * k)], 0.018 * k)
        rays = []
        for i in range(5):
            x = -0.034 + 0.018 * i
            end = t + np.array([x * 1.12, 0.012 + 0.0045 * i * i * 0.6, 0.0]) * k
            r = (0.0150 if i == 0 else 0.0112) * f * k
            rays.append(self.ray([q(x * 0.75, -0.040, -0.036), end], r))
        return tal.u(union(rays, 0.0), k=0.008 * k)

    def toes(self, claws=0.0):
        t, k, f = self.b.at("toeL"), self.k, self.fat
        out = []
        for i in range(5):
            x, y0 = -0.034 + 0.018 * i, 0.0045 * i * i * 0.6
            r = (0.0145 if i == 0 else 0.0108) * f * k
            ln = (0.062, 0.064, 0.058, 0.050, 0.042)[i]
            pts = [t + np.array([x * 1.14, -0.006 + y0, 0.0]) * k, t + np.array([x * 1.24, y0 - ln * 0.55, 0.004]) * k, t + np.array([x * 1.30, y0 - ln, -0.013]) * k]
            out.append(self.ray(pts, r))
            if claws:
                e = pts[-1]
                out.append(chain([e, e + np.array([0, -0.5 * claws, 0.004]), e + np.array([0, -claws, -0.012])], [r, r * 0.7, r * 0.15], n=3))
        g = union(out, 0.004 * k)
        return S(lambda p: smax(g.f(p), 0.003 - p[:, 2], 0.006), g.lo, g.hi)

    # ---- skull ----------------------------------------------------------------------------

    def hq(self, x, y, z):
        """Head coordinates: x left, y back, z up from the base of the skull; the crown is at 0.265."""
        return self.b.at("head") + np.array([x, y, z]) * self.b.head_size

    def he(self, x, y, z, a, b, d, turn=None):
        return ell(self.hq(x, y, z), np.array([a, b, d]) * self.b.head_size, turn)

    def eyes_at(self):
        return [self.hq(d * 0.0345, -0.060, 0.119) for d in (1, -1)]

    def sockets(self, grow=0.0):
        """Eye sockets and nose, for cutting and for black paint."""
        s = self.b.head_size
        o = [self.he(d * 0.0350, -0.088, 0.1195, 0.0245, 0.044, 0.0225, (0, d * 14, d * -10)) for d in (1, -1)]
        o += [self.he(d * 0.0075, -0.104, 0.0800, 0.0072, 0.030, 0.0145, (0, d * 14, 0)) for d in (1, -1)]
        o.append(self.he(0, -0.108, 0.092, 0.0068, 0.024, 0.0115))
        return union(o, 0.004 * s).grow(grow * s)

    def teeth(self, z, h, n=10, wide=0.0365, y0=-0.047, deep=0.052, gone=()):
        out, s = [], self.b.head_size
        for i in range(n):
            if i in gone:
                continue
            a = math.radians(-78 + 156 * i / (n - 1))
            x, y = math.sin(a) * wide, y0 - math.cos(a) * deep
            out.append(ell(self.hq(x, y, z), np.array([0.0062, 0.0066, h * (1.12 if abs(i - (n - 1) / 2) in (2.5,) else 1.0)]) * s, (0, 0, math.degrees(a))))
        return union(out, 0.0)

    def skull(self, brow=1.0, teeth=True, gone=(7,), crack=True):
        s = self.b.head_size
        e, q = self.he, self.hq
        f = union([e(0, 0.026, 0.168, 0.081, 0.104, 0.095), e(0, -0.026, 0.166, 0.069, 0.070, 0.082)], 0.05 * s)
        f = f.u(e(0, 0.050, 0.095, 0.058, 0.060, 0.045), k=0.05 * s)  # base of the skull
        for d in (1, -1):  # temples
            f = f.cut(e(d * 0.094, -0.046, 0.128, 0.030, 0.044, 0.044, (0, 0, d * 12)), 0.045 * s)
        f = f.u(e(0, -0.060, 0.098, 0.050, 0.040, 0.042), k=0.035 * s)  # face
        f = f.u(union([e(0, -0.058, 0.066, 0.041, 0.044, 0.024), cap(q(-0.018, -0.074, 0.058), q(0.018, -0.074, 0.058), 0.020 * s)], 0.02 * s), k=0.022 * s)
        for d in (1, -1):
            f = f.u(chain([q(d * 0.007, -0.093, 0.137), q(d * 0.036, -0.094, 0.149), q(d * 0.064, -0.072, 0.145), q(d * 0.070, -0.058, 0.128)],
                          np.array([0.010, 0.0115, 0.0105, 0.008]) * s * brow, n=4), k=0.016 * s)
            f = f.u(chain([q(d * 0.034, -0.084, 0.086), q(d * 0.058, -0.072, 0.088), q(d * 0.074, -0.040, 0.094), q(d * 0.081, 0.0, 0.099), q(d * 0.074, 0.030, 0.102)],
                          np.array([0.012, 0.0145, 0.0098, 0.0078, 0.009]) * s, n=4), k=0.012 * s)
            f = f.cut(e(d * 0.060, -0.052, 0.062, 0.017, 0.036, 0.018, (0, 0, d * 25)), 0.016 * s)
        f = f.u(cap(q(0, -0.092, 0.136), q(0, -0.110, 0.108), 0.0085 * s, 0.0068 * s), k=0.010 * s)  # nose bone
        f = f.cut(self.sockets(), 0.006 * s)
        if crack:
            c = chain([q(0.022, -0.072, 0.238), q(0.034, -0.076, 0.212), q(0.028, -0.090, 0.192), q(0.044, -0.088, 0.170)], [0.0045 * s, 0.0030 * s, 0.0036 * s, 0.0016 * s], n=2)
            f = f.cut(c, 0.003)
        f = self.worn(f)
        return f.u(self.teeth(0.0460, 0.0145, gone=gone), k=0.003 * s) if teeth else f

    def jaw(self, gone=(2,), teeth=True):
        s, q = self.b.head_size, self.hq
        parts = []
        for d in (1, -1):
            parts.append(chain([q(d * 0.070, -0.004, 0.082), q(d * 0.066, 0.004, 0.044), q(d * 0.058, -0.012, 0.014), q(d * 0.043, -0.056, 0.002), q(d * 0.014, -0.091, -0.004), q(0, -0.095, -0.004)],
                               np.array([0.010, 0.0125, 0.0145, 0.0130, 0.0140, 0.0145]) * s, n=4))
            parts.append(self.he(d * 0.013, -0.098, -0.008, 0.016, 0.013, 0.013))
        body = self.worn(union(parts, 0.016 * s))
        rim = chain([q(-0.036, -0.050, 0.014), q(-0.028, -0.080, 0.012), q(0, -0.093, 0.011), q(0.028, -0.080, 0.012), q(0.036, -0.050, 0.014)], [0.0085 * s], n=4)
        body = body.u(rim, k=0.012 * s)
        return body.u(self.teeth(0.0250, 0.0130, wide=0.0345, deep=0.048, gone=gone), k=0.003 * s) if teeth else body

    # ---- all together -----------------------------------------------------------------------

    def pieces(self, hands=("grip", "relaxed"), claws=0.0, missing=()):
        """{bone: [(field, edge length of the mesh)]}; `hands` = shapes of the right and the left hand."""
        both = {}
        for name, make, res in (("clav", self.clavicle, 0.009), ("arm", self.humerus, 0.010), ("fore", self.forearm, 0.009), ("thigh", self.femur, 0.010),
                                ("shin", self.shin, 0.009), ("foot", self.foot, 0.0085), ("toe", lambda: self.toes(claws * 0.7), 0.008)):
            f = make()
            both[name + "L"], both[name + "R"] = [(f, res)], [(f.flip(), res)]
        both["handR"] = [(self.hand("R", hands[0], claws=claws), 0.0075)]
        both["handL"] = [(self.hand("L", hands[1], claws=claws), 0.0075)]
        both["pelvis"] = [(self.pelvis(), 0.009)]
        both["spine"] = [(self.vertebrae(1.085, 1.285, 5, 0.0275, 0.036, 0.042), 0.009)]
        both["neck"] = [(self.vertebrae(1.600, 1.745, 4, 0.0220, 0.030, 0.026), 0.009)]
        both["chest"] = [(self.vertebrae(1.285, 1.600, 7, 0.0235, 0.044, 0.030), 0.009), (self.sternum(), 0.009)]
        for i in range(self.ribs):
            for side in (1, -1):
                if (i, side) not in missing:
                    both["chest"].append((self.rib(i, 1.0 if (i, side) not in ((5, 1),) or not self.rough else 0.7, side), 0.0082))
        both["head"] = [(self.skull(), 0.0052)]
        both["jaw"] = [(self.jaw(), 0.0052)]
        return both

    def add_to(self, fig, paint="bone", only=None, skip=(), over=(), tooth="#f0e8d2:bone", **kw):
        """Adds the pieces to a figure. `over`: trims for all of them; sockets are painted black by themselves."""
        opts = {k: kw.pop(k) for k in ("hands", "claws", "missing") if k in kw}
        cage = self.cage().grow(-0.012)
        for bone, fields in self.pieces(**opts).items():
            if (only is not None and bone not in only) or bone in skip:
                continue
            for f, res in fields:
                trims = list(over)
                if bone == "head":
                    trims += [(self.teeth(0.0460, 0.0145).grow(0.001), tooth), (self.sockets(0.0015), "#0d0a0f:flat")]
                if bone == "jaw":
                    trims.append((self.teeth(0.0250, 0.0130, wide=0.0345, deep=0.048).grow(0.001), tooth))
                fig.add(f, paint, bone=bone, res=res, over=trims, ao=f.u(cage) if bone == "chest" else None, **kw)


# ---- falling apart ----------------------------------------------------------------------------


def _quat_mix(a, b, t):
    """Rotation between two rotation matrices."""
    d = b @ a.T
    c = np.clip((np.trace(d) - 1) / 2, -1, 1)
    ang = math.acos(c)
    if ang < 1e-5:
        return b if t > 0.5 else a
    if ang > math.pi - 1e-3:  # half turn: axis from the symmetric part
        s = (d + np.eye(3)) / 2
        ax = unit(s[:, int(np.argmax(np.diag(s)))])
    else:
        ax = np.array([d[2, 1] - d[1, 2], d[0, 2] - d[2, 0], d[1, 0] - d[0, 1]]) / (2 * math.sin(ang))
    return _turn(ax, ang * t) @ a


def _turn(ax, ang):
    x, y, z = unit(ax)
    c, s = math.cos(ang), math.sin(ang)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * (k @ k)


#: bone -> (end of its long axis: another joint or an offset, radius when it lies on the ground)
_AXES = {"pelvis": ((0.2, 0, 0), 0.085), "spine": ("chest", 0.035), "chest": ((0, 0, 0.3), 0.105), "neck": ("head", 0.030), "head": ((0, 0, 0.2), 0.088),
         "jaw": ((0.1, 0, 0), 0.030), "clav": ("arm", 0.030), "arm": ("fore", 0.030), "fore": ("hand", 0.028), "hand": ((0.05, 0, -0.08), 0.025),
         "thigh": ("shin", 0.032), "shin": ("foot", 0.032), "foot": ((0, -0.1, 0), 0.030), "toe": ((0, -0.06, 0), 0.016)}


def collapse(rig, pose, clip_n, seconds, start=1.0, push=(0, 0.9, 0), burst=0.8, g=24.0, seed=1, extra=None, order=None, keep=(), roll="head", kicks=None):
    """Function picture -> pose: from the picture `start` on every bone of `pose(start)` falls on its own, bounces once
    and comes to rest lying flat. `push`: speed all of them get (units per second), `burst`: how far they fly apart.
    `extra`: {bone: (axis end, radius)} for weapons and helmets. `order(z)`: delay in pictures by height, so that the
    figure crumbles from below or above. `kicks`: {bone: speed} for
    single ones. The bone `roll` rolls away over the ground."""
    per = seconds / clip_n
    first = rig.solve(pose(start))
    before = rig.solve(pose(start - 0.5))
    rnd = np.random.RandomState(seed)
    plan = {}
    for n in rig.order:
        key = n if n in _AXES else n[:-1]
        spec = (extra or {}).get(n) or _AXES.get(key)
        if n == "root" or spec is None or n in keep:
            continue
        a = rig.at(n)
        end = rig.at(spec[0] + (n[-1] if spec[0] + n[-1] in rig.bones and key != n else "")) - a if isinstance(spec[0], str) else np.asarray(spec[0], float) * (1, 1, 1)
        mid = a + end / 2
        m0 = first[n]
        r0 = m0[:3, :3]
        c0 = put(m0, mid)
        v = (c0 - put(before[n], mid)) / (0.5 * per) * 0.5
        out = np.array([c0[0], c0[1], 0.0])
        kick = rnd.normal(size=3) * (0.5, 0.5, 0.35) * burst + out * 2.2 * burst + np.asarray(push, float) + v
        if kicks and n in kicks:
            kick = np.asarray(kicks[n], float) + v * 0.3
        axis = r0 @ unit(end)
        yaw = rnd.uniform(-0.9, 0.9)
        flat = np.array([axis[0], axis[1], 0.0]) + rnd.normal(size=3) * (0.35, 0.35, 0)
        flat = unit(_turn((0, 0, 1), yaw) @ flat)
        # Turn that lays the long axis flat, then some spin about it.
        x = np.cross(axis, flat)
        lay = _turn(x if np.linalg.norm(x) > 1e-4 else (1, 0, 0), math.acos(np.clip(axis @ flat, -1, 1)))
        r1 = _turn(flat, rnd.uniform(-1.2, 1.2)) @ lay @ r0
        delay = order(c0[2]) if order else 0.0
        plan[n] = (mid, c0, kick, r0, r1, spec[1], delay * per)

    def place(n, t):
        mid, c0, v, r0, r1, rad, delay = plan[n]
        t = max(0.0, t - delay)
        z0 = c0[2]
        rad_ = min(rad, z0)
        land = (v[2] + math.sqrt(max(0.0, v[2] ** 2 + 2 * g * (z0 - rad_)))) / g
        hit = g * land - v[2]
        up = hit * 0.24
        hop = 2 * up / g
        if t < land:
            z, along = z0 + v[2] * t - g * t * t / 2, t
        elif t < land + hop:
            u = t - land
            z, along = rad_ + up * u - g * u * u / 2, land + u * 0.55
        else:
            u = t - land - hop
            slide = 0.10 if n != roll else 0.30
            z, along = rad_, land + hop * 0.55 + slide * (1 - math.exp(-u / slide * 0.4))
        z += max(0.0, rad - rad_) * min(1.0, t / 0.08)
        go = v * (1, 1, 0) * along
        done = min(1.0, t / (land + hop * 0.8 + 1e-6))
        r = _quat_mix(r0, r1, done * done * (3 - 2 * done) * 0.4 + done * 0.6)
        if n == roll:
            d = np.array([v[0], v[1], 0.0])
            dist = np.linalg.norm(d) * along
            whole = np.linalg.norm(d) * (land + hop * 0.55 + 0.30)
            turns = max(1, round(whole / rad / 6.28)) * 6.28 + 0.35  # it ends upright, face up
            r = _turn(np.cross((0, 0, 1.0), unit(d)), dist / whole * turns) @ r0
        c = np.array([c0[0] + go[0], c0[1] + go[1], z])
        return mat(r, c - r @ mid)

    def at(f):
        p = dict(pose(min(f, start)))
        if f > start:
            t = (f - start) * per
            p["_set"] = {n: place(n, t) for n in plan}
        return p

    return at
