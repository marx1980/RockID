"""Build app/model/colours.json: what the colours of each live type are, next to the library's own photos.

  python -m services.model.colours app/model/reference data_manifests/private/uploads_colours.json app/model/colours.json

photos   measured colours of the reviewed photos that are not in the app's library, per live type
written  the colours packages/taxonomy/features.csv gives for the type, as expected shares"""
import csv
import json
import sys
from pathlib import Path

from packages.taxonomy.loader import TAXONOMY_DIR, released_taxa
from services.identifier.colour import COLOURS

USUAL, SOMETIMES, OTHER = 1.0, 0.35, 0.04


def written() -> dict[str, list[float]]:
    with (TAXONOMY_DIR / "features.csv").open(newline="", encoding="utf-8") as fh:
        rows = {r["taxon_id"]: r for r in csv.DictReader(fh)}
    share = lambda r, c: OTHER + (USUAL if c in r["colours"].split("|") else SOMETIMES if c in r["sometimes"].split("|") else 0)
    return {t: [round(share(rows[t], c), 2) for c in COLOURS] for t in sorted(released_taxa())}


def build(ref_prefix, extra_json, out_json) -> dict:
    here = {i["id"] for i in json.loads(Path(f"{ref_prefix}.json").read_text())["items"]}
    live, photos = released_taxa(), {}
    for p in json.loads(Path(extra_json).read_text()):
        if p["t"] in live and p["id"] not in here:
            photos.setdefault(p["t"], []).append(p["c"])
    out = {"colours": list(COLOURS), "photos": dict(sorted(photos.items())), "written": written()}
    Path(out_json).write_text(json.dumps(out, separators=(",", ":")) + "\n")
    return out


if __name__ == "__main__":
    print(sum(len(v) for v in build(*sys.argv[1:])["photos"].values()), "further photos")
