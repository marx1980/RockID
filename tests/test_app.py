import csv
import json
from pathlib import Path

from services.app.build_data import build, check

ROOT = Path(__file__).resolve().parents[1]


def test_app_data_is_current_and_valid():
    data = build()
    assert check(data) == []
    assert json.loads((ROOT / "app/data.json").read_text()) == data
    core = [t for t in data["taxa"].values() if t.get("core")]
    assert len(core) == 21 and all(t["hardness"] for t in core)


def test_app_can_name_every_taxon_of_the_reference_set():
    """A model is built from every row of reference.csv; the result screen needs a name for each."""
    with (ROOT / "data_manifests/reference/reference.csv").open(newline="", encoding="utf-8") as fh:
        used = {r["taxon_id"] for r in csv.DictReader(fh)}
    taxa = build()["taxa"]
    assert used <= set(taxa) and all(t["name"] and "" not in t["features"] for t in taxa.values())


def test_every_multi_member_group_has_a_followup():
    data = build()
    groups: dict[str, int] = {}
    for t in (t for t in data["taxa"].values() if t.get("core")):
        groups[t["group"]] = groups.get(t["group"], 0) + 1
    assert {g for g, n in groups.items() if n > 1} <= set(data["followups"])
