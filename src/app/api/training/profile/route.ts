import { hintsAllowed, SKILLS, type SkillId } from "@/lib/training/skills";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

// Recent independent scores per skill → how many hints each skill gets,
// plus the vignette difficulty level and due recall count.
export async function GET() {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();

  const [attempts, due, first] = await Promise.all([
    supabase
      .from("skill_attempts")
      .select("skill, score, hints_used, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(400),
    supabase
      .from("recall_items")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("completed_at", null)
      .lte("due_at", new Date().toISOString()),
    supabase
      .from("training_sessions")
      .select("started_at")
      .eq("user_id", user.id)
      .order("started_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);
  if (attempts.error) return serverError(attempts.error, "Training profile error");

  const recent: Record<string, number[]> = {};
  for (const r of [...(attempts.data ?? [])].reverse()) {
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
    dueRecall: due.count ?? 0,
    firstSessionAt: first.data?.started_at ?? null,
    pilotWeek: first.data?.started_at
      ? Math.min(4, Math.floor((Date.now() - new Date(first.data.started_at).getTime()) / (7 * 86400_000)) + 1)
      : 1,
  });
}
