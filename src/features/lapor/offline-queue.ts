export interface OfflineReportDraft {
  id: string;
  blob: Blob;
  name: string;
  type: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  source: "gps" | "manual";
  description: string;
  reporterName: string;
  createdAt: string;
}

const DB_NAME = "deras-lapor-drafts";
const DB_VERSION = 1;
const STORE_NAME = "drafts";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Penyimpanan draf lokal tidak tersedia di peramban ini."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Gagal membuka penyimpanan draf lokal."));
  });
}

export async function saveDraft(draft: OfflineReportDraft): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(draft);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Gagal menyimpan draf laporan."));
      tx.onabort = () => reject(tx.error ?? new Error("Penyimpanan draf dibatalkan."));
    });
  } finally {
    db.close();
  }
}

export async function listDrafts(): Promise<OfflineReportDraft[]> {
  if (typeof indexedDB === "undefined") return [];
  try {
    const db = await openDatabase();
    try {
      const items = await new Promise<OfflineReportDraft[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const request = tx.objectStore(STORE_NAME).getAll();
        request.onsuccess = () => resolve(Array.isArray(request.result) ? (request.result as OfflineReportDraft[]) : []);
        request.onerror = () => reject(request.error ?? new Error("Gagal membaca draf lokal."));
      });
      return items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function removeDraft(id: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Gagal menghapus draf."));
    });
  } finally {
    db.close();
  }
}
