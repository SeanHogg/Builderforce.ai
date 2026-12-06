import type { TenantApiKeyRouterSettings } from './builderforceApi';
import { dollarsToCents } from './apiTopUpAmount';

/**
 * Per-key router settings as the form holds them (strings) and as the API takes them (numbers).
 * Empty means "no override": the platform default baseline, no monthly cap, the plan's rpm.
 */
export interface RouterInputs {
  baseline: string;
  /** Dollars, as typed. */
  budget: string;
  rpm: string;
}

export const EMPTY_ROUTER_INPUTS: RouterInputs = { baseline: '', budget: '', rpm: '' };

export function routerInputsFrom(settings: TenantApiKeyRouterSettings | null | undefined): RouterInputs {
  if (!settings) return EMPTY_ROUTER_INPUTS;
  return {
    baseline: settings.defaultBaseline ?? '',
    budget: settings.monthlyBudgetCents == null ? '' : (settings.monthlyBudgetCents / 100).toFixed(2),
    rpm: settings.rpm == null ? '' : String(settings.rpm),
  };
}

function budgetCents(budget: string): number | null | undefined {
  if (budget.trim() === '') return null;
  const cents = dollarsToCents(budget);
  return cents === null || cents <= 0 ? undefined : cents;
}

function rpmValue(rpm: string): number | null | undefined {
  if (rpm.trim() === '') return null;
  return /^\d+$/.test(rpm.trim()) && Number(rpm) > 0 ? Number(rpm) : undefined;
}

/** Which fields are unusable as typed (a budget that is not money, an rpm that is not a whole number). */
export function routerInputErrors(inputs: RouterInputs): { budget: boolean; rpm: boolean } {
  return { budget: budgetCents(inputs.budget) === undefined, rpm: rpmValue(inputs.rpm) === undefined };
}

/** The full settings object, for creating a key. Unusable fields are omitted. */
export function routerSettingsFrom(inputs: RouterInputs): TenantApiKeyRouterSettings {
  const budget = budgetCents(inputs.budget);
  const rpm = rpmValue(inputs.rpm);
  return {
    defaultBaseline: inputs.baseline.trim() === '' ? null : inputs.baseline.trim(),
    ...(budget === undefined ? {} : { monthlyBudgetCents: budget }),
    ...(rpm === undefined ? {} : { rpm }),
  };
}

/** Only the fields that changed, for editing a key, so one column is never overwritten by editing another. */
export function routerPatch(initial: RouterInputs, current: RouterInputs): TenantApiKeyRouterSettings {
  const next = routerSettingsFrom(current);
  const patch: TenantApiKeyRouterSettings = {};
  if (current.baseline.trim() !== initial.baseline.trim()) patch.defaultBaseline = next.defaultBaseline;
  if (current.budget.trim() !== initial.budget.trim() && 'monthlyBudgetCents' in next) patch.monthlyBudgetCents = next.monthlyBudgetCents;
  if (current.rpm.trim() !== initial.rpm.trim() && 'rpm' in next) patch.rpm = next.rpm;
  return patch;
}
