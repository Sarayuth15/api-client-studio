"use client";

import { useState } from "react";
import { KeyRoundIcon, LoaderIcon, ShieldCheckIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { SecretInput } from "@/components/shared/secret-input";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActiveEnvironment, useSettings } from "@/hooks/use-data";
import { applyAuth, AUTH_LABELS, fetchClientCredentialsToken } from "@/lib/auth/auth";
import { createVariableContext, resolveVariables } from "@/lib/env/resolver";
import { maskValue } from "@/lib/secrets/secrets";
import { AUTH_TYPES, type ApiRequest, type AuthConfig } from "@/lib/types";

function Field({
  id,
  label,
  children,
  hint,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  );
}

export function AuthPanel({
  request,
  onChange,
}: {
  request: ApiRequest;
  onChange: (updater: (r: ApiRequest) => ApiRequest) => void;
}) {
  const auth = request.auth;
  const env = useActiveEnvironment();
  const { settings } = useSettings();
  const [fetching, setFetching] = useState(false);
  const set = (patch: Partial<AuthConfig>) =>
    onChange((r) => ({ ...r, auth: { ...r.auth, ...patch } }));
  const ctx = createVariableContext(env?.variables ?? []);
  const resolve = (v: string) => resolveVariables(v, ctx).value;
  const preview = applyAuth(auth, resolve);

  const getToken = async () => {
    setFetching(true);
    try {
      const token = await fetchClientCredentialsToken(auth.oauth2, resolve);
      set({
        oauth2: {
          ...auth.oauth2,
          accessToken: token.accessToken,
          headerPrefix: auth.oauth2.headerPrefix || token.tokenType || "Bearer",
        },
      });
      toast.success(
        `Access token received${token.expiresIn ? ` (expires in ${token.expiresIn}s)` : ""}. It is kept in memory only.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Token request failed.");
    } finally {
      setFetching(false);
    }
  };

  return (
    <div className="grid max-w-2xl gap-5">
      <div className="grid gap-1.5">
        <Label>Auth type</Label>
        <Select value={auth.type} onValueChange={(v) => set({ type: v as AuthConfig["type"] })}>
          <SelectTrigger className="w-56" aria-label="Auth type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AUTH_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {AUTH_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {auth.type === "none" && (
        <p className="text-muted-foreground text-sm">
          This request does not use any authentication.
        </p>
      )}

      {auth.type === "bearer" && (
        <Field
          id="bearer-token"
          label="Token"
          hint="Sent as Authorization: Bearer <token>. You can use a variable such as {{token}}."
        >
          <SecretInput
            id="bearer-token"
            value={auth.bearer.token}
            placeholder="Token or {{token}}"
            onChange={(e) => set({ bearer: { token: e.target.value } })}
          />
        </Field>
      )}

      {auth.type === "basic" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="basic-username" label="Username">
            <Input
              id="basic-username"
              autoComplete="off"
              value={auth.basic.username}
              onChange={(e) => set({ basic: { ...auth.basic, username: e.target.value } })}
            />
          </Field>
          <Field id="basic-password" label="Password">
            <SecretInput
              id="basic-password"
              value={auth.basic.password}
              onChange={(e) => set({ basic: { ...auth.basic, password: e.target.value } })}
            />
          </Field>
        </div>
      )}

      {auth.type === "apikey" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="apikey-key" label="Key name">
            <Input
              id="apikey-key"
              value={auth.apikey.key}
              onChange={(e) => set({ apikey: { ...auth.apikey, key: e.target.value } })}
            />
          </Field>
          <Field id="apikey-value" label="Value">
            <SecretInput
              id="apikey-value"
              value={auth.apikey.value}
              onChange={(e) => set({ apikey: { ...auth.apikey, value: e.target.value } })}
            />
          </Field>
          <div className="grid gap-1.5">
            <Label>Add to</Label>
            <Select
              value={auth.apikey.addTo}
              onValueChange={(v) =>
                set({ apikey: { ...auth.apikey, addTo: v as "header" | "query" } })
              }
            >
              <SelectTrigger aria-label="Add API key to">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="header">Header</SelectItem>
                <SelectItem value="query">Query parameter</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {auth.type === "oauth2" && (
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label>Grant</Label>
            <Select
              value={auth.oauth2.grantType}
              onValueChange={(v) =>
                set({ oauth2: { ...auth.oauth2, grantType: v as "manual" | "client_credentials" } })
              }
            >
              <SelectTrigger className="w-72" aria-label="OAuth grant type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">Existing access token (paste)</SelectItem>
                <SelectItem value="client_credentials">Client Credentials (fetch token)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {auth.oauth2.grantType === "client_credentials" && (
            <div className="grid gap-4 rounded-md border p-3 sm:grid-cols-2">
              <Field id="oauth-token-url" label="Token URL">
                <Input
                  id="oauth-token-url"
                  placeholder="https://auth.example.com/oauth/token"
                  value={auth.oauth2.tokenUrl}
                  onChange={(e) => set({ oauth2: { ...auth.oauth2, tokenUrl: e.target.value } })}
                />
              </Field>
              <Field id="oauth-scope" label="Scope">
                <Input
                  id="oauth-scope"
                  placeholder="read write"
                  value={auth.oauth2.scope}
                  onChange={(e) => set({ oauth2: { ...auth.oauth2, scope: e.target.value } })}
                />
              </Field>
              <Field id="oauth-client-id" label="Client ID">
                <Input
                  id="oauth-client-id"
                  autoComplete="off"
                  value={auth.oauth2.clientId}
                  onChange={(e) => set({ oauth2: { ...auth.oauth2, clientId: e.target.value } })}
                />
              </Field>
              <Field id="oauth-client-secret" label="Client secret">
                <SecretInput
                  id="oauth-client-secret"
                  value={auth.oauth2.clientSecret}
                  onChange={(e) =>
                    set({ oauth2: { ...auth.oauth2, clientSecret: e.target.value } })
                  }
                />
              </Field>
              <div className="grid gap-1.5">
                <Label>Client authentication</Label>
                <Select
                  value={auth.oauth2.clientAuth}
                  onValueChange={(v) =>
                    set({ oauth2: { ...auth.oauth2, clientAuth: v as "body" | "header" } })
                  }
                >
                  <SelectTrigger aria-label="Client authentication">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="body">Credentials in request body</SelectItem>
                    <SelectItem value="header">HTTP Basic header</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end">
                <Button onClick={getToken} disabled={fetching || !auth.oauth2.tokenUrl}>
                  {fetching ? <LoaderIcon className="animate-spin" /> : <KeyRoundIcon />}
                  Get access token
                </Button>
              </div>
              <p className="text-muted-foreground text-xs sm:col-span-2">
                The token request goes only to the Token URL above, directly from your browser (CORS
                applies). Use client secrets in a browser for testing only.
              </p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <Field id="oauth-access-token" label="Access token">
              <SecretInput
                id="oauth-access-token"
                value={auth.oauth2.accessToken}
                onChange={(e) => set({ oauth2: { ...auth.oauth2, accessToken: e.target.value } })}
              />
            </Field>
            <Field id="oauth-prefix" label="Header prefix">
              <Input
                id="oauth-prefix"
                value={auth.oauth2.headerPrefix}
                onChange={(e) => set({ oauth2: { ...auth.oauth2, headerPrefix: e.target.value } })}
              />
            </Field>
          </div>
          <Alert variant="warning">
            <TriangleAlertIcon />
            <div className="text-xs">
              <strong>Supported OAuth 2.0 flows:</strong> pasting an existing access token, and the
              Client Credentials grant. Authorization Code (with PKCE), Implicit and Password grants
              are not implemented: they require registered redirect URIs and popups that a static
              browser client cannot complete safely, and Implicit/Password are deprecated by OAuth
              2.1. Obtain such tokens elsewhere and paste them here. Tokens are not refreshed
              automatically.
            </div>
          </Alert>
        </div>
      )}

      {auth.type !== "none" && (
        <section className="bg-muted/30 rounded-md border p-3" aria-label="Authentication preview">
          <p className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
            Preview
          </p>
          {preview.headers.length === 0 && preview.query.length === 0 ? (
            <p className="text-muted-foreground text-xs">Nothing will be added yet.</p>
          ) : (
            <ul className="space-y-1 font-mono text-xs">
              {preview.headers.map((h) => (
                <li key={h.name}>
                  <span className="text-muted-foreground">Header</span> <strong>{h.name}</strong>:{" "}
                  {h.value.replace(/\S+$/, (s) => maskValue(s))}
                </li>
              ))}
              {preview.query.map((q) => (
                <li key={q.key}>
                  <span className="text-muted-foreground">Query</span> <strong>{q.key}</strong>=
                  {maskValue(q.value)}
                </li>
              ))}
            </ul>
          )}
          {preview.warnings.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs text-amber-700 dark:text-amber-400">
              {preview.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <p className="text-muted-foreground mt-3 flex items-start gap-1.5 text-xs">
            <ShieldCheckIcon className="mt-0.5 size-3.5 shrink-0" />
            {settings.persistSecrets
              ? "You allowed credentials to be stored in this browser. They are saved with the request."
              : "Credentials are kept in memory only. Saving the request stores the auth type but not the secret values (variables like {{token}} are kept)."}
          </p>
        </section>
      )}
    </div>
  );
}
