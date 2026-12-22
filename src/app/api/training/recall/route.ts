import { gradeRecall } from "@/lib/training/ai";
import type { IdeaUnit } from "@/lib/training/passages";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { completeRecall, getRecallItem, listDueRecall } from "@/lib/training/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// List recall items that are due now.
export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();

  try {
    return Response.json({ items: await listDueRecall(user.uid) });
  } catch (err) {
    return serverError(err, "Recall list error");
  }
}

// Grade a delayed recall answer and record it.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();

  try {
    const { id, answer, seconds } = await request.json();
    const item = await getRecallItem(user.uid, id);
    if (!item) return Response.json({ error: "Not found" }, { status: 404 });

    const grade = await gradeRecall({
      sourceText: item.sourceText,
      ideaUnits: item.ideaUnits as IdeaUnit[],
      answer,
      kind: "delayed",
    });

    const next = await completeRecall(user.uid, item.id, grade.score, seconds ?? null, grade.errorTags);

    return Response.json({ grade, sourceText: item.sourceText, next });
  } catch (err) {
    return serverError(err, "Recall grade error");
  }
}
