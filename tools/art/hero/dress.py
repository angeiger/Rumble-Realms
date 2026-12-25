# SPDX-License-Identifier: GPL-3.0-or-later
"""Dress kit: hoods, capes, robes, skirts, strips of cloth, hair and beards on a `Body`.

Everything takes the body `b` and works in its rest pose. Grids go to `Figure.drape`, strands to `Figure.locks`.
"""
import math

import numpy as np

from .sdf import F, S, cap, chain, curve, ell, field, noise, smax, step, union


def hug(points, f, gap=0.015, rounds=14):
    """Pushes the points of a grid out of a field until they are `gap` away from it: cloth that lies on armour."""
    shape = np.shape(points)
    p = np.asarray(points, F).reshape(-1, 3).copy()
    for _ in range(rounds):
        d = f(p) - gap
        deep = d < 0
        if not deep.any():
            break
        q = p[deep]
        e = 0.006
        g = np.stack([f(q + np.array(a, F) * e) - f(q - np.array(a, F) * e) for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], 1)
        g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-9
        p[deep] = q - g * d[deep][:, None] * 0.9
    return p.reshape(shape).astype(float)


def cape(b, length=1.40, wrap=80, wide=0.27, deep=0.17, flare=0.16, top=1.635, over=None, gap=0.012, nu=15, nv=16):
    """Grid of a cape that starts at the neck, lies over the shoulders and falls down the back. `wrap`: degrees to
    each side, 0 = the middle of the back, 90 = the sides. `wide`, `deep`: how far it reaches over the shoulders and
    behind the back, `flare` more width at the hem. `over`: field it lies on (default: the bare trunk)."""
    k = b.k
    g = np.zeros((nu, nv, 3))
    total = length + 0.18
    for i in range(nu):
        s = i / (nu - 1) * total
        for j in range(nv):
            a = math.radians(wrap) * (j / (nv - 1) * 2 - 1)
            sx, cy = math.sin(a), math.cos(a)
            t = min(1.0, s / 0.22)
            t = t * (2 - t)
            low = max(0.0, s - 0.16)
            rx = 0.085 + (wide - 0.085) * t + flare * low / length * 0.8
            ry = 0.070 + (deep - 0.070) * t + flare * low / length
            z = top + b.up - 0.075 * min(1.0, s / 0.2) ** 1.5 - low
            g[i, j] = (sx * rx * k, 0.03 * k + cy * ry * k, z * k)
    g = hug(g, over or b.trunk, gap)
    g[..., 2] = np.maximum(g[..., 2], 0.02)
    return g


CAPE_HOLD = (1, 1, 0.85, 0.35, 0.08) + (0,) * 10


def robe(b, top=1.20, bottom=0.03, r0=0.03, flare=0.30, squash=0.92, over=None, nu=14, nv=24, train=0.0):
    """Closed grid around the hips: skirt of a robe or coat. `r0`: distance from the body at the waist, `flare` extra
    radius at the hem, `train`: longer at the back. Use with `drape(..., closed=True)`."""
    k = b.k
    base = over or b.of("pelvis", "spine", "thigh", k=0.08)
    g = np.zeros((nu, nv, 3))
    for i in range(nu):
        u = i / (nu - 1)
        z = (top + b.up) * (1 - u) + bottom * u
        r = 0.115 + r0 + flare * u ** 1.25
        for j in range(nv):
            a = 2 * math.pi * j / nv  # 0 = back, runs over the figure's left side to the front
            back = max(0.0, math.cos(a))
            g[i, j] = (math.sin(a) * r * k, (0.01 + math.cos(a) * r * squash + train * back * u * u) * k, max(z, 0.02) * k)
    return hug(g, base, r0 * 0.6)


def robe_hold(nu, free=0.3, stiff=0.0):
    """`hold` for `robe`: sewn on at the waist, free from the share `free` on."""
    u = np.linspace(0, 1, nu)
    return np.where(u < 0.02, 1.0, np.clip(1 - u / free, 0, 1) ** 1.5 * 0.9 + stiff)


def strip(b, x=0.0, width=0.16, top=1.15, length=0.6, side=-1, over=None, gap=0.02, nu=9, nv=5, taper=1.0, angle=None):
    """Grid of a hanging strip of cloth: tabard, loincloth, belt end. `side` -1 = front, 1 = back; `angle` (degrees, 0 =
    back, 90 = the figure's left, 180 = front) puts it anywhere around the hips."""
    k = b.k
    base = over or b.of("pelvis", "spine", "thigh", k=0.08)
    g = np.zeros((nu, nv, 3))
    for i in range(nu):
        u = i / (nu - 1)
        for j in range(nv):
            w = (j / (nv - 1) - 0.5) * width * (1 + (taper - 1) * u)
            z = top + b.up - length * u
            if angle is None:
                g[i, j] = ((x - side * w) * k, side * (0.13 + 0.02 * u) * k, z * k)
            else:
                a = math.radians(angle)
                g[i, j] = ((math.sin(a) * (0.17 + 0.03 * u) + math.cos(a) * w) * k, (math.cos(a) * (0.14 + 0.03 * u) - math.sin(a) * w) * k, z * k)
    return hug(g, base, gap)


class Hood:
    """`field` of a hood, regions `rim` and `inside` for paint, `weights` (turns with the head, lies on the shoulders)."""

    def __init__(self, b, size=1.0, peak=0.10, depth=0.05, mantle=1.0, width=0.074, folds=0.010, low=0.0, rim=0.013, drop=0.0,
                 over=None, seed=0):
        """`peak`: how far the tip stands out at the back, `depth`: how far it reaches over the face (0.05 = the face lies
        in the shadow), `mantle`: size of the part on the shoulders (0 = none), `width` half width of the opening,
        `low`: pulls the front edge down over the eyes."""
        s = b.head_size * size
        c = b.at("head")
        q = lambda x, y, z: c + np.array([x, y, z]) * s
        parts = [ell(q(0, 0.022, 0.150), np.array([0.120, 0.135, 0.138]) * s), ell(q(0, 0.025, 0.040), np.array([0.112, 0.112, 0.11]) * s),
                 ell(q(0, -0.045 - depth * 0.5, 0.128), np.array([0.100, 0.085 + depth * 0.5, 0.128]) * s),
                 chain([q(0, 0.05, 0.215), q(0, 0.12 + peak * 0.3, 0.215), q(0, 0.14 + peak, 0.150 - peak * 0.2)],
                       np.array([0.080, 0.050, 0.018]) * s, 0.02)]
        shell = union(parts, 0.07 * s)
        if mantle:
            m = b.of("chest", "neck", "arm", k=0.09).grow((0.042 + 0.01 * mantle) * b.k)
            if over is not None:
                m = m.u(over.grow(0.016), k=0.05)
            z0 = c[2] - (0.115 + 0.085 * mantle) * b.k - drop
            reach = field(lambda p: smax(z0 - 0.16 * np.abs(p[:, 0]) * 0 - 0.022 * np.sin(np.arctan2(p[:, 0], p[:, 1]) * 9 + seed) - p[:, 2],
                                         np.sqrt(p[:, 0] ** 2 + (p[:, 1] * 1.25) ** 2) - (0.165 + 0.05 * mantle) * b.k, 0.02))
            shell = shell.u(m.both(reach, 0.012), k=0.075 * s)
        ang = lambda p: np.arctan2(p[:, 0] - c[0], -(p[:, 1] - c[1] - 0.02))
        z = lambda p: (p[:, 2] - c[2]) / s
        wrinkle = lambda p: folds * (np.sin(7 * ang(p) + 16 * z(p) + 1.5 * noise(p, 6, seed)) * step(z(p), 0.09, -0.06)
                                     + 0.55 * np.sin(38 * z(p) + 5 * np.abs(ang(p)) + seed) * step(np.abs(ang(p)), 0.9, 1.7) * step(z(p), -0.02, 0.1)) \
            + 0.004 * noise(p, 15, seed + 2)
        w = width * s
        y = -0.12 - depth
        hole = union([ell(q(0, y, 0.092 - low * 0.5), np.array([w / s, 0.13 + depth, 0.105 - low * 0.5]) * s),
                      ell(q(0, y, 0.150 - low), np.array([w / s * 0.62, 0.12 + depth, 0.080]) * s),
                      ell(q(0, y + 0.02, -0.005), np.array([w / s * 0.75, 0.10 + depth * 0.5, 0.075]) * s)], 0.05 * s)
        room = ell(q(0, -0.012, 0.108), np.array([0.098, 0.128, 0.128]) * s).u(ell(q(0, -0.05 - depth * 0.6, 0.095), np.array([w / s + 0.012, 0.09 + depth * 0.4, 0.112]) * s), k=0.04 * s)
        body = shell.disp(wrinkle, 0.03).cut(room, 0.012 * s)
        lip = lambda p: 0.006 * step(np.abs(hole(p)), rim * 1.3, rim * 0.5)
        self.field = body.disp(lip, 0.01).cut(hole, 0.014 * s)
        self.rim = field(lambda p: np.abs(hole(p)) - rim)
        self.inside = room.grow(0.010 * s)
        self.c, self.b = c, b

    def weights(self, v):
        k = step(v[:, 2], self.c[2] - 0.11 * self.b.k, self.c[2] + 0.02)
        o = self.b.order.index
        z = np.zeros(len(v), int)
        bi, bw = self.b.weights(v, 0.05, ("chest", "neck", "clav", "arm", "spine"))
        # Blend: strongest three bones of the body below, the head above.
        ids = np.concatenate([bi[:, :3], (z + o("head"))[:, None]], 1)
        w = np.concatenate([bw[:, :3] / (bw[:, :3].sum(1, keepdims=True) + 1e-9) * (1 - k)[:, None], k[:, None]], 1)
        return ids, w.astype(F)


# ---- hair -----------------------------------------------------------------------------------


def hair(b, count=60, length=0.45, points=6, volume=0.03, part=0.0, back=0.55, wave=0.03, front=0.62, seed=1, low=-0.12, fall=1.0):
    """Strands from the scalp: (count, points, 3) for `Figure.locks`. They run backwards over the skull and then fall.
    `front`: how far the hair line comes forward (0..1), `back` how strongly it is combed back, `volume` distance from
    the skull, `length` below the crown."""
    rnd = np.random.RandomState(seed)
    c, s = b.at("head"), b.head_size
    mid = c + np.array([0, 0.018, 0.150]) * s
    r = np.array([0.086, 0.108, 0.104]) * s
    out = []
    for i in range(count):
        # Even places on the upper half of the skull, not on the face.
        for _ in range(60):
            z = rnd.uniform(low, 0.98)
            a = rnd.uniform(-math.pi, math.pi)  # 0 = back
            if abs(a) < math.pi * (0.45 + 0.35 * front) or z > 0.80 - 0.25 * front:
                break
        q = math.sqrt(max(0, 1 - z * z))
        d = np.array([math.sin(a) * q, math.cos(a) * q, z])
        n = length * rnd.uniform(0.82, 1.08)
        pts = [mid + d * r * 0.97]
        side = 1 if d[0] > part * 0.1 else -1
        flow = np.array([side * 0.55, back, 0.0])
        for j in range(1, points):
            t = j / (points - 1)
            prev = pts[-1]
            m = (prev - mid) / r
            out_n = m / (np.linalg.norm(m) + 1e-9)
            down = np.array([0, 0, -1.0]) * fall
            g = flow * (1 - t) ** 1.5 + down * (0.35 + t) + out_n * 0.25 * (1 - t)
            g += np.array([math.sin(7 * t + i), math.cos(5 * t + 2.1 * i), 0]) * wave * 6 * t
            nxt = prev + g / np.linalg.norm(g) * n / (points - 1)
            m = (nxt - mid) / (r + volume * (0.4 + 0.6 * t))
            l = np.linalg.norm(m)
            if l < 1:
                nxt = mid + m / l * (r + volume * (0.4 + 0.6 * t))
            pts.append(nxt)
        out.append(pts)
    return np.array(out)


def scalp(b, thick=0.012, front=0.62):
    """Cap of hair under the strands, so that no skin shines through."""
    c, s = b.at("head"), b.head_size
    skull = ell(c + np.array([0, 0.020, 0.152]) * s, np.array([0.086 + thick, 0.108 + thick, 0.103 + thick]) * s)
    line = field(lambda p: (0.155 - 0.02 * front) * s + np.maximum(0, 0.12 * s - np.abs(p[:, 0] - c[0])) * 0.0
                 - (p[:, 2] - c[2]) - 1.15 * (p[:, 1] - c[1] + 0.045 * s))
    return skull.both(line, 0.01).disp(lambda p: 0.004 * noise(p * np.array([1, 1, 0.3], F), 70), 0.01)


def beard(b, count=30, length=0.16, points=5, seed=2, width=1.0, mustache=True):
    """Strands from chin and jaw, bound to the head."""
    rnd = np.random.RandomState(seed)
    c, s = b.at("head"), b.head_size
    out = []
    for i in range(count):
        a = rnd.uniform(-1, 1)
        up = rnd.uniform(0, 1) ** 1.5
        p = c + np.array([a * 0.055 * width, -0.088 + 0.062 * abs(a) ** 1.6, 0.012 + 0.045 * abs(a) ** 1.5 + 0.02 * up]) * s
        if mustache and i % 5 == 0:
            k = 1 if i % 10 else -1
            p = c + np.array([k * 0.008, -0.104, 0.066]) * s
            d = np.array([k * 0.9, -0.15, -0.55])
            n = length * 0.6
        else:
            d = np.array([a * 0.35, -0.42 * (1 - abs(a)) - 0.1, -1.0])
            n = length * (1 - 0.55 * abs(a)) * rnd.uniform(0.8, 1.1)
        pts = [p]
        for j in range(1, points):
            t = j / (points - 1)
            g = d * (1 - 0.5 * t) + np.array([0, 0.10 * t, -0.8 * t]) + rnd.normal(size=3) * 0.10
            pts.append(pts[-1] + g / np.linalg.norm(g) * n / (points - 1))
        out.append(pts)
    return np.array(out)


__all__ = ["hug", "cape", "CAPE_HOLD", "robe", "robe_hold", "strip", "Hood", "hair", "scalp", "beard"]
