import { isOnlyVariableReferences } from "@/lib/env/resolver";

/** RFC 9110 token characters. */
const TOKEN_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/** Headers browsers refuse to let scripts set (Fetch spec "forbidden request-header"). */
const FORBIDDEN_HEADERS = new Set([
  "accept-charset",
  "accept-encoding",
  "access-control-request-headers",
  "access-control-request-method",
  "connection",
  "content-length",
  "cookie",
  "cookie2",
  "date",
  "dnt",
  "expect",
  "host",
  "keep-alive",
  "origin",
  "referer",
  "set-cookie",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "via",
]);

const SENSITIVE_EXACT = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "x-api-key",
  "api-key",
  "apikey",
  "x-auth-token",
  "x-access-token",
  "x-csrf-token",
  "x-xsrf-token",
]);

const SENSITIVE_PATTERN =
  /(token|secret|password|passwd|api[-_]?key|session|credential|signature)/i;

export const COMMON_HEADERS: ReadonlyArray<{ name: string; values: string[] }> = [
  {
    name: "Accept",
    values: ["application/json", "*/*", "text/plain", "application/xml", "text/html"],
  },
  {
    name: "Content-Type",
    values: [
      "application/json",
      "text/plain",
      "application/x-www-form-urlencoded",
      "application/xml",
      "text/html",
    ],
  },
  { name: "Authorization", values: ["Bearer {{token}}"] },
  { name: "Cache-Control", values: ["no-cache", "no-store", "max-age=0"] },
  { name: "Accept-Language", values: ["en-US", "en", "km"] },
  { name: "If-None-Match", values: [] },
  { name: "If-Modified-Since", values: [] },
  { name: "X-Request-ID", values: ["{{$guid}}"] },
  { name: "X-API-Key", values: ["{{apiKey}}"] },
];

export function isValidHeaderName(name: string): boolean {
  return TOKEN_PATTERN.test(name);
}

export type HeaderValueCheck = { ok: true } | { ok: false; message: string };

export function validateHeaderValue(value: string): HeaderValueCheck {
  if (/[\r\n\0]/.test(value)) {
    return { ok: false, message: "Header values must not contain line breaks or NUL characters." };
  }
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code > 0xff) {
      return {
        ok: false,
        message:
          "Header values may only contain Latin-1 characters. Encode other characters first.",
      };
    }
    if (code < 0x20 && code !== 0x09) {
      return { ok: false, message: "Header values must not contain control characters." };
    }
  }
  return { ok: true };
}

export function isForbiddenHeader(name: string): boolean {
  const lower = name.toLowerCase();
  return FORBIDDEN_HEADERS.has(lower) || lower.startsWith("proxy-") || lower.startsWith("sec-");
}

export function isSensitiveHeaderName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return SENSITIVE_EXACT.has(lower) || SENSITIVE_PATTERN.test(lower);
}

/**
 * A header value is treated as secret when the header name is sensitive and
 * the value is a literal (i.e. not just a {{variable}} reference).
 */
export function isSecretHeaderValue(name: string, value: string): boolean {
  if (!value) return false;
  if (!isSensitiveHeaderName(name)) return false;
  return !isOnlyVariableReferences(value.replace(/^(Bearer|Basic|Token)\s+/i, ""));
}

export interface HeaderIssue {
  index: number;
  level: "error" | "warning";
  message: string;
}

export function validateHeaders(
  headers: ReadonlyArray<{ key: string; value: string; enabled: boolean }>,
): HeaderIssue[] {
  const issues: HeaderIssue[] = [];
  headers.forEach((header, index) => {
    if (!header.enabled) return;
    const name = header.key.trim();
    if (!name) {
      if (header.value) issues.push({ index, level: "error", message: "Header name is required." });
      return;
    }
    if (!isValidHeaderName(name)) {
      issues.push({
        index,
        level: "error",
        message: `"${name}" is not a valid header name (letters, digits and !#$%&'*+-.^_\`|~ only).`,
      });
    } else if (isForbiddenHeader(name)) {
      issues.push({
        index,
        level: "warning",
        message: `"${name}" is controlled by the browser and will be ignored.`,
      });
    }
    const valueCheck = validateHeaderValue(header.value);
    if (!valueCheck.ok) issues.push({ index, level: "error", message: valueCheck.message });
  });
  return issues;
}

export function findHeader<T extends { name: string }>(
  headers: readonly T[],
  name: string,
): T | undefined {
  const lower = name.toLowerCase();
  return headers.find((h) => h.name.toLowerCase() === lower);
}
