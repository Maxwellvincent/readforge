import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

interface AttemptIn {
  skill: string;
  score: number;
  hints_used?: number;
  confidence?: number | null;
  rereads?: number | null;
  seconds?: number | null;
  words?: number | null;
  error_tags?: string[];
}

interface RecallIn {
  title: string;
  prompt: string;
  source_text: string;
  idea_units: unknown;
  due_in_hours?: number;
}

// Save a finished training session with its scored skill attempts and
// any items to recall again tomorrow.
export async function POST(request: Request) {
  const { supabase, user } = await requireUser();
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

    const { data: session, error } = await supabase
      .from("training_sessions")
      .insert({
        user_id: user.id,
        mode: body.mode,
        domain: body.domain,
        title: body.title ?? null,
        data: body.data ?? null,
        completed_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error) throw error;

    if (body.attempts?.length) {
      const { error: aErr } = await supabase.from("skill_attempts").insert(
        body.attempts.map((a) => ({
          user_id: user.id,
          session_id: session.id,
          mode: body.mode,
          domain: body.domain,
          skill: a.skill,
          score: Math.max(0, Math.min(100, Math.round(a.score))),
          hints_used: a.hints_used ?? 0,
          confidence: a.confidence ?? null,
          rereads: a.rereads ?? null,
          seconds: a.seconds ?? null,
          words: a.words ?? null,
          error_tags: a.error_tags ?? [],
        }))
      );
      if (aErr) throw aErr;
    }

    if (body.recallItems?.length) {
      const { error: rErr } = await supabase.from("recall_items").insert(
        body.recallItems.map((r) => ({
          user_id: user.id,
          session_id: session.id,
          domain: body.domain,
          title: r.title,
          prompt: r.prompt,
          source_text: r.source_text,
          idea_units: r.idea_units,
          due_at: new Date(Date.now() + (r.due_in_hours ?? 24) * 3600_000).toISOString(),
        }))
      );
      if (rErr) throw rErr;
    }

    return Response.json({ ok: true, sessionId: session.id });
  } catch (err) {
    return serverError(err, "Training save error");
  }
}
