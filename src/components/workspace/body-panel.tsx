"use client";

import { useMemo } from "react";
import {
  CheckCircle2Icon,
  EraserIcon,
  PaperclipIcon,
  PlusIcon,
  Trash2Icon,
  WandSparklesIcon,
  XCircleIcon,
} from "lucide-react";
import { toast } from "sonner";
import { CodeEditor } from "@/components/editor/code-editor";
import { KeyValueEditor } from "@/components/workspace/key-value-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { findVariables } from "@/lib/env/resolver";
import {
  BODY_MODE_LABELS,
  formatJson,
  METHODS_WITHOUT_BODY,
  validateJson,
} from "@/lib/request/body";
import { createFormField, createDefaultBody } from "@/lib/request/factory";
import { fileStore } from "@/lib/request/file-store";
import { BODY_MODES, type ApiRequest, type BodyConfig, type FormField } from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";
import { useState } from "react";

export function BodyPanel({
  request,
  onChange,
}: {
  request: ApiRequest;
  onChange: (updater: (r: ApiRequest) => ApiRequest) => void;
}) {
  const body = request.body;
  const set = (patch: Partial<BodyConfig>) =>
    onChange((r) => ({ ...r, body: { ...r.body, ...patch } }));

  const jsonStatus = useMemo(() => {
    if (body.mode !== "json" || !body.json.trim()) return null;
    // Variables may make the JSON invalid until they are resolved.
    const placeholder = body.json.replace(/\{\{\s*[A-Za-z0-9_.$-]+\s*\}\}/g, "0");
    return validateJson(placeholder);
  }, [body.mode, body.json]);

  const format = () => {
    const formatted = formatJson(body.json);
    if (formatted === null)
      toast.error(
        findVariables(body.json).length
          ? "Cannot format JSON that contains unquoted {{variables}}."
          : "Fix the JSON errors before formatting.",
      );
    else set({ json: formatted });
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="radiogroup"
          aria-label="Body type"
          className="bg-muted flex flex-wrap gap-1 rounded-lg p-1"
        >
          {BODY_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={body.mode === mode}
              onClick={() => set({ mode })}
              className={cn(
                "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none",
                body.mode === mode && "bg-background text-foreground shadow-sm",
              )}
            >
              {BODY_MODE_LABELS[mode]}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-1">
          {body.mode === "json" && (
            <Button variant="outline" size="xs" onClick={format} disabled={!body.json.trim()}>
              <WandSparklesIcon /> Format JSON
            </Button>
          )}
          {body.mode !== "none" && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() =>
                onChange((r) => ({ ...r, body: { ...createDefaultBody(), mode: r.body.mode } }))
              }
            >
              <EraserIcon /> Clear body
            </Button>
          )}
        </div>
      </div>

      {METHODS_WITHOUT_BODY.has(request.method) && body.mode !== "none" && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          {request.method} requests cannot carry a body in browsers; it will not be sent.
        </p>
      )}

      {body.mode === "none" && (
        <p className="text-muted-foreground text-sm">This request does not have a body.</p>
      )}

      {body.mode === "json" && (
        <>
          <CodeEditor
            testId="json-body-editor"
            ariaLabel="JSON body"
            language="json"
            value={body.json}
            onChange={(json) => set({ json })}
            className="min-h-56 flex-1"
          />
          {jsonStatus && (
            <p
              className={cn(
                "flex items-center gap-1.5 text-xs",
                jsonStatus.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive",
              )}
              data-testid="json-validation"
            >
              {jsonStatus.ok ? (
                <CheckCircle2Icon className="size-3.5" />
              ) : (
                <XCircleIcon className="size-3.5" />
              )}
              {jsonStatus.ok
                ? "Valid JSON"
                : `Invalid JSON${jsonStatus.line ? ` (line ${jsonStatus.line}, column ${jsonStatus.column})` : ""}: ${jsonStatus.message}`}
            </p>
          )}
        </>
      )}

      {body.mode === "text" && (
        <CodeEditor
          testId="text-body-editor"
          ariaLabel="Text body"
          language="plaintext"
          value={body.text}
          onChange={(text) => set({ text })}
          className="min-h-56 flex-1"
        />
      )}

      {body.mode === "urlencoded" && (
        <KeyValueEditor
          name="Form fields"
          rows={body.urlencoded}
          onChange={(urlencoded) => set({ urlencoded })}
          addLabel="Add field"
          keyPlaceholder="Field"
        />
      )}

      {body.mode === "multipart" && (
        <MultipartEditor fields={body.multipart} onChange={(multipart) => set({ multipart })} />
      )}
    </div>
  );
}

function MultipartEditor({
  fields,
  onChange,
}: {
  fields: FormField[];
  onChange: (fields: FormField[]) => void;
}) {
  const [, force] = useState(0);
  const update = (id: string, patch: Partial<FormField>) =>
    onChange(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-muted-foreground text-xs">
          The browser sets the multipart Content-Type and boundary automatically. Files stay in
          memory and are never saved.
        </p>
        <Button
          variant="outline"
          size="xs"
          onClick={() => onChange([...fields, createFormField()])}
        >
          <PlusIcon /> Add field
        </Button>
      </div>
      {fields.length > 0 && (
        <div className="overflow-hidden rounded-md border">
          {fields.map((field, index) => {
            const file = field.type === "file" ? fileStore.get(field.id) : null;
            return (
              <div
                key={field.id}
                className={cn(
                  "flex flex-wrap items-center gap-1.5 border-b p-1.5 last:border-b-0",
                  !field.enabled && "bg-muted/40",
                )}
              >
                <Checkbox
                  checked={field.enabled}
                  onCheckedChange={(c) => update(field.id, { enabled: c === true })}
                  aria-label={`Enable form field ${index + 1}`}
                  className="mx-1"
                />
                <Input
                  value={field.key}
                  placeholder="Field name"
                  onChange={(e) => update(field.id, { key: e.target.value })}
                  aria-label={`Form field name ${index + 1}`}
                  className="h-8 min-w-32 flex-1 font-mono text-xs"
                />
                <Select
                  value={field.type}
                  onValueChange={(v) => update(field.id, { type: v as "text" | "file" })}
                >
                  <SelectTrigger
                    className="h-8 w-24 text-xs"
                    aria-label={`Form field type ${index + 1}`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="text">Text</SelectItem>
                    <SelectItem value="file">File</SelectItem>
                  </SelectContent>
                </Select>
                {field.type === "text" ? (
                  <Input
                    value={field.value}
                    placeholder="Value"
                    onChange={(e) => update(field.id, { value: e.target.value })}
                    aria-label={`Form field value ${index + 1}`}
                    className="h-8 min-w-32 flex-1 font-mono text-xs"
                  />
                ) : (
                  <label className="text-muted-foreground hover:bg-accent flex h-8 min-w-32 flex-1 cursor-pointer items-center gap-2 truncate rounded-md border border-dashed px-2 text-xs">
                    <PaperclipIcon className="size-3.5 shrink-0" />
                    <span className="truncate">
                      {file
                        ? `${file.name} (${formatBytes(file.size)})`
                        : field.fileName
                          ? `Re-select "${field.fileName}"`
                          : "Choose a file…"}
                    </span>
                    <input
                      type="file"
                      className="sr-only"
                      aria-label={`Choose file for field ${index + 1}`}
                      onChange={(e) => {
                        const selected = e.target.files?.[0];
                        if (!selected) return;
                        fileStore.set(field.id, selected);
                        update(field.id, { fileName: selected.name });
                        force((n) => n + 1);
                      }}
                    />
                  </label>
                )}
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete form field ${index + 1}`}
                  onClick={() => {
                    fileStore.delete(field.id);
                    onChange(fields.filter((f) => f.id !== field.id));
                  }}
                >
                  <Trash2Icon />
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
