// Use Hugging Face Inference API for embeddings.
// Set `HF_API_TOKEN` in your environment (server-side) before running.

"use server";

const HF_MODEL = process.env.HF_EMBED_MODEL ?? "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2";

function getToken() {
  return process.env.HF_API_TOKEN || process.env.NEXT_PUBLIC_HF_TOKEN || "";
}

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 3000;

async function fetchWithRetry(url: string, options: RequestInit, retries = MAX_RETRIES): Promise<Response> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const res = await fetch(url, options);
    if (res.ok) return res;
    // 503 = model loading (cold start); retry with backoff
    if (res.status === 503 && attempt < retries) {
      console.log(`[embed] HF model loading (attempt ${attempt}/${retries}), retrying in ${RETRY_DELAY_MS}ms...`);
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      continue;
    }
    const txt = await res.text();
    throw new Error(`HF embedding request failed (status ${res.status}): ${txt}`);
  }
  throw new Error("HF embedding: max retries exceeded");
}

export async function embed(text: string): Promise<number[]> {
  const token = getToken();
  if (!token) throw new Error("HF token missing — set HF_API_TOKEN in .env.local");

  const url = `https://router.huggingface.co/hf-inference/models/${HF_MODEL}/pipeline/feature-extraction`;

  const res = await fetchWithRetry(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ inputs: text, options: { wait_for_model: true } }),
  });

  const out = await res.json();

  // feature-extraction may return [seq_len, hidden] (per-token) or [hidden]
  // Detect and mean-pool if needed.
  if (Array.isArray(out) && typeof out[0] === "number") return out as number[];
  if (Array.isArray(out) && Array.isArray(out[0])) {
    // Could be [seq_len, hidden] — mean pool
    if (typeof (out[0] as any[])[0] === "number") {
      const tokenVecs = out as number[][];
      const dim = tokenVecs[0].length;
      const pooled = new Array(dim).fill(0);
      for (const tv of tokenVecs) {
        for (let j = 0; j < dim; j++) pooled[j] += tv[j];
      }
      for (let j = 0; j < dim; j++) pooled[j] /= tokenVecs.length;
      return pooled;
    }
  }

  throw new Error("Unexpected HF embedding response shape");
}

export default embed;
