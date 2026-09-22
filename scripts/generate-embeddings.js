// Script: scripts/generate-embeddings.js
// Usage: HF_API_TOKEN must be set in env. Run: node scripts/generate-embeddings.js

const fs = require('fs');
const path = require('path');
const fetch = globalThis.fetch || require('node-fetch');

const HF_MODEL = process.env.HF_EMBED_MODEL || 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2';
const HF_TOKEN = process.env.HF_API_TOKEN;
if (!HF_TOKEN) {
  console.error('Missing HF_API_TOKEN in environment');
  process.exit(1);
}

const OUT_DIR = path.join(process.cwd(), 'data');
const OUT_FILE = path.join(OUT_DIR, 'embeddings.json');

async function fetchSurah(i) {
  const res = await fetch(`https://api.alquran.cloud/v1/surah/${i}/en.sahih`);
  if (!res.ok) throw new Error(`Failed to fetch surah ${i}: ${res.status}`);
  return res.json();
}

async function embedBatch(texts) {
  const url = `https://router.huggingface.co/hf-inference/models/${HF_MODEL}/pipeline/feature-extraction`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${HF_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ inputs: texts }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`HF embed batch failed: ${res.status} ${txt}`);
  }
  return res.json();
}

(async () => {
  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

  // Fetch the entire Quran in two requests (Arabic + English) to avoid 114 API calls
  console.log('Fetching entire Quran (Arabic + English)');
  const [arRes, enRes] = await Promise.all([
    fetch('https://api.alquran.cloud/v1/quran/quran-uthmani'),
    fetch('https://api.alquran.cloud/v1/quran/en.sahih'),
  ]);
  if (!arRes.ok || !enRes.ok) throw new Error('Failed to fetch Quran from api.alquran.cloud');
  const arData = await arRes.json();
  const enData = await enRes.json();

  const verses = [];
  // enData.data.surahs is an array of surah objects, each with ayahs
  for (const surah of enData.data.surahs) {
    const surahNumber = surah.number;
    const surahName = surah.englishName;
    for (const ay of surah.ayahs) {
      verses.push({
        surahNumber,
        ayahNumber: ay.numberInSurah,
        surahName,
        translation: ay.text,
      });
    }
  }

  // Batch embed translations
  const BATCH = 64;
  for (let i = 0; i < verses.length; i += BATCH) {
    const batch = verses.slice(i, i + BATCH);
    const texts = batch.map((v) => v.translation);
    console.log(`Embedding batch ${i}..${i + batch.length} (${texts.length})`);
    const embs = await embedBatch(texts);
    for (let j = 0; j < batch.length; j++) {
      const e = embs[j];
      // flatten if nested
      const flattened = Array.isArray(e[0]) ? e[0].flat(Infinity) : e.flat(Infinity);
      batch[j].embedding = flattened;
    }
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify(verses, null, 2));
  console.log('Wrote', OUT_FILE);
})();
