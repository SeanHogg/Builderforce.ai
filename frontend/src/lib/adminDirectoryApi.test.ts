import { describe, expect, it, vi } from 'vitest';

const adminRequest = vi.hoisted(() => vi.fn());
vi.mock('./apiClient', () => ({ adminRequest }));

import { adminDirectoryApi } from './adminDirectoryApi';

describe('adminDirectoryApi.updateManagedAgentHost', () => {
  it('regression: sends the status/agentHostId as a JSON PATCH body (it was passed as request options and never sent)', async () => {
    adminRequest.mockResolvedValueOnce({ request: { id: 7, status: 'active' } });
    const out = await adminDirectoryApi.updateManagedAgentHost(7, { status: 'active', agentHostId: 42 });
    expect(adminRequest).toHaveBeenCalledWith('/api/admin/managed-agent-hosts/7', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'active', agentHostId: 42 }),
    });
    expect(out).toEqual({ id: 7, status: 'active' });
  });
});
