// Roots deck storage: users/{uid}/roots/{id}, scheduled by FSRS like the Word Bank.
import { adminDb } from "@/lib/firebase/admin";
import { ROOTS, type RootCard } from "./roots-data";
import { newProgress, review, type Grade, type WordProgress } from "./schedule";

export interface RootEntry extends RootCard, WordProgress {
  custom: boolean; // came from a word you looked up, not the core list
  fromWords: string[]; // your Word Bank words that use it
  startedAt: string;
}

const col = (uid: string) => adminDb().collection("users").doc(uid).collection("roots");

/** "hepat/o" → ["hepat"], "a-, an-" → ["a","an"], "-itis" → ["itis"]. */
function stems(part: string): string[] {
  return part
    .toLowerCase()
    .split(/[,;]/)
    .map((p) => p.split("/")[0].replace(/[^a-z]/g, ""))
    .filter(Boolean);
}

const STEM_INDEX = new Map<string, RootCard>();
for (const r of ROOTS) for (const s of stems(r.part)) if (!STEM_INDEX.has(s)) STEM_INDEX.set(s, r);

function matchCore(part: string): RootCard | null {
  for (const s of stems(part)) {
    const hit = STEM_INDEX.get(s) ?? STEM_INDEX.get(s.replace(/[oia]$/, "")) ?? STEM_INDEX.get(`${s}o`);
    if (hit) return hit;
    // "amnios" → amni/o: a longer form of a core stem.
    let best: RootCard | null = null;
    let len = 0;
    for (const [k, r] of STEM_INDEX) if (k.length >= 4 && k.length > len && s.startsWith(k)) [best, len] = [r, k.length];
    if (best) return best;
  }
  return null;
}

export async function listRoots(uid: string): Promise<RootEntry[]> {
  const snap = await col(uid).limit(2000).get();
  return snap.docs.map((d) => ({ ...(d.data() as RootEntry), id: d.id }));
}

/** Start learning core roots: they're due right away for a first quiz. */
export async function startRoots(uid: string, ids: string[]): Promise<number> {
  const cards = ids.map((id) => ROOTS.find((r) => r.id === id)).filter((r): r is RootCard => !!r);
  if (!cards.length) return 0;
  const refs = cards.map((c) => col(uid).doc(c.id));
  const existing = new Set((await adminDb().getAll(...refs)).filter((d) => d.exists).map((d) => d.id));
  const batch = adminDb().batch();
  const now = new Date();
  let n = 0;
  for (const c of cards) {
    if (existing.has(c.id)) continue;
    const p = await newProgress(now);
    batch.set(col(uid).doc(c.id), { ...c, ...p, dueAt: now.toISOString(), fsrs: { ...p.fsrs, dueAt: now.toISOString() }, custom: false, fromWords: [], startedAt: now.toISOString() });
    n++;
  }
  if (n) await batch.commit();
  return n;
}

export async function reviewRoot(uid: string, id: string, grade: Grade): Promise<RootEntry | null> {
  const ref = col(uid).doc(id);
  const d = await ref.get();
  if (!d.exists) return null;
  const r = d.data() as RootEntry;
  const next = await review(r, grade);
  await ref.update({ ...next });
  return { ...r, ...next, id };
}

/**
 * Every root in a word you save joins the deck: a core root gets the word as an
 * example; a root that isn't in the core list is added as your own card.
 */
export async function addRootsFromWord(uid: string, word: string, roots: { part: string; meaning: string; origin: string }[]) {
  const now = new Date();
  for (const r of roots.slice(0, 6)) {
    if (!r?.part || !r?.meaning) continue;
    const core = matchCore(r.part);
    const id = core?.id ?? `c-${stems(r.part)[0] ?? ""}`;
    if (id === "c-") continue;
    const ref = col(uid).doc(id);
    const d = await ref.get();
    if (d.exists) {
      const fromWords = (d.get("fromWords") as string[] | undefined) ?? [];
      if (!fromWords.includes(word)) await ref.update({ fromWords: [...fromWords, word].slice(-12) });
      continue;
    }
    const base: RootCard = core ?? {
      id,
      part: r.part.trim().slice(0, 30),
      kind: r.part.trim().startsWith("-") ? "suffix" : r.part.trim().endsWith("-") ? "prefix" : "root",
      meaning: r.meaning.trim().slice(0, 80),
      origin: (r.origin || "").slice(0, 30) || "—",
      examples: [word],
      group: "Cells, tissue & disease",
    };
    // You just met it in a word, so the first quiz is tomorrow.
    await ref.set({ ...base, ...(await newProgress(now)), custom: !core, fromWords: [word], startedAt: now.toISOString() });
  }
}
