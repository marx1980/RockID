"""Trains the classifier of the app on the library's image vectors. Needs scikit-learn (requirements-train.txt).

  python -m services.model.classifier train app/model/reference data_manifests/private/views app/model/classifier.json
  python -m services.model.classifier views <vectors of all types> <uploads .npz> data_manifests/reference/reference.csv \
      data_manifests/private/views <stone.json> <ground.json>

Marko allowed training on all photos of the library on 2026-12-26 (DECISIONS.md). `views` holds what is not in the app's
library, as vectors only (results/classifier/RESULT.md):
  whole   photos of types the app does not name: from them it learns when to say that a stone is none of its own
  stone   the stone alone, without its backdrop, as the app sees every photo
  ground  the stone cut out and put on a table, cloth, soil or sand, as a phone sees it (tools/views)
"""
import base64
import csv
import json
import sys
import zlib
from collections import Counter
from pathlib import Path

import numpy as np

from packages.taxonomy.loader import TAXONOMY_DIR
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
    """A collection as views.json names it, so that the file holds no photographer's name."""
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


def load_views(prefix, live) -> tuple[np.ndarray, list[str], list[str]]:
    """The extra vectors, their type ("other" for one the app does not name) and their collection."""
    d = json.loads(Path(f"{prefix}.json").read_text())
    v = np.fromfile(f"{prefix}.i8", np.int8).reshape(len(d["items"]), d["dim"]).astype(np.float32)
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    # the whole photos of a live type are in the library
    keep = [i for i, (t, _g, view) in enumerate(d["items"]) if (view != "whole" if t in live else KIND_OF.get(t) not in live)]
    return v[keep], [t if (t := d["items"][i][0]) in live else "other" for i in keep], [d["items"][i][1] for i in keep]


def held_out(vec, taxa, groups, views) -> list[tuple[dict[str, float], float]]:
    """For each library photo the shares given by a classifier that saw no photo of its collection."""
    from joblib import Parallel, delayed
    xv, xt, xg = views
    types, f, taxa, xt, xg = sorted(set(taxa)), folds(groups), np.array(taxa), np.array(xt), np.array(xg)

    def one(name):
        q = np.flatnonzero(f == name)
        x = ~np.isin(xg, [_key(g) for g in {groups[i] for i in q}])
        m = fit(np.vstack([vec[f != name], xv[x]]), [*taxa[f != name], *xt[x]], types)
        return [(i, m.shares(vec[i])) for i in q]

    done = dict(x for part in Parallel(n_jobs=-1)(delayed(one)(name) for name in sorted(set(f))) for x in part)
    return [done[i] for i in range(len(taxa))]


def _library(prefix) -> tuple[np.ndarray, list[dict]]:
    meta = json.loads(Path(f"{prefix}.json").read_text())
    return np.fromfile(f"{prefix}.f32", np.float32).reshape(len(meta["items"]), meta["dim"]), meta["items"]


def common(types) -> list[int]:
    """How often people meet each type, 1 to 5 (packages/taxonomy/features.csv)."""
    with (TAXONOMY_DIR / "features.csv").open(newline="", encoding="utf-8") as fh:
        by = {r["taxon_id"]: int(r["common"]) for r in csv.DictReader(fh)}
    return [by[t] for t in types]


def train(reference, views, out) -> dict:
    vec, items = _library(reference)
    taxa = [i["t"] for i in items]
    xv, xt, _xg = load_views(views, set(taxa))
    m = fit(np.vstack([vec, xv]), taxa + xt, sorted(set(taxa)))
    Classifier(m.types, m.weights, common(m.types)).save(out)
    return {"photos": len(taxa), "types": len(set(taxa)), "views of them": len(xt) - xt.count("other"), "views of others": xt.count("other")}


def views(reference, uploads_npz, reference_csv, out, *made) -> dict:
    """Collects the extra vectors, as 8 bit numbers and without any picture. `reference` holds the vectors of all types;
    `made` are the files of tools/views/embed_views.mjs, named after the view."""
    from packages.taxonomy.loader import released_taxa
    live = set(released_taxa())
    vec, items = _library(reference)
    npz = np.load(uploads_npz)
    up = {k: npz[k] for k in ("id", "taxon", "vectors", "proposed")}
    of_upload = lambda i: "upload:" + i.split(":")[0]
    ids = [i["id"] for i in items]
    known = {i: (it["t"], g) for i, it, g in zip(ids, items, collections(ids, reference_csv))}
    rows = [(v, known[i][0], known[i][1], "whole") for v, i in zip(vec, ids) if known[i][0] not in live]
    seen: Counter = Counter()
    for i in np.random.default_rng(0).permutation(len(up["id"])):
        t = str(up["taxon"][i])
        if t not in live and seen[t] < MAX_UPLOADS:
            seen[t] += 1
            rows.append((up["vectors"][i], t, of_upload(str(up["id"][i])), "whole"))
    n = Counter(r[1] for r in rows)
    rows = [r for r in rows if n[r[1]] >= MIN_PHOTOS]
    # of the uploaded photos of a live type only those in the library
    known |= {str(i): (str(t), of_upload(str(i))) for i, t, p in zip(up["id"], up["taxon"], up["proposed"]) if p or str(t) not in live}
    for path in made:
        for r in json.loads(Path(path).read_text()):
            if r["id"] in known and (known[r["id"]][0] in live or n[known[r["id"]][0]] >= MIN_PHOTOS):
                rows.append((np.frombuffer(base64.b64decode(r["vector"]), "<f4"), *known[r["id"]], Path(path).stem))
    rows.sort(key=lambda r: (r[1], r[3]))
    v = np.stack([r[0] for r in rows])
    v = np.round(v / np.abs(v).max() * 127).astype(np.int8)  # load_views brings them back to length 1
    v.tofile(f"{out}.i8")
    Path(f"{out}.json").write_text(json.dumps({"dim": v.shape[1], "items": [[t, _key(g), view] for _v, t, g, view in rows]}))
    return {"vectors": len(rows), **Counter(r[3] for r in rows)}


if __name__ == "__main__":
    cmd, *args = sys.argv[1:]
    print({"train": train, "views": views}[cmd](*args))
