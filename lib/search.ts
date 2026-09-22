import path from "path";
import embed from "./embeddings";
import { normalizeArabic, verseArabicText } from "./quran-text";

type Verse = {
  surahNumber: number;
  ayahNumber: number;
  surahName?: string;
  translation: string;
  embedding: number[];
};

type SearchMode = "auto" | "transliteration" | "description" | "english";

type TransliterationVerse = {
  surahNumber: number;
  ayahNumber: number;
  text: string;
};

type ArabicVerse = TransliterationVerse;

export class QueryTooBroadError extends Error {}

let embeddingsCache: Verse[] | null = null;
let transliterationCache: TransliterationVerse[] | null = null;
let arabicCache: ArabicVerse[] | null = null;

export async function loadEmbeddings(): Promise<Verse[]> {
  if (embeddingsCache) return embeddingsCache;

  try {
    const fs = await import("fs");
    const file = path.join(process.cwd(), "data", "embeddings.json");
    if (!fs.existsSync(file)) {
      throw new Error("Missing data/embeddings.json — precompute embeddings first.");
    }

    const raw = fs.readFileSync(file, "utf8");
    embeddingsCache = JSON.parse(raw) as Verse[];
    return embeddingsCache;
  } catch (err) {
    throw new Error(`Failed to load embeddings: ${err}`);
  }
}

function cosineSimilarity(a: number[], b: number[]) {
  const dot = a.reduce((sum, v, i) => sum + v * b[i], 0);
  const magA = Math.sqrt(a.reduce((sum, v) => sum + v * v, 0));
  const magB = Math.sqrt(b.reduce((sum, v) => sum + v * v, 0));
  if (magA === 0 || magB === 0) return 0;
  return dot / (magA * magB);
}

function isOpeningLetters(verse: Verse): boolean {
  if (verse.ayahNumber !== 1) return false;
  const letters = new Set(["alif", "ayn", "ha", "kaf", "lam", "meem", "nun", "qaf", "ra", "sad", "seen", "ta", "ya"]);
  const words = verse.translation.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.length > 0 && words.length <= 5 && words.every((word) => letters.has(word));
}

function consonants(text: string): string[] {
  return (text.normalize("NFD").toLowerCase().replace(/['’ʻ]/g, "").match(/[a-z]+/g) ?? [])
    .map((word) => word.replace(/ai/g, "ay").replace(/au/g, "aw").replace(/[aeiou]/g, ""))
    .filter(Boolean);
}

async function loadTransliteration(): Promise<TransliterationVerse[]> {
  if (transliterationCache) return transliterationCache;
  const fs = await import("fs");
  const file = path.join(process.cwd(), "data", "transliteration-source.json");
  const source = JSON.parse(fs.readFileSync(file, "utf8"));
  transliterationCache = source.data.surahs.flatMap(
    (surah: { number: number; ayahs: { numberInSurah: number; text: string }[] }) =>
      surah.ayahs.map((ayah) => ({
        surahNumber: surah.number,
        ayahNumber: ayah.numberInSurah,
        text: ayah.text,
      }))
  );
  return transliterationCache!;
}

async function loadArabic(): Promise<ArabicVerse[]> {
  if (arabicCache) return arabicCache;
  const fs = await import("fs");
  const file = path.join(process.cwd(), "data", "arabic-simple-source.json");
  const source = JSON.parse(fs.readFileSync(file, "utf8"));
  arabicCache = source.data.surahs.flatMap(
    (surah: { number: number; ayahs: { numberInSurah: number; text: string }[] }) =>
      surah.ayahs.map((ayah) => ({
        surahNumber: surah.number,
        ayahNumber: ayah.numberInSurah,
        text: verseArabicText(ayah.text, surah.number, ayah.numberInSurah),
      }))
  );
  return arabicCache!;
}

async function searchArabic(query: string, verses: Verse[], topK: number) {
  const phrase = normalizeArabic(query);
  if (!phrase) return [];
  const requested = phrase.split(" ");
  const verseByRef = new Map(verses.map((verse) => [`${verse.surahNumber}:${verse.ayahNumber}`, verse]));
  const matches: Verse[] = [];

  for (const entry of await loadArabic()) {
    const words = normalizeArabic(entry.text).split(" ");
    const found = words.some((_, start) => {
      if (start + requested.length > words.length) return false;
      if (requested.length === 1) return words[start] === requested[0];
      return requested.every((word, index) => {
        const candidate = words[start + index];
        if (index === 0) return word.length >= 2 && candidate.endsWith(word);
        if (index === requested.length - 1) return word.length >= 2 && candidate.startsWith(word);
        return candidate === word;
      });
    });
    if (found) {
      const verse = verseByRef.get(`${entry.surahNumber}:${entry.ayahNumber}`);
      if (verse) matches.push(verse);
    }
  }

  if (matches.length > 20) {
    throw new QueryTooBroadError("That Arabic phrase appears in many verses. Add more words to narrow the search.");
  }

  return matches.slice(0, topK).map((verse) => ({
    surahNumber: verse.surahNumber,
    ayahNumber: verse.ayahNumber,
    surahName: verse.surahName,
    translation: verse.translation,
    matchType: "arabic" as const,
  }));
}

async function searchTransliteration(query: string, verses: Verse[], topK: number) {
  const requested = consonants(query);
  if (requested.length < 2 || requested.join("").length < 6) return [];

  const verseByRef = new Map(verses.map((verse) => [`${verse.surahNumber}:${verse.ayahNumber}`, verse]));
  const transliterations = await loadTransliteration();
  const matches: Verse[] = [];

  for (const entry of transliterations) {
    const words = consonants(entry.text);
    for (let start = 0; start <= words.length - requested.length; start++) {
      if (requested.every((word, index) => word === words[start + index])) {
        const verse = verseByRef.get(`${entry.surahNumber}:${entry.ayahNumber}`);
        if (verse) matches.push(verse);
        break;
      }
    }
    if (matches.length >= topK) break;
  }

  return matches.map((verse) => ({
    surahNumber: verse.surahNumber,
    ayahNumber: verse.ayahNumber,
    surahName: verse.surahName,
    translation: verse.translation,
    matchType: "transliteration" as const,
  }));
}

export async function search(query: string, topK = 3, mode: SearchMode = "auto") {
  const verses = await loadEmbeddings();

  if (/\p{Script=Arabic}/u.test(query)) {
    return searchArabic(query, verses, topK);
  }

  if (mode === "auto" || mode === "transliteration") {
    const matches = await searchTransliteration(query, verses, topK);
    if (matches.length || mode === "transliteration") return matches;
  }

  const qVec = await embed(query);

  const genericWords = new Set(["about", "and", "are", "for", "from", "into", "the", "this", "verse", "what", "when", "where", "with"]);
  const queryWords = Array.from(query.toLowerCase().match(/[a-z]+/g) ?? [])
    .filter((word) => word.length >= 4 && !genericWords.has(word));

  const scored = verses.filter((verse) => !isOpeningLetters(verse)).map((v) => ({
    verse: v,
    score: cosineSimilarity(qVec, v.embedding) +
      (queryWords.length
        ? 0.1 * queryWords.filter((word) => v.translation.toLowerCase().includes(word)).length / queryWords.length
        : 0),
  }));

  scored.sort((a, b) => b.score - a.score);

  const bestScore = scored[0]?.score ?? 0;
  return scored.filter((item) => item.score >= 0.52 && item.score >= bestScore - 0.06)
    .slice(0, topK).map((s) => ({
    surahNumber: s.verse.surahNumber,
    ayahNumber: s.verse.ayahNumber,
    surahName: s.verse.surahName,
    translation: s.verse.translation,
    score: s.score,
    matchType: "semantic" as const,
  }));
}

export default search;
