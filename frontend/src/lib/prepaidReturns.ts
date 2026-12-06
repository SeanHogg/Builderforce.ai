import { completeCreditPack } from '@/lib/creditPacks';
import { apiBalanceApi } from '@/lib/apiBalanceClient';
import type { PrepaidPackCompletion } from '@/lib/prepaidPacks';

/**
 * Where each prepaid checkout lands. The backend's `returnUrls` put `?<param>=<session>` (or
 * `?<param>=cancelled`) on `/billing`; one notice settles whichever is present. A new prepaid
 * product is one entry here: its query param, the call that settles a session, and its copy.
 */
export interface PrepaidReturn {
  param: string;
  /** Catalog namespace holding `added`, `cancelled` and `failed`. */
  namespace: 'billing.creditPackReturn' | 'billing.apiTopUpReturn';
  complete: (sessionId: string) => Promise<PrepaidPackCompletion>;
  /** The `added` message values, from what the pack granted. */
  addedValues: (completion: PrepaidPackCompletion, fmt: { credits: (n: number) => string; cents: (n: number) => string }) => Record<string, string>;
  /** Tells screens showing the wallet to reload. */
  onSettled?: () => void;
}

export const API_BALANCE_CHANGED = 'builderforce:api-balance-changed';

export const PREPAID_RETURNS: readonly PrepaidReturn[] = [
  {
    param: 'credits',
    namespace: 'billing.creditPackReturn',
    complete: completeCreditPack,
    addedValues: (completion, fmt) => ({ credits: fmt.credits(completion.credited) }),
  },
  {
    param: 'apiBalance',
    namespace: 'billing.apiTopUpReturn',
    complete: (sessionId) => apiBalanceApi.completeTopUp(sessionId),
    addedValues: (completion, fmt) => ({ amount: fmt.cents(completion.credited) }),
    onSettled: () => window.dispatchEvent(new Event(API_BALANCE_CHANGED)),
  },
];
