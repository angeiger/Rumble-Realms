# SPDX-License-Identifier: GPL-3.0-or-later
"""Builds the pictures of the figures.

  python tools/art/build.py --unit knight --preview        a few big pictures for a first look
  python tools/art/build.py --unit knight                  all clips, both teams, contact sheet
  python tools/art/build.py --all --publish                everything, copied into the app

Raw pictures stay in the cache folder outside the repository (RR_ART_CACHE).
"""
import argparse
import importlib
import json
import os
import pathlib
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
CACHE = pathlib.Path(os.environ.get("RR_ART_CACHE", pathlib.Path.home() / ".cache" / "rr-art"))

#: clip -> number of pictures; loops do not repeat the first picture at the end
CLIPS = {"idle": 6, "walk": 8, "attack": 8, "death": 8}
LOOPS = {"idle", "walk"}


def clips_of(unit):
    """Clips of a figure and their number of pictures; 0 switches a clip off."""
    return {c: n for c, n in {**CLIPS, **getattr(unit, "CLIPS", {})}.items() if n}


def jobs_of(unit):
    """All pictures of a figure: (clip, view, index, t)."""
    clips = clips_of(unit)
    for clip, n in clips.items():
        views = getattr(unit, "VIEWS", {}).get(clip, ("front",) if clip == "death" else ("front", "back"))
        loop = clip in LOOPS or clip in getattr(unit, "LOOPS", ())
        for view in views:
            for i in range(n):
                yield clip, view, i, i / n if loop else i / (n - 1)


def load_unit(name):
    return importlib.import_module(f"units.{name}").Unit()


def render_unit(name, team, only=None, threads=1, samples=20):
    from rr import rig, stage

    unit = load_unit(name)
    scene = stage.new_scene(samples, threads)
    stage.camera(scene)
    doll = rig.Doll(team, scene)
    unit.build(doll)
    out = CACHE / name / team
    out.mkdir(parents=True, exist_ok=True)
    meta = {}
    for clip, view, i, t in jobs_of(unit):
        if only and clip not in only:
            continue
        doll.reset()
        unit.pose(doll, clip, t, view)
        doll.apply(stage.base(view))
        doll.cut(getattr(unit, "cut_at_ground", lambda c: False)(clip))
        meta[f"{clip}.{view}.{i}"] = anchors(unit, doll, view)
        stage.render(scene, out / f"{clip}.{view}.{i}.png")
    path = out / "meta.json"
    old = json.loads(path.read_text()) if path.exists() else {}
    path.write_text(json.dumps({**old, **meta}))


def anchors(unit, doll, view):
    from mathutils import Vector

    from rr import stage

    j, at = getattr(unit, "TIP", ("body", (0, -0.4, 0.3)))
    h, hat = getattr(unit, "TOP", ("head", (0, 0, 0.95)))
    tip = stage.project(doll.joints[j].world @ Vector(at), view)
    head = stage.project(doll.joints[h].world @ Vector(hat), view)
    return dict(tip=[round(v, 1) for v in tip], head=[round(v, 1) for v in head])


def render_portrait(name, team, threads=2, samples=32, size=1024, path=None):
    from rr import rig, stage

    unit = load_unit(name)
    scene = stage.new_scene(samples, threads, True)
    p = dict(frame=2.75, ground=(0.5, 0.9), yaw=24, elevation=14)
    p.update(getattr(unit, "PORTRAIT", {}))
    stage.camera(scene, p["frame"], p["ground"], p["elevation"], size)
    doll = rig.Doll(team, scene)
    unit.build(doll)
    doll.reset()
    unit.pose(doll, "portrait", 0, "front")
    doll.apply(stage.base(p["yaw"]))
    out = path or CACHE / name / team / "portrait.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    stage.render(scene, out)
    return out


def preview(name, team="own", poses=None):
    """Four big pictures side by side: portrait, front, back and any poses `clip:t:view`."""
    from PIL import Image

    from rr import rig, sprites, stage

    unit = load_unit(name)
    scene = stage.new_scene(12, 4)
    px = stage.camera(scene, px=480)
    doll = rig.Doll(team, scene)
    unit.build(doll)
    d = CACHE / "preview"
    d.mkdir(parents=True, exist_ok=True)
    tiles = []
    for p in poses or ["idle:0:front", "idle:0:back"]:
        clip, t, view = p.split(":")
        doll.reset()
        unit.pose(doll, clip, float(t), view)
        doll.apply(stage.base(view))
        doll.cut(getattr(unit, "cut_at_ground", lambda c: False)(clip))
        f = d / f"{name}.tmp.png"
        stage.render(scene, f)
        k = px / (stage.FRAME * stage.PPU)
        img = sprites.contour(sprites.grade(sprites.load(f)), sprites.OUTER * k)
        tiles.append(sprites.to_image(img))
    n = len(tiles)
    cols = min(n, 4)
    rows = -(-n // cols)
    crop = (68, 30, 412, 420)
    w, h = crop[2] - crop[0], crop[3] - crop[1]
    sheet = Image.new("RGBA", (cols * w, rows * h), (116, 170, 92, 255))
    small = Image.new("RGBA", (cols * 212, rows * 212), (116, 170, 92, 255))
    for i, im in enumerate(tiles):
        x, y = i % cols, i // cols
        sheet.alpha_composite(im.crop(crop), (x * w, y * h))
        small.alpha_composite(im.resize((211, 211), Image.LANCZOS), (x * 212, y * 212))
    out = d / f"{name}.png"
    if small.width <= sheet.width:
        both = Image.new("RGBA", (sheet.width, sheet.height + small.height), (116, 170, 92, 255))
        both.paste(sheet, (0, 0))
        both.paste(small, (0, sheet.height))
        sheet = both
    sheet.convert("RGB").save(out)
    print(out)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--unit", action="append", default=[])
    a.add_argument("--all", action="store_true")
    a.add_argument("--preview", action="store_true")
    a.add_argument("--poses", nargs="*")
    a.add_argument("--team", default=None)
    a.add_argument("--clips", nargs="*")
    a.add_argument("--portrait", action="store_true")
    a.add_argument("--worker", action="store_true", help=argparse.SUPPRESS)
    a.add_argument("--jobs", type=int, default=4)
    a.add_argument("--no-render", action="store_true")
    a.add_argument("--publish", action="store_true")
    o = a.parse_args()
    if o.preview:
        for u in o.unit:
            preview(u, o.team or "own", o.poses)
        return
    if o.worker:
        t0 = time.time()
        if o.portrait:
            render_portrait(o.unit[0], o.team)
        else:
            render_unit(o.unit[0], o.team, o.clips)
        print(f"{o.unit[0]} {o.team}: {time.time() - t0:.0f} s", flush=True)
        return
    from sheets import UNITS, contact, publish_all

    units = UNITS if o.all else o.unit
    if not o.no_render:
        run([[u, t, p] for u in units for t in (o.team and [o.team] or ("own", "enemy"))
             for p in ((False, True) if not o.clips else (False,))], o)
    for u in units:
        print(contact(u))
    if o.publish:
        publish_all(units)


def run(tasks, o):
    """Every task in its own process (Blender never gives memory back), `--jobs` at a time."""
    running = []
    while tasks or running:
        while tasks and len(running) < o.jobs:
            u, t, portrait = tasks.pop(0)
            cmd = [sys.executable, __file__, "--worker", "--unit", u, "--team", t]
            cmd += ["--portrait"] if portrait else []
            cmd += ["--clips", *o.clips] if o.clips else []
            running.append(subprocess.Popen(cmd))
        done = [p for p in running if p.poll() is not None]
        for p in done:
            if p.returncode:
                sys.exit(f"failed: {' '.join(p.args)}")
            running.remove(p)
        time.sleep(0.2)


if __name__ == "__main__":
    main()
