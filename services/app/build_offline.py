"""Fill in the file list of the published app's sw.js, so that the app works without signal.
Standard library only: the review-site workflow runs this without installing requirements.

  python -m services.app.build_offline site/app

Everything is stored on the phone at the first visit, except the large catalog photos, which are stored once seen.
The hashes make sw.js change whenever a file does; that is how a phone finds a new version."""
import hashlib
import json
import sys
from pathlib import Path


def build_offline(app: str | Path) -> dict[str, dict[str, str]]:
    app = Path(app)
    lists: dict[str, dict[str, str]] = {"FILES": {}, "LAZY": {}}
    for f in sorted(p for p in app.rglob("*") if p.is_file()):
        path = f.relative_to(app).as_posix()
        if path == "sw.js":
            continue
        lazy = path.startswith("catalog/") and path.count("/") == 1 and f.suffix == ".jpg"
        lists["LAZY" if lazy else "FILES"][path] = hashlib.sha256(f.read_bytes()).hexdigest()[:16]
    text = (app / "sw.js").read_text(encoding="utf-8")
    for name, files in lists.items():
        empty = f"const {name} = {{}};"
        if text.count(empty) != 1:
            raise SystemExit(f"sw.js: expected one '{empty}'")
        text = text.replace(empty, f"const {name} = {json.dumps(files, separators=(',', ':'))};")
    (app / "sw.js").write_text(text, encoding="utf-8")
    return lists


if __name__ == "__main__":
    done = build_offline(sys.argv[1])
    print({k: len(v) for k, v in done.items()})
