import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { saveSession, type AttemptIn, type RecallIn } from "@/lib/training/store";

export const dynamic = "force-dynamic";

// Save a finished training session with its scored skill attempts and
// any items to recall again tomorrow.
export async function POST(request: Request) {
  const { user } = await requireUser();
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
    const sessionId = await saveSession(user.uid, body);
    return Response.json({ ok: true, sessionId });
  } catch (err) {
    return serverError(err, "Training save error");
  }
}
