"""The colour step of the identification: JS and Python agree, and every live type has its data."""
import csv
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from packages.taxonomy.loader import TAXONOMY_DIR, extra_taxa, load_taxonomy, released_taxa
from services.identifier.colour import COLOURS, ColourIndex, add_colour
from services.identifier.knn import ReferenceIndex, ReferenceItem, identify
from services.model.colours import written

ROOT = Path(__file__).resolve().parents[1]
CORE = (ROOT / "app/model/core.mjs").as_uri()
needs_node = pytest.mark.skipif(not shutil.which("node"), reason="node not installed")


def _node(tmp_path, body: str, data) -> object:
    (tmp_path / "f.json").write_text(json.dumps(data))
    (tmp_path / "run.mjs").write_text(f"""import * as core from "{CORE}"; import fs from "node:fs";
const f = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
{body}""")
    return json.loads(subprocess.run(["node", str(tmp_path / "run.mjs"), str(tmp_path / "f.json")], capture_output=True, text=True, check=True).stdout)


def test_colour_data_covers_the_types():
    extra = json.loads((ROOT / "app/model/colours.json").read_text())
    meta = json.loads((ROOT / "app/model/reference.json").read_text())
    assert tuple(extra["colours"]) == COLOURS and extra["written"] == written()
    assert set(extra["written"]) == set(released_taxa()) == {i["t"] for i in meta["items"]}
    measured = [i["c"] for i in meta["items"] if "c" in i] + [c for cs in extra["photos"].values() for c in cs]
    assert all(len(c) == len(COLOURS) and 90 <= sum(c) <= 110 for c in measured)
    assert sum("c" in i for i in meta["items"]) > 0.9 * len(meta["items"])


def test_every_type_has_its_features():
    with (TAXONOMY_DIR / "features.csv").open(newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    ids = [r["taxon_id"] for r in rows]
    assert len(ids) == len(set(ids)) and set(ids) == set(load_taxonomy()) | set(extra_taxa())
    for r in rows:
        named = r["colours"].split("|") + [c for c in r["sometimes"].split("|") if c]
        assert set(named) <= set(COLOURS) and len(named) == len(set(named)), r["taxon_id"]
        assert r["shine"] and r["weight"] and r["sources"], r["taxon_id"]


def test_measured_and_written_colours_tell_types_apart():
    green, red = [0] * 8 + [100, 0, 0], [0] * 4 + [100] + [0] * 6
    items = [("a", green, f"a{i}") for i in range(30)] + [("b", red, f"b{i}") for i in range(30)]
    flat = {"a": [1] * 11, "b": [1] * 11}
    fit = ColourIndex(items, flat).fit(green)
    assert fit["a"] > 1 > fit["b"]
    # without photos of a type the written colours decide
    told = ColourIndex([("c", green, "c0")], {"c": [1] * 11, "a": [.04] * 8 + [1, .04, .04], "b": [.04] * 4 + [1] + [.04] * 6}).fit(green)
    assert told["a"] > 1 > told["b"]


@needs_node
def test_js_names_colours_and_leaves_a_plain_backdrop_out(tmp_path):
    w = h = 60
    on = lambda bg, stone: [v for y in range(h) for x in range(w) for v in (stone if abs(x - 30) < 14 and abs(y - 30) < 14 else bg)]
    shots = {"green on white": on((250, 250, 250), (40, 130, 60)), "red on black": on((5, 5, 5), (190, 40, 30)),
             "black on white": on((250, 250, 250), (20, 20, 20)), "white on white": on((250, 250, 250), (240, 240, 240))}
    got = _node(tmp_path, """console.log(JSON.stringify(Object.fromEntries(Object.entries(f).map(([k, d]) =>
  [k, core.percent(core.stoneColours({ data: Uint8Array.from(d), width: 60, height: 60, channels: 3 }))]))));""", shots)
    for name, colour in (("green on white", "green"), ("red on black", "red"), ("black on white", "black"), ("white on white", "white")):
        assert got[name][COLOURS.index(colour)] > 90, (name, got[name])


@needs_node
def test_js_ranking_with_colours_matches_python(tmp_path):
    rng = np.random.default_rng(7)
    types = sorted(released_taxa())[:6]
    centre, tint = rng.normal(size=(6, 16)), rng.dirichlet(np.full(11, .4), 6)
    colour = lambda t: np.round(100 * rng.dirichlet(12 * tint[t] + .05)).astype(int).tolist()
    items, vec = [], []
    for i in range(600):
        t = i % 6
        v = centre[t] + rng.normal(scale=1.2, size=16)
        vec.append(v / np.linalg.norm(v))
        items.append({"id": f"p{i}", "s": f"s{i // 12}{t}", "t": types[t], **({"c": colour(t)} if i % 7 else {})})
    extra = {"photos": {types[1]: [colour(1) for _ in range(5)]}, "written": {t: written()[t] for t in types}}
    vec, vote, cfg = np.array(vec), {"neighbours": 200, "stones": 8}, {"width": .25, "prior": 20, "weight": .5, "floor": .003}
    queries = [(v / np.linalg.norm(v), colour(t)) for t in range(6) for v in centre[t] + rng.normal(scale=1.2, size=(3, 16))]
    index, colours = ReferenceIndex([ReferenceItem(i["id"], i["s"], i["t"]) for i in items], vec), ColourIndex.of({"items": items}, extra, cfg)
    expected = [add_colour(identify(index, q, vote=vote)[0], colours.fit(c), cfg) for q, c in queries]
    got = _node(tmp_path, """const index = new core.ReferenceIndex(Float32Array.from(f.vec), f.items, 16), colours = new core.ColourIndex(f.items, f.extra, f.cfg);
console.log(JSON.stringify(f.queries.map(([q, c]) => core.addColour(core.identify(index, Float32Array.from(q), 50, {}, f.vote).cands, colours.fit(c), f.cfg)
  .map(x => [x.taxon, x.p]))));""", {"vec": vec.ravel().tolist(), "items": items, "extra": extra, "cfg": cfg, "vote": vote,
                                       "queries": [(q.tolist(), c) for q, c in queries]})
    for e, g in zip(expected, got):
        assert [c.taxon_id for c in e] == [t for t, _ in g]
        assert np.allclose([c.probability for c in e], [p for _, p in g], atol=2e-4)
