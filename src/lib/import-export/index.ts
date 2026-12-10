import { createId } from "@/lib/utils";
import type { CollectionBundle } from "@/lib/db/collections-repo";
import { importNative, NATIVE_FORMAT } from "@/lib/import-export/native";
import { importPostman, isPostmanCollection } from "@/lib/import-export/postman";
import type { Environment } from "@/lib/types";

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export type ImportFormat = "api-client-studio" | "postman-v2.1";

export interface ImportOptions {
  includeSecrets?: boolean;
  /** Create an environment from Postman collection variables. */
  createEnvironmentFromVariables?: boolean;
}

export interface ParsedImport {
  format: ImportFormat;
  bundles: CollectionBundle[];
  environments: Environment[];
  warnings: string[];
}

export function detectFormat(data: unknown): ImportFormat | null {
  if (data && typeof data === "object" && (data as { format?: unknown }).format === NATIVE_FORMAT) {
    return "api-client-studio";
  }
  if (isPostmanCollection(data)) return "postman-v2.1";
  return null;
}

/** Parse and validate the text of an import file. Throws a friendly Error. */
export function parseImportText(text: string, options: ImportOptions = {}): ParsedImport {
  if (new TextEncoder().encode(text).byteLength > MAX_IMPORT_BYTES) {
    throw new Error("File is too large (maximum 10 MB).");
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `File is not valid JSON: ${error instanceof Error ? error.message : "parse error"}`,
    );
  }
  const format = detectFormat(data);
  if (format === "api-client-studio") {
    const result = importNative(data, options);
    if (result.bundles.length === 0 && result.environments.length === 0) {
      throw new Error("The file does not contain any collections or environments.");
    }
    return { format, ...result };
  }
  if (format === "postman-v2.1") {
    const result = importPostman(data, options);
    const environments: Environment[] = [];
    if (options.createEnvironmentFromVariables !== false && result.variables.length > 0) {
      const now = Date.now();
      environments.push({
        id: createId(),
        name: `${result.bundle.collection.name} variables`,
        variables: result.variables,
        createdAt: now,
        updatedAt: now,
      });
      result.warnings.push(
        `${result.variables.length} collection variable(s) were imported into the environment "${result.bundle.collection.name} variables".`,
      );
    }
    return { format, bundles: [result.bundle], environments, warnings: result.warnings };
  }
  throw new Error(
    "Unrecognized file format. Supported formats: Postman Collection v2.1 JSON and API Client Studio JSON.",
  );
}
