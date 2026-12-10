import { hasCredentials, mergeAuthSecrets, stripAuthSecrets } from "@/lib/auth/auth";
import { isSecretHeaderValue } from "@/lib/request/headers";
import type { ApiRequest, AuthConfig, Environment } from "@/lib/types";

/**
 * Secrets (credentials, sensitive header values, secret environment values)
 * live only in this in-memory store unless the user explicitly consented to
 * persisting them. The store is cleared when the page is reloaded.
 */
const memory = new Map<string, unknown>();

export const secretMemory = {
  get<T>(key: string): T | undefined {
    return memory.get(key) as T | undefined;
  },
  set(key: string, value: unknown): void {
    memory.set(key, value);
  },
  delete(key: string): void {
    memory.delete(key);
  },
  clear(): void {
    memory.clear();
  },
  size(): number {
    return memory.size;
  },
};

export interface RequestSecrets {
  auth: AuthConfig;
  headers: Record<string, string>;
  params: Record<string, string>;
}

const requestKey = (id: string) => `request:${id}`;
const envKey = (envId: string) => `env:${envId}`;

/** True when the request contains literal secrets that would be persisted. */
export function requestHasSecrets(request: ApiRequest): boolean {
  return (
    hasCredentials(request.auth) ||
    request.headers.some((h) => isSecretHeaderValue(h.key, h.value)) ||
    request.params.some((p) => isSecretHeaderValue(p.key, p.value))
  );
}

/** Remove literal secrets from a request (auth credentials, sensitive headers/params). */
export function stripRequestSecrets(request: ApiRequest): ApiRequest {
  return {
    ...request,
    auth: stripAuthSecrets(request.auth),
    headers: request.headers.map((h) =>
      isSecretHeaderValue(h.key, h.value) ? { ...h, value: "" } : h,
    ),
    params: request.params.map((p) =>
      isSecretHeaderValue(p.key, p.value) ? { ...p, value: "" } : p,
    ),
  };
}

export function extractRequestSecrets(request: ApiRequest): RequestSecrets {
  const headers: Record<string, string> = {};
  const params: Record<string, string> = {};
  request.headers.forEach((h) => {
    if (isSecretHeaderValue(h.key, h.value)) headers[h.id] = h.value;
  });
  request.params.forEach((p) => {
    if (isSecretHeaderValue(p.key, p.value)) params[p.id] = p.value;
  });
  return { auth: request.auth, headers, params };
}

export function mergeRequestSecrets(
  request: ApiRequest,
  secrets: RequestSecrets | undefined,
): ApiRequest {
  if (!secrets) return request;
  return {
    ...request,
    auth: mergeAuthSecrets(request.auth, secrets.auth),
    headers: request.headers.map((h) =>
      !h.value && secrets.headers[h.id] ? { ...h, value: secrets.headers[h.id]! } : h,
    ),
    params: request.params.map((p) =>
      !p.value && secrets.params[p.id] ? { ...p, value: secrets.params[p.id]! } : p,
    ),
  };
}

/**
 * Prepare a request for persistence. Without consent, secrets are stripped
 * and kept in memory so they still work for the rest of the session.
 */
export function sanitizeRequestForStorage(
  request: ApiRequest,
  persistSecrets: boolean,
): ApiRequest {
  if (persistSecrets) return request;
  if (requestHasSecrets(request))
    secretMemory.set(requestKey(request.id), extractRequestSecrets(request));
  return stripRequestSecrets(request);
}

/** Restore in-memory secrets into a request loaded from storage. */
export function restoreRequestSecrets(request: ApiRequest): ApiRequest {
  return mergeRequestSecrets(request, secretMemory.get<RequestSecrets>(requestKey(request.id)));
}

export function forgetRequestSecrets(requestId: string): void {
  secretMemory.delete(requestKey(requestId));
}

/* ------------------------------ Environments ------------------------------ */

export function stripEnvironmentSecrets(env: Environment): Environment {
  return { ...env, variables: env.variables.map((v) => (v.secret ? { ...v, value: "" } : v)) };
}

export function sanitizeEnvironmentForStorage(
  env: Environment,
  persistSecrets: boolean,
): Environment {
  if (persistSecrets) return env;
  const values: Record<string, string> = {};
  env.variables.forEach((v) => {
    if (v.secret && v.value) values[v.id] = v.value;
  });
  secretMemory.set(envKey(env.id), values);
  return stripEnvironmentSecrets(env);
}

export function restoreEnvironmentSecrets(env: Environment): Environment {
  const values = secretMemory.get<Record<string, string>>(envKey(env.id));
  if (!values) return env;
  return {
    ...env,
    variables: env.variables.map((v) =>
      v.secret && !v.value && values[v.id] ? { ...v, value: values[v.id]! } : v,
    ),
  };
}

export function forgetEnvironmentSecrets(envId: string): void {
  secretMemory.delete(envKey(envId));
}

/** Mask a secret for display, keeping a short hint of its length. */
export function maskValue(value: string): string {
  if (!value) return "";
  return "•".repeat(Math.min(Math.max(value.length, 6), 12));
}
