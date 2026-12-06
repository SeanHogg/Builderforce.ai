/**
 * codeSize.ts — the whole-tree size summary behind `measure_code_size`, `/loc`, the run delta's `code.lines` and the
 * repo baseline script. ONE algorithm: production vs test by path, code lines by comment-masked text, god files by
 * physical lines. Pure: hosts supply the files.
 */

import { codeLanguageOf, isCodeLanguage, isTestSourcePath } from '../parse/index.js';
import { codeLineCount, physicalLineCount } from './lineCounts.js';

/** A file over this many physical lines is a god file. */
export const GOD_FILE_LINES = 400;

const DEFAULT_TOP_N = 25;

/** A test file by the narrow rule run-delta's rules were written against (`__tests__/` or `.test|spec.*`). */
export const isTestPath = (path: string): boolean => /(^|\/)__tests__\//.test(path) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(path);

/** A source file (any language the symbol extractor or the shell masker knows), not docs. */
export const isMeasuredCodePath = (path: string): boolean => isCodeLanguage(codeLanguageOf(path));

/** Measured code that is not a test by the full rule ({@link isTestSourcePath}: test dirs, `.spec.`, `.e2e.`). */
export const isProductionCodePath = (path: string): boolean => isMeasuredCodePath(path) && !isTestSourcePath(path);

export interface CodeSizeFile {
  path: string;
  text: string;
}

export interface CodeSizeSummary {
  files: number;
  physicalLines: number;
  codeLines: number;
  testCodeLines: number;
  godFiles: number;
  largest: Array<{ path: string; physicalLines: number }>;
  byTopDir: Record<string, { code: number; test: number }>;
}

/** The first path segment (`packages/x/y.ts` → `packages`); a root file is its own bucket `.`. */
export function topDirOf(path: string): string {
  const p = path.replace(/\\/g, '/').replace(/^\.?\//, '');
  const i = p.indexOf('/');
  return i < 0 ? '.' : p.slice(0, i);
}

export function summarizeCodeSize(files: Iterable<CodeSizeFile>, opts: { topN?: number } = {}): CodeSizeSummary {
  const topN = opts.topN ?? DEFAULT_TOP_N;
  const out: CodeSizeSummary = { files: 0, physicalLines: 0, codeLines: 0, testCodeLines: 0, godFiles: 0, largest: [], byTopDir: {} };
  const sizes: Array<{ path: string; physicalLines: number }> = [];
  for (const f of files) {
    if (!isMeasuredCodePath(f.path)) continue;
    const physical = physicalLineCount(f.text), code = codeLineCount(f.text, f.path);
    const test = isTestSourcePath(f.path);
    const dir = (out.byTopDir[topDirOf(f.path)] ??= { code: 0, test: 0 });
    out.files++;
    out.physicalLines += physical;
    if (test) { out.testCodeLines += code; dir.test += code; continue; }
    out.codeLines += code;
    dir.code += code;
    if (physical > GOD_FILE_LINES) out.godFiles++;
    sizes.push({ path: f.path, physicalLines: physical });
  }
  out.largest = sizes.sort((a, b) => b.physicalLines - a.physicalLines || (a.path < b.path ? -1 : 1)).slice(0, Math.max(0, topN));
  return out;
}
