/**
 * The save-time half of grant pre-approval (WC-G020): turn what the settings UI submitted ("approve THESE grants for
 * scheduled runs") into the stored approval, or say why not. The grant model itself — the fingerprint, the shape, what
 * "within the approved set" means — is agent-workforce's `grantApproval.ts`; this only applies it to a request, so the
 * API and the run (`reviewUnattended`) can never disagree about what an approval is.
 */
import { approveGrants, grantFingerprint, parseRequestedGrants, type GrantApproval } from '@builderforce/agent-workforce/grant-approval';

/** What the client submits: the grant set it showed the owner, and the fingerprint it computed of it. */
export interface GrantApprovalRequest {
  grants: unknown;
  fingerprint: string;
}

export type ApprovalProblem = 'invalid_grants' | 'grant_fingerprint_mismatch';

export type ApprovalDecision = { ok: true; approval: GrantApproval } | { ok: false; code: ApprovalProblem };

/**
 * Validate and stamp. The fingerprint is RECOMPUTED from the grants rather than trusted: a client whose copy of the
 * grants and stamp disagree approved something other than what it displayed.
 */
export function approvalFromRequest(request: GrantApprovalRequest, approvedBy: string, now: Date): ApprovalDecision {
  const grants = parseRequestedGrants(request.grants);
  if (!grants) return { ok: false, code: 'invalid_grants' };
  if (grantFingerprint(grants) !== request.fingerprint) return { ok: false, code: 'grant_fingerprint_mismatch' };
  return { ok: true, approval: approveGrants(grants, approvedBy, now) };
}
