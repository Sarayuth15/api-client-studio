import { getDb, type AppDatabase } from "@/lib/db/database";
import { createDefaultBody } from "@/lib/request/factory";
import { encodeQueryComponent } from "@/lib/request/url";
import { stripRequestSecrets } from "@/lib/secrets/secrets";
import type { ApiRequest, AppSettings, HistoryEntry } from "@/lib/types";
import { createId, maskSecrets } from "@/lib/utils";

export interface HistoryInput {
  request: ApiRequest;
  resolvedUrl: string;
  secretValues: readonly string[];
  status: number;
  statusText: string;
  durationMs: number;
  responseSize: number;
  outcome: HistoryEntry["outcome"];
}

/**
 * Build a privacy-preserving history entry: credentials and sensitive header
 * values are always removed, secret values are masked in the resolved URL and
 * the request body is only kept when the user enabled it. Response bodies are
 * never stored.
 */
export function buildHistoryEntry(
  input: HistoryInput,
  settings: Pick<AppSettings, "historyStoreBodies">,
): HistoryEntry {
  const stripped = stripRequestSecrets(input.request);
  const snapshot: ApiRequest = {
    ...stripped,
    body: settings.historyStoreBodies
      ? { ...stripped.body, multipart: stripped.body.multipart.map((f) => ({ ...f })) }
      : { ...createDefaultBody(), mode: stripped.body.mode },
  };
  return {
    id: createId(),
    timestamp: Date.now(),
    method: input.request.method,
    url: input.request.url,
    resolvedUrl: maskSecrets(
      input.resolvedUrl,
      input.secretValues.flatMap((s) => [s, encodeQueryComponent(s)]),
      "***",
    ),
    status: input.status,
    statusText: input.statusText,
    durationMs: Math.round(input.durationMs),
    responseSize: input.responseSize,
    outcome: input.outcome,
    request: snapshot,
  };
}

export async function addHistoryEntry(
  input: HistoryInput,
  settings: Pick<AppSettings, "historyEnabled" | "historyLimit" | "historyStoreBodies">,
  db: AppDatabase = getDb(),
): Promise<HistoryEntry | null> {
  if (!settings.historyEnabled) return null;
  const entry = buildHistoryEntry(input, settings);
  await db.transaction("rw", db.history, async () => {
    await db.history.add(entry);
    const count = await db.history.count();
    if (count > settings.historyLimit) {
      const excess = await db.history
        .orderBy("timestamp")
        .limit(count - settings.historyLimit)
        .primaryKeys();
      await db.history.bulkDelete(excess);
    }
  });
  return entry;
}

export async function listHistory(db: AppDatabase = getDb()): Promise<HistoryEntry[]> {
  return db.history.orderBy("timestamp").reverse().toArray();
}

export async function deleteHistoryEntry(id: string, db: AppDatabase = getDb()): Promise<void> {
  await db.history.delete(id);
}

export async function clearHistory(db: AppDatabase = getDb()): Promise<void> {
  await db.history.clear();
}

export function filterHistory(
  entries: readonly HistoryEntry[],
  query: string,
  method: string | "ALL",
): HistoryEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter(
    (e) =>
      (method === "ALL" || e.method === method) &&
      (!q ||
        e.url.toLowerCase().includes(q) ||
        e.resolvedUrl.toLowerCase().includes(q) ||
        String(e.status).includes(q)),
  );
}
