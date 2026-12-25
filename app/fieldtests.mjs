// Field tests: combines the photo's ranking with what the person found out about the stone.
// Each type lists the answers it can give (packages/taxonomy/field_tests.csv). An answer is taken as
// right 9 times out of 10, so one wrong answer lowers a type but never removes it.
export const WRONG = 0.1;
// Share given to types the photo search did not return, so that a test can still bring them up.
// Chosen on reference photos with the photographer held out (services/model/field_test_sim.mjs).
export const FLOOR = 0.003;

// The tests that apply: the general ones, then the look check of each given confusion group.
export function testsFor(data, groups = []) {
  const looks = groups.filter(g => data.followups[g]).map(g => ({
    id: "look:" + g, q: data.followups[g].q, a: data.followups[g].a.map(a => ({ id: a.taxon, label: a.label })),
  }));
  return [...data.tests, ...looks];
}

function expected(data, test, taxon) {
  if (test.id.startsWith("look:")) return test.a.some(a => a.id === taxon) ? [taxon] : null;
  const t = data.taxa[taxon];
  return (t && t.tests && t.tests[test.id]) || null;
}

// P(answer | taxon). A type without data for the test is neither helped nor hurt.
export function likelihood(data, test, answer, taxon) {
  const can = expected(data, test, taxon), n = test.a.length;
  if (!can || can.length === n) return 1 / n;
  return can.includes(answer) ? (1 - WRONG) / can.length : WRONG / (n - can.length);
}

const groupOf = id => id.slice(5);
function answered(data, answers) {
  const tests = testsFor(data, Object.keys(answers).filter(id => id.startsWith("look:")).map(groupOf));
  return tests.filter(t => t.a.some(a => a.id === answers[t.id]));
}

// prior: [{taxon, p}] for every type the model knows. Returns the same list, re-ranked.
export function rerank(data, prior, answers) {
  const done = answered(data, answers);
  if (!done.length) return [...prior].sort((a, b) => b.p - a.p);
  const raw = prior.map(c => done.reduce((w, t) => w * likelihood(data, t, answers[t.id], c.taxon), c.p + FLOOR));
  const total = raw.reduce((a, b) => a + b, 0);
  return prior.map((c, i) => ({ taxon: c.taxon, p: raw[i] / total })).sort((a, b) => b.p - a.p);
}

// Answered tests that this type does not normally give.
export function conflicts(data, taxon, answers) {
  return answered(data, answers).filter(t => { const can = expected(data, t, taxon); return can && !can.includes(answers[t.id]); });
}

/** The tests that tell two types apart: no answer fits both. `can` holds the answers of each. Looking comes before tools. */
export function apart(data, a, b) {
  const group = data.taxa[a] && data.taxa[a].group, same = group && data.taxa[b] && data.taxa[b].group === group;
  return testsFor(data, same ? [group] : []).map(t => ({ ...t, can: [expected(data, t, a), expected(data, t, b)] }))
    .filter(t => t.can[0] && t.can[1] && !t.can[0].some(x => t.can[1].includes(x)))
    .sort((x, y) => y.id.startsWith("look:") - x.id.startsWith("look:"));
}

const entropy = ps => -ps.reduce((s, p) => s + (p > 0 ? p * Math.log2(p) : 0), 0);

// The open test that is expected to settle the most, or null when none would settle much.
export function nextTest(data, ranked, answers, tests, minBits = 0.15) {
  const h = entropy(ranked.map(c => c.p));
  let best = null, most = minBits;
  for (const t of tests) {
    if (answers[t.id]) continue;
    let left = 0;
    for (const a of t.a) {
      const joint = ranked.map(c => c.p * likelihood(data, t, a.id, c.taxon)), pa = joint.reduce((x, y) => x + y, 0);
      if (pa > 0) left += pa * entropy(joint.map(j => j / pa));
    }
    if (h - left > most) { most = h - left; best = t.id; }
  }
  return best;
}
