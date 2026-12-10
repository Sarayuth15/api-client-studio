import { serializeBody } from "@/lib/request/body";
import { estimateRequestSize } from "@/lib/request/prepare";
import type { ExecutionResult, PreparedRequest, ResponseHeader } from "@/lib/types";

export interface ExecuteOptions {
  /** External signal (e.g. a Cancel button). */
  signal?: AbortSignal;
  /** Maximum bytes of response body to keep in memory. */
  maxResponseBytes?: number;
  /** Injected for tests. */
  fetchImpl?: typeof fetch;
  now?: () => number;
}

const DEFAULT_MAX_BYTES = 20 * 1024 * 1024;

class TimeoutError extends Error {
  constructor() {
    super("timeout");
    this.name = "TimeoutError";
  }
}

export function buildFetchInit(
  prepared: PreparedRequest,
  signal?: AbortSignal,
): { url: string; init: RequestInit } {
  const headers = new Headers();
  for (const h of prepared.headers) {
    try {
      headers.append(h.name, h.value);
    } catch {
      // Invalid header values are reported by validation; skip defensively.
    }
  }
  const { body } = serializeBody(prepared.body);
  return {
    url: prepared.url,
    init: {
      method: prepared.method,
      headers,
      body,
      redirect: prepared.settings.redirect,
      credentials: prepared.settings.credentials,
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal,
    },
  };
}

async function readBody(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
): Promise<{ bytes: Uint8Array; size: number; truncated: boolean }> {
  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    const truncated = buffer.byteLength > maxBytes;
    return {
      bytes: truncated ? buffer.slice(0, maxBytes) : buffer,
      size: buffer.byteLength,
      truncated,
    };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let kept = 0;
  let size = 0;
  let truncated = false;
  const onAbort = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
      if (done) break;
      if (!value) continue;
      size += value.byteLength;
      if (kept < maxBytes) {
        const room = maxBytes - kept;
        const part = value.byteLength > room ? value.slice(0, room) : value;
        chunks.push(part);
        kept += part.byteLength;
        if (value.byteLength > room) truncated = true;
      } else {
        truncated = true;
        // Stop downloading once we have reached the limit.
        await reader.cancel();
        break;
      }
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
  const bytes = new Uint8Array(kept);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes, size, truncated };
}

/**
 * Execute a prepared request with the browser Fetch API.
 * Handles cancellation, timeouts, network/CORS failures and size limits.
 * The request goes directly to the target API - there is no proxy.
 */
export async function executeRequest(
  prepared: PreparedRequest,
  options: ExecuteOptions = {},
): Promise<ExecutionResult> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const now = options.now ?? (() => performance.now());
  const maxBytes = options.maxResponseBytes ?? DEFAULT_MAX_BYTES;
  const requestSize = estimateRequestSize(prepared);

  const controller = new AbortController();
  const onExternalAbort = () =>
    controller.abort(new DOMException("Request cancelled", "AbortError"));
  if (options.signal?.aborted) onExternalAbort();
  options.signal?.addEventListener("abort", onExternalAbort, { once: true });

  let timedOut = false;
  const timeoutMs = prepared.settings.timeoutMs;
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort(new TimeoutError());
        }, timeoutMs)
      : null;

  const start = now();
  try {
    const { url, init } = buildFetchInit(prepared, controller.signal);
    const response = await fetchImpl(url, init);
    const ttfbMs = now() - start;
    const headers: ResponseHeader[] = [];
    response.headers.forEach((value, name) => headers.push({ name, value }));
    const headersSize = headers.reduce((sum, h) => sum + h.name.length + h.value.length + 4, 0);

    const body =
      prepared.method === "HEAD" || response.type === "opaqueredirect"
        ? { bytes: new Uint8Array(0), size: 0, truncated: false }
        : await readBody(response, maxBytes, controller.signal);

    return {
      ok: true,
      status: response.status,
      statusText: response.statusText,
      headers,
      bodyBytes: body.bytes,
      bodySize: body.size,
      headersSize,
      truncated: body.truncated,
      durationMs: now() - start,
      ttfbMs,
      redirected: response.redirected,
      finalUrl: response.url || url,
      responseType: response.type,
      requestSize,
    };
  } catch (error) {
    const durationMs = now() - start;
    if (timedOut) {
      return {
        ok: false,
        kind: "timeout",
        message: `The request timed out after ${timeoutMs} ms. Increase the timeout in the request Settings tab if the API is slow.`,
        durationMs,
        requestSize,
      };
    }
    if (
      controller.signal.aborted ||
      (error instanceof DOMException && error.name === "AbortError")
    ) {
      return {
        ok: false,
        kind: "cancelled",
        message: "Request cancelled.",
        durationMs,
        requestSize,
      };
    }
    if (error instanceof TypeError) {
      return {
        ok: false,
        kind: "network",
        message:
          "Could not get a response. Possible causes: the server is unreachable, the TLS certificate is invalid, mixed content (HTTP API from an HTTPS page) was blocked, or the API does not allow browser requests from this origin (CORS). Browsers do not reveal which one - check the browser DevTools console for details.",
        durationMs,
        requestSize,
      };
    }
    return {
      ok: false,
      kind: "unknown",
      message: error instanceof Error ? error.message : "Unknown error",
      durationMs,
      requestSize,
    };
  } finally {
    if (timer) clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }
}
