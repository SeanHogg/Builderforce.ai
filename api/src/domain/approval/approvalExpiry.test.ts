import { describe, expect, it } from 'vitest';
import { effectiveApprovalStatus, withEffectiveStatus } from './approvalExpiry';

const NOW = new Date('2026-12-06T12:00:00Z');

describe('approval expiry is computed on read', () => {
  it('regression: a pending approval past its deadline reads as expired without any sweep', () => {
    expect(effectiveApprovalStatus({ status: 'pending', expiresAt: new Date('2026-12-06T11:00:00Z') }, NOW)).toBe('expired');
    expect(withEffectiveStatus({ id: 'a', status: 'pending', expiresAt: '2026-12-06T11:00:00Z' }, NOW).status).toBe('expired');
  });

  it('leaves a pending approval with a future or no deadline pending', () => {
    expect(effectiveApprovalStatus({ status: 'pending', expiresAt: new Date('2026-12-07T00:00:00Z') }, NOW)).toBe('pending');
    expect(effectiveApprovalStatus({ status: 'pending', expiresAt: null }, NOW)).toBe('pending');
  });

  it('never rewrites a decided approval', () => {
    expect(effectiveApprovalStatus({ status: 'approved', expiresAt: new Date('2020-01-01T00:00:00Z') }, NOW)).toBe('approved');
    const row = { status: 'rejected', expiresAt: null };
    expect(withEffectiveStatus(row, NOW)).toBe(row);
  });
});
