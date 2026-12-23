import { hintsAllowed, SKILLS, type SkillId } from "@/lib/training/skills";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { firstSessionStart, getVignetteSpot, listAttempts, listDueRecall } from "@/lib/training/store";

export const dynamic = "force-dynamic";

// Recent independent scores per skill → how many hints each skill gets,
// plus the vignette difficulty level and due recall count.
export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();

  let attempts, dueItems, firstStart, vignetteSpot;
  try {
    [attempts, dueItems, firstStart, vignetteSpot] = await Promise.all([
      listAttempts(user.uid, 400),
      listDueRecall(user.uid, 100),
      firstSessionStart(user.uid),
      getVignetteSpot(user.uid),
    ]);
  } catch (err) {
    return serverError(err, "Training profile error");
  }

  const recent: Record<string, number[]> = {};
  for (const r of attempts) {
    (recent[r.skill] ??= []).push(r.score);
  }

  const hints: Partial<Record<SkillId, number>> = {};
  for (const id of Object.keys(SKILLS) as SkillId[]) {
    hints[id] = hintsAllowed(recent[id] ?? []);
  }

  // Vignette level climbs when accuracy and filtering are both solid.
  const acc = recent["vignette_accuracy"] ?? [];
  const filt = recent["selective_attention"] ?? [];
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const solid = Math.min(avg(acc.slice(-5)), avg(filt.slice(-5)));
  const vignetteLevel = acc.length < 3 ? 1 : Math.max(1, Math.min(5, Math.floor(solid / 20) + 1));

  return Response.json({
    hints,
    vignetteLevel,
    vignetteSpot,
    dueRecall: dueItems.length,
    firstSessionAt: firstStart,
    pilotWeek: firstStart
      ? Math.min(4, Math.floor((Date.now() - new Date(firstStart).getTime()) / (7 * 86400_000)) + 1)
      : 1,
  });
}
