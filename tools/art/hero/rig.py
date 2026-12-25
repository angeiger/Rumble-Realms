# SPDX-License-Identifier: GPL-3.0-or-later
"""Bones and poses, in plain numpy.

Every bone has a place in the rest pose and a matrix that carries rest coordinates to posed ones, so all parts are
modelled in the rest pose (arms hanging away from the body) and follow by their weights. Arms and legs are placed by
their ends: a pose says where a hand or foot is and which way it points, elbow and knee follow.
"""
import math

import numpy as np

from .sdf import rot, v3


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-12)


def mat(r=None, t=None):
    m = np.eye(4)
    if r is not None:
        m[:3, :3] = r
    if t is not None:
        m[:3, 3] = t
    return m


def about(p, r):
    """Turning by the matrix `r` around the point `p`."""
    p = np.asarray(p, float)
    return mat(r, p - r @ p)


def put(m, p):
    return m[:3, :3] @ np.asarray(p, float) + m[:3, 3]


def frame(z, x):
    """Rotation whose third column is `z` and whose first is `x` as far as possible."""
    z = unit(z)
    x = np.asarray(x, float)
    x = x - z * (x @ z)
    if np.linalg.norm(x) < 1e-5:
        x = np.cross(z, (0.3, 0.9, 0.1))
    x = unit(x)
    return np.stack([x, np.cross(z, x), z], 1)


class Bone:
    def __init__(self, name, parent, pos):
        self.name, self.parent, self.pos = name, parent, np.asarray(pos, float)


class Rig:
    """Bones by name. `solve(pose)` returns all matrices; `pose` is a dict of channels, see `Human`."""

    def __init__(self):
        self.bones, self.order = {}, []

    def bone(self, name, parent=None, pos=(0, 0, 0)):
        self.bones[name] = Bone(name, parent, pos)
        self.order.append(name)
        return self.bones[name]

    def at(self, name):
        return self.bones[name].pos

    def plain(self):
        """Copy without sculpted fields, only what posing needs."""
        r = (Human if isinstance(self, Human) else Rig)()
        r.bones, r.order = self.bones, self.order
        for k in ("hand_scale", "head_size", "settle", "k", "up"):
            if hasattr(self, k):
                setattr(r, k, getattr(self, k))
        return r

    def fk(self, m, name, turn=(0, 0, 0), move=(0, 0, 0), size=1.0):
        """Matrix of a bone that turns by degrees around its joint and moves, relative to its parent."""
        b = self.bones[name]
        up = m[b.parent] if b.parent else np.eye(4)
        r = rot(*turn).astype(float) * size
        x = about(b.pos, r)
        x[:3, 3] += np.asarray(move, float)
        m[name] = up @ x
        return m[name]

    def solve(self, pose):
        """Plain bones: channel `<bone>` = degrees, `<bone>_at` = offset. Overridden by `Human`."""
        m = {}
        for n in self.order:
            self.fk(m, n, pose.get(n, (0, 0, 0)), pose.get(n + "_at", (0, 0, 0)), pose.get(n + "_size", 1.0))
        return m

    def two_bone(self, m, upper, lower, end, start, goal, pole, stretch=0.995):
        """Places the bones `upper` (from `start`) and `lower` so that the joint `end` reaches `goal`; the
        middle joint points to `pole` (a direction). Returns the reached place."""
        a, b, c = self.at(upper), self.at(lower), self.at(end)
        la, lb = np.linalg.norm(b - a), np.linalg.norm(c - b)
        d = np.asarray(goal, float) - start
        n = np.linalg.norm(d)
        reach = min(max(n, abs(la - lb) * 1.02 + 0.02), (la + lb) * stretch)
        d = unit(d) if n > 1e-6 else np.array([0, 0, -1.0])
        goal = start + d * reach
        x = (la * la - lb * lb + reach * reach) / (2 * reach)
        h = math.sqrt(max(la * la - x * x, 0))
        p = np.asarray(pole, float)
        p = p - d * (p @ d)
        p = unit(p) if np.linalg.norm(p) > 1e-6 else unit(np.cross(d, (1, 0, 0)))
        mid = start + d * x + p * h
        # Rest frames: the bone and the side to which the joint bends at rest.
        rp = b - (a + (c - a) * (((b - a) @ (c - a)) / ((c - a) @ (c - a))))
        rp = rp if np.linalg.norm(rp) > 1e-4 else self.bend_of(upper)
        for name, r0, r1, p0, p1 in ((upper, a, b, start, mid), (lower, b, c, mid, goal)):
            r = frame(p1 - p0, p) @ frame(r1 - r0, rp).T
            m[name] = mat(r, p0 - r @ r0)
        return goal

    @staticmethod
    def bend_of(name):
        return np.array([0, -1.0, 0]) if name.startswith("thigh") else np.array([0, 1.0, 0])


#: channels of a human pose and their rest values. L is the figure's left (+X).
REST = dict(
    root=(0, 0, 0), turn=(0, 0, 0),           # the whole figure: place, degrees (x > 0 leans forward)
    pelvis=(0, 0, 0), hips=(0, 0, 0),         # hips: offset, degrees
    spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0), jaw=(0, 0, 0),
    clavL=(0, 0, 0), clavR=(0, 0, 0),         # shoulders: x forward/back swing, y up/down (use > 0 = up), z unused
    handL=(0.42, -0.12, 0.98), handR=(-0.42, -0.12, 0.98),  # place of the grip, in the space of the chest (rest coordinates)
    aimL=(0, -1, 0), aimR=(0, -1, 0),         # direction of the thumb = of the weapon held in the fist
    edgeL=(0, 0, 0), edgeR=(0, 0, 0),         # direction of the knuckles = cutting edge; 0 = follows the forearm
    elbowL=(0.35, 0.8, -0.35), elbowR=(-0.35, 0.8, -0.35),  # direction to which the elbow points
    handLspace=(0,), handRspace=(0,),         # 0 = chest, 1 = the whole figure, 2 = weapon of the other hand
    footL=(0, 0, 0), footR=(0, 0, 0),         # offset of the foot from its rest place, in the space of the figure
    pitchL=(0,), pitchR=(0,),                 # degrees: > 0 heel up (on the ball), < 0 toes up (on the heel)
    yawL=(8,), yawR=(-8,),                    # degrees: > 0 toes to the figure's left
    kneeL=(0.25, -1, 0), kneeR=(-0.25, -1, 0),
)


class Human(Rig):
    """Two arms, two legs. `body.py` gives the joints their places."""

    settle = True  #: lowers the hips when a foot could not reach its place otherwise

    def hand_axes(self, side):
        """(thumb, knuckles) of the hand in the rest pose."""
        k = 1 if side == "L" else -1
        f = unit(self.at(f"hand{side}") - self.at(f"fore{side}"))
        t = unit(np.array([0, -1.0, 0]) - f * (-f[1]))
        return t, f

    #: grip in the axes of the hand: along the knuckles, out of the palm
    GRIP = (0.098, 0.038)

    def grip_point(self, side):
        t, f = self.hand_axes(side)
        k = 1 if side == "L" else -1
        p = np.cross(f, t) * k
        return self.at(f"hand{side}") + f * self.GRIP[0] * self.hand_scale + p * self.GRIP[1] * self.hand_scale

    hand_scale = 1.0

    def socket(self, side):
        """Matrix from weapon coordinates (grip at the origin, up = +Z, cutting edge = +X) to the rest pose."""
        t, f = self.hand_axes(side)
        return mat(frame(t, f), self.grip_point(side))

    def solve(self, pose):
        p = {**REST, **pose}
        m = {}
        m["root"] = mat(rot(*p["turn"]).astype(float), p["root"])
        low = 0.0
        for _ in range(3):  # lowering the hips changes the reach of both legs
            pel = np.asarray(p["pelvis"], float) - (0, 0, low)
            self.fk(m, "pelvis", p["hips"], pel)
            miss = 0.0
            for s in "LR":
                miss = max(miss, self.leg(m, p, s))
            if not self.settle or miss < 1e-3:
                break
            low += miss * 1.15 + 0.002
        for n in ("spine", "chest", "neck", "head"):
            self.fk(m, n, p[n])
        for n in self.order:
            if n not in m and self.bones[n].parent in m and n[:4] not in ("clav", "arm", "fore", "hand") \
                    and n[:-1] not in ("arm", "thigh", "shin", "foot", "toe"):
                self.fk(m, n, p.get(n, (0, 0, 0)), p.get(n + "_at", (0, 0, 0)), p.get(n + "_size", 1.0))
        first = "R" if p["handLspace"][0] > 1.5 else "L"
        for s in (first, "L" if first == "R" else "R"):
            self.arm(m, p, s)
        for n in self.order:  # bones on hands, feet and on each other
            if n not in m:
                self.fk(m, n, p.get(n, (0, 0, 0)), p.get(n + "_at", (0, 0, 0)), p.get(n + "_size", 1.0))
        return m

    def leg(self, m, p, s):
        k = 1 if s == "L" else -1
        ank, ball, heel = self.at(f"foot{s}"), self.at(f"toe{s}"), self.heel(s)
        pitch, yaw = float(p[f"pitch{s}"][0]), float(p[f"yaw{s}"][0]) - 8 * k
        off = np.asarray(p[f"foot{s}"], float)
        ry = rot(0, 0, yaw).astype(float)
        pivot = ball if pitch >= 0 else heel
        r = ry @ rot(pitch, 0, 0).astype(float)
        c = np.array([ank[0], ank[1], 0.0])  # yaw turns around the ankle
        f = mat(None, off) @ about(c, ry) @ about(pivot, rot(pitch, 0, 0).astype(float))
        f = m["root"] @ f
        hip = put(m["pelvis"], self.at(f"thigh{s}"))
        goal = put(f, ank)
        pole = m["root"][:3, :3] @ ry @ np.asarray(p[f"knee{s}"], float)
        got = self.two_bone(m, f"thigh{s}", f"shin{s}", f"foot{s}", hip, goal, pole)
        miss = np.linalg.norm(goal - got)
        f[:3, 3] += got - goal
        m[f"foot{s}"] = f
        # The toes stay flat while the heel is up and the ball is on the ground.
        flat = max(0.0, min(1.0, 1 - off[2] / 0.12)) if pitch > 0 else 0.0
        m[f"toe{s}"] = f @ about(ball, rot(-pitch * flat, 0, 0).astype(float))
        return miss if off[2] < 0.03 else 0.0

    def heel(self, s):
        a = self.at(f"foot{s}")
        return np.array([a[0], a[1] + 0.05, 0.0])

    def arm(self, m, p, s):
        k = 1 if s == "L" else -1
        o = "R" if s == "L" else "L"
        space = p[f"hand{s}space"][0]
        pos, aim = np.asarray(p[f"hand{s}"], float), np.asarray(p[f"aim{s}"], float)
        edge = np.asarray(p[f"edge{s}"], float)
        if space > 1.5:  # on the weapon of the other hand: weapon coordinates
            w = m[f"hand{o}"] @ self.socket(o)
        else:
            w = m["chest"] if space < 0.5 else m["root"]
        pos, aim = put(w, pos), unit(w[:3, :3] @ aim)
        # The shoulder follows a hand that is raised or reaches far.
        sh0 = self.at(f"arm{s}")
        up = m["chest"]
        local = put(np.linalg.inv(up), pos) - sh0
        n = np.linalg.norm(local) + 1e-6
        lift = 22 * max(0.0, local[2] / n) + 6 * max(0.0, -local[1] / n)
        swing = 16 * -local[1] / n
        c = p[f"clav{s}"]
        self.fk(m, f"clav{s}", (0, -k * (lift + c[1]), -k * (swing + c[0])))
        start = put(m[f"clav{s}"], sh0)
        pole = m["chest"][:3, :3] @ np.asarray(p[f"elbow{s}"], float)
        t0, f0 = self.hand_axes(s)
        g0, w0 = self.grip_point(s), self.at(f"hand{s}")
        if np.linalg.norm(edge) < 1e-3:
            # Knuckles along the forearm as far as the weapon allows it.
            scratch = {}
            self.two_bone(scratch, f"arm{s}", f"fore{s}", f"hand{s}", start, pos, pole)
            el = put(scratch[f"fore{s}"], self.at(f"fore{s}"))
            edge = pos - el
        else:
            edge = w[:3, :3] @ edge
        r = frame(aim, edge) @ frame(t0, f0).T
        h = mat(r, pos - r @ g0)
        goal = put(h, w0)
        got = self.two_bone(m, f"arm{s}", f"fore{s}", f"hand{s}", start, goal, pole)
        h[:3, 3] += got - goal
        m[f"hand{s}"] = h
