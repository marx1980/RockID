// In-browser identifier: DINOv2-small (transformers.js, ONNX), then a specimen-balanced k-NN over the
// reference vectors and a classifier trained on them, both built by the build-model workflow. Weights are fetched on first use and cached.
import { MODEL_ID, DTYPE, look, ReferenceIndex, identify, decide, ColourIndex, addColour, Classifier, blend } from "./core.mjs";

export const TJS = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";
const here = p => new URL(p, import.meta.url).href;
let loading = null;

async function get(name, options) {
  const r = await fetch(here(name), options);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r;
}

async function load(cfg, onProgress) {
  // The version keeps a cached file of an older model from being mixed with the new ones.
  const v = `?v=${cfg.date}-${cfg.reference_photos}`;
  const [lib, meta, buf, colours, classifier] = await Promise.all([
    import(TJS),
    get("reference.json" + v).then(r => r.json()),
    get("reference.f32" + v).then(r => r.arrayBuffer()),
    get("colours.json" + v).then(r => r.json()),
    get("classifier.json" + v).then(r => r.json()),
  ]);
  if (buf.byteLength !== meta.items.length * meta.dim * 4) throw new Error("reference vectors and labels do not match");
  lib.env.allowLocalModels = false;
  const files = {};
  const progress_callback = e => {
    if (e.status === "progress" && e.total) {
      files[e.file] = [e.loaded, e.total];
      let a = 0, b = 0;
      for (const [l, t] of Object.values(files)) { a += l; b += t; }
      onProgress && onProgress(b ? a / b : 0);
    }
  };
  const [model, processor] = await Promise.all([
    lib.AutoModel.from_pretrained(MODEL_ID, { dtype: DTYPE, progress_callback }),
    lib.AutoProcessor.from_pretrained(MODEL_ID, { progress_callback }),
  ]);
  const items = meta.items.map(it => ({ a: it.id, s: it.s, t: it.t, f: it.f || "natural", c: it.c }));
  return { lib, model, processor, index: new ReferenceIndex(new Float32Array(buf), items, meta.dim), colours: new ColourIndex(items, colours, cfg.colour), classifier: new Classifier(classifier) };
}

export async function install() {
  const cfg = await (await get("config.json", { cache: "no-cache" })).json();
  const listeners = new Set();
  // The model may already be on its way, for use without signal, when a photo asks for it.
  async function prepare(onProgress) {
    if (onProgress) listeners.add(onProgress);
    try {
      if (!loading) loading = load(cfg, f => { for (const l of listeners) l(f); }).catch(e => { loading = null; throw e; });
      return await loading;
    } finally { listeners.delete(onProgress); }
  }
  window.RockIDModel = {
    version: `DINOv2-small ${cfg.dtype} · ${cfg.reference_photos}`,
    prepare,
    async identify(canvas, onProgress) {
      const m = await prepare(onProgress);
      onProgress && onProgress(1);
      const blob = await new Promise(res => canvas.toBlob(res, "image/jpeg", 0.92));
      const image = await m.lib.RawImage.fromBlob(blob);
      const stone = await look(m.model, m.processor, image);
      const r = identify(m.index, stone.vector, 50, cfg.form, cfg.vote);
      const { shares, other } = m.classifier.shares(stone.vector);
      r.cands = addColour(blend(r.cands, shares, cfg.classifier, m.classifier.common), m.colours.fit(stone.colours), cfg.colour);
      const d = decide(r.cands, cfg.decision, other);
      return { status: d.status, form: r.form, candidates: d.candidates.map(c => ({ taxon: c.taxon, p: c.p })), ranked: r.cands.map(c => ({ taxon: c.taxon, p: c.p })) };  // the field tests re-rank all types
    },
  };
  return true;
}
