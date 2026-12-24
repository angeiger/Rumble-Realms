# SPDX-License-Identifier: GPL-3.0-or-later
"""Battlefields: a modelled board seen by a tilted camera whose ground still is a square grid.

Places are given in cells: `col` 0..12 from the left, `row` 0..24 from the top of the field; the
border lies outside of that. Heights are in cells too. The camera looks down at `ELEV` degrees and
everything on the ground is stretched in depth by 1 / sin(ELEV), so a cell is a square on the
picture while houses and trees still show their front.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix

from . import geo, look, stage

COLS, ROWS = 12, 24
#: size of the picture in cells; the field lies in its middle
WIDE, HIGH = 20, 34
ELEV = 54
DEPTH = 1 / math.sin(math.radians(ELEV))
#: vertices per cell of the ground
FINE = 14


def noise(x, y, scale=1.0, seed=0, octaves=3):
    """Smooth value noise in -1..1 for arrays of coordinates."""
    out, amp, total = 0.0, 1.0, 0.0
    for o in range(octaves):
        lattice = np.random.RandomState(seed * 101 + o).rand(256, 256) * 2 - 1
        u, v = x * scale * 2 ** o + 71.3, y * scale * 2 ** o + 37.7
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        f, g = u - i, v - j
        f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g)
        at = lambda a, b: lattice[a % 256, b % 256]
        out = out + amp * ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g)
                           + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g)
        total += amp
        amp *= 0.5
    return out / total


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, k):
    if np.ndim(k) and (np.ndim(a) or np.ndim(b)):  # colours: one factor per place
        k = np.asarray(k)[..., None]
    return a + (b - a) * k


def rgb(c):
    return np.array(look.lin(c)[:3])


class Board:
    def __init__(self, seed=1, threads=0, samples=32, px=72):
        self.scene = stage.new_scene(samples, threads, True)
        s = self.scene
        s.render.film_transparent = False
        s.render.resolution_x, s.render.resolution_y = WIDE * px, HIGH * px
        d = bpy.data.cameras.new("cam")
        o = bpy.data.objects.new("cam", d)
        s.collection.objects.link(o)
        d.type, d.ortho_scale, d.sensor_fit = "ORTHO", HIGH, "VERTICAL"
        d.clip_end = 200
        o.matrix_world = Matrix.Rotation(math.pi / 2 - math.radians(ELEV), 4, "X") @ Matrix.Translation((0, 0, 60))
        s.camera = o
        # Big lit surfaces need less light than the small figures, or they look washed out.
        s.view_settings.exposure = -0.42
        self.rnd = np.random.RandomState(seed)
        self.mats, self.outline = {}, look.outline_material()
        self.ground_height = lambda c, r: 0.0
        #: places where the app lets something move: [kind, x, y, size] in cells of the picture
        self.life = []

    # ---- places -----------------------------------------------------------------------

    @staticmethod
    def at(col, row, z=0.0):
        return (col - COLS / 2, (ROWS / 2 - row) * DEPTH, z)

    def spot(self, kind, col, row, z=0.0, size=1.0, dx=0.0, dy=0.0, turn=0.0):
        """Remembers where a chimney, a lantern ... appears in the picture (see ambient.ts)."""
        a = math.radians(turn)
        x, y = dx * math.cos(a) - dy * math.sin(a), dx * math.sin(a) + dy * math.cos(a)
        self.life.append([kind, round(col + x, 2), round(row - y / DEPTH - z * math.cos(math.radians(ELEV)), 2), round(size, 2)])

    def mat(self, name):
        if name not in self.mats:
            bits = name.split(":")
            if name.startswith("#"):
                self.mats[name] = look.material(name, bits[0], bits[1] if len(bits) > 1 else "cloth",
                                                float(bits[2]) if len(bits) > 2 else 0)
            else:
                self.mats[name] = look.material(name, *look.MATERIALS[name])
        return self.mats[name]

    def put(self, mesh, mat, col, row, z=0.0, turn=0.0, size=1.0, outline=0.03, tilt=0.0):
        """An object standing at a place on the ground. Meshes may be used many times."""
        if not mesh.materials:
            mesh.materials.append(self.mat(mat))
        ob = bpy.data.objects.new("o", mesh)
        self.scene.collection.objects.link(ob)
        s = (size,) * 3 if isinstance(size, (int, float)) else size
        ob.matrix_world = (Matrix.Translation(self.at(col, row, z)) @ Matrix.Rotation(math.radians(turn), 4, "Z")
                           @ Matrix.Rotation(math.radians(tilt), 4, "X") @ Matrix.Diagonal((*s, 1)))
        if outline:
            hull = self.hull(mesh, outline)
            h = bpy.data.objects.new("o.outline", hull)
            self.scene.collection.objects.link(h)
            h.matrix_world = ob.matrix_world
            h.visible_shadow = h.visible_diffuse = h.visible_glossy = h.visible_transmission = False
        return ob

    def hull(self, mesh, thick):
        key = f"{mesh.name}.hull"
        me = bpy.data.meshes.get(key)
        if me is None:
            me = mesh.copy()
            me.name = key
            me.materials.clear()
            me.materials.append(self.outline)
            me.flip_normals()
            n = len(mesh.vertices) * 3
            co, no = np.empty(n, np.float32), np.empty(n, np.float32)
            mesh.vertices.foreach_get("co", co)
            mesh.vertex_normals.foreach_get("vector", no)
            me.vertices.foreach_set("co", co + no * thick)
            me.update()
        return me

    def group(self, parts, col, row, turn=0.0, size=1.0, z=0.0, outline=0.03):
        """Several (mesh, material) as one thing."""
        for mesh, mat in parts:
            self.put(mesh, mat, col, row, z, turn, size, outline)

    def light(self, col, row, z, color, energy, radius=0.3):
        d = bpy.data.lights.new("p", "POINT")
        d.color, d.energy, d.shadow_soft_size = look.lin(color)[:3], energy, radius
        o = bpy.data.objects.new("p", d)
        o.location = self.at(col, row, z)
        self.scene.collection.objects.link(o)

    # ---- ground -----------------------------------------------------------------------

    def ground(self, height, color, rough=0.9, bump=(18, 0.25), wet=None):
        """The whole ground as one surface. `height(c, r)` and `color(c, r, h)` get arrays of
        places and return arrays; the colour is linear RGB."""
        nx, ny = WIDE * FINE + 1, (HIGH + 3) * FINE + 1
        c, r = np.meshgrid(np.linspace(-(WIDE - COLS) / 2, COLS + (WIDE - COLS) / 2, nx),
                           np.linspace(-(HIGH - ROWS) / 2 - 1, ROWS + (HIGH - ROWS) / 2 + 2, ny))
        h = height(c, r)
        self.ground_height = lambda a, b: float(height(np.array([[float(a)]]), np.array([[float(b)]]))[0, 0])
        col = np.clip(color(c, r, h), 0, 1)
        verts = np.stack([c - COLS / 2, (ROWS / 2 - r) * DEPTH, h], -1).reshape(-1, 3)
        i = np.arange((ny - 1) * nx).reshape(ny - 1, nx)[:, :-1].ravel()
        faces = np.stack([i, i + nx, i + nx + 1, i + 1], -1)
        me = bpy.data.meshes.new("ground")
        me.vertices.add(len(verts))
        me.vertices.foreach_set("co", verts.astype(np.float32).ravel())
        me.loops.add(faces.size)
        me.loops.foreach_set("vertex_index", faces.ravel())
        me.polygons.add(len(faces))
        me.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4))
        me.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
        me.update(calc_edges=True)
        a = me.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", np.concatenate([col.reshape(-1, 3), np.ones((len(verts), 1))], -1)
                           .astype(np.float32).ravel())
        m = bpy.data.materials.new("ground")
        m.use_nodes = True
        nt = m.node_tree
        p = nt.nodes["Principled BSDF"]
        v = nt.nodes.new("ShaderNodeVertexColor")
        v.layer_name = "tone"
        nt.links.new(v.outputs[0], p.inputs["Base Color"])
        p.inputs["Roughness"].default_value = rough
        p.inputs["Specular IOR Level"].default_value = 0.2
        if bump:
            tc, n, b = (nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeTexNoise"),
                        nt.nodes.new("ShaderNodeBump"))
            n.inputs["Scale"].default_value = bump[0]
            b.inputs["Strength"].default_value = bump[1]
            b.inputs["Distance"].default_value = 0.05
            nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
            nt.links.new(n.outputs[0], b.inputs["Height"])
            nt.links.new(b.outputs[0], p.inputs["Normal"])
        me.materials.append(m)
        ob = bpy.data.objects.new("ground", me)
        self.scene.collection.objects.link(ob)
        return ob

    def water(self, z, color, rough=0.08, col0=-4, col1=16, row0=10, row1=14, kind="gloss", glow=0.0):
        me = geo._mesh([self.at(col0, row1, z), self.at(col1, row1, z), self.at(col1, row0, z), self.at(col0, row0, z)],
                       [[0, 1, 2, 3]], "water")
        m = look.material("water", color, kind, glow)
        m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = rough
        me.materials.append(m)
        ob = bpy.data.objects.new("water", me)
        self.scene.collection.objects.link(ob)
        return ob

    def tiles(self, c, r, gap=0.06, soft=0.10, wobble=0.0, seed=0):
        """Per point: how much it belongs to a tile (0 in the joint, 1 inside), tile numbers."""
        if wobble:
            c = c + wobble * noise(c, r, 1.7, seed + 1)
            r = r + wobble * noise(c, r, 1.7, seed + 2)
        i, j = np.floor(c).astype(int), np.floor(r).astype(int)
        d = np.minimum(0.5 - abs(c - i - 0.5), 0.5 - abs(r - j - 0.5))
        return smooth(gap / 2, gap / 2 + soft, d), i, j

    @staticmethod
    def inside(c, r, soft=0.15):
        """1 on the field, 0 on the border."""
        d = np.minimum(np.minimum(c, COLS - c), np.minimum(r, ROWS - r))
        return smooth(-soft, soft, d)

    def render(self, path):
        stage.render(self.scene, path)


def tile_random(i, j, seed=0):
    """One random number in 0..1 per tile."""
    table = np.random.RandomState(seed + 5).rand(64, 64)
    return table[i % 64, j % 64]
