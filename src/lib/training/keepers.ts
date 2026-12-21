// Articles and papers kept for good: in every 2-week phase, the 10 items that
// best match your interests are saved under users/{uid}/keptItems. Everything
// else in the shared archive expires after 2 weeks (see lib/articleArchive.ts).
import { adminDb } from "@/lib/firebase/admin";
import { encodeDocId } from "@/lib/db/ids";
import type { FeedItem } from "./fresh";

export const KEEP_PER_PHASE = 10;
const PHASE_DAYS = 14;

export interface KeptItem extends FeedItem {
  phase: number;
  keptAt: string;
}

function kept(uid: string) {
  return adminDb().collection("users").doc(uid).collection("keptItems");
}

export function currentPhase(now = Date.now()) {
  return Math.floor(now / (PHASE_DAYS * 86_400_000));
}

/** Fold today's matches into this phase's top 10. */
export async function keepTop(uid: string, candidates: FeedItem[]): Promise<void> {
  const phase = currentPhase();
  const col = kept(uid);
  const existing = (await col.where("phase", "==", phase).get()).docs.map((d) => ({ ref: d.ref, item: d.data() as KeptItem }));
  const byKey = new Map<string, FeedItem & { score: number }>();
  for (const { item } of existing) byKey.set(item.key, { ...item, score: item.score ?? 0 });
  for (const c of candidates) {
    if ((c.score ?? 0) <= 0) continue;
    const prev = byKey.get(c.key);
    if (!prev || (c.score ?? 0) > prev.score) byKey.set(c.key, { ...c, score: c.score ?? 0 });
  }
  const top = [...byKey.values()].sort((a, b) => b.score - a.score).slice(0, KEEP_PER_PHASE);
  const topKeys = new Set(top.map((t) => t.key));

  const batch = adminDb().batch();
  for (const { ref, item } of existing) if (!topKeys.has(item.key)) batch.delete(ref);
  const existingKeys = new Set(existing.map((e) => e.item.key));
  const now = new Date().toISOString();
  for (const t of top) {
    if (existingKeys.has(t.key)) continue;
    batch.set(col.doc(encodeDocId(t.key)), { ...t, phase, keptAt: now });
  }
  await batch.commit();
}

export async function listKept(uid: string, limit = 200): Promise<KeptItem[]> {
  const snap = await kept(uid).orderBy("keptAt", "desc").limit(limit).get();
  return snap.docs.map((d) => d.data() as KeptItem);
}
