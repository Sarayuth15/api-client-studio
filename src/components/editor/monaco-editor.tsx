"use client";

import { useEffect, useState } from "react";
import Editor, { loader, type OnMount } from "@monaco-editor/react";
import { useTheme } from "next-themes";
import { useSettings } from "@/hooks/use-data";

// Monaco is self-hosted from /public/monaco (copied at install time), so the
// editor never loads code from a third-party CDN. The path must be absolute
// because Monaco's web workers resolve it from a blob: context.
loader.config({
  paths: {
    vs:
      typeof window === "undefined"
        ? "/monaco/vs"
        : new URL("/monaco/vs", window.location.origin).href,
  },
});

export interface MonacoEditorProps {
  value: string;
  language: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  ariaLabel: string;
  onMount?: OnMount;
  lineNumbers?: boolean;
}

let loadState: "pending" | "ready" | "failed" = "pending";

export default function MonacoEditor({
  value,
  language,
  onChange,
  readOnly,
  ariaLabel,
  onMount,
  lineNumbers = true,
}: MonacoEditorProps) {
  const { resolvedTheme } = useTheme();
  const { settings } = useSettings();
  const [failed, setFailed] = useState(loadState === "failed");

  useEffect(() => {
    if (loadState !== "pending") return;
    const init = loader.init();
    init.then(
      () => {
        loadState = "ready";
      },
      (error: unknown) => {
        if ((error as { type?: string })?.type === "cancelation") return;
        loadState = "failed";
        console.error("Monaco Editor failed to load; falling back to a plain text area.", error);
        setFailed(true);
      },
    );
  }, []);

  if (failed) {
    return (
      <textarea
        aria-label={ariaLabel}
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        onChange={(e) => onChange?.(e.target.value)}
        className="h-full w-full resize-none bg-transparent p-3 font-mono text-xs outline-none"
      />
    );
  }

  return (
    <Editor
      value={value}
      language={language}
      theme={resolvedTheme === "dark" ? "vs-dark" : "light"}
      onChange={(v) => onChange?.(v ?? "")}
      onMount={onMount}
      beforeMount={(monaco) => {
        // Bodies may contain {{variables}}, which are not valid JSON until
        // resolved. The app shows its own validation that accounts for them.
        monaco.languages.json.jsonDefaults.setDiagnosticsOptions({ validate: false });
      }}
      loading={<div className="text-muted-foreground p-3 text-xs">Loading editor…</div>}
      options={{
        readOnly,
        ariaLabel,
        minimap: { enabled: false },
        fontSize: settings.editorFontSize,
        wordWrap: settings.wordWrap ? "on" : "off",
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 2,
        lineNumbers: lineNumbers ? "on" : "off",
        renderLineHighlight: readOnly ? "none" : "line",
        fixedOverflowWidgets: true,
        folding: true,
        scrollbar: { alwaysConsumeMouseWheel: false },
        padding: { top: 8, bottom: 8 },
        domReadOnly: readOnly,
      }}
    />
  );
}
