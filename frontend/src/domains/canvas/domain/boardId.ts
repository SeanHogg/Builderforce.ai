import { isLocalId, stableEntityId } from '@builderforce/local-first';

export const LOCAL_CREATION_PREFIX = 'local-';

export function isLocalCreationSession(sessionId: string): boolean {
  return sessionId.startsWith(LOCAL_CREATION_PREFIX);
}

/** The import and the URL redirect use the same ID for legacy device boards. */
export function legacyBoardId(localId: string): string {
  const suffix = isLocalCreationSession(localId) ? localId.slice(LOCAL_CREATION_PREFIX.length) : localId;
  return isLocalId(suffix) ? suffix : stableEntityId('canvas-legacy:' + localId);
}
