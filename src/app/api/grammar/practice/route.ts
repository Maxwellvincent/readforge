import { GRAMMAR_MODULES } from "@/lib/cambridge/grammar-modules";
import { generatePractice, readingSentences } from "@/lib/cambridge/practice";
import { cambridgeSkill } from "@/lib/levels/cambridge";
import { difficultyFor } from "@/lib/levels/skills";
import { getState } from "@/lib/levels/store";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// { moduleId, lessonId, count?, avoid? } → the next batch at your current level.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    const mod = GRAMMAR_MODULES.find((m) => m.id === body.moduleId);
    const lesson = mod?.lessons.find((l) => l.id === body.lessonId);
    const skill = mod && lesson ? cambridgeSkill(mod.id, lesson.id) : null;
    if (!mod || !lesson || !skill) return Response.json({ error: "This lesson has no adaptive practice" }, { status: 400 });

    const count = Math.min(6, Math.max(2, Number(body.count) || 5));
    const state = await getState(user.uid, skill);
    const difficulty = difficultyFor(state.score);
    // About half the questions use sentences from your own reading.
    const real = await readingSentences(user.uid, difficulty, Math.ceil(count / 2)).catch(() => []);
    const avoid = [...state.recent, ...(Array.isArray(body.avoid) ? body.avoid.map(String) : [])];
    const questions = await generatePractice({ lesson, moduleTitle: mod.title, skill, difficulty, real, count, avoid });
    return Response.json({ skill, score: state.score, difficulty, questions });
  } catch (err) {
    return serverError(err, "Practice error");
  }
}
