import { createBook, listBooks } from "@/lib/books/store";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    return Response.json({ books: await listBooks(user.uid) });
  } catch (err) {
    return serverError(err, "Books error");
  }
}

// Start a book; chapters follow in batches via /api/books/[id].
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const { title, author, format, chapterCount } = await request.json();
    const n = Number(chapterCount);
    if (!title || !(n > 0 && n <= 2000)) return Response.json({ error: "Missing title or chapters" }, { status: 400 });
    return Response.json(await createBook(user.uid, { title: String(title), author, format: format === "pdf" ? "pdf" : format === "text" ? "text" : "epub", chapterCount: n }));
  } catch (err) {
    return serverError(err, "Books error");
  }
}
