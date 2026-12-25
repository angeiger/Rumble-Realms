# SPDX-License-Identifier: GPL-3.0-or-later
"""Shared by the casters in robes: layered cloth, torn hems, flames, a skull."""
import math

import numpy as np

from hero.cloth import Cloth, Tubes, torn
from hero.rig import frame, mat, unit
from hero.sdf import box, cap, cells, chain, ell, noise, step, union


class Layer(Cloth):
    """Cloth that also lies on other cloths: `under` = the ones below, `gap` = distance to them."""

    under, gap, calls = (), 0.03, 0

    def step(self, dt, mats, wind, caps):
        self.below = [(c.x.reshape(-1, 3), c.normals(c.x).reshape(-1, 3) * c.outward) for c in self.under]
        super().step(dt, mats, wind, caps)

    def _out(self, x, caps):
        super()._out(x, caps)
        self.calls += 1
        if self.calls % 2:
            return
        p = x.reshape(-1, 3)
        free = self.inv.reshape(-1) > 0
        for q, n in self.below:
            d = ((p * p).sum(1)[:, None] + (q * q).sum(1)[None] - 2 * p @ q.T)
            i = d.argmin(1)
            deep = ((p - q[i]) * n[i]).sum(1)
            hit = free & (deep < self.gap) & (deep > -0.16) & (d[np.arange(len(p)), i] < 0.03)
            p[hit] += n[i][hit] * (self.gap - deep[hit])[:, None]
        np.maximum(p[:, 2], 0.012, out=p[:, 2])


class Stiff(Cloth):
    """Starched cloth and leather: only follows the bones."""

    def step(self, dt, mats, wind, caps):
        self.x = self.goal(mats)


class Cape(Cloth):
    """Falls back into its form (`shape`) as long as the wearer stands; lies limp once he has fallen."""

    form = None

    def step(self, dt, mats, wind, caps):
        if self.form is None:
            self.form = self.shape
        g = self.goal(mats)
        down = (g[0] - g[-1]).mean(0)
        self.shape = self.form * float(np.clip(down[2] / np.linalg.norm(down) * 4 - 2.4, 0, 1))
        super().step(dt, mats, wind, caps)


def lay(d, under, gap):
    """Turns the cloth of a drape into a `Layer` on the drapes `under`."""
    d.cloth.__class__ = Layer
    d.cloth.under, d.cloth.gap = [u.cloth for u in under], gap
    for u in under:
        c = u.cloth
        n = c.normals(c.rest)
        c.outward = 1.0 if (n[..., :2] * (c.rest[..., :2] - (0, 0.02))).sum() > 0 else -1.0
    return d


def panel(g, angle, width, length, off=0.03, start=0.0, nu=9, nv=5, taper=1.0, flare=0.0):
    """Grid of a strip that lies on the closed grid `g` (a skirt): `angle` 0 = back, 90 = the figure's left, 180 =
    front; `start` = share of the skirt where it begins."""
    n, m, _ = g.shape
    seg = np.linalg.norm(np.diff(g, axis=0), axis=-1).mean(1)
    path = np.concatenate([[0], np.cumsum(seg)])
    out = np.zeros((nu, nv, 3))
    for i in range(nu):
        u = i / (nu - 1)
        s = np.interp(path[-1] * start + length * u, path, np.arange(n))
        a0 = min(int(s), n - 2)
        row = g[a0] * (1 - (s - a0)) + g[a0 + 1] * (s - a0)
        mid = row.mean(0)
        r = np.linalg.norm(row[:, :2] - mid[:2], axis=1).mean()
        w = width * (1 + (taper - 1) * u)
        for j in range(nv):
            a = (-angle / 360 * m + (j / (nv - 1) - 0.5) * w / r / (2 * math.pi) * m) % m
            k = int(a) % m
            p = row[k] * (1 - (a - int(a))) + row[(k + 1) % m] * (a - int(a))
            d = p - mid
            d[2] = 0
            out[i, j] = p + d / (np.linalg.norm(d) + 1e-9) * (off + flare * u)
    return out


def leaf(depth, sharp=1.3):
    """Hem that ends in a point in the middle."""
    return lambda v: 1 - depth * np.abs(2 * v - 1) ** sharp


def edging(hem=None, u0=0.05, v0=0.06, top=False):
    """Border along the hem and both sides."""

    def fn(u, v, s):
        h = np.ones_like(v) if hem is None else hem(v)
        b = np.maximum(step(h - u, u0, u0 * 0.8) if u0 else np.zeros_like(v), np.maximum(step(v, v0, v0 * 0.8), step(1 - v, v0, v0 * 0.8)))
        return np.maximum(b, step(u, u0, u0 * 0.8)) if top else b

    return fn


def euler(axis, deg):
    """Degrees (x, y, z) of a turn around any axis, for the channel of a plain bone."""
    a, t = np.asarray(axis, float) / np.linalg.norm(axis), math.radians(deg)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    r = np.eye(3) + math.sin(t) * k + (1 - math.cos(t)) * k @ k
    return tuple(math.degrees(x) for x in (math.atan2(r[2, 1], r[2, 2]), -math.asin(max(-1, min(1, r[2, 0]))), math.atan2(r[1, 0], r[0, 0])))


def let_go(rig, hand, side, pos, aim, edge, k):
    """Matrix of a staff that slips out of the fist (`hand` = matrix of the hand) and at `k` = 1 lies with its grip at
    `pos`, pointing along `aim` (places and directions in the world)."""
    s = rig.socket(side)
    w = hand @ s
    f = frame(unit(w[:3, 2] * (1 - k) + unit(aim) * k), unit(w[:3, 0] * (1 - k) + unit(edge) * k))
    return mat(f, w[:3, 3] * (1 - k) + np.asarray(pos, float) * k) @ np.linalg.inv(s)


def ragged(depth=0.16, teeth=9, seed=0, base=1.0, point=0.0):
    """Torn hem, longest in the middle if `point` > 0."""
    t = torn(depth, teeth, seed, base)
    return lambda v: t(v) - point * np.abs(2 * v - 1) ** 1.5


def moth(amount=0.3, scale=7, seed=0, start=0.5):
    """Holes and slits in the lower part of a cloth."""

    def fn(u, v):
        n = float(noise(np.array([[u * scale * 0.55, v * scale * 1.5, 3.3 + seed]]), 1.0, seed)[0])
        return 1.0 if u > start and n > 1.0 - amount * (0.45 + 1.1 * (u - start) / (1 - start)) else 0.0

    return fn


def frayed(hem, width=0.14, seed=0):
    """Region of the dirty, frayed border above a torn hem."""

    def fn(u, v, s):
        n = noise(np.stack([v * 23, u * 4, np.zeros_like(u)], 1), 1.0, seed + 5)
        return step(hem(v) - u + 0.05 * n, width, width * 0.25)

    return fn


def sleeve(b, side, r0=0.052, r1=0.12, drop=0.22, start=0.10, end=1.05, nu=8, nv=12):
    """Closed grid of a wide sleeve that hangs from the forearm; `drop` = how far its lower side reaches down."""
    el, wr = b.at(f"fore{side}"), b.at(f"hand{side}")
    d = (wr - el) / np.linalg.norm(wr - el)
    g = np.array([0, 0, -1.0]) + d * d[2]
    g /= np.linalg.norm(g)
    e = np.cross(d, g)
    out = np.zeros((nu, nv, 3))
    for i in range(nu):
        u = i / (nu - 1)
        c = el + (wr - el) * (start + (end - start) * u)
        r = r0 + (r1 - r0) * u ** 1.3
        for j in range(nv):
            a = 2 * math.pi * j / nv
            low = max(0.0, math.cos(a))
            out[i, j] = c + (g * math.cos(a) + e * math.sin(a)) * r + g * drop * low * u ** 1.6 + d * 0.05 * low * u
    return out


# ---- flames ---------------------------------------------------------------------------------

#: from the root to the tip: (place along the flame, paint)
GREEN = ("#1f9a3c:glow:1.5", (0.0, 0.35, "#5dff62:glow:2.0"), (0.55, 0.95, "#dcffb0:glow:2.2"))
FIRE = ("#fff2a0:glow:2.4", (0.12, 0.42, "#ffc62e:glow:2.0"), (0.45, 0.72, "#f08a10:glow:1.5"), (0.75, 1.0, "#8c1c08:glow:1.0"))


def heat(colors):
    """`paint, over` of a flame for `locks`."""
    return colors[0], [(lambda u, v, s, a=a, b=b: step(u, a, b), c) for a, b, c in colors[1:]]


def tongues(points, height, up=(0, 0, 1), out=0.35, wave=0.06, n=6, seed=0, center=None):
    """Strands of a flame that start at `points`: (count, n, 3)."""
    rnd = np.random.RandomState(seed)
    points = np.asarray(points, float)
    c = points.mean(0) if center is None else np.asarray(center, float)
    up = np.asarray(up, float) / np.linalg.norm(up)
    s = []
    for i, p in enumerate(points):
        h = height[i] if hasattr(height, "__len__") else height * rnd.uniform(0.65, 1.15)
        o = p - c
        o = o - up * (o @ up)
        side = np.cross(up, rnd.normal(size=3))
        side /= np.linalg.norm(side) + 1e-9
        ph = rnd.uniform(0, 6.28)
        s.append([p + up * h * t + o * out * math.sin(math.pi * min(1, t * 1.3)) * 2 - o * 0.55 * t * t + side * wave * math.sin(ph + t * 5) * t for t in np.linspace(0, 1, n)])
    return np.array(s)


class Fire(Tubes):
    """Flames get thinner as they get shorter."""

    def points(self, grid):
        full = np.linalg.norm(np.diff(self.cloth.rest, axis=0), axis=-1).sum(0)
        now = np.linalg.norm(np.diff(grid, axis=0), axis=-1).sum(0)
        r = self.r
        self.r = r * np.clip(now / full, 0.02, 1.6) ** 0.8
        p = super().points(grid)
        self.r = r
        return p


class Burning:
    """For figures with flames: the channel `fire` of a pose is their height (1 = as modelled)."""

    def burn(self, strands, radii, colors, **kw):
        paint, over = heat(colors)
        over = over + list(kw.pop("over", ()))
        kw = {**dict(hold=(1, 0.75, 0.3, 0.1, 0.04, 0.02), n=14, seg=7, flat=0.7, weight=-0.7, air=1.6, collide=False), **kw}
        d = self.locks(strands, radii, paint, over=over, **kw)
        d.__class__ = Fire
        self.flames = [*getattr(self, "flames", []), len(self.cloths) - 1]
        return d

    def bake(self, clip, *a, **kw):
        out = []
        for i, (m, grids) in enumerate(super().bake(clip, *a, **kw)):
            k = clip.pose(i).get("fire", (1.0,))[0]
            if grids and k != 1.0:
                grids = list(grids)
                for j in self.flames:
                    grids[j] = grids[j][:1] + (grids[j] - grids[j][:1]) * max(k, 0.01)
            out.append((m, grids))
        return out


def cracks(scale=20, width=0.0030, seed=0, keep=None):
    """Region of a net of cracks in space; `keep`: function (points) -> 0..1, where they are."""

    def fn(p):
        a, b = cells(p + 0.012 * noise(p, 30, seed)[:, None], scale, seed)
        m = step(b - a, width * 1.5, width * 0.6)
        return m if keep is None else m * keep(p)

    return fn


# ---- skull ----------------------------------------------------------------------------------


def skull(at, s=1.0, jaw=0.0, teeth=True, fierce=1.0):
    """(field, dark regions, [centres of the eyes]) of a skull: `at` = base of the skull, `s` = size (1 = head of a human,
    0.265 high), looks towards -Y. `jaw`: how far the mouth is open."""
    c = np.asarray(at, float)
    q = lambda x, y, z: c + np.array([x, y, z]) * s
    e = lambda x, y, z, a, b, d, turn=None: ell(q(x, y, z), np.array([a, b, d]) * s, turn)
    f = union([e(0, 0.026, 0.172, 0.080, 0.102, 0.090), e(0, -0.030, 0.140, 0.068, 0.070, 0.070)], 0.03 * s)
    f = f.u(e(0, -0.052, 0.078, 0.044, 0.044, 0.050), k=0.03 * s)
    dark = []
    for d in (1, -1):
        f = f.u(chain([q(d * 0.010, -0.104, 0.146), q(d * 0.036, -0.100, 0.160 + 0.006 * fierce), q(d * 0.070, -0.066, 0.158 + 0.006 * fierce)], np.array([0.013, 0.015, 0.010]) * s, n=4), k=0.016 * s)
        f = f.u(chain([q(d * 0.030, -0.092, 0.086), q(d * 0.062, -0.070, 0.092), q(d * 0.080, -0.018, 0.102)], np.array([0.014, 0.0145, 0.009]) * s, n=4), k=0.014 * s)
        f = f.cut(e(d * 0.092, -0.050, 0.128, 0.020, 0.045, 0.034), 0.02 * s)
        hole = e(d * 0.035, -0.104, 0.120, 0.0255, 0.046, 0.0215, (0, -d * 14 * fierce, d * 8))
        f = f.cut(hole, 0.007 * s)
        dark.append(hole.grow(0.003 * s))
    nose = cap(q(0, -0.104, 0.100), q(0, -0.104, 0.080), 0.005 * s, 0.013 * s)
    f = f.cut(nose, 0.005 * s)
    dark.append(nose.grow(0.002 * s))
    row = lambda z, y, h: box(q(0, y, z), np.array([0.066, 0.040, h]) * s, 0.012 * s).disp(lambda p: 0.0035 * s * np.cos((p[:, 0] - c[0]) / s * 470), 0.006)
    f = f.u(row(0.043, -0.074, 0.030), k=0.010 * s)
    m = 0.045 * jaw
    low = chain([q(0.064, -0.002, 0.078), q(0.060, -0.022, 0.026 - m * 0.4), q(0.036, -0.070, 0.004 - m), q(0, -0.090, 0.002 - m), q(-0.036, -0.070, 0.004 - m), q(-0.060, -0.022, 0.026 - m * 0.4), q(-0.064, -0.002, 0.078)],
                np.array([0.010, 0.014, 0.0165, 0.020, 0.0165, 0.014, 0.010]) * s, n=4)
    low = low.u(row(0.016 - m, -0.070, 0.020), k=0.010 * s)
    f = f.u(low, k=0.004 * s)
    slit = box(q(0, -0.080, 0.0275 - m * 0.5), np.array([0.075, 0.09, 0.005 + 1.6 * m]) * s, 0.002)
    if m:
        f = f.cut(slit, 0.003 * s)
    dark.append(slit.grow(0.001))
    f = f.disp(lambda p: 0.0018 * s * noise(p, 45 / s, 3, 2), 0.004)
    return f, union(dark), [q(0.034, -0.082, 0.121), q(-0.034, -0.082, 0.121)]


__all__ = ["Layer", "Stiff", "lay", "panel", "leaf", "edging", "euler", "let_go", "ragged", "moth", "frayed", "sleeve", "GREEN", "FIRE", "heat", "tongues", "Fire", "Burning", "cracks", "skull"]
