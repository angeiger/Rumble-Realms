# SPDX-License-Identifier: GPL-3.0-or-later
"""Dragon whelp: young, sinewy, always on the wing. Horned wedge of a head, graphite scales with a pale belly,
sail on the back and torn leathery wings in team colour, whipping tail with a blade."""
import math

import numpy as np

from hero.cloth import torn
from hero.figure import Clip, Figure
from hero.motion import TAU, Track, smooth, wave
from hero.rig import Rig, about, mat, put
from hero.sdf import F, S, ball, cap, cells, chain, curve, ell, field, length, noise, prism, rot, smax, smin, step, union

SIDES = (("L", 1), ("R", -1))


# ---- helpers for creatures ------------------------------------------------------------------


def skin_of(rig, segs, soft=0.03):
    """Weights by nearness: `segs` = [(bone, a, b, ra, rb)], the limbs of the creature as capsules."""
    ids = np.array([rig.order.index(s[0]) for s in segs])
    caps_ = [cap(a, b, ra, rb) for _, a, b, ra, rb in segs]

    def fn(v):
        d = np.stack([c(v) for c in caps_], 1)
        w = np.exp(-(d - d.min(1, keepdims=True)) / soft)
        dense = np.zeros((len(v), len(rig.order)), F)
        for j, i in enumerate(ids):
            dense[:, i] = np.maximum(dense[:, i], w[:, j])
        return strongest(dense)

    return fn


def strongest(dense):
    """(bones, weights) of the four largest entries per row."""
    top = np.argsort(-dense, 1)[:, :4]
    w = np.take_along_axis(dense, top, 1)
    w = np.where(w < 0.02 * w.max(1, keepdims=True), 0, w)
    return top, (w / w.sum(1, keepdims=True)).astype(F)


def melt(parts, k=0.0):
    """Union like `sdf.union`, but every part is only read near its box: much faster for bodies of many parts."""
    parts = list(parts)
    m = k + 0.02

    def f(p):
        out = np.full(len(p), 9.0, F)
        for o in parts:
            e = length(np.maximum(np.maximum(o.lo - p, p - o.hi), 0))
            near = np.where(e < m)[0]
            if len(near):
                e[near] = o.f(p[near])
            out = smin(out, e, k)
        return out

    return S(f, np.min([o.lo for o in parts], 0) - k * 0.25, np.max([o.hi for o in parts], 0) + k * 0.25)


def carve(base, relief, r=0.02):
    """`base` raised by `relief(points)`, which is only read near the surface."""

    def f(p):
        d = base(p)
        near = np.where(np.abs(d) < r * 2)[0]
        if len(near):
            d[near] -= relief(p[near])
        return d

    return S(f, base.lo - r, base.hi + r)


def more_of(rest):
    """`more(pose, channel=amount, ...)`: raises channels; those that the pose lacks start at `rest`."""

    def more(pose, **kw):
        out = dict(pose)
        for c, v in kw.items():
            out[c] = tuple(np.asarray(out.get(c, rest[c]), float) + np.asarray(v, float))
        return out

    return more


class Axis:
    """Coordinates along a curve in the plane x = 0 (the spine): way along it, angle around it (0 = back, pi = belly)
    and distance from it."""

    def __init__(self, points, n=3):
        c = curve(points, n)
        self.c = c[:, 1:]
        self.way = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(self.c, axis=0), axis=1))]).astype(F)

    def __call__(self, p):
        q = p[:, 1:]
        best = np.full(len(p), 9e9, F)
        s, up = np.zeros(len(p), F), np.zeros(len(p), F)
        for i in range(len(self.c) - 1):
            a, e = self.c[i], self.c[i + 1] - self.c[i]
            n = float(np.sqrt(e @ e))
            r = q - a
            lo, hi = (-9.0 if i == 0 else 0.0), (9.0 if i == len(self.c) - 2 else 1.0)
            t = np.clip(r @ e / n / n, lo, hi)
            g = r - t[:, None] * e
            d = g[:, 0] ** 2 + g[:, 1] ** 2
            on = d < best
            best = np.where(on, d, best)
            s = np.where(on, self.way[i] + t * n, s)
            up = np.where(on, (r[:, 1] * e[0] - r[:, 0] * e[1]) / n, up)
        return s, np.arctan2(np.abs(p[:, 0]), up), np.sqrt(p[:, 0] ** 2 + up ** 2)


def scale_rows(s, a, long=0.05, around=22):
    """Overlapping scales as a height 0..1: rows along `s`, free ends towards growing `s`."""
    t = s / long
    row = np.floor(t)
    w = 1 - (t - row)
    x = a * around / TAU + 0.5 * (row % 2)
    u = x - np.floor(x) - 0.5
    return (step(u * u * 3.2 - w * 0.9, 0.05, -0.10) * (1 - w * 0.75)).astype(F)


def horn(points, radii, rings=0, depth=0.004):
    """Bent, tapered horn with growth rings."""
    f = chain(points, radii, n=6)
    if not rings:
        return f
    a, b = np.asarray(points[0], F), np.asarray(points[-1], F)
    d = (b - a) / float((b - a) @ (b - a))
    return f.disp(lambda p: depth * np.sin((p - a) @ d * rings * TAU) * step((p - a) @ d, 0.95, 0.6), 0.01)


def claw(p, d, size, up=0.45):
    """Hooked claw at `p` pointing to `d`."""
    d = np.asarray(d, float) / np.linalg.norm(d)
    p = np.asarray(p, float)
    z = np.array([0, 0, 1.0])
    return chain([p - d * size * 0.25, p + d * size * 0.45 + z * size * 0.18 * up / 0.45, p + d * size * 0.95 - z * size * 0.35],
                 [size * 0.24, size * 0.21, size * 0.03], n=4)


class Wing:
    """Rest shape of a bat or dragon wing: arm S-E-W, fingers from the wrist, membrane down to the flank."""

    def __init__(self, rig, side, S_, E, W, tips, flank, bow=0.05, body=("chest", "hips"), split=0.45):
        """`tips`: ends of the fingers, `flank`: points along the body from the shoulder to the hip."""
        self.rig, self.side, self.tips = rig, side, [np.asarray(t, float) for t in tips]
        self.S, self.E, self.W = (np.asarray(x, float) for x in (S_, E, W))
        self.flank, self.body, self.split = np.asarray(flank, float), body, split
        self.fingers = []
        for i, t in enumerate(self.tips):
            d = t - self.W
            side_ = np.cross(d, (0, 0, 1.0))
            side_ /= np.linalg.norm(side_)
            mid = self.W + d * 0.5 - side_ * bow * np.linalg.norm(d) * (1 if side == "L" else -1) + np.array([0, 0, 0.04]) * np.linalg.norm(d)
            self.fingers.append(curve([self.W, mid, t], 16).astype(float))

    def joint(self, i):
        f = self.fingers[i]
        return f[round(self.split * (len(f) - 1))]

    def bones(self, parent):
        s, r = self.side, self.rig
        r.bone(f"wa{s}", parent, self.S)
        r.bone(f"wf{s}", f"wa{s}", self.E)
        for i in range(len(self.tips)):
            r.bone(f"f{i}{s}", f"wf{s}", self.W)
            r.bone(f"g{i}{s}", f"f{i}{s}", self.joint(i))

    def _finger(self, i, u):
        f = self.fingers[i]
        x = np.clip(u, 0, 1) * (len(f) - 1)
        k = min(int(x), len(f) - 2)
        return f[k] + (f[k + 1] - f[k]) * (x - k)

    def _row(self, name, w=1.0):
        r = np.zeros(len(self.rig.order))
        r[self.rig.order.index(name)] = w
        return r

    def _fw(self, i, u):
        k = float(step(np.array([u]), self.split - 0.10, self.split + 0.10)[0])
        return self._row(f"f{i}{self.side}", 1 - k) + self._row(f"g{i}{self.side}", k)

    def membrane(self, nu=11, panel=4, scallop=0.20, droop=0.03):
        """(grid, weights function, hold): columns from the leading finger to the body."""
        n = len(self.tips)
        cols = panel * n + 1
        g, w = np.zeros((nu, cols, 3)), np.zeros((nu, cols, len(self.rig.order)))
        hold = np.zeros((nu, cols))
        s = self.side
        for j in range(cols):
            i, t = min(j // panel, n - 1), 0.0
            t = j / panel - i
            for a in range(nu):
                u = a / (nu - 1)
                bay = 4 * t * (1 - t)
                if i < n - 1:
                    x = u * (1 - scallop * bay)
                    g[a, j] = self._finger(i, x) * (1 - t) + self._finger(i + 1, x) * t
                    w[a, j] = self._fw(i, x) * (1 - t) + self._fw(i + 1, x) * t
                else:  # from the last finger to the flank; the upper edge follows the arm
                    x = u * (1 - scallop * 1.1 * bay)
                    le, lu = np.linalg.norm(self.W - self.E), np.linalg.norm(self.E - self.S)
                    c = le / (le + lu)
                    top = self.W + (self.E - self.W) * t / c if t < c else self.E + (self.S - self.E) * (t - c) / (1 - c)
                    tw = self._row(f"wf{s}") if t < c - 0.01 else self._row(f"wa{s}")
                    fl = self.flank
                    y = x * (len(fl) - 1)
                    k = min(int(y), len(fl) - 2)
                    right = fl[k] + (fl[k + 1] - fl[k]) * (y - k)
                    rw = self._row(self.body[0], 1 - x) + self._row(self.body[1], x)
                    left, lw = self._finger(i, x), self._fw(i, x)
                    end, ew = self._finger(i, 1.0) * (1 - t) + fl[-1] * t, self._fw(i, 1.0) * (1 - t) + self._row(self.body[1], t)
                    c0, c1 = self.W, self.S
                    # Coons patch between arm, trailing edge, finger and flank.
                    g[a, j] = top * (1 - x) + end * x + left * (1 - t) + right * t - (c0 * (1 - t) + c1 * t) * (1 - x) - (self._finger(i, 1.0) * (1 - t) + fl[-1] * t) * x
                    w[a, j] = tw * (1 - x) ** 2 + ew * x + lw * (1 - t) + rw * t
                g[a, j, 2] -= droop * bay * math.sin(math.pi * min(1, u * 0.9))
                on = t < 1e-6 or (j == cols - 1)
                hold[a, j] = 1.0 if on or a == 0 else 0.0
        flat = strongest(np.clip(w, 0, None).reshape(-1, w.shape[-1]).astype(F))
        return g, (lambda v: flat), hold

    def front(self, nu=4, nv=9, bow=0.25):
        """Small membrane in front of the elbow, from the shoulder to the wrist."""
        g, w = np.zeros((nu, nv, 3)), np.zeros((nu, nv, len(self.rig.order)))
        c = 0.5
        for j in range(nv):
            t = j / (nv - 1)
            k = float(step(np.array([t]), c - 0.12, c + 0.12)[0])
            low = self.S + (self.E - self.S) * t / c if t < c else self.E + (self.W - self.E) * (t - c) / (1 - c)
            high = self.S + (self.W - self.S) * t
            high = high + (low - high) * bow * 4 * t * (1 - t)
            for a in range(nu):
                u = a / (nu - 1)
                g[a, j] = high * (1 - u) + low * u
                w[a, j] = self._row(f"wa{self.side}", 1 - k) + self._row(f"wf{self.side}", k)
        flat = strongest(w.reshape(-1, w.shape[-1]).astype(F))
        return g, (lambda v: flat)

    def panel_of(self, v):
        """(place 0..1 between two fingers, number of the bay) for the column share `v`."""
        x = np.asarray(v) * len(self.tips)
        i = np.minimum(np.floor(x), len(self.tips) - 1)
        return x - i, i


def unit_(v):
    return (np.asarray(v) / np.linalg.norm(v)).astype(F)


def split_weights(rig, a, b, joint, d, soft=0.04):
    """Weights of a limb of two bones that meet at `joint`; `d` = direction of the limb."""
    i, j, d = rig.order.index(a), rig.order.index(b), unit_(d)

    def fn(v):
        k = step((v - np.asarray(joint, F)) @ d, -soft, soft)
        dense = np.zeros((len(v), len(rig.order)), F)
        dense[:, i], dense[:, j] = 1 - k, k
        return strongest(dense)

    return fn


def dress_wing(fig, w, skin, nail, thick=1.0, nicks=(), ragged=0.10, thumb=0.092, elbow=0.085, relief=None, veins=1.0, teeth=23, holes=None, bone=None, light=0.55, seed=3, dark=0.75):
    """Arm with muscles, thumb claw, finger bones and the torn membrane of a `Wing`. `nicks`: tears in the trailing edge
    as (place along the edge 0..1, half width, depth)."""
    s, k, h = w.side, 1 if w.side == "L" else -1, thick
    ua, fa = w.E - w.S, w.W - w.E
    turn = lambda d: (0, 0, math.degrees(math.atan2(d[1], d[0])))
    arm = union([cap(w.S, w.E, 0.048 * h, 0.030 * h), ell(w.S * 0.6 + w.E * 0.4, (0.36 * np.linalg.norm(ua), 0.045 * h, 0.045 * h), turn(ua)), ball(w.E, 0.034 * h),
                 cap(w.E, w.W, 0.031 * h, 0.022 * h), ell(w.E * 0.68 + w.W * 0.32, (0.30 * np.linalg.norm(fa), 0.036 * h, 0.036 * h), turn(fa)), ball(w.W, 0.032 * h)], 0.03 * h)
    fig.add(carve(arm, relief, 0.01) if relief else arm, skin, weights=split_weights(fig.rig, f"wa{s}", f"wf{s}", w.E, w.W - w.S, 0.05), res=0.0085, ao=arm)
    fig.add(claw(w.W + (k * 0.005, -0.02, 0.012), (k * 0.35, -1, 0.35), thumb, 0.8), nail, bone=f"wf{s}", res=0.007)
    if elbow:
        fig.add(claw(w.E + (0, 0.02, 0.0), (-k * 0.1, 1, 0.1), elbow, 0.4), nail, bone=f"wa{s}", res=0.007)
    for i, f in enumerate(w.fingers):
        j = w.joint(i)
        rad = np.interp(np.linspace(0, 1, len(f)), [0, w.split - 0.05, w.split, w.split + 0.05, 1], [0.021, 0.0145, 0.020, 0.0135, 0.006]) * h
        tip = f[-1] + unit_(f[-1] - f[-2]) * 0.05
        q = chain([tuple(x) for x in f], rad, n=1).u(cap(f[-1], tip, 0.008, 0.001), k=0.004)
        fig.add(q, bone or skin, weights=split_weights(fig.rig, f"f{i}{s}", f"g{i}{s}", j, j - w.W), res=0.0075, over=[(lambda p, f=f: step(length(p - f[-1].astype(F)), 0.10, 0.02), nail)])
    g, wt, hold = w.membrane()

    def vein(u, v, side):
        """Dark veins that branch from the bones."""
        t, i = w.panel_of(v)
        a = np.abs(np.sin((u * 5.5 + np.abs(t - 0.5) * 2.4 + i * 0.37) * np.pi))
        b = np.abs(t - 0.5 + 0.10 * np.sin(u * 9 + i * 2))
        return np.clip(np.maximum(step(a, 0.16, 0.04) * step(np.abs(t - 0.5), 0.02, 0.2) * 0.55, step(b, 0.035, 0.012) * 0.45) * step(u, 0.10, 0.25) * veins, 0, 1)

    def bones(u, v, side):
        t, i = w.panel_of(v)
        return np.maximum(dark * step(np.minimum(t, 1 - t), 0.16, 0.0), dark * 0.9 * step(u, 0.42, 0.05))

    glow = lambda u, v, side: light * step(u, 0.45, 0.95) * step(np.abs(w.panel_of(v)[0] - 0.5), 0.45, 0.1)
    rag = torn(ragged, teeth, seed + (k > 0))

    def hem(v):
        e = rag(v)
        t, i = w.panel_of(v)
        e = 1 - (1 - e) * step(np.minimum(t, 1 - t), 0.0, 0.16)
        for at, wide, deep in nicks:
            e = e - deep * np.clip(1 - np.abs(v - at) / wide, 0, 1)
        return e

    fig.drape(g, hold, "team:skin", nu=44, nv=145, thick=0.007, hem=hem, holes=holes, weights=wt,
              over=[(glow, "team_light:skin"), (bones, "team_dark:skin"), (vein, "team_dark:skin")], collide=False, air=0.55, weight=0.35, iterations=6)
    g, wt = w.front()
    fig.drape(g, np.ones(g.shape[:2]), "team_dark:skin", nu=10, nv=24, thick=0.007, weights=wt, collide=False)


# ---- the dragon -----------------------------------------------------------------------------

HEAD = np.array([0, -0.62, 1.03])
SPINE = [(0, -0.62, 1.03), (0, -0.55, 0.90), (0, -0.44, 0.76), (0, -0.27, 0.66), (0, -0.02, 0.63), (0, 0.25, 0.62), (0, 0.44, 0.60), (0, 0.66, 0.52),
         (0, 0.88, 0.42), (0, 1.10, 0.35), (0, 1.33, 0.33)]


class Unit(Figure):
    HIT = 6
    PORTRAIT = dict(frame=3.3, ground=(0.52, 0.86), elevation=12, yaw=32)
    SCALES, BELLY, HORN = "#2f3631:leather", "#a29a74:bone", "#b9ab88:bone"

    def build(self):
        r = self.rig = self.body = Dragon()
        r.make()
        self.wings = [Wing(r, s, (k * 0.085, -0.12, 0.76), (k * 0.40, 0.10, 0.80), (k * 0.68, -0.22, 0.85),
                           [(k * 1.44, -0.06, 0.78), (k * 1.36, 0.50, 0.76), (k * 0.98, 0.84, 0.76), (k * 0.52, 0.86, 0.74)],
                           [(k * 0.085, -0.12, 0.76), (k * 0.12, 0.08, 0.68), (k * 0.115, 0.30, 0.66), (k * 0.07, 0.48, 0.62)]) for s, k in SIDES]
        for w in self.wings:
            w.bones("chest")
        self.axis = Axis(SPINE)
        self.weigh = skin_of(r, self.segments(r), 0.035)
        self.trunk(r)
        self.sail(r)
        self.head(r)
        for s, k in SIDES:
            self.feet(r, s, k)
        hide = lambda p: 0.007 * step(np.subtract(*cells(p, 26, 7)), 0.0, -0.012)
        nicks = dict(L=[(0.13, 0.030, 0.30), (0.42, 0.022, 0.24), (0.64, 0.026, 0.34), (0.86, 0.030, 0.26)], R=[(0.18, 0.026, 0.22), (0.37, 0.028, 0.36), (0.60, 0.022, 0.22), (0.90, 0.026, 0.30)])
        for w in self.wings:
            dress_wing(self, w, self.SCALES, self.HORN, nicks=nicks[w.side], relief=hide)
        self.caps = [("chest", (0, -0.26, 0.60), (0, 0.0, 0.60), 0.13, 0.12), ("hips", (0, 0.05, 0.60), (0, 0.36, 0.60), 0.11, 0.10)]
        self.TOP = ("head", (0, -0.58, 1.20))
        self.TIP = ("head", (0, -1.04, 0.96))
        self.wings = None

    def segments(self, r):
        a = r.at
        out = [("hips", (0, 0.20, 0.60), (0, 0.38, 0.60), 0.13, 0.11), ("spine", (0, 0.0, 0.60), (0, 0.12, 0.60), 0.12, 0.12),
               ("chest", (0, -0.28, 0.58), (0, -0.10, 0.58), 0.15, 0.15),
               ("neck1", a("neck1"), a("neck2"), 0.09, 0.08), ("neck2", a("neck2"), a("neck3"), 0.08, 0.07), ("neck3", a("neck3"), a("head"), 0.07, 0.06),
               ("head", a("head"), a("head") + (0, -0.2, 0), 0.07, 0.07)]
        ends = [a(f"tail{i}") for i in range(1, 7)] + [np.array([0, 1.42, 0.34])]
        rad = [0.10, 0.075, 0.05, 0.036, 0.024, 0.018, 0.016]
        out += [(f"tail{i + 1}", ends[i], ends[i + 1], rad[i], rad[i + 1]) for i in range(6)]
        for s, k in SIDES:
            out += [(f"arm{s}", a(f"arm{s}") + (k * 0.02, 0, -0.05), a(f"fore{s}"), 0.06, 0.045), (f"fore{s}", a(f"fore{s}"), a(f"hand{s}"), 0.045, 0.03),
                    (f"hand{s}", a(f"hand{s}"), a(f"fing{s}"), 0.03, 0.03),
                    (f"thigh{s}", a(f"thigh{s}") + (k * 0.03, 0, -0.06), a(f"shin{s}"), 0.08, 0.05), (f"shin{s}", a(f"shin{s}"), a(f"foot{s}"), 0.05, 0.03),
                    (f"foot{s}", a(f"foot{s}"), a(f"toe{s}"), 0.03, 0.03)]
        return out

    def trunk(self, r):
        a = r.at
        parts = [ell((0, -0.17, 0.585), (0.145, 0.25, 0.175)), ell((0, -0.20, 0.475), (0.062, 0.21, 0.085)), ell((0, 0.12, 0.605), (0.092, 0.24, 0.105)),
                 ell((0, 0.31, 0.60), (0.105, 0.17, 0.115)), chain([(0, -0.30, 0.71), (0, -0.05, 0.715), (0, 0.22, 0.69), (0, 0.42, 0.65)], [0.04, 0.04, 0.04, 0.035]),
                 chain([(0, -0.26, 0.60), (0, -0.44, 0.75), (0, -0.55, 0.89), (0, -0.62, 1.02)], [0.125, 0.088, 0.070, 0.062], n=6),
                 chain([(0, 0.36, 0.60), (0, 0.66, 0.52), (0, 0.88, 0.42), (0, 1.10, 0.35), (0, 1.33, 0.33)], [0.105, 0.070, 0.045, 0.030, 0.018], n=6)]
        for s, k in SIDES:
            parts += [ell((k * 0.105, -0.20, 0.665), (0.055, 0.13, 0.105), (12, 0, 0)), ell((k * 0.085, -0.08, 0.735), (0.055, 0.11, 0.055)),
                      ell((k * 0.075, -0.30, 0.52), (0.07, 0.10, 0.10))]
        torso = melt(parts, 0.055)
        legs = []
        for s, k in SIDES:
            sh, el, wr, fi = a(f"arm{s}"), a(f"fore{s}"), a(f"hand{s}"), a(f"fing{s}")
            hp, kn, hk, to = a(f"thigh{s}"), a(f"shin{s}"), a(f"foot{s}"), a(f"toe{s}")
            legs += [cap(sh, el, 0.072, 0.044), ell(sh * 0.62 + el * 0.38 + (k * 0.010, 0.040, 0), (0.050, 0.068, 0.115), (28, 0, 0)), ell(sh * 0.5 + el * 0.5 + (k * 0.016, -0.038, 0.01), (0.036, 0.034, 0.085), (28, 0, 0)), ball(el + (0, 0.018, 0.004), 0.034),
                     cap(el, wr, 0.042, 0.027), ell(el * 0.70 + wr * 0.30 + (k * 0.012, -0.008, 0), (0.043, 0.048, 0.085), (-28, 0, 0)), cap(wr, fi, 0.030, 0.034),
                     cap(hp, kn, 0.095, 0.052), ell(hp * 0.55 + kn * 0.45 + (k * 0.022, 0.045, 0.0), (0.066, 0.115, 0.150), (-30, 0, 0)), ball(kn + (0, -0.012, 0.004), 0.044),
                     cap(kn, hk, 0.047, 0.026), ell(kn * 0.66 + hk * 0.34 + (0, 0.018, -0.008), (0.044, 0.050, 0.095), (52, 0, 0)), ball(hk + (0, 0.012, 0.006), 0.027),
                     cap(hk, to, 0.026, 0.033)]
        legs = melt(legs, 0.024)
        ax = self.axis

        def relief(p):
            s, an, rad = ax(p)
            leg = step(legs(p) - torso(p), 0.02, -0.03)
            back = scale_rows(s, an, 0.060, 18) * 0.013 * step(an, 2.25, 2.0)
            arc = np.arctan2(-(p[:, 1] + 0.05), np.maximum(0.80 - p[:, 2], -0.2 + 0 * p[:, 2])) * 0.40
            t = np.where(p[:, 1] > -0.05, p[:, 1] + 0.05, -arc) / 0.048 + 40  # plates across breast and belly
            belly = step(t - np.floor(t), 1.0, 0.80) * (0.25 + 0.75 * (t - np.floor(t))) * 0.016 * step(an, 2.05, 2.2)
            c1, c2 = cells(p * np.array([1, 1, 0.75], F), 36, 4)
            ribs = 0.006 * np.sin(p[:, 1] * 62 + p[:, 2] * 14) * step(np.abs(p[:, 1] + 0.05), 0.17, 0.08) * step(np.abs(p[:, 2] - 0.57), 0.11, 0.05)
            return np.where(leg > 0.5, 0.0055 * step(c2 - c1, 0.0, 0.009), back + belly) + ribs * (1 - leg)

        self.skin_field = torso.u(legs, k=0.05)
        body = carve(self.skin_field, relief)

        def belly(p):
            s, an, rad = ax(p)
            return step(an, 2.05, 2.25) * step(legs(p) - torso(p), 0.0, 0.02) * step(s, 2.05, 1.7)

        def stripes(p):
            """Tiger markings that run down from the back."""
            s, an, rad = ax(p)
            t = s / 0.155 + 0.10 * noise(p, 9)
            x = np.abs(t - np.floor(t) - 0.5) * 2
            reach = 0.42 + 1.35 * step(x, 0.62, 0.05)
            return step(an - reach, 0.10, -0.06) * step(legs(p) - torso(p), -0.035, 0.0) * step(s, 0.02, 0.12)

        thigh = lambda p: step(np.sin(p[:, 2] * 52 + p[:, 1] * 16 + 1.5 * noise(p, 7)), 0.25, 0.6) * step(p[:, 2], 0.40, 0.47) * step(torso(p) - legs(p), 0.0, 0.03) * step(np.abs(p[:, 0]), 0.14, 0.17)
        shade = lambda p: 0.62 + 0.38 * step(p[:, 2], 0.05, 0.30)
        self.add(body, self.SCALES, res=0.0076, ao=self.skin_field, weights=self.puffed(r), over=[(belly, self.BELLY), (stripes, "team:leather"), (thigh, "team_dark:leather")], shade=shade, edge=1.5)
        # Embers under the plates of breast and throat: they swell through the seams before the fire comes.
        for bone, lo, hi in (("ember0", 0.40, 0.68), ("ember1", 0.20, 0.43), ("ember2", 0.05, 0.23)):
            reg = field(lambda p, lo=lo, hi=hi: ember(ax, p, lo, hi))
            self.add(torso.grow(-0.004).both(reg, 0.02), "#ff9a20:glow:1.9", bone=bone, res=0.012, over=[(lambda p: step(noise(p, 16), 0.0, 0.5), "#ffd860:glow:2.4")])

    def puffed(self, r):
        """Weights of the trunk; the breast also follows the bone `puff`."""
        i = r.order.index("puff")

        def fn(v):
            b, w = self.weigh(v)
            k = 0.85 * step(length((v - np.array([0, -0.31, 0.50], F)) / np.array([1, 1.1, 1.2], F)), 0.23, 0.07)
            b, w = b.copy(), w * (1 - k)[:, None]
            low = w.argmin(1)
            n = np.arange(len(v))
            on = k > 0.01
            b[n[on], low[on]], w[n[on], low[on]] = i, k[on]
            return b, w / w.sum(1, keepdims=True)

        return fn

    def sail(self, r):
        """Row of spines with a torn skin between them."""
        ax = self.axis
        pts = curve(SPINE, 8).astype(float)
        way = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        skin = self.skin_field
        at = np.arange(0.10, 2.02, 0.105)
        tall = np.interp(at, [0.1, 0.28, 0.50, 0.75, 1.0, 1.3, 1.6, 2.05], [0.085, 0.150, 0.175, 0.150, 0.125, 0.115, 0.085, 0.045])
        spines, top = [], []
        for s, h in zip(at, tall):
            p = np.array([np.interp(s, way, pts[:, i]) for i in range(3)])
            q = np.array([np.interp(s + 0.02, way, pts[:, i]) for i in range(3)]) - p
            t = q / np.linalg.norm(q)
            n = np.array([0, -t[2], t[1]])
            for _ in range(12):  # up to the surface of the back
                p = p + n * float(-skin(p[None].astype(F))[0]) * 0.9
            top.append(p)
            b = p - n * 0.02
            spines.append(chain([b, b + n * h * 0.62 + t * h * 0.22, b + n * h * 1.0 + t * h * 0.72], [0.019, 0.013, 0.002], n=4))
        self.add(melt(spines), self.HORN, res=0.0075, weights=self.weigh, over=[(lambda p: step(self.skin_field(p), 0.03, 0.0), "#3a342c:bone")])
        base = np.array([np.linalg.norm(p - np.array([np.interp(s, way, pts[:, i]) for i in range(3)])) for p, s in zip(top, at)])

        def web(p):
            s, an, rad = ax(p)
            up = rad * np.cos(an)
            s2 = s - np.clip(up - np.interp(s, at, base), 0, None) * 0.40  # leans back like the spines
            h = np.interp(s2, at, base) + np.interp(s2, at, tall) * (0.86 - 0.42 * np.abs(np.sin(np.pi * (s2 - at[0]) / 0.105)) ** 0.7)
            return np.maximum(np.maximum(np.abs(p[:, 0]) - 0.0085, (up - h) * 0.7), np.maximum(np.maximum(at[0] - s2, s2 - at[-1]), np.interp(s2, at, base) - 0.05 - up)).astype(F)

        lo, hi = np.min(top, 0) - 0.06, np.max(top, 0) + 0.2
        self.add(S(web, (-0.02, lo[1], lo[2]), (0.02, hi[1] + 0.05, hi[2])), "team:skin", res=0.0075, weights=self.weigh, ao=self.skin_field,
                 over=[(lambda p: 0.8 * step(self.skin_field(p), 0.05, 0.0), "team_dark:skin")])
        # Blade at the end of the tail.
        d = prism([(-0.075, 0.02), (-0.022, -0.05), (0.022, -0.05), (0.075, 0.02), (0.045, 0.06), (0.0, 0.24), (-0.045, 0.06)], 0.045, 0.0, (0, 1.36, 0.33), (-90, 0, 0), wedge=0.05)
        self.add(d, self.HORN, bone="tail6", res=0.008, over=[(lambda p: step(p[:, 1], 1.36, 1.30), "#3a342c:bone")])
        self.add(union([horn([(k * 0.012, 1.24, 0.335), (k * 0.055, 1.30, 0.36), (k * 0.075, 1.37, 0.40)], [0.014, 0.010, 0.002]) for k in (1, -1)]), self.HORN, bone="tail5", res=0.0075)

    def head(self, r):
        tilt = (10, 0, 0)
        put_ = lambda f: f.at(HEAD, tilt)
        M = rot(*tilt).astype(float)
        loc = lambda p: (p - HEAD.astype(F)) @ M.astype(F)
        k2 = (1, -1)
        # Skull: wedge with heavy brows, cheek muscles and a hooked beak of a snout.
        sk = [ell((0, -0.05, 0.030), (0.080, 0.115, 0.070)), chain([(0, -0.10, 0.030), (0, -0.23, 0.012), (0, -0.345, -0.006)], [0.066, 0.050, 0.036], n=5),
              ell((0, -0.34, 0.010), (0.040, 0.048, 0.034))]
        for k in k2:
            sk += [ell((k * 0.066, -0.045, -0.012), (0.040, 0.088, 0.056)), cap((k * 0.032, -0.250, 0.040), (k * 0.090, -0.088, 0.084), 0.017, 0.031),
                   cap((k * 0.045, -0.30, -0.022), (k * 0.080, -0.10, -0.030), 0.016, 0.020), ball((k * 0.025, -0.365, 0.024), 0.017)]
        skull = melt(sk, 0.022)
        for k in k2:
            skull = skull.cut(ell((k * 0.076, -0.158, 0.036), (0.026, 0.040, 0.021), (0, 0, k * 16)), 0.014)
            skull = skull.cut(ell((k * 0.034, -0.388, 0.024), (0.010, 0.016, 0.008), (0, 0, k * 30)), 0.006)
        skull = skull.cut(field(lambda p: p[:, 2] + 0.036 + 0.02 * step(p[:, 1], -0.28, -0.38) - 0.10 * step(p[:, 1], -0.09, -0.04), (-0.2, -0.5, -0.2), (0.2, 0.2, 0.0)), 0.008)

        def skin(p):
            c1, c2 = cells(p, 42, 2)
            ridge = 0.006 * np.abs(np.sin(p[:, 1] * 85)) * step(np.abs(p[:, 0]), 0.022, 0.012) * (p[:, 2] > 0.0) * step(p[:, 1], -0.08, -0.14)
            return 0.0042 * step(c2 - c1, 0.0, 0.009) + ridge

        # Colours: war paint over the brow, dark snout, mouth.
        mouth = lambda p: step(loc(p)[:, 2], -0.028, -0.036) * step(np.abs(loc(p)[:, 0]), 0.075, 0.060)
        crown = lambda p: step(np.abs(loc(p)[:, 0]) - 0.020 - 0.20 * np.clip(loc(p)[:, 1] + 0.34, 0, 0.2), 0.012, -0.004) * step(loc(p)[:, 2], 0.015, 0.035)
        socket = union([ell((k * 0.074, -0.158, 0.036), (0.032, 0.048, 0.026)) for k in k2])
        self.add(put_(carve(skull, skin, 0.01)), self.SCALES, bone="head", res=0.0062, ao=put_(skull),
                 over=[(crown, "team:leather"), (put_(socket), "#0c0a0c:skin"), (mouth, "#5a1c1a:skin")])
        self.add(put_(union([ell((k * 0.064, -0.162, 0.028), (0.017, 0.027, 0.0095), (-14, 0, k * 16)) for k in k2])), "#ffc62a:glow:3.5", bone="head", res=0.004,
                 over=[(put_(union([ell((k * 0.080, -0.168, 0.028), (0.014, 0.0040, 0.014)) for k in k2])), "#1a0c04:gem")])
        # Crown of horns.
        hs, small = [], []
        for k in k2:
            hs += [horn([(k * 0.056, -0.02, 0.080), (k * 0.092, 0.10, 0.130), (k * 0.108, 0.23, 0.135), (k * 0.090, 0.36, 0.190)], [0.031, 0.025, 0.016, 0.002], 13, 0.0022)]
            small += [horn([(k * 0.088, 0.0, 0.035), (k * 0.140, 0.085, 0.050), (k * 0.158, 0.175, 0.085)], [0.021, 0.015, 0.002], 8, 0.0018),
                      horn([(k * 0.090, 0.01, -0.020), (k * 0.140, 0.075, -0.030), (k * 0.160, 0.140, -0.015)], [0.018, 0.012, 0.002]),
                      horn([(k * 0.078, 0.0, -0.062), (k * 0.112, 0.055, -0.095), (k * 0.125, 0.105, -0.105)], [0.015, 0.010, 0.002]),
                      horn([(k * 0.088, -0.090, 0.092), (k * 0.106, -0.055, 0.125), (k * 0.112, -0.015, 0.145)], [0.014, 0.009, 0.002])]
        small += [horn([(0, -0.335, 0.036), (0, -0.330, 0.072), (0, -0.305, 0.100)], [0.016, 0.010, 0.002])]
        dark = lambda p: step(length(loc(p) - np.array([0, -0.06, 0.02], F)), 0.17, 0.11)
        self.add(put_(melt(hs + small)), self.HORN, bone="head", res=0.0065, over=[(dark, "#3a342c:bone", 0.85)])
        # Teeth: two long fangs in front, saw behind them.
        up, lo = [], []
        for k in k2:
            for i, (y, h) in enumerate(((-0.355, 0.030), (-0.325, 0.062), (-0.285, 0.030), (-0.255, 0.040), (-0.225, 0.028), (-0.195, 0.034), (-0.165, 0.024))):
                x = np.interp(y, [-0.37, -0.32, -0.16], [0.016, 0.036, 0.066])
                up.append(chain([(k * x, y, -0.028), (k * x * 1.04, y - 0.004, -0.036 - h * 0.5), (k * x, y + 0.008, -0.036 - h)], [0.0105, 0.0085, 0.0015], n=3))
            for y, h in ((-0.335, 0.045), (-0.300, 0.028), (-0.268, 0.034), (-0.235, 0.024), (-0.205, 0.026)):
                x = np.interp(y, [-0.34, -0.30, -0.18], [0.020, 0.032, 0.054])
                lo.append(chain([(k * x, y, -0.062), (k * x * 1.08, y - 0.003, -0.056 + h * 0.5), (k * x * 1.04, y + 0.005, -0.056 + h)], [0.010, 0.0075, 0.0015], n=3))
        self.add(put_(melt(up)), "tooth", bone="head", res=0.005)
        self.add(put_(melt(lo)), "tooth", bone="jaw", res=0.005)
        # Lower jaw, throat, tongue.
        jaw = union([chain([(k * 0.066, -0.03, -0.055), (k * 0.052, -0.20, -0.078), (k * 0.016, -0.335, -0.078)], [0.027, 0.022, 0.021], n=5) for k in k2]
                    + [ell((0, -0.20, -0.088), (0.046, 0.14, 0.018))], 0.022)
        spur = union([horn([(k * 0.030, -0.27 + 0.075 * i, -0.090), (k * 0.040, -0.245 + 0.075 * i, -0.118), (k * 0.046, -0.205 + 0.075 * i, -0.135)], [0.012, 0.008, 0.002]) for k in k2 for i in range(3)])
        inner = lambda p: step(loc(p)[:, 2], -0.082, -0.072) * step(np.abs(loc(p)[:, 0]) - np.interp(loc(p)[:, 1], [-0.33, -0.2, 0.0], [0.010, 0.040, 0.055]).astype(F), 0.006, -0.004)
        self.add(put_(carve(jaw, skin, 0.01)), self.SCALES, bone="jaw", res=0.0062, ao=put_(jaw), over=[(lambda p: 0.8 * step(loc(p)[:, 2], -0.085, -0.10), self.BELLY), (inner, "#7a2420:skin")])
        self.add(put_(spur), self.HORN, bone="jaw", res=0.0065)
        self.add(put_(chain([(0, -0.05, -0.070), (0, -0.18, -0.062), (0, -0.28, -0.058)], [0.022, 0.018, 0.008], n=4)), "#a03a34:skin", bone="jaw", res=0.007)
        # Fire that breaks out of the mouth (bone `fire`, tiny at rest).
        fl = chain([(0, -0.10, -0.045), (0, -0.30, -0.050), (0, -0.46, -0.050), (0, -0.66, -0.035)], [0.030, 0.058, 0.075, 0.020], n=6)
        fl = fl.u(chain([(0.02, -0.30, -0.04), (0.07, -0.44, -0.01), (0.10, -0.60, 0.03)], [0.04, 0.035, 0.014]), chain([(-0.02, -0.30, -0.05), (-0.07, -0.42, -0.08), (-0.08, -0.56, -0.10)], [0.04, 0.032, 0.014]), k=0.03)
        fl = fl.disp(lambda p: 0.012 * noise(p * np.array([1, 0.4, 1], F), 28), 0.02)
        self.add(put_(fl), "#ff7a12:glow:1.5", bone="fire", res=0.010, over=[(lambda p: step(loc(p)[:, 1], -0.56, -0.30), "#ffb62e:glow:1.8"), (lambda p: step(loc(p)[:, 1], -0.36, -0.22), "#ffe9a0:glow:2.2")])

    def feet(self, r, s, k):
        """Toes with hooked claws, spur on the heel."""
        for bone, c, spread_, size in ((f"fing{s}", r.at(f"fing{s}"), 0.050, 1.0), (f"toe{s}", r.at(f"toe{s}"), 0.052, 1.12)):
            toes, nails = [], []
            for i in (-1, 0, 1):
                d = np.array([i * 0.42 + k * 0.08, -1.0, 0.0])
                d /= np.linalg.norm(d)
                e = c + np.array([i * spread_ * 0.55, -0.01, 0]) + d * (0.085 + (0.012 if i == 0 else 0)) * size
                toes.append(chain([c + (i * 0.016, 0.01, 0.004), (c + e) / 2 + (0, 0, 0.022), (e[0], e[1], 0.026)], [0.026, 0.022, 0.019], n=4))
                toes.append(ball((e[0], e[1], 0.027), 0.022))
                nails.append(claw((e[0], e[1] - 0.012, 0.034), d, 0.078 * size))
            nails.append(claw(c + (k * -0.012, 0.045, 0.012), (-k * 0.4, 0.9, 0.05), 0.055))
            f = union(toes + [ball(c, 0.032)], 0.016)
            self.add(f.disp(lambda p: 0.004 * np.abs(np.sin(p[:, 1] * 120)), 0.01).both(field(lambda p: 0.003 - p[:, 2]), 0.008), self.SCALES, bone=bone, res=0.0075, shade=lambda p: np.full(len(p), 0.8, F))
            self.add(union(nails).both(field(lambda p: 0.002 - p[:, 2]), 0.0), self.HORN, bone=bone, res=0.0065)
        knobs = [claw(r.at(f"fore{s}") + (0, 0.035, 0.01), (0, 0.8, 0.35), 0.085), claw(r.at(f"foot{s}") + (0, 0.025, 0.01), (0, 0.8, 0.3), 0.065)]
        self.add(knobs[0], self.HORN, bone=f"fore{s}", res=0.007)
        self.add(knobs[1], self.HORN, bone=f"foot{s}", res=0.007)

def ember(ax, p, lo, hi):
    s, an, rad = ax(p)
    return smax(smax(lo - s, s - hi, 0.02), (2.15 - an) * 0.1, 0.02)


class Dragon(Rig):
    """Four legs, neck, tail and two wings."""

    def make(self):
        b = self.bone
        b("root")
        b("hips", "root", (0, 0.28, 0.60))
        b("spine", "hips", (0, 0.10, 0.62))
        b("chest", "spine", (0, -0.08, 0.62))
        b("puff", "chest", (0, -0.24, 0.56))
        b("ember0", "chest", (0, -0.24, 0.60))
        b("neck1", "chest", (0, -0.32, 0.68))
        b("ember1", "neck1", (0, -0.38, 0.73))
        b("neck2", "neck1", (0, -0.45, 0.78))
        b("ember2", "neck2", (0, -0.52, 0.88))
        b("neck3", "neck2", (0, -0.55, 0.90))
        b("head", "neck3", tuple(HEAD))
        b("jaw", "head", (0, -0.65, 0.985))
        b("fire", "head", (0, -0.74, 0.975))
        up = "hips"
        for i, q in enumerate([(0, 0.42, 0.60), (0, 0.62, 0.53), (0, 0.80, 0.45), (0, 0.97, 0.385), (0, 1.13, 0.345), (0, 1.29, 0.33)], 1):
            up = b(f"tail{i}", up, q).name
        for s, k in SIDES:
            b(f"arm{s}", "chest", (k * 0.130, -0.25, 0.57))
            b(f"fore{s}", f"arm{s}", (k * 0.175, -0.125, 0.345))
            b(f"hand{s}", f"fore{s}", (k * 0.180, -0.25, 0.095))
            b(f"fing{s}", f"hand{s}", (k * 0.180, -0.295, 0.036))
            b(f"thigh{s}", "hips", (k * 0.105, 0.29, 0.58))
            b(f"shin{s}", f"thigh{s}", (k * 0.185, 0.14, 0.37))
            b(f"foot{s}", f"shin{s}", (k * 0.175, 0.40, 0.19))
            b(f"toe{s}", f"foot{s}", (k * 0.175, 0.325, 0.036))

    def plain(self):
        return self

    # ---- movement -------------------------------------------------------------------------

    REST = dict(root=(0, 0, 0), turn=(0, 0, 0), body=(0, 0, 0), hips=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), neck1=(0, 0, 0), neck2=(0, 0, 0), neck3=(0, 0, 0),
                head=(0, 0, 0), jaw=(0,), tail=(0, 0, 0), tailup=(0, 0, 0), whip=(0, 0, 0), puff=(1.0,), ember0=(0.88,), ember1=(0.86,), ember2=(0.84,), fire=(0.02,),
                wing=(0, 0, 0), fold=(0,), wrist=(0,), curl=(0,), wingL=(0, 0, 0), wingR=(0, 0, 0), foldL=(0,), foldR=(0,),
                handL=(0, 0, 0), handR=(0, 0, 0), footL=(0, 0, 0), footR=(0, 0, 0), phL=(0,), phR=(0,), pfL=(0,), pfR=(0,))

    #: turn of the four fingers when the wing is shut
    SHUT = (92, 70, 52, 38)

    def solve(self, pose):
        p = {k: np.asarray(v, float) for k, v in {**self.REST, **pose}.items()}
        m = {"root": mat(rot(*p["turn"]).astype(float), p["root"])}
        fk = self.fk
        fk(m, "hips", p["hips"], p["body"])
        fk(m, "spine", p["spine"])
        fk(m, "chest", p["chest"])
        fk(m, "puff", size=p["puff"][0])
        fk(m, "ember0", size=p["ember0"][0])
        n = p["neck"]
        fk(m, "neck1", n * 0.36 + p["neck1"])
        fk(m, "ember1", size=p["ember1"][0])
        fk(m, "neck2", n * 0.34 + p["neck2"])
        fk(m, "ember2", size=p["ember2"][0])
        fk(m, "neck3", n * 0.30 + p["neck3"])
        fk(m, "head", p["head"])
        fk(m, "jaw", (p["jaw"][0], 0, 0))
        fk(m, "fire", size=p["fire"][0])
        for i in range(6):  # `tail` bends evenly, `tailup` mostly at the root, `whip` mostly at the end
            t = i / 5
            fk(m, f"tail{i + 1}", p["tail"] / 6 + p["tailup"] * (1 - t) ** 2 * 0.45 + p["whip"] * t * 0.40)
        for s, k in SIDES:
            self.leg(m, p, s, k, "arm", "fore", "hand", "fing", "chest", p["ph" + s][0], (0, 1, 0.1))
            self.leg(m, p, s, k, "thigh", "shin", "foot", "toe", "hips", p["pf" + s][0], (k * 0.35, -1, 0.1))
            up, sweep, twist = p["wing"] + p["wing" + s]
            f = p["fold"][0] + p["fold" + s][0]
            w, c = p["wrist"][0], p["curl"][0]
            fk(m, f"wa{s}", (twist, -k * up, k * (sweep + 38 * f)))
            fk(m, f"wf{s}", (0, -k * w * 0.6, -k * 86 * f))
            for i in range(4):
                fk(m, f"f{i}{s}", (0, -k * (w * 0.4 - c * 0.4), k * self.SHUT[i] * f))
                fk(m, f"g{i}{s}", (0, k * c * (0.6 + 0.12 * i), 0))
        return m

    def leg(self, m, p, s, k, upper, lower, foot, toe, parent, pitch, pole):
        """Digitigrade leg: the ball of the foot is placed, the heel rises by `pitch`, knee and hip follow."""
        off = p[("hand" if upper == "arm" else "foot") + s]
        ball_, ank = self.at(f"{toe}{s}"), self.at(f"{foot}{s}")
        g = m[parent] @ mat(None, off)
        f = g @ about(ball_, rot(pitch, 0, 0).astype(float))
        start = put(m[parent], self.at(f"{upper}{s}"))
        goal = put(f, ank)
        got = self.two_bone(m, f"{upper}{s}", f"{lower}{s}", f"{foot}{s}", start, goal, m[parent][:3, :3] @ np.asarray(pole, float))
        f[:3, 3] += got - goal
        m[f"{foot}{s}"] = f
        m[f"{toe}{s}"] = f @ about(ball_, rot(-0.35 * pitch, 0, 0).astype(float))  # claws half open


more = more_of(Dragon.REST)

#: hovering: breast up, neck in an S, forelegs drawn up with open claws, hind legs trailing
BASE = dict(body=(0, 0.06, 0.30), hips=(-24, 0, 0), chest=(-4, 0, 0), neck=(34, 0, 6), head=(-6, 0, 6), jaw=(12,), tail=(-26, 0, 34), tailup=(-22, 0, 0), whip=(34, 0, -20),
            handL=(0.02, -0.10, 0.20), handR=(-0.02, -0.04, 0.17), phL=(30,), phR=(38,), footL=(0.02, 0.02, 0.20), footR=(-0.02, 0.10, 0.15), pfL=(46,), pfR=(60,))
N = 10


def stroke(t, high, low, fold, split=0.46):
    """Wings at `t` (0..1) of a beat: 0 = up and stretched; fast, stretched stroke down until `split`; then half shut and
    up again. Returns (channels, bell 0..1 of the present half, is it the stroke down, lift of the body -1..1)."""
    down = t < split
    q = t / split if down else (t - split) / (1 - split)
    a, b = (high, low) if down else (low, high)
    bell = math.sin(math.pi * q)
    c = dict(wing=(a + (b - a) * smooth(q), (-8 if down else 8) * bell, (12 if down else -20) * bell), fold=(0.04 if down else 0.04 + (fold - 0.04) * bell ** 0.8,),
             curl=((-22 if down else 34) * bell,), wrist=(0 if down else 8 * bell,))
    return c, bell, down, wave(t, -0.21)


def fly(base, t, high=52, low=-30, lift=0.055, fold=0.42, sway=1.0):
    """One beat: the body rises while the wings go down, neck, legs and tail follow later."""
    c, bell, down, rise = stroke(t % 1, high, low, fold)
    p = more(base, **c)
    late = wave(t, -0.36)
    return more(p, body=(0, 0.012 * rise, lift * rise), hips=(2.5 * wave(t, -0.05), 0, 0), chest=(2.5 * wave(t, -0.10), 0, 0), neck=(-5 * wave(t, -0.12), 0, 0), head=(4 * wave(t, -0.18), 0, 0),
                jaw=(3 * wave(t),), tail=(16 * late * sway, 0, 6 * wave(t, 0.1)), whip=(30 * wave(t, -0.55) * sway, 0, 12 * wave(t, -0.2)), handL=(0, 0, -0.012 * late), handR=(0, 0, -0.012 * late),
                footL=(0, 0.008 * late, -0.016 * late), footR=(0, 0.008 * late, -0.016 * late), phL=(8 * late,), phR=(8 * late,), pfL=(9 * late,), pfR=(9 * late,))


#: flying ahead: body level, neck stretched, legs trailing
CRUISE = dict(BASE, body=(0, 0.02, 0.30), hips=(4, 0, 0), chest=(4, 0, 0), neck=(48, 0, 0), head=(-44, 0, 4), jaw=(9,), tail=(6, 0, 22), tailup=(-6, 0, 0), whip=(10, 0, -16),
              handL=(0.0, 0.16, 0.32), handR=(0.0, 0.13, 0.29), phL=(104,), phR=(96,), footL=(-0.03, 0.36, 0.24), footR=(0.03, 0.31, 0.27), pfL=(104,), pfR=(96,))


def _clips(self):
    self.CELL_WAY = 0.98
    B = {**Dragon.REST, **fly(BASE, 0.0)}
    # Fire: coil back in the air, the glow climbs from the breast to the throat, the neck shoots forward.
    attack = Track(B, [
        (1.2, dict(wing=(-22, 0, 14), fold=(0.05,), curl=(-14,), body=(0, 0.09, 0.36))),
        (2.4, dict(hips=(-32, 0, 0), chest=(-14, 0, 0), neck=(-6, 0, 0), head=(28, 0, 0), jaw=(6,), puff=(1.12,), ember0=(1.10,), ember1=(0.90,), tail=(-50, 0, 20), whip=(60, 0, -10))),
        (4.4, dict(body=(0, 0.20, 0.42), hips=(-38, 0, 0), chest=(-20, 0, 0), neck=(-28, 0, 0), head=(58, 0, 0), jaw=(16,), puff=(1.20,), ember0=(1.17,), ember1=(1.10,), ember2=(0.96,), wing=(60, 4, -6), fold=(0.10,),
                   curl=(14,), wrist=(0,), tail=(-60, 0, 10), whip=(66, 0, 0), fire=(0.02,), handL=(0.03, -0.12, 0.24), handR=(-0.03, -0.14, 0.21), phL=(16,), phR=(12,), footL=(0.02, -0.04, 0.24), footR=(-0.02, 0.02, 0.20))),
        (5.2, dict(ember2=(1.16,), jaw=(28,), fire=(0.12,))),
        (6.0, dict(body=(0, -0.10, 0.25), hips=(-2, 0, 0), chest=(10, 0, 0), neck=(54, 0, 0), head=(-34, 0, 0), jaw=(48,), puff=(0.98,), ember0=(1.08,), ember1=(1.13,), ember2=(1.16,), fire=(1.0,), wing=(14, -14, 12), fold=(0.04,),
                   curl=(-26,), tail=(14, 0, 0), whip=(-30, 0, 0), handL=(0.05, -0.16, 0.12), handR=(-0.05, -0.12, 0.09), phL=(10,), phR=(14,), footL=(0.02, 0.26, 0.18), footR=(-0.02, 0.22, 0.21))),
        (7.6, dict(body=(0, -0.12, 0.26), neck=(56, 0, 5), head=(-38, 0, 3), jaw=(45,), fire=(1.05,), ember0=(0.98,), ember1=(1.04,), ember2=(1.10,), wing=(-26, -6, 8), curl=(-8,), tail=(20, 0, 14), whip=(-10, 0, -14))),
        (9.0, dict(neck=(50, 0, -2), head=(-28, 0, 4), jaw=(28,), fire=(0.30,), ember0=(0.90,), ember1=(0.92,), ember2=(0.98,), wing=(4, 6, -8), fold=(0.34,), curl=(24,))),
        (10.0, dict(fire=(0.02,), ember1=(0.86,), ember2=(0.86,), wing=(34, 4, -8), fold=(0.24,), curl=(20,))),
    ], 12, lag=dict(whip=0.5, tail=0.2))
    # Shot down: thrown back, rolls over with buckling wings, lies on its side.
    death = Track(B, [
        (1.4, dict(hips=(-46, 0, 0), chest=(-14, 0, 0), neck=(-40, 0, 22), head=(-10, 0, 10), jaw=(46,), wing=(70, -6, 0), fold=(0.12,), curl=(30,), tail=(40, 0, 30), whip=(40, 0, -30), handL=(0.05, -0.12, 0.12), handR=(-0.05, -0.08, 0.08))),
        (4.4, dict(turn=(0, 40, 10), root=(0.05, 0, 0.08), body=(0, 0.06, 0.06), hips=(-8, 0, 0), chest=(2, 0, -6), neck=(10, 0, -26), head=(10, 0, -20), jaw=(34,), wing=(48, 12, 0), fold=(0.45,), curl=(30,), tail=(-10, 0, -40), whip=(-20, 0, -40),
                   tailup=(0, 0, 0), phL=(40,), phR=(40,), pfL=(60,), pfR=(60,))),
        (7.0, dict(turn=(0, 78, 14), root=(0.0, 0, 0.17), body=(0, 0.04, -0.40), hips=(2, 0, 0), chest=(6, 0, -8), neck=(40, 0, 14), head=(6, 0, 10), jaw=(24,), wing=(10, 14, 0), wingL=(72, 0, 0), wingR=(54, 0, 0), fold=(0.40,), curl=(6,), wrist=(0,),
                   tail=(-24, 0, -10), whip=(24, 0, 8))),
        (8.8, dict(turn=(0, 84, 14), body=(0, 0.04, -0.46), neck=(46, 0, 18), jaw=(20,), wingR=(62, 0, 0), root=(0.0, 0, 0.16), handL=(-0.10, -0.14, 0.12), handR=(0.06, -0.02, 0.05), footL=(-0.10, 0.02, 0.12), footR=(0.08, 0.16, 0.06))),
    ], N, end=False)
    return dict(idle=Clip(N, 0.56, lambda f: fly(BASE, f / N), loop=True, wind=(0.1, 0.4, 0)), walk=Clip(N, 0.56, lambda f: fly(CRUISE, f / N, 54, -38, 0.045, 0.52, 0.8), loop=True, wind=(0, 1.4, 0)),
                attack=Clip(12, 0.70, attack), death=Clip(N, 1.3, death, views=("front",)))


def _portrait(self):
    return more(BASE, wing=(24, -10, -26), fold=(0.06,), curl=(-8,), jaw=(20,), hips=(-8, 0, 0), neck=(2, 0, 4), head=(8, 0, 6), tail=(14, 0, 20)), (0.1, 0.4, 0.1)


Unit.clips = _clips
Unit.portrait = _portrait
