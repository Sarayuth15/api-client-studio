import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "API Testing Guide" };

const TOC = [
  ["basics", "HTTP basics"],
  ["first-request", "Your first request"],
  ["params-headers", "Parameters & headers"],
  ["bodies", "Request bodies"],
  ["auth", "Authentication"],
  ["environments", "Environments & variables"],
  ["responses", "Reading responses"],
  ["cors", "CORS & browser limitations"],
  ["collections", "Collections, import & export"],
  ["security", "Security checklist"],
] as const;

export default function LearnPage() {
  return (
    <main className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[14rem_1fr]">
      <nav aria-label="Guide sections" className="hidden lg:block">
        <div className="sticky top-20">
          <p className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
            On this page
          </p>
          <ul className="space-y-1.5 text-sm">
            {TOC.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="text-muted-foreground hover:text-foreground">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </nav>
      <article className="prose-doc max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight">API Testing Guide</h1>
        <p>
          A practical introduction to testing REST APIs with API Client Studio - from your first GET
          request to environments, authentication and the limits of browser-based clients.
        </p>

        <h2 id="basics">HTTP basics</h2>
        <p>
          An HTTP request has a <strong>method</strong>, a <strong>URL</strong>,{" "}
          <strong>headers</strong> and an optional <strong>body</strong>. The server answers with a{" "}
          <strong>status code</strong>, headers and a body.
        </p>
        <ul>
          <li>
            <code>GET</code> reads data, <code>POST</code> creates, <code>PUT</code> replaces,{" "}
            <code>PATCH</code> partially updates, <code>DELETE</code> removes.
          </li>
          <li>
            <code>HEAD</code> is a GET without a body (useful to check headers);{" "}
            <code>OPTIONS</code> asks which methods are allowed.
          </li>
          <li>
            Status codes: <code>2xx</code> success, <code>3xx</code> redirect, <code>4xx</code>{" "}
            client error (bad input, missing auth), <code>5xx</code> server error.
          </li>
        </ul>

        <h2 id="first-request">Your first request</h2>
        <ol>
          <li>
            Open the <Link href="/workspace">Workspace</Link>.
          </li>
          <li>
            Enter <code>https://jsonplaceholder.typicode.com/posts/1</code> and press{" "}
            <strong>Send</strong> (or <code>Ctrl/⌘ + Enter</code>).
          </li>
          <li>Inspect the status, time, size, body and headers in the response panel.</li>
          <li>
            Press <strong>Save</strong> (<code>Ctrl/⌘ + S</code>) to keep the request in a
            collection.
          </li>
        </ol>
        <p>
          The sample collections (JSONPlaceholder, DummyJSON, REST Countries) contain ready-made
          requests for every method. Public demo APIs may be rate limited or change, and their write
          operations are simulated.
        </p>

        <h2 id="params-headers">Parameters &amp; headers</h2>
        <p>
          The <strong>Params</strong> tab stays in sync with the URL. Keys may repeat (
          <code>?tag=a&amp;tag=b</code>), parameters can be disabled without deleting them, and
          values are percent-encoded when sent. The <strong>Final URL</strong> under the URL bar
          shows exactly what will be requested.
        </p>
        <p>
          In <strong>Headers</strong>, invalid names and values (for example line breaks that could
          inject headers) are rejected. Headers generated from the Authorization and Body tabs are
          listed separately, and headers managed by the browser (<code>Host</code>,{" "}
          <code>User-Agent</code>, <code>Origin</code>, <code>Content-Length</code>…) cannot be
          changed from JavaScript.
        </p>

        <h2 id="bodies">Request bodies</h2>
        <ul>
          <li>
            <strong>JSON</strong> - Monaco editor with syntax highlighting, validation and
            formatting. <code>Content-Type: application/json</code> is added automatically unless
            you set your own.
          </li>
          <li>
            <strong>Text</strong> - sent as <code>text/plain</code>.
          </li>
          <li>
            <strong>Form URL Encoded</strong> - key/value pairs encoded as{" "}
            <code>application/x-www-form-urlencoded</code>.
          </li>
          <li>
            <strong>Multipart Form</strong> - text fields and file uploads. The browser creates the{" "}
            <code>multipart/form-data</code> boundary itself, so a manual Content-Type header is
            removed.
          </li>
        </ul>
        <p>Browsers do not allow a body on GET or HEAD requests.</p>

        <h2 id="auth">Authentication</h2>
        <ul>
          <li>
            <strong>Bearer token</strong> → <code>Authorization: Bearer &lt;token&gt;</code>
          </li>
          <li>
            <strong>Basic</strong> → <code>Authorization: Basic base64(username:password)</code>
          </li>
          <li>
            <strong>API key</strong> → a custom header (recommended) or query parameter.
          </li>
          <li>
            <strong>OAuth 2.0</strong> → paste an access token, or fetch one with the Client
            Credentials grant. Authorization Code/PKCE, Implicit and Password grants are not
            supported in this browser client.
          </li>
        </ul>
        <p>
          Credentials are masked and kept in memory. Saving a request stores the auth type but not
          the secret, unless you allow secret storage in <Link href="/settings">Settings</Link>.
          Prefer variables such as <code>{"{{token}}"}</code> marked as secret in an environment.
        </p>

        <h2 id="environments">Environments &amp; variables</h2>
        <p>
          Create environments such as Local, Development, Staging and Production on the{" "}
          <Link href="/environments">Environments</Link> page, then select one in the workspace.
          Variables are written as <code>{"{{baseUrl}}"}</code> and are resolved in URLs, params,
          headers, auth fields and bodies.
        </p>
        <pre>
          <code>{`{{baseUrl}}/users/{{userId}}
Authorization: Bearer {{token}}
{"owner": "{{userId}}"}`}</code>
        </pre>
        <p>
          Unresolved variables are highlighted as warnings. Built-in dynamic variables:{" "}
          <code>{"{{$timestamp}}"}</code>, <code>{"{{$isoTimestamp}}"}</code>,{" "}
          <code>{"{{$guid}}"}</code>, <code>{"{{$randomInt}}"}</code>.
        </p>

        <h2 id="responses">Reading responses</h2>
        <ul>
          <li>
            <strong>Pretty</strong> view formats JSON, XML and HTML; <strong>Raw</strong> shows the
            exact text. Invalid JSON is reported.
          </li>
          <li>HTML is always shown as text - it is never rendered or executed.</li>
          <li>Images (PNG, JPEG, GIF, WebP, SVG…) get a safe preview.</li>
          <li>
            Search, copy and download the body; the Request tab shows what was actually sent
            (secrets masked).
          </li>
          <li>
            Time is measured from sending until the full body is received; size is the decoded body
            size.
          </li>
        </ul>

        <h2 id="cors">CORS &amp; browser limitations</h2>
        <p>
          API Client Studio sends requests with the browser&apos;s <code>fetch()</code>. Browsers
          enforce the <strong>Same-Origin Policy</strong>: a page may only read a cross-origin
          response if the API returns <code>Access-Control-Allow-Origin</code> for the page&apos;s
          origin. Requests with custom headers or JSON bodies also trigger a <em>preflight</em>{" "}
          <code>OPTIONS</code> request that the API must answer.
        </p>
        <p>
          When CORS blocks a request, the browser reports only a generic network error - the app
          cannot tell CORS apart from DNS, TLS or connectivity failures.{" "}
          <strong>No browser-based client can bypass CORS</strong>, and API Client Studio
          deliberately does not use a proxy. Other limitations:
        </p>
        <ul>
          <li>
            Only CORS-safelisted or explicitly exposed response headers are visible;{" "}
            <code>Set-Cookie</code> is never visible.
          </li>
          <li>
            Forbidden request headers (<code>Host</code>, <code>Cookie</code>, <code>Origin</code>,{" "}
            <code>Referer</code>…) are controlled by the browser.
          </li>
          <li>
            With manual redirect handling the redirect response is opaque (status 0, no headers).
          </li>
          <li>
            An HTTPS page cannot call plain-HTTP APIs except <code>localhost</code> (mixed content).
          </li>
          <li>Measured timings include browser overhead such as CORS preflights.</li>
        </ul>
        <p>
          Workarounds: enable CORS on your own API for this origin, run the API locally with CORS
          allowed, or copy the generated cURL command from the Code tab.
        </p>

        <h2 id="collections">Collections, import &amp; export</h2>
        <p>
          Organize requests in collections and nested folders, then rename, duplicate, move or
          reorder them from the <strong>⋯</strong> menu. Import{" "}
          <strong>Postman Collection v2.1</strong> or <strong>API Client Studio JSON</strong> files
          on the <Link href="/collections">Collections</Link> page; unsupported Postman features
          (scripts, GraphQL bodies, example responses…) are listed after import. Exports exclude
          secrets unless you explicitly include them.
        </p>

        <h2 id="security">Security checklist</h2>
        <ul>
          <li>Use test credentials and short-lived tokens.</li>
          <li>
            Mark sensitive environment variables as <strong>secret</strong>.
          </li>
          <li>Keep secret storage disabled on shared computers.</li>
          <li>Review exported files before sharing them.</li>
          <li>
            Remember that data is stored per browser and is not synchronized - download a backup
            from Settings if needed.
          </li>
        </ul>
      </article>
    </main>
  );
}
