export function normalizeArabic(text: string): string {
  return text.normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ـ/g, "")
    .replace(/[ٱأإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/[^\p{Script=Arabic}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function verseArabicText(text: string, surahNumber: number, ayahNumber: number): string {
  if (surahNumber === 1 || ayahNumber !== 1) return text;
  const words = text.trim().split(/\s+/);
  if (words.length > 4 && normalizeArabic(words.slice(0, 4).join(" ")) === "بسم الله الرحمن الرحيم") {
    return words.slice(4).join(" ");
  }
  return text;
}
