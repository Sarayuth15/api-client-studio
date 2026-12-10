"use client";

import { useState } from "react";
import { ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { folderOptions } from "@/components/collections/collection-tree";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCollectionsTree, useSettings } from "@/hooks/use-data";
import { createCollection, saveRequest } from "@/lib/db/collections-repo";
import { requestHasSecrets } from "@/lib/secrets/secrets";
import { createId } from "@/lib/utils";
import { useWorkspaceStore, type RequestTab } from "@/store/workspace-store";

const NEW_COLLECTION = "__new__";

export function SaveRequestDialog({
  tab,
  open,
  onOpenChange,
  asCopy = false,
}: {
  tab: RequestTab;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  asCopy?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && <SaveForm tab={tab} asCopy={asCopy} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SaveForm({
  tab,
  onDone,
  asCopy,
}: {
  tab: RequestTab;
  onDone: () => void;
  asCopy: boolean;
}) {
  const tree = useCollectionsTree();
  const { settings } = useSettings();
  const [name, setName] = useState(
    tab.request.name === "Untitled request" && tab.request.url
      ? tab.request.url.replace(/^https?:\/\//, "").slice(0, 60)
      : tab.request.name,
  );
  const [collectionId, setCollectionId] = useState<string>(
    tab.request.collectionId ?? tree?.collections[0]?.id ?? NEW_COLLECTION,
  );
  const [newCollection, setNewCollection] = useState("");
  const [folderId, setFolderId] = useState<string>(tab.request.folderId ?? "root");
  const [error, setError] = useState<string | null>(null);
  const hasSecrets = requestHasSecrets(tab.request);

  const save = async () => {
    setError(null);
    try {
      let targetCollection = collectionId;
      if (collectionId === NEW_COLLECTION) {
        if (!newCollection.trim()) throw new Error("Enter a name for the new collection.");
        targetCollection = (await createCollection(newCollection)).id;
      }
      // Saving an already-saved request updates it in place; "Save as" creates a copy.
      const id = asCopy && tab.savedId ? createId() : (tab.savedId ?? tab.request.id);
      const saved = await saveRequest(
        {
          ...tab.request,
          id,
          name,
          collectionId: targetCollection,
          folderId: collectionId === NEW_COLLECTION || folderId === "root" ? null : folderId,
        },
        settings.persistSecrets,
      );
      useWorkspaceStore.getState().markSaved(tab.id, saved);
      toast.success(`Saved "${saved.name}"`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const folders =
    collectionId !== NEW_COLLECTION && tree ? folderOptions(tree.folders, collectionId) : [];

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>{asCopy && tab.savedId ? "Save as new request" : "Save request"}</DialogTitle>
        <DialogDescription>Save this request into a collection in your browser.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor="save-name">Request name</Label>
        <Input
          id="save-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          maxLength={120}
        />
      </div>
      <div className="grid gap-1.5">
        <Label>Collection</Label>
        <Select
          value={collectionId}
          onValueChange={(v) => {
            setCollectionId(v);
            setFolderId("root");
          }}
        >
          <SelectTrigger aria-label="Collection">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {tree?.collections.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
            <SelectItem value={NEW_COLLECTION}>+ New collection…</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {collectionId === NEW_COLLECTION ? (
        <div className="grid gap-1.5">
          <Label htmlFor="save-new-collection">New collection name</Label>
          <Input
            id="save-new-collection"
            value={newCollection}
            onChange={(e) => setNewCollection(e.target.value)}
            maxLength={120}
          />
        </div>
      ) : (
        folders.length > 0 && (
          <div className="grid gap-1.5">
            <Label>Folder</Label>
            <Select value={folderId} onValueChange={setFolderId}>
              <SelectTrigger aria-label="Folder">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="root">(Collection root)</SelectItem>
                {folders.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )
      )}
      {hasSecrets && (
        <p className="bg-muted/40 text-muted-foreground flex items-start gap-2 rounded-md border p-2.5 text-xs">
          <ShieldCheckIcon className="text-primary mt-0.5 size-4 shrink-0" />
          {settings.persistSecrets
            ? "This request contains credentials. You allowed secret storage in Settings, so they will be saved in this browser."
            : "This request contains credentials. They will NOT be saved (only kept in memory for this session). You can allow secret storage in Settings."}
        </p>
      )}
      {error && <p className="text-destructive text-sm">{error}</p>}
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit">Save</Button>
      </DialogFooter>
    </form>
  );
}
