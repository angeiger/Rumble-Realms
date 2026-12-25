# SPDX-License-Identifier: GPL-3.0-or-later
"""Checks with the published sprites, no Blender needed.

  python tools/art/check.py line            every figure at the same scale, both teams and views
  python tools/art/check.py blind [arena]   numbered figures in game size on the arena + a key file
  python tools/art/check.py colour          the line as people with red-green weakness see it
Pictures go to the cache (`check/`)."""
import json
import pathlib
import random
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ASSETS = HERE.parents[1] / "apps/web/public/assets"
ART = HERE.parents[1] / "apps/web/src/render/art"
OUT = pathlib.Path.home() / ".cache/rr-hero/check"
#: device pixels per cell on a phone 412 px wide (density 2) and cells per figure width
CELL, FIGURE = 66, 1.45

UNITS = json.loads((ART / "units.json").read_text())
_sheets = {}


def picture(name, team, clip="idle", view="front", i=0, scale=1.0, flip=False):
    """One picture and its offset from the ground point."""
    u = UNITS[name]
    key = (name, team)
    if key not in _sheets:
        _sheets[key] = Image.open(ASSETS / "units" / name / u["files"][team]).convert("RGBA")
    x, y, w, h, left, top = u["clips"][clip][view][i][:6]
    scale *= 100 / u.get("px", 100)
    im = _sheets[key].crop((x, y, x + w, y + h))
    im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    left, top = left * scale, top * scale
    if flip:
        im, left = im.transpose(Image.FLIP_LEFT_RIGHT), -left - im.width
    return im, round(left), round(top)


def stamp(board, x, y, *args, **kw):
    im, left, top = picture(*args, **kw)
    board.alpha_composite(im, (max(0, x + left), max(0, y + top)))


def line():
    names = list(UNITS)
    w, h = 170, 190
    cols = 5
    rows = -(-len(names) // cols)
    out = Image.new("RGBA", (cols * w * 4, rows * h), "#74aa5c")
    d = ImageDraw.Draw(out)
    for k, n in enumerate(names):
        x0, y0 = (k % cols) * w * 4, (k // cols) * h
        d.text((x0 + 6, y0 + 4), n, fill="white")
        for j, (team, view) in enumerate((("own", "front"), ("own", "back"), ("enemy", "front"), ("enemy", "back"))):
            stamp(out, x0 + w * j + w // 2, y0 + 158, n, team, "idle", view)
    return out


def blind(arena="meadow", seed=11):
    """Every figure once per team at a random cell; the key is written next to the picture."""
    rnd = random.Random(seed)
    m = json.loads((ART / "arenas.json").read_text())[arena]
    plate = Image.open(ASSETS / "arenas" / m["file"]).convert("RGBA")
    x0, y0 = (m["cols"] - 12) // 2 * m["cell"], (m["rows"] - 24) // 2 * m["cell"]
    field = plate.crop((x0, y0, x0 + 12 * m["cell"], y0 + 24 * m["cell"])).resize((12 * CELL, 24 * CELL), Image.LANCZOS)
    todo = [(n, t) for n in UNITS for t in ("own", "enemy")]
    rnd.shuffle(todo)
    d = ImageDraw.Draw(field)
    key, scale = [], CELL * FIGURE / 100
    for k, (n, t) in enumerate(todo):
        c, r = 1 + 2 * (k % 6), 1 + (k // 6) * 3 + 1
        clip = rnd.choice(("idle", "walk"))
        view = rnd.choice(("front", "front", "back"))
        i = rnd.randrange(len(UNITS[n]["clips"][clip][view]))
        x, y = c * CELL, r * CELL + 30
        stamp(field, x, y, n, t, clip, view, i, scale, rnd.random() < 0.5)
        d.text((x - 62, y - 86), str(k + 1), fill="white", stroke_width=2, stroke_fill="black", font_size=20)
        key.append(f"{k + 1}: {n} {t} {clip} {view}")
    return field, "\n".join(key)


def weakness(img, kind):
    """Machado et al. 2009, full protanopia or deuteranopia, applied in linear light."""
    m = {"protan": [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
         "deutan": [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]]}[kind]
    a = np.asarray(img.convert("RGB")) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    lin = np.clip(lin @ np.array(m).T, 0, 1)
    a = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    return Image.fromarray((a * 255 + 0.5).astype(np.uint8))


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "line"
    OUT.mkdir(parents=True, exist_ok=True)
    if what == "blind":
        arena = sys.argv[2] if len(sys.argv) > 2 else "meadow"
        seed = int(sys.argv[3]) if len(sys.argv) > 3 else 11
        img, key = blind(arena, seed)
        img.convert("RGB").save(OUT / f"blind-{arena}.png")
        (OUT / f"key-{arena}.txt").write_text(key + "\n")
    elif what == "colour":
        base = line()
        for kind in ("protan", "deutan"):
            weakness(base, kind).save(OUT / f"line-{kind}.png")
    else:
        line().convert("RGB").save(OUT / "line.png")
    print("saved to", OUT)
