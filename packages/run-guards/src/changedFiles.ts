/**
 * THE reading of "which files did this finished tool call change" — the one both the run loop's code-health gate
 * (`@builderforce/agent-run` `rememberChange`) and the code-change backstop (brain-embedded `codeChangesOf`) take.
 *
 * Four ways a call changes files, all read here and nowhere else:
 *  - a direct writer names its file in the args (`path`, `file_path` or `filePath`): `write_file`, `edit_file`, `delete_file`;
 *  - the batched `edit_file({ edits: [{ path, … }] })` names them per entry (a call with no top-level `path`);
 *  - a DELEGATION reports what its children changed in the result's `changedFiles` ({@link delegatedChangedPathsOf});
 *  - a `run_command` reports the files it changed in the result's `changedFiles` ({@link commandChangedPathsOf}).
 *
 * Pure. Whether the call SUCCEEDED is the caller's judgement: a failed direct write changes nothing, a failed delegation
 * that had already written did change the tree, so the caller decides which to ask. Throwaway helper scripts are not
 * filtered here either (`isScratchScriptPath` is the caller's call).
 */

import { WORKSPACE_CODE_WRITE_TOOLS } from "@builderforce/agent-tools";
import { callWriteEntriesOf } from "@builderforce/code/parse";
import { commandChangedPathsOf, delegatedChangedPathsOf } from "./delegatedChanges.js";

/** The direct writers every host shares. A host with more (the Studio's canvas build-file tools) passes its own predicate. */
export const DIRECT_WRITE_TOOLS: ReadonlySet<string> = new Set<string>(WORKSPACE_CODE_WRITE_TOOLS);

/** Whether `tool` is one of {@link DIRECT_WRITE_TOOLS}. */
export function isDirectWriteTool(tool: string): boolean {
  return DIRECT_WRITE_TOOLS.has(tool);
}

/**
 * Every path a direct writer's args NAME, whatever the body (a delete has none): the call's own path and each `edits[]`
 * entry's, deduplicated, in call order. Empty for a call that names none.
 */
export function namedWritePathsOf(args: unknown): string[] {
  return [...new Set(callWriteEntriesOf(args).map((e) => e.path).filter((p): p is string => p !== null))];
}

/**
 * The files one finished call changed, deduplicated, in the order they are read: the paths a direct writer names,
 * then the files a delegation or a `run_command` reports. `isWriter` names the direct writers (default
 * {@link isDirectWriteTool}); a non-writer's args are never read for paths.
 */
export function changedFilesOfCall(
  tool: string, args: unknown, result: unknown, isWriter: (tool: string) => boolean = isDirectWriteTool,
): string[] {
  const named = isWriter(tool) ? namedWritePathsOf(args) : [];
  return [...new Set([...named, ...delegatedChangedPathsOf(tool, result), ...commandChangedPathsOf(tool, result)])];
}
