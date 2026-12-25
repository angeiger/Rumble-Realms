# SPDX-License-Identifier: GPL-3.0-or-later
"""Musketeer: grim witch hunter with a wide hat over a masked face, heavy coat, shoulder cape in team colour and an overlong musket."""
import math

import numpy as np

from figures.assassin import leaf, skirt
from hero.armor import along, lines, piece
from hero.body import Body
from hero.cloth import pleats, torn
from hero.dress import cape, scalp, strip
from hero.figure import Clip, Figure, idle
from hero.motion import Track, walk
from hero.rig import frame, mat, put, unit
from hero.sdf import F, ball, box, cap, chain, cyl, ell, field, lathe, noise, prism, smax, step, torus, union

COAT = "#2f2621:leather"
CUFF = "#241d1a:leather"
STOCK = "#54351f:wood"
MUZZLE = 1.30


class Unit(Figure):
    HIT = 6
    COLLIDE_GROW = 0.046

    def build(self):
        b = self.body = self.rig = Body(muscle=0.96, shoulders=1.03, chest=1.02, waist=0.95, arms=1.0, legs=0.98, leg=1.02, hands=1.15)
        b.bone("hat", "head", b.at("head") + np.array([0, 0.0, 0.20]))
        self.caps = [(f"fore{t}", b.at(f"fore{t}"), b.at(f"hand{t}"), 0.088, 0.084) for t in "LR"]  # stiff gauntlets under the cape
        self.clothes(b)
        self.head(b)
        self.kit(b)
        self.musket()
        self.cloth(b)

    # ---- form -----------------------------------------------------------------------------

    def clothes(self, b):
        up = b.up
        self.add(b.of("chest", "spine", "pelvis", "thigh", "neck", grow=0.012), "charcoal", res=0.012)
        base = b.of("chest", "spine", "pelvis", k=0.06).u(b.of("arm", "fore").grow(-0.014), k=0.05)
        self.base = base.grow(0.034)
        front = field(lambda p: smax(np.where(p[:, 1] < 0.03, 0.012 + 0.050 * step(p[:, 2] - up, 1.36, 1.56) - np.abs(p[:, 0] - 0.028), -0.3), 1.13 + up - p[:, 2], 0.01))
        crease = lambda p: 0.007 * noise(p * np.array([1, 1, 2.4], F), 8, 4, 2)
        c = piece(base, 0.034, front, rim=0.018, height=0.010, relief=crease)
        self.add(c.field, COAT, over=[(c.rim, "bronze")], only=("chest", "spine", "arm", "fore"), res=0.009, edge=1.3)
        # Two rows of buttons.
        pts = []
        for z in (1.20, 1.28, 1.36, 1.44):
            for x in (-0.055, 0.105):
                p = np.array([[x, -0.30, z + up]], F)
                for _ in range(20):
                    p = p + np.array([[0, 1, 0]], F) * c.field(p)[:, None] * 0.8
                pts.append(p[0])
        self.add(union([ell(p, (0.015, 0.010, 0.015)) for p in pts]), "bronze", only=("chest", "spine"), res=0.007)
        for s, k in (("L", 1), ("R", -1)):
            hip, kn, an, el, wr = b.at(f"thigh{s}"), b.at(f"shin{s}"), b.at(f"foot{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            leg, arm = b.leg_of(s), b.arm_of(s)
            # Riding boots with a wide turned-down top; gauntlets with stiff cuffs.
            boot = piece(leg, 0.024, along(kn, an, -0.22, 1.06), rim=0.01, height=0.0, relief=lambda p, an=an: 0.006 * noise(p * np.array([1, 1, 2.2], F), 12, 5, 2) + 0.006 * step(np.abs(p[:, 2] - an[2] - 0.06), 0.022, 0.016))
            self.add(boot.field, "leather_black", only=(f"thigh{s}", f"shin{s}"), res=0.010, edge=1.4)
            top = piece(leg, 0.050, along(kn, an, -0.30, 0.16, slant=0.25), rim=0.016, height=0.008)
            self.add(top.field, CUFF, bone=f"shin{s}", res=0.009, edge=1.4, over=[(top.rim, "#42342b:leather")])
            foot = b.of(f"foot{s}", f"toe{s}", k=0.03).u(cap(an + (0, 0, 0.07), an + (0, 0.004, -0.03), 0.038, 0.040), k=0.03).grow(0.016).both(field(lambda p: 0.002 - p[:, 2]), 0.008)
            self.add(foot, "leather_black", only=(f"foot{s}", f"toe{s}"), res=0.010, edge=1.4)
            self.add(torus(an + np.array([0, -0.052, 0.045]), 0.024, 0.008, (75, 0, 0)), "silver", bone=f"foot{s}", res=0.007)
            f = unit(wr - el)
            flare = lambda p, el=el, wr=wr: 0.030 * step((p - el.astype(F)) @ unit(wr - el).astype(F) / np.linalg.norm(wr - el), 1.0, 0.50)
            cuff = piece(arm.disp(flare, 0.035), 0.026, along(el, wr, 0.48, 1.06), rim=0.016, height=0.008)
            self.add(cuff.field, CUFF, bone=f"fore{s}", res=0.009, edge=1.4, over=[(cuff.rim, "bronze")])
            self.add(b.hand(s, "grip", 1.04, 1.15), "leather_black", bone=f"hand{s}", res=0.0075, edge=1.4)

    def head(self, b):
        c, s = b.at("head"), b.head_size
        q = lambda x, y, z: c + np.array([x, y, z]) * s
        h = b.head(brow=1.4, jaw=1.08, cheek=1.15, nose=1.15, ears=0.9, gaunt=0.6)
        sock = union([ball(b.eye(t)[0], 0.024) for t in "LR"])
        scar, scars = lines([[(c[0] - 0.052 * s, c[2] + 0.165 * s), (c[0] - 0.030 * s, c[2] + 0.12 * s), (c[0] - 0.040 * s, c[2] + 0.075 * s)]], 0.005, 0.005, mirror=False)
        self.add(h.disp(lambda p: -scar(p), 0.005), "#dfb89a:skin", bone="head", res=0.0055, over=[(sock, "#5a3a30:skin", 0.6), (scars, "#e8bfa8:skin", 0.8)], wash=0.8)
        self.add(b.eyes(), "#ded8c8:gem", bone="head", over=[(union([ball(b.eye(t)[0] + (0, -0.016, 0), 0.0085) for t in "LR"]), "#e6f0c8:glow:1.6")], res=0.005)
        # Cloth over nose and mouth.
        cut = field(lambda p: smax(smax(p[:, 2] - c[2] - (0.093 - 0.25 * np.maximum(0, np.abs(p[:, 0]) - 0.02)) * s, c[2] - 0.055 * s - p[:, 2], 0.01), p[:, 1] - c[1] - 0.085, 0.01))
        wrap = h.u(cap(q(0, -0.075, 0.03), q(0, -0.112, 0.075), 0.02 * s, 0.012 * s), k=0.05).grow(0.010).disp(lambda p: 0.004 * np.sin(p[:, 2] * 150 + 30 * np.abs(p[:, 0])), 0.01)
        self.add(wrap.both(cut, 0.006), "#1f1d22:cloth", bone="head", res=0.0065, edge=1.6)
        # Dark hair, tied at the nape.
        strand = lambda p: 0.006 * noise(p * np.array([1, 0.4, 0.3], F), 60, 2)
        tail = chain([q(0, 0.110, 0.080), q(0, 0.135, 0.020), q(0, 0.130, -0.060)], [0.030, 0.026, 0.008], n=4)
        self.add(scalp(b, 0.011, 0.55).u(tail, k=0.03).disp(strand, 0.01), "#2a2422:hair", bone="head", res=0.0075)
        # Hat: tall dented crown, wide brim, turned up on the left, pulled down in front.
        o = q(0, 0.012, 0.192)
        R = 0.310 * s

        def bend(p):
            d = p - o.astype(F)
            r = np.hypot(d[:, 0], d[:, 1]) / R
            lift = 0.42 * np.clip(d[:, 0] / R, 0, 1) ** 2 * 0.62 + 0.13 * np.clip(-d[:, 1] / R, 0, 1) ** 2 - 0.10 * np.clip(-d[:, 0] / R, 0, 1) ** 2 - 0.10 * np.clip(d[:, 1] / R, 0, 1) ** 2
            w = 0.012 * np.sin(np.arctan2(d[:, 0], d[:, 1]) * 5 + 1) * np.clip(r, 0, 1) ** 2
            return p - np.stack([0 * r, np.minimum(0, d[:, 1]) * -0.16, (lift * R + w)], 1).astype(F)

        # The brim is thin; field values stay honest because the bend is gentle.
        brim = lathe([(0, -0.010), (R, -0.006), (R + 0.004, 0.004), (R, 0.012), (0, 0.012)], r=0.004).at(o).warp(bend, 0.10)
        crown = lathe([(0, 0.0), (0.116 * s, 0.0), (0.110 * s, 0.05), (0.098 * s, 0.115), (0.086 * s, 0.150), (0, 0.152)], r=0.012, squash=1.12).at(o)
        crown = crown.cut(ell(o + (0, -0.03, 0.190), (0.035, 0.13, 0.050)), 0.05).disp(lambda p: 0.005 * noise(p, 13, 6, 2), 0.01)
        hat = brim.u(crown, k=0.035).cut(ell(q(0, 0.010, 0.130), np.array([0.098, 0.118, 0.100]) * s), 0.008)
        rim = field(lambda p: R - 0.012 - np.hypot(p[:, 0] - o[0], (p[:, 1] - o[1]) * np.where(p[:, 1] < o[1], 1.16, 1.0)))
        band = field(lambda p: smax(np.abs(p[:, 2] - o[2] - 0.040) - 0.022, np.hypot(p[:, 0] - o[0], p[:, 1] - o[1]) - 0.165 * s, 0.0))
        self.add(hat, "#28211f:leather", bone="hat", res=0.0085, over=[(rim, "bronze"), (band, "team")], edge=1.5)
        self.add(torus(o + (-0.075, -0.112, 0.040), 0.024, 0.009, (90, 0, 34)), "silver", bone="hat", res=0.007)
        # Big plume: quill and barbs, swept back over the brim on the right side (the cameras' side).
        sp = [o + np.array(v) * s for v in ((-0.120, -0.055, 0.045), (-0.165, 0.030, 0.150), (-0.175, 0.150, 0.215), (-0.165, 0.285, 0.190), (-0.150, 0.390, 0.095), (-0.140, 0.440, -0.010))]
        from hero.sdf import curve

        pts = curve(sp, 5)
        t = np.linspace(0, 1, len(pts))
        wide = 0.100 * np.sin(math.pi * np.clip(t * 0.86 + 0.10, 0, 1)) ** 0.7
        barbs, rad = [], []
        for i in range(1, len(pts)):
            d = unit(pts[min(i + 1, len(pts) - 1)] - pts[i - 1])
            side = unit(np.cross(d, (1.0, 0.0, 0.0)))
            for g in (1, -1):
                for j in (0.0, 0.5):
                    p = pts[i] - (pts[i] - pts[i - 1]) * j
                    e = p + (side * g * 0.8 + d * 0.75) * wide[i] * s * 1.5
                    barbs.append([p, (p + e) / 2 + d * 0.004 - side * g * 0.004, e + (0, 0, -0.008), e + d * 0.03 * s + (0, 0, -0.022)])
        self.locks(np.array(barbs), [0.012, 0.014, 0.010, 0.002], "team", hold=(1, 1, 0.9, 0.75), n=7, seg=5, flat=0.6, bone="hat", collide=False, shape=0.35, weight=0.4, edge=1.3,
                   over=[(lambda u, v, sd: step(u, 0.55, 1.0), "team_light", 0.45)])
        self.add(chain(sp, [0.010, 0.008, 0.004], n=6), "team_light", bone="hat", res=0.007)
        # Turned-up collar.
        n = b.at("neck")
        ring = lathe([(0.108, -0.03), (0.128, -0.03), (0.158, 0.125), (0.150, 0.135), (0.138, 0.125)], r=0.005, squash=0.98).at(n + (0, -0.008, 0.02), (6, 0, 0))
        gap = field(lambda p: 0.045 + 0.5 * np.maximum(0, p[:, 2] - n[2] - 0.02) - np.abs(p[:, 0]) + 10 * np.maximum(0, p[:, 1] - n[1]))
        col = ring.both(gap, 0.012)
        self.add(col, COAT, bone="chest", res=0.008, edge=1.5, over=[(field(lambda p: n[2] + 0.128 - p[:, 2]), "bronze"), (field(lambda p: np.hypot(p[:, 0], p[:, 1] - n[1] + 0.008) - 0.130 - 0.19 * (p[:, 2] - n[2] - 0.02)), "team")])

    def kit(self, b):
        up = b.up
        hips = b.of("pelvis", "spine", "thigh", k=0.08)
        self.hips = hips
        # Sash with a belt over it.
        sash = piece(hips, 0.050, field(lambda p: np.abs(p[:, 2] - 1.135 - up + 0.10 * p[:, 0]) - 0.052), rim=0.01, height=0.0, relief=lambda p: 0.009 * np.sin((p[:, 2] + 0.10 * p[:, 0]) * 170 + 3 * noise(p, 7)))
        self.add(sash.field, "team", only=("pelvis", "spine"), res=0.009)
        belt = piece(hips, 0.064, field(lambda p: np.abs(p[:, 2] - 1.105 - up - 0.16 * p[:, 0]) - 0.022), rim=0.008, height=0.004)
        self.add(belt.field, "leather_black", only=("pelvis", "spine"), over=[(belt.rim, "bronze")], res=0.009)
        self.add(box((0.0, -0.182, 1.10 + up), (0.075, 0.022, 0.062), 0.008).cut(box((0.0, -0.190, 1.10 + up), (0.045, 0.05, 0.034), 0.004)), "bronze", bone="pelvis", res=0.007)
        # Bandolier with wooden charges, over the left shoulder.
        ch = b.of("chest", "spine", "clav", k=0.06)
        line = lambda p: ((p[:, 2] - up - 1.36) - 0.95 * p[:, 0]) / 1.38
        st = piece(ch, 0.050, field(lambda p: smax(np.abs(line(p)) - 0.026, 1.12 + up - p[:, 2], 0.01)), rim=0.008, height=0.004)
        self.add(st.field, "leather", only=("chest", "spine"), res=0.0085, edge=1.3)
        tubes, caps_ = [], []
        for x in np.linspace(-0.150, 0.125, 6):
            p = np.array([[x, -0.32, 1.36 + 0.95 * x + up]], F)
            for _ in range(24):
                p = p + np.array([[0, 1, 0]], F) * st.field(p)[:, None] * 0.8
            p = p[0] + (0, -0.012, 0)
            tubes.append(cyl(p + (0.0, -0.004, -0.060), p + (0, 0, 0.012), 0.0195, 0.006))
            caps_.append(cyl(p + (0, 0, 0.012), p + (0, 0.002, 0.034), 0.017, 0.006))
        self.add(union(tubes), "bone_dark", only=("chest", "spine"), res=0.0075)
        self.add(union(caps_), "bronze", only=("chest", "spine"), res=0.0075)
        # Pistol on the right front, dagger on the left.
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = frame((-0.42, -0.30, 0.86), (-0.6, -0.75, -0.5)), (-0.135, -0.200, 1.10 + up)
        grip = chain([(0.0, 0, 0.02), (0.012, 0, 0.09), (0.060, 0, 0.150)], [0.022, 0.024, 0.030], n=4)
        self.add(grip, STOCK, bone="pelvis", frame=m, res=0.008)
        self.add(cap((0, 0, 0.02), (0, 0, -0.17), 0.020, 0.018), "steel_dark", bone="pelvis", frame=m, res=0.008)
        self.add(union([ball((0.074, 0, 0.170), 0.032), chain([(-0.012, -0.026, 0.02), (-0.022, -0.030, 0.055), (-0.004, -0.030, 0.080)], [0.011, 0.012, 0.007], n=4), torus((0.045, 0, 0.035), 0.024, 0.006, (90, 0, 0))]), "bronze", bone="pelvis", frame=m, res=0.007)
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = frame((0.38, -0.25, 0.88), (0, -1, 0)), (0.165, -0.165, 1.10 + up)
        self.add(cap((0, 0, 0.02), (0, 0, 0.125), 0.018, 0.016), "leather_dark", bone="pelvis", frame=m, res=0.008)
        self.add(union([ball((0, 0, 0.140), 0.026), cap((-0.055, 0, 0.018), (0.055, 0, 0.018), 0.012)]), "silver", bone="pelvis", frame=m, res=0.007)
        self.add(leaf((0, 0, 0.02), (0, 0, -0.24), (0, 1, 0), 0.055, 0.030), "leather_black", bone="pelvis", frame=m, res=0.008, edge=1.5)

    def musket(self):
        """Grip at the wrist of the stock, muzzle up (+Z), trigger side +X; the lock on the right (-Y)."""
        stock = chain([(0.105, 0, -0.44), (0.070, 0, -0.30), (0.022, 0, -0.10), (0.0, 0, 0.0), (-0.012, 0, 0.12)], [0.050, 0.044, 0.030, 0.024, 0.032], n=5, k=0.01)
        butt = prism([(0.045, -0.46), (0.165, -0.44), (0.110, -0.24), (0.045, -0.10), (0.005, -0.12), (0.015, -0.30)], 0.062, 0.014)
        fore = chain([(-0.012, 0, 0.10), (-0.010, 0, 0.40), (-0.014, 0, 1.06)], [0.034, 0.030, 0.022], n=4)
        self.weapon(stock.u(butt, fore, k=0.03), STOCK, res=0.0085, edge=1.4)
        barrel = cap((-0.036, 0, 0.10), (-0.036, 0, MUZZLE - 0.02), 0.026, 0.022).u(lathe([(0.014, 0), (0.030, 0), (0.036, 0.05), (0.036, 0.065), (0.014, 0.065)], (-0.036, 0, MUZZLE - 0.05), r=0.003), k=0.02)
        bore = cap((-0.036, 0, MUZZLE - 0.10), (-0.036, 0, MUZZLE + 0.1), 0.014)
        self.weapon(barrel.cut(bore), "steel", tip=(-0.036, 0, MUZZLE + 0.04), res=0.0085, over=[(bore.grow(0.004), "black")], edge=1.3)
        bands = union([torus((-0.024, 0, z), 0.037, 0.011, squash=0.86) for z in (0.36, 0.40, 0.70, 0.74, 1.03)])
        plate = prism([(0.035, -0.475), (0.170, -0.455), (0.166, -0.425), (0.038, -0.445)], 0.070, 0.008)
        guard = chain([(0.018, 0, -0.045), (0.062, 0, -0.025), (0.066, 0, 0.045), (0.022, 0, 0.085)], [0.009, 0.010, 0.010, 0.009], n=5)
        scroll = prism([(0.055, -0.36), (0.115, -0.37), (0.085, -0.27), (0.045, -0.20), (0.035, -0.25)], 0.074, 0.008)
        self.weapon(union([bands, plate, guard, scroll]), "bronze", res=0.0078, edge=1.4)
        lock = box((-0.012, -0.034, 0.10), (0.050, 0.018, 0.150), 0.008)
        cock = chain([(-0.010, -0.044, 0.050), (-0.050, -0.044, 0.030), (-0.082, -0.044, 0.062), (-0.070, -0.044, 0.095)], [0.012, 0.013, 0.012, 0.008], n=4)
        pan = chain([(-0.030, -0.044, 0.125), (-0.075, -0.042, 0.140), (-0.088, -0.040, 0.120)], [0.012, 0.011, 0.006], n=4)
        self.weapon(union([lock, cock, pan], 0.006), "silver", res=0.0072, edge=1.4)
        self.weapon(cap((0.022, 0, 0.42), (0.022, 0, 1.16), 0.008), "steel_dark", res=0.008)
        m = self.rig.socket("R")
        rag = [[(0.01, d * 0.03, 0.72), (0.05, d * 0.05, 0.68), (0.09, d * 0.06, 0.58), (0.10, d * 0.06, 0.45)] for d in (1, -1)]
        self.locks(np.array(rag) @ m[:3, :3].T + m[:3, 3], [0.018, 0.028, 0.024, 0.005], "team", hold=(1, 0.6, 0, 0), n=14, seg=6, flat=0.3, bone="handR", air=1.2)

    def cloth(self, b):
        over = self.base.u(b.of("neck").grow(0.03), k=0.04)
        self.solid(self.base, "chest", 0.012)
        self.solid(self.hips.grow(0.03), "pelvis", 0.008)
        # Short shoulder cape that leaves the chest open.
        g = cape(b, over=over, length=0.54, wrap=146, wide=0.31, deep=0.22, flare=0.13, nu=9, nv=22, gap=0.020)[:, ::-1]
        trim = lambda u, v, s: np.maximum(step(np.abs(u - 0.90), 0.030, 0.022), step(np.abs(v - 0.5), 0.470, 0.480))
        self.drape(g, (1, 1, 0.9, 0.55, 0.22, 0.05, 0, 0, 0), "team", inside="team_dark", nu=44, nv=90, pleats=pleats(9, 0.018, 0.25, seed=2), hem=torn(0.10, 14, seed=4), over=[(trim, "bronze")],
                   only=("chest", "clav", "arm"), air=0.8, weight=1.1)
        # Long coat skirts, split behind and in front, lined in team colour.
        skin_ = self.hips.grow(0.034)
        hold = (1, 1, 0.45, 0.1) + (0,) * 8
        edge = lambda u, v, s: np.maximum(step(np.abs(v - 0.5), 0.465, 0.475), step(u, 0.965, 0.972))
        facing = {2: lambda u, v, s: step(v, 0.20, 0.17), 3: lambda u, v, s: step(v, 0.80, 0.83)}
        for i, (a0, a1, low) in enumerate(((5, -100, 0.20), (100, -5, 0.20), (160, 96, 0.28), (-96, -160, 0.28))):
            self.drape(skirt(b, a0, a1, top=1.13, bottom=low, over=skin_, r0=0.03, flare=0.24, nv=8 if i < 2 else 6, back=0.08), hold, COAT, inside="team", nu=42, nv=44 if i < 2 else 28,
                       pleats=pleats(2.6 if i < 2 else 1.4, 0.026, 0.12, seed=i), hem=torn(0.05, 5, seed=3 + i), over=([(facing[i], "team")] if i > 1 else []) + [(edge, "bronze")],
                       only=("pelvis", "spine"), air=0.8, weight=1.2, edge=1.3, seed=i)
        # Ends of the sash.
        for i, (a, ln) in enumerate(((-158, 0.52), (-146, 0.42))):
            self.drape(strip(b, 0.0, 0.10, 1.12, ln, angle=a, over=self.hips.grow(0.070), taper=1.3), (1, 0.7, 0.2) + (0,) * 6, "team", inside="team_dark", nu=30, nv=12, pleats=pleats(1.4, 0.012, 0.05, seed=i),
                       hem=torn(0.12, 5, seed=9 + i), only=("pelvis",), over=[(lambda u, v, s: step(np.abs(u - 0.86), 0.03, 0.022), "bronze")])

    # ---- movement -------------------------------------------------------------------------

    #: musket ready across the body, muzzle high to his left
    BASE = dict(pelvis=(0, 0.01, -0.04), hips=(0, 0, -16), spine=(0, 0, -2), chest=(1, 0, -2), head=(-9, 0, 18),
                handR=(-0.20, -0.29, 1.10), aimR=(0.60, -0.20, 0.77), edgeR=(0.55, -0.55, -0.62), elbowR=(-1, 0.4, -0.2), handL=(0.0, 0, 0.44), aimL=(0, 0, 1), handLspace=(2,), elbowL=(1, 0.1, -0.5),
                footL=(0.06, -0.18, 0), footR=(-0.07, 0.12, 0), yawL=(14,), yawR=(-46,), hatfly=(0,), hatpos=(0, 0, 0), hatturn=(0, 0, 0))

    def matrices(self, pose):
        """The hat can fly off: `hatfly` 0..1 leads from the head to the place `hatpos` (figure) with the turn `hatturn`."""
        m = super().matrices(pose)
        k = float(np.ravel(pose.get("hatfly", (0,)))[0])
        if k > 0:
            from hero.sdf import rot

            i = self.rig.order.index("hat")
            p0 = self.rig.at("hat")
            at = put(m[i], p0) * (1 - k) + np.asarray(pose["hatpos"], float) * k
            r = rot(*pose["hatturn"]).astype(float)
            m[i] = mat(r, at - r @ p0)
        return m

    def clips(self):
        B = self.BASE
        march = {**B, "hips": (0, 0, -6), "chest": (1, 0, -2), "head": (-9, 0, 8), "footL": (0.02, 0, 0), "footR": (-0.02, 0, 0), "yawL": (8,), "yawR": (-12,)}
        self.CELL_WAY = 0.66 / 0.58
        return dict(
            idle=idle(B, wind=(0.2, 1.9, 0.12)),
            walk=Clip(12, 0.80, lambda f: walk(march, f / 12, stride=0.66, lift=0.11, bounce=0.024, lean=8, crouch=0.045, arms=0.025, duty=0.58, turn=9), loop=True, wind=(0.2, 1.8, 0)),
            attack=Clip(12, 0.70, self.shot(), wind=(0.2, 1.9, 0.12)),
            death=Clip(10, 1.25, self.fall(), views=("front",), wind=(0, 0.2, 0)),
        )

    def shot(self):
        """Aims calmly; the recoil goes through the whole body."""
        aim = dict(handR=(-0.05, -0.42, 1.57), aimR=(0.62, -0.78, 0.0), edgeR=(0, 0, -1), elbowR=(-1, 0.15, -0.15), handL=(0.03, 0, 0.30), elbowL=(0.5, 0.1, -1), hips=(2, 0, -26), spine=(4, 0, -4), chest=(6, 0, -14),
                   head=(4, 14, 36), pelvis=(0, -0.05, -0.08), footL=(0.05, -0.30, 0))
        return Track(self.BASE, [
            (2.4, aim),
            (5.4, {**aim, "aimR": (0.62, -0.78, -0.01), "chest": (7, 0, -14)}),
            (6.0, dict(handR=(-0.08, -0.35, 1.60), aimR=(0.60, -0.77, 0.14), chest=(-1, 0, -18), spine=(0, 0, -6), pelvis=(0, 0.02, -0.08), head=(0, 10, 40))),
            (6.9, dict(handR=(-0.13, -0.31, 1.60), aimR=(0.54, -0.68, 0.46), chest=(-14, -4, -26), spine=(-8, 0, -10), hips=(-4, 0, -32), pelvis=(0, 0.12, -0.11), head=(-10, 6, 52), pitchL=(-14,), footR=(-0.07, 0.17, 0))),
            (8.4, dict(handR=(-0.15, -0.30, 1.46), aimR=(0.52, -0.58, 0.58), handL=(0.02, 0, 0.34), chest=(-4, 0, -14), spine=(-2, 0, -6), pelvis=(0, 0.07, -0.08), head=(-6, 2, 34), pitchL=(0,), edgeR=(0.3, -0.4, -0.9))),
        ], 12, lag=dict(head=0.25))

    def fall(self):
        """Thrown backwards; the hat sails off and lands beside him."""
        return Track(self.BASE, [
            (0.6, dict(hatfly=(0,), hatpos=(-0.1, 0.1, 1.95), hatturn=(0, 0, 0))),
            (1.6, dict(chest=(-22, 8, -14), spine=(-12, 0, 0), head=(-26, 8, 0), pelvis=(0, 0.10, -0.06), handR=(-0.34, -0.26, 1.24), aimR=(0.2, -0.4, 0.9), footL=(0.06, -0.26, 0.08), turn=(0, 0, 0), root=(0, 0, 0),
                       hatfly=(1,), hatpos=(-0.16, 0.10, 2.16), hatturn=(-40, 20, 30))),
            (3.6, dict(turn=(-34, 0, 22), root=(0.22, -0.20, 0.04), pelvis=(0, 0.10, -0.22), hatpos=(-0.50, -0.05, 1.70), hatturn=(-80, 60, 110), footL=(0.06, -0.34, 0.10))),
            (5.4, dict(turn=(-80, 0, 56), root=(0.62, -0.40, 0.16), chest=(-2, 0, -6), spine=(0, 0, 0), hips=(0, 0, -4), head=(14, 0, -24), pelvis=(0, 0.04, -0.12), handR=(-0.32, -0.24, 1.20), aimR=(0.62, -0.10, 0.78), footL=(0.08, -0.14, 0.10),
                       footR=(-0.08, 0.02, 0.02), hatpos=(-0.48, -0.55, 0.80), hatturn=(-20, 30, 190))),
            (7.6, dict(turn=(-86, 0, 58), root=(0.62, -0.40, 0.13), hatpos=(-0.42, -0.78, 0.07), hatturn=(6, 4, 240))),
        ], 10, end=False)

    PORTRAIT = dict(yaw=26, frame=1.95, ground=(0.5, 1.20))

    def portrait(self):
        return dict(self.BASE, head=(-4, 0, 8), aimR=(0.52, -0.15, 0.84)), (1.5, 1.6, 0.3)
