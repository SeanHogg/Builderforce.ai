/**
 * What counts as a BOARDS-ONLY push — the one rule the sync route and the web client both read.
 *
 * Boards are written under the board's own role, so a push that carries nothing else needs only the
 * workspace seat of a person who edits boards (`contributor`); any other push needs `developer`. The
 * server decides that with this predicate (`api/src/application/sync/syncDestination.ts`), and the web
 * driver picks its batches with it, so what is sent is always what the server takes.
 */

import type { SyncRoundOptions } from './syncRound.js';
import { CANVAS_ENTITY_TYPES, destinationKey, type EntityDestination } from './records.js';

const CANVAS_TYPES: ReadonlySet<string> = new Set(CANVAS_ENTITY_TYPES);

/** Whether a record type is one of a board's own. */
export const isCanvasEntityType = (entityType: string): boolean => CANVAS_TYPES.has(entityType);

/** Whether `destination` is a workspace's own one, where its boards live: a tenant and nothing narrower or beside it. */
function isWorkspaceDestination(destination: EntityDestination): boolean {
  return destination.kind === 'bound' && !!destination.tenantId
    && destinationKey(destination) === destinationKey({ kind: 'bound', tenantId: destination.tenantId });
}

/** Whether a push of `events` to `destination` carries only canvas work, to the workspace's own destination. */
export function isCanvasOnlyPush(destination: EntityDestination, events: readonly { readonly entityType: string }[]): boolean {
  return isWorkspaceDestination(destination) && events.length > 0 && events.every((event) => isCanvasEntityType(event.entityType));
}

/**
 * What a sync round may send for a role's push scope (`createDevicePushGate`, `@builderforce/tenant-role`):
 * everything, the boards only, or nothing. A round that sends nothing still pulls.
 */
export function pushRoundFor(scope: 'all' | 'boards' | 'none', destination: EntityDestination): Pick<SyncRoundOptions, 'push' | 'only'> {
  if (scope === 'all') return {};
  if (scope === 'none') return { push: false };
  return { only: (event) => isCanvasOnlyPush(destination, [event]) };
}
