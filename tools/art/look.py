# SPDX-License-Identifier: GPL-3.0-or-later
"""A quick look at a figure while it is being made.

  look.py knight                                 card view, front, back, and front/back in game size
  look.py knight --poses attack:4 attack:6:back  pictures of clips, large
  look.py knight --strip attack walk             whole clips as rows, front and back, in game size (x2)
  look.py knight --team enemy  --zoom head       other team; close-up of head, chest or feet
The picture is written to the cache (`look/<unit>.png`) and its path printed."""
import argparse
import os
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # several processes share the cores
CACHE = pathlib.Path(os.environ.get("RR_ART_CACHE", pathlib.Path.home() / ".cache" / "rr-hero"))
GROUND = (110, 160, 88, 255)


def slot(count=3):
    """Waits for one of a few places, so that several agents never fill the memory together."""
    import fcntl
    import time

    while True:
        for i in range(count):
            f = open(f"/tmp/rr-look.{i}.lock", "w")
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                return f
            except OSError:
                f.close()
        time.sleep(0.5)


def main():
    from PIL import Image

    from hero import sprites, stage
    from hero.figure import Clip, load

    a = argparse.ArgumentParser()
    a.add_argument("unit")
    a.add_argument("--poses", nargs="*")
    a.add_argument("--strip", nargs="*")
    a.add_argument("--team", default="own")
    a.add_argument("--zoom")
    a.add_argument("--yaw", type=float, default=None)
    a.add_argument("--samples", type=int, default=12)
    a.add_argument("--threads", type=int, default=2)
    a.add_argument("--out")
    o = a.parse_args()
    place = slot()  # noqa: F841  (held until the end)
    fig = load(o.unit, CACHE / "parts")
    scene = stage.new_scene(o.samples, o.threads)
    fig.link(scene)
    stage.team(o.team)
    clips = fig.clips()
    d = CACHE / "look"
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / f"{o.unit}.{os.getpid()}.png"

    def shot(outer=1.0, k=1.0):
        stage.render(scene, tmp)
        return sprites.to_image(sprites.contour(sprites.grade(sprites.load(tmp)), outer * k))

    if o.strip:
        px = stage.camera(scene, px=round(stage.FRAME * stage.PPU * 1.5))
        k = px / (stage.FRAME * stage.PPU)
        cell = round(150 * k)
        rows = [(c, v) for c in o.strip for v in clips[c].views]
        cols = max(clips[c].n for c in o.strip)
        sheet = Image.new("RGBA", (cols * cell, len(rows) * cell), GROUND)
        gx, gy = stage.GROUND[0] * px, stage.GROUND[1] * px
        r = 0
        for c in o.strip:
            stage.floor(scene, clips[c].ground)
            baked = fig.bake(clips[c])
            for i, b in enumerate(baked):
                fig.show(b)
                for j, v in enumerate(clips[c].views):
                    fig.orient(stage.base(v))
                    im = shot(1.0, k)
                    x, y = i * cell + cell // 2, (r + j) * cell + round(cell * 0.84)
                    box = (round(gx - cell / 2), round(gy - cell * 0.84), round(gx + cell / 2), round(gy + cell * 0.16))
                    sheet.alpha_composite(im.crop(box), (i * cell, (r + j) * cell))
            r += len(clips[c].views)
    else:
        tiles = []
        if o.poses:
            px = stage.camera(scene, px=620)
            cache = {}
            for p in o.poses:
                c, i, *v = p.split(":")
                if c not in cache:
                    cache[c] = fig.bake(clips[c])
                stage.floor(scene, clips[c].ground)
                fig.show(cache[c][int(i)])
                fig.orient(stage.base(v[0] if v else "front"))
                tiles.append(shot(1.0, px / (stage.FRAME * stage.PPU)).crop((130, 20, 490, 620)))
        else:
            pose, wind = fig.portrait()
            fig.show(fig.bake(Clip(1, 0.05, lambda f: pose, wind=wind, warm=1.0))[0])
            cam = {**stage.PORTRAIT, **fig.PORTRAIT}
            fig.orient(stage.base(o.yaw if o.yaw is not None else cam.pop("yaw")))
            cam.pop("yaw", None)
            if o.zoom:
                z = {"head": (0.62, 2.95), "chest": (1.0, 1.85), "feet": (1.0, 0.95)}[o.zoom]
                cam.update(frame=z[0], ground=(0.5, z[1]))
            stage.portrait_camera(scene, **{**cam, "px": 640})
            stage.render(scene, tmp)
            tiles.append(shot(2.0) if o.zoom else sprites.portrait(tmp, 640))
            if not o.zoom:
                small = [tiles[0].resize((84, 84), Image.LANCZOS)]
                px = stage.camera(scene, px=640)
                fig.show(fig.bake(clips["idle"])[0])
                for v in ("front", "back"):
                    fig.orient(stage.base(v))
                    im = shot(1.0, px / (stage.FRAME * stage.PPU))
                    tiles.append(im.crop((130, 0, 510, 640)))
                    small.append(im.resize((256, 256), Image.LANCZOS))
        w = sum(t.width for t in tiles)
        extra = 0 if (o.poses or o.zoom) else 190
        sheet = Image.new("RGBA", (w + extra, max(t.height for t in tiles)), GROUND)
        x = 0
        for t in tiles:
            sheet.alpha_composite(t, (x, 0))
            x += t.width
        if extra:
            sheet.alpha_composite(small[0], (x + 50, 20))
            for i, s in enumerate(small[1:]):
                sheet.alpha_composite(s.crop((33, 30, 223, 230)), (x, 140 + i * 240))
    tmp.unlink(missing_ok=True)
    out = pathlib.Path(o.out) if o.out else d / f"{o.unit}.png"
    sheet.convert("RGB").save(out)
    print(out)


if __name__ == "__main__":
    main()
