import { buildDiagnosticPassage } from "@/lib/training/ai";
import { pickFreshArticle } from "@/lib/training/fresh";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

// A new Scouter passage cut from a recent Library article (The Atlantic,
// Aeon, Nautilus, …) with AI-built idea units and recall questions.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();

  try {
    const { exclude = [] } = (await request.json().catch(() => ({}))) as { exclude?: string[] };
    const picked = await pickFreshArticle(exclude);
    if (!picked) {
      return Response.json(
        { error: "Couldn't reach the article feeds right now. Use a built-in passage instead." },
        { status: 503 }
      );
    }
    const passage = await buildDiagnosticPassage({
      id: `article:${picked.article.id}`,
      title: picked.article.title,
      text: picked.text,
    });
    return Response.json({
      ...passage,
      source: { name: picked.article.source, url: picked.article.source_url },
    });
  } catch (err) {
    return serverError(err, "Fresh passage error");
  }
}
