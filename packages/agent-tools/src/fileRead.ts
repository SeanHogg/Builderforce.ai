/**
 * What `read_file` returns for ONE file — the line window, the JSON `key` subtree, and
 * the large-Markdown outline — kept out of `core-tools.ts` so the tool definition there
 * is only its schema and its `path` / `paths[]` dispatch.
 *
 * `paths[]` (PRD 35 E4) reads up to {@link READ_FILE_MAX_PATHS} files in one call; each
 * entry is exactly the single-file result, so every consumer of a `read_file` result
 * (the transcript budget, read coverage) handles an entry the way it handles one read.
 */

import type { CapabilityProvider, RepoReadResult } from "./capabilities.js";
import { isGzipPath, latin1Bytes, readGzipText } from "./gzipText.js";
import { readJsonKey } from "./jsonKeyRead.js";
import { fileWindowNote, windowFileContent } from "./fileWindow.js";
import { extractSymbols } from "@seanhogg/builderforce-code/parse";
import { markdownOutline } from "./symbol-tools.js";

/**
 * The largest file whose window `read_file` extends to the end of the file — the same
 * figure as `@builderforce/tool-output-policy` `READ_FILE_MAX_CHARS` (the most one read
 * result may hold on a large-window model).
 *
 * Chat #133542: B2 used to answer any file over 300 lines / 16K chars with an outline and
 * 40 lines, then told the model to "call read_file again with offset and a small limit" —
 * so a 520-line file was read in five slices, and every slice counted as new ground. Now
 * only a file too large for one read is outlined, and a window of a file that fits drops
 * its `limit`: it runs from the requested offset to the end of the file.
 *
 * Chat #149169: that widening used to restart the window at line 1. On a 16K transcript
 * budget the pager served lines 1–180 and said "continue at offset 181"; the next read
 * was widened back to line 1, so the model never saw past line 180. The rule now: a
 * window ALWAYS starts at the requested offset — widening only drops `limit`, and the
 * transcript pager cuts the result to the run's real budget and continues by offset.
 */
export const WHOLE_READ_MAX_CHARS = 64_000;

/** Lines a file needs before a window of it drops its `limit`: a short file's explicit
 *  window is cheap and precise, so it is served as asked. */
export const WIDEN_WINDOW_MIN_LINES = 150;

const OUTLINE_FIRST_PREFIX_LINES = 40;

/** B2 outline-first: only for a file too large to return whole (the lever rides on
 *  `ToolContext.outlineFirstReads`; the DECISION to pull it lives in tool-output-policy). */
function outlineFirstApplies(content: string, leverOn: boolean | undefined): boolean {
  if (leverOn !== true) return false;
  return content.length > WHOLE_READ_MAX_CHARS;
}

/** A window request of a file that fits in one read: drop `limit` (never `offset`), so the
 *  window runs from the requested offset to the end of the file. */
function dropsLimit(content: string, opts: FileReadOptions, sourceTruncated: boolean): boolean {
  if (sourceTruncated) return false;
  if (opts.limit === undefined) return false;
  if (content.length > WHOLE_READ_MAX_CHARS) return false;
  return content.split("\n").length >= WIDEN_WINDOW_MIN_LINES;
}

/** The most files one `read_file` call reads with `paths[]`. */
export const READ_FILE_MAX_PATHS = 8;

/**
 * A Markdown file larger than this (chars) is "larger than one read": the transcript's
 * `read_file` budget is 16K chars on the smallest window (`@builderforce/tool-output-policy`
 * `TOOL_OUTPUT_CAPS.read_file`), so a bigger document arrives in several windows and the
 * model is better served paging by heading.
 */
export const MARKDOWN_OUTLINE_MIN_CHARS = 16_000;

/** The arguments every file of one `read_file` call shares. */
export interface FileReadOptions {
  offset?: number;
  limit?: number;
  key?: string;
}

/** `read_file` with `key`: one JSON subtree (see `jsonKeyRead.ts`). */
function readFileKey(path: string, file: RepoReadResult, key: string): Record<string, unknown> {
  if (file.truncated === true) {
    return { ok: false, path, key, error: "the file is too large to load whole, so `key` cannot be used — page it with offset/limit" };
  }
  const read = readJsonKey(file.content ?? "", key);
  if (!read.ok) return { path, key, ...read };
  if ("tooLarge" in read) {
    return {
      ok: true,
      path,
      key: read.key,
      childKeys: read.childKeys,
      note: `"${read.key}" is ${read.size} characters — too large to return whole. Read one of its childKeys, e.g. key "${read.key}.${read.childKeys[0] ?? "…"}".`,
    };
  }
  return { ok: true, path, key: read.key, content: read.content };
}

const isMarkdown = (path: string): boolean => /\.mdx?$/i.test(path);

/** Read one file the way `read_file` always has, plus the outline of a large file's first
 *  read (B2: outline-first — the lever rides on `ctx.outlineFirstReads`). */
export async function readOneFile(
  path: string,
  opts: FileReadOptions,
  caps: CapabilityProvider,
  leverOn?: boolean,
): Promise<Record<string, unknown>> {
  const r = (await caps.repoRead!.readFile(path)) as RepoReadResult;
  if (!r.ok) return r as unknown as Record<string, unknown>;
  const gzip = isGzipPath(r.path ?? path) && typeof r.content === "string" && r.content.length > 0;
  if (gzip) {
    if (r.truncated) return { ok: false, path, code: "too_large", error: "gzip file exceeds the read limit" };
    try {
      r.content = await readGzipText(latin1Bytes(r.content!));
    } catch {
      return { ok: false, path, code: "io", error: "could not decompress gzip file" };
    }
  }
  if (opts.key) return { ...readFileKey(r.path ?? path, r, opts.key), ...(gzip ? { decompressed: true } : {}) };
  const content = r.content ?? "";

  // B2 — outline-first: a FIRST whole-file read (no offset/limit) of a large file answers
  // with the file's definition outline + its first 40 lines, instead of paging the whole
  // file at the model one 2,000-line window at a time. The model pages by outline line.
  if (
    opts.offset === undefined &&
    opts.limit === undefined &&
    outlineFirstApplies(content, leverOn) &&
    r.truncated !== true
  ) {
    const symbols = extractSymbols(path, content)
      .slice(0, 150)
      .map((s) => `L${s.line} ${s.kind} ${s.name}${s.exported && s.kind !== "heading" ? " (export)" : ""}`);
    const head = windowFileContent(content, { offset: 1, limit: OUTLINE_FIRST_PREFIX_LINES });
    return {
      ok: true,
      path: r.path ?? path,
      outline: symbols,
      totalLines: head.totalLines,
      content: head.content,
      truncated: true,
      offset: 1,
      note:
        (symbols.length > 0
          ? `This file is larger than one read: \`outline\` lists its ${symbols.length} definitions with line numbers. `
          : "This file is larger than one read. ") +
        `The first ${OUTLINE_FIRST_PREFIX_LINES} lines follow. To read a span, call read_file again with \`offset\` (the outline's line) and no \`limit\` — each read returns as much as fits.`,
    } as Record<string, unknown>;
  }

  // Dropping the limit runs the window to EOF explicitly — never the 2,000-line default,
  // which would SHRINK a long window of a file of many short lines.
  const limitDropped = dropsLimit(content, opts, r.truncated === true);
  const fromLine = opts.offset !== undefined && opts.offset > 1 ? Math.floor(opts.offset) : 1;
  const limit = limitDropped ? Math.max(opts.limit!, content.split("\n").length - fromLine + 1) : opts.limit;
  const win = windowFileContent(content, { offset: opts.offset, limit });
  // Only say the window was extended when it actually returned more than was asked for.
  const extended = limitDropped && !win.truncated && win.returnedLines > opts.limit!;
  const data: RepoReadResult & { outline?: Array<{ heading: string; line: number }> } = {
    ok: true,
    path: r.path ?? path,
    content: win.content,
    truncated: win.truncated || r.truncated === true,
    totalLines: win.totalLines,
    offset: win.offset,
  };
  let note = fileWindowNote(win);
  if (extended) {
    note = `Extended the window to the end of the file (lines ${win.offset}–${win.totalLines}) — the rest fits in one read. Lines already returned need not be read again.`;
  }
  // A first read of a long document: hand over its headings with their lines, so the next
  // read pages straight to the section it needs.
  if (opts.offset === undefined && isMarkdown(data.path ?? path) && (content.length > MARKDOWN_OUTLINE_MIN_CHARS || win.truncated)) {
    const outline = markdownOutline(data.path ?? path, content);
    if (outline.length > 0) {
      data.outline = outline;
      // A window already extended to EOF returned the whole document — the outline still
      // helps, but "larger than one read" would contradict the note.
      if (!(limitDropped && !win.truncated)) {
        const pointer = "This document is larger than one read: `outline` lists its headings with their line numbers — page by heading line with offset instead of reading it window by window.";
        note = note ? `${note} ${pointer}` : pointer;
      }
    }
  }
  if (note) data.note = note;
  if (gzip) data.decompressed = true;
  return data as unknown as Record<string, unknown>;
}

/** Read each of `paths` independently; a file that cannot be read is its own failed entry. */
export async function readManyFiles(paths: readonly string[], opts: FileReadOptions, caps: CapabilityProvider, leverOn?: boolean): Promise<Record<string, unknown>[]> {
  return Promise.all(
    paths.map((path) =>
      readOneFile(path, opts, caps, leverOn).catch((err: unknown) => ({ ok: false, path, error: err instanceof Error ? err.message : String(err) })),
    ),
  );
}
