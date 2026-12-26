// Shared by the phone app (browser) and the build/eval job (Node). Must match
// services/identifier/knn.py (aggregate, decide); tests/test_js_parity.py checks this.

export const MODEL_ID = "onnx-community/dinov2-small";
export const DTYPE = "q8";

function l2(v) {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}

// DINOv2 last_hidden_state [1, T, D] -> L2(concat(L2(CLS), L2(mean of patch tokens))), length 2D.
export function vectorFromHidden(data, dims) {
  const T = dims[1], D = dims[2];
  const cls = new Float32Array(D), mean = new Float32Array(D);
  for (let d = 0; d < D; d++) cls[d] = data[d];
  for (let t = 1; t < T; t++) for (let d = 0; d < D; d++) mean[d] += data[t * D + d];
  for (let d = 0; d < D; d++) mean[d] /= Math.max(1, T - 1);
  l2(cls); l2(mean);
  const out = new Float32Array(2 * D);
  out.set(cls, 0); out.set(mean, D);
  return l2(out);
}

export async function embed(model, processor, image) {
  const inputs = await processor(image);
  const { last_hidden_state } = await model(inputs);
  return vectorFromHidden(last_hidden_state.data, last_hidden_state.dims);
}

export class ReferenceIndex {
  constructor(vectors, items, dim) {
    this.v = vectors; this.items = items; this.dim = dim;
  }
  search(q, k = 50, form = null) {
    const n = this.items.length, D = this.dim, sims = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let d = 0; d < D; d++) s += this.v[i * D + d] * q[d];
      sims[i] = s;
    }
    let ids = Array.from(sims.keys());
    if (form !== null) ids = ids.filter(i => (this.items[i].f || "natural") === form);
    const order = ids.sort((a, b) => sims[b] - sims[a]).slice(0, k);
    return order.map(i => ({ item: this.items[i], similarity: sims[i] }));
  }
  count(form) { return this.items.filter(it => (it.f || "natural") === form).length; }
}

export function aggregate(neighbors, temperature = 0.05, maxSpecimensPerTaxon = 3, key = item => item.t) {
  const best = new Map();
  for (const n of neighbors) {
    const cur = best.get(n.item.s);
    if (!cur || n.similarity > cur.similarity) best.set(n.item.s, n);
  }
  const perTaxon = new Map();
  for (const n of [...best.values()].sort((a, b) => b.similarity - a.similarity)) {
    const b = perTaxon.get(key(n.item)) || [];
    if (b.length < maxSpecimensPerTaxon) b.push(n);
    perTaxon.set(key(n.item), b);
  }
  if (!perTaxon.size) return [];
  let top = -Infinity;
  for (const ns of perTaxon.values()) for (const n of ns) top = Math.max(top, n.similarity);
  const raw = [];
  let total = 0;
  for (const [t, ns] of perTaxon) {
    let v = 0;
    for (const n of ns) v += Math.exp((n.similarity - top) / temperature);
    raw.push([t, v, ns]); total += v;
  }
  return raw.map(([t, v, ns]) => ({
    taxon: t, p: v / total, bestSimilarity: ns[0].similarity, specimens: ns.map(n => n.item.s),
  })).sort((a, b) => b.p - a.p);
}

export const FORM_DEFAULTS = { min_form_p: 0.6, min_pool: 30 };

// Vote on the form (natural, tumbled, polished) from all references; when the vote is clear and the
// form has enough photos, rank taxa among references of that form only. Mirrors knn.identify.
// `vote` asks more photos about the type than about the form ({ neighbours, stones }).
export function identify(index, q, k = 50, formCfg = {}, vote = null) {
  const cfg = { ...FORM_DEFAULTS, ...formCfg };
  const neighbors = index.search(q, k);
  const votes = aggregate(neighbors, 0.05, 3, item => item.f || "natural");
  const form = votes.length ? votes[0].taxon : "natural", formP = votes.length ? votes[0].p : 0;
  const restricted = !!votes.length && formP >= cfg.min_form_p && index.count(form) >= cfg.min_pool;
  if (!restricted && !vote) return { cands: aggregate(neighbors), form, formP, restricted };
  const near = index.search(q, vote ? vote.neighbours : k, restricted ? form : null);
  return { cands: aggregate(near, 0.05, vote ? vote.stones : 3), form, formP, restricted };
}

export function decide(cands, cfg = {}) {
  const { ood_similarity = 0.35, accept_probability = 0.6, min_margin = 0.2, min_specimens = 2 } = cfg;
  if (!cands.length) return { status: "unknown", candidates: [] };
  const top = cands[0], three = cands.slice(0, 3);
  if (top.bestSimilarity < ood_similarity) return { status: "unknown", candidates: three };
  const margin = top.p - (cands.length > 1 ? cands[1].p : 0);
  if (top.p < accept_probability || margin < min_margin) return { status: "uncertain", candidates: three };
  if (top.specimens.length < min_specimens) return { status: "uncertain", candidates: three };
  return { status: "identified", candidates: three };
}

// ---------- colour ----------
// The image vector follows shape and texture more than colour, so the stone's colours are measured apart.

export const COLOURS = ["white", "grey", "black", "brown", "red", "pink", "orange", "yellow", "green", "blue", "purple"];
const clip = x => Math.min(1, Math.max(0, x));

// One pixel (0-1) as shares of the named colours, added to `out` with weight w.
function addNamed(r, g, b, w, out) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b), s = max > 0 ? d / max : 0;
  let h = 0;
  if (d > 1e-6) h = 60 * (max === r ? (((g - b) / d) % 6 + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  const neutral = Math.max(clip((0.24 - s) / 0.12), clip((0.17 - max) / 0.07)), black = clip((0.32 - max) / 0.14), white = clip((max - 0.68) / 0.14);
  out[2] += w * neutral * black;
  out[0] += w * neutral * (1 - black) * white;
  out[1] += w * neutral * (1 - black) * (1 - white);
  const dark = max < 0.62, pale = s < 0.45 && !dark;
  const hue = h < 14 || h >= 345 ? (pale ? 5 : 4) : h < 42 ? (dark || s < 0.5 ? 3 : 6) : h < 68 ? (dark ? 3 : 7) : h < 170 ? 8 : h < 255 ? 9 : h < 310 ? 10 : 5;
  out[hue] += w * (1 - neutral);
}

// The photo at 96 px, each pixel the average of the ones it covers.
function shrink({ data, width: W, height: H, channels: C }, size = 96) {
  const f = Math.max(1, Math.max(W, H) / size), w = Math.max(1, Math.round(W / f)), h = Math.max(1, Math.round(H / f)), px = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x * W / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * W / w)), y0 = Math.floor(y * H / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / h));
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s += data[(j * W + i) * C + (C < 3 ? 0 : c)];
      px[(y * w + x) * 3 + c] = s / ((x1 - x0) * (y1 - y0));
    }
  }
  return { px, w, h };
}

const median = a => { const s = Float32Array.from(a).sort(), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Shares of the named colours in the stone: the middle of the photo counts most, and a plain backdrop is left out.
export function stoneColours(image) {
  const { px, w, h } = shrink(image), n = w * h, edge = new Float32Array(n), ring = [];
  for (let i = 0; i < n; i++) {
    edge[i] = 2 * Math.max(Math.abs((i % w) / Math.max(1, w - 1) - 0.5), Math.abs(Math.floor(i / w) / Math.max(1, h - 1) - 0.5));
    if (edge[i] > 0.93) ring.push(i);
  }
  const back = [0, 1, 2].map(c => median(ring.map(i => px[i * 3 + c])));
  const off = i => Math.abs(px[i * 3] - back[0]) + Math.abs(px[i * 3 + 1] - back[1]) + Math.abs(px[i * 3 + 2] - back[2]);
  let plain = ring.filter(i => off(i) < 45).length > 0.6 * ring.length;
  if (plain) {
    let inner = 0, stone = 0;
    for (let i = 0; i < n; i++) if (edge[i] < 0.9) { inner++; stone += off(i) > 60; }
    plain = stone > 0.06 * inner; // else the stone has the colour of the backdrop
  }
  const out = new Float32Array(COLOURS.length);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const weight = plain && off(i) <= 60 ? 0 : clip((0.95 - edge[i]) / 0.35);
    if (!weight) continue;
    addNamed(px[i * 3] / 255, px[i * 3 + 1] / 255, px[i * 3 + 2] / 255, weight, out);
    total += weight;
  }
  return total ? out.map(x => x / total) : out;
}

// The measured shares in whole percent, as reference.json keeps them.
export const percent = shares => Array.from(shares, x => Math.round(100 * x));

const COLOUR_DEFAULTS = { width: 0.25, prior: 20, weight: 0.5, floor: 0.003 };

// How well each type fits the colours of a photo (1 = as well as the average type). Mirrors services/identifier/colour.py.
//   items: { t, c } per library photo; extra: colours.json, with further photos' colours and the written colours per type.
export class ColourIndex {
  constructor(items, extra, cfg = {}) {
    this.cfg = { ...COLOUR_DEFAULTS, ...cfg };
    this.types = Object.keys(extra.written).sort();
    const at = new Map(this.types.map((t, i) => [t, i])), n = COLOURS.length;
    const all = [...items.filter(i => i.c), ...Object.entries(extra.photos).flatMap(([t, cs]) => cs.map(c => ({ t, c })))].filter(i => at.has(i.t));
    this.label = all.map(i => at.get(i.t));
    this.root = Float64Array.from(all.flatMap(i => i.c.map(x => Math.sqrt(x / 100))));
    const w = this.types.map(t => { const s = extra.written[t].reduce((a, b) => a + b, 0); return extra.written[t].map(x => x / s); });
    const mean = Array.from({ length: n }, (_, j) => w.reduce((s, r) => s + r[j], 0) / w.length);
    this.log = w.map(r => r.map((x, j) => Math.log(x / mean[j])));
  }
  fit(colours) {
    const n = COLOURS.length, T = this.types.length, q = colours.map(x => x / 100), rq = q.map(Math.sqrt);
    const near = new Float64Array(T), photos = new Float64Array(T);
    let sum = 0;
    this.label.forEach((t, i) => {
      let d = 0;
      for (let j = 0; j < n; j++) d += (this.root[i * n + j] - rq[j]) ** 2;
      const k = Math.exp(-d / (2 * this.cfg.width ** 2));
      near[t] += k; photos[t]++; sum += k;
    });
    const written = this.log.map(r => Math.exp(r.reduce((s, x, j) => s + x * q[j], 0))), avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    const mw = avg(written), mk = sum / this.label.length, m = this.cfg.prior;
    const fit = written.map((w, t) => (near[t] + m * mk * w / mw) / (photos[t] + m)), mf = avg(fit);
    return new Map(this.types.map((t, i) => [t, fit[i] / mf]));
  }
}

// Re-weigh the types found by the image vector with the fit of their colours.
export function addColour(cands, fit, cfg = {}) {
  const { weight, floor } = { ...COLOUR_DEFAULTS, ...cfg };
  const raw = cands.map(c => (c.p + floor) * (fit.get(c.taxon) ?? 1) ** weight), total = raw.reduce((a, b) => a + b, 0);
  return cands.map((c, i) => ({ ...c, p: raw[i] / total })).sort((a, b) => b.p - a.p);
}
