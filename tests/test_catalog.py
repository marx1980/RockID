import csv
import json
import shutil
import subprocess
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image

from services.app.build_data import aliases, build as app_data
from services.app.catalog_photos import build, choices, photo_rows, sized

ROOT = Path(__file__).resolve().parents[1]


NO_PHOTO = {"rock.talc-carbonate"}  # no free photo of the rock itself found


def test_every_type_has_a_photo_with_credit():
    index = json.loads((ROOT / "app/catalog/index.json").read_text(encoding="utf-8"))
    live = json.loads((ROOT / "app/photos/index.json").read_text(encoding="utf-8"))
    rows, chosen = photo_rows({p["id"] for p in index.values()}), choices()
    assert set(index) == set(app_data()["taxa"]) - NO_PHOTO
    assert {p.name for p in (ROOT / "app/catalog/small").glob("*.jpg")} == {p["file"] for p in index.values()}
    large = {p.name for p in (ROOT / "app/catalog").glob("*.jpg")}
    for taxon, p in index.items():
        row = rows[p["id"]]
        assert row["taxon_id"] == taxon and p["license"] == row["license"] and p["by"] and p["url"].startswith("http"), taxon
        assert taxon in live or (p["file"] in large and p["id"] == chosen.get(taxon, p["id"])), taxon
    assert large <= {p["file"] for p in index.values()}


def test_a_live_type_keeps_its_match_photo_and_the_others_get_their_own(tmp_path):
    def jpeg() -> bytes:
        out = BytesIO()
        Image.new("RGB", (900, 600), "gray").save(out, "JPEG")
        return out.getvalue()
    (tmp_path / "photos").mkdir()
    (tmp_path / "photos/a.jpg").write_bytes(jpeg())
    (tmp_path / "photos/index.json").write_text(json.dumps({"min.a": {"file": "a.jpg", "id": "a"}}))
    rows = {i: {"asset_id": i, "author": "A", "license": "CC0", "source_url": "s", "media_url": i} for i in "abcd"}
    index = build({"min.a": ["b"], "min.b": ["b", "c"]}, rows, {"min.b": "c", "min.d": "d"}, tmp_path, lambda u: jpeg())
    assert {t: p["id"] for t, p in index.items()} == {"min.a": "a", "min.b": "c", "min.d": "d"}
    assert len(list((tmp_path / "catalog").glob("*.jpg"))) == 2
    assert all(Image.open(tmp_path / "catalog/small" / p["file"]).size == (240, 240) for p in index.values())


def test_wikimedia_photos_are_asked_for_resized_first():
    u = "https://upload.wikimedia.org/wikipedia/commons/f/f5/A_b.jpg?utm_source=x"
    assert sized(u) == ["https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f5/A_b.jpg/960px-A_b.jpg", u]
    assert sized("https://x.org/a.jpg") == ["https://x.org/a.jpg"]


def test_rocks_have_a_class_and_other_names_are_not_the_types_own():
    taxa = app_data()["taxa"]
    assert taxa["rock.obsidian"]["class"] == "Igneous (extrusive)" and taxa["rock.schist"]["class"] == "Metamorphic"
    for tid, names in aliases().items():
        assert names and all(n and n != taxa[tid]["name"] for n in names) and len(set(names)) == len(names), tid
    with (ROOT / "packages/taxonomy/aliases.csv").open(newline="", encoding="utf-8") as fh:
        ids = [r["taxon_id"] for r in csv.DictReader(fh)]
    assert len(ids) == len(set(ids))


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_catalog_search(tmp_path):
    (tmp_path / "t.mjs").write_text(f"""
import assert from "node:assert";
import fs from "node:fs";
import {{ search }} from "{(ROOT / 'app/catalog.mjs').as_uri()}";
const {{ taxa }} = JSON.parse(fs.readFileSync("{ROOT / 'app/data.json'}", "utf8"));
const names = q => search(taxa, q).map(f => taxa[f.id].name);
assert.equal(names("").length, Object.keys(taxa).length);
assert.deepEqual(search(taxa, "Tiger’s eye"), [{{ id: "min.quartz", via: "Tiger's eye" }}]);
assert.deepEqual(search(taxa, "кварц"), []);
assert.deepEqual(search(taxa, "QUARTZ")[0], {{ id: "min.quartz" }});
assert.deepEqual(names("bastnasite"), ["Bastnäsite"]);
assert.deepEqual(names("SiO2"), ["Carnelian", "Quartz"]);
assert.deepEqual(names("garnet").slice(0, 3), ["Almandine", "Andradite", "Grossular"]);
assert.deepEqual(names("gray sediment"), names("grey sediment"));
assert.ok(names("blue sulfide").includes("Covellite") && !names("blue sulfide").includes("Azurite"));
assert.deepEqual(names("zzz"), []);
""")
    r = subprocess.run(["node", str(tmp_path / "t.mjs")], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
