# SPDX-License-Identifier: GPL-3.0-or-later
"""Skeleton: dead soldier with a notched falchion, dented iron cap, one shoulder plate and rags in team colour."""
import numpy as np

from figures.bones import BoneBody, Bones, collapse
from hero.armor import along, pauldron, piece
from hero.cloth import holes, pleats, torn
from hero.dress import cape, strip
from hero.figure import Clip, Figure, idle
from hero.motion import Track, add, walk
from hero.sdf import _poly, ball, box, cap, chain, cyl, ell, field, noise, prism, smax, step, torus, union

BONE = "#d8cfb4:bone"
RUST = "#543a2c:worn"


def rusty(lo=0.0, hi=0.35, scale=11, seed=0, k=0.85):
    return lambda p: k * step(noise(p, scale, seed, 3), lo, hi)


class Unit(Figure):
    HIT = 6
    PORTRAIT = dict(frame=1.90, ground=(0.5, 1.17))

    def build(self):
        b = self.body = self.rig = BoneBody(shoulders=0.98)
        b.bone("weapon", "handR", b.grip_point("R"))
        b.bone("helm", "head", b.at("head") + np.array([0, 0.02, 0.20]))
        k = self.bones = Bones(b)
        k.add_to(self, BONE, over=[k.stains(0.75)], missing=((6, -1),))
        self.eyes(k)
        self.iron(b, k)
        self.falchion()
        self.rags(b, k)

    def eyes(self, k):
        self.add(union([ball(c, 0.0068) for c in k.eyes_at()]), "#ffc85a:glow:1.5", bone="head", res=0.004)

    def iron(self, b, k):
        # Half of an iron cap: brow band, comb, nose guard, neck plate; the right side is broken away over the bare skull.
        dome = union([k.he(0, 0.026, 0.168, 0.081, 0.104, 0.095), k.he(0, -0.026, 0.166, 0.069, 0.070, 0.082)], 0.05)
        dome = dome.u(k.he(0, 0.075, 0.100, 0.092, 0.082, 0.050, (24, 0, 0)), k=0.05)
        c = k.hq(0, 0, 0)
        edge = field(lambda p: c[2] + 0.166 - 0.105 * step(p[:, 1] - c[1], 0.0, 0.10) - p[:, 2])
        helm = piece(dome, 0.014, edge, rim=0.020, height=0.009, inner=0.012)
        comb = chain([k.hq(0, -0.095, 0.205), k.hq(0, -0.050, 0.268), k.hq(0, 0.03, 0.292), k.hq(0, 0.10, 0.266), k.hq(0, 0.145, 0.19)], [0.008, 0.014, 0.017, 0.014, 0.008], n=4)
        gap = field(lambda p: 0.021 + 0.020 * noise(p, 26, 4) + p[:, 0] + 0.55 * np.maximum(0, p[:, 1] - c[1] - 0.045))
        band = field(lambda p: p[:, 2] - c[2] - 0.186 - 0.012 * noise(p, 30, 2))
        broken = field(lambda p: smax(gap(p), -band(p), 0.004))
        nose = prism([(-0.014, 0.05), (0.014, 0.05), (0.012, -0.022), (0.0, -0.040), (-0.012, -0.022)], 0.013, 0.004).at(k.hq(0, -0.115, 0.134), (-6, 0, 0))
        self.add(helm.field.u(comb, k=0.012).cut(broken, 0.003).u(nose, k=0.006), "iron", bone="helm",
                 over=[(helm.rim, "steel_dark"), (rusty(0.10, 0.45, 13, 0, 0.8), RUST)], res=0.0065)
        # Shoulder plate on the sword arm, with a strap.
        f, edges = pauldron(b, "R", 0.98, plates=3, drop=0.13)
        bite = ball(b.at("armR") + np.array([-0.125, -0.075, -0.075]), 0.035)
        self.add(f.cut(bite, 0.006), "iron", bone="clavR", over=[(edges, "steel_dark"), (rusty(0.08, 0.42, 12, 3, 0.8), RUST)], res=0.008)
        # Belt that hangs on the hip bones.
        hips = k.hips()
        tilt = field(lambda p: np.abs(p[:, 2] - 1.055 - 0.10 * p[:, 0]) - 0.024)
        belt = piece(hips, 0.030, tilt, rim=0.008, height=0.004, inner=0.02)
        self.add(belt.field, "leather_dark", bone="pelvis", res=0.0085)
        self.add(torus((0, -0.136, 1.052), 0.032, 0.0085, (90, 0, 0)) | box((0, -0.140, 1.052), (0.012, 0.012, 0.06), 0.004), "bronze", bone="pelvis", res=0.006)
        # Bracer of leather and iron on the left arm.
        el, wr = b.at("foreL"), b.at("handL")
        arm = cap(el, wr, 0.040, 0.034)
        br = piece(arm, 0.006, along(el, wr, 0.30, 0.80), rim=0.012, height=0.006, inner=0.012)
        self.add(br.field, "leather_dark", bone="foreL", over=[(br.rim, "iron")], res=0.0075)

    def falchion(self):
        pts = [(0.034, 0.07), (0.040, 0.24), (0.062, 0.42), (0.086, 0.58), (0.082, 0.70), (0.050, 0.81), (-0.004, 0.90), (-0.070, 0.955),
               (-0.050, 0.84), (-0.030, 0.72), (-0.024, 0.55), (-0.034, 0.36), (-0.038, 0.20), (-0.034, 0.07)]
        pts = [(x * 1.38 + 0.004, z) for x, z in pts]
        bl = prism(pts, 0.040, 0.0, wedge=0.065)
        for x, z, r in ((0.086, 0.36, 0.024), (0.128, 0.52, 0.021), (0.138, 0.635, 0.028), (0.072, 0.850, 0.022), (-0.052, 0.62, 0.016)):
            bl = bl.cut(cyl((x, -0.05, z), (x, 0.05, z), r, 0.002), 0.003)
        ground = field(lambda p: np.where(p[:, 0] > 0.012, -0.026 - _poly(p[:, [0, 2]], pts), 1.0))
        kw = dict(bone="weapon", res=0.0075)
        self.weapon(bl, "#9aa1ae:worn", tip=(-0.09, 0, 0.94), over=[(rusty(0.05, 0.4, 10, 5, 0.75), RUST), (ground, "#dfe3ea:worn")], **kw)
        guard = chain([(0.085, 0, 0.035), (0.045, 0, 0.060), (0, 0, 0.066), (-0.050, 0, 0.064), (-0.080, 0, 0.090)], [0.013, 0.017, 0.022, 0.016, 0.011], n=4)
        self.weapon(guard, "bronze", over=[(rusty(0.1, 0.4, 20), "#3c3a2c:worn")], **kw)
        self.weapon(cap((0, 0, -0.10), (0, 0, 0.06), 0.018).disp(lambda p: 0.004 * np.sin(p[:, 2] * 200 + 5 * np.arctan2(p[:, 1], p[:, 0])), 0.01), "leather_dark", **kw)
        self.weapon(ell((0, 0, -0.125), (0.030, 0.026, 0.028)), "bronze", **kw)

    def rags(self, b, k):
        body = k.shoulders()
        # Scarf around the neck with a point on the breast bone.
        core = body.u(cap((0, 0.045, 1.60), (0, 0.025, 1.67), 0.062), k=0.05)
        ang = lambda p: np.arctan2(p[:, 0], -p[:, 1])
        fold = lambda p: 0.011 * np.sin(p[:, 2] * 120 + 2.2 * np.cos(ang(p)) + 2.0 * noise(p, 7)) + 0.006 * noise(p, 16)
        low = field(lambda p: smax(1.535 + 0.34 * np.abs(p[:, 0]) - 0.055 * step(np.abs(p[:, 0]), 0.09, 0.0) * (p[:, 1] < 0) + 0.02 * noise(p, 18, 2) - p[:, 2], p[:, 2] - 1.685, 0.02))
        scarf = core.grow(0.038).disp(fold, 0.02).both(low, 0.02).cut(cap((0, 0.03, 1.62), (0, 0.0, 1.75), 0.050, 0.075), 0.012)
        self.add(scarf, "team", bone="chest", res=0.0085, over=[(field(lambda p: low(p) + 0.008), "team")])
        # Torn cape.
        self.solid(body.grow(0.02), "chest", 0.014)
        over = body.u(scarf, k=0.02)
        self.drape(cape(b, over=over, length=0.98, wrap=72, wide=0.225, deep=0.15, flare=0.12, top=1.665), (1, 1, 0.9, 0.4, 0.08) + (0,) * 10, "team", inside="team_dark",
                   nu=64, nv=72, pleats=pleats(5, 0.026, 0.12, 2), hem=torn(0.42, 7, 4), holes=holes(0.42, 8, 2, 0.35), only=("chest",), air=0.9)
        # Loincloth, front and back.
        hips = k.hips()
        self.solid(hips.grow(0.012), "pelvis", 0.006)
        for side, ln, w, seed in ((-1, 0.54, 0.25, 3), (1, 0.50, 0.27, 8)):
            self.drape(strip(b, 0.0, w, 1.065, ln, side, over=hips.grow(0.034), taper=0.92), (1, 0.85, 0.2, 0, 0, 0, 0, 0, 0), "team", inside="team_dark", nu=44, nv=36,
                       pleats=pleats(3, 0.016, 0.1, seed), hem=torn(0.34, 5, seed), only=("pelvis",), air=0.8)

    # ---- movement -------------------------------------------------------------------------

    #: bent forward and ready to jump, falchion low at the side, the free hand like a claw
    BASE = dict(pelvis=(0, 0.02, -0.075), hips=(10, 0, -10), spine=(8, 0, -2), chest=(8, 0, -4), neck=(4, 0, 4), head=(-34, 0, 2), jaw=(8, 0, 0),
                handR=(-0.40, -0.20, 1.10), aimR=(-0.52, 0.28, 0.80), edgeR=(-0.75, -0.30, -0.40), elbowR=(-0.8, 0.7, 0.0),
                handL=(0.36, -0.32, 1.16), aimL=(0.1, -0.2, 1), elbowL=(0.8, 0.5, -0.2),
                footL=(0.05, -0.16, 0), footR=(-0.05, 0.14, 0), yawL=(12,), yawR=(-30,))

    #: at a run: falchion swung back over the shoulder, the other hand grabs forward
    RUN = dict(BASE, handR=(-0.43, -0.02, 1.50), aimR=(-0.34, 0.50, 0.78), edgeR=(-0.90, -0.15, -0.25), elbowR=(-0.8, 0.5, -0.4),
               handL=(0.26, -0.40, 1.30), aimL=(-0.2, 0.1, 1), elbowL=(0.8, 0.2, -0.6), hips=(6, 0, 0), spine=(8, 0, 0), chest=(8, 0, 0), head=(-22, 0, 0),
               pelvis=(0, 0, -0.03), footL=(0.0, 0, 0), footR=(0.0, 0, 0), yawL=(8,), yawR=(-8,), jaw=(14, 0, 0))

    CELL_WAY = 0.84 / 0.42

    def run(self, f):
        """Rattling sprint: long leaps, everything wobbles on its own."""
        t = f / 12
        w = lambda n, ph=0.0: np.sin(2 * np.pi * (n * t + ph))
        p = walk(self.RUN, t, stride=0.84, lift=0.24, bounce=0.0, lean=17, crouch=0.05, arms=0.13, duty=0.42, turn=15, sway=0.012, width=-0.03, head=0.85)
        return add(p, pelvis=(0, 0, -0.045 * np.cos(4 * np.pi * (t - 0.21))), jaw=(9 * w(4, 0.1), 0, 0), head=(4 * w(4, 0.3), 7 * w(1, 0.2), 3 * w(2)),
                   chest=(0, 4 * w(1, 0.1), 0), clavL=(0, 7 * w(2, 0.45), 0), clavR=(0, 7 * w(2, 0.5), 0), aimR=(0.10 * w(2, 0.2), 0, 0.16 * w(2, 0.4)))

    def clips(self):
        B = self.BASE
        fall = Track(B, [
            (0.6, dict(chest=(-14, 4, 16), spine=(-6, 0, 6), head=(-34, 6, 20), jaw=(30, 0, 0), pelvis=(0, 0.07, -0.06), handR=(-0.50, -0.05, 1.35), handL=(0.46, -0.16, 1.40), aimR=(-0.8, 0.2, 0.55))),
            (2.0, dict(chest=(-20, 4, 20), pelvis=(0, 0.12, -0.12))),
        ], 10, end=False)
        t, _ = self.rig.hand_axes("R")
        return dict(
            idle=idle(B, amount=1.4, wind=(0.55, 1.3, 0.1), extra=lambda p, t: add(p, jaw=(5 * np.sin(4 * np.pi * t), 0, 0), head=(0, 4 * np.sin(2 * np.pi * t), 5 * np.sin(2 * np.pi * t + 1)),
                                                            handL=(0, 0.02 * np.sin(2 * np.pi * t), 0.02 * np.sin(4 * np.pi * t)), aimR=(0, 0, 0.06 * np.sin(2 * np.pi * t)))),
            walk=Clip(12, 0.70, self.run, loop=True, wind=(0, 2.0, 0.1)),
            attack=Clip(12, 0.70, Track(B, [
                (2.4, dict(handR=(-0.34, 0.06, 1.78), aimR=(-0.25, 0.80, 0.55), edgeR=(-0.1, -0.55, 0.85), elbowR=(-1, 0.1, 0.0), chest=(-10, -8, -30), spine=(-8, -4, -14), hips=(-2, 0, -20),
                           pelvis=(0, 0.09, -0.10), head=(-4, 4, 34), jaw=(2, 0, 0), handL=(0.34, -0.44, 1.40), footL=(0.05, -0.20, 0.10), pitchL=(-14,))),
                (4.2, dict(handR=(-0.30, 0.08, 1.84), aimR=(-0.15, 0.95, 0.25), chest=(-14, -8, -36), pelvis=(0, 0.05, -0.05), footL=(0.05, -0.36, 0.13), jaw=(16, 0, 0))),
                (6.0, dict(handR=(-0.30, -0.54, 1.42), aimR=(-0.12, -0.72, 0.68), edgeR=(0.15, -0.68, -0.72), elbowR=(-0.8, 0.5, 0.3), chest=(18, 6, 12), spine=(10, 0, 7), hips=(12, 0, 4),
                           pelvis=(0, -0.24, -0.17), head=(-30, 0, -10), jaw=(36, 0, 0), handL=(0.46, 0.10, 1.12), footL=(0.05, -0.50, 0), pitchL=(0,), pitchR=(34,), kneeR=(-0.2, -1, 0))),
                (7.3, dict(handR=(0.16, -0.38, 0.92), aimR=(0.84, -0.50, 0.0), edgeR=(0.2, -0.2, -0.95), spine=(10, 0, 14), hips=(12, 0, 10), chest=(22, 8, 38), pelvis=(0, -0.26, -0.20), head=(-34, 0, -34), jaw=(30, 0, 0))),
                (9.2, dict(handR=(0.02, -0.36, 0.94), aimR=(0.80, -0.50, 0.15), edgeR=(0.2, -0.2, -0.95), chest=(20, 4, 20), pelvis=(0, -0.15, -0.13), pitchR=(20,), footL=(0.05, -0.40, 0), jaw=(14, 0, 0))),
            ], 12, lag=dict(head=0.35, jaw=0.2)), wind=(0, 0.7, -0.3)),
            death=Clip(10, 1.20, collapse(self.rig, fall.at, 10, 1.20, start=1.0, push=(0, 0.45, 0.25), burst=0.27, g=6.2, seed=5, order=lambda z: 0.9 * max(0.0, 1.2 - z),
                                          kicks=dict(head=(0.18, -0.75, 0.8), helm=(-0.4, 0.5, 0.5), weapon=(0.25, 0.0, 0.2), armL=(0.4, 0.05, 0.3), shinR=(-0.25, -0.35, 0.3)), extra=dict(weapon=(t * 0.8, 0.035), helm=((0, 0.2, 0), 0.075))), views=("front",), ground=True, wind=(0, 0.2, 0)),
        )

    def portrait(self):
        """Falchion raised to strike, claw towards the enemy, jaw open."""
        return dict(self.BASE, handR=(-0.46, -0.26, 1.34), aimR=(-0.26, 0.05, 0.95), edgeR=(-0.95, -0.2, -0.2), elbowR=(-1, 0.4, -0.4), handL=(0.40, -0.40, 1.22), aimL=(0.2, -0.1, 1),
                    chest=(4, -6, -10), hips=(8, 0, -6), spine=(6, 0, 0), head=(-8, 6, 0), jaw=(24, 0, 0), footL=(0.12, -0.18, 0), footR=(-0.12, 0.10, 0)), (0.9, 1.0, 0.2)
