// Backup of the collection as one zip (collection.json and the photos as ordinary image files), reading it back,
// and the collection as a spreadsheet. Photos go through one at a time, so that a large collection fits in a phone's memory.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
function crc32(b) { let c = -1; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
const utf8 = s => new TextEncoder().encode(s);
const fail = (code, message) => Object.assign(new Error(message || code), { code });

/* ---------- zip: written without compression, read with or without ---------- */
export class ZipWriter {
  constructor() {
    this.parts = []; this.dir = []; this.at = 0;
    const d = new Date();
    this.stamp = ((d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate()) * 65536 + (d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1);
  }
  add(name, data) {
    const b = typeof data === "string" ? utf8(data) : data, n = utf8(name), head = new DataView(new ArrayBuffer(26)), entry = new DataView(new ArrayBuffer(46));
    if (this.dir.length >= 65534 || this.at + b.length > 4e9) throw fail("too_large");  // the plain zip format ends there
    head.setUint16(0, 20, true); head.setUint16(2, 0x800, true);  // version, names are UTF-8
    head.setUint32(6, this.stamp, true); head.setUint32(10, crc32(b), true); head.setUint32(14, b.length, true); head.setUint32(18, b.length, true); head.setUint16(22, n.length, true);
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint32(42, this.at, true);
    new Uint8Array(entry.buffer).set(new Uint8Array(head.buffer), 6);
    this.parts.push(new Blob([Uint8Array.of(0x50, 0x4b, 3, 4), head, n, b])); this.dir.push(entry, n);
    this.at += 30 + n.length + b.length;
  }
  blob(type) {
    const dir = new Blob(this.dir), end = new DataView(new ArrayBuffer(22)), n = this.dir.length / 2;
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, n, true); end.setUint16(10, n, true); end.setUint32(12, dir.size, true); end.setUint32(16, this.at, true);
    return new Blob([...this.parts, dir, end], { type });
  }
}

const view = async blob => new DataView(await blob.arrayBuffer());
export async function openZip(file) {
  const tail = await view(file.slice(Math.max(0, file.size - 65557)));
  let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw fail("not_backup");
  const from = tail.getUint32(e + 16, true), dir = await view(file.slice(from, from + tail.getUint32(e + 12, true))), files = new Map();
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
    const n = dir.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, n));
    files.set(name, { method: dir.getUint16(p + 10, true), crc: dir.getUint32(p + 16, true), size: dir.getUint32(p + 20, true), at: dir.getUint32(p + 42, true) });
    p += 46 + n + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  return {
    names: [...files.keys()],
    async read(name) {
      const f = files.get(name); if (!f) throw fail("damaged", "missing " + name);
      try {
        const h = await view(file.slice(f.at, f.at + 30)), start = f.at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
        let data = file.slice(start, start + f.size);
        if (f.method) data = new Response(data.stream().pipeThrough(new DecompressionStream("deflate-raw")));  // zipped again by another program
        const b = new Uint8Array(await data.arrayBuffer());
        if (crc32(b) !== f.crc) throw fail("damaged", "changed " + name);
        return b;
      } catch (e) { throw e.code === "damaged" ? e : fail("damaged", name + ": " + e); }
    },
  };
}

/* ---------- backup ---------- */
const FORMAT = "rockid-backup", VERSION = 1;
const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const slug = s => s.normalize("NFD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "find";
function bytes(url) {  // a photo as the app stores it -> its file
  const m = /^data:image\/(jpeg|png|webp|gif);base64,/.exec(url || ""); if (!m) return null;
  const s = atob(url.slice(m[0].length)), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return { ext: m[1] === "jpeg" ? "jpg" : m[1], b };
}
const dataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });

/** The backup file. `title(item)` names the photo files, `extra(id)` gives a further photo, `step(done, all)` tells how far it is. */
export async function pack({ items, labels, title, extra, step = () => {} }) {
  const zip = new ZipWriter(), out = { app: FORMAT, v: VERSION, at: new Date().toISOString(), items: [], labels: [] }, all = items.length + labels.length;
  const put = (url, name) => { const f = bytes(url); if (!f) return url; const path = `photos/${name}.${f.ext}`; zip.add(path, f.b); return path; };
  for (const [i, it] of items.entries()) {
    const name = `${slug(title(it))}-${i + 1}`, full = it.full && await extra(it.full), rec = { ...it, photo: put(it.photo, full ? "small/" + name : name + "-1") };
    delete rec.full; if (full) rec.full = { id: it.full, photo: put(full.photo, name + "-1") };
    if (it.photos) {
      rec.photos = [];
      for (const id of it.photos) { const p = await extra(id); if (p) rec.photos.push({ id, photo: put(p.photo, `${name}-${rec.photos.length + 2}`) }); }
    }
    out.items.push(rec); step(i + 1, all);
  }
  for (const [i, l] of labels.entries()) { out.labels.push({ ...l, photo: put(l.photo, "label-" + (i + 1)) }); step(items.length + i + 1, all); }
  zip.add("collection.json", JSON.stringify(out));
  return zip.blob("application/zip");
}

const text = s => typeof s === "string" && s !== "";
const isFind = r => r && text(r.id) && !isNaN(Date.parse(r.at)) && text(r.photo) && Array.isArray(r.candidates) && r.candidates.every(c => c && text(c.taxon))
  && (!r.candidates.length || !!r.candidates[r.sel]) && (!r.photos || (Array.isArray(r.photos) && r.photos.every(p => p && text(p.id) && text(p.photo))))
  && (!r.full || (text(r.full.id) && text(r.full.photo)))
  && (!r.find || !r.find.gps || (Array.isArray(r.find.gps) && r.find.gps.length === 2 && r.find.gps.every(Number.isFinite)));

/** What a backup file holds. Photos are still paths in it; `photo(path)` reads one. */
export async function unpack(file) {
  const zip = await openZip(file), name = zip.names.find(n => /(^|\/)collection\.json$/.test(n)); if (!name) throw fail("not_backup");
  const root = name.slice(0, -"collection.json".length);  // a folder, when the file was unpacked and zipped again
  let d; const raw = await zip.read(name);
  try { d = JSON.parse(new TextDecoder().decode(raw)); } catch { throw fail("not_backup"); }
  if (!d || d.app !== FORMAT) throw fail("not_backup");
  if (d.v > VERSION) throw fail("newer");
  if (!Array.isArray(d.items) || !d.items.every(isFind) || !Array.isArray(d.labels) || !d.labels.every(l => l && text(l.id) && text(l.photo))) throw fail("damaged");
  return {
    at: d.at, items: d.items, labels: d.labels,
    async photo(path) {
      if (path.startsWith("data:")) return path;
      const type = MIME[path.split(".").pop()]; if (!type) throw fail("damaged", path);
      return dataUrl(new Blob([await zip.read(root + path)], { type }));
    },
  };
}

/* ---------- spreadsheet (xlsx, so that dates, commas and letters read the same in every language setting) ---------- */
const xml = s => String(s).replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = "http://schemas.openxmlformats.org/", MAIN = `xmlns="${NS}spreadsheetml/2006/main"`;

/** columns: [title, width]; a cell is text, a number, { day: "2026-08-03" } or empty. */
export function sheet(name, columns, rows) {
  const cell = (v, c, r, head) => {
    const ref = String.fromCharCode(65 + c) + r;
    if (v && v.day) { const n = Date.parse(v.day + "T00:00Z") / 864e5 + 25569; if (n > 60) return `<c r="${ref}" s="2"><v>${n}</v></c>`; v = v.day; }
    if (typeof v === "number") return `<c r="${ref}" s="3"><v>${v}</v></c>`;
    return v ? `<c r="${ref}" s="${head ? 1 : 3}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>` : "";
  };
  const line = (cells, r, head) => `<row r="${r}">${cells.map((v, c) => cell(v, c, r, head)).join("")}</row>`;
  const zip = new ZipWriter(), type = "application/vnd.openxmlformats-officedocument.spreadsheetml.", rel = NS + "officeDocument/2006/relationships";
  zip.add("[Content_Types].xml", `${HEAD}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}styles+xml"/></Types>`);
  zip.add("_rels/.rels", `${HEAD}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.add("xl/workbook.xml", `${HEAD}<workbook ${MAIN} xmlns:r="${rel}"><sheets><sheet name="${xml(name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.add("xl/_rels/workbook.xml.rels", `${HEAD}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`);
  zip.add("xl/styles.xml", `${HEAD}<styleSheet ${MAIN}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>${[14, 0].map(f => `<xf numFmtId="${f}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>`).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  zip.add("xl/worksheets/sheet1.xml", `${HEAD}<worksheet ${MAIN}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns.map(([, w], i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${line(columns.map(c => c[0]), 1, true)}${rows.map((r, i) => line(r, i + 2)).join("")}</sheetData></worksheet>`);
  return zip.blob("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
