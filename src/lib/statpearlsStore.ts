// Full text of every StatPearls review, copied from the package NCBI publishes
// for software to download (one 2 GB archive, so it can't be read on demand).
// Kept server-side in Firestore: statpearls/{articleId}, gzipped XML without the
// reference list, about 95 MB in all. The copy refreshes itself: see importIfStale.
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { createGunzip, gunzipSync, gzipSync } from "node:zlib";
import { extract } from "tar-stream";
import { adminDb } from "@/lib/firebase/admin";

const LITARCH = "https://ftp.ncbi.nlm.nih.gov/pub/litarch";
const PACKAGE = /^([\w/]+\/statpearls_NBK430685\.tar\.gz),/m;

const REFRESH_MS = 30 * 86_400_000;
/** Longer than an import can run, so a stopped one is retried but never doubled. */
const LOCK_MS = 15 * 60_000;
const RETRY_MS = 60 * 60_000;

const reviews = () => adminDb().collection("statpearls");
const status = () => adminDb().collection("statpearlsMeta").doc("import");

/** The review's XML, or null when it hasn't been copied yet. */
export async function loadReviewXml(articleId: string): Promise<string | null> {
  const snap = await reviews().doc(articleId).get();
  const xml = snap.get("xml");
  return xml ? gunzipSync(xml as Buffer).toString("utf8") : null;
}

/** True while the first copy hasn't finished, so "missing" may just mean "not yet". */
export async function isFirstImport(): Promise<boolean> {
  return !(await status().get()).get("completedAt");
}

/** Take the import lock if a copy is due. Safe to call on every search. */
async function claim(now: number): Promise<boolean> {
  return adminDb().runTransaction(async (tx) => {
    const s = (await tx.get(status())).data() ?? {};
    const due =
      now - (s.completedAt ?? 0) > REFRESH_MS &&
      now - (s.startedAt ?? 0) > LOCK_MS &&
      now - (s.failedAt ?? 0) > RETRY_MS;
    if (due) tx.set(status(), { startedAt: now }, { merge: true });
    return due;
  });
}

export async function importIfStale(): Promise<void> {
  if (!(await claim(Date.now()))) return;
  try {
    const written = await importAll();
    await status().set({ completedAt: Date.now(), failedAt: null, written }, { merge: true });
  } catch (err) {
    console.error("StatPearls import failed:", err);
    await status().set({ failedAt: Date.now() }, { merge: true });
  }
}

/** Entries of the package's articles, one at a time: id and XML. */
export async function* readPackage(archive: Readable): AsyncGenerator<{ id: string; xml: string }> {
  const tar = extract();
  const gunzip = createGunzip();
  // pipe() doesn't forward errors; without this a dropped download would hang.
  archive.on("error", (e) => gunzip.destroy(e));
  gunzip.on("error", (e) => tar.destroy(e));
  archive.pipe(gunzip).pipe(tar);
  for await (const entry of tar) {
    const id = entry.header.name.match(/\/article-(\d+)\.nxml$/)?.[1];
    if (!id) {
      entry.resume();
      continue;
    }
    const chunks: Buffer[] = [];
    for await (const c of entry) chunks.push(c as Buffer);
    yield { id, xml: Buffer.concat(chunks).toString("utf8").replace(/<back>[\s\S]*<\/back>/, "") };
  }
}

/** Copy new and changed reviews; unchanged ones are skipped, so a retry resumes. */
async function importAll(): Promise<number> {
  const list = await fetch(`${LITARCH}/file_list.csv`, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  const path = list.ok ? (await list.text()).match(PACKAGE)?.[1] : undefined;
  if (!path) throw new Error("StatPearls package not found in NCBI's file list");

  const have = new Map((await reviews().select("sha").get()).docs.map((d) => [d.id, d.get("sha") as string]));
  const res = await fetch(`${LITARCH}/${path}`, { cache: "no-store" });
  if (!res.ok || !res.body) throw new Error(`StatPearls package returned ${res.status}`);

  const db = adminDb();
  const writer = db.bulkWriter();
  let written = 0;
  let failed = 0;
  for await (const { id, xml } of readPackage(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]))) {
    const sha = createHash("sha256").update(xml).digest("hex").slice(0, 16);
    if (have.get(id) === sha) continue;
    writer.set(reviews().doc(id), { sha, xml: gzipSync(xml) }).catch(() => { failed++; });
    // Send in rounds so a slow database can't pile up the whole archive in memory.
    if (++written % 400 === 0) await writer.flush();
  }
  await writer.close();
  if (failed) throw new Error(`${failed} StatPearls reviews could not be saved`);
  return written;
}
