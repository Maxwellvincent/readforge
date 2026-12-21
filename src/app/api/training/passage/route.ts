import { buildDiagnosticPassage } from "@/lib/training/ai";
import { passageFromItem, pickFreshArticle, pickInterestPassage, type FeedItem } from "@/lib/training/fresh";
import { getInterests } from "@/lib/training/store";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

// Build a Scouter passage with AI-written idea units and recall questions.
//  mode "fresh"     → a random Library article (non-medical control)
//  mode "interests" → a recent PubMed abstract or article on your interests
//  item             → one specific item from the interest feed
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();

  try {
    const body = (await request.json().catch(() => ({}))) as {
      mode?: "fresh" | "interests";
      exclude?: string[];
      item?: FeedItem;
    };
    const exclude = body.exclude ?? [];

    let picked;
    if (body.item) {
      picked = await passageFromItem(body.item);
    } else if (body.mode === "interests") {
      const interests = await getInterests(user.uid);
      if (interests.length === 0) {
        return Response.json({ error: "Add an interest first." }, { status: 400 });
      }
      picked = await pickInterestPassage(interests, exclude);
    } else {
      picked = await pickFreshArticle(exclude);
    }

    if (!picked) {
      return Response.json(
        { error: "Couldn't get readable text from the sources right now. Try again or use a built-in passage." },
        { status: 503 }
      );
    }

    const passage = await buildDiagnosticPassage({ id: picked.key, title: picked.title, text: picked.text });
    return Response.json({ ...passage, source: picked.source, domain: picked.domain });
  } catch (err) {
    return serverError(err, "Fresh passage error");
  }
}
