import { applyAuth } from "@/lib/auth/auth";
import { createVariableContext, Resolver, resolveVariables } from "@/lib/env/resolver";
import {
  defaultContentType,
  METHODS_WITHOUT_BODY,
  validateJson,
  serializeBody,
} from "@/lib/request/body";
import {
  findHeader,
  isSecretHeaderValue,
  isSensitiveHeaderName,
  validateHeaders,
} from "@/lib/request/headers";
import { buildFinalUrl, normalizeUrlInput, splitUrl, validateHttpUrl } from "@/lib/request/url";
import type {
  ApiRequest,
  EnvVariable,
  PreparedBody,
  PreparedHeader,
  PreparedQueryParam,
  PreparedRequest,
  ValidationIssue,
} from "@/lib/types";
import { byteLength } from "@/lib/utils";

export interface PrepareOptions {
  variables?: readonly EnvVariable[];
  /** Resolves in-memory File objects for multipart file fields. */
  getFile?: (fieldId: string) => Blob | null;
}

export interface PrepareResult {
  prepared: PreparedRequest | null;
  issues: ValidationIssue[];
  unresolved: string[];
}

/** Browser-managed headers, displayed for information only. */
export const BROWSER_MANAGED_HEADERS = [
  { name: "Host", note: "Derived from the URL" },
  { name: "User-Agent", note: "Set by your browser" },
  { name: "Origin", note: "Set by your browser for cross-origin requests" },
  { name: "Accept-Encoding", note: "Set by your browser" },
  { name: "Content-Length", note: "Calculated by your browser" },
  { name: "Connection", note: "Managed by your browser" },
] as const;

export function prepareRequest(request: ApiRequest, options: PrepareOptions = {}): PrepareResult {
  const ctx = createVariableContext(options.variables ?? []);
  const resolver = new Resolver(ctx);
  const issues: ValidationIssue[] = [];
  const secrets = new Set<string>();

  /* ---------------------------------- URL --------------------------------- */
  const normalized = normalizeUrlInput(request.url);
  const { base } = splitUrl(normalized);
  const resolvedBase = resolver.resolve(base).trim();
  const urlCheck = validateHttpUrl(resolvedBase);
  if (!request.url.trim()) {
    issues.push({ level: "error", field: "url", message: "Enter a request URL." });
  } else if (!urlCheck.ok) {
    issues.push({ level: "error", field: "url", message: urlCheck.message });
  }

  /* -------------------------------- Params -------------------------------- */
  const query: PreparedQueryParam[] = request.params
    .filter((p) => p.enabled && (p.key.trim() !== "" || p.value !== ""))
    .map((p) => {
      const key = resolver.resolve(p.key);
      const r = resolveVariables(p.value, ctx);
      const value = resolver.resolve(p.value);
      const secret = r.usedSecrets.length > 0 || isSecretHeaderValue(p.key, p.value);
      return { key, value, secret };
    });

  /* --------------------------------- Auth --------------------------------- */
  const auth = applyAuth(request.auth, (v) => resolver.resolve(v));
  auth.warnings.forEach((message) => issues.push({ level: "warning", field: "auth", message }));
  auth.secrets.forEach((s) => secrets.add(s));
  query.push(...auth.query);

  /* -------------------------------- Headers ------------------------------- */
  validateHeaders(request.headers).forEach((issue) =>
    issues.push({ level: issue.level, field: "headers", message: issue.message }),
  );
  const headers: PreparedHeader[] = [];
  for (const h of request.headers) {
    const name = h.key.trim();
    if (!h.enabled || !name) continue;
    const r = resolveVariables(h.value, ctx);
    const value = resolver.resolve(h.value);
    const secret = r.usedSecrets.length > 0 || isSensitiveHeaderName(name);
    if (auth.headers.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
      issues.push({
        level: "warning",
        field: "headers",
        message: `The "${name}" header is overridden by the Authorization tab.`,
      });
      continue;
    }
    headers.push({ name: resolver.resolve(name), value, secret, source: "user" });
    if (secret && value) secrets.add(value);
  }
  headers.push(...auth.headers);

  /* ---------------------------------- Body -------------------------------- */
  let body: PreparedBody = { kind: "none" };
  const bodyAllowed = !METHODS_WITHOUT_BODY.has(request.method);
  const mode = request.body.mode;
  if (mode !== "none" && !bodyAllowed) {
    issues.push({
      level: "warning",
      field: "body",
      message: `${request.method} requests cannot have a body in browsers. The body will not be sent.`,
    });
  } else if (mode === "json") {
    const text = resolver.resolve(request.body.json);
    if (text.trim()) {
      const check = validateJson(text);
      if (!check.ok) {
        issues.push({
          level: "warning",
          field: "body",
          message: `JSON body is invalid${check.line ? ` (line ${check.line}, column ${check.column})` : ""}: ${check.message}`,
        });
      }
    }
    body = { kind: "text", text, contentType: "application/json" };
  } else if (mode === "text") {
    body = { kind: "text", text: resolver.resolve(request.body.text), contentType: "text/plain" };
  } else if (mode === "urlencoded") {
    body = {
      kind: "urlencoded",
      fields: request.body.urlencoded
        .filter((f) => f.enabled && f.key.trim() !== "")
        .map((f) => ({ key: resolver.resolve(f.key), value: resolver.resolve(f.value) })),
    };
  } else if (mode === "multipart") {
    const fields: Extract<PreparedBody, { kind: "multipart" }>["fields"] = [];
    for (const f of request.body.multipart) {
      if (!f.enabled || !f.key.trim()) continue;
      if (f.type === "text") {
        fields.push({
          type: "text",
          key: resolver.resolve(f.key),
          value: resolver.resolve(f.value),
        });
      } else {
        const file = options.getFile?.(f.id) ?? null;
        if (!file) {
          issues.push({
            level: "warning",
            field: "body",
            message: `File for form field "${f.key}" is not selected${f.fileName ? ` (re-select "${f.fileName}")` : ""}. It will be skipped.`,
          });
        }
        fields.push({
          type: "file",
          key: resolver.resolve(f.key),
          fileName: f.fileName ?? "file",
          file,
        });
      }
    }
    body = { kind: "multipart", fields };
    const manual = findHeader(headers, "Content-Type");
    if (manual) {
      issues.push({
        level: "warning",
        field: "headers",
        message:
          "A manual Content-Type header was removed: multipart bodies need the browser-generated boundary.",
      });
      headers.splice(headers.indexOf(manual), 1);
    }
  }

  // Automatic Content-Type, unless the user set one explicitly.
  if (body.kind !== "none" && body.kind !== "multipart") {
    const implied = body.kind === "text" ? body.contentType : defaultContentType(mode);
    if (implied && !findHeader(headers, "Content-Type")) {
      headers.push({ name: "Content-Type", value: implied, secret: false, source: "auto" });
    }
  }

  /* ------------------------------ Unresolved ------------------------------ */
  const unresolved = [...resolver.unresolved];
  if (unresolved.length > 0) {
    issues.push({
      level: "warning",
      field: "env",
      message: `Unresolved variable${unresolved.length > 1 ? "s" : ""}: ${unresolved.map((u) => `{{${u}}}`).join(", ")}`,
    });
  }

  resolver.usedSecrets.forEach((s) => secrets.add(s));
  query.filter((q) => q.secret && q.value).forEach((q) => secrets.add(q.value));

  /* -------------------------------- Settings ------------------------------ */
  if (request.settings.timeoutMs > 0 && request.settings.timeoutMs < 100) {
    issues.push({ level: "warning", field: "settings", message: "Timeout is below 100 ms." });
  }

  const hasErrors = issues.some((i) => i.level === "error");
  const prepared: PreparedRequest | null = hasErrors
    ? null
    : {
        method: request.method,
        url: buildFinalUrl(resolvedBase, query),
        baseUrl: resolvedBase,
        query,
        headers,
        body,
        settings: request.settings,
        secretValues: [...secrets].filter(Boolean),
      };

  return { prepared, issues, unresolved };
}

/** Approximate on-the-wire request size (request line + headers + body). */
export function estimateRequestSize(prepared: PreparedRequest): number {
  const requestLine = `${prepared.method} ${prepared.url} HTTP/1.1\r\n`;
  const headerText = prepared.headers.map((h) => `${h.name}: ${h.value}\r\n`).join("");
  const bodySize = serializeBody(prepared.body).size;
  return byteLength(requestLine) + byteLength(headerText) + 2 + bodySize;
}
