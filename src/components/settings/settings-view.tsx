"use client";

import { useState, type ReactNode } from "react";
import {
  DatabaseBackupIcon,
  DownloadIcon,
  PackagePlusIcon,
  ShieldAlertIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Switch } from "@/components/ui/switch";
import { useSettings } from "@/hooks/use-data";
import { createBackup, restoreBackup, wipeAllData } from "@/lib/db/backup";
import { clearHistory } from "@/lib/db/history-repo";
import { addSampleData } from "@/lib/db/seed";
import { secretMemory } from "@/lib/secrets/secrets";
import type { AppSettings } from "@/lib/types";
import { downloadText } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace-store";

function Row({
  title,
  description,
  children,
  htmlFor,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="flex flex-col gap-2 border-b py-4 last:border-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="max-w-xl">
        <Label htmlFor={htmlFor} className="text-sm">
          {title}
        </Label>
        {description && <p className="text-muted-foreground mt-1 text-xs">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function NumberSetting({
  id,
  value,
  min,
  max,
  step = 1,
  onCommit,
  suffix,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (n: number) => void;
  suffix?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setDraft(String(value));
  }
  const commit = () => {
    const n = Math.round(Number(draft));
    if (!Number.isFinite(n) || n < min || n > max) {
      toast.error(`Enter a value between ${min} and ${max}.`);
      setDraft(String(value));
      return;
    }
    if (n !== value) onCommit(n);
  };
  return (
    <div className="flex items-center gap-2">
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className="h-8 w-28"
      />
      {suffix && <span className="text-muted-foreground text-xs">{suffix}</span>}
    </div>
  );
}

export function SettingsView() {
  const { settings, update } = useSettings();
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [confirm, setConfirm] = useState<null | "wipe" | "history">(null);
  const [backupSecrets, setBackupSecrets] = useState(false);

  const set = async (patch: Partial<AppSettings>, message = "Settings saved") => {
    try {
      await update(patch);
      toast.success(message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Invalid setting");
    }
  };

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Request history</CardTitle>
          <CardDescription>
            History is stored only in this browser. Credentials and response bodies are never stored
            in history.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Row
            title="Record request history"
            htmlFor="history-enabled"
            description="Turn off to stop recording new requests."
          >
            <Switch
              id="history-enabled"
              checked={settings.historyEnabled}
              onCheckedChange={(v) => void set({ historyEnabled: v })}
            />
          </Row>
          <Row
            title="Maximum entries"
            htmlFor="history-limit"
            description="Older entries are removed automatically."
          >
            <NumberSetting
              id="history-limit"
              value={settings.historyLimit}
              min={10}
              max={5000}
              onCommit={(n) => void set({ historyLimit: n })}
            />
          </Row>
          <Row
            title="Store request bodies in history"
            htmlFor="history-bodies"
            description="Off by default because bodies may contain personal or sensitive data."
          >
            <Switch
              id="history-bodies"
              checked={settings.historyStoreBodies}
              onCheckedChange={(v) => void set({ historyStoreBodies: v })}
            />
          </Row>
          <Row title="Clear history" description="Delete every history entry now.">
            <Button variant="outline" size="sm" onClick={() => setConfirm("history")}>
              <Trash2Icon /> Clear history
            </Button>
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Requests &amp; editor</CardTitle>
        </CardHeader>
        <CardContent>
          <Row
            title="Default timeout"
            htmlFor="default-timeout"
            description="Used for new requests. 0 disables the timeout."
          >
            <NumberSetting
              id="default-timeout"
              value={settings.defaultTimeoutMs}
              min={0}
              max={600000}
              step={1000}
              suffix="ms"
              onCommit={(n) => {
                useWorkspaceStore.getState().setDefaultTimeout(n);
                void set({ defaultTimeoutMs: n });
              }}
            />
          </Row>
          <Row
            title="Maximum response size"
            htmlFor="max-response"
            description="Larger responses are truncated to protect browser memory."
          >
            <NumberSetting
              id="max-response"
              value={settings.maxResponseSizeMb}
              min={1}
              max={200}
              suffix="MB"
              onCommit={(n) => void set({ maxResponseSizeMb: n })}
            />
          </Row>
          <Row title="Editor font size" htmlFor="font-size">
            <NumberSetting
              id="font-size"
              value={settings.editorFontSize}
              min={10}
              max={24}
              suffix="px"
              onCommit={(n) => void set({ editorFontSize: n })}
            />
          </Row>
          <Row title="Word wrap in editors" htmlFor="word-wrap">
            <Switch
              id="word-wrap"
              checked={settings.wordWrap}
              onCheckedChange={(v) => void set({ wordWrap: v })}
            />
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Security &amp; privacy</CardTitle>
          <CardDescription>
            By default, credentials and secret variables are kept in memory only and disappear when
            you reload the page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Row
            title="Store credentials and secret variables in this browser"
            htmlFor="persist-secrets"
            description="When enabled, tokens, passwords and secret environment values you save are written to IndexedDB unencrypted. Anyone with access to this browser profile could read them."
          >
            <Switch
              id="persist-secrets"
              checked={settings.persistSecrets}
              onCheckedChange={(v) => {
                if (v) {
                  setConsentChecked(false);
                  setConsentOpen(true);
                } else
                  void set(
                    { persistSecrets: false },
                    "Secrets will no longer be saved. Previously saved values remain until you re-save or delete them.",
                  );
              }}
            />
          </Row>
          <Row
            title="Forget secrets in memory"
            description="Clear credentials and secret values held in memory for this session."
          >
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                secretMemory.clear();
                toast.success("In-memory secrets cleared");
              }}
            >
              <ShieldAlertIcon /> Forget now
            </Button>
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Data &amp; backup</CardTitle>
          <CardDescription>
            All data (collections, environments, history, preferences) belongs to this browser on
            this device. It is not synchronised automatically - use backups to move it to another
            browser.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Row
            title="Download backup"
            description={
              <span className="flex items-center gap-2">
                <Checkbox
                  id="backup-secrets"
                  checked={backupSecrets}
                  onCheckedChange={(c) => setBackupSecrets(c === true)}
                />
                <label htmlFor="backup-secrets">Include secrets (plain text)</label>
              </span>
            }
          >
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                downloadText(
                  await createBackup({ includeSecrets: backupSecrets }),
                  `api-client-studio-backup-${new Date().toISOString().slice(0, 10)}.json`,
                );
                toast.success("Backup downloaded");
              }}
            >
              <DownloadIcon /> Backup
            </Button>
          </Row>
          <Row
            title="Restore backup"
            description="Replaces all collections, environments and history with the backup contents."
          >
            <label className="hover:bg-accent inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-medium shadow-xs">
              <UploadIcon className="size-4" /> Restore…
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                aria-label="Backup file"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  try {
                    const result = await restoreBackup(await file.text());
                    toast.success(
                      `Restored ${result.collections} collection(s) and ${result.environments} environment(s)`,
                    );
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Restore failed");
                  }
                }}
              />
            </label>
          </Row>
          <Row
            title="Add sample collections"
            description="JSONPlaceholder, DummyJSON and REST Countries collections plus a Demo environment."
          >
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await addSampleData();
                toast.success("Sample collections added");
              }}
            >
              <PackagePlusIcon /> Add samples
            </Button>
          </Row>
          <Row
            title="Delete all local data"
            description="Permanently removes everything API Client Studio stored in this browser."
          >
            <Button variant="destructive" size="sm" onClick={() => setConfirm("wipe")}>
              <DatabaseBackupIcon /> Delete all data
            </Button>
          </Row>
        </CardContent>
      </Card>

      <Dialog open={consentOpen} onOpenChange={setConsentOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Allow storing secrets?</DialogTitle>
            <DialogDescription>Please read before enabling.</DialogDescription>
          </DialogHeader>
          <Alert variant="warning">
            <ShieldAlertIcon />
            <ul className="list-disc space-y-1 pl-4 text-xs">
              <li>
                Tokens, passwords, API keys and secret variables you save will be stored in this
                browser&apos;s IndexedDB <strong>without encryption</strong>.
              </li>
              <li>
                Browser extensions or anyone with access to this profile may be able to read them.
              </li>
              <li>Exports and backups still exclude secrets unless you explicitly include them.</li>
              <li>
                Prefer short-lived test credentials. Never store production secrets on shared
                computers.
              </li>
            </ul>
          </Alert>
          <Label className="font-normal">
            <Checkbox
              checked={consentChecked}
              onCheckedChange={(c) => setConsentChecked(c === true)}
            />
            I understand and want to store secrets in this browser.
          </Label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConsentOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!consentChecked}
              onClick={() => {
                void set({ persistSecrets: true }, "Secrets will be saved in this browser");
                setConsentOpen(false);
              }}
            >
              Allow
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm === "history"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Clear request history?"
        description="All history entries stored in this browser will be deleted."
        confirmLabel="Clear history"
        onConfirm={async () => {
          await clearHistory();
          setConfirm(null);
          toast.success("History cleared");
        }}
      />
      <ConfirmDialog
        open={confirm === "wipe"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete all local data?"
        description="Collections, requests, environments, history and preferences will be permanently deleted from this browser. Consider downloading a backup first."
        confirmLabel="Delete everything"
        onConfirm={async () => {
          await wipeAllData();
          secretMemory.clear();
          setConfirm(null);
          toast.success("All local data deleted");
        }}
      />
    </div>
  );
}
