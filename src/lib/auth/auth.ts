import type { AuthConfig, PreparedHeader, PreparedQueryParam } from "@/lib/types";
import { createDefaultAuth } from "@/lib/request/factory";
import { isOnlyVariableReferences } from "@/lib/env/resolver";

export interface AuthApplication {
  headers: PreparedHeader[];
  query: PreparedQueryParam[];
  /** Resolved secret values introduced by auth (always masked in previews). */
  secrets: string[];
  warnings: string[];
}

export const AUTH_LABELS: Record<AuthConfig["type"], string> = {
  none: "No Auth",
  bearer: "Bearer Token",
  basic: "Basic Auth",
  apikey: "API Key",
  oauth2: "OAuth 2.0",
};

/** UTF-8 safe base64 encoding. */
export function base64Encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
}

/**
 * Turn an auth config into headers / query params. `resolve` performs
 * environment variable substitution on each credential value.
 */
export function applyAuth(
  auth: AuthConfig,
  resolve: (value: string) => string = (v) => v,
): AuthApplication {
  const result: AuthApplication = { headers: [], query: [], secrets: [], warnings: [] };
  switch (auth.type) {
    case "none":
      return result;
    case "bearer": {
      const token = resolve(auth.bearer.token).trim();
      if (!token) {
        result.warnings.push("Bearer token is empty.");
        return result;
      }
      result.headers.push({
        name: "Authorization",
        value: `Bearer ${token}`,
        secret: true,
        source: "auth",
      });
      result.secrets.push(token);
      return result;
    }
    case "basic": {
      const username = resolve(auth.basic.username);
      const password = resolve(auth.basic.password);
      if (!username && !password) {
        result.warnings.push("Basic auth username and password are empty.");
        return result;
      }
      if (username.includes(":"))
        result.warnings.push('Basic auth usernames must not contain ":".');
      const encoded = base64Encode(`${username}:${password}`);
      result.headers.push({
        name: "Authorization",
        value: `Basic ${encoded}`,
        secret: true,
        source: "auth",
      });
      result.secrets.push(encoded);
      if (password) result.secrets.push(password);
      return result;
    }
    case "apikey": {
      const key = resolve(auth.apikey.key).trim();
      const value = resolve(auth.apikey.value);
      if (!key) {
        result.warnings.push("API key name is empty.");
        return result;
      }
      if (!value) result.warnings.push("API key value is empty.");
      if (auth.apikey.addTo === "header") {
        result.headers.push({ name: key, value, secret: true, source: "auth" });
      } else {
        result.query.push({ key, value, secret: true });
        result.warnings.push(
          "API keys in query strings can leak through logs and browser history. Prefer a header.",
        );
      }
      if (value) result.secrets.push(value);
      return result;
    }
    case "oauth2": {
      const token = resolve(auth.oauth2.accessToken).trim();
      if (!token) {
        result.warnings.push("OAuth 2.0 access token is empty. Paste a token or fetch one first.");
        return result;
      }
      const prefix = auth.oauth2.headerPrefix.trim();
      result.headers.push({
        name: "Authorization",
        value: prefix ? `${prefix} ${token}` : token,
        secret: true,
        source: "auth",
      });
      result.secrets.push(token);
      return result;
    }
  }
}

/** Returns true when the auth config holds any literal credential. */
export function hasCredentials(auth: AuthConfig): boolean {
  const literal = (v: string) => v.trim() !== "" && !isOnlyVariableReferences(v);
  switch (auth.type) {
    case "none":
      return false;
    case "bearer":
      return literal(auth.bearer.token);
    case "basic":
      return literal(auth.basic.password) || literal(auth.basic.username);
    case "apikey":
      return literal(auth.apikey.value);
    case "oauth2":
      return literal(auth.oauth2.accessToken) || literal(auth.oauth2.clientSecret);
  }
}

/**
 * Remove literal credentials from an auth config while keeping its shape,
 * type and any {{variable}} references (which are not secrets themselves).
 */
export function stripAuthSecrets(auth: AuthConfig): AuthConfig {
  const keep = (v: string) => (isOnlyVariableReferences(v) ? v : "");
  return {
    ...auth,
    bearer: { token: keep(auth.bearer.token) },
    basic: { username: auth.basic.username, password: keep(auth.basic.password) },
    apikey: { ...auth.apikey, value: keep(auth.apikey.value) },
    oauth2: {
      ...auth.oauth2,
      accessToken: keep(auth.oauth2.accessToken),
      clientSecret: keep(auth.oauth2.clientSecret),
    },
  };
}

/** Merge in-memory secrets back into a stripped auth config. */
export function mergeAuthSecrets(
  stripped: AuthConfig,
  secrets: AuthConfig | undefined,
): AuthConfig {
  if (!secrets) return stripped;
  const pick = (a: string, b: string) => a || b;
  return {
    ...stripped,
    bearer: { token: pick(stripped.bearer.token, secrets.bearer.token) },
    basic: {
      username: pick(stripped.basic.username, secrets.basic.username),
      password: pick(stripped.basic.password, secrets.basic.password),
    },
    apikey: { ...stripped.apikey, value: pick(stripped.apikey.value, secrets.apikey.value) },
    oauth2: {
      ...stripped.oauth2,
      accessToken: pick(stripped.oauth2.accessToken, secrets.oauth2.accessToken),
      clientSecret: pick(stripped.oauth2.clientSecret, secrets.oauth2.clientSecret),
    },
  };
}

export function normalizeAuth(partial: Partial<AuthConfig> | undefined): AuthConfig {
  const base = createDefaultAuth();
  if (!partial) return base;
  return {
    type: partial.type ?? base.type,
    bearer: { ...base.bearer, ...partial.bearer },
    basic: { ...base.basic, ...partial.basic },
    apikey: { ...base.apikey, ...partial.apikey },
    oauth2: { ...base.oauth2, ...partial.oauth2 },
  };
}

export interface OAuthTokenResult {
  accessToken: string;
  tokenType: string | null;
  expiresIn: number | null;
  scope: string | null;
}

/**
 * OAuth 2.0 Client Credentials grant, executed directly from the browser to
 * the configured token endpoint (subject to CORS). Never sent anywhere else.
 * Note: exposing a client secret in a browser is only appropriate for testing.
 */
export async function fetchClientCredentialsToken(
  config: AuthConfig["oauth2"],
  resolve: (value: string) => string = (v) => v,
  signal?: AbortSignal,
): Promise<OAuthTokenResult> {
  const tokenUrl = resolve(config.tokenUrl).trim();
  let parsed: URL;
  try {
    parsed = new URL(tokenUrl);
  } catch {
    throw new Error("Token URL is not a valid absolute URL.");
  }
  if (parsed.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(parsed.hostname)) {
    throw new Error("Token URL must use HTTPS (http is only allowed for localhost).");
  }
  const clientId = resolve(config.clientId);
  const clientSecret = resolve(config.clientSecret);
  const scope = resolve(config.scope).trim();
  const body = new URLSearchParams({ grant_type: "client_credentials" });
  if (scope) body.set("scope", scope);
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  if (config.clientAuth === "header") {
    headers.Authorization = `Basic ${base64Encode(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`)}`;
  } else {
    body.set("client_id", clientId);
    if (clientSecret) body.set("client_secret", clientSecret);
  }
  let response: Response;
  try {
    response = await fetch(parsed.toString(), {
      method: "POST",
      headers,
      body: body.toString(),
      credentials: "omit",
      signal,
    });
  } catch {
    throw new Error(
      "Could not reach the token endpoint. It may be offline or blocking browser requests (CORS).",
    );
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Token endpoint returned a non-JSON response (HTTP ${response.status}).`);
  }
  const record = (data ?? {}) as Record<string, unknown>;
  if (!response.ok || typeof record.access_token !== "string") {
    const err = typeof record.error === "string" ? record.error : `HTTP ${response.status}`;
    const desc =
      typeof record.error_description === "string" ? `: ${record.error_description}` : "";
    throw new Error(`Token request failed (${err}${desc}).`);
  }
  return {
    accessToken: record.access_token,
    tokenType: typeof record.token_type === "string" ? record.token_type : null,
    expiresIn: typeof record.expires_in === "number" ? record.expires_in : null,
    scope: typeof record.scope === "string" ? record.scope : null,
  };
}
