import { generateQuestions } from "@/lib/levels/ai";
import { difficultyFor, LEVEL_SKILLS, SKILL_BY_ID, type AreaId, type LevelSkillId } from "@/lib/levels/skills";
import { dueQuestions, getTestSummary, recordTestAnswer } from "@/lib/levels/realTest";
import { getHistory, getState, getStates, recordAnswer, recordPlacement } from "@/lib/levels/store";
import { addToLearn, listToLearn, removeToLearn } from "@/lib/levels/toLearn";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Your scores, rank inputs and growth history.
export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const states = await getStates(user.uid); // may re-score older rows, which also writes today's history
    const [history, toLearn, realTest] = await Promise.all([
      getHistory(user.uid),
      listToLearn(user.uid).catch(() => []),
      getTestSummary(user.uid).catch(() => null),
    ]);
    return Response.json({ states, history, toLearn, realTest });
  } catch (err) {
    return serverError(err, "Level Up error");
  }
}

// { action: "questions", skill, real }      → next batch at your current difficulty; real: a due real-test passage goes first
// { action: "answer", skill, correct, stem, practice } → updated score; practice: answered in Level Up itself
// { action: "test-answer", id, choice }     → real-test answer, marked here; state of the skill it scored
// { action: "placement", area }             → 1 easier + 1 harder question per skill in the area
// { action: "placed", results }             → starting scores from placement
// { action: "to-learn", skill, question, passage, answer } → skip without scoring; keep the topic
// { action: "to-learn-remove", id }
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    const skill = body.skill as LevelSkillId;
    if (body.action === "questions") {
      if (!SKILL_BY_ID[skill]) return Response.json({ error: "Unknown skill" }, { status: 400 });
      const real = body.real ? await dueQuestions(user.uid, skill).catch(() => []) : [];
      if (real.length) return Response.json({ questions: real });
      const state = await getState(user.uid, skill);
      const difficulty = difficultyFor(state.score);
      const questions = await generateQuestions(skill, difficulty, 5, state.recent, user.uid);
      if (!questions.length) return Response.json({ error: "The AI didn't return usable questions. Try again." }, { status: 502 });
      return Response.json({ difficulty, questions });
    }
    if (body.action === "answer") {
      if (!SKILL_BY_ID[skill]) return Response.json({ error: "Unknown skill" }, { status: 400 });
      return Response.json(await recordAnswer(user.uid, skill, !!body.correct, String(body.stem ?? ""), body.practice === true));
    }
    if (body.action === "test-answer") {
      return Response.json({ state: await recordTestAnswer(user.uid, String(body.id), Number(body.choice)) });
    }
    if (body.action === "placement") {
      const skills = LEVEL_SKILLS.filter((s) => s.area === (body.area as AreaId));
      // One slow or unreadable reply shouldn't sink the whole test.
      const settled = await Promise.allSettled(
        skills.map(async (s) => {
          const [easy, hard] = await Promise.all([generateQuestions(s.id, 2, 1, [], user.uid), generateQuestions(s.id, 4, 1, [], user.uid)]);
          return { skill: s.id, easy: easy[0] ?? null, hard: hard[0] ?? null };
        })
      );
      settled.forEach((r) => r.status === "rejected" && console.error("Placement skill failed:", r.reason));
      const sets = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
      if (!sets.some((x) => x.easy && x.hard)) {
        const why = settled.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;
        return Response.json({ error: why instanceof Error ? why.message : "The AI didn't return usable questions. Try again." }, { status: 502 });
      }
      return Response.json({ sets: sets.filter((s) => s.easy && s.hard) });
    }
    if (body.action === "placed") {
      const results = (Array.isArray(body.results) ? body.results : []).filter((r: { skill: string }) => SKILL_BY_ID[r.skill as LevelSkillId]);
      await recordPlacement(user.uid, results);
      return Response.json({ ok: true });
    }
    if (body.action === "to-learn") {
      if (!SKILL_BY_ID[skill] || !body.question) return Response.json({ error: "Missing question" }, { status: 400 });
      return Response.json(await addToLearn(user.uid, { skill, question: body.question, passage: body.passage, answer: body.answer }));
    }
    if (body.action === "to-learn-remove") {
      await removeToLearn(user.uid, String(body.id));
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return serverError(err, "Level Up error");
  }
}
