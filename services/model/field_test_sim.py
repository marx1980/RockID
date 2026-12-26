"""How much could the field tests help?  python -m services.model.field_test_sim results/FIELD_TESTS.md

Every reference photo with a known photographer is ranked against the photos of all other photographers, as a new phone photo would
be. Then a person answers the tests as packages/taxonomy/field_tests.csv expects for the true type, and gives
a wrong answer in a set share of cases. This is a simulation on reference photos: it shows what the ranking
does with such answers, not how well people do the tests. No challenge or OOD photo is read."""
import csv
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

from services.identifier.colour import ColourIndex, add_colour, load_extra
from services.identifier.knn import FORM_DEFAULTS, Neighbor, ReferenceItem, aggregate

ROOT = Path(__file__).resolve().parents[2]


def rankings() -> dict:
    meta = json.loads((ROOT / "app/model/reference.json").read_text())
    vec = np.fromfile(ROOT / "app/model/reference.f32", np.float32).reshape(-1, meta["dim"])
    vec /= np.linalg.norm(vec, axis=1, keepdims=True)
    with (ROOT / "data_manifests/reference/reference.csv").open(newline="", encoding="utf-8") as fh:
        by = {r["asset_id"]: r["author"] or r["source_name"] for r in csv.DictReader(fh)}
    items = [ReferenceItem(i["id"], i["s"], i["t"], i.get("f") or "natural") for i in meta["items"]]
    author = np.array([by.get(i.asset_id, i.asset_id) for i in items])
    specimen, form = np.array([i.specimen_id for i in items]), np.array([i.form for i in items])
    sims = vec @ vec.T
    config = json.loads((ROOT / "app/model/config.json").read_text())
    ask, colours = config["vote"], ColourIndex.of(meta, load_extra(ROOT / "app/model/reference"), config["colour"])

    def near(row, n):
        return [Neighbor(items[j], float(row[j])) for j in np.argsort(-row)[:n] if np.isfinite(row[j])]

    cases = []
    for q, item in enumerate(items):
        if item.asset_id not in by:  # an uploaded photo: its photographer is unknown, so their other photos cannot be left out
            continue
        other = (author != author[q]) & (specimen != specimen[q])
        row = np.where(other, sims[q], -np.inf)
        found = near(row, ask["neighbours"])
        vote = aggregate(found[:50], key=lambda i: i.form)[0]
        same = form == vote.taxon_id
        if vote.probability >= FORM_DEFAULTS["min_form_p"] and (same & other).sum() >= FORM_DEFAULTS["min_pool"]:
            found = near(np.where(same, row, -np.inf), ask["neighbours"])
        cands = aggregate(found, max_specimens_per_taxon=ask["stones"])
        if "c" in meta["items"][q]:
            cands = add_colour(cands, colours.fit(meta["items"][q]["c"], without=item.specimen_id), config["colour"])
        cases.append({"t": item.taxon_id, "c": [[c.taxon_id, c.probability] for c in cands]})
    return {"taxa": sorted({i.taxon_id for i in items}), "cases": cases}


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "rankings.json"
        path.write_text(json.dumps(rankings()))
        out = subprocess.run(["node", str(Path(__file__).with_suffix(".mjs")), str(path)], capture_output=True, text=True, check=True).stdout
    Path(sys.argv[1]).write_text(out)
    print(out)
