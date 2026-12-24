// Shared by the browser checks: a static server and headless Chrome.
const fs = require("fs"), http = require("http"), path = require("path");
const pw = (() => { try { return require("playwright"); } catch { return require("playwright-core"); } })();
const TYPES = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };

exports.serve = (dir, port = 0) => new Promise(ok => {
  const s = http.createServer((q, r) => {
    let f = path.join(dir, decodeURIComponent(q.url.split("?")[0]));
    if (f.endsWith(path.sep)) f += "index.html";
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(r);
  }).listen(port, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => { s.close(); s.closeAllConnections(); } }));
});

exports.launch = () => pw.chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
});

// Runs every check even after a failure, so one run shows the whole picture.
exports.checks = async list => {
  let failed = 0;
  for (const [name, fn] of list) {
    try { await fn(); console.log("ok    " + name); }
    catch (e) { failed++; console.log("FAIL  " + name + "\n      " + String(e.message || e).split("\n")[0] + (process.env.ONLY ? "\n" + e.stack : "")); }
  }
  return failed;
};
