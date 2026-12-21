import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

// Logs a speed-reading result server-side. The browser Firestore write could
// hang forever on "Saving..." when its connection never confirmed the write.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    const wpm = Math.round(Number(body.wpm));
    const mode = ["normal", "rsvp", "focus"].includes(body.mode) ? body.mode : "rsvp";
    if (!(wpm > 0 && wpm < 5000)) return Response.json({ error: "Invalid WPM" }, { status: 400 });
    const score = body.comprehensionScore;
    await adminDb()
      .collection("users")
      .doc(user.uid)
      .collection("wpmTests")
      .add({
        wpm,
        comprehensionScore: typeof score === "number" ? Math.round(score) : null,
        articleId: typeof body.articleId === "string" ? body.articleId.slice(0, 200) : null,
        mode,
        testedAt: FieldValue.serverTimestamp(),
      });
    return Response.json({ ok: true });
  } catch (err) {
    return serverError(err, "Speed save error");
  }
}
