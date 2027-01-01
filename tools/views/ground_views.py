"""Puts library stones on tables, cloth, soil, sand and concrete, as a phone sees them in the camera frame.

  python tools/views/ground_views.py <photos.json> <surfaces dir> <out dir> <seed>

photos.json lists [{"id", "path"}], for example the copies of tools/colour/small_copies.py. Only photos with a plain
backdrop can be cut out, about one in three. Writes the pictures and <out dir>.json, a list for embed_views.mjs.
Surfaces of 2026-12-26: 125 colour maps of Poly Haven (CC0), named <kind>__<name>.jpg, kinds as in KINDS. Needs scipy."""
import json
import random
import sys
from functools import lru_cache
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
from scipy import ndimage

SIDE = 448
KINDS = {"wood": 35, "ground": 30, "conc": 14, "fabric": 13, "tile": 8}  # how often each kind is taken


def cut(photo: Image.Image) -> tuple[Image.Image, Image.Image] | None:
    """The stone and its mask, if the backdrop has one colour."""
    a = np.asarray(photo, np.int16)
    ring = np.concatenate([a[:4].reshape(-1, 3), a[-4:].reshape(-1, 3), a[:, :4].reshape(-1, 3), a[:, -4:].reshape(-1, 3)])
    backdrop = np.median(ring, 0)
    if (np.abs(ring - backdrop).sum(1) < 30).mean() < 0.93:
        return None
    m = ndimage.binary_closing(np.abs(a - backdrop).sum(2) > 40, iterations=3)
    m = ndimage.binary_fill_holes(m)
    label, n = ndimage.label(ndimage.binary_opening(m, iterations=2))
    if not n:
        return None
    m = label == 1 + int(np.argmax(ndimage.sum(m, label, range(1, n + 1))))
    if not 0.12 < m.mean() < 0.85:
        return None
    y, x = np.where(m)
    box = (x.min(), y.min(), x.max() + 1, y.max() + 1)
    return photo.crop(box), Image.fromarray((m[box[1]:box[3], box[0]:box[2]] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))


@lru_cache(maxsize=200)
def surface(path: str) -> Image.Image:
    return Image.open(path).convert("RGB").resize((768, 768), Image.LANCZOS)


def view(photo: Image.Image, surfaces: dict[str, list[str]], r: random.Random) -> Image.Image | None:
    if min(photo.size) > 300:
        f = 300 / min(photo.size)
        photo = photo.resize((round(photo.width * f), round(photo.height * f)), Image.LANCZOS)
    found = cut(photo)
    if not found:
        return None
    noise = np.random.default_rng(r.randrange(1 << 30))
    kinds = [k for k in KINDS if surfaces.get(k)]
    ground = surface(r.choice(surfaces[r.choices(kinds, [KINDS[k] for k in kinds])[0]]))
    w = round(768 * r.uniform(0.45, 1))
    x, y = r.randint(0, 768 - w), r.randint(0, 768 - w)
    ground = ground.crop((x, y, x + w, y + w)).rotate(r.choice((0, 90, 180, 270))).resize((SIDE, SIDE), Image.BICUBIC)
    turn = r.uniform(-30, 30)
    stone, mask = (im.rotate(turn, Image.BICUBIC, expand=True) for im in found)
    f = SIDE * r.uniform(0.38, 0.95) / max(stone.size)
    stone = stone.resize((max(1, round(stone.width * f)), max(1, round(stone.height * f))), Image.LANCZOS)
    mask = mask.resize(stone.size, Image.BILINEAR)
    free = (SIDE - stone.width) / 2, (SIDE - stone.height) / 2
    x, y = (round(v + r.uniform(-0.42, 0.42) * max(0, v)) for v in free)
    a = np.asarray(ground, np.float32)
    if r.random() < 0.45:  # a lamp or window on a shiny table
        yy, xx = np.mgrid[0:SIDE, 0:SIDE].astype(np.float32)
        for _ in range(r.randint(1, 4)):
            cx, cy, sx, sy = r.uniform(0, SIDE), r.uniform(0, SIDE), r.uniform(12, 50), r.uniform(15, 80)
            a = a + (255 - a) * (r.uniform(0.3, 0.9) * np.exp(-((xx - cx) / sx) ** 2 - ((yy - cy) / sy) ** 2))[..., None]
    shadow, depth = Image.new("L", (SIDE, SIDE), 0), r.uniform(90, 190)
    shadow.paste(mask.point(lambda v: int(v * depth / 255)), (x + r.randint(-14, 14), y + r.randint(2, 16)))
    shadow = np.asarray(shadow.filter(ImageFilter.GaussianBlur(r.uniform(4, 12))), np.float32)[..., None] / 255
    out = Image.fromarray((a * (1 - shadow * 0.8)).clip(0, 255).astype(np.uint8))
    out.paste(ImageEnhance.Brightness(stone).enhance(r.uniform(0.75, 1.2)), (x, y), mask)
    # the light of the room, uneven, and the phone's own processing
    a, warm = np.asarray(out, np.float32) / 255, r.gauss(0.05, 0.09)
    a = a * np.array([1 + warm, 1 + warm * 0.25, 1 - warm], np.float32)
    line, angle = np.linspace(-1, 1, SIDE, dtype=np.float32), r.uniform(0, 6.3)
    a = a * (1 + r.uniform(0, 0.22) * (np.cos(angle) * line[None, :] + np.sin(angle) * line[:, None]))[..., None]
    a = a.clip(1e-4, None) ** r.uniform(0.8, 1.25) * r.uniform(0.8, 1.15)
    a = a + noise.normal(0, r.uniform(0, 0.025), a.shape)
    out = ImageEnhance.Color(Image.fromarray((a.clip(0, 1) * 255).astype(np.uint8))).enhance(r.uniform(0.8, 1.25))
    return out.filter(ImageFilter.GaussianBlur(r.uniform(0.4, 1.6))) if r.random() < 0.35 else out


def one(job) -> dict | None:
    k, photo, surfaces, out, seed = job
    r = random.Random(f"{seed}:{photo['id']}")
    im = view(Image.open(photo["path"]).convert("RGB"), surfaces, r)
    if not im:
        return None
    path = f"{out}/{k:05d}.jpg"
    im.save(path, quality=r.randint(60, 93))
    return {"id": photo["id"], "path": path}


if __name__ == "__main__":
    photos, folder, out, seed = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4]
    out.mkdir(parents=True, exist_ok=True)
    surfaces = {k: sorted(str(p) for p in folder.glob(f"{k}__*.jpg")) for k in KINDS}
    with Pool() as pool:
        made = [m for m in pool.imap(one, [(k, p, surfaces, str(out), seed) for k, p in enumerate(photos)], chunksize=20) if m]
    Path(f"{out}.json").write_text(json.dumps(made))
    print(len(made), "of", len(photos))
