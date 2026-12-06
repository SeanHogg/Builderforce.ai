/**
 * codeSizeScopes.ts — NAMED scopes of the repository's code size: a scope is data (`include` / `exclude` globs plus the
 * numbers it is held to), stored in `scripts/code-size.baseline.json`. Which files belong to a scope is decided here,
 * with the `/walk` glob matcher, so the script, a guard and a host agree. Pure.
 */

import { globMatcher } from '../walk/index.js';

/** A named scope as the baseline stores it. */
export interface CodeSizeScope {
  name: string;
  /** A path is in the scope when it matches any of these (`@builderforce/code/walk` globs). */
  include: string[];
  /** ...and none of these. */
  exclude?: string[];
  /** Production code lines the scope is held to (`CodeSizeSummary.codeLines`). */
  productionLines: number;
  /** Test code lines (informational: tests may grow). */
  testLines: number;
  /** Production files over the god-file threshold the scope is held to. */
  godFiles: number;
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isGlobList = (v: unknown): v is string[] => Array.isArray(v) && v.every((g) => typeof g === 'string' && g.length > 0);

/** The scopes of a parsed baseline's `scopes` array; a malformed entry is dropped, never repaired. Undefined input → none. */
export function parseCodeSizeScopes(raw: unknown): CodeSizeScope[] {
  if (!Array.isArray(raw)) return [];
  const out: CodeSizeScope[] = [];
  const seen = new Set<string>();
  for (const entry of raw as Array<Record<string, unknown> | null>) {
    if (!entry || typeof entry.name !== 'string' || !entry.name || seen.has(entry.name)) continue;
    if (!isGlobList(entry.include) || entry.include.length === 0) continue;
    if (entry.exclude !== undefined && !isGlobList(entry.exclude)) continue;
    if (!isCount(entry.productionLines) || !isCount(entry.testLines) || !isCount(entry.godFiles)) continue;
    seen.add(entry.name);
    out.push({
      name: entry.name,
      include: entry.include,
      ...(entry.exclude && entry.exclude.length > 0 ? { exclude: entry.exclude } : {}),
      productionLines: entry.productionLines,
      testLines: entry.testLines,
      godFiles: entry.godFiles,
    });
  }
  return out;
}

/** A scope's membership test, compiled once. */
export function scopeMatcher(scope: Pick<CodeSizeScope, 'include' | 'exclude'>): (path: string) => boolean {
  const include = scope.include.map(globMatcher);
  const exclude = (scope.exclude ?? []).map(globMatcher);
  return (path) => include.some((m) => m(path)) && !exclude.some((m) => m(path));
}

/** The paths of one scope, in input order. */
export function pathsInScope(paths: readonly string[], scope: Pick<CodeSizeScope, 'include' | 'exclude'>): string[] {
  return paths.filter(scopeMatcher(scope));
}

/** Every path that is in at least one of the scopes (the set a scope-only run has to read), in input order. */
export function pathsInAnyScope(paths: readonly string[], scopes: ReadonlyArray<Pick<CodeSizeScope, 'include' | 'exclude'>>): string[] {
  const matchers = scopes.map(scopeMatcher);
  return paths.filter((p) => matchers.some((m) => m(p)));
}
