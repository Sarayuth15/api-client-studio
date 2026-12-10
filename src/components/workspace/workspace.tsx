"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  FolderTreeIcon,
  HistoryIcon,
  LayersIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { CollectionTree } from "@/components/collections/collection-tree";
import { ImportDialog } from "@/components/collections/import-export-dialogs";
import { HistoryList } from "@/components/history/history-list";
import { MethodBadge } from "@/components/shared/method-badge";
import { AuthPanel } from "@/components/workspace/auth-panel";
import { BodyPanel } from "@/components/workspace/body-panel";
import { CodePanel } from "@/components/workspace/code-panel";
import { EnvironmentSelector } from "@/components/workspace/environment-selector";
import { HeadersPanel } from "@/components/workspace/headers-panel";
import { ParamsPanel } from "@/components/workspace/params-panel";
import { RequestBar } from "@/components/workspace/request-bar";
import { ResponsePanel } from "@/components/workspace/response-panel";
import { SettingsPanel } from "@/components/workspace/settings-panel";
import { usePreparedRequest, useRequestRunner } from "@/components/workspace/use-request-runner";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCollectionsTree, useEnvironments, useSettings } from "@/hooks/use-data";
import type { ApiRequest } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  useActiveTab,
  useWorkspaceStore,
  type RequestPanel,
  type RequestTab,
} from "@/store/workspace-store";

export function Workspace() {
  const tabs = useWorkspaceStore((s) => s.tabs);
  const activeTab = useActiveTab();
  const { settings, loaded } = useSettings();
  const [hydrated, setHydrated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    void Promise.resolve(useWorkspaceStore.persist.rehydrate()).then(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated || !loaded) return;
    const store = useWorkspaceStore.getState();
    store.setDefaultTimeout(settings.defaultTimeoutMs);
    if (store.tabs.length === 0) store.openNewTab();
    else if (!store.tabs.some((t) => t.id === store.activeTabId))
      store.setActiveTab(store.tabs[0]!.id);
  }, [hydrated, loaded, settings.defaultTimeoutMs, tabs.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        document.querySelector<HTMLButtonElement>("[data-save-button]")?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-[calc(100dvh-3rem)] min-h-0">
      <aside
        className={cn(
          "bg-sidebar hidden min-h-0 w-72 shrink-0 flex-col border-r lg:flex",
          !sidebarOpen && "lg:hidden",
        )}
        aria-label="Workspace sidebar"
      >
        <Sidebar />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="bg-sidebar/60 flex items-center gap-1 border-b px-2">
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden lg:inline-flex"
            aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
            onClick={() => setSidebarOpen((o) => !o)}
          >
            {sidebarOpen ? <PanelLeftCloseIcon /> : <PanelLeftOpenIcon />}
          </Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="lg:hidden"
                aria-label="Open sidebar"
              >
                <PanelLeftOpenIcon />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="gap-0 p-0">
              <SheetTitle className="sr-only">Sidebar</SheetTitle>
              <SheetDescription className="sr-only">
                Collections, history and environments
              </SheetDescription>
              <Sidebar />
            </SheetContent>
          </Sheet>
          <TabsBar />
          <div className="ml-auto hidden shrink-0 py-1 sm:block">
            <EnvironmentSelector />
          </div>
        </div>
        <div className="border-b px-2 py-1 sm:hidden">
          <EnvironmentSelector />
        </div>
        {activeTab ? (
          <RequestWorkspace key={activeTab.id} tab={activeTab} />
        ) : (
          <div className="text-muted-foreground p-6 text-sm">Loading workspace…</div>
        )}
      </div>
    </div>
  );
}

function Sidebar() {
  const tree = useCollectionsTree();
  const envs = useEnvironments();
  const { settings, update } = useSettings();
  return (
    <Tabs defaultValue="collections" className="flex min-h-0 flex-1 flex-col gap-0">
      <TabsList className="m-2 grid h-8 w-auto grid-cols-3">
        <TabsTrigger value="collections" className="text-xs" aria-label="Collections">
          <FolderTreeIcon className="size-3.5" /> Collections
        </TabsTrigger>
        <TabsTrigger value="history" className="text-xs" aria-label="History">
          <HistoryIcon className="size-3.5" /> History
        </TabsTrigger>
        <TabsTrigger value="environments" className="text-xs" aria-label="Environments">
          <LayersIcon className="size-3.5" /> Envs
        </TabsTrigger>
      </TabsList>
      <TabsContent value="collections" className="min-h-0 overflow-y-auto px-2 pb-3">
        <CollectionTree tree={tree} compact toolbar={<ImportDialog compact />} />
      </TabsContent>
      <TabsContent value="history" className="min-h-0 overflow-y-auto px-2 pb-3">
        <HistoryList compact />
      </TabsContent>
      <TabsContent value="environments" className="min-h-0 overflow-y-auto px-2 pb-3">
        <div className="flex flex-col gap-1">
          {envs?.length === 0 && (
            <p className="text-muted-foreground p-2 text-xs">No environments yet.</p>
          )}
          {envs?.map((env) => (
            <button
              key={env.id}
              type="button"
              onClick={() =>
                void update({
                  activeEnvironmentId: settings.activeEnvironmentId === env.id ? null : env.id,
                })
              }
              className={cn(
                "hover:bg-accent flex items-center justify-between rounded-md px-2 py-1.5 text-left text-sm",
                settings.activeEnvironmentId === env.id && "bg-accent font-medium",
              )}
              aria-pressed={settings.activeEnvironmentId === env.id}
            >
              <span className="truncate">{env.name}</span>
              <span className="text-muted-foreground text-xs">
                {env.variables.filter((v) => v.key).length} vars
              </span>
            </button>
          ))}
          <Button asChild variant="outline" size="sm" className="mt-2">
            <Link href="/environments">Manage environments</Link>
          </Button>
        </div>
      </TabsContent>
    </Tabs>
  );
}

function TabsBar() {
  const tabs = useWorkspaceStore((s) => s.tabs);
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const { setActiveTab, closeTab, openNewTab } = useWorkspaceStore.getState();
  return (
    <div
      className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto py-1"
      role="tablist"
      aria-label="Open requests"
    >
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tab"
          aria-selected={tab.id === activeTabId}
          className={cn(
            "group flex h-8 max-w-52 shrink-0 items-center gap-1.5 rounded-md border border-transparent pr-1 pl-2 text-xs",
            tab.id === activeTabId
              ? "border-border bg-background shadow-xs"
              : "text-muted-foreground hover:bg-accent",
          )}
        >
          <button
            type="button"
            className="flex min-w-0 items-center gap-1.5"
            onClick={() => setActiveTab(tab.id)}
            title={tab.request.url || tab.request.name}
          >
            <MethodBadge method={tab.request.method} short />
            <span className="truncate">{tab.request.name}</span>
            {tab.dirty && (
              <span
                className="bg-primary size-1.5 shrink-0 rounded-full"
                aria-label="Unsaved changes"
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => closeTab(tab.id)}
            className="hover:bg-muted rounded p-0.5 opacity-60 hover:opacity-100"
            aria-label={`Close ${tab.request.name}`}
          >
            <XIcon className="size-3" />
          </button>
        </div>
      ))}
      <Button
        variant="ghost"
        size="icon-xs"
        onClick={() => openNewTab()}
        aria-label="New request tab"
      >
        <PlusIcon />
      </Button>
    </div>
  );
}

function RequestWorkspace({ tab }: { tab: RequestTab }) {
  const prepared = usePreparedRequest(tab.request);
  const { send, cancel } = useRequestRunner();
  const update = (updater: (r: ApiRequest) => ApiRequest) =>
    useWorkspaceStore.getState().updateRequest(tab.id, updater);
  const r = tab.request;
  const count = (n: number) =>
    n > 0 ? (
      <span className="bg-muted text-muted-foreground rounded px-1 text-[10px] tabular-nums">
        {n}
      </span>
    ) : null;
  const dot = (on: boolean) => (on ? <span className="bg-primary size-1.5 rounded-full" /> : null);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <RequestBar
        tab={tab}
        prepared={prepared}
        onSend={() => void send(tab.id)}
        onCancel={() => cancel(tab.id)}
      />
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(14rem,1fr)_minmax(16rem,1fr)] xl:grid-cols-2 xl:grid-rows-1 [&>*]:min-w-0">
        <Tabs
          value={tab.panel}
          onValueChange={(v) => useWorkspaceStore.getState().setPanel(tab.id, v as RequestPanel)}
          className="flex min-h-0 flex-col gap-0 border-b xl:border-r xl:border-b-0"
        >
          <div className="overflow-x-auto border-b px-3 py-2">
            <TabsList className="h-8">
              <TabsTrigger value="params" className="text-xs">
                Params {count(r.params.filter((p) => p.enabled && p.key).length)}
              </TabsTrigger>
              <TabsTrigger value="headers" className="text-xs">
                Headers {count(r.headers.filter((h) => h.enabled && h.key).length)}
              </TabsTrigger>
              <TabsTrigger value="auth" className="text-xs">
                Authorization {dot(r.auth.type !== "none")}
              </TabsTrigger>
              <TabsTrigger value="body" className="text-xs">
                Body {dot(r.body.mode !== "none")}
              </TabsTrigger>
              <TabsTrigger value="settings" className="text-xs">
                Settings
              </TabsTrigger>
              <TabsTrigger value="code" className="text-xs">
                Code
              </TabsTrigger>
            </TabsList>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <TabsContent value="params">
              <ParamsPanel request={r} onChange={update} />
            </TabsContent>
            <TabsContent value="headers">
              <HeadersPanel request={r} onChange={update} prepared={prepared} />
            </TabsContent>
            <TabsContent value="auth">
              <AuthPanel request={r} onChange={update} />
            </TabsContent>
            <TabsContent value="body" className="h-full">
              <BodyPanel request={r} onChange={update} />
            </TabsContent>
            <TabsContent value="settings">
              <SettingsPanel request={r} onChange={update} />
            </TabsContent>
            <TabsContent value="code" className="h-full">
              <CodePanel prepared={prepared} />
            </TabsContent>
          </div>
          {tab.issues.filter((i) => i.field !== "url" && i.field !== "env").length > 0 && (
            <ul
              className="space-y-0.5 border-t bg-amber-500/5 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
              aria-label="Request warnings"
              data-testid="request-warnings"
            >
              {tab.issues
                .filter((i) => i.field !== "url" && i.field !== "env")
                .map((i) => (
                  <li
                    key={i.message}
                    className={i.level === "error" ? "text-destructive" : undefined}
                  >
                    {i.message}
                  </li>
                ))}
            </ul>
          )}
        </Tabs>
        <section
          className="flex min-h-0 flex-col"
          aria-label="Response"
          data-testid="response-panel"
        >
          <ResponsePanel tab={tab} onCancel={() => cancel(tab.id)} />
        </section>
      </div>
    </div>
  );
}
