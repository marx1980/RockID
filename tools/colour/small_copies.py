"""Small copies (128 px) of photos, to measure colours on without fetching the originals again.

  python tools/colour/small_copies.py <out dir> <shard> <shards> <csv>:<id column> [...]

Reads only the id and media_url columns. Files are named by the SHA-1 of "<csv name>:<id>"."""
import csv
import hashlib
import io
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image, ImageCms, ImageOps

UA = "RockID-embed/0.1 (https://github.com/marx1980/RockID)"


def fetch(url: str) -> bytes:
    for attempt in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503):
                raise
            time.sleep(min(120, int(e.headers.get("retry-after") or 2 ** (attempt + 1))))
        except OSError:
            time.sleep(2 ** attempt)
    raise OSError("gave up")


def srgb(im: Image.Image) -> Image.Image:
    """Colours as a browser shows them: museums often save in Adobe RGB, which looks greyer when its profile is ignored."""
    profile, im = im.info.get("icc_profile"), ImageOps.exif_transpose(im)
    if profile:
        try:
            return ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(profile)), ImageCms.createProfile("sRGB"), outputMode="RGB")
        except ImageCms.PyCMSError:  # a profile for another colour mode or a broken one
            pass
    return im.convert("RGB")


if __name__ == "__main__":
    out, shard, shards, sources = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
    out.mkdir(parents=True, exist_ok=True)
    jobs = []
    for s in sources:
        path, col = s.rsplit(":", 1)
        with open(path, newline="", encoding="utf-8") as fh:
            jobs += [(f"{Path(path).stem}:{r[col]}", r["media_url"]) for r in csv.DictReader(fh)]
    failed = 0
    for i, (key, url) in enumerate(sorted(set(jobs))[shard::shards]):
        try:
            im = srgb(Image.open(io.BytesIO(fetch(url))))
            im.thumbnail((128, 128), Image.LANCZOS)
            im.save(out / (hashlib.sha1(key.encode()).hexdigest() + ".jpg"), quality=92)
        except Exception as e:  # one photo less, reported below
            failed += 1
            print("failed", key, str(e)[:80], flush=True)
        if "wikimedia" in url:
            time.sleep(0.3)
        if i % 100 == 99:
            print(i + 1, flush=True)
    print("failed:", failed)
