/**
 * The grants a session's APP declares, computed on the server for the schedule settings to show and the owner to approve
 * (WC-G020) — so the browser never needs the manifest, a launched workforce, or a prop to know what it is approving.
 *
 * The manifest is the session's ONE cached, parsed manifest (`application/workspace/manifestSource`, keyed by the manifest
 * file's etag — a saved manifest is a new key, so nothing is invalidated), shared with the session workforce org; the
 * declared grant set is agent-workforce's `declaredGrantsOfManifest` (`requestedGrants`, the one reading the grant review
 * uses) stamped with its fingerprint (`grantFingerprint`), the one the save validates and the run compares against.
 */
import { declaredGrantsOfManifest, type DeclaredGrants } from '@builderforce/agent-workforce/declared';
import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { cachedSessionManifest, type ManifestSource } from '../workspace/manifestSource';

export type { DeclaredGrants };

export async function declaredGrantsOf(env: Env, manifests: ManifestSource, tenantId: number, sessionId: string): Promise<DeclaredGrants | null> {
  try {
    const session = await cachedSessionManifest(env, manifests, tenantId, sessionId);
    return declaredGrantsOfManifest(session?.manifest);
  } catch (error) {
    // The settings still load without the grants; the reason is reported, never swallowed.
    reportCaughtError(error, { source: 'application/schedule/declaredGrants.ts', operation: 'declaredGrantsOf', context: { sessionId } });
    return null;
  }
}
