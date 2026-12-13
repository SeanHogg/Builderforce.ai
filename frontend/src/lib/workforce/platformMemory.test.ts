import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequestStream = vi.fn();
const getStoredTenantToken = vi.fn();
vi.mock('@/lib/apiClient', () => ({ apiRequestStream: (...a: unknown[]) => apiRequestStream(...a) }));
vi.mock('@/lib/auth', () => ({ getStoredTenantToken: () => getStoredTenantToken() }));

import { platformAgentMemory, platformFetchJson, platformMemoryServices } from './platformMemory';

beforeEach(() => {
  apiRequestStream.mockReset();
  getStoredTenantToken.mockReset();
});

describe('platformFetchJson', () => {
  it('sends through the page\'s authenticated transport and parses the JSON answer', async () => {
    apiRequestStream.mockResolvedValue(new Response(JSON.stringify({ entries: [] }), { status: 200 }));
    expect(await platformFetchJson('/api/workforce/memory?scope=a&agent=b', { method: 'GET' })).toEqual({ status: 200, body: { entries: [] } });
    expect(apiRequestStream).toHaveBeenCalledWith('/api/workforce/memory?scope=a&agent=b', expect.objectContaining({ method: 'GET' }));
  });

  it('regression: failures are expected errors, so the transport neither toasts nor double-reports them', async () => {
    apiRequestStream.mockResolvedValue(new Response('{}', { status: 503 }));
    await platformFetchJson('/p');
    const options = apiRequestStream.mock.calls[0]![1] as { expectedErrors: number[] };
    expect(options.expectedErrors).toEqual(expect.arrayContaining([0, 401, 403, 500, 503]));
  });

  it('answers a body-less response as null and reports a non-JSON body', async () => {
    apiRequestStream.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await platformFetchJson('/p')).toEqual({ status: 204, body: null });
    apiRequestStream.mockResolvedValueOnce(new Response('<html>', { status: 502 }));
    await expect(platformFetchJson('/p')).rejects.toThrow('not JSON');
  });
});

describe('platformMemoryServices', () => {
  it('regression: a server project qualifies the memory by its platform id; a local workspace gets no scope (never a 403 loop)', () => {
    getStoredTenantToken.mockReturnValue('jwt');
    expect(platformMemoryServices('42')).toMatchObject({ memoryScope: '42' });
    const local = platformMemoryServices(undefined);
    expect(local.memory).toBeDefined();
    expect(local).not.toHaveProperty('memoryScope');
  });

  it('signed out: nothing at all', () => {
    getStoredTenantToken.mockReturnValue(null);
    expect(platformMemoryServices('42')).toEqual({});
  });
});

describe('platformAgentMemory', () => {
  it('regression: signed in, the workforce gets the platform memory client; signed out, none (the host store stays)', () => {
    getStoredTenantToken.mockReturnValue('jwt');
    expect(platformAgentMemory()).toBeDefined();
    getStoredTenantToken.mockReturnValue(null);
    expect(platformAgentMemory()).toBeUndefined();
  });
});
