/**
 * measureCodeSize.ts — the port-based core of `measure_code_size`: list the tracked files in a scope, read each measured
 * code file, summarize with `@builderforce/code/measure`. Hosts supply the {@link CodeSizePort} (the tool over a
 * `ToolContext`, the VS Code host over git + disk), so every surface counts the same way.
 */

import { isInSkippedDir } from '@builderforce/code/walk';
import { isMeasuredCodePath, summarizeCodeSize, type CodeSizeFile, type CodeSizeSummary } from '@builderforce/code/measure';
import { scopeArgError } from './scopeArg.js';

/** Files read per call unless the caller asks for more. */
export const DEFAULT_MEASURE_MAX_FILES = 5_000;
/** The most a caller may ask for. */
export const HARD_MEASURE_MAX_FILES = 50_000;
const READ_CONCURRENCY = 8;
const MAX_REPORTED_SKIPS = 20;

/** What a host gives the measurement. */
export interface CodeSizePort {
  /** Tracked paths under `scope` (`.` = everything), or null when they cannot be listed (not a repository). */
  listTracked(scope: string): Promise<string[] | null>;
  /** The file's text; a file that cannot be read returns `undefined` or throws (reported in `skipped`). */
  read(path: string): Promise<string | undefined>;
  /** The commit measured, when known. */
  head(): Promise<string | null>;
  signal?: AbortSignal;
}

export interface CodeSizeMeasurement {
  summary: CodeSizeSummary;
  commit: string | null;
  scope: string;
  /** True when more measured files exist than `maxFiles`; the summary then covers the first `maxFiles` (path order). */
  truncated: boolean;
  /** Files that could not be read (first {@link MAX_REPORTED_SKIPS}); not in the summary, never counted as empty. */
  skipped: Array<{ path: string; reason: string }>;
}

/** Measured code paths of a listing (the one ignore policy applied), in path order. */
export const measuredPathsOf = (listed: readonly string[]): string[] =>
  listed.filter((p) => p !== '' && isMeasuredCodePath(p) && !isInSkippedDir(p)).sort();

async function readAll(port: CodeSizePort, paths: readonly string[]): Promise<{ files: CodeSizeFile[]; skipped: CodeSizeMeasurement['skipped'] }> {
  const files: CodeSizeFile[] = [];
  const skipped: CodeSizeMeasurement['skipped'] = [];
  const skip = (path: string, reason: string): void => { if (skipped.length < MAX_REPORTED_SKIPS) skipped.push({ path, reason }); };
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let i = next++; i < paths.length; i = next++) {
      if (port.signal?.aborted) return;
      const path = paths[i]!;
      try {
        const text = await port.read(path);
        if (typeof text === 'string') files.push({ path, text });
        else skip(path, 'unreadable');
      } catch (error) {
        skip(path, String(error));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(READ_CONCURRENCY, paths.length) }, worker));
  return { files, skipped };
}

export async function measureCodeSize(
  port: CodeSizePort,
  opts: { scope?: string; maxFiles?: number; topN?: number } = {},
): Promise<CodeSizeMeasurement | { error: string }> {
  const scope = opts.scope ?? '.';
  const bad = scopeArgError(scope);
  if (bad) return { error: bad };
  const listed = await port.listTracked(scope);
  if (listed === null) return { error: 'could not list tracked files (not a git repository?)' };
  const paths = measuredPathsOf(listed);
  const maxFiles = Math.min(HARD_MEASURE_MAX_FILES, Math.max(1, opts.maxFiles ?? DEFAULT_MEASURE_MAX_FILES));
  const { files, skipped } = await readAll(port, paths.slice(0, maxFiles));
  return {
    summary: summarizeCodeSize(files, opts.topN === undefined ? {} : { topN: opts.topN }),
    commit: await port.head(),
    scope,
    truncated: paths.length > maxFiles,
    skipped,
  };
}
