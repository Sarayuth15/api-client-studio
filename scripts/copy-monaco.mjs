// Copies the self-hosted Monaco Editor build into /public so the editor is
// served from the same origin (no third-party CDN at runtime).
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "monaco-editor", "min", "vs");
const target = join(root, "public", "monaco", "vs");

if (!existsSync(source)) {
  console.warn("[copy-monaco] monaco-editor/min/vs not found - skipping.");
  process.exit(0);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(dirname(target), { recursive: true });
cpSync(source, target, { recursive: true });
process.stdout.write("[copy-monaco] Monaco copied to public/monaco/vs\n");
