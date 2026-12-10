"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HistoryIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { MethodBadge } from "@/components/shared/method-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useHistory, useSettings } from "@/hooks/use-data";
import { clearHistory, deleteHistoryEntry, filterHistory } from "@/lib/db/history-repo";
import { createId, formatBytes, formatDuration, formatTimestamp, cn } from "@/lib/utils";
import { HTTP_METHODS, type HistoryEntry } from "@/lib/types";
import { useWorkspaceStore } from "@/store/workspace-store";

const OUTCOME_LABEL: Record<HistoryEntry["outcome"], string> = {
  success: "",
  error: "Network error",
  cancelled: "Cancelled",
  timeout: "Timed out",
};

export function HistoryList({ compact = false }: { compact?: boolean }) {
  const entries = useHistory();
  const { settings } = useSettings();
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState<string>("ALL");
  const [confirmClear, setConfirmClear] = useState(false);
  const filtered = useMemo(
    () => filterHistory(entries ?? [], query, method),
    [entries, query, method],
  );

  const reopen = (entry: HistoryEntry) => {
    // Re-open as a new, unsaved request. Credentials were never stored in history.
    useWorkspaceStore.getState().openRequest(
      {
        ...entry.request,
        id: createId(),
        collectionId: null,
        folderId: null,
        name: entry.request.name || "From history",
      },
      { newTab: true },
    );
    if (pathname !== "/workspace") router.push("/workspace");
  };

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {!settings.historyEnabled && (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-300">
          History is disabled in Settings. New requests are not recorded.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <div className="relative min-w-32 flex-1">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search history"
            aria-label="Search history"
            className="h-8 pl-7 text-xs"
          />
        </div>
        <Select value={method} onValueChange={setMethod}>
          <SelectTrigger className="h-8 w-28 text-xs" aria-label="Filter by method">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All methods</SelectItem>
            {HTTP_METHODS.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size={compact ? "icon-sm" : "sm"}
          onClick={() => setConfirmClear(true)}
          disabled={!entries?.length}
          aria-label="Clear history"
        >
          <Trash2Icon />
          {!compact && "Clear history"}
        </Button>
      </div>

      {entries === undefined ? (
        <p className="text-muted-foreground p-2 text-xs">Loading history…</p>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={HistoryIcon}
          title={entries.length ? "No matching requests" : "No history yet"}
          description={
            entries.length
              ? "Change the search or method filter."
              : "Requests you send appear here."
          }
        />
      ) : (
        <ul
          className={cn("flex flex-col", compact ? "gap-0.5" : "divide-y rounded-lg border")}
          aria-label="Request history"
        >
          {filtered.map((entry) => (
            <li
              key={entry.id}
              className={cn(
                "group flex items-center gap-2",
                compact ? "hover:bg-accent rounded-md px-1 py-1" : "hover:bg-accent/40 px-3 py-2",
              )}
              data-testid="history-entry"
            >
              <button
                type="button"
                onClick={() => reopen(entry)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                title="Open in workspace"
              >
                <MethodBadge method={entry.method} short className="w-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-xs">
                    {entry.resolvedUrl || entry.url}
                  </span>
                  <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-[11px]">
                    <time dateTime={new Date(entry.timestamp).toISOString()}>
                      {formatTimestamp(entry.timestamp)}
                    </time>
                    <span>{formatDuration(entry.durationMs)}</span>
                    {!compact && entry.responseSize > 0 && (
                      <span>{formatBytes(entry.responseSize)}</span>
                    )}
                  </span>
                </span>
                {entry.outcome === "success" ? (
                  <StatusBadge status={entry.status} />
                ) : (
                  <span className="text-destructive text-[11px]">
                    {OUTCOME_LABEL[entry.outcome]}
                  </span>
                )}
              </button>
              <Button
                variant="ghost"
                size="icon-xs"
                className="opacity-60 group-hover:opacity-100"
                aria-label="Delete history entry"
                onClick={() =>
                  void deleteHistoryEntry(entry.id).then(() =>
                    toast.success("History entry deleted"),
                  )
                }
              >
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear request history?"
        description="All history entries stored in this browser will be deleted."
        confirmLabel="Clear history"
        onConfirm={async () => {
          await clearHistory();
          toast.success("History cleared");
          setConfirmClear(false);
        }}
      />
    </div>
  );
}
