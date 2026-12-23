import csv
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

TAXONOMY_DIR = Path(__file__).parent
DEFAULT_TAXONOMY = "mvp21"
CATEGORIES = {"MINERAL", "ROCK"}
EXTRA_TAXONOMIES = ("extra_minerals", "extra_rocks_ores")


@dataclass(frozen=True)
class Taxon:
    taxon_id: str
    canonical_name: str
    category: str
    rank: str
    confusion_group: str


@lru_cache
def load_taxonomy(name: str = DEFAULT_TAXONOMY) -> dict[str, Taxon]:
    path = TAXONOMY_DIR / f"{name}.csv"
    with path.open(newline="", encoding="utf-8") as fh:
        taxa = [Taxon(**row) for row in csv.DictReader(fh)]
    by_id = {t.taxon_id: t for t in taxa}
    if len(by_id) != len(taxa):
        raise ValueError(f"duplicate taxon_id in {path.name}")
    if len({t.canonical_name.lower() for t in taxa}) != len(taxa):
        raise ValueError(f"duplicate canonical_name in {path.name}")
    bad = [t.taxon_id for t in taxa if t.category not in CATEGORIES]
    if bad:
        raise ValueError(f"unknown category for {bad}")
    return by_id


def confusion_pairs(taxonomy: dict[str, Taxon]) -> list[tuple[str, str]]:
    """Taxon pairs sharing a confusion group; these seed the confusion-pair suite."""
    ids = sorted(taxonomy)
    return [
        (a, b)
        for i, a in enumerate(ids)
        for b in ids[i + 1 :]
        if taxonomy[a].confusion_group == taxonomy[b].confusion_group
    ]


@lru_cache
def extra_rows() -> dict[str, dict[str, str]]:
    """Taxa added after mvp21 (extra_minerals.csv, extra_rocks_ores.csv): taxon_id -> csv row."""
    out: dict[str, dict[str, str]] = {}
    for name in EXTRA_TAXONOMIES:
        path = TAXONOMY_DIR / f"{name}.csv"
        if path.exists():
            with path.open(newline="", encoding="utf-8") as fh:
                out.update({r["taxon_id"]: r for r in csv.DictReader(fh)})
    return out


def extra_taxa() -> dict[str, Taxon]:
    return {
        tid: Taxon(tid, r["canonical_name"], r.get("category") or "MINERAL", r["rank"], r["confusion_group"])
        for tid, r in extra_rows().items()
    }


def released_taxa() -> dict[str, Taxon]:
    """The types the live app names: mvp21 and the added types listed in released.csv."""
    with (TAXONOMY_DIR / "released.csv").open(newline="", encoding="utf-8") as fh:
        added = [r["taxon_id"] for r in csv.DictReader(fh)]
    extra = extra_taxa()
    return {**load_taxonomy(), **{t: extra[t] for t in added}}


def extra_taxon_ids() -> set[str]:
    """The reference manifest accepts these on top of the default taxonomy."""
    return set(extra_rows())
