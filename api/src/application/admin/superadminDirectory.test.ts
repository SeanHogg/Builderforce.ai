import { describe, expect, it } from 'vitest';
import { listSuperadmins } from './superadminDirectory';

describe('listSuperadmins', () => {
  it('returns every superadmin with the superadmin flag set', async () => {
    const chain = {
      from: () => chain,
      where: async () => [
        { id: 'u1', email: 'root@example.com', name: 'Root' },
        { id: 'u2', email: 'ops@example.com', name: null },
      ],
    };
    const admins = await listSuperadmins({ select: () => chain } as never);

    expect(admins).toEqual([
      { id: 'u1', email: 'root@example.com', name: 'Root', isSuperadmin: true },
      { id: 'u2', email: 'ops@example.com', name: null, isSuperadmin: true },
    ]);
  });
});
