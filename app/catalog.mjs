// Search of the catalog: every word typed must fit a type. Names come before other names, then class, features (with colours, shine and weight) and formula.
const SPELLING = { gray: "grey", colorless: "colourless", color: "colour", sulphide: "sulfide", sulphate: "sulfate", luster: "lustre" };
const words = s => s.normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/đ/g, "d").split(/[^\p{L}\p{Nd}]+/u).filter(Boolean).map(w => SPELLING[w] || w);
const plain = s => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// How well one typed word fits: 0 is best, Infinity is not at all.
function rank(t, w) {
  const starts = s => words(s).some(x => x.startsWith(w));
  if (words(t.name)[0].startsWith(w)) return 0;
  if (starts(t.name)) return 1;
  if ((t.also || []).some(starts)) return 2;
  if (starts(t.class || "") || starts(t.category)) return 3;
  if ([...t.features, ...(t.colours || []), ...(t.shine || []), ...(t.weight && t.weight.length === 1 ? t.weight : [])].some(starts)) return 4;
  if ((plain(w) && plain(t.makeup || "").startsWith(plain(w))) || starts(t.makeup || "")) return 5;
  return Infinity;
}

/** The types that fit, best first, then by name. `via` is the other name that was meant, when the type's own name does not fit. */
export function search(taxa, query) {
  const q = words(query), out = [];
  for (const [id, t] of Object.entries(taxa)) {
    const r = q.map(w => rank(t, w)), score = Math.max(0, ...r);
    if (score === Infinity) continue;
    const via = r.includes(2) ? t.also.find(a => q.every((w, i) => r[i] < 2 || words(a).some(x => x.startsWith(w)))) : undefined;
    out.push({ id, score, name: t.name, ...(via ? { via } : {}) });
  }
  return out.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name)).map(({ id, via }) => (via ? { id, via } : { id }));
}

/** Whether every word typed starts a word in one of the texts. */
export function matches(texts, query) {
  const have = texts.flatMap(words);
  return words(query).every(w => have.some(x => x.startsWith(w)));
}
