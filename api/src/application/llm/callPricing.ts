/**
 * THE per-token price of one model call, read from the price book — the lookup the usage
 * ledger records a row's cost from, the credit gate sizes a hold from and the response's
 * `creditsCharged` is priced from. One read, one error policy, so what a call was held for,
 * recorded as costing and shown as costing cannot drift.
 */
import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { loadPriceBook, priceForUsage } from './catalogView';

/** USD per token. */
export interface CallPricing { prompt: number; completion: number }

/**
 * The rates `model` bills at for a call of `usage`'s size (a long-context call bills at the
 * higher tier), or undefined when the book prices no such model — unknown, never zero. A
 * price book that cannot be read is REPORTED under `operation` and also answers undefined.
 */
export async function pricingOfCall(
  env: Env,
  model: string,
  usage: { promptTokens: number },
  operation: string,
): Promise<CallPricing | undefined> {
  try {
    const price = priceForUsage(await loadPriceBook(env), model, usage);
    return price ? { prompt: price.input, completion: price.output } : undefined;
  } catch (error) { /* pricing unavailable — the caller treats the call as unpriced */
    reportCaughtError(error, { source: 'application/llm/callPricing.ts', operation });
    return undefined;
  }
}
