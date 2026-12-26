"""Build app/data.json from the taxonomy data files.  python -m services.app.build_data app/data.json"""
import csv
import json
import sys
from pathlib import Path

from packages.taxonomy.loader import TAXONOMY_DIR, extra_rows, extra_taxa, load_taxonomy, released_taxa


def field_tests() -> tuple[list[dict], dict[str, dict[str, list[str]]]]:
    """The field tests with their answers, and per taxon the answers it can give."""
    with (TAXONOMY_DIR / "field_test_questions.csv").open(newline="", encoding="utf-8") as fh:
        tests = [{"id": r["test"], "q": r["question"],
                  "a": [dict(zip(("id", "label"), a.split("=", 1))) for a in r["answers"].split("|")]} for r in csv.DictReader(fh)]
    with (TAXONOMY_DIR / "field_tests.csv").open(newline="", encoding="utf-8") as fh:
        # an empty cell counts as every answer being equally likely, so leave one only for a type the model does not know
        taxa = {r["taxon_id"]: {t["id"]: r[t["id"]].split("|") for t in tests if r[t["id"]]} for r in csv.DictReader(fh)}
    return tests, taxa


# Added rocks have a family but no class; the app shows one of these, in the wording of properties.csv.
ROCK_CLASSES = (("igneous.volcanic", "Igneous (extrusive)"), ("igneous", "Igneous (intrusive)"), ("sedimentary", "Sedimentary"),
                ("metamorphic", "Metamorphic"), ("impact", "Impact"))


COLOURS = ("white", "grey", "black", "brown", "red", "pink", "orange", "yellow", "green", "blue", "purple")  # as in app/model/core.mjs


def rock_class(family: str) -> str:
    return next((name for start, name in ROCK_CLASSES if family.startswith(start)), "")


def aliases() -> dict[str, list[str]]:
    """Other names and varieties per taxon, which the catalog search also finds."""
    with (TAXONOMY_DIR / "aliases.csv").open(newline="", encoding="utf-8") as fh:
        return {r["taxon_id"]: r["also"].split("|") for r in csv.DictReader(fh)}


def features() -> dict[str, dict]:
    """What each type looks and feels like (features.csv): colours, colours it sometimes has, shine, weight, density."""
    with (TAXONOMY_DIR / "features.csv").open(newline="", encoding="utf-8") as fh:
        return {r["taxon_id"]: r for r in csv.DictReader(fh)}


def build() -> dict:
    tax, released = load_taxonomy(), released_taxa()
    with (TAXONOMY_DIR / "properties.csv").open(newline="", encoding="utf-8") as fh:
        props = {r["taxon_id"]: r for r in csv.DictReader(fh)}
    with (TAXONOMY_DIR / "followups.csv").open(newline="", encoding="utf-8") as fh:
        groups = {}
        for r in csv.DictReader(fh):
            answers = [a.split("=", 1) for a in r["answers"].split("|")]
            groups[r["confusion_group"]] = {"q": r["test"], "a": [{"label": l, "taxon": t} for l, t in answers]}
    tests, can = field_tests()
    also, look = aliases(), features()
    taxa = {}
    # The added taxa are listed too, for photos labelled with one. `core` marks the types the live model names
    # (released.csv), which are the ones offered in the label list.
    for tid, t in {**tax, **extra_taxa()}.items():
        p = props[tid] if tid in tax else extra_rows()[tid]
        taxa[tid] = {
            "name": t.canonical_name, "category": t.category.title(), "group": t.confusion_group,
            "makeup": p["formula_or_makeup"], "hardness": p["hardness"], "streak": p["streak"],
            "luster": p["luster"], "class": p["class"] or rock_class(p.get("family", "")), "features": [f for f in p["features"].split("|") if f],
            "colours": look[tid]["colours"].split("|"), "sometimes": [c for c in look[tid]["sometimes"].split("|") if c],
            "shine": look[tid]["shine"].split("|"), "weight": look[tid]["weight"].split("|"), "density": look[tid]["density"],
            **({"also": also[tid]} if tid in also else {}),
            **({"core": 1} if tid in released else {}), **({"tests": can[tid]} if tid in can else {}),
        }
    return {"taxonomy_version": "mvp21-v1", "taxa": taxa, "followups": groups, "tests": tests}


def check(data: dict) -> list[str]:
    problems = []
    for g, f in data["followups"].items():
        for a in f["a"]:
            if a["taxon"] not in data["taxa"]:
                problems.append(f"{g}: unknown taxon {a['taxon']}")
            elif data["taxa"][a["taxon"]]["group"] != g:
                problems.append(f"{g}: {a['taxon']} is not in this group")
    answers = {t["id"]: {a["id"] for a in t["a"]} for t in data["tests"]}
    for tid, t in data["taxa"].items():
        if t.get("core") and "tests" not in t:
            problems.append(f"{tid}: no field tests")
        for test, can in t.get("tests", {}).items():
            if not set(can) <= answers[test]:
                problems.append(f"{tid}: unknown {test} answer in {can}")
    problems += [f"{tid}: field tests for an unknown taxon" for tid in field_tests()[1] if tid not in data["taxa"]]
    known = set(COLOURS)
    problems += [f"{tid}: unknown colour" for tid, t in data["taxa"].items() if not set(t["colours"]) or not {*t["colours"], *t["sometimes"]} <= known]
    problems += [f"{tid}: other names for an unknown taxon" for tid in aliases() if tid not in data["taxa"]]
    return problems


if __name__ == "__main__":
    d = build()
    assert not check(d), check(d)
    Path(sys.argv[1]).parent.mkdir(parents=True, exist_ok=True)
    Path(sys.argv[1]).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
