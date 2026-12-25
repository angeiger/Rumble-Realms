# SPDX-License-Identifier: GPL-3.0-or-later
"""From rendered pictures to sprite sheets: outer contour, scaling, cropping, packing, WebP."""
import hashlib
import io

import numpy as np
from PIL import Image

OUTLINE = (0x12, 0x0E, 0x1C)

#: outer contour added in 2D, in finished sprite pixels (figures have no other outline)
OUTER = 0.9


def load(path):
    """Premultiplied float RGBA."""
    a = np.asarray(Image.open(path).convert("RGBA"), np.float32) / 255
    a = a.copy()
    a[..., :3] *= a[..., 3:]
    return a


def shift(a, dx, dy):
    out = np.zeros_like(a)
    h, w = a.shape[:2]
    out[max(0, dy):min(h, h + dy), max(0, dx):min(w, w + dx)] = \
        a[max(0, -dy):min(h, h - dy), max(0, -dx):min(w, w - dx)]
    return out


def contour(img, radius, color=OUTLINE, floor=0.0):
    """Puts a dark line of `radius` pixels around the silhouette (under the picture)."""
    alpha = np.clip((img[..., 3] - floor) / (1 - floor), 0, 1)
    ring = alpha.copy()
    n = int(np.ceil(radius + 0.5))
    for dy in range(-n, n + 1):
        for dx in range(-n, n + 1):
            k = min(1.0, radius + 0.5 - (dx * dx + dy * dy) ** 0.5)
            if k > 0:
                ring = np.maximum(ring, shift(alpha, dx, dy) * k)
    line = np.zeros_like(img)
    line[..., :3] = np.array(color, np.float32) / 255 * ring[..., None]
    line[..., 3] = ring
    return img + line * (1 - img[..., 3:])


def soften(img, w=0.25):
    """Mixes every pixel with its neighbours before the picture is made smaller: fine lines flicker less in motion, and
    the sheets get about a tenth smaller."""
    for axis in (0, 1):
        img = img * (1 - 2 * w) + (np.roll(img, 1, axis) + np.roll(img, -1, axis)) * w
    return img


def shrink(img, k):
    h, w = img.shape[0] // k * k, img.shape[1] // k * k
    return img[:h, :w].reshape(h // k, k, w // k, k, 4).mean(axis=(1, 3))


def grade(img, saturation=1.14, contrast=1.05, gamma=0.85):
    """A little more punch, as in a painted picture; `gamma` opens the shadows, so that dark armour stays readable on the
    bright grounds in game size."""
    a = np.maximum(img[..., 3:], 1e-4)
    c = np.clip(img[..., :3] / a, 0, 1) ** gamma
    grey = (c * np.array([0.3, 0.59, 0.11], np.float32)).sum(-1, keepdims=True)
    c = grey + (c - grey) * saturation
    c = (c - 0.5) * contrast + 0.5
    out = img.copy()
    out[..., :3] = np.clip(c, 0, 1) * img[..., 3:]
    return out


def resize(img, size):
    """The whole square picture at any smaller size; the ground point stays at the same fraction of it."""
    layers = [Image.fromarray(img[..., c]).resize((size, size), Image.BICUBIC) for c in range(4)]
    return np.clip(np.stack([np.asarray(p) for p in layers], -1), 0, None)


def finish(path, ss, outer=OUTER, floor=0.0, size=None):
    """`size`: edge of the finished picture in pixels, if it is not that of the raw picture divided by `ss`."""
    img = grade(load(path))
    if outer:
        img = contour(img, outer * ss, floor=floor)
    if size and size * ss != img.shape[0]:
        return resize(soften(img, 0.15), size)
    return shrink(soften(img) if ss > 1 else img, ss)


def portrait(path, size=512, margin=0.045):
    """Card picture. A whole figure is cut out so that it fills the square; one that reaches the lower edge of the frame
    (people, shown from the thighs up) keeps the frame and fades out at the bottom."""
    raw = grade(load(path))
    n = raw.shape[0]
    img = to_image(contour(raw, 5.5 * n / 1024))
    x0, y0, x1, y1 = img.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    if y0 == 0 or x0 == 0 or x1 == img.width:
        raise SystemExit(f"{path}: the figure is cut off, enlarge the frame of PORTRAIT")
    img = img.convert("RGBa")
    if y1 == img.height:
        side = max(x1 - x0, y1 - y0) * (1 + margin)
        side = round(min(n, side))
        x = round(min(max((x0 + x1 - side) / 2, 0), n - side))
        img = img.crop((x, n - side, x + side, n)).resize((size, size), Image.LANCZOS)
        fade = np.clip(np.arange(size)[::-1] / (0.13 * size), 0, 1) ** 0.8
        return Image.fromarray((np.asarray(img) * fade[:, None, None] + 0.5).astype(np.uint8), "RGBa").convert("RGBA")
    side = round(max(x1 - x0, y1 - y0) * (1 + 2 * margin))
    x, y = round((x0 + x1 - side) / 2), round((y0 + y1 - side) / 2)
    return img.crop((x, y, x + side, y + side)).resize((size, size), Image.LANCZOS).convert("RGBA")


def to_image(img):
    """Straight-alpha Pillow picture."""
    a = np.maximum(img[..., 3:], 1e-4)
    out = np.concatenate([np.clip(img[..., :3] / a, 0, 1), np.clip(img[..., 3:], 0, 1)], -1)
    return Image.fromarray((out * 255 + 0.5).astype(np.uint8), "RGBA")


def bounds(img, eps=0.02):
    m = img[..., 3] > eps
    ys, xs = np.where(m.any(1))[0], np.where(m.any(0))[0]
    if len(ys) == 0:
        return 0, 0, 1, 1
    return int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1


def pack(sizes, gap=2, width=None):
    """Shelves, the tallest first. Returns (width, height, places)."""
    area = sum((w + gap) * (h + gap) for w, h in sizes)
    width = width or max(max(w for w, _ in sizes) + 2 * gap, int(area ** 0.5 * 1.08))
    x = y = gap
    shelf, places = 0, [None] * len(sizes)
    for i in sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], i)):
        w, h = sizes[i]
        if x + w + gap > width:
            x, y, shelf = gap, y + shelf + gap, 0
        places[i] = (x, y)
        x, shelf = x + w + gap, max(shelf, h)
    return width, y + shelf + gap, places


def webp(image, quality=86, alpha=90):
    buf = io.BytesIO()
    image.save(buf, "WEBP", quality=quality, alpha_quality=alpha, method=6)
    return buf.getvalue()


def digest(*data):
    h = hashlib.sha256()
    for d in data:
        h.update(d)
    return h.hexdigest()[:8]
