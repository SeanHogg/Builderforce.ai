/**
 * Which workspace files ONE finished tool call changed — the single reading the
 * code-change backstop (open a ticket on the first edit, remember the touched files)
 * takes, on every surface.
 *
 * The reading itself is run-guards' `changedFilesOfCall`, which covers four ways a call
 * changes code: a direct writer (`write_file` / `edit_file` / `delete_file`) naming its
 * file in the args `path`; a batched `edit_file({ edits: [...] })` naming one per entry;
 * a DELEGATION (`spawn_agent`, `wait_agents`, ...) reporting what its children wrote in
 * the result's `changedFiles` (the child's writes run in its own loop, so the parent's
 * dispatch never sees them as calls); and a `run_command` reporting the files it changed
 * in its result's `changedFiles`.
 *
 * A failed direct write changed nothing, so it yields nothing; a delegation or command is
 * read by what it REPORTS. Pure: no I/O.
 */

import { changedFilesOfCall, isScratchScriptPath } from '@builderforce/agent-tools/run-guards';
import { isFailedToolResult } from './brainTriage';
import { isCodeChangeTool } from './localWorkspaceTools';

/**
 * The files a finished call changed, or `null` when the call changes no code at all.
 * An empty array means "a code change happened, but no path could be read from it"
 * — still a code change for the backstop, just not one with a file to name.
 *
 * Which files a call changed is `changedFilesOfCall` (`@builderforce/agent-tools/run-guards`), the SAME
 * reading the run loop's code-health gate takes; this adds only what the backstop owns: this
 * surface's writers (the canvas build-file tools too), a failed write changing nothing, and
 * the throwaway-helper exemption.
 */
export function codeChangesOf(name: string, args: unknown, out: unknown): string[] | null {
  const files = changedFilesOfCall(name, args, out, isCodeChangeTool);
  if (isCodeChangeTool(name)) {
    if (isFailedToolResult(out)) return null;
    // A throwaway helper is not a change to the project (VS Code chat #275: a `_split.cjs`
    // helper opened "Code change (1 file)" before any real file changed).
    const real = files.filter((f) => !isScratchScriptPath(f));
    if (files.length > 0 && real.length === 0) return null;
    return real;
  }
  // A delegation or a command is read by what it REPORTS, not by whether it succeeded: a child that wrote two files and then
  // ran out of budget still moved the tree. The reading is empty for any other tool.
  const named = files.filter((f) => !isScratchScriptPath(f));
  return named.length ? named : null;
}
