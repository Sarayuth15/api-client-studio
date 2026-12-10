import type { ParsedResponse, ResponseHeader, ResponseKind } from "@/lib/types";

const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/svg+xml",
]);

/** Text above this size is not pretty printed to keep the UI responsive. */
export const PRETTY_PRINT_LIMIT = 5 * 1024 * 1024;

export function getContentType(headers: readonly ResponseHeader[]): string {
  const header = headers.find((h) => h.name.toLowerCase() === "content-type");
  return header?.value ?? "";
}

export function mimeType(contentType: string): string {
  return contentType.split(";")[0]?.trim().toLowerCase() ?? "";
}

export function charset(contentType: string): string {
  const match = /charset\s*=\s*"?([^";]+)"?/i.exec(contentType);
  return match?.[1]?.trim().toLowerCase() ?? "utf-8";
}

function looksLikeJson(text: string): boolean {
  const t = text.trimStart();
  return t.startsWith("{") || t.startsWith("[");
}

export function detectKind(contentType: string, text: string, size: number): ResponseKind {
  if (size === 0) return "empty";
  const mime = mimeType(contentType);
  if (IMAGE_TYPES.has(mime)) return "image";
  if (mime === "application/json" || mime.endsWith("+json") || mime === "text/json") return "json";
  if (mime === "text/html" || mime === "application/xhtml+xml") return "html";
  if (mime === "application/xml" || mime === "text/xml" || mime.endsWith("+xml")) return "xml";
  if (
    mime.startsWith("text/") ||
    mime === "application/javascript" ||
    mime === "application/x-www-form-urlencoded" ||
    mime === "application/graphql"
  ) {
    return "text";
  }
  if (!mime || mime === "application/octet-stream") {
    if (looksLikeJson(text)) {
      try {
        JSON.parse(text);
        return "json";
      } catch {
        /* fall through */
      }
    }
    if (isProbablyText(text)) return "text";
  }
  if (
    mime.startsWith("image/") ||
    mime.startsWith("audio/") ||
    mime.startsWith("video/") ||
    mime.includes("zip") ||
    mime === "application/pdf" ||
    mime === "application/octet-stream"
  ) {
    return "binary";
  }
  return isProbablyText(text) ? "text" : "binary";
}

function isProbablyText(text: string): boolean {
  if (!text) return true;
  const sample = text.slice(0, 2000);
  let control = 0;
  for (let i = 0; i < sample.length; i++) {
    const c = sample.charCodeAt(i);
    if (c === 0xfffd || (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d)) control++;
  }
  return control / sample.length < 0.05;
}

export function decodeText(bytes: Uint8Array, contentType: string): string {
  try {
    return new TextDecoder(charset(contentType), { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
}

export interface ParseOptions {
  /** Create blob URLs for images (browser only). */
  createObjectUrl?: (blob: Blob) => string;
  truncated?: boolean;
}

/**
 * Parse raw response bytes into a displayable form.
 * HTML is never rendered - it is treated as plain text.
 */
export function parseResponse(
  bytes: Uint8Array,
  headers: readonly ResponseHeader[],
  options: ParseOptions = {},
): ParsedResponse {
  const contentType = getContentType(headers);
  const truncated = options.truncated ?? false;
  const mime = mimeType(contentType);
  const text =
    IMAGE_TYPES.has(mime) && mime !== "image/svg+xml" ? "" : decodeText(bytes, contentType);
  const kind = detectKind(contentType, text, bytes.byteLength);

  let pretty: string | null = null;
  let jsonError: string | null = null;
  let imageUrl: string | null = null;

  if (kind === "json") {
    if (truncated) {
      jsonError =
        "Response was truncated because it exceeded the size limit; JSON cannot be validated.";
    } else {
      try {
        const value: unknown = JSON.parse(text);
        pretty = text.length <= PRETTY_PRINT_LIMIT ? JSON.stringify(value, null, 2) : text;
      } catch (error) {
        jsonError = error instanceof Error ? error.message : "Invalid JSON";
      }
    }
  } else if (kind === "xml" || kind === "html") {
    pretty = text.length <= PRETTY_PRINT_LIMIT ? formatMarkup(text) : text;
  }

  if (kind === "image" && options.createObjectUrl && !truncated) {
    // Copy into a fresh ArrayBuffer-backed array for Blob compatibility.
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    imageUrl = options.createObjectUrl(new Blob([copy.buffer], { type: mime }));
  }

  return { kind, contentType, text, pretty, jsonError, imageUrl, truncated };
}

/**
 * Very small, safe indenter for XML/HTML text. Purely string based - the
 * markup is never parsed into a DOM or executed.
 */
export function formatMarkup(markup: string): string {
  if (markup.length > 500_000 || /\n\s+</.test(markup.slice(0, 2000))) return markup;
  const tokens = markup.replace(/>\s*</g, ">\n<").split("\n");
  let depth = 0;
  const lines: string[] = [];
  for (const raw of tokens) {
    const line = raw.trim();
    if (!line) continue;
    const isClosing = /^<\//.test(line);
    const isSelfClosing =
      /\/>$/.test(line) || /^<(!|\?)/.test(line) || /^<(meta|link|br|hr|img|input)\b/i.test(line);
    const opensAndCloses = /^<[^/!?][^>]*>.*<\/[^>]+>$/.test(line);
    if (isClosing) depth = Math.max(0, depth - 1);
    lines.push(`${"  ".repeat(depth)}${line}`);
    if (!isClosing && !isSelfClosing && !opensAndCloses && line.startsWith("<")) depth++;
  }
  return lines.join("\n");
}

export function statusCategory(
  status: number,
): "info" | "success" | "redirect" | "client" | "server" | "unknown" {
  if (status >= 100 && status < 200) return "info";
  if (status >= 200 && status < 300) return "success";
  if (status >= 300 && status < 400) return "redirect";
  if (status >= 400 && status < 500) return "client";
  if (status >= 500 && status < 600) return "server";
  return "unknown";
}

export function fileExtensionFor(kind: ResponseKind, contentType: string): string {
  const mime = mimeType(contentType);
  switch (kind) {
    case "json":
      return "json";
    case "html":
      return "html.txt";
    case "xml":
      return "xml";
    case "image":
      return mime.split("/")[1]?.replace("svg+xml", "svg").replace("x-icon", "ico") ?? "img";
    case "text":
      return "txt";
    default:
      return "bin";
  }
}

/** Search for all occurrences of `query` in `text` (case-insensitive). */
export function findMatches(
  text: string,
  query: string,
  limit = 1000,
): Array<{ start: number; end: number }> {
  if (!query) return [];
  const haystack = text.toLowerCase();
  const needle = query.toLowerCase();
  const matches: Array<{ start: number; end: number }> = [];
  let index = haystack.indexOf(needle);
  while (index >= 0 && matches.length < limit) {
    matches.push({ start: index, end: index + needle.length });
    index = haystack.indexOf(needle, index + needle.length);
  }
  return matches;
}

export interface CookieInfo {
  name: string;
  value: string;
  attributes: string;
}

/** Parse Set-Cookie headers, if the browser exposes any (it usually does not). */
export function parseSetCookies(headers: readonly ResponseHeader[]): CookieInfo[] {
  return headers
    .filter((h) => h.name.toLowerCase() === "set-cookie")
    .flatMap((h) => h.value.split(/,(?=\s*[^;=\s]+=)/))
    .map((cookie) => {
      const [pair = "", ...attrs] = cookie.split(";");
      const eq = pair.indexOf("=");
      return {
        name: eq >= 0 ? pair.slice(0, eq).trim() : pair.trim(),
        value: eq >= 0 ? pair.slice(eq + 1).trim() : "",
        attributes: attrs.map((a) => a.trim()).join("; "),
      };
    });
}
