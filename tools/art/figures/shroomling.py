# SPDX-License-Identifier: GPL-3.0-or-later
"""Shroomling: malignant thing of root wood and fungus. Bent, sinewy, with long claws of root; a wide, torn cap in team
colour shades a cleft face with poisonous eyes. Brackets and swollen spore sacs grow on its back."""
import math

import numpy as np

from figures.whelp import carve, skin_of
from figures.stone import melt, one_bone, ragged, sheet
from hero.cloth import pleats
from hero.dress import hug
from hero.figure import Clip, Figure, idle
from hero.motion import TAU, Track, add, smooth, walk
from hero.rig import Human, mat, rot, unit
from hero.sdf import F, S, ball, cells, chain, ell, field, length, noise, step, union

SIDES = (("L", 1), ("R", -1))
WOOD, WOOD_DARK, PALE = "#645842:wood", "#2f2a22:wood", "#d3c69c:bone"
GILL, FLESH, MOSS = "#c0ad84:skin", "#8d7a5a:skin", "#5f7029:fur"
VENOM = "#b6ff2e:glow:3"
RIMS = 8


def turned(axis, degrees):
    """Turning by degrees around an axis."""
    x, y, z = unit(axis)
    a = math.radians(degrees)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + math.sin(a) * k + (1 - math.cos(a)) * k @ k


def roots(points, thick, count=4, gap=0.03, turns=0.8, seed=0, taper=0.7, k=0.005, n=4):
    """Bundle of roots that wind around a limb: `points` = its middle line, `gap` = distance of the roots from it (a
    number or one per point), `thick` = radius of a root."""
    from hero.sdf import curve, spread

    rnd = np.random.RandomState(seed)
    c = curve(points, n).astype(float)
    m = len(c)
    g = spread(gap, m)
    d = np.gradient(c, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    x = np.cross(d, (0.2, 0.97, 0.15))
    x /= np.linalg.norm(x, axis=1, keepdims=True)
    y = np.cross(d, x)
    t = np.linspace(0, 1, m)
    out = []
    for i in range(count):
        a = TAU * i / count + rnd.uniform(-0.4, 0.4) + TAU * turns * t * rnd.uniform(0.8, 1.2) + 0.5 * np.sin(t * 7 + i)
        q = c + (x * np.cos(a)[:, None] + y * np.sin(a)[:, None]) * (g * rnd.uniform(0.8, 1.15))[:, None]
        r = thick * rnd.uniform(0.8, 1.2) * (1 - (1 - taper) * t) * (1 + 0.18 * np.sin(t * 19 + i * 2))
        out.append(chain(q, r, n=1))
    return melt(out, k)


def bark(seed=0, deep=0.0045):
    """Relief of cracked bark: long furrows, plates, knots."""
    def f(p):
        q = p * np.array([1, 1, 0.30], F) + 0.012 * noise(p, 12, seed + 7)[:, None]
        furrow = np.abs(noise(q, 34, seed)) + 0.35 * np.abs(noise(q, 75, seed + 1))
        return deep * 2.2 * step(furrow, 0.0, 0.32) + deep * 1.6 * noise(p, 14, seed + 3) - deep * 1.6
    return f


class Hat:
    """The cap: a torn, crooked umbrella. `field`, regions `under`, `edge`, `warts`, `cracks`."""

    C = np.array([0.0, 0.03, 1.235])
    M = rot(-13, 5, 0)  # the front edge is lifted, so that the face can be seen from above

    def __init__(self):
        rnd = np.random.RandomState(5)
        self.notch = [(a, rnd.uniform(0.10, 0.22), rnd.uniform(0.035, 0.07)) for a in (-2.45, -0.75, 0.35, 1.25, 2.5)]
        w = []
        for i in range(26):
            a, u = i * 2.399963 + 0.4, math.sqrt((i + 1.6) / 29)
            r = rnd.choice([0.016, 0.024, 0.036, 0.054, 0.062]) * rnd.uniform(0.85, 1.1) * (1.12 - 0.45 * u)
            a, u = a + rnd.uniform(-0.5, 0.5), u * rnd.uniform(0.88, 1.05)
            q = np.array([[math.cos(a) * u * 0.44, math.sin(a) * u * 0.44, 0.0]], F)
            z = float(self.top(q)[0])
            c = self.C + self.M.astype(float) @ np.array([q[0, 0], q[0, 1], z - 0.004])
            w.append(ell(c, (r, r * rnd.uniform(0.7, 1.0), r * 0.62), (rnd.uniform(-25, 25), rnd.uniform(-25, 25), rnd.uniform(0, 180))))
        self.wart = melt(w).disp(lambda p: 0.006 * noise(p, 38, 2, 2), 0.01)
        shape = S(self.shape, self.C - 0.62, self.C + (0.62, 0.62, 0.5))
        self.skin = shape
        self.field = shape.u(self.wart, k=0.014)

    def polar(self, q):
        a = np.arctan2(q[:, 1], q[:, 0])
        s = np.stack([np.cos(a), np.sin(a), np.zeros(len(q))], 1)
        R = 0.475 + 0.055 * noise(s, 1.6, 3) + 0.022 * noise(s, 5.5, 4) + 0.012 * noise(s, 14, 6) - 0.055 * step(q[:, 1], 0.0, -0.4)
        for b, deep, wide in self.notch:
            d = np.abs((a - b + math.pi) % TAU - math.pi) + 0.10 * noise(q, 9, 5)
            R = R - deep * step(d / wide, 1.6, 0.0)
        return a, np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2), R

    def top(self, q):
        a, l, R = self.polar(q)
        u = np.clip(l / 0.50, 0, 1.3)
        tip = 0.115 * np.exp(-((q[:, 0] - 0.02) ** 2 + (q[:, 1] - 0.05) ** 2) / 0.015)
        fold = 0.020 * np.sin(5 * a + 3 * u) * u ** 2 + 0.014 * np.sin(11 * a + 1.0) * u ** 3
        return 0.215 * np.clip(1 - u ** 2.1, -1, 1) + tip + fold - 0.03 + 0.012 * noise(q, 6, 8, 2)

    def local(self, p):
        return (p - self.C.astype(F)) @ self.M

    @staticmethod
    def furrow(q, a, l):
        """Cracks of a dry cap: jagged, from the middle to the rim, wider outside."""
        s = np.stack([np.cos(a) * 3.1, np.sin(a) * 3.1, l * 3.0], 1)
        n = np.abs(noise(s, 1.0, 21) + 0.22 * noise(q, 13, 22))
        c = np.abs(noise(q, 7, 24) + 0.25 * noise(q, 20, 25))
        return np.maximum(step(n, 0.07 + 0.10 * np.clip(l, 0, 0.5), 0.01) * step(l, 0.07, 0.20), 0.6 * step(c, 0.05, 0.0) * step(l, 0.15, 0.3))

    def shape(self, p):
        q = self.local(p)
        a, l, R = self.polar(q)
        zt = self.top(q)
        u = np.clip(l / R, 0, 1)
        thick = 0.026 + 0.105 * (1 - u ** 1.6)
        gill = 0.013 * np.sin(a * 34 + 1.5 * noise(q, 5, 9)) * step(u, 0.25, 0.45)
        crack = 0.026 * self.furrow(q, a, l)
        up, low = q[:, 2] - zt + crack, zt - thick + gill - q[:, 2]
        return np.maximum(np.maximum(up, low), (l - R)) * 0.62

    def under(self, p):
        q = self.local(p)
        _, l, R = self.polar(q)
        return step(q[:, 2] - self.top(q) + 0.018, 0.003, -0.006)

    def edge(self, p):
        q = self.local(p)
        _, l, R = self.polar(q)
        return step(l - R + 0.030 * noise(p, 14, 3, 2), -0.130, -0.050)

    def hem(self, p):
        """Rotten outermost rim."""
        _, l, R = self.polar(self.local(p))
        return step(l - R + 0.026 * noise(p, 19, 7, 2), -0.062, -0.016)

    def cracks(self, p):
        q = self.local(p)
        return self.furrow(q, *self.polar(q)[:2])


class Sprout(Human):
    """Joints of the creature; the cap hangs on `hat` and folds along `rim0`..`rim7`."""

    GRIP = (0.12, 0.0)

    def make(self):
        b = self.bone
        b("root")
        b("pelvis", "root", (0, 0.10, 0.60))
        b("spine", "pelvis", (0, 0.10, 0.70))
        b("chest", "spine", (0, 0.06, 0.84))
        b("neck", "chest", (0, -0.08, 1.02))
        b("head", "neck", (0, -0.13, 1.08))
        b("jaw", "head", (0, -0.17, 1.075))
        for s, k in SIDES:
            b(f"clav{s}", "chest", (k * 0.05, 0.03, 0.99))
            b(f"arm{s}", f"clav{s}", (k * 0.205, 0.04, 0.985))
            b(f"fore{s}", f"arm{s}", (k * 0.395, 0.10, 0.735))
            b(f"hand{s}", f"fore{s}", (k * 0.500, -0.02, 0.475))
            b(f"thigh{s}", "pelvis", (k * 0.095, 0.10, 0.575))
            b(f"shin{s}", f"thigh{s}", (k * 0.170, -0.05, 0.345))
            b(f"foot{s}", f"shin{s}", (k * 0.170, 0.09, 0.090))
            b(f"toe{s}", f"foot{s}", (k * 0.185, -0.05, 0.025))
        b("hat", "head", tuple(Hat.C + (0, -0.06, 0.02)))
        for i in range(RIMS):
            a = TAU * i / RIMS
            b(f"rim{i}", "hat", tuple(Hat.C + Hat.M.astype(float) @ (0.17 * math.cos(a), 0.17 * math.sin(a), 0.06)))
        for i, p in enumerate(((-0.10, 0.20, 0.97), (0.09, 0.22, 0.90), (-0.03, 0.23, 0.80))):
            b(f"sac{i}", "chest", p)
        self.hand_scale = 1.0
        return self

    def plain(self):
        return self

    def solve(self, pose):
        m = super().solve(pose)
        wilt = pose.get("wilt", (0.0,))[0]
        if wilt:  # the dead thing sags: everything sinks towards the ground
            k = np.diag([1 + 0.10 * wilt, 1 + 0.10 * wilt, 1 - 0.38 * wilt, 1.0])
            m = {n: k @ x for n, x in m.items()}
        fold, flap = pose.get("fold", (0.0,))[0], pose.get("flap", (0.0, 0.0))
        hat = np.asarray(pose.get("hat_xyz", (0, 0, 0)), float)
        if np.abs(hat).any():  # the cap sinks to the ground on its own
            m["hat"] = mat(None, hat) @ m["hat"]
        for i in range(RIMS):
            a = TAU * i / RIMS
            t = Hat.M.astype(float) @ (-math.sin(a), math.cos(a), 0)
            deg = fold * (1 + 0.18 * math.sin(i * 2.4)) + flap[0] * math.cos(a) + flap[1] * math.sin(a)
            p = self.at(f"rim{i}")
            r = turned(t, deg)
            m[f"rim{i}"] = m["hat"] @ mat(r, p - r @ p)
        return m


class Unit(Figure):
    HIT = 6
    SCALE = 1.12
    COLLIDE_GROW = 0.02
    PORTRAIT = dict(frame=2.1, ground=(0.5, 0.92), elevation=9, yaw=26)

    def build(self):
        r = self.rig = self.body = Sprout().make()
        at = r.at
        segs = [("pelvis", (0, 0.10, 0.60), (0, 0.10, 0.66), 0.10, 0.09), ("spine", (0, 0.10, 0.72), (0, 0.09, 0.82), 0.09, 0.10), ("chest", (0, 0.06, 0.90), (0, 0.02, 1.00), 0.13, 0.11),
                ("neck", (0, -0.05, 1.03), (0, -0.10, 1.09), 0.06, 0.05), ("head", (0, -0.13, 1.14), (0, -0.14, 1.22), 0.09, 0.08)]
        for s, k in SIDES:
            segs += [(f"arm{s}", at(f"arm{s}"), at(f"fore{s}"), 0.05, 0.04), (f"fore{s}", at(f"fore{s}"), at(f"hand{s}"), 0.04, 0.035),
                     (f"thigh{s}", at(f"thigh{s}"), at(f"shin{s}"), 0.06, 0.045), (f"shin{s}", at(f"shin{s}"), at(f"foot{s}"), 0.04, 0.035)]
        self.skin = skin_of(r, segs, 0.028)
        self.caps = [(n, a, b, x, y) for n, a, b, x, y in segs if n[:-1] in ("thigh", "shin") or n in ("pelvis", "spine", "chest")]
        self.trunk(r)
        for s, k in SIDES:
            self.arm(r, s, k)
            self.leg(r, s, k)
        self.face(r)
        self.hat(r)
        self.growth(r)
        self.rags(r)
        self.TOP = ("hat", tuple(Hat.C + (0, 0.03, 0.30)))
        self.TIP = ("handR", tuple(r.grip_point("R")))

    def wood(self, f, seed=0, paint=WOOD, moss=0.0, over=(), **kw):
        lay = [(lambda p: step(noise(p, 5, seed + 2, 2), 0.0, 0.4), WOOD_DARK, 0.6), (lambda p: step(noise(p, 9, seed + 5, 2), 0.25, 0.5), "#94896a:wood", 0.7)]
        if moss:
            lay.append((lambda p: step(noise(p, 8, seed + 8, 3) + moss, 0.35, 0.5), MOSS, 0.9))
        kw.setdefault("res", 0.0085)
        if "bone" not in kw:
            kw.setdefault("weights", self.skin)
        return self.add(carve(f, bark(seed), 0.015), paint, ao=f, over=lay + list(over), edge=1.25, **kw)

    # ---- body -----------------------------------------------------------------------------

    def trunk(self, r):
        # Hunched trunk: a hollow core in a cage of roots.
        core = melt([ell((0, 0.085, 0.92), (0.155, 0.125, 0.155), (24, 0, 0)), ell((0, 0.10, 0.74), (0.088, 0.075, 0.13)), ell((0, 0.10, 0.615), (0.120, 0.090, 0.075))], 0.06)
        hollow = ell((0, -0.035, 0.855), (0.070, 0.075, 0.095), (20, 0, 0))
        self.core = core
        self.add(core.cut(hollow, 0.02).disp(lambda p: 0.006 * noise(p, 20, 2, 2), 0.012), FLESH, weights=self.skin, res=0.010, ao=core, over=[(hollow.grow(0.012), "#191510:skin", 0.95), (lambda p: step(noise(p, 7, 3, 2), 0.05, 0.4), WOOD_DARK, 0.7)])
        self.add(ell((0, 0.03, 0.855), (0.045, 0.030, 0.062)).disp(lambda p: 0.008 * noise(p, 30, 5), 0.01), "#5f8a18:glow:0.55", bone="chest", res=0.009, over=[(lambda p: step(noise(p, 24, 6, 2), -0.05, 0.35), "#b6ff2e:glow:1.3")])
        spine = [(0, 0.17, 0.60), (0, 0.175, 0.72), (0, 0.205, 0.86), (0, 0.19, 0.98), (0, 0.08, 1.07), (0, -0.05, 1.10)]
        parts = [roots(spine, 0.030, 4, [0.03, 0.03, 0.055, 0.06, 0.05, 0.03], 0.9, 3)]
        for k in (1, -1):
            parts.append(roots([(k * 0.02, 0.10, 1.02), (k * 0.12, 0.06, 1.035), (k * 0.215, 0.045, 0.985)], 0.030, 3, 0.030, 0.7, 5 + k))
            for i, z in enumerate((0.965, 0.905, 0.845, 0.785)):  # ribs
                w = (0.158, 0.160, 0.130, 0.100)[i]
                parts.append(chain([(k * 0.03, 0.20, z + 0.05), (k * w * 0.9, 0.15, z + 0.035), (k * w * 1.02, 0.035, z), (k * w * 0.62, -0.055, z - 0.022), (k * 0.022, -0.070 + 0.018 * i, z - 0.052 - 0.01 * (k > 0))], [0.021, 0.022, 0.020, 0.017, 0.010], n=4))
            parts.append(chain([(k * 0.16, 0.08, 0.95), (k * 0.125, 0.02, 0.80), (k * 0.085, 0.03, 0.70), (k * 0.10, 0.03, 0.60)], [0.026, 0.022, 0.024, 0.030], n=5))
            parts.append(roots([(k * 0.02, 0.05, 0.66), (k * 0.10, 0.06, 0.62), (k * 0.10, 0.10, 0.55)], 0.026, 3, 0.03, 0.4, 9 + k))
        self.wood(melt(parts, 0.014), 1, moss=0.05)

    def arm(self, r, s, k):
        sh, el, wr = r.at(f"arm{s}"), r.at(f"fore{s}"), r.at(f"hand{s}")
        n = 20 if k > 0 else 40
        f = melt([roots([sh + (-k * 0.03, 0, 0.03), sh * 0.5 + el * 0.5 + (k * 0.015, 0.012, 0), el], 0.0235, 4, [0.032, 0.040, 0.022], 1.1, n), roots([el, el * 0.55 + wr * 0.45 + (k * 0.012, 0.01, 0), wr], 0.0205, 4, [0.024, 0.037, 0.016], 1.1, n + 1),
                  ball(el, 0.040), chain([el, el + (k * 0.035, 0.07, 0.015), el + (k * 0.045, 0.135, 0.055)], [0.028, 0.016, 0.002], n=3), chain([sh + (0, 0, 0.02), sh + (k * 0.055, 0.03, 0.09), sh + (k * 0.06, 0.05, 0.16)], [0.030, 0.017, 0.002], n=3)], 0.014)
        self.wood(f, n, moss=0.02)
        # Hand: palm of knots, four fingers of root like sickles.
        t, d = r.hand_axes(s)
        p = np.cross(d, t) * k
        q = lambda a, b, c: wr + t * a + p * b + d * c
        fingers = [((0.040, 0.0), (0.095, -0.010, 0.120), (0.110, 0.080, 0.255), 1.0), ((0.012, -0.012), (0.026, -0.035, 0.145), (0.030, 0.070, 0.315), 1.1), ((-0.020, -0.008), (-0.050, -0.028, 0.135), (-0.066, 0.075, 0.285), 1.0),
                   ((0.045, 0.02), (0.115, 0.055, 0.050), (0.120, 0.140, 0.125), 0.95)]
        hand, tips = [ell(q(0.008, 0.0, 0.040), (0.046, 0.030, 0.050), np.stack([t, p, d], 1).astype(F)), ball(wr, 0.034)], []
        for (a, b), m, e, w in fingers:
            m, e = q(*m), q(*e)
            o = q(a, b, 0.045)
            z = m * 0.62 + e * 0.38 + (m - o) * 0.16
            hand.append(chain([o, m, z], np.array([0.019, 0.0165, 0.0135]) * w, n=4))
            hand.append(ball(m, 0.0225 * w))
            tips.append(chain([z - (m - o) * 0.05, z * 0.45 + e * 0.55 + (m - o) * 0.10, e], np.array([0.0190, 0.0140, 0.0015]) * w, n=3))
        self.wood(melt(hand, 0.012), n + 2, bone=f"hand{s}", res=0.0078)
        self.add(melt(tips), PALE, bone=f"hand{s}", res=0.0070, edge=1.3)

    def leg(self, r, s, k):
        hip, kn, an = r.at(f"thigh{s}"), r.at(f"shin{s}"), r.at(f"foot{s}")
        n = 60 if k > 0 else 80
        f = melt([roots([hip, hip * 0.5 + kn * 0.5 + (k * 0.012, -0.012, 0), kn], 0.028, 4, [0.034, 0.043, 0.022], 0.9, n), roots([kn, kn * 0.6 + an * 0.4 + (0, 0.02, 0), an], 0.0225, 4, [0.024, 0.036, 0.018], 1.1, n + 1), ell(kn + (0, -0.018, 0.005), (0.042, 0.042, 0.050))], 0.014)
        self.wood(f, n)
        x, y = an[0], an[1]
        o, ty = r.order.index, r.at(f"toe{s}")[1]

        def toe(v):
            w = step(v[:, 1], ty + 0.045, ty - 0.02)
            z = np.zeros(len(v))
            return np.tile([o(f"foot{s}"), o(f"toe{s}"), 0, 0], (len(v), 1)), np.stack([1 - w, w, z, z], 1).astype(F)

        toes = [chain([(x + k * u * 0.3, y - 0.01, 0.075), (x + k * (u * 0.8), y - 0.10 + abs(u) * 0.3, 0.055), (x + k * u * 1.3, y - 0.18 + abs(u) * 0.45, 0.026), (x + k * u * 1.6, y - 0.255 + abs(u) * 0.6, 0.012)], [0.034, 0.027, 0.019, 0.004], n=4) for u in (-0.055, 0.015, 0.085)]
        toes.append(chain([(x, y, 0.07), (x - k * 0.01, y + 0.075, 0.03), (x - k * 0.025, y + 0.135, 0.010)], [0.034, 0.022, 0.003], n=4))
        self.wood(melt(toes, 0.016).both(field(lambda p: 0.002 - p[:, 2])), n + 2, weights=toe, moss=0.05)

    # ---- head -----------------------------------------------------------------------------

    def face(self, r):
        c = np.array([0, -0.145, 1.165])
        q = lambda x, y, z: c + np.array([x, y, z])
        head = melt([ell(q(0, 0.0, 0.03), (0.105, 0.105, 0.115)), ell(q(0, -0.055, -0.010), (0.082, 0.070, 0.070)), chain([q(0, 0.03, 0.05), q(0, 0.09, 0.13)], [0.09, 0.075], n=1)], 0.05)
        for k in (1, -1):
            head = head.u(chain([q(k * 0.006, -0.122, 0.030), q(k * 0.045, -0.118, 0.062), q(k * 0.098, -0.060, 0.090)], [0.020, 0.024, 0.014], n=4), k=0.016)          # brows, a deep frown
            head = head.u(chain([q(k * 0.085, -0.055, 0.030), q(k * 0.080, -0.090, -0.020), q(k * 0.050, -0.105, -0.045)], [0.018, 0.018, 0.012], n=4), k=0.014)    # cheeks
        head = head.u(chain([q(0, -0.115, 0.045), q(0.004, -0.150, 0.005), q(0.0, -0.140, -0.012)], [0.014, 0.017, 0.010], n=3), k=0.012)
        eyes = [q(k * 0.043, -0.094, 0.024) for k in (1, -1)]
        for e, k in zip(eyes, (1, -1)):
            head = head.cut(ell(e + (0, -0.022, 0), (0.030, 0.034, 0.021), (0, k * -22, 0)), 0.012)
        mouth = ell(q(0, -0.105, -0.072), (0.078, 0.085, 0.040))
        head = head.cut(mouth, 0.010)
        dark = union([ell(e, (0.032, 0.036, 0.024)) for e in eyes])
        self.wood(head, 100, bone="head", res=0.0062, over=[(dark, "#100c0a:wood", 0.95), (mouth.grow(0.010), "#1a0f10:skin", 0.95)])
        self.add(union([ell(e + (0, 0.000, 0.0), (0.0215, 0.020, 0.0125), (0, k * -22, 0)) for e, k in zip(eyes, (1, -1))]), VENOM, bone="head", res=0.005)
        # Jaw hangs open, splinters for teeth, beard of thin roots.
        jaw = chain([q(0.080, -0.030, -0.055), q(0.062, -0.100, -0.108), q(0, -0.135, -0.122), q(-0.062, -0.100, -0.108), q(-0.080, -0.030, -0.055)], [0.018, 0.022, 0.025, 0.022, 0.018], n=5).u(ell(q(0, -0.075, -0.115), (0.058, 0.060, 0.020)), k=0.02)
        beard = [chain([q(x, -0.115 + abs(x) * 0.6, -0.125), q(x * 1.1, -0.120 + abs(x) * 0.5, -0.125 - l * 0.6), q(x * 1.0 + 0.012, -0.095, -0.125 - l)], [0.013, 0.009, 0.002], n=3) for x, l in ((-0.052, 0.07), (-0.026, 0.11), (0.0, 0.085), (0.028, 0.125), (0.054, 0.06))]
        self.wood(melt([jaw] + beard, 0.012), 104, bone="jaw", res=0.0065, over=[(ell(q(0, -0.075, -0.090), (0.052, 0.060, 0.022)), "#1a0f10:skin", 0.95)])
        up = melt([chain([q(x, -0.128 + abs(x) * 0.75, -0.030), q(x * 0.96, -0.134 + abs(x) * 0.75, -0.030 - l)], [0.0115, 0.0015], n=1) for x, l in ((-0.064, 0.030), (-0.042, 0.045), (-0.020, 0.032), (0.003, 0.050), (0.024, 0.030), (0.045, 0.046), (0.066, 0.028))])
        low = melt([chain([q(x, -0.142 + abs(x) * 0.72, -0.112), q(x * 0.95, -0.142 + abs(x) * 0.72, -0.112 + l)], [0.0115, 0.0015], n=1) for x, l in ((-0.054, 0.040), (-0.030, 0.030), (-0.006, 0.042), (0.016, 0.028), (0.038, 0.044), (0.058, 0.028))])
        self.add(up, PALE, bone="head", res=0.0055)
        self.add(low, PALE, bone="jaw", res=0.0055)

    def hat(self, r):
        h = Hat()
        o = r.order.index

        def weights(v):
            q = h.local(v)
            l = length(q[:, :2])
            a = (np.arctan2(q[:, 1], q[:, 0]) / TAU * RIMS) % RIMS
            i = np.floor(a).astype(int) % RIMS
            f = a - np.floor(a)
            w = step(l, 0.13, 0.30)
            ids = np.stack([np.full(len(v), o("hat")), o("rim0") + i, o("rim0") + (i + 1) % RIMS, np.zeros(len(v), int)], 1)
            return ids, np.stack([1 - w, w * (1 - f), w * f, 0 * w], 1).astype(F)

        def worn(p):
            q = h.local(p)
            a, l, _ = h.polar(q)
            streak = noise(np.stack([np.cos(a) * 11, np.sin(a) * 11, l * 3], 1), 1.0, 31, 2)
            return np.clip(step(noise(p, 7, 5, 3), 0.05, 0.5) + step(streak, 0.05, 0.45) * step(l, 0.05, 0.2), 0, 1)

        gills = lambda p: h.under(p) * step(np.sin(np.arctan2(*(h.local(p)[:, [1, 0]]).T) * 34 + 1.5 * noise(h.local(p), 5, 9)), 0.2, 0.9)
        self.add(h.field, "team:cloth", weights=weights, res=0.0085, ao=h.skin, edge=0.9, wash=0.9,
                 over=[(worn, "team_dark:cloth", 0.50), (h.cracks, "#c9b78e:skin", 0.75), (h.edge, "team_dark:cloth", 0.88), (h.hem, "#17121c:cloth", 0.72), (h.wart.grow(0.004), "team_light:skin", 0.85),
                       (h.under, GILL), (gills, "#6d5c40:skin", 0.75)])
        # Collar of torn skin where the stem goes into the cap.
        self.wood(roots([(0, -0.02, 1.13), (0, 0.0, 1.22), (0, 0.02, 1.30)], 0.028, 7, [0.075, 0.085, 0.15], 0.3, 110, taper=0.8), 110, bone="head")

    def growth(self, r):
        def shelf(at, out, size, tilt=0.0):
            """Bracket fungus: half a disc in rings that grows out of the bark."""
            o = unit((out[0], out[1], 0))
            m = np.stack([np.cross((0, 0, 1.0), o), o, (0, 0, 1.0)], 1)  # x along the bark, y outwards
            m = (m @ rot(tilt, 0, 0)).astype(F)
            f = ell((0, 0, 0), (size, size * 0.85, size * 0.36)).disp(lambda p: 0.006 * np.sin(length(p[:, :2]) / size * 19), 0.01)
            f = f.both(field(lambda p: -p[:, 2] - 0.10 * size), 0.01).at(at, m)
            rings = lambda p, at=np.asarray(at, F): length(p - at) / size
            return f, rings

        for i, (bone, at, out, size, tilt) in enumerate((("armL", (0.225, 0.075, 1.02), (1, 0.2), 0.115, 10), ("armL", (0.275, 0.09, 0.945), (0.9, 0.5), 0.066, 6), ("armR", (-0.235, 0.05, 1.03), (-1, -0.15), 0.125, 10), ("armR", (-0.28, 0.06, 0.945), (-1, 0.1), 0.095, 6),
                                                          ("chest", (0.105, 0.225, 1.00), (0.5, 1), 0.088, 14), ("chest", (-0.055, 0.265, 0.885), (-0.4, 1), 0.080, 8), ("spine", (0.065, 0.225, 0.765), (0.5, 1), 0.066, 4), ("shinR", (-0.205, 0.02, 0.27), (-1, 0.1), 0.050, 4), ("thighL", (0.175, 0.03, 0.47), (1, 0.2), 0.052, 4))):
            f, rings = shelf(at, out, size, tilt)
            self.add(f, "#96805c:skin", bone=bone, res=0.0075, edge=1.1, over=[(lambda p, g=rings: step(np.sin(g(p) * 17), 0.1, 0.7), "#5b4a35:skin", 0.7), (lambda p, g=rings: step(g(p), 0.84, 0.94), "#cfc097:skin")])
        for i, (at, size) in enumerate((((-0.105, 0.225, 0.985), 0.066), ((0.075, 0.255, 0.905), 0.058), ((-0.060, 0.235, 0.795), 0.050))):
            f = ball(at, size).u(ball(np.add(at, (0.045, 0.02, 0.035)), size * 0.55), ball(np.add(at, (-0.040, 0.015, -0.035)), size * 0.5), k=0.02).disp(lambda p: 0.004 * noise(p, 26, i, 2), 0.01)
            pore = lambda p, i=i: step(cells(p, 26, i)[0], 0.013, 0.007)
            self.add(f, "#a3ad3c:gem:0.12", bone=f"sac{i}", res=0.0075, over=[(lambda p: step(noise(p, 11, 4, 2), 0.0, 0.4), "#5e6a22:gem:0.05", 0.7), (pore, "#dcff66:glow:1.4")])

    def rags(self, r):
        hips = self.core.u(ell((0, 0.10, 0.60), (0.135, 0.105, 0.09)), k=0.05).grow(0.022)
        edge = lambda u, v, s: np.maximum(step(u, 0.90, 0.97), np.maximum(step(v, 0.08, 0.04), step(v, 0.92, 0.96)))
        worn = lambda u, v, s: step(noise(np.stack([u * 5, v * 4, s], 1), 1.0, 5, 2), 0.1, 0.45)
        one = one_bone(r, "pelvis")
        for y, w, l, seed in ((-0.055, 0.215, 0.36, 3), (0.255, -0.27, 0.40, 9)):
            g = hug(sheet((0, y, 0.665), (0, 0.06 * np.sign(y), -l), (w, 0, 0), nu=9, nv=6, taper=1.2), hips, 0.012)
            self.drape(g, (1, 0.8, 0.3) + (0,) * 6, "team", inside="team_dark", nu=36, nv=26, thick=0.012, pleats=pleats(2, 0.012, 0.1), hem=ragged(0.40, 7, seed), weights=one, over=[(worn, "team_dark", 0.6), (edge, "team_dark", 0.8)], air=0.7)
        belt = hips.grow(0.004).both(field(lambda p: np.abs(p[:, 2] - 0.655 - 0.12 * (p[:, 1] - 0.10)) - 0.020), 0.008)
        self.add(belt.disp(lambda p: 0.006 * np.sin(np.arctan2(p[:, 0], p[:, 1] - 0.10) * 26 + p[:, 2] * 150), 0.01), "#7c6a48:leather", bone="pelvis", res=0.0085)

    # ---- movement -------------------------------------------------------------------------

    #: at rest: crouched, claws spread before the body, the head pushed forward
    BASE = dict(pelvis=(0, 0.05, -0.055), hips=(10, 0, -6), spine=(8, 0, 0), chest=(10, 0, 4), neck=(-6, 0, 0), head=(-30, 0, -14), jaw=(8, 0, 0), handL=(0.43, -0.34, 0.80), handR=(-0.45, -0.30, 0.70),
                aimL=(-0.75, -0.35, 0.5), aimR=(0.75, -0.35, 0.5), edgeL=(-0.10, -0.90, 0.10), edgeR=(-0.15, -0.9, 0.10), elbowL=(0.9, 0.6, -0.2), elbowR=(-0.9, 0.6, -0.2), footL=(0.05, -0.12, 0), footR=(-0.05, 0.08, 0),
                yawL=(16,), yawR=(-20,), kneeL=(0.45, -1, 0), kneeR=(-0.45, -1, 0), fold=(0.0,), flap=(0.0, 0.0), wilt=(0.0,), hat_xyz=(0, 0, 0))

    def clips(self):
        B = self.BASE
        stride, duty = 0.50, 0.54
        self.CELL_WAY = stride / duty
        w = lambda t, ph=0.0: math.sin(TAU * (t + ph))

        def alive(p, t):
            return add(p, chest=(0, 2.0 * w(t), 0), head=(1.5 * w(t, 0.3), -2.5 * w(t, 0.1), 5 * w(t, 0.2)), hat=(1.5 * w(t, 0.15), 1.5 * w(t, -0.1), 0), fold=(3.0 * w(t, -0.2),), jaw=(4 * w(2 * t), 0, 0),
                       handL=(0, 0.012 * w(t), 0.018 * w(t, 0.2)), handR=(0, 0.012 * w(t, 0.5), 0.018 * w(t, 0.6)), edgeL=(0, 0, 0.12 * w(t, 0.1)), edgeR=(0, 0, 0.12 * w(t, 0.5)))

        def stalk(f):
            t = f / 12
            p = walk(B, t, stride=stride, lift=0.12, bounce=0.030, sway=0.045, lean=8, crouch=0.045, arms=0.13, duty=duty, turn=14, roll=0.8, head=0.8)
            side, up = w(t, 0.05), math.cos(2 * TAU * (t - 0.10))
            return add(p, chest=(0, 5 * side, 0), head=(0, -4 * w(t, -0.05), 0), hat=(3.5 * math.cos(2 * TAU * (t - 0.24)), -5.0 * w(t, -0.12), 0), fold=(6 * math.cos(2 * TAU * (t - 0.30)),), flap=(-5 * w(t, -0.16), 0),
                       jaw=(4 * up, 0, 0), handL=(0, 0, 0.02 * up), handR=(0, 0, 0.02 * up))

        attack = Track(B, [
            (2.6, dict(pelvis=(0, 0.12, -0.10), hips=(0, 0, 10), spine=(-8, 0, 10), chest=(-12, 0, 16), head=(-8, 0, -30), jaw=(22, 0, 0), handL=(0.62, -0.06, 1.16), handR=(-0.64, -0.02, 1.12), edgeL=(0.1, -0.1, 1), edgeR=(-0.1, -0.1, 1),
                       aimL=(-1, -0.2, 0.1), aimR=(1, -0.2, 0.1), elbowL=(1, 0.2, 0.0), elbowR=(-1, 0.2, 0.0), footL=(0.05, -0.16, 0.0), fold=(-8,))),
            (4.3, dict(pelvis=(0, 0.13, -0.11), chest=(-17, 0, 18), handL=(0.60, 0.06, 1.34), handR=(-0.62, 0.12, 1.30), edgeL=(0.1, 0.3, 1), edgeR=(-0.1, 0.3, 1), footL=(0.05, -0.24, 0.09), hat=(-6, 0, 0))),
            (6.0, dict(pelvis=(0, -0.12, -0.12), hips=(22, 0, -10), spine=(14, 0, -6), chest=(18, 0, -8), head=(-50, 0, -10), jaw=(30, 0, 0), handL=(0.26, -0.50, 1.32), handR=(-0.30, -0.50, 1.24), edgeL=(-0.25, -0.85, 0.45), edgeR=(0.25, -0.85, 0.40),
                       aimL=(-0.8, -0.3, 0.3), aimR=(0.8, -0.3, 0.3), elbowL=(1, 0.2, 0.3), elbowR=(-1, 0.2, 0.3), footL=(0.05, -0.36, 0), pitchR=(30,), fold=(14,), hat=(8, 0, 0))),
            (7.5, dict(pelvis=(0, -0.13, -0.16), chest=(24, 0, -10), handL=(0.05, -0.54, 0.94), handR=(-0.10, -0.50, 0.86), edgeL=(-0.6, -0.8, -0.3), edgeR=(0.6, -0.8, -0.3), head=(-44, 0, 0), jaw=(20, 0, 0), fold=(-6,), hat=(-5, 0, 0))),
            (9.6, dict(pelvis=(0, -0.03, -0.09), hips=(14, 0, -8), chest=(14, 0, 0), handL=(0.36, -0.34, 0.68), handR=(-0.38, -0.32, 0.62), fold=(3,), hat=(2, 0, 0), pitchR=(8,), footL=(0.05, -0.22, 0))),
        ], 12, lag=dict(head=0.25, hat=0.5, fold=0.5))

        def sacs(f):
            """The sacs swell and burst; what is left of them hangs empty."""
            k = 1 + 0.45 * smooth(f, 0.0, 2.2) - 1.05 * smooth(f, 2.4, 3.6)
            return {f"sac{i}_size": k for i in range(3)}

        falling = Track(B, [
            (1.6, dict(pelvis=(0, 0.10, -0.03), chest=(-16, 4, 10), spine=(-8, 0, 0), head=(-20, 8, 10), jaw=(34, 0, 0), fold=(-16,), handL=(0.50, -0.16, 1.05), handR=(-0.50, -0.10, 1.00), edgeL=(0.5, -0.4, 0.7), edgeR=(-0.5, -0.4, 0.7))),
            (4.0, dict(pelvis=(0, 0.05, -0.33), hips=(24, 0, -6), spine=(20, 0, 0), chest=(22, 0, 0), head=(6, 0, 0), jaw=(10, 0, 0), fold=(40,), hat=(4, 6, 0), handL=(0.44, -0.42, 0.50), handR=(-0.44, -0.38, 0.46), handLspace=(1,), handRspace=(1,), edgeL=(0.4, -0.8, -0.5), edgeR=(-0.4, -0.8, -0.5),
                       kneeL=(1.0, -0.8, 0), kneeR=(-1.0, -0.8, 0), pitchL=(30,), pitchR=(40,))),
            (6.4, dict(pelvis=(0, 0.10, -0.43), hips=(50, 0, -6), spine=(20, 0, 0), chest=(4, 4, 0), head=(-60, 12, -8), fold=(30,), flap=(-10, 14), hat=(6, 10, 10), hat_xyz=(0, -0.02, 0.02), handL=(0.56, -0.60, 0.20), handR=(-0.50, -0.66, 0.20),
                       aimL=(-1, 0.2, 0), aimR=(1, 0.2, 0), edgeL=(0.45, -1, 0), edgeR=(-0.25, -1, 0), wilt=(0.7,))),
            (8.2, dict(fold=(35,), flap=(-14, 18), hat=(10, 16, 10), wilt=(1.0,), hat_xyz=(0, -0.03, 0.03))),
        ], 10, end=False, lag=dict(hat=0.4))

        return dict(
            idle=idle(B, seconds=1.6, amount=1.6, wind=(0.4, 0.9, 0), extra=alive),
            walk=Clip(12, 0.66, stalk, loop=True, wind=(0.1, 1.1, 0)),
            attack=Clip(12, 0.70, attack, wind=(0.3, 0.8, 0)),
            death=Clip(10, 1.0, lambda f: {**falling.at(f), **sacs(f)}, views=("front",)),
        )

    def portrait(self):
        return dict(self.BASE, handL=(0.48, -0.36, 0.98), edgeL=(0.10, -0.45, 0.85), handR=(-0.50, -0.38, 0.84), head=(-24, 0, -6), jaw=(16, 0, 0)), (0.6, 0.9, 0)
