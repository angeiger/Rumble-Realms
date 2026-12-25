# SPDX-License-Identifier: GPL-3.0-or-later
"""Knight: grim veteran in engraved plate, hood and long cape in team colour, two-handed longsword."""
import numpy as np

from hero.armor import along, between, blade, fuller, lames, lines, piece, spaulder, spiral
from hero.body import Body
from hero.cloth import pleats
from hero.dress import CAPE_HOLD, Hood, cape
from hero.figure import Clip, Figure, idle
from hero.motion import Track, add, walk
from hero.sdf import S, ball, box, cap, chain, cyl, ell, field, noise, smax, step, torus, union


class Unit(Figure):
    HIT = 6
    COLLIDE_GROW = 0.035
    PORTRAIT = dict(frame=1.62, ground=(0.5, 1.345))

    def build(self):
        b = self.body = self.rig = Body(shoulders=1.07, chest=1.06, waist=1.02, arms=1.05, legs=1.02)
        self.plate(b)
        self.limbs(b)
        self.face(b)
        self.sword()
        self.cape(b)

    # ---- armour ---------------------------------------------------------------------------

    def plate(self, b):
        # Arming clothes under everything.
        self.add(b.of("chest", "spine", "pelvis", "arm", "fore", "thigh", "neck", grow=0.012), "charcoal", res=0.014)
        # Breastplate with a ridge, a point at the waist and scrolls.
        scroll = [spiral(0.085, 1.47, 0.045, 1.3, 200, -1), [(0.03, 1.40), (0.06, 1.355), (0.105, 1.345), (0.135, 1.38)],
                  [(0.0, 1.30), (0.035, 1.34), (0.03, 1.40), (0.05, 1.45)]]
        rel, mark = lines(scroll, 0.011, 0.008)
        region = field(lambda p: smax(p[:, 2] - 1.555 - 0.25 * np.abs(p[:, 0]) * (p[:, 1] < 0), 1.20 + 0.5 * np.abs(p[:, 0]) * (p[:, 1] < 0.02) - p[:, 2], 0.02))
        core = b.of("chest", "spine", k=0.06).u(cap((0, -0.10, 1.50), (0, -0.112, 1.26), 0.022), k=0.07)
        c = piece(core, 0.030, region, rim=0.022, height=0.010, relief=rel)
        self.add(c.field, "steel", over=[(c.rim, "gold"), (mark, "gold")], only=("chest", "spine"), res=0.007)
        self.over = c.field
        # Gorget.
        g = piece(b.of("neck", "chest", k=0.08), 0.034, field(lambda p: smax(1.535 - p[:, 2], p[:, 2] - 1.665, 0.01)), rim=0.014, height=0.008)
        self.add(g.field, "steel_dark", over=[(g.rim, "gold")], bone="chest")
        # Faulds: bands around the hips, open in front for the tabard.
        waist = b.of("pelvis", "spine", "thigh", k=0.08).u(ell((0, 0.0, 0.94), (0.19, 0.155, 0.13)), k=0.05)
        self.waist = waist
        band = lames(1.17, 0.90, 4)
        sk = piece(waist, 0.030, field(lambda p: smax(p[:, 2] - 1.19, 0.90 + 0.6 * np.maximum(0, 0.09 - np.abs(p[:, 0])) * (p[:, 1] < 0) - p[:, 2], 0.01)),
                   rim=0.012, height=0.006, relief=lambda p: 0.016 * band(p))
        self.add(sk.field, "steel", over=[(sk.rim, "gold")], only=("pelvis", "thigh"), soft=0.06)
        # Belt with a big buckle and the tabard below it.
        belt = piece(waist, 0.046, between(1.135, 1.185), rim=0.008, height=0.004)
        self.add(belt.field, "leather_dark", over=[(belt.rim, "gold")], only=("pelvis", "spine"))
        self.add(prism_shield((0, -0.178, 1.16)), "gold", bone="pelvis", res=0.007, over=[(ball((0, -0.21, 1.165), 0.022), "team_light:gem")])

    def limbs(self, b):
        for s, k in (("L", 1), ("R", -1)):
            sh, el, wr = b.at(f"arm{s}"), b.at(f"fore{s}"), b.at(f"hand{s}")
            hip, kn, an = b.at(f"thigh{s}"), b.at(f"shin{s}"), b.at(f"foot{s}")
            f, edges = spaulder(b, s, 1.06, plates=3)
            self.add(f, "steel", bone=f"arm{s}", over=[(edges, "gold")], res=0.008)
            # Upper arm, elbow, forearm.
            arm = b.arm_of(s)
            up = piece(arm, 0.017, along(sh, el, 0.42, 0.86), rim=0.012, height=0.005)
            self.add(up.field, "steel_dark", over=[(up.rim, "steel")], bone=f"arm{s}")
            cop = ell(el + np.array([k * 0.012, 0.020, 0.0]), (0.056, 0.060, 0.056)).u(ell(el + np.array([k * 0.025, 0.030, 0.012]), (0.050, 0.020, 0.062), (0, k * 40, 0)), k=0.02)
            self.add(cop, "steel", bone=f"fore{s}", over=[(ball(el + np.array([k * 0.03, 0.055, 0.01]), 0.022), "gold")], res=0.009)
            rl = lines([spiral(0.0, 0.0, 0.02)], 0.006, 0.005)
            fa = piece(arm, 0.021, along(el, wr, 0.24, 1.02, slant=0.25, toward=(k * 0.6, 0.6, 0.5)), rim=0.015, height=0.008,
                       relief=lambda p, el=el, wr=wr: 0.007 * ridge(p, el, wr, (0.30, 0.5, 0.75)))
            self.add(fa.field, "steel", over=[(fa.rim, "gold")], bone=f"fore{s}", res=0.009)
            self.add(b.hand(s, "grip", 1.08, 1.25).disp(lambda p: 0.003 * step(noise(p, 60), 0.0, 0.3)), "steel_dark", bone=f"hand{s}", res=0.0075)
            # Legs: cuisse, knee with a wing, greave with a ridge, sabaton.
            leg = b.leg_of(s)
            cu = piece(leg, 0.020, along(hip, kn, 0.26, 0.86, slant=-0.3), rim=0.016, height=0.008)
            self.add(cu.field, "steel", over=[(cu.rim, "gold")], bone=f"thigh{s}")
            knee = ell(kn + np.array([0, -0.022, 0.004]), (0.066, 0.060, 0.072)).u(prism_leaf(kn + np.array([k * 0.055, 0.0, 0.0]), k), k=0.02)
            self.add(knee, "steel", bone=f"shin{s}", over=[(torus(kn + np.array([0, -0.066, 0.004]), 0.036, 0.010, (90, 0, 0)), "gold")], res=0.009)
            shin = leg.u(cap(kn + np.array([0, -0.045, -0.06]), an + np.array([0, -0.035, 0.10]), 0.018, 0.014), k=0.045)
            gr = piece(shin, 0.021, along(kn, an, 0.12, 0.98, slant=0.22), rim=0.016, height=0.008,
                       relief=lambda p, kn=kn, an=an: 0.006 * ridge(p, kn, an, (0.42, 0.62)))
            self.add(gr.field, "steel", over=[(gr.rim, "gold")], bone=f"shin{s}")
            band = lames(-0.02, 0.0, 3)
            boot = b.of(f"foot{s}", f"toe{s}", k=0.03).grow(0.017).disp(lambda p: 0.007 * (0.5 + 0.5 * np.sin(p[:, 1] * 130)) * (p[:, 1] < 0.0), 0.02)
            self.add(boot.both(field(lambda p: 0.002 - p[:, 2]), 0.008), "steel_dark", only=(f"foot{s}", f"toe{s}"), res=0.010)

    def face(self, b):
        h = b.head(brow=1.2, jaw=1.12, cheek=1.1, ears=0)
        c = b.at("head")
        beard = field(lambda p: smax(smax(p[:, 2] - (c[2] + 0.062 + 0.35 * np.maximum(0, np.abs(p[:, 0]) - 0.03)), p[:, 1] - c[1] + 0.0, 0.01),
                                     0.012 - np.abs(p[:, 2] - c[2] - 0.048) - 0.6 * np.maximum(0, np.abs(p[:, 0]) - 0.016), 0.004))
        bearded = h.disp(lambda p: 0.007 * (beard(p) < 0) * (1 + noise(p, 90)), 0.02)
        sock = union([ball(b.eye(s)[0], 0.027) for s in "LR"])
        self.add(bearded, "skin", bone="head", res=0.0055, over=[(beard, "#3a2a20:hair"), (sock, "#6a4434:skin", 0.7)])
        self.add(b.eyes(), "#cfc6b8:gem", bone="head", over=b.eye_paint("#9cc8e8"), res=0.005)
        # Deep hood with a mantle that lies over the shoulder plates.
        h = Hood(b, size=0.95, peak=0.035, depth=0.022, width=0.088, mantle=0.55, over=self.over)
        self.add(h.field, "team", res=0.008, over=[(h.rim, "gold"), (h.inside, "team_dark")], weights=h.weights)

    def sword(self):
        L = 1.12
        bl = blade(L, 0.135, tip=0.15, base=0.13, thick=0.040, taper=0.74)
        self.weapon(bl.cut(fuller(0.66, 0.030, 0.16, thick=0.04), 0.004), "silver", tip=(0, 0, 0.13 + L), res=0.009)
        guard = chain([(-0.185, 0, 0.055), (-0.13, 0, 0.115), (0, 0, 0.125), (0.13, 0, 0.115), (0.185, 0, 0.055)], [0.016, 0.022, 0.030, 0.022, 0.016], n=5, k=0.01)
        guard = guard.u(ell((0, 0, 0.125), (0.045, 0.034, 0.040)), k=0.02)
        self.weapon(guard, "gold", res=0.008, over=[(ball((0, -0.032, 0.125), 0.018), "team_light:gem"), (ball((0, 0.032, 0.125), 0.018), "team_light:gem")])
        self.weapon(cap((0, 0, -0.20), (0, 0, 0.11), 0.020).disp(lambda p: 0.004 * np.sin(p[:, 2] * 190 + 6 * np.arctan2(p[:, 1], p[:, 0])), 0.01), "leather_dark", res=0.007)
        self.weapon(ball((0, 0, -0.235), 0.040).u(cyl((0, -0.036, -0.235), (0, 0.036, -0.235), 0.026), k=0.01), "gold", res=0.007)

    def cape(self, b):
        border = lambda u, v, s: np.maximum(step(u, 0.945, 0.955), np.maximum(step(v, 0.035, 0.028), step(v, 0.965, 0.972)))
        over = self.over.u(b.trunk.grow(0.03), k=0.03)
        self.solid(self.over.u(b.of("chest", "clav").grow(0.03), k=0.03), "chest", 0.022)
        self.solid(self.waist.grow(0.045), "pelvis", 0.012)
        self.drape(cape(b, over=over, length=1.32), CAPE_HOLD, "team", inside="team_dark", nu=60, nv=72,
                   pleats=pleats(6, 0.036, 0.14), over=[(border, "gold")], only=("chest", "clav", "arm"), air=0.7)

    # ---- movement -------------------------------------------------------------------------

    #: at rest: tall and broad, both hands on the hilt, the blade upright beside the shoulder
    BASE = dict(handR=(-0.21, -0.27, 1.16), aimR=(-0.42, -0.12, 0.90), handL=(0, 0, -0.125), aimL=(0, 0, 1), handLspace=(2,),
                elbowR=(-0.9, 0.4, -0.4), elbowL=(0.8, 0.3, -0.5), edgeR=(0.64, 0.0, 0.38), footL=(0.09, -0.15, 0), footR=(-0.07, 0.12, 0), yawL=(16,), yawR=(-36,),
                pelvis=(0, 0, -0.030), hips=(0, 0, -12), spine=(-2, 0, 0), chest=(-3, 0, 6), head=(5, 0, 12))

    def clips(self):
        B = self.BASE
        carry = {**B, "handR": (-0.19, -0.26, 1.10), "aimR": (-0.55, 0.05, 0.83)}
        self.CELL_WAY = 0.60 / 0.62
        return dict(
            idle=idle(B, wind=(0.55, 1.5, 0.1)),
            walk=Clip(12, 0.95, lambda f: walk(carry, f / 12, stride=0.60, lift=0.10, bounce=0.024, lean=8, crouch=0.045, arms=0.03, duty=0.62, turn=10),
                      loop=True, wind=(0.2, 1.6, 0)),
            attack=Clip(12, 0.70, Track(B, [
                (2.6, dict(handR=(-0.24, -0.02, 1.66), aimR=(-0.25, 0.80, 0.55), chest=(-10, -6, -34), spine=(-6, 0, -14), hips=(-4, 0, -20),
                           pelvis=(0, 0.05, -0.03), head=(8, 0, 34), footL=(0.05, -0.18, 0.05), pitchL=(-8,), elbowR=(-0.9, 0.1, 0.4), elbowL=(0.5, -0.6, 0.4))),
                (4.3, dict(handR=(-0.24, 0.0, 1.72), aimR=(-0.20, 0.92, 0.35), chest=(-13, -6, -40), pelvis=(0, 0.03, -0.03), footL=(0.05, -0.30, 0.09))),
                (6.0, dict(handR=(0.02, -0.52, 1.27), aimR=(0.10, -0.95, 0.12), chest=(20, 4, 22), spine=(12, 0, 10), hips=(10, 0, 8), pelvis=(0, -0.16, -0.12),
                           head=(-14, 0, -14), footL=(0.05, -0.42, 0), pitchL=(0,), pitchR=(26,), elbowR=(-0.8, 0.6, -0.2), elbowL=(0.8, 0.3, -0.2))),
                (7.4, dict(handR=(0.16, -0.36, 0.95), aimR=(0.86, -0.42, -0.34), chest=(28, 4, 34), spine=(16, 0, 14), pelvis=(0, -0.18, -0.15), head=(-20, 0, -22))),
                (9.4, dict(handR=(0.14, -0.33, 0.95), aimR=(0.90, -0.34, -0.10), chest=(20, 2, 26), pelvis=(0, -0.13, -0.10), pitchR=(18,), footL=(0.05, -0.36, 0))),
            ], 12, lag=dict(head=0.3))),
            death=Clip(10, 1.5, Track(B, [
                (1.5, dict(chest=(-16, 6, 14), head=(-22, 8, 0), pelvis=(0, 0.06, -0.05), handR=(-0.32, -0.20, 1.20), aimR=(-0.6, -0.2, 0.7), handL=(0.40, -0.18, 1.10),
                           handLspace=(0,), footR=(-0.05, 0.22, 0))),
                (3.6, dict(pelvis=(0, 0.10, -0.42), hips=(8, 0, -8), chest=(22, 0, 10), head=(26, 0, 0), handR=(-0.36, -0.28, 0.98), aimR=(-0.75, -0.6, 0.1),
                           handL=(0.34, -0.26, 0.90), pitchR=(48,), pitchL=(20,), kneeL=(0.15, -1, 0), turn=(0, 0, 0), root=(0, 0, 0))),
                (5.4, dict(turn=(66, 0, 10), root=(0, 0.10, 0.10), chest=(8, 0, 6), head=(-8, 0, 30), handR=(-0.40, -0.10, 1.42), aimR=(-0.9, -0.1, 0.4), handL=(0.36, -0.10, 1.40))),
                (6.6, dict(turn=(82, 0, 12), root=(0, 0.12, 0.06), pelvis=(0, 0.04, -0.20), chest=(2, 0, 4), hips=(2, 0, 0))),
            ], 10, end=False), views=("front",), wind=(0, 0.1, 0)),
        )

    def portrait(self):
        """Hands on the pommel of the sword that stands before the figure."""
        return dict(self.BASE, handR=(-0.03, -0.30, 1.22), aimR=(0.0, 0.05, -1), edgeR=(1, 0.2, 0), handL=(0.03, -0.32, 1.30), handLspace=(0,), aimL=(0.1, 0.05, -1),
                    head=(6, 0, 16), chest=(-2, 0, -4), hips=(0, 0, -10)), (1.9, 1.3, 0.3)


def ridge(p, a, b, at):
    """Raised rings around a limb at the shares `at` of its length."""
    a, b = a.astype(np.float32), b.astype(np.float32)
    n = np.linalg.norm(b - a)
    t = (p - a) @ (b - a) / n / n
    return np.max([step(np.abs(t - x), 0.05, 0.025) for x in at], 0)


def prism_shield(c):
    from hero.sdf import prism
    return prism([(-0.045, 0.035), (0, 0.05), (0.045, 0.035), (0.038, -0.02), (0, -0.055), (-0.038, -0.02)], 0.03, 0.008, c)


def prism_leaf(c, k):
    from hero.sdf import prism
    return prism([(-0.05, 0), (0, 0.055), (0.05, 0), (0, -0.055)], 0.016, 0.006, c, (0, 0, 90))
