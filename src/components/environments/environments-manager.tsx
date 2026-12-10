"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckIcon,
  CopyIcon,
  LayersIcon,
  LockIcon,
  PlusIcon,
  SaveIcon,
  Trash2Icon,
  UnlockIcon,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PromptDialog } from "@/components/shared/prompt-dialog";
import { SecretInput } from "@/components/shared/secret-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useEnvironments, useSettings } from "@/hooks/use-data";
import {
  createEnvironment,
  createVariable,
  deleteEnvironment,
  duplicateEnvironment,
  saveEnvironment,
} from "@/lib/db/environments-repo";
import type { Environment, EnvVariable } from "@/lib/types";
import { cn } from "@/lib/utils";

const PRESETS = ["Local", "Development", "Staging", "Production"];

export function EnvironmentsManager() {
  const envs = useEnvironments();
  const { settings, update } = useSettings();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Environment | null>(null);

  const selected = envs?.find((e) => e.id === selectedId) ?? envs?.[0] ?? null;

  const create = async (name: string) => {
    const env = await createEnvironment(
      name,
      [createVariable({ key: "baseUrl", value: name === "Local" ? "http://localhost:3000" : "" })],
      settings.persistSecrets,
    );
    setSelectedId(env.id);
    setCreating(false);
    toast.success(`Environment "${env.name}" created`);
  };

  if (envs === undefined)
    return <p className="text-muted-foreground text-sm">Loading environments…</p>;

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <Card className="h-fit p-2">
        <div className="flex items-center justify-between px-1 pb-2">
          <h2 className="text-sm font-semibold">Environments</h2>
          <Button size="xs" variant="outline" onClick={() => setCreating(true)}>
            <PlusIcon /> New
          </Button>
        </div>
        {envs.length === 0 ? (
          <EmptyState
            icon={LayersIcon}
            title="No environments"
            description="Create Local, Development, Staging or Production."
          />
        ) : (
          <ul className="flex flex-col gap-0.5" aria-label="Environment list">
            {envs.map((env) => (
              <li key={env.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(env.id)}
                  className={cn(
                    "hover:bg-accent flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
                    selected?.id === env.id && "bg-accent font-medium",
                  )}
                >
                  <span className="truncate">{env.name}</span>
                  {settings.activeEnvironmentId === env.id && (
                    <Badge variant="success" className="ml-auto">
                      Active
                    </Badge>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        {envs.length === 0 && (
          <div className="flex flex-wrap gap-1 px-1 pt-2">
            {PRESETS.map((p) => (
              <Button key={p} size="xs" variant="secondary" onClick={() => void create(p)}>
                + {p}
              </Button>
            ))}
          </div>
        )}
      </Card>

      {selected ? (
        <EnvironmentEditor
          key={selected.id + selected.updatedAt}
          env={selected}
          active={settings.activeEnvironmentId === selected.id}
          persistSecrets={settings.persistSecrets}
          onActivate={() =>
            void update({
              activeEnvironmentId:
                settings.activeEnvironmentId === selected.id ? null : selected.id,
            })
          }
          onDuplicate={async () => {
            const copy = await duplicateEnvironment(selected.id, settings.persistSecrets);
            if (copy) {
              setSelectedId(copy.id);
              toast.success("Environment duplicated");
            }
          }}
          onDelete={() => setDeleting(selected)}
        />
      ) : (
        <Card className="text-muted-foreground p-6 text-sm">
          Create an environment to define variables such as {"{{baseUrl}}"} and {"{{token}}"}.
        </Card>
      )}

      <PromptDialog
        open={creating}
        onOpenChange={setCreating}
        title="New environment"
        description="For example Local, Development, Staging or Production."
        submitLabel="Create"
        onSubmit={create}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete environment?"
        description={
          deleting ? `"${deleting.name}" and its variables will be permanently deleted.` : ""
        }
        onConfirm={async () => {
          if (!deleting) return;
          await deleteEnvironment(deleting.id);
          if (settings.activeEnvironmentId === deleting.id)
            await update({ activeEnvironmentId: null });
          setDeleting(null);
          setSelectedId(null);
          toast.success("Environment deleted");
        }}
      />
    </div>
  );
}

function EnvironmentEditor({
  env,
  active,
  persistSecrets,
  onActivate,
  onDuplicate,
  onDelete,
}: {
  env: Environment;
  active: boolean;
  persistSecrets: boolean;
  onActivate: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(env.name);
  const [variables, setVariables] = useState<EnvVariable[]>(env.variables);
  const dirty = name !== env.name || JSON.stringify(variables) !== JSON.stringify(env.variables);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const duplicateKeys = useMemo(() => {
    const keys = variables.map((v) => v.key.trim()).filter(Boolean);
    return new Set(keys.filter((k, i) => keys.indexOf(k) !== i));
  }, [variables]);

  const set = (id: string, patch: Partial<EnvVariable>) =>
    setVariables((vs) => vs.map((v) => (v.id === id ? { ...v, ...patch } : v)));

  const save = async () => {
    try {
      await saveEnvironment(
        { ...env, name, variables: variables.filter((v) => v.key.trim() || v.value) },
        persistSecrets,
      );
      toast.success("Environment saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save environment");
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Environment name"
          className="h-9 max-w-xs font-medium"
        />
        <Button variant={active ? "secondary" : "outline"} size="sm" onClick={onActivate}>
          <CheckIcon /> {active ? "Active" : "Set active"}
        </Button>
        <div className="ml-auto flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDuplicate}
            aria-label="Duplicate environment"
          >
            <CopyIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onDelete} aria-label="Delete environment">
            <Trash2Icon />
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={!dirty || duplicateKeys.size > 0}>
            <SaveIcon /> Save
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[36rem] text-sm" aria-label="Variables">
          <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
            <tr>
              <th className="w-10 p-2">
                <span className="sr-only">Enabled</span>
              </th>
              <th className="p-2 font-medium">Variable</th>
              <th className="p-2 font-medium">Value</th>
              <th className="w-20 p-2 text-center font-medium">Secret</th>
              <th className="w-10 p-2">
                <span className="sr-only">Delete</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {variables.map((v, index) => (
              <tr key={v.id} className={cn("border-t", !v.enabled && "opacity-60")}>
                <td className="p-2">
                  <Checkbox
                    checked={v.enabled}
                    onCheckedChange={(c) => set(v.id, { enabled: c === true })}
                    aria-label={`Enable variable ${index + 1}`}
                  />
                </td>
                <td className="p-1.5">
                  <Input
                    value={v.key}
                    onChange={(e) => set(v.id, { key: e.target.value })}
                    placeholder="baseUrl"
                    aria-label={`Variable name ${index + 1}`}
                    aria-invalid={
                      duplicateKeys.has(v.key.trim()) ||
                      (!!v.key && !/^[A-Za-z0-9_.-]+$/.test(v.key))
                    }
                    className="h-8 font-mono text-xs"
                  />
                </td>
                <td className="p-1.5">
                  {v.secret ? (
                    <SecretInput
                      value={v.value}
                      onChange={(e) => set(v.id, { value: e.target.value })}
                      placeholder="secret value"
                      aria-label={`Variable value ${index + 1}`}
                      className="[&_input]:h-8 [&_input]:font-mono [&_input]:text-xs"
                    />
                  ) : (
                    <Input
                      value={v.value}
                      onChange={(e) => set(v.id, { value: e.target.value })}
                      placeholder="https://api.example.com"
                      aria-label={`Variable value ${index + 1}`}
                      className="h-8 font-mono text-xs"
                    />
                  )}
                </td>
                <td className="p-2 text-center">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant={v.secret ? "secondary" : "ghost"}
                        size="icon-xs"
                        onClick={() => set(v.id, { secret: !v.secret })}
                        aria-label={
                          v.secret
                            ? `Mark variable ${index + 1} as not secret`
                            : `Mark variable ${index + 1} as secret`
                        }
                        aria-pressed={v.secret}
                      >
                        {v.secret ? <LockIcon /> : <UnlockIcon />}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      {v.secret
                        ? "Secret: masked, kept in memory, never exported"
                        : "Mark as secret"}
                    </TooltipContent>
                  </Tooltip>
                </td>
                <td className="p-2">
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => setVariables((vs) => vs.filter((x) => x.id !== v.id))}
                    aria-label={`Delete variable ${index + 1}`}
                  >
                    <Trash2Icon />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setVariables((vs) => [...vs, createVariable()])}
        >
          <PlusIcon /> Add variable
        </Button>
        {duplicateKeys.size > 0 && (
          <p className="text-destructive text-xs">
            Duplicate variable names: {[...duplicateKeys].join(", ")}
          </p>
        )}
        {dirty && <p className="text-xs text-amber-700 dark:text-amber-400">Unsaved changes</p>}
      </div>
      <p className="text-muted-foreground text-xs">
        Use variables as <code className="font-mono">{"{{name}}"}</code> in URLs, parameters,
        headers, authorization and bodies. Built-in dynamic variables:{" "}
        <code className="font-mono">{"{{$timestamp}}"}</code>,{" "}
        <code className="font-mono">{"{{$isoTimestamp}}"}</code>,{" "}
        <code className="font-mono">{"{{$guid}}"}</code>,{" "}
        <code className="font-mono">{"{{$randomInt}}"}</code>.{" "}
        {persistSecrets
          ? "Secret values are saved in this browser because you allowed it in Settings."
          : "Secret values are kept in memory only and are cleared when you reload the page (allow secret storage in Settings to keep them)."}
      </p>
    </Card>
  );
}
