"use client";

import { useMemo } from "react";
import { InfoIcon } from "lucide-react";
import { KeyValueEditor } from "@/components/workspace/key-value-editor";
import { Badge } from "@/components/ui/badge";
import { COMMON_HEADERS, isSensitiveHeaderName, validateHeaders } from "@/lib/request/headers";
import { BROWSER_MANAGED_HEADERS, type PrepareResult } from "@/lib/request/prepare";
import type { ApiRequest } from "@/lib/types";
import { maskValue } from "@/lib/secrets/secrets";

export function HeadersPanel({
  request,
  onChange,
  prepared,
}: {
  request: ApiRequest;
  onChange: (updater: (r: ApiRequest) => ApiRequest) => void;
  prepared: PrepareResult | null;
}) {
  const issues = useMemo(() => {
    const map = new Map<number, Array<{ level: "error" | "warning"; message: string }>>();
    validateHeaders(request.headers).forEach((i) =>
      map.set(i.index, [...(map.get(i.index) ?? []), { level: i.level, message: i.message }]),
    );
    return map;
  }, [request.headers]);

  const generated = prepared?.prepared?.headers.filter((h) => h.source !== "user") ?? [];

  return (
    <div className="flex flex-col gap-4">
      <KeyValueEditor
        name="Headers"
        rows={request.headers}
        onChange={(headers) => onChange((r) => ({ ...r, headers }))}
        keyPlaceholder="Header"
        valuePlaceholder="Value"
        addLabel="Add header"
        keySuggestions={COMMON_HEADERS.map((h) => h.name)}
        isSecret={(row) => isSensitiveHeaderName(row.key)}
        issues={issues}
      />

      <section aria-labelledby="auto-headers" className="bg-muted/30 rounded-md border">
        <h3
          id="auto-headers"
          className="text-muted-foreground border-b px-3 py-2 text-xs font-semibold tracking-wide uppercase"
        >
          Automatically generated
        </h3>
        {generated.length === 0 ? (
          <p className="text-muted-foreground px-3 py-2 text-xs">
            No headers generated from the Authorization or Body tabs.
          </p>
        ) : (
          <ul className="divide-y">
            {generated.map((h) => (
              <li
                key={`${h.name}-${h.source}`}
                className="flex flex-wrap items-center gap-2 px-3 py-1.5 font-mono text-xs"
              >
                <span className="font-semibold">{h.name}</span>
                <span className="text-muted-foreground break-all">
                  {h.secret ? maskValue(h.value) : h.value}
                </span>
                <Badge variant="secondary" className="ml-auto font-sans">
                  {h.source === "auth" ? "from Authorization" : "from Body"}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t px-3 py-2">
          <p className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-xs font-medium">
            <InfoIcon className="size-3.5" /> Managed by your browser (cannot be changed from
            JavaScript)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {BROWSER_MANAGED_HEADERS.map((h) => (
              <Badge
                key={h.name}
                variant="outline"
                title={h.note}
                className="font-mono font-normal"
              >
                {h.name}
              </Badge>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
