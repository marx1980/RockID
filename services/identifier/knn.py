"""Reference vector search with specimen-balanced taxon aggregation and abstention.

Why specimen-balanced: a reference set often has 40 photos of one showy specimen and
2 of another. Raw k-NN voting would let that one specimen decide. Here each specimen
votes once (its best-matching photo), and each taxon counts at most `max_specimens_per_taxon`
specimens.

All thresholds are placeholders; they must be calibrated on held-out challenge data.
"""
from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class ReferenceItem:
    asset_id: str
    specimen_id: str
    taxon_id: str
    form: str = "natural"  # natural | tumbled | polished


@dataclass(frozen=True)
class Neighbor:
    item: ReferenceItem
    similarity: float


@dataclass(frozen=True)
class TaxonScore:
    taxon_id: str
    probability: float
    best_similarity: float
    supporting_specimens: tuple[str, ...]


@dataclass(frozen=True)
class Decision:
    status: str  # identified | uncertain | unknown
    candidates: list[TaxonScore]
    reason: str | None = None


def _normalize(m: np.ndarray) -> np.ndarray:
    m = np.atleast_2d(np.asarray(m, dtype=np.float32))
    n = np.linalg.norm(m, axis=1, keepdims=True)
    return m / np.where(n == 0, 1, n)


class ReferenceIndex:
    """Exact cosine search in memory. The pgvector table (infra/db/reference) is the
    persistent equivalent; this class is the contract both must satisfy."""

    def __init__(self, items: list[ReferenceItem], vectors: np.ndarray):
        if len(items) != len(vectors):
            raise ValueError("items and vectors differ in length")
        self.items = list(items)
        self.vectors = _normalize(vectors) if len(items) else np.zeros((0, 0), np.float32)

    def search(self, query: np.ndarray, k: int = 50, form: str | None = None) -> list[Neighbor]:
        if not self.items:
            return []
        sims = self.vectors @ _normalize(query)[0]
        if form is not None:
            sims = np.where([it.form == form for it in self.items], sims, -np.inf)
        order = [i for i in np.argsort(-sims)[:k] if np.isfinite(sims[i])]
        return [Neighbor(self.items[i], float(sims[i])) for i in order]

    def count(self, form: str) -> int:
        return sum(it.form == form for it in self.items)


def aggregate(
    neighbors: list[Neighbor],
    temperature: float = 0.05,
    max_specimens_per_taxon: int = 3,
    key=lambda item: item.taxon_id,
) -> list[TaxonScore]:
    best_per_specimen: dict[str, Neighbor] = {}
    for n in neighbors:
        cur = best_per_specimen.get(n.item.specimen_id)
        if cur is None or n.similarity > cur.similarity:
            best_per_specimen[n.item.specimen_id] = n

    per_taxon: dict[str, list[Neighbor]] = {}
    for n in sorted(best_per_specimen.values(), key=lambda x: -x.similarity):
        bucket = per_taxon.setdefault(key(n.item), [])
        if len(bucket) < max_specimens_per_taxon:
            bucket.append(n)
    if not per_taxon:
        return []

    top_sim = max(n.similarity for ns in per_taxon.values() for n in ns)
    raw = {
        t: sum(np.exp((n.similarity - top_sim) / temperature) for n in ns)
        for t, ns in per_taxon.items()
    }
    total = sum(raw.values())
    scores = [
        TaxonScore(
            taxon_id=t,
            probability=float(v / total),
            best_similarity=per_taxon[t][0].similarity,
            supporting_specimens=tuple(n.item.specimen_id for n in per_taxon[t]),
        )
        for t, v in raw.items()
    ]
    return sorted(scores, key=lambda s: -s.probability)


FORM_DEFAULTS = {"min_form_p": 0.6, "min_pool": 30}


def identify(index: ReferenceIndex, query: np.ndarray, k: int = 50, form_cfg: dict | None = None, vote: dict | None = None):
    """Rank taxa for one photo. First vote on the form (natural, tumbled, polished) from all
    references; when that vote is clear and the form has enough reference photos, rank taxa among
    references of that form only. `vote` asks more photos about the type than about the form ({"neighbours", "stones"}).
    Returns (taxon scores, form, form probability, restricted)."""
    cfg = {**FORM_DEFAULTS, **(form_cfg or {})}
    neighbors = index.search(query, k)
    votes = aggregate(neighbors, key=lambda item: item.form)
    form, form_p = (votes[0].taxon_id, votes[0].probability) if votes else ("natural", 0.0)
    if votes and form_p >= cfg["min_form_p"] and index.count(form) >= cfg["min_pool"]:
        pool = form
    else:
        pool = None
    if pool is None and not vote:
        return aggregate(neighbors), form, form_p, False
    near = index.search(query, vote["neighbours"] if vote else k, form=pool)
    return aggregate(near, max_specimens_per_taxon=vote["stones"] if vote else 3), form, form_p, pool is not None


def decide(
    candidates: list[TaxonScore],
    ood_similarity: float = 0.35,
    accept_probability: float = 0.6,
    min_margin: float = 0.2,
    min_specimens: int = 2,
    no_match: float | None = None,
) -> Decision:
    """`no_match`: below this similarity no type is named. From there up to `ood_similarity` the best type is named, but as uncertain."""
    if not candidates:
        return Decision("unknown", [], "Reference set is empty.")
    top = candidates[0]
    if top.best_similarity < (ood_similarity if no_match is None else no_match):
        return Decision("unknown", candidates[:3], "Nothing in the reference set looks similar enough.")
    if top.best_similarity < ood_similarity:
        return Decision("uncertain", candidates[:3], "The most similar photo is not very similar.")
    margin = top.probability - (candidates[1].probability if len(candidates) > 1 else 0.0)
    if top.probability < accept_probability or margin < min_margin:
        return Decision("uncertain", candidates[:3], "Several candidates are close.")
    if len(top.supporting_specimens) < min_specimens:
        return Decision("uncertain", candidates[:3], "Match rests on a single reference specimen.")
    return Decision("identified", candidates[:3])
