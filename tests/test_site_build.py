"""The review-site workflow publishes the app and the review page with a bare Python: no requirements installed."""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_site_builds_without_third_party_packages(tmp_path):
    (tmp_path / "c.csv").write_text((ROOT / "data_manifests/candidates/candidates.csv").open(encoding="utf-8").readline())
    r = subprocess.run([sys.executable, "-S", "-m", "services.review.build_site", str(tmp_path / "c.csv"), str(tmp_path / "site")],
                       cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert {p.name for p in (tmp_path / "site").iterdir()} == {"candidates.json", "taxa.json", "index.html"}


def test_committed_review_page_is_current():
    assert (ROOT / "review/index.html").read_text() == (ROOT / "apps/review/index.html").read_text()


def test_offline_list_covers_the_app_and_changes_with_it(tmp_path):
    app = tmp_path / "app"
    shutil.copytree(ROOT / "app", app)

    def run():
        shutil.copy(ROOT / "app/sw.js", app / "sw.js")
        r = subprocess.run([sys.executable, "-S", "-m", "services.app.build_offline", str(app)], cwd=ROOT, capture_output=True, text=True)
        assert r.returncode == 0, r.stderr
        text = (app / "sw.js").read_text()
        return text, *(json.loads(re.search(rf"^const {name} = (.*);$", text, re.M).group(1)) for name in ("FILES", "LAZY"))

    text, files, lazy = run()
    have = {p.relative_to(app).as_posix() for p in app.rglob("*") if p.is_file()} - {"sw.js"}
    assert set(files) | set(lazy) == have and not set(files) & set(lazy)
    assert {"index.html", "data.json", "offline.mjs", "model/reference.f32", "photos/index.json"} <= set(files)
    assert all(f"catalog/small/{p.split('/')[1]}" in files for p in lazy)  # shown without signal in place of the large one
    assert run()[0] == text
    (app / "data.json").write_text("{}")
    assert run()[0] != text
