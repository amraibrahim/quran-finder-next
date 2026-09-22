#!/usr/bin/env python3
"""Generate Quran verse embeddings using sentence-transformers.

Writes data/embeddings.json with entries:
  { surahNumber, ayahNumber, surahName, translation, embedding }

Usage:
  pip install sentence-transformers requests tqdm
  python scripts/generate_embeddings.py
"""
import json
import os
from math import ceil

import requests
from sentence_transformers import SentenceTransformer
from tqdm import tqdm


OUT_DIR = os.path.join(os.getcwd(), "data")
OUT_FILE = os.path.join(OUT_DIR, "embeddings.json")
MODEL_NAME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
BATCH = 64


def fetch_all_translations():
    # Fetch the entire Quran in two requests (Arabic + English) to avoid 114 API calls
    en_res = requests.get("https://api.alquran.cloud/v1/quran/en.sahih")
    en_res.raise_for_status()
    en_data = en_res.json()

    verses = []
    for surah in en_data["data"]["surahs"]:
        surah_number = surah["number"]
        surah_name = surah["englishName"]
        for ay in surah["ayahs"]:
            verses.append({
                "surahNumber": surah_number,
                "ayahNumber": ay["numberInSurah"],
                "surahName": surah_name,
                "translation": ay["text"],
            })

    return verses


def embed_verses(verses):
    model = SentenceTransformer(MODEL_NAME)
    texts = [v["translation"] for v in verses]
    embeddings = []
    total = len(texts)
    for i in tqdm(range(0, total, BATCH), desc="Embedding batches"):
        batch_texts = texts[i : i + BATCH]
        batch_embs = model.encode(batch_texts, show_progress_bar=False)
        # model.encode returns list of vectors; extend
        embeddings.extend(batch_embs)
    # attach embeddings
    for v, e in zip(verses, embeddings):
        v["embedding"] = [float(x) for x in e]
    return verses


def main():
    print("Fetching Quran translations...")
    verses = fetch_all_translations()
    print(f"Fetched {len(verses)} verses")

    print("Computing embeddings with model:", MODEL_NAME)
    verses_with_emb = embed_verses(verses)

    os.makedirs(OUT_DIR, exist_ok=True)
    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(verses_with_emb, f, ensure_ascii=False)

    print("Wrote embeddings to", OUT_FILE)


if __name__ == "__main__":
    main()
