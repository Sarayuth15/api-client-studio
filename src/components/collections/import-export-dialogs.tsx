"use client";

import { useState } from "react";
import { DownloadIcon, FileJsonIcon, TriangleAlertIcon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import {
  exportAllCollections,
  exportCollectionFile,
  importCollectionsFromText,
  type ExportFormat,
} from "@/components/collections/collection-actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCollectionsTree } from "@/hooks/use-data";
import { MAX_IMPORT_BYTES } from "@/lib/import-export";
import { POSTMAN_UNSUPPORTED_FEATURES } from "@/lib/import-export/postman";

export function ImportDialog({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [createEnv, setCreateEnv] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setText("");
    setFileName(null);
    setError(null);
    setWarnings(null);
    setIncludeSecrets(false);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setWarnings(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setError("File is too large (maximum 10 MB).");
      return;
    }
    setFileName(file.name);
    setText(await file.text());
  };

  const doImport = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await importCollectionsFromText(text, {
        includeSecrets,
        createEnvironmentFromVariables: createEnv,
      });
      const names = result.bundles.map((b) => b.collection.name).join(", ");
      toast.success(`Imported ${result.bundles.length} collection(s)${names ? `: ${names}` : ""}`);
      if (result.warnings.length) setWarnings(result.warnings);
      else {
        setOpen(false);
        reset();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size={compact ? "icon-sm" : "sm"} aria-label="Import collections">
          <UploadIcon />
          {!compact && "Import"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Import collections</DialogTitle>
          <DialogDescription>
            Postman Collection v2.1 JSON or API Client Studio JSON. Files are processed locally in
            your browser.
          </DialogDescription>
        </DialogHeader>
        {warnings ? (
          <div className="grid gap-3">
            <Alert variant="success">
              <FileJsonIcon />
              <div>Import completed.</div>
            </Alert>
            <div>
              <p className="mb-1 text-sm font-medium">Notes</p>
              <ul
                className="text-muted-foreground list-disc space-y-1 pl-5 text-xs"
                data-testid="import-warnings"
              >
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
            <DialogFooter>
              <Button
                onClick={() => {
                  setOpen(false);
                  reset();
                }}
              >
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="grid gap-4">
            <label className="hover:bg-accent/50 flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-5 text-center text-sm">
              <UploadIcon className="text-muted-foreground size-5" />
              <span>{fileName ? <strong>{fileName}</strong> : "Choose a .json file"}</span>
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                aria-label="Collection file"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
            </label>
            <div className="grid gap-1.5">
              <Label htmlFor="import-text">…or paste JSON</Label>
              <Textarea
                id="import-text"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setFileName(null);
                }}
                rows={5}
                className="font-mono text-xs"
                spellCheck={false}
              />
            </div>
            <div className="grid gap-2">
              <Label className="font-normal">
                <Checkbox checked={createEnv} onCheckedChange={(c) => setCreateEnv(c === true)} />{" "}
                Create an environment from Postman collection variables
              </Label>
              <Label className="font-normal">
                <Checkbox
                  checked={includeSecrets}
                  onCheckedChange={(c) => setIncludeSecrets(c === true)}
                />{" "}
                Import credentials found in the file
              </Label>
              {includeSecrets && (
                <p className="pl-6 text-xs text-amber-700 dark:text-amber-400">
                  Credentials will be stored in this browser only if you also allowed secret storage
                  in Settings; otherwise they stay in memory for this session.
                </p>
              )}
            </div>
            {error && (
              <Alert variant="destructive" data-testid="import-error">
                <TriangleAlertIcon />
                <div>{error}</div>
              </Alert>
            )}
            <details className="text-muted-foreground text-xs">
              <summary className="cursor-pointer">Unsupported Postman features</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {POSTMAN_UNSUPPORTED_FEATURES.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </details>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => void doImport()} disabled={!text.trim() || busy}>
                Import
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ExportDialog() {
  const tree = useCollectionsTree();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<string>("all");
  const [format, setFormat] = useState<ExportFormat>("native");
  const [includeSecrets, setIncludeSecrets] = useState(false);

  const doExport = async () => {
    try {
      if (target === "all") await exportAllCollections(includeSecrets);
      else await exportCollectionFile(target, format, includeSecrets);
      toast.success("Export downloaded");
      setOpen(false);
      setIncludeSecrets(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <DownloadIcon /> Export
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export collections</DialogTitle>
          <DialogDescription>
            Download collections as a JSON file. Secrets are excluded unless you choose otherwise.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label>Collection</Label>
            <Select
              value={target}
              onValueChange={(v) => {
                setTarget(v);
                if (v === "all") setFormat("native");
              }}
            >
              <SelectTrigger aria-label="Collection to export">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All collections</SelectItem>
                {tree?.collections.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>Format</Label>
            <Select
              value={format}
              onValueChange={(v) => setFormat(v as ExportFormat)}
              disabled={target === "all"}
            >
              <SelectTrigger aria-label="Export format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="native">API Client Studio JSON</SelectItem>
                <SelectItem value="postman">Postman Collection v2.1</SelectItem>
              </SelectContent>
            </Select>
            {target === "all" && (
              <p className="text-muted-foreground text-xs">
                Exporting all collections uses the API Client Studio format.
              </p>
            )}
          </div>
          <Label className="font-normal">
            <Checkbox
              checked={includeSecrets}
              onCheckedChange={(c) => setIncludeSecrets(c === true)}
            />{" "}
            Include credentials and secret values
          </Label>
          {includeSecrets && (
            <Alert variant="warning">
              <TriangleAlertIcon />
              <div className="text-xs">
                The file will contain tokens and passwords in plain text. Only share it with people
                who should have access.
              </div>
            </Alert>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => void doExport()} disabled={!tree || tree.collections.length === 0}>
            Download
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
