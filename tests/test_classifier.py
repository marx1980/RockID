"""The trained classifier: JS and Python agree, the shipped one fits the library, and it knows when a stone is none of its own."""
import json
import shutil
import subprocess
from collections import Counter
from pathlib import Path

import numpy as np
import pytest

from packages.taxonomy.loader import extra_taxa, load_taxonomy, released_taxa
from services.identifier.classifier import BLEND_DEFAULTS, Classifier, blend, load_beside
from services.identifier.knn import TaxonScore, decide
from services.model import classifier as training

ROOT = Path(__file__).resolve().parents[1]


def test_the_shipped_classifier_fits_the_library():
    meta = json.loads((ROOT / "app/model/reference.json").read_text())
    config = json.loads((ROOT / "app/model/config.json").read_text())
    m = load_beside(ROOT / "app/model/reference")
    assert m.types == sorted(released_taxa()) == sorted({i["t"] for i in meta["items"]})
    assert list(m.common.values()) == training.common(m.types)
    assert m.weights.shape == (len(m.types) + 1, meta["dim"] + 1) and np.isfinite(m.weights).all()
    assert config["classifier"] == BLEND_DEFAULTS and 0 < config["decision"]["max_other"] < 1
    # it was trained on these very photos, so it must know nearly all of them
    vec = np.fromfile(ROOT / "app/model/reference.f32", np.float32).reshape(-1, meta["dim"])
    sample = range(0, len(vec), 40)
    right = [max(s := m.shares(vec[i])[0], key=s.get) == meta["items"][i]["t"] for i in sample]
    assert np.mean(right) > 0.9


def test_the_extra_views():
    d = json.loads((ROOT / "data_manifests/private/views.json").read_text())
    known, live = set(load_taxonomy()) | set(extra_taxa()), set(released_taxa())
    assert set(training.KIND_OF) | set(training.KIND_OF.values()) <= known
    assert {t for t, _g, _v in d["items"]} <= known and {v for _t, _g, v in d["items"]} == {"whole", "stone", "ground"}
    vec, taxa, groups = training.load_views(ROOT / "data_manifests/private/views", live)
    assert len(vec) == len(taxa) == len(groups) and np.allclose(np.linalg.norm(vec, axis=1), 1, atol=1e-4)
    assert set(taxa) == live | {"other"}
    # a kind is no "other" stone while its own type is live, and a type that goes live brings its views but not its whole photos
    count = lambda live: Counter(training.load_views(ROOT / "data_manifests/private/views", live)[1])["other"]
    of = lambda t, whole=True: sum(x == t and (whole or v != "whole") for x, _g, v in d["items"])
    assert count(live - {"rock.chert"}) == taxa.count("other") + of("rock.chert") + sum(of(k) for k, t in training.KIND_OF.items() if t == "rock.chert")
    assert training.load_views(ROOT / "data_manifests/private/views", live | {"min.galena"})[1].count("min.galena") == of("min.galena", False) > 0


def test_common_types_come_first_when_a_photo_is_unclear():
    cands = [TaxonScore(t, .5, .8, ("s",)) for t in ("min.azurite", "rock.granite")]
    common = dict(zip(("min.azurite", "rock.granite"), training.common(["min.azurite", "rock.granite"])))
    assert common == {"min.azurite": 2, "rock.granite": 5}
    even = {"min.azurite": .5, "rock.granite": .5}
    assert blend(cands, even, common=common)[0].taxon_id == "rock.granite"
    assert blend(cands, {"min.azurite": .95, "rock.granite": .05}, common=common)[0].taxon_id == "min.azurite"
    assert blend(cands, even)[0].probability == blend(cands, even)[1].probability == .5


def test_a_stone_of_another_type_is_none_of_its_own():
    pytest.importorskip("sklearn")
    rng = np.random.default_rng(0)
    centre = np.eye(12)[:6]
    draw = lambda k, n: (lambda v: v / np.linalg.norm(v, axis=1, keepdims=True))(centre[k] + rng.normal(scale=.15, size=(n, 12)))
    vec, taxa = np.vstack([draw(k, 40) for k in range(6)]), [t for t in ("a", "b", "c", "x", "y", "z") for _ in range(40)]
    m = training.fit(vec, taxa, ["a", "b", "c"])
    for k, t in enumerate(("a", "b", "c", None, None, None)):
        for q in draw(k, 10):
            shares, other = m.shares(q)
            assert abs(sum(shares.values()) - 1) < 1e-6 and (other < .5) == (t is not None)
            assert t is None or max(shares, key=shares.get) == t


def test_no_collection_is_split_over_folds():
    groups = ["big"] * 50 + [f"p{i}" for i in range(30) for _ in range(3)]
    f = training.folds(groups, big=40, pools=4)
    assert set(f[:50]) == {"big"} and all(len(set(f[50 + 3 * i:53 + 3 * i])) == 1 for i in range(30)) and len(set(f)) == 5


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_js_matches_python(tmp_path):
    rng = np.random.default_rng(3)
    types = ["a", "b", "c", "d", "e"]
    m = Classifier(types, rng.normal(size=(6, 9)), [1, 5, 3, 2, 4])
    m.save(tmp_path / "classifier.json")
    assert np.array_equal(Classifier.load(tmp_path / "classifier.json").weights, m.weights) and Classifier.load(tmp_path / "classifier.json").common == m.common
    cfg, dec = {"weight": .6, "floor": .01, "common": .3}, {"ood_similarity": .4, "accept_probability": .4, "min_margin": .05, "min_specimens": 1, "max_other": .5}
    cases, expected = [], []
    for _ in range(60):
        found = rng.permutation(types)[: rng.integers(1, 5)]
        p = rng.dirichlet(np.ones(len(found)))
        cands = [TaxonScore(str(t), float(x), float(rng.uniform(.2, .9)), ("s",)) for t, x in zip(found, p)]
        q = rng.normal(size=8).astype(np.float32)
        shares, other = m.shares(q)
        out = blend(cands, shares, cfg, m.common)
        d = decide(out, **dec, other=other)
        assert len(out) == 5 and abs(sum(c.probability for c in out) - 1) < 1e-9
        cases.append({"q": q.tolist(), "cands": [{"taxon": c.taxon_id, "p": c.probability, "bestSimilarity": c.best_similarity, "specimens": ["s"]} for c in cands]})
        expected.append((d.status, [c.taxon_id for c in out], [c.probability for c in out], other))
    assert {e[0] for e in expected} == {"identified", "uncertain", "unknown"}
    (tmp_path / "f.json").write_text(json.dumps({"cases": cases, "cfg": cfg, "dec": dec}))
    (tmp_path / "run.mjs").write_text(f"""import {{ Classifier, blend, decide }} from "{(ROOT / 'app/model/core.mjs').as_uri()}"; import fs from "node:fs";
const read = f => JSON.parse(fs.readFileSync(process.argv[2] + "/" + f, "utf8")), f = read("f.json"), m = new Classifier(read("classifier.json"));
console.log(JSON.stringify(f.cases.map(c => {{ const {{ shares, other }} = m.shares(Float32Array.from(c.q)), out = blend(c.cands, shares, f.cfg, m.common);
  return [decide(out, f.dec, other).status, out.map(x => x.taxon), out.map(x => x.p), other]; }})));""")
    got = json.loads(subprocess.run(["node", str(tmp_path / "run.mjs"), str(tmp_path)], capture_output=True, text=True, check=True).stdout)
    for e, g in zip(expected, got):
        assert e[0] == g[0] and e[1] == g[1] and np.allclose(e[2], g[2], atol=1e-4) and abs(e[3] - g[3]) < 1e-4
