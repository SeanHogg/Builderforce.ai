/**
 * Read the workspace's committed directives — `.builderforce/hooks.json` and
 * `.builderforce/rules.md` — for a run.
 *
 * Every run reads them, so each file is cached by its (mtime, size) version token: an
 * unchanged file costs one `stat`, an edited one is re-read on the very next run. A
 * missing file is simply "none" — no hooks, no rules.
 */

import { STANDARDS_PATH } from "@builderforce/run-context";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { DIRECTIVES_DIR, HOOKS_FILE, RULES_FILE, commandsDigest, parseHooksFile, type WorkspaceHook } from "./hookConfig";
import { builderforceScopes, folderScope, type BuilderforceScope } from "../workspace/builderforceScopes";

export interface WorkspaceDirectives {
  hooks: WorkspaceHook[];
  /** Why entries of `hooks.json` were skipped; empty when the file is clean or absent. */
  problems: string[];
  /** The rules file's text, trimmed; '' when absent. */
  rules: string;
  /** Fingerprint of the commands the hooks would run ('' when none). */
  digest: string;
  /** The files that contributed, by scope (`rel` '' = the open folder) — so a problem can open the right one. */
  sources: DirectiveSource[];
}

export interface DirectiveSource {
  rel: string;
  /** Absolute path of a contributing `hooks.json` / `rules.md`. */
  file: string;
  /** This hooks file had entries skipped. */
  hasProblems: boolean;
}

export const NO_DIRECTIVES: WorkspaceDirectives = { hooks: [], problems: [], rules: "", digest: "", sources: [] };

interface Cached<T> {
  version: string;
  value: T;
}

const cache = new Map<string, Cached<unknown>>();

/** Read a file through its version token; `fallback` when it does not exist. */
async function readVersioned<T>(file: string, fallback: T, decode: (raw: string) => T): Promise<T> {
  const stat = await fs.stat(file).catch(() => null);
  if (!stat || !stat.isFile()) {
    cache.delete(file);
    return fallback;
  }
  const version = `${stat.mtimeMs}:${stat.size}`;
  const hit = cache.get(file) as Cached<T> | undefined;
  if (hit && hit.version === version) return hit.value;
  const raw = await fs.readFile(file, "utf8").catch(() => null);
  if (raw == null) return fallback;
  const value = decode(raw);
  cache.set(file, { version, value });
  return value;
}

/** Path of a directives file in a workspace. */
export function directivesPath(root: string, file: typeof HOOKS_FILE | typeof RULES_FILE): string {
  return path.join(root, DIRECTIVES_DIR, file);
}

interface ScopeDirectives {
  scope: BuilderforceScope;
  hooks: WorkspaceHook[];
  problems: string[];
  rules: string;
}

/** One scope's own `.builderforce/` files. */
async function readScope(scope: BuilderforceScope): Promise<ScopeDirectives> {
  const [parsed, rules] = await Promise.all([
    readVersioned(directivesPath(scope.root, HOOKS_FILE), { hooks: [], problems: [] }, parseHooksFile),
    readVersioned(directivesPath(scope.root, RULES_FILE), "", (raw) => raw.trim()),
  ]);
  return { scope, hooks: parsed.hooks, problems: parsed.problems, rules };
}

/** The sections of a container's rules: its own, then each checkout's under a heading naming where it applies. */
function aggregateRules(parts: readonly ScopeDirectives[]): string {
  return parts
    .filter((p) => p.rules)
    .map((p) =>
      p.scope.kind === "folder"
        ? `## Workspace rules\n\n${p.rules}`
        : `## Rules for ${p.scope.rel}/\n\nThese apply to files under \`${p.scope.rel}/\`.\n\n${p.rules}`)
    .join("\n\n");
}

/** A checkout's hook, told where it lives: it runs there, and its id is unique across scopes. */
function scopedHook(hook: WorkspaceHook, scope: BuilderforceScope): WorkspaceHook {
  return { ...hook, id: `${scope.rel}/${hook.id}`, cwd: scope.root, scope: scope.rel };
}

function aggregate(parts: readonly ScopeDirectives[]): WorkspaceDirectives {
  const hooks = parts.flatMap((p) => (p.scope.kind === "folder" ? p.hooks : p.hooks.map((h) => scopedHook(h, p.scope))));
  const problems = parts.flatMap((p) =>
    p.scope.kind === "folder" ? p.problems : p.problems.map((m) => `${p.scope.rel}/${DIRECTIVES_DIR}/${HOOKS_FILE}: ${m}`));
  const sources = parts.flatMap((p) => [
    ...(p.hooks.length > 0 || p.problems.length > 0
      ? [{ rel: p.scope.rel, file: directivesPath(p.scope.root, HOOKS_FILE), hasProblems: p.problems.length > 0 }]
      : []),
    ...(p.rules ? [{ rel: p.scope.rel, file: directivesPath(p.scope.root, RULES_FILE), hasProblems: false }] : []),
  ]);
  return { hooks, problems, rules: aggregateRules(parts), digest: commandsDigest(hooks), sources };
}

/**
 * The workspace's directives, or none when no folder is open. A repository reads its own
 * `.builderforce/`; a container (`builderforceScopes`) reads its own AND every checkout's.
 */
export async function loadWorkspaceDirectives(openRoot: string): Promise<WorkspaceDirectives> {
  if (!openRoot) return NO_DIRECTIVES;
  // The open folder is always first. Read it during discovery, retaining
  // deterministic folder-before-checkout ordering for rules and hook digests.
  const [folder, children] = await Promise.all([
    readScope(folderScope(openRoot)),
    builderforceScopes(openRoot).then(scopes => Promise.all(scopes.slice(1).map(readScope))),
  ]);
  const parts = [folder, ...children];
  if (parts.length === 1) {
    // Today's result, byte for byte: bare rules text, unprefixed problems, an unscoped digest.
    const only = parts[0]!;
    const base = aggregate(parts);
    return { ...base, rules: only.rules };
  }
  return aggregate(parts);
}

/** Forget every cached read — a test, or a workspace switch. */
export function resetWorkspaceDirectivesCache(): void {
  cache.clear();
}

/** Repository guidance is optional and must resolve inside the workspace. */
export async function readWorkspaceStandards(root: string): Promise<string | undefined> {
  if (!root) return undefined;
  try {
    const [workspace, file] = await Promise.all([fs.realpath(root), fs.realpath(path.resolve(root, STANDARDS_PATH))]);
    const relative = path.relative(workspace, file);
    if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) return undefined;
    return readVersioned(file, undefined, (raw) => raw);
  } catch {
    // error-logging: an absent or unreadable override uses the default rubric.
    return undefined;
  }
}
