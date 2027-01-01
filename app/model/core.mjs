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

// last_hidden_state [1, T, D] -> L2(concat(L2(CLS), L2(mean of patch tokens))), length 2D. With `on` (from stoneMask) only the patches of the stone count.
export function vectorFromHidden(data, dims, on = null) {
  const T = dims[1], D = dims[2], first = on ? T - on.length : 1;
  const cls = new Float32Array(D), mean = new Float32Array(D);
  for (let d = 0; d < D; d++) cls[d] = data[d];
  let n = 0;
  for (let t = first; t < T; t++) {
    if (on && !on[t - first]) continue;
    n++;
    for (let d = 0; d < D; d++) mean[d] += data[t * D + d];
  }
  for (let d = 0; d < D; d++) mean[d] /= Math.max(1, n);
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

// ---------- where the stone is ----------
// Library photos mostly have a plain backdrop, a find lies on the ground or in a hand. What is around it must not decide the answer.

const VIEW = 224 / 256; // the model sees this share of the short side, from the middle
export const STONE = { gap: 0.2, small: 0.8, room: 1 };

// The patches that show the stone: one connected piece near the middle that is unlike the patches along the edge.
// null when nothing stands out clearly, as with a stone that fills the photo.
export function stoneMask(data, dims, gap = STONE.gap) {
  const T = dims[1], D = dims[2], G = Math.floor(Math.sqrt(T - 1)), n = G * G, first = T - n;
  if (G < 8) return null;
  const p = new Float32Array(n * D), edge = [];
  for (let i = 0; i < n; i++) {
    p.set(l2(Float32Array.from(data.subarray((first + i) * D, (first + i + 1) * D))), i * D);
    const x = i % G, y = (i - x) / G;
    if (!x || !y || x === G - 1 || y === G - 1) edge.push(i);
  }
  // 1 - likeness to the five edge patches that are most like it
  const s = new Float32Array(n), near = new Float32Array(edge.length);
  for (let i = 0; i < n; i++) {
    edge.forEach((e, k) => { let c = 0; for (let d = 0; d < D; d++) c += p[i * D + d] * p[e * D + d]; near[k] = c; });
    near.sort();
    s[i] = 1 - near.slice(-5).reduce((a, b) => a + b, 0) / 5;
  }
  // the threshold that parts them best (Otsu)
  const sorted = Float32Array.from(s).sort(), total = sorted.reduce((a, b) => a + b, 0);
  let cut = null, best = 0, low = 0, found = 0;
  for (let k = 1; k < n; k++) {
    low += sorted[k - 1];
    if (k < 9 || k > n - 8 || sorted[k] === sorted[k - 1]) continue;
    const d = (total - low) / (n - k) - low / k, v = k * (n - k) * d * d;
    if (v > best) { best = v; cut = sorted[k - 1]; found = d; }
  }
  if (cut === null || found < gap) return null;
  // the piece with the most weight near the middle
  const seen = new Uint8Array(n), mid = (G - 1) / 2;
  let stone = null, most = 0;
  for (let i = 0; i < n; i++) {
    if (seen[i] || s[i] <= cut) continue;
    const piece = [i]; seen[i] = 1;
    let w = 0;
    for (let k = 0; k < piece.length; k++) {
      const x = piece[k] % G, y = (piece[k] - x) / G;
      w += s[piece[k]] * Math.exp(-((x - mid) ** 2 + (y - mid) ** 2) / (2 * (G / 3) ** 2));
      for (let b = Math.max(0, y - 1); b <= Math.min(G - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(G - 1, x + 1); a++) {
        const j = b * G + a;
        if (!seen[j] && s[j] > cut) { seen[j] = 1; piece.push(j); }
      }
    }
    if (w > most) { most = w; stone = piece; }
  }
  // holes in it belong to it: what cannot be reached from the edge
  const on = new Uint8Array(n).fill(1), out = edge.filter(i => !stone.includes(i)), body = new Set(stone);
  out.forEach(i => { on[i] = 0; });
  for (let k = 0; k < out.length; k++) {
    const x = out[k] % G, y = (out[k] - x) / G;
    for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      const j = b * G + a;
      if (a >= 0 && b >= 0 && a < G && b < G && on[j] && !body.has(j)) { on[j] = 0; out.push(j); }
    }
  }
  return on;
}

// The square around the stone in pixels of the photo, with a little room, and its share of what the model saw.
export function stoneBox(on, width, height, room = STONE.room) {
  const G = Math.sqrt(on.length), side = Math.min(width, height) * VIEW, cell = side / G;
  let x0 = G, y0 = G, x1 = 0, y1 = 0;
  on.forEach((v, i) => { if (v) { const x = i % G, y = (i - x) / G; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); } });
  const size = Math.min(width, height, Math.max(x1 - x0, y1 - y0) * cell + 2 * room * cell);
  const place = (from, to, all) => Math.min(all - size, Math.max(0, (all - side) / 2 + (from + to) / 2 * cell - size / 2));
  return { x: place(x0, x1, width), y: place(y0, y1, height), size, share: Math.max(x1 - x0, y1 - y0) / G };
}

// One photo of a find: finds the stone, looks again from closer by when it is small, and leaves its surroundings out.
export async function look(model, processor, image) {
  const see = async im => { const { last_hidden_state: h } = await model(await processor(im)); return { h, on: stoneMask(h.data, h.dims) }; };
  let { h, on } = await see(image), box = null;
  if (on) {
    const b = stoneBox(on, image.width, image.height);
    if (b.share < STONE.small && b.size >= 64) {
      box = b;
      image = await image.crop([Math.round(b.x), Math.round(b.y), Math.round(b.x + b.size) - 1, Math.round(b.y + b.size) - 1]);
      ({ h, on } = await see(image));
    }
  }
  return { vector: vectorFromHidden(h.data, h.dims, on), colours: percent(stoneColours(image, on)), box };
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

// ---------- classifier ----------
// Trained on the library's vectors (services/model/classifier.py). The last class, "other", stands for all types that the app does not name.
export class Classifier {
  constructor({ dim, types, weights, common = [] }) {
    const b = atob(weights), bytes = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    this.dim = dim; this.types = types; this.common = new Map(types.map((t, i) => [t, common[i]])); this.w = new Float32Array(bytes.buffer);
    if (this.w.length !== (types.length + 1) * (dim + 1)) throw new Error("classifier weights and types do not match");
  }
  // The share of each type among the types, and the share of "other" among all.
  shares(q) {
    const D = this.dim, z = [...this.types, null].map((_, k) => { const at = k * (D + 1); let s = this.w[at + D]; for (let d = 0; d < D; d++) s += this.w[at + d] * q[d]; return s; });
    const top = Math.max(...z), e = z.map(x => Math.exp(x - top)), all = e.reduce((a, b) => a + b, 0), other = e.pop() / all, known = Math.max(all * (1 - other), 1e-12);
    return { shares: new Map(this.types.map((t, k) => [t, e[k] / known])), other };
  }
}

export const BLEND_DEFAULTS = { weight: 0.5, floor: 0.003, common: 0.2 };

// Photo search and classifier together, for every type the classifier knows. How similar the nearest photo is
// says something about the photo, not about one type, so each candidate carries the best similarity of all.
// `common`: how often people meet the type, 1 to 5, each step five times as often; it counts with the power of the setting.
export function blend(cands, shares, cfg = {}, common = new Map()) {
  const { weight, floor, common: power } = { ...BLEND_DEFAULTS, ...cfg }, found = new Map(cands.map(c => [c.taxon, c])), bestSimilarity = Math.max(0, ...cands.map(c => c.bestSimilarity));
  const all = [...shares].map(([taxon, s]) => { const c = found.get(taxon) || { taxon, p: 0, specimens: [] }; return { ...c, bestSimilarity, p: Math.exp(weight * Math.log(s + floor) + (1 - weight) * Math.log(c.p + floor) + power * Math.log(5) * ((common.get(taxon) ?? 3) - 3)) }; });
  const total = all.reduce((a, c) => a + c.p, 0);
  return all.map(c => ({ ...c, p: c.p / total })).sort((a, b) => b.p - a.p);
}

// `other` is the classifier's share of types that the app does not name. Above max_other none is named.
export function decide(cands, cfg = {}, other = 0) {
  const { ood_similarity = 0.35, accept_probability = 0.6, min_margin = 0.2, min_specimens = 2, max_other = 1 } = cfg;
  if (!cands.length) return { status: "unknown", candidates: [] };
  const top = cands[0], three = cands.slice(0, 3);
  if (top.bestSimilarity < ood_similarity || other > max_other) return { status: "unknown", candidates: three };
  const margin = top.p - (cands.length > 1 ? cands[1].p : 0);
  if (top.p * (1 - other) < accept_probability || margin < min_margin) return { status: "uncertain", candidates: three };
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
// On any other backdrop only the patches of the stone count, if they are known (`on`, from stoneMask).
export function stoneColours(image, on = null) {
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
  const out = new Float32Array(COLOURS.length), G = on ? Math.sqrt(on.length) : 0, side = Math.min(w, h) * VIEW;
  const inStone = i => {
    const x = Math.floor(((i % w) + 0.5 - (w - side) / 2) / side * G), y = Math.floor((Math.floor(i / w) + 0.5 - (h - side) / 2) / side * G);
    return x >= 0 && y >= 0 && x < G && y < G && on[y * G + x];
  };
  let total = 0;
  for (let i = 0; i < n; i++) {
    const weight = plain ? (off(i) <= 60 ? 0 : clip((0.95 - edge[i]) / 0.35)) : on ? +!!inStone(i) : clip((0.95 - edge[i]) / 0.35);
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
