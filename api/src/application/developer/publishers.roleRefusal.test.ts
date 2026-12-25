/**
 * A publisher action refused for the caller's tenant role answers the shared role refusal:
 * its own sentence, plus `code: 'role_required'` and `details.requiredRole`, so a client
 * maps it like every other role 403 (OWN-G019).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../tenant/tenantRoles', () => ({ tenantRoleOf: vi.fn(async () => 'developer') }));

import { PublisherError, requirePublisherRole } from './publishers';

const TENANT_ROW = { id: 4, publisherSuspendedAt: null };
const db = {
  select: () => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve([TENANT_ROW]) }) }) }),
};

describe('requirePublisherRole — role refusal', () => {
  it('regression: a developer refused an owner action gets 403 with code role_required and the required role', async () => {
    const refused = await requirePublisherRole(db as never, 4, 'u-1', 'owner' as never).then(
      () => { throw new Error('expected a refusal'); },
      (err: unknown) => err,
    );
    expect(refused).toBeInstanceOf(PublisherError);
    // `errorResponseBody` passes a string `code` and any `details` straight onto the 403 body.
    expect(refused).toMatchObject({
      status: 403,
      message: 'this action requires the owner role',
      code: 'role_required',
      details: { requiredRole: 'owner' },
    });
  });
});
