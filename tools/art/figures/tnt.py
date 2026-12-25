# SPDX-License-Identifier: GPL-3.0-or-later
"""Walking TNT: scorched goblin blaster in goggles and leather apron, strapped to a powder keg far too big for him."""
import math

import numpy as np

from hero.armor import along, piece
from hero.body import Body
from hero.cloth import holes, pleats, torn
from hero.dress import strip
from hero.figure import Clip, Figure
from hero.motion import Track, add, walk
from hero.rig import unit
from hero.sdf import F, ball, box, cap, chain, cyl, ell, field, lathe, noise, smax, smin, step, torus, union

SKIN = "#9a9068:skin"
SOOT = "#2b2622:skin"
BURN = "#6e4640:skin"
LEATHER = "#4d3626:leather"
IRON = "#4a4f5c:worn"
#: middle, half height and radii (ends, belly) of the keg
KEG, HALF, R0, R1 = np.array([0, 0.405, 1.285]), 0.425, 0.262, 0.325
#: direction from the keg to the camera of the back view: there is the sign
SIGN = unit([-0.60, 0.80, 0])


class Unit(Figure):
    PORTRAIT = dict(frame=2.42, ground=(0.5, 0.95), yaw=18, elevation=10)

    def build(self):
        b = self.body = self.rig = Body(height=1.55, muscle=0.78, shoulders=0.98, waist=0.92, arms=1.0, legs=0.95, armlen=1.20, leg=0.93, head=1.40, neck=0.4, hands=1.45, belly=0.35)
        b.bone("keg", "chest", (0, 0.10, 1.10))
        b.bone("fuse", "keg", KEG + (0.02, -0.03, HALF - 0.02))
        b.bone("spark", "fuse", KEG + (0.02, -0.03, HALF))
        self.goblin(b)
        self.head(b)
        self.clothes(b)
        self.keg(b)
        self.sticks(b)

    def soot(self, seed=0):
        return [(lambda p: 0.75 * step(noise(p, 9, 3 + seed, 3), 0.02, 0.40), SOOT), (lambda p: 0.7 * step(noise(p, 7, 23 + seed, 2), 0.20, 0.45), BURN)]

    # ---- the goblin -------------------------------------------------------------------------

    def goblin(self, b):
        scars = lambda p: 0.004 * noise(p, 26, 4, 2)
        self.add(b.of("chest", "spine", "pelvis", "neck", "arm", "fore").disp(scars, 0.01), SKIN, res=0.0085, over=self.soot())
        self.add(b.hand("R", "claw", 1.0, 1.15, claws=0.030), SKIN, bone="handR", res=0.0068, over=[(field(lambda p: 0.04 - np.sqrt(((p - b.at("handR").astype(F)) ** 2).sum(1))), SOOT, 0.7)])
        self.add(b.hand("L", "grip", 1.0, 1.25), LEATHER, bone="handL", res=0.0068)
        feet = b.of("shin", "foot", "toe", k=0.03).grow(0.004)
        claws = [cap(b.at(f"toe{s}") + (x, -0.060 - 0.010 * (abs(x) < 0.02), 0.004), b.at(f"toe{s}") + (x * 1.1, -0.115, 0.002), 0.012, 0.002) for s in "LR" for x in (-0.030, -0.004, 0.024)]
        self.add(feet.both(field(lambda p: 0.003 - p[:, 2]), 0.008), SKIN, only=("shin", "foot", "toe"), res=0.009, over=[(field(lambda p: p[:, 2] - 0.09 - 0.04 * noise(p, 14, 2)), SOOT, 0.7)])
        for s, i in (("L", 0), ("R", 3)):
            self.add(union(claws[i:i + 3]), "#5a4c38:bone", bone=f"toe{s}", res=0.006)

    def head(self, b):
        s, c = b.head_size, b.at("head")
        q = lambda x, y, z: c + np.array([x, y, z]) * s
        e = lambda x, y, z, a, d, f, turn=None: ell(q(x, y, z), np.array([a, d, f]) * s, turn)
        # Low skull, long hooked nose, wide jaw, a grin from ear to ear.
        h = union([e(0, 0.020, 0.150, 0.084, 0.104, 0.082), e(0, -0.030, 0.112, 0.078, 0.066, 0.066)], 0.04 * s)
        h = h.u(e(0, -0.044, 0.046, 0.066, 0.052, 0.040), k=0.04 * s).u(chain([q(0, -0.080, 0.022), q(0, -0.100, 0.004), q(0, -0.112, -0.006)], np.array([0.030, 0.022, 0.011]) * s, n=3), k=0.03 * s)
        for d in (1, -1):
            h = h.u(e(d * 0.056, -0.056, 0.082, 0.026, 0.026, 0.017, (0, d * 26, d * 30)), k=0.025 * s)  # cheek bones
            h = h.u(chain([q(d * 0.006, -0.096, 0.132), q(d * 0.036, -0.098, 0.150), q(d * 0.070, -0.066, 0.158)], np.array([0.013, 0.015, 0.009]) * s, n=4), k=0.02 * s)
            h = h.cut(e(d * 0.034, -0.110, 0.118, 0.026, 0.034, 0.020), 0.015 * s)
        h = h.u(chain([q(0, -0.092, 0.126), q(0, -0.136, 0.112), q(0, -0.166, 0.078), q(0.004, -0.160, 0.052)], np.array([0.013, 0.017, 0.017, 0.007]) * s, n=5), k=0.016 * s)
        for d in (1, -1):
            h = h.u(e(d * 0.016, -0.122, 0.076, 0.012, 0.017, 0.010), k=0.010 * s)
        grin = [q(x, -0.112 + 16 * x * x, 0.034 + 14 * x * x) for x in (-0.056, -0.038, -0.018, 0, 0.018, 0.038, 0.056)]
        slot = chain([g + np.array([0, -0.016, 0]) * s for g in grin], np.array([0.005, 0.014, 0.0185, 0.0195, 0.0185, 0.014, 0.005]) * s, n=4)
        h = h.u(chain([g + np.array([0, 0.008, 0]) * s for g in grin], np.array([0.012, 0.022, 0.027, 0.028, 0.027, 0.022, 0.012]) * s, n=4), k=0.014 * s).cut(slot, 0.004 * s)
        wr = lambda p: 0.0022 * np.sin(np.sqrt(((p - q(0, -0.10, 0.03).astype(F)) ** 2).sum(1)) * 330) * step(np.abs(p[:, 0]), 0.045 * s, 0.065 * s) * step(p[:, 1] - c[1], 0.0, -0.05)
        h = h.disp(wr, 0.004)
        ears = []
        for d in (1, -1):
            tipz = 0.172 if d > 0 else 0.150
            ear = chain([q(d * 0.074, 0.010, 0.098), q(d * 0.118, 0.022, 0.118), q(d * 0.170, 0.044, 0.142), q(d * 0.232, 0.080, tipz)], np.array([0.024, 0.034, 0.024, 0.003]) * s, n=6)
            ear = ear.cut(chain([q(d * 0.092, -0.022, 0.106), q(d * 0.126, -0.012, 0.120), q(d * 0.172, 0.014, 0.142), q(d * 0.215, 0.050, 0.156)], np.array([0.014, 0.024, 0.016, 0.004]) * s, n=6), 0.006 * s)
            if d < 0:
                ear = ear.cut(ball(q(-0.164, 0.050, 0.170), 0.017 * s), 0.004)
            ears.append(ear)
        h = h.u(*ears, k=0.012 * s)
        self.add(h, SKIN, bone="head", res=0.0052, over=self.soot(5) + [(slot.grow(0.003), "#1a0c0e:flat")])
        self.add(torus(q(-0.186, 0.052, 0.128), 0.020 * s, 0.0055 * s, (0, 70, 20)), "steel_dark", bone="head", res=0.0045)
        fangs, rnd = [], np.random.RandomState(3)
        for i in range(9):
            x = (i - 4) * 0.0112
            y, z = -0.121 + 16 * x * x, 0.034 + 14 * x * x
            ln = 0.025 * rnd.uniform(0.75, 1.15)
            if i != 6:
                fangs.append(cap(q(x, y + 0.003, z + 0.017), q(x * 1.02, y - 0.002, z + 0.017 - ln), 0.0064 * s, 0.0018 * s))
            if i != 2:
                fangs.append(cap(q(x + 0.005, y + 0.002, z - 0.019), q(x + 0.005, y - 0.002, z - 0.019 + ln * 0.9), 0.0062 * s, 0.0018 * s))
        self.add(union(fangs), "#d9c88e:bone", bone="head", res=0.0045)
        # Blaster's goggles: heavy iron rings, one glass is cracked.
        rings, glass = [], []
        for d in (1, -1):
            o, n = q(d * 0.0365, -0.100, 0.118), unit([d * 0.42, -1, 0.06])
            r = (0.0335 if d < 0 else 0.0300) * s
            rings.append(cyl(o - n * 0.018, o + n * 0.018 * s * 1.6, r, 0.004).cut(cyl(o, o + n * 0.09, r * 0.70, 0.002), 0.003))
            glass.append(cyl(o - n * 0.010, o + n * 0.010 * s, r * 0.76, 0.003))
        band = piece(union([e(0, 0.020, 0.150, 0.084, 0.104, 0.082), e(0, -0.030, 0.112, 0.078, 0.066, 0.066)], 0.04 * s).grow(0.013 * s), 0.004,
                     field(lambda p: smax(np.abs(p[:, 2] - q(0, 0, 0.122)[2]) - 0.013 * s, c[1] - 0.075 * s - p[:, 1], 0.004)), rim=0.004, height=0.002)
        self.add(band.field, "leather_black", bone="head", res=0.006)
        self.add(union(rings).u(cap(q(-0.010, -0.112, 0.119), q(0.010, -0.112, 0.119), 0.009 * s), k=0.006), IRON, bone="head", res=0.0052, edge=1.3)
        # Smoked glass; behind it only a narrow, angry glint.
        slits = union([ell(q(d * 0.0385, -0.118, 0.1165), np.array([0.0165, 0.020, 0.0046]) * s, (0, -d * 20, 0)) for d in (1, -1)])
        crack = chain([q(-0.062, -0.10, 0.140), q(-0.046, -0.13, 0.128), q(-0.050, -0.13, 0.112), q(-0.034, -0.13, 0.096)], [0.0022], n=1)
        self.add(union(glass), "#141a16:gem", bone="head", res=0.0042, over=[(slits, "#e4f27a:glow:2.0"), (crack, "#9aa79a:gem")])
        shades = [ell(q(d * 0.0385, -0.112, 0.146), np.array([0.034, 0.026, 0.016]) * s, (0, -d * 20, d * 20)).cut(ell(q(d * 0.0385, -0.112, 0.128), np.array([0.040, 0.030, 0.015]) * s, (0, -d * 20, d * 20)), 0.003) for d in (1, -1)]
        self.add(union(shades), IRON, bone="head", res=0.005, edge=1.3)
        # Headscarf with a knot and two tails.
        top = union([e(0, 0.020, 0.150, 0.084, 0.104, 0.082), e(0, -0.030, 0.112, 0.078, 0.066, 0.066)], 0.04 * s).grow(0.016 * s)
        line = lambda p: q(0, 0, 0.166)[2] - 0.55 * np.maximum(0, p[:, 1] - c[1] + 0.02) - p[:, 2] + 0.006 * noise(p, 22, 2)
        folds = lambda p: 0.006 * np.sin((p[:, 1] - c[1]) * 90 + (p[:, 2] - c[2]) * 60 + 2 * noise(p, 9)) * step(p[:, 1] - c[1], -0.05, 0.05) + 0.003 * noise(p, 24)
        sc = piece(top.disp(folds, 0.01), 0.0, field(line), rim=0.018, height=0.006)
        knot = union([ball(q(0, 0.128, 0.118), 0.024 * s), ell(q(0.026, 0.134, 0.126), np.array([0.026, 0.014, 0.018]) * s, (0, -30, 0)), ell(q(-0.026, 0.134, 0.126), np.array([0.026, 0.014, 0.018]) * s, (0, 30, 0))], 0.008)
        self.add(sc.field.u(knot, k=0.01), "team", bone="head", res=0.0062, over=[(sc.rim, "team_light")])
        tails = [[q(d * 0.012, 0.132, 0.112) + np.array([d * 0.030 * j + 0.006 * d * j * j, 0.018 * j, -0.034 * j]) for j in range(6)] for d in (1, -1)]
        self.locks(tails, [0.020, 0.024, 0.030, 0.026, 0.008], "team", hold=(1, 0.5, 0, 0, 0), n=16, seg=8, flat=0.28, bone="head", air=2.0)

    def clothes(self, b):
        p_ = b._p
        # Breeches, torn at the knee.
        low = lambda p: np.where(p[:, 0] > 0, 0.36, 0.30) + 0.05 * noise(p * np.array([1, 1, 0.25], F), 30, 3)
        crease = lambda p: 0.007 * np.sin(p[:, 2] * 85 + 4 * noise(p, 8)) + 0.004 * noise(p, 22)
        self.add(b.of("thigh", "shin", "pelvis", k=0.05).grow(0.022).disp(crease, 0.015).both(field(lambda p: smax(low(p) - p[:, 2], p[:, 2] - p_(0, 0, 1.13)[2], 0.01)), 0.01), "charcoal", only=("pelvis", "thigh", "shin"), res=0.0095)
        # Straps of the keg.
        trunk = b.of("chest", "spine", "pelvis", k=0.05)
        z0 = p_(0, 0, 1.16)[2]
        st = piece(trunk, 0.030, field(lambda p: smax(np.abs(np.abs(p[:, 0]) - 0.098 - 0.03 * step(p[:, 2], 1.12, 0.95)) - 0.024, z0 - p[:, 2], 0.01)), rim=0.008, height=0.004)
        self.add(st.field, "leather_dark", bone="chest", res=0.0075, over=[(st.rim, "leather")])
        self.add(union([box((d * 0.108, -0.122, 1.055), (0.062, 0.020, 0.050), 0.006, (6, 0, 0)).cut(box((d * 0.108, -0.130, 1.055), (0.036, 0.05, 0.026), 0.003), 0.002) for d in (1, -1)]), "bronze", bone="chest", res=0.006)
        # Kerchief with a point on the chest.
        coat = b.of("chest", "neck", "clav", k=0.07)
        zc = p_(0, 0, 1.50)[2]
        region = field(lambda p: smax(zc - 0.085 * step(np.abs(p[:, 0]), 0.10, 0.0) * (p[:, 1] < 0) + 0.45 * np.abs(p[:, 0]) + 0.010 * noise(p, 20) - p[:, 2], p[:, 2] - p_(0, 0, 1.625)[2] - 0.25 * np.maximum(0, p[:, 1]), 0.02))
        fold = lambda p: 0.009 * np.sin(p[:, 2] * 150 + 2.4 * np.cos(np.arctan2(p[:, 0], -p[:, 1])) + 2 * noise(p, 8)) + 0.004 * noise(p, 20)
        self.add(coat.grow(0.036).disp(fold, 0.015).both(region, 0.012), "team", bone="chest", res=0.0078)
        # Apron of thick leather with burnt edges.
        over = b.of("chest", "spine", "pelvis", "thigh", k=0.08)
        self.solid(over.grow(0.018), "pelvis", 0.006)
        g = strip(b, 0.0, 0.33, 1.44, 0.93, -1, over=over.grow(0.030), nu=12, nv=7, taper=1.12)
        w = np.array([0.62, 0.72, 0.86, 1, 1.02, 1, 1, 1, 1, 1, 1, 1])
        g[..., 0] *= w[:, None]
        scorch = lambda u, v, s: np.clip(step(u + 0.10 * np.sin(v * 23) + 0.06 * np.sin(v * 51), 0.80, 0.98) + step(np.abs(v - 0.5), 0.44, 0.50), 0, 1)
        self.drape(g, (1, 1, 1, 0.98, 0.98, 0.9, 0.3, 0.05, 0, 0, 0, 0), LEATHER, inside="leather_black", nu=56, nv=44, thick=0.018, pleats=pleats(2, 0.010, 0.45, 4), hem=torn(0.14, 6, 5), holes=holes(0.25, 9, 3, 0.55),
                   over=[(scorch, "#15110f:leather")], only=("chest", "spine", "pelvis"), air=0.5, bend=0.6)
        belt = piece(b.of("pelvis", "spine", "thigh", k=0.08), 0.052, field(lambda p: np.abs(p[:, 2] - p_(0, 0, 1.115)[2]) - 0.024), rim=0.008, height=0.004)
        self.belt = belt.field
        self.add(belt.field, "leather_black", bone="pelvis", res=0.008, over=[(belt.rim, "leather")])
        self.add(box((0.0, -0.165, p_(0, 0, 1.115)[2]), (0.080, 0.024, 0.066), 0.008), "bronze", bone="pelvis", res=0.007)
        # Bandages on the arms.
        for s, a, e in (("R", 0.28, 0.92), ("L", 0.10, 0.60)):
            el, wr = b.at(f"fore{s}"), b.at(f"hand{s}")
            d = unit(wr - el).astype(F)
            wraps = lambda p, el=el, d=d: 0.006 * np.abs(np.sin((p - el.astype(F)) @ d * 95 + 1.6 * np.arctan2(p[:, 0] - el[0], p[:, 1] - el[1])))
            f = piece(b.arm_of(s), 0.008, along(el, wr, a, e), rim=0.006, height=0.002, relief=wraps)
            self.add(f.field, "#8d8068:cloth", bone=f"fore{s}", res=0.0065, over=[(lambda p: 0.7 * step(noise(p, 12, 2, 2), 0.0, 0.4), SOOT)])

    # ---- the bomb ---------------------------------------------------------------------------

    def keg(self, b):
        n = 9
        prof = [(0.0, -HALF + 0.035)] + [(R0 - 0.022, -HALF + 0.035), (R0 - 0.022, -HALF)]
        prof += [(R0 + (R1 - R0) * math.cos(math.pi / 2 * (i / n * 2 - 1)) ** 0.9 if 0 < i < n else R0, -HALF + 2 * HALF * i / n) for i in range(n + 1)]
        prof += [(R0 - 0.022, HALF), (R0 - 0.022, HALF - 0.035), (0.0, HALF - 0.035)]
        ang = lambda p: np.arctan2(p[:, 0] - KEG[0], p[:, 1] - KEG[1])
        rad = lambda p: np.sqrt((p[:, 0] - KEG[0]) ** 2 + (p[:, 1] - KEG[1]) ** 2)
        z = lambda p: p[:, 2] - KEG[2]
        staves = lambda p: -0.011 * step(np.abs((ang(p) * 18 / (2 * math.pi)) % 1 - 0.5), 0.44, 0.49) * step(rad(p), R0 - 0.03, R0 - 0.01) + 0.004 * noise(p * np.array([1, 1, 0.25], F), 30, 2) \
            - 0.008 * step(np.abs((p[:, 0] * 8.5) % 1 - 0.5), 0.44, 0.49) * step(rad(p), R0 - 0.024, R0 - 0.034)
        body = lathe(prof, KEG).disp(staves, 0.02)
        # The painted middle with the sign: a grinning skull over crossed fuses.
        t = np.array([SIGN[1], -SIGN[0], 0]) * -1.0  # to the right of somebody who looks at the sign

        def sign(p):
            d = (p - KEG.astype(F))
            x, y = d @ t.astype(F), z(p) - 0.048
            r = lambda cx, cy, rr: np.sqrt((x - cx) ** 2 + (y - cy) ** 2) - rr
            bar = lambda k: np.maximum(np.abs(0.62 * (y + 0.085) - k * 0.78 * x) - 0.021, np.abs(x) - 0.175)
            ends = smin(smin(r(0.165, 0.045, 0.030), r(-0.165, 0.045, 0.030), 0), smin(r(0.165, -0.215, 0.030), r(-0.165, -0.215, 0.030), 0), 0)
            skull = smin(r(0, 0.055, 0.112), np.maximum(np.abs(x) - 0.066, np.abs(y + 0.055) - 0.052), 0.03)
            holes_ = np.minimum(np.minimum(r(0.046, 0.038, 0.034), r(-0.046, 0.038, 0.034)), np.maximum(np.abs(x) - 0.014 - (0.0 - y) * 0.4, np.abs(y + 0.018) - 0.020))
            gaps = np.minimum(np.minimum(np.abs(x), np.abs(np.abs(x) - 0.034)) - 0.0065, 9) + 9 * (np.abs(y + 0.088) > 0.026)
            moat = skull - 0.020
            bones = np.maximum(smin(smin(bar(1), bar(-1), 0), ends, 0.01), -moat)
            f = np.minimum(np.maximum(skull, -np.minimum(holes_, gaps)), bones)
            return np.where(d @ SIGN.astype(F) > 0.05, f, 1.0)

        mark = field(sign)
        body = body.disp(lambda p: 0.006 * step(sign(p), 0.003, -0.004), 0.01)
        worn = lambda p: 0.85 * step(noise(p * np.array([1, 1, 0.35], F), 14, 6, 3), 0.22, 0.42)
        paint_ = field(lambda p: smax(np.abs(z(p)) - 0.262, R0 - 0.01 - rad(p), 0))
        self.add(body, "wood_dark", bone="keg", res=0.0085, size=1.4, over=[(paint_, "team"), (lambda p: worn(p) * (np.abs(z(p)) < 0.262), "wood_dark"), (mark, "#e2d9bf:cloth")])
        hoops = []
        for h, w in ((-0.375, 0.030), (-0.262, 0.024), (0.262, 0.024), (0.375, 0.030)):
            rr = R0 + (R1 - R0) * math.cos(math.pi / 2 * h / HALF) ** 0.9
            hoops.append(lathe([(rr - 0.03, h - w), (rr + 0.011, h - w), (rr + 0.013, h + w), (rr - 0.03, h + w)], KEG, r=0.003))
        rivets = [ball(KEG + np.array([math.sin(a) * rr, math.cos(a) * rr, h]), 0.013) for h, rr in ((-0.375, R0 + 0.026), (0.375, R0 + 0.026)) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
        self.add(union(hoops), IRON, bone="keg", res=0.0085, over=[(lambda p: 0.6 * step(noise(p, 12, 3, 2), 0.05, 0.4), "#4c3529:worn")])
        self.add(union(rivets), "steel_dark", bone="keg", res=0.007)
        # Bung with the fuse; powder has leaked out around it.
        top = KEG + np.array([0.02, -0.03, HALF - 0.035])
        self.add(cyl(top - (0, 0, 0.01), top + (0, 0, 0.050), 0.058, 0.010).u(torus(top + (0, 0, 0.012), 0.062, 0.014)), "iron", bone="keg", res=0.007)
        pts = [top + (0, 0, 0.02), top + (0.0, -0.01, 0.12), top + (-0.020, 0.030, 0.225), top + (-0.085, 0.090, 0.300), top + (-0.185, 0.120, 0.385)]
        rope = chain(pts, [0.023, 0.022, 0.021, 0.020, 0.018], n=6)
        twist = lambda p: 0.005 * np.sin(np.linalg.norm(p - top.astype(F), axis=1) * 150 + 2 * np.arctan2(p[:, 1] - top[1], p[:, 0] - top[0]))
        end = pts[-1]
        self.add(rope.disp(twist, 0.008), "#b7a880:cloth", bone="fuse", res=0.0065, over=[(ball(end, 0.075), "#1d1a18:cloth")])
        self.b_end = tuple(float(v) for v in end)
        self.rig.bones["spark"].pos = np.asarray(end, float)
        self.add(ball(end, 0.026).disp(lambda p: 0.008 * noise(p, 60), 0.01), "#ffdc78:glow:2.2", bone="spark", res=0.006)
        self.TIP = ("fuse", self.b_end)

    def sticks(self, b):
        """Blasting sticks: a bundle in the left fist, more of them in the belt."""

        def stick(c, d, ln, r, bone, frame=None):
            c, d = np.asarray(c, float), unit(d)
            kw = dict(bone=bone, frame=frame)
            self.add(cyl(c - d * ln / 2, c + d * ln / 2, r, 0.006), "#a08c62:cloth", res=0.0068, over=[(field(lambda p: np.abs((p - c.astype(F)) @ d.astype(F)) - ln * 0.24), "team")], **kw)
            a = c + d * ln / 2
            self.add(chain([a, a + d * 0.03 + (0.006, 0, 0), a + d * 0.055 + (0.022, -0.006, 0)], [0.008, 0.007, 0.006], n=3), "#cbbd95:cloth", res=0.005, **kw)

        z = b._p(0, 0, 1.115)[2]
        for x, y, tilt in ((-0.150, -0.105, 0.10), (-0.186, -0.050, 0.02), (-0.200, 0.012, -0.06), (0.158, -0.100, 0.0), (0.190, -0.040, -0.05)):
            stick((x, y, z + 0.012), (-tilt * np.sign(x) * -1, -0.10, 1), 0.185, 0.0285, "pelvis")
        m = self.rig.socket("L")
        for x, y in ((0.0, 0.030), (-0.028, -0.020), (0.030, -0.020)):
            stick((x, y, 0.045), (0, 0, 1), 0.30, 0.0290, "handL", m)
        self.add(torus((0, -0.004, 0.105), 0.053, 0.010).u(torus((0, -0.004, 0.120), 0.053, 0.009)), "leather_dark", bone="handL", frame=m, res=0.0065)

    # ---- movement -------------------------------------------------------------------------

    #: bent under the load, bundle of sticks raised, the other claw itches
    BASE = dict(pelvis=(0, -0.03, -0.075), hips=(14, 0, -8), spine=(8, 0, 0), chest=(8, 0, 0), neck=(0, 0, 0), head=(-34, 0, 4),
                handR=(-0.34, -0.26, 0.86), aimR=(0.80, -0.2, 0.55), edgeR=(-0.2, -0.85, -0.3), elbowR=(-0.9, 0.5, 0.0),
                handL=(0.35, -0.30, 0.98), aimL=(0.25, -0.2, 0.95), elbowL=(0.9, 0.4, -0.3),
                footL=(0.05, -0.10, 0), footR=(-0.05, 0.09, 0), yawL=(18,), yawR=(-26,), kneeL=(0.45, -1, 0), kneeR=(-0.45, -1, 0), spark_size=(0.001,), keg=(-9, 0, 0))

    #: both runs cover the same ground, the game uses one value
    STRIDE, DUTY = 0.60, 0.36
    CELL_WAY = STRIDE / DUTY
    RUN = dict(BASE, pelvis=(0, 0, -0.035), hips=(6, 0, 0), spine=(8, 0, 0), chest=(6, 0, 0), head=(-26, 0, 0), footL=(0, 0, 0), footR=(0, 0, 0), yawL=(12,), yawR=(-12,))

    def fidget(self, f):
        """Hops from one foot to the other, the keg rocks along."""
        t = f / 8
        w = lambda n, ph=0.0: math.sin(2 * math.pi * (2 * n * t + ph))
        look = math.tanh(3 * math.sin(2 * math.pi * (t + 0.2)))
        l, r = max(0.0, w(1)), max(0.0, -w(1))
        return add(self.BASE, pelvis=(0.030 * w(1, 0.5), 0, 0.016 * abs(w(1))), hips=(0, 3 * w(1), 0), footL=(0, 0, 0.060 * l), footR=(0, 0, 0.060 * r), pitchL=(16 * l,), pitchR=(16 * r,),
                   chest=(1.5 * w(2, 0.1), -3 * w(1, -0.05), 3 * w(1, 0.2)), head=(3 * w(2, 0.3), 6 * w(1, 0.1), 12 * look), keg=(2 * w(2, 0.0), 4 * w(1, -0.12), 0), fuse=(5 * w(2, 0.2), 9 * w(1, -0.2), 0),
                   handR=(0.02 * w(2), 0, 0.03 * w(2, 0.2)), handL=(0, 0, 0.035 * w(2, 0.45)))

    def run(self, t, mad=0.0):
        w = lambda n, ph=0.0: math.sin(2 * math.pi * (n * t + ph))
        p = walk(self.RUN, t, stride=self.STRIDE, lift=0.17, bounce=0, lean=15 - 7 * mad, crouch=0.04, arms=0.13 * (1 - mad), duty=self.DUTY, turn=14, sway=0.015, width=0.01, head=0.8)
        hop = -math.cos(4 * math.pi * (t - self.DUTY / 2))
        return add(p, pelvis=(0, 0, 0.034 * hop), chest=(0, 4 * w(1, 0.1), 0), head=(3 * w(2, 0.2), 0, 0), keg=(4.0 * w(2, 0.30), 5 * w(1, 0.0), 0), keg_at=(0, 0, 0.012 * w(2, 0.36)), fuse=(9 * w(2, 0.15), 10 * w(1, 0.9), 0))

    def panic(self, f):
        """The fuse burns: head thrown back, screaming, arms flailing over the head."""
        t = f / 10
        w = lambda n, ph=0.0: math.sin(2 * math.pi * (n * t + ph))
        c = lambda n, ph=0.0: math.cos(2 * math.pi * (n * t + ph))
        p = self.run(t, 1.0)
        p.update(handR=(-0.52 - 0.05 * c(1, 0.1), -0.24 + 0.13 * w(1, 0.1), 1.62 + 0.09 * c(1, 0.1)), edgeR=(-0.35 + 0.35 * w(1, 0.2), -0.25, 0.9), aimR=(0.8, -0.5, 0.2), elbowR=(-1, 0.2, -0.3),
                 handL=(0.36 + 0.05 * c(1, 0.6), -0.24 + 0.13 * w(1, 0.6), 1.66 + 0.09 * c(1, 0.6)), aimL=(0.15 + 0.4 * w(1, 0.7), -0.35, 0.9), elbowL=(1, 0.2, -0.3))
        return add(p, head=(-8 + 5 * w(2), 9 * w(1, 0.2), 10 * w(1, 0.45)), spark_size=(1.05 + 0.25 * w(3),))

    def clips(self):
        B = self.BASE
        way = self.CELL_WAY * 0.63 / 2.0
        return dict(
            idle=Clip(8, 1.6, self.fidget, loop=True, wind=(0.4, 1.0, 0.1)),
            walk=Clip(12, way, lambda f: self.run(f / 12), loop=True, wind=(0, 2.0, 0)),
            special=Clip(10, way, self.panic, loop=True, wind=(0, 2.2, 0.2)),
            # Stumbles, falls flat, and the keg comes down on him.
            death=Clip(10, 1.15, Track(B, [
                (1.0, dict(chest=(-10, 6, 16), head=(-46, 10, 20), pelvis=(0, 0.03, -0.05), handR=(-0.46, -0.16, 1.30), edgeR=(-0.4, 0, 0.9), handL=(0.46, -0.12, 1.30), keg=(-8, 6, 0), fuse=(-16, 8, 0))),
                (3.4, dict(turn=(34, 6, 8), root=(0, 0.16, 0.0), pelvis=(0, 0, -0.14), hips=(6, 0, 0), chest=(6, -4, -6), head=(-42, 0, 0), handR=(-0.30, -0.34, 1.34), edgeR=(-0.1, -0.7, 0.7), handL=(0.32, -0.34, 1.30), footR=(-0.05, 0.10, 0.16), pitchR=(50,),
                           footL=(0.05, 0.0, 0.05), pitchL=(40,), keg=(6, -4, 0), keg_at=(0, 0.05, 0.05), fuse=(14, -8, 0))),
                (5.6, dict(turn=(84, 0, 10), root=(0, 0.50, 0.13), pelvis=(0, 0, -0.02), hips=(0, 0, 0), spine=(-2, 0, 0), chest=(-4, 0, 0), head=(-30, 0, 24), handR=(-0.42, -0.02, 1.52), edgeR=(-0.4, 0, 0.9), handL=(0.50, -0.02, 1.30), edgeL=(0.7, 0, 0.6), aimL=(-0.3, -0.7, 0.4),
                           elbowR=(-1, 0, 0.2), elbowL=(1, 0, 0.2), footL=(0.09, 0, 0.0), footR=(-0.10, 0, 0.0), pitchL=(60,), pitchR=(60,), keg=(4, 0, 0), keg_at=(0, 0.17, 0.10), fuse=(-22, 0, 0))),
                (7.0, dict(turn=(88, 0, 10), root=(-0.10, 0.62, 0.10), keg=(-3, 9, 0), keg_at=(0.02, -0.035, 0.10), fuse=(24, 14, 0), head=(-20, 0, 34))),
                (8.0, dict(keg=(0, 13, 0), keg_at=(0.03, 0.012, 0.10), fuse=(-6, 8, 0))),
                (9.0, dict(keg=(-2, 15, 0), keg_at=(0.03, -0.030, 0.10), fuse=(6, 10, 0))),
            ], 10, end=False), views=("front",), ground=True, wind=(0, 0.1, 0)),
        )

    def portrait(self):
        """Holds the bundle up and grins; the keg towers over him."""
        return dict(self.BASE, pelvis=(0, -0.02, -0.05), hips=(4, 0, -4), spine=(4, 0, 0), chest=(4, 4, 0), head=(-18, -8, -10), handL=(0.44, -0.24, 1.30), aimL=(0.25, -0.15, 0.95), handR=(-0.42, -0.30, 1.06), edgeR=(-0.4, -0.7, 0.5),
                    aimR=(0.8, -0.3, 0.4), footL=(0.09, -0.12, 0), footR=(-0.09, 0.08, 0), spark_size=(1.0,)), (0.7, 0.9, 0.3)
