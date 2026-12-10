"use client";

import dynamic from "next/dynamic";
import type { MonacoEditorProps } from "@/components/editor/monaco-editor";
import { cn } from "@/lib/utils";

const MonacoEditor = dynamic(() => import("@/components/editor/monaco-editor"), {
  ssr: false,
  loading: () => <div className="text-muted-foreground p-3 text-xs">Loading editor…</div>,
});

export function CodeEditor({
  className,
  testId,
  ...props
}: MonacoEditorProps & { className?: string; testId?: string }) {
  return (
    <div
      className={cn(
        "bg-background relative h-full min-h-40 overflow-hidden rounded-md border",
        className,
      )}
      data-testid={testId}
    >
      <MonacoEditor {...props} />
    </div>
  );
}
