import { categorizeWords, classifyMeaning, defineWord } from "@/lib/vocab/ai";
import {
  addToInbox,
  deleteWord,
  listInbox,
  listWords,
  relearn,
  removeFromInbox,
  saveWord,
  setCategories,
  updateMeaning,
  wordId,
} from "@/lib/vocab/store";
import { meaningNudge } from "@/lib/vocab/shared";
import { addRootsFromWord } from "@/lib/vocab/roots";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Your Word Bank.
export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const [words, inbox] = await Promise.all([listWords(user.uid), listInbox(user.uid)]);
    return Response.json({ words, inbox });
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
      // Defined now, so it leaves "Saved for later".
      await removeFromInbox(user.uid, wordId(saved.word)).catch(() => {});
      // Its roots join your Roots deck.
      await addRootsFromWord(user.uid, saved.word, saved.roots).catch((e) => console.error("Root sync failed:", e));
      return Response.json(saved);
    }
    // One tap while reading: keep the word to define later (no meaning needed yet).
    if (body.action === "inbox") {
      const word = String(body.word ?? "").trim();
      if (!word || word.length > 60) return Response.json({ error: "Pick a word or short phrase." }, { status: 400 });
      return Response.json(await addToInbox(user.uid, { word, context: body.context, source: body.source }));
    }
    if (body.action === "inbox-remove") {
      await removeFromInbox(user.uid, String(body.id));
      return Response.json({ ok: true });
    }
    // Is your meaning the word itself, or only a cause or effect? A failed check never blocks saving.
    if (body.action === "check-meaning") {
      const word = String(body.word ?? "");
      const kind = await classifyMeaning({
        word,
        definition: String(body.definition ?? ""),
        myMeaning: String(body.myMeaning ?? ""),
      }).catch((e) => console.error("Meaning check failed:", e));
      return Response.json({ nudge: meaningNudge(word, kind) });
    }
    if (body.action === "meaning") {
      const myMeaning = String(body.myMeaning ?? "").trim();
      if (!myMeaning) return Response.json({ error: "Write the meaning in your own words first." }, { status: 400 });
      await updateMeaning(user.uid, body.id, myMeaning);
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
