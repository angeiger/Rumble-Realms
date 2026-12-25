# SPDX-License-Identifier: GPL-3.0-or-later
"""A figure: parts, cloth and clips; brings all of them into Blender and into a pose.

A unit file defines `class Unit(Figure)` with `build()` (parts), `BASE` (its stance) and `clips()`.
"""
import math

import numpy as np

from . import paint as P
from . import sdf as D
from .cloth import Cloth, Drape, Solid, Tubes, skin_points
from .motion import Track, breathe
from .rig import mat, put
from .sdf import F


class Clip:
    """`n` pictures, `seconds` long. `pose`: function of the picture number (may be fractional) -> pose, or a `Track`.
    `wind`: air that blows past, units per second (x, y, z), or a function of the picture number. `warm`: seconds of
    lead-in for the cloth: loops run on the spot, the others stand in the pose of picture -1."""

    def __init__(self, n, seconds, pose, loop=False, views=("front", "back"), wind=(0, 0.25, 0), gust=0.5, warm=1.2,
                 ground=False):
        self.n, self.seconds, self.loop, self.views = n, seconds, loop, views
        self.pose = pose.at if isinstance(pose, Track) else pose
        self.wind, self.gust, self.warm, self.ground = wind, gust, warm, ground


class Part:
    """Mesh with weights and colours, in rest coordinates."""

    def __init__(self, v, f, n, bones, w, skin, alpha=None):
        self.v, self.f, self.n, self.bones, self.w, self.skin, self.alpha = v, f, n, bones, w, skin, alpha


class Figure:
    HIT = 6             #: picture of the hit in the clip `attack`
    QUALITY = 74        #: of the WebP sheets
    PORTRAIT = {}       #: camera of the card picture, see `stage.portrait_camera`
    SCALE = 1.0         #: size of the whole figure (golem > 1, whelp < 1); also scales the way it walks
    TOP = ("head", None)  #: (bone, rest point) of the top of the head, for bars; None = crown of a `Body`
    TIP = None          #: (bone, rest point) where shots start; set by `weapon(..., tip=...)` too
    ALPHA = False       #: see-through figure: parts carry `alpha`
    BASE = {}
    COLLIDE_GROW = 0.012

    def __init__(self):
        self.parts, self.cloths, self.solids = [], [], []
        self.res = 0.012
        self.detail = 1.0
        self.rig = self.body = None
        self.build()
        self._caps = (self.body.capsules(self.COLLIDE_GROW) if hasattr(self.body, "capsules") else []) + list(getattr(self, "caps", ()))

    # ---- parts ----------------------------------------------------------------------------

    def add(self, field, paint, bone=None, over=(), res=None, ao=None, weights=None, only=None, frame=None, soft=0.028,
            edge=1.0, wash=1.0, size=1.0, seed=0, alpha=None, shade=None, snap=2, rest=None):
        """Turns a field into a painted part. It follows one `bone` stiffly, or the body around it (`only`: these bones).
        `frame`: matrix that carries the field's own coordinates into the rest pose. `over`: trims, see `paint.paint`."""
        v, f, n = D.mesh(field, (res or self.res) / self.detail, snap=snap)
        if not len(v):
            raise ValueError("empty field")
        skin = P.paint(v, f, n, paint, over, ao or field, edge, wash, size, seed, shade)
        if frame is not None:
            v = v @ frame[:3, :3].T.astype(F) + frame[:3, 3].astype(F)
            n = n @ frame[:3, :3].T.astype(F)
        return self.add_mesh(v, f, n, skin, bone, weights, only, soft, alpha)

    def add_mesh(self, v, f, n, skin, bone=None, weights=None, only=None, soft=0.028, alpha=None):
        if weights is not None:
            b, w = weights(v)
        elif bone is not None:
            b = np.zeros((len(v), 4), int) + self.rig.order.index(bone)
            w = np.zeros((len(v), 4), F)
            w[:, 0] = 1
        else:
            b, w = self.body.weights(v, soft, only)
        a = None if alpha is None else (np.asarray(alpha(v), F) * np.ones(len(v), F) if callable(alpha) else np.full(len(v), alpha, F))
        part = Part(v, f, n, b, w, skin, a)
        self.parts.append(part)
        return part

    def weapon(self, field, paint, side="R", tip=None, **kw):
        """A part held in the fist: grip at the origin, up = +Z, cutting edge towards +X. `tip`: the point where shots
        start or the blade ends."""
        m = self.rig.socket(side)
        if tip is not None:
            self.TIP = (f"hand{side}", put(m, tip))
        kw.setdefault("bone", f"hand{side}")
        return self.add(field, paint, frame=m, **kw)

    # ---- cloth ----------------------------------------------------------------------------

    def solid(self, field, bone, grow=0.014):
        """Cloth cannot get into this field (breastplate, pack, wide skirt armour), which moves with `bone`."""
        self.solids.append((bone, Solid(field, grow)))

    def drape(self, points, hold, paint, inside=None, nu=48, nv=60, thick=0.012, pleats=None, hem=None, holes=None, over=(),
              weights=None, only=None, soft=0.05, edge=1.0, wash=1.0, seed=0, alpha=None, folds=0.75, **sim):
        """Simulated cloth. `points`: (nu, nv, 3) grid in the rest pose. `over` regions are functions of (u, v, side);
        `inside`: paint of the lining. More options in `Cloth` and `Drape`."""
        points = np.asarray(points, float)
        flat = points.reshape(-1, 3).astype(F)
        cloth = Cloth(points, hold, weights(flat) if weights else self.body.weights(flat, soft, only), **sim)
        d = Drape(cloth, nu, nv, thick, pleats, hem, holes)
        return self._cloth(d, paint, inside, over, edge, wash, seed, alpha, folds)

    def locks(self, strands, radii, paint, hold=(1, 1, 0.25, 0.08, 0), n=16, seg=7, flat=0.6, over=(), bone=None, weights=None,
              edge=1.0, wash=1.0, seed=0, alpha=None, **sim):
        """Hair, straps, feathers: `strands` (count, points, 3) in the rest pose, all with the same number of points."""
        s = np.asarray(strands, float).transpose(1, 0, 2)
        flat = s.reshape(-1, 3).astype(F)
        if bone is not None:
            b = np.zeros((len(flat), 4), int) + self.rig.order.index(bone)
            w = np.zeros((len(flat), 4), F)
            w[:, 0] = 1
        else:
            b, w = weights(flat) if weights else self.body.weights(flat)
        h = np.interp(np.linspace(0, 1, s.shape[0]), np.linspace(0, 1, len(hold)), hold)
        sim.setdefault("bend", 0.5)
        cloth = Cloth(s, h, (b, w), strands=True, **sim)
        return self._cloth(Tubes(cloth, radii, n, seg, flat), paint, None, over, edge, wash, seed, alpha, 0.6)

    def _cloth(self, d, paint, inside, over, edge, wash, seed, alpha, folds):
        v = d.points(d.cloth.rest).astype(F)
        used = np.unique(d.faces)
        n = _normals(v, d.faces)
        u, w, side = d.uv[:, 0], d.uv[:, 1], d.side
        layers = [(side, inside)] if inside else []
        for o in over:
            layers.append((np.asarray(o[0](u, w, side), F) * np.ones(len(v), F), *o[1:]))
        d.skin = P.paint(v, d.faces, n, paint, layers, None, edge * folds, wash * folds, 1.6, seed)
        d.alpha = None if alpha is None else np.asarray(alpha(u, w), F) * np.ones(len(v), F)
        d.used = used
        self.cloths.append(d)
        return d

    # ---- motion ---------------------------------------------------------------------------

    def clips(self):
        raise NotImplementedError

    def portrait(self):
        """Pose of the card picture and the wind in it."""
        return self.BASE, (0.5, 0.9, 0.1)

    def matrices(self, pose):
        m = self.rig.solve(pose)
        a = np.stack([m[n] for n in self.rig.order])
        if self.SCALE != 1.0:
            a = np.diag([self.SCALE] * 3 + [1.0]) @ a
        return a

    def capsules(self, mats):
        out = []
        k = self.SCALE
        for bone, a, b, ra, rb in self._caps:
            m = mats[self.rig.order.index(bone)]
            out.append((put(m, a), put(m, b), ra * k, rb * k))
        for bone, s in self.solids:
            out.append((mats[self.rig.order.index(bone)], s))
        return out

    def bake(self, clip, hz=120):
        """Runs the cloth through a clip. Returns per picture (matrices, [grid of every cloth])."""
        per = clip.seconds / clip.n  # seconds per picture
        frames = []
        if not self.cloths:
            return [(self.matrices(clip.pose(i)), []) for i in range(clip.n)]
        steps = max(3, round(per * hz))
        dt = per / steps
        speed = clip.wind if callable(clip.wind) else (lambda f: clip.wind)
        base = np.random.RandomState(3).rand(3, 2) * 6.28

        def air(f):
            """Wind with gusts that repeat with the loop."""
            w = np.asarray(speed(f), float)
            t = f / clip.n
            n = np.linalg.norm(w)
            rounds = max(1, round(clip.seconds / 0.9))

            def at(p):
                a = np.sin(2 * math.pi * rounds * t + p[..., 0] * 5 + p[..., 2] * 3 + base[0, 0])
                b = np.sin(2 * math.pi * 2 * rounds * t - p[..., 2] * 7 + p[..., 1] * 4 + base[1, 0])
                s = np.sin(2 * math.pi * rounds * t + p[..., 2] * 4 + base[2, 0])
                g = clip.gust * (0.25 + 0.6 * n)
                return w * (1 + clip.gust * 0.5 * (a * 0.6 + b * 0.4))[..., None] + np.stack([g * s * 0.8, g * b * 0.5, g * a * 0.25], -1)

            return at

        def advance(f0, f1):
            m = self.matrices(clip.pose(f1))
            caps = self.capsules(m)
            w = air(f1)
            for d in self.cloths:
                d.cloth.step(dt, m, w, caps if d.cloth.collide else ())
            return m

        first = self.matrices(clip.pose(0 if clip.loop else -1))
        for d in self.cloths:
            d.cloth.start(first)
        if clip.loop:
            rounds = max(2, math.ceil(clip.warm / clip.seconds))
            for f in range(rounds * clip.n):
                for s in range(steps):
                    advance(f + s / steps, (f % clip.n) + (s + 1) / steps)
            grids, mats = [], []
            # One round more than needed: its end is blended over the start, so that the loop closes.
            extra = max(2, clip.n // 3)
            for f in range(clip.n + extra):
                mats.append(self.matrices(clip.pose(f % clip.n)))
                grids.append([d.cloth.x.copy() for d in self.cloths])
                for s in range(steps):
                    advance(0, (f % clip.n) + (s + 1) / steps)
            for f in range(clip.n):
                g = grids[f]
                if f < extra:
                    k = f / extra
                    k = k * k * (3 - 2 * k)
                    g = [a * k + b * (1 - k) for a, b in zip(g, grids[f + clip.n])]
                frames.append((mats[f], g))
            return frames
        still = max(1, round(clip.warm * hz))
        for s in range(still):
            m, w = first, air(-1 + s / still * 0.001)
            caps = self.capsules(m) if s == 0 else caps
            for d in self.cloths:
                d.cloth.step(dt, m, w, caps if d.cloth.collide else ())
        for f in range(-1, clip.n - 1):
            for s in range(steps):
                advance(0, f + (s + 1) / steps)
            frames.append((self.matrices(clip.pose(f + 1)), [d.cloth.x.copy() for d in self.cloths]))
        return frames

    # ---- Blender --------------------------------------------------------------------------

    def link(self, scene):
        """Makes the Blender objects: one for all stiff and soft parts, one per cloth."""
        import bpy

        m = P.material("mini", self.ALPHA or None)
        self.obs = []
        off, vs, fs, bs, ws, sk, al = 0, [], [], [], [], [], []
        for p in self.parts:
            vs.append(p.v), fs.append(p.f + off), bs.append(p.bones), ws.append(p.w), sk.append(p.skin)
            al.append(np.ones(len(p.v), F) if p.alpha is None else p.alpha)
            off += len(p.v)
        self.v, self.b, self.w = np.concatenate(vs), np.concatenate(bs), np.concatenate(ws)
        self.obs.append(self._object(bpy, scene, m, "body", self.v, np.concatenate(fs), sk, np.concatenate(al)))
        for i, d in enumerate(self.cloths):
            v = d.points(d.cloth.rest)
            self.obs.append(self._object(bpy, scene, m, f"cloth{i}", v, d.faces, [d.skin], np.ones(len(v), F) if d.alpha is None else d.alpha))
        self.material = m

    def _object(self, bpy, scene, m, name, v, f, skins, alpha):
        me = bpy.data.meshes.new(name)
        f = np.asarray(f, np.int32)
        tri = (f[:, 3] == f[:, 0]) | (f[:, 3] == f[:, 2])
        loops = np.concatenate([f[~tri].ravel(), f[tri][:, :3].ravel()])
        size = np.concatenate([np.full((~tri).sum(), 4), np.full(tri.sum(), 3)]).astype(np.int32)
        me.vertices.add(len(v))
        me.vertices.foreach_set("co", np.asarray(v, F).ravel())
        me.loops.add(len(loops))
        me.loops.foreach_set("vertex_index", loops.astype(np.int32))
        me.polygons.add(len(size))
        me.polygons.foreach_set("loop_start", np.concatenate([[0], np.cumsum(size)[:-1]]).astype(np.int32))
        me.polygons.foreach_set("use_smooth", np.ones(len(size), bool))
        me.update(calc_edges=True)
        for key in ("own", "enemy", "mat"):
            a = me.color_attributes.new(key, "FLOAT_COLOR", "POINT")
            c = np.concatenate([getattr(s, key) for s in skins])
            a.data.foreach_set("color", np.concatenate([c, np.ones((len(c), 1), F)], 1).astype(F).ravel())
        a = me.attributes.new("alpha", "FLOAT", "POINT")
        a.data.foreach_set("value", alpha.astype(F))
        me.materials.append(m)
        ob = bpy.data.objects.new(name, me)
        scene.collection.objects.link(ob)
        return ob

    def show(self, baked):
        """Brings the meshes into a baked picture."""
        mats, grids = baked
        coords = [skin_points(self.v, self.b, self.w, mats)] + [d.points(g) for d, g in zip(self.cloths, grids)]
        for ob, co in zip(self.obs, coords):
            ob.data.vertices.foreach_set("co", np.asarray(co, F).ravel())
            ob.data.update()
        self.mats = mats
        self.coords = coords

    def orient(self, base):
        for ob in self.obs:
            ob.matrix_world = base

    def anchor(self, spec):
        """Posed place of (bone, rest point)."""
        bone, at = spec
        if at is None:
            at = self.rig.at("head") + np.array([0, 0.01, 0.27 * getattr(self.rig, "head_size", 1.0)])
        return put(self.mats[self.rig.order.index(bone)], at)


def _normals(v, f):
    a, b = v[f[:, 2]] - v[f[:, 0]], v[f[:, 3]] - v[f[:, 1]]
    c = np.cross(a, b)
    n = np.zeros_like(v)
    for k in range(4):
        np.add.at(n, f[:, k], c)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)


def ring_weights(rig, table):
    """Weights by hand: `table` = {bone: function(points) -> weight}; for creatures without a `Body`."""

    def fn(v):
        w = np.stack([np.clip(t(v), 0, None) for t in table.values()], 1).astype(F)
        ids = np.array([rig.order.index(b) for b in table])
        top = np.argsort(-w, 1)[:, :4]
        ww = np.take_along_axis(w, top, 1)
        ww = ww / (ww.sum(1, keepdims=True) + 1e-9)
        pad = 4 - ww.shape[1]
        if pad > 0:
            top, ww = np.pad(top, ((0, 0), (0, pad))), np.pad(ww, ((0, 0), (0, pad)))
        return ids[top], ww

    return fn


def idle(base, n=8, seconds=1.6, amount=1.0, wind=(0.1, 0.35, 0), extra=None, **kw):
    """Clip of standing: breathing and a light wind. `extra(pose, t)` may change the pose."""

    def pose(f):
        p = breathe(base, f / n, amount)
        return extra(p, f / n) if extra else p

    return Clip(n, seconds, pose, loop=True, wind=wind, **kw)




def load(name, cache=None):
    """The figure `figures/<name>.py`. The finished parts are kept in the folder `cache` until the kit or the file above
    the line `# ---- movement` changes, so work on the animation does not have to sculpt again."""
    import hashlib
    import importlib
    import pathlib
    import pickle

    here = pathlib.Path(__file__).resolve().parent
    module = importlib.import_module(f"figures.{name}")
    if cache is None:
        return module.Unit()
    h = hashlib.sha256()
    for f in ("sdf", "paint", "rig", "body", "armor", "dress", "cloth", "figure"):
        h.update((here / f"{f}.py").read_bytes())
    todo, seen = [name], set()
    while todo:  # figures may build on each other
        n = todo.pop()
        text = (here.parent / "figures" / f"{n}.py").read_text()
        seen.add(n)
        h.update(text.split("# ---- movement")[0].encode())
        for line in text.splitlines():
            if line.startswith("from figures."):
                m = line.split()[1].split(".")[1]
                todo += [m] if m not in seen else []
    path = pathlib.Path(cache) / f"{name}.{h.hexdigest()[:16]}.pickle"
    if path.exists():
        fig = module.Unit.__new__(module.Unit)
        fig.__dict__.update(pickle.loads(path.read_bytes()))
        return fig
    fig = module.Unit()
    keep = {}
    for k, v in fig.__dict__.items():
        if k == "body":
            v = None
        elif k == "rig":
            v = v.plain()
        try:
            pickle.dumps(v)
        except Exception:  # fields and other functions only matter while building
            continue
        keep[k] = v
    path.parent.mkdir(parents=True, exist_ok=True)
    for old in path.parent.glob(f"{name}.*.pickle"):
        old.unlink(missing_ok=True)
    tmp = path.with_suffix(f".{id(fig)}.tmp")
    tmp.write_bytes(pickle.dumps(keep, 4))
    tmp.replace(path)
    return fig


__all__ = ["Figure", "Clip", "idle", "ring_weights", "mat", "load"]
