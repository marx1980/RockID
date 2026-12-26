// Second half of field_test_sim.py: plays the answers through the ranking code of the app.
import fs from "node:fs";
import { rerank, nextTest, testsFor } from "../../app/fieldtests.mjs";

const data = JSON.parse(fs.readFileSync(new URL("../../app/data.json", import.meta.url), "utf8"));
const { taxa, cases } = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
let seed = 1;
const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const pick = list => list[Math.floor(random() * list.length)];

function answer(test, truth, wrongShare) {
  const all = test.a.map(a => a.id);
  const can = test.id.startsWith("look:") ? (all.includes(truth) ? [truth] : all) : data.taxa[truth].tests[test.id] || all;
  const wrong = all.filter(a => !can.includes(a));
  return pick(wrong.length && random() < wrongShare ? wrong : can);
}

function run(count, wrongShare) {
  let top1 = 0, top3 = 0, sure = 0, sureRight = 0;
  for (const { t, c } of cases) {
    const p = new Map(c), prior = taxa.map(taxon => ({ taxon, p: p.get(taxon) || 0 })), answers = {};
    let r = rerank(data, prior, answers);
    for (let i = 0; i < count; i++) {
      const tests = testsFor(data, [data.taxa[r[0].taxon].group]), id = nextTest(data, r, answers, tests);
      if (!id) break;
      answers[id] = answer(tests.find(x => x.id === id), t, wrongShare);
      r = rerank(data, prior, answers);
    }
    // At 0.6 the app says "Likely".
    top1 += r[0].taxon === t; top3 += r.slice(0, 3).some(x => x.taxon === t);
    if (r[0].p >= 0.6) { sure++; sureRight += r[0].taxon === t; }
  }
  const pc = (a, b) => (100 * a / b).toFixed(0) + "%";
  return [pc(top1, cases.length), pc(top3, cases.length), pc(sure, cases.length), pc(sureRight, sure)];
}

const rows = [[0, 0]];
for (const w of [0.1, 0.2, 0.3]) for (const n of [1, 2, 3]) rows.push([n, w]);
console.log(`# Field tests: simulated effect on the ranking

${cases.length} reference photos, each ranked without the photos of its own collection. The person does the test the app
suggests and answers as \`field_tests.csv\` expects for the true type, except for the share of wrong answers.
Simulated answers, so this is what the ranking could gain, not a measurement with people.

| tests done | wrong answers | right first | right in top 3 | "Likely" (60% or more) | of those right |
|---|---|---|---|---|---|
${rows.map(([n, w]) => `| ${n} | ${n ? w * 100 + "%" : "—"} | ${run(n, w).join(" | ")} |`).join("\n")}`);
