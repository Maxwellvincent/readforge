import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { logReading, recentReading, setEntryScore, QUESTION_SKILL } from "@/lib/reading/log";
import { recordAnswers } from "@/lib/levels/store";
import { countsForLevel } from "@/lib/speed/passage";
import type { LevelSkillId } from "@/lib/levels/skills";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    return Response.json({ entries: await recentReading(user.uid) });
  } catch (err) {
    return serverError(err, "Reading log error");
  }
}

function answersToSkills(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return (raw as { type?: unknown; correct?: unknown; question?: unknown }[])
    .slice(0, 20)
    .map((a) => ({
      skill: QUESTION_SKILL[String(a.type)] as LevelSkillId | undefined,
      correct: a.correct === true,
      stem: typeof a.question === "string" ? a.question : "",
    }))
    .filter((a): a is { skill: LevelSkillId; correct: boolean; stem: string } => !!a.skill);
}

// Logs an article open, an RSVP run or a quiz. Quiz answers with a question
// type also move the matching Level Up skill, so real reading counts.
//   { kind, title, url, articleId, words, wpm, correct, total, score, answers? } -> new entry
//   { id, score, correct, total, answers? } -> adds a quiz score to an earlier entry (RSVP)
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    let items = answersToSkills(body.answers);
    let id: string;
    if (typeof body.id === "string" && typeof body.score === "number") {
      id = body.id.slice(0, 100);
      const { words } = await setEntryScore(user.uid, id, body.score, Number(body.correct) || 0, Number(body.total) || 0);
      // A quiz on a speed run too short to count is practice: no skill moves.
      if (!countsForLevel(words)) items = [];
    } else {
      id = await logReading(user.uid, body);
    }
    await recordAnswers(user.uid, items);
    return Response.json({ ok: true, id, leveled: items.length });
  } catch (err) {
    return serverError(err, "Reading log error");
  }
}
