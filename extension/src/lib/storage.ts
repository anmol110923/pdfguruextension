import type { CropRect, Rotation } from "../../../shared/types";

const DB_NAME = "pdfguru-collection";
const DB_VERSION = 1;
const STORE = "images";
const ORDER_KEY = "order";

export interface StoredImage {
  id: string;
  blob: Blob;
  thumbnail: Blob;
  name: string;
  mime: string;
  width: number;
  height: number;
  rotation: Rotation;
  crop: CropRect | null;
  createdAt: number;
}

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("storage"));
  });
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("storage"));
  });
}

export async function putImage(record: StoredImage) {
  const db = await openDb();
  try {
    await requestToPromise(db.transaction(STORE, "readwrite").objectStore(STORE).put(record));
  } finally {
    db.close();
  }
}

export async function getImage(id: string) {
  const db = await openDb();
  try {
    return requestToPromise<StoredImage | undefined>(
      db.transaction(STORE, "readonly").objectStore(STORE).get(id)
    );
  } finally {
    db.close();
  }
}

export async function getAllImages() {
  const db = await openDb();
  try {
    return requestToPromise<StoredImage[]>(
      db.transaction(STORE, "readonly").objectStore(STORE).getAll()
    );
  } finally {
    db.close();
  }
}

export async function deleteImage(id: string) {
  const db = await openDb();
  try {
    await requestToPromise(db.transaction(STORE, "readwrite").objectStore(STORE).delete(id));
  } finally {
    db.close();
  }
}

export async function clearImages() {
  const db = await openDb();
  try {
    await requestToPromise(db.transaction(STORE, "readwrite").objectStore(STORE).clear());
  } finally {
    db.close();
  }
}

export async function getOrder() {
  const result = await chrome.storage.local.get(ORDER_KEY);
  return Array.isArray(result[ORDER_KEY]) ? (result[ORDER_KEY] as string[]) : [];
}

export async function setOrder(order: string[]) {
  await chrome.storage.local.set({ [ORDER_KEY]: order });
}

export async function updateBadge(count: number) {
  const text = count > 0 ? String(count) : "";
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: "#3d4a8a" });
  try {
    await chrome.action.setBadgeTextColor({ color: "#ffffff" });
  } catch {
    // Older Chrome builds may not support badge text color.
  }
}

export async function notifyCollectionUpdated(count: number) {
  await updateBadge(count);
  try {
    await chrome.runtime.sendMessage({ type: "COLLECTION_UPDATED", count });
  } catch {
    // Popup may be closed.
  }
}
