// « Mes images » : photos recadrées enregistrées uniquement sur cet appareil (IndexedDB).
export interface SavedImage {
  id: string;
  blob: Blob;
  createdAt: number;
}

const DB = 'mk-puzzle';
const STORE = 'images';
const MAX = 12;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listImages(): Promise<SavedImage[]> {
  try {
    const all = await tx<SavedImage[]>('readonly', (s) => s.getAll() as IDBRequest<SavedImage[]>);
    return all.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function saveImage(blob: Blob): Promise<void> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await tx('readwrite', (s) => s.put({ id, blob, createdAt: Date.now() }));
  const all = await listImages();
  for (const old of all.slice(MAX)) await removeImage(old.id);
}

export async function removeImage(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}
