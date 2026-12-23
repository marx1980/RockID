// Drives the review page against a stand-in for GitHub: node tests/browser/review_page.cjs <folder with index.html>
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve, launch, checks } = require("./common.cjs");

const cand = (i, t = "min.quartz") => ({ id: "commons:" + i, t, ti: "File:Photo " + i, u: "https://x/" + i, m: "img.png?" + i, a: "A", l: "CC0", sp: "s" + i, sc: "low", pu: "allowed_train", ot: "" });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-"));
  fs.copyFileSync(path.join(process.argv[2], "index.html"), path.join(dir, "index.html"));
  fs.writeFileSync(path.join(dir, "candidates.json"), JSON.stringify([1, 2, 3, 4].map(i => cand(i))));
  fs.writeFileSync(path.join(dir, "taxa.json"), JSON.stringify({ "min.quartz": { n: "Quartz", c: "MINERAL" } }));
  fs.writeFileSync(path.join(dir, "img.png"), PNG);  // no request interception here: it would switch the browser cache off
  const site = await serve(dir), browser = await launch();

  // GitHub: contents API with sha check, content left out above 1 MB, answers reusable for 60 s.
  const github = data => ({ data, sha: 1, puts: [], delay: 0 });
  const open = async gh => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true }), pg = await ctx.newPage();
    pg.setDefaultTimeout(8000);
    const srv = require("http").createServer((q, r) => {
      const H = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "cache-control": "private, max-age=60", "content-type": "application/json" };
      if (q.method === "OPTIONS") { r.writeHead(204, H); return r.end(); }
      const text = JSON.stringify(gh.data), b64 = Buffer.from(text).toString("base64"), send = (c, o) => { r.writeHead(c, H); r.end(JSON.stringify(o)); };
      if (q.url.includes("/git/blobs/")) return send(200, { content: b64, encoding: "base64" });
      if (q.method === "GET") return send(200, text.length > 1048576 ? { content: "", encoding: "none", size: text.length, sha: "v" + gh.sha } : { content: b64, encoding: "base64", size: text.length, sha: "v" + gh.sha });
      let body = ""; q.on("data", d => body += d).on("end", () => setTimeout(() => {
        const p = JSON.parse(body); if (p.sha !== "v" + gh.sha) return send(409, {});
        gh.raw = Buffer.from(p.content, "base64").toString(); gh.data = JSON.parse(gh.raw); gh.sha++; gh.puts.push(p); send(200, {});
      }, gh.delay));
    });
    await new Promise(ok => srv.listen(0, "127.0.0.1", ok)); srv.unref();
    await pg.addInitScript(port => { const f = window.fetch; window.fetch = (u, o) => f(String(u).replace("https://api.github.com", "http://127.0.0.1:" + port), o); }, srv.address().port);
    await pg.goto(site.url); await pg.waitForSelector("#img[src]");
    return pg;
  };
  const token = async pg => { await pg.click("#gear"); await pg.fill("#token", "t"); await pg.click("#saveTok"); };
  const status = (pg, s) => pg.waitForFunction(s => document.getElementById("status").textContent === s, s, { timeout: 12000 });

  const failed = await checks([
    ["decisions file above 1 MB keeps every earlier decision", async () => {
      const big = Object.fromEntries(Array.from({ length: 30000 }, (_, i) => ["commons:9" + String(i).padStart(8, "0"), "approve_reference"]));
      const gh = github(big), pg = await open(gh); await pg.click("#d-rej"); await token(pg); await status(pg, "Synced");
      assert.equal(Object.keys(gh.data).length, 30001);
    }],
    ["two saves within a minute both arrive", async () => {
      const gh = github({}), pg = await open(gh); await pg.click("#d-rej"); await token(pg); await status(pg, "Synced");
      await pg.click("#d-ref"); await status(pg, "1 unsynced"); await status(pg, "Synced");
      assert.deepEqual(gh.data, { "commons:1": "reject", "commons:2": "approve_reference" });
      assert.equal(gh.raw, '{\n"commons:1": "reject",\n"commons:2": "approve_reference"\n}\n');
    }],
    ["a decision made while a save is running is saved too", async () => {
      const gh = github({}); gh.delay = 5000; const pg = await open(gh); await pg.click("#d-rej"); await token(pg);
      await pg.waitForTimeout(400); await pg.click("#d-ref"); gh.delay = 5000;
      for (let i = 0; i < 60 && gh.puts.length < 2; i++) await pg.waitForTimeout(300);
      assert.equal(gh.puts.length, 2); assert.equal(gh.data["commons:2"], "approve_reference");
    }],
    ["photos held out for testing are not shown and stay held out", async () => {
      const gh = github({ "commons:1": "reserve" }), pg = await open(gh);
      assert.equal(await pg.textContent("#meta dd"), "Photo 2"); assert.ok((await pg.textContent("#taxon option")).endsWith("0/3"));
      gh.data["commons:2"] = "reserve"; await pg.click("#d-rej"); await token(pg); await status(pg, "Synced");
      assert.equal(gh.data["commons:2"], "reserve");
    }],
    ["a decision taken back elsewhere is open again here", async () => {
      const gh = github({ "commons:1": "reject", "commons:2": "reject" }), pg = await open(gh); assert.equal(await pg.textContent("#meta dd"), "Photo 3");
      delete gh.data["commons:1"]; await pg.reload(); await pg.waitForSelector("#img[src]"); assert.equal(await pg.textContent("#meta dd"), "Photo 1");
    }],
    ["keys 1 to 3 do nothing in the grid or on the Done screen", async () => {
      const gh = github({}), pg = await open(gh); await pg.click("#view"); await pg.keyboard.press("1");
      assert.equal(await pg.evaluate(() => Object.keys(S.d).length), 0);
      await pg.click("#view"); for (let i = 0; i < 4; i++) await pg.click("#d-ref");
      await pg.waitForSelector("#empty", { state: "visible" }); await pg.keyboard.press("1");
      assert.equal(await pg.evaluate(() => Object.values(S.d).filter(x => x === "reject").length), 0);
    }],
  ]);
  await browser.close(); site.close(); fs.rmSync(dir, { recursive: true }); process.exit(failed ? 1 : 0);
})();
