import type { BodyConfig, HttpMethod, PreparedBody } from "@/lib/types";

export const BODY_MODE_LABELS: Record<BodyConfig["mode"], string> = {
  none: "None",
  json: "JSON",
  text: "Text",
  urlencoded: "Form URL Encoded",
  multipart: "Multipart Form",
};

export const METHODS_WITHOUT_BODY: ReadonlySet<HttpMethod> = new Set(["GET", "HEAD"]);

export type JsonValidation =
  { ok: true; value: unknown } | { ok: false; message: string; line?: number; column?: number };

/** Validate JSON text and return a friendly error with line/column if possible. */
export function validateJson(text: string): JsonValidation {
  if (!text.trim()) return { ok: false, message: "JSON body is empty." };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid JSON";
    const posMatch = /position (\d+)/i.exec(message);
    const lineColMatch = /line (\d+) column (\d+)/i.exec(message);
    if (lineColMatch) {
      return { ok: false, message, line: Number(lineColMatch[1]), column: Number(lineColMatch[2]) };
    }
    if (posMatch) {
      const pos = Number(posMatch[1]);
      const before = text.slice(0, pos);
      const line = before.split("\n").length;
      const column = pos - before.lastIndexOf("\n");
      return { ok: false, message, line, column };
    }
    return { ok: false, message };
  }
}

/** Pretty-print JSON; returns null if the text is not valid JSON. */
export function formatJson(text: string, indent = 2): string | null {
  try {
    return JSON.stringify(JSON.parse(text), null, indent);
  } catch {
    return null;
  }
}

/** Content-Type the body mode implies, or null if the browser must decide. */
export function defaultContentType(mode: BodyConfig["mode"]): string | null {
  switch (mode) {
    case "json":
      return "application/json";
    case "text":
      return "text/plain";
    case "urlencoded":
      return "application/x-www-form-urlencoded";
    case "multipart":
      // The browser generates "multipart/form-data; boundary=..." itself.
      return null;
    case "none":
      return null;
  }
}

export function serializeUrlEncoded(fields: ReadonlyArray<{ key: string; value: string }>): string {
  const params = new URLSearchParams();
  for (const field of fields) params.append(field.key, field.value);
  return params.toString();
}

export interface SerializedBody {
  body: BodyInit | undefined;
  size: number;
}

/** Turn a prepared body into a fetch BodyInit plus its approximate size in bytes. */
export function serializeBody(body: PreparedBody): SerializedBody {
  switch (body.kind) {
    case "none":
      return { body: undefined, size: 0 };
    case "text":
      return { body: body.text, size: new TextEncoder().encode(body.text).byteLength };
    case "urlencoded": {
      const text = serializeUrlEncoded(body.fields);
      return { body: text, size: new TextEncoder().encode(text).byteLength };
    }
    case "multipart": {
      const form = new FormData();
      let size = 0;
      for (const field of body.fields) {
        if (field.type === "text") {
          form.append(field.key, field.value);
          size += new TextEncoder().encode(field.key + field.value).byteLength + 100;
        } else if (field.file) {
          form.append(field.key, field.file, field.fileName);
          size += field.file.size + field.fileName.length + 150;
        }
      }
      return { body: form, size };
    }
  }
}

/** Human-readable preview of a prepared body (used for code gen and previews). */
export function bodyPreviewText(body: PreparedBody): string {
  switch (body.kind) {
    case "none":
      return "";
    case "text":
      return body.text;
    case "urlencoded":
      return serializeUrlEncoded(body.fields);
    case "multipart":
      return body.fields
        .map((f) => (f.type === "text" ? `${f.key}=${f.value}` : `${f.key}=@${f.fileName}`))
        .join("\n");
  }
}
