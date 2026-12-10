import { getDb, type AppDatabase } from "@/lib/db/database";
import {
  forgetEnvironmentSecrets,
  restoreEnvironmentSecrets,
  sanitizeEnvironmentForStorage,
} from "@/lib/secrets/secrets";
import type { Environment, EnvVariable } from "@/lib/types";
import { createId } from "@/lib/utils";

export function createVariable(partial: Partial<EnvVariable> = {}): EnvVariable {
  return { id: createId(), key: "", value: "", enabled: true, secret: false, ...partial };
}

export async function listEnvironments(db: AppDatabase = getDb()): Promise<Environment[]> {
  const envs = await db.environments.toArray();
  return envs.map(restoreEnvironmentSecrets).sort((a, b) => a.createdAt - b.createdAt);
}

export async function getEnvironment(
  id: string,
  db: AppDatabase = getDb(),
): Promise<Environment | undefined> {
  const env = await db.environments.get(id);
  return env ? restoreEnvironmentSecrets(env) : undefined;
}

export async function createEnvironment(
  name: string,
  variables: EnvVariable[] = [],
  persistSecrets = false,
  db: AppDatabase = getDb(),
): Promise<Environment> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Environment name is required.");
  const now = Date.now();
  const env: Environment = {
    id: createId(),
    name: trimmed,
    variables,
    createdAt: now,
    updatedAt: now,
  };
  await db.environments.add(sanitizeEnvironmentForStorage(env, persistSecrets));
  return env;
}

export async function saveEnvironment(
  env: Environment,
  persistSecrets: boolean,
  db: AppDatabase = getDb(),
): Promise<void> {
  if (!env.name.trim()) throw new Error("Environment name is required.");
  const keys = env.variables.filter((v) => v.key.trim()).map((v) => v.key.trim());
  const dup = keys.find((k, i) => keys.indexOf(k) !== i);
  if (dup) throw new Error(`Variable "${dup}" is defined more than once.`);
  const invalid = keys.find((k) => !/^[A-Za-z0-9_.-]+$/.test(k));
  if (invalid)
    throw new Error(
      `Variable name "${invalid}" may only contain letters, digits, "_", "." and "-".`,
    );
  await db.environments.put(
    sanitizeEnvironmentForStorage(
      { ...env, name: env.name.trim(), updatedAt: Date.now() },
      persistSecrets,
    ),
  );
}

export async function deleteEnvironment(id: string, db: AppDatabase = getDb()): Promise<void> {
  forgetEnvironmentSecrets(id);
  await db.environments.delete(id);
}

export async function duplicateEnvironment(
  id: string,
  persistSecrets: boolean,
  db: AppDatabase = getDb(),
): Promise<Environment | undefined> {
  const env = await getEnvironment(id, db);
  if (!env) return undefined;
  return createEnvironment(
    `${env.name} (copy)`,
    env.variables.map((v) => ({ ...v, id: createId() })),
    persistSecrets,
    db,
  );
}
