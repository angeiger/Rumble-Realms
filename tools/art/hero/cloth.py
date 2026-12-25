# SPDX-License-Identifier: GPL-3.0-or-later
"""Simulated cloth and hair, in plain numpy (position based dynamics on a grid).

A `Cloth` is a coarse grid of points. In the rest pose it hangs where it was modelled; `hold` says how strongly
each point follows the bones (1 = sewn on, 0 = free). `Locks` are many separate strands: hair, straps, feathers, tails.
The fine mesh that is rendered is interpolated from the grid, with pleats and a torn hem on top.
"""
import math

import numpy as np

from .sdf import F, curve, noise, spread

G = 13.0  #: gravity in units per second squared (2 units are a human)


class Cloth:
    def __init__(self, rest, hold, weights, closed=False, stiff=1.0, bend=0.25, air=1.0, damp=0.985, weight=1.0,
                 iterations=7, strands=False, collide=True, shape=0.0):
        """`rest` (nu, nv, 3): from the seam (u = 0) to the hem; `hold` (nu, nv) or (nu,); `weights` = (bones, weights)
        of the points; `closed`: v runs round the body (robes); `shape`: pull back into the modelled form (stiff hair)."""
        self.rest = np.asarray(rest, float)
        nu, nv, _ = self.rest.shape
        hold = np.asarray(hold, float)
        self.hold = np.repeat(hold[:, None], nv, 1) if hold.ndim == 1 else hold
        self.weights, self.closed, self.stiff, self.bend = weights, closed, stiff, bend
        self.air, self.damp, self.weight, self.iterations = air, damp, weight, iterations
        self.strands, self.collide, self.shape = strands, collide, shape
        if closed and nv % 2:
            raise ValueError("a closed cloth needs an even number of columns")
        self.inv = np.where(self.hold > 0.985, 0.0, 1.0)
        r = self.rest
        self.links = []

        def link(a, b, k):
            """a, b: index arrays (i, j) of the ends."""
            d = np.linalg.norm(r[a] - r[b], axis=-1)
            wa, wb = self.inv[a], self.inv[b]
            s = np.maximum(wa + wb, 1e-9)
            self.links.append((a, b, d, (wa / s * k)[..., None], (wb / s * k)[..., None]))

        I, J = np.meshgrid(np.arange(nu), np.arange(nv), indexing="ij")

        def along_u(gap, k):
            for start in range(2 * gap):
                i = np.array([x for x in range(start, nu - gap, 2 * gap)], int)
                if len(i):
                    link((I[i], J[i]), (I[i + gap], J[i]), k)

        def along_v(gap, k):
            n = nv if closed else nv - gap
            for start in range(2 * gap):
                j = np.array([x for x in range(start, n, 2 * gap)], int)
                if len(j):
                    link((I[:, j], J[:, j]), (I[:, j], (J[:, j] + gap) % nv), k)

        along_u(1, stiff)
        if bend:
            along_u(2, bend)
        if not strands:
            along_v(1, stiff)
            if bend:
                along_v(2, bend * 0.6)
            n = nv if closed else nv - 1
            for start in (0, 1):
                j = np.arange(start, n, 2)
                for si in (0, 1):
                    i = np.arange(si, nu - 1, 2)
                    if len(i) and len(j):
                        a, b = np.meshgrid(i, j, indexing="ij")
                        link((a, b), (a + 1, (b + 1) % nv), stiff * 0.35)
                        link((a + 1, b), (a, (b + 1) % nv), stiff * 0.35)
        # No thread gets longer than it is, however few iterations there are.
        seg = np.linalg.norm(np.diff(r, axis=0), axis=-1)
        first = np.array([max([i for i in range(nu) if self.inv[i, j] == 0], default=0) for j in range(nv)])
        self.first = first
        path = np.concatenate([np.zeros((1, nv)), np.cumsum(seg, 0)])
        self.reach = np.maximum(path - path[first, np.arange(nv)], 0) * 1.03
        self.x = self.v = None

    def goal(self, mats):
        """Places where the points would be if they were sewn to the bones."""
        return skin_points(self.rest.reshape(-1, 3), *self.weights, mats).reshape(self.rest.shape)

    def start(self, mats):
        self.x = self.goal(mats)
        self.v = np.zeros_like(self.x)

    def step(self, dt, mats, wind, caps):
        """One step. `wind`: function (points) -> velocity of the air; `caps`: posed capsules (a, b, ra, rb)."""
        goal = self.goal(mats)
        x0 = self.x
        free = self.inv[..., None]
        v = self.v * self.damp
        v = v + np.array([0, 0, -G * self.weight]) * dt * free
        if self.air:
            rel = wind(x0) - v
            if self.strands:
                v = v + rel * (1 - math.exp(-1.6 * self.air * dt)) * free
            else:
                n = self.normals(x0)
                push = np.einsum("ijk,ijk->ij", rel, n)[..., None] * n
                v = v + (push * (1 - math.exp(-5.0 * self.air * dt)) + rel * (1 - math.exp(-0.5 * self.air * dt))) * free
        x = x0 + v * dt
        pull = self.hold[..., None]
        x = x + (goal - x) * np.where(pull > 0.985, 1.0, 1 - (1 - np.clip(pull, 0, 0.98)) ** (dt * 120))
        if self.shape:
            x = x + (goal - x) * (self.shape * dt * 60) * free
        for it in range(self.iterations):
            for a, b, d, wa, wb in self.links:
                e = x[b] - x[a]
                n = np.sqrt(np.einsum("...k,...k->...", e, e)) + 1e-9
                c = e * ((n - d) / n)[..., None]
                x[a] += c * wa
                x[b] -= c * wb
            if self.collide and (it % 3 == 2 or it == self.iterations - 1):
                self._out(x, caps)
        base = x[self.first, np.arange(x.shape[1])][None]
        e = x - base
        n = np.sqrt(np.einsum("ijk,ijk->ij", e, e)) + 1e-9
        far = n > self.reach + 1e-6
        x = np.where((far & (self.inv > 0))[..., None], base + e * (self.reach / n)[..., None], x)
        self.v = (x - x0) / dt
        low = x[..., 2] < 0.012
        x[..., 2] = np.where(low, 0.012, x[..., 2])
        self.v[low] *= 0.35
        self.x = x

    def _out(self, x, caps):
        p = x.reshape(-1, 3)
        w = self.inv.reshape(-1)
        for c in caps:
            if len(c) == 2:  # (matrix, Solid)
                c[1].push(p, w, c[0])
                continue
            a, b, ra, rb = c
            d = b - a
            q = p - a
            t = np.clip(q @ d / (d @ d + 1e-12), 0, 1)
            e = q - t[:, None] * d
            n = np.sqrt(np.einsum("ij,ij->i", e, e)) + 1e-9
            r = ra + (rb - ra) * t
            hit = (n < r) & (w > 0)
            if hit.any():
                p[hit] += e[hit] * ((r[hit] - n[hit]) / n[hit])[:, None]
        np.maximum(p[:, 2], 0.012, out=p[:, 2])

    def normals(self, x):
        if self.closed:
            dv = np.roll(x, -1, 1) - np.roll(x, 1, 1)
        else:
            dv = np.gradient(x, axis=1) if x.shape[1] > 1 else np.zeros_like(x)
        n = np.cross(np.gradient(x, axis=0), dv)
        return n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)


class Solid:
    """A sculpted field as a table of distances, so that cloth can lie on armour. It moves with one bone."""

    def __init__(self, f, grow=0.012, res=0.018):
        self.lo = np.asarray(f.lo, float) - 0.06
        n = np.ceil((np.asarray(f.hi, float) + 0.06 - self.lo) / res).astype(int) + 1
        ax = [self.lo[a] + np.arange(n[a]) * res for a in range(3)]
        q = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3).astype(F)
        self.d = (np.concatenate([f(x) for x in np.array_split(q, max(1, len(q) // 100000))]) - grow).reshape(n).astype(F)
        self.g = np.stack(np.gradient(self.d, res), -1)
        self.g /= np.linalg.norm(self.g, axis=-1, keepdims=True) + 1e-6
        self.res, self.n = res, n

    def push(self, p, w, m):
        r = m[:3, :3]
        k = r[:, 0] @ r[:, 0]
        q = ((p - m[:3, 3]) @ r / k - self.lo) / self.res
        ok = np.where(((q >= 0) & (q < self.n - 1.01)).all(1) & (w > 0))[0]
        if not len(ok):
            return
        q = q[ok]
        i = q.astype(int)
        t = q - i
        d, g = np.zeros(len(ok)), np.zeros((len(ok), 3))
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    f = (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
                    d += f * self.d[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c]
                    g += f[:, None] * self.g[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c]
        hit = d < 0
        if hit.any():
            g = g[hit] / (np.linalg.norm(g[hit], axis=1, keepdims=True) + 1e-9)
            p[ok[hit]] -= (g * d[hit][:, None]) @ r.T


def skin_points(p, bones, w, mats):
    """Linear blend skinning: `mats` (n, 4, 4)."""
    p = np.asarray(p, float)
    out = np.zeros_like(p)
    for k in range(w.shape[1]):
        on = w[:, k] > 0
        if on.any():
            m = mats[bones[on, k]]
            out[on] += (np.einsum("nij,nj->ni", m[:, :3, :3], p[on]) + m[:, :3, 3]) * w[on, k][:, None]
    return out


# ---- fine meshes ----------------------------------------------------------------------------


def _basis(t, n, closed=False):
    """Catmull-Rom: indices (N, 4) and weights (N, 4) at the places `t` (0..1) of `n` points."""
    x = np.asarray(t, float) * (n if closed else n - 1)
    i = np.floor(x).astype(int)
    if not closed:
        i = np.clip(i, 0, n - 2)
    f = x - i
    w = np.stack([-0.5 * f + f * f - 0.5 * f ** 3, 1 - 2.5 * f * f + 1.5 * f ** 3,
                  0.5 * f + 2 * f * f - 1.5 * f ** 3, -0.5 * f * f + 0.5 * f ** 3], -1)
    idx = i[..., None] + np.arange(-1, 3)
    if closed:
        return idx % n, w
    # Beyond the ends the curve goes straight on.
    lo, hi = idx < 0, idx > n - 1
    w = w.copy()
    for col in range(4):
        a = lo[..., col]
        w[..., 1][a] += 2 * w[..., col][a]
        w[..., 2][a] -= w[..., col][a]
        w[..., col][a] = 0
        b = hi[..., col]
        w[..., 2][b] += 2 * w[..., col][b]
        w[..., 1][b] -= w[..., col][b]
        w[..., col][b] = 0
    return np.clip(idx, 0, n - 1), w


class Drape:
    """Fine mesh on a `Cloth`: `nu` x `nv` points, thickness, `pleats(u, v)` = offset along the normal, `hem(v)` =
    how far down the cloth goes at v (0..1, torn edges), `holes(u, v)` > 0 = missing."""

    def __init__(self, cloth, nu=48, nv=60, thick=0.012, pleats=None, hem=None, holes=None):
        self.cloth, self.thick = cloth, thick
        closed = cloth.closed
        u = np.linspace(0, 1, nu)
        v = np.arange(nv) / nv if closed else np.linspace(0, 1, nv)
        U, V = np.meshgrid(u, v, indexing="ij")
        if hem is not None:
            U = U * np.clip(hem(V), 0.05, 1)
        self.U, self.V, self.nu, self.nv = U, V, nu, nv
        cu, cv = cloth.rest.shape[:2]
        iu, wu = _basis(U, cu)
        iv, wv = _basis(V, cv, closed)
        self.idx = (iu[..., :, None] * cv + iv[..., None, :]).reshape(nu * nv, 16)
        self.w = (wu[..., :, None] * wv[..., None, :]).reshape(nu * nv, 16)
        self.off = None if pleats is None else np.asarray(pleats(U, V), float) * np.ones_like(U)
        k = nu * nv
        at = lambda i, j: i * nv + j % nv
        keep = lambda i, j: holes is None or holes(U[i, j % nv], V[i, j % nv]) <= 0
        faces, edge = [], {}
        cols = nv if closed else nv - 1
        for i in range(nu - 1):
            for j in range(cols):
                if keep(i, j) and keep(i + 1, j + 1):
                    q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
                    faces += [q, [x + k for x in reversed(q)]]
                    for a, b in zip(q, q[1:] + q[:1]):
                        if (b, a) in edge:
                            del edge[(b, a)]
                        else:
                            edge[(a, b)] = 1
        for a, b in edge:
            faces.append([b, a, a + k, b + k])
        self.faces = np.array(faces, int)
        #: per vertex: u, v and side (0 = outside, 1 = inside)
        self.uv = np.stack([np.tile(U.ravel(), 2), np.tile(V.ravel(), 2)], 1)
        self.side = np.repeat([0.0, 1.0], k)
        # Outside is what points away from the body, whichever way round the grid was built.
        p = np.einsum("nk,nkd->nd", self.w, cloth.rest.reshape(-1, 3)[self.idx]).reshape(nu, nv, 3)
        away = p[..., :2] / (np.linalg.norm(p[..., :2], axis=-1, keepdims=True) + 1e-6)
        if (self._normals(p)[..., :2] * away).sum(-1).mean() < -0.15:
            self.side = 1 - self.side

    def points(self, grid):
        p = np.einsum("nk,nkd->nd", self.w, grid.reshape(-1, 3)[self.idx]).reshape(self.nu, self.nv, 3)
        n = self._normals(p)
        if self.off is not None:
            p = p + n * self.off[..., None]
            n = self._normals(p)
        h = n * self.thick / 2
        return np.concatenate([(p + h).reshape(-1, 3), (p - h).reshape(-1, 3)])

    def _normals(self, p):
        dv = np.roll(p, -1, 1) - np.roll(p, 1, 1) if self.cloth.closed else np.gradient(p, axis=1)
        n = np.cross(np.gradient(p, axis=0), dv)
        return n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)


class Tubes:
    """Fine mesh on strands (`Cloth(strands=True)`): each a tapered, flattened tube. `radii`: along the strand, or a
    list with one entry per strand."""

    def __init__(self, cloth, radii, n=16, seg=7, flat=0.6, twist=0.0):
        self.cloth, self.n, self.seg, self.flat, self.twist = cloth, n, seg, flat, twist
        cu, cv = cloth.rest.shape[:2]
        many = hasattr(radii[0], "__len__")
        self.r = np.stack([spread(radii[j] if many else radii, n) for j in range(cv)], 1)  # (n, cv)
        self.iu, self.wu = _basis(np.linspace(0, 1, n), cu)
        faces = []
        for s in range(cv):
            o = s * n * seg
            for i in range(n - 1):
                for j in range(seg):
                    faces.append([o + i * seg + j, o + i * seg + (j + 1) % seg, o + (i + 1) * seg + (j + 1) % seg, o + (i + 1) * seg + j])
            for i, turn in ((0, 1), (n - 1, -1)):
                ring = [o + i * seg + j for j in range(seg)][::turn]
                for j in range(1, seg - 1):
                    faces.append([ring[0], ring[j + 1], ring[j], ring[0]])
        self.faces = np.array(faces, int)
        self.uv = np.stack([np.tile(np.repeat(np.linspace(0, 1, n), seg), cv), np.repeat(np.arange(cv) / max(1, cv - 1), n * seg)], 1)
        self.side = np.zeros(len(self.uv))

    def points(self, grid):
        p = np.einsum("nk,nksd->snd", self.wu, grid[self.iu])  # strand, along, xyz
        t = np.gradient(p, axis=1)
        t /= np.linalg.norm(t, axis=-1, keepdims=True) + 1e-9
        # One steady side vector per strand, so the tubes do not twist from picture to picture.
        ref = np.array([1.0, 0.15, 0.1])
        a = ref - t * (t @ ref)[..., None]
        a /= np.linalg.norm(a, axis=-1, keepdims=True) + 1e-9
        b = np.cross(t, a)
        ang = 2 * math.pi * np.arange(self.seg) / self.seg
        r = self.r.T[..., None, None]
        ring = a[:, :, None] * np.cos(ang)[None, None, :, None] + b[:, :, None] * (np.sin(ang)[None, None, :, None] * self.flat)
        return (p[:, :, None] + ring * r).reshape(-1, 3)


def pleats(count=7, depth=0.02, start=0.1, seed=0, wander=0.35):
    """Folds that grow towards the hem: function (u, v) for `Drape`."""

    def fn(u, v):
        w = noise(np.stack([v.ravel() * 3, u.ravel() * 1.2, np.zeros(u.size)], 1), 1.0, seed).reshape(u.shape)
        ph = 2 * math.pi * (count * v + w * wander)
        grow = np.clip((u - start) / (1 - start), 0, 1) ** 0.8
        return depth * grow * (np.sin(ph) + 0.35 * np.sin(2.3 * ph + 1.7))

    return fn


def torn(depth=0.16, teeth=9, seed=0, base=1.0):
    """Ragged hem: function of v for `Drape`."""

    def fn(v):
        q = np.stack([v.ravel() * teeth, np.zeros(v.size), np.zeros(v.size)], 1)
        a = np.abs(noise(q, 1.0, seed)).reshape(v.shape)
        b = np.abs(noise(q, 2.7, seed + 3)).reshape(v.shape)
        return base - depth * (0.75 * a * 1.6 + 0.45 * b)

    return fn


def holes(amount=0.3, scale=9, seed=0, start=0.45):
    """Moth holes in the lower part: function (u, v) for `Drape`."""

    def fn(u, v):
        n = float(noise(np.array([[u * scale, v * scale * 1.4, 3.3]]), 1.0, seed)[0])
        return 1.0 if n > 1.05 - amount - 0.5 * max(0, u - start) and u > start else 0.0

    return fn
