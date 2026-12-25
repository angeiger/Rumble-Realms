# SPDX-License-Identifier: GPL-3.0-or-later
"""Bombardier beetle: war beast of the size of a rhinoceros. Black ribbed chitin with worn team paint, forked horn and
toothed pincers, an iron mortar strapped to its back, saddle cloth and pennon in team colour, glowing acid glands."""
import math

import numpy as np

from figures.whelp import SIDES, carve, melt, more_of, skin_of
from hero.armor import rivets
from hero.cloth import pleats, torn
from hero.dress import hug
from hero.figure import Clip, Figure
from hero.motion import TAU, Track, smooth, wave
from hero.rig import Rig, about, mat, put
from hero.sdf import F, S, ball, box, cap, cells, chain, cyl, ell, field, lathe, length, noise, prism, rot, smax, step, torus, union

#: hip, knee, ankle, claw of the three legs on the left side
LEGS = [((0.22, -0.36, 0.42), (0.50, -0.55, 0.62), (0.60, -0.76, 0.10), (0.65, -0.88, 0.025)),
        ((0.27, -0.06, 0.40), (0.59, -0.08, 0.63), (0.74, -0.10, 0.10), (0.86, -0.13, 0.025)),
        ((0.25, 0.26, 0.42), (0.55, 0.42, 0.63), (0.68, 0.66, 0.10), (0.76, 0.77, 0.025))]
GUN = np.array([0, 0.08, 1.06])   # trunnions of the mortar
TILT = 58                         # degrees between the barrel and the vertical at rest


class Unit(Figure):
    HIT = 6
    PORTRAIT = dict(frame=3.6, ground=(0.5, 0.80), elevation=12, yaw=32)
    CHITIN, HORN, IRON = "#22241f:chitin", "#151512:chitin", "#4a4d55:worn"

    def build(self):
        r = self.rig = self.body = Beetle()
        r.make()
        self.detail = 0.92
        self.shell(r)
        self.head(r)
        for i in range(3):
            for s, k in SIDES:
                self.leg(r, i, s, k)
        self.mortar(r)
        self.gear(r)
        self.cloth(r)
        self.TOP = ("body", (0, 0.0, 1.36))

    # ---- body -----------------------------------------------------------------------------

    def shell(self, r):
        # Wing cases: high dome with ribs, a seam and a raised brim.
        dome = ell((0, 0.27, 0.60), (0.455, 0.60, 0.375)).u(ell((0, 0.05, 0.66), (0.40, 0.34, 0.31)), k=0.10)
        keep = field(lambda p: smax(0.47 - 0.10 * step(p[:, 1], 0.4, 0.85) - p[:, 2], -0.115 - p[:, 1] + 0.10 * np.abs(p[:, 0]), 0.03))
        case = dome.both(keep, 0.03)

        def ribs(p):
            a = np.arctan2(np.abs(p[:, 0]), p[:, 2] - 0.44) / (0.55 + 0.45 * np.sqrt(np.clip(1 - ((p[:, 1] - 0.27) / 0.66) ** 2, 0.02, 1)))
            rib = 0.013 * np.abs(np.cos(a * 11.0)) ** 0.7
            pits = 0.005 * step(cells(p, 24, 3)[0], 0.016, 0.006)
            seam = 0.030 * step(np.abs(p[:, 0]), 0.012, 0.002)
            brim = 0.022 * step(p[:, 2] + 0.10 * step(p[:, 1], 0.4, 0.85), 0.525, 0.505)
            return np.maximum(rib - pits, brim) - seam

        body = carve(case, ribs, 0.035)
        self.dome = case

        def chips(p):
            return 0.030 * noise(p, 17, 2, 2) + 0.018 * noise(p, 50, 5)

        def band(p):
            """War paint: two broad fields that taper to the rear, a bar across, worn at the edges."""
            x, y = np.abs(p[:, 0]), p[:, 1]
            inner = 0.075 + 0.02 * np.sin(y * 9)
            outer = 0.42 * np.sqrt(np.clip(1 - ((y - 0.22) / 0.74) ** 2, 0, 1))
            d = np.maximum(np.maximum(inner - x, x - outer), np.maximum(-0.02 - y, y - 0.86))
            gap = np.abs(y - 0.50 + 0.35 * (x - 0.2)) - 0.035
            return step(np.maximum(d, -gap) + chips(p), 0.008, -0.008)

        sheen = lambda p: 0.55 * step(noise(p, 5, 8, 2) + 0.8 * (p[:, 2] - 0.70), -0.1, 0.5)
        self.add(body, self.CHITIN, bone="body", res=0.0105, ao=case, edge=1.25,
                 over=[(sheen, "#4b4a2a:chitin"), (band, "team:chitin"), (lambda p: band(p) * step(noise(p, 30, 12), 0.35, 0.55), "team_light:chitin", 0.6),
                       (lambda p: step(p[:, 2] + 0.10 * step(p[:, 1], 0.4, 0.85), 0.520, 0.508), "#6a5432:worn")])
        # Soft underside with plates; its end sticks out behind and carries the glands.
        rump = ell((0, 0.28, 0.47), (0.40, 0.60, 0.19)).u(ell((0, 0.72, 0.485), (0.215, 0.235, 0.165)), k=0.08)
        lame = lambda p: 0.026 * (lambda t: step(t, 0, 0.8) * step(t, 1.0, 0.90))((p[:, 1] + 1.0) / 0.105 % 1.0)
        cut = field(lambda p: p[:, 2] - 0.60)
        self.add(carve(rump, lame, 0.035).both(cut, 0.03), "#3a3226:chitin", weights=skin_of(r, [("body", (0, 0, 0.45), (0, 0.42, 0.45), 0.3, 0.3), ("rump", (0, 0.62, 0.48), (0, 0.9, 0.48), 0.2, 0.15)], 0.06), res=0.0125, ao=rump, edge=1.2)
        # Acid glows in the joints between the plates.
        gl = field(lambda p: np.maximum(np.abs((p[:, 1] + 1.0) / 0.105 % 1.0 - 0.985 + (((p[:, 1] + 1.0) / 0.105 % 1.0) < 0.5)) * 0.105 - 0.022, np.maximum(np.maximum(0.44 - p[:, 1], p[:, 1] - 0.82), np.maximum(p[:, 2] - 0.592, 0.40 - p[:, 2]))))
        seam = rump.grow(0.0045).both(S(gl.f, (-0.5, 0.42, 0.38), (0.5, 1.0, 0.62)), 0.004)
        self.add(seam, "#a4e01a:glow:1.3", bone="gland", res=0.0085, over=[(lambda p: step(noise(p, 22, 3), 0.0, 0.5), "#e6ff7a:glow:2.2")])
        # Row of blades around the end of the body.
        blades = []
        for a in (-76, -46, -16, 16, 46, 76):
            d = np.array([math.sin(math.radians(a)), math.cos(math.radians(a)), 0])
            o = np.array([0, 0.70, 0.455]) + d * (0.205, 0.225, 0)
            l = 0.19 - 0.0008 * abs(a)
            blades.append(chain([o - d * 0.03, o + d * l * 0.5 + (0, 0, 0.012), o + d * l + (0, 0, 0.055)], [0.040, 0.027, 0.002], n=4))
        self.add(melt(blades), self.HORN, bone="rump", res=0.0095, edge=1.5, over=[(lambda p: step(np.hypot(p[:, 0], p[:, 1] - 0.70), 0.27, 0.37), "#8a7a52:bone", 0.9)])
        # Shield of the thorax with a crest, horns to the sides and paint along its edge.
        th = ell((0, -0.33, 0.625), (0.375, 0.265, 0.270)).u(ell((0, -0.24, 0.76), (0.20, 0.15, 0.13)), k=0.08)
        for k in (1, -1):
            th = th.u(chain([(k * 0.31, -0.40, 0.62), (k * 0.44, -0.50, 0.65), (k * 0.50, -0.63, 0.70)], [0.075, 0.045, 0.004], n=5), k=0.06)
        th = th.u(chain([(0, -0.38, 0.84), (0, -0.55, 0.94), (0, -0.74, 0.96), (0, -0.88, 0.90)], [0.085, 0.060, 0.038, 0.004], n=6), k=0.07)
        shield = th.both(field(lambda p: 0.43 - p[:, 2]), 0.03)

        def thorax(p):
            c1, c2 = cells(p * np.array([1, 1.0, 1.0], F), 15, 6)
            rim = 0.020 * step(np.abs(p[:, 2] - 0.470 - 0.05 * np.abs(p[:, 0])), 0.034, 0.022)
            return np.maximum(0.007 * step(c2 - c1, 0.0, 0.018), rim) - 0.012 * step(np.abs(p[:, 0]), 0.014, 0.004) * step(p[:, 1], -0.30, -0.26)

        edge = lambda p: step(np.abs(np.abs(p[:, 0]) - 0.235) - 0.085 + 0.8 * chips(p) + 0.10 * np.clip(-0.40 - p[:, 1], 0, 1), 0.008, -0.008) * step(p[:, 2], 0.52, 0.54) * step(p[:, 1], -0.52, -0.49)
        self.thorax = th
        self.add(carve(shield, thorax, 0.03), self.CHITIN, bone="body", res=0.0105, ao=th, edge=1.25,
                 over=[(sheen, "#4b4a2a:chitin"), (edge, "team:chitin"), (lambda p: step(np.abs(p[:, 2] - 0.470 - 0.05 * np.abs(p[:, 0])), 0.036, 0.024) * step(p[:, 1], -0.7, -0.6), "#6a5432:worn"),
                       (lambda p: step(p[:, 1], -0.66, -0.84), "#8a7a52:bone")])
        self.add(ell((0, -0.32, 0.47), (0.30, 0.25, 0.15)).u(ell((0, -0.10, 0.45), (0.30, 0.28, 0.14)), k=0.05).disp(lambda p: 0.010 * np.sin(p[:, 1] * 60), 0.02), "#2c2720:chitin", bone="body", res=0.012)

    def head(self, r):
        c = r.at("head")
        q = lambda x, y, z: c + np.array([x, y, z])
        sk = melt([ell(q(0, -0.09, 0.0), (0.165, 0.155, 0.115)), ell(q(0, -0.19, -0.030), (0.115, 0.10, 0.075)), cap(q(-0.125, -0.13, 0.035), q(0.125, -0.13, 0.035), 0.050)], 0.05)
        self.add(carve(sk, lambda p: 0.006 * step(np.subtract(*cells(p, 24, 9)), 0.0, -0.012), 0.012), self.CHITIN, bone="head", res=0.0085, ao=sk, edge=1.3)
        # Great horn: rises in a bow, forks twice.
        h = [chain([q(0, -0.13, 0.04), q(0, -0.34, 0.09), q(0, -0.54, 0.28), q(0, -0.60, 0.54)], [0.085, 0.068, 0.052, 0.036], n=7)]
        for k in (1, -1):
            h += [chain([q(0, -0.595, 0.50), q(k * 0.07, -0.605, 0.62), q(k * 0.17, -0.57, 0.70), q(k * 0.215, -0.50, 0.76)], [0.036, 0.034, 0.024, 0.003], n=5),
                  chain([q(0, -0.50, 0.24), q(k * 0.07, -0.56, 0.29), q(k * 0.13, -0.62, 0.36)], [0.036, 0.024, 0.003], n=4)]
        big = melt(h, 0.03)
        ring = lambda p: 0.006 * np.sin((p[:, 2] - p[:, 1]) * 95) * step(p[:, 2], c[2] + 0.62, c[2] + 0.40)
        tip = lambda p: step(length((p - q(0, -0.05, 0.05).astype(F))), 0.45, 0.75)
        self.add(carve(big, ring, 0.012), self.HORN, bone="head", res=0.0085, ao=big, edge=1.5, over=[(tip, "#8a7a52:bone", 0.85)])
        # Pincers with saw teeth.
        for s, k in SIDES:
            pts = [q(k * 0.10, -0.20, -0.045), q(k * 0.235, -0.36, -0.055), q(k * 0.225, -0.56, -0.040), q(k * 0.075, -0.70, -0.015)]
            j = [chain(pts, [0.058, 0.052, 0.040, 0.004], n=7)]
            for y, x, l in ((-0.38, 0.205, 0.085), (-0.47, 0.215, 0.065), (-0.555, 0.195, 0.085), (-0.625, 0.150, 0.055)):
                a = q(k * x, y, -0.045)
                j.append(chain([a, a + np.array([-k * l * 0.7, -0.010, 0.004]), a + np.array([-k * l * 1.25, -0.035, 0.010])], [0.026, 0.017, 0.002], n=3))
            m = melt(j, 0.012)
            self.add(m, self.HORN, bone=f"jaw{s}", res=0.0085, ao=m, edge=1.6, over=[(lambda p: step(p[:, 1], c[1] - 0.34, c[1] - 0.62), "#8a7a52:bone", 0.9)])
            e = ell(q(k * 0.158, -0.105, 0.022), (0.030, 0.044, 0.034))
            self.add(e.disp(lambda p: 0.0045 * step(cells(p, 75, 1)[0], 0.010, 0.002), 0.01), "#a8842a:gem", bone="head", res=0.0055)
            self.add(torus(q(k * 0.158, -0.105, 0.022), 0.040, 0.011, (0, 80, 0)), self.CHITIN, bone="head", res=0.0075)
            ant = [q(k * 0.115, -0.215, 0.035), q(k * 0.22, -0.31, 0.12), q(k * 0.33, -0.36, 0.11), q(k * 0.42, -0.44, 0.17)]
            f = chain(ant, [0.017, 0.014, 0.013, 0.012], n=5).disp(lambda p: 0.004 * np.sin(p[:, 0] * 190), 0.008)
            f = f.u(*[ell(ant[-1] + np.array([k * (0.022 * i - 0.01), -0.035, 0.018 - 0.012 * i]), (0.010, 0.046, 0.017), (15, 0, -k * 25 * i)) for i in range(3)], k=0.006)
            self.add(f, "#3a3226:chitin", bone=f"ant{s}", res=0.0075)
        self.add(melt([ell(q(k * 0.035, -0.275, -0.075), (0.020, 0.055, 0.020), (30, 0, 0)) for k in (1, -1)], 0.01), "#5a4a30:chitin", bone="head", res=0.008)

    def leg(self, r, i, s, k):
        hip, knee, ank, toe = (np.array(p) * (k, 1, 1) for p in LEGS[i])
        out = np.array([k * 1.0, 0, 0])
        up = np.array([0, 0, 1.0])
        big = (1.0, 0.95, 1.15)[i]
        # Thigh: heavy club with a ridge of thorns.
        d = knee - hip
        th = melt([chain([hip - d * 0.10, hip + d * 0.45 + up * 0.035, knee], np.array([0.076, 0.104, 0.064]) * big, n=5), ball(knee, 0.066 * big), cap(hip, hip + up * 0.02 - out * 0.05, 0.085)], 0.03)
        spikes = [chain([hip + d * t + up * (0.075 + 0.03 * math.sin(math.pi * t)) * big, hip + d * (t + 0.05) + up * 0.165 * big], [0.028, 0.002], n=2) for t in (0.42, 0.62, 0.82)]
        self.add(carve(th.u(*spikes, k=0.012), lambda p: 0.004 * step(np.subtract(*cells(p, 22, 5)), 0.0, -0.012), 0.012), self.CHITIN, bone=f"a{i}{s}", res=0.0112, ao=th, edge=1.35)
        # Shin: flattened digging blade with thorns on the outer side.
        e = ank - knee
        side = np.cross(e, np.cross(up, e))
        side = side / np.linalg.norm(side)
        sh = chain([knee, knee + e * 0.5 + side * 0.012, ank], np.array([0.054, 0.066, 0.046]) * big, n=5)
        thorn = [chain([knee + e * t + side * 0.030, knee + e * (t + 0.10) + side * 0.130 * big], [0.030, 0.002], n=2) for t in (0.28, 0.46, 0.64, 0.82)]
        thorn += [chain([knee + e * 0.95 - side * 0.02, knee + e * 1.10 - side * 0.07], [0.022, 0.002], n=2)]
        self.add(melt([sh] + thorn, 0.012), self.CHITIN, bone=f"b{i}{s}", res=0.0105, ao=sh, edge=1.45)
        self.add(torus(knee * 0.86 + ank * 0.14, 0.050 * big, 0.013, frame_deg(e)), "bronze", bone=f"b{i}{s}", res=0.0105)
        # Foot: beads and two hooks.
        f = toe - ank
        beads = [ball(ank + f * t, r_) for t, r_ in ((0.0, 0.040), (0.38, 0.033), (0.72, 0.030))]
        n = np.cross(f / np.linalg.norm(f), up)
        hooks = [chain([toe - f * 0.15, toe + f * 0.35 + n * j * 0.035 + up * 0.022, toe + f * 0.75 + n * j * 0.055 - up * 0.012], [0.024, 0.017, 0.002], n=4) for j in (1, -1)]
        self.add(melt(beads + [cap(ank, toe, 0.022)], 0.012), "#3a3226:chitin", bone=f"c{i}{s}", res=0.0105)
        self.add(melt(hooks).both(field(lambda p: 0.002 - p[:, 2]), 0.0), "#8a7a52:bone", bone=f"c{i}{s}", res=0.0075)

    # ---- equipment ------------------------------------------------------------------------

    def mortar(self, r):
        m = mat(rot(TILT, 0, 0).astype(float), GUN)
        g = lathe([(0, -0.255), (0.055, -0.255), (0.075, -0.225), (0.145, -0.195), (0.178, -0.130), (0.182, -0.03), (0.168, 0.05), (0.150, 0.12), (0.146, 0.30), (0.165, 0.335), (0.196, 0.36), (0.205, 0.41), (0.192, 0.455),
                   (0.128, 0.455), (0.118, 0.40), (0.116, -0.02), (0, -0.05)], r=0.004)
        rings = union([torus((0, 0, z), R, 0.017) for z, R in ((-0.135, 0.176), (0.055, 0.166), (0.200, 0.148))])
        self.add(g, self.IRON, bone="tube", frame=m, res=0.0088, edge=1.4, over=[(lambda p: step(np.hypot(p[:, 0], p[:, 1]), 0.127, 0.121) * step(p[:, 2], -0.04, 0.0), "#0c0a0a:flat"),
                                                                                  (lambda p: step(np.hypot(p[:, 0], p[:, 1]), 0.127, 0.121) * step(p[:, 2], 0.16, -0.02), "#ff8a1e:glow:1.6"),
                                                                                  (lambda p: step(np.abs(p[:, 2] - 0.41), 0.045, 0.038) * step(np.hypot(p[:, 0], p[:, 1]), 0.18, 0.19), "bronze")])
        self.add(rings.u(cyl((-0.235, 0, 0), (0.235, 0, 0), 0.046, 0.008)), "bronze", bone="tube", frame=m, res=0.0085)
        self.add(rivets([(math.sin(a) * 0.176, math.cos(a) * 0.176, -0.085) for a in np.arange(12) * TAU / 12] + [(math.sin(a) * 0.150, math.cos(a) * 0.150, 0.255) for a in np.arange(12) * TAU / 12], 0.016), "steel", bone="tube", frame=m, res=0.008)
        # Fangs around the muzzle.
        self.add(melt([chain([(math.sin(a) * 0.190, math.cos(a) * 0.190, 0.42), (math.sin(a) * 0.212, math.cos(a) * 0.212, 0.49), (math.sin(a) * 0.200, math.cos(a) * 0.200, 0.545)], [0.024, 0.017, 0.002], n=3) for a in (np.arange(8) + 0.5) * TAU / 8]),
                 "steel_dark", bone="tube", frame=m, res=0.008, edge=1.4)
        self.TIP = ("tube", put(m, (0, 0, 0.50)))
        # Flash and smoke of the shot (tiny until they are needed).
        fl = melt([chain([(0, 0, 0.36), (0, 0, 0.60), (0, 0, 1.06)], [0.095, 0.125, 0.006])] + [chain([(0, 0, 0.44), (math.sin(a) * 0.10, math.cos(a) * 0.10, 0.62), (math.sin(a) * 0.20, math.cos(a) * 0.20, 0.74 + 0.10 * math.sin(a * 2.3))], [0.07, 0.05, 0.004]) for a in np.arange(5) * TAU / 5], 0.05)
        self.add(fl.disp(lambda p: 0.018 * noise(p, 20), 0.03), "#ff7a12:glow:1.6", bone="flash", frame=m, res=0.018, over=[(lambda p: step(np.hypot(p[:, 0], p[:, 1]) + 0.35 * np.clip(p[:, 2] - 0.5, 0, 1), 0.14, 0.05), "#ffe08a:glow:2.4")])
        rnd = np.random.RandomState(2)
        for n in range(3):
            puffs = [ball((0, 0, 0.0), 0.075)] + [ball(rnd.normal(size=3) * 0.055, 0.045 + 0.03 * rnd.rand()) for _ in range(9)]
            self.add(melt(puffs, 0.03).disp(lambda p: 0.012 * noise(p, 26, n, 2), 0.02), "#6b675f:cloth", bone=f"puff{n}", frame=mat(None, r.at(f"puff{n}")), res=0.016)

    def gear(self, r):
        # Carriage: two iron cheeks on a timber bed that is strapped to the shell.
        bed = box((0, 0.10, 0.955), (0.50, 0.50, 0.075), 0.014, (-3, 0, 0))
        self.add(bed.disp(lambda p: 0.004 * np.sin(p[:, 0] * 90 + 3 * noise(p, 6)), 0.01), "wood_dark", bone="body", res=0.0105, over=[(lambda p: step(np.abs(np.abs(p[:, 0]) - 0.215), 0.026, 0.020), "iron")])
        for s, k in SIDES:
            ch = prism([(-0.22, -0.10), (0.20, -0.10), (0.16, -0.02), (0.07, 0.045), (0.05, 0.075), (-0.05, 0.075), (-0.07, 0.045), (-0.17, -0.02)], 0.042, 0.010, (k * 0.222, GUN[1], GUN[2]), (0, 0, 90))
            self.add(ch, self.IRON, bone="body", res=0.0088, edge=1.4)
            self.add(rivets([(k * 0.250, GUN[1] + y, GUN[2] + z) for y, z in ((-0.15, -0.065), (-0.05, -0.065), (0.05, -0.065), (0.13, -0.065), (-0.075, 0.0), (0.075, 0.0))], 0.017), "bronze", bone="body", res=0.008)
            # Powder kegs behind the carriage.
            c = np.array([k * 0.200, 0.475, 0.985])
            keg = lathe([(0, -0.125), (0.066, -0.125), (0.086, -0.06), (0.092, 0), (0.086, 0.06), (0.066, 0.125), (0, 0.125)], c, (0, 90, 18 * k), 0.004)
            self.add(keg.disp(lambda p, c=c: 0.004 * np.abs(np.sin(np.arctan2(p[:, 1] - c[1], p[:, 2] - c[2]) * 6)), 0.01), "wood", bone="body", res=0.0088, edge=1.2)
            ax = rot(0, 90, 18 * k).astype(float) @ (0, 0, 1.0)
            self.add(union([torus(c + ax * t, R, 0.011, (0, 90, 18 * k)) for t, R in ((-0.075, 0.084), (0.075, 0.084))]), "iron", bone="body", res=0.0075)
        # Toothed wheel that raises the barrel, crank on the other side.
        n = 14
        out = []
        for i in range(n * 4):
            a = TAU * i / (n * 4)
            R = 0.150 if i % 4 in (0, 1) else 0.116
            out.append((math.sin(a) * R, math.cos(a) * R))
        w = prism(out, 0.040, 0.005).cut(union([ball((math.sin(a) * 0.066, 0, math.cos(a) * 0.066), 0.026) for a in np.arange(5) * TAU / 5]), 0.005).u(cyl((0, -0.036, 0), (0, 0.036, 0), 0.032, 0.006))
        self.add(w, "bronze", bone="cog", frame=mat(rot(0, 0, 90).astype(float), r.at("cog")), res=0.0080, edge=1.4)
        w2 = prism([(x * 0.55, y * 0.55) for x, y in out], 0.036, 0.004).u(cyl((0, -0.03, 0), (0, 0.03, 0), 0.018, 0.004))
        self.add(w2, "steel_dark", bone="cog2", frame=mat(rot(0, 0, 90).astype(float), r.at("cog2")), res=0.0075, edge=1.4)
        # Straps around the shell: ribbons cut from the grown field.
        over = self.dome.u(self.thorax, k=0.02)
        self.over = over
        strap = lambda y, w_, lean: field(lambda p: smax(np.abs(p[:, 1] - y - lean * np.abs(p[:, 0])) - w_, smax(0.50 - p[:, 2], np.abs(p[:, 0]) - 0.9, 0.0), 0.004))
        st = over.grow(0.026).both(strap(0.40, 0.032, -0.10), 0.006)
        self.add(st, "leather", bone="body", res=0.0095, over=[(lambda p: step(np.abs(np.abs(p[:, 1] - 0.40 + 0.10 * np.abs(p[:, 0])) - 0.024), 0.006, 0.003), "leather_dark")])
        # Chains from the carriage to hooks at the brim.
        for s, k in SIDES:
            for a, b in (((k * 0.25, 0.26, 0.955), (k * 0.425, 0.56, 0.60)), ((k * 0.25, -0.05, 0.965), (k * 0.36, -0.30, 0.68))):
                a, b = np.array(a), np.array(b)
                links = []
                m = 9
                for i in range(m):
                    t = i / (m - 1)
                    c = a + (b - a) * t
                    c = hug(c[None], over, 0.030)[0]
                    links.append((c, i % 2))
                f = []
                for i, (c, odd) in enumerate(links):
                    nx = links[min(i + 1, m - 1)][0] - links[max(i - 1, 0)][0]
                    nx = nx / np.linalg.norm(nx)
                    sd = np.cross(nx, (0, 0, 1.0) if odd else (1.0, 0, 0))
                    sd = sd / np.linalg.norm(sd)
                    f.append(chain([c - nx * 0.026 + sd * 0.016, c + nx * 0.026 + sd * 0.016, c + nx * 0.026 - sd * 0.016, c - nx * 0.026 - sd * 0.016, c - nx * 0.026 + sd * 0.016], [0.0095], n=1))
                self.add(melt(f), "steel_dark", bone="body", res=0.0075, edge=1.3)
        # Pole of the pennon.
        p0, p1 = r.at("pole"), r.at("pole") + (0.0, 0.16, 0.66)
        self.pole = (p0, p1)
        self.add(cap(p0, p1, 0.019, 0.015).disp(lambda p: 0.002 * np.sin(p[:, 2] * 120), 0.005), "wood", bone="pole", res=0.0085)
        self.add(prism([(-0.040, 0), (0, 0.13), (0.040, 0), (0, -0.045)], 0.030, 0.0, tuple(p1 + (0, 0, 0.03)), (0, 0, 35), wedge=0.03).u(torus(p1 - (0, 0.005, 0.02), 0.018, 0.009)), "steel", bone="pole", res=0.0075)

    def cloth(self, r):
        body = lambda v: one_bone(r, "body", len(v))
        self.solid(self.over.grow(0.004), "body", 0.008)
        # Saddle cloth over the seam between thorax and wing cases, long points on both flanks.
        for s, k in SIDES:
            nu, nv = 13, 9
            g = np.zeros((nu, nv, 3))
            for i in range(nu):
                u = i / (nu - 1)
                a = min(1.0, u / 0.62) * math.radians(88)
                for j in range(nv):
                    w = (j / (nv - 1) - 0.5) * k  # keeps the outside outside on both flanks
                    low = max(0.0, u - 0.62) / 0.38
                    g[i, j] = (k * (0.06 + 0.45 * math.sin(a) + 0.03 * low), -0.01 + w * 0.40, 0.62 + 0.35 * math.cos(a) - 0.36 * low)
            g = hug(g, self.over, 0.018)
            edge = lambda u, v, side: np.maximum(np.maximum(step(v, 0.07, 0.045), step(v, 0.93, 0.955)), step(u, 0.945, 0.965))
            mark = lambda u, v, side: step(np.abs(np.hypot((u - 0.74) * 1.5, (v - 0.5) * 1.0) - 0.15), 0.035, 0.022) + step(np.abs(u - 0.74) * 1.5 + np.abs(v - 0.5), 0.085, 0.065)
            point = lambda v, k=k: torn(0.09, 11, 4 + k)(v) - 0.20 * np.abs(v * 2 - 1) ** 1.3
            self.drape(g, (1, 1, 1, 1, 1, 0.9, 0.7, 0.3, 0.05) + (0,) * 4, "team", inside="team_dark", nu=60, nv=46, thick=0.014, pleats=pleats(3, 0.016, 0.55), hem=point,
                       weights=body, over=[(edge, "#b5a279:cloth"), (mark, "team_light", 0.9)], air=0.7)
        # Pennon: long swallow tail.
        p0, p1 = self.pole
        d = p1 - p0
        nu, nv = 12, 5
        g = np.zeros((nu, nv, 3))
        for i in range(nu):
            u = i / (nu - 1)
            for j in range(nv):
                q = p0 + d * (0.98 - 0.42 * j / (nv - 1) * (1 - 0.35 * u))
                g[i, j] = q + np.array([0.03 * math.sin(u * 7), 0.62 * u, -0.10 * u])
        tail = lambda v: 1 - 0.34 * np.clip(1 - np.abs(v - 0.5) / 0.42, 0, 1) - 0.05 * np.abs(np.sin(v * 31))
        self.drape(g, (1,) + (0,) * 11, "team", inside="team", nu=44, nv=22, thick=0.010, hem=tail, weights=lambda v: one_bone(r, "pole", len(v)),
                   over=[(lambda u, v, s: step(np.abs(v - 0.5), 0.10, 0.07) * step(u, 0.62, 0.58), "team_light"), (lambda u, v, s: np.maximum(step(v, 0.07, 0.04), step(v, 0.93, 0.96)), "team_dark")], collide=False, air=1.6, weight=0.45)
        self.over = self.dome = self.thorax = None


def one_bone(rig, name, n):
    b, w = np.zeros((n, 4), int) + rig.order.index(name), np.zeros((n, 4), F)
    w[:, 0] = 1
    return b, w


def frame_deg(d):
    """Degrees (x, y, z) that turn +Z to the direction `d`."""
    d = np.asarray(d, float) / np.linalg.norm(d)
    return (0, math.degrees(math.acos(max(-1, min(1, d[2])))), math.degrees(math.atan2(d[1], d[0])))


class Beetle(Rig):
    def make(self):
        b = self.bone
        b("root")
        b("body", "root", (0, 0.05, 0.50))
        b("rump", "body", (0, 0.50, 0.50))
        b("gland", "rump", (0, 0.80, 0.50))
        b("head", "body", (0, -0.52, 0.56))
        for s, k in SIDES:
            b(f"jaw{s}", "head", (k * 0.105, -0.70, 0.515))
            b(f"ant{s}", "head", (k * 0.115, -0.735, 0.595))
        b("gun", "body", tuple(GUN))
        ax = rot(TILT, 0, 0).astype(float) @ (0, 0, 1.0)
        b("tube", "gun", tuple(GUN))
        b("flash", "tube", tuple(GUN + ax * 0.38))
        for n, (x, z) in enumerate(((0.0, 0.50), (0.10, 0.46), (-0.10, 0.47))):
            b(f"puff{n}", "body", tuple(GUN + ax * 0.45 + (x, 0, 0)))
        b("cog", "body", (-0.285, GUN[1] - 0.005, GUN[2] - 0.005))
        b("cog2", "body", (-0.285, GUN[1] + 0.185, GUN[2] - 0.075))
        b("pole", "body", (0.255, 0.33, 0.93))
        for i in range(3):
            for s, k in SIDES:
                hip, knee, ank, toe = (np.array(p) * (k, 1, 1) for p in LEGS[i])
                b(f"a{i}{s}", "body", hip)
                b(f"b{i}{s}", f"a{i}{s}", knee)
                b(f"c{i}{s}", f"b{i}{s}", ank)

    def plain(self):
        return self

    # ---- movement -------------------------------------------------------------------------

    REST = {**dict(root=(0, 0, 0), turn=(0, 0, 0), move=(0, 0, 0), body=(0, 0, 0), rump=(0, 0, 0), gland=(1.0,), head=(0, 0, 0), jaws=(0,), ants=(0, 0, 0), gun=(0,), recoil=(0,), flash=(0.02,),
                   puffs=(0.02,), puffat=(0, 0, 0), pole=(0, 0, 0), limp=(0,)), **{f"f{i}{s}": (0, 0, 0) for i in range(3) for s in "LR"}, **{f"p{i}{s}": (0,) for i in range(3) for s in "LR"}}

    def solve(self, pose):
        p = {k: np.asarray(v, float) for k, v in {**self.REST, **pose}.items()}
        m = {"root": mat(rot(*p["turn"]).astype(float), p["root"])}
        fk = self.fk
        fk(m, "body", p["body"], p["move"])
        fk(m, "rump", p["rump"])
        fk(m, "gland", size=p["gland"][0])
        fk(m, "head", p["head"])
        for s, k in SIDES:
            fk(m, f"jaw{s}", (0, 0, k * p["jaws"][0]))
            fk(m, f"ant{s}", p["ants"] * (1, k, k))
        fk(m, "gun", (-p["gun"][0], 0, 0))
        ax = rot(TILT, 0, 0).astype(float) @ (0, 0, 1.0)
        fk(m, "tube", (0, 0, 0), -ax * p["recoil"][0])
        fk(m, "flash", size=p["flash"][0])
        a = math.radians(TILT - p["gun"][0])
        now = np.array([0, -math.sin(a), math.cos(a)])
        for n in range(3):  # smoke stays at the muzzle, then drifts
            c = GUN + now * 0.50 + ((0, 0.10, -0.10)[n], 0, (0.05, 0.0, 0.02)[n])
            fk(m, f"puff{n}", (40 * n, 0, 70 * n), c - self.at(f"puff{n}") + p["puffat"] * (1 + 0.25 * n), p["puffs"][0] * (1 - 0.18 * n))
        fk(m, "cog", (-p["gun"][0] * 1.4, 0, 0))
        fk(m, "cog2", (p["gun"][0] * 2.6 + 13, 0, 0))
        fk(m, "pole", p["pole"])
        limp = p["limp"][0]
        for i in range(3):
            for s, k in SIDES:
                up, lo, ft = f"a{i}{s}", f"b{i}{s}", f"c{i}{s}"
                off = p[f"f{i}{s}"]
                base = m["root"] * (1 - limp) + m["body"] * limp
                ank, toe = self.at(ft), np.array(LEGS[i][3]) * (k, 1, 1)
                f = base @ mat(None, off) @ about(toe, rot(p[f"p{i}{s}"][0], 0, 0).astype(float))
                start, goal = put(m["body"], self.at(up)), put(f, ank)
                out = self.at(lo) - self.at(up)
                pole = m["body"][:3, :3] @ (np.array([out[0], out[1], 0]) * 0.5 + np.array([0, 0, 1.0]))
                got = self.two_bone(m, up, lo, ft, start, goal, pole)
                f[:3, 3] += got - goal
                m[ft] = f
        return m


more = more_of(Beetle.REST)
#: heavy stand, horn lowered to the enemy, pincers open
BASE = dict(body=(1, 0, 0), move=(0, 0, -0.045), head=(-4, 0, 5), jaws=(6,), ants=(0, 0, 4), f0L=(0.02, -0.05, 0), f0R=(0, 0.05, 0), f1L=(0, 0.04, 0), f1R=(0, -0.05, 0), f2L=(0, -0.03, 0), f2R=(0, 0.04, 0))


def idle_pose(f):
    t = f / 8
    b = wave(t, -0.25)
    return more(BASE, move=(0.004 * wave(t), 0, 0.012 * b), body=(-0.8 * b, 0, 0), rump=(2.5 * wave(t, -0.4), 0, 0), gland=(0.012 * wave(t, -0.3),), head=(-1.5 * wave(t, -0.4), 0, 3 * wave(t, 0.05)), jaws=(5 * wave(t, 0.1),),
                ants=(8 * wave(t, 0.2), 10 * wave(t, 0.4), 8 * wave(t)), pole=(1.5 * wave(t), 0, 0))


STRIDE, DUTY = 0.36, 0.62


def walk_pose(f):
    """Tripod gait: left-middle-left against right-middle-right; the load rocks and drops into every step."""
    t = f / 12
    p = dict(BASE)
    for i in range(3):
        for s, k in SIDES:
            u = (t + (0.0 if (i + (s == "R")) % 2 == 0 else 0.5) + 0.03 * i) % 1
            if u < DUTY:
                y, z, a = -STRIDE / 2 + STRIDE * u / DUTY, 0.0, 0
            else:
                q = (u - DUTY) / (1 - DUTY)
                y, z = STRIDE / 2 - STRIDE * smooth(q), 0.18 * math.sin(math.pi * q) ** 0.8
                a = 25 * math.sin(math.pi * q)
            p[f"f{i}{s}"] = (-k * 0.02 * (z > 0), y, z)
            p[f"p{i}{s}"] = (a,)
    d = math.cos(2 * TAU * (t - 0.06))
    side = math.sin(TAU * t + 0.3)
    return more(p, move=(0.022 * side, 0, 0.018 * d), body=(1.6 * math.cos(2 * TAU * (t - 0.12)), 3.2 * side, 2.2 * math.cos(TAU * t)), rump=(3 * math.cos(2 * TAU * (t - 0.2)), 0, -3 * math.cos(TAU * t)),
                head=(-2.5 * math.cos(2 * TAU * (t - 0.22)), -2 * side, -5 * math.cos(TAU * t)), jaws=(4 * wave(t),), ants=(10 * wave(t, 0.2), 8 * wave(2 * t), 0), gun=(1.2 * math.cos(2 * TAU * (t - 0.2)),),
                pole=(3 * math.cos(2 * TAU * (t - 0.25)), 3 * side, 0))


def _clips(self):
    self.CELL_WAY = STRIDE / DUTY
    B = {**Beetle.REST, **BASE}
    attack = Track(B, [
        (2.4, dict(move=(0, 0.05, -0.07), body=(-7, 0, 0), rump=(-8, 0, 0), gland=(1.05,), head=(14, 0, 0), jaws=(20,), gun=(22,), f0L=(0.05, -0.10, 0), f0R=(-0.05, -0.02, 0), f2L=(0.06, 0.04, 0), f2R=(-0.06, 0.09, 0), pole=(-4, 0, 0))),
        (4.6, dict(move=(0, 0.02, -0.09), body=(-9, 0, 0), rump=(-12, 0, 0), gland=(1.09,), head=(17, 0, 0), jaws=(26,), gun=(31,), recoil=(0.0,), flash=(0.02,), pole=(-5, 0, 0))),
        (5.3, dict(puffs=(0.02,), flash=(0.3,))),
        (6.0, dict(move=(0, 0.13, -0.17), body=(-15, 0, 0), rump=(-4, 0, 0), gland=(0.99,), head=(-8, 0, 0), jaws=(-6,), gun=(34,), recoil=(0.17,), flash=(1.0,), puffs=(0.5,), puffat=(0, 0, 0.02), pole=(18, 0, 0))),
        (7.0, dict(move=(0, 0.18, -0.20), body=(-17, 0, 0), recoil=(0.15,), flash=(0.35,), puffs=(1.25,), puffat=(0, -0.02, 0.10), head=(-14, 0, 0), pole=(10, 0, 0))),
        (7.8, dict(flash=(0.02,))),
        (8.6, dict(move=(0, 0.04, 0.02), body=(6, 0, 0), head=(12, 0, 0), jaws=(12,), gun=(24,), recoil=(0.05,), puffs=(1.1,), puffat=(0, 0.04, 0.26), rump=(6, 0, 0), pole=(-8, 0, 0))),
        (10.4, dict(move=(0, 0.0, -0.035), body=(1, 0, 0), gun=(8,), recoil=(0,), puffs=(0.001,), puffat=(0, 0.10, 0.36))),
    ], 12, lag=dict(ants=0.5))
    curl = {}
    for i in range(3):
        for s, k in SIDES:
            q = LEGS[i][3]
            curl[f"f{i}{s}"] = tuple(np.array([k * (0.30 + 0.05 * i - q[0]), (-0.42, -0.08, 0.30)[i] - q[1], 0.10 + 0.03 * i]))
            curl[f"p{i}{s}"] = (30,)
    spread = {f"f{i}{s}": (k * 0.05, (-0.12, 0, 0.10)[i], 0.16 if (i + (s == "R")) % 2 else 0.05) for i in range(3) for s, k in SIDES}
    death = Track(B, [
        (1.6, dict(turn=(-10, -14, 0), root=(0, 0, 0.05), body=(-6, 0, 0), head=(-22, 0, 14), jaws=(30,), limp=(0.25,), gun=(14,), **spread)),
        (4.4, dict(turn=(-4, -62, 6), root=(0.32, 0, 0.30), head=(-10, 0, -8), jaws=(24,), limp=(1,), gun=(-6,))),
        (6.4, dict(turn=(0, -128, 10), root=(0.44, 0, 0.86), head=(18, 0, 0), jaws=(4,), gun=(-10,), **{k: v for k, v in curl.items()})),
        (7.6, dict(turn=(0, -116, 10), root=(0.48, 0, 0.80), rump=(10, 0, 0))),
        (8.8, dict(turn=(0, -120, 10), root=(0.47, 0, 0.82), rump=(14, 0, 0), head=(22, 0, 0))),
    ], 10, end=False)
    return dict(idle=Clip(8, 1.6, idle_pose, loop=True, wind=(0.4, 0.9, 0)), walk=Clip(12, 0.90, walk_pose, loop=True, wind=(0.1, 0.9, 0)), attack=Clip(12, 0.70, attack, wind=(0.4, 0.9, 0)),
                death=Clip(10, 1.3, death, views=("front",)))


def _portrait(self):
    return more(BASE, gun=(10,), head=(-6, 0, 6), jaws=(10,)), (0.7, 1.4, 0.1)


Unit.clips = _clips
Unit.portrait = _portrait
