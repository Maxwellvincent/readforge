import { categorizeWords, defineWord } from "@/lib/vocab/ai";
import { deleteWord, listWords, relearn, saveWord, setCategories, updateMeaning } from "@/lib/vocab/store";
import { addRootsFromWord } from "@/lib/vocab/roots";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Your Word Bank.
export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    return Response.json({ words: await listWords(user.uid) });
  } catch (err) {
    return serverError(err, "Word Bank error");
  }
}

// action "define": quick definition before saving. action "save": store it with your own meaning.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json();
    if (body.action === "define") {
      const word = String(body.word ?? "").trim();
      if (!word || word.length > 60) return Response.json({ error: "Enter a word or short phrase." }, { status: 400 });
      return Response.json(await defineWord(word, body.context));
    }
    if (body.action === "save") {
      if (!body.word || !String(body.myMeaning ?? "").trim()) {
        return Response.json({ error: "Write the meaning in your own words first." }, { status: 400 });
      }
      const saved = await saveWord(user.uid, body);
      // Its roots join your Roots deck.
      await addRootsFromWord(user.uid, saved.word, saved.roots).catch((e) => console.error("Root sync failed:", e));
      return Response.json(saved);
    }
    if (body.action === "meaning") {
      await updateMeaning(user.uid, body.id, String(body.myMeaning ?? ""));
      return Response.json({ ok: true });
    }
    // Words saved before categories existed get sorted in batches of 40.
    if (body.action === "categorize") {
      const todo = (await listWords(user.uid)).filter((w) => !w.category).slice(0, 40);
      const cats = await categorizeWords(todo.map((w) => ({ id: w.id, word: w.word, definition: w.definition })));
      if (Object.keys(cats).length) await setCategories(user.uid, cats);
      return Response.json({ categorized: Object.keys(cats).length });
    }
    // Move a word to another category/topic by hand.
    if (body.action === "category") {
      await setCategories(user.uid, { [String(body.id)]: { category: body.category, topic: body.topic } });
      return Response.json({ ok: true });
    }
    if (body.action === "relearn") {
      await relearn(user.uid, body.id);
      return Response.json({ ok: true });
    }
    if (body.action === "delete") {
      await deleteWord(user.uid, body.id);
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return serverError(err, "Word Bank error");
  }
}
