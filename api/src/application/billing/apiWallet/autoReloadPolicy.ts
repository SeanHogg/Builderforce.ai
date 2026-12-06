/**
 * THE AUTO-RELOAD RULES — pure, no I/O.
 *
 * Two questions, answered once: is an owner's rule a valid one ({@link validateAutoReloadRule}), and
 * given a rule and the wallet's state, should a reload happen NOW ({@link decideReload}). The
 * service (`autoReload.ts`) only gathers the inputs and acts on the verdict.
 *
 * Auto-reload is the one place the platform charges a card by itself, so every limit is the owner's:
 * the balance threshold that triggers it, the amount of each reload, and a ceiling on what it may
 * add in one calendar month. A reload that would cross the ceiling does not happen at all (never a
 * smaller one): the owner set the ceiling, not a rounding rule.
 */
import { StatusError } from '../../../domain/shared/errors';
import { API_MIN_TOP_UP_CENTS } from '../../pricing/apiPriceCard';
import { MAXIMUM_API_TOP_UP_CENTS } from './apiFunding';
import type { AutoReloadRule } from './apiWalletFundingRepository';

export class AutoReloadRuleError extends StatusError<400> {
  constructor(message: string, readonly code: 'rule_incomplete' | 'reload_out_of_range' | 'ceiling_below_reload' | 'threshold_invalid') {
    super(message, 400);
    this.name = 'AutoReloadRuleError';
  }
}

/** The rule as the owner submitted it. Throws {@link AutoReloadRuleError}; returns the rule to store. */
export function validateAutoReloadRule(input: AutoReloadRule): AutoReloadRule {
  const { enabled, thresholdCents, reloadCents, monthlyCeilingCents } = input;
  const complete = thresholdCents !== null && reloadCents !== null && monthlyCeilingCents !== null;
  if (enabled && !complete) {
    throw new AutoReloadRuleError('Auto-reload needs a threshold, a reload amount and a monthly ceiling', 'rule_incomplete');
  }
  if (thresholdCents !== null && (!Number.isInteger(thresholdCents) || thresholdCents < 0)) {
    throw new AutoReloadRuleError('The threshold must be a whole number of cents, zero or more', 'threshold_invalid');
  }
  if (reloadCents !== null && (!Number.isInteger(reloadCents) || reloadCents < API_MIN_TOP_UP_CENTS || reloadCents > MAXIMUM_API_TOP_UP_CENTS)) {
    throw new AutoReloadRuleError('The reload amount is outside the allowed top-up range', 'reload_out_of_range');
  }
  if (reloadCents !== null && monthlyCeilingCents !== null && monthlyCeilingCents < reloadCents) {
    throw new AutoReloadRuleError('The monthly ceiling must cover at least one reload', 'ceiling_below_reload');
  }
  return { enabled, thresholdCents, reloadCents, monthlyCeilingCents };
}

export type ReloadSkipReason = 'off' | 'no_card' | 'above_threshold' | 'ceiling';

export type ReloadVerdict = { reload: true; amountCents: number } | { reload: false; reason: ReloadSkipReason };

export interface ReloadState {
  rule: AutoReloadRule;
  hasSavedCard: boolean;
  /** The wallet's spendable balance in cents (may be negative after a refund). */
  balanceCents: number;
  /** What auto-reload already added this calendar month. */
  reloadedThisMonthCents: number;
}

export function decideReload(state: ReloadState): ReloadVerdict {
  const { rule } = state;
  if (!rule.enabled || rule.thresholdCents === null || rule.reloadCents === null || rule.monthlyCeilingCents === null) {
    return { reload: false, reason: 'off' };
  }
  if (!state.hasSavedCard) return { reload: false, reason: 'no_card' };
  if (state.balanceCents >= rule.thresholdCents) return { reload: false, reason: 'above_threshold' };
  if (state.reloadedThisMonthCents + rule.reloadCents > rule.monthlyCeilingCents) return { reload: false, reason: 'ceiling' };
  return { reload: true, amountCents: rule.reloadCents };
}
