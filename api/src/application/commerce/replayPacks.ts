/**
 * SESSION-REPLAY RECORDING PACKS — the names the rest of the app imports (PRD 33 §8 S6 / D4).
 *
 * Buying a pack is the shared pack flow (`billing/prepaidPacks.ts`); what is
 * replay-specific about it — the packs, the words, the return URL rule, the order it
 * records and the traces it writes — is one entry, `replayPackProduct.ts`. This module
 * holds only what that entry and its callers share: the purchase kind, the commerce
 * error and the packs on sale.
 *
 * Auto-recharge (an emailed top-up link — the provider has no off-session charge)
 * lives in `replayAutorecharge.ts`. Charging units for kept recordings is the data
 * plane's (`application/replay/replayUsage.ts`); nothing here debits.
 */

import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { loadReplayCatalog, type ReplayPack } from './replayCatalog';

/** The `purchaseKind` stamped on a recording-pack session. */
export const REPLAY_PACK_KIND = 'replay_pack';

export class ReplayCommerceError extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 402 | 503 = 400) {
    super(message);
    this.name = 'ReplayCommerceError';
  }
}

/** The packs on sale right now (the published listing's body, else the D4 ladder). */
export async function loadReplayPacks(env: Env | undefined, db: Db): Promise<readonly ReplayPack[]> {
  return (await loadReplayCatalog(env, db)).packs;
}
