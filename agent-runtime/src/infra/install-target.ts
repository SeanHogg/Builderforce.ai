import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG_DIR, resolveUserPath } from "../utils.js";
import { resolveSafeInstallDir } from "./install-safe-path.js";

export type InstallKind = "hook" | "plugin";

/** Folder under the config dir that holds installs of each kind. */
const DEFAULT_BASE_DIR_NAME: Record<InstallKind, string> = {
  hook: "hooks",
  plugin: "extensions",
};

/** Returns the reason `id` cannot name an install, or null when it can. */
export function validateInstallName(kind: InstallKind, id: string): string | null {
  if (!id) {
    return `invalid ${kind} name: missing`;
  }
  if (id === "." || id === "..") {
    return `invalid ${kind} name: reserved path segment`;
  }
  if (id.includes("/") || id.includes("\\")) {
    return `invalid ${kind} name: path separators not allowed`;
  }
  return null;
}

/** The folder installs of `kind` go in: `baseDir` when given, else the config dir's own. */
export function resolveInstallBaseDir(kind: InstallKind, baseDir?: string): string {
  return baseDir ? resolveUserPath(baseDir) : path.join(CONFIG_DIR, DEFAULT_BASE_DIR_NAME[kind]);
}

function resolveContainedTarget(kind: InstallKind, id: string, baseDir: string) {
  return resolveSafeInstallDir({
    baseDir,
    id,
    invalidNameMessage: `invalid ${kind} name: path traversal detected`,
  });
}

/** Where an install named `id` lives. Throws when the name is invalid or escapes the base. */
export function resolveNamedInstallDir(kind: InstallKind, id: string, baseDir?: string): string {
  const nameError = validateInstallName(kind, id);
  if (nameError) {
    throw new Error(nameError);
  }
  const target = resolveContainedTarget(kind, id, resolveInstallBaseDir(kind, baseDir));
  if (!target.ok) {
    throw new Error(target.error);
  }
  return target.path;
}

/** Creates the base folder and returns the target folder for `id` (not created). */
export async function prepareInstallTargetDir(
  kind: InstallKind,
  id: string,
  baseDir?: string,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const resolvedBase = resolveInstallBaseDir(kind, baseDir);
  await fs.mkdir(resolvedBase, { recursive: true });
  return resolveContainedTarget(kind, id, resolvedBase);
}
