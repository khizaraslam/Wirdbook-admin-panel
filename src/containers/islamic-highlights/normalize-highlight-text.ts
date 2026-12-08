export function normalizeHighlightText(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u0640\u064b-\u065f\u0670]/gu, "")
    .replace(/[\p{P}\p{S}\s]+/gu, " ")
    .trim();
}

function trigrams(text: string) {
  const grams = new Set<string>();
  for (let index = 0; index <= text.length - 3; index++) {
    grams.add(text.slice(index, index + 3));
  }
  return grams;
}

export function highlightTextSimilarity(query: string, message: string) {
  const text = normalizeHighlightText(message);
  if (query && text === query) return 2;
  if (query.length < 3 || text.length < 3) return 0;
  if (text.includes(query) || query.includes(text)) return 1;

  if (query.length < 8) return 0;
  const queryGrams = trigrams(query);
  const textGrams = trigrams(text);
  let shared = 0;
  for (const gram of queryGrams) {
    if (textGrams.has(gram)) shared++;
  }
  const overlap = (2 * shared) / (queryGrams.size + textGrams.size);
  return overlap >= 0.45 ? overlap : 0;
}
