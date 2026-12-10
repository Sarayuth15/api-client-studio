"use client";

import { toast } from "sonner";
import { getCollectionBundle, insertCollectionBundle } from "@/lib/db/collections-repo";
import { getDb } from "@/lib/db/database";
import { exportNative } from "@/lib/import-export/native";
import { exportPostman } from "@/lib/import-export/postman";
import { parseImportText, type ImportOptions, type ParsedImport } from "@/lib/import-export";
import { downloadText, safeFileName } from "@/lib/utils";

export type ExportFormat = "postman" | "native";

export async function exportCollectionFile(
  collectionId: string,
  format: ExportFormat,
  includeSecrets = false,
): Promise<void> {
  const bundle = await getCollectionBundle(collectionId);
  if (!bundle) throw new Error("Collection not found.");
  const name = safeFileName(bundle.collection.name, "collection");
  if (format === "postman") {
    downloadText(exportPostman(bundle, { includeSecrets }), `${name}.postman_collection.json`);
  } else {
    downloadText(exportNative([bundle], [], { includeSecrets }), `${name}.api-client-studio.json`);
  }
}

export async function exportAllCollections(includeSecrets = false): Promise<void> {
  const collections = await getDb().collections.orderBy("order").toArray();
  const bundles = (await Promise.all(collections.map((c) => getCollectionBundle(c.id)))).filter(
    (b) => b !== undefined,
  );
  downloadText(exportNative(bundles, [], { includeSecrets }), `api-client-studio-collections.json`);
}

/** Parse and store an import. Returns the parse result for display. */
export async function importCollectionsFromText(
  text: string,
  options: ImportOptions,
): Promise<ParsedImport> {
  const parsed = parseImportText(text, options);
  for (const bundle of parsed.bundles) await insertCollectionBundle(bundle);
  if (parsed.environments.length) await getDb().environments.bulkAdd(parsed.environments);
  return parsed;
}

export function notifyError(error: unknown, fallback = "Something went wrong.") {
  toast.error(error instanceof Error ? error.message : fallback);
}
