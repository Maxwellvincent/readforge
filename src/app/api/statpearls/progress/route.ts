import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { StatPearlsError, getStatPearl } from "@/lib/statpearls";
import { getStage, markSection, openReview, recentReviews, saveQuiz, setStage } from "@/lib/statpearlsProgress";
import { isStage } from "@/lib/reviewFocus";
import { listToLearn } from "@/lib/levels/toLearn";

export const dynamic = "force-dynamic";

/** Reviews you've opened, newest first, plus topics you've marked "Haven't learned this yet". */
export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const [recent, toLearn] = await Promise.all([recentReviews(user.uid), listToLearn(user.uid)]);
    const topics = [...new Set(toLearn.map((t) => t.topic))].filter((t) => t.length <= 50).slice(0, 6);
    return Response.json({ recent, topics });
  } catch (err) {
    return serverError(err, "Review progress error");
  }
}

//   { id, action: "open" }                    -> what's been read, and your stage
//   { id, action: "mark", section, read }     -> mark a section read or unread
//   { id, action: "quiz", quiz: {section: {correct, total}} }
//   { action: "stage", stage }
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    if (body.action === "stage") {
      if (!isStage(body.stage)) return Response.json({ error: "Unknown stage" }, { status: 400 });
      await setStage(user.uid, body.stage);
      return Response.json({ ok: true });
    }
    const article = await getStatPearl(String(body.id ?? ""));
    const titles = new Set((article.sections ?? []).map((s) => s.title));
    if (body.action === "open") {
      const [progress, stage] = await Promise.all([openReview(user.uid, article), getStage(user.uid)]);
      return Response.json({ ...progress, stage });
    }
    if (body.action === "mark" && titles.has(body.section)) {
      await markSection(user.uid, article.id, body.section, body.read !== false);
      return Response.json({ ok: true });
    }
    if (body.action === "quiz" && body.quiz && typeof body.quiz === "object") {
      const quiz = Object.fromEntries(
        Object.entries(body.quiz as Record<string, { correct?: unknown; total?: unknown }>)
          .filter(([t]) => titles.has(t))
          .map(([t, r]) => {
            const total = Math.max(0, Math.min(20, Math.round(Number(r?.total) || 0)));
            return [t, { correct: Math.max(0, Math.min(total, Math.round(Number(r?.correct) || 0))), total }];
          })
      );
      await saveQuiz(user.uid, article.id, quiz);
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Bad request" }, { status: 400 });
  } catch (err) {
    if (err instanceof StatPearlsError) return Response.json({ error: err.message }, { status: err.status });
    return serverError(err, "Review progress error");
  }
}
