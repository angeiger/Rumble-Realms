# SPDX-License-Identifier: GPL-3.0-or-later
"""Geometry: small functions that return Blender meshes. Units: a standing figure is about 2 high.

Every function returns a `bpy.types.Mesh`; `place` moves, turns and scales it, `join` merges
several into one, so a part of a figure (sword, helmet) can be a single object.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

SMOOTH_ANGLE = math.radians(42)


def _mesh(verts, faces, name="m"):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    me.validate()
    return finish(me)


def finish(me, angle=SMOOTH_ANGLE):
    """Smooth shading, hard only at real edges, normals pointing outwards."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = len(e.link_faces) != 2 or e.calc_face_angle(0) < angle
    bm.to_mesh(me)
    bm.free()
    return me


def place(me, pos=(0, 0, 0), rot=(0, 0, 0), scale=1):
    """Transforms a mesh in place; `rot` in degrees (XYZ), `scale` a number or a triple."""
    s = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    m = Matrix.LocRotScale(Vector(pos), Euler([math.radians(a) for a in rot]), Vector(s))
    me.transform(m)
    if s[0] * s[1] * s[2] < 0:
        me.flip_normals()
    return me


def join(*meshes):
    bm = bmesh.new()
    for me in meshes:
        bm.from_mesh(me)
    out = bpy.data.meshes.new("joined")
    bm.to_mesh(out)
    bm.free()
    return out


def ball(rx=1.0, ry=None, rz=None, pos=(0, 0, 0), rot=(0, 0, 0), seg=28, rings=16):
    ry = rx if ry is None else ry
    rz = rx if rz is None else rz
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1)
    me = bpy.data.meshes.new("ball")
    bm.to_mesh(me)
    bm.free()
    return place(finish(me), pos, rot, (rx, ry, rz))


def egg(r, h, top=0.75, pos=(0, 0, 0), rot=(0, 0, 0), flat=1.0):
    """A body: ball of radius `r` and height `h`, narrower at the top. Origin at the bottom."""
    prof = []
    for i in range(15):
        a = math.pi * i / 14
        z = (1 - math.cos(a)) / 2
        prof.append((math.sin(a) * r * (1 + (top - 1) * z), z * h))
    return place(lathe(prof), pos, rot, (1, flat, 1))


def box(sx, sy, sz, bevel=0.05, pos=(0, 0, 0), rot=(0, 0, 0), seg=3, taper=1.0):
    """Rounded box with full side lengths; `taper` scales the top."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = taper if v.co.z > 0 else 1
        v.co = Vector((v.co.x * sx * k, v.co.y * sy * k, v.co.z * sz))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, 0.49 * min(sx, sy, sz)),
                        segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new("box")
    bm.to_mesh(me)
    bm.free()
    return place(finish(me), pos, rot)


def smooth_profile(points, sub=5):
    """Catmull-Rom curve through 2D or 3D points."""
    p = [np.array(q, float) for q in points]
    p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
        for j in range(sub):
            t = j / sub
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                              + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2])
    return out


def lathe(profile, seg=32, smooth=0, pos=(0, 0, 0), rot=(0, 0, 0), scale=1):
    """Turns a profile [(radius, z), ...] around Z; ends are closed."""
    if smooth:
        profile = [(max(0, q[0]), q[1]) for q in smooth_profile(profile, smooth)]
    verts, faces, rings = [], [], []
    for r, z in profile:
        if r < 1e-4:
            rings.append([len(verts)])
            verts.append((0, 0, z))
        else:
            rings.append(list(range(len(verts), len(verts) + seg)))
            verts += [(r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z)
                      for i in range(seg)]
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            q = list(dict.fromkeys(q))
            if len(q) > 2:
                faces.append(q)
    for ring in (rings[0], rings[-1]):
        if len(ring) > 1:
            faces.append(ring)
    return place(_mesh(verts, faces, "lathe"), pos, rot, scale)


def torus(R, r, pos=(0, 0, 0), rot=(0, 0, 0), scale=1, seg=32, sides=10):
    verts, faces = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for j in range(sides):
            b = 2 * math.pi * j / sides
            k = R + r * math.cos(b)
            verts.append((k * math.cos(a), k * math.sin(a), r * math.sin(b)))
            faces.append([i * sides + j, ((i + 1) % seg) * sides + j,
                          ((i + 1) % seg) * sides + (j + 1) % sides, i * sides + (j + 1) % sides])
    return place(_mesh(verts, faces, "torus"), pos, rot, scale)


def tube_arrays(points, radii, seg=12, caps=4):
    """Vertices of a tube along `points` (already dense); round ends. Returns (verts, faces)."""
    p = np.array(points, float)
    n = len(p)
    r = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(radii)), radii)
    tan = np.gradient(p, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True) + 1e-9
    # Round caps: extra rings beyond both ends.
    rows = []
    for k in range(caps, 0, -1):
        a = math.pi / 2 * k / caps
        rows.append((p[0] - tan[0] * r[0] * math.sin(a), max(r[0] * math.cos(a), 1e-3), tan[0]))
    rows += [(p[i], r[i], tan[i]) for i in range(n)]
    for k in range(1, caps + 1):
        a = math.pi / 2 * k / caps
        rows.append((p[-1] + tan[-1] * r[-1] * math.sin(a), max(r[-1] * math.cos(a), 1e-3), tan[-1]))
    ref = np.array([0.0, 0, 1]) if abs(rows[0][2][2]) < 0.9 else np.array([1.0, 0, 0])
    verts = []
    for c, rad, t in rows:
        u = np.cross(t, ref)
        u /= np.linalg.norm(u) + 1e-9
        w = np.cross(u, t)
        ref = w
        for j in range(seg):
            a = 2 * math.pi * j / seg
            verts.append(c + rad * (math.cos(a) * u + math.sin(a) * w))
    m = len(rows)
    faces = [[i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j]
             for i in range(m - 1) for j in range(seg)]
    faces += [list(range(seg)), list(range((m - 1) * seg, m * seg))]
    return np.array(verts), faces


def tube(points, radii, seg=12, smooth=6, pos=(0, 0, 0), rot=(0, 0, 0), scale=1):
    """Tube through control points; `radii` are spread evenly along it."""
    pts = smooth_profile(points, smooth) if smooth and len(points) > 2 else points
    if len(pts) == 2:
        a, b = np.array(pts[0], float), np.array(pts[1], float)
        pts = [a + (b - a) * t for t in np.linspace(0, 1, 6)]
    v, f = tube_arrays(pts, radii if hasattr(radii, "__len__") else [radii], seg)
    return place(_mesh(v, f, "tube"), pos, rot, scale)


def plate(outline, thick, bevel=0.02, smooth=0, pos=(0, 0, 0), rot=(0, 0, 0), scale=1, seg=2):
    """Flat piece: 2D outline [(x, z), ...] in the XZ plane, `thick` deep in Y, rounded rim."""
    pts = list(outline)
    if smooth:
        loop = smooth_profile(pts + pts[:3], smooth)
        pts = loop[smooth: smooth * (len(outline) + 1)]
    bm = bmesh.new()
    vs = [bm.verts.new((float(q[0]), -thick / 2, float(q[1]))) for q in pts]
    f = bm.faces.new(vs)
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in ex["geom"]:
        if isinstance(v, bmesh.types.BMVert):
            v.co.y += thick
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        rim = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-6]
        bmesh.ops.bevel(bm, geom=rim, offset=min(bevel, thick * 0.49), segments=seg, profile=0.5,
                        affect="EDGES", clamp_overlap=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    me = bpy.data.meshes.new("plate")
    bm.to_mesh(me)
    bm.free()
    return place(finish(me), pos, rot, scale)


def sheet_arrays(fn, nu, nv, thick):
    """Cloth: `fn(u, v)` -> point for u, v in 0..1; gets a front, a back and closed rims."""
    g = np.array([[fn(i / (nu - 1), j / (nv - 1)) for j in range(nv)] for i in range(nu)], float)
    du, dv = np.gradient(g, axis=0), np.gradient(g, axis=1)
    n = np.cross(du, dv)
    n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-9
    return np.concatenate([(g + n * thick / 2).reshape(-1, 3), (g - n * thick / 2).reshape(-1, 3)])


def sheet_faces(nu, nv):
    k = nu * nv
    at = lambda i, j: i * nv + j
    faces = []
    for i in range(nu - 1):
        for j in range(nv - 1):
            q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
            faces += [q, [x + k for x in reversed(q)]]
    rim = ([at(i, 0) for i in range(nu)] + [at(nu - 1, j) for j in range(1, nv)]
           + [at(i, nv - 1) for i in range(nu - 2, -1, -1)] + [at(0, j) for j in range(nv - 2, 0, -1)])
    for a, b in zip(rim, rim[1:] + rim[:1]):
        faces.append([b, a, a + k, b + k])
    return faces


def sheet(fn, nu=16, nv=12, thick=0.04, pos=(0, 0, 0), rot=(0, 0, 0), scale=1):
    return place(_mesh(sheet_arrays(fn, nu, nv, thick), sheet_faces(nu, nv), "sheet"), pos, rot, scale)


def merge(meshes, voxel=0.035, smooth=6, rough=0.0, seed=0):
    """Melts overlapping meshes into one soft body (creatures, rocks)."""
    ob = bpy.data.objects.new("tmp", join(*meshes))
    # In a scene of its own: evaluating it does not touch the many objects of a battlefield.
    scratch = bpy.data.scenes.get("scratch") or bpy.data.scenes.new("scratch")
    scratch.collection.objects.link(ob)
    r = ob.modifiers.new("r", "REMESH")
    r.mode, r.voxel_size = "VOXEL", voxel
    s = ob.modifiers.new("s", "SMOOTH")
    s.iterations, s.factor = smooth, 0.5
    scratch.view_layers[0].update()
    dg = scratch.view_layers[0].depsgraph
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    me.materials.clear()
    if rough:
        from mathutils import noise
        for v in me.vertices:
            v.co += v.normal * rough * noise.noise(v.co * 5 + Vector((seed * 7.3, 0, 0)))
    return finish(me, math.radians(80))


def rock(rx, ry, rz, pos=(0, 0, 0), rot=(0, 0, 0), seed=0, cuts=9, bevel=0.05):
    """A chunky boulder: a cube with corners cut off by random planes, softly bevelled."""
    rnd = np.random.RandomState(seed)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    for _ in range(cuts):
        n = rnd.normal(size=3)
        n /= np.linalg.norm(n)
        d = 0.86 + rnd.rand() * 0.22
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=n * d, plane_no=n, clear_outer=True)
        edges = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.contextual_create(bm, geom=edges)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.05)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel / max(rx, ry, rz), segments=2, profile=0.6,
                    affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new("rock")
    bm.to_mesh(me)
    bm.free()
    return place(finish(me, math.radians(28)), pos, rot, (rx, ry, rz))


def boulder(r, seed, pos=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0)):
    """`rock` by radius and seed."""
    return rock(r * scale[0], r * scale[1], r * scale[2], pos, rot, seed=seed, bevel=0.05)


def crystal(r, h, pos=(0, 0, 0), rot=(0, 0, 0), sides=6):
    """Pointed crystal standing on its origin."""
    v = [(0, 0, 0)]
    for rad, z in ((0.75, 0), (1, 0.62)):
        v += [(r * rad * math.cos(2 * math.pi * i / sides), r * rad * math.sin(2 * math.pi * i / sides),
               z * h) for i in range(sides)]
    v.append((0, 0, h))
    f = [[0, 1 + (i + 1) % sides, 1 + i] for i in range(sides)]
    f += [[1 + i, 1 + (i + 1) % sides, 1 + sides + (i + 1) % sides, 1 + sides + i] for i in range(sides)]
    f += [[1 + sides + i, 1 + sides + (i + 1) % sides, 1 + 2 * sides] for i in range(sides)]
    me = _mesh(v, f, "crystal")
    return place(finish(me, math.radians(15)), pos, rot)
