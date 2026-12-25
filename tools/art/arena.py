# SPDX-License-Identifier: GPL-3.0-or-later
"""Builds the battlefields.

  python tools/art/arena.py meadow --preview     small and quick
  python tools/art/arena.py meadow               full size into the cache
  python tools/art/arena.py meadow --life        only the places where something moves (smoke, lanterns)
  python tools/art/arena.py --publish            finished plates into the app
"""
import argparse
import importlib
import json
import pathlib
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

ARENAS = ["meadow", "swamp", "mines", "frost", "lair"]


def render(name, preview, threads=0, life=False):
    from plates import CACHE
    from rr.board import Board

    b = Board(seed=3, threads=threads, samples=16 if preview else 40, px=30 if preview else 72)
    t = time.time()
    importlib.import_module(f"arenas.{name}").build(b)
    out = CACHE / "arenas" / f"{name}{'.preview' if preview else ''}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    (out.parent / f"{name}.life.json").write_text(json.dumps(b.life))
    print(f"built in {time.time() - t:.0f} s", flush=True)
    if life:
        return
    t = time.time()
    b.render(out)
    print(out, f"{time.time() - t:.0f} s")


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("arena", nargs="*")
    a.add_argument("--preview", action="store_true")
    a.add_argument("--publish", action="store_true")
    a.add_argument("--life", action="store_true", help="only the list of places where something moves")
    a.add_argument("--threads", type=int, default=0)
    o = a.parse_args()
    if o.publish and o.arena:
        a.error("--publish takes no arena: it uses the finished plates of the cache")
    for n in o.arena:
        render(n, o.preview, o.threads, o.life)
    if o.publish:
        from plates import publish

        publish(ARENAS)
