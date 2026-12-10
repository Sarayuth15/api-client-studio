"use client";

import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InfoIcon } from "lucide-react";
import type { ApiRequest, RequestSettings } from "@/lib/types";

export function SettingsPanel({
  request,
  onChange,
}: {
  request: ApiRequest;
  onChange: (updater: (r: ApiRequest) => ApiRequest) => void;
}) {
  const set = (patch: Partial<RequestSettings>) =>
    onChange((r) => ({ ...r, settings: { ...r.settings, ...patch } }));
  return (
    <div className="grid max-w-xl gap-5">
      <div className="grid gap-2">
        <Label htmlFor="timeout">Timeout (milliseconds)</Label>
        <Input
          id="timeout"
          type="number"
          min={0}
          max={600000}
          step={500}
          value={request.settings.timeoutMs}
          onChange={(e) =>
            set({
              timeoutMs: Math.min(600000, Math.max(0, Math.round(Number(e.target.value) || 0))),
            })
          }
          className="w-48"
        />
        <p className="text-muted-foreground text-xs">
          0 disables the timeout. The request is aborted when the timeout is reached.
        </p>
      </div>
      <div className="grid gap-2">
        <Label>Redirects</Label>
        <Select
          value={request.settings.redirect}
          onValueChange={(v) => set({ redirect: v as RequestSettings["redirect"] })}
        >
          <SelectTrigger className="w-64" aria-label="Redirect handling">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="follow">Follow redirects</SelectItem>
            <SelectItem value="manual">Do not follow (manual)</SelectItem>
            <SelectItem value="error">Treat redirects as errors</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-xs">
          With <strong>manual</strong>, browsers return an opaque response: the status code and
          Location header of the redirect are hidden from JavaScript.
        </p>
      </div>
      <div className="grid gap-2">
        <Label>Browser cookies &amp; credentials</Label>
        <Select
          value={request.settings.credentials}
          onValueChange={(v) => set({ credentials: v as RequestSettings["credentials"] })}
        >
          <SelectTrigger className="w-64" aria-label="Credentials mode">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="omit">Never send cookies (recommended)</SelectItem>
            <SelectItem value="same-origin">Same-origin only</SelectItem>
            <SelectItem value="include">Include cookies</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-xs">
          &quot;Include&quot; sends your browser&apos;s cookies for the target site. The API must
          reply with <code>Access-Control-Allow-Credentials: true</code> and a specific origin.
        </p>
      </div>
      <Alert variant="info">
        <InfoIcon />
        <div>
          Requests are sent directly from your browser with the Fetch API. There is no proxy, so
          APIs that do not allow cross-origin requests (CORS) cannot be called from here.
        </div>
      </Alert>
    </div>
  );
}
