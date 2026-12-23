import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { logReading } from "@/lib/reading/log";
import { countsForLevel, MIN_LEVEL_WORDS, nextTarget } from "@/lib/speed/passage";

export const dynamic = "force-dynamic";

// Logs a speed-reading result server-side. The browser Firestore write could
// hang forever on "Saving..." when its connection never confirmed the write.
//   { wpm, mode, rampTo?, title?, words? }        -> new result, returns { id, logId }
//   { id, comprehensionScore } -> adds the quiz score afterwards (log entry via /api/reading/log)
//   { action: "levelUp", id, comprehensionScore }  -> moves Current up after a passed quiz on a long enough text
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    const userRef = adminDb().collection("users").doc(user.uid);

    if (body.action === "levelUp") {
      if (typeof body.id !== "string" || !body.id) return Response.json({ error: "Save this run first." }, { status: 400 });
      const run = await userRef.collection("wpmTests").doc(body.id.slice(0, 100)).get();
      const wpm = Number(run.get("wpm"));
      if (!(wpm > 0)) return Response.json({ error: "Save this run first." }, { status: 400 });
      if (!countsForLevel(run.get("words"))) {
        return Response.json({ error: `Texts under ${MIN_LEVEL_WORDS} words are practice only.` }, { status: 400 });
      }
      if (!(Number(body.comprehensionScore) >= 70)) return Response.json({ error: "Needs 70% on the quiz." }, { status: 400 });
      const next = nextTarget(wpm);
      await userRef.set({ currentWpm: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return Response.json({ ok: true, currentWpm: next });
    }

    if (typeof body.id === "string" && typeof body.comprehensionScore === "number") {
      const score = Math.max(0, Math.min(100, Math.round(body.comprehensionScore)));
      await userRef.collection("wpmTests").doc(body.id.slice(0, 100)).set({ comprehensionScore: score }, { merge: true });
      return Response.json({ ok: true });
    }

    const wpm = Math.round(Number(body.wpm));
    const mode = ["normal", "rsvp", "focus"].includes(body.mode) ? body.mode : "rsvp";
    if (!(wpm > 0 && wpm < 5000)) return Response.json({ error: "Invalid WPM" }, { status: 400 });
    const score = body.comprehensionScore;
    const rampTo = Number(body.rampTo) > wpm && Number(body.rampTo) < 5000 ? Math.round(Number(body.rampTo)) : null;
    const ref = await userRef.collection("wpmTests").add({
      wpm,
      rampTo,
      comprehensionScore: typeof score === "number" ? Math.round(score) : null,
      articleId: typeof body.articleId === "string" ? body.articleId.slice(0, 200) : null,
      words: typeof body.words === "number" ? Math.round(body.words) : null,
      mode,
      testedAt: FieldValue.serverTimestamp(),
    });
    const logId = await logReading(user.uid, {
      kind: "rsvp",
      title: body.title,
      articleId: body.articleId,
      words: body.words,
      wpm,
      rampTo,
    });
    return Response.json({ ok: true, id: ref.id, logId });
  } catch (err) {
    return serverError(err, "Speed save error");
  }
}
