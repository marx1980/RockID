"""Pick the most typical reference photo of each type the app can name, for the match cards.

  python -m services.app.pick_photos app/model/reference data_manifests/reference/reference.csv app/photos

Typical = the highest average similarity to all other natural-form photos of the same type, on the
vectors the identifier itself uses. packages/taxonomy/photo_choices.csv overrides this with a photo
chosen by eye, for types where the typical one misleads. Writes one JPEG per type and index.json with the
credit each licence asks for. Photos that are already there are not fetched again.
"""
import csv
import hashlib
import json
import sys
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from packages.taxonomy.loader import TAXONOMY_DIR

SIZE = 720
TRIES = 5


def rank(vectors: np.ndarray, items: list[dict]) -> dict[str, list[str]]:
    """Photo ids per taxon, most typical first. Tumbled and polished photos count only if there is nothing else."""
    out = {}
    for taxon in sorted({i["t"] for i in items}):
        rows = [n for n, i in enumerate(items) if i["t"] == taxon]
        rows = [n for n in rows if items[n].get("f", "natural") == "natural"] or rows
        v = vectors[rows]
        # vectors have length 1, so this orders by the average similarity to the other photos
        score = v @ v.sum(axis=0) - (v * v).sum(axis=1)
        out[taxon] = [items[rows[n]]["id"] for n in np.argsort(-score, kind="stable")]
    return out


def chosen() -> dict[str, str]:
    with (TAXONOMY_DIR / "photo_choices.csv").open(newline="", encoding="utf-8") as fh:
        return {r["taxon_id"]: r["asset_id"] for r in csv.DictReader(fh)}


def name_of(taxon: str, asset_id: str) -> str:
    return f"{taxon}-{hashlib.sha256(asset_id.encode()).hexdigest()[:8]}.jpg"


def credit(row: dict) -> dict:
    return {"id": row["asset_id"], "by": row["author"].removeprefix("Europeana: "), "license": row["license"], "url": row["source_url"]}


def shrink(raw: bytes) -> bytes:
    im = ImageOps.exif_transpose(Image.open(BytesIO(raw))).convert("RGB")
    im.thumbnail((SIZE, SIZE))
    out = BytesIO()
    im.save(out, "JPEG", quality=80, optimize=True, progressive=True)
    return out.getvalue()


def pick(ranked: dict[str, list[str]], rows: dict[str, dict], choices: dict[str, str], out: Path, fetch) -> dict[str, dict]:
    """fetch(url) returns the image bytes, or None. A photo that cannot be fetched gives way to the next one."""
    out.mkdir(parents=True, exist_ok=True)
    index = {}
    for taxon, ids in ranked.items():
        for asset in [i for i in [choices.get(taxon), *ids] if i in rows][:TRIES]:
            file = out / name_of(taxon, asset)
            if not file.exists():
                try:
                    raw = fetch(rows[asset]["media_url"])
                    if not raw:
                        continue
                    file.write_bytes(shrink(raw))
                except OSError as e:
                    print(f"{taxon}: {asset}: {e}", file=sys.stderr)
                    continue
            index[taxon] = {"file": file.name, **credit(rows[asset])}
            break
        else:
            print(f"{taxon}: no photo", file=sys.stderr)
    for old in out.glob("*.jpg"):
        if old.name not in {p["file"] for p in index.values()}:
            old.unlink()
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return index


if __name__ == "__main__":
    import httpx

    from services.ingestion.http import get_with_backoff

    stem, manifest, target = sys.argv[1], sys.argv[2], Path(sys.argv[3])
    meta = json.loads(Path(stem + ".json").read_text(encoding="utf-8"))
    vecs = np.fromfile(stem + ".f32", dtype="<f4").reshape(len(meta["items"]), meta["dim"])
    with open(manifest, newline="", encoding="utf-8") as fh:
        by_id = {r["asset_id"]: r for r in csv.DictReader(fh)}
    with httpx.Client(follow_redirects=True) as client:
        def get(url: str) -> bytes | None:
            r = get_with_backoff(client, url)
            return r.content if r is not None and r.status_code == 200 else None
        picked = pick(rank(vecs, meta["items"]), by_id, chosen(), target, get)
    print(f"{len(picked)} photos")
