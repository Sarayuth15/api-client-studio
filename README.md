# API Client Studio

A professional, privacy-first REST API testing tool that runs entirely in your browser. Inspired by Postman and Hoppscotch, built as a standalone Next.js application with local persistence in IndexedDB.

> **Browser-based client:** requests are sent directly from your browser with the Fetch API. There is **no proxy** and no server-side request forwarding, so APIs must allow cross-origin requests (CORS). See [Browser CORS limitations](#browser-cors-limitations).

---

## Features

| Area                 | What you get                                                                                                                                                                                                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Request builder**  | GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS · URL input with validation (http/https only) · Send / Cancel · multiple request tabs · Save, Save as, Clear, Duplicate · loading state · `Ctrl/⌘+Enter` to send, `Ctrl/⌘+S` to save                                                                  |
| **Query parameters** | Two-way sync with the URL · enable/disable · duplicate keys · strict percent-encoding · final URL preview                                                                                                                                                                                          |
| **Headers**          | Add/edit/enable/delete · common-header suggestions · RFC token validation and header-injection protection · forbidden-header warnings · generated (auth/body) and browser-managed headers shown separately · sensitive values masked · bulk edit                                                   |
| **Body**             | None, JSON, Text, Form URL Encoded, Multipart (with file upload) · Monaco Editor with highlighting, formatting and validation (variable-aware) · automatic `Content-Type` · no manual multipart boundary                                                                                           |
| **Authentication**   | No Auth, Bearer, Basic (UTF-8 safe), API Key (header or query), OAuth 2.0 (pasted token or Client Credentials) · live preview · masked inputs · kept in memory by default                                                                                                                          |
| **Response viewer**  | Status, status text, time (and TTFB), body/header/request size · Pretty / Raw views · JSON validation · HTML/XML shown as text (never rendered) · image preview · search with match navigation · copy · download · headers · sent request view · cookies tab only when the browser exposes cookies |
| **Collections**      | Create/rename/delete (with confirmation) · nested folders · add/rename/duplicate/move/reorder/delete requests · search · expand/collapse · IndexedDB storage                                                                                                                                       |
| **Environments**     | Local/Development/Staging/Production presets · `{{variables}}` in URLs, params, headers, auth and bodies · unresolved-variable warnings · secret variables (masked, memory-only by default) · dynamic `{{$timestamp}}`, `{{$isoTimestamp}}`, `{{$guid}}`, `{{$randomInt}}`                         |
| **History**          | Method, URL, timestamp, status, time · reopen · search · method filter · delete entry · clear · can be disabled · credentials and response bodies never stored                                                                                                                                     |
| **Code generator**   | cURL, JavaScript Fetch, Axios, Node.js, Python Requests, Java HttpClient · reflects method, URL, headers, auth and body · secrets masked by default · copy                                                                                                                                         |
| **Import / Export**  | Postman Collection v2.1 and API Client Studio JSON · Zod validation with clear errors · unsupported Postman features explained · secrets excluded by default                                                                                                                                       |
| **Developer tools**  | Response time, request/response size, cancellation, configurable timeout, redirect mode (follow/manual/error), credentials mode, max response size, final URL preview                                                                                                                              |
| **Data management**  | Full backup/restore, add sample data, delete all data, explicit consent dialog for storing secrets                                                                                                                                                                                                 |
| **UI**               | Responsive (desktop & mobile), light/dark theme, accessible components (Radix UI)                                                                                                                                                                                                                  |

## Technology stack

- **Next.js 16** (App Router, Turbopack) · **React 19** · **TypeScript 5.9** (strict, `noUncheckedIndexedAccess`)
- **Tailwind CSS 4** · **shadcn/ui**-style components on **Radix UI** · **Lucide React** icons
- **Monaco Editor** (self-hosted from `/public/monaco`, no CDN) via `@monaco-editor/react`
- **Zod** (schemas & import validation) · **Dexie.js** (IndexedDB) · **Zustand** (workspace tabs)
- **Vitest** + **React Testing Library** + `fake-indexeddb` · **Playwright** · **ESLint** · **Prettier**
- Package manager: **npm**

## Prerequisites

- Node.js **20.9 or newer** (Node 22 LTS recommended)
- npm 10+
- For E2E tests: a Chromium browser (`npx playwright install chromium`) or a local Google Chrome

No environment variables are required, so there is no `.env.example`.

## Installation

```bash
npm install
```

`npm install` runs `scripts/copy-monaco.mjs` (also run automatically before `dev` and `build`), which copies the Monaco Editor build into `public/monaco` so the editor is served from the same origin.

## Development commands

| Command                                   | Description                                                    |
| ----------------------------------------- | -------------------------------------------------------------- |
| `npm run dev`                             | Start the dev server at http://localhost:3000                  |
| `npm run lint`                            | ESLint (Next.js core-web-vitals + TypeScript rules)            |
| `npm run typecheck`                       | TypeScript type checking (`tsc --noEmit`)                      |
| `npm run format` / `npm run format:check` | Prettier write / check                                         |
| `npm test`                                | Vitest unit & component tests                                  |
| `npm run test:watch`                      | Vitest in watch mode                                           |
| `npm run test:e2e`                        | Playwright E2E tests (builds and starts the app automatically) |
| `npm run test:all`                        | lint → typecheck → unit tests → build → E2E                    |

## Production build

```bash
npm run build
npm run start   # serves the production build on http://localhost:3000
```

All routes are statically prerendered; there are no API routes and no server-side data access.

## Testing

### Unit and component tests (Vitest)

```bash
npm test
```

Covered: URL construction and validation, query parameter parsing/encoding/sync, header validation, body serialization (JSON, URL-encoded, multipart), environment variable resolution, authentication, request preparation, request execution (success, network/CORS error, timeout, cancellation, truncation), response parsing, code generation for all six targets (including secret masking), Postman/native import and export, IndexedDB repositories, history sanitization, backups, the v1 → v2 schema migration, and React components (key-value editor, secret input, badges).

### End-to-end tests (Playwright)

```bash
npx playwright install chromium   # first time only
npm run test:e2e
# or, using an installed Google Chrome instead of the Playwright Chromium:
PW_CHANNEL=chrome npm run test:e2e
```

All API traffic is mocked with `page.route()`, so the tests need no network access. Covered: navigation and all pages, GET and POST requests, response display, invalid URLs, cancellation, timeouts and network errors, saving a request, creating/deleting collections, creating environments and resolving variables, secret persistence rules, import/export, history (reopen, search, clear, disabled).

## Project structure

```
src/
  app/                      Routes (Server Components by default)
    page.tsx                /              Landing page
    workspace/              /workspace     Main API client
    collections/            /collections   Collection management, import/export
    history/                /history       Request history
    environments/           /environments  Environment management
    settings/               /settings      Preferences, privacy, backup
    learn/                  /learn         API testing guide
    about/                  /about         About
  components/
    ui/                     shadcn/ui-style primitives (Radix UI)
    workspace/              Request bar, panels, response viewer, runner hook
    collections/            Collection tree, import/export dialogs
    environments/ history/ settings/ layout/ shared/ editor/ providers/
  lib/
    types.ts                Zod schemas and TypeScript types
    request/                URL & params, headers, body, prepare (builder), execute (fetch)
    auth/                   Authentication service (incl. OAuth 2.0 client credentials)
    env/                    Environment variable resolver
    response/               Response parser
    codegen/                Code generation services
    import-export/          Postman v2.1 and native formats
    db/                     Dexie database, migrations, repositories, seed, backup
    secrets/                In-memory secret store and sanitizers
    utils.ts                Shared utilities
  store/                    Zustand workspace (tabs) store
  hooks/                    Live IndexedDB queries
  data/samples/             Sample collections (Postman v2.1 JSON)
tests/
  unit/                     Vitest + React Testing Library
  e2e/                      Playwright
scripts/copy-monaco.mjs     Copies Monaco into public/monaco
```

## Sample collections

Three collections are added automatically on first launch, together with a **Demo** environment (`baseUrl`, `userId`, secret `token`):

- `src/data/samples/jsonplaceholder.postman_collection.json` – posts CRUD, comments, users, todos, and a request using environment variables
- `src/data/samples/dummyjson.postman_collection.json` – products (CRUD, search), users, quotes, and an image response for the preview
- `src/data/samples/rest-countries.postman_collection.json` – countries by name, code, region and currency

They are standard Postman v2.1 files, so you can also import them manually. You can re-add them from **Settings → Add samples**.

> Public demo APIs may be rate limited, change behavior or be unavailable. Their write operations (POST/PUT/PATCH/DELETE) are **simulated** – they return realistic responses but nothing is stored.

## Deployment (Vercel)

1. Push the project to a Git repository (GitHub/GitLab/Bitbucket).
2. In Vercel, **Add New → Project** and import the repository. The **Next.js** preset is detected automatically.
3. Keep the defaults: install `npm install`, build `npm run build`, output managed by Next.js. No environment variables are needed.
4. Deploy. Every page is static; IndexedDB works in the visitor's browser after deployment.

Any Node.js host works too (`npm run build && npm run start`). Security headers, including a Content Security Policy, are configured in `next.config.ts`.

**Note:** collections, environments and history are stored in each user's own browser. They are **not** shared between users or synchronized across devices – use **Settings → Download backup / Restore backup** to move data.

## Import / export

- **Import** (Collections page or the sidebar upload button): choose or paste a **Postman Collection v2.1** or **API Client Studio** JSON file. Files are validated locally; invalid files show a specific error. After import, notes list anything that was skipped.
  - Options: _Create an environment from Postman collection variables_ (on) and _Import credentials found in the file_ (off).
  - Unsupported Postman features: pre-request/test scripts, saved example responses, GraphQL and binary bodies, form-data file contents, auth types other than Bearer/Basic/API Key/OAuth 2.0, and Collection v1/v2.0 formats. Folder- and collection-level auth is inherited by requests.
- **Export**: per collection from the `⋯` menu (always without secrets) or via **Export** on the Collections page (Postman v2.1 or API Client Studio JSON; _Include credentials_ is off by default and shows a warning when enabled). "All collections" exports use the API Client Studio format.
- **Backup**: Settings → Download backup exports everything (collections, environments, history, preferences) without secrets unless you tick _Include secrets_.

## Browser CORS limitations

API Client Studio uses the browser `fetch()` API, so the browser's security model applies:

- A cross-origin response can only be read if the API sends `Access-Control-Allow-Origin` for this site. Non-simple requests (e.g. JSON bodies, custom headers, `PUT`/`DELETE`) also need a successful `OPTIONS` preflight.
- When CORS blocks a request the browser exposes only a generic network error; the app cannot distinguish CORS from DNS, TLS, offline or mixed-content failures, and says so.
- **CORS cannot be bypassed from a browser.** This app intentionally provides no proxy or request-forwarding endpoint.
- Forbidden request headers (`Host`, `Cookie`, `Origin`, `Referer`, `Content-Length`, `Sec-*`, …) are controlled by the browser.
- Only CORS-safelisted and `Access-Control-Expose-Headers` response headers are visible; `Set-Cookie` is never visible (the Cookies tab appears only if cookie data is exposed).
- `redirect: manual` yields an opaque response (status 0, no headers); browsers do not expose intermediate redirect responses.
- An HTTPS deployment cannot call plain-HTTP APIs other than `localhost` (mixed content).
- Timings include browser overhead (e.g. preflight requests); sizes are decoded body sizes.

Workarounds: enable CORS on your API for the app's origin, run the API locally with CORS allowed, or copy the generated cURL command.

## Security and privacy notes

- Only `http:` and `https:` URLs are accepted; credentials embedded in URLs are rejected.
- API responses are never executed: HTML, XML and SVG are displayed as text (images via `<img>` with `blob:` URLs only). React escaping plus a strict CSP (`object-src 'none'`, `frame-src 'none'`, `frame-ancestors 'none'`) are applied.
- Credentials (bearer tokens, passwords, API keys, OAuth tokens/client secrets), sensitive header values and secret environment variables are **masked in the UI** and **kept in memory by default**.
- Saving a request or environment strips secrets unless you explicitly enable **Settings → Store credentials and secret variables** (consent dialog). `{{variable}}` references are not secrets and are kept.
- History never stores credentials, sensitive headers or response bodies; request bodies only if you enable it. Secret query values are masked in history URLs.
- Exports, backups and generated code exclude/mask secrets by default.
- Credentials are only sent to the request's target (and, for OAuth Client Credentials, to the token URL you configure). Nothing is logged and there is no analytics or telemetry in the app.
- No build-time environment variables are exposed; there are no hardcoded secrets.
- Open request tabs are kept in `sessionStorage` **without** secrets so they survive a reload of the same browser tab.

## Known limitations

- CORS restrictions apply to every request (see above).
- OAuth 2.0 supports pasted tokens and the Client Credentials grant only (no Authorization Code/PKCE, Implicit or Password grants, no automatic refresh).
- Multipart file contents are never persisted; re-select files after a reload or import.
- Secrets kept in memory are lost on a full page reload (by design) unless you consent to storing them.
- No pre-request/test scripts, GraphQL, WebSocket, gRPC or cookie jar.
- Responses larger than the configured maximum (default 20 MB) are truncated.
- Data is per browser profile and not synchronized.

## License

MIT
