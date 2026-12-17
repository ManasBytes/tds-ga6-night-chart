// Heuristic extractor: guesses how the chart encodes values. Returns {assignment, values} or null.
export function extractFromText(text) {
  const values = {};
  for (const m of text.matchAll(/["']?\b(D\d{2,3})\b["']?\s*[:=,|>\t ]\s*["']?\$?\s*(-?\d[\d,]*)(?!\.\d)/g))
    values[m[1]] = parseInt(m[2].replace(/,/g, ''), 10);
  let assignment = null;
  const a = text.match(/assignment["'\s:=>-]*([A-Za-z0-9][A-Za-z0-9_-]{3,})/i)
    || text.match(/\b(?:ID|Id|id)\b["'\s:=>-]+([A-Z0-9][A-Z0-9_-]{5,})/);
  if (a) assignment = a[1];
  return Object.keys(values).length >= 3 && assignment ? { assignment, values } : null;
}
