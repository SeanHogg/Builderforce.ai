/**
 * What a publish does for server conversion (round 7, M6).
 *
 *   1. Run Apply's removal pass against the current plan. Publish never writes
 *      a replacement, approves a proposal or marks a handler stale.
 *   2. The conversion-owned collections follow the handlers now live
 *      (`ensureConversionCollections`) — on a first publish they could not be created
 *      when the plan was applied, as there was no site yet.
 *
 * The detection is `planServerConversion`'s, cached by the source it was computed from,
 * and it is only asked when conversion owns at least one handler.
 */

import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { removeUnsafeHandlers, conversionOwned, type ConversionHandlerStore } from './apply';
import { ensureConversionCollectionsQuietly } from './collections';
import { canvasStore, planServerConversion, type ConversionScope } from './service';
import type { ClassifiedRoute } from './types';

export async function takeUnsafeHandlersOffline(
  store: ConversionHandlerStore,
  routes: () => Promise<readonly ClassifiedRoute[]>,
): Promise<string[]> {
  const ours = await conversionOwned(await store.readServerHandlers());
  if (ours.size === 0) return [];
  return removeUnsafeHandlers(store, ours, await routes());
}

/**
 * The publish path's conversion step. Best-effort — a publish never fails on it — and
 * each half on its own: a detection that fails is REPORTED and the collections still sync.
 */
export async function syncServerConversionOnPublish(scope: ConversionScope): Promise<void> {
  await takeUnsafeHandlersOffline(canvasStore(scope), async () => (await planServerConversion(scope))?.routes ?? [])
    .catch((error) => {
      reportCaughtError(error, { source: 'application/backend/serverConversion/publishSync.ts', operation: 'takeUnsafeHandlersOffline' });
    });
  await ensureConversionCollectionsQuietly(scope);
}
