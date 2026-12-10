"use client";

import { useId, useState } from "react";
import { ListIcon, PlusIcon, TextIcon, Trash2Icon } from "lucide-react";
import { SecretInput } from "@/components/shared/secret-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createKeyValue } from "@/lib/request/factory";
import type { KeyValue } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface KeyValueEditorProps {
  rows: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  addLabel?: string;
  /** Rows for which the value input should be masked. */
  isSecret?: (row: KeyValue) => boolean;
  /** Issues keyed by row index. */
  issues?: Map<number, Array<{ level: "error" | "warning"; message: string }>>;
  keySuggestions?: readonly string[];
  name: string;
  allowBulkEdit?: boolean;
}

function toBulk(rows: KeyValue[]): string {
  return rows.map((r) => `${r.enabled ? "" : "// "}${r.key}: ${r.value}`).join("\n");
}

function fromBulk(text: string, previous: KeyValue[]): KeyValue[] {
  return text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "")
    .map((line, i) => {
      const disabled = line.trimStart().startsWith("//");
      const content = disabled ? line.trimStart().slice(2).trimStart() : line;
      const sep = content.indexOf(":");
      const key = (sep >= 0 ? content.slice(0, sep) : content).trim();
      const value = sep >= 0 ? content.slice(sep + 1).trim() : "";
      const prev = previous[i];
      return prev
        ? { ...prev, key, value, enabled: !disabled }
        : createKeyValue({ key, value, enabled: !disabled });
    });
}

export function KeyValueEditor({
  rows,
  onChange,
  keyPlaceholder = "Key",
  valuePlaceholder = "Value",
  addLabel = "Add",
  isSecret,
  issues,
  keySuggestions,
  name,
  allowBulkEdit = true,
}: KeyValueEditorProps) {
  const listId = useId();
  const [bulk, setBulk] = useState(false);
  const [bulkText, setBulkText] = useState("");

  const update = (id: string, patch: Partial<KeyValue>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const remove = (id: string) => onChange(rows.filter((r) => r.id !== id));
  const add = () => onChange([...rows, createKeyValue()]);

  const enabledCount = rows.filter((r) => r.enabled).length;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs">
          {rows.length === 0
            ? `No ${name.toLowerCase()} yet.`
            : `${enabledCount} of ${rows.length} enabled`}
        </p>
        <div className="flex gap-1">
          {allowBulkEdit && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                if (!bulk) setBulkText(toBulk(rows));
                else onChange(fromBulk(bulkText, rows));
                setBulk(!bulk);
              }}
            >
              {bulk ? <ListIcon /> : <TextIcon />}
              {bulk ? "Key-value edit" : "Bulk edit"}
            </Button>
          )}
          {!bulk && (
            <Button
              variant="outline"
              size="xs"
              onClick={add}
              aria-label={`Add ${name.toLowerCase().replace(/s$/, "")}`}
            >
              <PlusIcon />
              {addLabel}
            </Button>
          )}
        </div>
      </div>

      {bulk ? (
        <div className="grid gap-1">
          <Textarea
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            onBlur={() => onChange(fromBulk(bulkText, rows))}
            rows={8}
            className="font-mono text-xs"
            aria-label={`${name} bulk editor`}
            spellCheck={false}
          />
          <p className="text-muted-foreground text-xs">
            One per line as <code>key: value</code>. Prefix a line with <code>{"//"}</code> to
            disable it.
          </p>
        </div>
      ) : (
        rows.length > 0 && (
          <div className="overflow-hidden rounded-md border" role="table" aria-label={name}>
            {keySuggestions && (
              <datalist id={listId}>
                {keySuggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            )}
            {rows.map((row, index) => {
              const rowIssues = issues?.get(index) ?? [];
              const secret = isSecret?.(row) ?? false;
              return (
                <div
                  key={row.id}
                  role="row"
                  className={cn("border-b last:border-b-0", !row.enabled && "bg-muted/40")}
                >
                  <div className="flex items-center gap-1.5 p-1.5">
                    <Checkbox
                      checked={row.enabled}
                      onCheckedChange={(checked) => update(row.id, { enabled: checked === true })}
                      aria-label={`Enable ${row.key || "row"}`}
                      className="mx-1"
                    />
                    <Input
                      value={row.key}
                      placeholder={keyPlaceholder}
                      onChange={(e) => update(row.id, { key: e.target.value })}
                      list={keySuggestions ? listId : undefined}
                      aria-label={`${name} key ${index + 1}`}
                      aria-invalid={rowIssues.some((i) => i.level === "error")}
                      className={cn("h-8 flex-1 font-mono text-xs", !row.enabled && "opacity-60")}
                      spellCheck={false}
                    />
                    {secret ? (
                      <SecretInput
                        value={row.value}
                        placeholder={valuePlaceholder}
                        onChange={(e) => update(row.id, { value: e.target.value })}
                        aria-label={`${name} value ${index + 1}`}
                        className={cn(
                          "flex-1 [&_input]:h-8 [&_input]:font-mono [&_input]:text-xs",
                          !row.enabled && "opacity-60",
                        )}
                      />
                    ) : (
                      <Input
                        value={row.value}
                        placeholder={valuePlaceholder}
                        onChange={(e) => update(row.id, { value: e.target.value })}
                        aria-label={`${name} value ${index + 1}`}
                        className={cn("h-8 flex-1 font-mono text-xs", !row.enabled && "opacity-60")}
                        spellCheck={false}
                      />
                    )}
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => remove(row.id)}
                      aria-label={`Delete ${row.key || "row"}`}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                  {rowIssues.length > 0 && (
                    <ul className="px-9 pb-1.5">
                      {rowIssues.map((issue, i) => (
                        <li
                          key={i}
                          className={cn(
                            "text-xs",
                            issue.level === "error"
                              ? "text-destructive"
                              : "text-amber-600 dark:text-amber-400",
                          )}
                        >
                          {issue.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
