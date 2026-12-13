/**
 * The organisation a session's stored app manifest declares — agents, their granted `tools`, autonomy, approvals — for the
 * canvas agent tools (WC-G022). The authority for what an agent may do on a board, never a caller's claim.
 *
 * It reads the session's ONE cached, parsed manifest (`workspace/manifestSource` `cachedSessionManifest`, keyed by the
 * manifest file's etag, so a saved manifest is a new key) — the same reading the schedule's declared grants use — and only
 * lowers it to the org (`readWorkforce`). Fail-closed: a manifest that cannot be read or parsed yields null, which grants
 * nothing; the cause is reported.
 */
import { declaresAgents, readWorkforce, type WorkforceOrg } from '@builderforce/agent-workforce/org';
import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { cachedSessionManifest, type ManifestSource } from '../workspace/manifestSource';

export async function sessionWorkforceOrgOf(env: Env, manifests: ManifestSource, tenantId: number, sessionId: string): Promise<WorkforceOrg | null> {
  try {
    const session = await cachedSessionManifest(env, manifests, tenantId, sessionId);
    return session && declaresAgents(session.manifest) ? readWorkforce(session.manifest) : null;
  } catch (error) {
    reportCaughtError(error, { source: 'application/canvas/sessionWorkforceOrg.ts', operation: 'sessionWorkforceOrgOf', context: { sessionId } });
    return null;
  }
}
