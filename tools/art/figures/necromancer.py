# SPDX-License-Identifier: GPL-3.0-or-later
"""Necromancer: gaunt raiser of the dead with the face of a skull under a deep hood, floating in torn robes."""
import math

import numpy as np

from figures.magic import GREEN, Burning, Stiff, frayed, lay, let_go, moth, panel, ragged, skull, sleeve, tongues
from hero.armor import between, piece
from hero.body import Body
from hero.cloth import pleats
from hero.dress import Hood, hug, robe, robe_hold
from hero.figure import Clip, Figure
from hero.motion import Track, add, breathe, wave
from hero.rig import put
from hero.sdf import F, ball, cap, chain, ell, field, noise, smax, step, torus, union

FLESH = "#8f9282:skin"
NIGHT = "#24222e:cloth"
BONE = "#d6caa4:bone"
EYE = "#6dff70:glow:3"
#: middle of the skull on the staff, in weapon coordinates
TOP = np.array([0.0, 0.0, 1.00])


class Unit(Burning, Figure):
    HIT = 6
    PORTRAIT = dict(frame=1.95, ground=(0.50, 1.28), yaw=20)

    def build(self):
        b = self.body = self.rig = Body(muscle=0.6, shoulders=0.98, chest=0.92, waist=0.82, arms=0.85, legs=0.85, armlen=1.08, neck=1.0, head=0.95, hands=1.28)
        b.bone("staff", "handR", b.at("handR"))
        b.bone("flare", "staff", put(b.socket("R"), TOP + (0, 0, 0.05)))
        b.bone("eyes", "head", b.at("head") + np.array([0, -0.08, 0.115]))
        self.trunk(b)
        self.face(b)
        self.robe(b)
        self.mantle(b)
        self.collar(b)
        self.arms(b)
        self.bones(b)
        self.staff(b)

    def trunk(self, b):  # always
        self.over = b.of("chest", "spine", "pelvis", "arm", "neck", k=0.07).grow(0.022)
        self.hips = b.of("pelvis", "spine", "thigh", k=0.08)

    # ---- head -----------------------------------------------------------------------------

    def face(self, b):
        c = b.at("head")
        f, dark, eyes = skull(c + (0, -0.012, 0.0), 0.93, fierce=1.25)
        self.add(f, "#cfc29c:bone", bone="head", res=0.0048, over=[(dark, "#07060a:flat"), (field(lambda p: 0.10 + 0.05 * noise(p, 30) - (p[:, 2] - c[2])), "#8d7f62:bone", 0.5)], ao=f)
        self.add(union([ell(e + (0, 0.004, 0), (0.0125, 0.011, 0.0105)) for e in eyes]), EYE, bone="eyes", res=0.004)
        h = Hood(b, size=0.98, peak=0.075, depth=0.030, width=0.086, mantle=0.35, folds=0.013, over=self.over, seed=3)
        self.add(h.field, "team", res=0.008, over=[(h.rim, "team_dark"), (h.inside, "#0d0b14:cloth")], weights=h.weights)

    # ---- cloth ----------------------------------------------------------------------------

    def robe(self, b):
        fold = lambda p: 0.008 * np.sin(9 * np.arctan2(p[:, 0], -p[:, 1]) + 10 * p[:, 2] + 2 * noise(p, 5))
        self.add(b.of("chest", "spine", "pelvis", "neck", k=0.07).grow(0.022).disp(fold, 0.01), NIGHT, res=0.010, only=("chest", "spine", "pelvis"))
        # Closed robe, rotten away at the hem; it ends above the ground because he floats.
        g = robe(b, top=1.17, bottom=0.10, r0=0.012, flare=0.17, nu=13, nv=26)[:, ::-1]
        g = np.roll(g, 1, 1)
        hem = ragged(0.30, 17, 4)
        gown = self.drape(g, robe_hold(13, 0.22), NIGHT, inside="#0f0d15:cloth", nu=52, nv=168, closed=True, only=("pelvis", "spine"), hem=hem, holes=moth(0.42, 9, 2, 0.6),
                          pleats=pleats(11, 0.022, 0.05, 2), air=0.7, weight=0.8)
        # Long torn panels in team colour, open in front.
        rows = [(0, 0.34, 1.13, 5), (52, 0.27, 1.06, 6), (-52, 0.27, 1.04, 7), (100, 0.24, 1.00, 8), (-100, 0.24, 1.02, 9), (143, 0.15, 0.98, 10), (-143, 0.15, 0.94, 11)]
        for a, w, n, sd in rows:
            hem = ragged(0.42, 5, sd, 1.0, 0.10)
            lay(self.drape(panel(g, a, w, n, off=0.04, nu=11, nv=5, taper=1.35), (1, 0.8, 0.25) + (0,) * 8, "team", inside="team_dark", nu=46, nv=30, thick=0.015, hem=hem,
                           holes=moth(0.40, 7, sd, 0.62), only=("pelvis", "spine"), over=[(frayed(hem, 0.26, sd), "#1b1a26:cloth", 0.9)], pleats=pleats(2, 0.020, 0.1, sd),
                           air=0.9, weight=0.75, iterations=5, seed=sd), [gown], 0.045)

    def mantle(self, b, alpha=None, dark="#1b1a26:cloth", lining="#14121c:cloth", second="#33303f:cloth"):
        """Short shoulder cape, two torn layers."""
        z0 = 1.625 + b.up
        for wrap, n, wide, col, sd, off in ((142, 0.50, 0.235, "team", 21, 0.030), (150, 0.30, 0.200, second, 25, 0.052)):
            nu, nv = 8, 21
            c = np.zeros((nu, nv, 3))
            for i in range(nu):
                s = i / (nu - 1) * (n + 0.12)
                t = min(1, s / 0.17)
                low = max(0, s - 0.13)
                for j in range(nv):
                    a = math.radians(wrap) * (1 - j / (nv - 1) * 2)
                    side = abs(math.sin(a)) ** 1.4
                    r = 0.085 + (0.055 + (wide - 0.14) * side) * t + 0.10 * low
                    c[i, j] = (math.sin(a) * r, 0.022 + math.cos(a) * r * 0.86, z0 - 0.055 * t - low)
            c = hug(c, self.over.u(b.of("arm").grow(0.028), k=0.05), off)
            hem = ragged(0.50, 13, sd)
            self.drape(c, (1, 1, 0.75, 0.3, 0.1, 0, 0, 0), col, inside=lining, alpha=alpha, nu=34, nv=120, thick=0.015, hem=hem, holes=moth(0.30, 8, sd, 0.6), only=("chest", "clav", "arm"),
                       over=[(frayed(hem, 0.18, sd), dark, 0.7)], pleats=pleats(9, 0.014, 0.25, sd), air=0.7, seed=sd)

    def collar(self, b, alpha=None, lining="#17141f:leather", bone="#a99b76:bone"):
        """High jagged collar with spikes of bone."""
        z0 = 1.625 + b.up
        nu, nv = 6, 29
        c = np.zeros((nu, nv, 3))
        for i in range(nu):
            u = i / (nu - 1)
            for j in range(nv):
                a = math.radians(122) * (1 - j / (nv - 1) * 2)
                h = 0.20 + 0.17 * math.exp(-((abs(math.degrees(a)) - 62) / 40) ** 2)
                r = 0.098 + 0.125 * u ** 1.25
                c[i, j] = (math.sin(a) * r * 1.10, 0.030 + math.cos(a) * r * 0.95, z0 - 0.035 + h * u)
        jag = lambda v: 1 - 0.46 * np.abs(((v * 7) % 1) * 2 - 1) ** 0.85
        d = self.drape(c, np.ones(nu), "team", inside=lining, alpha=alpha, nu=30, nv=127, thick=0.018, hem=jag, only=("chest",),
                       over=[(lambda u, v, s: step(jag(v) - u, 0.10, 0.06), bone), (lambda u, v, s: step(np.abs(((v * 7) % 1) - 0.5), 0.07, 0.035) * step(u, 0.15, 0.3), bone, 0.7)])
        d.cloth.__class__ = Stiff

    def arms(self, b):
        for s, k in (("L", 1), ("R", -1)):
            el, wr = b.at(f"fore{s}"), b.at(f"hand{s}")
            d = (wr - el) / np.linalg.norm(wr - el)
            t = lambda p, el=el, d=d: (p - el.astype(F)) @ d.astype(F)
            wrap = lambda p, t=t: 0.005 * np.abs(np.sin(t(p) * 75 + 2.5 * noise(p, 12)))
            self.add(b.of(f"fore{s}", grow=0.006).disp(wrap, 0.01), "#5a5348:cloth", bone=f"fore{s}", res=0.008)
            self.add(b.hand(s, "grip" if s == "R" else "claw", 1.0, 0.88, claws=0.045), FLESH, bone=f"hand{s}", res=0.006, over=[(field(lambda p, wr=wr, d=d: 0.150 - (p - wr.astype(F)) @ d.astype(F)), FLESH),
                     (field(lambda p, wr=wr, d=d: 0.185 - (p - wr.astype(F)) @ d.astype(F)) if s == "L" else field(lambda p: p[:, 0] * 0 + 1), "#8f9282:skin")])
            hem = ragged(0.34, 11, 31 + k)
            self.drape(sleeve(b, s, 0.056, 0.115, 0.26, 0.0, 0.96)[:, ::-1], (1, 0.9, 0.35, 0.08, 0, 0, 0, 0), "team", inside="#100e17:cloth", nu=30, nv=72, closed=True, thick=0.014, hem=hem,
                       only=(f"fore{s}", f"arm{s}"), over=[(frayed(hem, 0.16, 3), "#1b1a26:cloth", 0.75)], pleats=pleats(6, 0.010, 0.2, 4), air=0.8, weight=0.85, seed=40 + k)
            # Upper sleeve.
            sh = b.at(f"arm{s}")
            up = b.of(f"arm{s}", grow=0.026).u(ball(el, 0.056), k=0.05).disp(lambda p: 0.007 * np.sin(p[:, 2] * 70 + p[:, 0] * 50 + 3 * noise(p, 8)), 0.01)
            self.add(up, "#2c2a38:cloth", only=(f"arm{s}", f"fore{s}"), res=0.009)

    # ---- bones he wears ---------------------------------------------------------------------

    def bones(self, b):
        z = lambda v: v + b.up
        ribs = []
        for i, (h, spread_, r) in enumerate(((1.500, 108, 0.0140), (1.435, 112, 0.0145), (1.370, 104, 0.0140), (1.310, 88, 0.0125))):
            pts = []
            for a in np.linspace(5, spread_, 8):
                x = math.radians(a)
                pts.append((math.sin(x) * 0.19, -math.cos(x) * 0.17 + 0.01, z(h) - 0.030 * math.cos(x) + 0.035 * math.sin(x)))
            pts = hug(np.array(pts), self.over, 0.013)
            c = chain(pts, [r * 1.15, r, r, r * 0.9, r * 0.35], n=3)
            ribs += [c, c.flip()]
        st = hug(np.array([(0, -0.2, z(v)) for v in (1.53, 1.46, 1.38, 1.29, 1.24)]), self.over, 0.014)
        cage = union(ribs + [chain(st, [0.024, 0.020, 0.019, 0.016, 0.005], n=3)], 0.012).disp(lambda p: 0.0025 * noise(p, 50, 2, 2), 0.004)
        self.add(cage, BONE, only=("chest", "spine"), res=0.0068)
        # Belt of rope with three small skulls and finger bones.
        belt = piece(self.hips, 0.040, between(z(1.105), z(1.150)), rim=0.004, height=0.002)
        self.add(belt.field.disp(lambda p: 0.008 * np.abs(np.sin(np.arctan2(p[:, 0], p[:, 1]) * 16 + p[:, 2] * 90)), 0.01), "#5b4a35:leather", only=("pelvis", "spine"), res=0.008)
        for a, dz, s in ((-30, -0.015, 0.54), (22, -0.075, 0.42), (70, 0.0, 0.46), (-88, -0.06, 0.42)):
            x = math.radians(a)
            f, dark, _ = skull((0, 0, 0), s)
            pos = hug(np.array([[math.sin(x) * 0.25, -math.cos(x) * 0.22, z(1.055) + dz]]), self.hips, 0.075)[0] - (0, 0, 0.13 * s)
            turn = (0, 0, a)
            self.add(f.at(pos, turn), BONE, bone="pelvis", res=0.006, over=[(dark.at(pos, turn), "#0a090d:flat")])

    # ---- staff ----------------------------------------------------------------------------

    def staff(self, b):
        z = np.linspace(-1.12, 0.93, 13)
        rnd = np.random.RandomState(8)
        w = np.stack([rnd.normal(size=13) * 0.011, rnd.normal(size=13) * 0.011, z], 1)
        w[6:8, :2] *= 0.3
        shaft = chain(w, [0.010, 0.021, 0.023, 0.022, 0.024, 0.027], n=2)
        rings = []
        for h in np.linspace(0.22, 0.86, 8):
            rings += [ell((0, 0, h), (0.040, 0.036, 0.020)), cap((-0.015, 0, h), (-0.066, 0, h - 0.028), 0.011, 0.005), cap((0, -0.05, h), (0, 0.05, h), 0.010, 0.010)]
        self.weapon(shaft.disp(lambda p: 0.003 * noise(p * np.array([1, 1, 0.25], F), 60), 0.005), "#3a3036:wood", res=0.008, bone="staff")
        self.weapon(union(rings, 0.010), "#a89a76:bone", res=0.0075, bone="staff")
        s = 0.80
        f, dark, eyes = skull((0, 0, 0), s, jaw=0.9, fierce=1.6)
        horn = []
        for d in (1, -1):
            horn.append(chain([(d * 0.050, 0.010, 0.165), (d * 0.120, 0.035, 0.185), (d * 0.195, 0.030, 0.240), (d * 0.215, -0.005, 0.330), (d * 0.160, -0.040, 0.420)], [0.030, 0.030, 0.025, 0.016, 0.003], n=6)
                        .disp(lambda p: 0.0035 * np.sin(p[:, 2] * 150 + np.abs(p[:, 0]) * 150), 0.005))
        place = lambda x: x.at(TOP + (0.015, 0, -0.115), (0, 0, 90))
        self.weapon(place(f), BONE, res=0.0058, over=[(place(dark), "#1c7a34:glow:1.2")], tip=TOP, bone="staff")
        self.weapon(place(union(horn, 0.0)), "#4a4038:bone", res=0.007, over=[(field(lambda p: 0.0 * p[:, 0] + (TOP[2] + 0.20 - p[:, 2])), "#6d5f4a:bone", 0.6)], bone="staff")
        self.weapon(place(union([ball(e, 0.014) for e in eyes])), EYE, res=0.005, bone="staff")
        m = b.socket("R")
        root = [TOP + (0.0 + 0.045 * math.cos(a), 0.05 * math.sin(a), 0.060 - 0.02 * (i % 2)) for i, a in enumerate(np.arange(9) * 2 * math.pi / 9)] + [TOP + (0, 0, 0.06)]
        st = tongues(root, [0.20, 0.27, 0.19, 0.25, 0.21, 0.28, 0.18, 0.24, 0.20, 0.40], out=0.5, wave=0.05, seed=3)
        st = np.array([[put(m, p) for p in x] for x in st])
        self.burn(st, [0.024, 0.034, 0.030, 0.019, 0.003], GREEN, bone="staff")
        # Ghost light that swells before a cast: a ring of flames with a face.
        blob, dk, _ = skull((0, 0, 0), 0.95, jaw=1.3, fierce=1.8)
        rays = union([cap(TOP + np.array([0.0, math.cos(a), math.sin(a)]) * 0.12 + (0, 0, 0.03), TOP + np.array([-0.10, math.cos(a + 0.5) * 0.27, math.sin(a + 0.5) * 0.27 + 0.05]), 0.026, 0.003) for a in np.arange(9) * 2 * math.pi / 9], 0.02)
        self.weapon(place(blob), "#8dffa0:glow:1.3", res=0.007, bone="flare", over=[(place(dk), "#0c3a18:flat")])
        self.weapon(rays, "#4dff66:glow:1.8", res=0.008, bone="flare")

    # ---- movement -------------------------------------------------------------------------

    #: at rest he hangs in the air, bent over his staff, the free claw raised
    BASE = dict(handR=(-0.56, -0.20, 1.20), aimR=(-0.22, -0.06, 1), edgeR=(0.25, -1, 0), elbowR=(-0.9, 0.5, -0.2),
                handL=(0.47, -0.36, 1.24), aimL=(0.95, 0.25, 0.25), edgeL=(0.15, -0.95, 0.35), elbowL=(0.8, 0.5, -0.4),
                spine=(10, 0, 0), chest=(12, 0, 2), head=(-15, 0, -8), hips=(0, 0, -8), pelvis=(0, 0.02, 0.05), footL=(0, 0.02, 0.17), footR=(0, 0.10, 0.17), pitchL=(40,), pitchR=(46,),
                flare=(0, 0, 0), swell=(0.02,), sink=(0.0,), gaze=(1.0,), fire=(1.0,))

    def matrices(self, pose):
        """`swell` = size of the ghost light, `gaze` = of the eyes; `sink` 0..1: the body wastes away under the robe."""
        pose = dict(pose, flare_size=pose["swell"][0], eyes_size=pose["gaze"][0])
        a = super().matrices(pose)
        k = self.sunk = pose["sink"][0]
        if k > 0:
            order = self.rig.order
            press = np.diag([1 + 0.15 * k, 1 + 0.15 * k, 1 - 0.92 * k, 1.0])
            drop = np.eye(4)
            drop[2, 3] = min(0.0, (0.075 - put(a[order.index("head")], self.rig.at("head"))[2]) * k)
            staff = let_go(self.rig, a[order.index("handR")], "R", (-0.60, -0.10, 0.06), (0.55, -0.80, 0.05), (0.8, 0.55, 0.1), k)
            flare = staff @ np.linalg.inv(a[order.index("staff")]) @ a[order.index("flare")]
            for j, n in enumerate(order):
                a[j] = staff if n == "staff" else flare if n == "flare" else (drop if n in ("head", "jaw", "eyes") else press) @ a[j]
        return a

    def capsules(self, mats):
        k = 1 - 0.8 * self.sunk
        return [(a, b, ra * k, rb * k) for a, b, ra, rb in super().capsules(mats)]

    def clips(self):
        B = self.BASE
        self.CELL_WAY = 1.20  # he glides

        def hang(f):
            t = f / 8
            return add(breathe(B, t, 1.2), pelvis=(0.012 * wave(t), 0, 0.028 * wave(t, 0.1)), chest=(1.5 * wave(t, 0.3), 0, 1.5 * wave(t, 0.05)), handL=(0, 0, 0.02 * wave(t, 0.35)),
                       handR=(0, 0, -0.02 * wave(t, 0.1)))

        go = add(B, hips=(12, 0, 0), spine=(0, 0, 0), chest=(-3, 0, 0), head=(-6, 0, 0), handR=(0.0, 0.04, 0.05), aimR=(-0.05, 0.34, 0), handL=(0.02, 0.06, -0.10), footL=(0, 0.20, 0.04), footR=(0, 0.26, 0.06))

        def glide(f):
            t = f / 12
            return add(go, pelvis=(0.022 * wave(t), 0, 0.034 * wave(2 * t)), hips=(2 * wave(2 * t, 0.2), -2.5 * wave(t), 3 * wave(t, 0.1)), chest=(-2 * wave(2 * t, 0.2), 3 * wave(t), -4 * wave(t, 0.05)),
                       head=(1.5 * wave(2 * t, 0.1), -1.5 * wave(t), 2 * wave(t)), handL=(0.0, 0.03 * wave(t, 0.2), 0.03 * wave(2 * t, 0.4)), handR=(0, 0.02 * wave(t, 0.6), -0.02 * wave(2 * t)))

        attack = Track(B, [
            (2.4, dict(handR=(-0.46, 0.06, 1.50), aimR=(-0.25, 0.75, 0.9), chest=(-6, -4, -30), spine=(0, 0, -12), hips=(-6, 0, -20), pelvis=(0, 0.10, 0.08), head=(-6, 0, 24),
                       handL=(0.34, -0.52, 1.36), aimL=(0.6, 0.1, 0.9), edgeL=(0.1, -1, 0.5), swell=(0.5,))),
            (4.2, dict(handR=(-0.44, 0.10, 1.58), aimR=(-0.22, 0.90, 0.8), chest=(-10, -4, -36), pelvis=(0, 0.13, 0.11), handL=(0.32, -0.56, 1.40), swell=(0.95,))),
            (6.0, dict(handR=(-0.26, -0.54, 1.62), aimR=(0.02, -0.30, 1), chest=(2, 4, 20), spine=(2, 0, 8), hips=(8, 0, 4), pelvis=(0, -0.20, 0.06), head=(-8, 0, -22),
                       handL=(0.62, 0.06, 1.44), aimL=(0.8, -0.3, 0.6), edgeL=(0.6, 0.1, 0.8), footL=(0, 0.18, 0.18), footR=(0, 0.30, 0.22), swell=(1.45,))),
            (7.0, dict(swell=(0.35,), fire=(1.5,))),
            (7.8, dict(handR=(-0.26, -0.56, 1.56), aimR=(0.05, -0.42, 1), chest=(5, 4, 23), pelvis=(0, -0.22, 0.02), swell=(0.02,))),
            (9.8, dict(handR=(-0.36, -0.42, 1.24), aimR=(-0.10, -0.15, 1), chest=(8, 0, 12), pelvis=(0, -0.10, 0.03), handL=(0.54, -0.18, 1.24))),
        ], 12, lag=dict(head=0.3))
        raise_ = Track(B, [
            (1.6, dict(handR=(-0.40, -0.36, 1.52), aimR=(-0.05, -0.05, 1), chest=(-8, 0, -10), spine=(-2, 0, 0), pelvis=(0, 0.04, 0.16), head=(-4, 0, 6), handL=(0.34, -0.50, 0.92), aimL=(0.9, 0.3, 0.1),
                       edgeL=(0.0, -1, -0.1), swell=(0.5,))),
            (3.2, dict(handR=(-0.42, -0.42, 1.34), aimR=(-0.06, 0.62, 1), chest=(16, 0, 6), spine=(14, 0, 2), hips=(8, 0, -4), pelvis=(0, -0.02, -0.06), head=(-24, 0, -6), handL=(0.40, -0.46, 0.92), swell=(0.7,))),
            (6.0, dict(handR=(-0.46, -0.42, 1.04), aimR=(-0.10, -0.40, 1), chest=(-14, 4, -14), spine=(-6, 0, -4), hips=(-4, 0, -8), pelvis=(0, 0.02, 0.06), head=(-16, 0, 8), handL=(0.56, -0.34, 1.86), aimL=(0.85, 0.3, 0.45),
                       edgeL=(0.05, -0.35, 1), elbowL=(1, 0.3, -0.5), swell=(1.5,), fire=(1.7,))),
            (7.6, dict(chest=(-16, 4, -16), handL=(0.58, -0.32, 1.92), swell=(1.1,))),
        ], 10, lag=dict(head=0.2))
        fall = Track(B, [
            (1.6, dict(chest=(-18, 6, 12), spine=(-10, 0, 0), head=(-30, 10, 0), pelvis=(0, 0.06, 0.12), handL=(0.46, -0.30, 1.72), aimL=(0.9, 0.2, 0.4), edgeL=(0.2, -0.4, 1), handR=(-0.56, -0.20, 1.30), aimR=(-0.35, -0.1, 0.9), swell=(0.5,), gaze=(1.3,), sink=(0.0,))),
            (3.6, dict(chest=(20, 0, 0), spine=(18, 0, 0), head=(20, 8, 10), pelvis=(0, 0.04, -0.35), handL=(0.40, -0.40, 1.02), handR=(-0.60, -0.26, 1.22), aimR=(-0.75, -0.30, 0.55), swell=(0.02,), sink=(0.45,), fire=(0.8,))),
            (5.6, dict(pelvis=(0, 0.04, -0.62), sink=(1.0,), head=(38, 14, 24), handR=(-0.62, -0.30, 1.30), aimR=(-0.95, -0.45, 0.02), gaze=(0.8,))),
            (7.6, dict(gaze=(0.02,), fire=(0.04,))),
        ], 10, end=False)
        return dict(
            idle=Clip(8, 1.6, hang, loop=True, wind=(0.55, 1.4, 0.15)),
            walk=Clip(12, 0.95, glide, loop=True, wind=(0.25, 2.3, 0.1)),
            attack=Clip(12, 0.70, attack, wind=lambda f: (0.3, 0.8 + 2.0 * math.exp(-((f - 6.5) / 1.6) ** 2), 0.2)),
            special=Clip(10, 0.70, raise_, wind=lambda f: (0.2, 0.6, 0.3 + 2.6 * math.exp(-((f - 5.5) / 1.8) ** 2))),
            death=Clip(10, 1.3, fall, views=("front",), wind=(0, 0.2, 0)),
        )

    def portrait(self):
        """Staff forward, the claw raised into the picture, the green light on the skull."""
        return dict(self.BASE, handR=(-0.47, -0.30, 1.13), aimR=(-0.17, -0.12, 1), handL=(0.44, -0.46, 1.36), aimL=(0.75, 0.2, 0.65), edgeL=(-0.05, -0.55, 0.85), chest=(6, 0, 0), spine=(6, 0, 0), head=(-6, 0, 0)), (1.8, 1.2, 0.3)
