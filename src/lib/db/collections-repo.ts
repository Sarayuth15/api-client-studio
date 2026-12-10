import { getDb, type AppDatabase } from "@/lib/db/database";
import { cloneRequest } from "@/lib/request/factory";
import {
  forgetRequestSecrets,
  restoreRequestSecrets,
  sanitizeRequestForStorage,
} from "@/lib/secrets/secrets";
import type { ApiRequest, Collection, Folder } from "@/lib/types";
import { createId } from "@/lib/utils";

/* ------------------------------- Collections ------------------------------ */

export async function listCollections(db: AppDatabase = getDb()): Promise<Collection[]> {
  return db.collections.orderBy("order").toArray();
}

export async function createCollection(
  name: string,
  description = "",
  db: AppDatabase = getDb(),
): Promise<Collection> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Collection name is required.");
  const last = await db.collections.orderBy("order").last();
  const now = Date.now();
  const collection: Collection = {
    id: createId(),
    name: trimmed,
    description,
    order: (last?.order ?? -1) + 1,
    createdAt: now,
    updatedAt: now,
  };
  await db.collections.add(collection);
  return collection;
}

export async function updateCollection(
  id: string,
  patch: Partial<Pick<Collection, "name" | "description">>,
  db: AppDatabase = getDb(),
): Promise<void> {
  if (patch.name !== undefined && !patch.name.trim())
    throw new Error("Collection name is required.");
  await db.collections.update(id, { ...patch, name: patch.name?.trim(), updatedAt: Date.now() });
}

export async function deleteCollection(id: string, db: AppDatabase = getDb()): Promise<void> {
  await db.transaction("rw", db.collections, db.folders, db.requests, async () => {
    const requests = await db.requests.where("collectionId").equals(id).toArray();
    requests.forEach((r) => forgetRequestSecrets(r.id));
    await db.requests.where("collectionId").equals(id).delete();
    await db.folders.where("collectionId").equals(id).delete();
    await db.collections.delete(id);
  });
}

/* --------------------------------- Folders -------------------------------- */

export async function listFolders(
  collectionId: string,
  db: AppDatabase = getDb(),
): Promise<Folder[]> {
  const folders = await db.folders.where("collectionId").equals(collectionId).toArray();
  return folders.sort((a, b) => a.order - b.order);
}

export async function createFolder(
  collectionId: string,
  parentId: string | null,
  name: string,
  db: AppDatabase = getDb(),
): Promise<Folder> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Folder name is required.");
  const siblings = (await listFolders(collectionId, db)).filter((f) => f.parentId === parentId);
  const now = Date.now();
  const folder: Folder = {
    id: createId(),
    collectionId,
    parentId,
    name: trimmed,
    order: siblings.reduce((max, f) => Math.max(max, f.order), -1) + 1,
    createdAt: now,
    updatedAt: now,
  };
  await db.folders.add(folder);
  return folder;
}

export async function renameFolder(
  id: string,
  name: string,
  db: AppDatabase = getDb(),
): Promise<void> {
  if (!name.trim()) throw new Error("Folder name is required.");
  await db.folders.update(id, { name: name.trim(), updatedAt: Date.now() });
}

/** Collect a folder and all of its descendants. */
function descendantFolderIds(rootId: string, folders: readonly Folder[]): string[] {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) {
    folders.filter((f) => f.parentId === ids[i]).forEach((f) => ids.push(f.id));
  }
  return ids;
}

export async function deleteFolder(id: string, db: AppDatabase = getDb()): Promise<void> {
  await db.transaction("rw", db.folders, db.requests, async () => {
    const folder = await db.folders.get(id);
    if (!folder) return;
    const all = await db.folders.where("collectionId").equals(folder.collectionId).toArray();
    const ids = descendantFolderIds(id, all);
    const requests = await db.requests.where("folderId").anyOf(ids).toArray();
    requests.forEach((r) => forgetRequestSecrets(r.id));
    await db.requests.bulkDelete(requests.map((r) => r.id));
    await db.folders.bulkDelete(ids);
  });
}

/* -------------------------------- Requests -------------------------------- */

export async function listRequests(
  collectionId: string,
  db: AppDatabase = getDb(),
): Promise<ApiRequest[]> {
  const requests = await db.requests.where("collectionId").equals(collectionId).toArray();
  return requests.sort((a, b) => a.order - b.order);
}

export async function getRequest(
  id: string,
  db: AppDatabase = getDb(),
): Promise<ApiRequest | undefined> {
  const request = await db.requests.get(id);
  return request ? restoreRequestSecrets(request) : undefined;
}

async function nextRequestOrder(
  collectionId: string,
  folderId: string | null,
  db: AppDatabase,
): Promise<number> {
  const siblings = (await listRequests(collectionId, db)).filter((r) => r.folderId === folderId);
  return siblings.reduce((max, r) => Math.max(max, r.order), -1) + 1;
}

/**
 * Insert or update a request. Secrets are stripped unless the user granted
 * consent (`persistSecrets`); stripped secrets stay available in memory.
 */
export async function saveRequest(
  request: ApiRequest,
  persistSecrets: boolean,
  db: AppDatabase = getDb(),
): Promise<ApiRequest> {
  if (!request.collectionId) throw new Error("Choose a collection to save the request into.");
  if (!request.name.trim()) throw new Error("Request name is required.");
  const existing = await db.requests.get(request.id);
  const moved =
    !existing ||
    existing.collectionId !== request.collectionId ||
    existing.folderId !== request.folderId;
  const order = moved
    ? await nextRequestOrder(request.collectionId, request.folderId, db)
    : existing.order;
  const toStore = sanitizeRequestForStorage(
    {
      ...request,
      name: request.name.trim(),
      order,
      updatedAt: Date.now(),
      createdAt: existing?.createdAt ?? request.createdAt,
    },
    persistSecrets,
  );
  await db.requests.put(toStore);
  await db.collections.update(request.collectionId, { updatedAt: Date.now() });
  return toStore;
}

export async function renameRequest(
  id: string,
  name: string,
  db: AppDatabase = getDb(),
): Promise<void> {
  if (!name.trim()) throw new Error("Request name is required.");
  await db.requests.update(id, { name: name.trim(), updatedAt: Date.now() });
}

export async function duplicateRequest(
  id: string,
  db: AppDatabase = getDb(),
): Promise<ApiRequest | undefined> {
  const original = await db.requests.get(id);
  if (!original || !original.collectionId) return undefined;
  const now = Date.now();
  const copy: ApiRequest = {
    ...cloneRequest(original),
    id: createId(),
    name: `${original.name} (copy)`,
    order: await nextRequestOrder(original.collectionId, original.folderId, db),
    createdAt: now,
    updatedAt: now,
  };
  await db.requests.add(copy);
  return copy;
}

export async function deleteRequest(id: string, db: AppDatabase = getDb()): Promise<void> {
  forgetRequestSecrets(id);
  await db.requests.delete(id);
}

export async function moveRequest(
  id: string,
  collectionId: string,
  folderId: string | null,
  db: AppDatabase = getDb(),
): Promise<void> {
  const order = await nextRequestOrder(collectionId, folderId, db);
  await db.requests.update(id, { collectionId, folderId, order, updatedAt: Date.now() });
}

/* -------------------------------- Ordering -------------------------------- */

async function swapOrder<T extends { id: string; order: number }>(
  siblings: T[],
  id: string,
  direction: -1 | 1,
  update: (id: string, order: number) => Promise<unknown>,
): Promise<boolean> {
  const sorted = [...siblings].sort((a, b) => a.order - b.order);
  const index = sorted.findIndex((s) => s.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= sorted.length) return false;
  // Normalise orders, then swap the two neighbours.
  const reordered = [...sorted];
  [reordered[index], reordered[target]] = [reordered[target]!, reordered[index]!];
  await Promise.all(reordered.map((item, i) => (item.order !== i ? update(item.id, i) : null)));
  return true;
}

export async function moveRequestInOrder(
  id: string,
  direction: -1 | 1,
  db: AppDatabase = getDb(),
): Promise<boolean> {
  const request = await db.requests.get(id);
  if (!request?.collectionId) return false;
  const siblings = (await listRequests(request.collectionId, db)).filter(
    (r) => r.folderId === request.folderId,
  );
  return db.transaction("rw", db.requests, () =>
    swapOrder(siblings, id, direction, (rid, order) => db.requests.update(rid, { order })),
  );
}

export async function moveFolderInOrder(
  id: string,
  direction: -1 | 1,
  db: AppDatabase = getDb(),
): Promise<boolean> {
  const folder = await db.folders.get(id);
  if (!folder) return false;
  const siblings = (await listFolders(folder.collectionId, db)).filter(
    (f) => f.parentId === folder.parentId,
  );
  return db.transaction("rw", db.folders, () =>
    swapOrder(siblings, id, direction, (fid, order) => db.folders.update(fid, { order })),
  );
}

export async function moveCollectionInOrder(
  id: string,
  direction: -1 | 1,
  db: AppDatabase = getDb(),
): Promise<boolean> {
  const all = await listCollections(db);
  return db.transaction("rw", db.collections, () =>
    swapOrder(all, id, direction, (cid, order) => db.collections.update(cid, { order })),
  );
}

/* ---------------------------------- Tree ---------------------------------- */

export interface CollectionBundle {
  collection: Collection;
  folders: Folder[];
  requests: ApiRequest[];
}

export async function getCollectionBundle(
  id: string,
  db: AppDatabase = getDb(),
): Promise<CollectionBundle | undefined> {
  const collection = await db.collections.get(id);
  if (!collection) return undefined;
  const [folders, requests] = await Promise.all([listFolders(id, db), listRequests(id, db)]);
  return { collection, folders, requests };
}

/** Insert a full collection bundle (used by import and sample data). */
export async function insertCollectionBundle(
  bundle: CollectionBundle,
  db: AppDatabase = getDb(),
): Promise<void> {
  const last = await db.collections.orderBy("order").last();
  await db.transaction("rw", db.collections, db.folders, db.requests, async () => {
    await db.collections.add({ ...bundle.collection, order: (last?.order ?? -1) + 1 });
    if (bundle.folders.length) await db.folders.bulkAdd(bundle.folders);
    if (bundle.requests.length) await db.requests.bulkAdd(bundle.requests);
  });
}
