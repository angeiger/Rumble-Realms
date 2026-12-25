# SPDX-License-Identifier: GPL-3.0-or-later
"""Figures as jointed dolls.

A `Doll` is a tree of joints (`Joint`) with rigid meshes on them, plus two kinds of soft parts that
get a new shape in every picture: `limb` (a tube between two joints: arms, legs) and `cloth` (a
surface given by a function: capes, scarves, wings). A pose moves joints away from their rest.

The figure looks towards -Y, its right hand is at -X, up is +Z.
"""
import math

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

from . import geo, look


class Joint:
    def __init__(self, name, parent, pos):
        self.name, self.parent, self.rest = name, parent, Vector(pos)
        self.reset()

    def reset(self):
        self.d = Vector((0, 0, 0))
        self.r = [0.0, 0.0, 0.0]
        self.s = Vector((1, 1, 1))
        self.at = None
        self._m = None

    def move(self, x=0.0, y=0.0, z=0.0):
        self.d += Vector((x, y, z))
        return self

    def put(self, x, y, z):
        """Absolute place in the parent, instead of the rest place."""
        self.at = Vector((x, y, z))
        return self

    def turn(self, x=0.0, y=0.0, z=0.0):
        """Adds degrees: x > 0 leans forwards, y > 0 tilts to the figure's left, z > 0 turns to its left."""
        self.r[0] += x
        self.r[1] += y
        self.r[2] += z
        return self

    def size(self, x=1.0, y=None, z=None):
        y = x if y is None else y
        z = x if z is None else z
        self.s = Vector((self.s.x * x, self.s.y * y, self.s.z * z))
        return self

    def squash(self, k):
        """Height times `k`, volume kept."""
        return self.size(1 / math.sqrt(k), 1 / math.sqrt(k), k)

    @property
    def world(self):
        if self._m is None:
            pos = (self.at if self.at is not None else self.rest) + self.d
            m = Matrix.LocRotScale(pos, Euler([math.radians(a) for a in self.r], "XYZ"), self.s)
            self._m = m if self.parent is None else self.parent.world @ m
        return self._m


class Doll:
    #: outline between parts, in figure units (the outer contour is added in 2D, see sprites.py)
    INNER = 0.02

    def __init__(self, team, scene):
        self.scene, self.team = scene, team
        self.col = bpy.data.collections.new("doll")
        scene.collection.children.link(self.col)
        self.joints, self.parts, self.soft = {}, [], []
        self.mats, self.hulls = {}, {}
        self.outline = look.outline_material()
        self.root = self.joint("root", None)

    def cut(self, on):
        """Hides everything below the ground, for figures that rise from it."""
        if not hasattr(self, "_floor"):
            me = bpy.data.meshes.new("floor")
            me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
            ob = bpy.data.objects.new("floor", me)
            self.scene.collection.objects.link(ob)
            ob.is_holdout = True
            ob.visible_shadow = ob.visible_diffuse = ob.visible_glossy = False
            self._floor = ob
        self._floor.hide_render = not on

    # ---- building ---------------------------------------------------------------------

    def joint(self, name, parent="root", pos=(0, 0, 0)):
        p = None if parent is None else self.joints[parent]
        j = Joint(name, p, pos)
        self.joints[name] = j
        setattr(self, name, j)
        return j

    def mat(self, name):
        """A material by name; '#rrggbb[:kind[:glow]]' makes one on the fly."""
        if name not in self.mats:
            if name in look.TEAMS["own"]:
                m = look.material(name, look.TEAMS[self.team][name], "cloth")
            elif name in ("team_metal", "team_glow"):
                kind = "metal" if name == "team_metal" else "glow"
                m = look.material(name, look.TEAMS[self.team]["team" if kind == "metal" else "team_light"], kind)
            elif name == "team_bright":  # for surfaces that mostly lie in their own shadow
                m = look.material(name, look.TEAMS[self.team]["team"], "gem", 0.3)
                m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.7
            elif name.startswith("#"):
                bits = name.split(":")
                m = look.material(name, bits[0], bits[1] if len(bits) > 1 else "cloth",
                                  float(bits[2]) if len(bits) > 2 else 0)
            else:
                m = look.material(name, *look.MATERIALS[name])
            self.mats[name] = m
        return self.mats[name]

    def _object(self, name, mesh, mat, outline):
        """The mesh as an object, and its outline: a slightly bigger copy turned inside out, which
        only the camera sees, so it neither blocks light nor costs time in shadows."""
        ob = bpy.data.objects.new(name, mesh)
        self.col.objects.link(ob)
        mesh.materials.clear()
        mesh.materials.append(self.mat(mat))
        if outline:
            thick = self.INNER if outline is True else outline
            me = mesh.copy()
            me.materials.clear()
            me.materials.append(self.outline)
            me.flip_normals()
            hull = bpy.data.objects.new(name + ".outline", me)
            self.col.objects.link(hull)
            hull.visible_shadow = hull.visible_diffuse = hull.visible_glossy = False
            hull.visible_transmission = False
            self.hulls[ob.name] = (hull, thick)
            self._inflate(ob)
        return ob

    def _inflate(self, ob):
        hull, thick = self.hulls[ob.name]
        me = ob.data
        co, no = np.empty(len(me.vertices) * 3, np.float32), np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", co)
        me.vertex_normals.foreach_get("vector", no)
        hull.data.vertices.foreach_set("co", co + no * thick)
        hull.data.update()

    def part(self, joint, mesh, mat, outline=True, name=None):
        ob = self._object(name or f"{joint}.{len(self.parts)}", mesh, mat, outline)
        self.parts.append([ob, self.joints[joint], None])
        return ob

    def limb(self, a, b, radii, mat, a_at=(0, 0, 0), b_at=(0, 0, 0), bend=(0, 0, 0), outline=True,
             space="root", seg=12):
        """Soft tube from point `a_at` of joint `a` to `b_at` of joint `b`; `bend` moves its middle
        (a vector in the space of `space`)."""
        v, f = geo.tube_arrays([(0, 0, i / 9) for i in range(10)], radii, seg)
        ob = self._object(f"limb.{a}.{b}", geo._mesh(v, f), mat, outline)
        s = dict(ob=ob, kind="limb", a=self.joints[a], b=self.joints[b], radii=radii, a_at=Vector(a_at),
                 b_at=Vector(b_at), bend=Vector(bend), space=self.joints[space], seg=seg)
        self.soft.append(s)
        return s

    def cloth(self, joint, fn, nu, nv, thick, mat, outline=True):
        """`fn(u, v, doll)` gives the points in the space of `joint`; called for every picture."""
        self.state = getattr(self, "state", {})
        v = geo.sheet_arrays(lambda a, b: fn(a, b, self), nu, nv, thick)
        me = bpy.data.meshes.new("cloth")
        me.from_pydata([tuple(p) for p in v], [], geo.sheet_faces(nu, nv))
        ob = self._object(f"cloth.{joint}", geo.finish(me), mat, outline)
        s = dict(ob=ob, kind="cloth", joint=self.joints[joint], fn=fn, nu=nu, nv=nv, thick=thick)
        self.soft.append(s)
        return s

    def strand(self, joint, fn, radii, mat, n=12, seg=12, flat=1.0, outline=True):
        """Soft tube along `fn(u, doll)` in the space of `joint`: plumes, scarves, tails, braids.
        `radii` are spread along it; `flat` < 1 flattens it sideways (in X of the joint)."""
        v, f = geo.tube_arrays([(0, 0, i / (n - 1)) for i in range(n)], radii, seg)
        ob = self._object(f"strand.{joint}", geo._mesh(v, f), mat, outline)
        s = dict(ob=ob, kind="strand", joint=self.joints[joint], fn=fn, n=n, radii=radii, seg=seg, flat=flat)
        self.soft.append(s)
        return s

    def loft(self, joint, fn, nu, nv, mat, outline=True):
        """Solid soft body: `fn(u, a, doll)` with u from top to bottom and the angle `a` (0 = front,
        90 degrees = the figure's left) gives closed rings; both ends are closed. Robes, skirts."""
        faces = [[i * nv + j, i * nv + (j + 1) % nv, (i + 1) * nv + (j + 1) % nv, (i + 1) * nv + j]
                 for i in range(nu - 1) for j in range(nv)]
        faces += [list(range(nv)), list(range((nu - 1) * nv, nu * nv))]
        s = dict(kind="loft", joint=self.joints[joint], fn=fn, nu=nu, nv=nv)
        self.state = getattr(self, "state", {})
        s["ob"] = self._object(f"loft.{joint}", geo._mesh(self._rings(s), faces), mat, outline)
        self.soft.append(s)
        return s

    def _rings(self, s):
        return np.array([s["fn"](i / (s["nu"] - 1), 2 * math.pi * j / s["nv"], self)
                         for i in range(s["nu"]) for j in range(s["nv"])], float)

    # ---- posing -----------------------------------------------------------------------

    def reset(self):
        for j in self.joints.values():
            j.reset()
        self.state = {}
        for ob in self.col.objects:
            ob.hide_render = False

    def apply(self, base):
        """Brings all meshes to the pose; `base` is the matrix of the whole figure."""
        for j in self.joints.values():
            j._m = None
        for ob, j, _ in self.parts:
            ob.matrix_world = base @ j.world
            if ob.name in self.hulls:
                self.hulls[ob.name][0].matrix_world = ob.matrix_world
                self.hulls[ob.name][0].hide_render = ob.hide_render
        for s in self.soft:
            me = s["ob"].data
            if s["kind"] == "limb":
                a, b = s["a"].world @ s["a_at"], s["b"].world @ s["b_at"]
                mid = (a + b) / 2 + s["space"].world.to_3x3() @ s["bend"]
                pts = []
                for i in range(10):
                    t = i / 9
                    pts.append(tuple(a * (1 - t) ** 2 + mid * (2 * t * (1 - t)) + b * t * t))
                v, _ = geo.tube_arrays(pts, s["radii"], s["seg"])
                s["ob"].matrix_world = base
            elif s["kind"] == "strand":
                pts = np.array([s["fn"](i / (s["n"] - 1), self) for i in range(s["n"])], float)
                v, _ = geo.tube_arrays(pts, s["radii"], s["seg"])
                if s["flat"] != 1.0:
                    rows = len(v) // s["seg"]
                    mid = v.reshape(rows, s["seg"], 3).mean(axis=1).repeat(s["seg"], axis=0)
                    v[:, 0] = mid[:, 0] + (v[:, 0] - mid[:, 0]) * s["flat"]
                s["ob"].matrix_world = base @ s["joint"].world
            elif s["kind"] == "loft":
                v = self._rings(s)
                s["ob"].matrix_world = base @ s["joint"].world
            else:
                v = geo.sheet_arrays(lambda p, q: s["fn"](p, q, self), s["nu"], s["nv"], s["thick"])
                s["ob"].matrix_world = base @ s["joint"].world
            me.vertices.foreach_set("co", np.asarray(v, np.float32).ravel())
            me.update()
            if s["ob"].name in self.hulls:
                self._inflate(s["ob"])
                self.hulls[s["ob"].name][0].matrix_world = s["ob"].matrix_world
                self.hulls[s["ob"].name][0].hide_render = s["ob"].hide_render

    def hide(self, *obs):
        for ob in obs:
            ob.hide_render = True
