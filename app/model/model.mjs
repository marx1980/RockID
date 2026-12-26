// In-browser identifier: DINOv2-small (transformers.js, ONNX) + specimen-balanced k-NN over the
// reference vectors built by the build-model workflow. Weights are fetched on first use and cached.
import { MODEL_ID, DTYPE, embed, ReferenceIndex, identify, decide, stoneColours, percent, ColourIndex, addColour } from "./core.mjs";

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
  const [lib, meta, buf, colours] = await Promise.all([
    import(TJS),
    get("reference.json" + v).then(r => r.json()),
    get("reference.f32" + v).then(r => r.arrayBuffer()),
    get("colours.json" + v).then(r => r.json()),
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
  return { lib, model, processor, index: new ReferenceIndex(new Float32Array(buf), items, meta.dim), colours: new ColourIndex(items, colours, cfg.colour) };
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
      const v = await embed(m.model, m.processor, image);
      const r = identify(m.index, v, 50, cfg.form, cfg.vote);
      r.cands = addColour(r.cands, m.colours.fit(percent(stoneColours(image))), cfg.colour);
      // Every type the model knows, with 0 for those the search did not return: the field tests re-rank this list.
      const p = new Map(r.cands.map(c => [c.taxon, c.p]));
      const ranked = [...new Set(m.index.items.map(it => it.t))].map(taxon => ({ taxon, p: p.get(taxon) || 0 }));
      const d = decide(r.cands, cfg.decision);
      return { status: d.status, form: r.form, candidates: d.candidates.map(c => ({ taxon: c.taxon, p: c.p })), ranked };
    },
  };
  return true;
}
