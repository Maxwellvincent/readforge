import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { StatPearlsError, getStatPearl } from "@/lib/statpearls";
import { buildGuide, buildQuiz } from "@/lib/statpearlsAi";
import { saveGuide, savedGuide } from "@/lib/statpearlsProgress";
import { isStage } from "@/lib/reviewFocus";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

//   { id, action: "guide", stage }     -> key topics to look for (made once per stage, then saved)
//   { id, action: "quiz", sections }   -> questions on those sections only
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    const article = await getStatPearl(String(body.id ?? ""));
    if (body.action === "guide" && isStage(body.stage)) {
      const saved = await savedGuide(user.uid, article.id, body.stage);
      if (saved) return Response.json({ points: saved });
      const points = await buildGuide(article, body.stage);
      if (points.length < 2) return Response.json({ error: "Couldn't pick key topics this time. Try again." }, { status: 502 });
      await saveGuide(user.uid, article.id, body.stage, points);
      return Response.json({ points });
    }
    if (body.action === "quiz" && Array.isArray(body.sections)) {
      const wanted = new Set(body.sections.map(String));
      const sections = (article.sections ?? []).filter((s) => wanted.has(s.title));
      if (!sections.length) return Response.json({ error: "Read a section first." }, { status: 400 });
      return Response.json({ questions: await buildQuiz(article.title, sections) });
    }
    return Response.json({ error: "Bad request" }, { status: 400 });
  } catch (err) {
    if (err instanceof StatPearlsError) return Response.json({ error: err.message }, { status: err.status });
    return serverError(err, "Review coach error");
  }
}
