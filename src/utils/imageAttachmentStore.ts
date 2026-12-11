export type StoredImageAttachment = { name: string; url: string };
type AttachmentMap = Record<string, StoredImageAttachment[]>;

const DB_NAME = "bravera-local-image-attachments";
const STORE = "by-owner";

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "owner" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open attachment storage"));
  });
}

export async function loadImageAttachments(owner: string): Promise<AttachmentMap> {
  const db = await openStore();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(owner);
    request.onsuccess = () => { resolve((request.result?.images || {}) as AttachmentMap); db.close(); };
    request.onerror = () => { reject(request.error); db.close(); };
  });
}

export async function saveImageAttachments(owner: string, images: AttachmentMap): Promise<void> {
  const db = await openStore();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put({ owner, images });
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error); };
    transaction.onabort = () => { db.close(); reject(transaction.error); };
  });
}
