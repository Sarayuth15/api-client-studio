import Dexie, { type Table } from "dexie";
import type { ApiRequest, Collection, Environment, Folder, HistoryEntry } from "@/lib/types";

export interface SettingRecord {
  key: string;
  value: unknown;
}

export const DB_NAME = "api-client-studio";
export const DB_VERSION = 2;

/**
 * IndexedDB schema (Dexie). Only indexed fields are listed in `stores()`.
 *
 * Migrations:
 *  v1 - initial schema.
 *  v2 - adds `status`/`outcome` indexes to history and backfills
 *       `description` on collections created by v1.
 */
export class AppDatabase extends Dexie {
  collections!: Table<Collection, string>;
  folders!: Table<Folder, string>;
  requests!: Table<ApiRequest, string>;
  environments!: Table<Environment, string>;
  history!: Table<HistoryEntry, string>;
  settings!: Table<SettingRecord, string>;

  constructor(name: string = DB_NAME) {
    super(name);

    this.version(1).stores({
      collections: "id, order, name",
      folders: "id, collectionId, parentId, order",
      requests: "id, collectionId, folderId, order, updatedAt",
      environments: "id, name",
      history: "id, timestamp, method",
      settings: "key",
    });

    this.version(2)
      .stores({
        collections: "id, order, name",
        folders: "id, collectionId, parentId, order",
        requests: "id, collectionId, folderId, order, updatedAt",
        environments: "id, name",
        history: "id, timestamp, method, status, outcome",
        settings: "key",
      })
      .upgrade(async (tx) => {
        await tx
          .table("collections")
          .toCollection()
          .modify((c: Partial<Collection>) => {
            if (typeof c.description !== "string") c.description = "";
          });
        await tx
          .table("history")
          .toCollection()
          .modify((h: Partial<HistoryEntry>) => {
            if (!h.outcome) h.outcome = (h.status ?? 0) > 0 ? "success" : "error";
          });
      });
  }
}

let instance: AppDatabase | null = null;

export function getDb(): AppDatabase {
  if (!instance) instance = new AppDatabase();
  return instance;
}

/** Replace the singleton (used by tests). */
export function setDb(db: AppDatabase | null): void {
  instance = db;
}

export type DbStatus = { state: "ready" } | { state: "error"; message: string };

/** Open the database and translate common failures into friendly messages. */
export async function openDatabase(db: AppDatabase = getDb()): Promise<DbStatus> {
  if (typeof indexedDB === "undefined") {
    return {
      state: "error",
      message: "IndexedDB is not available in this browser. Data cannot be saved.",
    };
  }
  try {
    if (!db.isOpen()) await db.open();
    return { state: "ready" };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    let message = "Could not open the local database.";
    if (name === "VersionError")
      message =
        "The local database was created by a newer version of the app. Clear site data or update the app.";
    else if (name === "QuotaExceededError")
      message = "Browser storage is full. Free up space or clear old history.";
    else if (name === "InvalidStateError" || name === "MissingAPIError")
      message =
        "IndexedDB is blocked (private browsing or disabled site data). Data cannot be saved.";
    return {
      state: "error",
      message: `${message}${error instanceof Error && error.message ? ` (${error.message})` : ""}`,
    };
  }
}
