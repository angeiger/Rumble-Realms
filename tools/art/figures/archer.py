# SPDX-License-Identifier: GPL-3.0-or-later
"""Archer: cold elven huntress in laced leather with a tattered cape in team colour, long dark hair and a gnarled bow."""
import math

import numpy as np

from figures.assassin import leaf, skirt
from hero.armor import along, between, lines, piece, spaulder
from hero.body import Body
from hero.cloth import holes, pleats, torn
from hero.dress import CAPE_HOLD, cape, hair, scalp
from hero.figure import Clip, Figure, idle
from hero.motion import Track, walk
from hero.rig import about, frame, mat, put, unit
from hero.sdf import F, S, ball, box, cap, chain, cyl, ell, field, lathe, noise, prism, rot, smax, step, torus, union

BARK = "#5a4632:wood"
SUEDE = "#4b3a2d:leather"
HOSE = "#2e2b2c:leather"
SHIRT = "#6f6d60:cloth"
CORSET = "#33251d:leather"
RAGS = "#33342c:cloth"
HAIR = "#3a2620:hair"

#: bow in its own coordinates (grip at the origin, up +Z, away from the archer +X)
BIG = 1.16
TIP_Z, TIP_X = 0.83 * BIG, -0.10 * BIG
BEND = 0.10     #: height above the grip where the limbs bend
NOCK_X = -0.21  #: place of the string at rest


class Unit(Figure):
    HIT = 6
    COLLIDE_GROW = 0.022
    SCALE = 0.96

    def build(self):
        b = self.body = self.rig = Body(fem=1.0, muscle=0.74, shoulders=0.92, chest=0.90, waist=0.80, hips=0.92, arms=0.88, legs=0.92, leg=1.10, armlen=1.03, neck=1.35, head=0.92, hands=1.04)
        for n in ("limbU", "limbD", "stringU", "stringD", "arrow"):
            b.bone(n, "root", (0, 0, 0))
        self.sock, self.sockR = b.socket("L"), b.socket("R")
        self.TIP = ("handL", put(self.sock, (0.12, 0, 0.03)))
        self.clothes(b)
        self.gear(b)
        self.face(b)
        self.bow()
        self.cloth(b)

    # ---- form -----------------------------------------------------------------------------

    def clothes(self, b):
        up = b.up
        # Hose, shirt with long sleeves, high collar.
        self.add(b.of("pelvis", "thigh", grow=0.012), HOSE, res=0.012)
        fold = lambda p: 0.006 * noise(p * np.array([1, 1, 2.2], F), 11, 3, 2)
        self.add(b.of("chest", "arm", "fore", "neck", grow=0.014).disp(fold, 0.01), SHIRT, only=("chest", "arm", "fore", "neck"), res=0.0095)
        # Laced corset with a stiff upper edge.
        trunk = b.of("chest", "spine", "pelvis", k=0.06).u(ell((0, -0.066 * b.k, (1.425 + up) * b.k), np.array([0.105, 0.062, 0.085]) * b.k), k=0.09)
        top = field(lambda p: smax(p[:, 2] - up - 1.475 - 0.10 * np.abs(p[:, 0]), 1.09 + up - 0.35 * np.maximum(0, 0.12 - np.abs(p[:, 0])) * (p[:, 1] < 0) - p[:, 2], 0.02))
        lace = [[(-0.036, z), (0.036, z + 0.036)] for z in np.arange(1.14, 1.42, 0.044)] + [[(0.036, z), (-0.036, z + 0.036)] for z in np.arange(1.14, 1.42, 0.044)]
        rel, mark = lines([[(x, z + up) for x, z in c] for c in lace], 0.0075, 0.010, n=2, mirror=False)
        seam, seams = lines([[(0.062, 1.12 + up), (0.052, 1.28 + up), (0.085, 1.46 + up)], [(0.115, 1.12 + up), (0.092, 1.28 + up), (0.135, 1.44 + up)]], 0.007, 0.006)
        c = piece(trunk, 0.030, top, rim=0.016, height=0.009, relief=lambda p: np.maximum(rel(p), seam(p)))
        front = field(lambda p: smax(np.abs(p[:, 0]) - 0.040, p[:, 1], 0.0))
        self.add(c.field, CORSET, over=[(front, "black"), (mark, "linen"), (seams, "bronze"), (c.rim, "bronze")], only=("chest", "spine", "pelvis"), res=0.007, edge=1.3)
        self.corset = c.field
        hips = b.of("pelvis", "spine", "thigh", k=0.08)
        self.hips = hips
        belt = piece(hips, 0.040, field(lambda p: np.abs(p[:, 2] - up - 1.105 + 0.22 * p[:, 0]) - 0.026), rim=0.008, height=0.004)
        self.add(belt.field, "leather_dark", over=[(belt.rim, "bronze")], only=("pelvis", "spine"), res=0.009)
        self.add(torus((0.02, -0.158, 1.10 + up), 0.034, 0.011, (90, 0, 0)) | leaf((0.02, -0.172, 1.135 + up), (0.02, -0.175, 1.045 + up), (0, -1, 0), 0.03, 0.02), "bronze", bone="pelvis", res=0.007)
        for s, k in (("L", 1), ("R", -1)):
            hip, kn, an = b.at(f"thigh{s}"), b.at(f"shin{s}"), b.at(f"foot{s}")
            el, wr = b.at(f"fore{s}"), b.at(f"hand{s}")
            leg = b.leg_of(s)
            # Boots over the knee, laced crosswise in front, with a turned-down cuff.
            def laces(p, kn=kn, an=an):
                t = (kn[2] + 0.10 - p[:, 2]) / 0.075
                x = (p[:, 0] - (kn[0] + (an[0] - kn[0]) * (kn[2] - p[:, 2]) / (kn[2] - an[2]))) / 0.032
                u = np.abs((t % 2) - 1) * 2 - 1
                d = np.minimum(np.abs(x - u), np.abs(x + u))
                return 0.009 * step(d, 0.42, 0.18) * (np.abs(x) < 1.15) * (p[:, 1] < kn[1]) * (p[:, 2] > an[2] + 0.03) * (p[:, 2] < kn[2] + 0.115)
            boot = piece(leg, 0.021, along(hip, kn, 0.70, 2.03), rim=0.012, height=0.006, relief=laces)
            self.add(boot.field, SUEDE, only=(f"thigh{s}", f"shin{s}"), res=0.0085, edge=1.3, over=[(field(lambda p, f=laces: 0.004 - f(p)), "linen")])
            cuff = piece(leg, 0.040, along(hip, kn, 0.66, 0.80, slant=0.25, toward=(k, 0.2, 0)), rim=0.014, height=0.006)
            self.add(cuff.field, "leather_dark", bone=f"thigh{s}", res=0.009, edge=1.3)
            foot = b.of(f"foot{s}", f"toe{s}", k=0.03).u(cap(an + (0, -0.004, 0.075), an + (0, 0.004, -0.03), 0.038, 0.040), k=0.03).grow(0.014).both(field(lambda p: 0.002 - p[:, 2]), 0.008)
            self.add(foot, SUEDE, only=(f"foot{s}", f"toe{s}"), res=0.010, edge=1.2)
            # Bracers with a leaf plate.
            arm = b.arm_of(s)
            br = piece(arm, 0.024, along(el, wr, 0.14, 0.98), rim=0.014, height=0.008,
                       relief=lambda p, el=el, wr=wr: 0.007 * np.max([step(np.abs((p - el.astype(F)) @ unit(wr - el).astype(F) / np.linalg.norm(wr - el) - t), 0.05, 0.03) for t in (0.35, 0.55, 0.75)], 0))
            self.add(br.field, "leather_dark", over=[(br.rim, "bronze")], bone=f"fore{s}", res=0.009, edge=1.4)
            self.add(b.hand(s, "grip", 1.02, 1.08), "leather_dark", bone=f"hand{s}", res=0.0075, edge=1.3)
        # Shoulder guard of overlapping leaves on the bow arm.
        g, edges = spaulder(b, "L", 0.98, plates=3, length=0.20, flare=0.022)
        self.add(g, CORSET, over=[(edges, "bronze")], bone="armL", res=0.008, edge=1.5)

    def gear(self, b):
        """Quiver at the right hip, slanting backwards, and a hunting knife."""
        up = b.up
        a, z = np.array([-0.215, 0.120, 0.86 + up]), unit((-0.16, 0.34, 1.0))
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = frame(z, (1, 0, 0)), a
        body = lathe([(0, -0.20), (0.050, -0.20), (0.060, -0.16), (0.072, 0.24), (0.060, 0.24), (0.052, -0.12), (0, -0.12)], r=0.004)
        rings = lambda p: np.min([np.abs(p[:, 2] - t) - 0.020 for t in (-0.17, 0.02, 0.22)], 0)
        self.add(body.disp(lambda p: 0.007 * step(rings(p), 0.004, -0.004), 0.01), SUEDE, over=[(field(rings), "leather_dark")], bone="pelvis", frame=m, res=0.0085, edge=1.3)
        shafts, vanes = [], []
        for i in range(6):
            t = i * 1.05
            x, y, h = 0.034 * math.cos(t), 0.034 * math.sin(t), 0.40 + 0.05 * ((i * 7) % 3)
            shafts.append(cap((x * 0.6, y * 0.6, 0.0), (x * 1.5, y * 1.5, h), 0.008))
            for q in range(3):
                g = math.radians(q * 120 + i * 40)
                vanes.append(prism([(0.0, h - 0.13), (0.032, h - 0.10), (0.030, h - 0.02), (0.0, h - 0.01)], 0.010, 0.002, (x * 1.4, y * 1.4, 0), (0, 0, math.degrees(g))))
        self.add(union(shafts), "wood", bone="pelvis", frame=m, res=0.008)
        self.add(union(vanes), "team_light", bone="pelvis", frame=m, res=0.0075)
        self.quiver = put(m, (0, 0, 0.30))
        box_ = cyl(put(m, (0, 0, -0.2)), put(m, (0, 0, 0.25)), 0.085)
        self.solid(box_, "pelvis", 0.012)
        # Strap of the quiver across the chest.
        ch = b.of("chest", "spine", k=0.06)
        sash = field(lambda p: np.abs((p[:, 2] - up - 1.33) - 0.95 * p[:, 0]) / 1.38 - 0.020)
        st = piece(ch, 0.044, sash, rim=0.006, height=0.004)
        self.add(st.field.both(field(lambda p: smax(p[:, 2] - 1.60 - up, 1.12 + up - p[:, 2], 0.01))), "leather_dark", only=("chest", "spine"), res=0.009, edge=1.3)

    def face(self, b):
        c, s = b.at("head"), b.head_size
        h = b.head(fem=1.0, brow=0.55, jaw=0.86, cheek=0.95, nose=0.70, ears=0, gaunt=0.0)
        q = lambda x, y, z: c + np.array([x, y, z]) * s
        for k in (1, -1):  # long pointed ears
            ear = chain([q(k * 0.076, 0.000, 0.095), q(k * 0.104, 0.014, 0.132), q(k * 0.150, 0.046, 0.180), q(k * 0.205, 0.090, 0.225)], [0.016 * s, 0.021 * s, 0.013 * s, 0.002 * s], n=5)
            h = h.u(ear.cut(chain([q(k * 0.104, -0.012, 0.122), q(k * 0.150, 0.026, 0.175)], [0.012 * s, 0.006 * s], n=3), 0.008), k=0.012 * s)
        eye = c[2] + 0.120 * s  # a shorter, softer lower face
        h = h.warp(lambda p: np.stack([p[:, 0], p[:, 1], np.where(p[:, 2] < eye, eye + (p[:, 2] - eye) * 1.10, p[:, 2])], 1), 0.0)
        h = h.u(*[ell(q(k * 0.042, -0.062, 0.072), np.array([0.024, 0.024, 0.026]) * s) for k in (1, -1)], k=0.03 * s)
        brows, lids = [], []
        for k, t in ((1, "L"), (-1, "R")):
            brows.append(chain([q(k * 0.012, -0.108, 0.143), q(k * 0.036, -0.102, 0.153), q(k * 0.064, -0.072, 0.151)], [0.0062 * s, 0.0058 * s, 0.002 * s], n=4))
            e = b.eye(t)[0]
            lids.append(ball(e + np.array([0, 0, 0.002]), 0.0215 * s).u(cap(e + np.array([k * 0.012, -0.004, 0.002]) * s, e + np.array([k * 0.034, 0.016, 0.012]) * s, 0.008 * s, 0.002 * s)))
        lips = ell(q(0, -0.098, 0.0545), np.array([0.022, 0.02, 0.0095]) * s)
        self.add(h, "#e4bfa6:skin", bone="head", res=0.005, over=[(union(lids), "#2d1f22:skin", 0.8), (lips, "#9a4e4c:skin", 0.8), (union(brows).grow(0.0065), "#2a1b18:hair", 0.95)], wash=0.8)
        self.add(b.eyes(), "#e6e2d8:gem", bone="head", over=b.eye_paint("#4f9a80", size=1.25), res=0.005)
        self.add(scalp(b, 0.010, 0.60), HAIR, bone="head", res=0.0075)
        st, r = self.mane(c, s)
        self.locks(st, r, HAIR, hold=(1, 1, 1, 0.75, 0.22, 0.04, 0, 0, 0), n=22, seg=6, flat=0.36, bone="head", air=2.3, weight=0.45, shape=0.015, edge=1.3,
                   over=[(lambda u, v, side: step(u, 0.45, 1.0), "#5c4238:hair", 0.7)])

    @staticmethod
    def mane(c, s, count=190, length=0.66):
        """Parted hair: strands start at the parting, lie close to the skull and fall behind (some before) the ears."""
        rnd = np.random.RandomState(11)
        mid, rad = c + np.array([0, 0.018, 0.150]) * s, np.array([0.086, 0.108, 0.104]) * s
        out, radii = [], []
        for i in range(count):
            d = 1 if i % 2 else -1
            y0 = -0.80 + 1.72 * ((i // 2 + 0.5) / (count // 2))         # from the forehead to the back of the head
            front = y0 < -0.62 and i % 4 < 2                           # locks before the ears
            lift = rnd.uniform(0.008, 0.026)
            pts = []
            for f in (4, 48, 88):                                      # over the skull, degrees from the parting
                a = math.radians(f + rnd.uniform(-3, 3))
                y = y0 + (0.05 if front else 0.62) * f / 88 * (1 - max(0, y0)) + rnd.uniform(-0.03, 0.03)
                y = min(y, 0.97)
                w = math.sqrt(max(0.03, 1 - y * y))
                n = np.array([d * math.sin(a) * w + 0.10 * (1 - f / 88), y, math.cos(a) * w])
                pts.append(mid + n / np.linalg.norm(n) * (rad + lift * (0.6 + f / 160)))
            ln = length * rnd.uniform(0.75, 1.1) * (0.62 if front else 1)
            phase = rnd.uniform(0, 6.28)
            for j in range(1, 7):
                t = j / 6
                g = np.array([d * (0.10 if front else 0.05 + 0.25 * t), -0.10 if front else 0.42 * (1 - t) + 0.10, -1.0])
                g = g + np.array([math.sin(7 * t + phase), math.cos(6 * t + phase), 0]) * 0.32 * t
                pts.append(pts[-1] + g / np.linalg.norm(g) * ln / 6)
            out.append(pts)
            k = rnd.uniform(0.8, 1.25) * (0.8 if front else 1)
            radii.append([0.006 * k, 0.014 * k, 0.015 * k, 0.012 * k, 0.015 * k, 0.010 * k, 0.012 * k, 0.006 * k, 0.001])
        return np.array(out), radii

    def bow(self):
        # Two grown limbs, twisted together from roots, with thorns; a grip bound with leather.
        def limb(z):
            mainl = chain([(0.0, 0, 0.0), (0.045, 0, 0.13 * z), (0.085, 0.012, 0.30 * z), (0.055, -0.010, 0.50 * z), (-0.045, 0.008, 0.68 * z), (TIP_X, 0, TIP_Z * z), (-0.050, 0, 0.93 * z), (0.020, 0.0, 0.965 * z)],
                          [0.027, 0.036, 0.034, 0.030, 0.025, 0.020, 0.014, 0.004], 0.01, 5)
            vine = chain([(0.02, 0.03, 0.03 * z), (0.065, -0.032, 0.17 * z), (0.105, 0.030, 0.30 * z), (0.045, -0.030, 0.47 * z), (0.0, 0.026, 0.60 * z), (-0.075, -0.012, 0.72 * z), (-0.085, 0, 0.80 * z)],
                         [0.014, 0.018, 0.017, 0.016, 0.013, 0.010, 0.004], 0.0, 5)
            knots = [ball((0.075, 0.0, 0.22 * z), 0.044), ball((0.070, 0.0, 0.42 * z), 0.038), ball((-0.030, 0, 0.655 * z), 0.032)]
            twigs = [chain([(0.09, 0.0, 0.30 * z), (0.15, 0.01, 0.35 * z), (0.165, 0.02, 0.43 * z)], [0.017, 0.012, 0.003], n=4),
                     chain([(0.02, 0.0, 0.56 * z), (0.065, -0.01, 0.62 * z), (0.060, -0.02, 0.70 * z)], [0.015, 0.010, 0.003], n=4),
                     chain([(TIP_X, 0, TIP_Z * z), (-0.145, 0, 0.88 * z), (-0.150, 0, 0.94 * z)], [0.015, 0.010, 0.003], n=4)]
            return union([mainl] + knots + twigs, 0.03).u(vine, k=0.012)

        shape = limb(1).u(limb(-1), k=0.02).disp(lambda p: 0.0055 * noise(p * np.array([3, 3, 0.7], F), 22, 2, 2), 0.01).at(scale=BIG)
        sock = self.sock
        order = self.rig.order.index

        def weights(v):
            z = ((v - sock[:3, 3].astype(F)) @ sock[:3, :3].astype(F))[:, 2]
            k = step(np.abs(z), 0.04, 0.42)
            ids = np.zeros((len(v), 4), int) + order("handL")
            ids[:, 1] = np.where(z > 0, order("limbU"), order("limbD"))
            w = np.zeros((len(v), 4), F)
            w[:, 0], w[:, 1] = 1 - k, k
            return ids, w

        rune = field(lambda p: np.abs(np.abs(p[:, 2]) / BIG - 0.345) - 0.014)
        self.weapon(shape, BARK, side="L", weights=weights, res=0.0085, edge=1.5, wash=1.1, over=[(rune, "team_light:gem:0.7"), (field(lambda p: np.abs(np.abs(p[:, 2]) / BIG - 0.17) - 0.020), "bronze")])
        self.weapon(cap((0, 0, -0.085), (0, 0, 0.085), 0.030).disp(lambda p: 0.004 * np.sin(p[:, 2] * 190), 0.01), "leather_dark", side="L", res=0.0075)
        line = cap((0, 0, 0), (0, 0, 1), 0.0085)
        for n in ("stringU", "stringD"):
            self.add(line, "#efe9d8:flat", bone=n, res=0.010)
        self.add(cap((0, 0, 0), (0, 0, 0.84), 0.0125), "wood", bone="arrow", res=0.009)
        self.add(leaf((0, 0, 0.80), (0, 0, 0.97), (0, 1, 0), 0.062, 0.026), "silver", bone="arrow", res=0.0075)
        self.add(union([prism([(0.0, 0.02), (0.038, 0.03), (0.034, 0.15), (0.0, 0.19)], 0.011, 0.002, (0, 0, 0), (0, 0, a)) for a in (90, 210, 330)]), "team_light", bone="arrow", res=0.0075)

    def cloth(self, b):
        self.solid(self.corset.grow(0.004), "chest", 0.014)
        # Tattered cape, gathered at the collar with a brooch.
        g = cape(b, over=b.trunk.grow(0.026), length=1.22, wrap=92, wide=0.225, deep=0.15, flare=0.32, nv=25)[:, ::-1]
        for i, (j0, j1, base) in enumerate(((0, 6, 0.74), (4, 10, 1.0), (9, 15, 0.88), (14, 20, 1.0), (18, 24, 0.78))):
            self.drape(g[:, j0:j1 + 1], CAPE_HOLD, "team", inside="team_dark", nu=64, nv=26, pleats=pleats(1.8, 0.026, 0.10, seed=3 + i), hem=torn(0.34, 4, seed=6 + i, base=base),
                       holes=holes(0.32, 9, 4 + i, 0.5), only=("chest", "clav", "arm"), air=1.7, weight=0.62, over=[(lambda u, v, s: step(u, 0.62, 1.0), "team_dark", 0.5)], seed=i)
        # Cowl: thick folds on the shoulders that hide the seam.
        c = b.at("neck")
        fold = lambda p: 0.010 * np.sin(p[:, 2] * 85 + 5 * np.arctan2(p[:, 0], p[:, 1]) + 2 * noise(p, 7))
        cowl = torus(c + (0, -0.010, -0.045), 0.142, 0.038, (17, 3, 0), 0.94).u(torus(c + (0, -0.004, 0.0), 0.115, 0.032, (13, -4, 0), 0.95), k=0.03)
        self.add(cowl.disp(fold, 0.012), "team", bone="chest", res=0.009)
        self.add(leaf(c + (0.03, -0.185, -0.065), c + (0.055, -0.180, -0.165), (0, -1, 0.2), 0.06, 0.03).u(ell(c + (0.03, -0.178, -0.075), (0.034, 0.022, 0.034)), k=0.01), "bronze", bone="chest", res=0.0075,
                 over=[(ball(c + (0.03, -0.198, -0.073), 0.019), "team_light:gem:0.5")])
        # Skirt of ragged strips: team colour over dark suede.
        over = self.hips.grow(0.016)
        hold = (1, 0.9, 0.3) + (0,) * 7
        for i, (a0, a1, low, col) in enumerate(((158, 100, 0.76, RAGS), (105, 35, 0.52, RAGS), (40, -40, 0.48, RAGS), (-35, -105, 0.52, RAGS), (-100, -158, 0.74, RAGS),
                                                (225, 186, 0.44, "team"), (176, 128, 0.62, "team"), (118, 66, 0.40, "team"), (58, 4, 0.34, "team"), (-6, -60, 0.38, "team"))):
            r0 = 0.018 if col == RAGS else 0.034
            self.drape(skirt(b, a0, a1, top=1.115, bottom=low, r0=r0, flare=0.13 + (0.03 if col == "team" else 0), over=over if col == RAGS else over.grow(0.012), nu=10, nv=6), hold, col,
                       inside="team_dark" if col == "team" else "leather_dark", nu=36, nv=26, pleats=pleats(1.3, 0.016, 0.1, seed=i), hem=torn(0.34, 3.4, seed=20 + i),
                       only=("pelvis", "spine"), air=0.8, seed=i)

    # ---- movement -------------------------------------------------------------------------

    #: bow low in front with an arrow on the string, half turned, looking for prey. Hands in the space of the whole figure.
    BASE = dict(hips=(2, 0, -44), spine=(2, 0, -8), chest=(4, 2, -20), head=(-8, 0, 72), pelvis=(0, 0.02, -0.09),
                handL=(0.13, -0.66, 1.26), handLspace=(1,), aimL=(0.42, -0.34, 0.84), edgeL=(0.10, -0.90, -0.42), elbowL=(0.8, 0.5, -0.6),
                handR=(0.02, -0.26, 1.40), handRspace=(1,), aimR=(0.4, -0.3, 0.86), edgeR=(0.20, -0.88, -0.42), elbowR=(-1, 0.2, 0.0),
                footL=(0.04, -0.36, 0), footR=(-0.08, 0.24, 0), yawL=(4,), yawR=(-66,), pitchR=(8,), nock=(1,), arrow=(1,), twang=(0,))

    def matrices(self, pose):
        """The bow bends as far as it is drawn, the string follows the hand, the arrow lies on it."""
        m = super().matrices(pose)
        o = self.rig.order.index
        get = lambda k: float(np.ravel(pose.get(k, (0,)))[0])
        bow, hand = m[o("handL")] @ self.sock, m[o("handR")] @ self.sockR
        inv = np.linalg.inv(self.sock)
        rest = np.array([NOCK_X + get("twang"), 0, 0.03])
        k = min(1.0, max(0.0, get("nock")))
        held = put(np.linalg.inv(bow), put(hand, (0.03, 0, 0.0)))
        nock = rest * (1 - k) + held * k
        pull = max(0.0, NOCK_X - nock[0])
        bend = 34.0 * min(1.0, pull / 0.5) + 25 * get("twang")
        for n, z in (("limbU", 1), ("limbD", -1)):
            turn = about((0, 0, BEND * z), rot(0, -bend * z, 0).astype(float))
            m[o(n)] = bow @ turn @ inv
            tip = put(turn, (TIP_X, 0, TIP_Z * z))
            m[o("string" + n[-1])] = bow @ stretch(nock, tip)
        a = np.eye(4)
        size = 1.0 if get("arrow") > 0.5 else 0.0
        if k > 0.5:  # on the string, over the hand of the bow
            a[:3, :3], a[:3, 3] = frame(np.array([0.0, -0.030, 0.035]) - nock, (0, 1, 0)) * size, nock
            m[o("arrow")] = bow @ a
        else:        # in the hand, hanging down from the fingers
            a[:3, :3], a[:3, 3] = frame(np.array([0.15, 0.0, -1.0]), (0, 1, 0)) * size, (0.03, 0, 0.0)
            m[o("arrow")] = hand @ a
        return m

    def clips(self):
        B = self.BASE
        stalk = {**B, "hips": (2, 0, -10), "chest": (2, 0, -8), "spine": (2, 0, -6), "head": (-2, 0, 24), "footL": (0.0, 0, 0), "footR": (0.0, 0, 0), "yawR": (-10,), "yawL": (6,)}
        self.CELL_WAY = 0.68 / 0.54
        return dict(
            idle=idle(B, wind=(0.1, 2.3, 0.3)),
            walk=Clip(12, 0.77, lambda f: self.steps(stalk, f / 12), loop=True, wind=(0.1, 2.6, 0.2)),
            attack=Clip(12, 0.70, self.shot(), wind=(0.1, 2.3, 0.3)),
            death=Clip(10, 1.25, self.fall(), views=("front",), wind=(0, 0.2, 0)),
        )

    def steps(self, base, t):
        p = walk(base, t, stride=0.68, lift=0.13, bounce=0.026, sway=0.020, lean=9, crouch=0.045, arms=0.0, duty=0.54, turn=10)
        c = math.cos(2 * math.pi * t)
        up = -math.cos(4 * math.pi * (t - 0.06))
        for h in ("handL", "handR"):
            p[h] = tuple(np.asarray(base[h], float) + (0.015 * c, 0.02 * c, 0.016 * up - 0.03))
        return p

    def shot(self):
        q = np.asarray(self.quiver_hand, float)
        return Track(self.BASE, [
            (1.6, dict(handL=(-0.03, -0.62, 1.56), aimL=(0.36, -0.03, 0.93), edgeL=(0, -1, -0.03), elbowL=(0.2, 0.3, -1), handR=(-0.05, -0.36, 1.60), aimR=(0, 0, 1), edgeR=(0, -1, 0), elbowR=(-1, 0.1, 0.1),
                       hips=(0, 0, -46), spine=(-2, 0, -14), chest=(-2, 0, -20), head=(0, 2, 70), footL=(0.04, -0.40, 0), pelvis=(0, 0.02, -0.10))),
            (4.2, dict(handR=(-0.075, 0.03, 1.735), handL=(-0.05, -0.68, 1.70), hips=(-2, 0, -50), spine=(-4, 0, -14), chest=(-6, 0, -22), head=(4, 4, 76), pelvis=(0, 0.05, -0.07), elbowR=(-1, 0.0, 0.25))),
            (5.45, dict(handR=(-0.075, 0.05, 1.735), handL=(-0.05, -0.69, 1.70), nock=(1,), arrow=(1,), twang=(0,), chest=(-7, 0, -23))),
            (5.55, dict(arrow=(0,))),
            (5.95, dict(nock=(0,), twang=(0.10,))),
            (6.0, dict(handR=(-0.16, 0.20, 1.74), handL=(-0.04, -0.70, 1.66), aimL=(0.36, -0.14, 0.92), pelvis=(0, 0.0, -0.06))),
            (6.6, dict(twang=(-0.06,), handR=(-0.24, 0.28, 1.70), aimL=(0.40, -0.40, 0.82), edgeL=(0, -0.92, -0.38), chest=(-2, 0, -34), hips=(0, 0, -50))),
            (7.2, dict(twang=(0.03,))),
            (7.8, dict(twang=(0,), handR=tuple(q), aimR=(0.1, -0.5, 0.85), edgeR=(0.0, 0.4, -1), elbowR=(-0.6, 0.9, 0.3), handL=(0.04, -0.60, 1.42), chest=(4, -4, -24))),
            (8.4, dict(arrow=(0,))),
            (8.5, dict(arrow=(1,), handR=tuple(q + (0.0, -0.02, 0.05)), nock=(0,))),
            (10.4, dict(nock=(0,), handR=(-0.05, -0.30, 1.42), aimR=(0, -0.3, 0.95), edgeR=(0.1, -0.9, -0.3), elbowR=(-1, 0.2, 0.0))),
            (10.9, dict(nock=(1,))),
        ], 12, lag=dict(head=0.2))

    #: where the hand takes the arrows out of the quiver (space of the figure)
    quiver_hand = (-0.36, 0.20, 1.24)

    def fall(self):
        """The bow slips away, she turns once round herself and falls on her side."""
        return Track({**self.BASE, "arrow": (0,)}, [
            (0.6, dict(nock=(1,), arrow=(0,))),
            (0.9, dict(nock=(0,))),
            (1.6, dict(chest=(-16, 8, -20), spine=(-8, 0, -8), head=(-24, 10, 30), handR=(-0.40, 0.05, 1.50), handL=(0.40, -0.40, 1.36), aimL=(0.3, -0.4, 0.86), pelvis=(0, 0.06, -0.05))),
            (4.4, dict(pelvis=(0, 0.06, -0.34), hips=(6, 0, -20), chest=(14, 0, -6), spine=(6, 0, 0), head=(18, 12, 10), handR=(-0.34, -0.26, 0.90), handL=(0.44, -0.40, 0.92), aimL=(0.6, -0.4, 0.6),
                       pitchR=(50,), pitchL=(14,), turn=(0, 0, 0), root=(0, 0, 0))),
            (7.4, dict(turn=(14, 78, 14), root=(-0.46, 0.30, 0.17), pelvis=(0, 0.04, -0.20), chest=(10, 0, 0), hips=(6, 0, -10), head=(8, -14, 10), handR=(-0.10, -0.52, 1.30), handL=(0.16, -0.50, 1.16),
                       aimL=(0.1, -0.4, 0.9), footL=(0.03, -0.16, 0.10), footR=(0.17, 0.26, 0.04), pitchL=(30,), pitchR=(40,), kneeR=(0.5, -1, 0))),
            (8.4, dict(turn=(16, 88, 14), root=(-0.50, 0.34, 0.15), handL=(0.03, -0.52, 1.14), aimL=(0.0, -0.45, 0.89), edgeL=(0.2, 0.89, 0.45))),
        ], 10, end=False)

    PORTRAIT = dict(yaw=30, frame=2.15, ground=(0.5, 1.10))

    def portrait(self):
        return dict(self.BASE, head=(2, 0, 34)), (0.1, 2.4, 0.4)


def stretch(a, b):
    """Matrix that lays the unit thread along +Z from `a` to `b`."""
    d = np.asarray(b, float) - a
    n = np.linalg.norm(d)
    r = frame(d, (0, 1, 0))
    return mat(r * np.array([1, 1, n]), a)
