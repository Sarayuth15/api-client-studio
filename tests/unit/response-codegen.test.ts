import { describe, expect, it } from "vitest";
import { generateCode, SECRET_PLACEHOLDER, CODEGEN_TARGETS } from "@/lib/codegen";
import { createKeyValue, createRequest } from "@/lib/request/factory";
import { prepareRequest } from "@/lib/request/prepare";
import {
  detectKind,
  findMatches,
  formatMarkup,
  parseResponse,
  parseSetCookies,
  statusCategory,
} from "@/lib/response/parser";

const enc = (text: string) => new TextEncoder().encode(text);

describe("response parsing", () => {
  it("pretty prints JSON", () => {
    const parsed = parseResponse(enc('{"a":1}'), [
      { name: "content-type", value: "application/json; charset=utf-8" },
    ]);
    expect(parsed.kind).toBe("json");
    expect(parsed.pretty).toBe('{\n  "a": 1\n}');
    expect(parsed.jsonError).toBeNull();
  });

  it("reports invalid JSON", () => {
    const parsed = parseResponse(enc("{bad"), [
      { name: "content-type", value: "application/json" },
    ]);
    expect(parsed.kind).toBe("json");
    expect(parsed.jsonError).toBeTruthy();
    expect(parsed.text).toBe("{bad");
  });

  it("treats HTML as text and never renders it", () => {
    const html = "<html><body><script>alert(1)</script></body></html>";
    const parsed = parseResponse(enc(html), [{ name: "content-type", value: "text/html" }]);
    expect(parsed.kind).toBe("html");
    expect(parsed.text).toBe(html);
    expect(parsed.imageUrl).toBeNull();
  });

  it("detects xml, images, empty bodies and sniffed JSON", () => {
    expect(detectKind("application/xml", "<a/>", 4)).toBe("xml");
    expect(detectKind("application/atom+xml", "<a/>", 4)).toBe("xml");
    expect(detectKind("image/png", "", 10)).toBe("image");
    expect(detectKind("", "", 0)).toBe("empty");
    expect(detectKind("", '{"a":1}', 7)).toBe("json");
    expect(detectKind("application/problem+json", "{}", 2)).toBe("json");
  });

  it("creates image previews via object URLs", () => {
    const parsed = parseResponse(
      new Uint8Array([137, 80, 78, 71]),
      [{ name: "content-type", value: "image/png" }],
      {
        createObjectUrl: () => "blob:test",
      },
    );
    expect(parsed.imageUrl).toBe("blob:test");
  });

  it("indents markup", () => {
    expect(formatMarkup("<a><b>1</b><c/></a>")).toBe("<a>\n  <b>1</b>\n  <c/>\n</a>");
  });

  it("finds matches case-insensitively", () => {
    expect(findMatches("Foo foo FOO", "foo")).toHaveLength(3);
    expect(findMatches("abc", "")).toEqual([]);
  });

  it("categorises status codes and parses cookies", () => {
    expect(statusCategory(204)).toBe("success");
    expect(statusCategory(404)).toBe("client");
    expect(statusCategory(503)).toBe("server");
    expect(parseSetCookies([{ name: "set-cookie", value: "a=1; Path=/, b=2; HttpOnly" }])).toEqual([
      { name: "a", value: "1", attributes: "Path=/" },
      { name: "b", value: "2", attributes: "HttpOnly" },
    ]);
  });
});

describe("code generation", () => {
  const request = createRequest({
    method: "POST",
    url: "https://api.test/users?team=a b",
    params: [createKeyValue({ key: "team", value: "a b" })],
    headers: [createKeyValue({ key: "Accept", value: "application/json" })],
    body: {
      mode: "json",
      json: '{"name":"Sok","age":30}',
      text: "",
      urlencoded: [],
      multipart: [],
    },
  });
  request.auth.type = "bearer";
  request.auth.bearer.token = "super-secret-token";
  const prepared = prepareRequest(request).prepared!;

  it.each(CODEGEN_TARGETS.map((t) => t.id))(
    "%s reflects method, URL, headers and body and masks secrets",
    (target) => {
      const code = generateCode(target, prepared);
      expect(code).toContain("https://api.test/users?team=a%20b");
      expect(code.toLowerCase()).toContain("post");
      expect(code).toContain("Accept");
      expect(code).toContain("Sok");
      expect(code).not.toContain("super-secret-token");
      expect(code).toContain(SECRET_PLACEHOLDER);
    },
  );

  it("can include secrets when explicitly requested", () => {
    expect(generateCode("curl", prepared, { maskSecrets: false })).toContain(
      "Bearer super-secret-token",
    );
  });

  it("generates a valid cURL command", () => {
    const code = generateCode("curl", prepared);
    expect(code).toContain("curl --request POST");
    expect(code).toContain("--header 'Content-Type: application/json'");
    expect(code).toContain(`--data-raw '{"name":"Sok","age":30}'`);
  });

  it("escapes single quotes for the shell", () => {
    const r = createRequest({
      method: "POST",
      url: "https://a.test",
      body: { mode: "text", text: "it's", json: "", urlencoded: [], multipart: [] },
    });
    expect(generateCode("curl", prepareRequest(r).prepared!)).toContain(`--data-raw 'it'\\''s'`);
  });

  it("masks API keys in query strings", () => {
    const r = createRequest({ url: "https://a.test/x" });
    r.auth.type = "apikey";
    r.auth.apikey = { key: "api_key", value: "k&y", addTo: "query" };
    const code = generateCode("python", prepareRequest(r).prepared!);
    expect(code).not.toContain("k%26y");
    expect(code).not.toContain("k&y");
  });

  it("generates multipart code with FormData", () => {
    const r = createRequest({
      method: "POST",
      url: "https://a.test/upload",
      body: {
        mode: "multipart",
        json: "",
        text: "",
        urlencoded: [],
        multipart: [
          { id: "1", key: "title", value: "Hi", enabled: true, type: "text" },
          { id: "2", key: "file", value: "", enabled: true, type: "file", fileName: "photo.png" },
        ],
      },
    });
    const p = prepareRequest(r, { getFile: () => new Blob(["x"]) }).prepared!;
    expect(generateCode("fetch", p)).toContain("new FormData()");
    expect(generateCode("curl", p)).toContain(`--form 'file=@"photo.png"'`);
    expect(generateCode("python", p)).toContain('open("photo.png", "rb")');
    expect(generateCode("java", p)).toContain("multipart/form-data; boundary=");
  });
});
