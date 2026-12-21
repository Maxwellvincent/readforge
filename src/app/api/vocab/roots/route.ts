import { listWords } from "@/lib/vocab/store";
import { addRootsFromWord, listRoots, reviewRoot, startRoots } from "@/lib/vocab/roots";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

// Your roots deck (only the roots you've started or met in your words).
export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    return Response.json({ roots: await listRoots(user.uid) });
  } catch (err) {
    return serverError(err, "Roots error");
  }
}

// { action: "start", ids } | { action: "review", id, grade } | { action: "sync" } (roots from saved words)
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    if (body.action === "start") {
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 30);
      return Response.json({ started: await startRoots(user.uid, ids) });
    }
    if (body.action === "review") {
      const grade = Number(body.grade);
      if (![1, 2, 3, 4].includes(grade)) return Response.json({ error: "Bad grade" }, { status: 400 });
      const r = await reviewRoot(user.uid, String(body.id), grade as 1 | 2 | 3 | 4);
      return r ? Response.json(r) : Response.json({ error: "Not found" }, { status: 404 });
    }
    if (body.action === "sync") {
      const words = await listWords(user.uid);
      for (const w of words) await addRootsFromWord(user.uid, w.word, w.roots ?? []);
      return Response.json({ synced: words.length });
    }
    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return serverError(err, "Roots error");
  }
}
