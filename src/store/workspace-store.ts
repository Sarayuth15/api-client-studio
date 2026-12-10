"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { cloneRequest, createRequest } from "@/lib/request/factory";
import {
  mergeRequestSecrets,
  extractRequestSecrets,
  stripRequestSecrets,
  type RequestSecrets,
} from "@/lib/secrets/secrets";
import type {
  ApiRequest,
  ExecutionResult,
  ParsedResponse,
  PreparedHeader,
  ValidationIssue,
} from "@/lib/types";
import { createId } from "@/lib/utils";

export type RequestPanel = "params" | "headers" | "auth" | "body" | "settings" | "code";

export interface ResponseState {
  result: ExecutionResult;
  parsed: ParsedResponse | null;
  sent: { method: string; url: string; headers: PreparedHeader[]; secretValues: string[] };
  receivedAt: number;
}

export interface RequestTab {
  id: string;
  request: ApiRequest;
  /** Id of the saved request in a collection, if any. */
  savedId: string | null;
  dirty: boolean;
  panel: RequestPanel;
  sending: boolean;
  issues: ValidationIssue[];
  response: ResponseState | null;
}

interface WorkspaceState {
  tabs: RequestTab[];
  activeTabId: string | null;
  defaultTimeoutMs: number;
  openNewTab: (request?: Partial<ApiRequest>) => string;
  openRequest: (
    request: ApiRequest,
    options?: { savedId?: string | null; newTab?: boolean },
  ) => string;
  closeTab: (tabId: string) => void;
  closeOtherTabs: (tabId: string) => void;
  setActiveTab: (tabId: string) => void;
  updateRequest: (tabId: string, updater: (request: ApiRequest) => ApiRequest) => void;
  setPanel: (tabId: string, panel: RequestPanel) => void;
  setSending: (tabId: string, sending: boolean) => void;
  setIssues: (tabId: string, issues: ValidationIssue[]) => void;
  setResponse: (tabId: string, response: ResponseState | null) => void;
  markSaved: (tabId: string, saved: ApiRequest) => void;
  clearRequest: (tabId: string) => void;
  duplicateTab: (tabId: string) => void;
  setDefaultTimeout: (ms: number) => void;
  forgetSavedRequest: (savedId: string) => void;
}

function makeTab(request: ApiRequest, savedId: string | null = null): RequestTab {
  return {
    id: createId(),
    request,
    savedId,
    dirty: false,
    panel: "params",
    sending: false,
    issues: [],
    response: null,
  };
}

/* Secrets of open tabs never go to sessionStorage; they stay in this map. */
const tabSecrets = new Map<string, RequestSecrets>();

function revokeImage(tab: RequestTab | undefined) {
  const url = tab?.response?.parsed?.imageUrl;
  if (url && typeof URL !== "undefined") URL.revokeObjectURL(url);
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      tabs: [],
      activeTabId: null,
      defaultTimeoutMs: 30_000,

      openNewTab: (partial = {}) => {
        const request = createRequest({
          settings: { timeoutMs: get().defaultTimeoutMs, redirect: "follow", credentials: "omit" },
          ...partial,
        });
        const tab = makeTab(request);
        set((s) => ({ tabs: [...s.tabs, tab], activeTabId: tab.id }));
        return tab.id;
      },

      openRequest: (request, options = {}) => {
        const savedId = options.savedId ?? null;
        if (savedId && !options.newTab) {
          const existing = get().tabs.find((t) => t.savedId === savedId);
          if (existing) {
            set({ activeTabId: existing.id });
            return existing.id;
          }
        }
        const tab = makeTab(cloneRequest(request), savedId);
        set((s) => {
          // Replace a pristine, empty tab instead of piling up blank tabs.
          const active = s.tabs.find((t) => t.id === s.activeTabId);
          const replace =
            active && !active.savedId && !active.dirty && !active.request.url && !active.response;
          const tabs = replace
            ? s.tabs.map((t) => (t.id === active.id ? tab : t))
            : [...s.tabs, tab];
          return { tabs, activeTabId: tab.id };
        });
        return tab.id;
      },

      closeTab: (tabId) =>
        set((s) => {
          const index = s.tabs.findIndex((t) => t.id === tabId);
          if (index < 0) return s;
          revokeImage(s.tabs[index]);
          tabSecrets.delete(tabId);
          const tabs = s.tabs.filter((t) => t.id !== tabId);
          let activeTabId = s.activeTabId;
          if (activeTabId === tabId)
            activeTabId = tabs[Math.min(index, tabs.length - 1)]?.id ?? null;
          return { tabs, activeTabId };
        }),

      closeOtherTabs: (tabId) =>
        set((s) => {
          s.tabs
            .filter((t) => t.id !== tabId)
            .forEach((t) => {
              revokeImage(t);
              tabSecrets.delete(t.id);
            });
          return { tabs: s.tabs.filter((t) => t.id === tabId), activeTabId: tabId };
        }),

      setActiveTab: (tabId) => set({ activeTabId: tabId }),

      updateRequest: (tabId, updater) =>
        set((s) => ({
          tabs: s.tabs.map((t) =>
            t.id === tabId ? { ...t, request: updater(t.request), dirty: true, issues: [] } : t,
          ),
        })),

      setPanel: (tabId, panel) =>
        set((s) => ({ tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, panel } : t)) })),
      setSending: (tabId, sending) =>
        set((s) => ({ tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, sending } : t)) })),
      setIssues: (tabId, issues) =>
        set((s) => ({ tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, issues } : t)) })),
      setResponse: (tabId, response) =>
        set((s) => ({
          tabs: s.tabs.map((t) => {
            if (t.id !== tabId) return t;
            revokeImage(t);
            return { ...t, response };
          }),
        })),

      markSaved: (tabId, saved) =>
        set((s) => ({
          tabs: s.tabs.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  savedId: saved.id,
                  dirty: false,
                  request: { ...mergeRequestSecrets(saved, extractRequestSecrets(t.request)) },
                }
              : t,
          ),
        })),

      clearRequest: (tabId) =>
        set((s) => ({
          tabs: s.tabs.map((t) => {
            if (t.id !== tabId) return t;
            revokeImage(t);
            const fresh = createRequest({
              id: t.request.id,
              name: t.request.name,
              collectionId: t.request.collectionId,
              folderId: t.request.folderId,
              settings: t.request.settings,
            });
            return { ...t, request: fresh, dirty: true, response: null, issues: [] };
          }),
        })),

      duplicateTab: (tabId) => {
        const tab = get().tabs.find((t) => t.id === tabId);
        if (!tab) return;
        const copy = makeTab({
          ...cloneRequest(tab.request),
          id: createId(),
          name: `${tab.request.name} (copy)`,
          collectionId: null,
          folderId: null,
        });
        copy.dirty = true;
        set((s) => ({ tabs: [...s.tabs, copy], activeTabId: copy.id }));
      },

      setDefaultTimeout: (ms) => set({ defaultTimeoutMs: ms }),

      forgetSavedRequest: (savedId) =>
        set((s) => ({
          tabs: s.tabs.map((t) =>
            t.savedId === savedId ? { ...t, savedId: null, dirty: true } : t,
          ),
        })),
    }),
    {
      name: "api-client-studio:workspace",
      version: 1,
      storage: createJSONStorage(() => sessionStorage),
      skipHydration: true,
      // Persist open tabs without credentials or responses. Secrets for open
      // tabs are kept in memory only.
      partialize: (state) => ({
        activeTabId: state.activeTabId,
        defaultTimeoutMs: state.defaultTimeoutMs,
        tabs: state.tabs.map((t) => {
          tabSecrets.set(t.id, extractRequestSecrets(t.request));
          return {
            ...t,
            request: stripRequestSecrets(t.request),
            response: null,
            sending: false,
            issues: [],
          };
        }),
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<WorkspaceState> | undefined;
        const tabs = (p?.tabs ?? []).map((t) => ({
          ...t,
          request: mergeRequestSecrets(t.request, tabSecrets.get(t.id)),
        }));
        return { ...current, ...p, tabs };
      },
    },
  ),
);

export function useActiveTab(): RequestTab | undefined {
  return useWorkspaceStore((s) => s.tabs.find((t) => t.id === s.activeTabId));
}
