"""The reference photos of the types the live app names (packages/taxonomy/released.csv), for build-model.

  python -m services.model.released data_manifests/reference/reference.csv /tmp/reference.csv
"""
import csv
import sys
from pathlib import Path

from packages.taxonomy.loader import released_taxa


def released(reference_csv, out_csv) -> int:
    with Path(reference_csv).open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        columns, rows = reader.fieldnames, [r for r in reader if r["taxon_id"] in released_taxa()]
    with Path(out_csv).open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=columns)
        w.writeheader()
        w.writerows(rows)
    return len(rows)


if __name__ == "__main__":
    print(f"{released(*sys.argv[1:])} photos of {len(released_taxa())} types")
