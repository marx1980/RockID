"""Runs the browser checks of both pages (tests/browser/*.cjs). Needs node with playwright or playwright-core;
CHROME_PATH picks the browser. CI provides both, elsewhere they skip."""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
FIND = "try{require.resolve('playwright')}catch{require.resolve('playwright-core')}"
pytestmark = pytest.mark.skipif(
    not shutil.which("node") or subprocess.run(["node", "-e", FIND], capture_output=True).returncode != 0,
    reason="playwright for node not available",
)


@pytest.mark.parametrize("script, page", [("app_page.cjs", "app"), ("review_page.cjs", "apps/review")])
def test_page(script, page):
    r = subprocess.run(["node", str(ROOT / "tests/browser" / script), str(ROOT / page)], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, r.stdout + r.stderr
