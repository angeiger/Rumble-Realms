# SPDX-License-Identifier: GPL-3.0-or-later
"""The shared body of all two-legged figures: joints, feet, hands, eyes and the basic clips.

Numbers are in figure units (a figure is about 2 high) and always for a figure looking at -Y.
"""
import math

from . import geo
from .curves import K, bump, wave


class Biped:
    """Measures and basic movements. A figure builds its own look on the joints
    root > body (hips) > head, handL, handR and root > footL, footR."""

    hip = 0.42          #: height of the hips
    neck = 0.56         #: neck above the hips
    shoulder = (0.33, 0.0, 0.42)
    hand = (0.50, -0.16, 0.12)   #: rest of the left hand (body space); the right one mirrored
    stance = 0.19       #: half the distance between the feet
    stride = 0.62       #: ground covered by a foot while it stands
    lift = 0.16         #: how high a foot is raised
    bob = 0.05
    lean = 6            #: forward lean while walking
    swing = 0.24        #: arm swing
    leg = 0.10
    arm = 0.085

    def joints(self, d):
        d.joint("body", "root", (0, 0, self.hip))
        d.joint("head", "body", (0, 0, self.neck))
        d.joint("eyes", "head", (0, 0, 0))
        x, y, z = self.hand
        d.joint("handL", "body", (x, y, z))
        d.joint("handR", "body", (-x, y, z))
        d.joint("footL", "root", (self.stance, 0, 0))
        d.joint("footR", "root", (-self.stance, 0, 0))

    def feet(self, d, mat, size=(0.15, 0.22, 0.12), sole=None):
        rx, ry, rz = size
        for s in "LR":
            shoe = geo.merge([geo.ball(rx, ry, rz, (0, -0.06, rz * 0.85)),
                              geo.ball(rx * 0.86, rx * 0.86, rz * 1.15, (0, 0.05, rz * 1.15))], 0.03, 5)
            for v in shoe.vertices:
                v.co.z = max(0.0, v.co.z)
            d.part(f"foot{s}", shoe, mat)
            if sole:
                d.part(f"foot{s}", geo.ball(rx * 1.04, ry * 1.04, rz * 0.35, (0, -0.05, rz * 0.3)), sole)

    def legs(self, d, mat, r=None, spread=0.13):
        r = r or self.leg
        for s, k in (("L", 1), ("R", -1)):
            d.limb("body", f"foot{s}", [r * 1.25, r, r * 0.95], mat, (k * spread, 0, 0.02), (0, 0.03, 0.14),
                   bend=(k * 0.03, -0.05, 0))

    def arms(self, d, mat, r=None, cuff=None):
        r = r or self.arm
        sx, sy, sz = self.shoulder
        for s, k in (("L", 1), ("R", -1)):
            d.limb("body", f"hand{s}", [r * 1.2, r * 1.05, r], mat, (k * sx, sy, sz), (0, 0, 0),
                   bend=(k * 0.10, 0.06, -0.06), space="body")

    def hands(self, d, mat, r=0.145, thumb=True):
        for s, k in (("L", 1), ("R", -1)):
            m = [geo.ball(r, r * 0.95, r, (0, 0, 0))]
            if thumb:
                m.append(geo.ball(r * 0.42, r * 0.42, r * 0.6, (-k * r * 0.55, -r * 0.75, r * 0.4), (30, 0, 0)))
            d.part(f"hand{s}", geo.merge(m, 0.025, 4), mat)

    # ---- basic clips ------------------------------------------------------------------

    def foot_path(self, u):
        """Place (y, z) and pitch of a foot at `u` of its cycle; on the ground in the first half."""
        u %= 1
        S = self.stride
        if u < 0.5:
            f = u / 0.5
            return -S / 2 + S * f, 0.0, K(f, (0, -14), (0.2, 0), (0.75, 0), (1, 16))
        f = (u - 0.5) / 0.5
        e = f * f * (3 - 2 * f)
        return S / 2 - S * e, self.lift * math.sin(math.pi * f) ** 0.8, K(f, (0, 30), (0.45, 14), (1, -14))

    def walk(self, d, t, arms=(1, 1)):
        """Walking on the spot; the ground moves by 2 * stride per loop."""
        for s, ph in (("L", 0.0), ("R", 0.5)):
            y, z, pitch = self.foot_path(t + ph)
            getattr(d, f"foot{s}").move(0, y + 0.02, z).turn(pitch)
        # Lowest when both feet touch the ground, highest in passing.
        up = -math.cos(2 * math.tau * t + 0.5)
        d.body.move(math.sin(math.tau * t + 0.6) * 0.035, 0, self.bob * up).turn(
            self.lean, 3.5 * wave(t, 0.1), 9 * math.cos(math.tau * t))
        d.body.squash(1 + 0.035 * up)
        d.head.turn(-self.lean * 0.7 + 3 * -math.cos(2 * math.tau * t - 0.5), -4 * wave(t, 0.05),
                    -7 * math.cos(math.tau * t))
        a = math.cos(math.tau * t)
        d.handL.move(0, self.swing * a * arms[0], 0.05 * abs(a) * arms[0])
        d.handR.move(0, -self.swing * a * arms[1], 0.05 * abs(a) * arms[1])

    def idle(self, d, t, amount=1.0):
        b = wave(t, -0.25)
        d.body.squash(1 + 0.022 * b * amount)
        d.body.move(0, 0, 0.008 * b)
        d.head.move(0, 0, 0.018 * wave(t, -0.33) * amount).turn(1.5 * wave(t, -0.35), 1.5 * wave(t))
        for h in (d.handL, d.handR):
            h.move(0, 0, 0.028 * wave(t, -0.4) * amount)
        self.blink(d, 1 if 0.62 < t < 0.72 else 0)

    def blink(self, d, k):
        if k > 0 and "eyes" in d.joints:
            d.eyes.size(1, 1, 1 - 0.86 * k)

    def fall(self, d, t, back=True, height=0.34):
        """Hit, thrown off the feet, lands on the back (or face) and bounces once."""
        s = -1 if back else 1
        a = K(t, (0, 0), (0.12, 12 * s), (0.55, 84 * s, "in"), (0.72, 74 * s, "out"), (0.86, 88 * s, "in"))
        z = K(t, (0, 0), (0.22, 0.3, "out"), (0.55, 0.0, "in"), (0.68, 0.07, "out"), (0.82, 0, "in"))
        d.root.turn(a).move(0, 0, z + height * K(t, (0.2, 0), (0.55, 1)))


class Robed(Biped):
    """A figure in a long robe: `d.loft("body", self.robe, ...)`, the hem swings after the body.
    State: `wind` (folds), `sx`/`sy` (swing of the hem)."""

    TOPZ, LONG = 0.62, 0.95           #: collar above the hip joint, length down to the hem
    R0, R1, FLARE = 0.20, 0.24, 0.09  #: collar, widening, extra width at the hem
    FOLDS, DEPTH, JAG = 8, 0.05, 0.0  #: folds around, their depth, torn hem

    def robe(self, u, a, d):
        s = d.state
        r = self.R0 + self.R1 * math.sin(min(1.0, u * 1.45) * math.pi / 2) + self.FLARE * u * u
        fold = 1 + self.DEPTH * u * math.cos(self.FOLDS * a + 1.5 * s.get("wind", 0.0))
        z = self.TOPZ - self.LONG * u + self.JAG * max(0.0, u - 0.7) / 0.3 * (0.5 + 0.5 * math.cos(self.FOLDS * a + 0.6) + 0.35 * math.cos(5 * a))
        k = u * u
        return (math.sin(a) * r * fold + s.get("sx", 0.0) * k, -math.cos(a) * r * 0.93 * fold + s.get("sy", 0.0) * k, z)

    def band(self, u0, u1, out=0.02):
        """A trim that lies on the robe between two heights."""
        def fn(u, a, d):
            x, y, z = self.robe(u0 + (u1 - u0) * u, a, d)
            k = out if 0.0 < u < 1.0 else -0.01
            return (x + math.sin(a) * k, y - math.cos(a) * k, z)
        return fn

    def panel(self, side, width, u0=0.05, u1=0.85, out=0.025):
        """A strip of cloth down the front (`side` -1) or the back (1) of the robe."""
        def fn(u, v, d):
            a = (0.0 if side < 0 else math.pi) + (v - 0.5) * width
            x, y, z = self.robe(u0 + (u1 - u0) * u, a, d)
            return (x + math.sin(a) * out, y - math.cos(a) * out, z)
        return fn


def eyes(d, y, z, gap, r=0.12, tall=1.25, look=(0.0, 0.0), iris="#4a2f1c:gloss", white="white",
         angle=0, joint="eyes", outline=0.014, pupil=0.68):
    """Two big eyes on the face, `y` in front of the head joint. `look` shifts the pupils,
    `angle` tilts the eyes (positive: angry)."""
    j = d.joints[joint]
    assert joint == "eyes", "the height of the joint is set here"
    j.rest.z = z
    for k in (1, -1):
        x = k * gap
        yaw = k * 14
        d.part(joint, geo.ball(r, r * 0.55, r * tall, (x, y, 0), (0, -k * angle, yaw)), white, outline)
        px, pz = x + look[0] * r, look[1] * r
        d.part(joint, geo.ball(r * pupil, r * 0.3, r * pupil * 1.12, (px, y - r * 0.40, pz), (0, 0, yaw)),
               iris, False)
        d.part(joint, geo.ball(r * pupil * 0.68, r * 0.2, r * pupil * 0.78, (px, y - r * 0.60, pz), (0, 0, yaw)),
               "pupil", False)
        d.part(joint, geo.ball(r * 0.2, r * 0.1, r * 0.22,
                               (px - r * 0.2, y - r * 0.76, pz + r * 0.28)), "#ffffff:glow:1.0", False)


def brows(d, y, z, gap, w=0.16, thick=0.05, angle=18, mat="dark", joint="head", arch=0.02):
    for k in (1, -1):
        d.part(joint, geo.tube([(-w * 0.95, 0.02, -arch), (0, 0, arch), (w * 0.95, 0.02, -arch)],
                               [thick * 0.7, thick, thick * 0.55],
                               pos=(k * gap, y, z), rot=(0, -k * angle, k * 14), scale=(k, 1, 1)), mat, 0.012)


def hood(d, mat, rim, face="skin", r=0.47, z=0.42, open_=0.33, tall=1.0, face_y=-0.10):
    """Head in a hood: a ball of cloth, a thick rim and the face looking out of it."""
    d.part("head", geo.merge([geo.ball(r, r * 0.98, r * tall, (0, 0.03, z)),
                              geo.ball(r * 0.72, r * 0.6, r * 0.6, (0, 0.12, z + r * 0.5)),
                              geo.ball(r * 0.86, r * 0.8, r * 0.5, (0, 0.04, z - r * 0.62))], 0.04, 8), mat)
    d.part("head", geo.ball(open_ * 1.12, 0.36, open_ * 1.08, (0, face_y - 0.07, z - 0.03)), face, 0.012)
    pts = [(math.sin(a) * open_ * 1.06, face_y - 0.23 + 0.13 * abs(math.sin(a)) ** 2.2 - 0.05 * math.cos(a),
            z - 0.03 + math.cos(a) * open_ * 1.06) for a in [math.tau * i / 24 for i in range(25)]]
    d.part("head", geo.tube(pts, [0.062], smooth=1), rim)


__all__ = ["Biped", "Robed", "eyes", "brows", "hood", "K", "bump", "wave"]
