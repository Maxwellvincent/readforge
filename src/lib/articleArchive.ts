import { adminDb } from "@/lib/firebase/admin";
import type { Article } from "@/types";

// Every article the feeds show is kept in the public `articles` collection
// (server-written only, see firestore.rules), so the Library grows over time
// instead of showing only each feed's latest handful.
const COLLECTION = "articles";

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
