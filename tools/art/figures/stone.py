# SPDX-License-Identifier: GPL-3.0-or-later
"""Living rock for the golems: broken boulders in layers, glowing cracks and runes, crystals, hanging chains, and a rig
whose stones can fall apart. The light sits on bones of its own, so that it can go out."""
import math

import numpy as np

from figures.whelp import carve
from hero import sdf as D
from hero.cloth import _basis, torn
from hero.figure import Figure
from hero.motion import TAU, smooth
from hero.rig import Human, mat, put, rot, unit
from hero.sdf import F, S, box, cells, chain, curve, gradient, length, noise, smax, step

STONE, STONE_DARK, STONE_PALE, CARVED = "#77736d:stone", "#55535a:stone", "#8f8a80:stone", "#b0a68e:stone"
IRON, MOSS = "#43414a:worn", "#64752c:fur"
GLOW, CORE = "team:glow:2.0", "team_light:glow:1.2"


# ---- shapes ---------------------------------------------------------------------------------


def melt(parts, k=0.0, near=0.13):
    """Union in which every part is only read within `near` of its box: fast, and still exact enough for deep reliefs."""
    parts = list(parts)

    def f(p):
        out = np.full(len(p), 9.0, F)
        for o in parts:
            e = length(np.maximum(np.maximum(o.lo - p, p - o.hi), 0))
            on = np.where(e < near)[0]
            if len(on):
                e[on] = o.f(p[on])
            out = D.smin(out, e, k)
        return out

    return S(f, np.min([o.lo for o in parts], 0) - k * 0.25, np.max([o.hi for o in parts], 0) + k * 0.25)


def boulder(c, r, seed=0, n=15, turn=None, flat=0.24, point=1.09):
    """Broken rock: an ellipsoid with the radii `r`, struck into about `n` flat faces. `point`: how far its corners may
    stand out."""
    rnd = np.random.RandomState(seed)
    i = np.arange(n) + 0.5
    z = 1 - 2 * i / n
    a = i * 2.399963 + rnd.uniform(0, TAU)
    q = np.sqrt(1 - z * z)
    m = np.stack([np.cos(a) * q, np.sin(a) * q, z], 1) + rnd.normal(size=(n, 3)) * 0.16
    m = m @ rot(*rnd.uniform(0, 360, 3)).T
    m = (m / np.linalg.norm(m, axis=1, keepdims=True)).astype(F)
    r = np.asarray(r, F)
    d = (np.linalg.norm(m * r, axis=1) * (1 - flat * rnd.uniform(0, 1, n))).astype(F)
    # Points that stand out far are broken off.
    return S(lambda p: np.maximum((p @ m.T - d).max(1), (length(p / r) - point) * float(r.min())), -r * (point + 0.01), r * (point + 0.01)).at(c, turn)


def crystal(at, to, r, seed=0, sides=6):
    """Six-sided crystal from `at` to its tip `to`, a little irregular."""
    rnd = np.random.RandomState(seed)
    at, to = np.asarray(at, float), np.asarray(to, float)
    d = unit(to - at)
    n = float(np.linalg.norm(to - at))
    x = unit(np.cross(d, (0.31, 0.2, 0.93)))
    y = np.cross(d, x)
    N, off = [], []
    for i in range(sides):
        a = TAU * (i + rnd.uniform(-0.18, 0.18)) / sides + seed
        o = x * math.cos(a) + y * math.sin(a)
        k = r * rnd.uniform(0.82, 1.05)
        N.append(unit(o + d * 0.05)), off.append(k)          # shaft, a little thicker below
        s = rnd.uniform(0.35, 0.75)
        t = unit(o + d * s)                                   # faces of the point, not all of the same slope
        N.append(t), off.append(float(t @ d) * n * rnd.uniform(0.93, 1.0))
    N.append(-d), off.append(r * 0.4)
    N, off = np.array(N, F), np.array(off, F)
    f = lambda p: ((p - at.astype(F)) @ N.T - off).max(1)
    e = r * 1.3
    return S(f, np.minimum(at, to) - e, np.maximum(at, to) + e)


def layers(seed=0, h=0.165, lift=0.024, tilt=(8, -6), rough=0.006, chips=0.032):
    """Relief of layered rock for `carve`: ledges of thickness `h`, gaps between them, chipped places, grain."""
    n = (rot(*tilt, 0) @ np.array([0, 0, 1.0], F)).astype(F)

    def f(p):
        t = (p @ n + 0.045 * noise(p, 2.3, seed)) / h + 50
        i = np.floor(t)
        x = t - i
        z = np.zeros(len(p), np.int64)
        out = lift * D._hash(i.astype(np.int64), z, z, seed) - lift * 0.9 * step(np.minimum(x, 1 - x), 0.075, 0.02)
        c = noise(p, 4.6, seed + 11, 2)
        out = out - chips * step(c, 0.30, 0.36) * (0.6 + 0.4 * noise(p, 13, seed + 2))
        return out + rough * noise(p, 13, seed + 4, 3)

    return f


class Cracks:
    """Net of jagged cracks inside the balls `blobs` = [(centre, radius)]: negative inside, a region."""

    def __init__(self, blobs, scale=3.2, w=0.026, seed=0):
        self.blobs, self.scale, self.w, self.seed = [(np.asarray(c, F), r) for c, r in blobs], scale, w, seed

    def __call__(self, p):
        out = np.full(len(p), 1.0, F)
        far = np.min([length(p - c) - r for c, r in self.blobs], 0) + 0.05 * noise(p, 6, self.seed)
        near = np.where(far < 0.03)[0]
        if len(near):
            q = p[near]
            j = np.stack([noise(q, 8, self.seed + s) for s in (1, 2, 3)], 1) * 0.045
            a, b = cells(q + j, self.scale, self.seed)
            out[near] = np.maximum((b - a) - self.w * (0.45 + 0.75 * step(far[near], 0.0, -0.18)), far[near])
        return out


#: angular signs, drawn in a square of -1..1
RUNES = [
    [[(-0.65, 1), (0.65, 1), (-0.65, -1), (0.65, -1), (-0.65, 1)]],
    [[(0, -1), (0, 1)], [(-0.7, 0.45), (0, 1), (0.7, 0.45)], [(-0.7, -0.25), (0, 0.3), (0.7, -0.25)]],
    [[(0, -1), (0, 1)], [(-0.75, 0.95), (-0.75, 0.25), (0, -0.35), (0.75, 0.25), (0.75, 0.95)]],
    [[(-0.7, 0), (0, 1), (0.7, 0), (0, -1), (-0.7, 0)], [(0, 0.2), (0, -0.2)]],
    [[(0.45, 1), (-0.5, 0.1), (0.5, -0.1), (-0.45, -1)], [(-0.7, 0.85), (-0.68, 0.8)], [(0.7, -0.85), (0.68, -0.8)]],
    [[(-0.85, -0.75), (0.85, -0.75), (0, 0.95), (-0.85, -0.75)], [(0, -0.3), (0, 0.0)]],
]


class Rune:
    """Sign engraved at `at` in a face that looks to `normal`; `size` half its height, `w` half the width of a stroke."""

    def __init__(self, strokes, at, normal, size=0.12, w=0.017, up=(0, 0, 1), deep=0.14, ring=0.0):
        self.s = RUNES[strokes] if isinstance(strokes, int) else strokes
        n = unit(normal)
        x = unit(np.cross(up, n))
        self.at, self.n, self.x, self.y = (np.asarray(v, F) for v in (at, n, x, np.cross(n, x)))
        self.size, self.w, self.deep, self.ring = size, w, deep, ring

    def __call__(self, p):
        q = p - self.at
        u = np.stack([q @ self.x, q @ self.y], 1) / self.size
        d = np.full(len(p), 9.0, F)
        for line in self.s:
            for a, b in zip(line, line[1:]):
                a, e = np.array(a, F), np.array(b, F) - np.array(a, F)
                r = u - a
                t = np.clip(r @ e / float(e @ e), 0, 1)
                d = np.minimum(d, length(r - t[:, None] * e))
        if self.ring:
            d = np.minimum(d, np.abs(length(u) - self.ring))
        return np.maximum(d * self.size - self.w, np.abs(q @ self.n) - self.deep)


def ring(base, a, b, z, half, R, thick=0.026, squash=1.0):
    """Iron band around a stone, across the axis a-b at the way `z`; at most `R` wide, so that corners stick out of it."""
    a, b = np.asarray(a, F), np.asarray(b, F)
    d = (b - a) / np.linalg.norm(b - a)

    def f(p):
        q = p - a
        t = q @ d
        e = q - t[:, None] * d
        w = np.sqrt(e[:, 0] ** 2 + (e[:, 1] / squash) ** 2 + e[:, 2] ** 2) - R
        return smax(smax(base(p) - thick, w, 0.03), np.abs(t - z) - half, 0.008)

    return S(f, base.lo - 0.03, base.hi + 0.03)


def any_of(regions):
    return lambda p: np.min([r(p) for r in regions], 0)


# ---- the rig --------------------------------------------------------------------------------


class Stones(Human):
    """Human joints for a creature of rock. `light[bone]` = centre of the glow of a stone, `hull[bone]` = points of its
    outline, `fall[bone]` = (picture of the start, pictures of the fall, (x, y) of the place, degrees, height above ground)."""

    GRIP = (0.20, 0.0)

    def __init__(self):
        super().__init__()
        self.light, self.hull, self.fall = {}, {}, {}
        self.burst = 0.0  # how high the stones fly up when they break apart

    def plain(self):
        return self

    def solve(self, pose):
        m = super().solve(pose)
        t = pose.get("dead", (-1.0,))[0]
        if t > 0:
            for b, (t0, long, at, turn, up) in self.fall.items():
                if t > t0:
                    m[b] = self.falling(m[b], b, (t - t0) / long, long, at, turn, up)
        g = pose.get("glow", (1.0,))[0]
        for b, c in self.light.items():
            m[f"{b}_g"] = m[b] @ mat(np.eye(3) * g, np.asarray(c, float) * (1 - g))
        return m

    def falling(self, m, b, s, long, at, turn, up):
        c = np.asarray(self.hull[b]).mean(0)
        r0, r1 = m[:3, :3], rot(*turn).astype(float)
        a = put(m, c)
        z1 = up - ((np.asarray(self.hull[b]) - c) @ r1.T)[:, 2].min()
        k = min(1.0, s)
        r = r0 @ power(r0.T @ r1, smooth(k) * 0.35 + k * 0.65)
        way = 1 - (1 - k) ** 1.6
        q = np.array([a[0] + (at[0] - a[0]) * way, a[1] + (at[1] - a[1]) * way, a[2] + (z1 - a[2]) * k * k + self.burst * 4 * k * (1 - k)])
        hop = (s - 1) * long / 1.7                            # one short hop after the impact
        if 0 < hop < 1:
            q[2] += min(0.09, 0.07 * max(0.0, a[2] - z1)) * 4 * hop * (1 - hop)
        return mat(r, q - r @ c)


def power(r, k):
    """The share `k` of a turn."""
    a = math.acos(max(-1.0, min(1.0, (np.trace(r) - 1) / 2)))
    if a < 1e-5:
        return np.eye(3)
    w = np.array([r[2, 1] - r[1, 2], r[0, 2] - r[2, 0], r[1, 0] - r[0, 1]])
    n = np.linalg.norm(w)
    w = w / n if n > 1e-6 else np.array([1.0, 0, 0])
    K = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]])
    return np.eye(3) + math.sin(a * k) * K + (1 - math.cos(a * k)) * K @ K


# ---- the figure -----------------------------------------------------------------------------


class Rocky(Figure):
    """Figure of stones: every stone is bound to one bone."""

    def outline(self, bone, part):
        """Remembers the outline of the parts of a bone, so that the stone lies on the ground when it has fallen."""
        i = np.arange(60) + 0.5
        z, a = 1 - 2 * i / 60, i * 2.399963
        d = np.stack([np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z], 1)
        whole(part)
        v = part.v[np.unique(part.f)]
        pts = v[np.unique((v @ d.T.astype(F)).argmax(0))]
        old = self.rig.hull.get(bone)
        self.rig.hull[bone] = pts if old is None else np.concatenate([old, pts])
        return part

    def on(self, bone, field, paint, **kw):
        return self.outline(bone, self.add(field, paint, bone=bone, **kw))

    def stone(self, bone, base, seed=0, paint=STONE, glow=(), relief=None, moss=0.0, res=0.0115, deep=0.030, over=(), edge=1.25, wash=0.85, r=0.06, **kw):
        """A stone with layers and with cracks or runes `glow` that shine in team colour."""
        rock = carve(base, layers(seed) if relief is None else relief, r) if relief is not False else base
        lay = [(lambda p: step(noise(p, 2.6, seed + 20, 2), 0.05, 0.4), STONE_DARK, 0.55), (lambda p: step(noise(p, 3.4, seed + 27, 2), 0.18, 0.5), STONE_PALE, 0.6), *over]
        if moss:
            def green(p):
                up = gradient(base, p, 0.02)[:, 2]
                return step(up + 0.75 * noise(p, 5, seed + 31, 3), 1.18 - moss, 1.40 - moss)
            lay.append((green, MOSS, 0.9))
        if glow:
            g = any_of(glow)
            body = carve(rock, lambda p: -deep * step(g(p), 0.008, -0.006), r)
            lay.append((lambda p: step(g(p), 0.030, 0.0), "team_dark:stone", 0.55))
            lay.append((lambda p: step(g(p), 0.004, -0.004), "#17151a:stone", 0.8))
        else:
            body = rock
        self.on(bone, body, paint, res=res, ao=base, over=lay, edge=edge, wash=wash, **kw)
        if not glow:
            return
        # The light: a skin inside the cracks, a little below the surface.
        def f(p):
            d = np.abs(rock(p) + deep * 0.50 + 0.018) - 0.018
            near = np.where(d < 0.03)[0]
            if len(near):
                d[near] = np.maximum(d[near], g(p[near]) - 0.002)
            return d
        name = f"{bone}_g"
        if name not in self.rig.bones:
            self.rig.bone(name, bone, self.rig.at(bone))
            self.rig.light[bone] = tuple((base.lo + base.hi) / 2)
        self.add(S(f, rock.lo, rock.hi), GLOW, bone=name, res=res * 0.95, over=[(lambda p: step(g(p), -0.004, -0.015), CORE, 0.6)])

    def crystals(self, bone, items, res=0.0095, power_=0.45):
        """`items` = [(foot, tip, radius)]. Clear at the tip, dark at the foot."""
        for i, (a, b, r) in enumerate(items):
            f = crystal(a, b, r, i + 3)
            a, b = np.asarray(a, F), np.asarray(b, F)
            t = lambda p, a=a, b=b: (p - a) @ (b - a) / float((b - a) @ (b - a))
            self.on(bone, f, f"team:gem:{power_}", res=res, edge=1.5, wash=0.4,
                    over=[(lambda p, t=t: step(t(p), 0.40, 0.0), "team_dark:gem", 0.85), (lambda p, t=t: step(t(p) + 0.12 * noise(p, 9), 0.62, 1.05), "team_light:gem:0.5", 0.8)])

    def chains(self, hang, link=0.075, thick=0.0125, n=6, paint=IRON, weights=None, hold=(1, 0.2, 0, 0, 0, 0)):
        """Loose chains: `hang` = [(place, bone)], each with `n` links."""
        nu = len(hold)
        L = link * 0.78 * n
        g = np.zeros((nu, len(hang), 3))
        for j, (p, _) in enumerate(hang):
            g[:, j] = np.asarray(p, float) - np.linspace(0, L, nu)[:, None] * np.array([0, 0, 1.0])
        at = np.tile([self.rig.order.index(b) for _, b in hang], nu)
        b, w = np.zeros((len(at), 4), int) + at[:, None], np.zeros((len(at), 4), F)
        w[:, 0] = 1
        from hero.cloth import Cloth

        c = Cloth(g, hold, (b, w), strands=True, bend=0.3, air=0.15)
        return self._cloth(Links(c, n, link, thick), paint, None, [], 1.4, 1.0, 0, None, 1.0)


class Links:
    """Fine mesh of chain links on strands."""

    RING, SEG = 12, 6

    def __init__(self, cloth, n, link, thick):
        self.cloth, self.n = cloth, n
        cu, self.count = cloth.rest.shape[:2]
        t = (np.arange(n) + 0.5) / n
        self.i0, self.w0 = _basis(np.clip(t - 0.35 / n, 0, 1), cu)
        self.i1, self.w1 = _basis(np.clip(t + 0.35 / n, 0, 1), cu)
        a = TAU * np.arange(self.RING) / self.RING
        half, wide = link * 0.5 - thick, link * 0.32
        mid = np.stack([np.cos(a) * (half - wide) * 0 + np.sign(np.cos(a)) * (half - wide) * (np.abs(np.cos(a)) > 0.2) + np.cos(a) * wide, np.sin(a) * wide], 1)
        out = np.stack([np.cos(a), np.sin(a)], 1)
        s = TAU * np.arange(self.SEG) / self.SEG
        self.local = np.stack([(mid[:, None] + out[:, None] * np.cos(s)[None, :, None] * thick)[..., 0], (mid[:, None] + out[:, None] * np.cos(s)[None, :, None] * thick)[..., 1],
                               np.tile(np.sin(s) * thick, (self.RING, 1))], -1).reshape(-1, 3)
        k = self.RING * self.SEG
        f = []
        for i in range(self.RING):
            for j in range(self.SEG):
                q = lambda x, y: (x % self.RING) * self.SEG + y % self.SEG
                f.append([q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)])
        f = np.array(f)
        self.faces = np.concatenate([f + k * m for m in range(n * self.count)])
        self.uv = np.stack([np.tile(np.repeat(t, k), self.count), np.repeat(np.arange(self.count) / max(1, self.count - 1), n * k)], 1)
        self.side = np.zeros(len(self.uv))

    def points(self, grid):
        a, b = (np.einsum("nk,nksd->snd", w, grid[i]) for i, w in ((self.i0, self.w0), (self.i1, self.w1)))
        c, d = (a + b) / 2, b - a
        d /= np.linalg.norm(d, axis=-1, keepdims=True) + 1e-9
        ref = np.array([0.9, 0.4, 0.15])
        x = ref - d * (d @ ref)[..., None]
        x /= np.linalg.norm(x, axis=-1, keepdims=True) + 1e-9
        y = np.cross(d, x)
        odd = (np.arange(self.n) % 2 == 1)[None, :, None]
        x, y = np.where(odd, y, x), np.where(odd, -x, y)
        l = self.local
        return (c[:, :, None] + d[:, :, None] * l[None, None, :, 0:1] + x[:, :, None] * l[None, None, :, 1:2] + y[:, :, None] * l[None, None, :, 2:3]).reshape(-1, 3)


def whole(part, least=0.04):
    """Takes away chips that float beside a stone: everything smaller than the share `least` of its largest piece."""
    q = part.f
    e = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]]])
    label = np.arange(len(part.v))
    while True:
        low = np.minimum(label[e[:, 0]], label[e[:, 1]])
        new = label.copy()
        np.minimum.at(new, e[:, 0], low)
        np.minimum.at(new, e[:, 1], low)
        new = new[new]
        if (new == label).all():
            break
        label = new
    n = np.bincount(label[q[:, 0]], minlength=len(label))
    part.f = q[n[label[q[:, 0]]] >= least * n.max()]


def ragged(depth, teeth, seed):
    """Torn hem without long threads at its two ends."""
    return lambda v: torn(depth, teeth, seed)(v) - depth * 0.8 * step(np.abs(2 * v - 1), 0.80, 1.0)


def one_bone(rig, name):
    def fn(v):
        b, w = np.zeros((len(v), 4), int) + rig.order.index(name), np.zeros((len(v), 4), F)
        w[:, 0] = 1
        return b, w
    return fn


def sheet(top, down, width, out=(0, 0, 0), nu=11, nv=7, bow=0.0, taper=1.0):
    """Grid of a hanging cloth: `top` = middle of its upper edge, `down` = vector to the hem, `width` = vector across."""
    top, down, width, out = (np.asarray(v, float) for v in (top, down, width, out))
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(-0.5, 0.5, nv), indexing="ij")
    return top + down * u[..., None] + width * (v * (1 + (taper - 1) * u))[..., None] + out * (1 - (2 * v[..., None]) ** 2) * bow


__all__ = ["Rocky", "Stones", "Cracks", "Rune", "RUNES", "ring", "boulder", "crystal", "layers", "melt", "carve", "one_bone", "ragged", "sheet", "box", "chain", "curve", "smax",
           "STONE", "STONE_DARK", "STONE_PALE", "CARVED", "IRON", "MOSS", "GLOW", "CORE"]
