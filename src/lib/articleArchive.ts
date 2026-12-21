import { adminDb } from "@/lib/firebase/admin";
import type { Article } from "@/types";

// Every article the feeds show is kept in the public `articles` collection
// (server-written only, see firestore.rules) for RETENTION_DAYS after it was
// last seen, so the Library holds a rolling two weeks instead of only each
// feed's latest handful. The best matches to your interests are kept for good
// separately (see lib/training/keepers.ts).
const COLLECTION = "articles";
export const RETENTION_DAYS = 14;

/** Drop archived articles not seen in the last RETENTION_DAYS. */
export async function pruneArchive(): Promise<number> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString();
  const db = adminDb();
  const snap = await db.collection(COLLECTION).where("archived_at", "<", cutoff).limit(400).get();
  if (snap.empty) return 0;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return snap.size;
}

export async function archiveArticles(articles: Article[]): Promise<void> {
  if (articles.length === 0) return;
  const db = adminDb();
  const now = new Date().toISOString();
  // Firestore batches hold at most 500 writes.
  for (let i = 0; i < articles.length; i += 400) {
    const batch = db.batch();
    for (const a of articles.slice(i, i + 400)) {
      // Feeds give RFC 822 dates; store ISO so ordering by date works.
      const t = Date.parse(a.published_at);
      const published_at = Number.isNaN(t) ? now : new Date(t).toISOString();
      batch.set(db.collection(COLLECTION).doc(a.id), { ...a, published_at, archived_at: now }, { merge: true });
    }
    await batch.commit();
  }
  await pruneArchive().catch((err) => console.error("Archive prune failed:", err));
}

/** Newest archived articles first. */
export async function listArchive(opts: { limit?: number; source?: string } = {}): Promise<Article[]> {
  let q = adminDb().collection(COLLECTION).orderBy("published_at", "desc");
  if (opts.source) {
    // Equality + orderBy on another field needs a composite index; filter in memory instead.
    const snap = await q.limit(1000).get();
    return snap.docs
      .map((d) => d.data() as Article)
      .filter((a) => a.source === opts.source)
      .slice(0, opts.limit ?? 300);
  }
  q = q.limit(opts.limit ?? 300);
  const snap = await q.get();
  return snap.docs.map((d) => d.data() as Article);
}

/** Archived articles whose title or excerpt contains every search word. */
export async function searchArchive(query: string, limit = 30): Promise<Article[]> {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (words.length === 0) return [];
  const all = await listArchive({ limit: 1000 });
  return all.filter((a) => words.every((w) => `${a.title} ${a.excerpt} ${a.source}`.toLowerCase().includes(w))).slice(0, limit);
}
