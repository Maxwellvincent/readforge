import { interestTopics, searchEverything } from "@/lib/training/fresh";
import { keepTop, listKept } from "@/lib/training/keepers";
import { getInterests, setInterests } from "@/lib/training/store";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Your reading interests and the newest papers/articles that match them.
export async function GET(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const params = new URL(request.url).searchParams;

    // Search everything: your kept items, the 2-week archive, and all of PubMed.
    const q = params.get("search")?.trim();
    if (q) {
      const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
      const [kept, rest] = await Promise.all([listKept(user.uid, 500), searchEverything(q)]);
      const keptHits = kept.filter((k) => words.every((w) => `${k.title} ${k.summary} ${k.source}`.toLowerCase().includes(w)));
      const seen = new Set(keptHits.map((k) => k.key));
      return Response.json({ results: [...keptHits, ...rest.filter((r) => !seen.has(r.key))] });
    }

    const interests = await getInterests(user.uid);
    const withFeed = params.get("feed") !== "0";
    // One tab per interest; the page sorts (popular / most cited / newest) and filters by years.
    const topics = withFeed ? await interestTopics(interests) : [];
    const items = topics.flatMap((t) => t.items);
    if (items.length) await keepTop(user.uid, items).catch((err) => console.error("Keep failed:", err));
    const kept = await listKept(user.uid).catch(() => []);
    return Response.json({ interests, topics, kept });
  } catch (err) {
    return serverError(err, "Interests error");
  }
}

export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const { interests } = (await request.json()) as { interests: string[] };
    return Response.json({ interests: await setInterests(user.uid, Array.isArray(interests) ? interests : []) });
  } catch (err) {
    return serverError(err, "Interests error");
  }
}
