# SPDX-License-Identifier: GPL-3.0-or-later
"""Renders the figures and puts them into the app. Method and style: GUIDE.md.

  python tools/art/build.py knight                    all clips, both teams, contact sheet
  python tools/art/build.py knight --clips attack     only these clips again
  python tools/art/build.py knight --publish          afterwards sheets and cards into the app
  python tools/art/build.py --all --no-render --publish

Raw pictures stay in the cache folder outside the repository (RR_ART_CACHE). A clip whose figure has not changed is not
rendered again; --force does it anyway.
"""
import argparse
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # several processes share the cores
CACHE = pathlib.Path(os.environ.get("RR_ART_CACHE", pathlib.Path.home() / ".cache" / "rr-hero"))
UNITS = ["archer", "knight", "tnt", "skeleton", "healer", "musketeer", "bat", "assassin", "berserker", "shroomling", "pyromancer",
         "necromancer", "beetle", "golem", "frost_shaman", "whelp", "zombie", "ghost", "mini_golem", "summoned_skeleton"]
TEAMS = ("own", "enemy")


def stamp(name):
    """Changes whenever the kit or the figure (or one it builds on) changes."""
    h, todo, seen = hashlib.sha256(), [name], set()
    for f in sorted((HERE / "hero").glob("*.py")):
        if f.name != "sprites.py":
            h.update(f.read_bytes())
    while todo:
        n = todo.pop()
        if n in seen:
            continue
        seen.add(n)
        text = (HERE / "figures" / f"{n}.py").read_text()
        h.update(text.encode())
        todo += [line.split()[1].split(".")[1] for line in text.splitlines() if line.startswith("from figures.")]
    return h.hexdigest()[:16]


def render_clip(name, clip, samples, threads):
    """All pictures of a clip in both teams, `clip.view.i.png`, and their anchor points."""
    from hero import stage
    from hero.figure import load

    fig = load(name, CACHE / "parts")
    scene = stage.new_scene(samples, threads)
    stage.camera(scene)
    fig.link(scene)
    c = fig.clips()[clip]
    stage.floor(scene, c.ground)
    meta = dict(n=c.n, loop=c.loop, views=list(c.views), points={}, way=getattr(fig, "CELL_WAY", 1.0) * fig.SCALE,
                hit=fig.HIT, quality=fig.QUALITY)
    for t in TEAMS:
        (CACHE / name / t).mkdir(parents=True, exist_ok=True)
    for i, b in enumerate(fig.bake(c)):
        fig.show(b)
        tip, top = fig.anchor(fig.TIP or fig.TOP), fig.anchor(fig.TOP)
        for v in c.views:
            fig.orient(stage.base(v))
            meta["points"][f"{v}.{i}"] = [round(float(x), 1) for x in (*stage.project(top, v), *stage.project(tip, v))]
            for t in TEAMS:
                stage.team(t)
                stage.render(scene, CACHE / name / t / f"{clip}.{v}.{i}.png")
    (CACHE / name / f"{clip}.json").write_text(json.dumps(meta))


def render_portrait(name, samples, threads):
    from hero import stage
    from hero.figure import Clip, load

    fig = load(name, CACHE / "parts")
    scene = stage.new_scene(samples, threads, True)
    fig.link(scene)
    pose, wind = fig.portrait()
    fig.show(fig.bake(Clip(1, 0.05, lambda f: pose, wind=wind, warm=1.2))[0])
    cam = {**stage.PORTRAIT, **fig.PORTRAIT}
    fig.orient(stage.base(cam.pop("yaw")))
    stage.portrait_camera(scene, **{**cam, "px": 1024})
    for t in TEAMS:
        (CACHE / name / t).mkdir(parents=True, exist_ok=True)
        stage.team(t)
        stage.render(scene, CACHE / name / t / "portrait.png")
    (CACHE / name / "portrait.json").write_text("{}")


def clip_names(name):
    """Names of the clips, asked in a process of its own (Blender keeps its memory)."""
    code = f"import sys; sys.path.insert(0, {str(HERE)!r}); from hero.figure import load; " \
           f"print('CLIPS', *load({name!r}, {str(CACHE / 'parts')!r}).clips())"
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True)
    lines = [x for x in out.stdout.splitlines() if x.startswith("CLIPS ")]
    if not lines:
        raise SystemExit(f"{name}: {out.stderr[-2000:]}")
    return lines[0].split()[1:]


def run(tasks, jobs, samples):
    """Every clip in its own process, `jobs` at a time; the longest first."""
    running = []
    while tasks or running:
        while tasks and len(running) < jobs:
            u, c, mark = tasks.pop(0)
            cmd = [sys.executable, __file__, u, "--worker", c, "--samples", str(samples)]
            running.append((subprocess.Popen(cmd), u, c, mark, time.time()))
        for r in [r for r in running if r[0].poll() is not None]:
            p, u, c, mark, t0 = r
            if p.returncode:
                sys.exit(f"failed: {u} {c}")
            (CACHE / u / f"{c}.stamp").write_text(mark)
            print(f"{u} {c}: {time.time() - t0:.0f} s", flush=True)
            running.remove(r)
        time.sleep(0.2)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("unit", nargs="*")
    a.add_argument("--all", action="store_true")
    a.add_argument("--clips", nargs="*")
    a.add_argument("--jobs", type=int, default=3)
    a.add_argument("--samples", type=int, default=16)
    a.add_argument("--no-render", action="store_true")
    a.add_argument("--force", action="store_true")
    a.add_argument("--publish", action="store_true")
    a.add_argument("--worker", help=argparse.SUPPRESS)
    o = a.parse_args()
    if o.worker:
        if o.worker == "portrait":
            render_portrait(o.unit[0], 48, 2)
        else:
            render_clip(o.unit[0], o.worker, o.samples, 1)
        return
    units = [u for u in UNITS if (HERE / "figures" / f"{u}.py").exists()] if o.all else o.unit
    if not o.no_render:
        tasks = []
        for u in units:
            mark = stamp(u)
            for c in o.clips or [*clip_names(u), "portrait"]:
                done = CACHE / u / f"{c}.stamp"
                if o.force or o.clips or not done.exists() or done.read_text() != mark:
                    tasks.append((u, c, mark))
        weight = {"walk": 0, "attack": 0, "special": 1, "idle": 2, "death": 3, "portrait": 4}
        tasks.sort(key=lambda t: weight.get(t[1], 1))
        run(tasks, o.jobs, o.samples)
    from sheets import contact, publish_all

    if not (o.no_render and o.publish):
        for u in units:
            print(contact(u))
    if o.publish:
        publish_all(units)


if __name__ == "__main__":
    main()
