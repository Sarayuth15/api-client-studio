"use client";

import { useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  CopyIcon,
  DownloadIcon,
  FilePlusIcon,
  FolderIcon,
  FolderInputIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  LibraryIcon,
  MoreHorizontalIcon,
  PencilIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { exportCollectionFile, notifyError } from "@/components/collections/collection-actions";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { MethodBadge } from "@/components/shared/method-badge";
import { PromptDialog } from "@/components/shared/prompt-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSettings, type WorkspaceTree } from "@/hooks/use-data";
import {
  createCollection,
  createFolder,
  deleteCollection,
  deleteFolder,
  deleteRequest,
  duplicateRequest,
  getRequest,
  moveCollectionInOrder,
  moveFolderInOrder,
  moveRequest,
  moveRequestInOrder,
  renameFolder,
  renameRequest,
  saveRequest,
  updateCollection,
} from "@/lib/db/collections-repo";
import { createRequest } from "@/lib/request/factory";
import type { ApiRequest, Collection, Folder } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace-store";

type DialogState =
  | { type: "none" }
  | { type: "new-collection" }
  | { type: "rename-collection"; collection: Collection }
  | { type: "delete-collection"; collection: Collection }
  | { type: "new-folder"; collectionId: string; parentId: string | null }
  | { type: "rename-folder"; folder: Folder }
  | { type: "delete-folder"; folder: Folder }
  | { type: "new-request"; collectionId: string; folderId: string | null }
  | { type: "rename-request"; request: ApiRequest }
  | { type: "delete-request"; request: ApiRequest }
  | { type: "move-request"; request: ApiRequest };

function useOpenRequest() {
  const router = useRouter();
  const pathname = usePathname();
  return async (id: string) => {
    const request = await getRequest(id);
    if (!request) return;
    useWorkspaceStore.getState().openRequest(request, { savedId: request.id });
    if (pathname !== "/workspace") router.push("/workspace");
  };
}

export function CollectionTree({
  tree,
  compact = false,
  toolbar,
}: {
  tree: WorkspaceTree | undefined;
  compact?: boolean;
  toolbar?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [dialog, setDialog] = useState<DialogState>({ type: "none" });
  const { settings } = useSettings();
  const openRequest = useOpenRequest();
  const activeSavedId = useWorkspaceStore(
    (s) => s.tabs.find((t) => t.id === s.activeTabId)?.savedId ?? null,
  );
  const close = () => setDialog({ type: "none" });

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => {
    if (!tree || !q) return null;
    const requestIds = new Set<string>();
    const folderIds = new Set<string>();
    const collectionIds = new Set<string>();
    const folderById = new Map(tree.folders.map((f) => [f.id, f]));
    const addAncestors = (folderId: string | null) => {
      let id = folderId;
      while (id) {
        folderIds.add(id);
        id = folderById.get(id)?.parentId ?? null;
      }
    };
    tree.requests.forEach((r) => {
      if (
        r.name.toLowerCase().includes(q) ||
        r.url.toLowerCase().includes(q) ||
        r.method.toLowerCase() === q
      ) {
        requestIds.add(r.id);
        if (r.collectionId) collectionIds.add(r.collectionId);
        addAncestors(r.folderId);
      }
    });
    tree.folders.forEach((f) => {
      if (f.name.toLowerCase().includes(q)) {
        collectionIds.add(f.collectionId);
        addAncestors(f.id);
        tree.requests.filter((r) => r.folderId === f.id).forEach((r) => requestIds.add(r.id));
      }
    });
    tree.collections.forEach((c) => {
      if (c.name.toLowerCase().includes(q)) {
        collectionIds.add(c.id);
        tree.folders.filter((f) => f.collectionId === c.id).forEach((f) => folderIds.add(f.id));
        tree.requests.filter((r) => r.collectionId === c.id).forEach((r) => requestIds.add(r.id));
      }
    });
    return { requestIds, folderIds, collectionIds };
  }, [tree, q]);

  const isExpanded = (id: string) => (visible ? true : expanded.has(id));
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const run = async (fn: () => Promise<unknown>, success?: string) => {
    try {
      await fn();
      if (success) toast.success(success);
      close();
    } catch (error) {
      notifyError(error);
    }
  };

  if (!tree) return <p className="text-muted-foreground p-3 text-xs">Loading collections…</p>;

  const rowPad = compact ? "py-1" : "py-1.5";

  const renderRequests = (collectionId: string, folderId: string | null, depth: number) =>
    tree.requests
      .filter(
        (r) =>
          r.collectionId === collectionId &&
          r.folderId === folderId &&
          (!visible || visible.requestIds.has(r.id)),
      )
      .map((r, index, list) => (
        <div
          key={r.id}
          className={cn(
            "group hover:bg-accent flex items-center gap-1 rounded-md pr-1",
            rowPad,
            activeSavedId === r.id && "bg-accent",
          )}
          style={{ paddingLeft: depth * 12 + 22 }}
          data-testid="tree-request"
        >
          <button
            type="button"
            onClick={() => void openRequest(r.id)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
            title={r.url}
          >
            <MethodBadge method={r.method} short className="w-9" />
            <span className="truncate">{r.name}</span>
          </button>
          <NodeMenu label={`Actions for ${r.name}`}>
            <DropdownMenuItem onSelect={() => void openRequest(r.id)}>
              <FolderOpenIcon /> Open
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDialog({ type: "rename-request", request: r })}>
              <PencilIcon /> Rename
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => void run(() => duplicateRequest(r.id), "Request duplicated")}
            >
              <CopyIcon /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDialog({ type: "move-request", request: r })}>
              <FolderInputIcon /> Move to…
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={index === 0}
              onSelect={() => void run(() => moveRequestInOrder(r.id, -1))}
            >
              <ArrowUpIcon /> Move up
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={index === list.length - 1}
              onSelect={() => void run(() => moveRequestInOrder(r.id, 1))}
            >
              <ArrowDownIcon /> Move down
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setDialog({ type: "delete-request", request: r })}
            >
              <Trash2Icon /> Delete
            </DropdownMenuItem>
          </NodeMenu>
        </div>
      ));

  const renderFolders = (collectionId: string, parentId: string | null, depth: number): ReactNode =>
    tree.folders
      .filter(
        (f) =>
          f.collectionId === collectionId &&
          f.parentId === parentId &&
          (!visible || visible.folderIds.has(f.id)),
      )
      .map((f, index, list) => (
        <div key={f.id}>
          <div
            className={cn("group hover:bg-accent flex items-center gap-1 rounded-md pr-1", rowPad)}
            style={{ paddingLeft: depth * 12 + 4 }}
          >
            <button
              type="button"
              onClick={() => toggle(f.id)}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-sm"
              aria-expanded={isExpanded(f.id)}
            >
              <ChevronRightIcon
                className={cn(
                  "text-muted-foreground size-3.5 shrink-0 transition-transform",
                  isExpanded(f.id) && "rotate-90",
                )}
              />
              {isExpanded(f.id) ? (
                <FolderOpenIcon className="text-muted-foreground size-4 shrink-0" />
              ) : (
                <FolderIcon className="text-muted-foreground size-4 shrink-0" />
              )}
              <span className="truncate">{f.name}</span>
            </button>
            <NodeMenu label={`Actions for folder ${f.name}`}>
              <DropdownMenuItem
                onSelect={() => setDialog({ type: "new-request", collectionId, folderId: f.id })}
              >
                <FilePlusIcon /> Add request
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setDialog({ type: "new-folder", collectionId, parentId: f.id })}
              >
                <FolderPlusIcon /> Add folder
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog({ type: "rename-folder", folder: f })}>
                <PencilIcon /> Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={index === 0}
                onSelect={() => void run(() => moveFolderInOrder(f.id, -1))}
              >
                <ArrowUpIcon /> Move up
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={index === list.length - 1}
                onSelect={() => void run(() => moveFolderInOrder(f.id, 1))}
              >
                <ArrowDownIcon /> Move down
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDialog({ type: "delete-folder", folder: f })}
              >
                <Trash2Icon /> Delete
              </DropdownMenuItem>
            </NodeMenu>
          </div>
          {isExpanded(f.id) && (
            <>
              {renderFolders(collectionId, f.id, depth + 1)}
              {renderRequests(collectionId, f.id, depth + 1)}
            </>
          )}
        </div>
      ));

  const collections = tree.collections.filter((c) => !visible || visible.collectionIds.has(c.id));

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex items-center gap-1">
        <div className="relative flex-1">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search collections"
            aria-label="Search collections"
            className="h-8 pl-7 text-xs"
          />
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Expand all"
          onClick={() =>
            setExpanded(
              new Set([...tree.collections.map((c) => c.id), ...tree.folders.map((f) => f.id)]),
            )
          }
        >
          <ChevronsUpDownIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Collapse all"
          onClick={() => setExpanded(new Set())}
        >
          <ChevronsDownUpIcon />
        </Button>
        <Button
          variant="outline"
          size={compact ? "icon-sm" : "sm"}
          aria-label="New collection"
          onClick={() => setDialog({ type: "new-collection" })}
        >
          <FolderPlusIcon />
          {!compact && "New collection"}
        </Button>
        {toolbar}
      </div>

      {collections.length === 0 ? (
        <EmptyState
          icon={LibraryIcon}
          title={q ? "No matches" : "No collections yet"}
          description={
            q
              ? "Try a different search term."
              : "Create a collection to save and organize requests."
          }
        />
      ) : (
        <div className="flex flex-col gap-0.5" role="tree" aria-label="Collections">
          {collections.map((c, index) => (
            <div key={c.id} role="treeitem" aria-expanded={isExpanded(c.id)} aria-selected={false}>
              <div
                className={cn(
                  "group hover:bg-accent flex items-center gap-1 rounded-md pr-1",
                  rowPad,
                )}
              >
                <button
                  type="button"
                  onClick={() => toggle(c.id)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 pl-1 text-left text-sm font-medium"
                  data-testid="tree-collection"
                >
                  <ChevronRightIcon
                    className={cn(
                      "text-muted-foreground size-3.5 shrink-0 transition-transform",
                      isExpanded(c.id) && "rotate-90",
                    )}
                  />
                  <LibraryIcon className="text-primary size-4 shrink-0" />
                  <span className="truncate">{c.name}</span>
                  <span className="text-muted-foreground ml-auto pr-1 text-xs font-normal">
                    {tree.requests.filter((r) => r.collectionId === c.id).length}
                  </span>
                </button>
                <NodeMenu label={`Actions for collection ${c.name}`}>
                  <DropdownMenuItem
                    onSelect={() =>
                      setDialog({ type: "new-request", collectionId: c.id, folderId: null })
                    }
                  >
                    <FilePlusIcon /> Add request
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() =>
                      setDialog({ type: "new-folder", collectionId: c.id, parentId: null })
                    }
                  >
                    <FolderPlusIcon /> Add folder
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => setDialog({ type: "rename-collection", collection: c })}
                  >
                    <PencilIcon /> Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={index === 0}
                    onSelect={() => void run(() => moveCollectionInOrder(c.id, -1))}
                  >
                    <ArrowUpIcon /> Move up
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={index === collections.length - 1}
                    onSelect={() => void run(() => moveCollectionInOrder(c.id, 1))}
                  >
                    <ArrowDownIcon /> Move down
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Export (without secrets)</DropdownMenuLabel>
                  <DropdownMenuItem
                    onSelect={() => void exportCollectionFile(c.id, "postman").catch(notifyError)}
                  >
                    <DownloadIcon /> Postman v2.1
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => void exportCollectionFile(c.id, "native").catch(notifyError)}
                  >
                    <DownloadIcon /> API Client Studio JSON
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setDialog({ type: "delete-collection", collection: c })}
                  >
                    <Trash2Icon /> Delete
                  </DropdownMenuItem>
                </NodeMenu>
              </div>
              {isExpanded(c.id) && (
                <div>
                  {renderFolders(c.id, null, 1)}
                  {renderRequests(c.id, null, 0)}
                  {!visible &&
                    tree.requests.every((r) => r.collectionId !== c.id) &&
                    tree.folders.every((f) => f.collectionId !== c.id) && (
                      <p className="text-muted-foreground py-1 pl-8 text-xs">Empty collection</p>
                    )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ------------------------------ Dialogs ------------------------------ */}
      <PromptDialog
        open={dialog.type === "new-collection"}
        onOpenChange={(o) => !o && close()}
        title="New collection"
        submitLabel="Create"
        onSubmit={(name) =>
          run(async () => {
            const created = await createCollection(name);
            setExpanded((s) => new Set(s).add(created.id));
          }, "Collection created")
        }
      />
      <PromptDialog
        open={dialog.type === "rename-collection"}
        onOpenChange={(o) => !o && close()}
        title="Rename collection"
        initialValue={dialog.type === "rename-collection" ? dialog.collection.name : ""}
        onSubmit={(name) =>
          dialog.type === "rename-collection"
            ? run(() => updateCollection(dialog.collection.id, { name }), "Collection renamed")
            : undefined
        }
      />
      <PromptDialog
        open={dialog.type === "new-folder"}
        onOpenChange={(o) => !o && close()}
        title="New folder"
        submitLabel="Create"
        onSubmit={(name) =>
          dialog.type === "new-folder"
            ? run(async () => {
                const folder = await createFolder(dialog.collectionId, dialog.parentId, name);
                setExpanded((s) =>
                  new Set(s)
                    .add(dialog.collectionId)
                    .add(folder.id)
                    .add(dialog.parentId ?? dialog.collectionId),
                );
              }, "Folder created")
            : undefined
        }
      />
      <PromptDialog
        open={dialog.type === "rename-folder"}
        onOpenChange={(o) => !o && close()}
        title="Rename folder"
        initialValue={dialog.type === "rename-folder" ? dialog.folder.name : ""}
        onSubmit={(name) =>
          dialog.type === "rename-folder"
            ? run(() => renameFolder(dialog.folder.id, name), "Folder renamed")
            : undefined
        }
      />
      <PromptDialog
        open={dialog.type === "new-request"}
        onOpenChange={(o) => !o && close()}
        title="New request"
        submitLabel="Create"
        initialValue="New request"
        onSubmit={(name) =>
          dialog.type === "new-request"
            ? run(async () => {
                const saved = await saveRequest(
                  createRequest({
                    name,
                    collectionId: dialog.collectionId,
                    folderId: dialog.folderId,
                    settings: {
                      timeoutMs: settings.defaultTimeoutMs,
                      redirect: "follow",
                      credentials: "omit",
                    },
                  }),
                  settings.persistSecrets,
                );
                setExpanded((s) =>
                  new Set(s).add(dialog.collectionId).add(dialog.folderId ?? dialog.collectionId),
                );
                await openRequest(saved.id);
              }, "Request created")
            : undefined
        }
      />
      <PromptDialog
        open={dialog.type === "rename-request"}
        onOpenChange={(o) => !o && close()}
        title="Rename request"
        initialValue={dialog.type === "rename-request" ? dialog.request.name : ""}
        onSubmit={(name) =>
          dialog.type === "rename-request"
            ? run(async () => {
                await renameRequest(dialog.request.id, name);
                const store = useWorkspaceStore.getState();
                store.tabs
                  .filter((t) => t.savedId === dialog.request.id)
                  .forEach((t) => store.updateRequest(t.id, (r) => ({ ...r, name })));
              }, "Request renamed")
            : undefined
        }
      />
      <ConfirmDialog
        open={dialog.type === "delete-collection"}
        onOpenChange={(o) => !o && close()}
        title="Delete collection?"
        description={
          dialog.type === "delete-collection"
            ? `"${dialog.collection.name}" and all of its folders and requests will be permanently deleted.`
            : ""
        }
        onConfirm={() =>
          dialog.type === "delete-collection"
            ? run(() => deleteCollection(dialog.collection.id), "Collection deleted")
            : undefined
        }
      />
      <ConfirmDialog
        open={dialog.type === "delete-folder"}
        onOpenChange={(o) => !o && close()}
        title="Delete folder?"
        description={
          dialog.type === "delete-folder"
            ? `"${dialog.folder.name}", its sub-folders and requests will be permanently deleted.`
            : ""
        }
        onConfirm={() =>
          dialog.type === "delete-folder"
            ? run(() => deleteFolder(dialog.folder.id), "Folder deleted")
            : undefined
        }
      />
      <ConfirmDialog
        open={dialog.type === "delete-request"}
        onOpenChange={(o) => !o && close()}
        title="Delete request?"
        description={
          dialog.type === "delete-request"
            ? `"${dialog.request.name}" will be permanently deleted.`
            : ""
        }
        onConfirm={() =>
          dialog.type === "delete-request"
            ? run(async () => {
                await deleteRequest(dialog.request.id);
                useWorkspaceStore.getState().forgetSavedRequest(dialog.request.id);
              }, "Request deleted")
            : undefined
        }
      />
      <MoveRequestDialog
        request={dialog.type === "move-request" ? dialog.request : null}
        tree={tree}
        onClose={close}
        onMove={(collectionId, folderId) =>
          dialog.type === "move-request"
            ? run(() => moveRequest(dialog.request.id, collectionId, folderId), "Request moved")
            : undefined
        }
      />
    </div>
  );
}

function NodeMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          className="opacity-60 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
        >
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

export function folderOptions(
  folders: Folder[],
  collectionId: string,
): Array<{ id: string; label: string }> {
  const result: Array<{ id: string; label: string }> = [];
  const walk = (parentId: string | null, prefix: string) => {
    folders
      .filter((f) => f.collectionId === collectionId && f.parentId === parentId)
      .forEach((f) => {
        result.push({ id: f.id, label: `${prefix}${f.name}` });
        walk(f.id, `${prefix}${f.name} / `);
      });
  };
  walk(null, "");
  return result;
}

function MoveRequestDialog({
  request,
  tree,
  onClose,
  onMove,
}: {
  request: ApiRequest | null;
  tree: WorkspaceTree;
  onClose: () => void;
  onMove: (collectionId: string, folderId: string | null) => void;
}) {
  return (
    <Dialog open={!!request} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {request && (
          <MoveForm
            key={request.id}
            request={request}
            tree={tree}
            onClose={onClose}
            onMove={onMove}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MoveForm({
  request,
  tree,
  onClose,
  onMove,
}: {
  request: ApiRequest;
  tree: WorkspaceTree;
  onClose: () => void;
  onMove: (collectionId: string, folderId: string | null) => void;
}) {
  const [collectionId, setCollectionId] = useState(
    request.collectionId ?? tree.collections[0]?.id ?? "",
  );
  const [folderId, setFolderId] = useState<string>(request.folderId ?? "root");
  const options = folderOptions(tree.folders, collectionId);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Move &quot;{request.name}&quot;</DialogTitle>
        <DialogDescription>Choose a collection and folder.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label>Collection</Label>
          <Select
            value={collectionId}
            onValueChange={(v) => {
              setCollectionId(v);
              setFolderId("root");
            }}
          >
            <SelectTrigger aria-label="Target collection">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {tree.collections.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label>Folder</Label>
          <Select value={folderId} onValueChange={setFolderId}>
            <SelectTrigger aria-label="Target folder">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="root">(Collection root)</SelectItem>
              {options.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!collectionId}
          onClick={() => onMove(collectionId, folderId === "root" ? null : folderId)}
        >
          Move
        </Button>
      </DialogFooter>
    </>
  );
}
