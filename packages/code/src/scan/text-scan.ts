/**
 * text-scan.ts - the ONE runtime-neutral line scanner behind `search_code` for every host that
 * has no ripgrep: a breadth-first walk over a {@link WorkspaceFs}, smart case, regex with a
 * literal fallback, binary skip, per-file byte cap, bounded files and matches. Extracted from
 * `node-text-search.ts` `walkSearch` so the cloud, the browser canvas and the tests scan the
 * same way the editor does. The Node ripgrep backend imports the pattern helpers from here.
 */

import { READ_MAX_BYTES, SEARCH_MAX_MATCHES } from "@builderforce/tool-output-policy";
import { isIndexedDirName } from "../walk/skipDirs.js";
import { comparePaths } from "../walk/glob.js";

/** Why an operation on a workspace file failed. The ONE vocabulary every host's file tools share. */
export type FileErrorCode = "not_found" | "is_directory" | "outside_root" | "too_large" | "no_match" | "ambiguous" | "unsupported" | "invalid" | "io";

/** One directory entry. `path` is root-relative POSIX. */
export interface ScanEntry {
  path: string;
  kind: "file" | "dir";
  size?: number;
}

/** What a read found: nothing, a directory, or the (possibly byte-capped) text. */
export type ScanRead =
  | { status: "not_found" }
  | { status: "is_directory" }
  | { status: "ok"; content: string; truncated: boolean };

/** The read side of a workspace: all the scanner needs (a host's `WorkspaceFs` satisfies it structurally). */
export interface ScanFs {
  /** The immediate children of `dir` (one level; the scanner walks). A missing or unreadable `dir` throws. */
  list(dir: string, opts: { signal?: AbortSignal }): AsyncIterable<ScanEntry>;
  /** Read at most `maxBytes`; `truncated` says more remains. */
  read(path: string, opts: { maxBytes: number }): Promise<ScanRead>;
}

/** Both listing and search spend their caps in this order. A failed listing
 * contributes no partial children, even when the host streamed some first. */
export async function listScanDirectory(fs: ScanFs, dir: string, signal?: AbortSignal) {
  const entries: ScanEntry[] = [];
  try {
    for await (const entry of fs.list(dir, signal ? { signal } : {})) entries.push(entry);
    entries.sort((a, b) => comparePaths(a.path, b.path));
    return { entries };
  } catch (error) {
    return { error };
  }
}

/** What a search answered. */
export interface ScanResult {
  ok: boolean;
  query?: string;
  total?: number;
  truncated?: boolean;
  matches?: Array<{ path: string } & Record<string, unknown>>;
  error?: string;
  code?: FileErrorCode;
}

/** Files a scan reads before it stops and reports `truncated` (never "absent"). */
export const SCAN_MAX_FILES = 4_000;
/** Largest file a scan reads; a bigger one is skipped, like the node searcher. */
export const SCAN_MAX_FILE_BYTES = READ_MAX_BYTES;
/** Characters of a matching line kept - enough to read, not enough to flood the window. */
export const MATCH_TEXT_MAX = 200;

/** One hit. Remote code search has no exact line, so `line` is optional (a documented weaker contract). */
export interface SearchMatch {
  path: string;
  line?: number;
  text: string;
  /** The shared `RepoSearchResult.matches` element is an open record; stay assignable to it. */
  [extra: string]: unknown;
}

/** True when `query` is a valid JS regular expression. */
export function isValidRegex(query: string): boolean {
  try {
    new RegExp(query, "i");
    return true;
  } catch {
    return false;
  }
}

/**
 * The pattern `search_code` scans with: the query as a regex when it is one, else the same text
 * escaped and matched literally (a model searching `foo(bar` must not get "invalid regex").
 * Case-insensitive unless `caseSensitive`.
 */
export function compileSearchPattern(query: string, caseSensitive = false): RegExp {
  const flags = caseSensitive ? "" : "i";
  return isValidRegex(query) ? new RegExp(query, flags) : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags);
}

/** Smart case, ripgrep's rule: an upper-case letter makes the query case-SENSITIVE. A regex escape (`\W`) is syntax, not a letter. */
export function smartCaseSensitive(query: string): boolean {
  return /[A-Z]/.test(query.replace(/\\./g, ""));
}

/** One literal hit: 1-based line and column, and the whole line it sits on. */
export interface LiteralMatch {
  line: number;
  column: number;
  lineText: string;
}

export interface LiteralMatchOptions {
  /** Stop after this many hits (default: unbounded). */
  limit?: number;
  /** Report every occurrence on a line (default) or only the first. */
  everyOccurrence?: boolean;
}

/**
 * The literal, case-insensitive, column-reporting line matcher a panel search uses (find a name
 * or string, jump to line and column): `query` is plain text, never a regex. Lines split on
 * `\n` or `\r\n`. An empty query matches nothing.
 */
export function findLiteralMatches(text: string, query: string, opts: LiteralMatchOptions = {}): LiteralMatch[] {
  const needle = query.toLowerCase();
  const limit = opts.limit ?? Number.POSITIVE_INFINITY;
  const every = opts.everyOccurrence ?? true;
  const out: LiteralMatch[] = [];
  if (!needle) return out;
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length && out.length < limit; index += 1) {
    const lineText = lines[index] ?? "";
    const haystack = lineText.toLowerCase();
    let from = 0;
    while (out.length < limit) {
      const at = haystack.indexOf(needle, from);
      if (at < 0) break;
      out.push({ line: index + 1, column: at + 1, lineText });
      if (!every) break;
      from = at + needle.length;
    }
  }
  return out;
}

/** Sort by path then line so a result set reads like a file, whichever backend produced it. */
export function orderMatches<T extends { path: string; line?: number }>(matches: readonly T[]): T[] {
  return [...matches].sort((a, b) => comparePaths(a.path, b.path) || (a.line ?? 0) - (b.line ?? 0));
}

/** One result contract for native, remote and in-memory search. */
export function searchResult(query: string, hits: readonly SearchMatch[], truncated: boolean, limit = SEARCH_MAX_MATCHES): ScanResult {
  const matches = orderMatches(hits);
  if (matches.length > limit) matches.length = limit;
  return { ok: true, query, total: matches.length, truncated: truncated || hits.length > limit, matches };
}

export interface ScanOptions {
  signal?: AbortSignal;
  /** An explicit case preference overrides smart case. */
  caseSensitive?: boolean;
  /** Which directory names the walk enters. Default: `isIndexedDirName` (the search policy). */
  dirFilter?: (name: string) => boolean;
  /** Override {@link SCAN_MAX_FILES}. */
  maxFiles?: number;
  /** Override {@link SCAN_MAX_FILE_BYTES}. */
  maxFileBytes?: number;
  /** Override {@link SEARCH_MAX_MATCHES} (a host with its own panel cap). */
  maxMatches?: number;
  /** True skips a file before it is read or counted against `maxFiles` (a host's binary-extension rule). */
  skipFile?: (path: string, size: number | undefined) => boolean;
  /** Replaces the built-in per-line matcher: given a line's full text, returns that line's hits (a panel wants columns and every occurrence). */
  lineMatcher?: (path: string, text: string, line: number, remaining: number) => SearchMatch[];
  /** Files read in parallel (a remote store where each read is a round trip). Default 1: sequential. Results keep file order. */
  concurrency?: number;
}

/** The matching lines of one file's text. */
function scanText(rel: string, content: string, re: RegExp, limit: number, lineMatcher?: ScanOptions["lineMatcher"]): SearchMatch[] {
  const out: SearchMatch[] = [];
  // A literal missing from the entire file cannot occur on any line. Anchors,
  // lookarounds and custom matchers must still see individual lines.
  if (!lineMatcher && /^[\w /:-]+$/.test(re.source) && !re.test(content)) return out;
  let start = 0;
  for (let line = 1; out.length < limit; line++) {
    const end = content.indexOf("\n", start);
    const lineText = end < 0 ? content.slice(start) : content.slice(start, end);
    if (lineMatcher) {
      for (const hit of lineMatcher(rel, lineText, line, limit - out.length)) {
        out.push(hit);
        if (out.length >= limit) break;
      }
    } else if (re.test(lineText)) {
      out.push({ path: rel, line, text: lineText.trim().slice(0, MATCH_TEXT_MAX) });
    }
    if (end < 0) break;
    start = end + 1;
  }
  return out;
}

/**
 * Scan `scope` (a directory or one file; "" = the root) of `fs` for `query`. Breadth-first, so
 * shallow files across the whole tree are read before the file budget goes on one deep subtree.
 * A capped scan with no matches is reported `truncated`, never as "absent".
 */
export async function scanFiles(fs: ScanFs, query: string, scope: string, opts: ScanOptions = {}): Promise<ScanResult> {
  const re = compileSearchPattern(query, opts.caseSensitive ?? smartCaseSensitive(query));
  const dirFilter = opts.dirFilter ?? isIndexedDirName;
  const maxFiles = opts.maxFiles ?? SCAN_MAX_FILES;
  const maxBytes = opts.maxFileBytes ?? SCAN_MAX_FILE_BYTES;
  const maxMatches = opts.maxMatches ?? SEARCH_MAX_MATCHES;
  const matches: SearchMatch[] = [];
  let scanned = 0;
  let truncated = false;
  const stopped = (): ScanResult => ({ ok: false, query, error: "search stopped", code: "io" });

  const concurrency = Math.max(1, Math.floor(opts.concurrency ?? 1));

  const scanOne = async (rel: string, size: number | undefined, limit: number): Promise<SearchMatch[]> => {
    if (size !== undefined && size > maxBytes) return [];
    const r = await fs.read(rel, { maxBytes });
    // Unreadable, a directory, or over the byte cap: skipped, like the node searcher.
    if (r.status !== "ok" || r.truncated || !r.content || r.content.includes("\0")) return [];
    return scanText(rel, r.content, re, limit, opts.lineMatcher);
  };

  if (scope) {
    const probe = await fs.read(scope, { maxBytes });
    if (probe.status === "not_found") return { ok: false, query, error: `path not found: ${scope}`, code: "not_found" };
    if (probe.status === "ok") {
      // A file scope searches that file (a file scope once reported "not referenced" for a file that declared the term).
      if (!probe.truncated && probe.content && !probe.content.includes("\0")) matches.push(...scanText(scope, probe.content, re, maxMatches, opts.lineMatcher));
      return searchResult(query, matches, matches.length >= maxMatches, maxMatches);
    }
  }

  const queue: string[] = [scope];
  outer: for (let head = 0; head < queue.length; head++) {
    if (opts.signal?.aborted) return stopped();
    if (matches.length >= maxMatches || scanned >= maxFiles) { truncated = true; break; }
    const result = await listScanDirectory(fs, queue[head]!, opts.signal);
    if (opts.signal?.aborted) return stopped();
    if ("error" in result) continue;
    const pending: ScanEntry[] = [];
    for (const e of result.entries) {
      if (e.kind === "dir") {
        const name = e.path.split("/").pop() ?? e.path;
        if (dirFilter(name)) queue.push(e.path);
      } else if (!opts.skipFile?.(e.path, e.size)) pending.push(e);
    }
    for (let i = 0; i < pending.length;) {
      if (opts.signal?.aborted) return stopped();
      if (matches.length >= maxMatches || scanned >= maxFiles) { truncated = true; break outer; }
      if (concurrency === 1) {
        const file = pending[i++]!;
        scanned++;
        const hits = await scanOne(file.path, file.size, maxMatches - matches.length);
        for (const hit of hits) matches.push(hit);
        continue;
      }
      const batch = pending.slice(i, i + Math.min(concurrency, maxFiles - scanned));
      i += batch.length;
      scanned += batch.length;
      const limit = maxMatches - matches.length;
      const found = await Promise.all(batch.map((f) => scanOne(f.path, f.size, limit)));
      // Merged in file order; a parallel batch may have found more than the budget left, so it is trimmed.
      for (const hits of found) for (const m of hits) {
        if (batch.length > 1 && matches.length >= maxMatches) break;
        matches.push(m);
      }
    }
  }
  if (matches.length >= maxMatches) truncated = true;
  return searchResult(query, matches, truncated, maxMatches);
}
