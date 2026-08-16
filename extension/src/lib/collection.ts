import { processImageFile, revokeItemUrls } from "../../../shared/image-processing";
import type { ImageItem } from "../../../shared/types";
import {
  clearImages,
  deleteImage,
  getAllImages,
  getOrder,
  notifyCollectionUpdated,
  putImage,
  setOrder,
  type StoredImage,
} from "./storage";

export interface CollectionItem extends ImageItem {
  name: string;
}

function extensionFromMime(mime: string) {
  if (mime.includes("jpeg") || mime.includes("jpg")) return "jpg";
  if (mime.includes("webp")) return "webp";
  return "png";
}

export async function storeProcessedFile(file: File) {
  const item = await processImageFile(file);
  try {
    const thumbnail = await fetch(item.thumbnailUrl).then((response) => response.blob());
    const record: StoredImage = {
      id: item.id,
      blob: file,
      thumbnail,
      name: file.name || `screenshot.${extensionFromMime(file.type)}`,
      mime: file.type || "image/png",
      width: item.width,
      height: item.height,
      rotation: item.rotation,
      crop: item.crop,
      createdAt: Date.now(),
    };
    await putImage(record);
    const order = await getOrder();
    const next = [...order.filter((id) => id !== item.id), item.id];
    await setOrder(next);
    await notifyCollectionUpdated(next.length);
    return item;
  } finally {
    revokeItemUrls(item);
  }
}

export async function addFiles(files: File[]) {
  const added: string[] = [];
  const errors: { name: string; reason: string }[] = [];
  for (const file of files) {
    try {
      await storeProcessedFile(file);
      added.push(file.name);
    } catch (error) {
      const reason =
        error && typeof error === "object" && "reason" in error
          ? String(error.reason)
          : "unreadable";
      errors.push({ name: file.name, reason });
    }
  }
  return { added: added.length, errors };
}

export async function addBlob(blob: Blob, name: string) {
  const type = blob.type || "image/png";
  const file = new File([blob], name, { type });
  await storeProcessedFile(file);
}

export async function loadCollection(): Promise<CollectionItem[]> {
  const [order, records] = await Promise.all([getOrder(), getAllImages()]);
  const byId = new Map(records.map((record) => [record.id, record]));
  const ordered = order.map((id) => byId.get(id)).filter((record): record is StoredImage => Boolean(record));
  const extras = records.filter((record) => !order.includes(record.id));
  return [...ordered, ...extras].map((record) => ({
    id: record.id,
    originalUrl: URL.createObjectURL(record.blob),
    thumbnailUrl: URL.createObjectURL(record.thumbnail),
    rotation: record.rotation,
    crop: record.crop,
    width: record.width,
    height: record.height,
    name: record.name,
  }));
}

export async function removeFromCollection(id: string) {
  await deleteImage(id);
  const order = (await getOrder()).filter((itemId) => itemId !== id);
  await setOrder(order);
  await notifyCollectionUpdated(order.length);
}

export async function reorderCollection(orderedIds: string[]) {
  await setOrder(orderedIds);
  await notifyCollectionUpdated(orderedIds.length);
}

export async function clearCollection() {
  await clearImages();
  await setOrder([]);
  await notifyCollectionUpdated(0);
}

export function revokeCollectionUrls(items: CollectionItem[]) {
  for (const item of items) {
    URL.revokeObjectURL(item.originalUrl);
    URL.revokeObjectURL(item.thumbnailUrl);
  }
}
