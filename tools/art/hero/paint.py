# SPDX-License-Identifier: GPL-3.0-or-later
"""Painting like a miniature: base colour, light edges, dark recesses, mottling and trims, stored per vertex.

A paint is a name from `PAINTS`, a team paint, or '#rrggbb[:kind[:glow]]', e.g. '#7a1f1f:leather' or
'#66ff99:glow:3'. Every vertex gets two colours (own team, enemy team) plus metallic, roughness, glow.
"""
import numpy as np

from .sdf import F, S, noise, step

TEAM = {
    "own": dict(team="#2a62e0", team_dark="#142f78", team_light="#86b4ff"),
    "enemy": dict(team="#e84a16", team_dark="#7d2009", team_light="#ffae70"),
}

#: kind -> metallic, roughness, edge light, recess dark, mottling amount, mottling scale
KINDS = {
    "metal": (0.85, 0.34, 0.75, 0.85, 0.16, 9), "worn": (0.7, 0.5, 0.9, 0.9, 0.35, 11),
    "cloth": (0.0, 0.8, 0.45, 0.9, 0.16, 7), "leather": (0.0, 0.5, 0.65, 0.8, 0.20, 13),
    "skin": (0.0, 0.5, 0.25, 0.7, 0.08, 6), "bone": (0.0, 0.5, 0.5, 0.95, 0.18, 12),
    "wood": (0.0, 0.65, 0.6, 0.85, 0.25, 10), "stone": (0.0, 0.85, 0.7, 0.9, 0.28, 6),
    "fur": (0.0, 0.9, 0.8, 0.95, 0.25, 16), "hair": (0.0, 0.45, 0.6, 0.9, 0.12, 14),
    "chitin": (0.25, 0.25, 0.6, 0.85, 0.14, 8), "gem": (0.0, 0.12, 0.8, 0.5, 0.1, 6),
    "glow": (0.0, 0.5, 0.0, 0.0, 0.0, 1), "flat": (0.0, 0.7, 0.0, 0.0, 0.0, 1),
}

#: name -> (colour, kind)
PAINTS = {
    "steel": ("#aab4c6", "metal"), "steel_dark": ("#4d566b", "metal"), "iron": ("#3a3f4e", "worn"),
    "black_steel": ("#262a36", "metal"), "rust": ("#7a4526", "worn"), "silver": ("#d5dbe6", "metal"),
    "gold": ("#e0a53a", "metal"), "bronze": ("#a8703a", "metal"), "copper": ("#b8643a", "metal"),
    "skin": ("#d9a07a", "skin"), "skin_pale": ("#e6c0a4", "skin"), "skin_dark": ("#8d5a3c", "skin"),
    "bone": ("#d8c9a0", "bone"), "bone_dark": ("#8f7d5a", "bone"), "tooth": ("#e8dfc2", "bone"),
    "wood": ("#7b5230", "wood"), "wood_dark": ("#46301f", "wood"),
    "leather": ("#6b452a", "leather"), "leather_dark": ("#33241c", "leather"), "leather_black": ("#1d1a20", "leather"),
    "black": ("#17161d", "cloth"), "charcoal": ("#2c2d38", "cloth"), "linen": ("#c9b893", "cloth"),
    "fur": ("#5a4636", "fur"), "fur_grey": ("#7d7f8a", "fur"), "stone": ("#77797f", "stone"),
}


def lin(c):
    """'#rrggbb' to linear RGB."""
    if not isinstance(c, str):
        return np.asarray(c, F)
    n = int(c.lstrip("#"), 16)
    v = np.array([(n >> 16) & 255, (n >> 8) & 255, n & 255], F) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4).astype(F)


def resolve(name, team):
    """(linear colour, kind, glow) of a paint name for a team."""
    glow = 0.0
    if name.startswith("#"):
        bits = name.split(":")
        c, kind = lin(bits[0]), bits[1] if len(bits) > 1 else "cloth"
        glow = float(bits[2]) if len(bits) > 2 else 0.0
    elif name.startswith("team"):  # team, team_dark, team_light, each with ':kind[:glow]'
        bits = name.split(":")
        c, kind = lin(TEAM[team][bits[0]]), bits[1] if len(bits) > 1 else "cloth"
        glow = float(bits[2]) if len(bits) > 2 else 0.0
    else:
        c, kind = PAINTS[name]
        c = lin(c)
    if kind == "glow" and not glow:
        glow = 2.0
    return c, kind, glow


def light_of(c):
    """Edge light: brighter, a little warmer and paler."""
    return np.clip(c * 1.9 + np.array([0.075, 0.066, 0.055], F), 0, 1)


def dark_of(c):
    """Wash in the recesses: much darker, towards a cool violet."""
    return c * np.array([0.16, 0.14, 0.2], F)


class Skin:
    """Colours of one mesh: `own` and `enemy` (N, 3) and `mat` (N, 3) = metallic, roughness, glow."""

    def __init__(self, n):
        self.own, self.enemy = np.zeros((n, 3), F), np.zeros((n, 3), F)
        self.mat = np.zeros((n, 3), F)


def curvature(v, f, n, blur=2):
    """Signed bend per vertex (1 / radius): > 0 on edges, < 0 in recesses."""
    q = f if f.shape[1] == 4 else np.concatenate([f, f[:, :1]], 1)
    e = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]], q[:, [3, 0]]])
    e = e[e[:, 0] != e[:, 1]]
    e = np.concatenate([e, e[:, ::-1]])
    cnt = np.bincount(e[:, 0], minlength=len(v)).astype(F) + 1e-6
    d = v[e[:, 1]] - v[e[:, 0]]
    h2 = np.einsum("ij,ij->i", d, d)
    k = -2 * np.einsum("ij,ij->i", d, n[e[:, 0]]) / np.maximum(h2, 1e-9)
    k = np.bincount(e[:, 0], k, len(v)) / cnt
    for _ in range(blur):
        k = 0.5 * k + 0.5 * np.bincount(e[:, 0], k[e[:, 1]], len(v)) / cnt
    return k.astype(F)


def occlusion(s, v, n, reach=(0.03, 0.08, 0.16)):
    """How much a field hides its own surface: 0 open, 1 deep inside."""
    o = np.zeros(len(v), F)
    for h in reach:
        o += np.clip(1 - s(v + n * h) / h, 0, 1)
    return np.clip(o / len(reach) * 1.25, 0, 1)


def mask(region, v):
    """0..1 of a region: a field (inside = 1), a function of the points, or an array."""
    if isinstance(region, S):
        return step(region(v), 0.004, -0.004)
    return np.clip(region(v) if callable(region) else region, 0, 1).astype(F)


def paint(v, f, n, base, over=(), ao=None, edge=1.0, wash=1.0, size=1.0, seed=0, shade=None):
    """Colours for a mesh. `over`: list of (region, paint[, strength]) laid on top in order. `ao`: field for the
    dark recesses. `edge`, `wash`: strength of light edges and dark recesses. `size`: width of the details that
    count as edges (bigger = only big forms). `shade`: function points -> factor for the brightness."""
    out = Skin(len(v))
    fine, wide = curvature(v, f, n, 2), curvature(v, f, n, 10)
    e = np.clip(step(fine * size, 14, 70) * 0.7 + step(wide * size, 7, 34) * 0.6, 0, 1)
    r = np.clip(step(-fine * size, 8, 60) * 0.6 + step(-wide * size, 4, 26) * 0.7, 0, 1)
    if ao is not None:
        r = np.clip(r + occlusion(ao, v, n) * 0.75, 0, 1)
    layers = [(None, base, 1.0)] + [(o[0], o[1], o[2] if len(o) > 2 else 1.0) for o in over]
    for region, name, strength in layers:
        m = np.ones(len(v), F) if region is None else mask(region, v) * strength
        if not m.any():
            continue
        for team, dst in (("own", out.own), ("enemy", out.enemy)):
            c, kind, glow = resolve(name, team)
            metal, rough, ke, kr, amount, scale = KINDS[kind]
            if kind == "glow":
                col = np.broadcast_to(c, (len(v), 3)).copy()
            else:
                mot = noise(v, scale, seed + 5, 3) * amount + noise(v, scale * 0.35, seed + 9, 2) * amount
                col = c * (1 + mot[:, None] * 1.4)
                col = col + (dark_of(c) - col) * (r * kr * wash)[:, None]
                col = col + (light_of(c) - col) * np.clip(e * ke * edge * (1 - r * 0.7), 0, 1)[:, None]
                if shade is not None:
                    col = col * shade(v)[:, None]
            dst += (np.clip(col, 0, 1) - dst) * m[:, None]
        rough = np.full(len(v), rough, F)
        if kind in ("metal", "worn"):
            rough = np.clip(rough + noise(v, 20, seed + 3, 2) * 0.12 + r * 0.2, 0.1, 1)
        want = np.stack([np.full(len(v), metal, F) * (1 - 0.6 * r), rough, np.full(len(v), glow, F)], 1)
        out.mat += (want - out.mat) * m[:, None]
    return out


# ---- the one material -----------------------------------------------------------------------


def material(name="mini", alpha=None):
    """Reads the vertex colours. `mat.node_tree.nodes['team']` switches between the teams (0 own, 1 enemy)."""
    import bpy

    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    new, link = nt.nodes.new, nt.links.new

    def attr(n):
        a = new("ShaderNodeAttribute")
        a.attribute_name = n
        return a

    team = new("ShaderNodeValue")
    team.name = "team"
    team.outputs[0].default_value = 0
    mix = new("ShaderNodeMix")
    mix.data_type = "RGBA"
    link(team.outputs[0], mix.inputs[0])
    link(attr("own").outputs["Color"], mix.inputs[6])
    link(attr("enemy").outputs["Color"], mix.inputs[7])
    # Zenithal light, as sprayed on a miniature from above: undersides darker and cooler.
    geo, sep, ramp = new("ShaderNodeNewGeometry"), new("ShaderNodeSeparateXYZ"), new("ShaderNodeValToRGB")
    link(geo.outputs["Normal"], sep.inputs[0])
    half = new("ShaderNodeMath")
    half.operation = "MULTIPLY_ADD"
    half.inputs[1].default_value = half.inputs[2].default_value = 0.5
    link(sep.outputs["Z"], half.inputs[0])
    link(half.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.05, (0.34, 0.32, 0.46, 1)
    e[1].position, e[1].color = 0.95, (1.22, 1.18, 1.1, 1)
    ramp.color_ramp.elements.new(0.5).color = (0.80, 0.80, 0.86, 1)
    mul = new("ShaderNodeMix")
    mul.data_type, mul.blend_type, mul.clamp_result = "RGBA", "MULTIPLY", False
    mul.inputs[0].default_value = 1
    link(mix.outputs[2], mul.inputs[6])
    link(ramp.outputs[0], mul.inputs[7])
    p, out = new("ShaderNodeBsdfPrincipled"), new("ShaderNodeOutputMaterial")
    link(mul.outputs[2], p.inputs["Base Color"])
    split = new("ShaderNodeSeparateColor")
    link(attr("mat").outputs["Color"], split.inputs[0])
    link(split.outputs[0], p.inputs["Metallic"])
    link(split.outputs[1], p.inputs["Roughness"])
    link(split.outputs[2], p.inputs["Emission Strength"])
    link(mix.outputs[2], p.inputs["Emission Color"])
    p.inputs["Specular IOR Level"].default_value = 0.35
    if alpha is None:
        link(p.outputs[0], out.inputs[0])
    else:  # see-through figures: the attribute "alpha" of the vertices
        tr, blend = new("ShaderNodeBsdfTransparent"), new("ShaderNodeMixShader")
        link(attr("alpha").outputs["Fac"], blend.inputs[0])
        link(tr.outputs[0], blend.inputs[1])
        link(p.outputs[0], blend.inputs[2])
        link(blend.outputs[0], out.inputs[0])
    return m
