import csv
import json
import shutil
import subprocess
from itertools import combinations
from pathlib import Path

import pytest

from packages.taxonomy.loader import released_taxa
from services.app.build_data import build, check
from services.model.released import released

ROOT = Path(__file__).resolve().parents[1]


def test_app_data_is_current_and_valid():
    data = build()
    assert check(data) == []
    assert json.loads((ROOT / "app/data.json").read_text()) == data
    core = [t for t in data["taxa"].values() if t.get("core")]
    assert len(core) == 29 and all(t["hardness"] and t["makeup"] for t in core)


def test_live_model_holds_exactly_the_released_types():
    """build-model must not take in every type of reference.csv: that cost the live types 14 points (results/new_types/RESULT.md)."""
    live = {i["t"] for i in json.loads((ROOT / "app/model/reference.json").read_text())["items"]}
    assert live == set(released_taxa()) == {i for i, t in build()["taxa"].items() if t.get("core")}


def test_only_photos_of_released_types_go_into_the_model(tmp_path):
    (tmp_path / "in.csv").write_text("asset_id,taxon_id\na,min.quartz\nb,min.topaz\nc,min.labradorite\n")
    assert released(tmp_path / "in.csv", tmp_path / "out.csv") == 2
    assert [r["asset_id"] for r in csv.DictReader((tmp_path / "out.csv").open())] == ["a", "c"]
    (tmp_path / "held_back.csv").write_text("asset_id,taxon_id,reason\na,min.quartz,type has 200 photos\n")
    assert released(tmp_path / "in.csv", tmp_path / "out.csv", tmp_path / "held_back.csv") == 1


def test_held_back_photos_are_reviewed_ones_outside_the_model():
    rows = lambda name: {r["asset_id"]: r["taxon_id"] for r in csv.DictReader((ROOT / "data_manifests" / name).open(encoding="utf-8"))}
    held, known = rows("held_back.csv"), rows("reference/reference.csv")
    assert held and held.items() <= known.items()
    assert not set(held) & {i["id"] for i in json.loads((ROOT / "app/model/reference.json").read_text())["items"]}


def test_app_can_name_every_taxon_of_the_reference_set():
    """The result screen needs a name for every type a photo can be labelled with."""
    with (ROOT / "data_manifests/reference/reference.csv").open(newline="", encoding="utf-8") as fh:
        used = {r["taxon_id"] for r in csv.DictReader(fh)}
    taxa = build()["taxa"]
    assert used <= set(taxa) and all(t["name"] and "" not in t["features"] for t in taxa.values())


def test_every_lookalike_pair_can_be_told_apart_by_a_test():
    data = build()
    core = {i: t for i, t in data["taxa"].items() if t.get("core")}
    for a, b in combinations(core, 2):
        if core[a]["group"] != core[b]["group"]:
            continue
        look = {x["taxon"] for x in data["followups"].get(core[a]["group"], {"a": []})["a"]}
        apart = any(not set(core[a]["tests"].get(t["id"], [])) & set(core[b]["tests"].get(t["id"], [])) and
                    t["id"] in core[a]["tests"] and t["id"] in core[b]["tests"] for t in data["tests"])
        assert {a, b} <= look or apart, (a, b)


def test_every_type_of_the_live_model_has_all_test_answers():
    """A type without an entry counts as giving every answer equally often, so any answer that fits other types pushes it down."""
    data = build()
    live = {i["t"] for i in json.loads((ROOT / "app/model/reference.json").read_text())["items"]}
    missing = [(t, x["id"]) for t in sorted(live) for x in data["tests"] if not data["taxa"][t].get("tests", {}).get(x["id"])]
    assert missing == []


def test_scratch_answers_agree_with_the_hardness_shown():
    """Fingernail 2.5, copper coin 3.5, knife 5.5. Minerals only: a rock is a mixture and scratches unevenly."""
    band = {"nail": (0, 2.5), "coin": (2.5, 3.5), "knife": (3.5, 5.5), "none": (5.5, 10)}
    for tid, t in build()["taxa"].items():
        if not t.get("core") or t["category"] != "Mineral":
            continue
        lo, hi = (float(x) for x in (t["hardness"].split("–") * 2)[:2])
        for answer in t["tests"]["scratch"]:
            assert band[answer][0] <= hi and lo <= band[answer][1], (tid, answer, t["hardness"])


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_field_test_ranking(tmp_path):
    (tmp_path / "t.mjs").write_text(f"""
import assert from "node:assert";
import fs from "node:fs";
import {{ rerank, conflicts, nextTest, testsFor, likelihood }} from "{(ROOT / 'app/fieldtests.mjs').as_uri()}";
const data = JSON.parse(fs.readFileSync("{ROOT / 'app/data.json'}", "utf8"));
const types = Object.keys(data.taxa), prior = ps => types.map(taxon => ({{ taxon, p: ps[taxon] || 0 }}));
const p = prior({{ "min.quartz": .6, "min.calcite": .4 }});
// no answers: the photo's own ranking
assert.deepEqual(rerank(data, p, {{}}).slice(0, 2), [{{ taxon: "min.quartz", p: .6 }}, {{ taxon: "min.calcite", p: .4 }}]);
// an answer moves the ranking, shares add up to 1, one wrong answer does not remove a type
const r = rerank(data, p, {{ acid: "fizz" }});
assert.equal(r[0].taxon, "min.calcite");
assert.ok(Math.abs(r.reduce((s, c) => s + c.p, 0) - 1) < 1e-9 && r.find(c => c.taxon === "min.quartz").p > .05);
assert.deepEqual(conflicts(data, "min.quartz", {{ acid: "fizz", scratch: "none" }}).map(t => t.id), ["acid"]);
// a rock that leaves a white streak is not pushed below the minerals that do
assert.equal(rerank(data, prior({{ "rock.granite": .5, "min.quartz": .3 }}), {{ streak: "white" }})[0].taxon, "rock.granite");
// every type's answer chances add up to 1; a type without data is left alone
for (const t of testsFor(data, Object.keys(data.followups))) for (const x of types)
  assert.ok(Math.abs(t.a.reduce((s, a) => s + likelihood(data, t, a.id, x), 0) - 1) < 1e-9, t.id + x);
assert.equal(likelihood(data, data.tests[0], "nail", "min.topaz"), 1 / 4);
// the suggested test is one that separates the leaders, and none is suggested when it is settled
assert.equal(nextTest(data, prior({{ "min.hematite": .5, "min.malachite": .5 }}), {{}}, data.tests), "streak");
assert.equal(nextTest(data, prior({{ "min.quartz": 1 }}), {{}}, data.tests), null);
// answers of an older version of the data are ignored
assert.equal(rerank(data, p, {{ acid: "gone", taste: "salty", "look:gone": "x" }})[0].taxon, "min.quartz");
""")
    r = subprocess.run(["node", str(tmp_path / "t.mjs")], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
