import csv
import json
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

from services.app.pick_photos import chosen, name_of, pick, rank

ROOT = Path(__file__).resolve().parents[1]


def jpeg(size=(1600, 900)) -> bytes:
    out = BytesIO()
    Image.new("RGB", size, "gray").save(out, "JPEG")
    return out.getvalue()


def test_the_photo_most_like_the_others_ranks_first():
    angles = [0, 10, 20, 90]  # 10 degrees is closest to the rest on average
    v = np.array([[np.cos(np.radians(a)), np.sin(np.radians(a))] for a in angles] + [[1, 0]])
    items = [{"id": str(a), "t": "min.a"} for a in angles] + [{"id": "p", "t": "min.a", "f": "polished"}]
    order = rank(v, items)["min.a"]
    assert order[0] in ("10", "20") and order[-1] == "90" and "p" not in order
    s = v[:4] @ v[:4].T
    assert order[0] == str(angles[int(np.argmax(s.sum(1)))])


def test_a_chosen_photo_goes_first_and_an_unreachable_one_gives_way(tmp_path):
    rows = {i: {"asset_id": i, "author": "Europeana: A", "license": "CC0", "source_url": "s", "media_url": i} for i in "abc"}
    (tmp_path / "old.jpg").write_bytes(b"x")
    ranked = {"min.a": ["a", "b", "c"]}
    assert pick(ranked, rows, {"min.a": "b"}, tmp_path / "one", lambda u: jpeg())["min.a"]["id"] == "b"
    got = pick(ranked, rows, {"min.a": "gone"}, tmp_path, lambda u: jpeg() if u == "c" else None)
    assert got["min.a"] == {"file": name_of("min.a", "c"), "id": "c", "by": "A", "license": "CC0", "url": "s"}
    assert [p.name for p in tmp_path.glob("*.jpg")] == [got["min.a"]["file"]]
    assert max(Image.open(tmp_path / got["min.a"]["file"]).size) == 720


def test_every_type_the_app_can_name_has_its_typical_photo_with_credit():
    photos = json.loads((ROOT / "app/photos/index.json").read_text(encoding="utf-8"))
    meta = json.loads((ROOT / "app/model/reference.json").read_text())
    vecs = np.fromfile(ROOT / "app/model/reference.f32", dtype="<f4").reshape(len(meta["items"]), meta["dim"])
    with (ROOT / "data_manifests/reference/reference.csv").open(newline="", encoding="utf-8") as fh:
        rows = {r["asset_id"]: r for r in csv.DictReader(fh)}
    own = [n for n, i in enumerate(meta["items"]) if i["id"] in rows]  # build-model picks before it adds the uploaded photos
    ranked, choices = rank(vecs[own], [meta["items"][n] for n in own]), chosen()
    assert all(rows[a]["taxon_id"] == t for t, a in choices.items())
    assert set(photos) == set(ranked)
    assert {p.name for p in (ROOT / "app/photos").glob("*.jpg")} == {p["file"] for p in photos.values()}
    for taxon, p in photos.items():
        assert p["id"] == choices.get(taxon, next(i for i in ranked[taxon] if i in rows)), taxon
        assert p["license"] == rows[p["id"]]["license"] and p["by"] and p["url"].startswith("http")
