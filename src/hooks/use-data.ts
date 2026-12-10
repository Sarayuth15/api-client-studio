"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback } from "react";
import { getDb } from "@/lib/db/database";
import { getSettings, updateSettings } from "@/lib/db/settings-repo";
import { restoreEnvironmentSecrets } from "@/lib/secrets/secrets";
import {
  DEFAULT_APP_SETTINGS,
  type ApiRequest,
  type AppSettings,
  type Collection,
  type Environment,
  type Folder,
  type HistoryEntry,
} from "@/lib/types";
import { useDbStatus } from "@/components/providers/db-provider";

export function useSettings(): {
  settings: AppSettings;
  loaded: boolean;
  update: (patch: Partial<AppSettings>) => Promise<AppSettings>;
} {
  const ready = useDbStatus().state === "ready";
  const settings = useLiveQuery(async () => (ready ? getSettings() : undefined), [ready]);
  const update = useCallback((patch: Partial<AppSettings>) => updateSettings(patch), []);
  return { settings: settings ?? DEFAULT_APP_SETTINGS, loaded: settings !== undefined, update };
}

export interface WorkspaceTree {
  collections: Collection[];
  folders: Folder[];
  requests: ApiRequest[];
}

export function useCollectionsTree(): WorkspaceTree | undefined {
  const ready = useDbStatus().state === "ready";
  return useLiveQuery(async () => {
    if (!ready) return undefined;
    const db = getDb();
    const [collections, folders, requests] = await Promise.all([
      db.collections.orderBy("order").toArray(),
      db.folders.toArray(),
      db.requests.toArray(),
    ]);
    folders.sort((a, b) => a.order - b.order);
    requests.sort((a, b) => a.order - b.order);
    return { collections, folders, requests };
  }, [ready]);
}

export function useEnvironments(): Environment[] | undefined {
  const ready = useDbStatus().state === "ready";
  return useLiveQuery(async () => {
    if (!ready) return undefined;
    const envs = await getDb().environments.toArray();
    return envs.map(restoreEnvironmentSecrets).sort((a, b) => a.createdAt - b.createdAt);
  }, [ready]);
}

export function useActiveEnvironment(): Environment | null {
  const { settings } = useSettings();
  const envs = useEnvironments();
  return envs?.find((e) => e.id === settings.activeEnvironmentId) ?? null;
}

export function useHistory(): HistoryEntry[] | undefined {
  const ready = useDbStatus().state === "ready";
  return useLiveQuery(
    async () => (ready ? getDb().history.orderBy("timestamp").reverse().toArray() : undefined),
    [ready],
  );
}
