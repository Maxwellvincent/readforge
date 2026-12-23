import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";

const ref = (uid: string, id: string) => adminDb().collection("users").doc(uid).collection("bookmarks").doc(id);
const validId = (id: unknown): id is string => typeof id === "string" && /^[^/]{1,200}$/.test(id) && !/^(\.{1,2}|__.*__)$/.test(id);

export async function GET(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  const id = new URL(request.url).searchParams.get("id");
  if (!validId(id)) return Response.json({ error: "Missing id" }, { status: 400 });
  try {
    return Response.json({ saved: (await ref(user.uid, id).get()).exists });
  } catch (err) {
    return serverError(err, "Bookmark error");
  }
}

/** { article, saved } -> save it, or remove it */
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const { article, saved } = await request.json();
    if (!validId(article?.id)) return Response.json({ error: "Missing article" }, { status: 400 });
    if (saved === false) {
      await ref(user.uid, article.id).delete();
      return Response.json({ saved: false });
    }
    const { sections: _sections, ...card } = article;
    void _sections;
    // StatPearls text is reloaded when opened; a copy here would go stale.
    if (String(article.id).startsWith("statpearls-")) card.content = "";
    if (JSON.stringify(card).length > 900_000) return Response.json({ error: "That article is too long to save." }, { status: 413 });
    await ref(user.uid, article.id).set({ articleData: card, savedAt: FieldValue.serverTimestamp() });
    return Response.json({ saved: true });
  } catch (err) {
    return serverError(err, "Bookmark error");
  }
}
