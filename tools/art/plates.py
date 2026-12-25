# SPDX-License-Identifier: GPL-3.0-or-later
"""Finished plates of the battlefields for the app: rim blended into the canvas colour, WebP."""
import importlib
import json
import os
import pathlib

import numpy as np
from PIL import Image

from rr import sprites
from rr.board import HIGH, WIDE

HERE = pathlib.Path(__file__).resolve().parent
CACHE = pathlib.Path(os.environ.get("RR_ARENA_CACHE", pathlib.Path.home() / ".cache" / "rr-art"))

APP = HERE.parents[1] / "apps" / "web"
FOLDER = APP / "public" / "assets" / "arenas"
MANIFEST = APP / "src" / "render" / "art" / "arenas.json"
QUALITY = 78
#: width of the smaller picture behind the title screen
TITLE = 640


def fade(img, color, cells=1.6):
    """The outer cells run out into the plain colour around the plate."""
    a = np.asarray(img.convert("RGB"), np.float32)
    h, w, _ = a.shape
    px = w / WIDE
    x, y = np.arange(w) / px, np.arange(h) / px
    d = np.minimum(np.minimum(x, WIDE - x)[None, :], np.minimum(y, HIGH - y)[:, None]) / cells
    k = np.clip(d, 0, 1)
    k = (k * k * (3 - 2 * k))[..., None]
    c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    return Image.fromarray((a * k + c * (1 - k) + 0.5).astype(np.uint8))


def publish(names):
    FOLDER.mkdir(parents=True, exist_ok=True)
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    out = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    for n in names:
        src = CACHE / "arenas" / f"{n}.png"
        if not src.exists():
            continue
        canvas = importlib.import_module(f"arenas.{n}").CANVAS
        img = fade(Image.open(src), canvas)
        big = sprites.webp(img, QUALITY)
        small = sprites.webp(img.resize((TITLE, TITLE * HIGH // WIDE), Image.LANCZOS), 72)
        for old in FOLDER.glob(f"{n}*.webp"):
            old.unlink()
        files = dict(file=f"{n}.{sprites.digest(big)}.webp", title=f"{n}-title.{sprites.digest(small)}.webp")
        (FOLDER / files["file"]).write_bytes(big)
        (FOLDER / files["title"]).write_bytes(small)
        life = json.loads((CACHE / "arenas" / f"{n}.life.json").read_text())
        out[n] = dict(**files, cell=img.width // WIDE, cols=WIDE, rows=HIGH, canvas=canvas, life=life)
        print(n, len(big) // 1024, "KB,", len(small) // 1024, "KB")
    MANIFEST.write_text(json.dumps(out, separators=(",", ":")) + "\n")
