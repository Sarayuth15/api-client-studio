import { getDb, type AppDatabase } from "@/lib/db/database";
import { appSettingsSchema, DEFAULT_APP_SETTINGS, type AppSettings } from "@/lib/types";

const SETTINGS_KEY = "app";

export async function getSettings(db: AppDatabase = getDb()): Promise<AppSettings> {
  const record = await db.settings.get(SETTINGS_KEY);
  const merged = {
    ...DEFAULT_APP_SETTINGS,
    ...((record?.value as Partial<AppSettings> | undefined) ?? {}),
  };
  const parsed = appSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_APP_SETTINGS;
}

export async function updateSettings(
  patch: Partial<AppSettings>,
  db: AppDatabase = getDb(),
): Promise<AppSettings> {
  const current = await getSettings(db);
  const next = appSettingsSchema.parse({ ...current, ...patch });
  await db.settings.put({ key: SETTINGS_KEY, value: next });
  return next;
}

export async function getFlag(key: string, db: AppDatabase = getDb()): Promise<boolean> {
  return (await db.settings.get(`flag:${key}`))?.value === true;
}

export async function setFlag(
  key: string,
  value: boolean,
  db: AppDatabase = getDb(),
): Promise<void> {
  await db.settings.put({ key: `flag:${key}`, value });
}
