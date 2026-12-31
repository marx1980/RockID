"""Trains the classifier of the app on the library's image vectors. Needs scikit-learn (requirements-train.txt).

  python -m services.model.classifier train app/model/reference data_manifests/private/others app/model/classifier.json
  python -m services.model.classifier others <reference prefix> <uploads .npz> data_manifests/reference/reference.csv data_manifests/private/others

Marko allowed training on all photos of the library on 2026-12-26 (DECISIONS.md). `others` holds the vectors of reviewed
photos of types that the app does not name: from them the classifier learns when to say that a stone is none of its own.
"""
import csv
import json
import sys
import zlib
from collections import Counter
from pathlib import Path

import numpy as np

from services.curation.challenge_d import collection_key
from services.identifier.classifier import Classifier

STRENGTH = 10.0  # inverse of the penalty; 3 to 30 score the same
# Kinds of a type the app names, or rocks that pass for it. They are no "other" type while that one is live.
KIND_OF = {
    "min.carnelian": "rock.chert", "rock.jasper": "rock.chert", "rock.flint": "rock.chert", "rock.novaculite": "rock.chert",
    "min.goethite": "min.limonite", "rock.arkose": "rock.sandstone", "rock.greywacke": "rock.sandstone",
    "rock.anthracite": "rock.coal", "rock.lignite": "rock.coal",
    "rock.chalk": "rock.limestone", "rock.coquina": "rock.limestone", "rock.oolite": "rock.limestone",
    "rock.travertine": "rock.limestone", "rock.tufa": "rock.limestone", "rock.caliche": "rock.limestone",
}
MIN_PHOTOS, MAX_UPLOADS = 8, 100  # per other type


def collections(ids, reference_csv) -> list[str]:
    """The collection each library photo comes from. Uploaded photos only tell which set they were in."""
    with Path(reference_csv).open(newline="", encoding="utf-8") as fh:
        rows = {r["asset_id"]: r for r in csv.DictReader(fh)}
    return [collection_key(*(rows[i][k] for k in ("author", "source_name", "source_url"))) if i in rows else "upload:" + i.split(":")[0] for i in ids]


def _key(group: str) -> str:
    """A collection as others.json names it, so that the file holds no photographer's name."""
    return str(zlib.crc32(group.encode()))


def folds(groups, big=40, pools=8) -> np.ndarray:
    """Collections of `big` photos or more are a fold each, the rest is pooled. No collection is split."""
    n = Counter(groups)
    return np.array([g if n[g] >= big else f"pool{zlib.crc32(g.encode()) % pools}" for g in groups])


def fit(vectors, taxa, types) -> Classifier:
    from sklearn.linear_model import LogisticRegression
    from threadpoolctl import threadpool_limits
    at = {t: i for i, t in enumerate(types)}
    y = np.array([at.get(t, len(types)) for t in taxa])
    n = np.bincount(y, minlength=len(types) + 1)
    w = 1 / np.sqrt(n[y])  # rare types count more, but not as much as common ones
    with threadpool_limits(1):  # more threads take ten times as long here
        m = LogisticRegression(alpha=1 / STRENGTH, max_iter=400).fit(np.asarray(vectors, np.float32), y, sample_weight=w / w.mean())
    out = np.zeros((len(types) + 1, vectors.shape[1] + 1), np.float32)
    out[:, -1] = -30  # a class without photos never wins
    out[m.classes_] = np.column_stack([m.coef_, m.intercept_])
    return Classifier(types, out)


def load_others(prefix, live) -> tuple[np.ndarray, list[str], list[str]]:
    d = json.loads(Path(f"{prefix}.json").read_text())
    v = np.fromfile(f"{prefix}.i8", np.int8).reshape(len(d["items"]), d["dim"]).astype(np.float32)
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    keep = [i for i, (t, _g) in enumerate(d["items"]) if t not in live and KIND_OF.get(t) not in live]
    return v[keep], [d["items"][i][0] for i in keep], [d["items"][i][1] for i in keep]


def held_out(vec, taxa, groups, others) -> list[tuple[dict[str, float], float]]:
    """For each library photo the shares given by a classifier that saw no photo of its collection."""
    from joblib import Parallel, delayed
    ov, _ot, og = others
    types, f, taxa, og = sorted(set(taxa)), folds(groups), np.array(taxa), np.array(og)

    def one(name):
        q = np.flatnonzero(f == name)
        o = ~np.isin(og, [_key(g) for g in {groups[i] for i in q}])
        m = fit(np.vstack([vec[f != name], ov[o]]), [*taxa[f != name], *["other"] * int(o.sum())], types)
        return [(i, m.shares(vec[i])) for i in q]

    done = dict(x for part in Parallel(n_jobs=-1)(delayed(one)(name) for name in sorted(set(f))) for x in part)
    return [done[i] for i in range(len(taxa))]


def _library(prefix) -> tuple[np.ndarray, list[dict]]:
    meta = json.loads(Path(f"{prefix}.json").read_text())
    return np.fromfile(f"{prefix}.f32", np.float32).reshape(len(meta["items"]), meta["dim"]), meta["items"]


def train(reference, others, out) -> dict:
    vec, items = _library(reference)
    taxa = [i["t"] for i in items]
    ov, ot, _og = load_others(others, set(taxa))
    fit(np.vstack([vec, ov]), taxa + ["other"] * len(ot), sorted(set(taxa))).save(out)
    return {"photos": len(taxa), "types": len(set(taxa)), "others": len(ot), "other_types": len(set(ot))}


def others(reference, uploads_npz, reference_csv, out) -> dict:
    """Collects the vectors of the types the app does not name, as 8 bit numbers and without any picture."""
    from packages.taxonomy.loader import released_taxa
    live = set(released_taxa())
    vec, items = _library(reference)
    npz = np.load(uploads_npz)
    up = {k: npz[k] for k in ("id", "taxon", "vectors")}
    rows = [(v, i["t"], g) for v, i, g in zip(vec, items, collections([i["id"] for i in items], reference_csv)) if i["t"] not in live]
    pick = np.random.default_rng(0).permutation(len(up["id"]))
    seen: Counter = Counter()
    for i in pick:
        t = str(up["taxon"][i])
        if t not in live and seen[t] < MAX_UPLOADS:
            seen[t] += 1
            rows.append((up["vectors"][i], t, "upload:" + str(up["id"][i]).split(":")[0]))
    n = Counter(t for _v, t, _g in rows)
    rows = sorted((r for r in rows if n[r[1]] >= MIN_PHOTOS), key=lambda r: r[1])
    v = np.stack([r[0] for r in rows])
    v = np.round(v / np.abs(v).max() * 127).astype(np.int8)  # load_others brings them back to length 1
    v.tofile(f"{out}.i8")
    Path(f"{out}.json").write_text(json.dumps({"dim": v.shape[1], "items": [[t, _key(g)] for _v, t, g in rows]}))
    return {"photos": len(rows), "types": len({r[1] for r in rows})}


if __name__ == "__main__":
    cmd, *args = sys.argv[1:]
    print({"train": train, "others": others}[cmd](*args))
