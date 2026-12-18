/**
 * The files a shell command changed, reported on its result as `changedFiles` (the one field `@builderforce/agent-run`
 * `rememberChange` reads from a `run_command` result), so a refactor script or a formatter that rewrote files still counts
 * as a change for the end-of-run code-health gate.
 *
 * No second differ: the working tree's dirty set is git's own (`parsePorcelain`, the reader the Changes pill uses) and a
 * file's state is the editor's change stamp (`stampOf`, the one the fix-turn stop compares). A file counts as changed when it
 * is dirty before or after the command and its stamp differs (a revert drops it from the dirty set, a rewrite keeps it).
 * Paths are relative to the run's root, POSIX. No `vscode` import.
 */

import { toPosixRel } from "@builderforce/agent-tools/node-path";
import { isReadOnlyShellCall } from "@builderforce/agent-tools";
import { hostLog } from "../host/hostLog";
import { runGitRaw } from "../git/gitCli";
import { parsePorcelain } from "../git/gitChangeModel";
import { messageOf } from "../shared/messageOf";
import { stampOf } from "../runDelta/fileStamp";

/** Dirty file (root-relative POSIX path) to its change stamp. */
export type DirtyStamps = ReadonlyMap<string, string>;

/** The dirty set of the checkout at `cwd` with each file's stamp; empty when git cannot answer (not a repository). */
export async function dirtyStamps(root: string, cwd: string): Promise<DirtyStamps> {
  const out = await runGitRaw(cwd, "status --porcelain --untracked-files=all");
  if (out === undefined) return new Map();
  const files = parsePorcelain(out, cwd).map((change) => toPosixRel(root, change.path));
  const stamps = new Map<string, string>();
  await Promise.all(files.map(async (file) => { stamps.set(file, await stampOf(root, [file])); }));
  return stamps;
}

/** The files whose stamp differs between the two snapshots (a file in only one of them has changed). Sorted. Pure. */
export function changedBetween(before: DirtyStamps, after: DirtyStamps): string[] {
  const changed: string[] = [];
  for (const file of new Set([...before.keys(), ...after.keys()])) {
    if (before.get(file) !== after.get(file)) changed.push(file);
  }
  return changed.sort();
}

/**
 * Run `command`, then report what it changed. A failed snapshot is REPORTED and the command's result stands unannotated: a
 * command never fails because its changes could not be read. A READ-ONLY command (`args` given, and
 * `isReadOnlyShellCall` says it cannot write) is not bracketed: two `git status` walks around it would only cost time.
 */
export async function withChangedFiles(root: string, cwd: string, command: () => Promise<string>, args?: unknown): Promise<string> {
  if (args !== undefined && isReadOnlyShellCall("run_command", args)) return command();
  const before = await dirtyStamps(root, cwd).catch((error: unknown) => (hostLog(`[run_command] changed files not read: ${messageOf(error)}`), undefined));
  const result = await command();
  if (!before) return result;
  try {
    const changed = changedBetween(before, await dirtyStamps(root, cwd));
    if (changed.length === 0) return result;
    const data: unknown = JSON.parse(result);
    if (!data || typeof data !== "object" || Array.isArray(data)) return result;
    return JSON.stringify({ ...(data as Record<string, unknown>), changedFiles: changed });
  } catch (error) {
    hostLog(`[run_command] changed files not read: ${messageOf(error)}`);
    return result;
  }
}
