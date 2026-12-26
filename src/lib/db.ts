// IndexedDB: originalai, miniatiūros, peržiūros, ICC profiliai ir projekto parametrai.
export type StoreName = "originals" | "thumbs" | "previews" | "icc" | "meta";
const STORES: StoreName[] = ["originals", "thumbs", "previews", "icc", "meta"];

let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (typeof indexedDB === "undefined") return rej(new Error("IndexedDB nepalaikoma"));
    const r = indexedDB.open("kadruoklis", 1);
    r.onupgradeneeded = () => {
      for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  dbp.catch(() => (dbp = null));
  return dbp;
}

async function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((res, rej) => {
    const t = db.transaction(store, mode);
    const rq = fn(t.objectStore(store));
    t.oncomplete = () => res(rq.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export const dbPut = (s: StoreName, k: string, v: unknown) => tx(s, "readwrite", (o) => o.put(v, k)).catch(() => undefined);
export const dbGet = <T>(s: StoreName, k: string) => tx<T | undefined>(s, "readonly", (o) => o.get(k)).catch(() => undefined);
export const dbDel = (s: StoreName, k: string) => tx(s, "readwrite", (o) => o.delete(k)).catch(() => undefined);
export const dbClear = (s: StoreName) => tx(s, "readwrite", (o) => o.clear()).catch(() => undefined);
export const dbClearAll = () => Promise.all(STORES.map(dbClear));
