"""The stone's colours as a second opinion next to the image vector. Must match addColour in app/model/core.mjs.

The image vector follows shape and texture more than colour, so the shares of eleven named colours are measured apart
(stoneColours in core.mjs). A type fits when its photos have colours close to the ones of the photo asked about; the
colours written in packages/taxonomy/features.csv count like `prior` further photos, so they matter most where photos are few."""
import json
from dataclasses import replace
from pathlib import Path

import numpy as np

COLOURS = ("white", "grey", "black", "brown", "red", "pink", "orange", "yellow", "green", "blue", "purple")
COLOUR_DEFAULTS = {"width": 0.25, "prior": 20, "weight": 0.5, "floor": 0.003}


class ColourIndex:
    """items: (taxon, measured colours in percent, specimen). written: taxon -> expected share of each colour."""

    def __init__(self, items, written: dict[str, list[float]], cfg: dict | None = None):
        self.cfg, self.extra = {**COLOUR_DEFAULTS, **(cfg or {})}, None
        self.types = sorted(written)
        at = {t: i for i, t in enumerate(self.types)}
        items = [i for i in items if i[0] in at]
        self.label = np.array([at[t] for t, _, _ in items], int)
        self.root = np.sqrt(np.array([c for _, c, _ in items], np.float64).reshape(-1, len(COLOURS)) / 100)
        self.stone = np.array([s for _, _, s in items])
        w = np.array([written[t] for t in self.types], np.float64)
        w /= w.sum(1, keepdims=True)
        self.log = np.log(w / w.mean(0))

    @classmethod
    def of(cls, meta: dict, extra: dict, cfg: dict | None = None) -> "ColourIndex":
        """From the library's labels (reference.json) and app/model/colours.json."""
        own = [(i["t"], i["c"], i["s"]) for i in meta["items"] if "c" in i]
        index = cls(own + [(t, c, "") for t, cs in extra["photos"].items() for c in cs], extra["written"], cfg)
        index.extra = extra
        return index

    def fit(self, colours, without: str | None = None) -> dict[str, float]:
        """How well each type fits these colours (1 = as well as the average type), leaving one stone out."""
        q, n = np.asarray(colours, np.float64) / 100, len(self.types)
        use = self.stone != without if without is not None else np.ones(len(self.label), bool)
        k = np.exp(-((self.root[use] - np.sqrt(q)) ** 2).sum(1) / (2 * self.cfg["width"] ** 2))
        written = np.exp(self.log @ q)
        near, photos = np.bincount(self.label[use], k, n), np.bincount(self.label[use], minlength=n)
        fit = (near + self.cfg["prior"] * k.mean() * written / written.mean()) / (photos + self.cfg["prior"])
        return dict(zip(self.types, fit / fit.mean()))


def add_colour(cands, fit: dict[str, float], cfg: dict | None = None):
    """Re-weigh the types found by the image vector with the fit of their colours."""
    c = {**COLOUR_DEFAULTS, **(cfg or {})}
    raw = [(x.probability + c["floor"]) * fit.get(x.taxon_id, 1.0) ** c["weight"] for x in cands]
    total = sum(raw)
    return sorted((replace(x, probability=r / total) for x, r in zip(cands, raw)), key=lambda x: -x.probability)


def load_extra(prefix) -> dict | None:
    """colours.json next to the reference vectors, if there is one."""
    p = Path(prefix).with_name("colours.json")
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None
