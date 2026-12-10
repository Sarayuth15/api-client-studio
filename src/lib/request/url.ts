import type { KeyValue } from "@/lib/types";
import { createKeyValue } from "@/lib/request/factory";

export interface SplitUrl {
  base: string;
  query: string | null;
  hash: string | null;
}

/**
 * Split a URL string into base / query / hash without using the URL
 * constructor, so templates such as `{{baseUrl}}/posts?id=1` are supported.
 */
export function splitUrl(raw: string): SplitUrl {
  let rest = raw;
  let hash: string | null = null;
  const hashIndex = rest.indexOf("#");
  if (hashIndex >= 0) {
    hash = rest.slice(hashIndex + 1);
    rest = rest.slice(0, hashIndex);
  }
  const qIndex = rest.indexOf("?");
  if (qIndex >= 0) {
    return { base: rest.slice(0, qIndex), query: rest.slice(qIndex + 1), hash };
  }
  return { base: rest, query: null, hash };
}

/** decodeURIComponent that never throws on malformed sequences. */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value.replace(/%([0-9A-Fa-f]{2})/g, (m, hex: string) => {
      const code = parseInt(hex, 16);
      return code < 0x80 ? String.fromCharCode(code) : m;
    });
  }
}

/** Parse a raw query string into ordered key/value pairs (duplicates kept). */
export function parseQueryString(query: string): Array<{ key: string; value: string }> {
  if (!query) return [];
  return query
    .split("&")
    .filter((part) => part.length > 0)
    .map((part) => {
      const eq = part.indexOf("=");
      if (eq < 0) return { key: safeDecode(part), value: "" };
      return { key: safeDecode(part.slice(0, eq)), value: safeDecode(part.slice(eq + 1)) };
    });
}

/**
 * Encode a query component for the *final* request URL (RFC 3986 strict).
 */
export function encodeQueryComponent(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * Encode a query component for *display* in the URL bar: only characters that
 * would break round-tripping are encoded, and {{variables}} are preserved.
 */
export function encodeForDisplay(value: string): string {
  return value.replace(/[%&#=+\s]/g, (c) => {
    if (c === " ") return "%20";
    return encodeURIComponent(c);
  });
}

export function serializeQuery(
  pairs: ReadonlyArray<{ key: string; value: string }>,
  encode: (v: string) => string = encodeQueryComponent,
): string {
  return pairs.map(({ key, value }) => `${encode(key)}=${encode(value)}`).join("&");
}

/**
 * Sync params from a newly typed URL. Disabled params are kept (they are not
 * represented in the URL), enabled params are replaced by what the URL says,
 * re-using existing ids where key/position match to keep React keys stable.
 */
export function paramsFromUrl(url: string, previous: readonly KeyValue[]): KeyValue[] {
  const { query } = splitUrl(url);
  const parsed = query === null ? [] : parseQueryString(query);
  const enabledPrev = previous.filter((p) => p.enabled);
  const disabled = previous.filter((p) => !p.enabled);
  const next: KeyValue[] = parsed.map((pair, index) => {
    const prev = enabledPrev[index];
    return prev
      ? { ...prev, key: pair.key, value: pair.value }
      : createKeyValue({ key: pair.key, value: pair.value });
  });
  return [...next, ...disabled];
}

/** Rebuild the URL bar text after params were edited in the table. */
export function urlFromParams(url: string, params: readonly KeyValue[]): string {
  const { base, hash } = splitUrl(url);
  const enabled = params.filter((p) => p.enabled && (p.key !== "" || p.value !== ""));
  const query = serializeQuery(enabled, encodeForDisplay);
  return `${base}${query ? `?${query}` : ""}${hash !== null ? `#${hash}` : ""}`;
}

export type UrlValidation = { ok: true; url: URL } | { ok: false; message: string };

/** Validate a fully-resolved URL: must be absolute and use http(s). */
export function validateHttpUrl(raw: string): UrlValidation {
  const value = raw.trim();
  if (!value) return { ok: false, message: "Enter a request URL." };
  if (/\s/.test(value.replace(/%20/g, ""))) {
    return { ok: false, message: "URL must not contain whitespace. Use %20 or a query parameter." };
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
      return {
        ok: false,
        message:
          "URL must be absolute and start with http:// or https:// (e.g. https://api.example.com).",
      };
    }
    return { ok: false, message: "Invalid URL." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      message: `Unsupported protocol "${parsed.protocol}". Only http and https are allowed.`,
    };
  }
  if (!parsed.hostname) return { ok: false, message: "URL must include a host name." };
  if (parsed.username || parsed.password) {
    return {
      ok: false,
      message: "Credentials in the URL are not allowed. Use the Authorization tab instead.",
    };
  }
  return { ok: true, url: parsed };
}

/**
 * Add a scheme when the user typed a bare host (e.g. `api.example.com/users`).
 * Templates starting with {{ are left untouched.
 */
export function normalizeUrlInput(raw: string): string {
  const value = raw.trim();
  if (!value || value.startsWith("{{") || /^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return value;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(value)) return `http://${value}`;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/|\?|$)/.test(value)) return `https://${value}`;
  return value;
}

/** Build the final URL from a resolved base and resolved query pairs. */
export function buildFinalUrl(
  resolvedBase: string,
  query: ReadonlyArray<{ key: string; value: string }>,
): string {
  const base = resolvedBase.trim();
  const qs = serializeQuery(query.filter((q) => q.key !== "" || q.value !== ""));
  if (!qs) return base;
  return `${base}${base.includes("?") ? "&" : "?"}${qs}`;
}
