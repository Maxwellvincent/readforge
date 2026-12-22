import { createLecture, deleteLecture, getLecture, listLectures, renameLecture, saveProgress } from "@/lib/training/lectures";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

// GET → your saved lectures (no text). GET ?id= → one lecture with its sections.
export async function GET(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      const lecture = await getLecture(user.uid, id);
      return lecture ? Response.json(lecture) : Response.json({ error: "Lecture not found" }, { status: 404 });
    }
    return Response.json({ lectures: await listLectures(user.uid) });
  } catch (err) {
    return serverError(err, "Lectures error");
  }
}

// { action: "create", title, domain, sections } | { action: "progress", id, done, weak } | { action: "rename", id, title } | { action: "delete", id }
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    if (body.action === "create") {
      if (!Array.isArray(body.sections) || !body.sections.length) return Response.json({ error: "No sections" }, { status: 400 });
      const id = await createLecture(user.uid, { title: String(body.title ?? ""), domain: body.domain === "nonmedical" ? "nonmedical" : "medical", sections: body.sections });
      return Response.json({ id });
    }
    const id = String(body.id ?? "");
    if (!id) return Response.json({ error: "Missing id" }, { status: 400 });
    if (body.action === "progress") await saveProgress(user.uid, id, body.done, body.weak);
    else if (body.action === "rename") await renameLecture(user.uid, id, String(body.title ?? ""));
    else if (body.action === "delete") await deleteLecture(user.uid, id);
    else return Response.json({ error: "Unknown action" }, { status: 400 });
    return Response.json({ ok: true });
  } catch (err) {
    return serverError(err, "Lectures error");
  }
}
