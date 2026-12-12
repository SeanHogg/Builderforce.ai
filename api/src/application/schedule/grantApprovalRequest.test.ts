import { describe, expect, it } from 'vitest';
import { grantFingerprint, type GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import { approvalFromRequest } from './grantApprovalRequest';
import { readGrantApproval } from './sessionScheduleStore';

const grants = {
  name: 'growth',
  autonomy: 'supervised' as const,
  agents: [{ id: 'sales', role: 'sales', lead: false, executive: false, tools: ['intel.sources.read'], externalTools: [], budget: { usd: 0.5 } }],
  externalActions: [],
  alwaysApprove: [],
  sources: [],
  ceiling: { usdPerDay: 2 },
};
const now = new Date('2026-12-12T10:00:00Z');

describe('approvalFromRequest', () => {
  it('stamps an approval from a request whose fingerprint matches its grants', () => {
    const result = approvalFromRequest({ grants, fingerprint: grantFingerprint(grants) }, 'u1', now);
    expect(result).toEqual({ ok: true, approval: { fingerprint: grantFingerprint(grants), grants, approvedBy: 'u1', approvedAt: now.toISOString() } });
  });
  it('refuses a fingerprint that is not the grants\' own', () => {
    expect(approvalFromRequest({ grants, fingerprint: 'deadbeefdeadbeef' }, 'u1', now)).toEqual({ ok: false, code: 'grant_fingerprint_mismatch' });
  });
  it('refuses a grant set of the wrong shape', () => {
    expect(approvalFromRequest({ grants: { name: 'x' }, fingerprint: 'x' }, 'u1', now)).toEqual({ ok: false, code: 'invalid_grants' });
  });
});

describe('readGrantApproval', () => {
  const stored = (over: Partial<GrantApproval> = {}) => ({ fingerprint: grantFingerprint(grants), grants, approvedBy: 'u1', approvedAt: now.toISOString(), ...over });
  it('reads an intact approval', () => {
    expect(readGrantApproval(stored())?.fingerprint).toBe(grantFingerprint(grants));
  });
  it('regression: an approval whose set no longer matches its fingerprint is no approval at all', () => {
    expect(readGrantApproval(stored({ fingerprint: '0000000000000000' }))).toBeNull();
    expect(readGrantApproval(null)).toBeNull();
    expect(readGrantApproval({ junk: true })).toBeNull();
  });
});
