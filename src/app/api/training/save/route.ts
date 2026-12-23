import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { recordAnswers } from "@/lib/levels/store";
import type { LevelSkillId } from "@/lib/levels/skills";
import { readSpot, STEP1_SECONDS, unaided, type VignetteResult } from "@/lib/training/guided";
import { saveSession, setVignetteSpot, type AttemptIn, type RecallIn } from "@/lib/training/store";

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
    const spot = body.mode === "vignette" ? readSpot((body.data as { spot?: unknown } | undefined)?.spot) : null;
    if (spot) await setVignetteSpot(user.uid, spot).catch((e) => console.error("Saving vignette stage failed:", e));
    return Response.json({ ok: true, sessionId });
  } catch (err) {
    return serverError(err, "Training save error");
  }
}

// Rows saved before guided stages have no `stage`; they were unassisted with the old steps.
type VignetteRow = Partial<Omit<VignetteResult, "stage">> & { stage?: number };

/**
 * Vignette questions move the Step 1 vignette skills in Level Up, but only what you did before any help, and only
 * the skills that stage asks for: finding clues from stage 2, the question and summary in stage 3, pace in stage 4.
 */
function vignetteAnswers(data: unknown): { skill: LevelSkillId; correct: boolean; stem: string }[] {
  const rows = ((data as { results?: VignetteRow[] } | undefined)?.results ?? []).slice(0, 30);
  return rows.flatMap((r) => {
    if (!unaided(r)) return [];
    const stem = `Vignette Speed: ${r.topic ?? "case"}`;
    const out: { skill: LevelSkillId; correct: boolean; stem: string }[] = [];
    const old = !r.stage;
    if (old || r.stage === 3) {
      out.push(
        { skill: "vignette_question", correct: (r.task ?? 0) >= 70, stem },
        { skill: "vignette_compress", correct: (r.compression ?? 0) >= 70, stem }
      );
    }
    if (old || r.stage === 2 || r.stage === 3) out.push({ skill: "vignette_clues", correct: (r.attention ?? 0) >= 70, stem });
    if (old || r.stage === 4) out.push({ skill: "vignette_pace", correct: !!r.correct && (r.seconds ?? Infinity) <= STEP1_SECONDS, stem });
    return out;
  });
}
