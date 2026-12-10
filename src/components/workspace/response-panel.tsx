"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { OnMount } from "@monaco-editor/react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BanIcon,
  ClockIcon,
  CopyIcon,
  DownloadIcon,
  LoaderIcon,
  SearchIcon,
  ServerCrashIcon,
  TimerOffIcon,
  TriangleAlertIcon,
  WifiOffIcon,
} from "lucide-react";
import { toast } from "sonner";
import { CodeEditor } from "@/components/editor/code-editor";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fileExtensionFor, findMatches, parseSetCookies } from "@/lib/response/parser";
import { maskValue } from "@/lib/secrets/secrets";
import type { ExecutionFailure, ExecutionSuccess, ParsedResponse } from "@/lib/types";
import {
  copyToClipboard,
  downloadBlob,
  formatBytes,
  formatDuration,
  maskSecrets,
  cn,
} from "@/lib/utils";
import type { RequestTab, ResponseState } from "@/store/workspace-store";

const RAW_RENDER_LIMIT = 2 * 1024 * 1024;

export function ResponsePanel({ tab, onCancel }: { tab: RequestTab; onCancel: () => void }) {
  if (tab.sending) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center"
        data-testid="response-loading"
      >
        <LoaderIcon className="text-primary size-6 animate-spin" />
        <p className="text-muted-foreground text-sm">Sending request…</p>
        <Button variant="outline" size="sm" onClick={onCancel}>
          <BanIcon /> Cancel request
        </Button>
      </div>
    );
  }
  if (!tab.response) {
    return (
      <EmptyState
        className="h-full"
        icon={SearchIcon}
        title="No response yet"
        description="Enter a URL and press Send (Ctrl/⌘ + Enter). The response will appear here."
      />
    );
  }
  const { result } = tab.response;
  return result.ok ? (
    <SuccessView response={tab.response} result={result} />
  ) : (
    <FailureView result={result} />
  );
}

function FailureView({ result }: { result: ExecutionFailure }) {
  const meta = {
    network: { icon: WifiOffIcon, title: "Network error or blocked by CORS" },
    timeout: { icon: TimerOffIcon, title: "Request timed out" },
    cancelled: { icon: BanIcon, title: "Request cancelled" },
    invalid: { icon: TriangleAlertIcon, title: "Invalid request" },
    unknown: { icon: ServerCrashIcon, title: "Request failed" },
  }[result.kind];
  const Icon = meta.icon;
  return (
    <div className="flex flex-col gap-3 p-4" data-testid="response-error" data-kind={result.kind}>
      <div className="flex items-center gap-2">
        <Icon
          className={cn(
            "size-5",
            result.kind === "cancelled" ? "text-muted-foreground" : "text-destructive",
          )}
        />
        <h3 className="font-semibold">{meta.title}</h3>
        <span className="text-muted-foreground ml-auto text-xs">
          after {formatDuration(result.durationMs)}
        </span>
      </div>
      <p className="text-muted-foreground text-sm">{result.message}</p>
      {result.kind === "network" && (
        <Alert variant="info" className="text-xs">
          <TriangleAlertIcon />
          <div className="space-y-1">
            <p>
              <strong>About CORS:</strong> browsers only let web pages read responses from APIs that
              send <code>Access-Control-Allow-Origin</code> for this site. API Client Studio does
              not use a proxy and cannot bypass this protection.
            </p>
            <p>
              Options: enable CORS on your API (for this origin), test against a local server that
              allows it, or use the generated cURL snippet from the Code tab.
            </p>
          </div>
        </Alert>
      )}
    </div>
  );
}

function SuccessView({ response, result }: { response: ResponseState; result: ExecutionSuccess }) {
  const parsed = response.parsed;
  const cookies = useMemo(() => parseSetCookies(result.headers), [result.headers]);
  const opaque = result.responseType === "opaqueredirect";
  return (
    <Tabs defaultValue="body" className="flex h-full min-h-0 flex-col gap-0">
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2"
        data-testid="response-meta"
      >
        <StatusBadge status={result.status} text={result.statusText} />
        <span
          className="text-muted-foreground flex items-center gap-1 text-xs"
          title={`Time to first byte: ${formatDuration(result.ttfbMs)}`}
        >
          <ClockIcon className="size-3.5" />
          <span data-testid="response-time">{formatDuration(result.durationMs)}</span>
        </span>
        <span
          className="text-muted-foreground flex items-center gap-1 text-xs"
          title={`Headers: ~${formatBytes(result.headersSize)}`}
        >
          <ArrowDownIcon className="size-3.5" />
          <span data-testid="response-size">{formatBytes(result.bodySize)}</span>
        </span>
        <span
          className="text-muted-foreground flex items-center gap-1 text-xs"
          title="Approximate request size"
        >
          <ArrowUpIcon className="size-3.5" />
          {formatBytes(result.requestSize)}
        </span>
        <TabsList className="ml-auto h-8">
          <TabsTrigger value="body" className="text-xs">
            Body
          </TabsTrigger>
          <TabsTrigger value="headers" className="text-xs">
            Headers ({result.headers.length})
          </TabsTrigger>
          {cookies.length > 0 && (
            <TabsTrigger value="cookies" className="text-xs">
              Cookies ({cookies.length})
            </TabsTrigger>
          )}
          <TabsTrigger value="request" className="text-xs">
            Request
          </TabsTrigger>
        </TabsList>
      </div>
      {(opaque || result.redirected || result.truncated) && (
        <div className="space-y-1 border-b px-3 py-2 text-xs">
          {opaque && (
            <p className="text-amber-700 dark:text-amber-400">
              The server responded with a redirect. With manual redirect handling, browsers hide its
              status, headers and body.
            </p>
          )}
          {result.redirected && (
            <p className="text-muted-foreground">
              Followed redirect(s). Final URL:{" "}
              <span className="font-mono break-all">
                {maskSecrets(result.finalUrl, response.sent.secretValues)}
              </span>
            </p>
          )}
          {result.truncated && (
            <p className="text-amber-700 dark:text-amber-400">
              Response body truncated: only the first {formatBytes(result.bodyBytes.byteLength)} of{" "}
              {formatBytes(result.bodySize)} were kept (see Settings → maximum response size).
            </p>
          )}
        </div>
      )}
      <TabsContent value="body" className="min-h-0">
        {parsed && <BodyView parsed={parsed} bytes={result.bodyBytes} />}
      </TabsContent>
      <TabsContent value="headers" className="min-h-0 overflow-auto p-3">
        <HeaderTable
          rows={result.headers.map((h) => ({ name: h.name, value: h.value }))}
          label="Response headers"
        />
        <p className="text-muted-foreground mt-3 text-xs">
          Browsers only expose CORS-safelisted response headers and those listed in{" "}
          <code>Access-Control-Expose-Headers</code>. <code>Set-Cookie</code> is never visible to
          JavaScript, so a Cookies tab only appears when the browser exposes cookie data.
        </p>
      </TabsContent>
      {cookies.length > 0 && (
        <TabsContent value="cookies" className="min-h-0 overflow-auto p-3">
          <HeaderTable
            rows={cookies.map((c) => ({
              name: c.name,
              value: `${c.value}${c.attributes ? `; ${c.attributes}` : ""}`,
            }))}
            label="Cookies"
          />
        </TabsContent>
      )}
      <TabsContent value="request" className="min-h-0 overflow-auto p-3">
        <p className="mb-2 font-mono text-xs break-all">
          <strong>{response.sent.method}</strong>{" "}
          {maskSecrets(response.sent.url, response.sent.secretValues)}
        </p>
        <HeaderTable
          rows={response.sent.headers.map((h) => ({
            name: h.name,
            value: h.secret ? maskValue(h.value) : h.value,
          }))}
          label="Request headers"
        />
      </TabsContent>
    </Tabs>
  );
}

function HeaderTable({
  rows,
  label,
}: {
  rows: Array<{ name: string; value: string }>;
  label: string;
}) {
  if (rows.length === 0) return <p className="text-muted-foreground text-sm">No headers.</p>;
  return (
    <table
      className="w-full table-fixed border-collapse text-left font-mono text-xs"
      aria-label={label}
    >
      <tbody>
        {rows.map((r, i) => (
          <tr key={`${r.name}-${i}`} className="border-b last:border-0">
            <th scope="row" className="w-2/5 py-1.5 pr-3 align-top font-semibold break-all">
              {r.name}
            </th>
            <td className="text-muted-foreground py-1.5 break-all">{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type View = "pretty" | "raw" | "preview";

function BodyView({ parsed, bytes }: { parsed: ParsedResponse; bytes: Uint8Array }) {
  const hasPretty = parsed.pretty !== null;
  const [view, setView] = useState<View>(
    parsed.kind === "image" ? "preview" : hasPretty ? "pretty" : "raw",
  );
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState(0);
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const decorations = useRef<string[]>([]);

  const shown = view === "pretty" && parsed.pretty !== null ? parsed.pretty : parsed.text;
  const matches = useMemo(() => findMatches(shown, query), [shown, query]);
  const activeIndex = matches.length ? Math.min(current, matches.length - 1) : 0;

  // Highlight matches in Monaco (pretty view).
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco || view !== "pretty") return;
    const model = editor.getModel();
    if (!model) return;
    const found = query ? model.findMatches(query, false, false, false, null, false, 1000) : [];
    decorations.current = editor.deltaDecorations(
      decorations.current,
      found.map((m) => ({ range: m.range, options: { inlineClassName: "monaco-search-hit" } })),
    );
    const target = found[activeIndex];
    if (target) {
      editor.setSelection(target.range);
      editor.revealRangeInCenterIfOutsideViewport(target.range);
    }
  }, [query, activeIndex, view, shown]);

  const step = (dir: 1 | -1) => {
    if (!matches.length) return;
    setCurrent((activeIndex + dir + matches.length) % matches.length);
  };

  const language =
    parsed.kind === "json"
      ? "json"
      : parsed.kind === "html"
        ? "html"
        : parsed.kind === "xml"
          ? "xml"
          : "plaintext";
  const canSearch = parsed.kind !== "image" && parsed.kind !== "binary" && parsed.kind !== "empty";

  const download = () => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const isHtml = parsed.kind === "html";
    downloadBlob(
      new Blob([copy.buffer], {
        type: isHtml ? "text/plain" : parsed.contentType || "application/octet-stream",
      }),
      `response.${fileExtensionFor(parsed.kind, parsed.contentType)}`,
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-1.5">
        <div
          className="bg-muted flex gap-0.5 rounded-md p-0.5"
          role="radiogroup"
          aria-label="Response view"
        >
          {(["pretty", "raw", "preview"] as const)
            .filter((v) =>
              v === "pretty" ? hasPretty : v === "preview" ? parsed.kind === "image" : true,
            )
            .map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "text-muted-foreground hover:text-foreground rounded px-2 py-0.5 text-xs font-medium capitalize",
                  view === v && "bg-background text-foreground shadow-sm",
                )}
              >
                {v}
              </button>
            ))}
        </div>
        <span className="text-muted-foreground text-xs uppercase">{parsed.kind}</span>
        {canSearch && (
          <div className="flex items-center gap-1">
            <div className="relative">
              <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCurrent(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") step(e.shiftKey ? -1 : 1);
                }}
                placeholder="Search response"
                aria-label="Search response body"
                className="h-7 w-44 pl-7 text-xs"
              />
            </div>
            {query && (
              <>
                <span
                  className="text-muted-foreground w-16 text-center text-xs tabular-nums"
                  data-testid="search-count"
                >
                  {matches.length
                    ? `${activeIndex + 1}/${matches.length}${matches.length >= 1000 ? "+" : ""}`
                    : "0 results"}
                </span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => step(-1)}
                  aria-label="Previous match"
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => step(1)}
                  aria-label="Next match"
                >
                  <ArrowDownIcon />
                </Button>
              </>
            )}
          </div>
        )}
        <div className="ml-auto flex gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Copy response body"
                disabled={!parsed.text}
                onClick={async () =>
                  (await copyToClipboard(shown))
                    ? toast.success("Response copied")
                    : toast.error("Could not copy")
                }
              >
                <CopyIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Copy</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Download response body"
                disabled={bytes.byteLength === 0}
                onClick={download}
              >
                <DownloadIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Download</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {parsed.jsonError && (
        <p
          className="border-b bg-amber-500/10 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-300"
          data-testid="json-response-error"
        >
          Response claims to be JSON but could not be parsed: {parsed.jsonError}
        </p>
      )}
      {parsed.kind === "html" && (
        <p className="text-muted-foreground border-b px-3 py-1.5 text-xs">
          HTML is shown as text and never rendered or executed.
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-hidden" data-testid="response-body">
        {parsed.kind === "empty" && (
          <p className="text-muted-foreground p-4 text-sm">The response has no body.</p>
        )}
        {parsed.kind === "binary" && (
          <div className="text-muted-foreground p-4 text-sm">
            Binary response ({parsed.contentType || "unknown type"}, {formatBytes(bytes.byteLength)}
            ). Use Download to save it.
          </div>
        )}
        {view === "preview" && parsed.kind === "image" && (
          <div className="flex h-full items-center justify-center overflow-auto bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px] p-4">
            {parsed.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- blob: URL preview of an API response
              <img
                src={parsed.imageUrl}
                alt="Response image preview"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                Image preview unavailable (response truncated).
              </p>
            )}
          </div>
        )}
        {view === "pretty" && parsed.pretty !== null && (
          <CodeEditor
            key={language}
            ariaLabel="Response body"
            language={language}
            value={parsed.pretty}
            readOnly
            className="h-full rounded-none border-0"
            onMount={(editor, monaco) => {
              editorRef.current = editor;
              monacoRef.current = monaco;
              decorations.current = [];
            }}
          />
        )}
        {view === "raw" && parsed.kind !== "binary" && parsed.kind !== "empty" && (
          <RawView text={parsed.text} matches={matches} active={activeIndex} />
        )}
      </div>
    </div>
  );
}

function RawView({
  text,
  matches,
  active,
}: {
  text: string;
  matches: Array<{ start: number; end: number }>;
  active: number;
}) {
  const limited = text.length > RAW_RENDER_LIMIT;
  const shown = limited ? text.slice(0, RAW_RENDER_LIMIT) : text;
  const activeRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "center" });
  }, [active, matches]);

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  matches
    .filter((m) => m.end <= shown.length)
    .forEach((m, i) => {
      if (m.start > cursor) parts.push(shown.slice(cursor, m.start));
      parts.push(
        <mark
          key={m.start}
          ref={i === active ? activeRef : undefined}
          className={cn("search-hit", i === active && "search-hit-active")}
        >
          {shown.slice(m.start, m.end)}
        </mark>,
      );
      cursor = m.end;
    });
  parts.push(shown.slice(cursor));

  return (
    <div className="h-full overflow-auto">
      {limited && (
        <p className="text-muted-foreground border-b px-3 py-1.5 text-xs">
          Showing the first 2 MB. Download the response to see everything.
        </p>
      )}
      {/* React escapes text content, so markup in responses is never interpreted. */}
      <pre
        className="p-3 font-mono text-xs leading-5 break-all whitespace-pre-wrap"
        data-testid="response-raw"
      >
        {parts}
      </pre>
    </div>
  );
}
