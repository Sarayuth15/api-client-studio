import { describe, expect, it } from "vitest";
import { createKeyValue } from "@/lib/request/factory";
import {
  buildFinalUrl,
  encodeQueryComponent,
  normalizeUrlInput,
  paramsFromUrl,
  parseQueryString,
  splitUrl,
  urlFromParams,
  validateHttpUrl,
} from "@/lib/request/url";

describe("splitUrl", () => {
  it("splits base, query and hash", () => {
    expect(splitUrl("https://a.com/x?y=1&z=2#frag")).toEqual({
      base: "https://a.com/x",
      query: "y=1&z=2",
      hash: "frag",
    });
  });
  it("supports templates that the URL constructor rejects", () => {
    expect(splitUrl("{{baseUrl}}/posts?id={{id}}")).toEqual({
      base: "{{baseUrl}}/posts",
      query: "id={{id}}",
      hash: null,
    });
  });
});

describe("query parameters", () => {
  it("parses duplicate keys and decodes values", () => {
    expect(parseQueryString("tag=a&tag=b%20c&empty&x=")).toEqual([
      { key: "tag", value: "a" },
      { key: "tag", value: "b c" },
      { key: "empty", value: "" },
      { key: "x", value: "" },
    ]);
  });

  it("tolerates malformed percent sequences", () => {
    expect(parseQueryString("q=100%&r=%E0%A4%A")).toEqual([
      { key: "q", value: "100%" },
      { key: "r", value: "%E0%A4%A" },
    ]);
  });

  it("syncs params from URL keeping disabled params", () => {
    const disabled = createKeyValue({ key: "debug", value: "1", enabled: false });
    const params = paramsFromUrl("https://a.com?x=1&x=2", [disabled]);
    expect(params.map((p) => [p.key, p.value, p.enabled])).toEqual([
      ["x", "1", true],
      ["x", "2", true],
      ["debug", "1", false],
    ]);
  });

  it("rebuilds the URL bar from params, preserving variables and hash", () => {
    const params = [
      createKeyValue({ key: "q", value: "a&b c" }),
      createKeyValue({ key: "id", value: "{{userId}}" }),
      createKeyValue({ key: "off", value: "1", enabled: false }),
    ];
    expect(urlFromParams("{{baseUrl}}/search?old=1#top", params)).toBe(
      "{{baseUrl}}/search?q=a%26b%20c&id={{userId}}#top",
    );
  });

  it("round-trips URL -> params -> URL", () => {
    const url = "https://a.com/p?a=1&b=x%26y&c=50%25";
    const params = paramsFromUrl(url, []);
    expect(params.map((p) => p.value)).toEqual(["1", "x&y", "50%"]);
    expect(urlFromParams(url, params)).toBe(url);
  });
});

describe("final URL construction", () => {
  it("encodes keys and values strictly", () => {
    expect(encodeQueryComponent("a b&c=d/é!*")).toBe("a%20b%26c%3Dd%2F%C3%A9%21%2A");
    expect(
      buildFinalUrl("https://api.test/items", [
        { key: "q", value: "hello world" },
        { key: "tag", value: "a" },
        { key: "tag", value: "b" },
      ]),
    ).toBe("https://api.test/items?q=hello%20world&tag=a&tag=b");
  });

  it("appends to an existing query string", () => {
    expect(buildFinalUrl("https://api.test/?x=1", [{ key: "y", value: "2" }])).toBe(
      "https://api.test/?x=1&y=2",
    );
  });
});

describe("validateHttpUrl", () => {
  it("accepts http and https", () => {
    expect(validateHttpUrl("https://example.com/a").ok).toBe(true);
    expect(validateHttpUrl("http://localhost:3000").ok).toBe(true);
  });
  it.each([
    ["", "Enter a request URL"],
    ["example", "absolute"],
    ["ftp://example.com", "Unsupported protocol"],
    ["javascript:alert(1)", "Unsupported protocol"],
    ["file:///etc/passwd", "Unsupported protocol"],
    ["https://user:pass@example.com", "Credentials in the URL"],
    ["https://exa mple.com", "whitespace"],
  ])("rejects %s", (url, message) => {
    const result = validateHttpUrl(url);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(message);
  });
});

describe("normalizeUrlInput", () => {
  it("adds a scheme to bare hosts", () => {
    expect(normalizeUrlInput("api.example.com/users")).toBe("https://api.example.com/users");
    expect(normalizeUrlInput("localhost:8080/x")).toBe("http://localhost:8080/x");
    expect(normalizeUrlInput("{{baseUrl}}/x")).toBe("{{baseUrl}}/x");
    expect(normalizeUrlInput("https://a.com")).toBe("https://a.com");
  });
});
