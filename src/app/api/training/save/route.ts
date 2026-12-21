import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { recordAnswers } from "@/lib/levels/store";
import type { LevelSkillId } from "@/lib/levels/skills";
import { saveSession, type AttemptIn, type RecallIn } from "@/lib/training/store";

export const dynamic = "force-dynamic";

// Save a finished training session with its scored skill attempts and
// any items to recall again tomorrow.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();

  try {
    const body = (await request.json()) as {
      mode: string;
      domain: string;
      title?: string;
      data?: unknown;
      attempts: AttemptIn[];
      recallItems?: RecallIn[];
    };
    const sessionId = await saveSession(user.uid, body);
    if (body.mode === "vignette") await recordAnswers(user.uid, vignetteAnswers(body.data)).catch((e) => console.error("Level Up from vignettes failed:", e));
    return Response.json({ ok: true, sessionId });
  } catch (err) {
    return serverError(err, "Training save error");
  }
}

// Step 1 pace is about 90 seconds a question.
const STEP1_SECONDS = 90;

type VignetteRow = { topic?: string; correct?: boolean; seconds?: number; attention?: number; compression?: number; task?: number };

/** Each Vignette Speed question moves the four Step 1 vignette skills in Level Up. */
function vignetteAnswers(data: unknown): { skill: LevelSkillId; correct: boolean; stem: string }[] {
  const rows = ((data as { results?: VignetteRow[] } | undefined)?.results ?? []).slice(0, 30);
  return rows.flatMap((r) => {
    const stem = `Vignette Speed: ${r.topic ?? "case"}`;
    return [
      { skill: "vignette_question" as const, correct: (r.task ?? 0) >= 70, stem },
      { skill: "vignette_clues" as const, correct: (r.attention ?? 0) >= 70, stem },
      { skill: "vignette_compress" as const, correct: (r.compression ?? 0) >= 70, stem },
      { skill: "vignette_pace" as const, correct: !!r.correct && (r.seconds ?? Infinity) <= STEP1_SECONDS, stem },
    ];
  });
}
