import { NextRequest, NextResponse } from "next/server";
import { ArticleFetchError, extractArticleText } from "@/lib/articleText";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const url = new URL(request.url).searchParams.get("url");
  if (!url) {
    return NextResponse.json({ error: "Missing url param" }, { status: 400 });
  }

  try {
    return NextResponse.json(await extractArticleText(url));
  } catch (err) {
    if (err instanceof ArticleFetchError) {
      return NextResponse.json(
        { error: err.message, ...(err.blocked ? { blocked: true } : {}) },
        { status: err.status }
      );
    }
    const msg = err instanceof Error ? err.message : "Unknown error";
    if (msg.includes("timeout") || msg.includes("Timeout")) {
      return NextResponse.json(
        { error: "Request timed out. The publisher's site may be slow or unavailable." },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { error: "Failed to fetch article. The publisher may block automated access." },
      { status: 502 }
    );
  }
}
