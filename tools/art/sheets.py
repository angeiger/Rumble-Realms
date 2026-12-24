# SPDX-License-Identifier: GPL-3.0-or-later
"""Contact sheets for looking at the result, and the sprite sheets for the app."""
import json

from PIL import Image, ImageDraw

from build import CACHE, CLIPS, HERE, LOOPS, jobs_of, load_unit
from rr import sprites, stage

UNITS = ["archer", "knight", "tnt", "skeleton", "healer", "musketeer", "bat", "assassin", "berserker",
         "shroomling", "pyromancer", "necromancer", "beetle", "golem", "frost_shaman", "whelp", "zombie",
         "ghost", "mini_golem", "summoned_skeleton"]
TEAMS = ("own", "enemy")
APP = HERE.parents[1] / "apps" / "web"
ASSETS = APP / "public" / "assets" / "units"
MANIFEST = APP / "src" / "render" / "art" / "units.json"
GROUNDS = ("#74aa5c", "#6f7d5a", "#8b8399", "#a6bcd2", "#5d5469")
PORTRAIT = 512


def frames(name, team):
    """All finished pictures of a figure: key -> (picture, left, top) relative to the ground point."""
    unit = load_unit(name)
    floor = getattr(unit, "CONTOUR_FLOOR", 0.0)
    out = {}
    gx, gy = stage.GROUND[0] * stage.FRAME * stage.PPU, stage.GROUND[1] * stage.FRAME * stage.PPU
    for clip, view, i, _ in jobs_of(unit):
        key = f"{clip}.{view}.{i}"
        path = CACHE / name / team / f"{key}.png"
        if not path.exists():
            continue
        img = sprites.finish(path, stage.SS, floor=floor)
        x0, y0, x1, y1 = sprites.bounds(img)
        out[key] = (sprites.to_image(img[y0:y1, x0:x1]), x0 - gx, y0 - gy)
    return out


def paste(sheet, frame, x, y, k=1.0):
    im, ox, oy = frame
    if k != 1.0:
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    sheet.alpha_composite(im, (round(x + ox * k), round(y + oy * k)))


def contact(name):
    """Both teams, both views, all clips as rows; below in game size on the five grounds."""
    unit = load_unit(name)
    clips = {**CLIPS, **getattr(unit, "CLIPS", {})}
    cell, cols = 150, max(max(clips.values()), 8)
    data = {t: frames(name, t) for t in TEAMS}
    rows = [(t, c, v) for t in TEAMS for c in clips for v in ("front", "back")
            if f"{c}.{v}.0" in data[t]]
    sheet = Image.new("RGBA", (cols * cell, len(rows) * cell + 340), "#74aa5c")
    draw = ImageDraw.Draw(sheet)
    for r, (t, c, v) in enumerate(rows):
        draw.rectangle((0, r * cell, sheet.width, (r + 1) * cell), "#74aa5c" if r % 2 else "#6da156")
        for i in range(clips[c]):
            f = data[t].get(f"{c}.{v}.{i}")
            if f:
                paste(sheet, f, i * cell + cell // 2, r * cell + 118)
        draw.text((4, r * cell + 3), f"{name} {t} {c} {v}", "white")
    y = len(rows) * cell
    k = 66 * 1.3 / 100
    w = sheet.width // 5
    for g, color in enumerate(GROUNDS):
        draw.rectangle((g * w, y, (g + 1) * w, y + 340), color)
        for a, t in enumerate(TEAMS):
            for b, v in enumerate(("front", "back")):
                f = data[t].get(f"idle.{v}.0")
                if f:
                    paste(sheet, f, g * w + w * (0.27 + 0.46 * b), y + 90 + a * 105, k)
    for a, t in enumerate(TEAMS):
        p = CACHE / name / t / "portrait.png"
        if p.exists():
            im = sprites.to_image(sprites.finish(p, 2, outer=2.5)).resize((130, 130), Image.LANCZOS)
            sheet.alpha_composite(im, (20 + a * 140, y + 205))
    out = CACHE / "contact" / f"{name}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out)
    return out


def number(v):
    return int(round(v))


def publish(name):
    """Sheets of both teams plus the entry for the manifest. Both teams share one layout."""
    unit = load_unit(name)
    clips = {**CLIPS, **getattr(unit, "CLIPS", {})}
    data = {t: frames(name, t) for t in TEAMS}
    keys = list(data["own"])
    assert keys == list(data["enemy"]), f"{name}: pictures are missing"
    boxes = {}
    for k in keys:
        a, b = data["own"][k], data["enemy"][k]
        x0, y0 = min(a[1], b[1]), min(a[2], b[2])
        x1 = max(a[1] + a[0].width, b[1] + b[0].width)
        y1 = max(a[2] + a[0].height, b[2] + b[0].height)
        boxes[k] = (x0, y0, round(x1 - x0), round(y1 - y0))
    width, height, places = sprites.pack([(b[2], b[3]) for b in boxes.values()])
    files, folder = {}, ASSETS / name
    folder.mkdir(parents=True, exist_ok=True)
    keep = set()
    for t in TEAMS:
        sheet = Image.new("RGBA", (width, height))
        for (k, b), (x, y) in zip(boxes.items(), places):
            im, ox, oy = data[t][k]
            sheet.paste(im, (round(x + ox - b[0]), round(y + oy - b[1])))
        raw = sprites.webp(sheet, getattr(unit, "QUALITY", 84))
        portrait = sprites.to_image(sprites.finish(CACHE / name / t / "portrait.png", 2, outer=2.5))
        praw = sprites.webp(portrait, 82)
        files[t] = f"{t}.{sprites.digest(raw)}.webp"
        files[f"{t}Card"] = f"card-{t}.{sprites.digest(praw)}.webp"
        (folder / files[t]).write_bytes(raw)
        (folder / files[f"{t}Card"]).write_bytes(praw)
        keep |= {files[t], files[f"{t}Card"]}
    for old in folder.iterdir():
        if old.name not in keep:
            old.unlink()
    meta = json.loads((CACHE / name / "own" / "meta.json").read_text())
    entry = dict(files=files, size=[width, height], hit=getattr(unit, "HIT", 4),
                 stride=round(getattr(unit, "CELLS", 0.55), 3), clips={})
    for (k, b), (x, y) in zip(boxes.items(), places):
        clip, view, i = k.split(".")
        c = entry["clips"].setdefault(clip, {})
        if clip in LOOPS or clip in getattr(unit, "LOOPS", ()):
            c["loop"] = True
        m = meta[k]
        c.setdefault(view, []).append([x, y, b[2], b[3], number(b[0]), number(b[1]),
                                       *(number(v) for v in m["head"]), *(number(v) for v in m["tip"])])
    return entry


def publish_all(units):
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    m = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    for u in units:
        m[u] = publish(u)
        total = sum(f.stat().st_size for f in (ASSETS / u).iterdir())
        print(u, m[u]["size"], *(f"{f.name}={f.stat().st_size // 1024}K" for f in sorted((ASSETS / u).iterdir())),
              f"{total // 1024} KB")
    MANIFEST.write_text(json.dumps({k: m[k] for k in sorted(m)}, separators=(",", ":")) + "\n")
