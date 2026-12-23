import { gradeExplanation, gradeSentence } from "@/lib/vocab/ai";
import {
  bestConcept,
  clozeMatches,
  gradeFromScore,
  needsNudge,
  nudgeText,
  previewIntervals,
  suggestExplain,
  type Grade,
} from "@/lib/vocab/schedule";
import { getWord, pickProgress, recordReview } from "@/lib/vocab/store";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Two steps, like an Anki card:
//   { action: "check", id, kind, answer } → score, feedback, suggested grade, next-review days per grade
//   { action: "rate", id, grade }         → FSRS reschedules the word
// "Explain it" also returns separate meaning and concept scores. If the meaning is missing from a
// promising answer it returns a nudge, and a second check with { addition, firstConcept } grades the fill-in.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    const w = await getWord(user.uid, body.id);
    if (!w) return Response.json({ error: "Word not found" }, { status: 404 });

    if (body.action === "rate") {
      const grade = Number(body.grade) as Grade;
      if (![1, 2, 3, 4].includes(grade)) return Response.json({ error: "Bad grade" }, { status: 400 });
      return Response.json({ word: await recordReview(user.uid, w.id, grade) });
    }

    const answer = String(body.answer ?? "");
    const intervals = await previewIntervals(pickProgress(w));

    if (body.kind !== "cloze" && body.kind !== "use") {
      const addition = String(body.addition ?? "").trim();
      const g = await gradeExplanation({ word: w.word, definition: w.definition, myMeaning: w.myMeaning, answer, addition });
      const first = typeof body.firstConcept === "number" ? body.firstConcept : null;
      const concept = addition ? bestConcept(first, g.concept) : g.concept;
      const { grade, why } = suggestExplain(g.meaning, concept, !!addition);
      return Response.json({
        explain: { ...g, concept },
        nudge: !addition && needsNudge(g.meaning, concept) ? nudgeText(w.word, w.roots ?? [], concept) : null,
        why,
        suggested: grade,
        intervals,
      });
    }

    let score: number;
    let feedback: string;
    if (body.kind === "cloze") {
      const ok = clozeMatches(w.word, answer);
      score = ok ? 85 : 0;
      feedback = ok ? "Right word." : `The word was "${w.word}".`;
    } else {
      ({ score, feedback } = await gradeSentence({ word: w.word, definition: w.definition, answer }));
    }
    return Response.json({
      score,
      feedback,
      suggested: gradeFromScore(score),
      intervals,
    });
  } catch (err) {
    return serverError(err, "Word review error");
  }
}
