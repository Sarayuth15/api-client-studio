import { describe, expect, it } from "vitest";
import { applyAuth, base64Encode, hasCredentials, stripAuthSecrets } from "@/lib/auth/auth";
import {
  createVariableContext,
  findVariables,
  isOnlyVariableReferences,
  resolveVariables,
} from "@/lib/env/resolver";
import { createDefaultAuth } from "@/lib/request/factory";
import {
  isForbiddenHeader,
  isSecretHeaderValue,
  isSensitiveHeaderName,
  isValidHeaderName,
  validateHeaders,
  validateHeaderValue,
} from "@/lib/request/headers";
import type { EnvVariable } from "@/lib/types";

const v = (key: string, value: string, extra: Partial<EnvVariable> = {}): EnvVariable => ({
  id: key,
  key,
  value,
  enabled: true,
  secret: false,
  ...extra,
});

describe("header validation", () => {
  it("validates header names", () => {
    expect(isValidHeaderName("Content-Type")).toBe(true);
    expect(isValidHeaderName("X-Custom_1")).toBe(true);
    expect(isValidHeaderName("Bad Header")).toBe(false);
    expect(isValidHeaderName("Bad:Header")).toBe(false);
    expect(isValidHeaderName("")).toBe(false);
  });

  it("rejects header injection and non-latin1 values", () => {
    expect(validateHeaderValue("ok value").ok).toBe(true);
    expect(validateHeaderValue("a\r\nX-Injected: 1").ok).toBe(false);
    expect(validateHeaderValue("ឈ្មោះ").ok).toBe(false);
  });

  it("flags forbidden and sensitive headers", () => {
    expect(isForbiddenHeader("Host")).toBe(true);
    expect(isForbiddenHeader("Sec-Fetch-Mode")).toBe(true);
    expect(isForbiddenHeader("Accept")).toBe(false);
    expect(isSensitiveHeaderName("Authorization")).toBe(true);
    expect(isSensitiveHeaderName("X-Session-Token")).toBe(true);
    expect(isSensitiveHeaderName("Accept")).toBe(false);
  });

  it("treats variable references as non-secret", () => {
    expect(isSecretHeaderValue("Authorization", "Bearer abc123")).toBe(true);
    expect(isSecretHeaderValue("Authorization", "Bearer {{token}}")).toBe(false);
    expect(isSecretHeaderValue("Accept", "application/json")).toBe(false);
  });

  it("reports issues per row and ignores disabled rows", () => {
    const issues = validateHeaders([
      { key: "Good", value: "1", enabled: true },
      { key: "Bad Name", value: "1", enabled: true },
      { key: "Host", value: "x", enabled: true },
      { key: "Bad Name", value: "1", enabled: false },
    ]);
    expect(issues).toHaveLength(2);
    expect(issues[0]).toMatchObject({ index: 1, level: "error" });
    expect(issues[1]).toMatchObject({ index: 2, level: "warning" });
  });
});

describe("environment variable resolution", () => {
  const ctx = createVariableContext([
    v("baseUrl", "https://api.test"),
    v("token", "s3cr3t", { secret: true }),
    v("disabled", "x", { enabled: false }),
  ]);

  it("replaces known variables and reports unresolved ones", () => {
    const result = resolveVariables(
      "{{baseUrl}}/users/{{ userId }}?t={{token}}&d={{disabled}}",
      ctx,
    );
    expect(result.value).toBe("https://api.test/users/{{ userId }}?t=s3cr3t&d={{disabled}}");
    expect(result.unresolved).toEqual(["userId", "disabled"]);
    expect(result.usedSecrets).toEqual(["s3cr3t"]);
  });

  it("does not resolve recursively", () => {
    const loop = createVariableContext([v("a", "{{b}}"), v("b", "{{a}}")]);
    expect(resolveVariables("{{a}}", loop).value).toBe("{{b}}");
  });

  it("supports dynamic variables", () => {
    expect(resolveVariables("{{$timestamp}}", ctx).value).toMatch(/^\d{10}$/);
    expect(resolveVariables("{{$guid}}", ctx).value).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("finds variable names", () => {
    expect(findVariables("{{a}} {{ b }} {{a}}")).toEqual(["a", "b"]);
    expect(isOnlyVariableReferences("{{token}}")).toBe(true);
    expect(isOnlyVariableReferences("abc{{token}}")).toBe(false);
  });
});

describe("authentication", () => {
  it("adds bearer tokens to the Authorization header", () => {
    const auth = { ...createDefaultAuth(), type: "bearer" as const, bearer: { token: "abc" } };
    const result = applyAuth(auth);
    expect(result.headers).toEqual([
      { name: "Authorization", value: "Bearer abc", secret: true, source: "auth" },
    ]);
    expect(result.secrets).toContain("abc");
  });

  it("encodes basic auth as UTF-8 base64", () => {
    const auth = {
      ...createDefaultAuth(),
      type: "basic" as const,
      basic: { username: "user", password: "pässword" },
    };
    const header = applyAuth(auth).headers[0]!;
    expect(header.value).toBe(`Basic ${base64Encode("user:pässword")}`);
    expect(atob(header.value.slice(6))).toBe(
      String.fromCharCode(...new TextEncoder().encode("user:pässword")),
    );
  });

  it("places API keys in a header or query", () => {
    const header = applyAuth({
      ...createDefaultAuth(),
      type: "apikey",
      apikey: { key: "X-Key", value: "k1", addTo: "header" },
    });
    expect(header.headers[0]).toMatchObject({ name: "X-Key", value: "k1" });
    const query = applyAuth({
      ...createDefaultAuth(),
      type: "apikey",
      apikey: { key: "api_key", value: "k1", addTo: "query" },
    });
    expect(query.query).toEqual([{ key: "api_key", value: "k1", secret: true }]);
    expect(query.warnings.length).toBeGreaterThan(0);
  });

  it("resolves variables in credentials", () => {
    const auth = {
      ...createDefaultAuth(),
      type: "bearer" as const,
      bearer: { token: "{{token}}" },
    };
    const result = applyAuth(auth, (value) => value.replace("{{token}}", "resolved"));
    expect(result.headers[0]?.value).toBe("Bearer resolved");
  });

  it("uses the OAuth 2.0 header prefix", () => {
    const auth = createDefaultAuth();
    auth.type = "oauth2";
    auth.oauth2.accessToken = "tok";
    auth.oauth2.headerPrefix = "Token";
    expect(applyAuth(auth).headers[0]?.value).toBe("Token tok");
  });

  it("strips literal credentials but keeps variable references", () => {
    const auth = createDefaultAuth();
    auth.type = "basic";
    auth.basic = { username: "admin", password: "hunter2" };
    auth.bearer.token = "{{token}}";
    expect(hasCredentials(auth)).toBe(true);
    const stripped = stripAuthSecrets(auth);
    expect(stripped.basic).toEqual({ username: "admin", password: "" });
    expect(stripped.bearer.token).toBe("{{token}}");
    expect(stripped.type).toBe("basic");
  });
});
