"""Finding the stone in a photo: only its patches count, and a small one is looked at again from closer by."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

CORE = (Path(__file__).resolve().parents[1] / "app/model/core.mjs").as_uri()
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
# A stand-in for the image model: 16 x 16 patches after the class token, each [ground, stone, a little of its own].
# `scene(x, y)` says for a point of the photo, both from 0 to 1, whether the stone is there.
SETUP = f"""import * as core from "{CORE}"; import assert from "node:assert/strict";
const G = 16, D = 4, hidden = at => {{
  const d = new Float32Array((1 + G * G) * D); d[0] = 1;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {{ const s = at(x, y); d.set([s ? .1 : 1, s ? 1 : .1, .05 * Math.sin(x * 7 + y), .05 * Math.cos(y * 5 + x)], (1 + y * G + x) * D); }}
  return {{ data: d, dims: [1, 1 + G * G, D] }};
}};
const mask = at => {{ const h = hidden(at); return core.stoneMask(h.data, h.dims); }}, cells = on => on.reduce((a, b) => a + b, 0);
"""


def _run(tmp_path, body: str):
    (tmp_path / "t.mjs").write_text(SETUP + body)
    r = subprocess.run(["node", str(tmp_path / "t.mjs")], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr


def test_the_stone_is_found(tmp_path):
    _run(tmp_path, """
const block = (x, y) => x >= 5 && x < 11 && y >= 4 && y < 9;
const on = mask(block);
for (let i = 0; i < G * G; i++) assert.equal(!!on[i], block(i % G, i / G | 0), "patch " + i);
// a pale spot in the stone belongs to it, a second stone at the side does not
assert.equal(cells(mask((x, y) => block(x, y) && !(x === 7 && y === 6))), 30);
assert.equal(cells(mask((x, y) => block(x, y) || (x > 12 && x < 15 && y > 12 && y < 15))), 30);
// nothing stands out
assert.equal(mask(() => false), null);
assert.equal(mask(() => true), null);
""")


def test_only_the_stone_counts(tmp_path):
    _run(tmp_path, """
const { data, dims } = hidden((x, y) => x >= 5 && x < 11 && y >= 4 && y < 9), on = core.stoneMask(data, dims);
const all = core.vectorFromHidden(data, dims), stone = core.vectorFromHidden(data, dims, on);
assert.ok(all[D] > .6 && stone[D] < .1 && stone[D + 1] > .69, [...stone].join());  // ground, then stone
assert.deepEqual([...stone.slice(0, D)], [...all.slice(0, D)]);  // the class token stays
assert.deepEqual(core.vectorFromHidden(data, dims, new Uint8Array(G * G).fill(1)), all);
// colours: a green stone on a busy red and white ground
const w = 128, px = new Uint8Array(w * w * 3);
for (let i = 0; i < w * w; i++) { const x = i % w, y = i / w | 0, s = x >= 40 && x < 88 && y >= 40 && y < 88; px.set(s ? [40, 130, 60] : (x >> 3) + (y >> 3) & 1 ? [200, 40, 30] : [245, 245, 245], i * 3); }
const at = mask((x, y) => x >= 5 && x < 11 && y >= 5 && y < 11), green = m => core.percent(core.stoneColours({ data: px, width: w, height: w, channels: 3 }, m))[8];
assert.equal(core.COLOURS[8], "green"); assert.ok(green(at) > 85 && green(null) < 60, green(at) + " " + green(null));
""")


def test_a_small_stone_is_looked_at_from_closer_by(tmp_path):
    _run(tmp_path, """
// A photo of 1000 x 800 with a stone of 200 x 200 around (560, 380). The model sees the middle 700 x 700.
const shot = (x0, y0, w, h) => ({ x0, y0, width: w, height: h, channels: 3, data: new Uint8Array(w * h * 3).fill(120), crop: async ([a, b, c, d]) => { crops.push([a, b, c, d]); return shot(x0 + a, y0 + b, c - a + 1, d - b + 1); } });
const crops = [], seen = [], model = async im => {
  const s = Math.min(im.width, im.height) * 224 / 256, ox = im.x0 + (im.width - s) / 2, oy = im.y0 + (im.height - s) / 2; seen.push(im.width);
  const h = hidden((x, y) => Math.abs(ox + (x + .5) * s / G - 560) < 100 && Math.abs(oy + (y + .5) * s / G - 380) < 100); return { last_hidden_state: h };
};
const r = await core.look(model, async im => im, shot(0, 0, 1000, 800));
assert.equal(seen.length, 2); const [a, b, c, d] = crops[0];
assert.ok(a <= 460 && b <= 280 && c >= 659 && d >= 479 && c - a < 340 && c - a === d - b, crops[0].join());
assert.ok(r.box && r.vector.length === 2 * D && r.vector[D + 1] > .69);
// one that fills the photo is looked at once
crops.length = seen.length = 0; const big = await core.look(model, async im => im, shot(440, 260, 240, 240));
assert.deepEqual([seen.length, crops.length, big.box], [1, 0, null]);
// the closer look stays inside the photo
const corner = new Uint8Array(G * G); for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) corner[y * G + x] = 1;
for (const [w, h] of [[800, 800], [1600, 800], [300, 900]]) { const q = core.stoneBox(corner, w, h); assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.size <= w && q.y + q.size <= h && q.size > 0); }
""")
