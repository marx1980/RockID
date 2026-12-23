"""The review-site workflow publishes the app and the review page with a bare Python: no requirements installed."""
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
