import { describe, expect, it, vi } from 'vitest';

const writeAdminAudit = vi.fn(async () => undefined);
vi.mock('../../infrastructure/audit/adminAudit', () => ({ writeAdminAudit: (...a: unknown[]) => (writeAdminAudit as (...x: unknown[]) => unknown)(...a) }));
vi.mock('../../application/shared/dbHandle', () => ({ requestDb: () => 'DB' }));
vi.mock('../middleware/requestClaims', () => ({ getClientIp: () => '1.2.3.4' }));

import { adminActorId, auditAdmin, auditAdminNoIp } from './adminRouteAudit';

const ctx = { get: (k: string) => (k === 'userId' ? 'admin-1' : undefined) } as never;

describe('adminRouteAudit', () => {
  it('reads the actor from the context', () => {
    expect(adminActorId(ctx)).toBe('admin-1');
  });

  it('writes the row with db, actor and the caller IP', async () => {
    await auditAdmin(ctx, 'EVT', { metadata: { a: 1 } });
    expect(writeAdminAudit).toHaveBeenCalledWith('DB', 'EVT', 'admin-1', { ipAddress: '1.2.3.4', metadata: { a: 1 } });
  });

  it('regression: an explicit ipAddress in opts wins over the request IP', async () => {
    writeAdminAudit.mockClear();
    await auditAdmin(ctx, 'EVT', { ipAddress: '9.9.9.9' });
    expect(writeAdminAudit).toHaveBeenCalledWith('DB', 'EVT', 'admin-1', { ipAddress: '9.9.9.9' });
  });

  it('regression: auditAdminNoIp records no caller IP', async () => {
    writeAdminAudit.mockClear();
    await auditAdminNoIp(ctx, 'EVT', { tenantId: 7 });
    expect(writeAdminAudit).toHaveBeenCalledWith('DB', 'EVT', 'admin-1', { tenantId: 7 });
  });
});
