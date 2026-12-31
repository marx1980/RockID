"""How much could the field tests help?  python -m services.model.field_test_sim results/FIELD_TESTS.md

Every reference photo with a known photographer is ranked by a search and a classifier that never saw a photo of the same
collection, as a new phone photo would be. Then a person answers the tests as packages/taxonomy/field_tests.csv expects for the true type, and gives
a wrong answer in a set share of cases. This is a simulation on reference photos: it shows what the ranking
does with such answers, not how well people do the tests. No challenge or OOD photo is read."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from services.model.classifier import collections, common, held_out, load_views
from services.model.evaluate import colour_index, load, loso_candidates

ROOT = Path(__file__).resolve().parents[2]


def rankings() -> dict:
    prefix = ROOT / "app/model/reference"
    vec, meta = load(prefix)
    config = json.loads((ROOT / "app/model/config.json").read_text())
    taxa = [i["t"] for i in meta["items"]]
    groups = collections([i["id"] for i in meta["items"]], ROOT / "data_manifests/reference/reference.csv")
    shares = held_out(vec, taxa, groups, load_views(ROOT / "data_manifests/private/views", set(taxa)))
    often = dict(zip(sorted(set(taxa)), common(sorted(set(taxa)))))
    cands = loso_candidates(vec, meta, colour_index(prefix, meta, config["colour"]), config["vote"], groups, shares, often)[0]
    # The photographer of an uploaded photo is unknown, so it is no question.
    cases = [{"t": t, "c": [[c.taxon_id, c.probability] for c in found]} for t, g, found in zip(taxa, groups, cands) if not g.startswith("upload:")]
    return {"taxa": sorted(set(taxa)), "cases": cases}


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "rankings.json"
        path.write_text(json.dumps(rankings()))
        out = subprocess.run(["node", str(Path(__file__).with_suffix(".mjs")), str(path)], capture_output=True, text=True, check=True).stdout
    Path(sys.argv[1]).write_text(out)
    print(out)
