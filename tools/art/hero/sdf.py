# SPDX-License-Identifier: GPL-3.0-or-later
"""Sculpting with signed distance fields, in plain numpy.

A field `S` is a function points (N, 3) -> distance (negative inside) with a bounding box. Fields are
joined softly (`a.u(b, k)`), cut (`a.cut(b, k)`), intersected (`a.both(b, k)`), grown, hollowed and
displaced; `mesh()` turns them into a dense, even mesh. Units: a human is 2.0 high, looks towards -Y,
its right hand is at -X, up is +Z.
"""
import math

import numpy as np

F = np.float32


def rot(x=0.0, y=0.0, z=0.0):
    """Rotation matrix from degrees, applied in the order x, y, z."""
    a, b, c = (math.radians(v) for v in (x, y, z))
    rx = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    ry = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return (rz @ ry @ rx).astype(F)


def v3(*a):
    return np.array(a if len(a) > 1 else a[0], F)


def length(p):
    return np.sqrt(np.einsum("ij,ij->i", p, p))


def smin(a, b, k):
    """Soft minimum; `k` is the width of the blend."""
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(x, a, b):
    """Smooth step from 0 (x <= a) to 1 (x >= b); a > b turns it round."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class S:
    """A field with its bounding box."""

    def __init__(self, f, lo, hi):
        self.f, self.lo, self.hi = f, np.asarray(lo, F), np.asarray(hi, F)

    def __call__(self, p):
        return self.f(np.asarray(p, F))

    # ---- joining ----
    def u(self, *others, k=0.0):
        """Union; `k` > 0 melts the parts into each other."""
        r = self
        for o in others:
            r = S(lambda p, a=r.f, b=o.f: smin(a(p), b(p), k), np.minimum(r.lo, o.lo) - k * 0.25,
                  np.maximum(r.hi, o.hi) + k * 0.25)
        return r

    __or__ = u

    def cut(self, o, k=0.0):
        """Takes `o` away; `k` rounds the edge."""
        return S(lambda p: smax(self.f(p), -o.f(p), k), self.lo, self.hi)

    __sub__ = cut

    def both(self, o, k=0.0):
        lo, hi = np.maximum(self.lo, o.lo), np.minimum(self.hi, o.hi)
        return S(lambda p: smax(self.f(p), o.f(p), k), lo - 0.01, hi + 0.01)

    __and__ = both

    # ---- changing ----
    def grow(self, r):
        return S(lambda p: self.f(p) - r, self.lo - max(r, 0), self.hi + max(r, 0))

    def shell(self, t):
        """Only a skin of thickness `t`, centred on the surface."""
        return S(lambda p: np.abs(self.f(p)) - t / 2, self.lo - t, self.hi + t)

    def disp(self, fn, r=0.05):
        """Raises the surface by `fn(points)` (at most `r`)."""
        return S(lambda p: self.f(p) - fn(p), self.lo - r, self.hi + r)

    def mirror(self, k=0.0):
        """The field and its mirror image in X."""
        m = np.array([-1, 1, 1], F)
        lo, hi = self.lo * m, self.hi * m
        lo, hi = np.minimum(lo, hi), np.maximum(lo, hi)
        return S(lambda p: smin(self.f(p), self.f(p * m), k), np.minimum(lo, self.lo), np.maximum(hi, self.hi))

    def flip(self):
        """Only the mirror image in X."""
        m = np.array([-1, 1, 1], F)
        a, b = self.lo * m, self.hi * m
        return S(lambda p: self.f(p * m), np.minimum(a, b), np.maximum(a, b))

    def at(self, pos=(0, 0, 0), r=None, scale=1.0):
        """Moves (after turning by the matrix or degrees `r` and scaling)."""
        m = np.eye(3, dtype=F) if r is None else (r if isinstance(r, np.ndarray) else rot(*r))
        pos = v3(pos)
        c = np.array([[x, y, z] for x in (self.lo[0], self.hi[0]) for y in (self.lo[1], self.hi[1])
                      for z in (self.lo[2], self.hi[2])], F) * scale @ m.T + pos
        return S(lambda p: self.f((p - pos) @ m / scale) * scale, c.min(0), c.max(0))

    def warp(self, fn, pad=0.1):
        """Space is bent by `fn(points) -> points` before the field is read."""
        return S(lambda p: self.f(fn(p)), self.lo - pad, self.hi + pad)


# ---- shapes ---------------------------------------------------------------------------------


def ball(c, r):
    c = v3(c)
    return S(lambda p: length(p - c) - r, c - r, c + r)


def ell(c, r, turn=None):
    """Ellipsoid with the radii `r` = (x, y, z), turned by degrees `turn`."""
    r = v3(r)

    def f(p):
        a = length(p / r)
        b = length(p / (r * r))
        return np.where(a < 1e-4, -r.min(), a * (a - 1) / np.maximum(b, 1e-6))

    return S(f, -r, r).at(c, turn)


def cap(a, b, ra, rb=None):
    """Limb from `a` to `b` with round ends; the radius goes from `ra` to `rb`."""
    a, b = v3(a), v3(b)
    rb = ra if rb is None else rb
    d = b - a
    dd = float(d @ d) + 1e-12

    def f(p):
        q = p - a
        t = np.clip(q @ d / dd, 0, 1)
        return length(q - t[:, None] * d) - (ra + (rb - ra) * t)

    r = max(ra, rb)
    return S(f, np.minimum(a, b) - r, np.maximum(a, b) + r)


def curve(points, n=6):
    """Catmull-Rom curve through the points, `n` steps between two of them."""
    p = [np.asarray(q, float) for q in points]
    if len(p) == 2:
        return np.array([p[0] + (p[1] - p[0]) * i / n for i in range(n + 1)], F)
    p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1: i + 3]
        for j in range(n):
            t = j / n
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2])
    return np.array(out, F)


def spread(radii, n):
    """`radii` spread evenly over `n` places."""
    radii = np.atleast_1d(np.asarray(radii, float))
    return np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(radii)), radii).astype(F)


def chain(points, radii, k=0.0, n=5):
    """Bent limb, horn, root or rope along a curve; `radii` are spread along it."""
    c = curve(points, n) if n > 1 else np.asarray(points, F)
    r = spread(radii, len(c))

    def f(p):
        d = np.full(len(p), 9.0, F)
        for i in range(len(c) - 1):
            a, ab = c[i], c[i + 1] - c[i]
            q = p - a
            t = np.clip(q @ ab / (float(ab @ ab) + 1e-12), 0, 1)
            e = length(q - t[:, None] * ab) - (r[i] + (r[i + 1] - r[i]) * t)
            d = smin(d, e, k)
        return d

    m = float(r.max()) + k
    return S(f, c.min(0) - m, c.max(0) + m)


def box(c, size, r=0.01, turn=None):
    """Box with the full side lengths `size` and edges rounded by `r`."""
    h = v3(size) / 2
    r = min(r, float(h.min()) * 0.99)

    def f(p):
        q = np.abs(p) - (h - r)
        return length(np.maximum(q, 0)) + np.minimum(q.max(1), 0) - r

    return S(f, -h, h).at(c, turn)


def cyl(a, b, r, edge=0.01):
    """Cylinder from `a` to `b` with the radius `r` and rounded rims."""
    a, b = v3(a), v3(b)
    d = b - a
    n = float(np.linalg.norm(d))
    d = d / n

    def f(p):
        q = p - a
        t = q @ d
        x = length(q - t[:, None] * d) - (r - edge)
        y = np.abs(t - n / 2) - (n / 2 - edge)
        return np.minimum(np.maximum(x, y), 0) + np.sqrt(np.maximum(x, 0) ** 2 + np.maximum(y, 0) ** 2) - edge

    return S(f, np.minimum(a, b) - r, np.maximum(a, b) + r)


def torus(c, R, r, turn=None, squash=1.0):
    """Ring in the XY plane; `squash` scales its Y radius."""
    k = np.array([1, 1 / squash, 1], F)

    def f(p):
        q = p * k
        x = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2) - R
        return (np.sqrt(x * x + q[:, 2] ** 2) - r) * min(1.0, squash)

    e = v3(R + r, (R + r) * squash, r)
    return S(f, -e, e).at(c, turn)


def _poly(q, pts):
    """Signed distance of 2D points to a closed polygon."""
    pts = np.asarray(pts, F)
    d = np.full(len(q), 1e9, F)
    s = np.ones(len(q), F)
    for i in range(len(pts)):
        a, b = pts[i], pts[i - 1]
        e = b - a
        w = q - a
        t = np.clip(w @ e / (float(e @ e) + 1e-12), 0, 1)
        g = w - t[:, None] * e
        d = np.minimum(d, g[:, 0] ** 2 + g[:, 1] ** 2)
        c1, c2 = q[:, 1] >= a[1], q[:, 1] < b[1]
        c3 = e[0] * w[:, 1] > e[1] * w[:, 0]
        flip = (c1 & c2 & c3) | (~c1 & ~c2 & ~c3)
        s = np.where(flip, -s, s)
    return s * np.sqrt(d)


def prism(pts, thick, r=0.01, pos=(0, 0, 0), turn=None, wedge=0.0):
    """Flat piece: 2D outline [(x, z), ...] in the XZ plane, `thick` deep in Y, edges rounded by `r`.
    `wedge` > 0 makes it thinner towards the outline over that distance: blades, axe heads, leaves."""
    pts = np.asarray(pts, F)

    def f(p):
        d = _poly(p[:, [0, 2]], pts) + r
        h = thick / 2 if not wedge else thick / 2 * np.clip(0.12 + -d / wedge, 0.12, 1)
        w = np.abs(p[:, 1]) - (h - (0 if wedge else r))
        rr = 0.0 if wedge else r
        out = np.minimum(np.maximum(d, w), 0) + np.sqrt(np.maximum(d, 0) ** 2 + np.maximum(w, 0) ** 2) - rr
        return out * (0.8 if wedge else 1)

    lo = v3(pts[:, 0].min(), -thick / 2, pts[:, 1].min())
    hi = v3(pts[:, 0].max(), thick / 2, pts[:, 1].max())
    return S(f, lo, hi).at(pos, turn)


def lathe(profile, pos=(0, 0, 0), turn=None, r=0.0, squash=1.0):
    """Turned piece: closed outline [(radius, z), ...] around Z. `squash` scales its Y radius."""
    pts = np.asarray(profile, F)
    k = np.array([1, 1 / squash, 1], F)

    def f(p):
        q = p * k
        return (_poly(np.stack([np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2), q[:, 2]], 1), pts) - r) * min(1.0, squash)

    m = float(pts[:, 0].max()) + r
    return S(f, (-m, -m * squash, pts[:, 1].min() - r), (m, m * squash, pts[:, 1].max() + r)).at(pos, turn)


def half(n, d, big=3.0):
    """Half space: everything with n . p < d."""
    n = v3(n)
    n = n / np.linalg.norm(n)
    return S(lambda p: p @ n - d, (-big,) * 3, (big,) * 3)


def slab(n, a, b):
    """Everything with a < n . p < b."""
    n = v3(n)
    n = n / np.linalg.norm(n)
    return S(lambda p: np.abs(p @ n - (a + b) / 2) - (b - a) / 2, (-3,) * 3, (3,) * 3)


def field(fn, lo=(-3,) * 3, hi=(3,) * 3):
    """Any function of the points as a field (for regions: negative inside)."""
    return S(fn, lo, hi)


def union(parts, k=0.0):
    parts = list(parts)
    return parts[0].u(*parts[1:], k=k)


# ---- noise ----------------------------------------------------------------------------------


def _hash(i, j, k, seed):
    n = (i * 374761393 + j * 668265263 + k * 1274126177 + seed * 974711) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1103515245) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF).astype(F) / 32767.5 - 1


def noise(p, scale=1.0, seed=0, octaves=1):
    """Smooth value noise in about -1..1; `scale` = spots per unit."""
    p = np.asarray(p, F) * scale
    out, amp, total = np.zeros(len(p), F), 1.0, 0.0
    for o in range(octaves):
        q = np.floor(p)
        w = p - q
        w = w * w * (3 - 2 * w)
        i, j, k = (q[:, a].astype(np.int64) for a in range(3))
        c = lambda a, b, d: _hash(i + a, j + b, k + d, seed + o)
        x, y, z = w[:, 0], w[:, 1], w[:, 2]
        lo = (c(0, 0, 0) * (1 - x) + c(1, 0, 0) * x) * (1 - y) + (c(0, 1, 0) * (1 - x) + c(1, 1, 0) * x) * y
        hi = (c(0, 0, 1) * (1 - x) + c(1, 0, 1) * x) * (1 - y) + (c(0, 1, 1) * (1 - x) + c(1, 1, 1) * x) * y
        out += (lo * (1 - z) + hi * z) * amp
        total += amp
        amp *= 0.5
        p = p * 2.03 + 7.7
    return out / total


def cells(p, scale=1.0, seed=0):
    """Distance to the nearest and second nearest of scattered points (cracks, scales, stones)."""
    p = np.asarray(p, F) * scale
    q = np.floor(p)
    a, b = np.full(len(p), 9.0, F), np.full(len(p), 9.0, F)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for k in (-1, 0, 1):
                c = q + np.array([i, j, k], F)
                n = [c[:, m].astype(np.int64) for m in range(3)]
                o = np.stack([_hash(*n, seed + s) * 0.45 + 0.5 for s in (0, 31, 67)], 1)
                d = length(c + o - p)
                b = np.where(d < a, a, np.minimum(b, d))
                a = np.minimum(a, d)
    return a / scale, b / scale


# ---- mesh -----------------------------------------------------------------------------------


def gradient(f, p, e=0.002):
    g = np.stack([f(p + np.array(d, F) * e) - f(p - np.array(d, F) * e)
                  for d in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], 1)
    return g / (length(g)[:, None] + 1e-9)


def mesh(s, res=0.012, pad=None, snap=2, block=8):
    """Even quad mesh of a field (surface nets): (vertices, faces, normals). `res` is the edge length."""
    pad = 2.5 * res if pad is None else pad
    lo = np.asarray(s.lo, float) - pad
    n = np.maximum(np.ceil((np.asarray(s.hi, float) + pad - lo) / res).astype(int) + 1, 3)
    n = (np.ceil((n - 1) / block) * block).astype(int) + 1
    # Coarse pass: only blocks near the surface are sampled finely.
    m = (n - 1) // block
    axes = [lo[a] + (np.arange(m[a]) + 0.5) * res * block for a in range(3)]
    c = np.stack(np.meshgrid(*axes, indexing="ij"), -1).reshape(-1, 3).astype(F)
    d = np.concatenate([s(q) for q in np.array_split(c, max(1, len(c) // 200000))])
    near = np.abs(d) < res * block * 1.45
    g = np.repeat(np.repeat(np.repeat(np.sign(d).reshape(m), block, 0), block, 1), block, 2).astype(F)
    vol = np.ones(n, F)
    vol[:-1, :-1, :-1] = g
    b = np.stack(np.unravel_index(np.where(near)[0], m), 1)
    o = np.stack(np.meshgrid(*[np.arange(block + 1)] * 3, indexing="ij"), -1).reshape(-1, 3)
    for part in np.array_split(b, max(1, len(b) // 400)):
        ijk = (part[:, None] * block + o[None]).reshape(-1, 3)
        vol[ijk[:, 0], ijk[:, 1], ijk[:, 2]] = s((lo + ijk * res).astype(F))
    return _nets(s, vol, lo, res, snap)


def _nets(s, vol, lo, res, snap):
    inside = vol < 0
    k = [slice(None, -1), slice(1, None)]
    corner = np.zeros([x - 1 for x in vol.shape], np.int8)
    for a in k:
        for b in k:
            for c in k:
                corner += inside[a, b, c]
    cell = np.stack(np.where((corner > 0) & (corner < 8)), 1)
    index = np.full(corner.shape, -1, np.int64)
    index[cell[:, 0], cell[:, 1], cell[:, 2]] = np.arange(len(cell))
    # A vertex per cell: the mean of the places where the surface crosses its edges.
    pos, cnt = np.zeros((len(cell), 3)), np.zeros(len(cell))
    corners = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    val = {q: vol[cell[:, 0] + q[0], cell[:, 1] + q[1], cell[:, 2] + q[2]] for q in corners}
    for q in corners:
        for ax in range(3):
            if q[ax] == 0:
                r = tuple(1 if i == ax else q[i] for i in range(3))
                x, y = val[q], val[r]
                hit = (x < 0) != (y < 0)
                t = np.where(hit, x / np.where(hit, x - y, 1), 0)
                e = np.array(q, float)[None] + np.eye(3)[ax][None] * t[:, None]
                pos[hit] += e[hit]
                cnt += hit
    verts = (lo + (cell + pos / cnt[:, None]) * res).astype(F)
    faces = []
    for ax in range(3):
        a, b = [slice(None)] * 3, [slice(None)] * 3
        a[ax], b[ax] = slice(None, -1), slice(1, None)
        x, y = inside[tuple(a)], inside[tuple(b)]
        e = np.stack(np.where(x != y), 1)
        o1, o2 = [i for i in range(3) if i != ax]
        ok = (e[:, o1] > 0) & (e[:, o2] > 0) & (e[:, o1] < vol.shape[o1] - 1) & (e[:, o2] < vol.shape[o2] - 1)
        e = e[ok]
        up = x[e[:, 0], e[:, 1], e[:, 2]]
        q = []
        for da, db in ((0, 0), (1, 0), (1, 1), (0, 1)):
            i = e.copy()
            i[:, o1] -= da
            i[:, o2] -= db
            q.append(index[i[:, 0], i[:, 1], i[:, 2]])
        q = np.stack(q, 1)
        turn = up if ax != 1 else ~up
        q[~turn] = q[~turn][:, ::-1]
        faces.append(q)
    faces = np.concatenate(faces) if faces else np.zeros((0, 4), int)
    faces = faces[(faces >= 0).all(1)]
    for _ in range(snap):
        d = s(verts)
        verts = verts - gradient(s, verts, res * 0.35) * np.clip(d, -res, res)[:, None] * 0.8
    return verts, faces, gradient(s, verts, res * 0.5)
