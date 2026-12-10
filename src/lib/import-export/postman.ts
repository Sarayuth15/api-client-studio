import { z } from "zod";
import type { CollectionBundle } from "@/lib/db/collections-repo";
import {
  createDefaultAuth,
  createDefaultBody,
  createDefaultSettings,
  createFormField,
  createKeyValue,
} from "@/lib/request/factory";
import { paramsFromUrl, splitUrl, urlFromParams } from "@/lib/request/url";
import { requestHasSecrets, stripRequestSecrets } from "@/lib/secrets/secrets";
import {
  HTTP_METHODS,
  type ApiRequest,
  type AuthConfig,
  type BodyConfig,
  type EnvVariable,
  type Folder,
  type HttpMethod,
  type KeyValue,
} from "@/lib/types";
import { createId } from "@/lib/utils";
import type { ExportOptions } from "@/lib/import-export/native";

export const POSTMAN_SCHEMA_V21 =
  "https://schema.getpostman.com/json/collection/v2.1.0/collection.json";

/* ------------------------------ Input schemas ----------------------------- */

const kvSchema = z.looseObject({
  key: z.string().nullish(),
  value: z.unknown().optional(),
  disabled: z.boolean().optional(),
  description: z.unknown().optional(),
  type: z.string().optional(),
  src: z.unknown().optional(),
});

const authParamSchema = z.looseObject({ key: z.string(), value: z.unknown().optional() });

const authSchema = z.looseObject({
  type: z.string(),
  bearer: z.array(authParamSchema).optional(),
  basic: z.array(authParamSchema).optional(),
  apikey: z.array(authParamSchema).optional(),
  oauth2: z.array(authParamSchema).optional(),
});

const urlSchema = z.union([
  z.string(),
  z.looseObject({
    raw: z.string().optional(),
    protocol: z.string().optional(),
    host: z.union([z.string(), z.array(z.string())]).optional(),
    path: z
      .union([
        z.string(),
        z.array(z.union([z.string(), z.looseObject({ value: z.string().optional() })])),
      ])
      .optional(),
    port: z.string().optional(),
    query: z.array(kvSchema).optional(),
  }),
]);

const requestSchema = z.union([
  z.string(),
  z.looseObject({
    method: z.string().optional(),
    url: urlSchema.optional(),
    header: z.union([z.array(kvSchema), z.string()]).optional(),
    body: z
      .looseObject({
        mode: z.string().optional(),
        raw: z.string().optional(),
        urlencoded: z.array(kvSchema).optional(),
        formdata: z.array(kvSchema).optional(),
        options: z
          .looseObject({ raw: z.looseObject({ language: z.string().optional() }).optional() })
          .optional(),
        disabled: z.boolean().optional(),
      })
      .nullish(),
    auth: authSchema.nullish(),
    description: z.unknown().optional(),
  }),
]);

type PostmanItem = {
  name?: string;
  item?: PostmanItem[];
  request?: z.infer<typeof requestSchema>;
  event?: unknown[];
  auth?: z.infer<typeof authSchema> | null;
  description?: unknown;
  response?: unknown[];
};

const itemSchema: z.ZodType<PostmanItem> = z.lazy(() =>
  z.looseObject({
    name: z.string().optional(),
    item: z.array(itemSchema).optional(),
    request: requestSchema.optional(),
    event: z.array(z.unknown()).optional(),
    auth: authSchema.nullish(),
    description: z.unknown().optional(),
    response: z.array(z.unknown()).optional(),
  }),
);

export const postmanCollectionSchema = z.looseObject({
  info: z.looseObject({
    name: z.string().min(1),
    schema: z.string(),
    description: z.unknown().optional(),
  }),
  item: z.array(itemSchema),
  auth: authSchema.nullish(),
  variable: z.array(kvSchema).optional(),
  event: z.array(z.unknown()).optional(),
});

export type PostmanCollection = z.infer<typeof postmanCollectionSchema>;

/* --------------------------------- Helpers -------------------------------- */

const asString = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
};

const descriptionText = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "content" in value)
    return asString((value as { content: unknown }).content);
  return "";
};

function authParam(
  params: Array<{ key: string; value?: unknown }> | undefined,
  key: string,
): string {
  return asString(params?.find((p) => p.key === key)?.value);
}

function rawUrl(url: z.infer<typeof urlSchema> | undefined): string {
  if (!url) return "";
  if (typeof url === "string") return url;
  if (url.raw) return url.raw;
  const host = Array.isArray(url.host) ? url.host.join(".") : (url.host ?? "");
  const path = Array.isArray(url.path)
    ? url.path.map((p) => (typeof p === "string" ? p : (p.value ?? ""))).join("/")
    : (url.path ?? "");
  const protocol = url.protocol ? `${url.protocol}://` : "";
  const port = url.port ? `:${url.port}` : "";
  return `${protocol}${host}${port}${path ? `/${path}` : ""}`;
}

function toKeyValues(list: Array<z.infer<typeof kvSchema>> | undefined): KeyValue[] {
  return (list ?? [])
    .filter((kv) => kv.key !== null && kv.key !== undefined)
    .map((kv) =>
      createKeyValue({
        key: asString(kv.key),
        value: asString(kv.value),
        enabled: !kv.disabled,
        description: descriptionText(kv.description) || undefined,
      }),
    );
}

function convertAuth(
  auth: z.infer<typeof authSchema> | null | undefined,
  warnings: Set<string>,
): AuthConfig | null {
  if (auth === undefined) return null; // inherit
  const config = createDefaultAuth();
  if (auth === null) return config;
  switch (auth.type) {
    case "noauth":
      return config;
    case "inherit":
      return null;
    case "bearer":
      return { ...config, type: "bearer", bearer: { token: authParam(auth.bearer, "token") } };
    case "basic":
      return {
        ...config,
        type: "basic",
        basic: {
          username: authParam(auth.basic, "username"),
          password: authParam(auth.basic, "password"),
        },
      };
    case "apikey":
      return {
        ...config,
        type: "apikey",
        apikey: {
          key: authParam(auth.apikey, "key") || "X-API-Key",
          value: authParam(auth.apikey, "value"),
          addTo: authParam(auth.apikey, "in") === "query" ? "query" : "header",
        },
      };
    case "oauth2": {
      const grant = authParam(auth.oauth2, "grant_type");
      if (grant && grant !== "client_credentials") {
        warnings.add(
          `OAuth 2.0 grant type "${grant}" is not supported; only a manual access token or Client Credentials is imported.`,
        );
      }
      return {
        ...config,
        type: "oauth2",
        oauth2: {
          ...config.oauth2,
          grantType: grant === "client_credentials" ? "client_credentials" : "manual",
          accessToken: authParam(auth.oauth2, "accessToken"),
          headerPrefix: authParam(auth.oauth2, "headerPrefix") || "Bearer",
          tokenUrl: authParam(auth.oauth2, "accessTokenUrl"),
          clientId: authParam(auth.oauth2, "clientId"),
          clientSecret: authParam(auth.oauth2, "clientSecret"),
          scope: authParam(auth.oauth2, "scope"),
          clientAuth:
            authParam(auth.oauth2, "client_authentication") === "header" ? "header" : "body",
        },
      };
    }
    default:
      warnings.add(`Auth type "${auth.type}" is not supported and was imported as "No Auth".`);
      return config;
  }
}

function convertBody(
  body: Extract<z.infer<typeof requestSchema>, object>["body"],
  warnings: Set<string>,
): BodyConfig {
  const result = createDefaultBody();
  if (!body || body.disabled || !body.mode) return result;
  switch (body.mode) {
    case "raw": {
      const language = body.options?.raw?.language ?? "";
      const raw = body.raw ?? "";
      if (language === "json" || (!language && /^\s*[[{]/.test(raw)))
        return { ...result, mode: "json", json: raw };
      return { ...result, mode: "text", text: raw };
    }
    case "urlencoded":
      return { ...result, mode: "urlencoded", urlencoded: toKeyValues(body.urlencoded) };
    case "formdata": {
      const fields = (body.formdata ?? []).map((f) => {
        if (f.type === "file") {
          const src = Array.isArray(f.src) ? asString(f.src[0]) : asString(f.src);
          warnings.add(
            "Form-data file fields were imported without file contents. Re-select the files before sending.",
          );
          return createFormField({
            key: asString(f.key),
            type: "file",
            enabled: !f.disabled,
            fileName: src.split(/[\\/]/).pop() || undefined,
          });
        }
        return createFormField({
          key: asString(f.key),
          value: asString(f.value),
          enabled: !f.disabled,
        });
      });
      return { ...result, mode: "multipart", multipart: fields };
    }
    case "graphql":
      warnings.add("GraphQL bodies are not supported and were skipped.");
      return result;
    case "file":
      warnings.add("Binary file bodies are not supported and were skipped.");
      return result;
    default:
      warnings.add(`Body mode "${body.mode}" is not supported and was skipped.`);
      return result;
  }
}

function normalizeMethod(method: string | undefined, warnings: Set<string>): HttpMethod {
  const upper = (method ?? "GET").toUpperCase();
  if ((HTTP_METHODS as readonly string[]).includes(upper)) return upper as HttpMethod;
  warnings.add(`HTTP method "${upper}" is not supported and was imported as GET.`);
  return "GET";
}

/* --------------------------------- Import --------------------------------- */

export interface PostmanImportResult {
  bundle: CollectionBundle;
  variables: EnvVariable[];
  warnings: string[];
}

export function isPostmanCollection(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const info = (data as { info?: { schema?: unknown } }).info;
  return typeof info?.schema === "string" && info.schema.includes("schema.getpostman.com");
}

export function importPostman(
  data: unknown,
  options: { includeSecrets?: boolean } = {},
): PostmanImportResult {
  if (isPostmanCollection(data)) {
    const schema = (data as { info: { schema: string } }).info.schema;
    if (!schema.includes("v2.1")) {
      throw new Error(
        'Only Postman Collection v2.1 is supported. In Postman, export the collection as "Collection v2.1".',
      );
    }
  }
  const parsed = postmanCollectionSchema.safeParse(data);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Invalid Postman collection - ${first ? `${first.path.join(".") || "root"}: ${first.message}` : "unknown error"}`,
    );
  }
  const includeSecrets = options.includeSecrets ?? false;
  const pc = parsed.data;
  const warnings = new Set<string>();
  const now = Date.now();
  const collectionId = createId();
  const folders: Folder[] = [];
  const requests: ApiRequest[] = [];
  let strippedCredentials = false;

  if (pc.event?.length)
    warnings.add("Pre-request and test scripts are not supported and were ignored.");

  const walk = (items: PostmanItem[], parentId: string | null, inheritedAuth: AuthConfig) => {
    let folderOrder = 0;
    let requestOrder = 0;
    for (const item of items) {
      if (item.event?.length)
        warnings.add("Pre-request and test scripts are not supported and were ignored.");
      if (item.response?.length) warnings.add("Saved example responses are not imported.");
      if (Array.isArray(item.item)) {
        const folder: Folder = {
          id: createId(),
          collectionId,
          parentId,
          name: item.name?.trim() || "Folder",
          order: folderOrder++,
          createdAt: now,
          updatedAt: now,
        };
        folders.push(folder);
        const folderAuth = convertAuth(item.auth, warnings) ?? inheritedAuth;
        walk(item.item, folder.id, folderAuth);
        continue;
      }
      if (item.request === undefined) continue;
      const req =
        typeof item.request === "string" ? { url: item.request, method: "GET" } : item.request;
      const url = rawUrl(req.url);
      let params = paramsFromUrl(url, []);
      if (typeof req.url === "object" && req.url.query) {
        // Postman keeps disabled params in url.query only.
        const disabled = toKeyValues(req.url.query).filter((q) => !q.enabled);
        params = [...params, ...disabled];
      }
      const headers = Array.isArray(req.header) ? toKeyValues(req.header) : [];
      if (typeof req.header === "string")
        warnings.add("String-form headers are not supported and were skipped.");
      const auth = ("auth" in req ? convertAuth(req.auth, warnings) : null) ?? inheritedAuth;
      const request: ApiRequest = {
        id: createId(),
        name: item.name?.trim() || url || "Request",
        method: normalizeMethod(req.method, warnings),
        url: urlFromParams(url, params) || url,
        params,
        headers,
        auth,
        body: "body" in req ? convertBody(req.body, warnings) : createDefaultBody(),
        settings: createDefaultSettings(),
        description:
          "description" in req ? descriptionText(req.description) || undefined : undefined,
        collectionId,
        folderId: parentId,
        order: requestOrder++,
        createdAt: now,
        updatedAt: now,
      };
      if (!includeSecrets && requestHasSecrets(request)) strippedCredentials = true;
      requests.push(includeSecrets ? request : stripRequestSecrets(request));
    }
  };

  const rootAuth = convertAuth(pc.auth, warnings) ?? createDefaultAuth();
  walk(pc.item, null, rootAuth);

  if (strippedCredentials) {
    warnings.add(
      'Credentials found in the collection were not imported (enable "Import credentials" to include them).',
    );
  }

  const variables: EnvVariable[] = (pc.variable ?? [])
    .filter((v) => v.key)
    .map((v) => {
      const key = asString(v.key);
      const secret = v.type === "secret" || /(token|secret|password|key)/i.test(key);
      return {
        id: createId(),
        key,
        value: secret && !includeSecrets ? "" : asString(v.value),
        enabled: !v.disabled,
        secret,
      };
    });

  return {
    bundle: {
      collection: {
        id: collectionId,
        name: pc.info.name.trim(),
        description: descriptionText(pc.info.description),
        order: 0,
        createdAt: now,
        updatedAt: now,
      },
      folders,
      requests,
    },
    variables,
    warnings: [...warnings],
  };
}

/* --------------------------------- Export --------------------------------- */

function authToPostman(
  auth: AuthConfig,
  includeSecrets: boolean,
): Record<string, unknown> | undefined {
  const s = (v: string) => (includeSecrets || /^\s*\{\{[^}]+\}\}\s*$/.test(v) ? v : "");
  const p = (key: string, value: string) => ({ key, value, type: "string" });
  switch (auth.type) {
    case "none":
      return { type: "noauth" };
    case "bearer":
      return { type: "bearer", bearer: [p("token", s(auth.bearer.token))] };
    case "basic":
      return {
        type: "basic",
        basic: [p("username", auth.basic.username), p("password", s(auth.basic.password))],
      };
    case "apikey":
      return {
        type: "apikey",
        apikey: [
          p("key", auth.apikey.key),
          p("value", s(auth.apikey.value)),
          p("in", auth.apikey.addTo),
        ],
      };
    case "oauth2":
      return {
        type: "oauth2",
        oauth2: [
          p("accessToken", s(auth.oauth2.accessToken)),
          p("headerPrefix", auth.oauth2.headerPrefix),
          p("addTokenTo", "header"),
          ...(auth.oauth2.grantType === "client_credentials"
            ? [
                p("grant_type", "client_credentials"),
                p("accessTokenUrl", auth.oauth2.tokenUrl),
                p("clientId", auth.oauth2.clientId),
                p("clientSecret", s(auth.oauth2.clientSecret)),
                p("scope", auth.oauth2.scope),
              ]
            : []),
        ],
      };
  }
}

function urlToPostman(request: ApiRequest): Record<string, unknown> {
  const { base } = splitUrl(request.url);
  const match = /^([a-z][a-z0-9+.-]*):\/\/([^/]*)(\/.*)?$/i.exec(base);
  const result: Record<string, unknown> = { raw: request.url };
  if (match) {
    result.protocol = match[1];
    result.host = (match[2] ?? "").split(".");
    result.path = (match[3] ?? "").split("/").filter(Boolean);
  } else {
    const [host = "", ...path] = base.split("/");
    result.host = [host];
    result.path = path.filter(Boolean);
  }
  if (request.params.length) {
    result.query = request.params.map((p) => ({
      key: p.key,
      value: p.value,
      ...(p.enabled ? {} : { disabled: true }),
    }));
  }
  return result;
}

function bodyToPostman(body: BodyConfig): Record<string, unknown> | undefined {
  const kv = (list: KeyValue[]) =>
    list.map((f) => ({ key: f.key, value: f.value, ...(f.enabled ? {} : { disabled: true }) }));
  switch (body.mode) {
    case "none":
      return undefined;
    case "json":
      return { mode: "raw", raw: body.json, options: { raw: { language: "json" } } };
    case "text":
      return { mode: "raw", raw: body.text, options: { raw: { language: "text" } } };
    case "urlencoded":
      return { mode: "urlencoded", urlencoded: kv(body.urlencoded) };
    case "multipart":
      return {
        mode: "formdata",
        formdata: body.multipart.map((f) =>
          f.type === "file"
            ? {
                key: f.key,
                type: "file",
                src: f.fileName ?? "",
                ...(f.enabled ? {} : { disabled: true }),
              }
            : {
                key: f.key,
                value: f.value,
                type: "text",
                ...(f.enabled ? {} : { disabled: true }),
              },
        ),
      };
  }
}

function headerToPostman(headers: KeyValue[]): Array<Record<string, unknown>> {
  return headers.map((h) => ({
    key: h.key,
    value: h.value,
    type: "text",
    ...(h.enabled ? {} : { disabled: true }),
  }));
}

export function exportPostman(bundle: CollectionBundle, options: ExportOptions = {}): string {
  const includeSecrets = options.includeSecrets ?? false;
  const requestItem = (raw: ApiRequest) => {
    const r = includeSecrets ? raw : stripRequestSecrets(raw);
    const request: Record<string, unknown> = {
      method: r.method,
      header: headerToPostman(r.headers),
      url: urlToPostman(r),
      auth: authToPostman(r.auth, includeSecrets),
    };
    const body = bodyToPostman(r.body);
    if (body) request.body = body;
    if (r.description) request.description = r.description;
    return { name: r.name, request, response: [] };
  };
  const build = (parentId: string | null): unknown[] => {
    const folderItems = bundle.folders
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => a.order - b.order)
      .map((f) => ({ name: f.name, item: build(f.id) }));
    const requestItems = bundle.requests
      .filter((r) => r.folderId === parentId)
      .sort((a, b) => a.order - b.order)
      .map(requestItem);
    return [...folderItems, ...requestItems];
  };
  const collection = {
    info: {
      _postman_id: bundle.collection.id,
      name: bundle.collection.name,
      description: bundle.collection.description,
      schema: POSTMAN_SCHEMA_V21,
    },
    item: build(null),
  };
  return JSON.stringify(collection, null, 2);
}

export const POSTMAN_UNSUPPORTED_FEATURES = [
  "Pre-request and test scripts (event scripts) are ignored.",
  "Saved example responses are not imported.",
  "GraphQL and binary file bodies are skipped.",
  "File contents in form-data are not stored - re-select files after import.",
  "Auth types other than Bearer, Basic, API Key and OAuth 2.0 (manual token / Client Credentials) are imported as No Auth.",
  "Collection variables are imported into a new environment instead of collection scope.",
  "Postman Collection v2.0 and v1 are not supported - export as v2.1.",
];
