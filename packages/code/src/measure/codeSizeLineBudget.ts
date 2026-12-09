/**
 * codeSizeLineBudget.ts — a combined production-line ceiling over several named scopes (data in the baseline file's
 * `lineBudgets`). It sits beside the per-scope ratchet, never replaces it. `checkLineBudgets` names every budget whose
 * scopes sum above the ceiling, or that names a scope with no measurement (a renamed or removed scope fails loudly). Pure.
 */

import type { ScopeMeasurement } from './codeSizeScopeRatchet.js';
import { isCount, isGlobList } from './countGuards.js';

export interface CodeSizeLineBudget {
  name: string;
  scopes: string[];
  maxProductionLines: number;
}

export interface LineBudgetBreach {
  name: string;
  max: number;
  measured: number;
  /** Scopes the budget names that were not measured. */
  missingScopes: string[];
}

/** The budgets of a parsed baseline's `lineBudgets` array; a malformed or duplicate-named entry is dropped, never repaired. */
export function parseCodeSizeLineBudgets(raw: unknown): CodeSizeLineBudget[] {
  if (!Array.isArray(raw)) return [];
  const out: CodeSizeLineBudget[] = [];
  const seen = new Set<string>();
  for (const entry of raw as Array<Record<string, unknown> | null>) {
    if (!entry || typeof entry.name !== 'string' || !entry.name || seen.has(entry.name)) continue;
    const { scopes, maxProductionLines } = entry;
    if (!isGlobList(scopes) || scopes.length === 0 || new Set(scopes).size !== scopes.length) continue;
    if (!isCount(maxProductionLines)) continue;
    seen.add(entry.name);
    out.push({ name: entry.name, scopes, maxProductionLines });
  }
  return out;
}

/** How many entries of the raw `lineBudgets` value the parser dropped (a guard fails closed on any: a dropped budget would pass silently). */
export function droppedLineBudgetCount(raw: unknown): number {
  if (raw === undefined) return 0;
  if (!Array.isArray(raw)) return 1;
  return raw.length - parseCodeSizeLineBudgets(raw).length;
}

/** Every budget that is over its ceiling or names an unmeasured scope, in budget order. */
export function checkLineBudgets(budgets: readonly CodeSizeLineBudget[], measured: readonly ScopeMeasurement[]): LineBudgetBreach[] {
  const byName = new Map(measured.map((m) => [m.name, m]));
  const breaches: LineBudgetBreach[] = [];
  for (const budget of budgets) {
    const missingScopes = budget.scopes.filter((s) => !byName.has(s));
    const sum = budget.scopes.reduce((total, s) => total + (byName.get(s)?.productionLines ?? 0), 0);
    if (sum > budget.maxProductionLines || missingScopes.length > 0) {
      breaches.push({ name: budget.name, max: budget.maxProductionLines, measured: sum, missingScopes });
    }
  }
  return breaches;
}
