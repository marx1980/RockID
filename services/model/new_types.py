"""Which types that are not live yet are recognised well enough to release? Rules: docs/CHALLENGE_D.md.

  python -m services.model.new_types select <reference embeddings prefix> <reference.csv> types.txt out.json out.md
  python -m services.model.new_types confirm <reference prefix> <reference.csv> select.json out.json \
      <set name>=<embeddings prefix>:<truth.csv> ...

select   Every library photo is ranked by its image vector (without colours) after all photos by its photographer (or museum)
         are taken out, so each answer rests on other people's stones. The weakest new type below the bar is dropped
         and the rest is scored again until every type left passes. If the live types then lose more than allowed, the type
         whose removal gives them back the most is dropped until they don't.
confirm  Scores separate test sets with the live types alone and with the selected types added. Under "by_museum" the
         selected types are set beside the live types' library photos from the same museum, scored without that museum.
"""
import json
import sys
from collections import Counter, defaultdict
from functools import cached_property
from pathlib import Path

import numpy as np

from packages.taxonomy.loader import extra_taxa, load_taxonomy, released_taxa
from services.curation.challenge_d import _rows, collection_key
from services.identifier.knn import FORM_DEFAULTS, Neighbor, ReferenceItem, aggregate
from services.model.evaluate import load

MIN_TOP3, MIN_PHOTOS, MIN_COLLECTIONS, MAX_LIVE_LOSS = 0.50, 20, 8, 0.03


class Library:
    def __init__(self, prefix, reference_csv):
        self.vec, meta = load(prefix)
        rows = {r["asset_id"]: r for r in _rows(reference_csv)}
        self.items = [ReferenceItem(i["id"], i["s"], i["t"], i.get("f", "natural")) for i in meta["items"]]
        self.taxon = np.array([i.taxon_id for i in self.items])
        self.stone = np.array([i.specimen_id for i in self.items])
        self.form = np.array([i.form for i in self.items])
        self.coll = np.array([collection_key(*(rows[i.asset_id][k] for k in ("author", "source_name", "source_url"))) for i in self.items])

    @cached_property
    def sims(self):
        return self.vec @ self.vec.T

    def rank(self, sims, mask, k=50) -> list:
        """identify() without the colour step, over the photos in `mask`: vote on the form, then rank types within it."""
        def top(m):
            idx = np.flatnonzero(m)
            best = idx[np.argpartition(-sims[idx], min(k, len(idx)) - 1)[:k]] if len(idx) else idx
            return [Neighbor(self.items[j], float(sims[j])) for j in sorted(best, key=lambda j: -sims[j])]
        near = top(mask)
        votes = aggregate(near, key=lambda i: i.form)
        if votes and votes[0].probability >= FORM_DEFAULTS["min_form_p"]:
            pool = mask & (self.form == votes[0].taxon_id)
            if pool.sum() >= FORM_DEFAULTS["min_pool"]:
                near = top(pool)
        return [c.taxon_id for c in aggregate(near)[:3]]

    def held_out(self, types, only=None) -> dict[str, list[tuple[bool, bool, str]]]:
        """type -> (right first, right in the first three, best answer) for each of its photos, or just the photos in `only`."""
        inside = np.isin(self.taxon, sorted(types))
        out = defaultdict(list)
        for i in np.flatnonzero(inside if only is None else inside & only):
            mask = inside & (self.coll != self.coll[i]) & (self.stone != self.stone[i])
            if not (mask & (self.taxon == self.taxon[i])).any():
                continue
            r = self.rank(self.sims[i], mask)
            out[self.taxon[i]].append((r[:1] == [self.taxon[i]], self.taxon[i] in r, r[0]))
        return out


def rate(rows, k) -> float:
    return sum(r[k] for r in rows) / len(rows) if rows else 0.0


def interval(p, n, z=1.96) -> tuple[float, float]:
    """Wilson 95% interval of a share."""
    if not n:
        return 0.0, 1.0
    mid, half = (p + z * z / (2 * n)) / (1 + z * z / n), z * (p * (1 - p) / n + z * z / (4 * n * n)) ** 0.5 / (1 + z * z / n)
    return round(mid - half, 3), round(mid + half, 3)


def select(prefix, reference_csv, types, out_json, out_md) -> dict:
    lib, live, names = Library(prefix, reference_csv), set(released_taxa()), {**load_taxonomy(), **extra_taxa()}
    counts = {t: (int((lib.taxon == t).sum()), len(set(lib.coll[lib.taxon == t]))) for t in types}
    left = [t for t in types if counts[t][0] >= MIN_PHOTOS and counts[t][1] >= MIN_COLLECTIONS]
    pooled = lambda res, ts, k: rate([r for t in ts for r in res.get(t, [])], k)
    live_only = lib.held_out(live)
    everything = lib.held_out(live | set(left))
    per = lambda res, t: {"photos": len(res.get(t, [])), "top1": round(rate(res.get(t, []), 0), 3), "top3": round(rate(res.get(t, []), 1), 3),
                          "top3_interval": interval(rate(res.get(t, []), 1), len(res.get(t, []))),
                          "mistaken_for": [names[w].canonical_name for w, _ in Counter(r[2] for r in res.get(t, []) if not r[0]).most_common(3)]}
    steps, res = [], everything
    while left:
        worst = min(left, key=lambda t: rate(res[t], 1))
        if rate(res[worst], 1) >= MIN_TOP3:
            break
        steps.append({"dropped": worst, "top3": round(rate(res[worst], 1), 3)})
        left.remove(worst)
        res = lib.held_out(live | set(left))
    passed, trimmed = list(left), []
    live3 = lambda ts: pooled(lib.held_out(live | set(ts), only=np.isin(lib.taxon, sorted(live))), live, 1)
    while left and pooled(live_only, live, 1) - (now := live3(left)) > MAX_LIVE_LOSS:
        gain = {t: live3([x for x in left if x != t]) for t in left}
        costly = max(left, key=lambda t: gain[t])
        trimmed.append({"dropped": costly, "live_top3_before": round(now, 3), "live_top3_after": round(gain[costly], 3)})
        left.remove(costly)
    after_bar = pooled(res, live, 0), pooled(res, live, 1)
    final = lib.held_out(live | set(left)) if left else live_only
    out = {
        "rule": {"min_top3": MIN_TOP3, "min_photos": MIN_PHOTOS, "min_collections": MIN_COLLECTIONS, "max_live_loss": MAX_LIVE_LOSS},
        "library_photos": len(lib.items), "passed_the_bar": passed, "selected": left, "dropped_in_order": steps,
        "dropped_for_the_live_types": trimmed,
        "live_types": {"alone": [round(pooled(live_only, live, k), 3) for k in (0, 1)],
                       "with_all_tested": [round(pooled(everything, live, k), 3) for k in (0, 1)],
                       "with_all_that_passed": [round(x, 3) for x in after_bar],
                       "with_selected": [round(pooled(final, live, k), 3) for k in (0, 1)],
                       "photos": sum(len(v) for v in live_only.values())},
        "new_types": {t: {"name": names[t].canonical_name, "library_photos": counts[t][0], "collections": counts[t][1],
                          "with_all_tested": per(everything, t), "with_selected": per(final, t) if t in left else None,
                          "passed_the_bar": t in passed} for t in types},
        "live_per_type": {t: {"name": names[t].canonical_name, "alone": per(live_only, t), "with_selected": per(final, t)} for t in sorted(live)},
    }
    Path(out_json).parent.mkdir(parents=True, exist_ok=True)
    Path(out_json).write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    pc, L = (lambda x: f"{100 * x:.0f}%"), out["live_types"]
    lines = ["# New types: which are recognised well enough?", "",
             f"{len(lib.items)} library photos. Every photo is identified without any photo by its own photographer or museum.",
             f"Bar: right type in the first three for at least {pc(MIN_TOP3)} of photos.", "",
             f"| {len(live)} live types | right first | in first three |", "|---|---|---|",
             *[f"| {n} | {pc(L[k][0])} | {pc(L[k][1])} |" for n, k in (("on their own", "alone"), ("with all tested types added", "with_all_tested"),
                                                                        ("with every type above the bar added", "with_all_that_passed"), ("with the selected types added", "with_selected"))],
             "", "| type | library photos | photographers, museums | in first three, all tested | in first three, selected | selected | mistaken for |", "|---|---|---|---|---|---|---|"]
    for t, v in sorted(out["new_types"].items(), key=lambda kv: (kv[0] not in left, kv[0] not in passed, -kv[1]["with_all_tested"]["top3"])):
        a, s = v["with_all_tested"], v["with_selected"]
        lines.append(f"| {v['name']} | {v['library_photos']} | {v['collections']} | {pc(a['top3'])} | {pc(s['top3']) if s else ''} | {'yes' if s else 'above the bar, costs live types' if v['passed_the_bar'] else 'no'} | {', '.join(a['mistaken_for'])} |")
    Path(out_md).write_text("\n".join(lines) + "\n", encoding="utf-8")
    return out


def confirm(prefix, reference_csv, select_json, out_json, sets: dict[str, tuple[str, str]]) -> dict:
    lib, live = Library(prefix, reference_csv), set(released_taxa())
    chosen = json.loads(Path(select_json).read_text())
    groups = {"live": live, "live_and_selected": live | set(chosen["selected"]), "live_and_passed_the_bar": live | set(chosen["passed_the_bar"]), "live_and_all_tested": live | set(chosen["new_types"])}
    out = {}
    for name, (emb, truth_csv) in sets.items():
        vec, meta = load(emb)
        cases = {r["case_id"]: r for r in _rows(truth_csv)}
        coll = {c: collection_key(r["author"], r["source_name"], r["source_url"]) for c, r in cases.items()}
        out[name] = {}
        museums = defaultdict(list)
        for reading in ("all_library_photos", "without_own_photographer_or_museum"):
            out[name][reading] = {}
            for g, ts in groups.items():
                inside, rows, by = np.isin(lib.taxon, sorted(ts)), [], defaultdict(list)
                for it, v in zip(meta["items"], vec):
                    if it["id"] not in cases:  # embedded, then left out as a copy
                        continue
                    mask = inside if reading == "all_library_photos" else inside & (lib.coll != coll[it["id"]])
                    ranked = lib.rank(lib.vec @ v, mask)
                    truth = cases[it["id"]]["ground_truth_id"]  # read after ranking
                    if truth in ts:
                        rows.append((ranked[:1] == [truth], truth in ranked, ranked[0]))
                        by[truth].append(rows[-1])
                        if reading != "all_library_photos" and g == "live_and_selected" and truth in chosen["selected"] and coll[it["id"]].startswith("museum:"):
                            museums[coll[it["id"]]].append(rows[-1])
                out[name][reading][g] = {
                    "cases": len(rows), "top1": round(rate(rows, 0), 3), "top3": round(rate(rows, 1), 3), "top3_interval": interval(rate(rows, 1), len(rows)),
                    "per_type": {t: {"cases": len(v), "top1": round(rate(v, 0), 3), "top3": round(rate(v, 1), 3)} for t, v in sorted(by.items())}}
        out[name]["by_museum"] = {}
        for m, rows in sorted(museums.items()):
            same = [r for v in lib.held_out(groups["live_and_selected"], only=(lib.coll == m) & np.isin(lib.taxon, sorted(live))).values() for r in v]
            out[name]["by_museum"][m.removeprefix("museum:")] = {k: {"photos": len(x), "top3": round(rate(x, 1), 3), "top3_interval": interval(rate(x, 1), len(x))}
                                                                 for k, x in (("selected_types", rows), ("live_types", same))}
    Path(out_json).write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    return out


if __name__ == "__main__":
    cmd, *a = sys.argv[1:]
    if cmd == "select":
        r = select(a[0], a[1], Path(a[2]).read_text().split(), a[3], a[4])
        print(json.dumps({k: r[k] for k in ("selected", "dropped_for_the_live_types", "live_types")}, indent=1))
    else:
        r = confirm(a[0], a[1], a[2], a[3], {s.split("=", 1)[0]: tuple(s.split("=", 1)[1].rsplit(":", 1)) for s in a[4:]})
        print(json.dumps({n: {m: {g: [v[k] for k in ("cases", "top1", "top3")] for g, v in y.items()} for m, y in x.items() if m != "by_museum"} for n, x in r.items()}, indent=1))
