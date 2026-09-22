<h1 align="center">Quran Finder</h1>

<p align="center">Find Qur'an verses by Arabic phrase, transliteration, English wording, or meaning.</p>

<p align="center">
  <a href="https://github.com/amraibrahim">GitHub</a> ·
  <a href="https://www.linkedin.com/in/amraibrahimr/">LinkedIn</a> ·
  <a href="mailto:ibrahimar2@vcu.edu">Get in touch</a>
</p>

![Quran Finder banner](docs/quran-finder-banner.svg)

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-1e3a2f?style=for-the-badge&amp;logo=nextdotjs&amp;logoColor=f7f3ec" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-1e3a2f?style=for-the-badge&amp;logo=react&amp;logoColor=c5a55a" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-1e3a2f?style=for-the-badge&amp;logo=typescript&amp;logoColor=f7f3ec" alt="TypeScript" />
</p>

## The project

Quran Finder helps you locate a verse when you remember part of its Arabic text, a transliterated phrase, an English translation, or a theme. Results show the verse reference, Uthmani Arabic text, and the Sahih International English translation.

The search modes use different methods. Arabic and transliteration search match against published verse text. Meaning and English searches rank translations with multilingual embeddings; those results are suggestions to check in context, not verified identifications.

## Features

- **Arabic phrase search** — matches unvowelled text, including a partial first or last word. Very broad queries ask for more words.
- **Transliteration search** — matches romanized phrases against the full verse transliteration index.
- **Meaning search** — finds possible related verses and filters weak matches.
- **English quote search** — combines semantic similarity with wording overlap.
- **Verse display** — retrieves Arabic text by reference and shows the paired English translation.
- **Copy and bookmark controls** — copy a result or mark it during the current browser session.

## Built with

- Next.js 16, React 19, and TypeScript
- [Al Quran Cloud](https://alquran.cloud/api) for Arabic text, transliteration, and Sahih International translation
- [Hugging Face Inference](https://huggingface.co/docs/inference-providers/tasks/feature-extraction) with `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` for meaning search

## Run locally

Use Node.js 20.19 or newer and npm. Run these commands from the project folder:

```sh
npm ci
cp .env.example .env.local
```

Add your Hugging Face token to `.env.local` as `HF_API_TOKEN`. The token stays on the server; do not put it in a `NEXT_PUBLIC_` variable or commit `.env.local`.

```sh
npm run dev
```

Open [localhost:3000](http://localhost:3000). The included `data/embeddings.json` lets meaning search run without regenerating the verse embeddings.

To check a production build, run `npm run build`. To serve that build, run `npm run start`.

## Search accuracy

Arabic and transliteration results are phrase matches to indexed verse text. Different transliteration spellings may need a second try. Meaning search is approximate, so read the full verse and its surrounding context before relying on a suggested match. A single common word, such as `ٱللَّهُ`, cannot identify one specific verse.

## Repository guide

| Path | Purpose |
| --- | --- |
| [`app/page.tsx`](app/page.tsx) | Search interface and result cards |
| [`app/api/search/route.ts`](app/api/search/route.ts) | Search API and input validation |
| [`lib/search.ts`](lib/search.ts) | Arabic, transliteration, and meaning search |
| [`lib/quran-text.ts`](lib/quran-text.ts) | Arabic text normalization and verse display |
| [`lib/embeddings.ts`](lib/embeddings.ts) | Query embeddings from Hugging Face |
| [`data`](data) | Verse embeddings and Quran text indexes |
| [`scripts`](scripts) | Data generation scripts |

## Connect

[LinkedIn](https://www.linkedin.com/in/amraibrahimr/) · [GitHub](https://github.com/amraibrahim) · [Email](mailto:ibrahimar2@vcu.edu)
