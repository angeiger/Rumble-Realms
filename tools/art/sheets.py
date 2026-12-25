# SPDX-License-Identifier: GPL-3.0-or-later
"""Contact sheets for looking at the result, and the sprite sheets for the app. No Blender needed."""
import json

from PIL import Image, ImageDraw

from build import CACHE, HERE, TEAMS
from hero import sprites

APP = HERE.parents[1] / "apps" / "web"
ASSETS = APP / "public" / "assets" / "units"
MANIFEST = APP / "src" / "render" / "art" / "units.json"
GROUNDS = ("#74aa5c", "#6f7d5a", "#8b8399", "#a6bcd2", "#5d5469")
ORDER = ("idle", "walk", "attack", "special", "death")

# The same numbers as in hero/stage.py, which needs Blender.
PPU, SS, FRAME, GROUND = 64, 2, 4.0, (0.5, 0.72)
#: pixels of the sheets per field: 100 pixels are 1.45 fields (`SPRITE_CELLS` in unitViews.ts)
CELL = 100 / 1.45
#: A step on the ground looks shorter on the screen, because the figure is seen from above at an angle.
SEEN = 0.68
#: bytes per sheet: 40 sheets, 40 card pictures and the arenas have to stay below 8 MB together (GRAFIK.md 9)
LIMIT = 160 * 1024


def clips_of(name):
    return {c: json.loads((CACHE / name / f"{c}.json").read_text()) for c in ORDER if (CACHE / name / f"{c}.json").exists()}


def frames(name, team, clips):
    """All finished pictures of a figure: key -> (picture, left, top) relative to the ground point."""
    out = {}
    gx, gy = GROUND[0] * FRAME * PPU, GROUND[1] * FRAME * PPU
    for clip, m in clips.items():
        for view in m["views"]:
            for i in range(m["n"]):
                img = sprites.finish(CACHE / name / team / f"{clip}.{view}.{i}.png", SS)
                x0, y0, x1, y1 = sprites.bounds(img)
                if min(x0, y0) == 0 or x1 == img.shape[1] or y1 == img.shape[0]:
                    print(f"WARNING {name} {clip}.{view}.{i} is cut off at the frame")
                out[f"{clip}.{view}.{i}"] = (sprites.to_image(img[y0:y1, x0:x1]), x0 - gx, y0 - gy)
    return out


def paste(sheet, frame, x, y, k=1.0):
    im, ox, oy = frame
    if k != 1.0:
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    at = (round(x + ox * k), round(y + oy * k))
    sheet.alpha_composite(im, (max(0, at[0]), max(0, at[1])), (max(0, -at[0]), max(0, -at[1])))


def contact(name):
    """Both teams, both views, all clips as rows; below on the five grounds in game size and the cards."""
    clips = clips_of(name)
    cell, cols = 170, max(m["n"] for m in clips.values())
    data = {t: frames(name, t, clips) for t in TEAMS}
    rows = [(t, c, v) for t in TEAMS for c in clips for v in clips[c]["views"]]
    sheet = Image.new("RGBA", (cols * cell, len(rows) * cell + 340), "#74aa5c")
    draw = ImageDraw.Draw(sheet)
    for r, (t, c, v) in enumerate(rows):
        draw.rectangle((0, r * cell, sheet.width, (r + 1) * cell), "#74aa5c" if r % 2 else "#6da156")
        for i in range(clips[c]["n"]):
            paste(sheet, data[t][f"{c}.{v}.{i}"], i * cell + cell // 2, r * cell + 140)
        draw.text((4, r * cell + 3), f"{name} {t} {c} {v}", "white")
    y = len(rows) * cell
    k = 66 / CELL
    w = sheet.width // 5
    for g, color in enumerate(GROUNDS):
        draw.rectangle((g * w, y, (g + 1) * w, y + 340), color)
        for a, t in enumerate(TEAMS):
            for b, v in enumerate(("front", "back")):
                paste(sheet, data[t][f"idle.{v}.0"], g * w + w * (0.27 + 0.46 * b), y + 130 + a * 140, k)
    for a, t in enumerate(TEAMS):
        p = CACHE / name / t / "portrait.png"
        if p.exists():
            sheet.alpha_composite(sprites.portrait(p).resize((150, 150), Image.LANCZOS), (w * a * 4 + w // 2 - 75, y + 185))
    out = CACHE / "contact" / f"{name}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out)
    return out


def publish(name):
    """Sheets of both teams plus the entry for the manifest. Both teams share one layout."""
    clips = clips_of(name)
    data = {t: frames(name, t, clips) for t in TEAMS}
    boxes = {}
    for k in data["own"]:
        a, b = data["own"][k], data["enemy"][k]
        x0, y0 = min(a[1], b[1]), min(a[2], b[2])
        x1, y1 = max(a[1] + a[0].width, b[1] + b[0].width), max(a[2] + a[0].height, b[2] + b[0].height)
        boxes[k] = (x0, y0, round(x1 - x0), round(y1 - y0))
    width, height, places = sprites.pack([(b[2], b[3]) for b in boxes.values()])
    first = next(iter(clips.values()))
    files, folder, keep = {}, ASSETS / name, set()
    folder.mkdir(parents=True, exist_ok=True)
    for t in TEAMS:
        sheet = Image.new("RGBA", (width, height))
        for (k, b), (x, y) in zip(boxes.items(), places):
            im, ox, oy = data[t][k]
            sheet.paste(im, (round(x + ox - b[0]), round(y + oy - b[1])))
        # As good as possible within the limit; the alpha channel stands more compression than the colours.
        for q in range(first["quality"], 30, -4):
            raw = sprites.webp(sheet, q, 60)
            if len(raw) <= LIMIT:
                break
        card = sprites.webp(sprites.portrait(CACHE / name / t / "portrait.png"), 80)
        files[t] = f"{t}.{sprites.digest(raw)}.webp"
        files[f"{t}Card"] = f"card-{t}.{sprites.digest(card)}.webp"
        (folder / files[t]).write_bytes(raw)
        (folder / files[f"{t}Card"]).write_bytes(card)
        keep |= {files[t], files[f"{t}Card"]}
        print(f"{name} {t}: {width}x{height}, quality {q}, {len(raw) // 1024} KB, card {len(card) // 1024} KB")
    for old in folder.iterdir():
        if old.name not in keep:
            old.unlink()
    way = clips["walk"]["way"] if "walk" in clips else 1.0
    entry = dict(files=files, size=[width, height], hit=first["hit"], stride=round(way * SEEN * PPU / CELL, 3), clips={})
    for (k, b), (x, y) in zip(boxes.items(), places):
        clip, view, i = k.split(".")
        c = entry["clips"].setdefault(clip, {})
        if clips[clip]["loop"]:
            c["loop"] = True
        c.setdefault(view, []).append([x, y, b[2], b[3], *(int(round(v)) for v in (b[0], b[1], *clips[clip]["points"][f"{view}.{i}"]))])
    return entry


def publish_all(units):
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    m = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    for u in units:
        m[u] = publish(u)
        MANIFEST.write_text(json.dumps({k: m[k] for k in sorted(m)}, separators=(",", ":")) + "\n")
    print(f"all figures: {sum(f.stat().st_size for f in ASSETS.rglob('*.webp')) / 2 ** 20:.2f} MB")
