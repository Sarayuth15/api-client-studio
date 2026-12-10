import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "About" };

const STACK = [
  "Next.js (App Router)",
  "TypeScript (strict)",
  "Tailwind CSS",
  "shadcn/ui + Radix UI",
  "Lucide icons",
  "Monaco Editor (self-hosted)",
  "Zod",
  "Dexie.js (IndexedDB)",
  "Zustand",
  "Vitest + React Testing Library",
  "Playwright",
];

export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <article className="prose-doc">
        <h1 className="text-3xl font-bold tracking-tight">About API Client Studio</h1>
        <p>
          API Client Studio is a standalone, browser-based REST API testing tool inspired by Postman
          and Hoppscotch. It is designed for developers who want a fast, professional client without
          accounts, cloud sync or a server that sees their traffic.
        </p>

        <h2>How it works</h2>
        <ul>
          <li>
            <strong>No backend.</strong> The app is a static Next.js site. Requests are sent
            directly from your browser to the API using <code>fetch()</code>.
          </li>
          <li>
            <strong>No proxy.</strong> We intentionally do not forward requests through a server, so
            APIs must allow CORS. This keeps your traffic private and avoids running an open proxy.
          </li>
          <li>
            <strong>Local storage.</strong> Collections, folders, requests, environments, history
            and preferences are stored in IndexedDB (via Dexie.js) in the current browser profile
            only. They are not synchronised across devices - use backups to move data.
          </li>
          <li>
            <strong>Secrets out of storage by default.</strong> Credentials and secret variables
            stay in memory unless you explicitly consent to storing them. They are excluded from
            history, exports, backups and code snippets by default.
          </li>
          <li>
            <strong>Safe responses.</strong> HTML and scripts returned by APIs are displayed as text
            and never executed. A strict Content Security Policy is applied.
          </li>
        </ul>

        <h2>Technology</h2>
        <ul>
          {STACK.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>

        <h2>Known limitations</h2>
        <ul>
          <li>APIs without CORS support cannot be called from the browser.</li>
          <li>
            Browsers hide forbidden request headers, <code>Set-Cookie</code> and non-exposed
            response headers.
          </li>
          <li>OAuth 2.0 supports pasted tokens and the Client Credentials grant only.</li>
          <li>Multipart file contents are not saved; files must be re-selected after a reload.</li>
          <li>No pre-request or test scripts, GraphQL, WebSocket or gRPC support.</li>
        </ul>
        <p>
          Read the <Link href="/learn">API Testing Guide</Link> for details, or jump straight into
          the <Link href="/workspace">Workspace</Link>.
        </p>
        <p className="text-xs">Version 1.0.0 · MIT License</p>
      </article>
    </main>
  );
}
