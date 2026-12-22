// Lecture PDFs live only in this browser (IndexedDB), never on our servers: they're often copyrighted course
// material, and keeping them on-device costs nothing. The slides show on any device you've added the PDF to.
const DB = "readforge-lectures";
const STORE = "pdfs";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export const savePdf = (lectureId: string, pdf: Blob) => run("readwrite", (s) => s.put(pdf, lectureId)).then(() => undefined);
export const getPdf = (lectureId: string) => run<Blob | undefined>("readonly", (s) => s.get(lectureId)).catch(() => undefined);
export const deletePdf = (lectureId: string) => run("readwrite", (s) => s.delete(lectureId)).then(() => undefined).catch(() => undefined);
