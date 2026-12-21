import { addChapters, deleteBook, getBook, savePosition } from "@/lib/books/store";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const book = await getBook(user.uid, (await params).id);
    return book ? Response.json(book) : Response.json({ error: "Not found" }, { status: 404 });
  } catch (err) {
    return serverError(err, "Book error");
  }
}

// { action: "chapters", start, chapters } | { action: "position", chapter, paragraph }
export async function POST(request: Request, { params }: Ctx) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const { id } = await params;
    const body = await request.json();
    if (body.action === "chapters") {
      const chapters = Array.isArray(body.chapters) ? body.chapters : [];
      return Response.json(
        await addChapters(
          user.uid,
          id,
          Number(body.start) || 0,
          chapters.map((c: { title?: string; text?: string }) => ({ title: String(c.title ?? "").slice(0, 200), text: String(c.text ?? "") }))
        )
      );
    }
    if (body.action === "position") {
      await savePosition(user.uid, id, Math.max(0, Number(body.chapter) || 0), Math.max(0, Number(body.paragraph) || 0));
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return serverError(err, "Book error");
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    await deleteBook(user.uid, (await params).id);
    return Response.json({ ok: true });
  } catch (err) {
    return serverError(err, "Book error");
  }
}
