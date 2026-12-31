// Drives the identify app at phone size: node tests/browser/app_page.cjs <app folder> [screenshot folder]
// The image network is a stand-in (it returns the vector the check asks for); reference data, ranking,
// verdict and screens are the real ones.
const assert = require("assert"), fs = require("fs"), path = require("path");
const { execFileSync } = require("child_process"), os = require("os");
const { serve, launch, checks } = require("./common.cjs");
const [dir, shots] = process.argv.slice(2);

const LIB = `
export const env = {};
export const RawImage = { fromBlob: async b => b };
export const AutoProcessor = { from_pretrained: async () => async () => ({}) };
export const AutoModel = { from_pretrained: async () => async () => ({ last_hidden_state: { data: window.__vec, dims: [1, 2, 384] } }) };`;

(async () => {
  const site = await serve(dir), browser = await launch();
  const open = async (opt = {}) => {
    const ctx = await browser.newContext({ viewport: opt.size || { width: 390, height: 664 }, isMobile: true, hasTouch: true, serviceWorkers: "block", permissions: ["camera", ...(opt.geo ? ["geolocation"] : [])], ...(opt.geo ? { geolocation: opt.geo } : {}) });
    const pg = await ctx.newPage();
    pg.setDefaultTimeout(8000);
    pg.errors = []; pg.on("pageerror", e => pg.errors.push(String(e)));
    let blocked = opt.failLib || 0;
    await pg.route("https://cdn.jsdelivr.net/**", r => blocked-- > 0 ? r.abort() : r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: LIB }));
    if (opt.routes) await opt.routes(pg);
    if (opt.init) await pg.addInitScript(opt.init, opt.arg);
    await pg.goto(site.url);
    await pg.waitForFunction(() => document.getElementById("modelName").textContent.length > 0);
    return pg;
  };
  // Photo n of the reference set as the query (its own vector), or an unrelated vector. The model is sure of photo 1, not of 0.
  const query = (pg, n) => pg.evaluate(async n => {
    if (n === null) { window.__vec = Float32Array.from({ length: 768 }, (_, i) => Math.sin(i * 12.9898) * 43758.5453 % 1); return null; }
    const buf = await (await fetch("model/reference.f32")).arrayBuffer();
    window.__vec = new Float32Array(buf, n * 768 * 4, 768).slice();
    return (await (await fetch("model/reference.json")).json()).items[n].t;
  }, n);
  const photo = async (pg, bg) => {
    const b64 = await pg.evaluate(bg => {
      const c = document.createElement("canvas"); c.width = 1200; c.height = 900; const x = c.getContext("2d");
      x.fillStyle = bg || "#888"; x.fillRect(0, 0, 1200, 900);
      for (let i = 0; i < 9000; i++) { const g = 60 + Math.random() * 130; x.fillStyle = `rgb(${g},${g * .9},${g * .8})`; x.fillRect(250 + Math.random() * 690, 180 + Math.random() * 530, 12, 12); }
      return c.toDataURL("image/jpeg", .9).split(",")[1];
    }, bg);
    await pg.setInputFiles("#fileAny", { name: "rock.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") });
    await pg.waitForSelector("#res.on");
  };
  // Puts a given photo ranking on the result screen; every other type of the model gets 0.
  const rank = (pg, ps) => pg.evaluate(ps => {
    const R = S.current; R.prior = R.prior.map(c => ({ taxon: c.taxon, p: ps[c.taxon] || 0 })); R.tests = {}; R.status = "uncertain"; R.sel = 0;
    R.candidates = [...R.prior].filter(c => c.p).sort((a, b) => b.p - a.p).slice(0, 3); renderResult();
  }, ps);
  const tap = (pg, q, a) => pg.click(`.test:has(.q:text("${q}")) button:text-is("${a}")`);
  const text = (pg, s) => pg.textContent(s), shot = (pg, n) => shots && pg.screenshot({ path: path.join(shots, n + ".png") });
  const field = (pg, name) => pg.locator(`.find label:has(span:text-is("${name}"))`).locator("input, textarea");
  const FIND = { Place: "Đurđevac, sand pit", Size: "6 × 4 × 3 cm", "Price paid": "€12", Notes: "Found under the big oak by the stream.\nHeavier than it looks, one side is polished." };
  const shown = pg => text(pg, "#colKind button[aria-pressed=true] span"), verdict = pg => text(pg, ".name .v"), view = (pg, name) => pg.click(`#colKind button:has-text("${name}")`);
  const png = async (pg, color) => ({ name: color + ".png", mimeType: "image/png", buffer: Buffer.from(await pg.evaluate(c => { const x = document.createElement("canvas"); x.width = 1500; x.height = 1000; const g = x.getContext("2d"); g.fillStyle = c; g.fillRect(0, 0, 1500, 1000); return x.toDataURL().split(",")[1]; }, color), "base64") });
  const saved = async (pg, button) => { const [d] = await Promise.all([pg.waitForEvent("download"), pg.click(button)]); return { name: d.suggestedFilename(), path: await d.path() }; };
  const titles = pg => pg.$$eval(".item b", b => b.map(x => x.textContent));
  // A reload right after a tap can overtake the write on a slow disk, so wait until the saved item is as expected.
  const stored = (pg, ok) => pg.waitForFunction(async ok => { const [R] = await COL.all(); return R && (0, eval)(ok)(R); }, String(ok));
  const reopen = async pg => { await pg.reload(); await pg.waitForFunction(() => document.getElementById("modelName").textContent.length > 0); await pg.click("#openCol"); await pg.waitForSelector("#col.on"); };
  const legacy = n => ({ id: "old" + n, at: `2026-11-${String(n % 28 + 1).padStart(2, "0")}T10:00:00Z`, photo: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", status: "identified", form: "natural", candidates: [{ taxon: "min.pyrite", p: .8 }], issues: [], answer: null, sel: 0 });

  const only = process.env.ONLY;
  const failed = await checks([
    ["photo is identified, saved and still there after a reload", async () => {
      const pg = await open(), t = await query(pg, 0);
      await photo(pg); await shot(pg, "result");
      assert.equal(await pg.evaluate(t => document.querySelector("#sheet h1").textContent === S.data.taxa[t].name, t), true);
      await pg.click("#save"); await pg.waitForSelector("#cam.on");
      await reopen(pg); assert.equal((await titles(pg)).length, 1);
      assert.deepEqual(pg.errors, []);
    }],
    ["rock on a plain white or black background is not refused", async () => {
      const pg = await open(); await query(pg, 0);
      for (const bg of ["#fff", "#000"]) { await photo(pg, bg); assert.notEqual(await text(pg, "#sheet h1"), "Retake"); await pg.click("#retake"); }
    }],
    ["the camera takes what stands in the frame", async () => {
      for (const size of [{ width: 390, height: 664 }, { width: 360, height: 560 }, { width: 844, height: 390 }]) {
        const pg = await open({ size }); await query(pg, 0); await pg.waitForFunction(() => document.getElementById("video").videoWidth > 0);
        const f = await pg.evaluate(() => { const f = document.getElementById("frame").getBoundingClientRect(), v = document.getElementById("video"), z = Math.max(innerWidth / v.videoWidth, innerHeight / v.videoHeight);
          return { x: v.videoWidth / 2 + (f.left + f.width / 2 - innerWidth / 2) / z, y: v.videoHeight / 2 + (f.top + f.height / 2 - innerHeight / 2) / z, size: f.width / z, all: v.videoWidth }; });
        await pg.click("#shutter"); await pg.waitForSelector("#res.on");
        const got = await pg.evaluate(async () => { const im = new Image(); im.src = S.current.hero; await im.decode(); const b = S.shot.box; return { x: b.x + b.size / 2, y: b.y + b.size / 2, size: b.size, w: im.naturalWidth, h: im.naturalHeight }; });
        for (const k of ["x", "y", "size"]) assert.ok(Math.abs(got[k] - f[k]) < 2, `${k} ${got[k]} instead of ${f[k]}`);
        assert.ok(f.size < .9 * f.all); assert.deepEqual([got.w, got.h], [Math.round(got.size), Math.round(got.size)]); assert.deepEqual(pg.errors, []);
      }
    }],
    ["a photo is cropped with a finger or the wheel, and keeps its label and tests", async () => {
      for (const size of [{ width: 390, height: 664 }, { width: 360, height: 560 }]) {
        const pg = await open({ size }); await query(pg, 0); await photo(pg); await rank(pg, { "min.quartz": .5, "min.calcite": .3 }); await tap(pg, "Vinegar", "Fizzes");
        await pg.click("#label"); await pg.click("#pickList button:has-text('Calcite')"); await pg.waitForSelector(".chip.ok:has-text('Labelled')"); const id = await pg.evaluate(() => S.current.id);
        const box = () => pg.evaluate(() => Object.fromEntries(Object.entries(CROP.box).map(([k, v]) => [k, Math.round(v)]))), covered = () => pg.evaluate(() => { const f = document.querySelector("#crop .frame").getBoundingClientRect(), p = document.querySelector("#cropPic canvas").getBoundingClientRect(); return p.left <= f.left + 1 && p.top <= f.top + 1 && p.right >= f.right - 1 && p.bottom >= f.bottom - 1; });
        await pg.click("#recrop"); await pg.waitForSelector("#crop.on"); assert.deepEqual(await box(), { x: 150, y: 0, size: 900 }); assert.ok(await covered());
        const drag = async (dx, dy) => { await pg.mouse.move(size.width / 2, size.height / 2); await pg.mouse.down(); await pg.mouse.move(size.width / 2 + dx, size.height / 2 + dy, { steps: 4 }); await pg.mouse.up(); };
        await drag(-2000, 0); assert.deepEqual(await box(), { x: 300, y: 0, size: 900 }); await drag(2000, 0); assert.equal((await box()).x, 0); assert.ok(await covered());
        const zoom = async () => { await pg.mouse.move(size.width / 2, size.height / 2); for (let i = 0; i < 3; i++) await pg.mouse.wheel(0, -100); }; await zoom(); await pg.waitForFunction(() => CROP.box.size < 430); assert.ok(await covered()); await shot(pg, "crop-" + size.width);
        assert.ok(await pg.$$eval("#cropRow button", b => b.every(x => { const r = x.getBoundingClientRect(); return x.scrollWidth <= x.clientWidth && r.height >= 40 && r.bottom <= innerHeight - 8 && r.left >= 8 && r.right <= innerWidth - 8; })));
        assert.ok(await pg.evaluate(() => document.querySelector("#crop .frame").getBoundingClientRect().bottom < document.getElementById("cropRow").getBoundingClientRect().top));
        const b = await box(); await pg.click("#closeCrop"); assert.equal(await pg.isVisible("#crop"), false);
        await pg.click("#recrop"); assert.equal((await box()).size, 900); await zoom(); await pg.waitForFunction(s => Math.abs(CROP.box.size - s) < 2, b.size); await pg.click("#cropGo");
        await pg.waitForSelector("#scan.on"); await pg.waitForSelector("#res.on");
        const now = await pg.evaluate(async () => { const im = new Image(); im.src = S.current.hero; await im.decode(); return { w: im.naturalWidth, h: im.naturalHeight, id: S.current.id, truth: S.current.truth, tests: S.current.tests, recent: S.recent.length, labels: await LAB.count() }; });
        assert.ok(Math.abs(now.w - b.size) < 2 && now.w === now.h, now.w + " " + b.size); assert.deepEqual([now.id, now.truth, now.tests, now.recent, now.labels], [id, "min.calcite", { acid: "fizz" }, 1, 1]); assert.deepEqual(pg.errors, []);
      }
    }],
    ["two fingers zoom the crop around the point between them", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg); await pg.click("#recrop");
      const at = () => pg.evaluate(() => { const f = document.querySelector("#crop .frame").getBoundingClientRect(); return [(150 - f.left) / CROP.z + CROP.box.x, (300 - f.top) / CROP.z + CROP.box.y, CROP.box.size]; }), was = await at();
      await pg.evaluate(() => { const c = document.getElementById("crop"); c.setPointerCapture = () => {}; const go = (type, id, x) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: 300, bubbles: true }));
        go("pointerdown", 1, 130); go("pointerdown", 2, 170); for (const d of [30, 40, 50]) { go("pointermove", 1, 150 - d); go("pointermove", 2, 150 + d); } go("pointerup", 1, 100); go("pointerup", 2, 200); });
      const now = await at(); assert.ok(Math.abs(now[2] - was[2] / 2.5) < 2, now[2] + " " + was[2]); assert.ok(Math.abs(now[0] - was[0]) < 3 && Math.abs(now[1] - was[1]) < 3, now + " " + was); assert.deepEqual(pg.errors, []);
    }],
    ["a small or dim photo gets an answer, and says what is wrong with it", async () => {
      const pg = await open(); await query(pg, 0);
      for (const [w, light, chip] of [[180, 1, "Too small"], [600, .15, "Too dark"]]) {
        const b64 = await pg.evaluate(([w, l]) => { const c = document.createElement("canvas"); c.width = c.height = w; const x = c.getContext("2d"); for (let i = 0; i < 4000; i++) { const g = l * (60 + Math.random() * 130); x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(Math.random() * w - 5, Math.random() * w - 5, 12, 12); } return c.toDataURL("image/png").split(",")[1]; }, [w, light]);
        await pg.setInputFiles("#fileAny", { name: "a.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") }); await pg.waitForSelector("#res.on");
        assert.ok(!["Retake", "Not identified"].includes(await text(pg, "#sheet h1"))); assert.ok(await pg.isVisible(`.chip.warn:has-text('${chip}')`)); await shot(pg, "issue-" + w); await pg.click("#closeRes"); await pg.waitForSelector("#cam.on");
      }
    }],
    ["a find keeps its photo in full size, also when it is saved later or named again", async () => {
      const pg = await open(), wide = () => pg.waitForFunction(() => document.getElementById("heroImg").naturalWidth === 1200); await query(pg, 0); await photo(pg); await pg.click("#save"); await pg.waitForSelector("#cam.on"); await photo(pg); await pg.click("#closeRes");
      await reopen(pg); assert.equal(await pg.evaluate(async () => (await PHO.keys()).length), 2);
      await view(pg, "Recent"); await pg.click(".item"); await wide(); await pg.click("#save"); await pg.waitForSelector("#col.on"); await view(pg, "All"); assert.equal((await titles(pg)).length, 2);
      assert.ok(await pg.$$eval(".item img", l => l.every(x => x.naturalWidth === 560)));
      await pg.click(".item >> nth=1"); await wide(); await pg.click("#label"); await pg.click("#pickList button:has-text('Calcite')"); await pg.waitForSelector("#toast:has-text('Labelled')"); await reopen(pg);
      await pg.click(".item:has-text('Calcite')"); await pg.click("#label"); await pg.click("#pickList button:has-text('Quartz')"); await pg.waitForSelector("#toast:has-text('Labelled')");
      assert.equal(await pg.evaluate(async () => { const [l] = await LAB.all(), im = new Image(); im.src = l.photo; await im.decode(); return im.naturalWidth; }), 1200);
      await pg.click("#delItem"); await pg.waitForSelector("#col.on"); await reopen(pg); await pg.waitForFunction(async () => (await PHO.keys()).length === 1); assert.deepEqual(pg.errors, []);
    }],
    ["camera that opens late is switched off again", async () => {
      const pg = await open({ init: () => {
        const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__tracks = [];
        navigator.mediaDevices.getUserMedia = async c => { const s = await real(c); await new Promise(r => setTimeout(r, 1500)); window.__tracks.push(...s.getTracks()); return s; };
      } });
      await pg.evaluate(() => S.data || new Promise(r => setTimeout(r, 300)));
      await pg.click("#openCol"); await pg.waitForSelector("#col.on"); await pg.waitForTimeout(1900);
      assert.deepEqual(await pg.evaluate(() => window.__tracks.filter(t => t.readyState === "live").length), 0);
      await pg.click("#closeCol"); await pg.waitForFunction(() => document.getElementById("video").videoWidth > 0 && S.track && S.track.readyState === "live");
    }],
    ["not-identified photo is not listed under a name; picking one is kept", async () => {
      const pg = await open(); await query(pg, null); await photo(pg); await shot(pg, "unknown");
      assert.equal(await text(pg, "#sheet h1"), "Not identified");
      await pg.click("#save"); await pg.waitForSelector("#cam.on"); await pg.click("#openCol");
      assert.deepEqual(await titles(pg), ["Not identified"]);
      await pg.click(".item"); const pick = await text(pg, ".alt b"); await pg.click(".alt");
      assert.equal(await text(pg, "#sheet h1"), pick); await stored(pg, R => R.picked);
      await pg.click("#closeRes"); assert.deepEqual(await titles(pg), [pick]);
      await reopen(pg); assert.deepEqual(await titles(pg), [pick]);
    }],
    ["your own label names the photo in the collection", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg);
      await pg.click("#label"); assert.equal(await pg.locator("#pickList button").count(), 29);
      await pg.fill("#pickQ", "Sea glass"); await shot(pg, "label-own"); await pg.click("#pickList .own"); await pg.waitForSelector(".chip.ok");
      await pg.click("#save"); await pg.waitForSelector("#cam.on"); await pg.click("#openCol"); await shot(pg, "collection");
      assert.deepEqual(await titles(pg), ["Sea glass"]);
    }],
    ["field tests re-rank the matches, can be taken back, and are saved", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg);
      await rank(pg, { "min.quartz": .5, "min.calcite": .3, "rock.marble": .15, "min.fluorite": .05 });
      const before = await text(pg, ".alts"); await shot(pg, "tests");
      await tap(pg, "Vinegar", "Fizzes"); assert.equal(await text(pg, "#sheet h1"), "Calcite");
      await tap(pg, "Vinegar", "Fizzes"); assert.equal(await text(pg, "#sheet h1"), "Quartz"); assert.equal(await text(pg, ".alts"), before);
      await tap(pg, "Vinegar", "Fizzes"); await tap(pg, "Scratched by", "Coin"); await tap(pg, "Texture", "Crystals");
      await pg.waitForSelector(".chip.ok:has-text('Checked')"); await shot(pg, "tests-done");
      await pg.click(".alt:has-text('Marble')"); assert.ok(await pg.isVisible(".chip.bad:has-text('Mismatch: Texture')")); await shot(pg, "mismatch");
      await pg.click(".alt:has-text('Calcite')"); await pg.click("#save"); await pg.waitForSelector("#cam.on"); await reopen(pg);
      assert.deepEqual(await titles(pg), ["Calcite"]); await pg.click(".item"); assert.equal(await pg.locator(".ans .sel").count(), 3);
      await tap(pg, "Vinegar", "Fizzes"); assert.equal(await pg.locator(".ans .sel").count(), 2);
      await stored(pg, R => !R.tests.acid); await reopen(pg); await pg.click(".item"); assert.equal(await pg.locator(".ans .sel").count(), 2);
      assert.deepEqual(pg.errors, []);
    }],
    ["a test can bring up a type the photo search missed", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg);
      await rank(pg, { "min.pyrite": .5, "min.hematite": .5 }); await tap(pg, "Streak", "Black"); await tap(pg, "Magnet", "Sticks");
      assert.ok((await text(pg, ".alts")).includes("Magnetite"));
    }],
    ["tapping a test keeps the tests where they are on the screen", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg);
      await rank(pg, { "min.quartz": .5, "min.calcite": .3, "rock.marble": .2 });
      await pg.locator(".tests").evaluate(e => e.scrollIntoView()); const top = () => pg.locator(".tests").evaluate(e => e.getBoundingClientRect().top);
      const was = await top(); await tap(pg, "Vinegar", "Fizzes"); assert.ok(Math.abs(await top() - was) <= 1);
    }],
    ["a photo checked in an earlier version keeps its name and its answer", async () => {
      const old = [["old1", "rock.chert", "min.quartz", "Waxy"], ["old2", "min.magnetite", "min.hematite", "Black"]].map(([id, answer, top]) => ({ ...legacy(1), id, status: "unknown",
        candidates: [{ taxon: top, p: .6 }, { taxon: "min.calcite", p: .4 }, { taxon: answer, p: 0 }], answer, sel: 2 }));
      const pg = await open({ init: o => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.setItem("rockid.collection.v1", JSON.stringify(o)); } }, arg: old });
      await pg.click("#openCol"); assert.deepEqual((await titles(pg)).sort(), ["Chert", "Magnetite"]);
      for (const [name, label] of [["Chert", "Waxy"], ["Magnetite", "Black"]]) {
        await pg.click(`.item:has-text('${name}')`); assert.equal(await text(pg, "#sheet h1"), name); assert.equal(await text(pg, ".ans .sel"), label); await pg.click("#closeRes");
      }
      assert.deepEqual(pg.errors, []);
    }],
    ["a label export holds the photo's own result and the tests", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg);
      await rank(pg, { "min.quartz": .6, "min.calcite": .4 }); await tap(pg, "Vinegar", "Fizzes");
      await pg.click("#label"); await pg.click("#pickList button:has-text('Calcite')"); await pg.waitForSelector(".chip.ok:has-text('Labelled')");
      const rec = await pg.evaluate(async () => (await LAB.all())[0]);
      assert.equal(rec.predicted.top[0].taxon, "min.quartz"); assert.deepEqual(rec.tests, { acid: "fizz" });
    }],
    ["the result still works without the field-test file", async () => {
      const pg = await open({ routes: p => p.route("**/fieldtests.mjs", r => r.abort()) }); await query(pg, 0); await photo(pg);
      assert.notEqual(await text(pg, "#sheet h1"), "Not identified"); assert.equal(await pg.locator(".tests").count(), 0); assert.deepEqual(pg.errors, []);
    }],
    ["types added to the reference set later do not break the result", async () => {
      for (const [id, name] of [["ore.vanadinite", "Vanadinite"], ["ore.brand-new", "Brand new"]]) {  // the second is not in data.json either
        const rename = (file, change) => p => p.route(`**/${file}*`, async r => { const j = await (await r.fetch()).json(); change(j); await r.fulfill({ json: j }); });
        const pg = await open({ routes: async p => {
          await rename("reference.json", j => j.items.forEach(x => { if (x.t === "min.azurite") x.t = id; }))(p); await rename("classifier.json", j => { j.types = j.types.map(t => t === "min.azurite" ? id : t); })(p); } });
        assert.equal(await query(pg, 0), id); await photo(pg); await shot(pg, "added-type"); assert.equal(await text(pg, "#sheet h1"), name);
        assert.equal(await pg.locator(".chip").evaluateAll(c => c.filter(x => !x.textContent).length), 0); assert.deepEqual(pg.errors, []);
      }
    }],
    ["collection from the earlier version is moved over, past 200 photos and past 5 MB", async () => {
      const pg = await open({ init: o => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.setItem("rockid.collection.v1", JSON.stringify(o)); } }, arg: Array.from({ length: 200 }, (_, i) => legacy(i)) });
      await query(pg, 0);
      await pg.evaluate(() => { window.__pad = "x".repeat(60000); });
      for (let i = 0; i < 2; i++) { await photo(pg); await pg.click("#save"); await pg.waitForSelector("#cam.on"); }
      await pg.click("#openCol"); assert.equal((await titles(pg)).length, 202);
      await pg.evaluate(async () => { for (let i = 0; i < 120; i++) if (!await keep({ ...S.items[0], id: "big" + i, photo: "data:," + window.__pad })) throw new Error("not stored"); });
      await reopen(pg); assert.equal((await titles(pg)).length, 322);
    }],
    ["details of a find are saved while typing and still there after a reload", async () => {
      const pg = await open({ geo: { latitude: 45.812345, longitude: 15.98 } }); await query(pg, 0); await photo(pg); assert.equal(await pg.locator(".find").count(), 0);
      await pg.click("#save"); await pg.waitForSelector("#cam.on"); await pg.click("#toast button"); await pg.waitForSelector(".find"); await shot(pg, "find-empty");
      const today = await pg.evaluate(() => localDay(new Date())); assert.equal(await field(pg, "Date").inputValue(), today);
      for (const [k, v] of Object.entries(FIND)) await field(pg, k).fill(v);
      await field(pg, "Date").fill("2026-08-03"); await pg.click(".gps button"); await pg.waitForSelector(".gps:has-text('45.81235, 15.98000')"); await shot(pg, "find-full");
      await pg.click("#closeRes"); await pg.waitForSelector("#col.on"); assert.ok((await text(pg, ".item")).includes("Đurđevac")); await shot(pg, "find-collection");  // closed before the half second is over
      await reopen(pg); await pg.click(".item"); for (const [k, v] of Object.entries(FIND)) assert.equal(await field(pg, k).inputValue(), v);
      assert.equal(await field(pg, "Date").inputValue(), "2026-08-03"); assert.ok(await pg.$eval(".find textarea", t => t.clientHeight >= t.scrollHeight && t.clientHeight > 60));
      await pg.click(".gps button"); await pg.click("#toast button"); assert.ok((await text(pg, ".gps")).includes("45.81235"));
      await pg.click(".gps button"); await field(pg, "Size").fill(""); await field(pg, "Date").fill(""); assert.equal(await field(pg, "Date").inputValue(), today);
      await stored(pg, R => !R.find.gps && !R.find.size && !R.find.date && R.find.price); assert.deepEqual(pg.errors, []);
    }],
    ["a deleted find does not come back through a detail that was still being saved", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg); await pg.click("#save"); await pg.click("#toast button"); await pg.waitForSelector(".find");
      await field(pg, "Place").fill("Zagreb"); await pg.click("#delItem"); await pg.waitForSelector("#empty", { state: "visible" }); await pg.waitForTimeout(800);
      assert.equal(await pg.evaluate(() => COL.count()), 0); await pg.click("#toast button"); await pg.waitForSelector(".item"); await stored(pg, R => R.find.place === "Zagreb");
    }],
    ["further photos of a find are kept, open large, and can be deleted and brought back", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg); await pg.click("#save"); await pg.click("#toast button"); await pg.waitForSelector(".find");
      const file = color => png(pg, color);
      const count = n => pg.waitForFunction(n => { const i = [...document.querySelectorAll(".shots img")]; return i.length === n && i.every(x => x.naturalWidth === 1024); }, n), kept = () => pg.evaluate(() => PHO.count());
      await field(pg, "Place").fill("Zagreb"); await pg.setInputFiles("#moreAny", [await file("teal"), await file("brown")]); await count(2);
      await pg.setInputFiles("#moreAny", { name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from("no") }); await pg.waitForSelector("#toast:has-text('Unreadable')");
      await pg.setInputFiles("#moreCam", await file("olive")); await count(3); await shot(pg, "find-photos");
      await reopen(pg); await pg.click(".item"); await count(3); assert.equal(await field(pg, "Place").inputValue(), "Zagreb"); const src = () => pg.$$eval(".shots img", i => i.map(x => x.src)), was = await src();
      await pg.click(".shots button:nth-child(4)"); assert.equal(await pg.isVisible("#cmpMine"), false); assert.equal(await pg.isVisible("#cmpBy"), false); await shot(pg, "find-photo-large");
      await pg.click("#delShot"); await count(2); await pg.click("#toast button"); await count(3); assert.deepEqual(await src(), was);
      await pg.click(".shots button:nth-child(3)"); await pg.click("#delShot"); await count(2); assert.equal(await kept(), 4);  // with the first photo in full size
      await reopen(pg); await pg.waitForFunction(async () => await PHO.count() === 3);
      await pg.click(".item"); await pg.click(".alt.sel"); assert.equal(await pg.isVisible("#delShot"), false); assert.equal(await pg.isVisible("#cmpBy"), true); await pg.click("#closeCmp");
      await pg.click("#delItem"); await pg.waitForSelector("#empty", { state: "visible" }); await reopen(pg); await pg.waitForFunction(async () => await PHO.count() === 0); assert.deepEqual(pg.errors, []);
    }],
    ["the collection is searched by name, other name, place, notes and date", async () => {
      const pg = await open(), mk = (n, taxon, find) => ({ ...legacy(n), candidates: [{ taxon, p: .8 }], find });
      await pg.evaluate(async o => { await colReady; for (const r of o) await keep(r); }, [mk(1, "min.pyrite", { place: "Čačak", date: "2026-03-05" }), mk(2, "min.quartz", { notes: "Found near the river, гора" }), mk(3, "min.quartz"), ...Array.from({ length: 12 }, (_, i) => mk(i + 4, "rock.basalt"))]);
      await pg.click("#openCol"); const seen = async q => { await pg.fill("#colQ", q); return pg.$$eval(".item:not([hidden]) b", b => b.map(x => x.textContent)); };
      assert.equal((await seen("")).length, 15); assert.equal(await shown(pg), "15");
      assert.deepEqual(await seen("quartz"), ["Quartz", "Quartz"]); assert.equal(await shown(pg), "2"); await shot(pg, "find-search");
      await seen(""); assert.ok(await pg.$$eval(".item", b => b.every(x => x.querySelector(".ph").getBoundingClientRect().top - x.getBoundingClientRect().top < 2)));  // also next to a taller tile
      for (const [q, n] of [["cacak", "Pyrite"], ["fool", "Pyrite"], ["march 2026", "Pyrite"], ["river quartz", "Quartz"], ["гора", "Quartz"]]) assert.deepEqual(await seen(q), [n], q);
      assert.deepEqual(await seen("ruby"), []); assert.equal(await pg.isVisible("#colNone"), true);
      await seen("basalt"); await pg.evaluate(() => { grid.scrollTop = 300; }); const at = await pg.evaluate(() => grid.scrollTop); assert.ok(at > 0);
      await pg.evaluate(() => [...document.querySelectorAll(".item:not([hidden])")].pop().click()); await pg.click("#closeRes"); await pg.waitForSelector("#col.on");
      assert.equal(await pg.inputValue("#colQ"), "basalt"); assert.equal(await shown(pg), "12"); assert.equal(await pg.evaluate(() => grid.scrollTop), at);
      assert.equal((await titles(pg)).pop(), "Pyrite");  // listed by the day it was found
      await pg.click("#closeCol"); await pg.click("#openCol"); assert.equal(await pg.inputValue("#colQ"), ""); assert.deepEqual(pg.errors, []);
    }],
    ["details fit a small phone", async () => {
      const pg = await open({ size: { width: 360, height: 560 }, geo: { latitude: -45.812345, longitude: -115.98 } }); await query(pg, null); await photo(pg); await pg.click("#save"); await pg.click("#toast button"); await pg.waitForSelector(".find");
      await pg.click(".gps button"); await pg.waitForSelector(".gps div"); await shot(pg, "find-360");
      assert.ok(await pg.evaluate(() => res.scrollWidth <= innerWidth && [...document.querySelectorAll(".find>:not(.long)")].every(r => r.offsetHeight <= 49 && r.scrollWidth <= r.clientWidth)));
    }],
    ["a backup brings the whole collection back on an empty phone, and never overwrites something newer", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg);
      await pg.click("#label"); await pg.fill("#pickQ", "Đumbir / stone"); await pg.click("#pickList .own"); await pg.waitForSelector(".chip.ok");
      await pg.click("#save"); await pg.click("#toast button"); await pg.waitForSelector(".find");
      for (const [k, v] of Object.entries(FIND)) await field(pg, k).fill(v);
      await pg.setInputFiles("#moreAny", await png(pg, "teal")); await pg.waitForFunction(() => document.querySelectorAll(".shots img[src]").length === 1);
      await pg.click("#closeRes"); await pg.waitForSelector("#col.on"); await pg.evaluate(o => keep(o), legacy(3));
      const all = p => p.evaluate(async () => ({ items: (await COL.all()).sort(byDate), photos: await PHO.all(), labels: await LAB.all() })), was = await all(pg);
      assert.deepEqual([was.items.length, was.photos.length, was.labels.length], [2, 2, 1]);
      await pg.click("#closeCol"); await pg.click("#openSettings"); assert.equal(await text(pg, "#backAt"), "Never");
      const zip = await saved(pg, "#backUp"); assert.match(zip.name, /^rockid-backup-\d{4}-\d\d-\d\d\.zip$/); await pg.waitForSelector("#toast:has-text('Backed up')"); assert.notEqual(await text(pg, "#backAt"), "Never");
      const fresh = await open(); await fresh.click("#openSettings"); await fresh.setInputFiles("#backFile", zip.path); await fresh.waitForSelector("#toast:has-text('Restored 2')"); assert.deepEqual(await all(fresh), was);
      await fresh.setInputFiles("#backFile", zip.path); await fresh.waitForSelector("#toast:has-text('Nothing new')");
      await reopen(fresh); assert.deepEqual(await titles(fresh), await pg.evaluate(() => S.items.map(itemName)));
      await fresh.click(".item:has-text('Đurđevac')"); await fresh.waitForFunction(() => document.querySelector(".shots img").naturalWidth); await field(fresh, "Place").fill("Zagreb"); await fresh.click("#closeRes"); await fresh.waitForSelector("#col.on");
      await fresh.setInputFiles("#backFile", zip.path); await fresh.waitForSelector("#toast:has-text('Nothing new')"); assert.ok((await fresh.evaluate(() => S.items.map(x => x.find && x.find.place))).includes("Zagreb"));
      await fresh.click("#closeCol"); await fresh.click("#openSettings"); const later = await saved(fresh, "#backUp");
      await pg.setInputFiles("#backFile", later.path); await pg.waitForSelector("#toast:has-text('Restored 1')"); assert.ok((await pg.evaluate(() => S.items.map(x => x.find && x.find.place))).includes("Zagreb"));
      assert.deepEqual([...pg.errors, ...fresh.errors], []);
    }],
    ["a file that is no backup, a damaged one and a full phone change nothing", async () => {
      const pg = await open(); await pg.evaluate(o => keep(o), { ...legacy(1), photos: ["a/1"] }); await pg.evaluate(() => PHO.put({ id: "a/1", photo: S.items[0].photo }));
      await pg.click("#openSettings"); const zip = fs.readFileSync((await saved(pg, "#backUp")).path), sheet = fs.readFileSync((await saved(pg, "#toSheet")).path);
      const fresh = await open(), give = async (buffer, says) => {
        await fresh.setInputFiles("#backFile", { name: "x.zip", mimeType: "application/zip", buffer }); await fresh.waitForSelector(`#toast:has-text('${says}')`);
        assert.deepEqual(await fresh.evaluate(async () => [await COL.count(), await PHO.count()]), [0, 0], says); await fresh.evaluate(() => { document.getElementById("toast").textContent = ""; });
      };
      await give(Buffer.from("no"), "Not a RockID backup"); await give(sheet, "Not a RockID backup"); await give(zip.subarray(0, zip.length - 30), "Not a RockID backup");
      const bad = Buffer.from(zip); bad[bad.lastIndexOf("GIF89a", bad.indexOf("collection.json")) + 8] ^= 1; await give(bad, "Damaged backup");
      await fresh.evaluate(() => { COL.realPut = COL.put; COL.put = async () => { throw new DOMException("full", "QuotaExceededError"); }; }); await give(zip, "Storage full");
      await fresh.evaluate(() => { COL.put = COL.realPut; }); await fresh.setInputFiles("#backFile", { name: "x.zip", mimeType: "application/zip", buffer: zip }); await fresh.waitForSelector("#toast:has-text('Restored 1')");
      assert.deepEqual(fresh.errors, []);
    }],
    ["a cancelled share does not count as a backup", async () => {
      const pg = await open({ init: () => { navigator.canShare = () => true; navigator.share = async d => { window.__shared = d.files[0].name; if (!window.__ok) throw new DOMException("", "AbortError"); }; } });
      await pg.evaluate(o => keep(o), legacy(1)); await pg.click("#openSettings"); await pg.click("#backUp"); await pg.waitForFunction(() => window.__shared && !backUp.disabled); assert.equal(await text(pg, "#backAt"), "Never");
      await pg.evaluate(() => { window.__ok = 1; }); await pg.click("#backUp"); await pg.waitForSelector("#toast:has-text('Backed up')"); assert.notEqual(await text(pg, "#backAt"), "Never");
    }],
    ["backup buttons fit a small phone", async () => {
      const pg = await open({ size: { width: 360, height: 560 } }); await pg.click("#openSettings"); await shot(pg, "backup-360");
      assert.ok(await pg.$$eval("#backRow button", b => b.length === 3 && b.every(x => x.scrollWidth <= x.clientWidth && x.offsetTop === b[0].offsetTop))); assert.ok(await pg.evaluate(() => document.querySelector("#settings .panel").getBoundingClientRect().top >= 0));
    }],
    ["delete can be undone", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg); await pg.click("#save"); await pg.waitForSelector("#cam.on");
      await pg.click("#openCol"); await pg.click(".item"); await pg.click("#delItem"); await pg.waitForSelector("#empty", { state: "visible" }); await shot(pg, "deleted");
      await pg.click("#toast button"); await pg.waitForSelector(".item"); await reopen(pg); assert.equal((await titles(pg)).length, 1);
    }],
    ["model that failed to download is tried again on the next photo", async () => {
      const pg = await open({ failLib: 1 }); await query(pg, 0); await photo(pg); await shot(pg, "model-failed");
      assert.ok((await text(pg, "#sheet")).includes("Model failed"));
      await pg.click("#retake"); await photo(pg); assert.notEqual(await text(pg, "#sheet h1"), "Not identified");
    }],
    ["app data that failed to download is tried again", async () => {
      let n = 0; const pg = await open({ routes: p => p.route("**/data.json", r => n++ ? r.continue() : r.abort()) });
      await pg.waitForFunction(() => S.data, null, { timeout: 6000 }); await pg.click("#openCol"); await pg.waitForSelector("#col.on");
    }],
    ["demo switch is hidden while the real model is there", async () => {
      const pg = await open(); await pg.click("#openSettings"); await shot(pg, "settings"); assert.equal(await pg.isVisible("#demoSw"), false);
    }],
    ["every match shows its typical photo, and the chosen one opens next to yours", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg);
      await rank(pg, { "min.k-feldspar": .5, "rock.marble": .3, "min.quartz": .15 });
      const loaded = n => pg.waitForFunction(n => { const i = [...document.querySelectorAll(".alt .ph img")]; return i.length === n && i.every(x => x.naturalWidth); }, n);
      await loaded(3); await shot(pg, "photos");
      await pg.click(".alt:has-text('Marble')"); assert.equal(await text(pg, "#sheet h1"), "Marble"); assert.equal(await pg.isVisible("#cmp"), false);
      await pg.click(".alt.sel"); assert.equal(await text(pg, "#cmpName"), "Marble");
      await pg.waitForFunction(() => cmpRef.naturalWidth && cmpMine.naturalWidth); await shot(pg, "compare");
      assert.ok((await text(pg, "#cmpBy")).includes(" · ") && /^http/.test(await pg.getAttribute("#cmpBy", "href")));
      await pg.click("#closeCmp"); assert.equal(await pg.isVisible("#cmp"), false);
      await rank(pg, { "min.quartz": 1 }); await loaded(1);
      await pg.evaluate(() => { S.current.status = "unknown"; S.current.picked = false; renderResult(); }); await loaded(1); await shot(pg, "closest");
      await pg.evaluate(() => { S.photos["min.quartz"].file = "gone.jpg"; renderResult(); });
      await pg.waitForFunction(() => !document.querySelector(".alt .ph")); await pg.click(".alt"); assert.equal(await text(pg, "#sheet h1"), "Quartz");
      assert.deepEqual(pg.errors, []);
    }],
    ["a full collection shows every photo at full height", async () => {
      const pg = await open(), old = Array.from({ length: 30 }, (_, i) => legacy(i));
      await pg.evaluate(async o => { for (const r of o) await keep(r); }, old); await pg.click("#openCol");
      assert.ok(await pg.$$eval(".item", b => b.length === 30 && b.every(x => x.clientHeight > x.clientWidth)));
    }],
    ["the catalog lists every type with its photo and finds other names", async () => {
      const pg = await open(), names = () => pg.$$eval(".tile .t", t => t.map(x => x.textContent.replace("\u00ad", "")));
      await pg.click("#openCat"); await pg.waitForSelector("#cat.on"); const all = await names();
      assert.equal(all.length, await pg.evaluate(() => Object.keys(S.data.taxa).length)); assert.deepEqual(all, [...all].sort((a, b) => a.localeCompare(b)));
      await pg.waitForFunction(() => document.querySelector(".tile img").naturalWidth); await shot(pg, "catalog");
      await pg.click("#catKind button:has-text('Rocks')"); assert.ok(!(await names()).includes("Quartz") && (await names()).includes("Granite"));
      await pg.fill("#catQ", "ruby"); assert.equal(await pg.isVisible("#catNone"), true); await pg.click("#catKind button:has-text('All')");
      assert.equal((await names())[0], "CorundumRuby"); await shot(pg, "catalog-search");
      await pg.fill("#catQ", ""); assert.equal((await names()).length, all.length); assert.deepEqual(pg.errors, []);
    }],
    ["a type opens with its photo, credit, facts and similar types, and going back keeps the list", async () => {
      const pg = await open(); await pg.click("#openCat"); await pg.waitForSelector("#cat.on");
      await pg.locator(".tile:has-text('Galena')").scrollIntoViewIfNeeded(); const at = () => pg.evaluate(() => catGrid.scrollTop), was = await at(); assert.ok(was > 0);
      await pg.click("#catGrid .tile:has-text('Galena')"); assert.equal(await text(pg, "#typeSheet h1"), "Galena");
      assert.ok((await text(pg, "#typeSheet")).includes("Lead-grey")); assert.equal(await pg.locator("#typeSheet .chip.ok").count(), 0);
      await pg.waitForFunction(() => typeImg.naturalWidth); await shot(pg, "type");
      await pg.click("#typeBig"); assert.equal(await text(pg, "#cmpName"), "Galena"); assert.ok(/^http/.test(await pg.getAttribute("#cmpBy", "href")));
      assert.equal(await pg.isVisible("#cmpMine"), false); await shot(pg, "type-large"); await pg.click("#closeCmp");
      await pg.click("#typeSheet .tile:has-text('Pyrite')"); assert.equal(await text(pg, "#typeSheet h1"), "Pyrite"); assert.equal(await text(pg, "#typeSheet .chip.ok"), "Photo ID");
      await pg.click("#closeType"); assert.equal(await pg.isVisible("#type"), false); assert.equal(await at(), was);
      await query(pg, 0); await pg.click("#closeCat"); await photo(pg);
      await rank(pg, { "min.quartz": .6, "min.calcite": .4 }); await pg.click(".alt.sel"); assert.equal(await pg.isVisible("#cmpMine"), true); assert.deepEqual(pg.errors, []);
    }],
    ["the catalog works without its photos", async () => {
      const pg = await open({ routes: p => p.route("**/catalog/**", r => r.abort()) }); await pg.click("#openCat"); await pg.waitForSelector("#cat.on");
      await pg.fill("#catQ", "topaz"); await pg.click("#catGrid .tile"); assert.equal(await text(pg, "#typeSheet h1"), "Topaz"); assert.equal(await pg.isVisible("#typeBig"), false);
      assert.deepEqual(pg.errors, []);
    }],
    ["catalog names fit their tiles on a small phone", async () => {
      const pg = await open({ size: { width: 360, height: 560 } }); await pg.click("#openCat"); await pg.waitForSelector("#cat.on"); await shot(pg, "catalog-360");
      assert.deepEqual(await pg.$$eval(".tile .t", t => t.filter(x => x.scrollWidth > x.clientWidth || x.clientHeight > 46).map(x => x.textContent)), []);
      assert.ok(await pg.evaluate(() => [...document.querySelectorAll("#catKind button")].every(b => b.scrollWidth <= b.clientWidth) && document.documentElement.scrollWidth <= innerWidth));
      for (const id of await pg.evaluate(() => Object.keys(S.data.taxa))) {
        await pg.evaluate(id => openType(id), id); assert.ok(await pg.evaluate(() => document.getElementById("type").scrollWidth <= innerWidth), id);
      }
    }],
    ["a find can be named after any type of the catalog, and the name taken back", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg); const guess = await text(pg, "#sheet h1");
      await pg.click("#label"); await shot(pg, "label"); await pg.fill("#pickQ", "obsid"); await shot(pg, "label-search"); await pg.click("#pickList button:has-text('Obsidian')"); await pg.waitForSelector(".chip.ok:has-text('Labelled')");
      assert.equal(await text(pg, "#sheet h1"), "Obsidian"); assert.ok((await text(pg, "#sheet")).includes("Properties")); await shot(pg, "labelled");
      await tap(pg, "Magnet", "No pull"); assert.equal(await text(pg, "#sheet h1"), "Obsidian");
      await pg.click("#save"); await pg.waitForSelector("#cam.on"); await reopen(pg); assert.deepEqual(await titles(pg), ["Obsidian"]);
      assert.equal(await pg.evaluate(() => itemType(S.items[0])), "rock.obsidian"); assert.equal(await pg.evaluate(async () => (await LAB.all())[0].truth), "rock.obsidian");
      await pg.click(".item"); await pg.click("#label"); await pg.fill("#pickQ", "ruby"); assert.equal(await text(pg, "#pickList button"), "CorundumRuby");
      await pg.fill("#pickQ", "OBSIDIAN"); assert.equal(await pg.locator("#pickList .own").count(), 0); await pg.click("#pickList .sel"); await pg.waitForSelector(".chip.ok:has-text('Labelled')", { state: "detached" });
      assert.equal(await text(pg, "#sheet h1"), guess); assert.equal(await pg.evaluate(() => LAB.count()), 0); await stored(pg, R => !R.truth); assert.deepEqual(pg.errors, []);
    }],
    ["back goes one screen back, and leaves only from the camera", async () => {
      const pg = await open(), on = () => pg.evaluate(() => LAYERS.filter(([id]) => isOn(id)).map(x => x[0]).join()), settled = () => pg.waitForFunction(() => !HIST.busy && HIST.at === depth());
      const back = async want => { await settled(); await pg.evaluate(() => history.back()); await pg.waitForFunction(w => !HIST.busy && LAYERS.filter(([id]) => isOn(id)).map(x => x[0]).join() === w, want); await settled(); };
      const start = await pg.evaluate(() => history.length);
      await pg.click("#openCat"); await pg.waitForSelector("#cat.on"); await pg.click("#catGrid .tile"); await pg.click("#typeBig"); assert.equal(await on(), "cmp,type,cat");
      await back("type,cat"); await back("cat"); await back("");
      await query(pg, 0); await photo(pg); await pg.click("#label"); await back("res"); await pg.click("#recrop"); assert.equal(await on(), "crop,res"); await back("res"); await rank(pg, { "min.quartz": .5, "min.calcite": .3 }); await pg.click("button:text-is('Compare')"); await pg.click(".two .ph"); await back("pair,res"); await back("res"); await pg.click("#share"); await pg.waitForSelector("#give.on"); await back("res"); await pg.click("#save"); await pg.click("#toast button"); await pg.waitForSelector(".find"); assert.equal(await on(), "res");
      await field(pg, "Place").fill("Zagreb"); await back("col"); await stored(pg, R => R.find.place === "Zagreb");
      await pg.click(".item"); await settled(); await pg.click("#closeRes"); await pg.waitForSelector("#col.on"); await settled(); assert.equal(await pg.evaluate(() => HIST.at), 1);
      await back(""); await pg.click("#openSettings"); await back("");
      for (let i = 0; i < 5; i++) { await pg.click("#openCol"); await pg.click("#closeCol"); } await settled(); assert.equal(await pg.evaluate(() => HIST.at), 0); assert.ok(await pg.evaluate(() => history.length) <= start + 3);
      await pg.click("#openCol"); await settled(); await pg.reload(); await pg.waitForFunction(() => S.data && !HIST.busy && HIST.at === 0 && !(history.state && history.state.d));
      assert.deepEqual(pg.errors, []);
    }],
    ["going back while a photo is looked at drops it", async () => {
      const pg = await open(); await query(pg, 0); await pg.setInputFiles("#fileAny", await png(pg, "teal")); await pg.waitForSelector("#scan.on"); await pg.waitForFunction(() => HIST.at === 1);
      await pg.evaluate(() => history.back()); await pg.waitForSelector("#cam.on"); await pg.waitForTimeout(1300); assert.ok(await pg.isVisible("#cam")); assert.deepEqual(pg.errors, []);
    }],
    ["finds without a copy for 30 days bring up a reminder, which a backup or Later ends", async () => {
      const day = n => new Date(Date.now() - n * 864e5).toISOString(), pg = await open({ size: { width: 360, height: 560 }, init: () => { navigator.storage.persist = async () => { window.__persist = (window.__persist || 0) + 1; return true; }; } });
      const put = (n, days) => pg.evaluate(async r => { await COL.put(r); S.items = (await COL.all()).sort(byDate); }, { ...legacy(n), at: day(days), changed: day(days) }), due = async () => { await pg.click("#openCol"); await pg.waitForSelector("#col.on"); return pg.isVisible("#colBack"); };
      await put(1, 20); assert.equal(await due(), false); assert.equal(await pg.evaluate(() => window.__persist), 1); await pg.click("#closeCol");
      await put(2, 40); assert.equal(await due(), true); assert.equal(await text(pg, "#colBack span"), "2 not backed up"); await shot(pg, "reminder-360");
      assert.ok(await pg.evaluate(() => col.scrollWidth <= innerWidth && [...document.querySelectorAll("#colBack>*")].every(x => x.scrollWidth <= x.clientWidth)));
      await pg.click("#backLater"); assert.equal(await pg.isVisible("#colBack"), false); await pg.evaluate(() => localStorage.removeItem(K.later)); await pg.click("#closeCol"); assert.equal(await due(), true);
      await saved(pg, "#backNow"); await pg.waitForSelector("#colBack", { state: "hidden" });
      await pg.evaluate(d => store.set(K.back, d), day(31)); await pg.click("#closeCol"); assert.equal(await due(), true);  // changed after the backup
      await pg.evaluate(d => store.set(K.back, d), day(10)); await pg.click("#closeCol"); assert.equal(await due(), false); assert.deepEqual(pg.errors, []);
    }],
    ["the published app opens and identifies without signal, and takes over a new version", async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rockid-")), CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@";
      let stub, port; const publish = () => {  // the library comes from a local stand-in: requests of a service worker cannot be replaced here
        fs.rmSync(tmp, { recursive: true }); fs.cpSync(dir, tmp, { recursive: true });
        for (const f of ["sw.js", "model/model.mjs"]) { const t = fs.readFileSync(path.join(tmp, f), "utf8"); assert.ok(t.includes(CDN)); fs.writeFileSync(path.join(tmp, f), t.replace(CDN, `http://127.0.0.1:${port}/lib@`)); }
      };
      const list = () => execFileSync("python3", ["-m", "services.app.build_offline", tmp], { cwd: path.resolve(__dirname, "../..") });
      const pub = await serve(tmp), ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, permissions: ["camera"] });
      const keeps = LIB.replace("AutoModel = { from_pretrained: async () =>", `AutoModel = { from_pretrained: async id => { const c = await caches.open("transformers-cache");
        for (const f of ["config.json", "preprocessor_config.json", "onnx/model_quantized.onnx"]) await c.put("https://huggingface.co/" + id + "/resolve/main/" + f, new Response("x")); return`).replace("dims: [1, 2, 384] } }) };", "dims: [1, 2, 384] } }) } };");
      stub = await new Promise(ok => { const s = require("http").createServer((q, r) => { r.writeHead(200, { "content-type": "text/javascript", "access-control-allow-origin": "*" }); r.end(keeps); }).listen(0, "127.0.0.1", () => ok(s)); });
      port = stub.address().port; publish(); list();
      try {
        const pg = await ctx.newPage(); pg.setDefaultTimeout(20000); pg.errors = []; pg.on("pageerror", e => pg.errors.push(String(e)));
        await pg.goto(pub.url); await pg.click("#openSettings"); await pg.waitForFunction(() => offState.textContent === "Ready"); await shot(pg, "offline-ready"); await pg.click("#settings", { position: { x: 5, y: 5 } });
        stub.close(); stub.closeAllConnections(); pub.close(); await ctx.setOffline(true);
        await pg.goto(pub.url + "?again"); await pg.waitForFunction(() => S.data && modelName.textContent.startsWith("DINO")); await query(pg, 0); await photo(pg);
        assert.notEqual(await text(pg, "#sheet h1"), "Not identified"); await pg.waitForFunction(() => document.querySelector(".alt img").naturalWidth); await pg.click("#save");
        await pg.waitForSelector("#cam.on"); await pg.click("#openCat"); await pg.click("#catGrid .tile"); await pg.waitForFunction(() => typeImg.naturalWidth > 0); assert.deepEqual(pg.errors, []);
        // back online with a new version
        const again = await serve(tmp, +new URL(pub.url).port); await ctx.setOffline(false);
        try {
          await pg.goto(pub.url); await pg.waitForFunction(() => OFF.m);
          publish(); fs.writeFileSync(path.join(tmp, "index.html"), fs.readFileSync(path.join(tmp, "index.html"), "utf8").replace("<title>RockID", "<title>New")); list();
          await pg.evaluate(async () => { (await navigator.serviceWorker.getRegistration()).update(); }); await pg.waitForSelector("#toast:has-text('New version')"); await shot(pg, "new-version");
          await Promise.all([pg.waitForEvent("load"), pg.click("#toast button")]); assert.equal(await pg.title(), "New");
          assert.equal(await pg.evaluate(async () => (await (await caches.open("rockid-files")).keys()).filter(r => r.url.includes("/index.html?")).length), 1);
          publish(); list(); await pg.reload(); await pg.waitForFunction(() => document.title === "RockID" || document.getElementById("toast").textContent.startsWith("New version"));
          if (await pg.title() !== "RockID") await pg.reload(); await pg.waitForFunction(() => document.title === "RockID");  // one that is ready at the start is used without a tap
        } finally { again.close(); }
      } finally { await ctx.close(); fs.rmSync(tmp, { recursive: true }); }
    }],
    ["confidence is a word, never a percentage", async () => {
      const pg = await open(); await query(pg, 1); await photo(pg); assert.equal(await verdict(pg), "Likely"); assert.ok(!(await text(pg, "#sheet")).includes("%"));
      const base = { "min.pyrite": .43, "min.quartz": .25, "min.calcite": .15 };
      await rank(pg, base); assert.equal(await verdict(pg), "Unsure");
      await pg.evaluate(() => { S.current.status = "identified"; renderResult(); }); assert.equal(await verdict(pg), "Likely");  // the 43% pyrite
      assert.deepEqual(await pg.$$eval(".alt span:last-child", b => b.map(x => x.textContent)), ["Best match", "2nd match", "3rd match"]);
      await tap(pg, "Streak", "Black"); assert.equal(await verdict(pg), "Likely"); assert.ok((await text(pg, ".h2row:has-text('Tests')")).includes("Pyrite Likely"));
      await pg.click(".alt:has-text('Quartz')"); assert.equal(await verdict(pg), "Unsure"); await shot(pg, "verdict");
      await rank(pg, base); await tap(pg, "Vinegar", "Fizzes"); await tap(pg, "Scratched by", "Coin"); assert.equal(await text(pg, "#sheet h1"), "Calcite"); assert.equal(await verdict(pg), "Likely");  // the tests decide
      await pg.click("#retake"); await query(pg, null); await photo(pg); assert.equal(await verdict(pg), "No match"); assert.ok(!(await text(pg, "#sheet")).includes("%")); assert.deepEqual(pg.errors, []);
    }],
    ["two candidates are compared, and the test that tells them apart is answered there", async () => {
      const pg = await open(); await query(pg, 0); await photo(pg); await rank(pg, { "min.quartz": .4, "min.calcite": .3, "rock.chert": .2 });
      const names = () => pg.$$eval(".two>div>b", b => b.map(x => x.textContent)), qs = () => pg.$$eval(".apart .q", b => b.map(x => x.firstChild.textContent));
      await pg.click("button:text-is('Compare')"); assert.deepEqual(await names(), ["Quartz", "Calcite"]); assert.deepEqual(await qs(), ["Scratched by", "Vinegar"]);
      await pg.waitForFunction(() => [...document.querySelectorAll(".two img")].every(x => x.naturalWidth)); await shot(pg, "pair");
      assert.deepEqual(await pg.$$eval(".apart .ans", a => a.map(x => [...x.children].map(b => b.textContent).join())), ["Nothing", "Coin", "No fizz", "Fizzes"]);
      await pg.click("#pairTop .seg button:has-text('Chert')"); assert.deepEqual(await qs(), ["Broken surface"]); await shot(pg, "pair-look"); await pg.click("#pairTop .seg button:has-text('Calcite')");
      await pg.click(".apart button:text-is('Fizzes')"); assert.equal(await text(pg, ".apart .sel"), "Fizzes"); assert.equal(await text(pg, ".two>div:first-child .v"), "Mismatch"); await shot(pg, "pair-answered");
      await pg.click(".two .ph >> nth=1"); assert.equal(await text(pg, "#cmpName"), "Calcite"); await pg.click("#closeCmp"); await pg.click("#closePair");
      assert.equal(await text(pg, "#sheet h1"), "Calcite"); assert.equal(await text(pg, "#sheet .ans .sel"), "Fizzes");
      await rank(pg, { "rock.granite": .5, "min.quartz": .3 }); await pg.click("button:text-is('Compare')"); assert.equal(await pg.locator(".apart").count(), 0); assert.ok((await text(pg, ".vs")).includes("Speckled")); assert.deepEqual(pg.errors, []);
    }],
    ["every pair of types fits the comparison on a small phone", async () => {
      const pg = await open({ size: { width: 360, height: 560 } }); await query(pg, 0); await photo(pg);
      await rank(pg, { "rock.petrified-wood": .4, "min.k-feldspar": .3, "min.chrysocolla": .2 }); await pg.click("button:text-is('Compare')"); await shot(pg, "pair-360");
      const bad = await pg.evaluate(() => { const ids = Object.keys(S.data.taxa).filter(x => S.data.taxa[x].core), out = [];
        for (const a of ids) for (const b of ids) if (a !== b) { S.pair = { ...S.pair, a, b, others: [b] }; renderPair();
          if (pair.scrollWidth > innerWidth || [...pair.querySelectorAll(".ans button,.two b,.vs dd,.vs dt")].some(x => x.scrollWidth > x.clientWidth)) out.push(a + "/" + b); } return out; });
      assert.deepEqual(bad, []); assert.deepEqual(pg.errors, []);
    }],
    ["a scan that was not saved stays under Recent until it is saved or deleted", async () => {
      const pg = await open(), recent = () => pg.evaluate(async () => (await REC.all()).length); await query(pg, 0); await photo(pg);
      await rank(pg, { "min.quartz": .5, "min.calcite": .4 }); await tap(pg, "Vinegar", "Fizzes"); await pg.click("#closeRes"); await pg.waitForSelector("#cam.on");
      await pg.waitForFunction(async () => { const [r] = await REC.all(); return r && r.tests.acid === "fizz"; });
      await reopen(pg); assert.deepEqual(await titles(pg), []); assert.equal(await pg.isVisible("#empty"), true); await view(pg, "Recent"); assert.deepEqual(await titles(pg), ["Calcite"]); await shot(pg, "recent");
      await pg.click(".item"); assert.equal(await pg.locator(".find").count(), 0); assert.equal(await pg.isVisible("#fav"), false); await pg.click("#closeRes"); await pg.waitForSelector("#col.on"); assert.equal(await shown(pg), "1");
      await pg.click(".item"); await pg.click("#delItem"); await pg.waitForSelector("#empty", { state: "visible" }); await pg.click("#toast button"); await pg.waitForSelector(".item"); await pg.waitForFunction(async () => await REC.count() === 1);
      await pg.click(".item"); await pg.click("#save"); await pg.waitForSelector("#col.on"); assert.equal(await shown(pg), "0"); await view(pg, "All"); assert.deepEqual(await titles(pg), ["Calcite"]); await pg.waitForFunction(async () => await REC.count() === 0);
      await pg.click("#closeCol"); await query(pg, 0); await photo(pg); await pg.click("#save"); await pg.waitForSelector("#cam.on"); await pg.waitForFunction(async () => await REC.count() === 0 && await COL.count() === 2);
      await pg.setInputFiles("#fileAny", await png(pg, "teal")); await pg.waitForSelector("#res.on"); assert.equal(await text(pg, "#sheet h1"), "Retake"); assert.equal(await pg.isVisible("#share"), false); assert.equal(await recent(), 0);
      await pg.evaluate(async o => { for (let i = 0; i < 33; i++) await keepRecent({ ...o, id: "r" + i, at: new Date(1.7e12 + i * 1000).toISOString() }); }, legacy(1));
      assert.equal(await recent(), 30); assert.deepEqual(await pg.evaluate(() => [S.recent.length, S.recent[0].id, S.recent[29].id]), [30, "r32", "r3"]); assert.deepEqual(pg.errors, []);
    }],
    ["the collection is sorted and shows favorites", async () => {
      const pg = await open(), mk = (n, taxon, find) => ({ ...legacy(n), candidates: [{ taxon, p: .8 }], find });
      await pg.evaluate(async o => { await colReady; for (const r of o) await keep(r); }, [mk(1, "min.quartz", { place: "Zagreb" }), mk(2, "min.azurite"), mk(3, "min.pyrite", { place: "Ajdovščina" })]);
      const by = async v => { await pg.selectOption("#colSort", v); return titles(pg); };
      await pg.click("#openCol"); assert.deepEqual(await titles(pg), ["Pyrite", "Azurite", "Quartz"]); assert.deepEqual(await by("old"), ["Quartz", "Azurite", "Pyrite"]); assert.deepEqual(await by("name"), ["Azurite", "Pyrite", "Quartz"]); assert.deepEqual(await by("place"), ["Pyrite", "Quartz", "Azurite"]);
      await pg.click(".item:has-text('Quartz')"); await pg.click("#fav"); await stored(pg, async () => (await COL.all()).filter(x => x.fav).length === 1); await shot(pg, "favorite"); await pg.click("#closeRes");
      await pg.waitForSelector("#col.on"); assert.equal(await pg.locator(".item .mark").count(), 1); await shot(pg, "collection-sorted"); await view(pg, "Favorites"); assert.deepEqual(await titles(pg), ["Quartz"]);
      await reopen(pg); assert.equal(await pg.inputValue("#colSort"), "place"); assert.deepEqual(await titles(pg), ["Pyrite", "Quartz", "Azurite"]);
      await pg.click(".item:has-text('Quartz')"); await pg.click("#fav"); await stored(pg, async () => !(await COL.all()).some(x => x.fav)); assert.deepEqual(pg.errors, []);
    }],
    ["the collection's controls fit a small phone", async () => {
      const pg = await open({ size: { width: 360, height: 560 } }); await pg.evaluate(async o => { await colReady; S.items = Array.from({ length: 1234 }, (_, i) => ({ ...o, id: "x" + i, fav: i < 200 })); }, legacy(1));
      await pg.click("#openCol"); await shot(pg, "collection-360");
      assert.ok(await pg.evaluate(() => col.scrollWidth <= innerWidth && colQ.clientWidth > 120 && [...document.querySelectorAll("#colKind button")].every(b => b.scrollWidth <= b.clientWidth)));
    }],
    ["the catalog marks the types you have", async () => {
      const pg = await open({ size: { width: 360, height: 560 } }), mk = (n, x) => ({ ...legacy(n), ...x });
      await pg.evaluate(async o => { await colReady; for (const r of o) await keep(r); }, [mk(1, {}), mk(2, {}), mk(3, { truth: "rock.obsidian" }), mk(4, { truth: "other", other: "Quartz thing" }), mk(5, { status: "unknown", candidates: [{ taxon: "min.gypsum", p: .3 }] })]);
      await pg.click("#openCat"); await pg.waitForSelector("#cat.on"); assert.equal(await pg.locator("#catGrid .mark").count(), 2); assert.equal(await text(pg, "#catHave"), "Have it 2");
      await pg.click("#catHave"); assert.deepEqual(await pg.$$eval("#catGrid .t", t => t.map(x => x.textContent)), ["Obsidian", "Pyrite"]); await shot(pg, "have-360"); assert.ok(await pg.evaluate(() => cat.scrollWidth <= innerWidth));
      await pg.click("#catGrid .tile:has-text('Pyrite')"); assert.ok(await pg.isVisible("#typeSheet .chip:text-is('Have it')")); await pg.click("#closeType"); await pg.click("#catHave"); assert.ok(await pg.locator("#catGrid .tile").count() > 200); assert.deepEqual(pg.errors, []);
    }],
    ["a find is shared as one picture, with the place only when asked for", async () => {
      const pg = await open({ size: { width: 360, height: 560 }, init: () => {
        window.__text = []; const real = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__text.push(t); return real.call(this, t, ...a); };
        navigator.canShare = () => true; navigator.share = async d => { if (!navigator.userActivation.isActive) throw new Error("no tap"); window.__shared = d.files[0]; if (!window.__ok) throw new DOMException("", "AbortError"); }; } });
      const drawn = async fn => { await pg.evaluate(() => { window.__text = []; }); await fn(); await pg.waitForFunction(() => isOn("give") && !giveGo.disabled && giveImg.complete && giveImg.naturalWidth); return (await pg.evaluate(() => window.__text)).join("|"); };
      await query(pg, 1); await photo(pg); let t = await drawn(() => pg.click("#share")); assert.ok(t.includes(await text(pg, "#sheet h1")) && t.includes("Likely")); assert.equal(await pg.isVisible("#givePlace"), false); await pg.click("#closeGive");
      await pg.click("#save"); await pg.click("#toast button"); await pg.waitForSelector(".find"); for (const [k, v] of Object.entries(FIND)) await field(pg, k).fill(v);
      t = await drawn(() => pg.click("#share")); assert.ok(t.includes("6 × 4 × 3 cm")); for (const x of ["Đurđevac", "€12", "oak"]) assert.ok(!t.includes(x), x);
      t = await drawn(() => pg.click("#placeSw")); assert.ok(t.includes("Đurđevac")); await shot(pg, "share-360"); assert.ok(await pg.evaluate(() => giveRow.getBoundingClientRect().bottom <= innerHeight && document.querySelector("#give .panel").getBoundingClientRect().top >= 0));
      await pg.click("#giveGo"); await pg.waitForFunction(() => window.__shared); assert.equal(await pg.isVisible("#give"), true);  // cancelled: still there
      await pg.evaluate(() => { window.__ok = 1; }); await pg.click("#giveGo"); await pg.waitForSelector("#give", { state: "hidden" }); assert.match(await pg.evaluate(() => window.__shared.name), /^rockid-[a-z-]+\.jpg$/);
      if (shots) fs.writeFileSync(path.join(shots, "card.jpg"), Buffer.from(await pg.evaluate(async () => { const b = new Uint8Array(await window.__shared.arrayBuffer()); let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); }), "base64"));
      assert.deepEqual(pg.errors, []);
    }],
    ["nothing is wider than a small phone", async () => {
      const pg = await open({ size: { width: 360, height: 560 } }); await query(pg, 0); await photo(pg); await shot(pg, "result-360");
      assert.ok(await pg.evaluate(() => document.getElementById("res").scrollWidth <= innerWidth));
      for (const [g, font] of ["min.quartz", "min.calcite", "min.muscovite", "min.labradorite", "rock.granite", "rock.basalt", "rock.pumice", "min.azurite"].flatMap(g => [[g, "own"], [g, "wide"]])) {
        await rank(pg, { [g]: 1 });
        if (font === "wide") await pg.$$eval(".ans button", b => b.forEach(x => { x.style.letterSpacing = ".6px"; }));  // system fonts differ in width
        assert.deepEqual(await pg.$$eval(".test button", b => b.filter(x => x.scrollWidth > x.clientWidth || x.getBoundingClientRect().right > x.closest(".card").getBoundingClientRect().right - 8).map(x => x.textContent)), []);
        assert.ok(await pg.$$eval(".ans", a => a.every(x => x.clientHeight < (x.classList.contains("six") ? 100 : 60))), `answers of ${g} need another line in the ${font} font`);
      }
    }],
  ].filter(([name]) => !only || new RegExp(only).test(name)));
  await browser.close(); site.close(); process.exit(failed ? 1 : 0);
})();
