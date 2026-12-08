export function normalizeHighlightText(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u0640\u064b-\u065f\u0670]/gu, "")
    .replace(/[\p{P}\p{S}\s]+/gu, " ")
    .trim();
}
