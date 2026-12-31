"""The reference photos of the types the live app names (packages/taxonomy/released.csv), for build-model.
Leaves out those of data_manifests/held_back.csv: good photos of types that have plenty, where more of them
changed nothing or cost other types a little (results/teaching_photos/RESULT.md).

  python -m services.model.released data_manifests/reference/reference.csv /tmp/reference.csv
"""
import csv
import sys
from pathlib import Path

from packages.taxonomy.loader import released_taxa


HELD_BACK = Path(__file__).resolve().parents[2] / "data_manifests/held_back.csv"


def released(reference_csv, out_csv, held_back=HELD_BACK) -> int:
    with Path(held_back).open(newline="", encoding="utf-8") as fh:
        skip = {r["asset_id"] for r in csv.DictReader(fh)}
    with Path(reference_csv).open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        columns, rows = reader.fieldnames, [r for r in reader if r["taxon_id"] in released_taxa() and r["asset_id"] not in skip]
    with Path(out_csv).open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=columns)
        w.writeheader()
        w.writerows(rows)
    return len(rows)


if __name__ == "__main__":
    print(f"{released(*sys.argv[1:])} photos of {len(released_taxa())} types")
