/**
 * What a publish does for server conversion (round 7, M6).
 *
 *   1. An agent-made handler whose route the CURRENT detection says needs the agent for
 *      a new reason, or now sits behind a guard, goes offline — the same rule Apply
 *      applies (`apply.agentHandlerFate`). Until now a publish left it live until the
 *      next Apply, so a handler approved for a public route kept answering after a guard
 *      was added in front of it. Only that rule runs here: a publish never writes a
 *      handler and never flags one stale — those wait for a person's Apply.
 *   2. The conversion-owned collections follow the handlers now live
 *      (`ensureConversionCollections`) — on a first publish they could not be created
 *      when the plan was applied, as there was no site yet.
 *
 * The detection is `planServerConversion`'s, cached by the source it was computed from,
 * and it is only asked when conversion has an agent handler at all.
 */

import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { agentHandlerFate, conversionOwned, type ConversionHandlerStore } from './apply';
import { ensureConversionCollectionsQuietly } from './collections';
import { canvasStore, planServerConversion, type ConversionScope } from './service';
import type { ClassifiedRoute } from './types';

/** Remove the agent handlers {@link agentHandlerFate} takes offline under `routes`; returns their names. */
export async function takeOutdatedAgentHandlersOffline(
  store: ConversionHandlerStore,
  routes: () => Promise<readonly ClassifiedRoute[]>,
): Promise<string[]> {
  const ours = await conversionOwned(await store.readServerHandlers());
  if (![...ours.values()].some((s) => s.by === 'agent')) return [];
  const removed: string[] = [];
  for (const route of await routes()) {
    if (route.outcome.status !== 'needsAgent') continue;
    const name = route.outcome.handlerName;
    const current = ours.get(name);
    if (current?.by !== 'agent' || agentHandlerFate(current, route) !== 'offline') continue;
    await store.remove(name);
    removed.push(name);
  }
  return removed;
}

/**
 * The publish path's conversion step. Best-effort — a publish never fails on it — and
 * each half on its own: a detection that fails is REPORTED and the collections still sync.
 */
export async function syncServerConversionOnPublish(scope: ConversionScope): Promise<void> {
  await takeOutdatedAgentHandlersOffline(canvasStore(scope), async () => (await planServerConversion(scope))?.routes ?? [])
    .catch((error) => {
      reportCaughtError(error, { source: 'application/backend/serverConversion/publishSync.ts', operation: 'takeOutdatedAgentHandlersOffline' });
    });
  await ensureConversionCollectionsQuietly(scope);
}
