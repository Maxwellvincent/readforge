import { generateQuestions } from "@/lib/levels/ai";
import { difficultyFor, isReasoning, LEVEL_SKILLS, SKILL_BY_ID, type AreaId, type LevelSkillId } from "@/lib/levels/skills";
import { dueQuestions, getTestSummary, recordTestAnswer } from "@/lib/levels/realTest";
import { dueLinkQuestions, getLinkSummary, recordLinkAnswer } from "@/lib/levels/hiddenLink";
import { getReasoningLog, logReasoning } from "@/lib/levels/reasoningLog";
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
    const [history, toLearn, realTest, linkCheck, reasoning] = await Promise.all([
      getHistory(user.uid),
      listToLearn(user.uid).catch(() => []),
      getTestSummary(user.uid).catch(() => null),
      getLinkSummary(user.uid).catch(() => null),
      getReasoningLog(user.uid).catch(() => null),
    ]);
    return Response.json({ states, history, toLearn, realTest, linkCheck, reasoning });
  } catch (err) {
    return serverError(err, "Level Up error");
  }
}

// { action: "questions", skill, real }      → next batch at your current difficulty; real: a due real-test passage goes first
// { action: "answer", skill, correct, stem, practice, … } → updated score; practice: answered in Level Up itself; reasoning adds words, seconds, difficulty, field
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
      const due = SKILL_BY_ID[skill].area === "reasoning" ? dueLinkQuestions : (uid: string) => dueQuestions(uid, skill);
      const real = body.real ? await due(user.uid).catch(() => []) : [];
      if (real.length) return Response.json({ questions: real });
      const state = await getState(user.uid, skill);
      const difficulty = difficultyFor(state.score);
      const questions = await generateQuestions(skill, difficulty, 5, state.recent, user.uid);
      if (!questions.length) return Response.json({ error: "The AI didn't return usable questions. Try again." }, { status: 502 });
      return Response.json({ difficulty, questions });
    }
    if (body.action === "answer") {
      if (!SKILL_BY_ID[skill]) return Response.json({ error: "Unknown skill" }, { status: 400 });
      const state = await recordAnswer(user.uid, skill, !!body.correct, String(body.stem ?? ""), body.practice === true);
      // The score is what matters; losing one timing isn't worth failing the answer.
      if (isReasoning(skill)) await logReasoning(user.uid, skill, !!body.correct, body).catch((e) => console.error("Reasoning log failed:", e));
      return Response.json(state);
    }
    if (body.action === "test-answer") {
      if (await recordLinkAnswer(user.uid, String(body.id), Number(body.choice))) return Response.json({ state: null });
      return Response.json({ state: await recordTestAnswer(user.uid, String(body.id), Number(body.choice)) });
    }
    if (body.action === "placement") {
      const inArea = LEVEL_SKILLS.filter((s) => s.area === (body.area as AreaId));
      // Skills added since you were placed get their own short test; the rest keep their scores.
      const states = await getStates(user.uid);
      const fresh = inArea.filter((s) => !states[s.id].placed && !states[s.id].answered);
      const skills = fresh.length ? fresh : inArea;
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
