import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { listGrammarProgress } from "@/lib/db/server";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    return Response.json({ progress: await listGrammarProgress(user.uid) });
  } catch (err) {
    return serverError(err, "Grammar progress error");
  }
}

// Saves a finished Cambridge drill set. A lesson counts as completed at 70%+.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    const moduleId = typeof body.moduleId === "string" ? body.moduleId.slice(0, 40) : "";
    const lessonId = typeof body.lessonId === "string" ? body.lessonId.slice(0, 60) : "";
    const correct = Math.max(0, Number(body.correct) || 0);
    const total = Math.max(0, Number(body.total) || 0);
    if (!moduleId || !lessonId || !total) return Response.json({ error: "Missing drill result" }, { status: 400 });
    const score = Math.round((correct / total) * 100);
    const ref = adminDb().collection("users").doc(user.uid).collection("grammarProgress").doc(lessonId);
    const prev = (await ref.get()).data() ?? {};
    const completed = Boolean(prev.completed) || score >= 70;
    await ref.set(
      {
        moduleId,
        lessonId,
        completed,
        score: Math.max(Number(prev.score) || 0, score),
        attempts: (Number(prev.attempts) || 0) + 1,
        completedAt: completed ? (prev.completedAt ?? FieldValue.serverTimestamp()) : null,
      },
      { merge: true },
    );
    return Response.json({ ok: true, score, completed });
  } catch (err) {
    return serverError(err, "Grammar progress error");
  }
}
