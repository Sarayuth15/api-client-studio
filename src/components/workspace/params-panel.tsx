"use client";

import { KeyValueEditor } from "@/components/workspace/key-value-editor";
import { isSecretHeaderValue } from "@/lib/request/headers";
import { urlFromParams } from "@/lib/request/url";
import type { ApiRequest, KeyValue } from "@/lib/types";

export function ParamsPanel({
  request,
  onChange,
}: {
  request: ApiRequest;
  onChange: (updater: (r: ApiRequest) => ApiRequest) => void;
}) {
  const setParams = (params: KeyValue[]) =>
    onChange((r) => ({ ...r, params, url: urlFromParams(r.url, params) }));
  return (
    <div className="flex flex-col gap-3">
      <KeyValueEditor
        name="Query parameters"
        rows={request.params}
        onChange={setParams}
        keyPlaceholder="Parameter"
        valuePlaceholder="Value (supports {{variables}})"
        addLabel="Add parameter"
        isSecret={(row) => isSecretHeaderValue(row.key, row.value)}
      />
      <p className="text-muted-foreground text-xs">
        Parameters stay in sync with the URL. Repeated keys (e.g.{" "}
        <code className="font-mono">tag=a&amp;tag=b</code>) are supported, and values are
        percent-encoded when the request is sent. Disabled parameters are kept but not sent.
      </p>
    </div>
  );
}
