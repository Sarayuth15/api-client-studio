import { z } from "zod";

/* -------------------------------------------------------------------------- */
/*                                 Primitives                                 */
/* -------------------------------------------------------------------------- */

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
export const httpMethodSchema = z.enum(HTTP_METHODS);
export type HttpMethod = z.infer<typeof httpMethodSchema>;

export const keyValueSchema = z.object({
  id: z.string(),
  key: z.string(),
  value: z.string(),
  enabled: z.boolean(),
  description: z.string().optional(),
});
export type KeyValue = z.infer<typeof keyValueSchema>;

export const formFieldSchema = z.object({
  id: z.string(),
  key: z.string(),
  value: z.string(),
  enabled: z.boolean(),
  type: z.enum(["text", "file"]),
  /** File name only. File contents are never persisted. */
  fileName: z.string().optional(),
});
export type FormField = z.infer<typeof formFieldSchema>;

/* -------------------------------------------------------------------------- */
/*                                    Body                                    */
/* -------------------------------------------------------------------------- */

export const BODY_MODES = ["none", "json", "text", "urlencoded", "multipart"] as const;
export const bodyModeSchema = z.enum(BODY_MODES);
export type BodyMode = z.infer<typeof bodyModeSchema>;

export const bodyConfigSchema = z.object({
  mode: bodyModeSchema,
  json: z.string(),
  text: z.string(),
  urlencoded: z.array(keyValueSchema),
  multipart: z.array(formFieldSchema),
});
export type BodyConfig = z.infer<typeof bodyConfigSchema>;

/* -------------------------------------------------------------------------- */
/*                                    Auth                                    */
/* -------------------------------------------------------------------------- */

export const AUTH_TYPES = ["none", "bearer", "basic", "apikey", "oauth2"] as const;
export const authTypeSchema = z.enum(AUTH_TYPES);
export type AuthType = z.infer<typeof authTypeSchema>;

export const authConfigSchema = z.object({
  type: authTypeSchema,
  bearer: z.object({ token: z.string() }),
  basic: z.object({ username: z.string(), password: z.string() }),
  apikey: z.object({
    key: z.string(),
    value: z.string(),
    addTo: z.enum(["header", "query"]),
  }),
  oauth2: z.object({
    grantType: z.enum(["manual", "client_credentials"]),
    accessToken: z.string(),
    headerPrefix: z.string(),
    tokenUrl: z.string(),
    clientId: z.string(),
    clientSecret: z.string(),
    scope: z.string(),
    clientAuth: z.enum(["body", "header"]),
  }),
});
export type AuthConfig = z.infer<typeof authConfigSchema>;

/* -------------------------------------------------------------------------- */
/*                                  Settings                                  */
/* -------------------------------------------------------------------------- */

export const requestSettingsSchema = z.object({
  timeoutMs: z.number().int().min(0).max(600_000),
  redirect: z.enum(["follow", "manual", "error"]),
  credentials: z.enum(["omit", "same-origin", "include"]),
});
export type RequestSettings = z.infer<typeof requestSettingsSchema>;

/* -------------------------------------------------------------------------- */
/*                                  Request                                   */
/* -------------------------------------------------------------------------- */

export const apiRequestSchema = z.object({
  id: z.string(),
  name: z.string(),
  method: httpMethodSchema,
  url: z.string(),
  params: z.array(keyValueSchema),
  headers: z.array(keyValueSchema),
  auth: authConfigSchema,
  body: bodyConfigSchema,
  settings: requestSettingsSchema,
  description: z.string().optional(),
  collectionId: z.string().nullable(),
  folderId: z.string().nullable(),
  order: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type ApiRequest = z.infer<typeof apiRequestSchema>;

export const collectionSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  description: z.string(),
  order: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Collection = z.infer<typeof collectionSchema>;

export const folderSchema = z.object({
  id: z.string(),
  collectionId: z.string(),
  parentId: z.string().nullable(),
  name: z.string().min(1),
  order: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Folder = z.infer<typeof folderSchema>;

/* -------------------------------------------------------------------------- */
/*                                Environments                                */
/* -------------------------------------------------------------------------- */

export const envVariableSchema = z.object({
  id: z.string(),
  key: z.string(),
  value: z.string(),
  enabled: z.boolean(),
  secret: z.boolean(),
});
export type EnvVariable = z.infer<typeof envVariableSchema>;

export const environmentSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  variables: z.array(envVariableSchema),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Environment = z.infer<typeof environmentSchema>;

/* -------------------------------------------------------------------------- */
/*                                  History                                   */
/* -------------------------------------------------------------------------- */

export const historyEntrySchema = z.object({
  id: z.string(),
  timestamp: z.number(),
  method: httpMethodSchema,
  /** URL template as typed by the user (may contain {{variables}}). */
  url: z.string(),
  /** Resolved URL with secret query values masked. */
  resolvedUrl: z.string(),
  status: z.number(),
  statusText: z.string(),
  durationMs: z.number(),
  responseSize: z.number(),
  outcome: z.enum(["success", "error", "cancelled", "timeout"]),
  /** Sanitized request snapshot (no credentials) used to reopen the request. */
  request: apiRequestSchema,
});
export type HistoryEntry = z.infer<typeof historyEntrySchema>;

/* -------------------------------------------------------------------------- */
/*                               App preferences                              */
/* -------------------------------------------------------------------------- */

export const appSettingsSchema = z.object({
  historyEnabled: z.boolean(),
  historyLimit: z.number().int().min(10).max(5000),
  historyStoreBodies: z.boolean(),
  /** Explicit, user-granted consent to persist secrets in this browser. */
  persistSecrets: z.boolean(),
  defaultTimeoutMs: z.number().int().min(0).max(600_000),
  maxResponseSizeMb: z.number().min(1).max(200),
  editorFontSize: z.number().int().min(10).max(24),
  wordWrap: z.boolean(),
  activeEnvironmentId: z.string().nullable(),
});
export type AppSettings = z.infer<typeof appSettingsSchema>;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  historyEnabled: true,
  historyLimit: 200,
  historyStoreBodies: false,
  persistSecrets: false,
  defaultTimeoutMs: 30_000,
  maxResponseSizeMb: 20,
  editorFontSize: 13,
  wordWrap: true,
  activeEnvironmentId: null,
};

/* -------------------------------------------------------------------------- */
/*                         Prepared request / response                        */
/* -------------------------------------------------------------------------- */

/** A header entry in a prepared request. `secret` drives masking. */
export interface PreparedHeader {
  name: string;
  value: string;
  secret: boolean;
  source: "user" | "auth" | "auto";
}

export type PreparedBody =
  | { kind: "none" }
  | { kind: "text"; text: string; contentType: string | null }
  | { kind: "urlencoded"; fields: Array<{ key: string; value: string }> }
  | {
      kind: "multipart";
      fields: Array<
        | { type: "text"; key: string; value: string }
        | { type: "file"; key: string; fileName: string; file: Blob | null }
      >;
    };

export interface PreparedQueryParam {
  key: string;
  value: string;
  secret: boolean;
}

/** Fully resolved request, ready to execute or to turn into code. */
export interface PreparedRequest {
  method: HttpMethod;
  url: string;
  baseUrl: string;
  query: PreparedQueryParam[];
  headers: PreparedHeader[];
  body: PreparedBody;
  settings: RequestSettings;
  /** Values that must be masked in previews, logs and generated code. */
  secretValues: string[];
}

export interface ValidationIssue {
  level: "error" | "warning";
  field: "url" | "params" | "headers" | "body" | "auth" | "env" | "settings";
  message: string;
}

export type ResponseKind = "json" | "html" | "xml" | "text" | "image" | "binary" | "empty";

export interface ParsedResponse {
  kind: ResponseKind;
  contentType: string;
  text: string;
  pretty: string | null;
  jsonError: string | null;
  imageUrl: string | null;
  truncated: boolean;
}

export interface ResponseHeader {
  name: string;
  value: string;
}

export interface ExecutionSuccess {
  ok: true;
  status: number;
  statusText: string;
  headers: ResponseHeader[];
  bodyBytes: Uint8Array;
  bodySize: number;
  headersSize: number;
  truncated: boolean;
  durationMs: number;
  ttfbMs: number;
  redirected: boolean;
  finalUrl: string;
  responseType: string;
  requestSize: number;
}

export type ExecutionErrorKind = "network" | "timeout" | "cancelled" | "invalid" | "unknown";

export interface ExecutionFailure {
  ok: false;
  kind: ExecutionErrorKind;
  message: string;
  durationMs: number;
  requestSize: number;
}

export type ExecutionResult = ExecutionSuccess | ExecutionFailure;
