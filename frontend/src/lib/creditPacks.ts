import { apiRequest } from '@/lib/apiClient';
import type { PrepaidPackCompletion, PrepaidPackDto } from '@/lib/prepaidPacks';

/**
 * The AI-credit packs, through the ONE prepaid-pack flow (`api/.../billing/prepaidPacks.ts`),
 * served at `/api/credits` (`creditPackRoutes.ts`). `units` is credits. The caller navigates to the
 * returned checkout URL and, when the processor sends the buyer back to `/billing?credits=<session>`,
 * settles it with {@link completeCreditPack} — nothing here takes a card or names an amount.
 */
const CREDITS_PATH = '/api/credits';

/** The refusals a pack purchase answers with (`PrepaidPackError`); the caller shows its own sentence. */
const EXPECTED = [400, 403, 404, 503];

export async function fetchCreditPacks(): Promise<PrepaidPackDto[]> {
  const res = await apiRequest<{ packs: PrepaidPackDto[] }>(`${CREDITS_PATH}/packs`, { auth: 'tenant' });
  return res.packs;
}

/** Opens hosted checkout for a pack and returns its URL. */
export async function startCreditPackCheckout(packId: string): Promise<string> {
  const res = await apiRequest<{ checkoutUrl: string }>(`${CREDITS_PATH}/packs`, {
    method: 'POST', auth: 'tenant', body: JSON.stringify({ packId }), expectedErrors: EXPECTED,
  });
  return res.checkoutUrl;
}

/** Settles the session the processor redirected back with. Idempotent server-side (`applied: false` the second time). */
export function completeCreditPack(sessionId: string): Promise<PrepaidPackCompletion> {
  return apiRequest<PrepaidPackCompletion>(`${CREDITS_PATH}/packs/complete`, {
    method: 'POST', auth: 'tenant', body: JSON.stringify({ sessionId }), expectedErrors: EXPECTED,
  });
}
