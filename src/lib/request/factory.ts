import type {
  ApiRequest,
  AuthConfig,
  BodyConfig,
  FormField,
  KeyValue,
  RequestSettings,
} from "@/lib/types";
import { createId } from "@/lib/utils";

export function createKeyValue(partial: Partial<KeyValue> = {}): KeyValue {
  return { id: createId(), key: "", value: "", enabled: true, ...partial };
}

export function createFormField(partial: Partial<FormField> = {}): FormField {
  return { id: createId(), key: "", value: "", enabled: true, type: "text", ...partial };
}

export function createDefaultAuth(): AuthConfig {
  return {
    type: "none",
    bearer: { token: "" },
    basic: { username: "", password: "" },
    apikey: { key: "X-API-Key", value: "", addTo: "header" },
    oauth2: {
      grantType: "manual",
      accessToken: "",
      headerPrefix: "Bearer",
      tokenUrl: "",
      clientId: "",
      clientSecret: "",
      scope: "",
      clientAuth: "body",
    },
  };
}

export function createDefaultBody(): BodyConfig {
  return { mode: "none", json: "", text: "", urlencoded: [], multipart: [] };
}

export function createDefaultSettings(timeoutMs = 30_000): RequestSettings {
  return { timeoutMs, redirect: "follow", credentials: "omit" };
}

export function createRequest(partial: Partial<ApiRequest> = {}): ApiRequest {
  const now = Date.now();
  return {
    id: createId(),
    name: "Untitled request",
    method: "GET",
    url: "",
    params: [],
    headers: [],
    auth: createDefaultAuth(),
    body: createDefaultBody(),
    settings: createDefaultSettings(),
    collectionId: null,
    folderId: null,
    order: 0,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

/** Deep clone that is safe for our plain-data request objects. */
export function cloneRequest(request: ApiRequest): ApiRequest {
  return structuredClone(request);
}
