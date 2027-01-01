import csv
import json
from dataclasses import replace

import numpy as np

from services.curation.challenge_d import collection_key, freeze, names_another_type, photographer_key, pool, _names
from services.ingestion.candidates import read_candidates, write_candidates
from services.model.new_types import confirm, interval, select
from tests.test_promote_v2 import _cand

COMMONS = "Wikimedia Commons"


def _c(i, taxon, author, source=COMMONS, **kw):
    return replace(_cand(i, taxon), author=author, source_name=source, title=kw.pop("title", "Specimen"), **kw)


def _csv(path, columns, rows):
    with path.open("w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(columns)
        w.writerows(rows)


def test_one_key_per_photographer():
    keys = {photographer_key(a, COMMONS) for a in ("Parent Géry", "Géry PARENT", "User:Géry Parent")}
    assert len(keys) == 1
    assert photographer_key("James St. John (jsj1771) https://www.flickr.com/people/jsjgeology/", COMMONS) == photographer_key("James St. John", COMMONS)
    assert photographer_key("Museum X", "Museum X") == ""
    assert collection_key("", "Museum X") == "museum:Museum X"


def test_museum_photos_on_commons_count_as_the_museums():
    url = "https://commons.wikimedia.org/wiki/File:Estonian_Museum_of_Natural_History_Specimen_No_1_photo_(g27_g27-5_jpg).jpg"
    museum = "Europeana: The Estonian Museum of Natural History"
    assert collection_key("Mai Seppel", COMMONS, url) == collection_key("Tiit Hunt", COMMONS, url) == collection_key(museum, museum, "https://e/1")
    assert collection_key("Ivar Leidus", COMMONS, "https://c/File:Epidote.jpg") == "museum:Europeana: Department of Geology, TalTech"
    assert collection_key("Someone Else", COMMONS, "https://c/File:Epidote.jpg") == "person:else someone"
    minerals, teaching = "Smithsonian NMNH Mineral Sciences", "Smithsonian NMNH Education and Outreach"
    assert collection_key(teaching, teaching, "http://n2t.net/x") == collection_key(minerals, minerals, "http://n2t.net/y")


def test_title_naming_a_second_type_is_spotted():
    names = _names()
    assert names_another_type("Galena on fluorite, Illinois", "min.galena", names) == "min.fluorite"
    assert names_another_type("Galena, Illinois", "min.galena", names) == ""
    assert names_another_type("Granite pegmatite", "rock.pegmatite", names) == "rock.granite"


def test_pool_takes_only_new_photographers_and_new_museums(tmp_path):
    cands = [_c(1, "min.galena", "Known Person"), _c(2, "min.galena", "PERSON known"), _c(3, "min.galena", "New Person"),
             _c(4, "min.galena", "Museum X", "Museum X"), _c(5, "min.galena", "Museum Y", "Museum Y"), _c(6, "min.topaz", "Museum X", "Museum X"),
             *[_c(10 + i, "min.galena", "Busy Person") for i in range(6)], _c(30, "min.galena", "Test Person"), _c(31, "rock.basalt", "Other Person")]
    write_candidates(tmp_path / "c.csv", cands)
    (tmp_path / "d.json").write_text("{}")
    cols = ["taxon_id", "author", "source_name", "specimen_id", "source_url"]
    _csv(tmp_path / "ref.csv", cols, [["rock.basalt", "Known Person", COMMONS, "x1", "https://lib/1"], ["min.galena", "Museum X", "Museum X", "x2", "https://lib/2"]])
    _csv(tmp_path / "a.csv", ["ground_truth_id", *cols[1:]], [["min.quartz", "Test Person", COMMONS, "x3", "https://lib/3"]])
    rep = pool(tmp_path / "c.csv", tmp_path / "d.json", tmp_path / "ref.csv", ["min.galena", "min.topaz"], tmp_path / "p.csv", [tmp_path / "a.csv"])
    got = [(c.taxon_id, c.author) for c in read_candidates(tmp_path / "p.csv")]
    assert ("min.galena", "New Person") in got and ("min.galena", "Museum Y") in got and ("min.topaz", "Museum X") in got
    assert not {a for _, a in got} & {"Known Person", "PERSON known", "Test Person", "Other Person"}
    assert ("min.galena", "Museum X") not in got
    assert sum(a == "Busy Person" for _, a in got) == 3
    assert rep["per_type"] == {"min.galena": 5, "min.topaz": 1}


def test_freeze_reserves_cases_and_leaves_out_copies(tmp_path):
    cands = [_c(i, "min.galena", f"P{i}") for i in range(4)]
    write_candidates(tmp_path / "p.csv", cands)
    (tmp_path / "d.json").write_text("{}")
    ids = [c.candidate_id for c in cands]
    _csv(tmp_path / "r.csv", ["candidate_id", "decision"], [[i, "approve_reference"] for i in ids[:3]] + [[ids[3], "reject"]])
    freeze(tmp_path / "p.csv", tmp_path / "r.csv", tmp_path / "d.json", tmp_path / "out.csv")
    first = list(csv.DictReader((tmp_path / "out.csv").open()))
    assert len(first) == 3
    (tmp_path / "leaks.json").write_text(json.dumps({"findings": [["near_duplicate", first[0]["case_id"], "ref", 0], ["near_duplicate", first[1]["case_id"], "other", 8]]}))
    freeze(tmp_path / "p.csv", tmp_path / "r.csv", tmp_path / "d.json", tmp_path / "out.csv", leaks=tmp_path / "leaks.json", photos=tmp_path / "photos.csv")
    assert "min.galena" not in (tmp_path / "photos.csv").read_text()
    rows = list(csv.DictReader((tmp_path / "out.csv").open()))
    assert [r["case_id"] for r in rows] == [r["case_id"] for r in first[1:]]  # numbering does not move when a copy is dropped
    d = json.loads((tmp_path / "d.json").read_text())
    assert sum(v == "reserve" for v in d.values()) == 2 and d[ids[3]] == "reject" and d[first[0]["candidate_id"]] == "reject"


def test_freeze_leaves_out_museums_that_supply_the_type(tmp_path):
    write_candidates(tmp_path / "p.csv", [_c(1, "min.galena", "Museum X", "Museum X"), _c(2, "min.topaz", "Museum X", "Museum X")])
    (tmp_path / "d.json").write_text("{}")
    ids = [c.candidate_id for c in read_candidates(tmp_path / "p.csv")]
    _csv(tmp_path / "r.csv", ["candidate_id", "decision"], [[i, "approve_challenge"] for i in ids])
    _csv(tmp_path / "ref.csv", ["taxon_id", "author", "source_name", "source_url"], [["min.galena", "Museum X", "Museum X", "https://lib/1"]])
    r = freeze(tmp_path / "p.csv", tmp_path / "r.csv", tmp_path / "d.json", tmp_path / "out.csv", tmp_path / "ref.csv")
    assert r["per_type"] == {"min.topaz": 1} and r["museum_supplies_type"] == 1
    assert json.loads((tmp_path / "d.json").read_text()) == {ids[1]: "reserve"}


def _library(tmp_path, spread):
    """'min.galena' is a tight cluster of its own; 'min.topaz' is scattered around three live types that look alike."""
    rng, items, vecs, ref = np.random.default_rng(1), [], [], []
    centre = {"min.quartz": 0, "rock.basalt": 1, "min.galena": 2, "min.topaz": 0, "min.calcite": 0, "min.fluorite": 0}
    for t, axis in centre.items():
        for i in range(30):
            v = rng.normal(0, spread, 40)
            v[axis] += 1
            if t == "min.topaz":  # every photo also has a look of its own, so other topaz photos are further away
                v[8 + i] += 1
            aid = f"{t}-{i}"
            items.append({"id": aid, "s": f"s-{aid}", "t": t})
            vecs.append(v / np.linalg.norm(v))
            ref.append([aid, f"Person {t} {i % 10}", COMMONS, f"https://lib/{aid}"])
    np.array(vecs, dtype=np.float32).tofile(tmp_path / "ref.f32")
    (tmp_path / "ref.json").write_text(json.dumps({"dim": 40, "items": items}))
    _csv(tmp_path / "ref.csv", ["asset_id", "author", "source_name", "source_url"], ref)
    (tmp_path / "types.txt").write_text("min.galena min.topaz")
    return np.array(vecs, dtype=np.float32), items


def test_select_keeps_the_clear_type_and_confirm_scores_a_separate_set(tmp_path):
    vecs, items = _library(tmp_path, 0.02)
    r = select(tmp_path / "ref", tmp_path / "ref.csv", ["min.galena", "min.topaz"], tmp_path / "s.json", tmp_path / "s.md")
    assert r["selected"] == ["min.galena"] and [s["dropped"] for s in r["dropped_in_order"]] == ["min.topaz"]
    assert "Galena" in (tmp_path / "s.md").read_text()
    vecs[[60, 0, 1]].tofile(tmp_path / "set.f32")
    (tmp_path / "set.json").write_text(json.dumps({"dim": 40, "items": [{"id": "d1"}, {"id": "d2"}, {"id": "left-out"}]}))
    _csv(tmp_path / "truth.csv", ["case_id", "ground_truth_id", "author", "source_name", "source_url"],
         [["d1", "min.galena", "Person min.galena 0", COMMONS, "https://d/1"], ["d2", "min.quartz", "Stranger", COMMONS, "https://d/2"]])
    c = confirm(tmp_path / "ref", tmp_path / "ref.csv", tmp_path / "s.json", tmp_path / "c.json", {"d": (tmp_path / "set", tmp_path / "truth.csv")})["d"]
    assert c["by_museum"] == {}
    c = c["all_library_photos"]
    assert c["live"]["cases"] == 1 and c["live_and_selected"]["cases"] == 2 and c["live_and_selected"]["per_type"]["min.galena"]["top1"] == 1


def test_a_photo_is_never_matched_to_its_own_photographer(tmp_path):
    from services.model.new_types import Library
    _library(tmp_path, 0.02)
    lib = Library(tmp_path / "ref", tmp_path / "ref.csv")
    seen = []
    lib.rank = lambda sims, mask: seen.append(set(lib.coll[mask])) or ["min.quartz"]
    lib.held_out({"min.quartz", "min.galena"})
    owners = [lib.coll[i] for i in np.flatnonzero(np.isin(lib.taxon, ["min.quartz", "min.galena"]))]
    assert len(seen) == 60 and all(o not in s for o, s in zip(owners, seen))


def test_interval_is_wide_for_few_cases():
    lo, hi = interval(0.5, 6)
    assert lo < 0.2 and hi > 0.8
