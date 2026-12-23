"""Photos of the catalog: one for every type, also those the app's model does not name.

  python -m services.app.catalog_photos <vectors> app

<vectors> is the path without extension of the .f32 and .json that compare-model saves as emb/reference (its
branch compare/dinov2-small-r14-51395203937 covers all types with reference photos). The photo is the most
typical one, as in pick_photos, unless packages/taxonomy/catalog_choices.csv names one chosen by eye
(photos from outside the harvest are described in catalog_extra_photos.csv). Types the
model names keep their match-card photo from app/photos. Writes app/catalog/index.json, the large photos and,
for every type, a small one for the list. Photos that are already there are not fetched again.
"""
import csv
import json
import re
import sys
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from packages.taxonomy.loader import TAXONOMY_DIR
from services.app.pick_photos import pick, rank

ROOT = Path(__file__).resolve().parents[2]
SMALL = 240
WIDTH = 960  # one of the widths Wikimedia keeps ready; its originals are rate-limited


def choices() -> dict[str, str]:
    with (TAXONOMY_DIR / "catalog_choices.csv").open(newline="", encoding="utf-8") as fh:
        return {r["taxon_id"]: r["asset_id"] for r in csv.DictReader(fh)}


def photo_rows(wanted: set[str]) -> dict[str, dict]:
    """Photos by id: the wanted ones among the harvested candidates, the reference photos, and catalog_extra_photos.csv."""
    with (ROOT / "data_manifests/candidates/candidates.csv").open(newline="", encoding="utf-8") as fh:
        rows = {r["candidate_id"]: {**r, "asset_id": r["candidate_id"]} for r in csv.DictReader(fh) if r["candidate_id"] in wanted}
    with (ROOT / "data_manifests/reference/reference.csv").open(newline="", encoding="utf-8") as fh:
        rows.update({r["asset_id"]: r for r in csv.DictReader(fh)})
    with (TAXONOMY_DIR / "catalog_extra_photos.csv").open(newline="", encoding="utf-8") as fh:
        rows.update({r["asset_id"]: r for r in csv.DictReader(fh)})
    return rows


def sized(url: str) -> list[str]:
    """Addresses to try: for Wikimedia the resized photo first, which does not exist when the original is smaller."""
    m = re.search(r"wikimedia\.org/wikipedia/commons/(?:thumb/)?(\w/\w\w)/([^/?]+)", url)
    return [f"https://thumb.wikimedia.org/wikipedia/commons/thumb/{m[1]}/{m[2]}/{WIDTH}px-{m[2]}", url] if m else [url]


def small(photo: Path, target: Path) -> None:
    out = BytesIO()
    ImageOps.fit(Image.open(photo).convert("RGB"), (SMALL, SMALL), Image.LANCZOS).save(out, "JPEG", quality=74, optimize=True)
    target.write_bytes(out.getvalue())


def build(ranked: dict[str, list[str]], rows: dict[str, dict], chosen: dict[str, str], app: Path, fetch) -> dict[str, dict]:
    live = json.loads((app / "photos/index.json").read_text(encoding="utf-8"))
    out = app / "catalog"
    others = {t: ranked.get(t, []) for t in sorted({*ranked, *chosen} - set(live))}
    index = dict(sorted({**pick(others, rows, chosen, out, fetch), **live}.items()))
    (out / "small").mkdir(exist_ok=True)
    for taxon, p in index.items():
        if not (out / "small" / p["file"]).exists():
            small((app / "photos" if taxon in live else out) / p["file"], out / "small" / p["file"])
    for old in (out / "small").glob("*.jpg"):
        if old.name not in {p["file"] for p in index.values()}:
            old.unlink()
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return index


if __name__ == "__main__":
    import httpx

    from services.ingestion.http import get_with_backoff

    stem, app = sys.argv[1], Path(sys.argv[2])
    meta = json.loads(Path(stem + ".json").read_text(encoding="utf-8"))
    vecs = np.fromfile(stem + ".f32", dtype="<f4").reshape(len(meta["items"]), meta["dim"])
    by_eye = choices()
    rows = photo_rows(set(by_eye.values()))
    items = [{"f": rows.get(i["id"], {}).get("form", "natural"), **i} for i in meta["items"]]
    with httpx.Client(follow_redirects=True) as client:
        def get(url: str) -> bytes | None:
            for u in sized(url):
                r = get_with_backoff(client, u)
                if r is not None and r.status_code == 200:
                    return r.content
            return None
        print(f"{len(build(rank(vecs, items), rows, by_eye, app, get))} photos")
