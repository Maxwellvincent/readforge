import { NextRequest, NextResponse, after } from "next/server";
import { getSessionUser } from "@/lib/firebase/session";
import { StatPearlsError, cardFrom, getStatPearl, searchStatPearls } from "@/lib/statpearls";
import { importIfStale } from "@/lib/statpearlsStore";

export const dynamic = "force-dynamic";
// The monthly full-text copy runs after a response and takes a few minutes.
export const maxDuration = 300;

/** ?q=asthma → matching reviews; ?id=statpearls-NBK560551-42576 → one full review. */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  after(() => importIfStale().catch((err) => console.error("StatPearls import check failed:", err)));

  const params = request.nextUrl.searchParams;
  const id = params.get("id");
  try {
    if (id) return NextResponse.json({ article: await getStatPearl(id) });
    const results = await searchStatPearls(params.get("q") ?? "");
    return NextResponse.json({ articles: results.map(cardFrom) });
  } catch (err) {
    if (err instanceof StatPearlsError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("StatPearls request failed:", err);
    return NextResponse.json({ error: "Couldn't reach NCBI. Try again in a moment." }, { status: 502 });
  }
}
