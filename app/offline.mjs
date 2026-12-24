// The copy of the app on the phone (sw.js) and the image model: is everything there, and fetching what is missing.
import { MODEL_ID } from "./model/core.mjs";
import { TJS } from "./model/model.mjs";

const LIBRARY = [TJS, `${TJS}/dist/ort-wasm-simd-threaded.jsep.mjs`, `${TJS}/dist/ort-wasm-simd-threaded.jsep.wasm`];
const MODEL = ["config.json", "preprocessor_config.json", "onnx/model_quantized.onnx"].map(f => `https://huggingface.co/${MODEL_ID}/resolve/main/${f}`);
const stored = async (cache, urls) => {
  if (!await caches.has(cache)) return false;
  const c = await caches.open(cache);
  return (await Promise.all(urls.map(u => c.match(u)))).every(Boolean);
};

export const supported = () => "serviceWorker" in navigator && "caches" in window;

export async function ready() {
  const reg = supported() && await navigator.serviceWorker.getRegistration();
  return !!(reg && reg.active) && await stored("rockid-lib", LIBRARY) && await stored("transformers-cache", MODEL);
}

/** Fetches the library and the model. `prepare` loads the model, which stores it. */
export async function download(prepare, step = () => {}) {
  await navigator.serviceWorker.ready;
  const c = await caches.open("rockid-lib");
  for (const r of await c.keys()) if (!LIBRARY.includes(r.url)) await c.delete(r);
  for (const u of LIBRARY) if (!await c.match(u)) await c.add(u);
  await prepare(step);
  if (!await ready()) throw new Error("not everything was stored");
}

/** Registers sw.js. A version that is waiting is taken into use at once if the app is idle; `found` is called when one arrives later. */
export async function start(idle, found) {
  const sw = navigator.serviceWorker, reg = await sw.register("sw.js", { updateViaCache: "none" });
  const use = () => { if (!reg.waiting) return; sw.addEventListener("controllerchange", () => location.reload(), { once: true }); reg.waiting.postMessage("use"); };
  if (reg.waiting && sw.controller && idle()) { use(); return; }
  const watch = w => w && w.addEventListener("statechange", () => { if (w.state === "installed" && sw.controller) found(use); });
  watch(reg.installing);
  reg.addEventListener("updatefound", () => watch(reg.installing));
  let last = Date.now();
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - last > 36e5) { last = Date.now(); reg.update().catch(() => {}); } });
}
