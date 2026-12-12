/**
 * What `workspaceShell.ts` reads from and writes back to a run: the bounded tail of a command's output, and the save-back of
 * the files it changed. Split out so the shell file keeps to the run itself (mount, run, settle, report).
 */
import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
import type { ShellResult } from '@builderforce/agent-tools';
import { BROWSER_COMMAND_OUTPUT_CHARS as MAX_COMMAND_OUTPUT_CHARS } from '@builderforce/tool-output-policy';
import { validateFileContentForPath } from '@builderforce/ide-file-contract';
import { isGeneratedPath } from '@/lib/workspace/generatedPaths';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import { toolErrorMessage } from '@/lib/toolErrorMessage';

/** A file the command produced that is bigger than this is not source; it is not saved back. */
export const MAX_SAVED_FILE_CHARS = 1_000_000;

/** What one run reports beyond the shared {@link ShellResult}: the files it saved back. */
export interface WorkspaceShellResult extends ShellResult {
  /** Files the command created or changed, now saved to the workspace. */
  changedFiles?: string[];
  /** Files the command deleted, now removed from the workspace. */
  removedFiles?: string[];
  /** Files the command changed that were NOT saved, and why. */
  unsavedFiles?: Array<{ path: string; reason: string }>;
  /** Workspace files whose read failed, so the command ran without them. */
  unloadedFiles?: string[];
  timedOut?: boolean;
}

/** Collect a stream into a bounded tail buffer. Resolves when the stream closes. */
export function collectTail(output: ReadableStream<string>): { done: Promise<void>; text: () => { text: string; truncated: boolean } } {
  let buffer = '';
  let dropped = false;
  const reader = output.getReader();
  const done = (async () => {
    try {
      for (;;) {
        const { done: closed, value } = await reader.read();
        if (closed) return;
        buffer += value;
        // Trim in chunks rather than per write, so a chatty install is not O(n²).
        if (buffer.length > MAX_COMMAND_OUTPUT_CHARS * 2) {
          buffer = buffer.slice(-MAX_COMMAND_OUTPUT_CHARS);
          dropped = true;
        }
      }
    } catch (error) {
      // A killed process may error its stream; what arrived is still the answer, and the
      // tail says the stream ended early rather than passing a cut-off as complete.
      buffer += `\n[output stream ended early: ${toolErrorMessage(error, 'the stream errored')}]`;
    }
  })();
  return {
    done,
    text: () => {
      const truncated = dropped || buffer.length > MAX_COMMAND_OUTPUT_CHARS;
      return { text: buffer.slice(-MAX_COMMAND_OUTPUT_CHARS), truncated };
    },
  };
}

/** Why a file the command wrote is not saved back, or null when it should be. */
function unsavable(path: string, content: string | Uint8Array): string | null {
  if (typeof content !== 'string' || content.includes('\u0000')) return 'binary file';
  if (content.length > MAX_SAVED_FILE_CHARS) return 'larger than 1 MB';
  const valid = validateFileContentForPath(path, content);
  return valid.ok ? null : valid.reason;
}

/** Write what the command changed back to the store. */
export async function saveBack(
  runtime: PreviewRuntime,
  store: WorkspaceFileStore,
  mounted: Record<string, string>,
): Promise<Pick<WorkspaceShellResult, 'changedFiles' | 'removedFiles' | 'unsavedFiles'>> {
  const changedFiles: string[] = [];
  const removedFiles: string[] = [];
  const unsavedFiles: Array<{ path: string; reason: string }> = [];
  const present = new Set<string>();

  const snapshot = runtime.fs.list().flatMap((absolute) => {
    const path = absolute.replace(/^\/+/, '');
    return isGeneratedPath(path) ? [] : [[path, runtime.fs.readFile(absolute)] as const];
  });
  for (const [path, content] of snapshot) {
    present.add(path);
    if (content === undefined || content === mounted[path]) continue;
    const reason = unsavable(path, content);
    if (reason) {
      unsavedFiles.push({ path, reason });
      continue;
    }
    try {
      await store.write(path, content as string);
      mounted[path] = content as string;
      changedFiles.push(path);
    } catch (error) {
      unsavedFiles.push({ path, reason: toolErrorMessage(error, 'the save failed') });
    }
  }
  for (const path of Object.keys(mounted)) {
    if (present.has(path) || isGeneratedPath(path)) continue;
    try {
      await store.remove(path);
      delete mounted[path];
      removedFiles.push(path);
    } catch (error) {
      unsavedFiles.push({ path, reason: `deleted by the command, but ${toolErrorMessage(error, 'the delete failed')}` });
    }
  }
  return {
    ...(changedFiles.length ? { changedFiles } : {}),
    ...(removedFiles.length ? { removedFiles } : {}),
    ...(unsavedFiles.length ? { unsavedFiles } : {}),
  };
}
