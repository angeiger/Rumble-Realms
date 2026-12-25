# SPDX-License-Identifier: GPL-3.0-or-later
"""Zombie: rotting warrior, open ribs, an arm of bare bone, torn shirt in team colour, a sword still stuck in his back."""
import math

import numpy as np

from figures.bones import BoneBody, Bones
from hero.armor import along, piece, scales
from hero.body import Body
from hero.cloth import holes, pleats, torn
from hero.dress import hair, hug, robe, robe_hold
from hero.figure import Clip, Figure
from hero.motion import Track, add, walk
from hero.rig import frame, mat, unit
from hero.sdf import F, ball, box, cap, chain, cyl, ell, field, noise, prism, smax, smin, step, union

SKIN = "#93a085:skin"
ROT = "#4c553f:skin"
BRUISE = "#5c4a55:skin"
GORE = "#3b1a22:skin"
BONE = "#cfc29a:bone"
RUST = "#4f382b:worn"


class Rotten(BoneBody):
    """Fleshy body with the pieces of a skeleton."""

    def capsules(self, grow=0.0):
        return Body.capsules(self, grow)


class Unit(Figure):
    HIT = 6
    COLLIDE_GROW = 0.034
    PORTRAIT = dict(frame=1.80, ground=(0.5, 1.24))

    def build(self):
        b = self.body = self.rig = Rotten(muscle=0.98, shoulders=1.12, chest=1.05, waist=1.04, belly=0.62, arms=1.08, legs=1.0, armlen=1.06, hands=1.2)
        b.bone("dirt", "root", (0, 0, 0))
        k = self.bones = Bones(b, fat=1.08, seed=9)
        self.flesh(b, k)
        self.skull(b, k)
        self.clothes(b, k)
        self.iron(b, k)
        self.growth(b)
        self.dirt()

    # ---- flesh and bone ---------------------------------------------------------------------

    def trims(self):
        return [(lambda p: 0.75 * step(noise(p, 8, 3, 3), 0.0, 0.4), ROT), (lambda p: 0.6 * step(noise(p, 6, 21, 2), 0.18, 0.5), BRUISE)]

    def flesh(self, b, k):
        lumps = lambda p: 0.007 * noise(p, 15, 2, 2) - 0.010 * step(noise(p, 21, 6), 0.45, 0.8)
        # The right side of the chest is open down to the ribs.
        wound = ell((-0.125, -0.085, 1.385), (0.108, 0.120, 0.150), (0, 14, 0)).disp(lambda p: 0.022 * noise(p, 17, 4, 2), 0.03)
        self.wound = wound
        trunk = b.of("chest", "spine", "pelvis", "neck", k=0.045).disp(lumps, 0.02)
        trunk = trunk.cut(ell(b._p(0, -0.085, 1.715), (0.075, 0.075, 0.075)), 0.03)  # torn throat
        raw = lambda g: field(lambda p: wound(p) - g)
        self.add(trunk.cut(wound, 0.012), SKIN, only=("chest", "spine", "pelvis", "neck"), res=0.0095, over=self.trims() + [(raw(0.014), GORE), (ell(b._p(0, -0.075, 1.705), (0.060, 0.070, 0.055)), GORE, 0.8)])
        for i in range(2, k.ribs):
            self.add(k.rib(i, 1.0 if i != 5 else 0.72, -1), BONE, bone="chest", res=0.0085, over=[k.stains(0.8)])
        self.add(k.sternum(), BONE, bone="chest", res=0.009, over=[k.stains(0.8)])
        # Left arm: flesh to the hand. Right arm: flesh ends above the elbow, below it is bare bone.
        self.add(b.arm_of("L").disp(lumps, 0.02), SKIN, only=("armL", "foreL"), res=0.0095, over=self.trims())
        self.add(b.hand("L", "claw", 1.12, 1.05, claws=0.022), SKIN, bone="handL", res=0.0075, over=self.trims()[:1])
        sh, el = b.at("armR"), b.at("foreR")
        rag = field(lambda p: along(sh, el, -0.6, 0.66)(p) + 0.030 * noise(p, 22, 8))
        self.add(b.of("armR").disp(lumps, 0.02).both(rag, 0.01), SKIN, bone="armR", res=0.0095, over=self.trims() + [(field(lambda p: -0.030 - rag(p)), GORE)])
        self.add(k.humerus().flip(), BONE, bone="armR", res=0.010, over=[k.stains()])
        self.add(k.forearm().flip(), BONE, bone="foreR", res=0.0085, over=[k.stains()])
        self.add(k.hand("R", "claw", 1.32, claws=0.030), BONE, bone="handR", res=0.0075, over=[k.stains()])
        # Legs; the flesh of the left shin has a gap.
        kn, an = b.at("shinL"), b.at("footL")
        gap = ell(kn * 0.5 + an * 0.5 + np.array([0.006, -0.050, 0.02]), (0.045, 0.036, 0.085)).disp(lambda p: 0.012 * noise(p, 24, 5), 0.02)
        shins = b.of("shin", "foot", "toe", k=0.03).disp(lumps, 0.02).both(field(lambda p: 0.003 - p[:, 2]), 0.008)
        self.add(shins.cut(gap, 0.008), SKIN, only=("shin", "foot", "toe"), res=0.0095, over=self.trims() + [(gap.grow(0.010), GORE)])
        self.add(cap(kn + (0, -0.018, -0.04), an + (0, -0.012, 0.04), 0.021, 0.018), BONE, bone="shinL", res=0.009)

    def skull(self, b, k):
        s, q = b.head_size, k.hq
        c = q(0, 0, 0)
        bone = k.skull(brow=1.45, gone=(2, 6))
        self.add(bone, BONE, bone="head", res=0.0055, over=[k.stains(0.7), (k.sockets(0.0015), "#120c10:flat")])
        # Skin over most of it; the left cheek and the back of the crown are bare.
        base = union([k.he(0, 0.026, 0.168, 0.081, 0.104, 0.095), k.he(0, -0.026, 0.166, 0.069, 0.070, 0.082), k.he(0, -0.058, 0.098, 0.052, 0.042, 0.042)], 0.05 * s).grow(0.0055 * s)
        skin = bone.grow(0.0075 * s).u(base, k=0.02 * s)
        for d in (1, -1):  # ears, one torn
            skin = skin.u(k.he(d * 0.086, 0.012, 0.105, 0.009, 0.020, 0.030 if d < 0 else 0.018, (0, d * 14, d * 20)), k=0.012 * s)
        skin = skin.u(cap(q(0, -0.100, 0.128), q(0, -0.116, 0.103), 0.010 * s, 0.011 * s), k=0.012 * s)
        for d in (1, -1):  # knotted brows
            skin = skin.u(chain([q(d * 0.007, -0.110, 0.128), q(d * 0.034, -0.110, 0.143), q(d * 0.064, -0.086, 0.152)], np.array([0.012, 0.0125, 0.008]) * s, n=4), k=0.012 * s)
        pits = union([k.he(d * 0.0350, -0.092, 0.1185, 0.0215, 0.040, 0.0125, (0, d * 20, d * -10)) for d in (1, -1)] + [k.he(0, -0.112, 0.082, 0.015, 0.030, 0.014)], 0.003)
        bare = union([k.he(0.058, -0.060, 0.070, 0.036, 0.050, 0.034), k.he(0.045, 0.030, 0.255, 0.046, 0.055, 0.045), k.he(0, -0.080, 0.038, 0.050, 0.060, 0.031), k.he(-0.050, -0.040, 0.030, 0.030, 0.050, 0.022)], 0.0)
        bare = bare.disp(lambda p: 0.012 * noise(p, 38, 7, 2), 0.02)
        for d in (1, -1):
            skin = skin.cut(k.he(d * 0.066, -0.062, 0.058, 0.018, 0.034, 0.022, (0, 0, d * 28)), 0.022 * s).cut(k.he(d * 0.094, -0.050, 0.135, 0.026, 0.036, 0.036), 0.03 * s)
        skin = skin.disp(lambda p: 0.0035 * np.sin(p[:, 2] * 260 + 40 * np.abs(p[:, 0])) * step(p[:, 2] - c[2], 0.165, 0.185) * step(p[:, 1] - c[1], -0.05, -0.08), 0.005)
        skin = skin.disp(lambda p: 0.003 * noise(p, 40, 3, 2), 0.005).cut(pits, 0.006 * s).cut(bare, 0.004)
        self.add(skin, SKIN, bone="head", res=0.0055, over=self.trims() + [(bare.grow(0.006), GORE), (pits.grow(0.004), "#241820:skin")])
        self.add(k.jaw(gone=(1, 7)), BONE, bone="jaw", res=0.0055, over=[k.stains(1.0)])
        for d in (1, -1):  # sinews hold the jaw
            self.add(cap(q(d * 0.066, -0.012, 0.085), q(d * 0.056, -0.022, 0.030), 0.012 * s, 0.009 * s), GORE, bone="jaw", res=0.007)
        e = q(-0.0345, -0.066, 0.1175)
        self.add(ball(e, 0.0165 * s), "#dfe88c:glow:1.6", bone="head", res=0.0045)
        st = hair(b, count=54, length=0.36, points=7, volume=0.022, part=0.0, back=0.3, wave=0.025, front=0.5, seed=4, low=0.15)
        mid = q(0, 0.018, 0.150)
        st = mid + (st - mid) * np.array([1.14, 1.12, 1.09])
        self.locks(st, [0.011, 0.010, 0.007, 0.002], "#2e2c26:hair", hold=(1, 1, 0.5, 0.15, 0.05), n=13, seg=6, bone="head")

    # ---- clothes ----------------------------------------------------------------------------

    def clothes(self, b, k):
        ragged = lambda p: 0.030 * noise(p, 16, 11, 2)
        # Trousers, torn off at different heights.
        def legs(p):
            low = np.where(p[:, 0] > 0, 0.60, 0.40) + 0.07 * noise(p * np.array([1, 1, 0.2], F), 26, 3)
            return smax(low - p[:, 2], p[:, 2] - 1.12, 0.01)
        crease = lambda p: 0.008 * np.sin(p[:, 2] * 62 + 4 * noise(p, 7)) * step(p[:, 2], 1.05, 0.7) + 0.005 * noise(p, 20)
        self.add(b.of("thigh", "shin", "pelvis", k=0.05).grow(0.019).disp(crease, 0.02).both(field(legs), 0.012), "#3b3630:cloth", only=("pelvis", "thigh", "shin"), res=0.0105)
        # Shirt: whole on the left, torn open over the wound.
        body = b.of("chest", "spine", "pelvis", k=0.06)
        arm = b.of("armL", k=0.05)
        el, sh = b.at("foreL"), b.at("armL")
        sleeve = along(sh, el, -0.8, 0.52)
        open_ = lambda p: smin(self.wound(p) - 0.022, np.maximum(p[:, 0] + 0.135 + 0.35 * (p[:, 2] - 1.30), 1.24 - p[:, 2]), 0.03)

        def shirt(p):
            d = smax(p[:, 2] - 1.600 + 0.30 * np.maximum(0, 0.10 - np.abs(p[:, 0])) * (p[:, 1] < 0.03), 1.02 - p[:, 2], 0.01)
            return smax(d, -open_(p), 0.01) + ragged(p) * 0.6

        fold = lambda p: 0.009 * np.sin(p[:, 2] * 46 + p[:, 0] * 34 + 3 * noise(p, 6)) + 0.005 * noise(p, 18)
        top = body.grow(0.020).disp(fold, 0.02).both(field(shirt), 0.010)
        slv = arm.grow(0.020).disp(fold, 0.02).both(field(lambda p: sleeve(p) + ragged(p)), 0.010)
        self.add(top.u(slv, k=0.04), "team", only=("chest", "spine", "pelvis", "armL"), res=0.0095, soft=0.04,
                 over=[(lambda p: 0.55 * step(noise(p, 5, 31, 2), 0.15, 0.5), "team_dark"), (field(lambda p: self.wound(p) - 0.034 - 0.02 * noise(p, 20, 5)), "#2b1a22:cloth", 0.75),
                       (lambda p: 0.7 * step(noise(p, 7, 41, 3), 0.12, 0.45) * step(p[:, 2], 1.35, 1.05), "#2e2a26:cloth")])
        self.solid(body.grow(0.012), "chest", 0.010)
        # Belt; the tails of the shirt hang out below it.
        hips = b.of("pelvis", "spine", "thigh", k=0.08)
        belt = piece(hips, 0.032, field(lambda p: np.abs(p[:, 2] - 1.075 + 0.06 * p[:, 0]) - 0.026), rim=0.009, height=0.004)
        self.add(belt.field, "leather_dark", bone="pelvis", res=0.0095)
        g = robe(b, top=1.085, bottom=0.60, r0=0.036, flare=0.13, nu=9, nv=22)
        rag = torn(0.55, 12, 21)
        self.drape(g, robe_hold(9, 0.3), "team", inside="team_dark", nu=44, nv=112, closed=True, pleats=pleats(8, 0.016, 0.1, 6), hem=rag, holes=holes(0.35, 10, 7, 0.4), only=("pelvis",), air=0.8)
        # The back of the shirt has come loose and trails behind him.
        g = np.zeros((11, 9, 3))
        for i in range(11):
            for j in range(9):
                u, v = i / 10, j / 8 - 0.5
                g[i, j] = (-0.02 + v * (0.36 + 0.10 * u), 0.17 + 0.04 * u - 0.10 * (2 * v) ** 2, 1.60 - 0.92 * u + 0.05 * abs(v))
        g = hug(g, body.grow(0.030), 0.014)
        self.drape(g, (1, 0.95, 0.5, 0.12) + (0,) * 7, "team", inside="team_dark", nu=60, nv=66, pleats=pleats(4, 0.022, 0.1, 8), hem=torn(0.46, 6, 13), holes=holes(0.42, 8, 6, 0.3),
                   only=("chest",), air=0.9)

    def iron(self, b, k):
        # Rest of a mail shirt over the right shoulder, held by a strap.
        sh, el = b.at("armR"), b.at("foreR")
        core = b.of("armR", "clav", k=0.05) if False else b.of("armR", k=0.05).u(cap(b._p(-0.10, 0.03, 1.60), sh, 0.050, 0.070), k=0.05)
        edge = along(sh, el, -0.42, 0.50)
        rings = lambda p: 0.008 * scales(np.stack([p[:, 1] * 1.0 + 0.4 * p[:, 0], p[:, 1], (p - sh.astype(F)) @ unit(sh - el).astype(F)], 1), 0.026)
        self.add(core.grow(0.020).disp(rings, 0.012).both(field(lambda p: edge(p) + 0.030 * noise(p, 17, 13)), 0.008), "iron", bone="armR", res=0.0072,
                 over=[(lambda p: 0.8 * step(noise(p, 9, 2, 2), 0.05, 0.45), RUST)])
        # Shackles: left wrist with a torn chain, right ankle.
        w, e = b.at("handL"), b.at("foreL")
        d = unit(e - w)
        c = w + d * 0.045
        self.add(cyl(c - d * 0.028, c + d * 0.028, 0.050, 0.008).cut(cyl(c - d * 0.05, c + d * 0.05, 0.030, 0.002), 0.004).u(ball(c + (0.0, 0.030, -0.045), 0.015), k=0.01), "iron", bone="foreL", res=0.0075,
                 over=[(lambda p: 0.7 * step(noise(p, 14, 2, 2), 0.1, 0.4), RUST)])
        a = c + np.array([0.0, 0.030, -0.055])
        beads = [0.0095 if i % 2 else 0.0215 for i in range(23)]
        self.locks([[a + np.array([0.004 * i, 0.004 * i, -0.052 * i]) for i in range(10)]], beads, "steel_dark", hold=(1, 0.3, 0, 0, 0), n=67, seg=8, bone="foreL", flat=0.55, weight=1.6, air=0.4)
        an = b.at("footR") + np.array([0, 0.0, 0.035])
        self.add(cyl(an - (0, 0, 0.026), an + (0, 0, 0.026), 0.062, 0.008).cut(cyl(an - (0, 0, 0.05), an + (0, 0, 0.05), 0.040, 0.002), 0.004), "iron", bone="shinR", res=0.008)
        a = an + np.array([-0.02, 0.070, 0.0])
        self.locks([[a + np.array([-0.006 * i, 0.036 * i, -0.012 * i - 0.016 * min(i, 3)]) for i in range(10)]], beads[:21], "steel_dark", hold=(1, 0.3, 0, 0, 0), n=61, seg=8, bone="shinR", flat=0.55, weight=1.4, air=0.4)
        # The sword that did not kill him again, broken off in the back.
        z = unit((-0.42, 0.62, 0.66))
        m = mat(frame(z, (0.8, 0.2, 0.3)), b._p(-0.045, 0.115, 1.475))
        kw = dict(bone="chest", frame=m, res=0.0085)
        self.add(prism([(-0.040, -0.10), (0.040, -0.10), (0.044, 0.20), (-0.044, 0.20)], 0.030, 0.0, wedge=0.035), "#8f95a0:worn", over=[(lambda p: 0.8 * step(noise(p, 11, 4, 2), 0.0, 0.4), RUST)], **kw)
        self.add(chain([(-0.125, 0, 0.225), (-0.06, 0, 0.205), (0.06, 0, 0.205), (0.125, 0, 0.225)], [0.021, 0.018, 0.018, 0.021], n=3), "iron", over=[(lambda p: 0.7 * step(noise(p, 16, 4, 2), 0.0, 0.4), "#3a4234:worn")], **kw)
        self.add(cap((0, 0, 0.21), (0, 0, 0.36), 0.019).disp(lambda p: 0.004 * np.sin(p[:, 2] * 190), 0.01), "leather_dark", **kw)
        self.add(ball((0, 0, 0.385), 0.032), "iron", **kw)

    def growth(self, b):
        """Bracket fungi and moss on the left shoulder and the back."""
        sh = b.at("armL")
        caps, stems = [], []
        for x, y, z, r, turn in ((-0.030, 0.030, 0.088, 0.078, (-14, 10, 0)), (0.050, 0.048, 0.062, 0.062, (-22, 30, 0)), (-0.095, 0.075, 0.066, 0.060, (-34, -6, 0)), (0.012, 0.100, 0.020, 0.064, (-50, 14, 0)),
                                 (-0.060, 0.120, -0.040, 0.044, (-58, 0, 0)), (0.030, -0.040, 0.078, 0.036, (18, 16, 0))):
            c = sh + np.array([x * 1.25, y * 1.1 + 0.012, z * 1.18 + 0.030])
            caps.append(ell(c, (r, r, r * 0.50), turn).cut(ell(c - (0, 0, r * 0.52), (r * 0.95, r * 0.95, r * 0.50), turn), 0.006))
            stems.append(cap(c, sh + np.array([x, y, z]) * 0.55, r * 0.26, r * 0.36))
        ringed = lambda p: 0.45 * step(np.sin(p[:, 2] * 420 + 2 * noise(p, 20)), 0.2, 0.8)
        self.add(union(caps), "#a98d5c:leather", bone="chest", res=0.0075, over=[(ringed, "#6e5a40:leather")])
        self.add(union(stems), "#9c9070:leather", bone="chest", res=0.009)
        moss = b.of("chest", "armL", k=0.06).grow(0.030).disp(lambda p: 0.014 * noise(p, 34, 3, 2), 0.02)
        spot = field(lambda p: np.sqrt(((p - (sh + np.array([-0.045, 0.055, 0.02])).astype(F)) ** 2).sum(1)) - 0.125 + 0.05 * noise(p, 12, 6, 2))
        self.add(moss.both(spot, 0.012), "#4d5a2c:fur", bone="chest", res=0.009)

    def dirt(self):
        """Mound of earth, only to be seen when he rises (clip `special`)."""
        rnd = np.random.RandomState(6)
        lumps = [ell((0, 0, 0), (0.44, 0.40, 0.075))]
        for i in range(16):
            a, r = rnd.uniform(0, 6.28), rnd.uniform(0.22, 0.46)
            s = rnd.uniform(0.03, 0.075)
            lumps.append(box((math.cos(a) * r, math.sin(a) * r * 0.92, s * 0.5), (s * 1.6, s * 1.3, s), s * 0.3, tuple(rnd.uniform(0, 90, 3))))
        f = union(lumps, 0.035).disp(lambda p: 0.020 * noise(p, 13, 5, 3), 0.03)
        self.add(f, "#4a3a2a:stone", bone="dirt", res=0.014)

    # ---- movement -------------------------------------------------------------------------

    #: crooked: one shoulder hangs, the head lolls forward, both hands grope for prey
    BASE = dict(pelvis=(-0.02, 0.03, -0.055), hips=(6, -4, -6), spine=(10, 5, 0), chest=(12, 6, 4), neck=(6, 0, 0), head=(-50, -12, -4), jaw=(16, 0, 0),
                handR=(-0.42, -0.42, 1.30), aimR=(0.80, -0.2, 0.55), edgeR=(-0.15, -0.9, 0.25), elbowR=(-0.9, 0.5, -0.4),
                handL=(0.44, -0.30, 1.06), aimL=(-0.8, -0.2, 0.5), edgeL=(0.15, -0.85, -0.35), elbowL=(0.9, 0.6, -0.1),
                footL=(0.06, -0.12, 0), footR=(-0.07, 0.14, 0), yawL=(16,), yawR=(-46,), dirt_size=(0.001,), sink=(0,))

    RUN = dict(BASE, handR=(-0.32, -0.52, 1.40), handL=(0.34, -0.46, 1.20), hips=(4, 0, 0), chest=(10, 4, 0), pelvis=(0, 0, -0.03), footL=(0, 0, 0), footR=(-0.02, 0, 0), yawL=(10,), yawR=(-40,), head=(-42, -8, 0))
    CELL_WAY = 0.92 / 0.47

    def run(self, f):
        """Staggering run: he throws himself onto the good leg and drags the other one along."""
        t = f / 12
        w = lambda n, ph=0.0: math.sin(2 * math.pi * (n * t + ph))
        p = walk(self.RUN, t, stride=0.92, lift=0.17, bounce=0, lean=13, crouch=0.05, arms=0.05, duty=0.47, turn=12, sway=0.045, drag=0.85, head=0.8)
        return add(p, pelvis=(0, 0, -0.030 * math.cos(4 * math.pi * (t - 0.22)) + 0.028 * w(1, 0.12)), chest=(5 * w(1, 0.0), 9 * w(1, 0.08), 0), spine=(0, 5 * w(1, 0.08), 0),
                   head=(5 * w(2, 0.3), -14 * w(1, -0.02), 0), jaw=(7 * w(2, 0.1), 0, 0), handR=(0, 0.03 * w(1, 0.3), 0.06 * w(1, 0.15)), handL=(0, 0.03 * w(1, 0.6), 0.06 * w(1, 0.55)))

    def sway(self, f):
        t = f / 8
        w = lambda n, ph=0.0: math.sin(2 * math.pi * (n * t + ph))
        return add(self.BASE, pelvis=(0.022 * w(1), 0, 0.007 * w(2)), hips=(0, 1.5 * w(1), 0), chest=(1.8 * w(1, 0.2), 3.0 * w(1, -0.05), 2 * w(1, 0.3)), head=(3 * w(1, 0.1), -5 * w(1, -0.12), 5 * w(1, 0.4)),
                   jaw=(6 * w(2, 0.2), 0, 0), handR=(0, 0.015 * w(1, 0.3), 0.03 * w(1, 0.1)), handL=(0, 0.015 * w(1, 0.6), 0.025 * w(1, 0.4)))

    def bake(self, clip, hz=120):
        """The channel `sink` lowers him into the earth, together with his clothes (cloth cannot fall below the ground)."""
        out = super().bake(clip, hz)
        if not clip.ground:
            return out
        k = self.rig.order.index("dirt")
        done = []
        for f, (m, grids) in enumerate(out):
            z = float(clip.pose(f)["sink"][0])
            m = m.copy()
            keep = m[k].copy()
            m[:, 2, 3] += z
            m[k] = keep
            done.append((m, [g + (0, 0, z) for g in grids]))
        return done

    def rise(self):
        """Track of the clip `special`. Hands are given in the space of the figure; the ground lies at z = -sink."""
        flat = (-0.0, -0.9, 0.0)
        g = lambda s, z=0.05: -s + z
        return Track(self.BASE, [
            (-1, dict(sink=(-2.12,), handRspace=(1,), handLspace=(1,), handR=(-0.20, -0.18, 2.10), edgeR=(0, 0, 1), aimR=(0.9, -0.3, 0), handL=(0.30, -0.12, 1.50), edgeL=(0, 0, 1), aimL=(-0.9, -0.3, 0),
                      pelvis=(0, 0, 0), hips=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0), jaw=(4, 0, 0), footL=(0, 0, 0), footR=(0, 0, 0), dirt_size=(0.55,), dirt_at=(0, -0.08, 0.0))),
            (0, dict(sink=(-2.06,), handR=(-0.20, -0.20, 2.27), edgeR=(0, 0, 1), handL=(0.30, -0.12, 1.55), dirt_size=(0.62,))),
            (2, dict(sink=(-1.86,), handR=(-0.26, -0.24, 2.10), edgeR=(-0.1, -0.5, 0.8), handL=(0.32, -0.22, 2.10), edgeL=(0, -0.2, 1), head=(-10, 0, 0), dirt_size=(1.0,))),
            (4, dict(sink=(-1.36,), handR=(-0.42, -0.34, g(-1.36)), edgeR=(-0.3, -0.9, 0), handL=(0.44, -0.34, g(-1.36)), edgeL=(0.3, -0.9, 0), chest=(14, 0, 8), head=(-34, 0, -6), jaw=(34, 0, 0), dirt_size=(1.1,))),
            (6, dict(sink=(-0.86,), handR=(-0.44, -0.42, g(-0.86)), handL=(0.46, -0.42, g(-0.86)), elbowR=(-1, 0.6, 0.4), elbowL=(1, 0.6, 0.4), hips=(26, 0, 0), spine=(16, 0, 0), chest=(20, 0, -6), head=(-54, 0, 8), jaw=(20, 0, 0),
                     footL=(0.05, 0.10, 0.10))),
            (8, dict(sink=(-0.34,), handR=(-0.40, -0.52, g(-0.34, 0.10)), handL=(0.42, -0.52, g(-0.34, 0.16)), pelvis=(0, 0.10, -0.16), hips=(38, 0, 0), spine=(20, 0, 0), chest=(22, 0, 4), head=(-62, 0, 0), footL=(0.07, -0.26, 0.34),
                     footR=(-0.07, 0.24, 0.10), pitchR=(40,), dirt_size=(1.05,), dirt_at=(0, -0.08, -0.03))),
            (9.6, dict(sink=(-0.04,), handR=(-0.44, -0.50, 0.70), handL=(0.44, -0.44, 0.80), pelvis=(0, 0.08, -0.22), hips=(28, 0, 0), spine=(18, 0, 0), chest=(20, 0, 6), head=(-56, 0, -4), footL=(0.06, -0.18, 0.04), footR=(-0.07, 0.18, 0.04),
                       pitchR=(20,), dirt_size=(0.95,), dirt_at=(0, -0.08, -0.08))),
            (11, dict(sink=(0,), handR=(-0.42, -0.50, 1.12), handL=(0.44, -0.40, 0.98), handRspace=(1,), handLspace=(1,), dirt_size=(0.8,), dirt_at=(0, -0.08, -0.14))),
        ], 12)

    def clips(self):
        B = self.BASE
        return dict(
            idle=Clip(8, 1.8, self.sway, loop=True, wind=(0.5, 1.2, 0.1)),
            walk=Clip(12, 0.68, self.run, loop=True, wind=(0, 1.8, 0.1)),
            # Both arms tear upwards, clap down on the victim and pull it to the teeth.
            attack=Clip(12, 0.75, Track(B, [
                (2.8, dict(pelvis=(0, 0.10, -0.06), hips=(-6, 0, -8), spine=(-8, 0, 0), chest=(-14, -4, -8), neck=(0, 0, 0), head=(6, 6, 10), jaw=(6, 0, 0), handR=(-0.56, -0.16, 1.84), edgeR=(-0.2, -0.2, 1), aimR=(0.9, -0.3, 0.1),
                           handL=(0.58, -0.18, 1.72), edgeL=(0.3, -0.2, 1), aimL=(-0.9, -0.3, 0.1), footL=(0.06, -0.22, 0.09), pitchL=(-12,), elbowR=(-1, 0.4, -0.3), elbowL=(1, 0.4, -0.3))),
                (4.4, dict(pelvis=(0, 0.04, -0.02), chest=(-18, -4, -10), handR=(-0.56, -0.12, 1.92), handL=(0.58, -0.14, 1.82), jaw=(26, 0, 0), footL=(0.06, -0.38, 0.10))),
                (6.0, dict(pelvis=(0, -0.26, -0.14), hips=(20, 0, 2), spine=(12, 0, 2), chest=(16, 2, 4), neck=(14, 0, 0), head=(-40, -4, -4), jaw=(42, 0, 0), handR=(-0.24, -0.62, 1.78), edgeR=(0.25, -0.85, -0.3), aimR=(0.75, 0.1, 0.6),
                           handL=(0.24, -0.62, 1.70), edgeL=(-0.25, -0.85, -0.3), aimL=(-0.75, 0.1, 0.6), footL=(0.06, -0.50, 0), pitchL=(0,), pitchR=(34,))),
                (7.6, dict(pelvis=(0, -0.24, -0.17), chest=(22, 2, 10), neck=(24, 0, 0), head=(-34, -8, 6), jaw=(4, 0, 0), handR=(-0.18, -0.46, 1.38), handL=(0.18, -0.46, 1.30))),
                (9.0, dict(pelvis=(0, -0.10, -0.12), chest=(6, -8, -14), neck=(0, 0, 0), head=(-14, -16, -20), jaw=(10, 0, 0), handR=(-0.24, -0.40, 1.34), handL=(0.24, -0.38, 1.26), pitchR=(16,), footL=(0.06, -0.40, 0))),
            ], 12, lag=dict(jaw=0.2)), wind=(0, 0.6, 0)),
            special=Clip(12, 0.80, self.rise(), ground=True, wind=(0.3, 0.6, 0)),
            # The knees give way, he drops on them and then flat on his face; the mouth snaps on for a while.
            death=Clip(10, 1.25, Track(B, [
                (1.0, dict(chest=(-12, -10, 18), head=(-20, -20, 26), jaw=(36, 0, 0), handR=(-0.56, -0.22, 1.50), handL=(0.56, -0.10, 1.34), pelvis=(0, 0.06, -0.07))),
                (3.6, dict(pelvis=(0, 0.02, -0.44), hips=(4, 0, 0), chest=(16, 8, 6), head=(12, -24, 10), jaw=(20, 0, 0), handR=(-0.40, -0.20, 0.96), handL=(0.42, -0.14, 0.92), edgeR=(-0.1, -0.3, -0.9), edgeL=(0.1, -0.3, -0.9), pitchR=(62,),
                           pitchL=(56,), footL=(0.06, 0.12, 0.02), footR=(-0.07, 0.16, 0.02), kneeL=(0.25, -1, 0), turn=(0, 0, 0), root=(0, 0, 0))),
                (6.6, dict(turn=(74, 0, 6), root=(0, 0.42, 0.16), pelvis=(0, 0.0, -0.10), spine=(4, 0, 0), chest=(2, 2, 6), neck=(0, 0, 0), head=(-20, 0, 34), handR=(-0.36, -0.16, 1.98), edgeR=(-0.1, -0.1, 1), handL=(0.50, -0.10, 1.40), edgeL=(0.4, -0.3, 0.6),
                           pitchL=(70,), pitchR=(70,), jaw=(34, 0, 0))),
                (7.8, dict(turn=(88, 0, 8), root=(0, 0.66, 0.13), pelvis=(0, 0, -0.03), hips=(0, 0, 0), chest=(-2, 0, 8), head=(-8, 0, 52), footL=(0.08, 0.0, 0), footR=(-0.10, 0.0, 0))),
                (8.8, dict(turn=(86, 0, 8), jaw=(14, 0, 0), root=(0, 0.70, 0.13))),
            ], 10, end=False), views=("front",), ground=True, wind=(0, 0.1, 0)),
        )

    def portrait(self):
        """Reaches out of the picture with both hands."""
        return dict(self.BASE, chest=(6, 6, -6), spine=(6, 4, 0), head=(-20, -12, -6), jaw=(26, 0, 0), handR=(-0.52, -0.46, 1.66), edgeR=(-0.25, -0.45, 0.85), aimR=(0.9, -0.3, 0.15), elbowR=(-1, 0.4, -0.5),
                    handL=(0.46, -0.40, 1.16), edgeL=(0.3, -0.75, 0.3)), (0.9, 0.9, 0.2)
