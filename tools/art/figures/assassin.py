# SPDX-License-Identifier: GPL-3.0-or-later
"""Assassin: lean shadow in a long black leather coat, thorned silver armour, two curved blades, scarf and lining in team colour."""
import math

import numpy as np

from hero.armor import along, between, lines, pauldron, piece, spiral
from hero.body import Body
from hero.cloth import holes, pleats, torn
from hero.dress import Hood, hug, strip
from hero.figure import Clip, Figure, idle
from hero.motion import Track, mix, smooth, walk
from hero.rig import frame, unit
from hero.sdf import S, ball, box, cap, chain, ell, field, noise, prism, smax, step, torus, union

COAT = "#2a2833:leather"
VEST = "#15141a:leather"
SHREDS = 14


def leaf(a, b, normal, width, thick=0.03, bend=0.0, wedge=None):
    """Pointed plate from `a` to `b` that faces `normal`; `bend` curves it sideways: thorns, blades, tassets."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    n = float(np.linalg.norm(b - a))
    z = (b - a) / n
    y = np.asarray(normal, float)
    y = unit(y - z * (y @ z))
    prof = [(0.0, 0.62), (0.18, 0.95), (0.36, 1.0), (0.6, 0.72), (0.82, 0.36), (1.0, 0.02)]
    mid = lambda t: bend * n * t * t
    pts = [(mid(t) - w * width / 2, t * n) for t, w in prof] + [(mid(t) + w * width / 2, t * n) for t, w in prof[::-1]]
    return prism(pts, thick, 0.0, a, np.stack([np.cross(y, z), y, z], 1).astype(np.float32), wedge=wedge or width * 0.42)


def skirt(b, a0, a1, top=1.17, bottom=0.25, r0=0.035, flare=0.22, squash=0.92, over=None, nu=12, nv=8, back=0.0):
    """Grid of a coat skirt between two angles (0 = back, 90 = the figure's left, 180 = front); outside is outside if `a0` > `a1`."""
    g = np.zeros((nu, nv, 3))
    for i in range(nu):
        u = i / (nu - 1)
        r = 0.125 + r0 + flare * u ** 1.2
        for j in range(nv):
            a = math.radians(a0 + (a1 - a0) * j / (nv - 1))
            g[i, j] = (math.sin(a) * r, 0.01 + math.cos(a) * r * squash + back * max(0, math.cos(a)) * u * u, (top + b.up) * (1 - u) + bottom * u)
    return hug(g * b.k, over or b.of("pelvis", "spine", "thigh", k=0.08), 0.012)


class Unit(Figure):
    HIT = 6
    COLLIDE_GROW = 0.030

    def build(self):
        b = self.body = self.rig = Body(muscle=0.92, shoulders=0.98, chest=0.94, waist=0.88, arms=0.98, legs=0.96, leg=1.03, armlen=1.02)
        for i in range(SHREDS):
            b.bone(f"shade{i}", "root", (0, 0, 1.0))
        self.clothes(b)
        self.armour(b)
        self.face(b)
        self.blades()
        self.cloth(b)
        self.shreds()

    # ---- form -----------------------------------------------------------------------------

    def clothes(self, b):
        # Quilted vest and trousers.
        rel, mark = lines([[(0.0, z), (0.05, z + 0.035), (0.11, z + 0.045)] for z in (1.22, 1.27, 1.32, 1.37, 1.42, 1.47)], 0.007, 0.006)
        self.add(b.of("chest", "spine", "pelvis", "thigh", "neck", grow=0.012).disp(rel, 0.01), VEST, res=0.009, edge=1.2)
        # Upper part of the coat, open in front; broad lapels in team colour with a silver edge.
        base = b.of("chest", "spine", "arm", "fore", "pelvis", k=0.05)
        up = b.up
        open_ = field(lambda p: smax(np.where(p[:, 1] < 0.03, 0.030 + 0.052 * step(p[:, 2] - up, 1.18, 1.50) - np.abs(p[:, 0]), -0.3), 1.14 + up - p[:, 2], 0.01))
        crease = lambda p: 0.006 * noise(p * np.array([1, 1, 2.6], np.float32), 9, 4, 2)
        c = piece(base, 0.026, open_, rim=0.016, height=0.012, relief=crease)
        lapel = field(lambda p: smax(smax(np.abs(p[:, 0]) - (0.085 + 0.055 * step(p[:, 2] - up, 1.18, 1.52)), p[:, 1] - 0.0, 0.0), p[:, 2] - 1.60 - up, 0.0))
        self.add(c.field, COAT, over=[(lapel, "team"), (c.rim, "silver")], only=("chest", "spine", "arm", "fore"), res=0.0085, edge=1.3)
        self.coat = base.grow(0.026)
        # High boots with straps.
        for s, k in (("L", 1), ("R", -1)):
            kn, an = b.at(f"shin{s}"), b.at(f"foot{s}")
            leg = b.leg_of(s)
            straps = lambda p, kn=kn, an=an: 0.008 * np.max([step(np.abs((kn[2] - p[:, 2]) / (kn[2] - an[2]) - t), 0.055, 0.04) for t in (0.34, 0.56, 0.78)], 0)
            bt = piece(leg, 0.022, along(kn, an, -0.05, 1.05), rim=0.016, height=0.010, relief=straps)
            self.add(bt.field, "leather_black", bone=f"shin{s}", res=0.010, edge=1.3, over=[(field(lambda p, f=straps: 0.004 - f(p)), "#3b3742:leather")])
            self.add(union([box((kn[0] * 0.5 + an[0] * 0.5 + k * 0.012, -0.055 - 0.012 * t, kn[2] + (an[2] - kn[2]) * t), (0.034, 0.03, 0.030), 0.006) for t in (0.34, 0.56, 0.78)]),
                     "silver", bone=f"shin{s}", res=0.008)
            foot = b.of(f"foot{s}", f"toe{s}", k=0.03).grow(0.014).both(field(lambda p: 0.002 - p[:, 2]), 0.008)
            self.add(foot, "leather_black", only=(f"foot{s}", f"toe{s}"), res=0.010, edge=1.3)
            t = b.at(f"toe{s}")
            self.add(leaf(t + (0, 0.05, 0.050), t + (k * 0.008, -0.105, 0.018), (0, -0.35, 1), 0.075, 0.026), "silver", bone=f"foot{s}", res=0.008)

    def armour(self, b):
        up = np.array([0, 0, b.up])
        # Breast ornament: thorned V below the throat and a spine of plates down the vest.
        v = union([leaf((k * 0.018, -0.128, 1.40) + up, (k * 0.150, -0.090, 1.565) + up, (0, -1, 0.2), 0.058, 0.03, k * -0.18) for k in (1, -1)]
                  + [leaf((k * 0.010, -0.128, 1.39) + up, (k * 0.075, -0.128, 1.27) + up, (0, -1, 0), 0.040, 0.026, k * 0.3) for k in (1, -1)]
                  + [leaf((0, -0.130, 1.43) + up, (0, -0.110, 1.22) + up, (0, -1, 0), 0.050, 0.034)])
        self.add(v, "silver", bone="chest", res=0.0075, over=[(ball((0, -0.150, 1.40) + up, 0.020), "team_light:gem:0.6")])
        # Belt with pointed tassets.
        hips = b.of("pelvis", "spine", "thigh", k=0.08)
        self.hips = hips
        belt = piece(hips, 0.047, between(1.115 + b.up, 1.185 + b.up), rim=0.012, height=0.006)
        self.add(belt.field, "leather_dark", over=[(belt.rim, "silver")], only=("pelvis", "spine"), res=0.009)
        plates = []
        for a, ln, w in ((180, 0.20, 0.10), (142, 0.17, 0.085), (218, 0.17, 0.085), (104, 0.20, 0.09), (256, 0.20, 0.09)):
            r = math.radians(a)
            n = np.array([math.sin(r), math.cos(r), 0])
            p = n * (0.185, 0.165, 0) + (0, 0.0, 1.15) + up
            plates.append(leaf(p, p + n * 0.045 - (0, 0, ln), n, w, 0.03))
        self.add(union(plates), "black_steel", bone="pelvis", res=0.0085, edge=1.6, size=1.5)
        self.add(union([leaf((k * 0.012, -0.190, 1.145) + up, (k * 0.115, -0.165, 1.205) + up, (0, -1, 0), 0.046, 0.03, k * -0.3) for k in (1, -1)] + [ell((0, -0.192, 1.145) + up, (0.030, 0.022, 0.036))]),
                 "silver", bone="pelvis", res=0.0075, over=[(ball((0, -0.213, 1.147) + up, 0.016), "team_light:gem:0.6")])
        for s, k in (("L", 1), ("R", -1)):
            sh, el, wr = b.at(f"arm{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            kn, an, hip = b.at(f"shin{s}"), b.at(f"foot{s}"), b.at(f"thigh{s}")
            d, f = unit(el - sh), unit(wr - el)
            out = np.array([k * abs(d[2]), 0, abs(d[0])])
            # Shoulder: dark lames with silver edges and a crown of thorns that sweeps back and up.
            p, edges = pauldron(b, s, 0.94, plates=4, flare=0.026)
            self.add(p, "black_steel", bone=f"arm{s}", over=[(edges, "silver")], res=0.008, edge=1.4)
            thorns = []
            for y, ln, w in ((-0.075, 0.15, 0.056), (-0.015, 0.25, 0.070), (0.050, 0.20, 0.062)):
                p0 = sh + out * 0.085 + d * 0.0 + (0, y, 0)
                thorns.append(leaf(p0, p0 + unit(out * 0.75 - d * 0.42 + (0, y * 5 + 0.12, 0)) * ln, (0, -1, 0.3), w, 0.036, -k * 0.22))
            for y, ln in ((-0.05, 0.13), (0.03, 0.13)):
                p0 = sh + out * 0.095 + d * 0.085 + (0, y, 0)
                thorns.append(leaf(p0, p0 + unit(out * 0.9 + d * 0.25 + (0, y * 4, 0)) * ln, (0, -1, 0.3), 0.05, 0.034, -k * 0.25))
            self.add(union(thorns, 0.01), "silver", bone=f"arm{s}", res=0.008)
            # Forearm: pointed bracer with three fins.
            arm = b.arm_of(s)
            br = piece(arm, 0.036, along(el, wr, 0.18, 0.98, slant=0.3, toward=(k * 0.6, 0.6, 0.5)), rim=0.015, height=0.008)
            self.add(br.field, "black_steel", bone=f"fore{s}", over=[(br.rim, "silver")], res=0.0085, edge=1.4)
            back = unit(np.array([k * 0.55, 0.75, 0.45]) - f * (np.array([k * 0.55, 0.75, 0.45]) @ f))
            fins = [leaf(el + f * t + back * 0.052, el + f * (t - 0.055) + back * h, np.cross(f, back), 0.062, 0.028) for t, h in ((0.205, 0.105), (0.145, 0.125), (0.085, 0.145))]
            self.add(union(fins, 0.008), "silver", bone=f"fore{s}", res=0.008)
            self.add(b.hand(s, "grip", 1.06, 1.18), "leather_black", bone=f"hand{s}", res=0.0075, edge=1.4)
            # Knee with a thorn, shin blade.
            knee = ell(kn + (0, -0.024, 0.0), (0.062, 0.056, 0.070)).u(leaf(kn + (0, -0.070, -0.045), kn + (0, -0.105, 0.115), (0, -1, 0.2), 0.080, 0.036), k=0.012)
            self.add(knee, "silver", bone=f"shin{s}", res=0.008)
            self.add(leaf(kn + (0, -0.066, -0.05), kn * 0.45 + an * 0.55 + (0, -0.066, 0), (0, -1, 0), 0.075, 0.03), "black_steel", bone=f"shin{s}", res=0.008, edge=1.6, size=1.5)
            th = piece(b.leg_of(s), 0.022, along(hip, kn, 0.42, 0.80, slant=-0.4), rim=0.014, height=0.008)
            self.add(th.field, "black_steel", over=[(th.rim, "silver")], bone=f"thigh{s}", res=0.009)

    def face(self, b):
        self.add(b.head(brow=1.1, jaw=0.98, cheek=1.1, ears=0, gaunt=0.6), "skin_pale", bone="head", res=0.006, shade=lambda p: 0.55 + 0.45 * step(p[:, 2], b.at("head")[2] + 0.085, b.at("head")[2] + 0.05))
        self.add(b.eyes(), "#0a0a10:gem", bone="head", over=[(union([ball(b.eye(s)[0] + (0, -0.016, 0), 0.010) for s in "LR"]), "team_light:glow:2.5")], res=0.005)
        h = Hood(b, size=0.94, peak=0.09, depth=0.040, mantle=0, low=0.012, width=0.086, folds=0.008, rim=0.016)
        self.add(h.field, COAT, res=0.008, over=[(h.inside, "team_dark"), (h.rim, "team")], weights=h.weights, edge=1.3)

    def blades(self):
        # Slender, curved, with a barbed root.
        n, L, z0 = 12, 0.98, 0.07
        back, edge = [], []
        for i in range(n + 1):
            t = i / n
            c = -0.135 * t ** 2.0 + 0.035 * math.sin(math.pi * t)
            w = 0.043 * (1 - 0.25 * t) * min(1, (1 - t) / 0.35) ** 0.8
            back.append((c - w * 0.75 - (0.028 if i == 2 else 0), z0 + L * t))
            edge.append((c + w, z0 + L * t))
        pts = back[:-1] + [(-0.135, z0 + L)] + edge[:-1][::-1]
        bl = prism(pts, 0.034, 0.0, wedge=0.034)
        guard = chain([(-0.075, 0, 0.12), (-0.045, 0, 0.055), (0, 0, 0.045), (0.05, 0, 0.055), (0.095, 0, 0.005)], [0.004, 0.018, 0.024, 0.018, 0.005], n=5, k=0.01)
        grip = cap((0, 0, -0.10), (0, 0, 0.04), 0.019).disp(lambda p: 0.004 * np.sin(p[:, 2] * 200 + 5 * np.arctan2(p[:, 1], p[:, 0])), 0.01)
        end = chain([(0, 0, -0.10), (0, 0, -0.135), (0.03, 0, -0.175)], [0.022, 0.022, 0.004], n=4, k=0.01)
        for s in "RL":
            self.weapon(bl, "silver", side=s, tip=(-0.13, 0, z0 + L) if s == "R" else None, res=0.0085)
            self.weapon(guard | end, "black_steel", side=s, res=0.008, edge=1.6)
            self.weapon(grip, "team_dark:leather", side=s, res=0.008)

    def cloth(self, b):
        self.solid(self.coat, "chest", 0.012)
        self.solid(self.hips.grow(0.02), "pelvis", 0.008)
        over = self.hips.grow(0.020)
        hem = lambda u, v, s: step(u, 0.80, 0.815)
        edge = lambda u, v, s: np.maximum(step(np.abs(v - 0.5), 0.465, 0.475), step(np.abs(u - 0.80), 0.012, 0.008))
        front = {2: lambda u, v, s: step(v, 0.30, 0.27), 3: lambda u, v, s: step(v, 0.70, 0.73)}  # turned back facings
        hold = (1, 1, 0.45, 0.1) + (0,) * 8
        # Two back tails and two front skirts of the coat, team colour inside.
        for i, (a0, a1, low) in enumerate(((6, -104, 0.15), (104, -6, 0.15), (156, 100, 0.32), (-100, -156, 0.32))):
            self.drape(skirt(b, a0, a1, top=1.16, bottom=low, over=over, r0=0.02, nv=8 if i < 2 else 6, back=0.10), hold, COAT, inside="team", nu=44, nv=46 if i < 2 else 28,
                       pleats=pleats(2.6 if i < 2 else 1.4, 0.026, 0.12, seed=i), hem=torn(0.13, 5, seed=3 + i), over=[(hem, "team")] + ([(front[i], "team")] if i > 1 else []) + [(edge, "silver")],
                       only=("pelvis", "spine"), air=0.8, weight=1.25, edge=1.3, seed=i)
        # Sash: a broad strip in front.
        self.drape(strip(b, 0.0, 0.15, 1.13, 0.62, over=self.hips.grow(0.075), taper=0.75), (1, 0.8, 0.3) + (0,) * 6, "team", inside="team_dark", nu=36, nv=16,
                   pleats=pleats(1.5, 0.014, 0.1), hem=torn(0.22, 4, seed=9), only=("pelvis",))
        # Scarf: two coils round the neck and two long tails.
        c = b.at("neck")
        fold = lambda p: 0.007 * np.sin(p[:, 2] * 95 + 4 * np.arctan2(p[:, 0], p[:, 1]) + 2 * noise(p, 8))
        coil = torus(c + (0, -0.020, 0.030), 0.112, 0.046, (14, 5, 0), 0.95).u(torus(c + (0, -0.024, -0.030), 0.150, 0.048, (19, -7, 0), 0.92), k=0.02)
        self.add(coil.disp(fold, 0.01), "team", bone="chest", res=0.009)
        for i, (x, w, ln) in enumerate(((0.070, 0.135, 1.08), (-0.050, 0.125, 0.84))):
            nu = 12
            g = np.zeros((nu, 5, 3))
            for a in range(nu):
                u = a / (nu - 1)
                for j in range(5):
                    q = 0.5 - j / 4
                    g[a, j] = (x * (1 + 1.2 * u) + q * w * (0.5 + 0.7 * min(1, u * 4)), 0.17 + 0.10 * u + i * 0.02, c[2] + 0.03 - ln * u)
            g = hug(g, self.coat, 0.03)
            self.drape(g, (1, 0.9, 0.2) + (0,) * 9, "team", inside="team_dark", nu=48, nv=18, pleats=pleats(1.6, 0.016, 0.05, seed=5 + i), hem=torn(0.45, 5, seed=12 + i), holes=holes(0.30, 8, 3 + i, 0.5),
                       only=("chest",), air=1.3, weight=0.75, over=[(lambda u, v, s: step(np.abs(u - 0.80), 0.03, 0.025), "team_dark")])

    def shreds(self):
        """Scraps of shadow; hidden (size 0) unless a clip shows them."""
        for i in range(SHREDS):
            r = np.random.RandomState(i)
            pts = [(-0.02, -0.13), (0.035, -0.06), (0.06 + 0.02 * r.rand(), 0.02), (0.02, 0.05), (0.03, 0.15), (-0.02, 0.07), (-0.055, 0.09), (-0.035, 0.0), (-0.06, -0.05)]
            f = prism([(x * (0.8 + 0.5 * r.rand()), z) for x, z in pts], 0.022, 0.004, (0, 0, 1.0)).warp(lambda p: p + np.stack([0 * p[:, 0], 0.9 * p[:, 0] ** 2 * 3, 0 * p[:, 0]], 1), 0.03)
            self.add(f, "#17131f:cloth" if i % 3 else "team_dark", bone=f"shade{i}", res=0.012, edge=0.6)

    # ---- movement -------------------------------------------------------------------------

    #: crouched and waiting: one blade low behind, one in front of the body
    BASE = dict(pelvis=(0, 0.03, -0.13), hips=(8, 0, -14), spine=(6, 0, 4), chest=(7, 0, 8), head=(-32, 0, 2),
                handR=(-0.46, -0.10, 1.04), aimR=(-0.46, -0.30, -0.84), edgeR=(0.70, -0.55, -0.20), elbowR=(-0.8, 0.7, 0.1),
                handL=(0.24, -0.46, 1.16), aimL=(0.40, -0.12, 0.90), edgeL=(0.80, 0.0, -0.40), elbowL=(0.9, 0.2, -0.3),
                footL=(0.07, -0.22, 0), footR=(-0.09, 0.17, 0), yawL=(12,), yawR=(-42,), pitchR=(12,), fade=(0,))

    def matrices(self, pose):
        """Shreds stay hidden without their channels; `fade` 0..1 lets the body sink out of its clothes."""
        hide = {f"shade{i}_size": 0.0 for i in range(SHREDS)}
        m = super().matrices({**hide, **pose})
        k = float(np.ravel(pose.get("fade", (0,)))[0])
        if k > 0:
            for i, n in enumerate(self.rig.order):
                if not n.startswith("shade"):
                    m[i] = np.diag([1, 1, 1 - k, 1.0]) @ m[i]
        return m

    def clips(self):
        B = self.BASE
        run = {**B, "pelvis": (0, 0, -0.10), "hips": (3, 0, 0), "spine": (3, 0, 0), "chest": (3, 0, 0), "head": (-16, 0, 0), "footL": (0.01, 0, 0), "footR": (-0.01, 0, 0), "yawR": (-8,), "yawL": (8,), "pitchR": (0,),
               "handR": (-0.50, 0.32, 1.00), "aimR": (-0.36, 0.58, -0.70), "edgeR": (-0.3, -0.5, -1), "elbowR": (-0.6, 0.2, 0.8),
               "handL": (0.50, 0.28, 1.04), "aimL": (0.36, 0.60, -0.68), "edgeL": (0.3, -0.5, -1), "elbowL": (0.6, 0.2, 0.8)}
        self.CELL_WAY = 0.76 / 0.42
        return dict(
            idle=idle(B, amount=1.2, wind=(0.2, 1.9, 0.15)),
            walk=Clip(12, 0.81, lambda f: walk(run, f / 12, stride=0.76, lift=0.24, bounce=0.034, lean=24, crouch=0.05, arms=0.07, duty=0.42, turn=13), loop=True, wind=(0.2, 2.6, 0)),
            attack=Clip(12, 0.70, self.slash()),
            special=self.gather(),
            death=self.vanish(),
        )

    def slash(self):
        """Two cuts out of a turn: the right blade from outside, the left one after it."""
        return Track(self.BASE, [
            (2.6, dict(pelvis=(0, 0.07, -0.20), hips=(4, 0, -38), spine=(4, 0, -10), chest=(6, 0, -14), head=(-18, 0, 44), handR=(-0.54, 0.02, 1.36), aimR=(-0.86, -0.36, 0.34), edgeR=(-0.1, -0.54, -0.8),
                       handL=(-0.16, -0.42, 1.24), aimL=(-0.93, -0.32, 0.10), edgeL=(-0.1, -0.54, -0.8), elbowL=(0.6, -0.4, -0.5), footL=(0.07, -0.16, 0.05), pitchL=(0,))),
            (4.0, dict(pelvis=(0, 0.04, -0.21), hips=(4, 0, -44), footL=(0.07, -0.34, 0.07))),
            (6.0, dict(pelvis=(0, -0.24, -0.20), hips=(12, 0, 14), spine=(8, 0, 8), chest=(10, 0, 12), head=(-26, 0, -20), handR=(-0.08, -0.62, 1.36), aimR=(0.10, -0.90, 0.42), edgeR=(0.7, -0.3, -0.7),
                       handL=(0.24, -0.58, 1.10), aimL=(-0.05, -0.97, -0.16), edgeL=(0.7, 0.1, -0.7), elbowL=(0.9, 0.2, -0.3), footL=(0.05, -0.50, 0), footR=(-0.09, 0.20, 0), pitchR=(36,))),
            (7.6, dict(pelvis=(0, -0.26, -0.23), hips=(12, 0, 34), spine=(8, 0, 14), chest=(12, 0, 22), head=(-22, 0, -46), handR=(0.24, -0.50, 1.22), aimR=(0.72, -0.66, -0.10), edgeR=(0.6, 0.6, -0.5),
                       handL=(0.56, -0.20, 1.12), aimL=(0.86, -0.34, -0.12), edgeL=(0.4, 0.8, -0.4))),
            (9.4, dict(footL=(0.05, -0.38, 0), pitchR=(22,), pelvis=(0, -0.14, -0.17), hips=(10, 0, 16))),
        ], 12, lag=dict(head=0.3))

    def gather(self):
        """Loop: crouched low, blades crossed, everything is drawn upwards, shreds of shadow circle."""
        low = {**self.BASE, "pelvis": (0, 0.06, -0.42), "hips": (20, 0, -6), "spine": (14, 0, 0), "chest": (14, 0, 4), "head": (-30, 0, 6),
               "handR": (0.03, -0.54, 1.42), "aimR": (0.62, 0.22, 0.75), "edgeR": (0.75, 0, -0.6), "elbowR": (-0.9, 0.1, -0.4),
               "handL": (-0.03, -0.59, 1.40), "aimL": (-0.62, 0.22, 0.75), "edgeL": (-0.75, 0, -0.6), "elbowL": (0.9, 0.1, -0.4),
               "footL": (0.10, -0.24, 0), "footR": (-0.12, 0.20, 0), "pitchR": (40,), "pitchL": (0,)}

        def pose(f):
            t = f / 10
            p = dict(low)
            shiver = math.sin(2 * math.pi * 3 * t)
            p["pelvis"] = (0.004 * shiver, 0.06, -0.42 - 0.018 * math.sin(2 * math.pi * t))
            p["chest"] = (14 + 2 * math.sin(2 * math.pi * t), 0, 4 + 0.8 * shiver)
            for i in range(SHREDS):
                u = (t + i / SHREDS * 3) % 1
                a = 2 * math.pi * (t + i * 0.382)
                r = 0.78 - 0.30 * u
                p[f"shade{i}_at"] = (math.cos(a) * r, math.sin(a) * r, -0.85 + 1.35 * u)
                p[f"shade{i}"] = (40 * math.sin(a), 30, math.degrees(a) + 90)
                p[f"shade{i}_size"] = 1.55 * math.sin(math.pi * u) ** 0.7
            return p

        return Clip(10, 0.9, pose, loop=True, wind=(0, 0.3, 5.0))

    def vanish(self):
        """Falls on the knees, sinks out of the coat; shreds of shadow rise from it."""
        tr = Track(self.BASE, [
            (1.4, dict(chest=(-12, 6, 10), head=(-26, 6, 0), pelvis=(0, 0.04, -0.12), handR=(-0.48, -0.10, 1.10), handL=(0.44, -0.20, 1.14))),
            (4.2, dict(pelvis=(0, 0.02, -0.50), hips=(6, 0, -8), chest=(16, 0, 6), head=(20, 0, 0), handR=(-0.44, -0.14, 0.92), aimR=(-0.9, -0.4, -0.1), handL=(0.40, -0.24, 0.90), aimL=(0.85, -0.5, 0.0),
                       footL=(0.05, 0.10, 0), footR=(-0.06, 0.16, 0), pitchL=(60,), pitchR=(60,), fade=(0,))),
            (6.0, dict(chest=(34, 0, 8), spine=(20, 0, 0), head=(30, 0, 0), fade=(0.35,))),
            (8.2, dict(chest=(50, 0, 10), spine=(30, 0, 0), pelvis=(0, 0.02, -0.62), fade=(0.86,), handR=(-0.44, -0.10, 0.86), handL=(0.40, -0.16, 0.86))),
        ], 10, end=False)

        def pose(f):
            p = tr.at(f)
            for i in range(SHREDS):
                u = min(1.0, max(0.0, (f - 3.0 - (i % 5) * 0.5) / 4.6))
                a = i * 2.4 + 1.6 * u
                r = 0.10 + 0.55 * u
                p[f"shade{i}_at"] = (math.cos(a) * r, math.sin(a) * r, -0.70 + 0.05 * (i % 4) + 1.45 * u)
                p[f"shade{i}"] = (50 * u, 90 * u + i * 40, math.degrees(a))
                p[f"shade{i}_size"] = 1.5 * math.sin(math.pi * u) ** 0.8 if 0 < u < 1 else 0.0
            return p

        return Clip(10, 1.15, pose, views=("front",), wind=(0, 0.2, 0))

    PORTRAIT = dict(yaw=20, frame=1.86, ground=(0.5, 1.22))

    def portrait(self):
        """One blade raised before the chest, the other low."""
        return dict(self.BASE, pelvis=(0, 0.03, -0.05), hips=(4, 0, -8), spine=(3, 0, 0), chest=(6, 0, 2), head=(-6, 0, 0), handR=(-0.20, -0.46, 1.26), aimR=(0.52, 0.10, 0.85), edgeR=(-0.85, 0.1, 0.5),
                    elbowR=(-1, 0.2, -0.3), handL=(0.44, -0.22, 1.04), aimL=(0.30, -0.35, -0.90), edgeL=(0.9, -0.1, 0.3)), (1.8, 1.8, 0.4)
