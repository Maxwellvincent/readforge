import { gradeRecall } from "@/lib/training/ai";
import type { IdeaUnit } from "@/lib/training/passages";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// List recall items that are due now.
export async function GET() {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();

  const { data, error } = await supabase
    .from("recall_items")
    .select("id, title, prompt, domain, due_at, created_at")
    .eq("user_id", user.id)
    .is("completed_at", null)
    .lte("due_at", new Date().toISOString())
    .order("due_at", { ascending: true })
    .limit(20);
  if (error) return serverError(error, "Recall list error");
  return Response.json({ items: data ?? [] });
}

// Grade a delayed recall answer and record it.
export async function POST(request: Request) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();

  try {
    const { id, answer, seconds } = await request.json();
    const { data: item, error } = await supabase
      .from("recall_items")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();
    if (error || !item) return Response.json({ error: "Not found" }, { status: 404 });

    const grade = await gradeRecall({
      sourceText: item.source_text,
      ideaUnits: item.idea_units as IdeaUnit[],
      answer,
      kind: "delayed",
    });

    await supabase
      .from("recall_items")
      .update({ completed_at: new Date().toISOString(), score: grade.score })
      .eq("id", id);

    await supabase.from("skill_attempts").insert({
      user_id: user.id,
      session_id: item.session_id,
      mode: "recall",
      domain: item.domain,
      skill: "delayed_recall",
      score: grade.score,
      hints_used: 0,
      seconds: seconds ?? null,
      error_tags: grade.errorTags,
    });

    return Response.json({ grade, sourceText: item.source_text });
  } catch (err) {
    return serverError(err, "Recall grade error");
  }
}
