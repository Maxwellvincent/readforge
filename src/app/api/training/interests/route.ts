import { interestFeed } from "@/lib/training/fresh";
import { getInterests, setInterests } from "@/lib/training/store";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Your reading interests and the newest papers/articles that match them.
export async function GET(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const interests = await getInterests(user.uid);
    const withFeed = new URL(request.url).searchParams.get("feed") !== "0";
    return Response.json({ interests, items: withFeed ? await interestFeed(interests) : [] });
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
