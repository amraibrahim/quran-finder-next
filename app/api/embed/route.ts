import { NextRequest, NextResponse } from "next/server";

type Body = {
  texts: string[];
};

const HF_MODEL = process.env.HF_EMBED_MODEL ?? "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2";
const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 3000;

function getToken() {
  return process.env.HF_API_TOKEN || process.env.NEXT_PUBLIC_HF_TOKEN || "";
}

export async function POST(req: NextRequest) {
  try {
    const token = getToken();
    if (!token) return NextResponse.json({ error: "HF token missing — set HF_API_TOKEN in .env.local" }, { status: 500 });

    const body = (await req.json()) as Body;
    if (!body?.texts || !Array.isArray(body.texts)) {
      return NextResponse.json({ error: "Invalid request body, expected { texts: string[] }" }, { status: 400 });
    }

    const url = `https://router.huggingface.co/hf-inference/models/${HF_MODEL}/pipeline/feature-extraction`;

    let res: Response | null = null;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ inputs: body.texts, options: { wait_for_model: true } }),
      });
      if (res.ok) break;
      if (res.status === 503 && attempt < MAX_RETRIES) {
        console.log(`[/api/embed] HF model loading (attempt ${attempt}/${MAX_RETRIES}), retrying...`);
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        continue;
      }
      const txt = await res.text();
      return NextResponse.json({ error: `HF API failed (${res.status}): ${txt}` }, { status: 502 });
    }

    if (!res || !res.ok) {
      return NextResponse.json({ error: "HF API: max retries exceeded" }, { status: 502 });
    }

    const out = await res.json();

    // feature-extraction may return [N, seq_len, hidden] (per-token) or [N, hidden]
    // Detect and mean-pool if needed.
    function meanPool(tokenVecs: number[][]): number[] {
      const dim = tokenVecs[0].length;
      const pooled = new Array(dim).fill(0);
      for (const tv of tokenVecs) {
        for (let j = 0; j < dim; j++) pooled[j] += tv[j];
      }
      for (let j = 0; j < dim; j++) pooled[j] /= tokenVecs.length;
      return pooled;
    }

    const vectors: number[][] = (out as any[]).map((item: any) => {
      if (Array.isArray(item) && Array.isArray(item[0])) {
        // shape [seq_len, hidden] — mean pool
        return meanPool(item as number[][]);
      }
      // already [hidden]
      return item as number[];
    });

    return NextResponse.json({ embeddings: vectors });
  } catch (err: any) {
    console.error("[/api/embed] ERROR:", err.message || err);
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
  }
}
