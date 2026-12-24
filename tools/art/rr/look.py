# SPDX-License-Identifier: GPL-3.0-or-later
"""Materials, outline and light: the one look all figures and arenas share."""
import bpy

OUTLINE = (0x1E, 0x14, 0x38)
#: main, dark, light of the two teams (palette.ts)
TEAMS = {
    "own": dict(team="#3b78f0", team_dark="#1f449f", team_light="#8fbcff"),
    "enemy": dict(team="#ff6428", team_dark="#ab330c", team_light="#ffb47c"),
}


def lin(c):
    """'#rrggbb', 0xrrggbb or a triple 0..255 to linear RGBA."""
    if isinstance(c, str):
        c = int(c.lstrip("#"), 16)
    if isinstance(c, int):
        c = ((c >> 16) & 255, (c >> 8) & 255, c & 255)
    f = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(v / 255) for v in c) + (1.0,)


#: name -> (colour, kind). Kinds: cloth, metal, gold, skin, bone, wood, leather, stone, glow, gem, fur
MATERIALS = {
    "steel": ("#c3cbdc", "metal"), "steel_dark": ("#77819d", "metal"), "iron": ("#565d77", "metal"),
    "gold": ("#ffc23a", "metal"), "bronze": ("#c9803a", "metal"),
    "skin": ("#f6bd8a", "skin"), "skin_dark": ("#d58f5c", "skin"), "blush": ("#ef8d72", "skin"),
    "bone": ("#f4e9c9", "bone"), "bone_dark": ("#c9b586", "bone"),
    "wood": ("#a8642c", "wood"), "wood_dark": ("#6d3d1a", "wood"),
    "leather": ("#7d4b28", "leather"), "leather_dark": ("#4c2c1a", "leather"),
    "cream": ("#fff1cd", "cloth"), "white": ("#ffffff", "gloss"), "pupil": ("#17122b", "gloss"),
    "dark": ("#2a2342", "cloth"), "black": ("#191329", "cloth"), "mouth": ("#5a1c30", "cloth"),
    "tooth": ("#fffbea", "gloss"), "red": ("#e2383d", "cloth"), "green": ("#46b04e", "cloth"),
    "green_dark": ("#2c7a3b", "cloth"),
}


def _principled(m):
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    p = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(p.outputs[0], out.inputs[0])
    return nt, p


def _ramped_color(nt, color, strength):
    """Painted light: surfaces facing up get lighter and warmer, facing down darker and cooler."""
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Normal"], sep.inputs[0])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -0.75
    mr.inputs["From Max"].default_value = 0.85
    mr.interpolation_type = "SMOOTHSTEP"
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    r, g, b, _ = color
    s = strength
    lo = (r * (1 - 0.62 * s), g * (1 - 0.66 * s), b * (1 - 0.45 * s), 1)
    hi = (min(1, r * (1 + 0.22 * s) + 0.02 * s), min(1, g * (1 + 0.2 * s) + 0.015 * s), min(1, b * (1 + 0.1 * s)), 1)
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, lo
    e[1].position, e[1].color = 1.0, hi
    mid = ramp.color_ramp.elements.new(0.52)
    mid.color = color
    nt.links.new(mr.outputs[0], ramp.inputs[0])
    return ramp.outputs[0]


def material(name, color, kind="cloth", glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt, p = _principled(m)
    c = lin(color)
    i = p.inputs
    i["Specular IOR Level"].default_value = 0.3
    if kind == "glow":
        i["Base Color"].default_value = c
        i["Emission Color"].default_value = c
        i["Emission Strength"].default_value = glow or 1.0
        i["Roughness"].default_value = 0.4
        return m
    strength = {"metal": 0.55, "gloss": 0.15, "skin": 0.6, "bone": 0.8, "gem": 0.5}.get(kind, 0.9)
    nt.links.new(_ramped_color(nt, c, strength), i["Base Color"])
    if kind == "metal":
        i["Metallic"].default_value = 0.72
        i["Roughness"].default_value = 0.3
        i["Specular IOR Level"].default_value = 0.6
    elif kind == "gloss":
        i["Roughness"].default_value = 0.12
        i["Specular IOR Level"].default_value = 0.5
    elif kind == "gem":
        i["Roughness"].default_value = 0.12
        i["Specular IOR Level"].default_value = 0.8
        i["Emission Color"].default_value = c
        i["Emission Strength"].default_value = glow or 0.35
    else:
        i["Roughness"].default_value = {"skin": 0.55, "bone": 0.42, "leather": 0.55, "stone": 0.85,
                                        "wood": 0.6, "chitin": 0.22}.get(kind, 0.8)
        if kind in ("cloth", "fur"):
            i["Sheen Weight"].default_value = 0.25
        if kind == "chitin":
            i["Coat Weight"].default_value = 0.6
            i["Coat Roughness"].default_value = 0.1
    scale, amount = {"stone": (6, 0.5), "wood": (9, 0.35), "leather": (16, 0.25), "fur": (14, 0.7),
                     "cloth": (22, 0.12), "metal": (7, 0.1), "bone": (8, 0.12)}.get(kind, (0, 0))
    if scale:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = 2
        b = nt.nodes.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = amount
        b.inputs["Distance"].default_value = 0.03
        nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
        nt.links.new(n.outputs[0], b.inputs["Height"])
        nt.links.new(b.outputs[0], i["Normal"])
    return m


def outline_material():
    """Seen only from behind, so the hull shows as a dark line around the part inside it."""
    m = bpy.data.materials.new("outline")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    new, link = nt.nodes.new, nt.links.new
    out, mix = new("ShaderNodeOutputMaterial"), new("ShaderNodeMixShader")
    em, tr, geo = new("ShaderNodeEmission"), new("ShaderNodeBsdfTransparent"), new("ShaderNodeNewGeometry")
    em.inputs[0].default_value = lin(OUTLINE)
    link(geo.outputs["Backfacing"], mix.inputs[0])
    link(em.outputs[0], mix.inputs[1])
    link(tr.outputs[0], mix.inputs[2])
    link(mix.outputs[0], out.inputs[0])
    return m


def lights(scene, collection):
    """Warm key from the upper left, cool rim from behind on the right, soft sky with a bright band
    for the reflections on metal."""
    from math import radians as r

    def sun(name, color, energy, rot, angle):
        d = bpy.data.lights.new(name, "SUN")
        d.color, d.energy, d.angle = lin(color)[:3], energy, r(angle)
        o = bpy.data.objects.new(name, d)
        o.rotation_euler = [r(a) for a in rot]
        collection.objects.link(o)

    sun("key", "#fff0d2", 3.3, (42, 0, -38), 12)
    sun("rim", "#86aaff", 2.6, (-62, 0, -36), 10)
    w = bpy.data.worlds.new("w")
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    new, link = nt.nodes.new, nt.links.new
    out, bg, tc, sep, ramp = (new("ShaderNodeOutputWorld"), new("ShaderNodeBackground"),
                              new("ShaderNodeTexCoord"), new("ShaderNodeSeparateXYZ"),
                              new("ShaderNodeValToRGB"))
    mr = new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -1
    link(tc.outputs["Generated"], sep.inputs[0])
    link(sep.outputs["Z"], mr.inputs["Value"])
    link(mr.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, lin("#4a3a6a")
    e[1].position, e[1].color = 1.0, lin("#a9c4ff")
    for pos, col in ((0.42, "#6f5f95"), (0.55, "#d8c8d8"), (0.68, "#fff4e0"), (0.8, "#c6d6ff")):
        ramp.color_ramp.elements.new(pos).color = lin(col)
    link(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.72
    link(bg.outputs[0], out.inputs[0])
