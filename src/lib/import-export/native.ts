import { z } from "zod";
import type { CollectionBundle } from "@/lib/db/collections-repo";
import { normalizeAuth } from "@/lib/auth/auth";
import { createDefaultBody, createDefaultSettings } from "@/lib/request/factory";
import { paramsFromUrl } from "@/lib/request/url";
import { stripEnvironmentSecrets, stripRequestSecrets } from "@/lib/secrets/secrets";
import {
  apiRequestSchema,
  collectionSchema,
  environmentSchema,
  folderSchema,
  type ApiRequest,
  type Environment,
} from "@/lib/types";
import { createId } from "@/lib/utils";

export const NATIVE_FORMAT = "api-client-studio";
export const NATIVE_VERSION = 1;

const bundleSchema = z.object({
  collection: collectionSchema.extend({ description: z.string().default("") }),
  folders: z.array(folderSchema).default([]),
  requests: z.array(z.unknown()).default([]),
});

export const nativeFileSchema = z.object({
  format: z.literal(NATIVE_FORMAT),
  version: z.number().int().min(1).max(NATIVE_VERSION),
  exportedAt: z.string().optional(),
  includesSecrets: z.boolean().default(false),
  collections: z.array(bundleSchema).default([]),
  environments: z.array(environmentSchema).default([]),
});

export type NativeFile = z.infer<typeof nativeFileSchema>;

export interface ExportOptions {
  includeSecrets?: boolean;
}

export function exportNative(
  bundles: readonly CollectionBundle[],
  environments: readonly Environment[] = [],
  options: ExportOptions = {},
): string {
  const includeSecrets = options.includeSecrets ?? false;
  const file = {
    format: NATIVE_FORMAT,
    version: NATIVE_VERSION,
    exportedAt: new Date().toISOString(),
    includesSecrets: includeSecrets,
    collections: bundles.map((b) => ({
      collection: b.collection,
      folders: b.folders,
      requests: b.requests.map((r) => (includeSecrets ? r : stripRequestSecrets(r))),
    })),
    environments: environments.map((e) => (includeSecrets ? e : stripEnvironmentSecrets(e))),
  };
  return JSON.stringify(file, null, 2);
}

export interface ImportResult {
  bundles: CollectionBundle[];
  environments: Environment[];
  warnings: string[];
}

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.length ? issue.path.join(".") : "root"}: ${issue.message}`)
    .join("; ");
}

/** Fill in fields that may be missing in files written by hand or older versions. */
export function normalizeRequest(raw: unknown): ApiRequest {
  const r = (raw ?? {}) as Partial<ApiRequest>;
  const url = typeof r.url === "string" ? r.url : "";
  const candidate = {
    ...r,
    url,
    params: Array.isArray(r.params) ? r.params : paramsFromUrl(url, []),
    headers: Array.isArray(r.headers) ? r.headers : [],
    auth: normalizeAuth(r.auth),
    body: { ...createDefaultBody(), ...(r.body ?? {}) },
    settings: { ...createDefaultSettings(), ...(r.settings ?? {}) },
    collectionId: r.collectionId ?? null,
    folderId: r.folderId ?? null,
    order: typeof r.order === "number" ? r.order : 0,
    createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now(),
    updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : Date.now(),
  };
  return apiRequestSchema.parse(candidate);
}

/**
 * Parse an API Client Studio export. All ids are regenerated so the same file
 * can be imported multiple times without collisions.
 */
export function importNative(
  data: unknown,
  options: { includeSecrets?: boolean } = {},
): ImportResult {
  const parsed = nativeFileSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(`Invalid API Client Studio file - ${formatZodError(parsed.error)}`);
  }
  const includeSecrets = options.includeSecrets ?? false;
  const warnings: string[] = [];
  if (parsed.data.includesSecrets && !includeSecrets) {
    warnings.push(
      'This file contains credentials. They were not imported (enable "Import credentials" to include them).',
    );
  }
  const now = Date.now();
  const bundles: CollectionBundle[] = parsed.data.collections.map((b, bundleIndex) => {
    const collectionId = createId();
    const folderIds = new Map(b.folders.map((f) => [f.id, createId()]));
    const folders = b.folders.map((f) => ({
      ...f,
      id: folderIds.get(f.id)!,
      collectionId,
      parentId: f.parentId ? (folderIds.get(f.parentId) ?? null) : null,
    }));
    const requests = b.requests.flatMap((raw, i) => {
      try {
        const r = normalizeRequest(raw);
        const req: ApiRequest = {
          ...r,
          id: createId(),
          collectionId,
          folderId: r.folderId ? (folderIds.get(r.folderId) ?? null) : null,
        };
        return [includeSecrets ? req : stripRequestSecrets(req)];
      } catch (error) {
        const msg = error instanceof z.ZodError ? formatZodError(error) : String(error);
        warnings.push(`Collection #${bundleIndex + 1}, request #${i + 1} was skipped: ${msg}`);
        return [];
      }
    });
    return {
      collection: { ...b.collection, id: collectionId, createdAt: now, updatedAt: now },
      folders,
      requests,
    };
  });
  const environments = parsed.data.environments.map((e) => {
    const env = {
      ...e,
      id: createId(),
      variables: e.variables.map((v) => ({ ...v, id: createId() })),
    };
    return includeSecrets ? env : stripEnvironmentSecrets(env);
  });
  return { bundles, environments, warnings };
}
