# SPDX-License-Identifier: GPL-3.0-or-later
"""The human body: joints from a few measures, muscles as soft shapes, weights, hands, head.

`Body(...)` is a `Human` rig with a sculpted figure on it. Clothes and armour are made from the same shapes:
`body.skin` (everything), `body.torso`, `body.legs`, `body.arm('L')`, ... are fields that can be grown and cut.
"""
import math

import numpy as np

from .rig import Human, unit
from .sdf import F, S, ball, box, cap, chain, ell, smax, smin, step, union, v3


class Body(Human):
    """Measures (1 = athletic man of 2.0 units, seven heads tall):
    `muscle` thickness of all muscles, `shoulders`, `chest`, `waist`, `hips` widths, `arms`, `legs` thickness of the
    limbs, `leg` and `armlen` lengths, `head` size, `neck` length, `fem` 0..1 female forms, `belly`, `hunch` degrees."""

    def __init__(self, height=2.0, muscle=1.0, shoulders=1.0, chest=1.0, waist=1.0, hips=1.0, arms=1.0, legs=1.0,
                 leg=1.0, armlen=1.0, head=1.0, neck=1.0, fem=0.0, belly=0.0, hands=1.08):
        super().__init__()
        self.m = muscle
        self.opt = dict(sh=shoulders, ch=chest, wa=waist, hi=hips, ar=arms, le=legs, fem=fem, belly=belly)
        self.k = k = height / 2.0
        self.head_size = head * k
        self.hand_scale = hands * k
        crotch = 0.97 * leg
        up = crotch - 0.97  # longer legs carry the trunk upwards
        z = lambda v: (v + up) * k
        self.up = up
        sx = (0.232 - 0.03 * fem) * shoulders
        hx = (0.098 + 0.008 * fem) * hips
        b = self.bone
        b("root")
        b("pelvis", "root", (0, 0.005 * k, z(1.02)))
        b("spine", "pelvis", (0, 0.015 * k, z(1.13)))
        b("chest", "spine", (0, 0.02 * k, z(1.30)))
        b("neck", "chest", (0, 0.03 * k, z(1.61)))
        self.neck_up = nu = 0.03 * (neck - 1)
        b("head", "neck", (0, 0.012 * k, z(1.735 + nu)))
        b("jaw", "head", (0, -0.0 * k, z(1.80 + nu)))
        a = math.radians(48)
        u, f = 0.325 * armlen, 0.285 * armlen
        for s, m in (("L", 1), ("R", -1)):
            b(f"clav{s}", "chest", (m * 0.03 * k, 0.0, z(1.58)))
            p = np.array([sx, 0.02, 1.575 + up])
            b(f"arm{s}", f"clav{s}", p * (m * k, k, k))
            p = p + np.array([math.cos(a) * u, 0.02, -math.sin(a) * u])
            b(f"fore{s}", f"arm{s}", p * (m * k, k, k))
            p = p + np.array([math.cos(a) * f, -0.035, -math.sin(a) * f])
            b(f"hand{s}", f"fore{s}", p * (m * k, k, k))
            b(f"thigh{s}", "pelvis", (m * hx * k, 0.005 * k, z(0.985)))
            b(f"shin{s}", f"thigh{s}", (m * (hx + 0.018) * k, -0.008 * k, 0.525 * leg * k))
            b(f"foot{s}", f"shin{s}", (m * (hx + 0.030) * k, 0.035 * k, 0.095 * k))
            b(f"toe{s}", f"foot{s}", (m * (hx + 0.045) * k, -0.085 * k, 0.028 * k))
        self.parts = []  # (bone, field)
        self._torso()
        self._limbs()
        self.finish()

    # ---- shapes ---------------------------------------------------------------------------

    def add(self, bone, field, mirror=True):
        """Adds a shape to the body; `...L` shapes are mirrored to the right side."""
        self.parts.append((bone, field))
        if bone.endswith("L") and mirror:
            self.parts.append((bone[:-1] + "R", field.flip()))

    def _p(self, x, y, z):
        """A place given in the measures of the standard man (trunk)."""
        return v3(x * self.k, y * self.k, (z + self.up) * self.k)

    def _e(self, x, y, z, rx, ry, rz, turn=None):
        k = self.k
        return ell(self._p(x, y, z), (rx * k, ry * k, rz * k), turn)

    def _torso(self):
        o, m, k = self.opt, self.m, self.k
        fem, ch, sh, wa, hi = o["fem"], o["ch"], o["sh"], o["wa"], o["hi"]
        e, p, add = self._e, self._p, self.add
        add("chest", e(0, 0.012, 1.42, 0.158 * ch, 0.112 * ch, 0.185))
        add("chest", cap(p(-0.115 * sh, 0.02, 1.565), p(0.115 * sh, 0.02, 1.565), 0.062 * k * ch))
        for s in (1, -1):
            if fem < 0.5:
                add("chest", e(s * 0.078 * ch, -0.070 * ch, 1.482, 0.092 * ch, 0.040 * (0.6 + 0.4 * m), 0.060, (14, s * 16, 0)))
            else:
                add("chest", e(s * 0.068 * ch, -0.088 * ch, 1.425, 0.062, 0.062, 0.064, (12, 0, s * 12)))
            add("chest", e(s * 0.112 * ch, 0.035, 1.40, 0.046 * (0.5 + 0.5 * m), 0.066 * (0.6 + 0.4 * m), 0.165, (0, s * 13, 0)))
            add("chest", cap(p(s * 0.02, 0.045, 1.69), p(s * 0.165 * sh, 0.03, 1.60), 0.042 * m * k, 0.034 * m * k))
            add("chest", e(s * 0.075, 0.085, 1.50, 0.065, 0.035 * m, 0.09, (0, s * 16, 0)))
        w = wa * (1 - 0.13 * fem)
        add("spine", e(0, 0.0, 1.19, 0.122 * w, 0.090 * w, 0.17))
        for s in (1, -1):
            if fem < 0.5:
                for z, r in ((1.275, 0.030), (1.205, 0.030), (1.13, 0.034)):
                    add("spine", e(s * 0.031, -0.078 * w, z, 0.031, 0.016 * m, r))
            add("spine", e(s * 0.098 * w, -0.005, 1.125, 0.042, 0.07, 0.085, (0, s * 8, 0)))
            add("spine", cap(p(s * 0.028, 0.082, 1.10), p(s * 0.03, 0.092, 1.40), 0.026 * k))
        if o["belly"]:
            add("spine", e(0, -0.045, 1.15, 0.15 * o["belly"], 0.13 * o["belly"], 0.15 * o["belly"]))
        hw = hi * (1 + 0.06 * fem)
        add("pelvis", e(0, 0.01, 1.03, 0.150 * hw, 0.102, 0.090))
        for s in (1, -1):
            add("pelvis", e(s * 0.07 * hw, 0.068, 0.985, 0.076 * hw, 0.068, 0.082))
        nz = 1.735 + self.neck_up
        nr = 0.056 * (1 - 0.18 * fem) * (0.55 + 0.45 * m)
        add("neck", cap(p(0, 0.03, 1.585), p(0, 0.012, nz + 0.03), nr * 1.12 * k, nr * k))
        for s in (1, -1):
            add("neck", cap(p(s * 0.018, -0.028, 1.60), p(s * 0.048, 0.02, nz + 0.05), 0.016 * k, 0.018 * k))

    def _limbs(self):
        o, m, k = self.opt, self.m, self.k
        at = self.at
        ar, le = o["ar"] * (0.5 + 0.5 * m) * (1 - 0.15 * o["fem"]), o["le"] * (0.65 + 0.35 * m)
        sh, el, wr = at("armL"), at("foreL"), at("handL")
        d, dn = unit(el - sh), unit(np.cross(unit(el - sh), (0, -1.0, 0)))
        front = np.array([0, -1.0, 0])
        add = self.add
        r = 0.045 * ar * k
        add("armL", cap(sh, el, r * 1.05, r * 0.82))
        turn = (0, 48, 0)
        add("armL", ell(sh + d * 0.035 * k + np.array([0.006, 0, 0.004]) * k, np.array([0.098, 0.066, 0.060]) * k * (0.35 + 0.65 * m * o["ar"]), turn))
        add("armL", ell((sh + el) / 2 + front * 0.020 * k + d * 0.02 * k, np.array([0.082, 0.036 * ar * (0.4 + 0.6 * m), 0.037 * ar]) * k, turn))
        add("armL", ell((sh + el) / 2 - front * 0.022 * k - d * 0.01 * k, np.array([0.095, 0.036 * ar * (0.4 + 0.6 * m), 0.038 * ar]) * k, turn))
        f = unit(wr - el)
        add("foreL", cap(el, wr, 0.037 * ar * k, 0.027 * ar * k))
        add("foreL", ell(el + f * 0.085 * k, np.array([0.098, 0.043 * ar, 0.041 * ar]) * k, turn))
        hip, kn, an = at("thighL"), at("shinL"), at("footL")
        add("thighL", cap(hip - (0, 0, 0.02 * k), kn, 0.083 * le * k, 0.050 * le * k))
        add("thighL", ell(hip * 0.55 + kn * 0.45 + np.array([0.018, -0.028, 0]) * k, np.array([0.062, 0.058, 0.185]) * k * (le, le, 1)))
        add("thighL", ell(hip * 0.6 + kn * 0.4 + np.array([0.0, 0.034, 0]) * k, np.array([0.060, 0.050, 0.17]) * k * (le, le, 1)))
        add("shinL", ell(kn + np.array([0, -0.012, 0.0]) * k, np.array([0.046, 0.050, 0.062]) * k * le))
        add("shinL", cap(kn, an, 0.047 * le * k, 0.034 * le * k))
        add("shinL", ell(kn * 0.70 + an * 0.30 + np.array([0.004, 0.030, 0]) * k, np.array([0.054 * le, 0.050 * le, 0.115]) * k))
        a, t = at("footL"), at("toeL")
        add("footL", union([ell(a + np.array([0, 0.012, -0.05]) * k, np.array([0.036, 0.048, 0.048]) * k),
                            cap(a + np.array([0, -0.01, -0.03]) * k, t + np.array([0, 0.015, 0.012]) * k, 0.044 * k, 0.034 * k)], 0.03 * k))
        add("toeL", union([ell(t + np.array([-0.012, -0.03, -0.004]) * k, np.array([0.034, 0.06, 0.026]) * k),
                           ell(t + np.array([0.020, -0.022, -0.006]) * k, np.array([0.030, 0.052, 0.022]) * k)], 0.02 * k))

    # ---- fields and weights ---------------------------------------------------------------

    def of(self, *bones, k=0.035, grow=0.0):
        """Field of the shapes on these bones (`arm` = both sides)."""
        p = [f for b, f in self.parts if b in bones or b[:-1] in bones]
        r = union(p, k * self.k)
        return r.grow(grow) if grow else r

    def finish(self):
        """To be called again after shapes were added."""
        # The sole is flat.
        self.skin = self.of(*self.bones)
        flat = self.skin.f
        self.skin.f = lambda p: smax(flat(p), 0.004 - p[:, 2], 0.01)
        self.torso = self.of("chest", "spine", "pelvis")
        self.trunk = self.of("chest", "spine", "pelvis", "arm", "thigh", "neck")
        self.legs = self.of("thigh", "shin", "pelvis")
        names = sorted({b for b, _ in self.parts}, key=self.order.index)
        self._w = [(self.order.index(b), union([f for c, f in self.parts if c == b], 0.02)) for b in names]

    def arm_of(self, side):
        return self.of(f"arm{side}", f"fore{side}")

    def leg_of(self, side):
        return self.of(f"thigh{side}", f"shin{side}")

    def weights(self, p, soft=0.028, only=None):
        """(bones, weights) of the four strongest bones per point: near which muscles does it lie?"""
        rows = [(i, f) for i, f in self._w if only is None or self.order[i] in only or self.order[i][:-1] in only]
        d = np.stack([f(p) for _, f in rows], 1)
        w = np.exp(-(d - d.min(1, keepdims=True)) / (soft * self.k))
        ids = np.array([i for i, _ in rows])
        top = np.argsort(-w, 1)[:, :4]
        ww = np.take_along_axis(w, top, 1)
        ww[ww < 0.02] = 0
        ww = ww / ww.sum(1, keepdims=True)
        if ww.shape[1] < 4:
            pad = 4 - ww.shape[1]
            top, ww = np.pad(top, ((0, 0), (0, pad))), np.pad(ww, ((0, 0), (0, pad)))
        return ids[np.minimum(top, len(ids) - 1)], ww.astype(F)

    def capsules(self, grow=0.0):
        """Rough body for cloth to collide with: (bone, a, b, ra, rb)."""
        k, o = self.k, self.opt
        p = self._p
        out = []
        for s in (1, -1):
            out.append(("chest", p(s * 0.055, 0.012, 1.34), p(s * 0.085, 0.022, 1.54), 0.098 * k * o["ch"], 0.082 * k * o["ch"]))
            out.append(("pelvis", p(s * 0.06, 0.03, 0.99), p(s * 0.045, 0.01, 1.2), 0.098 * k * o["hi"], 0.085 * k * o["wa"]))
        for s in "LR":
            out.append((f"thigh{s}", self.at(f"thigh{s}"), self.at(f"shin{s}"), 0.09 * k * o["le"], 0.062 * k * o["le"]))
            out.append((f"shin{s}", self.at(f"shin{s}"), self.at(f"foot{s}"), 0.062 * k * o["le"], 0.05 * k * o["le"]))
            out.append((f"arm{s}", self.at(f"arm{s}"), self.at(f"fore{s}"), 0.062 * k * o["ar"], 0.05 * k * o["ar"]))
            out.append((f"foot{s}", self.at(f"foot{s}"), self.at(f"toe{s}"), 0.05 * k, 0.045 * k))
        return [(b, x, y, a + grow, c + grow) for b, x, y, a, c in out]

    # ---- hands ----------------------------------------------------------------------------

    def hand(self, side, shape="grip", scale=1.0, thick=1.0, claws=0.0):
        """Field of a hand in the rest pose. `shape`: 'grip' (fist around a shaft), 'open' (spread), 'relaxed', 'claw',
        'cup' (palm up holding something), 'point'. `thick` > 1 for gauntlets, `claws` = length of nails."""
        t, f = self.hand_axes(side)
        k = 1 if side == "L" else -1
        n = np.cross(f, t) * k
        w = self.at(f"hand{side}")
        s = self.hand_scale * scale
        q = lambda a, b, c: w + (f * a + t * b + n * c) * s
        r = 0.0125 * thick * s
        parts = [box(q(0.052, 0.0, 0.0), np.array([0.082, 0.082, 0.034 * thick]) * s, 0.015 * s, np.stack([f, t, n], 1).astype(F)),
                 ell(q(0.035, 0.030, 0.012), np.array([0.034, 0.022, 0.020]) * s * thick, np.stack([f, t, n], 1).astype(F))]
        rows = [(0.034, 1.0), (0.0115, 1.07), (-0.0115, 1.0), (-0.034, 0.84)]
        curls = dict(grip=(80, 95, 60), relaxed=(28, 38, 22), open=(4, 10, 8), claw=(-8, 58, 42), cup=(18, 28, 22), point=(80, 95, 60))
        tips = []
        for i, (b, ln) in enumerate(rows):
            c = curls[shape]
            if shape == "point" and i == 0:
                c = (0, 4, 4)
            fan = {"open": (6, 2, -3, -9), "claw": (8, 3, -4, -11), "cup": (6, 2, -3, -8)}.get(shape, (0, 0, 0, 0))[i]
            x, y, zz, a = 0.092, b, 0.002, 0.0
            pts = [q(x, y, zz)]
            for seg, bend in zip((0.042, 0.027, 0.022), c):
                a += math.radians(bend)
                x += seg * ln * math.cos(a)
                y += seg * ln * math.sin(math.radians(fan)) * 1.6
                zz += seg * ln * math.sin(a)
                pts.append(q(x, y, zz))
            parts.append(chain(pts, [r * 1.12, r, r * 0.82], n=3))
            tips.append((pts[-1], unit(pts[-1] - pts[-2])))
        th = {"grip": [(0.018, 0.034, 0.010), (0.045, 0.052, 0.036), (0.078, 0.040, 0.066), (0.100, 0.022, 0.074)],
              "point": [(0.018, 0.034, 0.010), (0.045, 0.052, 0.036), (0.078, 0.034, 0.060), (0.095, 0.010, 0.066)],
              "claw": [(0.018, 0.034, 0.010), (0.038, 0.066, 0.026), (0.062, 0.076, 0.050), (0.080, 0.064, 0.070)]}.get(
            shape, [(0.018, 0.034, 0.008), (0.040, 0.064, 0.016), (0.068, 0.080, 0.022), (0.090, 0.086, 0.024)])
        pts = [q(*c) for c in th]
        parts.append(chain(pts, [r * 1.35, r * 1.2, r * 0.95], n=3))
        tips.append((pts[-1], unit(pts[-1] - pts[-2])))
        hand = union(parts, 0.012 * s)
        if claws:
            for a, d in tips:
                hand = hand.u(cap(a, a + d * claws * s + n * claws * 0.35 * s, r * 0.85, r * 0.12), k=0.004)
        return hand.u(cap(w - f * 0.02 * s, w + f * 0.03 * s, 0.027 * s * thick, 0.026 * s * thick), k=0.02 * s)

    # ---- head -----------------------------------------------------------------------------

    def head(self, fem=None, brow=1.0, jaw=1.0, cheek=1.0, nose=1.0, age=0.0, mouth=0.0, ears=1.0, gaunt=0.0):
        """Field of a head with a sculpted face. `brow` weight of the frown, `jaw` width, `gaunt` hollow cheeks, `mouth`
        how far it is open, `ears` 0 = none, > 1.2 = pointed (elves). Eyes: see `eyes`."""
        fem = self.opt["fem"] if fem is None else fem
        s = self.head_size
        c = self.at("head")
        # Head coordinates: x left, y back, z up from the skull base; the crown is at 0.265.
        q = lambda x, y, z: c + np.array([x, y, z]) * s
        e = lambda x, y, z, a, b, d, turn=None: ell(q(x, y, z), np.array([a, b, d]) * s, turn)
        jw = jaw * (1 - 0.24 * fem)
        skull = union([e(0, 0.018, 0.156, 0.082, 0.104, 0.100), e(0, -0.022, 0.125, 0.074, 0.074, 0.088)], 0.03 * s)
        face = skull.u(e(0, -0.040, 0.050, 0.052 * jw, 0.050, 0.052), k=0.045 * s)
        face = face.u(e(0, -0.076, 0.010, 0.026 * jw, 0.022, 0.020), k=0.028 * s)  # chin
        for d in (1, -1):
            face = face.u(cap(q(d * 0.062 * jw, 0.012, 0.062), q(d * 0.026 * jw, -0.066, 0.008), 0.017 * s, 0.014 * s), k=0.03 * s)
            face = face.u(e(d * 0.047, -0.058, 0.093, 0.026 * cheek, 0.021, 0.016, (0, d * 22, d * 30)), k=0.045 * s)
        for d in (1, -1):  # sockets
            face = face.cut(e(d * 0.032, -0.099, 0.123, 0.024, 0.022, 0.0155 + 0.002 * fem, (0, -d * 6, 0)), 0.018 * s)
            if gaunt:
                face = face.cut(e(d * 0.056, -0.066, 0.052, 0.012, 0.024, 0.024 * gaunt, (0, 0, d * 30)), 0.045 * s)
        bw = brow * (1 - 0.6 * fem)
        if bw > 0:
            for d in (1, -1):
                face = face.u(chain([q(d * 0.008, -0.097, 0.140), q(d * 0.034, -0.094, 0.149), q(d * 0.062, -0.070, 0.147)], [0.0115 * s * bw, 0.010 * s * bw, 0.006 * s * bw], n=4), k=0.026 * s)
        n = nose * (1 - 0.2 * fem)
        face = face.u(cap(q(0, -0.090, 0.132), q(0, -0.114 - 0.006 * n, 0.086), 0.0085 * s, 0.0125 * s * n), k=0.012 * s)
        for d in (1, -1):
            face = face.u(e(d * 0.011 * n, -0.104, 0.082, 0.009, 0.010, 0.007), k=0.008 * s)
        for side in "LR":  # lids: a skin over the eyeball with an almond opening
            c0, r = self.eye(side)
            d = 1 if side == "L" else -1
            slit = ell(c0 + np.array([d * 0.002, -r / s, -0.0015]) * s, np.array([0.0185, 0.03, 0.0066 + 0.0022 * fem]) * s, (0, -d * (5 + 7 * brow * (1 - fem)), 0))
            face = face.u(ball(c0, r * 1.16).cut(slit, 0.002 * s), k=0.008 * s)
            face = face.cut(slit.both(ball(c0, r * 1.5)), 0.002 * s)
        z = 0.048
        open_ = 0.018 * mouth
        lip = 1 + 0.35 * fem
        face = face.u(cap(q(-0.020, -0.089, z), q(0.020, -0.089, z), 0.010 * s), k=0.016 * s)
        for up in (1, -1):
            a = z + up * (0.0065 + open_) - (open_ if up < 0 else 0)
            face = face.u(chain([q(-0.024, -0.086, z), q(-0.009, -0.0985, a + 0.001), q(0.009, -0.0985, a + 0.001), q(0.024, -0.086, z)],
                                [0.003 * s, 0.0058 * s * lip, 0.0058 * s * lip, 0.003 * s], n=3), k=0.005 * s)
        face = face.cut(ell(q(0, -0.100, z - open_ * 0.6), np.array([0.025, 0.016 + 0.02 * mouth, 0.0022 + open_ * 1.1]) * s), 0.004 * s)
        if ears:
            for d in (1, -1):
                ear = e(d * 0.081, 0.010, 0.102, 0.008, 0.021, 0.032, (0, d * 12, d * 18))
                if ears > 1.2:
                    ear = ear.u(chain([q(d * 0.080, 0.012, 0.112), q(d * 0.098, 0.040, 0.142), q(d * 0.122, 0.085, 0.175 * min(1.3, ears / 1.5))],
                                      [0.017 * s, 0.013 * s, 0.002 * s], n=4), k=0.02 * s)
                face = face.u(ear, k=0.010 * s)
        return face

    def eye(self, side, r=0.0165):
        """Centre of an eyeball and its radius in the rest pose."""
        d = 1 if side == "L" else -1
        s = self.head_size
        return self.at("head") + np.array([d * 0.0325, -0.0775, 0.1215]) * s, r * s

    def eyes(self, r=0.0165):
        return ball(*self.eye("L", r)) | ball(*self.eye("R", r))

    def eye_paint(self, iris="#3a2a1a", white="#cfc6b8", look=(0.0, 0.0), size=1.0):
        """`over` list for `eyes`: iris and pupil."""
        out = []
        for rr, c in ((0.0105, iris + ":gem"), (0.0058, "#050507:gem")):
            fs = []
            for s in "LR":
                c0, r = self.eye(s)
                p = c0 + unit([look[0], -1, look[1]]) * r
                fs.append(ball(p, rr * size * self.head_size))
            out.append((fs[0] | fs[1], c))
        return out
