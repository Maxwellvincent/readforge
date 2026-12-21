import { getChapter } from "@/lib/books/store";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const { id, n } = await params;
    const ch = await getChapter(user.uid, id, Number(n));
    return ch ? Response.json(ch) : Response.json({ error: "Chapter not found" }, { status: 404 });
  } catch (err) {
    return serverError(err, "Chapter error");
  }
}
