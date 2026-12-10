import { z } from "zod";
import { getDb, type AppDatabase } from "@/lib/db/database";
import { getSettings } from "@/lib/db/settings-repo";
import { formatZodError, normalizeRequest } from "@/lib/import-export/native";
import { stripEnvironmentSecrets, stripRequestSecrets } from "@/lib/secrets/secrets";
import {
  appSettingsSchema,
  collectionSchema,
  environmentSchema,
  folderSchema,
  historyEntrySchema,
} from "@/lib/types";

export const BACKUP_FORMAT = "api-client-studio-backup";

const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(1),
  createdAt: z.string(),
  includesSecrets: z.boolean(),
  data: z.object({
    collections: z.array(collectionSchema),
    folders: z.array(folderSchema),
    requests: z.array(z.unknown()),
    environments: z.array(environmentSchema),
    history: z.array(historyEntrySchema).default([]),
    settings: appSettingsSchema.partial().default({}),
  }),
});

/** Full browser-data backup. Secrets are excluded unless explicitly included. */
export async function createBackup(
  options: { includeSecrets?: boolean } = {},
  db: AppDatabase = getDb(),
): Promise<string> {
  const includeSecrets = options.includeSecrets ?? false;
  const [collections, folders, requests, environments, history, settings] = await Promise.all([
    db.collections.toArray(),
    db.folders.toArray(),
    db.requests.toArray(),
    db.environments.toArray(),
    db.history.toArray(),
    getSettings(db),
  ]);
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: 1,
      createdAt: new Date().toISOString(),
      includesSecrets: includeSecrets,
      data: {
        collections,
        folders,
        requests: includeSecrets ? requests : requests.map(stripRequestSecrets),
        environments: includeSecrets ? environments : environments.map(stripEnvironmentSecrets),
        history,
        settings: { ...settings, persistSecrets: false },
      },
    },
    null,
    2,
  );
}

/** Replace all local data with a backup. */
export async function restoreBackup(
  text: string,
  db: AppDatabase = getDb(),
): Promise<{ collections: number; environments: number }> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("Backup file is not valid JSON.");
  }
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) throw new Error(`Invalid backup file - ${formatZodError(parsed.error)}`);
  const { data } = parsed.data;
  const requests = data.requests.map(normalizeRequest);
  await db.transaction(
    "rw",
    [db.collections, db.folders, db.requests, db.environments, db.history, db.settings],
    async () => {
      await Promise.all([
        db.collections.clear(),
        db.folders.clear(),
        db.requests.clear(),
        db.environments.clear(),
        db.history.clear(),
      ]);
      await db.collections.bulkAdd(data.collections);
      await db.folders.bulkAdd(data.folders);
      await db.requests.bulkAdd(requests);
      await db.environments.bulkAdd(data.environments);
      await db.history.bulkAdd(data.history);
      const current = await getSettings(db);
      await db.settings.put({
        key: "app",
        value: { ...current, ...data.settings, persistSecrets: current.persistSecrets },
      });
    },
  );
  return { collections: data.collections.length, environments: data.environments.length };
}

/** Delete every locally stored record. */
export async function wipeAllData(db: AppDatabase = getDb()): Promise<void> {
  await db.transaction(
    "rw",
    [db.collections, db.folders, db.requests, db.environments, db.history, db.settings],
    async () => {
      await Promise.all([
        db.collections.clear(),
        db.folders.clear(),
        db.requests.clear(),
        db.environments.clear(),
        db.history.clear(),
        db.settings.clear(),
      ]);
      // Keep the "seeded" flag so sample data does not reappear after a wipe.
      await db.settings.put({ key: "flag:seeded-v1", value: true });
    },
  );
}
