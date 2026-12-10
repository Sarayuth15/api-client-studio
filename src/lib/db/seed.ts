import { buildSampleBundles, buildSampleEnvironmentVariables } from "@/data/samples";
import { insertCollectionBundle } from "@/lib/db/collections-repo";
import { getDb, type AppDatabase } from "@/lib/db/database";
import { createEnvironment } from "@/lib/db/environments-repo";
import { getFlag, setFlag, updateSettings } from "@/lib/db/settings-repo";

const SEEDED_FLAG = "seeded-v1";

/**
 * Insert sample collections + a "Demo" environment on first launch.
 * Runs in one transaction: if the page is closed midway nothing is committed
 * and seeding is retried on the next visit; concurrent calls are serialized.
 */
export async function seedIfNeeded(db: AppDatabase = getDb()): Promise<boolean> {
  return db.transaction(
    "rw",
    [db.collections, db.folders, db.requests, db.environments, db.settings],
    async () => {
      if (await getFlag(SEEDED_FLAG, db)) return false;
      await addSampleData(db);
      await setFlag(SEEDED_FLAG, true, db);
      return true;
    },
  );
}

export async function addSampleData(db: AppDatabase = getDb()): Promise<void> {
  for (const bundle of buildSampleBundles()) await insertCollectionBundle(bundle, db);
  const env = await createEnvironment("Demo", buildSampleEnvironmentVariables(), false, db);
  await updateSettings({ activeEnvironmentId: env.id }, db);
}
