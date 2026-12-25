# SPDX-License-Identifier: GPL-3.0-or-later
"""Scene, light, camera and rendering of single pictures."""
import math
import os

import bpy
from mathutils import Matrix

from .paint import lin

#: finished sprite pixels per unit; a human is 2 units high
PPU = 64
#: rendered this many times larger and then scaled down
SS = 2
#: size of a picture in units and where the ground point lies in it (from the left, top)
FRAME = 4.0
GROUND = (0.5, 0.72)
ELEVATION = 28
#: turn of the figure in the two views (degrees); both look to the right of the screen
YAW = {"front": 34, "back": 146}


def new_scene(samples=20, threads=0, denoise=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    c = s.cycles
    c.device, c.samples = "CPU", samples
    c.use_adaptive_sampling, c.adaptive_threshold, c.adaptive_min_samples = True, 0.03, 4
    c.use_denoising = denoise
    c.denoiser = "OPENIMAGEDENOISE"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = 3, 2, 2, 0
    c.transparent_max_bounces = 24
    c.use_light_tree = False  # three suns do not need one, and it takes half of the time
    c.sample_clamp_indirect = 3
    c.caustics_reflective = c.caustics_refractive = False
    c.pixel_filter_type, c.filter_width = "BLACKMAN_HARRIS", 1.2
    s.render.film_transparent = True
    s.render.use_persistent_data = True
    if threads:
        s.render.threads_mode, s.render.threads = "FIXED", threads
    s.view_settings.view_transform = "Standard"
    s.view_settings.look = "None"
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.render.image_settings.compression = 15
    lights(s)
    return s


def lights(scene):
    """Dramatic light of a showcase: warm key from the upper left, strong cool rim from behind on the right, a faint
    warm rim on the other side, dark sky with bright bands that polished steel reflects."""
    r = math.radians

    def sun(name, color, energy, turn, angle):
        d = bpy.data.lights.new(name, "SUN")
        d.color, d.energy, d.angle = [float(c) for c in lin(color)], energy, r(angle)
        o = bpy.data.objects.new(name, d)
        o.rotation_euler = [r(a) for a in turn]
        scene.collection.objects.link(o)

    sun("key", "#fff0d8", 4.2, (46, 0, -40), 9)
    sun("rim", "#8fb4ff", 5.0, (-66, 0, -38), 8)
    sun("rim2", "#ffc890", 1.6, (-60, 0, 50), 10)
    w = bpy.data.worlds.new("w")
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    new, link = nt.nodes.new, nt.links.new
    out, bg, tc, sep, ramp = (new("ShaderNodeOutputWorld"), new("ShaderNodeBackground"), new("ShaderNodeTexCoord"),
                              new("ShaderNodeSeparateXYZ"), new("ShaderNodeValToRGB"))
    mr = new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -1
    link(tc.outputs["Generated"], sep.inputs[0])
    link(sep.outputs["Z"], mr.inputs["Value"])
    link(mr.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (*map(float, lin("#2c2640")), 1)
    e[1].position, e[1].color = 1.0, (*map(float, lin("#8ea6d8")), 1)
    for pos, col in ((0.40, "#4a4058"), (0.52, "#8d7f86"), (0.60, "#ffeed2"), (0.68, "#7f86a8"), (0.84, "#c9d6f4")):
        ramp.color_ramp.elements.new(pos).color = (*map(float, lin(col)), 1)
    link(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.62
    link(bg.outputs[0], out.inputs[0])


def camera(scene, frame=FRAME, ground=GROUND, elevation=ELEVATION, px=None):
    """Orthographic camera; the ground point (0, 0, 0) lies at `ground` of the square picture."""
    d = bpy.data.cameras.get("cam") or bpy.data.cameras.new("cam")
    o = bpy.data.objects.get("cam")
    if o is None:
        o = bpy.data.objects.new("cam", d)
        scene.collection.objects.link(o)
    d.type, d.ortho_scale = "ORTHO", frame
    d.clip_start, d.clip_end = 0.1, 100
    e = math.radians(elevation)
    o.matrix_world = Matrix.Rotation(math.pi / 2 - e, 4, "X") @ Matrix.Translation((0, 0, 20))
    d.shift_x = 0.5 - ground[0]
    d.shift_y = ground[1] - 0.5
    scene.camera = o
    n = px or round(frame * PPU * SS)
    scene.render.resolution_x = scene.render.resolution_y = n
    scene.render.resolution_percentage = 100
    return n


#: Card picture: people from the thighs up, so that the face can be recognised; a figure may set its own (`PORTRAIT`).
PORTRAIT = dict(frame=1.72, ground=(0.5, 1.30), elevation=5, yaw=24)


def portrait_camera(scene, frame, ground, elevation, px=1024):
    return camera(scene, frame, ground, elevation, px)


def floor(scene, on):
    """Hides everything below the ground, for figures that rise from it."""
    o = bpy.data.objects.get("floor")
    if o is None:
        me = bpy.data.meshes.new("floor")
        me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
        o = bpy.data.objects.new("floor", me)
        scene.collection.objects.link(o)
        o.is_holdout = True
        o.visible_shadow = o.visible_diffuse = o.visible_glossy = False
    o.hide_render = not on


def base(view):
    return Matrix.Rotation(math.radians(YAW[view] if isinstance(view, str) else view), 4, "Z")


def team(name):
    bpy.data.materials["mini"].node_tree.nodes["team"].outputs[0].default_value = 0 if name == "own" else 1


def render(scene, path):
    scene.render.filepath = str(path)
    fd, null = os.dup(1), os.open(os.devnull, os.O_WRONLY)  # Blender is chatty
    os.dup2(null, 1)
    try:
        bpy.ops.render.render(write_still=True)
    finally:
        os.dup2(fd, 1)
        os.close(fd)
        os.close(null)


def project(p, view):
    """Posed point to sprite pixels relative to the ground point, y downwards."""
    a, e = math.radians(YAW[view]), math.radians(ELEVATION)
    x, y = p[0] * math.cos(a) - p[1] * math.sin(a), p[0] * math.sin(a) + p[1] * math.cos(a)
    return x * PPU, -(p[2] * math.cos(e) + y * math.sin(e)) * PPU
