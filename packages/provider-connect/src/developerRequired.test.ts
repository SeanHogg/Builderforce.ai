/** Testing a connection requires the Developer role and pauses between runs: the client says which, before and after asking. */
import { describe, expect, it, vi } from 'vitest';
import { roleRefusalFields } from '@builderforce/tenant-role';
import { listProviderConnections, testProviderConnection, type GatewayRequest } from './index.js';

const answering = (status: number, body: unknown) => vi.fn<GatewayRequest>(async () => ({ status, body }));
const listFor = async (role?: string) =>
  (await listProviderConnections(answering(200, { ...(role ? { role } : {}), details: [{ provider: 'google', authType: 'api_key' }] })))?.[0];

describe('a listed connection', () => {
  it('regression: is not testable by a role below Developer', async () => {
    expect((await listFor('viewer'))?.testAllowed).toBe(false);
    expect((await listFor('contributor'))?.testAllowed).toBe(false);
  });

  it('is testable from Developer up, and when the gateway names no role it knows', async () => {
    for (const role of ['developer', 'manager', 'owner', 'someone', undefined]) expect(await listFor(role)).not.toHaveProperty('testAllowed');
  });
});

describe('a refused Test', () => {
  it('regression: names the Developer role and the pause as refusals, not as a verdict on the account', async () => {
    expect(await testProviderConnection(answering(403, { error: 'refused', ...roleRefusalFields('developer') }), 'google'))
      .toMatchObject({ ok: false, health: null, refusal: 'developer_required' });
    expect(await testProviderConnection(answering(429, { error: 'wait', code: 'connection_test_cooldown' }), 'google'))
      .toMatchObject({ ok: false, health: null, refusal: 'cooldown' });
  });

  it('another refusal keeps the gateway sentence only', async () => {
    const result = await testProviderConnection(answering(429, { error: 'plan limit', code: 'other' }), 'google');
    expect(result).not.toHaveProperty('refusal');
    expect(result.message).toBe('plan limit');
  });
});
