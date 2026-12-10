import { describe, expect, it, vi } from "vitest";
import { formatJson, serializeBody, serializeUrlEncoded, validateJson } from "@/lib/request/body";
import { executeRequest } from "@/lib/request/execute";
import { createFormField, createKeyValue, createRequest } from "@/lib/request/factory";
import { prepareRequest } from "@/lib/request/prepare";
import type { EnvVariable, PreparedRequest } from "@/lib/types";

const env: EnvVariable[] = [
  { id: "1", key: "baseUrl", value: "https://api.test", enabled: true, secret: false },
  { id: "2", key: "token", value: "tok_123", enabled: true, secret: true },
  { id: "3", key: "userId", value: "42", enabled: true, secret: false },
];

describe("request body serialization", () => {
  it("validates and formats JSON", () => {
    expect(validateJson('{"a":1}').ok).toBe(true);
    const bad = validateJson('{\n  "a": 1,\n}');
    expect(bad.ok).toBe(false);
    expect(formatJson('{"a":[1,2]}')).toBe('{\n  "a": [\n    1,\n    2\n  ]\n}');
    expect(formatJson("{nope")).toBeNull();
  });

  it("serializes url-encoded bodies with duplicates", () => {
    expect(
      serializeUrlEncoded([
        { key: "a", value: "1 2" },
        { key: "a", value: "&" },
      ]),
    ).toBe("a=1+2&a=%26");
  });

  it("builds FormData for multipart without a manual content type", () => {
    const file = new Blob(["hello"], { type: "text/plain" });
    const { body, size } = serializeBody({
      kind: "multipart",
      fields: [
        { type: "text", key: "name", value: "x" },
        { type: "file", key: "upload", fileName: "hello.txt", file },
      ],
    });
    expect(body).toBeInstanceOf(FormData);
    expect((body as FormData).get("name")).toBe("x");
    expect(((body as FormData).get("upload") as File).name).toBe("hello.txt");
    expect(size).toBeGreaterThan(5);
  });
});

describe("prepareRequest", () => {
  it("resolves variables in URL, params, headers and body", () => {
    const request = createRequest({
      method: "POST",
      url: "{{baseUrl}}/users/{{userId}}?q=a b",
      params: [
        createKeyValue({ key: "q", value: "a b" }),
        createKeyValue({ key: "skip", value: "1", enabled: false }),
      ],
      headers: [createKeyValue({ key: "X-User", value: "{{userId}}" })],
      body: { mode: "json", json: '{"id": {{userId}}}', text: "", urlencoded: [], multipart: [] },
    });
    request.auth.type = "bearer";
    request.auth.bearer.token = "{{token}}";
    const { prepared, issues, unresolved } = prepareRequest(request, { variables: env });
    expect(issues.filter((i) => i.level === "error")).toEqual([]);
    expect(unresolved).toEqual([]);
    expect(prepared?.url).toBe("https://api.test/users/42?q=a%20b");
    expect(prepared?.headers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "X-User", value: "42" }),
        expect.objectContaining({ name: "Authorization", value: "Bearer tok_123", secret: true }),
        expect.objectContaining({
          name: "Content-Type",
          value: "application/json",
          source: "auto",
        }),
      ]),
    );
    expect(prepared?.body).toEqual({
      kind: "text",
      text: '{"id": 42}',
      contentType: "application/json",
    });
    expect(prepared?.secretValues).toContain("tok_123");
  });

  it("warns about unresolved variables", () => {
    const { issues, unresolved } = prepareRequest(
      createRequest({ url: "https://a.test/{{missing}}" }),
      { variables: env },
    );
    expect(unresolved).toEqual(["missing"]);
    expect(issues.some((i) => i.field === "env" && i.message.includes("{{missing}}"))).toBe(true);
  });

  it("returns errors for invalid URLs", () => {
    expect(prepareRequest(createRequest({ url: "notaurl" })).prepared).toBeNull();
    expect(prepareRequest(createRequest({ url: "ftp://x.test" })).issues[0]?.message).toContain(
      "Unsupported protocol",
    );
    expect(prepareRequest(createRequest({ url: "" })).issues[0]?.message).toContain(
      "Enter a request URL",
    );
  });

  it("drops bodies for GET and warns", () => {
    const { prepared, issues } = prepareRequest(
      createRequest({
        url: "https://a.test",
        body: { mode: "text", text: "hi", json: "", urlencoded: [], multipart: [] },
      }),
    );
    expect(prepared?.body.kind).toBe("none");
    expect(issues.some((i) => i.field === "body")).toBe(true);
  });

  it("removes manual Content-Type for multipart", () => {
    const field = createFormField({ key: "f", type: "file", fileName: "a.txt" });
    const { prepared, issues } = prepareRequest(
      createRequest({
        method: "POST",
        url: "https://a.test",
        headers: [createKeyValue({ key: "Content-Type", value: "multipart/form-data" })],
        body: { mode: "multipart", json: "", text: "", urlencoded: [], multipart: [field] },
      }),
      { getFile: () => new Blob(["x"]) },
    );
    expect(prepared?.headers.find((h) => h.name === "Content-Type")).toBeUndefined();
    expect(issues.some((i) => i.message.includes("boundary"))).toBe(true);
  });

  it("keeps a user supplied Content-Type for JSON", () => {
    const { prepared } = prepareRequest(
      createRequest({
        method: "POST",
        url: "https://a.test",
        headers: [createKeyValue({ key: "content-type", value: "application/vnd.api+json" })],
        body: { mode: "json", json: "{}", text: "", urlencoded: [], multipart: [] },
      }),
    );
    expect(prepared?.headers.filter((h) => h.name.toLowerCase() === "content-type")).toHaveLength(
      1,
    );
  });

  it("lets the auth tab override a manual Authorization header", () => {
    const request = createRequest({
      url: "https://a.test",
      headers: [createKeyValue({ key: "Authorization", value: "x" })],
    });
    request.auth.type = "bearer";
    request.auth.bearer.token = "t";
    const { prepared, issues } = prepareRequest(request);
    expect(prepared?.headers.filter((h) => h.name === "Authorization")).toEqual([
      expect.objectContaining({ value: "Bearer t" }),
    ]);
    expect(issues.some((i) => i.message.includes("overridden"))).toBe(true);
  });
});

function prepared(partial: Partial<PreparedRequest> = {}): PreparedRequest {
  return {
    method: "GET",
    url: "https://api.test/x",
    baseUrl: "https://api.test/x",
    query: [],
    headers: [],
    body: { kind: "none" },
    settings: { timeoutMs: 1000, redirect: "follow", credentials: "omit" },
    secretValues: [],
    ...partial,
  };
}

describe("executeRequest", () => {
  it("returns status, headers, body and timings", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response('{"ok":true}', {
          status: 201,
          statusText: "Created",
          headers: { "content-type": "application/json" },
        }),
    );
    const result = await executeRequest(prepared(), { fetchImpl });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.status).toBe(201);
      expect(new TextDecoder().decode(result.bodyBytes)).toBe('{"ok":true}');
      expect(result.bodySize).toBe(11);
      expect(result.headers).toEqual([{ name: "content-type", value: "application/json" }]);
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    }
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("follow");
  });

  it("reports network failures (including CORS)", async () => {
    const result = await executeRequest(prepared(), {
      fetchImpl: async () => Promise.reject(new TypeError("Failed to fetch")),
    });
    expect(result).toMatchObject({ ok: false, kind: "network" });
    if (!result.ok) expect(result.message).toContain("CORS");
  });

  const hangingFetch: typeof fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("Aborted", "AbortError")),
      );
    });

  it("times out", async () => {
    const result = await executeRequest(
      prepared({ settings: { timeoutMs: 20, redirect: "follow", credentials: "omit" } }),
      { fetchImpl: hangingFetch },
    );
    expect(result).toMatchObject({ ok: false, kind: "timeout" });
  });

  it("can be cancelled", async () => {
    const controller = new AbortController();
    const promise = executeRequest(
      prepared({ settings: { timeoutMs: 0, redirect: "follow", credentials: "omit" } }),
      {
        fetchImpl: hangingFetch,
        signal: controller.signal,
      },
    );
    controller.abort();
    expect(await promise).toMatchObject({ ok: false, kind: "cancelled" });
  });

  it("truncates large responses", async () => {
    const big = "x".repeat(5000);
    const result = await executeRequest(prepared(), {
      fetchImpl: async () => new Response(big),
      maxResponseBytes: 1000,
    });
    expect(result.ok && result.truncated).toBe(true);
    if (result.ok) expect(result.bodyBytes.byteLength).toBe(1000);
  });
});
