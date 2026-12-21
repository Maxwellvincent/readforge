import { adminDb } from "@/lib/firebase/admin";
import type { Article } from "@/types";
import { extractArticleText } from "@/lib/articleText";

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
    const slice = articles.slice(i, i + 400);
    const refs = slice.map((a) => db.collection(COLLECTION).doc(a.id));
    // Articles already checked keep their status; new (or pre-check) ones get one.
    const checked = new Set((await db.getAll(...refs)).filter((d) => d.exists && d.get("readable") !== undefined).map((d) => d.id));
    const batch = db.batch();
    slice.forEach((a, j) => {
      // Feeds give RFC 822 dates; store ISO so ordering by date works.
      const t = Date.parse(a.published_at);
      const published_at = Number.isNaN(t) ? now : new Date(t).toISOString();
      const data: Record<string, unknown> = { ...a, published_at, archived_at: now };
      delete data.readable;
      // A feed that carries the whole text is readable; others get checked.
      if (!checked.has(a.id)) data.readable = wordCount(a.content) >= 300 ? true : null;
      batch.set(refs[j], data, { merge: true });
    });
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

function wordCount(t: string) {
  return (t ?? "").split(/\s+/).filter(Boolean).length;
}

/** Remember whether a publisher let us fetch the full text. */
export async function markReadable(url: string, ok: boolean): Promise<void> {
  const db = adminDb();
  const snap = await db.collection(COLLECTION).where("source_url", "==", url).limit(5).get();
  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.update(d.ref, { readable: ok }));
  await batch.commit();
}

/** Check a few unchecked articles: can their full text actually be fetched? */
export async function verifyPending(max = 6): Promise<void> {
  const snap = await adminDb().collection(COLLECTION).where("readable", "==", null).limit(max).get();
  await Promise.all(
    snap.docs.map(async (d) => {
      const a = d.data() as Article;
      let ok = false;
      try {
        ok = (await extractArticleText(a.source_url, 6000)).wordCount >= 300;
      } catch {
        ok = false;
      }
      await d.ref.update({ readable: ok });
    })
  );
}

/**
 * Sources whose articles keep failing (e.g. a publisher that blocks servers):
 * at least 3 checked, none readable. Their unchecked articles are hidden too.
 */
export function blockedSources(articles: Article[]): Set<string> {
  const stats = new Map<string, { ok: number; bad: number }>();
  for (const a of articles) {
    const s = stats.get(a.source) ?? { ok: 0, bad: 0 };
    if (a.readable === true) s.ok++;
    if (a.readable === false) s.bad++;
    stats.set(a.source, s);
  }
  return new Set([...stats].filter(([, s]) => s.bad >= 3 && s.ok === 0).map(([k]) => k));
}

/** Only articles you can actually read in the app. */
export function readableOnly(articles: Article[]): Article[] {
  const blocked = blockedSources(articles);
  return articles.filter((a) => a.readable !== false && !(a.readable == null && blocked.has(a.source)));
}
