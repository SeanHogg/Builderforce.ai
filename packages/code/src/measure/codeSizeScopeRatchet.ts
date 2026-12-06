/**
 * codeSizeScopeRatchet.ts — the one-way rule for scope baselines: production lines and god files may only FALL.
 * `compareScopes` names every scope that rose (the guard); `lowerScopes` produces the next baseline (`--update`): every
 * number that fell is taken, a scope that rose keeps its stored numbers and is reported as refused. Test lines are
 * informational and always follow the measurement. Pure.
 */

import type { CodeSizeScope } from './codeSizeScopes.js';

/** What was measured for one scope. */
export interface ScopeMeasurement {
  name: string;
  productionLines: number;
  testLines: number;
  godFiles: number;
}

export interface ScopeRise {
  name: string;
  metric: 'productionLines' | 'godFiles';
  baseline: number;
  measured: number;
}

const METRICS = ['productionLines', 'godFiles'] as const;

/** Every held number that is above its baseline, in scope order. A scope with no measurement is skipped. */
export function compareScopes(scopes: readonly CodeSizeScope[], measured: readonly ScopeMeasurement[]): ScopeRise[] {
  const byName = new Map(measured.map((m) => [m.name, m]));
  const rises: ScopeRise[] = [];
  for (const scope of scopes) {
    const m = byName.get(scope.name);
    if (!m) continue;
    for (const metric of METRICS) if (m[metric] > scope[metric]) rises.push({ name: scope.name, metric, baseline: scope[metric], measured: m[metric] });
  }
  return rises;
}

export interface LoweredScopes {
  /** The scopes to store: held numbers are the lower of stored and measured. */
  scopes: CodeSizeScope[];
  /** Scopes whose measurement rose: left at their stored numbers. */
  refused: ScopeRise[];
}

/**
 * The next baseline for `--update`. It never raises a held number, unless `rebaseline` (the one-time seeding of a
 * scope whose stored numbers were never measured by this algorithm): then the measurement is stored as it is, up or down.
 */
export function lowerScopes(
  scopes: readonly CodeSizeScope[],
  measured: readonly ScopeMeasurement[],
  { rebaseline = false }: { rebaseline?: boolean } = {},
): LoweredScopes {
  const byName = new Map(measured.map((m) => [m.name, m]));
  const refused = rebaseline ? [] : compareScopes(scopes, measured);
  const held = (stored: number, now: number) => (rebaseline ? now : Math.min(stored, now));
  const next = scopes.map((scope): CodeSizeScope => {
    const m = byName.get(scope.name);
    if (!m) return scope;
    return {
      ...scope,
      productionLines: held(scope.productionLines, m.productionLines),
      godFiles: held(scope.godFiles, m.godFiles),
      testLines: m.testLines,
    };
  });
  return { scopes: next, refused };
}
