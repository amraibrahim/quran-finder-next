import { NextRequest, NextResponse } from "next/server";
import search, { QueryTooBroadError } from "../../../lib/search";

export async function POST(req: NextRequest) {
  try {
    const { query, mode = "auto" } = await req.json();
    if (!query || typeof query !== "string") {
      return NextResponse.json({ error: "Missing query" }, { status: 400 });
    }

    console.log("[/api/search] query:", query);
    if (!["auto", "transliteration", "description", "english"].includes(mode)) {
      return NextResponse.json({ error: "Invalid search mode" }, { status: 400 });
    }

    const results = await search(query, 5, mode);
    console.log("[/api/search] results count:", results.length);
    return NextResponse.json(results);
  } catch (err: any) {
    console.error("[/api/search] ERROR:", err.message || err);
    return NextResponse.json({ error: err.message || String(err) }, { status: err instanceof QueryTooBroadError ? 400 : 500 });
  }
}
