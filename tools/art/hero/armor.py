# SPDX-License-Identifier: GPL-3.0-or-later
"""Armour and dress cut from the body itself, so that they always fit.

A piece is the grown field of a body part inside a region; its border gets a raised rim. `Piece.field` is the shape,
`Piece.rim` the region of the border (for `over`), e.g.

    p = piece(b.torso, 0.03, region, rim=0.014)
    self.add(p.field, "steel", over=[(p.rim, "gold")], only=("chest", "spine"))
"""
import math

import numpy as np

from .sdf import F, S, ball, box, cap, chain, curve, cyl, ell, field, half, length, noise, prism, smax, step, torus, union, v3


class Piece:
    def __init__(self, f, region, rim):
        self.field, self.region = f, region
        self.rim = field(lambda p: np.abs(region(p) + rim * 0.5) - rim * 0.62)


def piece(base, grow, region, rim=0.012, height=0.007, soft=0.012, relief=None, inner=None):
    """`base` grown by `grow` inside `region` (negative = inside). `relief(points)` raises ornaments on it. `inner`:
    how far under the surface the piece reaches (None = all through)."""
    g = base.grow(grow)

    def raise_(p):
        d = np.abs(region(p) + rim * 0.5)
        h = height * step(d, rim * 0.75, rim * 0.35)
        return h if relief is None else np.maximum(h, relief(p))

    def f(p):
        d = smax(g(p) - raise_(p), region(p), soft)
        return d if inner is None else smax(d, -(g(p) + inner), 0.004)

    lo, hi = np.maximum(g.lo, region.lo), np.minimum(g.hi, region.hi)
    return Piece(S(f, lo - 0.02, hi + 0.02), region, rim)


def between(a, b, axis=2):
    """Region a < coordinate < b."""
    return field(lambda p: np.abs(p[:, axis] - (a + b) / 2) - (b - a) / 2,
                 [-3 if i != axis else a for i in range(3)], [3 if i != axis else b for i in range(3)])


def along(a, b, s, e, slant=0.0, toward=(0, -1, 0)):
    """Region across a limb from `a` to `b`: the part between the shares `s` and `e` of its length. `slant` tips the
    ends towards the direction `toward`: points on greaves and vambraces."""
    a, b, w = np.asarray(a, float), np.asarray(b, float), np.asarray(toward, float)
    n = np.linalg.norm(b - a)
    d = (b - a) / n

    def f(p):
        q = p - a.astype(F)
        t = (q @ d.astype(F)) - slant * (q @ w.astype(F))
        return np.abs(t - n * (s + e) / 2) - n * (e - s) / 2

    r = 0.35
    return S(f, np.minimum(a, b) - r, np.maximum(a, b) + r)


def lames(a, b, count, over=0.35, curve_=0.0, axis=2):
    """Overlapping bands between the heights `a` (top) and `b`: function (points) -> extra thickness 0..1, a saw tooth
    that is thickest at the lower edge of every band. For `relief`/`disp`. `curve_`: bands sag towards the front."""

    def f(p):
        z = p[:, axis] + curve_ * p[:, 0] ** 2
        t = (a - z) / (a - b) * count
        x = t - np.floor(t)
        return np.where((t > 0) & (t < count), step(x, 0, 1 - over * 0.5) * step(x, 1.0, 0.93), 0).astype(F)

    return f


def lines(curves, w=0.006, h=0.005, axes=(0, 2), side=(1, -1), n=5, mirror=True):
    """Raised ornament lines drawn in a plane and projected on the piece: `curves` = lists of 2D points in the plane
    `axes`; `side` = (axis, sign) of the face they lie on. Returns (relief function, region)."""
    cs = [curve(c, n)[:, :2] for c in curves]

    def dist(p):
        q = p[:, list(axes)].copy()
        if mirror:
            q[:, 0] = np.abs(q[:, 0])
        d = np.full(len(p), 9.0, F)
        for c in cs:
            for i in range(len(c) - 1):
                a, e = c[i], c[i + 1] - c[i]
                r = q - a
                t = np.clip(r @ e / (float(e @ e) + 1e-12), 0, 1)
                g = r - t[:, None] * e
                d = np.minimum(d, g[:, 0] ** 2 + g[:, 1] ** 2)
        d = np.sqrt(d)
        return np.where(p[:, side[0]] * side[1] > 0, d, 9.0).astype(F)

    return (lambda p: h * step(dist(p), w, w * 0.4)), field(lambda p: dist(p) - w * 0.9)


def spiral(x, z, r, turns=1.25, start=0.0, hand=1, steps=9):
    """Points of a scroll for `lines`."""
    out = []
    for i in range(steps):
        t = i / (steps - 1)
        a = math.radians(start) + hand * t * turns * 2 * math.pi
        k = r * (1 - 0.82 * t)
        out.append((x + math.cos(a) * k, z + math.sin(a) * k))
    return out


def rivets(points, r=0.007):
    return union([ball(p, r) for p in points])


def scales(p, size=0.03, axis=0):
    """Scale or feather pattern as a height 0..1 (rows overlap downwards)."""
    x, z = p[:, axis] / size, p[:, 2] / size
    row = np.floor(z)
    x = x + 0.5 * (row % 2)
    u, w = x - np.floor(x) - 0.5, z - row
    return (step(u * u * 3.2 - w * 0.9, 0.05, -0.1) * (1 - w * 0.75)).astype(F)


def fur(p, scale=26, lean=(0, 0, -1), seed=0):
    """Tufts as a height -1..1: noise stretched along the hair direction."""
    d = np.asarray(lean, float)
    d = (d / np.linalg.norm(d)).astype(F)
    q = p - (p @ d)[:, None] * d * 0.78
    return noise(q, scale, seed, 2)


# ---- weapons (grip at the origin, up = +Z, edge towards +X) -----------------------------------


def blade(length_, width, tip=0.2, base=0.06, thick=0.03, curve_=0.0, taper=0.85, notches=(), n=10):
    """Double-edged blade from z = `base` on; `curve_` bends it towards the edge side, `notches` = [(z share, depth)]."""
    l, r = [], []
    for i in range(n + 1):
        t = i / n
        z = base + length_ * t
        w = width / 2 * (1 - (1 - taper) * t) * min(1.0, (1 - t) / tip + 0.0) ** 0.75
        x = curve_ * t * t
        l.append((x - w, z))
        r.append((x + w, z))
    for t, depth in notches:
        i = int(t * n)
        r[i] = (r[i][0] - depth, r[i][1])
    pts = l + r[::-1]
    return prism([p for i, p in enumerate(pts) if i == 0 or np.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-4],
                 thick, 0.0, wedge=width * 0.36)


def fuller(length_, w=0.014, base=0.08, depth=0.012, thick=0.03):
    """Groove down the middle of a blade, to be cut out of it."""
    s = cap((0, -thick / 2 - w * 0.3, base), (0, -thick / 2 - w * 0.3, base + length_), w * 0.62)
    return s | cap((0, thick / 2 + w * 0.3, base), (0, thick / 2 + w * 0.3, base + length_), w * 0.62)


__all__ = ["piece", "Piece", "between", "along", "lames", "lines", "spiral", "rivets", "scales", "fur", "blade", "fuller"]


def pauldron(b, side, size=1.0, plates=4, drop=0.17, flare=0.02, spikes=0):
    """Layered shoulder armour: (field, region of the gold edges). Bind it to `arm<side>`."""
    k = 1 if side == "L" else -1
    sh, el = b.at(f"arm{side}"), b.at(f"fore{side}")
    d = (el - sh) / np.linalg.norm(el - sh)
    out = np.array([k * abs(d[2]), 0, abs(d[0])])
    s = size * b.k
    c = sh + out * 0.012 * s
    shape = ell(c + d * 0.055 * s, np.array([0.150, 0.112, 0.098]) * s, (0, k * 48, 0))
    shape = shape.u(ell(sh - d * 0.055 * s + out * 0.045 * s, np.array([0.06, 0.098, 0.046]) * s, (0, k * 14, 0)), k=0.05 * s)
    t = lambda p: (p - sh.astype(F)) @ d.astype(F) / s
    a, e = -0.16, drop

    def saw(p):
        x = (t(p) - a) / (e - a) * plates
        x = x + 0.35 * ((p[:, 1] - sh[1]) / (0.11 * s)) ** 2
        f = x - np.floor(x)
        return np.where((x > 0) & (x < plates), (0.004 + flare * 0.8 * f) * step(f, 1.0, 0.84), 0) * s

    def edge(p):
        x = (t(p) - a) / (e - a) * plates + 0.35 * ((p[:, 1] - sh[1]) / (0.11 * s)) ** 2
        f = x - np.floor(x)
        return np.where((x > 0) & (x < plates), np.abs(f - 0.80) - 0.115, 1.0) * (e - a) / plates * s

    keep = field(lambda p: smax(-(p - sh.astype(F)) @ out.astype(F) - 0.030 * s, (t(p) - e + 0.05 * ((p[:, 1] - sh[1]) / (0.11 * s)) ** 2) * s, 0.01))
    f = shape.disp(saw, 0.03).both(keep, 0.010)
    if spikes:
        for i in range(spikes):
            y = (i / max(1, spikes - 1) - 0.5) * 0.12 * s if spikes > 1 else 0.0
            p0 = c + out * 0.085 * s + d * 0.03 * s + np.array([0, y, 0])
            f = f.u(cap(p0, p0 + (out * 0.8 - d * 0.25 + np.array([0, y * 2, 0])) * 0.085 * s, 0.020 * s, 0.002 * s), k=0.012)
    return f, field(edge)


def spaulder(b, side, size=1.0, plates=3, length=0.17, flare=0.016, crest=0.0):
    """Shoulder armour that slopes from the neck over the shoulder: a smooth dome and lames below it that follow the arm.
    (field, region of the gold edges); bind it to `arm<side>`. `crest`: a raised rim towards the neck."""
    k = 1 if side == "L" else -1
    sh, el = b.at(f"arm{side}"), b.at(f"fore{side}")
    d = (el - sh) / np.linalg.norm(el - sh)
    s = size * b.k
    x = np.array([k, 0, 0.0])
    dome = ell(sh + x * 0.012 * s + np.array([0, 0, 0.004]) * s, np.array([0.112, 0.108, 0.088]) * s, (0, k * 34, 0))
    dome = dome.u(ell(sh - x * 0.055 * s + np.array([0, 0, 0.030]) * s, np.array([0.070, 0.090, 0.044]) * s, (0, k * 20, 0)), k=0.045 * s)
    f = dome.u(cap(sh + x * 0.022 * s + d * 0.03 * s, sh + x * 0.012 * s + d * length * s, 0.088 * s, 0.072 * s), k=0.03 * s)
    t = lambda p: (p - sh.astype(F)) @ d.astype(F) / s + 0.03 * ((p[:, 1] - sh[1]) / (0.10 * s)) ** 2
    lap = lambda p: (t(p) - 0.035) / (length - 0.035) * plates

    def layers(p):
        u = lap(p)
        q = np.where(u < 0, np.clip(1 + (t(p) - 0.035) / 0.05, 0, 1), u - np.floor(u))
        return np.where(u < plates, flare * q ** 1.5 * step(q, 1.0, 0.90), 0) * s

    def edge(p):
        u = lap(p)
        w = (length - 0.035) / plates
        q = np.where(u < 0, (t(p) - 0.035) / w + 1, u - np.floor(u))
        return np.where(u < plates, np.abs(q - 0.80) - 0.16, 1.0) * w * s

    keep = field(lambda p: smax(-(p - sh.astype(F)) @ x.astype(F) - 0.092 * s, (t(p) - length) * s, 0.012))
    f = f.disp(layers, 0.03).both(keep, 0.012)
    if crest:
        q = lambda a: sh + np.array([-k * 0.060, a * 0.085, 0.075 - 0.05 * a * a]) * s
        f = f.u(chain([q(-1), q(-0.4), q(0.2), q(1)], [0.008 * s, crest * s, crest * s, 0.008 * s], n=5, k=0.01), k=0.012)
    return f, field(edge)


__all__ += ["pauldron", "spaulder"]
