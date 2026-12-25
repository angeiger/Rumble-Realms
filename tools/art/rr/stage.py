# SPDX-License-Identifier: GPL-3.0-or-later
"""Scene, camera and rendering of single pictures."""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix

from . import look

#: finished sprite pixels per figure unit; a figure is about 2 units high
PPU = 48
#: rendered this many times larger and then scaled down
SS = 2
#: size of a picture in figure units and where the ground point lies in it (from the left, top)
FRAME = 4.4
GROUND = (0.5, 0.70)
ELEVATION = 35
#: turn of the figure in the two views (degrees); both look to the right of the screen
YAW = {"front": 32, "back": 146}


def new_scene(samples=24, threads=0, denoise=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    c = s.cycles
    c.device, c.samples = "CPU", samples
    # Most of a picture is empty; those pixels stop after a few samples.
    c.use_adaptive_sampling, c.adaptive_threshold, c.adaptive_min_samples = True, 0.03, 4
    # Sprites are scaled down, which removes the noise already; denoising would take most of the time.
    c.use_denoising = denoise
    c.denoiser = "OPENIMAGEDENOISE"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = 4, 2, 2, 2
    c.transparent_max_bounces = 40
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
    look.lights(s, s.collection)
    return s


def camera(scene, frame=FRAME, ground=GROUND, elevation=ELEVATION, px=None, look_z=0.0):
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


def base(view):
    return Matrix.Rotation(math.radians(YAW[view] if isinstance(view, str) else view), 4, "Z")


def render(scene, path):
    scene.render.filepath = str(path)
    # Blender is chatty: its messages go nowhere.
    fd, null = os.dup(1), os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 1)
    try:
        bpy.ops.render.render(write_still=True)
    finally:
        os.dup2(fd, 1)
        os.close(fd)
        os.close(null)


def project(point, view, frame=FRAME, ground=GROUND, elevation=ELEVATION):
    """Figure point (after posing) to sprite pixels relative to the ground point, y downwards."""
    p = base(view) @ point
    e = math.radians(elevation)
    return p.x * PPU, -(p.z * math.cos(e) + p.y * math.sin(e)) * PPU


def seed_everything():
    np.random.seed(7)
