import Link from "next/link";
import {
  ArrowRightIcon,
  BracesIcon,
  Code2Icon,
  FolderTreeIcon,
  HistoryIcon,
  KeyRoundIcon,
  LayersIcon,
  ShieldCheckIcon,
  TimerIcon,
  UploadIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const FEATURES = [
  {
    icon: BracesIcon,
    title: "Request builder",
    text: "All common HTTP methods, query params, headers, JSON, text, URL-encoded and multipart bodies with validation.",
  },
  {
    icon: KeyRoundIcon,
    title: "Authentication",
    text: "Bearer, Basic, API key and OAuth 2.0 (token or Client Credentials) - masked and kept in memory by default.",
  },
  {
    icon: LayersIcon,
    title: "Environments",
    text: "{{baseUrl}}, {{token}} and friends resolved in URLs, headers, auth and bodies, with unresolved-variable warnings.",
  },
  {
    icon: FolderTreeIcon,
    title: "Collections",
    text: "Folders, renaming, duplication, reordering and search - stored locally with IndexedDB.",
  },
  {
    icon: HistoryIcon,
    title: "History",
    text: "Searchable, filterable request history that never stores credentials or response bodies.",
  },
  {
    icon: Code2Icon,
    title: "Code generation",
    text: "cURL, Fetch, Axios, Node.js, Python Requests and Java HttpClient snippets with secrets masked.",
  },
  {
    icon: UploadIcon,
    title: "Import & export",
    text: "Postman Collection v2.1 and native JSON with validation, clear errors and secrets excluded by default.",
  },
  {
    icon: TimerIcon,
    title: "Developer tools",
    text: "Timing, sizes, timeouts, cancellation, redirect control, response search, copy and download.",
  },
];

export default function LandingPage() {
  return (
    <main className="flex-1">
      <section className="relative overflow-hidden border-b">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_60%)]" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:py-24">
          <div className="flex flex-col justify-center">
            <p className="bg-background/70 text-muted-foreground mb-3 inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1 text-xs">
              <ShieldCheckIcon className="text-primary size-3.5" /> Runs entirely in your browser ·
              no account · no proxy
            </p>
            <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">
              Test REST APIs with a <span className="text-primary">professional</span>,
              privacy-first client.
            </h1>
            <p className="text-muted-foreground mt-4 max-w-xl text-lg">
              API Client Studio lets you build requests, inspect responses, organise collections and
              generate code - with your data stored locally and secrets kept out of storage by
              default.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/workspace">
                  Open workspace <ArrowRightIcon />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/learn">API testing guide</Link>
              </Button>
            </div>
          </div>
          <div
            className="bg-card rounded-xl border p-4 font-mono text-xs shadow-xl"
            aria-hidden="true"
          >
            <div className="bg-background mb-3 flex items-center gap-2 rounded-md border px-2 py-1.5">
              <span className="method-GET font-bold">GET</span>
              <span className="text-muted-foreground truncate">
                {"{{baseUrl}}"}/posts?userId={"{{userId}}"}
              </span>
              <span className="bg-primary text-primary-foreground ml-auto rounded px-2 py-0.5 font-sans text-[11px] font-medium">
                Send
              </span>
            </div>
            <div className="text-muted-foreground mb-2 flex gap-3 font-sans text-[11px]">
              <span className="rounded bg-emerald-500/15 px-1.5 font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                200 OK
              </span>
              <span>142 ms</span>
              <span>1.2 KB</span>
            </div>
            <pre className="bg-muted/60 overflow-hidden rounded-md p-3 leading-5">
              {`[
  {
    "userId": 1,
    "id": 1,
    "title": "sunt aut facere repellat",
    "body": "quia et suscipit..."
  },
  …
]`}
            </pre>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-2xl font-semibold tracking-tight">
          Everything you need to test an API
        </h2>
        <p className="text-muted-foreground mt-2">
          Inspired by tools like Postman and Hoppscotch, built as a standalone web app.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="bg-card rounded-xl border p-5">
              <Icon className="text-primary size-5" />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="text-muted-foreground mt-1 text-sm">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-muted/30 border-t">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-12 sm:px-6 md:grid-cols-3">
          <div>
            <h3 className="font-semibold">Browser-based, honestly</h3>
            <p className="text-muted-foreground mt-1 text-sm">
              Requests go straight from your browser to the API. APIs must allow cross-origin
              requests (CORS) - we never route traffic through a proxy.
            </p>
          </div>
          <div>
            <h3 className="font-semibold">Your data stays local</h3>
            <p className="text-muted-foreground mt-1 text-sm">
              Collections, environments and history live in this browser&apos;s IndexedDB. Nothing
              is uploaded or synced across devices.
            </p>
          </div>
          <div>
            <h3 className="font-semibold">Secrets stay secret</h3>
            <p className="text-muted-foreground mt-1 text-sm">
              Credentials are masked, kept in memory and excluded from saves, history, exports and
              code snippets unless you explicitly opt in.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t">
        <div className="text-muted-foreground mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs sm:px-6">
          <span>API Client Studio · MIT License</span>
          <span className="flex gap-4">
            <Link href="/learn" className="hover:text-foreground">
              Learn
            </Link>
            <Link href="/about" className="hover:text-foreground">
              About
            </Link>
            <Link href="/settings" className="hover:text-foreground">
              Privacy settings
            </Link>
          </span>
        </div>
      </footer>
    </main>
  );
}
