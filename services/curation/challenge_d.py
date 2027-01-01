"""Challenge set D: single test photos for types that are not in the live app yet (docs/CHALLENGE_D.md).

  pool    candidates.csv decisions.json reference.csv types.txt out_pool.csv [--vault a.csv ...] [--c-review c.csv]
  freeze  pool.csv review.csv decisions.json out_challenge_d.csv [--reference reference.csv]
          [--leaks leakage_check.json] [--photos out_photos.csv]

A photo is eligible only if its photographer has no reference photo of ANY type and no case in another test set.
A museum credited instead of a photographer is eligible only for types it supplies no reference photo of.
One photo per stone. Truth labels go to the vault branch, never to main; --photos writes the list without labels
that the runner needs to fetch, embed and compare the photos.
"""
import argparse
import csv
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import unquote

from packages.taxonomy.loader import extra_taxa, load_taxonomy
from services.curation.apply import CHALLENGE_COLUMNS
from services.curation.split import _h, _page
from services.ingestion.candidates import CANDIDATE_COLUMNS, read_candidates
from services.ingestion.decisions import load_decisions, save_decisions

PHOTO_COLUMNS = ["case_id", "specimen_id", "source_url", "media_url"]
PER_PHOTOGRAPHER, PER_MUSEUM, PER_TYPE = 3, 12, 60
COPY_DISTANCE = 4  # of 64 pHash bits; in set D copies were 0 to 2 apart, chance look-alikes of other types 6 to 8
_NOISE = {"user", "own", "work", "photo", "by"}
# Collections photographed by several people and uploaded to Commons under the photographers' names
_SHARED_COLLECTIONS = {"Estonian Museum of Natural History": "Europeana: The Estonian Museum of Natural History", "GeoDIL": "GeoDIL"}
# Photographers whose Commons photos a museum also publishes as its own
_ALSO_PUBLISHED_BY = {"ivar leidus": "Europeana: Department of Geology, TalTech"}
# Departments of one museum that share its photographers and its way of taking pictures
_SAME_MUSEUM = {"Smithsonian NMNH Education and Outreach": "Smithsonian NMNH Mineral Sciences"}


def photographer_key(author: str, source: str) -> str:
    """One key per person: 'Parent Géry', 'Géry PARENT' and 'User:Géry Parent' are the same photographer.
    Empty when a museum is credited instead of a person."""
    a = (author or "").strip()
    if a in ("", source) or a.lower().startswith("europeana:") or "natural history museum" in a.lower():
        return ""
    if "lavinsky" in a.lower():
        return "lavinsky robert"
    a = re.sub(r"https?://\S+", " ", a)
    bare = re.sub(r"\([^)]*\)?", " ", a)
    a = bare if re.search(r"\w", bare) else a
    a = unicodedata.normalize("NFKD", a).lower()
    a = "".join(c for c in a if not unicodedata.combining(c))
    words = set(re.findall(r"\w+", a))
    return " ".join(sorted(words - _NOISE or words))


def museum_key(author: str, source: str, url: str) -> str:
    """The museum a photo comes from: named in its Commons file name, or credited instead of a photographer."""
    name = unquote(url or "").replace("_", " ")
    for words, museum in _SHARED_COLLECTIONS.items():
        if words in name:
            return museum
    return "" if photographer_key(author, source) else _SAME_MUSEUM.get(source, source)


def collection_key(author: str, source: str, url: str = "") -> str:
    """Photos with the same key never vouch for each other: one museum, or else one photographer."""
    p = photographer_key(author, source)
    m = museum_key(author, source, url) or _ALSO_PUBLISHED_BY.get(p, "")
    return f"museum:{m}" if m else f"person:{p}"


def _rows(path) -> list[dict]:
    with Path(path).open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def _names() -> dict[str, re.Pattern]:
    return {t: re.compile(rf"(?<![\w-]){re.escape(re.sub(r'\s*\(.*?\)', '', x.canonical_name).lower())}s?(?![\w-])")
            for t, x in {**load_taxonomy(), **extra_taxa()}.items()}


def names_another_type(title: str, taxon: str, names: dict[str, re.Pattern]) -> str:
    """Another listed type named in the title ('Galena on fluorite'): which stone is meant is then unclear."""
    t = title.lower().replace("_", " ")
    own = names[taxon].search(t)
    for other, pat in names.items():
        m = pat.search(t)
        if other != taxon and m and not (own and own.start() <= m.start() and m.end() <= own.end()):
            return other
    return ""


def pool(candidates_csv, decisions_path, reference_csv, types, out_csv, vault=(), c_review=None) -> dict:
    decisions = load_decisions(decisions_path)
    cands = read_candidates(candidates_csv)
    by_id = {c.candidate_id: c for c in cands}
    side = [(r["taxon_id"], r["author"], r["source_name"], r["specimen_id"], r["source_url"]) for r in _rows(reference_csv)]
    side += [(c.taxon_id, c.author, c.source_name, c.specimen_hint, c.source_url) for i, d in decisions.items()
             if d != "reject" and (c := by_id.get(i))]
    for path in vault:
        side += [(r["ground_truth_id"], r["author"], r["source_name"], r["specimen_id"], r["source_url"]) for r in _rows(path)]
    in_c = {r["candidate_id"] for r in _rows(c_review)} if c_review else set()
    people = {photographer_key(a, s) for _, a, s, _, _ in side} - {""}
    museum_types = {(t, m) for t, a, s, _, u in side if (m := museum_key(a, s, u))}
    stones, pages = {x[3] for x in side}, {_page(x[4]) for x in side}
    names, why = _names(), Counter()
    queues: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    seen_stone = set()
    for c in sorted(cands, key=lambda c: _h(c.candidate_id)):
        if c.taxon_id not in types or c.proposed_usage == "rejected":
            continue
        p, m = photographer_key(c.author, c.source_name), museum_key(c.author, c.source_name, c.source_url)
        reason = ("decided" if c.candidate_id in decisions or c.candidate_id in in_c else
                  "photographer_in_use" if p and p in people else
                  "museum_supplies_this_type" if m and (c.taxon_id, m) in museum_types else
                  "stone_or_page_in_use" if c.specimen_hint in stones or _page(c.source_url) in pages else
                  "names_another_type" if names_another_type(c.title, c.taxon_id, names) else
                  "same_stone" if (c.taxon_id, c.specimen_hint) in seen_stone else "")
        if reason:
            why[reason] += 1
            continue
        seen_stone.add((c.taxon_id, c.specimen_hint))
        queues[c.taxon_id][collection_key(c.author, c.source_name, c.source_url)].append(c)
    picked = []
    for t, by in sorted(queues.items()):
        capped = [v[:PER_PHOTOGRAPHER if k.startswith("person:") else PER_MUSEUM] for k, v in sorted(by.items(), key=lambda kv: _h(t + kv[0]))]
        got = [q[i] for i in range(max(map(len, capped))) for q in capped if i < len(q)]
        picked += got[:PER_TYPE]
    with Path(out_csv).open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(CANDIDATE_COLUMNS)
        w.writerows([getattr(c, k) for k in CANDIDATE_COLUMNS] for c in picked)
    n = Counter(c.taxon_id for c in picked)
    return {"left_out": dict(why), "photos": len(picked), "per_type": {t: n[t] for t in types}}


def freeze(pool_csv, review_csv, decisions_path, out_csv, reference=None, leaks=None, photos=None) -> dict:
    """Approved pool photos become cases d0001... Left out: copies of reference photos found by the leakage check, and
    photos from a museum that supplies reference photos of the same type (undecided again, so a later round can use them)."""
    review = {r["candidate_id"]: r["decision"] for r in _rows(review_csv)}
    decisions = load_decisions(decisions_path)
    found = json.loads(Path(leaks).read_text())["findings"] if leaks else []
    copies = {f[1] for f in found if f[0] != "near_duplicate" or f[3] <= COPY_DISTANCE}
    supplied = {(r["taxon_id"], museum_key(r["author"], r["source_name"], r["source_url"])) for r in _rows(reference)} if reference else set()
    chosen = [c for c in read_candidates(pool_csv) if review.get(c.candidate_id, "").startswith("approve")]
    rows = [{"case_id": f"d{n:04d}", "candidate_id": c.candidate_id, "ground_truth_id": c.taxon_id, "specimen_id": c.specimen_hint,
             "source_name": c.source_name, "source_url": c.source_url, "media_url": c.media_url, "author": c.author, "license": c.license}
            for n, c in enumerate(sorted(chosen, key=lambda c: _h(c.candidate_id)), start=1)]
    rows = [r for r in rows if r["case_id"] not in copies]
    museum = {r["candidate_id"] for r in rows if (m := museum_key(r["author"], r["source_name"], r["source_url"])) and (r["ground_truth_id"], m) in supplied}
    rows = [r for r in rows if r["candidate_id"] not in museum]
    with Path(out_csv).open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=CHALLENGE_COLUMNS)
        w.writeheader()
        w.writerows(rows)
    if photos:
        with Path(photos).open("w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=PHOTO_COLUMNS, extrasaction="ignore")
            w.writeheader()
            w.writerows(rows)
    keep = {r["candidate_id"] for r in rows}
    for c in read_candidates(pool_csv):
        if c.candidate_id in museum:
            decisions.pop(c.candidate_id, None)
        elif c.candidate_id in review:
            decisions[c.candidate_id] = "reserve" if c.candidate_id in keep else "reject"
    save_decisions(decisions_path, decisions)
    return {"cases": len(rows), "copies_left_out": len(copies), "museum_supplies_type": len(museum), "per_type": dict(Counter(r["ground_truth_id"] for r in rows))}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("pool")
    for a in ("candidates", "decisions", "reference", "types", "out"):
        p.add_argument(a)
    p.add_argument("--vault", nargs="*", default=[])
    p.add_argument("--c-review")
    f = sub.add_parser("freeze")
    for a in ("pool", "review", "decisions", "out"):
        f.add_argument(a)
    f.add_argument("--reference")
    f.add_argument("--leaks")
    f.add_argument("--photos")
    a = ap.parse_args()
    if a.cmd == "pool":
        r = pool(a.candidates, a.decisions, a.reference, Path(a.types).read_text().split(), a.out, a.vault, a.c_review)
    else:
        r = freeze(a.pool, a.review, a.decisions, a.out, a.reference, a.leaks, a.photos)
    print(json.dumps(r, indent=1))
