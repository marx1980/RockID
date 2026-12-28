"""The trained classifier beside the photo search: how much a photo looks like each type, and like none of them.

Softmax over the image vector. The last class, "other", stands for all types that the app does not name.
app/model/core.mjs does the same in the browser; services/model/classifier.py trains it."""
import base64
import json
import math
from dataclasses import replace
from pathlib import Path

import numpy as np

from services.identifier.knn import TaxonScore

BLEND_DEFAULTS = {"weight": 0.7, "floor": 0.003}  # weight of the classifier against the photo search


class Classifier:
    def __init__(self, types: list[str], weights: np.ndarray):
        """`weights`: one row per type and one for "other"; the last column is the bias."""
        if len(weights) != len(types) + 1:
            raise ValueError("types and weights differ in length")
        self.types, self.weights = list(types), np.asarray(weights, np.float32)

    def shares(self, vector) -> tuple[dict[str, float], float]:
        """Share of each type among the types, and the share of "other" among all."""
        z = self.weights[:, :-1] @ np.asarray(vector, np.float32) + self.weights[:, -1]
        p = np.exp(z.astype(np.float64) - z.max())
        p /= p.sum()
        known = max(float(p[:-1].sum()), 1e-12)
        return {t: float(x) / known for t, x in zip(self.types, p)}, float(p[-1])

    def save(self, path) -> None:
        body = {"dim": self.weights.shape[1] - 1, "types": self.types, "weights": base64.b64encode(self.weights.astype("<f4").tobytes()).decode()}
        Path(path).write_text(json.dumps(body))

    @classmethod
    def load(cls, path) -> "Classifier":
        d = json.loads(Path(path).read_text())
        return cls(d["types"], np.frombuffer(base64.b64decode(d["weights"]), "<f4").reshape(len(d["types"]) + 1, d["dim"] + 1))


def load_beside(prefix) -> Classifier | None:
    """classifier.json next to the reference vectors, if there is one."""
    p = Path(prefix).with_name("classifier.json")
    return Classifier.load(p) if p.exists() else None


def blend(cands: list[TaxonScore], shares: dict[str, float], cfg: dict | None = None) -> list[TaxonScore]:
    """Photo search and classifier together, for every type the classifier knows. How similar the nearest photo is
    says something about the photo, not about one type, so each candidate carries the best similarity of all."""
    c = {**BLEND_DEFAULTS, **(cfg or {})}
    near = max((x.best_similarity for x in cands), default=0.0)
    found = {x.taxon_id: x for x in cands}
    all_ = [replace(found[t], best_similarity=near) if t in found else TaxonScore(t, 0.0, near, ()) for t in shares]
    raw = [math.exp(c["weight"] * math.log(shares[x.taxon_id] + c["floor"]) + (1 - c["weight"]) * math.log(x.probability + c["floor"])) for x in all_]
    total = sum(raw)
    return sorted((replace(x, probability=r / total) for x, r in zip(all_, raw)), key=lambda x: -x.probability)
