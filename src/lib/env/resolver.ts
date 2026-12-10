import type { EnvVariable } from "@/lib/types";
import { createId } from "@/lib/utils";

/** Matches {{ name }} placeholders. Names: letters, digits, _ . - $ */
export const VARIABLE_PATTERN = /\{\{\s*([A-Za-z0-9_.$-]+)\s*\}\}/g;

export interface VariableContext {
  /** Enabled variables keyed by name. */
  values: Map<string, string>;
  /** Names of variables whose values are secret. */
  secretNames: Set<string>;
}

export interface ResolveResult {
  value: string;
  unresolved: string[];
  /** Secret values that were substituted into the output. */
  usedSecrets: string[];
}

const DYNAMIC_VARIABLES: Record<string, () => string> = {
  $timestamp: () => String(Math.floor(Date.now() / 1000)),
  $isoTimestamp: () => new Date().toISOString(),
  $guid: () => createId(),
  $randomInt: () => String(Math.floor(Math.random() * 1001)),
};

export const DYNAMIC_VARIABLE_NAMES = Object.keys(DYNAMIC_VARIABLES);

export function createVariableContext(variables: readonly EnvVariable[] = []): VariableContext {
  const values = new Map<string, string>();
  const secretNames = new Set<string>();
  for (const v of variables) {
    const key = v.key.trim();
    if (!v.enabled || !key) continue;
    values.set(key, v.value);
    if (v.secret) secretNames.add(key);
    else secretNames.delete(key);
  }
  return { values, secretNames };
}

/**
 * Replace {{variables}} in `input`. Values are substituted once (no recursive
 * expansion) to avoid surprising or infinite resolution chains.
 */
export function resolveVariables(input: string, ctx: VariableContext): ResolveResult {
  const unresolved: string[] = [];
  const usedSecrets: string[] = [];
  const value = input.replace(VARIABLE_PATTERN, (match, rawName: string) => {
    const name = rawName.trim();
    if (ctx.values.has(name)) {
      const resolved = ctx.values.get(name) ?? "";
      if (ctx.secretNames.has(name) && resolved) usedSecrets.push(resolved);
      return resolved;
    }
    const dynamic = DYNAMIC_VARIABLES[name];
    if (dynamic) return dynamic();
    unresolved.push(name);
    return match;
  });
  return { value, unresolved: [...new Set(unresolved)], usedSecrets };
}

export function findVariables(input: string): string[] {
  const names = new Set<string>();
  for (const m of input.matchAll(VARIABLE_PATTERN)) {
    if (m[1]) names.add(m[1].trim());
  }
  return [...names];
}

/** True when the string consists only of variable references and whitespace. */
export function isOnlyVariableReferences(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  return trimmed.replace(VARIABLE_PATTERN, "").trim() === "";
}

/**
 * Collects resolution results across many strings, aggregating unresolved
 * variable names and used secrets.
 */
export class Resolver {
  readonly unresolved = new Set<string>();
  readonly usedSecrets = new Set<string>();

  constructor(private readonly ctx: VariableContext) {}

  resolve(input: string): string {
    const result = resolveVariables(input, this.ctx);
    result.unresolved.forEach((u) => this.unresolved.add(u));
    result.usedSecrets.forEach((s) => this.usedSecrets.add(s));
    return result.value;
  }
}
