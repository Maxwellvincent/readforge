import { curatedTexts, liveTexts } from "@/lib/speed/texts";
import type { SpeedTextsResponse } from "@/lib/speed/types";
import { getInterests, getReadingTopics, setReadingTopics } from "@/lib/training/store";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Texts to speed-read, long enough to count.
//   ?kind=curated|live&topic=…&topic=…   (no topic = all of your topics)
export async function GET(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const params = new URL(request.url).searchParams;
    const chosen = params.getAll("topic").slice(0, 30);
    const [interests, added] = await Promise.all([getInterests(user.uid), getReadingTopics(user.uid)]);
    const topics = { interests, added: added.filter((t) => !interests.includes(t)) };
    const { texts, matched } =
      params.get("kind") === "live"
        ? await liveTexts(user.uid, topics, chosen)
        : await curatedTexts(user.uid, topics, chosen).then((t) => ({ texts: t, matched: t.length }));
    return Response.json({ texts, topics, matched } satisfies SpeedTextsResponse);
  } catch (err) {
    return serverError(err, "Speed texts error");
  }
}

// { added: string[] } -> replaces the reading topics added on this page
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const { added } = (await request.json()) as { added?: unknown };
    if (!Array.isArray(added)) return Response.json({ error: "added must be a list" }, { status: 400 });
    return Response.json({ added: await setReadingTopics(user.uid, added.filter((t): t is string => typeof t === "string")) });
  } catch (err) {
    return serverError(err, "Speed topics error");
  }
}
