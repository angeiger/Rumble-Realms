# SPDX-License-Identifier: GPL-3.0-or-later
"""Pyromancer: a war witch whose hair is fire, in obsidian and bronze over a charred, still glowing robe."""
import math

import numpy as np

from figures.magic import Burning, Cape, cracks, edging, frayed, lay, panel, ragged, tongues
from hero.armor import along, between, lines, pauldron, piece, spiral
from hero.body import Body
from hero.cloth import pleats
from hero.dress import hug, robe
from hero.figure import Clip, Figure, idle
from hero.motion import Track, add, walk, wave
from hero.sdf import F, ball, cap, cells, chain, ell, field, noise, prism, smax, step, torus, union

SKIN = "#d8a184:skin"
OBSIDIAN = "#1d1b26:chitin"
CHAR = "#1e1a1f:cloth"
EMBER = "#ffb22e:glow:1.5"
FLAME = ("#ffe06a:gem:0.75", (0.05, 0.30, "#ffc02a:gem:0.62"), (0.40, 0.68, "#f59410:gem:0.55"), (0.74, 1.0, "#8e2208:gem:0.5"))
SHADE = [(lambda u, v, s: step(np.sin(v * 977), 0.1, 0.6) * step(u, 0.05, 0.3), "#e8850e:gem:0.5", 0.6), (lambda u, v, s: step(np.sin(v * 1571), 0.75, 0.95) * step(u, 0.1, 0.4), "#a83a08:gem:0.4", 0.75)]


def burnt(hem, seed=0, width=0.17):
    """Layers of a burnt hem: black, with a glowing line where it is still burning."""
    dark = frayed(hem, width, seed)

    def line(u, v, s):
        n = noise(np.stack([v * 31, u * 9, np.zeros_like(u)], 1), 1.0, seed + 8)
        return step(np.abs(hem(v) - u - 0.075 - 0.05 * n), 0.016, 0.006)

    return [(dark, "#15121a:cloth", 0.95), (line, EMBER, 0.9)]


def veins(seed=0, start=0.35, scale=9):
    """Glowing cracks in a cloth, denser towards the hem."""

    def fn(u, v, s):
        q = np.stack([v * scale * 0.55, u * scale, np.full_like(u, seed * 3.7)], 1)
        a, b = cells(q + 0.25 * noise(q, 1.7, seed)[:, None], 1.0, seed)
        return step(b - a, 0.10, 0.04) * step(u, start, start + 0.45)

    return fn


class Unit(Burning, Figure):
    HIT = 6
    PORTRAIT = dict(frame=1.95, ground=(0.50, 1.26), yaw=16)
    ORB = (0.0, -0.45, 1.35)

    def build(self):
        b = self.body = self.rig = Body(fem=1, muscle=1.0, shoulders=1.06, chest=0.98, waist=0.88, leg=1.06, neck=1.15, head=0.93, hands=1.2)
        nk, hd = b.at("neck"), b.at("head")
        b.parts = [x for x in b.parts if x[0] != "neck"]
        b.add("neck", cap(nk + (0, 0, -0.03), hd + (0, 0.004, 0.03), 0.052, 0.043))
        b.finish()
        b.bone("orb", "chest", self.ORB)
        b.bone("ember", "head", b.at("head") + np.array([0, 0.03, 0.12]))
        self.TIP = ("orb", self.ORB)
        self.fields(b)
        self.face(b)
        self.hair(b)
        self.armor(b)
        self.limbs(b)
        self.skirt(b)
        self.cloak(b)
        self.fire(b)

    def fields(self, b):  # always
        z = lambda v: v + b.up
        curl = [spiral(0.055, z(1.405), 0.034, 1.2, 210, -1), [(0.0, z(1.20)), (0.040, z(1.27)), (0.030, z(1.34)), (0.022, z(1.40))], [(0.012, z(1.22)), (0.075, z(1.30)), (0.120, z(1.41))]]
        rel, mark = lines(curl, 0.0085, 0.009)
        core = b.of("chest", "spine", k=0.05)
        region = field(lambda p: smax(p[:, 2] - z(1.535) - 0.30 * np.abs(p[:, 0]) * (p[:, 1] < 0), z(1.12) + 0.45 * np.abs(p[:, 0]) * (p[:, 1] < 0.02) - p[:, 2], 0.02))
        c = piece(core, 0.024, region, rim=0.018, height=0.010, relief=rel)
        self.over, self.corset = c.field, (c, mark)
        self.hips = b.of("pelvis", "spine", "thigh", k=0.08)

    # ---- head -----------------------------------------------------------------------------

    def face(self, b):
        c, s = b.at("head"), b.head_size
        q = lambda x, y, z: c + np.array([x, y, z]) * s
        h = b.head(brow=1.7, jaw=0.98, cheek=1.35, ears=1.0, nose=0.92)
        soot = field(lambda p: np.abs(p[:, 2] - (c[2] + 0.120 * s) - 0.10 * (np.abs(p[:, 0]) - 0.03)) - 0.017 - 0.006 * noise(p, 60))
        tears = union([chain([q(d * 0.034, -0.10, 0.112), q(d * 0.040, -0.09, 0.075), q(d * 0.038, -0.09, 0.045)], [0.008, 0.005, 0.001], n=3) for d in (1, -1)])
        lips = ell(q(0, -0.098, 0.048), np.array([0.026, 0.02, 0.012]) * s)
        self.add(h, SKIN, bone="head", res=0.0052, over=[(soot, "#23151a:skin", 0.92), (tears, "#23151a:skin", 0.9), (lips, "#5a1f26:skin", 0.9)])
        self.add(b.eyes(), "#ffd84a:glow:1.8", bone="head", res=0.005)
        self.add(b.of("neck", "chest", k=0.05).both(field(lambda p: 1.44 - p[:, 2])), SKIN, only=("neck", "chest"), res=0.010)
        # Diadem with two long horns that sweep back.
        ring = torus(q(0, 0.012, 0.172), 0.098 * s, 0.011, (10, 0, 0), squash=1.17)
        plate = prism([(0, 0.080), (0.030, 0.022), (0.048, 0.036), (0.040, -0.012), (0, -0.045), (-0.040, -0.012), (-0.048, 0.036), (-0.030, 0.022)], 0.030, 0.0, q(0, -0.106, 0.185), (-8, 0, 0), wedge=0.02)
        self.add(union([ring, plate], 0.01), "bronze", bone="head", res=0.006, over=[(ell(q(0, -0.13, 0.178), (0.012, 0.03, 0.019)), EMBER)])
        horn = []
        for d in (1, -1):
            horn.append(chain([q(d * 0.070, -0.055, 0.180), q(d * 0.125, -0.050, 0.225), q(d * 0.165, 0.005, 0.300), q(d * 0.150, 0.075, 0.385), q(d * 0.105, 0.115, 0.470)], [0.026, 0.027, 0.022, 0.014, 0.003], n=6)
                        .disp(lambda p: 0.0030 * np.sin(p[:, 2] * 190 + p[:, 1] * 120), 0.005))
        root = union([torus(q(d * 0.083, -0.054, 0.190), 0.028, 0.008, (0, d * 52, 0)) for d in (1, -1)])
        self.add(union(horn), OBSIDIAN, bone="head", res=0.0065)
        self.add(root, "bronze", bone="head", res=0.006)

    def hair(self, b):
        c, s = b.at("head"), b.head_size
        cap_ = ell(c + np.array([0, 0.026, 0.150]) * s, np.array([0.092, 0.110, 0.108]) * s).both(field(lambda p: (0.140 * s - (p[:, 2] - c[2])) - 1.05 * (p[:, 1] - c[1] + 0.040 * s)), 0.01)
        self.add(cap_.disp(lambda p: 0.006 * noise(p, 40), 0.01), "#f0a01c:gem:0.5", bone="ember", res=0.008)
        self.add(cap_.grow(-0.008), "#1a1416:skin", bone="head", res=0.010)
        rnd = np.random.RandomState(11)
        roots, tall = [], []
        for i in range(64):
            for _ in range(50):
                z, a = rnd.uniform(-0.35, 0.98), rnd.uniform(-math.pi, math.pi)
                r = math.sqrt(1 - z * z)
                d = np.array([math.sin(a) * r, math.cos(a) * r, z])
                if d[1] > -0.55 * max(0, z) - 0.05 and not (z < 0.25 and d[1] < 0.15):
                    break
            roots.append(c + np.array([0, 0.026, 0.150]) * s + d * np.array([0.082, 0.098, 0.098]) * s)
            tall.append(rnd.uniform(0.18, 0.37) + 0.16 * max(0, d[1]))
        st = tongues(roots, tall, up=(0, 0.95, 0.80), out=0.28, wave=0.12, n=7, seed=5, center=c + np.array([0, 0.02, 0.14]))
        rad = [np.array([0.018, 0.031, 0.028, 0.019, 0.010, 0.002]) * rnd.uniform(0.7, 1.25) for _ in range(64)]
        self.burn(st, rad, FLAME, bone="head", hold=(1, 0.8, 0.35, 0.12, 0.05, 0.02, 0.0), n=16, seg=6, weight=-0.22, air=1.3, shape=0.14, collide=True, over=SHADE)

    # ---- armour ---------------------------------------------------------------------------

    def armor(self, b):
        z = lambda v: v + b.up
        self.add(b.of("chest", "spine", "pelvis", "thigh", "arm", grow=0.010), "#2a2530:leather", res=0.013)
        c, mark = self.corset
        glow = cracks(10, 0.0036, 4, lambda p: step(noise(p, 6, 2), 0.05, 0.3) * step(p[:, 2], z(1.36), z(1.24)))
        self.add(c.field, OBSIDIAN, over=[(glow, EMBER, 0.85), (c.rim, "bronze"), (mark, "bronze")], only=("chest", "spine"), res=0.007)
        gorget = piece(b.of("neck", "chest", k=0.08), 0.026, field(lambda p: smax(z(1.560) - p[:, 2], p[:, 2] - z(1.640) - 0.25 * np.maximum(0, p[:, 1]), 0.01)), rim=0.012, height=0.008)
        self.add(gorget.field, OBSIDIAN, over=[(gorget.rim, "bronze")], bone="chest", res=0.008)
        belt = piece(self.hips, 0.036, between(z(1.105), z(1.165)), rim=0.010, height=0.006)
        self.add(belt.field, "leather_black", over=[(belt.rim, "bronze")], only=("pelvis", "spine"), res=0.008)
        buckle = prism([(0, z(1.215)), (0.055, z(1.160)), (0.040, z(1.095)), (0, z(1.050)), (-0.040, z(1.095)), (-0.055, z(1.160))], 0.05, 0.008, (0, -0.150, 0))
        self.add(buckle, "bronze", bone="pelvis", res=0.0065, over=[(ell((0, -0.178, z(1.138)), (0.024, 0.02, 0.032)), EMBER)])
        for s, size, spikes, plates in (("R", 1.10, 3, 4), ("L", 0.92, 0, 3)):
            f, edges = pauldron(b, s, size, plates=plates, spikes=spikes)
            self.add(f, OBSIDIAN, bone=f"arm{s}", over=[(cracks(9, 0.0042, 9, lambda p: step(noise(p, 7, 5), 0.05, 0.3)), EMBER, 0.85), (edges, "bronze")], res=0.008)

    def limbs(self, b):
        for s, k in (("L", 1), ("R", -1)):
            sh, el, wr = b.at(f"arm{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            hip, kn, an = b.at(f"thigh{s}"), b.at(f"shin{s}"), b.at(f"foot{s}")
            d = (el - sh) / np.linalg.norm(el - sh)
            t = lambda p, sh=sh, d=d: (p - sh.astype(F)) @ d.astype(F)
            up = b.of(f"arm{s}", grow=0.022).u(ball(el, 0.052), k=0.05).disp(lambda p, t=t: 0.008 * np.sin(t(p) * 85 + 4 * noise(p, 9)), 0.012)
            self.add(up, "team", only=(f"arm{s}", f"fore{s}"), res=0.0085)
            arm = b.arm_of(s)
            br = piece(arm, 0.022, along(el, wr, 0.10, 1.0, slant=0.40, toward=(k * 0.6, 0.6, 0.5)), rim=0.014, height=0.009)
            self.add(br.field, OBSIDIAN, over=[(cracks(11, 0.0038, 6, lambda p: step(noise(p, 8, 1), 0.05, 0.3)), EMBER, 0.85), (br.rim, "bronze")], bone=f"fore{s}", res=0.0075)
            fin = prism([(0, 0.02), (0.060, 0.055), (0.125, 0.150), (0.045, 0.115), (-0.01, 0.10)], 0.022, 0.0, wedge=0.02)
            w = (wr - el) / np.linalg.norm(wr - el)
            back = np.array([k * 0.55, 0.62, 0.56])
            back = back - w * (back @ w)
            back /= np.linalg.norm(back)
            m = np.eye(4)
            m[:3, :3] = np.stack([back, np.cross(-w, back), -w], 1)
            m[:3, 3] = el + w * 0.16 + back * 0.030
            self.add(fin, "bronze", bone=f"fore{s}", res=0.007, frame=m)
            # Hands burnt black, embers under the skin.
            hot = lambda p, wr=wr, w=w: step((p - wr.astype(F)) @ w.astype(F), 0.0, 0.09)
            self.add(b.hand(s, "claw", 1.0, 0.95, claws=0.020), "#33201f:skin", bone=f"hand{s}", res=0.006, over=[(cracks(24, 0.0028, 2, hot), "#ffc040:glow:1.6"), (lambda p, wr=wr, w=w: step((p - wr.astype(F)) @ w.astype(F), 0.165, 0.215), "#ffb63a:glow:1.2", 0.8)])
            # Boots: tall, plated.
            leg = b.leg_of(s)
            self.add(b.of(f"shin{s}", grow=0.014), "leather_black", bone=f"shin{s}", res=0.011)
            gr = piece(leg.u(cap(kn + np.array([0, -0.050, -0.03]), an + np.array([0, -0.035, 0.10]), 0.018, 0.012), k=0.045), 0.020, along(kn, an, -0.06, 0.90, slant=0.35), rim=0.015, height=0.009)
            self.add(gr.field, OBSIDIAN, over=[(gr.rim, "bronze")], bone=f"shin{s}", res=0.009)
            self.add(prism([(-0.05, 0), (0, 0.105), (0.05, 0), (0, -0.05)], 0.05, 0.0, kn + np.array([0, -0.070, 0.02]), (-12, 0, 0), wedge=0.03), "bronze", bone=f"shin{s}", res=0.008)
            boot = b.of(f"foot{s}", f"toe{s}", k=0.03).grow(0.015).both(field(lambda p: 0.002 - p[:, 2]), 0.008)
            self.add(boot, "leather_black", only=(f"foot{s}", f"toe{s}"), res=0.010, over=[(field(lambda p, an=an: p[:, 1] - an[1] + 0.135), "bronze")])

    # ---- cloth ----------------------------------------------------------------------------

    def skirt(self, b):
        g = robe(b, top=1.15, bottom=0.10, r0=0.018, flare=0.24, nu=13, nv=26)[:, ::-1]
        g = np.roll(g, 1, 1)
        # Charred robe, open over the legs.
        low = []
        for a, w, n, sd in ((28, 0.30, 1.02, 1), (-28, 0.30, 1.04, 2), (76, 0.27, 1.00, 3), (-76, 0.27, 0.98, 4), (118, 0.17, 0.92, 5), (-118, 0.17, 0.94, 6)):
            hem = ragged(0.30, 5, sd, 1.0, 0.05)
            low.append(self.drape(panel(g, a, w, n, off=0.012, nu=11, nv=5, taper=1.75), (1, 0.8, 0.25) + (0,) * 8, CHAR, inside="#2a1210:cloth", nu=64, nv=44, thick=0.014, hem=hem, only=("pelvis", "spine"),
                                  over=[(veins(sd), EMBER, 0.95), (lambda u, v, s, h=hem: step(h(v) - u, 0.03, 0.012), EMBER, 0.9)], pleats=pleats(2, 0.020, 0.1, sd), air=0.9, bend=0.6, iterations=5, seed=sd))
        # Tabard in team colour, front and back.
        for a, w, n, sd in ((180, 0.21, 0.88, 21), (0, 0.36, 0.95, 22)):
            hem = ragged(0.26, 5, sd, 1.0, 0.08)
            sun = lambda u, v, s, w=w: np.maximum(step(np.abs(np.hypot((v - 0.5) * w * 1.35, (u - 0.42) * 0.9) - 0.040), 0.013, 0.008),
                                                  step(np.hypot((v - 0.5) * w * 1.35, (u - 0.42) * 0.9), 0.095, 0.088) * step(np.hypot((v - 0.5) * w * 1.35, (u - 0.42) * 0.9), 0.052, 0.058)
                                                  * step(np.cos(8 * np.arctan2((v - 0.5) * w * 1.35, (u - 0.42) * 0.9)), 0.35, 0.65))
            trim = edging(None, 0.0, 0.055)
            d = self.drape(panel(g, a, w, n, off=0.055, nu=11, nv=5, taper=1.3), (1, 0.8, 0.3) + (0,) * 8, "team", inside="team_dark", nu=110, nv=48, thick=0.016, hem=hem, only=("pelvis", "spine"),
                           over=[(trim, "bronze"), (sun, "#ffd070:cloth"), *burnt(hem, sd)], pleats=pleats(2, 0.014, 0.2, sd), air=0.8, seed=sd)
            if a == 0:
                lay(d, low[:2], 0.05)

    def cloak(self, b):
        z0 = 1.625 + b.up + 0.005
        over = self.over.u(b.of("chest", "clav", "arm", "neck", k=0.05).grow(0.020), k=0.03)
        self.solid(over, "chest", 0.02)
        nu, nv = 13, 15
        c = np.zeros((nu, nv, 3))
        for i in range(nu):
            s = i / (nu - 1) * 1.12
            t = min(1, s / 0.2)
            low = max(0, s - 0.15)
            for j in range(nv):
                a = math.radians(74) * (1 - j / (nv - 1) * 2)
                c[i, j] = (math.sin(a) * (0.09 + 0.145 * t + 0.20 * low), 0.03 + math.cos(a) * (0.075 + 0.085 * t + 0.20 * low), z0 - 0.075 * t - low)
        c = hug(c, over, 0.025)
        hem = ragged(0.30, 13, 33)
        d = self.drape(c, (1, 1, 0.8, 0.3) + (0,) * 9, "team", inside="team_dark", nu=66, nv=96, hem=hem, pleats=pleats(6, 0.028, 0.15, 3), over=[(edging(None, 0.0, 0.03), "bronze"), *burnt(hem, 33, 0.15)],
                   only=("chest", "clav"), air=0.8, weight=1.0, bend=0.8, shape=0.035)
        d.cloth.__class__ = Cape

    # ---- fire -----------------------------------------------------------------------------

    def fire(self, b):
        for s in "LR":
            p = b.grip_point(s)
            t, f = b.hand_axes(s)
            n = np.cross(f, t) * (1 if s == "L" else -1)
            root = [p + (t * math.cos(a) + f * math.sin(a)) * 0.036 - n * 0.012 for a in np.arange(6) * math.pi / 3] + [p, p - n * 0.01]
            st = tongues(root, [0.17, 0.22, 0.15, 0.21, 0.16, 0.19, 0.30, 0.25], up=n, out=0.45, wave=0.04, n=6, seed=7 if s == "L" else 8)
            self.burn(st, [0.020, 0.032, 0.029, 0.018, 0.003], FLAME, bone=f"hand{s}", hold=(1, 0.6, 0.12, 0.03, 0, 0), weight=-1.1, air=1.4, over=SHADE)
        # The ball of fire that grows between the hands.
        c = np.array(self.ORB)
        core = ball(c, 0.085).disp(lambda p: 0.018 * noise(p, 18, 3, 2), 0.03)
        rnd = np.random.RandomState(2)
        spikes = []
        for i in range(20):
            y = 1 - 2 * (i + 0.5) / 20
            r, a = math.sqrt(1 - y * y), i * 2.399
            d = np.array([math.cos(a) * r, y, math.sin(a) * r])
            e = d + np.cross(d, (0.3, 0.8, 0.5)) * 0.7
            n = rnd.uniform(0.85, 1.25)
            spikes.append(chain([c + d * 0.060, c + d * 0.105 * n + e * 0.012, c + e / np.linalg.norm(e) * 0.175 * n], [0.030, 0.022, 0.002], n=3))
        ball_ = core.u(union(spikes, 0.012), k=0.02)
        self.add(ball_, "#ffa21c:glow:1.4", bone="orb", res=0.0075, over=[(lambda p: step(np.linalg.norm(p - c.astype(F), axis=1), 0.125, 0.085), "#fff3b0:glow:1.7")])

    # ---- movement -------------------------------------------------------------------------

    #: at rest: a fighter's stance, fire in both hands, the left one held out towards the enemy
    BASE = dict(handL=(0.36, -0.50, 1.36), aimL=(0.90, 0.10, 0.35), edgeL=(0.05, -1, 0.25), elbowL=(0.8, 0.4, -0.5),
                handR=(-0.50, -0.14, 1.12), aimR=(-0.90, 0.10, 0.20), edgeR=(-0.25, -1, 0.10), elbowR=(-0.9, 0.7, 0.0),
                hips=(2, 0, -20), spine=(0, 0, 4), chest=(-2, 0, 6), head=(-7, 0, 2), pelvis=(0, 0, -0.055), footL=(0.07, -0.20, 0), footR=(-0.10, 0.18, 0), yawL=(6,), yawR=(-46,), kneeR=(-0.6, -1, 0),
                orb_at=(0, 0, 0), swell=(0.01,), fire=(1.0,))

    def matrices(self, pose):
        return super().matrices(dict(pose, orb_size=max(0.01, pose["swell"][0]), ember_size=max(0.01, min(1.0, pose["fire"][0] * 1.6)) ** 0.5))

    def clips(self):
        B = self.BASE
        self.CELL_WAY = 0.74 / 0.58
        go = add(B, hips=(2, 0, 14), spine=(2, 0, -4), chest=(4, 0, -4), handL=(0.06, 0.14, -0.16), handR=(0.02, 0.02, 0.0), footL=(-0.05, 0.20, 0), footR=(0.08, -0.18, 0), yawR=(34,), kneeR=(0.35, 0, 0), pelvis=(0, 0, 0.02))

        def stand(p, t):
            return add(p, handL=(0.01 * wave(t, 0.2), 0, 0.02 * wave(t, 0.4)), handR=(0, 0.01 * wave(t, 0.7), 0.015 * wave(t, 0.8)), chest=(0, 0, 1.5 * wave(t)), fire=(0.06 * wave(t, 0.3),))

        def stride(f):
            return walk(go, f / 12, stride=0.74, lift=0.11, bounce=0.026, sway=0.024, lean=9, crouch=0.045, arms=0.13, duty=0.58, turn=13)

        attack = Track(B, [
            (2.2, dict(handL=(-0.06, -0.36, 1.22), aimL=(0.3, 0.2, 1), edgeL=(-1, -0.3, 0.1), handR=(-0.38, -0.12, 1.20), aimR=(0.0, 0.5, 1), edgeR=(0.4, -1, 0.0), chest=(4, 0, -26), spine=(4, 0, -10), hips=(-2, 0, -34),
                       pelvis=(-0.02, 0.10, -0.12), head=(0, 0, 34), footL=(0.07, -0.20, 0.04), orb_at=(-0.22, 0.20, -0.14), swell=(0.45,), fire=(1.1,))),
            (4.4, dict(handL=(-0.16, -0.26, 1.18), handR=(-0.44, 0.04, 1.20), chest=(2, 0, -38), spine=(2, 0, -14), hips=(-4, 0, -40), pelvis=(-0.02, 0.14, -0.15), head=(0, 0, 46), footL=(0.07, -0.34, 0.09), pitchL=(-10,),
                       orb_at=(-0.31, 0.32, -0.16), swell=(1.15,), fire=(1.3,))),
            (6.0, dict(handL=(0.13, -0.62, 1.58), aimL=(0.35, 0.3, 1), edgeL=(0.1, -0.5, 1), handR=(-0.12, -0.64, 1.56), aimR=(-0.35, 0.3, 1), edgeR=(-0.1, -0.5, 1), elbowL=(0.9, 0.2, -0.5), elbowR=(-0.9, 0.2, -0.3),
                       chest=(6, 0, 24), spine=(4, 0, 12), hips=(8, 0, 2), pelvis=(0, -0.20, -0.15), head=(-8, 0, -26), footL=(0.07, -0.50, 0), pitchL=(0,), pitchR=(30,), orb_at=(0.0, -0.40, 0.22), swell=(1.45,), fire=(1.7,))),
            (6.9, dict(orb_at=(0.0, -0.66, 0.22), swell=(0.01,))),
            (7.6, dict(handL=(0.24, -0.60, 1.56), handR=(-0.22, -0.62, 1.54), chest=(9, 0, 28), pelvis=(0, -0.23, -0.17), fire=(1.5,))),
            (9.6, dict(handL=(0.34, -0.54, 1.38), handR=(-0.36, -0.44, 1.26), chest=(6, 0, 12), spine=(3, 0, 6), pelvis=(0, -0.12, -0.10), footL=(0.07, -0.36, 0), pitchR=(14,), fire=(0.8,))),
        ], 12, lag=dict(head=0.3))
        die = Track(B, [
            (1.5, dict(chest=(-18, 4, 8), spine=(-8, 0, 0), head=(-26, 8, 0), pelvis=(0, 0.06, -0.06), handL=(0.50, -0.26, 1.46), handR=(-0.52, -0.22, 1.40), fire=(1.35,), turn=(0, 0, 0), root=(0, 0, 0))),
            (3.8, dict(pelvis=(0, 0.02, -0.50), hips=(4, 0, -6), chest=(16, 0, 4), spine=(12, 0, 0), head=(26, 0, 6), handL=(0.30, -0.34, 1.12), handR=(-0.30, -0.34, 1.10), footL=(0.02, 0.18, 0), footR=(-0.02, 0.26, 0), pitchL=(52,), pitchR=(52,),
                       yawR=(-12,), kneeR=(-0.3, -1, 0), fire=(0.75,))),
            (6.2, dict(pelvis=(0, 0.10, -0.66), hips=(30, 0, -4), spine=(26, 0, 0), chest=(26, 0, 0), head=(30, 0, 14), handL=(0.24, -0.52, 1.30), aimL=(0.8, 0.0, 0.6), edgeL=(0, -0.4, 1), handR=(-0.22, -0.56, 1.32), aimR=(-0.8, 0.0, 0.6), edgeR=(0, -0.4, 1), fire=(0.30,))),
            (8.6, dict(chest=(30, 0, 0), fire=(0.05,))),
        ], 10, end=False)
        return dict(
            idle=idle(B, extra=stand, wind=(0.45, 1.3, 0.15)),
            walk=Clip(12, 0.90, stride, loop=True, wind=(0.2, 1.7, 0.1)),
            attack=Clip(12, 0.70, attack, wind=lambda f: (0.3, 0.8 + 1.1 * math.exp(-((f - 6.5) / 1.6) ** 2), 0.3)),
            death=Clip(10, 1.3, die, views=("front",), wind=(0.1, 0.2, 0)),
        )

    def portrait(self):
        """Both hands open, a ball of fire between them, the hair a torch in the wind."""
        return dict(self.BASE, handL=(0.38, -0.42, 1.38), handR=(-0.40, -0.40, 1.22), aimR=(-0.80, 0.1, 0.5), edgeR=(0.35, -1, 0.35), edgeL=(-0.25, -1, 0.35), hips=(0, 0, -8), chest=(-4, 0, 2), head=(4, 0, 0), fire=(1.15,)), (1.7, 0.9, 0.5)
