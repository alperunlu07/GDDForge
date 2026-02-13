// Local-only media storage (IndexedDB)
// Stores uploaded media in the browser; nothing is sent to a server.

export type MediaKind = "image" | "video" | "audio";

export interface MediaRecord {
  id: string;
  kind: MediaKind;
  filename: string;
  mimeType: string;
  createdAt: number;
  blob: Blob;
}

const DB_NAME = "gddforge";
const DB_VERSION = 1;
const STORE_NAME = "media";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putMedia(record: MediaRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.objectStore(STORE_NAME).put(record);
  });
  db.close();
}

export async function getMedia(id: string): Promise<MediaRecord | null> {
  const db = await openDb();
  const result = await new Promise<MediaRecord | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    tx.onerror = () => reject(tx.error);
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve((req.result as MediaRecord) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

export async function deleteMedia(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.objectStore(STORE_NAME).delete(id);
  });
  db.close();
}

export function makeMediaUrl(id: string): string {
  return `gddforge-media://${id}`;
}

export function parseMediaUrl(url: string): string | null {
  const m = url.match(/^gddforge-media:\/\/([a-f0-9-]+)$/i);
  return m ? m[1] : null;
}
