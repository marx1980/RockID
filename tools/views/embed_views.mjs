// The vectors of photos as the app sees them: the stone alone, looked at again from closer by when it is small.
//   node tools/views/embed_views.mjs <list.json> <out.json> [part/parts]
// The list holds [{id, path}]. services/model/classifier.py `views` reads the result; its file name is the name of the view.
import fs from "node:fs";
import { AutoModel, AutoProcessor, RawImage } from "@huggingface/transformers";
import { MODEL_ID, DTYPE, look } from "../../app/model/core.mjs";

const [list, out, part = "0/1"] = process.argv.slice(2), [k, n] = part.split("/").map(Number);
const photos = JSON.parse(fs.readFileSync(list, "utf8")).filter((_, i) => i % n === k), made = [];
const model = await AutoModel.from_pretrained(MODEL_ID, { dtype: DTYPE }), processor = await AutoProcessor.from_pretrained(MODEL_ID);
for (const { id, path } of photos) {
  const { vector: v } = await look(model, processor, await RawImage.fromBlob(new Blob([fs.readFileSync(path)])));
  made.push({ id, vector: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64") });
}
fs.writeFileSync(out, JSON.stringify(made));
