import type { EfficiencyBudgets } from './contract.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** A finite, non-negative number. */
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** The numeric budgets run-delta reads (`EfficiencyBudgets`), each optional. */
const NUMERIC_BUDGETS = ['orchestrationP50Ms', 'telemetryWritesPerRun'] as const;

/** Handed-in budgets, validated: every value a finite non-negative number (the per-module shares too). Throws otherwise. */
export function efficiencyBudgetsOf(v: unknown): EfficiencyBudgets | undefined {
  if (v === undefined) return undefined;
  if (!isRecord(v)) throw new Error('budgets must be an object');
  const budgets: EfficiencyBudgets = {};
  for (const [key, value] of Object.entries(v)) {
    if ((NUMERIC_BUDGETS as readonly string[]).includes(key)) {
      if (!isAmount(value)) throw new Error(`budgets.${key} must be a finite non-negative number`);
      budgets[key as (typeof NUMERIC_BUDGETS)[number]] = value;
    } else if (key === 'hotspotSelfShare') {
      if (!isRecord(value) || !Object.values(value).every(isAmount)) throw new Error('budgets.hotspotSelfShare must map module prefixes to finite non-negative numbers');
      budgets.hotspotSelfShare = value as Record<string, number>;
    } else {
      throw new Error(`budgets.${key} is not a budget`);
    }
  }
  return budgets;
}
