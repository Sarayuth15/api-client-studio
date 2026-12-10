import { serializeUrlEncoded } from "@/lib/request/body";
import { encodeQueryComponent } from "@/lib/request/url";
import type { PreparedBody, PreparedHeader, PreparedRequest } from "@/lib/types";
import { maskSecrets } from "@/lib/utils";

export const CODEGEN_TARGETS = [
  { id: "curl", label: "cURL", language: "shell" },
  { id: "fetch", label: "JavaScript Fetch", language: "javascript" },
  { id: "axios", label: "Axios", language: "javascript" },
  { id: "node", label: "Node.js", language: "javascript" },
  { id: "python", label: "Python Requests", language: "python" },
  { id: "java", label: "Java HttpClient", language: "java" },
] as const;

export type CodegenTarget = (typeof CODEGEN_TARGETS)[number]["id"];

export interface CodegenOptions {
  /** Replace secret values with a placeholder (default true). */
  maskSecrets?: boolean;
}

export const SECRET_PLACEHOLDER = "<redacted>";

/** View of a prepared request with masking applied, used by every generator. */
interface CodegenModel {
  method: string;
  url: string;
  headers: Array<{ name: string; value: string }>;
  body: PreparedBody;
  timeoutMs: number;
  followRedirects: boolean;
}

function buildModel(req: PreparedRequest, options: CodegenOptions): CodegenModel {
  const shouldMask = options.maskSecrets ?? true;
  const secrets = req.secretValues.flatMap((s) => [s, encodeQueryComponent(s)]);
  const m = (value: string) =>
    shouldMask ? maskSecrets(value, secrets, SECRET_PLACEHOLDER) : value;
  const maskHeader = (h: PreparedHeader) => ({
    name: h.name,
    value:
      shouldMask && h.secret && h.value && m(h.value) === h.value ? SECRET_PLACEHOLDER : m(h.value),
  });

  let body: PreparedBody = req.body;
  if (body.kind === "text") body = { ...body, text: m(body.text) };
  else if (body.kind === "urlencoded")
    body = {
      kind: "urlencoded",
      fields: body.fields.map((f) => ({ key: f.key, value: m(f.value) })),
    };
  else if (body.kind === "multipart") {
    body = {
      kind: "multipart",
      fields: body.fields.map((f) => (f.type === "text" ? { ...f, value: m(f.value) } : f)),
    };
  }

  return {
    method: req.method,
    url: shouldMask
      ? maskSecrets(req.url, secrets, encodeURIComponent(SECRET_PLACEHOLDER))
      : req.url,
    headers: req.headers.map(maskHeader),
    body,
    timeoutMs: req.settings.timeoutMs,
    followRedirects: req.settings.redirect === "follow",
  };
}

/* --------------------------------- Helpers -------------------------------- */

const shellQuote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;
const str = (value: string) => JSON.stringify(value);

function prettyJsonOrNull(text: string): string | null {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
}

function indent(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line, i) => (i === 0 ? line : pad + line))
    .join("\n");
}

function isJsonBody(model: CodegenModel): boolean {
  if (model.body.kind !== "text") return false;
  const ct = model.headers.find((h) => h.name.toLowerCase() === "content-type")?.value ?? "";
  return /json/i.test(ct) && prettyJsonOrNull(model.body.text) !== null;
}

function jsObject(entries: Array<{ name: string; value: string }>, spaces: number): string {
  if (entries.length === 0) return "{}";
  const pad = " ".repeat(spaces + 2);
  return `{\n${entries.map((e) => `${pad}${str(e.name)}: ${str(e.value)}`).join(",\n")}\n${" ".repeat(spaces)}}`;
}

/* --------------------------------- cURL ----------------------------------- */

function curl(model: CodegenModel): string {
  const lines: string[] = [];
  if (model.method === "HEAD") lines.push("curl --head");
  else lines.push(`curl --request ${model.method}`);
  lines.push(`  --url ${shellQuote(model.url)}`);
  if (model.followRedirects) lines.push("  --location");
  if (model.timeoutMs > 0)
    lines.push(`  --max-time ${Math.max(1, Math.ceil(model.timeoutMs / 1000))}`);
  for (const h of model.headers) lines.push(`  --header ${shellQuote(`${h.name}: ${h.value}`)}`);
  const b = model.body;
  if (b.kind === "text") lines.push(`  --data-raw ${shellQuote(b.text)}`);
  else if (b.kind === "urlencoded")
    lines.push(`  --data ${shellQuote(serializeUrlEncoded(b.fields))}`);
  else if (b.kind === "multipart") {
    for (const f of b.fields) {
      lines.push(
        f.type === "text"
          ? `  --form ${shellQuote(`${f.key}=${f.value}`)}`
          : `  --form ${shellQuote(`${f.key}=@"${f.fileName.replace(/"/g, '\\"')}"`)}`,
      );
    }
  }
  return lines.join(" \\\n");
}

/* ---------------------------------- Fetch --------------------------------- */

function jsBodySetup(model: CodegenModel, formVar: string): { setup: string; expr: string | null } {
  const b = model.body;
  if (b.kind === "none") return { setup: "", expr: null };
  if (b.kind === "text") {
    if (isJsonBody(model))
      return { setup: "", expr: `JSON.stringify(${indent(prettyJsonOrNull(b.text)!, 2)})` };
    return { setup: "", expr: str(b.text) };
  }
  if (b.kind === "urlencoded") {
    const pairs = b.fields.map((f) => `  [${str(f.key)}, ${str(f.value)}]`).join(",\n");
    return { setup: `const body = new URLSearchParams([\n${pairs}\n]);\n\n`, expr: "body" };
  }
  const lines = [`const ${formVar} = new FormData();`];
  for (const f of b.fields) {
    if (f.type === "text") lines.push(`${formVar}.append(${str(f.key)}, ${str(f.value)});`);
    else
      lines.push(
        `${formVar}.append(${str(f.key)}, fileInput.files[0], ${str(f.fileName)}); // choose the file`,
      );
  }
  return { setup: `${lines.join("\n")}\n\n`, expr: formVar };
}

function fetchSnippet(model: CodegenModel): string {
  const { setup, expr } = jsBodySetup(model, "formData");
  const headers = model.headers;
  const opts: string[] = [`  method: ${str(model.method)}`];
  if (headers.length) opts.push(`  headers: ${jsObject(headers, 2)}`);
  if (expr) opts.push(`  body: ${expr}`);
  if (!model.followRedirects) opts.push(`  redirect: "manual"`);
  if (model.timeoutMs > 0) opts.push(`  signal: AbortSignal.timeout(${model.timeoutMs})`);
  const read =
    model.method === "HEAD" ? "" : "\nconst data = await response.text();\nconsole.log(data);";
  return `${setup}const response = await fetch(${str(model.url)}, {\n${opts.join(",\n")},\n});\n\nconsole.log(response.status, response.statusText);${read}`;
}

/* ---------------------------------- Axios --------------------------------- */

function axiosSnippet(model: CodegenModel): string {
  const { setup, expr } = jsBodySetup(model, "formData");
  const opts: string[] = [
    `  method: ${str(model.method.toLowerCase())}`,
    `  url: ${str(model.url)}`,
  ];
  if (model.headers.length) opts.push(`  headers: ${jsObject(model.headers, 2)}`);
  if (expr) {
    const data =
      isJsonBody(model) && model.body.kind === "text"
        ? indent(prettyJsonOrNull(model.body.text)!, 2)
        : expr;
    opts.push(`  data: ${data}`);
  }
  if (model.timeoutMs > 0) opts.push(`  timeout: ${model.timeoutMs}`);
  if (!model.followRedirects) opts.push(`  maxRedirects: 0`);
  return `import axios from "axios";\n\n${setup}const response = await axios.request({\n${opts.join(",\n")},\n});\n\nconsole.log(response.status, response.data);`;
}

/* --------------------------------- Node.js -------------------------------- */

function nodeSnippet(model: CodegenModel): string {
  const b = model.body;
  if (b.kind === "multipart") {
    const lines = [
      `// Node.js 20+ (native fetch, FormData and fs.openAsBlob)`,
      `import { openAsBlob } from "node:fs";`,
      ``,
      `const formData = new FormData();`,
    ];
    for (const f of b.fields) {
      if (f.type === "text") lines.push(`formData.append(${str(f.key)}, ${str(f.value)});`);
      else
        lines.push(
          `formData.append(${str(f.key)}, await openAsBlob(${str(f.fileName)}), ${str(f.fileName)});`,
        );
    }
    const opts = [`  method: ${str(model.method)}`];
    if (model.headers.length) opts.push(`  headers: ${jsObject(model.headers, 2)}`);
    opts.push("  body: formData");
    if (model.timeoutMs > 0) opts.push(`  signal: AbortSignal.timeout(${model.timeoutMs})`);
    lines.push(
      ``,
      `const response = await fetch(${str(model.url)}, {\n${opts.join(",\n")},\n});`,
      `console.log(response.status, await response.text());`,
    );
    return lines.join("\n");
  }
  const isHttps = model.url.startsWith("https:");
  const mod = isHttps ? "https" : "http";
  let bodyText: string | null = null;
  if (b.kind === "text") bodyText = b.text;
  else if (b.kind === "urlencoded") bodyText = serializeUrlEncoded(b.fields);
  const opts = [`  method: ${str(model.method)}`];
  if (model.headers.length) opts.push(`  headers: ${jsObject(model.headers, 2)}`);
  if (model.timeoutMs > 0) opts.push(`  timeout: ${model.timeoutMs}`);
  const lines = [`import ${mod} from "node:${mod}";`, ``];
  if (bodyText !== null) {
    const literal = isJsonBody(model)
      ? `JSON.stringify(${prettyJsonOrNull(bodyText)})`
      : str(bodyText);
    lines.push(`const body = ${literal};`, ``);
  }
  lines.push(
    `const req = ${mod}.request(${str(model.url)}, {\n${opts.join(",\n")},\n}, (res) => {`,
    `  let data = "";`,
    `  res.setEncoding("utf8");`,
    `  res.on("data", (chunk) => (data += chunk));`,
    `  res.on("end", () => {`,
    `    console.log(res.statusCode, res.statusMessage);`,
    `    console.log(data);`,
    `  });`,
    `});`,
    ``,
    `req.on("timeout", () => req.destroy(new Error("Request timed out")));`,
    `req.on("error", (error) => console.error(error));`,
  );
  if (bodyText !== null) lines.push(`req.write(body);`);
  lines.push(`req.end();`);
  return lines.join("\n");
}

/* --------------------------------- Python --------------------------------- */

function pyDict(entries: Array<{ name: string; value: string }>): string {
  if (!entries.length) return "{}";
  return `{\n${entries.map((e) => `    ${str(e.name)}: ${str(e.value)}`).join(",\n")}\n}`;
}

function pythonSnippet(model: CodegenModel): string {
  const b = model.body;
  const lines = ["import requests", "", `url = ${str(model.url)}`];
  const headers =
    b.kind === "multipart"
      ? model.headers.filter((h) => h.name.toLowerCase() !== "content-type")
      : model.headers;
  lines.push(`headers = ${pyDict(headers)}`);
  const args = ["url", "headers=headers"];
  if (b.kind === "text") {
    lines.push(`payload = ${str(b.text)}`);
    args.push('data=payload.encode("utf-8")');
  } else if (b.kind === "urlencoded") {
    lines.push(
      `payload = [\n${b.fields.map((f) => `    (${str(f.key)}, ${str(f.value)})`).join(",\n")}\n]`,
    );
    args.push("data=payload");
  } else if (b.kind === "multipart") {
    const texts = b.fields.filter((f) => f.type === "text");
    const files = b.fields.filter((f) => f.type === "file");
    lines.push(
      `data = [\n${texts.map((f) => `    (${str(f.key)}, ${str(f.type === "text" ? f.value : "")})`).join(",\n")}\n]`,
    );
    lines.push(
      `files = [\n${files.map((f) => `    (${str(f.key)}, (${str(f.type === "file" ? f.fileName : "")}, open(${str(f.type === "file" ? f.fileName : "")}, "rb")))`).join(",\n")}\n]`,
    );
    args.push("data=data", "files=files");
  }
  if (model.timeoutMs > 0) args.push(`timeout=${model.timeoutMs / 1000}`);
  args.push(`allow_redirects=${model.followRedirects ? "True" : "False"}`);
  lines.push(
    "",
    `response = requests.request(${str(model.method)}, ${args.join(", ")})`,
    "",
    "print(response.status_code, response.reason)",
  );
  if (model.method !== "HEAD") lines.push("print(response.text)");
  return lines.join("\n");
}

/* ---------------------------------- Java ---------------------------------- */

const JAVA_RESTRICTED = new Set(["connection", "content-length", "expect", "host", "upgrade"]);

function javaSnippet(model: CodegenModel): string {
  const b = model.body;
  const headers = model.headers.filter(
    (h) =>
      !JAVA_RESTRICTED.has(h.name.toLowerCase()) &&
      !(b.kind === "multipart" && h.name.toLowerCase() === "content-type"),
  );
  const imports = [
    "import java.net.URI;",
    "import java.net.http.HttpClient;",
    "import java.net.http.HttpRequest;",
    "import java.net.http.HttpResponse;",
    "import java.time.Duration;",
  ];
  const body: string[] = [];
  let publisher = "HttpRequest.BodyPublishers.noBody()";
  let helpers = "";
  if (b.kind === "text") {
    publisher = `HttpRequest.BodyPublishers.ofString(${str(b.text)})`;
  } else if (b.kind === "urlencoded") {
    publisher = `HttpRequest.BodyPublishers.ofString(${str(serializeUrlEncoded(b.fields))})`;
  } else if (b.kind === "multipart") {
    imports.push(
      "import java.nio.charset.StandardCharsets;",
      "import java.nio.file.Files;",
      "import java.nio.file.Path;",
      "import java.util.ArrayList;",
      "import java.util.List;",
    );
    body.push(
      `        String boundary = "----ApiClientStudio" + System.currentTimeMillis();`,
      `        List<byte[]> parts = new ArrayList<>();`,
    );
    for (const f of b.fields) {
      if (f.type === "text")
        body.push(`        parts.add(textPart(boundary, ${str(f.key)}, ${str(f.value)}));`);
      else
        body.push(
          `        parts.add(fileHeader(boundary, ${str(f.key)}, ${str(f.fileName)}));`,
          `        parts.add(Files.readAllBytes(Path.of(${str(f.fileName)})));`,
          `        parts.add("\\r\\n".getBytes(StandardCharsets.UTF_8));`,
        );
    }
    body.push(
      `        parts.add(("--" + boundary + "--\\r\\n").getBytes(StandardCharsets.UTF_8));`,
      "",
    );
    publisher = "HttpRequest.BodyPublishers.ofByteArrays(parts)";
    helpers = `

    private static byte[] textPart(String boundary, String name, String value) {
        return ("--" + boundary + "\\r\\nContent-Disposition: form-data; name=\\"" + name + "\\"\\r\\n\\r\\n" + value + "\\r\\n")
                .getBytes(StandardCharsets.UTF_8);
    }

    private static byte[] fileHeader(String boundary, String name, String fileName) {
        return ("--" + boundary + "\\r\\nContent-Disposition: form-data; name=\\"" + name + "\\"; filename=\\"" + fileName
                + "\\"\\r\\nContent-Type: application/octet-stream\\r\\n\\r\\n").getBytes(StandardCharsets.UTF_8);
    }`;
  }
  const builder = [
    `        HttpRequest request = HttpRequest.newBuilder()`,
    `                .uri(URI.create(${str(model.url)}))`,
  ];
  if (model.timeoutMs > 0)
    builder.push(`                .timeout(Duration.ofMillis(${model.timeoutMs}))`);
  for (const h of headers) builder.push(`                .header(${str(h.name)}, ${str(h.value)})`);
  if (b.kind === "multipart")
    builder.push(
      `                .header("Content-Type", "multipart/form-data; boundary=" + boundary)`,
    );
  builder.push(
    `                .method(${str(model.method)}, ${publisher})`,
    `                .build();`,
  );

  return `${imports.join("\n")}

public class ApiRequestExample {
    public static void main(String[] args) throws Exception {
        HttpClient client = HttpClient.newBuilder()
                .followRedirects(${model.followRedirects ? "HttpClient.Redirect.NORMAL" : "HttpClient.Redirect.NEVER"})
                .build();

${body.join("\n")}${body.length ? "\n" : ""}${builder.join("\n")}

        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        System.out.println(response.statusCode());
        System.out.println(response.body());
    }${helpers}
}`;
}

/* --------------------------------- Public --------------------------------- */

export function generateCode(
  target: CodegenTarget,
  request: PreparedRequest,
  options: CodegenOptions = {},
): string {
  const model = buildModel(request, options);
  switch (target) {
    case "curl":
      return curl(model);
    case "fetch":
      return fetchSnippet(model);
    case "axios":
      return axiosSnippet(model);
    case "node":
      return nodeSnippet(model);
    case "python":
      return pythonSnippet(model);
    case "java":
      return javaSnippet(model);
  }
}
