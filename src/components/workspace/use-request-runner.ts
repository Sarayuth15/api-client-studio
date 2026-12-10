"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { useActiveEnvironment, useSettings } from "@/hooks/use-data";
import { addHistoryEntry } from "@/lib/db/history-repo";
import { executeRequest } from "@/lib/request/execute";
import { fileStore } from "@/lib/request/file-store";
import { prepareRequest } from "@/lib/request/prepare";
import { parseResponse } from "@/lib/response/parser";
import type { ApiRequest } from "@/lib/types";
import { useWorkspaceStore } from "@/store/workspace-store";

/** In-flight request controllers, keyed by tab id (kept outside React state). */
const controllers = new Map<string, AbortController>();

export function usePreparedRequest(request: ApiRequest | undefined) {
  const env = useActiveEnvironment();
  if (!request) return null;
  return prepareRequest(request, {
    variables: env?.variables ?? [],
    getFile: (id) => fileStore.get(id),
  });
}

export function useRequestRunner() {
  const env = useActiveEnvironment();
  const { settings } = useSettings();

  const send = useCallback(
    async (tabId: string) => {
      const store = useWorkspaceStore.getState();
      const tab = store.tabs.find((t) => t.id === tabId);
      if (!tab || tab.sending) return;
      const request = tab.request;
      const { prepared, issues } = prepareRequest(request, {
        variables: env?.variables ?? [],
        getFile: (id) => fileStore.get(id),
      });
      store.setIssues(tabId, issues);
      if (!prepared) {
        const first = issues.find((i) => i.level === "error");
        toast.error(first?.message ?? "The request is invalid.");
        return;
      }

      const controller = new AbortController();
      controllers.set(tabId, controller);
      store.setSending(tabId, true);
      try {
        const result = await executeRequest(prepared, {
          signal: controller.signal,
          maxResponseBytes: settings.maxResponseSizeMb * 1024 * 1024,
        });
        const parsed = result.ok
          ? parseResponse(result.bodyBytes, result.headers, {
              truncated: result.truncated,
              createObjectUrl: (blob) => URL.createObjectURL(blob),
            })
          : null;
        const state = useWorkspaceStore.getState();
        if (!state.tabs.some((t) => t.id === tabId)) {
          if (parsed?.imageUrl) URL.revokeObjectURL(parsed.imageUrl);
          return;
        }
        state.setResponse(tabId, {
          result,
          parsed,
          sent: {
            method: prepared.method,
            url: prepared.url,
            headers: prepared.headers,
            secretValues: prepared.secretValues,
          },
          receivedAt: Date.now(),
        });
        try {
          await addHistoryEntry(
            {
              request,
              resolvedUrl: prepared.url,
              secretValues: prepared.secretValues,
              status: result.ok ? result.status : 0,
              statusText: result.ok ? result.statusText : result.kind,
              durationMs: result.durationMs,
              responseSize: result.ok ? result.bodySize : 0,
              outcome: result.ok
                ? "success"
                : result.kind === "cancelled"
                  ? "cancelled"
                  : result.kind === "timeout"
                    ? "timeout"
                    : "error",
            },
            settings,
          );
        } catch (error) {
          console.error(
            "Could not save history entry",
            error instanceof Error ? error.message : error,
          );
        }
      } finally {
        controllers.delete(tabId);
        useWorkspaceStore.getState().setSending(tabId, false);
      }
    },
    [env, settings],
  );

  const cancel = useCallback((tabId: string) => {
    controllers.get(tabId)?.abort();
  }, []);

  return { send, cancel };
}
