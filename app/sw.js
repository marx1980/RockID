// Keeps a copy of the app on the phone, so that it opens and identifies without signal.
// services/app/build_offline.py fills in FILES when the site is published; with an empty list this does nothing.
// FILES: path -> hash. A changed file changes this script, which is how the phone notices a new version.
const FILES = {};
// Large catalog photos are kept only once they have been looked at. Without signal the small one takes their place.
const LAZY = {};
const STORE = "rockid-files", LIB = "rockid-lib", CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@";
const BASE = self.registration.scope, on = Object.keys(FILES).length > 0;
const keyOf = (path, hash) => `${BASE}${path}?h=${hash}`;  // both versions of a file can be stored while an update waits

async function load(path, hash) {
  const url = keyOf(path, hash), r = await fetch(url);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", await r.clone().arrayBuffer()));
  if (!hash.startsWith([...sum.slice(0, 8)].map(b => b.toString(16).padStart(2, "0")).join(""))) throw new Error(`${path}: another version`);
  await (await caches.open(STORE)).put(url, r.clone());
  return r;
}

async function install() {
  const store = await caches.open(STORE), todo = [];
  for (const [path, hash] of Object.entries(FILES)) if (!await store.match(keyOf(path, hash))) todo.push([path, hash]);
  await Promise.all(Array.from({ length: 6 }, async () => { while (todo.length) await load(...todo.pop()); }));
}

async function clean() {
  const want = new Set(Object.entries({ ...LAZY, ...FILES }).map(f => keyOf(...f))), store = await caches.open(STORE);
  for (const r of await store.keys()) if (!want.has(r.url)) await store.delete(r);
}

async function own(path, request) {
  const hash = FILES[path] || LAZY[path], hit = await caches.match(keyOf(path, hash));
  if (hit) return hit;
  try { return await load(path, hash); } catch (e) {
    const name = "catalog/small/" + path.split("/").pop(), small = LAZY[path] && FILES[name] && await caches.match(keyOf(name, FILES[name]));
    return small || fetch(request);
  }
}

async function library(request) {
  const store = await caches.open(LIB), hit = await store.match(request.url);
  if (hit) return hit;
  const r = await fetch(request);
  if (r.ok) await store.put(request.url, r.clone()).catch(() => {});  // a full phone still gets the file
  return r;
}

self.addEventListener("install", e => { if (on) e.waitUntil(install()); });
self.addEventListener("activate", e => e.waitUntil((on ? clean() : Promise.resolve()).then(() => self.clients.claim())));
self.addEventListener("message", e => { if (e.data === "use") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  if (!on || e.request.method !== "GET") return;
  const url = e.request.url.split(/[?#]/)[0];
  if (url.startsWith(CDN)) { e.respondWith(library(e.request)); return; }
  if (!url.startsWith(BASE)) return;
  const path = decodeURIComponent(url.slice(BASE.length)) || "index.html";
  if (FILES[path] || LAZY[path]) e.respondWith(own(path, e.request));
});
