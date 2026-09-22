import { NextRequest, NextResponse } from "next/server";

type Mode = "auto" | "transliteration" | "description" | "english";

const modeInstructions: Record<Mode, string> = {
  transliteration: "The user typed romanized/transliterated Arabic. Identify exactly which Quran verse(s) this corresponds to.",
  description: "The user described the meaning or theme of a verse. Identify which verse(s) best match semantically.",
  english: "The user typed a partial English translation. Identify which verse(s) match.",
  auto: "Determine whether this is transliterated Arabic, a meaning description, or English translation, then identify the matching verse(s).",
};

export async function POST(req: NextRequest) {
  try {
    const { query, mode } = await req.json();
    if (!query || typeof query !== "string") {
      return NextResponse.json({ error: "Missing query" }, { status: 400 });
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Server missing ANTHROPIC_API_KEY" }, { status: 500 });

    const system = `You are a Quran reference expert. ${modeInstructions[mode as Mode]}

Return a JSON array of 1-3 matches with ONLY these fields:\n- surahNumber: integer (1-114)\n- ayahNumber: integer\n- matchType: "transliteration" | "semantic" | "quote"\n- confidence: "high" | "medium" | "low"\n\nKnown examples:\n- "allahu nurus samawati wal ard" = surah 24, ayah 35\n- "inna lillahi wa inna ilayhi rajiun" = surah 2, ayah 156\n- "alam nashrah laka sadrak" = surah 94, ayah 1\n\nReturn ONLY valid JSON array, no markdown, no Arabic text, no explanation.`;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 300,
        system,
        messages: [{ role: "user", content: query }],
      }),
    });

    const data = await res.json();
    if (data.error) return NextResponse.json({ error: data.error?.message || data.error }, { status: 502 });

    const text: string = data.content?.map((c: { text?: string }) => c.text ?? "").join("") ?? "[]";
    const cleaned = text.replace(/```json|```/g, "").trim();
    
    // Extract JSON from response if it's wrapped in text
    let jsonStr = cleaned;
    const jsonMatch = cleaned.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      jsonStr = jsonMatch[0];
    }
    
    let parsed = [];
    try {
      parsed = JSON.parse(jsonStr);
      if (!Array.isArray(parsed)) {
        parsed = [];
      }
    } catch (e) {
      console.error("[/api/identify] JSON parse error:", e, "raw:", cleaned);
      return NextResponse.json({ error: "Failed to parse model output" }, { status: 502 });
    }

    return NextResponse.json(parsed);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
  }
}
