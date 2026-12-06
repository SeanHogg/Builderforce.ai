/**
 * codeSizeBaseline.ts — the stored baseline of a repository's code size (`scripts/code-size.baseline.json`):
 * `{ measuredAt, commit, summary }`. ONE reader for the baseline script, `/loc` and every host. Pure.
 */

import type { CodeSizeSummary } from './codeSize.js';
import { parseCodeSizeScopes, type CodeSizeScope } from './codeSizeScopes.js';

export interface CodeSizeBaseline {
  measuredAt: string;
  commit: string;
  summary: CodeSizeSummary;
  /** The named scopes and the numbers each is held to (`codeSizeScopes.ts`). Absent when the file has none. */
  scopes?: CodeSizeScope[];
}

/** Where a repository keeps its baseline (repo-relative). */
export const CODE_SIZE_BASELINE_PATH = 'scripts/code-size.baseline.json';

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/**
 * Read a baseline file. Missing optional parts of the summary (`physicalLines`, `largest`, `byTopDir`) default to
 * empty, so a baseline recorded from a bare count still diffs. Null when the text is not a baseline (reported by the caller).
 */
export function parseCodeSizeBaseline(text: string): CodeSizeBaseline | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const o = raw as { measuredAt?: unknown; commit?: unknown; summary?: Record<string, unknown>; scopes?: unknown } | null;
  const s = o?.summary;
  if (!o || typeof o.measuredAt !== 'string' || typeof o.commit !== 'string' || !s) return null;
  if (!isCount(s.codeLines) || !isCount(s.testCodeLines) || !isCount(s.godFiles) || !isCount(s.files)) return null;
  const scopes = parseCodeSizeScopes(o.scopes);
  return {
    ...(scopes.length > 0 ? { scopes } : {}),
    measuredAt: o.measuredAt,
    commit: o.commit,
    summary: {
      files: s.files,
      physicalLines: isCount(s.physicalLines) ? s.physicalLines : 0,
      codeLines: s.codeLines,
      testCodeLines: s.testCodeLines,
      godFiles: s.godFiles,
      largest: Array.isArray(s.largest) ? (s.largest as CodeSizeSummary['largest']) : [],
      byTopDir: s.byTopDir && typeof s.byTopDir === 'object' ? (s.byTopDir as CodeSizeSummary['byTopDir']) : {},
    },
  };
}
