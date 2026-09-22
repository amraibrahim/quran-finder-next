"use client";

import { useState, useRef } from "react";
import { verseArabicText } from "../lib/quran-text";

// ─── Types ────────────────────────────────────────────────────────────────────

interface VerseMatch {
  surahNumber: number;
  ayahNumber: number;
  matchType: "transliteration" | "semantic" | "quote" | "arabic";
  confidence: "high" | "medium" | "low";
}

interface Verse extends VerseMatch {
  surahName: string;
  surahNameEnglish: string;
  arabicText: string;
  translation: string;
}

type Mode = "auto" | "transliteration" | "description" | "english";

// ─── Constants ────────────────────────────────────────────────────────────────

const MODES: { id: Mode; label: string }[] = [
  { id: "auto", label: "Auto-detect" },
  { id: "transliteration", label: "Transliteration" },
  { id: "description", label: "Meaning" },
  { id: "english", label: "English Quote" },
];

const EXAMPLES: Record<Mode, string[]> = {
  auto: ["allahu nurus samawati wal ard", "verse about patience in hardship", "Allah is the light"],
  transliteration: ["allahu nurus samawati wal ard", "inna lillahi wa inna ilayhi rajiun"],
  description: ["verse about patience in hardship", "do not despair of God\'s mercy"],
  english: ["Allah is the light of the heavens", "Indeed with hardship comes ease"],
};

// ─── API helpers ──────────────────────────────────────────────────────────────

async function identifyVerses(query: string, mode: Mode): Promise<VerseMatch[]> {
  const res = await fetch("/api/identify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, mode }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Identify API failed");
  return data as VerseMatch[];
}

async function fetchVerse(surahNumber: number, ayahNumber: number): Promise<Omit<Verse, "matchType" | "confidence">> {
  const [arRes, enRes] = await Promise.all([
    fetch(`https://api.alquran.cloud/v1/ayah/${surahNumber}:${ayahNumber}/ar.uthmani`),
    fetch(`https://api.alquran.cloud/v1/ayah/${surahNumber}:${ayahNumber}/en.sahih`),
  ]);
  const [arData, enData] = await Promise.all([arRes.json(), enRes.json()]);
  if (arData.code !== 200) throw new Error("Verse not found");
  return {
    surahNumber,
    ayahNumber,
    surahName: arData.data.surah.englishName as string,
    surahNameEnglish: arData.data.surah.englishNameTranslation as string,
    arabicText: verseArabicText(arData.data.text as string, surahNumber, ayahNumber),
    translation: enData.data.text as string,
  };
}

async function searchQuran(query: string, mode: Mode): Promise<Verse[]> {
  const res = await fetch("/api/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, mode }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Search failed");

  // `lib/search` returns items with surahNumber, ayahNumber, surahName, translation, score
  // We need to fetch the Arabic text for each match from the public API.
  const verses = await Promise.all(
    data.map(async (item: any) => {
      try {
        const arRes = await fetch(`https://api.alquran.cloud/v1/ayah/${item.surahNumber}:${item.ayahNumber}/ar.uthmani`);
        const arData = await arRes.json();
        return {
          surahNumber: item.surahNumber,
          ayahNumber: item.ayahNumber,
          surahName: item.surahName ?? arData.data.surah.englishName,
          surahNameEnglish: arData.data.surah.englishNameTranslation ?? "",
          arabicText: verseArabicText(arData.data.text ?? "", item.surahNumber, item.ayahNumber),
          translation: item.translation ?? "",
          matchType: item.matchType === "transliteration" || item.matchType === "arabic" ? item.matchType : "semantic",
          confidence: item.matchType === "transliteration" || item.matchType === "arabic" ? "high" : "low",
        } as Verse;
      } catch {
        return null;
      }
    })
  );

  return verses.filter((v): v is Verse => v !== null);
}

// ─── Icons ────────────────────────────────────────────────────────────────────

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="14" height="14" x="8" y="8" rx="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
    </svg>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function QuranFinder() {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("auto");
  const [results, setResults] = useState<Verse[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const corpusRef = useRef<any[] | null>(null);
  const [corpusReady, setCorpusReady] = useState(false);
  const [corpusLoading, setCorpusLoading] = useState(false);
  const [corpusProgress, setCorpusProgress] = useState<{ pct: number; label: string } | null>(null);

  const search = async () => {
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setResults(null);
    try {
      // If corpus ready, run client-side vector search (fast, avoids server dependency)
      if (corpusReady && corpusRef.current) {
        const qvecs = await hfEmbed([query.trim()]);
        const qvec = qvecs[0];
        if (!corpusRef.current) {
          throw new Error("Quran corpus is not available yet.");
        }
        const scored = corpusRef.current.map((v: any) => ({ v, score: cosineSimilarity(qvec, v.vector) }));
        scored.sort((a: any, b: any) => b.score - a.score);
        const top: Verse[] = scored.slice(0, 5).map((s: any): Verse => ({
          surahNumber: s.v.surahNumber,
          ayahNumber: s.v.ayahNumber,
          surahName: s.v.surahName,
          surahNameEnglish: s.v.surahNameEnglish,
          arabicText: s.v.arabicText,
          translation: s.v.translation,
          matchType: "semantic",
          confidence: s.score > 0.8 ? "high" : s.score > 0.6 ? "medium" : "low",
        }));
        setResults(top);
      } else {
        // try server-side search first
        try {
          setResults(await searchQuran(query.trim(), mode));
        } catch (err: any) {
          // if server-side embeddings missing, build corpus client-side and retry
          if ((err?.message ?? "").toLowerCase().includes("missing data/embeddings.json")) {
            await buildCorpus((pct, label) => setCorpusProgress({ pct, label }));
            if (!corpusRef.current) {
              throw new Error("Quran corpus could not be prepared.");
            }
            const qvecs = await hfEmbed([query.trim()]);
            const qvec = qvecs[0];
            const scored = corpusRef.current.map((v: any) => ({ v, score: cosineSimilarity(qvec, v.vector) }));
            scored.sort((a: any, b: any) => b.score - a.score);
            const top: Verse[] = scored.slice(0, 5).map((s: any): Verse => ({
              surahNumber: s.v.surahNumber,
              ayahNumber: s.v.ayahNumber,
              surahName: s.v.surahName,
              surahNameEnglish: s.v.surahNameEnglish,
              arabicText: s.v.arabicText,
              translation: s.v.translation,
              matchType: "semantic",
              confidence: s.score > 0.8 ? "high" : s.score > 0.6 ? "medium" : "low",
            }));
            setResults(top);
          } else {
            throw err;
          }
        }
      }
    } catch (e: any) {
      console.error("[QuranFinder] search error:", e);
      setError(e?.message || "Something went wrong. please select your search mode or try again.");
    } finally {
      setLoading(false);
    }
  };

  // --- helpers: cosine, hfEmbed, buildCorpus ---
  function cosineSimilarity(a: number[], b: number[]) {
    let dot = 0;
    let magA = 0;
    let magB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      magA += a[i] * a[i];
      magB += b[i] * b[i];
    }
    magA = Math.sqrt(magA);
    magB = Math.sqrt(magB);
    if (magA === 0 || magB === 0) return 0;
    return dot / (magA * magB);
  }

  async function hfEmbed(texts: string[]): Promise<number[][]> {
    const res = await fetch("/api/embed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "Embed API failed");
    if (!Array.isArray(data.embeddings)) throw new Error("Invalid embed response");
    return data.embeddings as number[][];
  }

  async function buildCorpus(onProgress: (pct: number, label: string) => void): Promise<void> {
    if (corpusReady || corpusLoading) return;
    setCorpusLoading(true);
    onProgress(0, "Fetching Arabic text...");

    const [arRes, enRes] = await Promise.all([
      fetch("https://api.alquran.cloud/v1/quran/quran-uthmani"),
      fetch("https://api.alquran.cloud/v1/quran/en.sahih"),
    ]);
    const [arData, enData] = await Promise.all([arRes.json(), enRes.json()]);

    if (arData.code !== 200 || enData.code !== 200) {
      throw new Error("Failed to fetch Quran data");
    }

    onProgress(10, "Parsing verses...");

    const arSurahs = arData.data.surahs;
    const enSurahs = enData.data.surahs;

    const enMap: Record<string, string> = {};
    for (const s of enSurahs) {
      for (const a of s.ayahs) {
        enMap[`${s.number}:${a.numberInSurah}`] = a.text;
      }
    }

    const flat: any[] = [];
    for (const s of arSurahs) {
      for (const a of s.ayahs) {
        flat.push({
          surahNumber: s.number,
          ayahNumber: a.numberInSurah,
          surahName: s.englishName,
          surahNameEnglish: s.englishNameTranslation,
          arabicText: a.text,
          translation: enMap[`${s.number}:${a.numberInSurah}`] ?? "",
        });
      }
    }

    onProgress(15, "Embedding verses with Transformers...");

    const BATCH = 64;
    const total = flat.length;
    const vectors: number[][] = [];

    for (let i = 0; i < flat.length; i += BATCH) {
      const slice = flat.slice(i, i + BATCH);
      const vecs = await hfEmbed(slice.map((v) => v.translation));
      vectors.push(...vecs);
      const pct = 15 + Math.round(((i + slice.length) / total) * 85);
      onProgress(pct, `Embedding verse ${Math.min(i + BATCH, total)} / ${total}...`);
      setCorpusProgress({ pct, label: `Embedding ${Math.min(i + BATCH, total)} / ${total}` });
    }

    corpusRef.current = flat.map((v, i) => ({ ...v, vector: vectors[i] }));
    setCorpusReady(true);
    setCorpusLoading(false);
    setCorpusProgress(null);
  }

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      search();
    }
  };

  const copy = async (v: Verse) => {
    const key = `${v.surahNumber}:${v.ayahNumber}`;
    await navigator.clipboard.writeText(
      `${v.arabicText}\n\n"${v.translation}"\n— Surah ${v.surahName} (${v.surahNumber}:${v.ayahNumber})`
    );
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const bookmark = (key: string) =>
    setBookmarks((prev) => {
      const s = new Set(prev);
      s.has(key) ? s.delete(key) : s.add(key);
      return s;
    });

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;0,600;1,300;1,400&family=Amiri:ital,wght@0,400;0,700;1,400&family=Jost:wght@300;400;500&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        :root {
          --ivory: #F7F3EC;
          --ivory-dark: #EDE7DA;
          --beige: #D9CDB8;
          --green-deep: #1E3A2F;
          --green-mid: #2D5741;
          --green-light: #4A8060;
          --gold: #C5A55A;
          --ink: #1A1A18;
          --ink-soft: #3D3D38;
          --text-muted: #7A7568;
          --shadow: 0 4px 40px rgba(30,58,47,0.10);
          --shadow-sm: 0 2px 16px rgba(30,58,47,0.07);
        }

        html, body {
          margin: 0; padding: 0;
          font-family: 'Jost', sans-serif;
          font-weight: 300;
          background: var(--ivory);
          color: var(--ink);
          -webkit-font-smoothing: antialiased;
        }

        .qf-root {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          background:
            radial-gradient(ellipse 80% 50% at 50% -10%, rgba(74,128,96,0.08) 0%, transparent 70%),
            radial-gradient(ellipse 60% 40% at 80% 100%, rgba(197,165,90,0.06) 0%, transparent 70%),
            var(--ivory);
        }

        .qf-topbar { width: 100%; height: 3px; background: linear-gradient(90deg, transparent, var(--green-mid), var(--gold), var(--green-mid), transparent); }

        .qf-app { width: 100%; max-width: 680px; padding: 0 24px; display: flex; flex-direction: column; align-items: center; }

        .qf-header { width: 100%; text-align: center; padding: 56px 0 0; display: flex; flex-direction: column; align-items: center; animation: qfFadeUp 0.8s ease both; }

        .qf-h1 { font-family: 'Cormorant Garamond', serif; font-size: clamp(2.4rem, 5vw, 3.6rem); font-weight: 500; color: var(--green-deep); letter-spacing: 0.01em; line-height: 1; margin-bottom: 10px; }

        .qf-tagline { font-size: 0.82rem; font-weight: 300; letter-spacing: 0.2em; text-transform: uppercase; color: var(--text-muted); margin-bottom: 20px; }

        .qf-bismillah { font-family: 'Amiri', serif; font-size: 1.5rem; color: var(--green-mid); letter-spacing: 0.05em; }

        .qf-search { width: 100%; padding-top: 44px; animation: qfFadeUp 0.8s 0.1s ease both; opacity: 0; }

        .qf-box { width: 100%; background: white; border: 1.5px solid var(--beige); border-radius: 16px; box-shadow: var(--shadow); display: flex; align-items: center; transition: border-color 0.3s, box-shadow 0.3s; overflow: hidden; }

        .qf-box:focus-within { border-color: var(--green-light); box-shadow: 0 4px 40px rgba(30,58,47,0.13), 0 0 0 3px rgba(74,128,96,0.08); }

        .qf-input { flex: 1; padding: 22px 16px 22px 24px; font-family: 'Cormorant Garamond', serif; font-size: 1.25rem; color: var(--ink); background: transparent; border: none; outline: none; line-height: 1.4; resize: none; min-height: 70px; max-height: 200px; overflow-y: auto; }

        .qf-input::placeholder { color: var(--beige); font-style: italic; }

        .qf-btn { margin: 10px; width: 42px; height: 42px; border-radius: 10px; background: var(--green-deep); border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; color: white; flex-shrink: 0; transition: background 0.2s, transform 0.15s; }
        .qf-btn:hover { background: var(--green-mid); }
        .qf-btn:active { transform: scale(0.97); }
        .qf-btn:disabled { opacity: 0.5; cursor: not-allowed; }

        .qf-modes { display: flex; align-items: center; gap: 8px; margin-top: 14px; flex-wrap: wrap; }

        .qf-mode-label { font-size: 0.72rem; letter-spacing: 0.15em; text-transform: uppercase; color: var(--text-muted); margin-right: 4px; }

        .qf-pill { padding: 5px 14px; border-radius: 50px; border: 1.5px solid var(--beige); background: transparent; font-family: 'Jost', sans-serif; font-size: 0.78rem; color: var(--text-muted); cursor: pointer; transition: all 0.2s; }
        .qf-pill:hover { border-color: var(--green-light); color: var(--green-mid); }
        .qf-pill-active { background: var(--green-deep) !important; border-color: var(--green-deep) !important; color: white !important; }

        .qf-examples { display: flex; gap: 8px; margin-top: 20px; flex-wrap: wrap; }

        .qf-chip { padding: 6px 14px; background: rgba(30,58,47,0.05); border: 1px solid rgba(30,58,47,0.1); border-radius: 50px; font-size: 0.78rem; color: var(--ink-soft); cursor: pointer; transition: all 0.2s; font-style: italic; }
        .qf-chip:hover { background: rgba(30,58,47,0.1); color: var(--green-deep); }

        .qf-results { width: 100%; padding: 32px 0 80px; display: flex; flex-direction: column; gap: 20px; }

        .qf-divider { font-size: 0.68rem; letter-spacing: 0.18em; text-transform: uppercase; color: var(--text-muted); text-align: center; display: flex; align-items: center; gap: 12px; }
        .qf-divider::before, .qf-divider::after { content: \'\'; flex: 1; height: 1px; background: var(--ivory-dark); }

        .qf-card { background: white; border: 1px solid var(--ivory-dark); border-radius: 20px; overflow: hidden; box-shadow: var(--shadow-sm); animation: qfFadeUp 0.5s ease both; opacity: 0; }

        .qf-card-top { padding: 16px 20px; display: flex; align-items: center; justify-content: space-between; background: var(--green-deep); color: white; }

        .qf-surah-name { font-family: 'Cormorant Garamond', serif; font-size: 1.15rem; font-weight: 500; letter-spacing: 0.02em; }

        .qf-surah-ref { font-size: 0.72rem; letter-spacing: 0.15em; text-transform: uppercase; opacity: 0.65; margin-top: 2px; }

        .qf-actions { display: flex; gap: 8px; }

        .qf-icon-btn { width: 34px; height: 34px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.08); color: white; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.2s; }
        .qf-icon-btn:hover { background: rgba(255,255,255,0.18); }
        .qf-icon-btn-bookmarked { background: var(--gold) !important; border-color: var(--gold) !important; }
        .qf-icon-btn-copied { background: rgba(255,255,255,0.25) !important; }

        .qf-card-body { padding: 24px; }

        .qf-arabic { font-family: 'Amiri', serif; font-size: 1.75rem; line-height: 1.8; text-align: right; direction: rtl; color: var(--green-deep); margin-bottom: 20px; padding-bottom: 20px; border-bottom: 1px solid var(--ivory-dark); }

        .qf-trans-label { font-size: 0.68rem; letter-spacing: 0.18em; text-transform: uppercase; color: var(--text-muted); margin-bottom: 8px; }

        .qf-translation { font-family: 'Cormorant Garamond', serif; font-size: 1.15rem; line-height: 1.7; color: var(--ink-soft); font-style: italic; }

        .qf-badge { display: inline-flex; align-items: center; gap: 5px; margin-top: 14px; padding: 4px 10px; background: rgba(74,128,96,0.08); border-radius: 50px; font-size: 0.7rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--green-mid); }

        .qf-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--green-light); }

        .qf-loading { display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 48px 0; color: var(--text-muted); font-size: 0.75rem; letter-spacing: 0.15em; text-transform: uppercase; }

        .qf-spinner { width: 36px; height: 36px; border: 2px solid var(--beige); border-top-color: var(--green-mid); border-radius: 50%; animation: qfSpin 0.9s linear infinite; }

        .qf-empty { text-align: center; padding: 64px 0 32px; animation: qfFadeUp 0.6s 0.5s ease both; opacity: 0; }

        .qf-muted { text-align: center; font-family: 'Cormorant Garamond', serif; font-size: 1rem; color: var(--text-muted); font-style: italic; padding: 40px 0; }

        @keyframes qfFadeUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes qfSpin { to { transform: rotate(360deg); } }

        @media (max-width: 600px) { .qf-h1 { font-size: 2.2rem; } .qf-arabic { font-size: 1.4rem; } }
      `}</style>

      <div className="qf-root">
        <div className="qf-topbar" />
        <div className="qf-app">

          <header className="qf-header">
            <h1 className="qf-h1">Quran Finder</h1>
            <p className="qf-tagline">Search by meaning, transliteration, or translation</p>
            <div className="qf-bismillah">&#1576;&#1616;&#1587;&#1618;&#1605;&#1616; &#1575;&#1604;&#1604;&#1617;&#1614;&#1607;&#1616; &#1575;&#1604;&#1585;&#1617;&#1614;&#1581;&#1618;&#1605;&#1614;&#1606;&#1616; &#1575;&#1604;&#1585;&#1617;&#1614;&#1581;&#1616;&#1610;&#1605;&#1616;</div>
          </header>

          <div className="qf-search">
            <div className="qf-box">
              <textarea
                ref={ref}
                className="qf-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKey}
                placeholder="Search by transliteration, meaning, or English quote..."
                rows={1}
              />
              <button className="qf-btn" onClick={search} disabled={loading || !query.trim()}>
                <SearchIcon />
              </button>
            </div>

            <div className="qf-modes">
              <span className="qf-mode-label">Mode</span>
              {MODES.map((m) => (
                <button
                  key={m.id}
                  className={`qf-pill${mode === m.id ? " qf-pill-active" : ""}`}
                  onClick={() => setMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="qf-examples">
              {EXAMPLES[mode].map((ex) => (
                <button key={ex} className="qf-chip" onClick={() => { setQuery(ex); ref.current?.focus(); }}>
                  &ldquo;{ex}&rdquo;
                </button>
              ))}
            </div>
          </div>

          <div className="qf-results">
            {loading && (
              <div className="qf-loading">
                <div className="qf-spinner" />
                Searching the Quran&hellip;
              </div>
            )}

            {error && <p className="qf-muted">{error}</p>}

            {results && results.length === 0 && (
              <p className="qf-muted">No verified phrase match found. Try another spelling or search by meaning.</p>
            )}

            {results && results.length > 0 && (
              <>
                <div className="qf-divider">
                  {results.length} {results.every((verse) => verse.matchType === "semantic")
                    ? "possible meaning matches"
                    : `verse match${results.length > 1 ? "es" : ""}`}
                </div>
                {results.map((v, i) => {
                  const key = `${v.surahNumber}:${v.ayahNumber}`;
                  return (
                    <div key={key} className="qf-card" style={{ animationDelay: `${i * 0.07}s` }}>
                      <div className="qf-card-top">
                        <div>
                          <div className="qf-surah-name">{v.surahName} &mdash; {v.surahNameEnglish}</div>
                          <div className="qf-surah-ref">Surah {v.surahNumber} &middot; Ayah {v.ayahNumber}</div>
                        </div>
                        <div className="qf-actions">
                          <button
                            className={`qf-icon-btn${copied === key ? " qf-icon-btn-copied" : ""}`}
                            onClick={() => copy(v)}
                            title="Copy"
                          >
                            <CopyIcon />
                          </button>
                          <button
                            className={`qf-icon-btn${bookmarks.has(key) ? " qf-icon-btn-bookmarked" : ""}`}
                            onClick={() => bookmark(key)}
                            title="Bookmark"
                          >
                            <BookmarkIcon filled={bookmarks.has(key)} />
                          </button>
                        </div>
                      </div>
                      <div className="qf-card-body">
                        <div className="qf-arabic">{v.arabicText}</div>
                        <div className="qf-trans-label">Translation</div>
                        <div className="qf-translation">{v.translation}</div>
                        <div className="qf-badge">
                          <div className="qf-dot" />
                          {v.matchType === "transliteration"
                            ? "Transliteration phrase match"
                            : v.matchType === "arabic"
                            ? "Exact Arabic phrase match"
                            : "Possible meaning match — compare the verse context"}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            {!loading && !error && !results && (
              <div className="qf-empty">
                <p className="qf-muted">Enter a query to find verses from the Holy Quran</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
