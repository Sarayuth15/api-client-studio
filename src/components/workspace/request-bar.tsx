"use client";

import { useState } from "react";
import {
  BanIcon,
  CopyIcon,
  EraserIcon,
  MoreVerticalIcon,
  SaveIcon,
  SendIcon,
  CopyPlusIcon,
} from "lucide-react";
import { toast } from "sonner";
import { SaveRequestDialog } from "@/components/workspace/save-request-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSettings } from "@/hooks/use-data";
import { saveRequest } from "@/lib/db/collections-repo";
import { paramsFromUrl } from "@/lib/request/url";
import type { PrepareResult } from "@/lib/request/prepare";
import { HTTP_METHODS, type ApiRequest, type HttpMethod } from "@/lib/types";
import { copyToClipboard, maskSecrets, cn } from "@/lib/utils";
import { useWorkspaceStore, type RequestTab } from "@/store/workspace-store";

export function RequestBar({
  tab,
  prepared,
  onSend,
  onCancel,
}: {
  tab: RequestTab;
  prepared: PrepareResult | null;
  onSend: () => void;
  onCancel: () => void;
}) {
  const [saveOpen, setSaveOpen] = useState(false);
  const [asCopy, setAsCopy] = useState(false);
  const { settings } = useSettings();
  const update = (updater: (r: ApiRequest) => ApiRequest) =>
    useWorkspaceStore.getState().updateRequest(tab.id, updater);
  const urlError = tab.issues.find((i) => i.field === "url" && i.level === "error");
  const finalUrl = prepared?.prepared
    ? maskSecrets(prepared.prepared.url, prepared.prepared.secretValues, "•••")
    : null;
  const unresolved = prepared?.unresolved ?? [];

  const save = async () => {
    if (!tab.savedId) {
      setAsCopy(false);
      setSaveOpen(true);
      return;
    }
    try {
      const saved = await saveRequest({ ...tab.request, id: tab.savedId }, settings.persistSecrets);
      useWorkspaceStore.getState().markSaved(tab.id, saved);
      toast.success(`Saved "${saved.name}"`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the request.");
    }
  };

  return (
    <div className="flex flex-col gap-1.5 border-b p-3">
      <form
        className="flex flex-wrap items-center gap-2 sm:flex-nowrap"
        onSubmit={(e) => {
          e.preventDefault();
          onSend();
        }}
      >
        <div className="bg-background focus-within:border-ring focus-within:ring-ring/30 flex min-w-0 flex-1 basis-full items-center rounded-md border shadow-xs focus-within:ring-2 sm:basis-auto">
          <Select
            value={tab.request.method}
            onValueChange={(v) => update((r) => ({ ...r, method: v as HttpMethod }))}
          >
            <SelectTrigger
              className={cn(
                "h-9 w-[6.5rem] shrink-0 rounded-r-none border-0 border-r font-mono text-xs font-bold shadow-none focus-visible:ring-0",
                `method-${tab.request.method}`,
              )}
              aria-label="HTTP method"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HTTP_METHODS.map((m) => (
                <SelectItem
                  key={m}
                  value={m}
                  className={cn("font-mono text-xs font-bold", `method-${m}`)}
                >
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={tab.request.url}
            onChange={(e) => {
              const url = e.target.value;
              update((r) => ({ ...r, url, params: paramsFromUrl(url, r.params) }));
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder="https://api.example.com/resource or {{baseUrl}}/resource"
            aria-label="Request URL"
            aria-invalid={!!urlError}
            spellCheck={false}
            autoComplete="off"
            className="h-9 rounded-l-none border-0 font-mono text-sm shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="ml-auto flex gap-2">
          {tab.sending ? (
            <Button type="button" variant="destructive" onClick={onCancel} className="w-24">
              <BanIcon /> Cancel
            </Button>
          ) : (
            <Button type="submit" className="w-24" aria-keyshortcuts="Control+Enter">
              <SendIcon /> Send
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => void save()}
            aria-label="Save request"
            data-save-button
          >
            <SaveIcon />
            <span className="hidden md:inline">Save</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="More request actions">
                <MoreVerticalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() => {
                  setAsCopy(true);
                  setSaveOpen(true);
                }}
              >
                <SaveIcon /> Save as…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => useWorkspaceStore.getState().duplicateTab(tab.id)}>
                <CopyPlusIcon /> Duplicate in new tab
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!finalUrl}
                onSelect={async () => {
                  if (finalUrl && (await copyToClipboard(prepared?.prepared?.url ?? "")))
                    toast.success("URL copied");
                }}
              >
                <CopyIcon /> Copy final URL
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => useWorkspaceStore.getState().clearRequest(tab.id)}
              >
                <EraserIcon /> Clear request
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </form>
      {urlError ? (
        <p className="text-destructive text-xs" role="alert" data-testid="url-error">
          {urlError.message}
        </p>
      ) : (
        finalUrl && (
          <p
            className="text-muted-foreground truncate font-mono text-[11px]"
            title={finalUrl}
            data-testid="final-url"
          >
            <span className="font-sans">Final URL: </span>
            {finalUrl}
          </p>
        )
      )}
      {unresolved.length > 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="unresolved-warning">
          Unresolved variable{unresolved.length > 1 ? "s" : ""}:{" "}
          {unresolved.map((u) => `{{${u}}}`).join(", ")} — select or edit an environment.
        </p>
      )}
      <SaveRequestDialog tab={tab} open={saveOpen} onOpenChange={setSaveOpen} asCopy={asCopy} />
    </div>
  );
}
