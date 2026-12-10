"use client";

import { useMemo, useState } from "react";
import { CopyIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import { toast } from "sonner";
import { CodeEditor } from "@/components/editor/code-editor";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { CODEGEN_TARGETS, generateCode, type CodegenTarget } from "@/lib/codegen";
import type { PrepareResult } from "@/lib/request/prepare";
import { copyToClipboard } from "@/lib/utils";

export function CodePanel({ prepared }: { prepared: PrepareResult | null }) {
  const [target, setTarget] = useState<CodegenTarget>("curl");
  const [reveal, setReveal] = useState(false);
  const language = CODEGEN_TARGETS.find((t) => t.id === target)?.language ?? "plaintext";

  const code = useMemo(() => {
    if (!prepared?.prepared) return null;
    return generateCode(target, prepared.prepared, { maskSecrets: !reveal });
  }, [prepared, target, reveal]);

  const error = prepared?.issues.find((i) => i.level === "error");

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={target} onValueChange={(v) => setTarget(v as CodegenTarget)}>
          <SelectTrigger className="w-48" aria-label="Code language">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CODEGEN_TARGETS.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <Switch id="reveal-secrets" checked={reveal} onCheckedChange={setReveal} />
          <Label htmlFor="reveal-secrets" className="text-xs font-normal">
            {reveal ? <EyeIcon className="size-3.5" /> : <EyeOffIcon className="size-3.5" />}
            Include secret values
          </Label>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={!code}
          onClick={async () => {
            if (code && (await copyToClipboard(code))) toast.success("Code copied to clipboard");
            else toast.error("Could not copy to clipboard");
          }}
        >
          <CopyIcon /> Copy
        </Button>
      </div>
      {reveal && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Secret values are shown in the snippet. Avoid sharing or committing it.
        </p>
      )}
      {code ? (
        <CodeEditor
          testId="code-snippet"
          ariaLabel="Generated code"
          language={language}
          value={code}
          readOnly
          className="min-h-64 flex-1"
        />
      ) : (
        <p className="text-muted-foreground text-sm">
          {error ? `Fix the request first: ${error.message}` : "Enter a URL to generate code."}
        </p>
      )}
    </div>
  );
}
